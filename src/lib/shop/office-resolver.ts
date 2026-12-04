import type { Locale } from "@/i18n/routing";
import {
  normalizeMapLocations,
  resolveMapLocationsForLocale,
  type MapLocationsData,
  type ResolvedMapLocation,
  type ResolvedMapOffice,
} from "@/lib/map-locations";
import { getCountryByCode } from "@/lib/shop/catalog";
import type { ResolvedOffice } from "@/lib/shop/types";
import staticMapData from "../../../data/map-locations.json";

function pickPrimaryOffice(
  location: ResolvedMapLocation,
  primaryOfficeId?: string
): ResolvedMapOffice {
  if (primaryOfficeId) {
    const match = location.offices.find((office) => office.id === primaryOfficeId);
    if (match) return match;
  }
  return (
    location.offices.find((office) => office.id.endsWith("-office")) ??
    location.offices[0]
  );
}

function toResolvedOffice(
  location: ResolvedMapLocation,
  office: ResolvedMapOffice
): ResolvedOffice {
  const extended = office as ResolvedMapOffice & { businessHours?: string };
  return {
    locationId: location.id,
    officeId: office.id,
    country: location.country,
    flag: location.flag,
    company: office.company,
    partner: office.partner,
    operationType: office.operationType,
    city: office.city,
    facility: office.facility,
    segments: office.segments,
    phone: office.phone,
    email: office.email,
    businessHours: extended.businessHours ?? "",
  };
}

export function getMapLocationsForLocale(
  locale: Locale,
  mapData?: MapLocationsData
) {
  const normalized = normalizeMapLocations(mapData ?? staticMapData);
  return resolveMapLocationsForLocale(normalized.locations, locale);
}

export function getPrimaryOfficeByCountryCode(
  countryCode: string,
  locale: Locale,
  mapData?: MapLocationsData
): ResolvedOffice | null {
  const locations = getMapLocationsForLocale(locale, mapData);
  const matching = locations.filter(
    (item) => item.flag.toUpperCase() === countryCode.toUpperCase() && item.offices.length > 0
  );
  if (matching.length === 0) return null;

  const shopCountry = getCountryByCode(countryCode);
  const primaryId = shopCountry?.primaryOfficeId;
  const location =
    (primaryId && matching.find((item) => item.offices.some((o) => o.id === primaryId))) ||
    matching[0];
  const office = pickPrimaryOffice(location, primaryId);
  return toResolvedOffice(location, office);
}
