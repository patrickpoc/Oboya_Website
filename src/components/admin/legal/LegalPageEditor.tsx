"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { EditorGuard, ErrorState, FormSkeleton } from "@/components/admin/common";
import { LocaleFieldTabs } from "@/components/admin/forms/LocaleFieldTabs";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { PendingChangeBanner } from "@/components/admin/approvals/PendingChangeBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";
import type {
  LegalBlock,
  LegalContactContent,
  LegalLocaleContent,
  LegalPageKind,
  LegalPageSettings,
  LegalSectionContent,
} from "@/lib/cms/repositories/legal-pages-repository";
import type { CmsLocale } from "@/lib/cms/types";

const BLOCK_LABEL = {
  p: "blockParagraph",
  h3: "blockHeading",
  ul: "blockBullets",
  letters: "blockLetters",
  contact: "blockContact",
} as const;

const CONTACT_FIELDS: (keyof LegalContactContent)[] = [
  "company",
  "headquarters",
  "website",
  "legalEntity",
  "registeredAddress",
  "registrationNumber",
  "privacyEmail",
];

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

function newBlock(type: LegalBlock["type"]): LegalBlock {
  if (type === "ul" || type === "letters") return { type, items: [""] };
  if (type === "contact") return { type };
  return { type, text: "" };
}

