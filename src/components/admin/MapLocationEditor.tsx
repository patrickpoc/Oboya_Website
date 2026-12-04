"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Factory,
  Languages,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { MapLocationInfoPanel } from "@/components/sections/MapLocationInfoPanel";
import { InteractiveWorldMap } from "@/components/sections/InteractiveWorldMap";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CountryFlag } from "@/components/ui/country-flag";
import {
  EditorGuard,
  EmptyState,
  ErrorState,
  FormSkeleton,
  MasterDetailLayout,
  StatusPill,
} from "@/components/admin/common";
import { defaultMapPosition } from "@/lib/country-centroids";
import { CountryFlagPicker } from "@/components/admin/CountryFlagPicker";
import { MapConnectionsToggle } from "@/components/admin/homepage/MapConnectionsToggle";
import overseasSeedJson from "@/../data/cms/overseas-companies.json";
import {
  mergeOverseasCompanies,
  parseOverseasSeed,
} from "@/lib/cms/map-overseas-import";
import {
  getCountryCode,
  suggestFlagByCountryName,
} from "@/constants/country-flags";
import { localeLabels, locales, type Locale } from "@/i18n/routing";
import {
  createEmptyLocation,
  slugifyId,
  createEmptyOffice,
  MAP_FLAG_SIZES,
  MAP_OFFICE_FIELDS,
  MAP_VIEWBOX,
  normalizeFlagSize,
  normalizeMapLocations,
  pruneConnectionsForLocation,
  resolveMapLocationsForLocale,
  validateMapLocations,
  type MapLocation,
  type MapLocationsData,
  type MapOffice,
  type MapOfficeFieldKey,
} from "@/lib/map-locations";
import { cn } from "@/lib/utils";

const overseasSeed = parseOverseasSeed(overseasSeedJson);

type SaveState = "idle" | "saving" | "saved" | "error";

type IssueKey =
  | "noCountryName"
  | "noFlag"
  | "officeNoEmail"
  | "officeInvalidEmail"
  | "officeNoCompany";

type ConfirmAction =
  | { kind: "deleteLocation" }
  | { kind: "removeOffice"; officeId: string }
  | { kind: "discard" }
  | null;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OFFICE_FIELD_GROUPS: { key: "identity" | "contact" | "details"; fields: MapOfficeFieldKey[] }[] = [
  { key: "identity", fields: ["company", "partner", "operationType", "city"] },
  { key: "contact", fields: ["phone", "businessHours"] },
  { key: "details", fields: ["registeredAddress", "facility", "segments"] },
];

const officeFieldByKey = Object.fromEntries(
  MAP_OFFICE_FIELDS.map((field) => [field.key, field])
) as Record<MapOfficeFieldKey, (typeof MAP_OFFICE_FIELDS)[number]>;

// Any field added to MAP_OFFICE_FIELDS later still renders (in "details").
const groupedKeys = new Set(OFFICE_FIELD_GROUPS.flatMap((group) => group.fields));
for (const field of MAP_OFFICE_FIELDS) {
  if (!groupedKeys.has(field.key)) OFFICE_FIELD_GROUPS[2].fields.push(field.key);
}

function isEmailAcceptable(value: string) {
  const trimmed = value.trim();
  return !trimmed || EMAIL_PATTERN.test(trimmed);
}

function officeIssues(office: MapOffice): IssueKey[] {
  const issues: IssueKey[] = [];
  if (!office.email.trim()) issues.push("officeNoEmail");
  else if (!isEmailAcceptable(office.email)) issues.push("officeInvalidEmail");
  if (!office.translations.en.company.trim()) issues.push("officeNoCompany");
  return issues;
}

function locationIssues(location: MapLocation): IssueKey[] {
  const issues = new Set<IssueKey>();
  if (!location.translations.en.country.trim()) issues.add("noCountryName");
  if (!location.flag) issues.add("noFlag");
  for (const office of location.offices) {
    for (const issue of officeIssues(office)) issues.add(issue);
  }
  return [...issues];
}

/** Non-English locale with at least one field that is filled in English but empty here. */
function isLocaleIncomplete(office: MapOffice, locale: Locale) {
  if (locale === "en") return false;
  return MAP_OFFICE_FIELDS.some(
    (field) =>
      office.translations.en[field.key].trim() &&
      !office.translations[locale][field.key].trim()
  );
}

