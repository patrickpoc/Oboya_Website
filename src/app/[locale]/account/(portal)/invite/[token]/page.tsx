import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InviteAccept } from "@/components/account/company/InviteAccept";
import { CARD_CLASS } from "@/components/account/company/api";
import { buttonVariants } from "@/components/ui/button";
import { TITLE_CLASS } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { inspectInvite, isInviteToken } from "@/lib/account/company.server";
import { requireCustomer } from "@/lib/account/dal.server";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.invite" });
  // The token is a secret: keep it out of referrers and indexes.
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function InvitePage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  if (!isInviteToken(token)) notFound();
  const { user } = await requireCustomer(locale, `/${locale}/account/invite/${token}`);
  const t = await getTranslations({ locale, namespace: "account.invite" });
  const tr = await getTranslations({ locale, namespace: "account.team.roles" });
  const state = await inspectInvite(token, user.email);
  const email = user.email ?? "";

  return (
    <div className={`${CARD_CLASS} mx-auto max-w-lg space-y-4`}>
      {state.state === "ok" ? (
        <>
          <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{state.company ? t("title", { company: state.company }) : t("titleNoName")}</h1>
          <p className="text-sm text-oboya-blue-dark/80">{t("lead", { role: tr(state.role), email })}</p>
          <InviteAccept token={token} />
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold text-oboya-blue-dark">{t(`states.${state.state}.title`)}</h1>
          <p role="alert" className="text-sm text-oboya-blue-dark/80">
            {state.state === "mismatch" ? t("states.mismatch.body", { maskedEmail: state.maskedEmail, email }) : t(`states.${state.state}.body`)}
          </p>
          <Link href="/account" className={buttonVariants({ className: "h-11 rounded-full bg-oboya-blue px-6 text-white hover:bg-oboya-blue-dark" })}>{t("openAccount")}</Link>
        </>
      )}
    </div>
  );
}
