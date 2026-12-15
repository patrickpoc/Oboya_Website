import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { pickLocalized } from "@/lib/cms/utils";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { resolveVariantImage } from "@/lib/shop/color-variants";
import { needsUnoptimized } from "@/lib/shop/image-host";
import type { ShopProduct } from "@/lib/shop/types";

/** Server-rendered card with the same shell as the client ProductCard, so the takeover does not jump. */
export function SeoProductCard({
  product,
  locale,
  skuLabel,
  Heading = "h2",
  priority = false,
}: {
  product: CmsProduct;
  locale: string;
  skuLabel: string;
  Heading?: "h2" | "h3";
  /** First visible row: preload for LCP. */
  priority?: boolean;
}) {
  const sku = product.sku || product.id;
  const href = `/shop/products/${sku}`;
  const image = resolveVariantImage(product as unknown as ShopProduct, null);
  const name = pickLocalized(product.name, locale);
  return (
    <article className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70 bg-white shadow-[0_1px_2px_rgba(1,32,63,0.05)]">
      <div className="relative aspect-[5/4] shrink-0 bg-oboya-soft-white">
        <Link href={href} aria-label={name} className="absolute inset-0">
          <Image
            src={image}
            alt=""
            fill
            priority={priority}
            unoptimized={needsUnoptimized(image)}
            className="object-contain p-2"
            sizes="(max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
          />
        </Link>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-2.5 pb-2.5 pt-2 sm:px-3.5 sm:pb-3.5 sm:pt-2.5">
        <Heading className="line-clamp-2 text-sm leading-snug font-semibold break-words text-oboya-blue-dark [hyphens:auto]">
          <Link href={href} className="hover:text-oboya-blue">
            {name}
          </Link>
        </Heading>
        <p className="truncate text-xs text-muted-foreground">{skuLabel}</p>
      </div>
    </article>
  );
}
