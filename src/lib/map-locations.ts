import { locales, type Locale } from "@/i18n/routing";
import { isValidFlagCode, getCountryCode } from "@/constants/country-flags";

export const MAP_VIEWBOX = {
  width: 783.086,
  height: 400.649,
} as const;

export const MAP_COUNTRY_FIELDS = [
  { key: "country", adminLabel: "Country", input: "text", prominent: true },
] as const;

export const MAP_OFFICE_FIELDS = [
  { key: "company", adminLabel: "Company", input: "text", prominent: true },
  { key: "partner", adminLabel: "Local Partner", input: "text", prominent: true },
  {
    key: "operationType",
    adminLabel: "Operation Type",
    input: "text",
    prominent: true,
  },
  { key: "city", adminLabel: "City", input: "text", prominent: true },
  {
    key: "registeredAddress",
    adminLabel: "Registered Address",
    input: "textarea",
    prominent: false,
  },
  {
    key: "facility",
    adminLabel: "Facility",
    input: "textarea",
    prominent: false,
  },
  {
    key: "segments",
    adminLabel: "Segments Served",
    input: "textarea",
    prominent: false,
  },
  {
    key: "phone",
    adminLabel: "Phone",
    input: "text",
    prominent: true,
    href: "tel",
  },
  {
    key: "businessHours",
    adminLabel: "Business Hours",
    input: "text",
    prominent: false,
  },
] as const;

export type MapCountryFieldKey = (typeof MAP_COUNTRY_FIELDS)[number]["key"];
export type MapOfficeFieldKey = (typeof MAP_OFFICE_FIELDS)[number]["key"];

export type MapCountryTranslation = Record<MapCountryFieldKey, string>;
export type MapOfficeTranslation = Record<MapOfficeFieldKey, string>;

/** @deprecated Use MAP_COUNTRY_FIELDS + MAP_OFFICE_FIELDS */
export const MAP_LOCATION_FIELDS = [
  ...MAP_COUNTRY_FIELDS,
  ...MAP_OFFICE_FIELDS,
] as const;

export type MapLocationFieldKey = MapCountryFieldKey | MapOfficeFieldKey;
export type MapLocationTranslation = MapCountryTranslation & MapOfficeTranslation;

export type MapOffice = {
  id: string;
  email: string;
  /** Public visibility toggles; default true. */
  showEmail: boolean;
  showPhone: boolean;
  translations: Record<Locale, MapOfficeTranslation>;
};

export type MapLocation = {
  id: string;
  x: number;
  y: number;
  flag: string;
  /** When true, map arrows can originate from this location (factories/hubs). */
  hasFactories: boolean;
  /** When true, this location only sends arrows and never receives them. */
  sendOnly: boolean;
  translations: Record<Locale, MapCountryTranslation>;
  offices: MapOffice[];
};

/** Default factory hubs when legacy data omits `hasFactories`. */
export const DEFAULT_FACTORY_HUB_IDS = new Set([
  "brazil",
  "china",
  "colombia",
]);

export const MAP_FLAG_SIZES = ["sm", "md", "lg"] as const;
export type MapFlagSize = (typeof MAP_FLAG_SIZES)[number];
export const DEFAULT_MAP_FLAG_SIZE: MapFlagSize = "md";
/** Multiplier on the legacy flag width ("lg" equals the old size). */
export const MAP_FLAG_SCALE: Record<MapFlagSize, number> = { sm: 0.55, md: 0.75, lg: 1 };

export function normalizeFlagSize(value: unknown): MapFlagSize {
  return MAP_FLAG_SIZES.includes(value as MapFlagSize)
    ? (value as MapFlagSize)
    : DEFAULT_MAP_FLAG_SIZE;
}

export type MapConnection = {
  from: string;
  to: string;
};

export type MapLocationsData = {
  viewBox: { width: number; height: number };
  locations: MapLocation[];
  connections?: MapConnection[];
  /** Show the green pin dot under flags on the public map. Default false (flags only). */
  showPinDots?: boolean;
  /** Flag size on the public map. Default "md" (smaller than the legacy size). */
  flagSize?: MapFlagSize;
};

export type ResolvedMapOffice = {
  id: string;
  email: string;
} & MapOfficeTranslation;

export type ResolvedMapLocation = {
  id: string;
  x: number;
  y: number;
  flag: string;
  country: string;
  hasFactories: boolean;
  sendOnly: boolean;
  offices: ResolvedMapOffice[];
};