function locationLabel(location: MapLocation, locale: Locale) {
  return (
    location.translations[locale]?.country.trim() ||
    location.translations.en.country.trim() ||
    location.id
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function MapLocationEditor() {
  const t = useTranslations("admin.globalPresence.map");
  const tCommon = useTranslations("admin.common");

  const [data, setData] = useState<MapLocationsData | null>(null);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openOffices, setOpenOffices] = useState<string[]>([]);
  const [activeLocale, setActiveLocale] = useState<Locale>("en");
  const [previewLocale, setPreviewLocale] = useState<Locale>("en");
  const [query, setQuery] = useState("");
  const [placing, setPlacing] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const response = await fetch("/api/cms/map-locations");
      if (!response.ok) throw new Error(t("loadFailed"));
      const json = normalizeMapLocations(await response.json());
      setData(json);
      setSnapshot(JSON.stringify(json));
      const first = json.locations[0] ?? null;
      setSelectedId(first?.id ?? null);
      setOpenOffices(first?.offices[0] ? [first.offices[0].id] : []);
    } catch (loadErr) {
      setLoadError(loadErr instanceof Error ? loadErr.message : tCommon("loadFailed"));
    }
  }, [t, tCommon]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state updates happen after the awaited request
    void load();
  }, [load]);

  useEffect(() => {
    if (!placing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPlacing(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [placing]);

  const selectedLocation = useMemo(
    () => data?.locations.find((location) => location.id === selectedId) ?? null,
    [data, selectedId]
  );

  const onMapCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of data?.locations ?? []) {
      const code = getCountryCode(item.flag);
      if (code) counts[code] = (counts[code] ?? 0) + 1;
    }
    return counts;
  }, [data]);
  const serialized = useMemo(() => (data ? JSON.stringify(data) : null), [data]);
  const dirty = snapshot !== null && serialized !== null && serialized !== snapshot;

  const snapshotLocations = useMemo(() => {
    if (!snapshot) return new Map<string, string>();
    const parsed = JSON.parse(snapshot) as MapLocationsData;
    return new Map(parsed.locations.map((location) => [location.id, JSON.stringify(location)]));
  }, [snapshot]);

  const modifiedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const location of data?.locations ?? []) {
      if (snapshotLocations.get(location.id) !== JSON.stringify(location)) ids.add(location.id);
    }
    return ids;
  }, [data, snapshotLocations]);

  const validationErrors = useMemo(() => (data ? validateMapLocations(data) : []), [data]);

  const previewLocations = useMemo(
    () => (data ? resolveMapLocationsForLocale(data.locations, previewLocale) : []),
    [data, previewLocale]
  );
  const previewLocation = useMemo(
    () => previewLocations.find((location) => location.id === selectedId) ?? null,
    [previewLocations, selectedId]
  );

  const filteredLocations = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return data.locations;
    return data.locations.filter(
      (location) =>
        location.id.toLowerCase().includes(needle) ||
        locales.some((locale) =>
          location.translations[locale]?.country.toLowerCase().includes(needle)
        )
    );
  }, [data, query]);

  const selectLocation = useCallback(
    (location: MapLocation | null) => {
      setSelectedId(location?.id ?? null);
      setOpenOffices(location?.offices[0] ? [location.offices[0].id] : []);
    },
    []
  );

  const updateLocation = useCallback(
    (id: string, updater: (location: MapLocation) => MapLocation) => {
      setData((current) =>
        current
          ? {
              ...current,
              locations: current.locations.map((location) =>
                location.id === id ? updater(location) : location
              ),
            }
          : current
      );
      setSaveState("idle");
    },
    []
  );

  const updateOffice = useCallback(
    (locationId: string, officeId: string, updater: (office: MapOffice) => MapOffice) => {
      updateLocation(locationId, (location) => ({
        ...location,
        offices: location.offices.map((office) =>
          office.id === officeId ? updater(office) : office
        ),
      }));
    },
    [updateLocation]
  );

  const addCountry = useCallback(
    (code: string) => {
      if (!data || !code) return;
      // The same country may be added again; each entry is its own location.
      const duplicates = data.locations.filter((item) => getCountryCode(item.flag) === code).length;
      const location = createEmptyLocation(data.locations.map((item) => item.id));
      location.id = slugifyId(code.toLowerCase(), data.locations.map((item) => item.id));
      location.flag = code;
      const position = defaultMapPosition(code);
      if (position) {
        // Offset repeats so flags of the same country never stack exactly.
        const step = 14 * duplicates;
        location.x = Math.min(MAP_VIEWBOX.width, Math.max(0, position.x + step));
        location.y = Math.min(MAP_VIEWBOX.height, Math.max(0, position.y + (duplicates % 2 ? step / 2 : -step / 2)));
      }
      location.offices = [createEmptyOffice(location.id, [])];
      for (const locale of locales) {
        let name = "";
        try {
          name = new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? "";
        } catch {}
        location.translations[locale] = { country: name };
      }
      setData({ ...data, locations: [...data.locations, location] });
      selectLocation(location);
      setQuery("");
      setSaveState("idle");
    },
    [data, selectLocation]
  );

  const handleMapClick = useCallback(
    (x: number, y: number) => {
      if (selectedId) updateLocation(selectedId, (location) => ({ ...location, x, y }));
      setPlacing(false);
    },
    [selectedId, updateLocation]
  );

  const handleMove = useCallback(
    (id: string, x: number, y: number) => {
      updateLocation(id, (location) => ({ ...location, x, y }));
    },
    [updateLocation]
  );

  const handleMapSelect = useCallback(
    (id: string) => {
      const location = data?.locations.find((item) => item.id === id) ?? null;
      if (location) selectLocation(location);
    },
    [data, selectLocation]
  );

  const handleAddOffice = useCallback(() => {
    if (!selectedLocation) return;
    const office = createEmptyOffice(
      selectedLocation.id,
      selectedLocation.offices.map((item) => item.id)
    );
    updateLocation(selectedLocation.id, (location) => ({
      ...location,
      offices: [...location.offices, office],
    }));
    setOpenOffices((current) => [...current, office.id]);
  }, [selectedLocation, updateLocation]);

  const removeOffice = useCallback(
    (officeId: string) => {
      if (!selectedLocation || selectedLocation.offices.length <= 1) return;
      updateLocation(selectedLocation.id, (location) => ({
        ...location,
        offices: location.offices.filter((office) => office.id !== officeId),
      }));
      setOpenOffices((current) => current.filter((id) => id !== officeId));
    },
    [selectedLocation, updateLocation]
  );

  const deleteLocation = useCallback(() => {
    if (!data || !selectedId) return;
    const nextLocations = data.locations.filter((location) => location.id !== selectedId);
    setData({
      ...data,
      locations: nextLocations,
      connections: pruneConnectionsForLocation(data.connections, selectedId),
    });
    selectLocation(nextLocations[0] ?? null);
    setSaveState("idle");
  }, [data, selectedId, selectLocation]);

  const discardChanges = useCallback(() => {
    if (!snapshot) return;
    const restored = JSON.parse(snapshot) as MapLocationsData;
    setData(restored);
    const keep = restored.locations.find((location) => location.id === selectedId);
    selectLocation(keep ?? restored.locations[0] ?? null);
    setImportNotice(null);
    setError(null);
    setSaveState("idle");
  }, [snapshot, selectedId, selectLocation]);

  const handleSave = useCallback(async () => {
    if (!data || validationErrors.length > 0) return;
    setSaveState("saving");
    setError(null);
    try {
      const response = await fetch("/api/map-locations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        errors?: string[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.errors?.join(", ") ?? result.error ?? tCommon("saveFailed"));
      }
      setSnapshot(JSON.stringify(data));
      setSaveState("saved");
      setImportNotice(null);
      toast.success(tCommon("saved"));
      setTimeout(() => setSaveState("idle"), 2000);
    } catch (saveErr) {
      setSaveState("error");
      setError(saveErr instanceof Error ? saveErr.message : tCommon("saveFailed"));
    }
  }, [data, tCommon, validationErrors.length]);

  const handleImport = useCallback(() => {
    if (!data) return;
    const result = mergeOverseasCompanies(data, overseasSeed);
    const { added, removedPlaceholders, createdLocations } = result.summary;
    setImportOpen(false);
    if (added === 0 && removedPlaceholders === 0 && createdLocations.length === 0) {
      setImportNotice(t("importOverseasNothing"));
      return;
    }
    setData(result.data);
    setSaveState("idle");
    setImportNotice(t("importOverseasDone", { added, removed: removedPlaceholders }));
  }, [data, t]);

  const runConfirm = useCallback(() => {
    if (!confirm) return;
    if (confirm.kind === "deleteLocation") deleteLocation();
    else if (confirm.kind === "removeOffice") removeOffice(confirm.officeId);
    else discardChanges();
    setConfirm(null);
  }, [confirm, deleteLocation, removeOffice, discardChanges]);

  if (loadError) {
    return <ErrorState message={loadError} onRetry={() => void load()} />;
  }

  if (!data) {
    return <FormSkeleton sections={2} fields={4} />;
  }

  const canSave = dirty && saveState !== "saving" && validationErrors.length === 0;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-white px-4 py-3">
        <p className="text-sm text-muted-foreground">{t("locationsDesc")}</p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            {t("importOverseas")}
          </Button>
          <CountryFlagPicker
            value=""
            hideClear
            className="w-52"
            placeholder={t("addLocation")}
            markedCounts={onMapCounts}
            formatMarked={(n) => t("onMapCount", { count: n })}
            onChange={addCountry}
          />
          <Button
            type="button"
            variant={placing ? "default" : "outline"}
            size="sm"
            aria-pressed={placing}
            disabled={!selectedId}
            onClick={() => setPlacing((current) => !current)}
            title={t("placeOnMapHint")}
          >
            <Crosshair className="size-4" aria-hidden />
            {placing ? t("cancelPlacing") : t("placeOnMap")}
          </Button>
          <span
            role="status"
            className={cn(
              "hidden items-center gap-1.5 text-xs font-medium sm:inline-flex",
              dirty ? "text-oboya-orange" : "text-muted-foreground"
            )}
          >
            <span
              className={cn("size-2 rounded-full", dirty ? "bg-oboya-orange" : "bg-oboya-green")}
              aria-hidden
            />
            {dirty ? tCommon("unsavedChanges") : tCommon("allChangesSaved")}
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleSave()}
            disabled={!canSave}
            className="bg-oboya-blue text-white hover:bg-oboya-blue/90"
          >
            {saveState === "saving"
              ? tCommon("saving")
              : saveState === "saved"
                ? tCommon("saved")
                : tCommon("saveChanges")}
          </Button>
        </div>
      </div>

      {importNotice && (
        <p
          role="status"
          className="rounded-lg border border-oboya-green/30 bg-oboya-green/10 px-4 py-3 text-sm text-oboya-blue-dark"
        >
          {importNotice}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {validationErrors.length > 0 && (
        <details className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <summary className="cursor-pointer font-medium">
            {t("validationErrors", { count: validationErrors.length })}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {validationErrors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </details>
      )}

      <MasterDetailLayout
        listWidth="300px"
        list={
          <div className="flex max-h-[70vh] flex-col lg:max-h-[calc(100vh-7rem)]">
            <div className="space-y-2 border-b border-border/60 p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("countries")}</h2>
                <span className="text-xs text-muted-foreground">
                  {t("allLocations", { count: data.locations.length })}
                </span>
              </div>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("searchCountries")}
                  aria-label={t("searchCountries")}
                  className="pl-8"
                />
              </div>
            </div>

            <ul className="min-h-0 flex-1 overflow-y-auto p-2" aria-label={t("countries")}>
              {filteredLocations.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {t("noMatches")}
                </li>
              )}
              {filteredLocations.map((location) => {
                const issues = locationIssues(location);
                const active = selectedId === location.id;
                return (
                  <li key={location.id}>
                    <button
                      type="button"
                      onClick={() => selectLocation(location)}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        active
                          ? "bg-oboya-blue/10 text-oboya-blue-dark"
                          : "hover:bg-muted"
                      )}
                    >
                      <span
                        className="inline-flex aspect-[3/2] h-4 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-border/40 bg-muted/40 leading-none"
                        aria-hidden
                      >
                        <CountryFlag code={location.flag} className="h-full w-full" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-medium">
                            {locationLabel(location, previewLocale)}
                          </span>
                          {modifiedIds.has(location.id) && (
                            <span
                              className="size-1.5 shrink-0 rounded-full bg-oboya-orange"
                              title={tCommon("unsavedChanges")}
                              aria-label={tCommon("unsavedChanges")}
                              role="img"
                            />
                          )}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                          <span>{t("officesCount", { count: location.offices.length })}</span>
                          {location.hasFactories && (
                            <StatusPill tone="brand" size="xs">{t("hubBadge")}</StatusPill>
                          )}
                          {location.sendOnly && (
                            <StatusPill tone="neutral" size="xs">{t("sendOnly")}</StatusPill>
                          )}
                        </span>
                      </span>
                      {issues.length > 0 && (
                        <AlertTriangle
                          className="size-4 shrink-0 text-oboya-yellow-dark"
                          role="img"
                          aria-label={issues.map((issue) => t(`issues.${issue}`)).join(", ")}
                        >
                          <title>{issues.map((issue) => t(`issues.${issue}`)).join(", ")}</title>
                        </AlertTriangle>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-border/60 p-2">
              <CountryFlagPicker
                value=""
                hideClear
                className="w-full"
                placeholder={t("addLocation")}
                markedCounts={onMapCounts}
                formatMarked={(n) => t("onMapCount", { count: n })}
                onChange={addCountry}
              />
            </div>
          </div>
        }
        detail={
          <div className="space-y-6 p-4 sm:p-5">
            {/* Map */}
            <section aria-labelledby="map-editor-map-title" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="map-editor-map-title" className="text-sm font-semibold text-oboya-blue-dark">
                    {t("interactiveMap")}
                  </h2>
                  <p className="text-xs text-muted-foreground">{t("mapHint")}</p>
                </div>
                <SwitchRow
                  id="map-show-pin-dots"
                  label={t("showPinDotsLabel")}
                  hint={t("showPinDotsHint")}
                  checked={data.showPinDots === true}
                  onCheckedChange={(checked) =>
                    setData((current) => (current ? { ...current, showPinDots: checked } : current))
                  }
                  compact
                />
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {t("flagSizeLabel")}
                  <select
                    value={normalizeFlagSize(data.flagSize)}
                    onChange={(event) =>
                      setData((current) =>
                        current ? { ...current, flagSize: normalizeFlagSize(event.target.value) } : current
                      )
                    }
                    className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
                  >
                    {MAP_FLAG_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {t(`flagSize.${size}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {t("previewLocale")}
                  <select
                    value={previewLocale}
                    onChange={(event) => setPreviewLocale(event.target.value as Locale)}
                    className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
                  >
                    {locales.map((locale) => (
                      <option key={locale} value={locale}>
                        {localeLabels[locale]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <MapConnectionsToggle />
              {placing && (
                <p
                  role="status"
                  className="flex items-center gap-2 rounded-lg border border-oboya-blue-light/40 bg-oboya-blue-light/10 px-3 py-2 text-sm text-oboya-blue-dark"
                >
                  <Crosshair className="size-4 shrink-0 text-oboya-blue-light" aria-hidden />
                  {t("placingActive")}
                </p>
              )}
              <div
                className={cn(
                  "rounded-xl border bg-oboya-soft-white/60 p-2 transition-shadow",
                  placing ? "border-oboya-blue-light ring-2 ring-oboya-blue-light/30" : "border-border/60"
                )}
              >
                <InteractiveWorldMap
                  locations={previewLocations}
                  connections={data.connections}
                  mapAlt={t("mapAlt")}
                  flagSize={data.flagSize}
                  editable
                  selectedId={selectedId}
                  onSelect={handleMapSelect}
                  onMove={handleMove}
                  onMapClick={placing ? handleMapClick : undefined}
                />
              </div>
            </section>

            {selectedLocation ? (
              <>
                <CountrySection
                  location={selectedLocation}
                  allIds={data.locations.map((item) => item.id)}
                  issues={locationIssues(selectedLocation)}
                  onChange={(updater) => updateLocation(selectedLocation.id, updater)}
                  onRename={(nextId) => {
                    updateLocation(selectedLocation.id, (location) => ({ ...location, id: nextId }));
                    setSelectedId(nextId);
                  }}
                  onDelete={() => setConfirm({ kind: "deleteLocation" })}
                />

                <section aria-labelledby="map-editor-offices-title" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="map-editor-offices-title" className="text-sm font-semibold text-oboya-blue-dark">
                      {t("officesFactories")}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({selectedLocation.offices.length})
                      </span>
                    </h2>
                    <Button type="button" variant="outline" size="sm" onClick={handleAddOffice}>
                      <Plus className="size-4" aria-hidden />
                      {t("addOffice")}
                    </Button>
                  </div>

                  <div className="space-y-3">
                    {selectedLocation.offices.map((office, index) => (
                      <OfficeCard
                        key={index}
                        office={office}
                        index={index}
                        locationId={selectedLocation.id}
                        siblingIds={selectedLocation.offices
                          .filter((item) => item.id !== office.id)
                          .map((item) => item.id)}
                        open={openOffices.includes(office.id)}
                        onToggle={() =>
                          setOpenOffices((current) =>
                            current.includes(office.id)
                              ? current.filter((id) => id !== office.id)
                              : [...current, office.id]
                          )
                        }
                        activeLocale={activeLocale}
                        onLocaleChange={setActiveLocale}
                        canRemove={selectedLocation.offices.length > 1}
                        onRemove={() => setConfirm({ kind: "removeOffice", officeId: office.id })}
                        onChange={(updater) => updateOffice(selectedLocation.id, office.id, updater)}
                        onRename={(nextId) => {
                          updateOffice(selectedLocation.id, office.id, (item) => ({ ...item, id: nextId }));
                          setOpenOffices((current) =>
                            current.map((id) => (id === office.id ? nextId : id))
                          );
                        }}
                      />
                    ))}
                  </div>
                </section>

                {previewLocation && (
                  <section aria-labelledby="map-editor-preview-title" className="space-y-2">
                    <h2 id="map-editor-preview-title" className="text-sm font-semibold text-oboya-blue-dark">
                      {t("panelPreview")}{" "}
                      <span className="font-normal text-muted-foreground">
                        · {localeLabels[previewLocale]}
                      </span>
                    </h2>
                    <MapLocationInfoPanel location={previewLocation} fadeDuration={0} />
                  </section>
                )}
              </>
            ) : (
              <EmptyState
                icon={Building2}
                title={t("noSelection")}
                description={t("selectCountryHint")}
                action={
                  <CountryFlagPicker
                    value=""
                    hideClear
                    className="w-52"
                    placeholder={t("addLocation")}
                    markedCounts={onMapCounts}
                    formatMarked={(n) => t("onMapCount", { count: n })}
                    onChange={addCountry}
                  />
                }
              />
            )}
          </div>
        }
      />

      <EditorGuard
        dirty={dirty}
        saving={saveState === "saving"}
        disabled={validationErrors.length > 0}
        onSave={() => void handleSave()}
        onDiscard={() => setConfirm({ kind: "discard" })}
        saveLabel={tCommon("saveChanges")}
      />

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("importOverseasConfirmTitle")}</DialogTitle>
            <DialogDescription>{t("importOverseasConfirmBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="button" onClick={handleImport}>
              {t("importOverseasConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm?.kind === "deleteLocation" && selectedLocation
                ? t("deleteCountryTitle", { name: locationLabel(selectedLocation, "en") })
                : confirm?.kind === "removeOffice"
                  ? t("removeOfficeTitle")
                  : t("discardTitle")}
            </DialogTitle>
            <DialogDescription>
              {confirm?.kind === "deleteLocation" && selectedLocation
                ? t("deleteCountryBody", { count: selectedLocation.offices.length })
                : confirm?.kind === "removeOffice"
                  ? t("removeOfficeBody")
                  : t("discardBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              {tCommon("cancel")}
            </Button>
            <Button type="button" variant="destructive" onClick={runConfirm}>
              {confirm?.kind === "deleteLocation"
                ? tCommon("delete")
                : confirm?.kind === "removeOffice"
                  ? tCommon("remove")
                  : tCommon("discard")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function CountrySection({
  location,
  allIds,
  issues,
  onChange,
  onRename,
  onDelete,
}: {
  location: MapLocation;
  allIds: string[];
  issues: IssueKey[];
  onChange: (updater: (location: MapLocation) => MapLocation) => void;
  onRename: (nextId: string) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("admin.globalPresence.map");
  const tCommon = useTranslations("admin.common");
  const flagCode = getCountryCode(location.flag);
  const unknownFlag = location.flag && !flagCode ? location.flag : null;
  const countryIssues = issues.filter((issue) => issue === "noCountryName" || issue === "noFlag");

  return (
    <section aria-labelledby="map-editor-country-title" className="space-y-4 rounded-xl border border-border/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex aspect-[3/2] h-8 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/60 bg-muted/40 leading-none">
            <CountryFlag code={location.flag} className="h-full w-full" />
          </span>
          <div className="min-w-0">
            <h2 id="map-editor-country-title" className="truncate font-display text-lg font-semibold text-oboya-blue-dark">
              {locationLabel(location, "en")}
            </h2>
            <p className="truncate font-mono text-xs text-muted-foreground">{location.id}</p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" className="text-destructive" onClick={onDelete}>
          <Trash2 className="size-4" aria-hidden />
          {tCommon("delete")}
        </Button>
      </div>

      {countryIssues.length > 0 && (
        <ul className="space-y-1 text-xs text-oboya-yellow-dark">
          {countryIssues.map((issue) => (
            <li key={issue} className="flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              {t(`issues.${issue}`)}
            </li>
          ))}
        </ul>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium text-oboya-blue-dark">
          <Languages className="size-4 text-muted-foreground" aria-hidden />
          {t("countryName")}
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {locales.map((locale) => {
            const id = `country-name-${locale}`;
            return (
              <div key={locale} className="space-y-1.5">
                <Label htmlFor={id} className="text-xs text-muted-foreground">
                  {localeLabels[locale]}
                </Label>
                <Input
                  id={id}
                  value={location.translations[locale].country}
                  onChange={(event) => {
                    const value = event.target.value;
                    onChange((current) => {
                      const next = {
                        ...current,
                        translations: {
                          ...current.translations,
                          [locale]: { ...current.translations[locale], country: value },
                        },
                      };
                      if (locale === "en" && !current.flag && value.trim()) {
                        next.flag = suggestFlagByCountryName(value);
                      }
                      return next;
                    });
                  }}
                />
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="country-flag">{t("flag")}</Label>
          <CountryFlagPicker
            id="country-flag"
            value={flagCode || ""}
            onChange={(flag) => onChange((current) => ({ ...current, flag }))}
          />
          {unknownFlag && <p className="text-xs text-oboya-orange">{unknownFlag}</p>}
          <p className="text-xs text-muted-foreground">{t("flagHint")}</p>
        </div>

        <div className="space-y-1.5">
          <span className="flex items-center text-sm font-medium leading-none">{t("positionLabel")}</span>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5">
              <Label htmlFor="country-x" className="text-xs text-muted-foreground">X</Label>
              <Input
                id="country-x"
                type="number"
                step="0.1"
                min={0}
                max={MAP_VIEWBOX.width}
                value={Number(location.x.toFixed(1))}
                onChange={(event) => {
                  const x = clamp(Number(event.target.value) || 0, 0, MAP_VIEWBOX.width);
                  onChange((current) => ({ ...current, x }));
                }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="country-y" className="text-xs text-muted-foreground">Y</Label>
              <Input
                id="country-y"
                type="number"
                step="0.1"
                min={0}
                max={MAP_VIEWBOX.height}
                value={Number(location.y.toFixed(1))}
                onChange={(event) => {
                  const y = clamp(Number(event.target.value) || 0, 0, MAP_VIEWBOX.height);
                  onChange((current) => ({ ...current, y }));
                }}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("positionHint")}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <SwitchRow
          id="country-has-factories"
          label={t("hasFactoriesLabel")}
          hint={t("hasFactoriesHint")}
          icon={Factory}
          checked={location.hasFactories}
          onCheckedChange={(checked) => onChange((current) => ({ ...current, hasFactories: checked }))}
        />
        <SwitchRow
          id="country-send-only"
          label={t("sendOnlyLabel")}
          hint={t("sendOnlyHint")}
          checked={location.sendOnly}
          onCheckedChange={(checked) => onChange((current) => ({ ...current, sendOnly: checked }))}
        />
      </div>

      <Advanced>
        <div className="space-y-1.5">
          <Label htmlFor="country-id">{t("id")}</Label>
          <Input
            id="country-id"
            value={location.id}
            aria-describedby="country-id-hint"
            onChange={(event) => {
              const nextId = event.target.value;
              if (allIds.filter((id) => id !== location.id).includes(nextId)) return;
              onRename(nextId);
            }}
            className="font-mono"
          />
          <p id="country-id-hint" className="text-xs text-muted-foreground">{t("idHint")}</p>
        </div>
      </Advanced>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function OfficeCard({
  office,
  index,
  locationId,
  siblingIds,
  open,
  onToggle,
  activeLocale,
  onLocaleChange,
  canRemove,
  onRemove,
  onChange,
  onRename,
}: {
  office: MapOffice;
  index: number;
  locationId: string;
  siblingIds: string[];
  open: boolean;
  onToggle: () => void;
  activeLocale: Locale;
  onLocaleChange: (locale: Locale) => void;
  canRemove: boolean;
  onRemove: () => void;
  onChange: (updater: (office: MapOffice) => MapOffice) => void;
  onRename: (nextId: string) => void;
}) {
  const t = useTranslations("admin.globalPresence.map");
  const tCommon = useTranslations("admin.common");
  const issues = officeIssues(office);
  const translation = office.translations[activeLocale];
  const title =
    office.translations.en.company.trim() ||
    office.translations.en.city.trim() ||
    office.translations.en.operationType.trim() ||
    t("officeFallback", { index: index + 1 });
  const subtitle = [office.translations.en.city.trim(), office.email.trim()]
    .filter(Boolean)
    .join(" · ");
  const panelId = `office-panel-${locationId}-${index}`;
  const fieldId = (key: string) => `office-${locationId}-${index}-${key}`;
  const emailInvalid = !isEmailAcceptable(office.email);

  const setTranslation = (locale: Locale, key: MapOfficeFieldKey, value: string) =>
    onChange((current) => ({
      ...current,
      translations: {
        ...current.translations,
        [locale]: { ...current.translations[locale], [key]: value },
      },
    }));

  const fillFromEnglish = () =>
    onChange((current) => {
      const translations = { ...current.translations };
      for (const locale of locales) {
        if (locale === "en") continue;
        const next = { ...translations[locale] };
        for (const field of MAP_OFFICE_FIELDS) {
          if (!next[field.key].trim()) next[field.key] = translations.en[field.key];
        }
        translations[locale] = next;
      }
      return { ...current, translations };
    });

  return (
    <article className="rounded-xl border border-border/60 bg-white">
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {open ? (
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          ) : (
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <Building2 className="size-4 shrink-0 text-oboya-blue" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-oboya-blue-dark">{title}</span>
            {subtitle && (
              <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
            )}
          </span>
          <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
            {!office.showEmail && (
              <StatusPill tone="muted" size="xs">{t("emailHidden")}</StatusPill>
            )}
            {!office.showPhone && (
              <StatusPill tone="muted" size="xs">{t("phoneHidden")}</StatusPill>
            )}
            {issues.length > 0 && (
              <AlertTriangle
                className="size-4 text-oboya-yellow-dark"
                role="img"
                aria-label={issues.map((issue) => t(`issues.${issue}`)).join(", ")}
              >
                <title>{issues.map((issue) => t(`issues.${issue}`)).join(", ")}</title>
              </AlertTriangle>
            )}
          </span>
        </button>
      </h3>

      {open && (
        <div id={panelId} className="space-y-5 border-t border-border/60 px-4 py-4">
          {/* Primary contact */}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="space-y-1.5">
              <Label htmlFor={fieldId("email")}>{tCommon("email")}</Label>
              <Input
                id={fieldId("email")}
                type="email"
                value={office.email}
                aria-invalid={emailInvalid || undefined}
                aria-describedby={fieldId("email-hint")}
                onChange={(event) => {
                  const email = event.target.value;
                  onChange((current) => ({ ...current, email }));
                }}
                placeholder="office@oboya.com"
              />
              <p
                id={fieldId("email-hint")}
                className={cn(
                  "text-xs",
                  emailInvalid
                    ? "text-destructive"
                    : office.email.trim()
                      ? "text-muted-foreground"
                      : "text-oboya-yellow-dark"
                )}
              >
                {emailInvalid
                  ? t("emailInvalid")
                  : office.email.trim()
                    ? t("showEmailHint")
                    : t("emailMissing")}
              </p>
            </div>
            <div className="sm:pt-6">
              <SwitchRow
                id={fieldId("show-email")}
                label={t("showEmail")}
                checked={office.showEmail}
                onCheckedChange={(checked) => onChange((current) => ({ ...current, showEmail: checked }))}
                compact
              />
            </div>
          </div>

          {/* Translated fields */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <LocaleTabs
                idPrefix={fieldId("locale")}
                value={activeLocale}
                onChange={onLocaleChange}
                incomplete={(locale) => isLocaleIncomplete(office, locale)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={fillFromEnglish}
                title={t("fillFromEnglishHint")}
              >
                <Languages className="size-4" aria-hidden />
                {t("fillFromEnglish")}
              </Button>
            </div>

            {OFFICE_FIELD_GROUPS.map((group) => (
              <fieldset key={group.key} className="rounded-lg border border-border/60 p-3">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t(`section${group.key === "identity" ? "Identity" : group.key === "contact" ? "Contact" : "Details"}`)}
                </legend>
                <div className={cn("grid gap-3", group.key !== "details" && "sm:grid-cols-2")}>
                  {group.fields.map((key) => {
                    const field = officeFieldByKey[key];
                    const id = fieldId(`${key}-${activeLocale}`);
                    const control =
                      field.input === "textarea" ? (
                        <Textarea
                          id={id}
                          rows={3}
                          className="min-h-16"
                          value={translation[key]}
                          onChange={(event) => setTranslation(activeLocale, key, event.target.value)}
                        />
                      ) : (
                        <Input
                          id={id}
                          type={key === "phone" ? "tel" : "text"}
                          value={translation[key]}
                          onChange={(event) => setTranslation(activeLocale, key, event.target.value)}
                        />
                      );

                    if (key === "phone") {
                      return (
                        <div key={key} className="space-y-1.5 sm:col-span-2">
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                            <div className="space-y-1.5">
                              <Label htmlFor={id}>{t(`fields.${key}`)}</Label>
                              {control}
                            </div>
                            <SwitchRow
                              id={fieldId("show-phone")}
                              label={t("showPhone")}
                              hint={t("showPhoneHint")}
                              checked={office.showPhone}
                              onCheckedChange={(checked) =>
                                onChange((current) => ({ ...current, showPhone: checked }))
                              }
                              compact
                            />
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={key} className="space-y-1.5">
                        <Label htmlFor={id}>{t(`fields.${key}`)}</Label>
                        {control}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          <Advanced>
            <div className="space-y-1.5">
              <Label htmlFor={fieldId("id")}>{t("officeId")}</Label>
              <Input
                id={fieldId("id")}
                value={office.id}
                aria-describedby={fieldId("id-hint")}
                onChange={(event) => {
                  const nextId = event.target.value;
                  if (siblingIds.includes(nextId)) return;
                  onRename(nextId);
                }}
                className="font-mono"
              />
              <p id={fieldId("id-hint")} className="text-xs text-muted-foreground">{t("officeIdHint")}</p>
            </div>
          </Advanced>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <p className="text-xs text-muted-foreground">{!canRemove && t("lastOfficeHint")}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive"
              disabled={!canRemove}
              onClick={onRemove}
            >
              <Trash2 className="size-4" aria-hidden />
              {tCommon("remove")}
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

/* ------------------------------------------------------------------ */

function LocaleTabs({
  idPrefix,
  value,
  onChange,
  incomplete,
}: {
  idPrefix: string;
  value: Locale;
  onChange: (locale: Locale) => void;
  incomplete: (locale: Locale) => boolean;
}) {
  const t = useTranslations("admin.globalPresence.map");
  const tCommon = useTranslations("admin.common");

  return (
    <div
      role="tablist"
      aria-label={tCommon("language")}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border/60 bg-muted/40 p-1"
    >
      {locales.map((locale, index) => {
        const active = value === locale;
        const missing = incomplete(locale);
        return (
          <button
            key={locale}
            id={`${idPrefix}-${locale}`}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            title={missing ? t("untranslated") : undefined}
            onClick={() => onChange(locale)}
            onKeyDown={(event) => {
              const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
              if (!keys.includes(event.key)) return;
              event.preventDefault();
              const nextIndex =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? locales.length - 1
                    : event.key === "ArrowRight"
                      ? (index + 1) % locales.length
                      : (index - 1 + locales.length) % locales.length;
              const next = locales[nextIndex];
              onChange(next);
              document.getElementById(`${idPrefix}-${next}`)?.focus();
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              active ? "bg-white text-oboya-blue-dark shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {localeLabels[locale]}
            {missing && (
              <span className="size-1.5 rounded-full bg-oboya-yellow-dark" aria-hidden />
            )}
            {missing && <span className="sr-only">{t("untranslated")}</span>}
          </button>
        );
      })}
    </div>
  );
}

function SwitchRow({
  id,
  label,
  hint,
  icon: Icon,
  checked,
  onCheckedChange,
  compact,
}: {
  id: string;
  label: string;
  hint?: string;
  icon?: typeof Factory;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3",
        compact ? "py-1.5" : "py-2.5"
      )}
    >
      <Label htmlFor={id} className="flex-1 cursor-pointer flex-col items-start gap-0.5">
        <span className="flex items-center gap-1.5">
          {Icon && <Icon className="size-3.5 text-muted-foreground" aria-hidden />}
          {label}
        </span>
        {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function Advanced({ children }: { children: React.ReactNode }) {
  const t = useTranslations("admin.globalPresence.map");
  return (
    <details className="group rounded-lg border border-dashed border-border/60">
      <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
        {t("advanced")}
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}
