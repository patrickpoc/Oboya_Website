export const SAVED_VIEW_SCOPES = ["customers", "orders"] as const;
export type SavedViewScope = (typeof SAVED_VIEW_SCOPES)[number];

export type SavedView = {
  id: string;
  scope: SavedViewScope;
  name: string;
  filters: Record<string, unknown>;
  columns: string[];
  sort: string | null;
  shared: boolean;
  mine: boolean;
};

export type SavedViewInput = {
  scope: SavedViewScope;
  name: string;
  filters: Record<string, unknown>;
  columns: string[];
  sort: string | null;
  shared: boolean;
};

const MAX_FILTERS_BYTES = 4_000;
const MAX_COLUMNS = 30;

export function isSavedViewScope(value: unknown): value is SavedViewScope {
  return (SAVED_VIEW_SCOPES as readonly unknown[]).includes(value);
}

/** Validates a create body, or (partial) an update body. Returns null when invalid. */
export function parseSavedViewInput(raw: unknown, partial: true): Partial<SavedViewInput> | null;
export function parseSavedViewInput(raw: unknown, partial?: false): SavedViewInput | null;
export function parseSavedViewInput(
  raw: unknown,
  partial = false
): Partial<SavedViewInput> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const out: Partial<SavedViewInput> = {};

  if (!partial || body.scope !== undefined) {
    if (!isSavedViewScope(body.scope)) return null;
    out.scope = body.scope;
  }
  if (!partial || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 80) return null;
    out.name = name;
  }
  if (!partial || body.filters !== undefined) {
    const filters = body.filters ?? {};
    if (typeof filters !== "object" || Array.isArray(filters)) return null;
    if (JSON.stringify(filters).length > MAX_FILTERS_BYTES) return null;
    out.filters = filters as Record<string, unknown>;
  }
  if (!partial || body.columns !== undefined) {
    const columns = body.columns ?? [];
    if (
      !Array.isArray(columns) ||
      columns.length > MAX_COLUMNS ||
      !columns.every((c) => typeof c === "string" && c.length > 0 && c.length <= 40)
    ) {
      return null;
    }
    out.columns = columns as string[];
  }
  if (!partial || body.sort !== undefined) {
    const sort = body.sort ?? null;
    if (sort !== null && (typeof sort !== "string" || sort.length > 40)) return null;
    out.sort = sort as string | null;
  }
  if (!partial || body.shared !== undefined) {
    const shared = body.shared ?? false;
    if (typeof shared !== "boolean") return null;
    out.shared = shared;
  }
  return out;
}

type Row = {
  id: string;
  user_id: string;
  scope: string;
  name: string;
  filters: unknown;
  columns: unknown;
  sort: string | null;
  shared: boolean;
};

export function rowToSavedView(row: Row, userId: string): SavedView {
  return {
    id: row.id,
    scope: row.scope as SavedViewScope,
    name: row.name,
    filters:
      row.filters && typeof row.filters === "object" && !Array.isArray(row.filters)
        ? (row.filters as Record<string, unknown>)
        : {},
    columns: Array.isArray(row.columns) ? row.columns.filter((c): c is string => typeof c === "string") : [],
    sort: row.sort,
    shared: row.shared,
    mine: row.user_id === userId,
  };
}
