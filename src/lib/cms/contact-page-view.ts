import type { ContactPageImageKey, ContactPageTextKey } from "@/lib/cms/repositories/contact-page-repository";

/** Locale-resolved Contact page copy (plain data, safe to pass to client components). */
export type ContactView = {
  text: Record<ContactPageTextKey, string>;
  images: Record<ContactPageImageKey, string>;
  /** Enabled team filters in display order; `text.teamAll` is the "All" tab label. */
  /** Ids of all filters (enabled or not): people in a hidden tab still show under "All". */
  regionIds: string[];
  filters: Array<{ id: string; label: string }>;
};
