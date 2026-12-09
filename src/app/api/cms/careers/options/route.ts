import { NextResponse } from "next/server";
import {
  CAREERS_OPTION_LIST_KEYS,
  normalizeCareersOptions,
  removedOptionsInUse,
  usedOptionValues,
} from "@/lib/cms/careers/options";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { CareersError, careersErrorResponse } from "@/lib/cms/server/careers-core.server";
import { listOpenings } from "@/lib/cms/server/careers-openings.server";
import { readCareersOptionsStrict, saveCareersOptionsDurable } from "@/lib/cms/server/careers-options.server";
import { revalidateCareersPage } from "@/lib/cms/revalidate-site";
import { CmsReadError, readFailureResponse } from "@/lib/cms/server/strict-read";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { noStoreHeaders } from "@/lib/security/http-cache";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Managed lists plus, per list, the ids used by any opening (archived included). */
async function load() {
  const [options, openings] = await Promise.all([readCareersOptionsStrict(), listOpenings({ status: "all" })]);
  const used = usedOptionValues(openings);
  const usage = Object.fromEntries(
    CAREERS_OPTION_LIST_KEYS.map((key) => {
      const counts: Record<string, number> = {};
      for (const o of openings) {
        const v = { country: o.countryCode, department: o.department, employmentType: o.employmentType, seniority: o.seniority }[key];
        if (v) counts[v] = (counts[v] ?? 0) + 1;
      }
      return [key, counts];
    })
  );
  return { options, used, usage };
}

export async function GET() {
  const auth = await cmsGuard("careers", "view");
  if ("response" in auth) return auth.response;
  try {
    const { options, usage } = await load();
    return NextResponse.json({ options, usage }, { headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    return careersErrorResponse(error, "Failed to load careers options");
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("careers", "edit");
  if ("response" in auth) return auth.response;
  try {
    const raw = (await request.json().catch(() => null)) as { options?: unknown } | null;
    if (!raw || typeof raw !== "object" || !raw.options || typeof raw.options !== "object") {
      throw new CareersError(400, "invalidBody");
    }
    const next = normalizeCareersOptions(raw.options);
    const { options: before, used } = await load();
    const blocked = removedOptionsInUse(next, used);
    if (blocked.length > 0) {
      return NextResponse.json(
        { error: "optionInUse", blocked },
        { status: 409, headers: noStoreHeaders }
      );
    }
    const saved = await saveCareersOptionsDurable(next);
    await auditChange({
      user: auth.user,
      module: "careers",
      entityType: "careers_options",
      entityId: "careers-options",
      label: "Careers filters & options",
      action: "update",
      before: { lists: before.lists, filters: before.filters },
      after: { lists: saved.lists, filters: saved.filters },
    });
    try {
      revalidateCareersPage();
    } catch {
      // Revalidation unavailable outside a request scope.
    }
    return NextResponse.json({ options: saved }, { headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof CmsReadError) return readFailureResponse(error);
    return careersErrorResponse(error, "Failed to save careers options");
  }
}
