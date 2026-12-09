"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { CountryPicker, Flag, useCountryList } from "@/components/ui/country-combobox";
import { buildE164, splitE164 } from "@/lib/account/countries/phone";
import { getWorldCountryByCode } from "@/lib/contact/world-countries";
import { cn } from "@/lib/utils";

/**
 * Calling-code picker (flag + "+55") and national number. `value`/`onChange` use E.164 ("" when empty).
 * `defaultCountry` is used until the user picks one or `value` carries its own calling code.
 */
export function PhoneInput({
  id, value, onChange, defaultCountry = "US", disabled, placeholder, className, "aria-invalid": invalid, "aria-describedby": describedBy,
}: {
  id?: string; value: string; onChange: (e164: string) => void; defaultCountry?: string; disabled?: boolean;
  placeholder?: string; className?: string; "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  const t = useTranslations("common.countryPicker");
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const countries = useCountryList();
  const parsed = value ? splitE164(value, picked ?? defaultCountry) : null;
  const country = parsed?.country ?? picked ?? defaultCountry;
  const dial = getWorldCountryByCode(country)?.dial ?? "+";
  const [text, setText] = useState(parsed?.national ?? "");
  // External changes (loaded profile, reset) replace the typed text; our own edits already match.
  if (buildE164(dial, text) !== (value || "")) setText(parsed?.national ?? "");

  const emit = (c: string, raw: string) => onChange(buildE164(getWorldCountryByCode(c)?.dial ?? "+", raw));
  const onText = (raw: string) => {
    if (raw.trim().startsWith("+")) { // pasted international number
      const p = splitE164(raw, country);
      if (p) { setPicked(p.country); setText(p.national); return onChange(buildE164(p.dial, p.national)); }
    }
    setText(raw);
    emit(country, raw);
  };

  return (
    <div ref={rowRef} className={cn("flex gap-2", className)}>
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t("callingCode")}: ${dial}`}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex h-11 shrink-0 items-center gap-2 rounded-lg border border-input bg-white px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Flag code={country} />
        <span className="tabular-nums">{dial}</span>
        <ChevronDown className="size-4 text-oboya-blue-dark/60" aria-hidden />
      </button>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        maxLength={24}
        onChange={(e) => onText(e.target.value)}
        className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-white px-3 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
      />
      <CountryPicker
        open={open}
        onOpenChange={setOpen}
        anchorRef={rowRef}
        returnFocusRef={btnRef}
        countries={countries}
        value={country}
        showDial
        title={t("callingCode")}
        onSelect={(c) => { setPicked(c); emit(c, text); }}
      />
    </div>
  );
}
