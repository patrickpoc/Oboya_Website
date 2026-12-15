import { getTranslations } from "next-intl/server";

/** First breadcrumb label; identical to the visible trail and the JSON-LD. */
export async function homeCrumbLabel(locale: string): Promise<string> {
  return (await getTranslations({ locale, namespace: "common" }))("breadcrumbHome");
}
