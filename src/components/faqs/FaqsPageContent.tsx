import { readFaqCategories, readFaqs, readFaqsPage } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { FaqsPageView } from "@/components/faqs/FaqsPageView";

interface FaqsPageContentProps {
  locale: string;
}

export async function FaqsPageContent({ locale }: FaqsPageContentProps) {
  const categories = await readFaqCategories();
  const faqs = await readFaqs();
  const page = await readFaqsPage();

  return (
    <FaqsPageView
      locale={locale}
      categories={categories}
      faqs={faqs}
      heroTitle={pickLocalized(page.heroTitle, locale)}
      heroSubtitle={pickLocalized(page.heroSubtitle, locale)}
    />
  );
}