export function LegalPageEditor({ kind }: { kind: LegalPageKind }) {
  const t = useTranslations(`admin.website.${kind}`);
  const tl = useTranslations("admin.website.legal");
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<LegalPageSettings | null>(null);
  const [saved, setSaved] = useState("");
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notifyPending = usePendingApprovalNotice();
  const uid = useId();
  const fid = (...parts: (string | number)[]) => `${uid}-${parts.join("-")}`;
  const url = `/api/cms/legal-pages/${kind}`;

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch(`${url}?forEdit=1`, { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      const data = (await res.json()) as LegalPageSettings;
      setSettings(data);
      setSaved(JSON.stringify(data));
    } catch {
      setLoadFailed(true);
      toast.error(tl("loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [url, tl, tCommon]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; the loader sets loading state before awaiting the API
    void load();
  }, [load]);

  const validate = (s: LegalPageSettings): string | null => {
    for (const loc of Object.keys(s.locales) as CmsLocale[]) {
      const sections = s.locales[loc].sections;
      if (sections.length === 0) return tl("errorNoSections", { locale: loc });
      const bad = sections.findIndex((x) => !x.title.trim());
      if (bad >= 0) return tl("errorEmptyTitle", { locale: loc, index: bad + 1 });
    }
    return null;
  };

  const handleSave = async () => {
    if (!settings) return;
    const invalid = validate(settings);
    setError(invalid);
    if (invalid) return;
    setSaving(true);
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: settings.updatedAt }),
      });
      const data = await res.json().catch(() => null);
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (data) {
        const next = withoutApprovalMeta(data) as LegalPageSettings;
        setSettings(next);
        setSaved(JSON.stringify(next));
      }
      if (!notifyPending(data)) toast.success(tl("saved"));
    } catch {
      toast.error(tl("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <FormSkeleton />;
  if (loadFailed || !settings) {
    return <ErrorState message={tCommon("editorLoadFailed")} onRetry={() => void load()} />;
  }

  const dirty = JSON.stringify(settings) !== saved;
  const doc = settings.locales[locale];
  const patchDoc = (p: Partial<LegalLocaleContent>) =>
    setSettings({ ...settings, locales: { ...settings.locales, [locale]: { ...doc, ...p } } });
  const patchSection = (i: number, section: LegalSectionContent) =>
    patchDoc({ sections: doc.sections.map((s, idx) => (idx === i ? section : s)) });

  const iconButton = (label: string, onClick: () => void, icon: React.ReactNode, disabled = false) => (
    <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      {icon}
    </Button>
  );

  const blockEditor = (si: number, section: LegalSectionContent, bi: number, block: LegalBlock) => {
    const setBlock = (b: LegalBlock) =>
      patchSection(si, { ...section, blocks: section.blocks.map((x, i) => (i === bi ? b : x)) });
    return (
      <div key={bi} className="space-y-2 rounded-md border bg-muted/20 p-3">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={fid("b", si, bi)}>{tl(BLOCK_LABEL[block.type])}</Label>
          <div className="flex">
            {iconButton(tl("moveUp"), () => patchSection(si, { ...section, blocks: move(section.blocks, bi, bi - 1) }), <ArrowUp className="size-4" />, bi === 0)}
            {iconButton(tl("moveDown"), () => patchSection(si, { ...section, blocks: move(section.blocks, bi, bi + 1) }), <ArrowDown className="size-4" />, bi === section.blocks.length - 1)}
            {iconButton(tl("removeBlock"), () => patchSection(si, { ...section, blocks: section.blocks.filter((_, i) => i !== bi) }), <Trash2 className="size-4" />)}
          </div>
        </div>
        {block.type === "h3" ? (
          <Input id={fid("b", si, bi)} value={block.text} onChange={(e) => setBlock({ type: "h3", text: e.target.value })} />
        ) : block.type === "p" ? (
          <Textarea id={fid("b", si, bi)} rows={4} value={block.text} onChange={(e) => setBlock({ type: "p", text: e.target.value })} />
        ) : block.type === "contact" ? (
          <p className="text-xs text-muted-foreground">{tl("contactBlockHint")}</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">{tl("listHint")}</p>
            <Textarea
              id={fid("b", si, bi)}
              rows={5}
              value={block.items.join("\n")}
              onChange={(e) => setBlock({ type: block.type, items: e.target.value.split("\n") })}
            />
          </>
        )}
      </div>
    );
  };

  return (
    <Can module="website" action="edit" fallback={<AccessDenied />}>
      <div>
        <AdminPageHeader title={t("title")} description={t("description")} />
        <PendingChangeBanner entityType={kind} entityId={kind} />

        <div className="grid max-w-3xl gap-6">
          <LocaleFieldTabs value={locale} onChange={setLocale}>
            {() => (
              <div className="grid gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>{tl("pageIntro")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor={fid("heroTitle")}>{tl("heroTitle")}</Label>
                      <Input id={fid("heroTitle")} value={doc.heroTitle} onChange={(e) => patchDoc({ heroTitle: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={fid("heroBody")}>{tl("heroBody")}</Label>
                      <Textarea id={fid("heroBody")} rows={4} value={doc.heroBody} onChange={(e) => patchDoc({ heroBody: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={fid("updated")}>{tl("updated")}</Label>
                      <p className="text-xs text-muted-foreground">{tl("updatedHint")}</p>
                      <Input id={fid("updated")} value={doc.updated} onChange={(e) => patchDoc({ updated: e.target.value })} />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{tl("introSection")}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {doc.intro.map((paragraph, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <Textarea
                          aria-label={tl("introSection")}
                          rows={3}
                          value={paragraph}
                          onChange={(e) => patchDoc({ intro: doc.intro.map((p, idx) => (idx === i ? e.target.value : p)) })}
                        />
                        {iconButton(tl("removeBlock"), () => patchDoc({ intro: doc.intro.filter((_, idx) => idx !== i) }), <Trash2 className="size-4" />)}
                      </div>
                    ))}
                    <Button type="button" variant="outline" className="rounded-full" onClick={() => patchDoc({ intro: [...doc.intro, ""] })}>
                      <Plus className="size-4" /> {tl("addParagraph")}
                    </Button>
                  </CardContent>
                </Card>

                <h2 className="text-base font-semibold">{tl("sections")}</h2>
                {doc.sections.map((section, si) => (
                  <Card key={si}>
                    <CardHeader className="flex-row items-center justify-between gap-2">
                      <CardTitle>{tl("section", { index: si + 1 })}</CardTitle>
                      <div className="flex">
                        {iconButton(tl("moveUp"), () => patchDoc({ sections: move(doc.sections, si, si - 1) }), <ArrowUp className="size-4" />, si === 0)}
                        {iconButton(tl("moveDown"), () => patchDoc({ sections: move(doc.sections, si, si + 1) }), <ArrowDown className="size-4" />, si === doc.sections.length - 1)}
                        {iconButton(tl("removeSection"), () => patchDoc({ sections: doc.sections.filter((_, i) => i !== si) }), <Trash2 className="size-4" />)}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor={fid("st", si)}>{tl("sectionTitle")}</Label>
                        <Input id={fid("st", si)} value={section.title} onChange={(e) => patchSection(si, { ...section, title: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={fid("sid", si)}>{tl("anchorId")}</Label>
                        <p className="text-xs text-muted-foreground">{tl("anchorIdHint")}</p>
                        <Input
                          id={fid("sid", si)}
                          value={section.id ?? ""}
                          onChange={(e) => patchSection(si, { ...section, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 60) || undefined })}
                        />
                      </div>
                      {section.blocks.map((block, bi) => blockEditor(si, section, bi, block))}
                      <div className="flex flex-wrap gap-2">
                        {(["p", "h3", "ul", "letters", "contact"] as const).map((type) => (
                          <Button
                            key={type}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-full"
                            onClick={() => patchSection(si, { ...section, blocks: [...section.blocks, newBlock(type)] })}
                          >
                            <Plus className="size-3.5" /> {tl(BLOCK_LABEL[type])}
                          </Button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit rounded-full"
                  onClick={() => patchDoc({ sections: [...doc.sections, { title: "", blocks: [] }] })}
                >
                  <Plus className="size-4" /> {tl("addSection")}
                </Button>

                <Card>
                  <CardHeader>
                    <CardTitle>{tl("footerNote")}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Textarea aria-label={tl("footerNote")} rows={3} value={doc.footerNote} onChange={(e) => patchDoc({ footerNote: e.target.value })} />
                  </CardContent>
                </Card>
              </div>
            )}
          </LocaleFieldTabs>

          <Card>
            <CardHeader>
              <CardTitle>{tl("contactSection")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {CONTACT_FIELDS.map((key) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={fid("c", key)}>{tl(key)}</Label>
                  <Input
                    id={fid("c", key)}
                    value={settings.contact[key]}
                    onChange={(e) => setSettings({ ...settings, contact: { ...settings.contact, [key]: e.target.value } })}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">{tl("empty")}</p>
          {error ? (
            <p role="alert" className="text-sm font-medium text-oboya-orange">
              {error}
            </p>
          ) : null}
          <EditorGuard
            dirty={dirty}
            saving={saving}
            saveLabel={tl("save")}
            onSave={() => void handleSave()}
            onDiscard={() => setSettings(JSON.parse(saved) as LegalPageSettings)}
          />
        </div>
      </div>
    </Can>
  );
}
