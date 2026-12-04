import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));

const NEW = ["category_ids", "subcategory_ids", "videos", "related_filters", "default_swatch_label"];
let CODE: string | undefined = "42703";
const selects: string[] = [];

function makeQuery() {
  let cols = "";
  const run = () => {
    selects.push(cols);
    const missing = NEW.find((c) => cols.split(",").includes(c));
    return missing
      ? { data: null, error: { code: CODE, message: `column cms_products.${missing} does not exist` } }
      : { data: [], error: null };
  };
  const q: Record<string, unknown> = {};
  q.select = (c: string) => {
    cols = c;
    return q;
  };
  for (const m of ["is", "neq", "eq", "not", "or", "order", "range"]) q[m] = () => q;
  q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve(run()).then(res, rej);
  return q;
}
const client = { from: () => makeQuery() };
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => client,
  createPublicClient: () => client,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => client,
  isServiceRoleConfigured: () => false,
}));

import { resetOptionalColumnsForTests } from "@/lib/cms/server/products/row.server";

describe("reads before migration 20261205", () => {
  beforeEach(() => {
    resetOptionalColumnsForTests();
    selects.length = 0;
  });
  it("readProducts(list) retries without the new columns", async () => {
    const { readProducts } = await import("@/lib/cms/server/products/reads.server");
    await expect(readProducts({ fields: "list", skipPurge: true })).resolves.toEqual([]);
    expect(NEW.some((c) => selects.at(-1)!.split(",").includes(c))).toBe(false);
  });
  it("also retries when the error carries no code", async () => {
    CODE = undefined;
    const { readProducts } = await import("@/lib/cms/server/products/reads.server");
    await expect(readProducts({ fields: "list", skipPurge: true })).resolves.toEqual([]);
    CODE = "42703";
  });
  it("retries when a concurrent read already disabled the column", async () => {
    const { disableMissingOptionalColumn } = await import("@/lib/cms/server/products/row.server");
    disableMissingOptionalColumn({ code: "42703", message: "column cms_products.videos does not exist" });
    expect(
      disableMissingOptionalColumn({ code: "42703", message: "column cms_products.videos does not exist" })
    ).toBe(true);
  });
  it("readProductsStrict(table) retries without the new columns", async () => {
    const { readProductsStrict } = await import("@/lib/cms/server/products/reads.server");
    await expect(readProductsStrict("table")).resolves.toEqual([]);
  });
});