const emptyCountryTranslation = (): MapCountryTranslation => ({ country: "" });

const emptyOfficeTranslation = (): MapOfficeTranslation =>
  Object.fromEntries(
    MAP_OFFICE_FIELDS.map((field) => [field.key, ""])
  ) as MapOfficeTranslation;

export function slugifyId(value: string, existingIds: string[]): string {
  let base = value
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/^[0-9]+/, "");

  if (!base) {
    base = "location";
  }

  let id = base;
  let counter = 2;

  while (existingIds.includes(id)) {
    id = `${base}${counter}`;
    counter += 1;
  }

  return id;
}

export function createEmptyOffice(
  locationId: string,
  existingOfficeIds: string[]
): MapOffice {
  const translations = Object.fromEntries(
    locales.map((locale) => [locale, emptyOfficeTranslation()])
  ) as Record<Locale, MapOfficeTranslation>;

  return {
    id: slugifyId(`${locationId}-office`, existingOfficeIds),
    email: "",
    showEmail: true,
    showPhone: true,
    translations,
  };
}

export function createEmptyLocation(existingIds: string[]): MapLocation {
  const id = slugifyId("new-location", existingIds);
  const translations = Object.fromEntries(
    locales.map((locale) => [locale, emptyCountryTranslation()])
  ) as Record<Locale, MapCountryTranslation>;

  return {
    id,
    x: MAP_VIEWBOX.width / 2,
    y: MAP_VIEWBOX.height / 2,
    flag: "",
    hasFactories: false,
    sendOnly: false,
    translations,
    offices: [createEmptyOffice(id, [])],
  };
}

/** Strings only; legacy `@oboya.example` placeholders are blanked so they never render. */
function cleanEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().endsWith("@oboya.example") ? "" : value;
}

export function normalizeMapOffice(
  office: unknown,
  locationId: string,
  index: number,
  existingIds: string[]
): MapOffice {
  if (!office || typeof office !== "object") {
    return createEmptyOffice(locationId, existingIds);
  }

  const item = office as Record<string, unknown>;
  const id =
    typeof item.id === "string" && item.id.trim()
      ? item.id
      : slugifyId(`${locationId}-office-${index + 1}`, existingIds);

  const translations = Object.fromEntries(
    locales.map((locale) => {
      const raw = item.translations as Record<string, unknown> | undefined;
      const translation = raw?.[locale];

      if (!translation || typeof translation !== "object") {
        return [locale, emptyOfficeTranslation()];
      }

      const fields = translation as Record<string, unknown>;
      return [
        locale,
        Object.fromEntries(
          MAP_OFFICE_FIELDS.map((field) => [
            field.key,
            typeof fields[field.key] === "string" ? fields[field.key] : "",
          ])
        ) as MapOfficeTranslation,
      ];
    })
  ) as Record<Locale, MapOfficeTranslation>;

  return {
    id,
    email: cleanEmail(item.email),
    showEmail: item.showEmail !== false,
    showPhone: item.showPhone !== false,
    translations,
  };
}

export function normalizeMapLocation(location: unknown): MapLocation | null {
  if (!location || typeof location !== "object") return null;

  const item = location as Record<string, unknown>;
  if (
    typeof item.id !== "string" ||
    typeof item.x !== "number" ||
    typeof item.y !== "number" ||
    typeof item.flag !== "string"
  ) {
    return null;
  }

  const countryTranslations = Object.fromEntries(
    locales.map((locale) => {
      const raw = item.translations as Record<string, unknown> | undefined;
      const translation = raw?.[locale];

      if (!translation || typeof translation !== "object") {
        return [locale, emptyCountryTranslation()];
      }

      const fields = translation as Record<string, unknown>;
      return [
        locale,
        {
          country: typeof fields.country === "string" ? fields.country : "",
        } satisfies MapCountryTranslation,
      ];
    })
  ) as Record<Locale, MapCountryTranslation>;

  const officeIds: string[] = [];
  let offices: MapOffice[] = [];

  if (Array.isArray(item.offices) && item.offices.length > 0) {
    offices = item.offices.map((office, index) => {
      const normalized = normalizeMapOffice(
        office,
        item.id as string,
        index,
        officeIds
      );
      officeIds.push(normalized.id);
      return normalized;
    });
  } else {
    const legacyEmail = cleanEmail(item.email);

    offices = locales.includes("en")
      ? [
          {
            id: slugifyId(`${item.id}-office`, []),
            email: legacyEmail,
            showEmail: item.showEmail !== false,
            showPhone: item.showPhone !== false,
            translations: Object.fromEntries(
              locales.map((locale) => {
                const raw = item.translations as Record<string, unknown> | undefined;
                const translation = raw?.[locale];

                if (!translation || typeof translation !== "object") {
                  return [locale, emptyOfficeTranslation()];
                }

                const fields = translation as Record<string, unknown>;
                return [
                  locale,
                  Object.fromEntries(
                    MAP_OFFICE_FIELDS.map((field) => [
                      field.key,
                      typeof fields[field.key] === "string" ? fields[field.key] : "",
                    ])
                  ) as MapOfficeTranslation,
                ];
              })
            ) as Record<Locale, MapOfficeTranslation>,
          },
        ]
      : [];
  }

  if (offices.length === 0) {
    offices = [createEmptyOffice(item.id as string, [])];
  }

  return {
    id: item.id,
    x: item.x,
    y: item.y,
    flag: item.flag,
    hasFactories:
      typeof item.hasFactories === "boolean"
        ? item.hasFactories
        : DEFAULT_FACTORY_HUB_IDS.has(item.id),
    sendOnly: item.sendOnly === true,
    translations: countryTranslations,
    offices,
  };
}

