"use client";

import type { Dispatch, SetStateAction } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ImageField } from "@/components/admin/media/ImageField";
import {
  AddButton,
  EnabledSwitch,
  ListItem,
  LocField,
  SectionCard,
  TextField,
  emptyLoc,
  moveItem,
  newItemId,
} from "@/components/admin/about/AboutFormParts";
import type {
  AboutMediaImage,
  AboutOrderableSectionId,
  AboutPageSettings,
  AboutSectionId,
} from "@/lib/cms/repositories/about-page-repository";
import type { CmsLocale } from "@/lib/cms/types";

type Props = {
  settings: AboutPageSettings;
  setSettings: Dispatch<SetStateAction<AboutPageSettings>>;
  locale: CmsLocale;
};

const selectClass = "h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm";

export function OtherSectionsEditor({ settings, setSettings, locale }: Props) {
  const t = useTranslations("admin.website.about.other");
  const tCommon = useTranslations("admin.common");

  /** Edits a deep copy of the settings (plain JSON). */
  const edit = (fn: (draft: AboutPageSettings) => void) =>
    setSettings((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });

  const toggle = (id: AboutSectionId) => (
    <EnabledSwitch
      checked={settings.sections[id]?.enabled !== false}
      onChange={(enabled) => edit((d) => void (d.sections[id] = { enabled }))}
    />
  );

  const imageBlock = (
    label: string,
    image: AboutMediaImage,
    update: (next: AboutMediaImage) => void
  ) => (
    <div className="space-y-3">
      <ImageField label={label} value={image.src} onChange={(src) => update({ ...image, src })} />
      <LocField label={t("imageAlt")} value={image.alt} locale={locale} onChange={(alt) => update({ ...image, alt })} />
    </div>
  );

  const order = settings.sectionOrder;
  const { hero, institutionalImage, callout, culture, timeline, mission, vision, people, honors, labels, meta } = settings;

  const missionBlock = (key: "mission" | "vision", block: AboutPageSettings["mission"]) => (
    <SectionCard title={t(key)}>
      {toggle(key)}
      <LocField label={t("eyebrow")} value={block.eyebrow} locale={locale} onChange={(v) => edit((d) => void (d[key].eyebrow = v))} />
      <LocField label={tCommon("title")} value={block.title} locale={locale} onChange={(v) => edit((d) => void (d[key].title = v))} />
      <LocField label={t("body")} value={block.body} locale={locale} multiline onChange={(v) => edit((d) => void (d[key].body = v))} />
      <p className="text-sm font-medium">{t("images")}</p>
      {block.images.map((image, i) => (
        <ListItem
          key={image.id ?? i}
          index={i}
          count={block.images.length}
          onMove={(to) => edit((d) => void (d[key].images = moveItem(d[key].images, i, to)))}
          onRemove={() => edit((d) => void d[key].images.splice(i, 1))}
        >
          {imageBlock(tCommon("image"), image, (next) => edit((d) => void (d[key].images[i] = next)))}
        </ListItem>
      ))}
      <AddButton onClick={() => edit((d) => void d[key].images.push({ id: `${key}-image-${Date.now().toString(36)}`, src: "", alt: emptyLoc() }))} />
    </SectionCard>
  );

  return (
    <>
      <SectionCard title={t("order")} note={t("orderHint")}>
        {order.map((id: AboutOrderableSectionId, i) => (
          <div key={id} className="flex items-center gap-2">
            <div className="flex-1">{toggle(id)}</div>
            <span className="w-40 text-sm">{t(`sections.${id}`)}</span>
            <Button type="button" variant="outline" size="icon" aria-label={t("moveUp")} disabled={i === 0} onClick={() => edit((d) => void (d.sectionOrder = moveItem(d.sectionOrder, i, i - 1)))}>
              <ArrowUp className="size-4" />
            </Button>
            <Button type="button" variant="outline" size="icon" aria-label={t("moveDown")} disabled={i === order.length - 1} onClick={() => edit((d) => void (d.sectionOrder = moveItem(d.sectionOrder, i, i + 1)))}>
              <ArrowDown className="size-4" />
            </Button>
          </div>
        ))}
      </SectionCard>

      <SectionCard title={t("hero")}>
        {toggle("hero")}
        <LocField label={t("heroEyebrow")} value={hero.eyebrow} locale={locale} onChange={(v) => edit((d) => void (d.hero.eyebrow = v))} />
        <LocField label={t("heroTitle")} value={hero.title} locale={locale} onChange={(v) => edit((d) => void (d.hero.title = v))} />
        <LocField label={t("heroBody")} value={hero.body} locale={locale} multiline onChange={(v) => edit((d) => void (d.hero.body = v))} />
        <LocField label={t("metaTitle")} value={meta.title} locale={locale} onChange={(v) => edit((d) => void (d.meta.title = v))} />
        <LocField label={t("metaDescription")} value={meta.description} locale={locale} multiline onChange={(v) => edit((d) => void (d.meta.description = v))} />
      </SectionCard>

      <SectionCard title={t("institutional")}>
        {toggle("institutionalImage")}
        {imageBlock(tCommon("image"), institutionalImage, (next) => edit((d) => void (d.institutionalImage = next)))}
      </SectionCard>

      <SectionCard title={t("callout")}>
        {toggle("callout")}
        <p className="text-sm font-medium">{t("segments")}</p>
        {callout.segments.map((seg, i) => (
          <ListItem
            key={seg.id ?? i}
            index={i}
            count={callout.segments.length}
            onMove={(to) => edit((d) => void (d.callout.segments = moveItem(d.callout.segments, i, to)))}
            onRemove={() => edit((d) => void d.callout.segments.splice(i, 1))}
          >
            <LocField label={t("segmentText")} value={seg.text} locale={locale} onChange={(v) => edit((d) => void (d.callout.segments[i].text = v))} />
            <div className="space-y-1.5">
              <Label htmlFor={`about-seg-tone-${i}`}>{t("segmentTone")}</Label>
              <select
                id={`about-seg-tone-${i}`}
                className={selectClass}
                value={seg.tone}
                onChange={(e) => edit((d) => void (d.callout.segments[i].tone = e.target.value as "green" | "white"))}
              >
                <option value="green">{t("toneGreen")}</option>
                <option value="white">{t("toneWhite")}</option>
              </select>
            </div>
            <EnabledSwitch label={t("breakBefore")} checked={Boolean(seg.breakBefore)} onChange={(v) => edit((d) => void (d.callout.segments[i].breakBefore = v))} />
          </ListItem>
        ))}
        <AddButton onClick={() => edit((d) => void d.callout.segments.push({ id: `segment-${Date.now().toString(36)}`, text: emptyLoc(), tone: "green" }))} />
        <LocField label={t("calloutBody")} value={callout.body} locale={locale} multiline onChange={(v) => edit((d) => void (d.callout.body = v))} />
      </SectionCard>

      <SectionCard title={t("culture")}>
        {toggle("culture")}
        <LocField label={t("cultureTitle")} value={culture.title} locale={locale} onChange={(v) => edit((d) => void (d.culture.title = v))} />
        <LocField label={t("cultureEyebrow")} value={culture.eyebrow} locale={locale} onChange={(v) => edit((d) => void (d.culture.eyebrow = v))} />
        {imageBlock(t("cultureFallbackImage"), culture.fallbackImage, (next) => edit((d) => void (d.culture.fallbackImage = next)))}
        {culture.items.map((item, i) => (
          <ListItem
            key={item.id}
            index={i}
            count={culture.items.length}
            onMove={(to) => edit((d) => void (d.culture.items = moveItem(d.culture.items, i, to)))}
            onRemove={() => edit((d) => void d.culture.items.splice(i, 1))}
          >
            <LocField label={tCommon("title")} value={item.title} locale={locale} onChange={(v) => edit((d) => void (d.culture.items[i].title = v))} />
            <LocField label={tCommon("description")} value={item.description} locale={locale} multiline onChange={(v) => edit((d) => void (d.culture.items[i].description = v))} />
            {imageBlock(tCommon("image"), { src: item.image, alt: item.imageAlt }, (next) =>
              edit((d) => {
                d.culture.items[i].image = next.src;
                d.culture.items[i].imageAlt = next.alt;
              })
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`about-culture-side-${item.id}`}>{t("cardSide")}</Label>
              <select
                id={`about-culture-side-${item.id}`}
                className={selectClass}
                value={item.imageSide}
                onChange={(e) => edit((d) => void (d.culture.items[i].imageSide = e.target.value as "left" | "right"))}
              >
                <option value="right">{t("sideRight")}</option>
                <option value="left">{t("sideLeft")}</option>
              </select>
            </div>
            <LocField label={t("ctaLabel")} value={item.ctaLabel} locale={locale} onChange={(v) => edit((d) => void (d.culture.items[i].ctaLabel = v))} />
            <TextField label={t("ctaHref")} value={item.ctaHref ?? ""} onChange={(v) => edit((d) => void (d.culture.items[i].ctaHref = v))} />
          </ListItem>
        ))}
        <AddButton
          onClick={() =>
            edit((d) =>
              void d.culture.items.push({
                id: newItemId(),
                title: emptyLoc(),
                description: emptyLoc(),
                image: "",
                imageAlt: emptyLoc(),
                imageSide: "right",
              })
            )
          }
        />
      </SectionCard>

      {missionBlock("mission", mission)}
      {missionBlock("vision", vision)}

      <SectionCard title={t("timeline")} note={t("notShown")}>
        {toggle("timeline")}
        <LocField label={t("timelinePrev")} value={timeline.prevLabel} locale={locale} onChange={(v) => edit((d) => void (d.timeline.prevLabel = v))} />
        <LocField label={t("timelineNext")} value={timeline.nextLabel} locale={locale} onChange={(v) => edit((d) => void (d.timeline.nextLabel = v))} />
        {timeline.events.map((ev, i) => (
          <ListItem
            key={ev.id}
            index={i}
            count={timeline.events.length}
            onMove={(to) => edit((d) => void (d.timeline.events = moveItem(d.timeline.events, i, to)))}
            onRemove={() => edit((d) => void d.timeline.events.splice(i, 1))}
          >
            <TextField label={t("year")} value={ev.year} onChange={(v) => edit((d) => void (d.timeline.events[i].year = v))} />
            <LocField label={tCommon("description")} value={ev.description} locale={locale} multiline onChange={(v) => edit((d) => void (d.timeline.events[i].description = v))} />
          </ListItem>
        ))}
        <AddButton onClick={() => edit((d) => void d.timeline.events.push({ id: newItemId(), year: "", description: emptyLoc() }))} />
      </SectionCard>

      <SectionCard title={t("people")} note={t("notShown")}>
        {toggle("people")}
        <LocField label={t("eyebrow")} value={people.eyebrow} locale={locale} onChange={(v) => edit((d) => void (d.people.eyebrow = v))} />
        <LocField label={tCommon("title")} value={people.title} locale={locale} onChange={(v) => edit((d) => void (d.people.title = v))} />
        <LocField label={tCommon("description")} value={people.description} locale={locale} multiline onChange={(v) => edit((d) => void (d.people.description = v))} />
        <p className="text-sm font-medium">{t("peopleHighlights")}</p>
        {people.highlights.map((h, i) => (
          <ListItem
            key={h.id}
            index={i}
            count={people.highlights.length}
            onMove={(to) => edit((d) => void (d.people.highlights = moveItem(d.people.highlights, i, to)))}
            onRemove={() => edit((d) => void d.people.highlights.splice(i, 1))}
          >
            <LocField label={t("highlightText")} value={h.text} locale={locale} onChange={(v) => edit((d) => void (d.people.highlights[i].text = v))} />
          </ListItem>
        ))}
        <AddButton onClick={() => edit((d) => void d.people.highlights.push({ id: newItemId(), text: emptyLoc() }))} />
        {people.items.map((p, i) => (
          <ListItem
            key={p.id}
            index={i}
            count={people.items.length}
            onMove={(to) => edit((d) => void (d.people.items = moveItem(d.people.items, i, to)))}
            onRemove={() => edit((d) => void d.people.items.splice(i, 1))}
          >
            <TextField label={t("personName")} value={p.name} onChange={(v) => edit((d) => void (d.people.items[i].name = v))} />
            <LocField label={t("personRole")} value={p.role} locale={locale} onChange={(v) => edit((d) => void (d.people.items[i].role = v))} />
            <LocField label={t("personBio")} value={p.bio} locale={locale} multiline onChange={(v) => edit((d) => void (d.people.items[i].bio = v))} />
            <ImageField label={tCommon("image")} value={p.image} onChange={(src) => edit((d) => void (d.people.items[i].image = src))} />
          </ListItem>
        ))}
        <AddButton onClick={() => edit((d) => void d.people.items.push({ id: newItemId(), name: "", role: emptyLoc(), image: "" }))} />
      </SectionCard>

      <SectionCard title={t("honors")} note={t("notShown")}>
        {toggle("honors")}
        <LocField label={tCommon("title")} value={honors.title} locale={locale} onChange={(v) => edit((d) => void (d.honors.title = v))} />
        {honors.items.map((h, i) => (
          <ListItem
            key={h.id}
            index={i}
            count={honors.items.length}
            onMove={(to) => edit((d) => void (d.honors.items = moveItem(d.honors.items, i, to)))}
            onRemove={() => edit((d) => void d.honors.items.splice(i, 1))}
          >
            <TextField label={t("honorName")} value={h.name} onChange={(v) => edit((d) => void (d.honors.items[i].name = v))} />
            <ImageField label={tCommon("image")} value={h.image} onChange={(src) => edit((d) => void (d.honors.items[i].image = src))} />
            <TextField label={t("honorHref")} value={h.href ?? ""} onChange={(v) => edit((d) => void (d.honors.items[i].href = v))} />
          </ListItem>
        ))}
        <AddButton onClick={() => edit((d) => void d.honors.items.push({ id: newItemId(), name: "", image: "" }))} />
      </SectionCard>

      <SectionCard title={t("labels")}>
        <LocField label={t("cultureCtaDefault")} value={labels.cultureCtaLabel} locale={locale} onChange={(v) => edit((d) => void (d.labels.cultureCtaLabel = v))} />
        <TextField label={t("cultureCtaDefaultHref")} value={labels.cultureCtaHref} onChange={(v) => edit((d) => void (d.labels.cultureCtaHref = v))} />
        <TextField label={t("pendingValue")} value={labels.impactPendingValue} onChange={(v) => edit((d) => void (d.labels.impactPendingValue = v))} />
        <LocField label={t("pendingAria")} value={labels.impactPendingAria} locale={locale} onChange={(v) => edit((d) => void (d.labels.impactPendingAria = v))} />
      </SectionCard>
    </>
  );
}
