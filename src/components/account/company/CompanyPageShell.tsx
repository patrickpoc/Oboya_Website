import { CompanySubNav } from "@/components/account/company/CompanySubNav";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";

/** Title + lead + Company/Addresses/Team tabs shared by the company pages. */
export function CompanyPageShell({
  title, lead, showTeam, children,
}: { title: string; lead: string; showTeam: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <header>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{title}</h1>
        <p className={`${LEAD_CLASS} mt-1 text-oboya-blue-dark/70`}>{lead}</p>
      </header>
      <CompanySubNav showTeam={showTeam} />
      {children}
    </div>
  );
}
