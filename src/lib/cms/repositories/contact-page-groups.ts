import type { ContactPageTextKey } from "@/lib/cms/repositories/contact-page-repository";

/** Admin sections; every text key belongs to exactly one. Filters and images are rendered separately. */
export const CONTACT_PAGE_GROUP_IDS = ["seo", "hero", "intro", "form", "sent", "thanks", "team"] as const;
export type ContactPageGroupId = (typeof CONTACT_PAGE_GROUP_IDS)[number];

export const CONTACT_PAGE_GROUP_KEYS: Record<ContactPageGroupId, ContactPageTextKey[]> = {
  seo: ["metaTitle", "metaDescription"],
  hero: ["heroTitle", "heroDescription", "sidebarTitle", "linkedinLabel", "instagramLabel"],
  intro: ["introEyebrow", "introTitle", "introBody", "introEmphasis", "introCta", "introImageAlt"],
  form: [
    "field1", "field1Placeholder", "field2", "field2Placeholder", "email", "emailPlaceholder",
    "phone", "phoneCountry", "phoneCountrySearch", "phoneCountryEmpty", "phoneLocalPlaceholder",
    "company", "companyPlaceholder", "country", "countryPlaceholder", "countryOther", "countrySearch",
    "countryEmpty", "subject", "subjectPlaceholder", "message", "marketingOptIn", "submit", "submitting",
  ],
  sent: ["success", "sentEyebrow", "sentTitle", "sentAgain", "sentHome"],
  thanks: [
    "thanksEyebrow", "thanksTitle", "thanksBody", "thanksFollow", "thanksInstagram", "thanksLinkedin", "thanksClose",
  ],
  team: ["teamTitle", "teamAll"],
};
