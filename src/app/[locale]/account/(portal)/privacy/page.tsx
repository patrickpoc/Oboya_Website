import { redirect } from "next/navigation";

type Props = { params: Promise<{ locale: string }> };

/** Privacy now lives in the profile page; old links (notice, e-mails, ROPA) keep working. */
export default async function AccountPrivacyRedirect({ params }: Props) {
  const { locale } = await params;
  redirect(`/${locale}/account/profile#privacy`);
}
