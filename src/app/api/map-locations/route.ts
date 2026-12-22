import {
  stripHiddenOfficeContacts,
  validateMapLocations,
  type MapLocationsData,
} from "@/lib/map-locations";
import {
  readMapLocations,
  writeMapLocations,
} from "@/lib/map-locations.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { revalidateMapPages } from "@/lib/cms/revalidate-site";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { NextResponse } from "next/server";
import { isSameOrigin, readBoundedJson } from "@/lib/security/public-request";

export async function GET() {
  try {
    const data = await readMapLocations();
    return NextResponse.json(stripHiddenOfficeContacts(data));
  } catch (error) {
    console.error("Failed to read map locations:", error);
    return NextResponse.json(
      { error: "Failed to read map locations" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  const auth = await cmsGuard("global_presence", "edit");
  if ("response" in auth) return auth.response;

  try {
    if (!isSameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const read = await readBoundedJson(request, 1_000_000);
    if (!read.ok) return NextResponse.json({ error: read.status === 413 ? "Payload too large" : "Invalid body" }, { status: read.status });
    const body = read.body as MapLocationsData;
    const errors = validateMapLocations(body);

    if (errors.length > 0) {
      return NextResponse.json({ errors }, { status: 400 });
    }

    const before = await readMapLocations().catch(() => undefined);
    await writeMapLocations(body);
    await auditChange({
      user: auth.user,
      module: "global_presence",
      entityType: "map_locations",
      entityId: "map-locations",
      label: "Global Presence map",
      action: "update",
      before,
      after: body,
    });
    revalidateMapPages();

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to write map locations:", error);
    return NextResponse.json(
      { error: "Failed to write map locations" },
      { status: 500 }
    );
  }
}
