"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { DataTable } from "@/components/admin/data-table/DataTable";
import { FormDrawer } from "@/components/admin/forms/FormDrawer";
import {
  LocaleFieldTabs,
  emptyLocalizedString,
} from "@/components/admin/forms/LocaleFieldTabs";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { EmptyState, StatusPill, TableSkeleton } from "@/components/admin/common";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePermission } from "@/contexts/AdminContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  CmsFaqCategory,
  CmsFaqItem,
} from "@/lib/cms/repositories/faqs-repository";
import type { FaqsPageSettings } from "@/lib/cms/repositories/faqs-page-settings";
import type { CmsLocale } from "@/lib/cms/types";
import { cn } from "@/lib/utils";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";

type DrawerMode = "category" | "faq" | null;

async function persistCategory(category: CmsFaqCategory) {
  const res = await fetch("/api/cms/faqs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "category", data: category }),
  });
  if (!res.ok) throw new Error("saveCategoryFailed");
  return (await res.json().catch(() => null)) as unknown;
}

async function persistPage(page: FaqsPageSettings) {
  const res = await fetch("/api/cms/faqs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "page", data: page }),
  });
  if (!res.ok) throw new Error("saveHeroFailed");
  return (await res.json().catch(() => null)) as unknown;
}

async function persistFaq(faq: CmsFaqItem) {
  const res = await fetch("/api/cms/faqs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "faq", data: faq }),
  });
  if (!res.ok) throw new Error("saveFaqFailed");
  return (await res.json().catch(() => null)) as unknown;
}

