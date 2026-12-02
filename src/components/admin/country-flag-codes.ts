import { countries } from "country-flag-icons";
import * as FlagIcons from "country-flag-icons/react/3x2";

/** Every ISO alpha-2 code the flag package ships a 3x2 component for (sorted, unique). */
export function getFlagCountryCodes(): string[] {
  const exported = FlagIcons as unknown as Record<string, unknown>;
  return Array.from(new Set(countries))
    .filter((code) => /^[A-Z]{2}$/.test(code) && typeof exported[code] === "function")
    .sort();
}
