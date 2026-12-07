import { describe, expect, it } from "vitest";
import {
  isNewProduct,
  isOfferProduct,
  NEW_TAG,
  OFFER_TAG,
  setProductFlag,
  visibleProductTags,
} from "@/lib/shop/product-flags";

describe("product flags", () => {
  it("uses namespaced reserved tags", () => {
    expect(OFFER_TAG).toBe("oboya:offer");
    expect(NEW_TAG).toBe("oboya:new");
  });

  it("reads the reserved tags case-insensitively; plain keywords are not flags", () => {
    expect(isOfferProduct({ tags: ["Oboya:Offer"] })).toBe(true);
    expect(isOfferProduct({ tags: ["offer", "new"] })).toBe(false);
    expect(isNewProduct({ tags: ["offer", "oboya:new"] })).toBe(true);
    expect(isNewProduct({ tags: [] })).toBe(false);
  });

  it("toggles without duplicates, removes case-insensitively and hides only reserved tags", () => {
    const on = setProductFlag(["seed"], OFFER_TAG, true);
    expect(on).toEqual(["seed", "oboya:offer"]);
    expect(setProductFlag(on, OFFER_TAG, true)).toBe(on);
    expect(setProductFlag(on, OFFER_TAG, false)).toEqual(["seed"]);
    expect(setProductFlag(["seed", "Oboya:Offer"], OFFER_TAG, false)).toEqual(["seed"]);
    expect(visibleProductTags(["seed", "offer", "new", "OBOYA:NEW"])).toEqual(["seed", "offer", "new"]);
  });
});