async function removeCategory(id: string) {
  const res = await fetch(`/api/cms/faqs?type=category&id=${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("deleteCategoryFailed");
  return (await res.json().catch(() => null)) as unknown;
}

async function removeFaq(id: string) {
  const res = await fetch(`/api/cms/faqs?type=faq&id=${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("deleteFaqFailed");
  return (await res.json().catch(() => null)) as unknown;
}

export default function FaqsAdminPage() {
  const t = useTranslations("admin.website.faqs");
  const tCommon = useTranslations("admin.common");
  const [categories, setCategories] = useState<CmsFaqCategory[]>([]);
  const [faqs, setFaqs] = useState<CmsFaqItem[]>([]);
  const [page, setPage] = useState<FaqsPageSettings | null>(null);
  const [locale, setLocale] = useState<CmsLocale>("en");
  const [drawerMode, setDrawerMode] = useState<DrawerMode>(null);
  const [editingCategory, setEditingCategory] = useState<CmsFaqCategory | null>(
    null
  );
  const [editingFaq, setEditingFaq] = useState<CmsFaqItem | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const notifyPending = usePendingApprovalNotice();
  const canDelete = usePermission("website", "delete");
  const [pendingDelete, setPendingDelete] = useState<
    { kind: "faq" | "category"; id: string; label: string; count: number } | null
  >(null);

  const refresh = async () => {
    const res = await fetch("/api/cms/faqs?forEdit=1");
    if (!res.ok) throw new Error(t("loadFailedError"));
    const data = (await res.json()) as {
      categories: CmsFaqCategory[];
      faqs: CmsFaqItem[];
      page?: FaqsPageSettings;
    };
    if (data.page) setPage(data.page);
    setCategories(Array.isArray(data.categories) ? data.categories : []);
    setFaqs(Array.isArray(data.faqs) ? data.faqs : []);
  };

  useEffect(() => {
    void (async () => {
      try {
        await refresh();
      } catch {
        toast.error(t("loadFailed"));
      } finally {
        setLoading(false);
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load only; refresh is recreated every render
  }, []);

  const editingCategoryDraft = editingCategory;

  const filteredFaqs = useMemo(() => {
    if (categoryFilter === "all") return faqs;
    return faqs.filter((f) => f.categoryId === categoryFilter);
  }, [faqs, categoryFilter]);

  const tableRows = useMemo(
    () =>
      filteredFaqs.map((faq) => ({
        ...faq,
        questionText: faq.question.en || "",
      })),
    [filteredFaqs]
  );

  const categoryName = (id: string) =>
    categories.find((c) => c.id === id)?.title.en || id;

  const openNewCategory = () => {
    const id = `category-${Date.now()}`;
    const category: CmsFaqCategory = {
      id,
      slug: id,
      title: emptyLocalizedString(),
      order: categories.length + 1,
    };
    setCategories((prev) => [...prev, category]);
    setEditingCategory(category);
    setDrawerMode("category");
  };

  const openEditCategory = (id: string) => {
    const category = categories.find((c) => c.id === id);
    if (!category) return;
    setEditingCategory({ ...category });
    setDrawerMode("category");
  };

  const openNewFaq = () => {
    const categoryId =
      categoryFilter !== "all" ? categoryFilter : categories[0]?.id ?? "products";
    const faq: CmsFaqItem = {
      id: `faq-${Date.now()}`,
      categoryId,
      question: emptyLocalizedString(),
      answer: emptyLocalizedString(),
      keywords: [],
      order: faqs.filter((f) => f.categoryId === categoryId).length + 1,
      status: "draft",
    };
    setEditingFaq(faq);
    setDrawerMode("faq");
  };

  const openEditFaq = (faq: CmsFaqItem) => {
    setEditingFaq({ ...faq });
    setDrawerMode("faq");
  };

  const closeDrawer = () => {
    setDrawerMode(null);
    setEditingCategory(null);
    setEditingFaq(null);
  };

  const handleSaveHero = async () => {
    if (!page) return;
    try {
      const payload = await persistPage(page);
      await refresh();
      if (!notifyPending(payload)) toast.success(t("heroSaved"));
    } catch {
      toast.error(t("heroSaveFailed"));
    }
  };

  const handleSaveCategory = async () => {
    if (!editingCategoryDraft) return;
    try {
      const payload = await persistCategory(editingCategoryDraft);
      await refresh();
      if (!notifyPending(payload)) toast.success(t("categorySaved"));
      closeDrawer();
    } catch {
      toast.error(t("saveCategoryFailed"));
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      const payload = await removeCategory(id);
      await refresh();
      if (!notifyPending(payload)) toast.success(t("categoryDeleted"));
      if (editingCategoryDraft?.id === id) closeDrawer();
    } catch {
      toast.error(t("deleteCategoryFailed"));
    }
  };

  const askDeleteFaq = (faq: CmsFaqItem) =>
    setPendingDelete({
      kind: "faq",
      id: faq.id,
      label: faq.question.en || t("untitledFaq"),
      count: 0,
    });

  const askDeleteCategory = (category: CmsFaqCategory) =>
    setPendingDelete({
      kind: "category",
      id: category.id,
      label: category.title.en || category.slug,
      count: faqs.filter((f) => f.categoryId === category.id).length,
    });

  const confirmDelete = async () => {
    const target = pendingDelete;
    if (!target) return;
    setPendingDelete(null);
    if (target.kind === "faq") await handleDeleteFaq(target.id);
    else await handleDeleteCategory(target.id);
  };

  const handleSaveFaq = async () => {
    if (!editingFaq) return;
    try {
      const payload = await persistFaq(editingFaq);
      await refresh();
      if (!notifyPending(payload)) toast.success(t("faqSaved"));
      closeDrawer();
    } catch {
      toast.error(t("saveFaqFailed"));
    }
  };

  const handleDeleteFaq = async (id: string) => {
    try {
      const payload = await removeFaq(id);
      await refresh();
      if (!notifyPending(payload)) toast.success(t("faqDeleted"));
      if (editingFaq?.id === id) closeDrawer();
    } catch {
      toast.error(t("deleteFaqFailed"));
    }
  };

  const faqColumns = [
    {
      key: "question",
      header: t("question"),
      sortable: true,
      cell: (row: CmsFaqItem) => (
        <span className="line-clamp-2 font-medium">
          {row.question.en || t("untitledFaq")}
        </span>
      ),
    },
    {
      key: "categoryId",
      header: tCommon("category"),
      cell: (row: CmsFaqItem) => (
        <span className="text-muted-foreground">{categoryName(row.categoryId)}</span>
      ),
    },
    {
      key: "order",
      header: t("orderCol"),
      sortable: true,
      cell: (row: CmsFaqItem) => row.order,
    },
    {
      key: "status",
      header: tCommon("status"),
      cell: (row: CmsFaqItem) => (
        <StatusPill tone={row.status === "published" ? "success" : "warning"}>
          {row.status === "published" || row.status === "draft" ? tCommon(row.status) : row.status}
        </StatusPill>
      ),
    },
    ...(canDelete
      ? [
          {
            key: "actions",
            header: "",
            cell: (row: CmsFaqItem) => (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  askDeleteFaq(row);
                }}
                aria-label={t("deleteFaqAria")}
              >
                <Trash2 className="size-3.5" />
              </Button>
            ),
          },
        ]
      : []),
  ];

  if (loading) {
    return <TableSkeleton />;
  }

  return (
    <Can
      module="website"
      action="view"
      fallback={<AccessDenied />}
    >
      <div>
        <AdminPageHeader
          title={t("title")}
          description={t("description")}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={openNewCategory}
                className="gap-1.5 rounded-full"
              >
                <Plus className="size-4" />
                {t("addCategory")}
              </Button>
              <Button
                onClick={openNewFaq}
                className="gap-1.5 rounded-full bg-oboya-green text-white hover:bg-oboya-green/90"
              >
                <Plus className="size-4" />
                {t("newFaq")}
              </Button>
            </div>
          }
        />

        {page ? (
          <Card className="mb-6 max-w-3xl">
            <CardHeader>
              <CardTitle>{t("heroSection")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <LocaleFieldTabs value={locale} onChange={setLocale}>
                {(loc) => (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>{t("heroTitle")}</Label>
                      <Input
                        value={page.heroTitle[loc]}
                        onChange={(e) =>
                          setPage({ ...page, heroTitle: { ...page.heroTitle, [loc]: e.target.value } })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("heroSubtitle")}</Label>
                      <Textarea
                        rows={2}
                        value={page.heroSubtitle[loc]}
                        onChange={(e) =>
                          setPage({
                            ...page,
                            heroSubtitle: { ...page.heroSubtitle, [loc]: e.target.value },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </LocaleFieldTabs>
              <Can module="website" action="edit">
                <Button
                  onClick={() => void handleSaveHero()}
                  className="rounded-full bg-oboya-green text-white hover:bg-oboya-green/90"
                >
                  {t("saveHero")}
                </Button>
              </Can>
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(240px,280px)_1fr]">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Categories</CardTitle>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {categories.map((category) => (
                <div
                  key={category.id}
                  className="flex items-center gap-1 px-2 py-1 hover:bg-muted/40"
                >
                  <button
                    type="button"
                    onClick={() => openEditCategory(category.id)}
                    className="flex flex-1 items-center justify-between px-2 py-2 text-left text-sm"
                  >
                    <span className="font-medium">
                      {category.title.en || category.slug}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      #{category.order}
                    </span>
                  </button>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0 text-destructive"
                      onClick={() => askDeleteCategory(category)}
                      aria-label={t("deleteCategoryAria")}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategoryFilter("all")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  categoryFilter === "all"
                    ? "bg-oboya-blue-dark text-white"
                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                )}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setCategoryFilter(category.id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    categoryFilter === category.id
                      ? "bg-oboya-blue-dark text-white"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  )}
                >
                  {category.title.en || category.slug}
                </button>
              ))}
            </div>

            <DataTable
              data={tableRows}
              columns={faqColumns}
              searchKey="questionText"
              searchPlaceholder={t("searchPlaceholder")}
              getRowId={(row) => row.id}
              onRowClick={(row) => openEditFaq(row)}
              pageSize={12}
              emptyState={<EmptyState title={t("emptyCategory")} />}
            />
          </div>
        </div>

        <FormDrawer
          open={drawerMode === "category" && !!editingCategoryDraft}
          onClose={closeDrawer}
          title={t("editCategory")}
          description={t("editCategoryDesc")}
          footer={
            <div className="flex gap-2">
              <Button
                onClick={handleSaveCategory}
                className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
              >
                {t("saveCategory")}
              </Button>
              {editingCategoryDraft && canDelete && (
                <Button
                  variant="outline"
                  onClick={() => askDeleteCategory(editingCategoryDraft)}
                  className="gap-1.5 rounded-full text-destructive"
                >
                  <Trash2 className="size-4" />
                  {tCommon("delete")}
                </Button>
              )}
            </div>
          }
        >
          {editingCategoryDraft && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{tCommon("slug")}</Label>
                  <Input
                    value={editingCategoryDraft.slug}
                    onChange={(e) =>
                      setEditingCategory({
                        ...editingCategoryDraft,
                        slug: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("order")}</Label>
                  <Input
                    type="number"
                    value={editingCategoryDraft.order}
                    onChange={(e) =>
                      setEditingCategory({
                        ...editingCategoryDraft,
                        order: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
              </div>

              <LocaleFieldTabs value={locale} onChange={setLocale}>
                {(loc) => (
                  <div className="space-y-1.5">
                    <Label>{tCommon("title")}</Label>
                    <Input
                      value={editingCategoryDraft.title[loc]}
                      onChange={(e) =>
                        setEditingCategory({
                          ...editingCategoryDraft,
                          title: {
                            ...editingCategoryDraft.title,
                            [loc]: e.target.value,
                          },
                        })
                      }
                    />
                  </div>
                )}
              </LocaleFieldTabs>
            </div>
          )}
        </FormDrawer>

        <FormDrawer
          open={drawerMode === "faq" && !!editingFaq}
          onClose={closeDrawer}
          title={editingFaq?.question.en ? t("editFaq") : t("newFaq")}
          description={t("faqDrawerDesc")}
          width="lg"
          footer={
            <div className="flex gap-2">
              <Button
                onClick={handleSaveFaq}
                className="rounded-full bg-oboya-green hover:bg-oboya-green/90"
              >
                {t("saveFaq")}
              </Button>
              {editingFaq && canDelete && (
                <Button
                  variant="outline"
                  onClick={() => askDeleteFaq(editingFaq)}
                  className="gap-1.5 rounded-full text-destructive"
                >
                  <Trash2 className="size-4" />
                  {tCommon("delete")}
                </Button>
              )}
            </div>
          }
        >
          {editingFaq && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{tCommon("category")}</Label>
                  <select
                    value={editingFaq.categoryId}
                    onChange={(e) =>
                      setEditingFaq({ ...editingFaq, categoryId: e.target.value })
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                  >
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.title.en || category.slug}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>{t("order")}</Label>
                  <Input
                    type="number"
                    value={editingFaq.order}
                    onChange={(e) =>
                      setEditingFaq({
                        ...editingFaq,
                        order: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>{tCommon("status")}</Label>
                <select
                  value={editingFaq.status}
                  onChange={(e) =>
                    setEditingFaq({
                      ...editingFaq,
                      status: e.target.value as CmsFaqItem["status"],
                    })
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
                >
                  <option value="published">{tCommon("published")}</option>
                  <option value="draft">{tCommon("draft")}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label>{t("keywords")}</Label>
                <Input
                  value={editingFaq.keywords.join(", ")}
                  onChange={(e) =>
                    setEditingFaq({
                      ...editingFaq,
                      keywords: e.target.value
                        .split(",")
                        .map((k) => k.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder={t("tagsPlaceholder")}
                />
              </div>

              <LocaleFieldTabs value={locale} onChange={setLocale}>
                {(loc) => (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label>{t("question")}</Label>
                      <Input
                        value={editingFaq.question[loc]}
                        onChange={(e) =>
                          setEditingFaq({
                            ...editingFaq,
                            question: {
                              ...editingFaq.question,
                              [loc]: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t("answer")}</Label>
                      <Textarea
                        rows={5}
                        value={editingFaq.answer[loc]}
                        onChange={(e) =>
                          setEditingFaq({
                            ...editingFaq,
                            answer: {
                              ...editingFaq.answer,
                              [loc]: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </LocaleFieldTabs>
            </div>
          )}
        </FormDrawer>

        <Dialog
          open={!!pendingDelete}
          onOpenChange={(open) => {
            if (!open) setPendingDelete(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {pendingDelete?.kind === "category"
                  ? t("deleteCategoryTitle")
                  : t("deleteFaqTitle")}
              </DialogTitle>
              <DialogDescription>
                {pendingDelete?.kind === "category"
                  ? t("deleteCategoryConfirm", {
                      name: pendingDelete.label,
                      count: pendingDelete.count,
                    })
                  : t("deleteFaqConfirm", { question: pendingDelete?.label ?? "" })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPendingDelete(null)}>
                {tCommon("cancel")}
              </Button>
              <Button variant="destructive" onClick={() => void confirmDelete()}>
                {tCommon("delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Can>
  );
}