export function normalizeMapConnection(connection: unknown): MapConnection | null {
  if (!connection || typeof connection !== "object") return null;

  const item = connection as Record<string, unknown>;
  if (typeof item.from !== "string" || typeof item.to !== "string") {
    return null;
  }

  const from = item.from.trim();
  const to = item.to.trim();
  if (!from || !to || from === to) return null;

  return { from, to };
}

export function normalizeMapLocations(data: unknown): MapLocationsData {
  if (!data || typeof data !== "object") {
    return {
      viewBox: { width: MAP_VIEWBOX.width, height: MAP_VIEWBOX.height },
      locations: [],
      showPinDots: false,
    };
  }

  const payload = data as Record<string, unknown>;
  const viewBoxRaw = payload.viewBox as Record<string, unknown> | undefined;

  const connections = Array.isArray(payload.connections)
    ? payload.connections
        .map((connection) => normalizeMapConnection(connection))
        .filter((connection): connection is MapConnection => connection !== null)
    : undefined;

  return {
    viewBox: {
      width:
        typeof viewBoxRaw?.width === "number"
          ? viewBoxRaw.width
          : MAP_VIEWBOX.width,
      height:
        typeof viewBoxRaw?.height === "number"
          ? viewBoxRaw.height
          : MAP_VIEWBOX.height,
    },
    locations: Array.isArray(payload.locations)
      ? payload.locations
          .map((location) => normalizeMapLocation(location))
          .filter((location): location is MapLocation => location !== null)
      : [],
    ...(connections && connections.length > 0 ? { connections } : {}),
    showPinDots: payload.showPinDots === true,
    // Omitted when absent/invalid so legacy data stays byte-identical; readers default to md.
    ...(MAP_FLAG_SIZES.includes(payload.flagSize as MapFlagSize)
      ? { flagSize: payload.flagSize as MapFlagSize }
      : {}),
  };
}

