/**
 * Shop HTML is static/ISR: the listing is server-rendered per path (/shop, /shop/page/N,
 * /shop/c/<category>[/<sub>][/page/N]) with no searchParams reads, then the catalog loads
 * client-side from the tag-invalidated `/api/shop/catalog`. PDPs are cached per product
 * until a CMS write busts that product's tag.
 */
export default function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
