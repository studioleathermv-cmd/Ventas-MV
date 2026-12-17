# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

MV Leather Studio: an online leather-clothing store (`index.html`) + internal admin
panel (`admin.html`), both static files backed by one shared Supabase project.
See `README.md` for the feature list and Supabase setup; this file covers the
architecture and conventions that aren't obvious from a single file.

## No build step — how to "develop", test and deploy

- There is **no framework, no bundler, no npm, no test suite**. Each app is a single
  self-contained HTML file with inline CSS and vanilla JS. Edit the HTML directly.
- **Syntax-check before every commit** (there's no CI that does it for you):
  ```
  node -e 'const fs=require("fs");for(const f of ["index.html","admin.html"]){const h=fs.readFileSync(f,"utf8");let m,i=0,e=0;const re=/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;while((m=re.exec(h))){i++;try{new Function(m[1])}catch(x){e++;console.log(f,"#"+i,x.message)}}console.log(f,e?e+" err":"OK")}'
  ```
- **Deploy = commit + push to `main`.** GitHub Pages auto-builds via the
  "pages build and deployment" workflow and serves the custom domain
  `mvleatherstudio.com` (see `CNAME`). Allow ~1–3 min to go live.
- GitHub Pages sometimes fails the deploy with a transient **HTTP 503**
  ("is githubstatus.com reporting a Pages outage?"). This is not a code problem —
  re-trigger with an empty commit (`git commit --allow-empty`) once Pages recovers.
- Verify a deploy via the GitHub Actions "pages build and deployment" runs
  (conclusion `success`) for the pushed SHA.

## ALWAYS bump the version constant when you edit a file

Version strings are shown in the UI (store footer / admin header) and are how the
user confirms a deploy went live and how caches bust. Bump the matching one on
every change:
- `index.html`: `const STORE_VERSION = 'vX.YZ'`
- `admin.html`: `const APP_VERSION = 'vX.YZ'`
- `sw.js`: `const CACHE = 'ventas-mv-vNN'` (bump when cached static assets change)

## Supabase access model (CRITICAL — read before touching data or auth)

- One Supabase project, accessed from the browser with the inline **publishable/anon
  key**. RLS is effectively **"anon all"**: tables have a policy granting the `anon`
  role full read/write. The public store AND the admin both operate as `anon`.
- There is generally **no policy for the `authenticated` role**, so if a Supabase Auth
  session exists, queries return **0 rows**. This has bitten us repeatedly:
  - **Store:** a customer logging in (Google/email) would otherwise see an empty
    catalog. Mitigation: on an empty/failed result the store re-fetches the catalog
    and config via a direct anonymous REST fetch (`fetchPublico` /
    `fetchCatalogoPublico`) using the anon key, bypassing the session.
  - **Admin:** password login (`APP_PWD`) is just a UI gate and never creates a
    Supabase session (stays `anon`). Google login is only an **identity check**
    (`checkGoogleSession` validates the email against `ALLOWED_EMAILS`); after
    validating it **signs out of Supabase Auth and reloads** so data queries run as
    `anon`. Do not "fix" this by leaving the user authenticated.
- **Security tradeoff (documented):** this is convenience-level, not strong security —
  anyone with the public key can write. Don't assume RLS protects anything.

## Store ⇆ admin data flow

- Web checkouts insert into `ventas` with `origen=web`; they appear in the admin's
  order tracking and fire a push notification (Edge Function `send-push`).
- Store/admin share helper functions that are **duplicated in each file** (e.g.
  `esc`/`escapeHtml`, `arr`, `money`/`fmtMoney`, `catNorm`, `materialLabel`). If you
  change behavior that must match on both sides, edit both files.

## Store config lives in `tienda_config` (key/value)

- The store reads all rows into `store.cfg`; the admin "Ajustes de la tienda" form
  upserts by `clave`. To add a setting: add the input in the admin form, load it in
  `fillTiendaCfgForm`, save it in `guardarTiendaCfg`, and read `store.cfg.<clave>` in
  the store. Existing keys include `whatsapp`, `instagram`, `meta_pixel_id`,
  `stats_corte`, `alias_transferencia`, `descuento_transferencia`, `demora_dias`.
- **Precio por material** de un producto: clave `variantes:<id del producto>` con un JSON
  `[{material, precio, precio_anterior, fotos:[urls]}]` (2 o más). Lo carga el formulario de producto
  del panel; la tienda muestra el selector «Material» y el carrito guarda «Nombre · Material» con su precio.

## Product images live in Supabase Storage

- Images are URLs in `productos.imagenes`, stored in the public Storage bucket
  `productos` (older rows may still be base64 data URIs — code handles both). New
  uploads go through `procesarYSubirFoto`/`subirBlobAStorage` (compress in-browser →
  upload → store URL) with a **data-URI fallback** if Storage is unreachable.
- The admin product list intentionally avoids loading the heavy `imagenes` payload
  and lazy-loads thumbnails (`IntersectionObserver` + `_thumbCache`); full images
  load on edit. The "Optimizar fotos" tool migrates legacy data-URI images to
  Storage. Keep the list query lightweight — loading every image at once froze the
  admin.

## Analytics / Meta Ads

- The Meta Pixel loads only after cookie consent and only if `meta_pixel_id` is set.
  `fbTrack()` fires `ViewContent`, `AddToCart`, `InitiateCheckout`, `Purchase` so ad
  campaigns can optimize for sales and retarget. Add new conversion events via
  `fbTrack(...)` at the relevant interaction point.

## Migrations, functions, agent

- SQL migrations in `supabase/migrations/` run **in order** (`0001`…`0010`). Seed
  scripts (`supabase/seed_*.sql`) are optional one-offs for the SQL editor.
- Edge Functions: `crear-preferencia-mp` (Mercado Pago checkout — optional, checkout
  falls back to WhatsApp without it) and `send-push` (order push notifications).
- `.claude/agents/mejoras-tienda.md` is a read-only auditor that proposes a
  prioritized improvement backlog; a scheduled routine implements one item per run.

## Conventions

- UI text, code comments and commit messages are in **Spanish (Argentina)** — match it.
- The `sw.js` service worker is **network-first for HTML** (so a deploy isn't masked
  by a stale cached page) and cache-first for static assets; it never caches
  cross-origin (Supabase) requests.

## ⚠ TÍTULOS DE TABLA: nunca más anchos que el dato (vale SIEMPRE, en todo formato)

Pedido del dueño, 15/11/2026: los títulos de una tabla nunca son más anchos que el contenido. Vale para toda tabla, en el
chat, Excel, PDF, HTML, SVG, imagen o pantalla de una app.

1. **El ancho de cada columna lo pone su dato más largo, nunca el título.**
2. Si el título es más ancho que el dato, **se parte en 2 o 3 renglones**: `Precio<br>lista`, `Uni<br>x caja`, `Dto<br>vol`,
   `Neto<br>c/IVA`. Si con 3 renglones no alcanza, se abrevia (`Cód.`, `Cant.`, `Lím. crédito`).
3. **Según el formato:** Excel → `wrap_text` en la fila de títulos y el ancho de la columna según el dato (openpyxl:
   `Alignment(wrap_text=True)` y `column_dimensions[...].width`). HTML o PDF → `<br>` en el `<th>`, y `white-space: nowrap`
   **sólo en las celdas de datos, nunca en los títulos**. Markdown → `<br>` dentro del título, o abreviar.
4. **Antes de entregar, revisar columna por columna**: si alguna quedó más ancha por su título que por su dato, está mal y
   se corrige antes de mandarla.