export function validateMapLocations(data: unknown): string[] {
  const errors: string[] = [];
  const normalized = normalizeMapLocations(data);

  if (!data || typeof data !== "object") {
    return ["Payload must be an object"];
  }

  const payload = data as Record<string, unknown>;
  if (!payload.viewBox || typeof payload.viewBox !== "object") {
    errors.push("viewBox is required");
  }

  if (!Array.isArray(payload.locations)) {
    errors.push("locations must be an array");
    return errors;
  }

  const seenIds = new Set<string>();

  for (const [index, location] of normalized.locations.entries()) {
    const prefix = `locations[${index}]`;

    if (seenIds.has(location.id)) {
      errors.push(`${prefix}.id "${location.id}" is duplicated`);
    } else {
      seenIds.add(location.id);
    }

    // Several locations may share one country flag; ids are what must be unique.
    if (!isValidFlagCode(location.flag) && location.flag !== "") {
      errors.push(`${prefix}.flag is not a supported country code`);
    }

    for (const locale of locales) {
      if (typeof location.translations[locale]?.country !== "string") {
        errors.push(`${prefix}.translations.${locale}.country must be a string`);
      }
    }

    if (location.offices.length === 0) {
      errors.push(`${prefix}.offices must contain at least one office`);
    }

    const officeIds = new Set<string>();
    for (const [officeIndex, office] of location.offices.entries()) {
      const officePrefix = `${prefix}.offices[${officeIndex}]`;

      if (!office.id.trim()) {
        errors.push(`${officePrefix}.id is required`);
      } else if (officeIds.has(office.id)) {
        errors.push(`${officePrefix}.id "${office.id}" is duplicated`);
      } else {
        officeIds.add(office.id);
      }

      if (typeof office.email !== "string") {
        errors.push(`${officePrefix}.email must be a string`);
      } else if (office.email.length > 254) {
        errors.push(`${officePrefix}.email must be at most 254 characters`);
      }

      for (const locale of locales) {
        const translation = office.translations[locale];
        for (const field of MAP_OFFICE_FIELDS) {
          if (typeof translation[field.key] !== "string") {
            errors.push(
              `${officePrefix}.translations.${locale}.${field.key} must be a string`
            );
          } else if (
            translation[field.key].length >
            (field.key === "registeredAddress" ? 500 : 200)
          ) {
            errors.push(
              `${officePrefix}.translations.${locale}.${field.key} is too long`
            );
          }
        }
      }
    }
  }

  const locationIds = new Set(normalized.locations.map((location) => location.id));

  if (payload.flagSize !== undefined && !MAP_FLAG_SIZES.includes(payload.flagSize as MapFlagSize)) {
    errors.push("flagSize must be one of sm, md, lg");
  }

  if (payload.connections !== undefined) {
    if (!Array.isArray(payload.connections)) {
      errors.push("connections must be an array when provided");
    } else if (normalized.connections) {
      for (const [index, connection] of normalized.connections.entries()) {
        const prefix = `connections[${index}]`;

        if (!locationIds.has(connection.from)) {
          errors.push(`${prefix}.from "${connection.from}" is not a valid location id`);
        }
        if (!locationIds.has(connection.to)) {
          errors.push(`${prefix}.to "${connection.to}" is not a valid location id`);
        }
      }
    }
  }

  return errors;
}

export function pruneConnectionsForLocation(
  connections: MapConnection[] | undefined,
  locationId: string
): MapConnection[] | undefined {
  if (!connections?.length) return connections;

  const pruned = connections.filter(
    (connection) => connection.from !== locationId && connection.to !== locationId
  );

  return pruned.length > 0 ? pruned : undefined;
}

/** Per field: a blank value in the locale falls back to the English one. */
function pickTranslationField<T extends object, K extends keyof T>(
  translations: { en: T } & Partial<Record<Locale, T>>,
  locale: Locale,
  key: K
): T[K] {
  const own = translations[locale]?.[key];
  return typeof own === "string" && !own.trim() ? translations.en[key] : (own ?? translations.en[key]);
}

export function resolveMapLocationsForLocale(
  locations: MapLocation[],
  locale: Locale
): ResolvedMapLocation[] {
  return locations.map((location) => {
    return {
      id: location.id,
      x: location.x,
      y: location.y,
      flag: getCountryCode(location.flag) || location.flag,
      country: pickTranslationField(location.translations, locale, "country"),
      hasFactories: location.hasFactories,
      sendOnly: location.sendOnly,
      offices: location.offices.map((office) => {
        return {
          id: office.id,
          ...Object.fromEntries(
            MAP_OFFICE_FIELDS.map((field) => [
              field.key,
              pickTranslationField(office.translations, locale, field.key),
            ])
          ),
          email: office.showEmail === false ? "" : office.email,
          ...(office.showPhone === false ? { phone: "" } : {}),
        } as ResolvedMapOffice;
      }),
    };
  });
}

/** Blanks email/phone of offices with the matching toggle off. Pure; keeps flags. */
export function stripHiddenOfficeContacts(
  data: MapLocationsData
): MapLocationsData {
  return {
    ...data,
    locations: data.locations.map((location) => ({
      ...location,
      offices: location.offices.map((office) => {
        if (office.showEmail !== false && office.showPhone !== false) {
          return office;
        }
        const hidePhone = office.showPhone === false;
        return {
          ...office,
          email: office.showEmail === false ? "" : office.email,
          translations: hidePhone
            ? (Object.fromEntries(
                locales.map((locale) => [
                  locale,
                  { ...office.translations[locale], phone: "" },
                ])
              ) as Record<Locale, MapOfficeTranslation>)
            : office.translations,
        };
      }),
    })),
  };
}
