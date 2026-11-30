# CRM catalog export API (Contract B)

`GET {SITE}/api/integrations/crm/products?cursor=<opaque>&limit=<1..200>`

Returns every product (drafts, archived and soft-deleted included), ordered by `(updated_at, id)` ascending, in keyset pages.

## Authentication

Header `X-Oboya-Signature: t=<unix seconds>,v1=<hex>` where

```
v1 = HMAC_SHA256(CRM_CATALOG_SECRET, "<t>.GET.<pathname><search>")
```

- `pathname` is the URL path (`/api/integrations/crm/products`).
- `search` is the query string **including the leading `?`**, or an empty string when there is no query. It must be byte for byte what is sent: no reordering, no re-encoding.
- `|now - t| <= 300` seconds. `v1` is 64 lowercase hex characters.
- The secret is used trimmed (no surrounding whitespace); trim it on your side too.
- Send only `limit` and `cursor` as query parameters, and sign exactly the string you pass to fetch/curl.
- The secret is at least 32 characters, server-only on both sides, and different from `INBOUND_LEADS_SECRET`.

## Responses

| Status | Body | When |
|---|---|---|
| 200 | `{ "items": [...], "nextCursor": "<opaque>" \| null }` | ok |
| 400 | `{"error":"invalid_request"}` | `limit` not an integer in 1..200 (default 100), repeated, or malformed `cursor` |
| 401 | `{"error":"unauthorized"}` | any signature problem (identical body) |
| 429 | `{"error":"rate_limited"}` + `Retry-After` | 120 requests/min (per server instance), or too many failed signatures per IP |
| 500 | `{"error":"internal_error"}` | database error |
| 503 | `{"error":"not_configured"}` | secret missing, too short, or equal to `INBOUND_LEADS_SECRET`; or service role unavailable |

All responses carry `Cache-Control: no-store`. Authentication is checked before parameters, so a bad signature with a bad cursor is 401.

## Item

`id, sku, status (draft|published|archived), deletedAt, updatedAt, name, shortDescription` (both `{en,"pt-BR",es,"zh-CN"}`)`, brandId, categoryId, subcategoryId, saleMode (stock|quote), moq, prices, enabledCountries, availability, stockStatus, stockQuantity, unlimitedStock, colorVariants ([{id, name:{en,"pt-BR",es,"zh-CN"}}], base color excluded), tags, imageUrl`.

- `updatedAt` and `deletedAt` are the exact database strings (microsecond precision). Do not round-trip them through a float or a JS `Date`.
- `brandId` is `null` for products without a brand; legacy ids are not guaranteed to exist anywhere. Do not treat it as a key.
- `imageUrl` is the first image of the product (not the featured color), absolute, or `null`.

## Cursor and sync semantics

The cursor is opaque; never build one. Pass `nextCursor` back as `cursor` until it is `null`.

- Full sync: start without a cursor and page to the end.
- Incremental sync: store the **last non-null** `nextCursor` and resume from it next run (the last page is re-read; upserts must be idempotent). `null` on the last page means there is no cursor to store.
- Edited rows reappear because editing bumps `updated_at`.
- Rows deleted permanently (hard delete, or soft-deleted rows purged after 24 h) disappear without a tombstone. Run a periodic full sync and mark ids that are no longer present as removed.
- `updated_at` is the transaction start time, so a long transaction can commit a row with a timestamp behind your cursor. The periodic full sync covers that too.

## Node example

```js
import { createHmac } from "node:crypto";

const SITE = "https://www.example.com";
const SECRET = process.env.CRM_CATALOG_SECRET.trim();
const PATH = "/api/integrations/crm/products";

async function page(cursor) {
  const search = "?limit=200" + (cursor ? `&cursor=${cursor}` : "");
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", SECRET).update(`${t}.GET.${PATH}${search}`).digest("hex");
  const res = await fetch(`${SITE}${PATH}${search}`, { headers: { "X-Oboya-Signature": `t=${t},v1=${v1}` } });
  if (!res.ok) throw new Error(`catalog ${res.status}`);
  return res.json();
}

let cursor = null;
do {
  const { items, nextCursor } = await page(cursor);
  // upsert items here
  cursor = nextCursor;
} while (cursor);
```

## curl + openssl example

```sh
SITE=https://www.example.com
P=/api/integrations/crm/products
Q='?limit=50'            # use exactly this string in the URL below; use Q='' if there is no query
T=$(date +%s)
SIG=$(printf '%s' "$T.GET.$P$Q" | openssl dgst -sha256 -hmac "$(printf '%s' "$CRM_CATALOG_SECRET" | tr -d '[:space:]')" -hex | sed 's/^.* //')
curl -s "$SITE$P$Q" -H "X-Oboya-Signature: t=$T,v1=$SIG"
```
