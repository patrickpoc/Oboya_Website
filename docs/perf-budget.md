# Performance budget

Measured with `npm run lighthouse` against a production build (`npm run build && npm start -p 3001`), mobile by default (`FORM_FACTOR=desktop` for desktop). Routes: `/en`, `/en/solutions`, `/en/shop`, `/en/shop/c/propagation`, one PDP.

| Metric | Budget |
|--------|--------|
| LCP (mobile) | <= 2.0 s (script fails above 2.5 s) |
| CLS | < 0.05 (script fails above 0.1) |
| TBT | <= 300 ms |
| Lighthouse scores | Performance >= 90, Accessibility >= 95, Best practices >= 95, SEO >= 95 |
| Initial JS (gzip) | <= 250 kB home, <= 350 kB shop |
| Font preloads in `<head>` | <= 4 (Neue Haas Black + Roman, Plus Jakarta 400 + 700) |

Rules: the hero video never loads on mobile, Data Saver or 2G/3G, and on desktop starts only after window load plus idle. No page-level `Suspense` around `useSearchParams` on static pages; read `window.location.search` in an effect instead.
