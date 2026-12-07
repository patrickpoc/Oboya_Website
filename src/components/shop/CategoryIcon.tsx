import { createElement } from "react";
import {
  Box,
  Container as ContainerIcon,
  Cpu,
  Flower2,
  Leaf,
  type LucideIcon,
  type LucideProps,
  Package,
  ShoppingBasket,
  Sprout,
  Store,
  Truck,
  Wheat,
} from "lucide-react";
import type { ShopCategory } from "@/lib/shop/types";

/** Keyword -> icon. Matched against the category slug, id and English name. */
const ICON_RULES: Array<[RegExp, LucideIcon]> = [
  [/propag|seed|tray|plug/, Sprout],
  [/grow|cultiv|media|substrat|pot/, Leaf],
  [/harvest|crate|basket|sieve/, ShoppingBasket],
  [/post|bucket|flower|floral/, Flower2],
  [/logist|pallet|cart|transport|handling/, Truck],
  [/retail|display|shelf|stand|rack/, Store],
  [/automat|machine|equip|tractor|robot/, Cpu],
  [/pack|box|carton|punnet|sleeve/, Package],
  [/container|storage|bin/, ContainerIcon],
  [/crop|grain|berry|fruit|vegetable/, Wheat],
];

export function categoryIconFor(
  category: Pick<ShopCategory, "id" | "name" | "slug">
): LucideIcon {
  const haystack = `${category.slug ?? ""} ${category.id} ${category.name}`.toLowerCase();
  for (const [pattern, icon] of ICON_RULES) {
    if (pattern.test(haystack)) return icon;
  }
  return Box;
}

interface CategoryIconProps extends LucideProps {
  category: Pick<ShopCategory, "id" | "name" | "slug">;
}

/** Shared category glyph for the mega menu, department strip and category cards. */
export function CategoryIcon({ category, ...props }: CategoryIconProps) {
  return createElement(categoryIconFor(category), { "aria-hidden": true, ...props });
}
