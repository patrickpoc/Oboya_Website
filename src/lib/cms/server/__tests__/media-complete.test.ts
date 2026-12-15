import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ID = "11111111-1111-4111-8111-111111111111";
const HOST = "https://proj.supabase.co";
const PUB = `${HOST}/storage/v1/object/public/cms-media/`;

const state = {
  rows: [] as { id: string; url: string }[],
  objects: new Map<string, Buffer>(),
  ops: [] as string[],
  removeFail: false,
};

const supabase = {
  from: () => ({
    select: () => ({
      or: () => ({
        limit: async () => ({
          data: state.rows.filter((r) => r.id === ID || r.url.endsWith(`/uploads/media-${ID}.jpg`)),
          error: null,
        }),
      }),
      eq: (_c: string, id: string) => ({
        maybeSingle: async () => ({ data: state.rows.find((r) => r.id === id) ?? null, error: null }),
      }),
    }),
    insert: async (row: { id: string; url: string }) => {
      state.ops.push("insert");
      if (state.rows.some((r) => r.id === row.id)) return { error: { code: "23505", message: "dup" } };
      state.rows.push(row);
      return { error: null };
    },
    delete: () => ({
      eq: async (_c: string, id: string) => {
        state.rows = state.rows.filter((r) => r.id !== id);
        return { error: null };
      },
    }),
  }),
  storage: {
    from: () => ({
      getPublicUrl: (p: string) => ({ data: { publicUrl: `${PUB}${p}` } }),
      upload: async (p: string, buf: Buffer) => {
        state.ops.push(`upload ${p}`);
        state.objects.set(p, buf);
        return { error: null };
      },
      remove: async (paths: string[]) => {
        state.ops.push(`remove ${paths.join(",")}`);
        paths.forEach((p) => state.objects.delete(p));
        return { error: state.removeFail ? { message: "boom" } : null };
      },
    }),
  },
};

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => supabase }));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => supabase,
  isServiceRoleConfigured: () => true,
}));
vi.mock("@/lib/cms/server/local-fs.server", () => ({ assertLocalDiskWritable: () => {} }));
vi.mock("@/lib/cms/repositories/media-repository", () => ({
  saveMediaAsset: (a: unknown) => a,
  deleteMediaAsset: () => true,
  getMediaAssets: () => [],
}));

const { completeSignedUpload, MediaConflictError, MediaImageError, removeMediaAsset } = await import(
  "@/lib/cms/server/media-upload.server"
);

function stubFetch(body: Buffer, headers: Record<string, string> = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array(body), { status: 200, headers })),
  );
}

const input = (over: Record<string, unknown> = {}) => ({
  id: ID,
  name: "photo.jpg",
  url: `${PUB}uploads/media-${ID}.jpg`,
  type: "image" as const,
  size: 10,
  ...over,
});

let jpeg: Buffer;
beforeEach(async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = HOST;
  Object.assign(state, { rows: [], ops: [], removeFail: false });
  state.objects = new Map([[`uploads/media-${ID}.jpg`, Buffer.from("x")]]);
  jpeg = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#f00" } }).jpeg().toBuffer();
  stubFetch(jpeg);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("completeSignedUpload", () => {
  it("rejects an id/url that already has a row, without touching storage", async () => {
    state.rows.push({ id: ID, url: `${PUB}uploads/media-${ID}.jpg` });
    await expect(completeSignedUpload(input())).rejects.toBeInstanceOf(MediaConflictError);
    expect(state.ops).toEqual([]);
  });

  it("rejects an existing row for the same object path under another id", async () => {
    state.rows.push({ id: "other", url: `${PUB}uploads/media-${ID}.jpg` });
    await expect(completeSignedUpload(input())).rejects.toBeInstanceOf(MediaConflictError);
    expect(state.ops).toEqual([]);
  });

  it("uploads webp, inserts the row, then removes the original (in that order)", async () => {
    const asset = await completeSignedUpload(input());
    expect(asset.mimeType).toBe("image/webp");
    expect(asset.url).toBe(`${PUB}uploads/media-${ID}.webp`);
    expect(state.ops).toEqual([
      `upload uploads/media-${ID}.webp`,
      "insert",
      `remove uploads/media-${ID}.jpg`,
    ]);
  });

  it("keeps the original when the insert fails and removes the new object", async () => {
    state.rows.push({ id: "x", url: "x" });
    vi.spyOn(supabase, "from").mockReturnValueOnce({
      select: () => ({ or: () => ({ limit: async () => ({ data: [], error: null }) }) }),
    } as never);
    state.rows = [{ id: ID, url: "other" }]; // insert hits 23505
    await expect(completeSignedUpload(input())).rejects.toBeInstanceOf(MediaConflictError);
    expect(state.ops).toContain(`remove uploads/media-${ID}.webp`);
    expect(state.ops).not.toContain(`remove uploads/media-${ID}.jpg`);
  });

  it("logs, but survives, a failed original removal", async () => {
    state.removeFail = true;
    await expect(completeSignedUpload(input())).resolves.toBeTruthy();
    expect(console.error).toHaveBeenCalled();
  });

  it("removes the original when the image cannot be decoded", async () => {
    stubFetch(Buffer.from("not an image"));
    await expect(completeSignedUpload(input())).rejects.toBeInstanceOf(MediaImageError);
    expect(state.ops).toEqual([`remove uploads/media-${ID}.jpg`]);
  });

  it("rejects content that does not match the path extension", async () => {
    stubFetch(await sharp(jpeg).png().toBuffer());
    await expect(completeSignedUpload(input())).rejects.toBeInstanceOf(MediaImageError);
  });

  it("derives the mime from the path and requires the declared type to match", async () => {
    await expect(completeSignedUpload(input({ type: "video" }))).rejects.toThrow(/does not match/);
    expect(state.ops).toEqual([]);
  });

  it("rejects oversize files by content-length before buffering", async () => {
    stubFetch(jpeg, { "content-length": String(9 * 1024 * 1024) });
    await expect(completeSignedUpload(input())).rejects.toBeInstanceOf(MediaImageError);
    expect(state.ops).toEqual([`remove uploads/media-${ID}.jpg`]);
  });

  it("rejects a url pointing at another asset's object", async () => {
    await expect(
      completeSignedUpload(input({ url: `${PUB}uploads/media-22222222-2222-4222-8222-222222222222.webp` })),
    ).rejects.toThrow(/Invalid media URL/);
  });
});

describe("removeMediaAsset", () => {
  it("deletes the object stored on the row, ignoring any client url", async () => {
    state.rows.push({ id: ID, url: `${PUB}uploads/media-${ID}.webp` });
    await removeMediaAsset({ id: ID, url: `${PUB}uploads/media-victim.webp` } as never);
    expect(state.ops).toEqual([`remove uploads/media-${ID}.webp`]);
  });

  it("does not delete objects for rows outside uploads/", async () => {
    state.rows.push({ id: ID, url: `${PUB}_backup/originals/x.jpg` });
    await removeMediaAsset({ id: ID });
    expect(state.ops).toEqual([]);
  });
});
