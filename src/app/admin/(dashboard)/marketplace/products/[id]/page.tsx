"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AdminPageFooterActions } from "@/components/admin/layout/AdminPageFooterActions";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { ErrorState, FormSkeleton } from "@/components/admin/common";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  saveCmsProduct,
  type CmsProduct,
} from "@/lib/cms/repositories/product-repository";
import { ProductEditorForm } from "@/components/admin/marketplace/ProductEditorForm";
import { stockProductNeedsPrice } from "@/lib/cms/product-sale-mode";
import { validateColorVariants } from "@/lib/shop/color-variants";
import Link from "next/link";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";

export default function ProductDetailPage() {
  const t = useTranslations("admin.products");
  const tCommon = useTranslations("admin.common");
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [product, setProduct] = useState<CmsProduct | null>(null);
  const [baseline, setBaseline] = useState("");
  const [loading, setLoading] = useState(true);
  const [boostValid, setBoostValid] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const response = await fetch(`/api/cms/products/${id}`, { cache: "no-store" });
      if (response.status === 404) {
        setProduct(null);
        return;
      }
      if (!response.ok) throw new Error("load failed");
      const payload = (await response.json()) as CmsProduct;
      setProduct(payload);
      setBaseline(JSON.stringify(payload));
    } catch {
      // Not "not found": the product may exist and simply could not be read.
      setProduct(null);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; the loader sets loading state before awaiting the API
    void load();
  }, [load]);

  if (loading) {
    return <FormSkeleton />;
  }

  if (loadFailed) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  if (!product) {
    return (
      <div className="text-center text-muted-foreground">
        {t("notFound")}{" "}
        <Link href="/admin/marketplace/products" className="text-oboya-green">
          {t("backToProducts")}
        </Link>
      </div>
    );
  }

  const handleSave = () => {
    if (!boostValid) {
      toast.error(t("editor.boostInvalid"));
      return;
    }
    const variantError = validateColorVariants(product.colorVariants, {
      defaultColor: product.defaultColor,
      defaultColorName: product.defaultColorName,
      defaultSwatchLabel: product.defaultSwatchLabel,
    });
    if (variantError) {
      toast.error(variantError);
      return;
    }
    if (stockProductNeedsPrice(product)) {
      toast.error(t("editor.stockPriceRequired"));
      return;
    }
    void (async () => {
      try {
        saveCmsProduct(product);
        const response = await fetch(`/api/cms/products/${product.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(product),
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
          throw new Error(payload?.error ?? "failed");
        }
        const held = notifyPending(payload, { partial: response.status === 200 });
        if (held) {
          if (response.status === 200) toast.success(t("productSaved"));
          return;
        }
        toast.success(t("productSaved"));
        router.push("/admin/marketplace/products");
      } catch (error) {
        toast.error(
          error instanceof Error
            ? t("persistFailedWithReason", { reason: error.message })
            : t("persistFailed")
        );
      }
    })();
  };

  return (
    <div className="pb-24">
      <AdminPageHeader
        title={product.name["pt-BR"] || product.name.en || product.id}
        description={t("skuMoqMeta", { sku: product.sku, moq: product.moq })}
      />

      <PendingChangeBanner entityType="product" entityId={product.id} />

      <ProductEditorForm
        product={product}
        onChange={(updater) => setProduct((current) => (current ? updater(current) : current))}
        onBoostValidityChange={setBoostValid}
      />

      <AdminPageFooterActions dirty={JSON.stringify(product) !== baseline}>
        <Link
          href="/admin/marketplace/products"
          className={buttonVariants({ variant: "outline", className: "rounded-full" })}
        >
          {t("back")}
        </Link>
        <Button
          onClick={handleSave}
          className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
        >
          {t("saveChanges")}
        </Button>
      </AdminPageFooterActions>
    </div>
  );
}
