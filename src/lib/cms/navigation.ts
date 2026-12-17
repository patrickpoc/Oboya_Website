import type { LucideIcon } from "lucide-react";
import {
  Briefcase,
  Building2,
  Globe2,
  Image,
  LayoutDashboard,
  Map,
  Megaphone,
  Newspaper,
  Settings,
  ShoppingBag,
  Shield,
  Users,
  ClipboardCheck,
  ClipboardList,
  History,
  UsersRound,
} from "lucide-react";
import type { CmsModule } from "@/lib/cms/types";

export interface AdminNavItem {
  /** Key under `admin.nav.*` */
  labelKey: string;
  /** English fallback for non-i18n callers */
  label: string;
  href?: string;
  icon?: LucideIcon;
  module?: CmsModule;
  /** When true, sidebar shows only for Super Admin (in addition to can()). */
  superAdminOnly?: boolean;
  /** Sidebar count badge sourced from the approvals or leads counters. */
  badge?: "approvalsReview" | "approvalsMine" | "leadsUnread";
  /** Only shown to users who approve at least one active policy. */
  approversOnly?: boolean;
  children?: AdminNavItem[];
}

export const adminNavigation: AdminNavItem[] = [
  {
    labelKey: "dashboard",
    label: "Dashboard",
    href: "/admin/dashboard",
    icon: LayoutDashboard,
    module: "dashboard",
  },
  {
    labelKey: "approvals",
    label: "Approvals",
    icon: ClipboardCheck,
    module: "dashboard",
    badge: "approvalsReview",
    children: [
      {
        labelKey: "approvalsReview",
        label: "Pending review",
        href: "/admin/approvals/review",
        badge: "approvalsReview",
        approversOnly: true,
      },
      {
        labelKey: "approvalsMine",
        label: "My requests",
        href: "/admin/approvals/mine",
        badge: "approvalsMine",
      },
    ],
  },
  {
    labelKey: "website",
    label: "Website",
    icon: Globe2,
    module: "website",
    children: [
      { labelKey: "home", label: "Home", href: "/admin/website/home" },
      { labelKey: "aboutUs", label: "About Us", href: "/admin/website/about" },
      { labelKey: "solutions", label: "Solutions", href: "/admin/website/solutions" },
      { labelKey: "oboyaTerra", label: "Oboya Terra", href: "/admin/website/oboya-terra" },
      { labelKey: "innovation", label: "Innovation with Purpose", href: "/admin/website/innovation" },
      { labelKey: "contactTeam", label: "Contact team", href: "/admin/website/contact-team" },
      { labelKey: "contactPage", label: "Contact page", href: "/admin/website/contact-page" },
      { labelKey: "faqs", label: "FAQs", href: "/admin/website/faqs" },
      { labelKey: "terms", label: "Terms & Conditions", href: "/admin/website/terms" },
      { labelKey: "privacy", label: "Privacy Policy", href: "/admin/website/privacy" },
      { labelKey: "header", label: "Header", href: "/admin/website/header" },
      { labelKey: "footer", label: "Footer", href: "/admin/website/footer" },
      { labelKey: "seo", label: "SEO", href: "/admin/website/seo" },
    ],
  },
  {
    labelKey: "marketplace",
    label: "Marketplace",
    icon: ShoppingBag,
    module: "marketplace",
    children: [
      { labelKey: "products", label: "Products", href: "/admin/marketplace/products" },
      { labelKey: "bulkImport", label: "Bulk Import", href: "/admin/marketplace/products/bulk-import" },
      { labelKey: "bulkUpdate", label: "Bulk Update", href: "/admin/marketplace/products/bulk-update" },
      { labelKey: "filters", label: "Filters", href: "/admin/marketplace/filters" },
      { labelKey: "specifications", label: "Specifications", href: "/admin/marketplace/specifications" },
      { labelKey: "currencies", label: "Countries & currencies", href: "/admin/marketplace/currencies" },
      { labelKey: "shopConfig", label: "Shop Config", href: "/admin/marketplace/shop-config" },
      { labelKey: "checkout", label: "Checkout", href: "/admin/marketplace/checkout" },
    ],
  },
  {
    labelKey: "globalPresence",
    label: "Global Presence",
    icon: Map,
    module: "global_presence",
    children: [
      { labelKey: "countries", label: "Countries", href: "/admin/global-presence/countries" },
      { labelKey: "offices", label: "Offices", href: "/admin/global-presence/offices" },
      { labelKey: "partners", label: "Partners", href: "/admin/global-presence/partners" },
      { labelKey: "interactiveMap", label: "Interactive Map", href: "/admin/global-presence/map" },
    ],
  },
  {
    labelKey: "caseStudies",
    label: "Case Studies",
    icon: Briefcase,
    module: "case_studies",
    children: [
      { labelKey: "allCases", label: "All Cases", href: "/admin/case-studies" },
      { labelKey: "pageSettings", label: "Page settings", href: "/admin/case-studies/page-settings" },
    ],
  },
  {
    labelKey: "blog",
    label: "Blog",
    icon: Newspaper,
    module: "blog",
    children: [
      { labelKey: "posts", label: "Posts", href: "/admin/blog/posts" },
      { labelKey: "categories", label: "Categories", href: "/admin/blog/categories" },
      { labelKey: "authors", label: "Authors", href: "/admin/blog/authors" },
      { labelKey: "pageSettings", label: "Page settings", href: "/admin/blog/page-settings" },
    ],
  },
  {
    labelKey: "newsPage",
    label: "Newsroom",
    icon: Megaphone,
    module: "blog",
    children: [
      { labelKey: "posts", label: "Posts", href: "/admin/blog/news" },
      { labelKey: "categories", label: "Categories", href: "/admin/blog/news/categories" },
    ],
  },
  {
    labelKey: "careers",
    label: "Careers",
    icon: Building2,
    module: "careers",
    children: [
      { labelKey: "jobOpenings", label: "Job Openings", href: "/admin/careers/openings" },
      { labelKey: "applications", label: "Applications", href: "/admin/careers/applications" },
      { labelKey: "careersOptions", label: "Filters & options", href: "/admin/careers/options" },
      { labelKey: "pageSettings", label: "Page settings", href: "/admin/careers/page-settings" },
    ],
  },
  {
    labelKey: "mediaLibrary",
    label: "Media Library",
    href: "/admin/media",
    icon: Image,
    module: "media",
  },
  {
    labelKey: "formsLeads",
    label: "Forms & Leads",
    icon: ClipboardList,
    module: "forms",
    badge: "leadsUnread",
    children: [
      { labelKey: "contact", label: "Contact", href: "/admin/forms/contact", badge: "leadsUnread" },
      { labelKey: "quoteRequests", label: "Quote Requests", href: "/admin/forms/quotes" },
      { labelKey: "newsletter", label: "Newsletter", href: "/admin/forms/newsletter" },
    ],
  },
  {
    labelKey: "customers",
    label: "Customers",
    icon: UsersRound,
    module: "customers",
    children: [
      { labelKey: "customersList", label: "Customers", href: "/admin/customers" },
      { labelKey: "orders", label: "Orders", href: "/admin/orders" },
    ],
  },
  {
    labelKey: "usersPermissions",
    label: "Users & Permissions",
    icon: Users,
    module: "users",
    children: [
      { labelKey: "users", label: "Users", href: "/admin/users" },
      { labelKey: "roles", label: "Roles", href: "/admin/users/roles" },
    ],
  },
  {
    labelKey: "accessControl",
    label: "Access Control",
    icon: Shield,
    superAdminOnly: true,
    children: [
      {
        labelKey: "accessRolesMatrix",
        label: "Roles & Matrix",
        href: "/admin/access-control",
      },
      {
        labelKey: "accessUserOverrides",
        label: "User Overrides",
        href: "/admin/access-control/users",
      },
      {
        labelKey: "accessApprovals",
        label: "Approvals",
        href: "/admin/access-control/approvals",
      },
    ],
  },
  {
    labelKey: "settings",
    label: "Settings",
    icon: Settings,
    module: "settings",
    children: [
      { labelKey: "general", label: "General", href: "/admin/settings/general" },
      { labelKey: "localization", label: "Localization", href: "/admin/settings/localization" },
      { labelKey: "languages", label: "Languages", href: "/admin/settings/languages" },
      { labelKey: "socialNetworks", label: "Social Networks", href: "/admin/settings/social" },
      { labelKey: "privacySettings", label: "Privacy", href: "/admin/settings/privacy" },
      { labelKey: "integrations", label: "Integrations", href: "/admin/settings/integrations" },
      { labelKey: "gateways", label: "Gateways", href: "/admin/settings/gateways", module: "payments" },
      { labelKey: "emailTemplates", label: "Email Templates", href: "/admin/settings/email-templates" },
      { labelKey: "emailOutbox", label: "Email outbox", href: "/admin/settings/email-outbox" },
      { labelKey: "analytics", label: "Analytics", href: "/admin/settings/analytics" },
      { labelKey: "backups", label: "Backups", href: "/admin/settings/backups" },
    ],
  },
  {
    labelKey: "auditLogs",
    label: "Logs",
    href: "/admin/audit-logs",
    icon: History,
    module: "audit_logs",
    superAdminOnly: true,
  },
];

