import { LegalDocument } from "@/components/legal/LegalDocument";
import { readLegalPage } from "@/lib/cms/readers";

export async function LegalPageContent({
  kind,
  locale,
}: {
  kind: "terms" | "privacy";
  locale: string;
}) {
  const doc = await readLegalPage(kind, locale);
  return <LegalDocument {...doc} footerNote={doc.footerNote || undefined} />;
}
