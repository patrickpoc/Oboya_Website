import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  parseLocalList,
  pushFront,
  readLocalList,
  toggleId,
  writeLocalList,
} from "@/lib/shop/local-list";
import { recordRecentlyViewed, RECENTLY_VIEWED_KEY, RECENTLY_VIEWED_MAX } from "@/lib/shop/recently-viewed";
import { alignSpecs } from "@/lib/shop/compare";

const opts = { key: "test-list", max: 3 };

/** Minimal in-memory localStorage; the project has no jsdom. */
function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, String(value)),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  };
}
const storage = memoryStorage();
const fakeWindow = {
  localStorage: storage,
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { window: unknown }).window = fakeWindow;
afterAll(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("local-list", () => {
  beforeEach(() => storage.clear());

  it("parses the versioned shape and legacy arrays, dropping junk", () => {
    expect(parseLocalList(JSON.stringify({ v: 1, ids: ["a", " b ", "a", 3, ""] }), 10)).toEqual(["a", "b"]);
    expect(parseLocalList(JSON.stringify(["x", "y"]), 1)).toEqual(["x"]);
    expect(parseLocalList("{not json", 10)).toEqual([]);
    expect(parseLocalList(null, 10)).toEqual([]);
  });

  it("writes, reads back a stable snapshot and removes the key when empty", () => {
    writeLocalList(opts, ["a", "b"]);
    const first = readLocalList(opts);
    expect(first).toEqual(["a", "b"]);
    expect(readLocalList(opts)).toBe(first);
    writeLocalList(opts, []);
    expect(storage.getItem(opts.key)).toBeNull();
    expect(readLocalList(opts)).toEqual([]);
  });

  it("pushFront moves to the front and trims to max", () => {
    expect(pushFront(["a", "b", "c"], "c", 3)).toEqual(["c", "a", "b"]);
    expect(pushFront(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
    expect(pushFront([], "  ", 3)).toEqual([]);
  });

  it("toggleId adds, removes and rejects beyond max", () => {
    expect(toggleId([], "a", 2)).toEqual({ ids: ["a"], added: true, rejected: false });
    expect(toggleId(["a"], "a", 2)).toEqual({ ids: [], added: false, rejected: false });
    expect(toggleId(["a", "b"], "c", 2)).toEqual({ ids: ["a", "b"], added: false, rejected: true });
  });

  it("recently viewed keeps at most 12, newest first", () => {
    for (let i = 0; i < 15; i++) recordRecentlyViewed(`p${i}`);
    const ids = parseLocalList(storage.getItem(RECENTLY_VIEWED_KEY), 50);
    expect(ids).toHaveLength(RECENTLY_VIEWED_MAX);
    expect(ids[0]).toBe("p14");
    recordRecentlyViewed("p3");
    expect(parseLocalList(storage.getItem(RECENTLY_VIEWED_KEY), 50)[0]).toBe("p3");
  });

  it("survives a throwing storage", () => {
    const original = storage.setItem;
    storage.setItem = () => {
      throw new Error("quota");
    };
    try {
      expect(() => writeLocalList(opts, ["a"])).not.toThrow();
      expect(readLocalList(opts)).toEqual(["a"]);
    } finally {
      storage.setItem = original;
    }
  });
});

describe("alignSpecs", () => {
  it("aligns rows by label regardless of case and keeps first-seen order", () => {
    const rows = alignSpecs([
      { specs: [{ label: "Weight", value: "2 kg" }, { label: "Color", value: "Black" }] },
      { specs: [{ label: "color", value: "Green" }, { label: "Height", value: "10 cm" }] },
    ]);
    expect(rows).toEqual([
      { label: "Weight", values: ["2 kg", ""] },
      { label: "Color", values: ["Black", "Green"] },
      { label: "Height", values: ["", "10 cm"] },
    ]);
  });
});