export function getBreadcrumbs(pathname: string): {
  labelKey?: string;
  label: string;
  href?: string;
}[] {
  const crumbs: { labelKey?: string; label: string; href?: string }[] = [
    { labelKey: "admin", label: "Admin", href: "/admin/dashboard" },
  ];

  for (const group of adminNavigation) {
    if (group.href === pathname) {
      crumbs.push({ labelKey: group.labelKey, label: group.label });
      return crumbs;
    }
    const children = group.children ?? [];
    const exactChild = children.find((c) => c.href === pathname);
    if (exactChild) {
      crumbs.push({ labelKey: group.labelKey, label: group.label });
      crumbs.push({ labelKey: exactChild.labelKey, label: exactChild.label });
      return crumbs;
    }
    for (const child of children) {
      if (child.href && pathname.startsWith(child.href + "/")) {
        // Skip if another sibling is a longer exact/prefix match
        const siblingBetter = children.some(
          (other) =>
            other !== child &&
            other.href &&
            (pathname === other.href ||
              pathname.startsWith(other.href + "/")) &&
            (other.href?.length ?? 0) > (child.href?.length ?? 0)
        );
        if (siblingBetter) continue;
        crumbs.push({ labelKey: group.labelKey, label: group.label });
        crumbs.push({
          labelKey: child.labelKey,
          label: child.label,
          href: child.href,
        });
        crumbs.push({ labelKey: "edit", label: "Edit" });
        return crumbs;
      }
    }
  }

  if (pathname === "/admin/profile") {
    crumbs.push({ labelKey: "profile", label: "Profile" });
  }

  return crumbs;
}
