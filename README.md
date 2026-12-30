# TuffBYOK — Bring Your Own Key AI Chat

A sleek, **frosted-glass** AI chat workspace (ClickUp Brain MAX–inspired) that runs
**100% client-side**. Bring your own API keys for OpenAI, Claude, Gemini, OpenRouter, LiteRouter, LinkAPI, Arena, AIHubMix, NVIDIA NIM, Requesty, Vercel AI Gateway, Cloudflare Workers AI, Qwen Cloud, SiliconFlow,
LiteLLM, Groq, DeepSeek, xAI, Mistral, Ollama — or any OpenAI-compatible router — and chat
with streaming, reasoning visualization, and rich diagnostics. No account, no server database.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

Open the app, click **API Keys & Routers** (top-right pill), paste a key (e.g. an
[OpenRouter](https://openrouter.ai/keys) key), pick a model from the top-bar switcher,
and start chatting. `⌘K` / `Ctrl+K` starts a new chat; `⌘\` toggles the sidebar.

### Provider logos (Logo.dev) — getting your publishable key

Brand logos are loaded from the [Logo.dev](https://logo.dev) CDN by domain
(`https://img.logo.dev/{domain}?token=…`), theme-aware for dark/light mode.
Logo.dev protects its CDN with a **publishable key** (starts with `pk_…`).
It's free, no credit card required:

1. Go to [logo.dev/signup](https://www.logo.dev/signup) and create an account —
   **Continue with Google**, **Continue with GitHub**, or email + password.
2. You'll land in the Logo.dev dashboard (see also the
   [playground](https://www.logo.dev/dashboard/playground)). Find your
   **publishable key** there (API keys / project settings — it looks like
   `pk_7a3f…`). Publishable keys are safe to embed in frontend code; use a
   different, secret key only from servers.
3. Set it as an environment variable:
   - **Local dev:** create `.env.local` in the project root (see `.env.example`):
     ```bash
     NEXT_PUBLIC_LOGO_DEV_TOKEN=pk_xxxxxxxxxxxx
     ```
     then restart `npm run dev`.
   - **Vercel:** Project → Settings → Environment Variables → add
     `NEXT_PUBLIC_LOGO_DEV_TOKEN`, then redeploy (env changes apply to new
     deployments).
4. Hard-refresh the app — real provider logos (OpenAI, Claude, xAI, DeepSeek…)
   now load from the Logo.dev CDN.

Without a token (or if a logo is missing), the UI shows neutral monogram tiles
instead of logos — everything else works the same. To test your key directly,
open `https://img.logo.dev/openai.com?token=pk_YOUR_KEY&size=96` in a browser.

## Deploy to Vercel (1-click)

This is a standard Next.js App Router project — zero-config deploy:

1. Push this repo to GitHub.
2. In [vercel.com](https://vercel.com/new), import the repository. Framework preset:
   **Next.js**. No environment variables are required.
3. Deploy. The optional `/api/proxy` route runs as an Edge Function automatically.

Your keys and chats are **never** stored on Vercel — they live in the visitor's browser.

## Features

- **Context meter** — the composer shows estimated tokens for the current chat against the model's context window (`10k / 524k`; turns amber past 75%, red past 90%, exact counted numbers in the tooltip).
- **Keyboard shortcuts** — `/` jumps to the composer, ⌘K new chat, ⌘\ toggles the sidebar (full list via the sidebar's Keyboard shortcuts button).
- **Frosted glass UI** — deep obsidian canvas, ambient mesh gradients, glass sidebar,
  floating header pill, model popover, settings modal, thinking cards and composer.
  Dark and light themes (top-right toggle). Deliberately monochrome: crisp off-white
  primary actions on near-black, with color reserved for status (amber/red warnings,
  green free badges) — no always-on status dots cluttering the bars.
- **Rich markdown** — GFM tables/task-lists, KaTeX math, syntax-highlighted code blocks, and inline HTML from the model (e.g. `<kbd>` keycaps) all render; raw HTML passes through a sanitizer that strips scripts, event handlers and `javascript:` URLs.
- **Key & cost controls** — per-provider **Test key** validation with classified failure reasons, primary+backup keys with auto-rotation (and a visible notice when it happens), per-message token/cost footers from a live-updated pricing chain, and optional **budget caps** (soft warning + hard stop) in Settings → Data & Backup. Keys are sent only in request headers, never URLs, and there is no analytics/logging of keys.
- **Tool-call visibility** — when a model calls tools, the chat shows a chip per call (tool name, argument preview; expand for full arguments/result): OpenAI-style streamed `tool_calls`, Anthropic `tool_use`/server tools (web search, code execution results included), Gemini `functionCall` parts, and inline `<tool_call>` markup from open models (Hermes/Qwen formats). This app doesn't execute tools itself — cards are a faithful record of what the provider ran/returned.
- **Account balance** — Settings provider cards for OpenRouter, DeepInfra, DeepSeek, Together, OpenAI, Arena, Kilo and a few others (plus custom endpoints) get a **Balance** button: remaining credits where the provider exposes them (promotional/granted credit included in the granted-vs-used breakdown), per-key usage where that's all the API allows, month spend for Together. Arena has no balance API — the button probes common paths and otherwise points you to platform.arena.ai/dashboard Usage.
- **Run code & artifacts** — JavaScript code blocks get a **Run** button (executes in a sandboxed iframe with captured console output; an 8s timeout stops runaways) and substantial HTML/JS/JSX blocks get an **Artifact** button opening a side panel (right column on desktop, full-screen on mobile) with a live preview — HTML renders directly, React/TSX is transpiled with Babel + React from CDN inside the sandbox — plus code view, copy and download. Sandbox iframes are opaque-origin: ran code can't touch this app's storage or keys.
- **Provider & model switcher** — real Logo.dev brand logo, provider as secondary text, live catalog sync,
  search, and manual model-ID entry. Routed models show their *family* icon
  (e.g. Claude's asterisk for `anthropic/claude-3.7-sonnet` via OpenRouter).
- **Routers first-class** — OpenRouter live catalog (pricing + context badges);
  unlimited custom OpenAI-compatible endpoints (LiteLLM, Portkey, Cloudflare AI
  Gateway…) with base URL, key, custom headers JSON, and `/v1/models` auto-fetch.
- **Direct providers** — OpenAI, Anthropic (with
  `anthropic-dangerous-direct-browser-access: true` and extended-thinking parsing),
  Google Gemini (thought parts), xAI, DeepSeek, Groq, Mistral, Ollama (local).
- **Picker visibility** — hide providers without keys, local providers, or individual providers from the model picker (Settings → Providers & Routers, eye buttons on the cards); the picker shows how many are hidden with a manage shortcut.
- **Favourites & per-model logos** — star models in the picker (they pin to a Favourites section and float first in results) and star providers on their chips/cards (they pin first in the chip row). Icons always resolve per-model first (Grok, Claude, ChatGPT, Gemini, Flux, Granite, …), then the creator logo, then the provider logo/favicon.
- **Dual keys with auto-rotation** — every provider (and custom endpoint) accepts a backup API key alongside the primary (Settings → Providers). If the active key fails with an auth/quota/rate-limit error before any output streams, the request retries once on the backup key, and later requests prefer whichever key worked.
- **Media-friendly providers** — Together AI, Fireworks, DeepInfra, Nebius AI Studio, Chutes, AI/ML API, Novita and Replicate (all with free signup credits) join text/image/video/audio catalogs; image models on Together/Fireworks/DeepInfra/Nebius/AI/ML API route to their OpenAI-compatible `/images/generations` endpoints, and image/video models carry badges in the picker.
- **Web search toggle** — the composer's Web search button lets supported models search the live web server-side (OpenRouter `web-search` plugin, Anthropic `web_search` tool, Gemini grounding, OpenAI search-preview models, Grok live search); unsupported providers/models ignore it safely.
- **Thinking visualization** — parses `<think>` tags, Anthropic `thinking` blocks,
  OpenAI/OpenRouter reasoning deltas and Gemini thought parts into a frosted
  “Thought process” accordion with a live timer; auto-collapses when the answer streams.
- **Rich errors, never generic** — pattern-aware classification across statuses and
  provider payloads: invalid/missing key & model-access 403s, 429 rate limits (with
  live `Retry-After` countdown), insufficient balance/credits (402/quota codes),
  decommissioned/retired models, context-length exceeded, content-policy blocks,
  provider overload (529) and timeouts, CORS/network (1-click “enable proxy & retry”).
  Each callout offers the right recovery action (billing link, browse models, key
  settings), a copyable details payload, a raw-details drawer, and inline Retry.
  Mid-stream SSE error events are surfaced the same way instead of ending silently.
- **Cross-provider model search** — the model picker can search *all* providers/routers
  at once (or scope to one), with a **Free** filter ( `:free` IDs / $0 pricing),
  per-row pricing + context + capability glyphs, recent models, ↑/↓ keyboard
  navigation, copy-model-ID, live catalog sync (per-provider or all-at-once), and
  manual model-ID entry with family logos.
- **CORS proxy** — per-provider “Use Vercel Proxy for CORS” toggle routes requests
  through the stateless `/api/proxy` Edge route (forwards only; never logs or stores keys).
- **Markdown** — full GFM (tables, task lists, strikethrough, autolinks), LaTeX
  math (`$…$` inline and `$$…$$` block, via remark-math + KaTeX), syntax
  highlighting for **all** highlight.js grammars (190+ languages, auto-detection for
  unlabeled fences) with language label and 1-click copy, image attachments
  for vision models, copy/regenerate/edit-&-branch on messages.
- **Generated media** — image models (`gpt-image-1`, `dall-e-3`, Gemini flash-image,
  router image models) render inline with a lightbox; video/audio returned by models
  plays inline; optional **audio replies** (Settings → Preferences, OpenAI audio
  models) stream spoken answers with voice selection; dedicated audio-output models (e.g. Lyria)
  always request the audio modality. A floating **Latest** button
  appears whenever you scroll up in a long thread.
- **Personas** — system-prompt presets from the composer (coding pair, concise expert…),
  fully editable in Settings.

## Storage split (strict)

| Data | Store | Why |
| --- | --- | --- |
| Threads, messages, attachments, thinking traces | **IndexedDB** (Dexie) | No 5 MB localStorage ceiling; structured queries, sidebar search |
| API keys, custom endpoints, active model, personas, theme, proxy toggles | **localStorage** (zustand/persist) | Small, synchronous, survives reloads; keys always AES-GCM-encrypted (passphrase or device key) |

**Settings → Data & Backup** exports *everything* (IndexedDB chats + settings) as one
JSON file, imports it back, or wipes all local data.

### Spend tracking

Every assistant reply records how long it took to fully respond (shown in the message
footer as `responded in Xs`, next to tok/s), its token usage, and an **estimated USD cost** (shown in the
message footer, summed per chat, and totalled in the sidebar + Settings → Data & Backup,
with a counter reset). Pricing resolves from the live catalog when a provider exposes it
(OpenRouter per-token rates are converted to per-1M), then a bundled list-price table for
major first-party models, then the [models.dev](https://models.dev) index fetched once and
cached locally. Providers that don't report usage get per-side estimates from text length
(flagged “est. tok”). Models that fail repeatedly are marked in the picker after 3 consecutive errors (the badge
shows the streak and the last error; a successful reply clears it). All figures are list-price estimates — caching, batch discounts, and
router markups mean your actual bill can differ.

### Experimental: cloud backup (Google Drive / OneDrive)

Settings → Data & Backup → **Cloud backup** can store that same backup file in the hidden
app folder of **your own** Google Drive (`drive.appdata` scope) or OneDrive
(`Files.ReadWrite.AppFolder`, Graph `approot`) — no TuffBYOK server involved. You bring your
own OAuth client ID (pasted into Settings, or set deployment-wide via
`NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` / `NEXT_PUBLIC_MICROSOFT_CLIENT_ID`); setup steps for
both consoles are listed in the card itself. An optional **passphrase** AES-256-encrypts the
backup (PBKDF2 + AES-GCM, WebCrypto) before upload — recommended, since backups contain API
keys — and is required again to restore. Tokens stay on this device; Google tokens live in
`sessionStorage`, OneDrive tokens (incl. refresh) in `localStorage` next to your API keys.

### Supabase sign-in

The header has a **Sign in** button (and Settings → **Account** shows the signed-in user). Sign-in is handled by [Supabase Auth](https://supabase.com) — Google, GitHub, or a magic email link. Sessions persist in the browser and auto-refresh; signing in does **not** sync chats or API keys anywhere (they stay on-device — see the storage split above).

**One-time Supabase dashboard setup:**

1. **Redirects (required for every sign-in method)** — Supabase dashboard → Authentication → URL Configuration:
   - **Site URL**: `https://tuffbyok.vercel.app`
   - **Redirect URLs**: add `https://tuffbyok.vercel.app/**` and (for local dev) `http://localhost:3000/**`, then Save.
   Supabase only returns users to allowlisted URLs. Without this, magic links and OAuth fall back to the default `http://localhost:3000` and sign-in appears to error.
2. **Magic links** then just work: request one from the app and open it promptly in the same browser. If no email arrives, check spam — Supabase's default sender rate-limits to a few emails per hour.
3. **Google button** — Google Cloud Console → APIs & Services → Credentials → "Create credentials" → OAuth client ID (Web application) with authorized redirect URI `https://xfvhvdedxnrikolakdle.supabase.co/auth/v1/callback` (if Google asks you to configure a consent screen first: External, fill in an app name + your email, and add yourself as a test user). Paste the Client ID/Secret into Supabase → Authentication → Providers → Google → enable → Save.
4. **GitHub button** — GitHub → Settings → Developer settings → OAuth Apps → New OAuth app: Homepage URL `https://tuffbyok.vercel.app`, Authorization callback URL (labeled **Redirect URI** in GitHub's current form) `https://xfvhvdedxnrikolakdle.supabase.co/auth/v1/callback`. Paste the Client ID/Secret into Supabase → Providers → GitHub → enable → Save.

Debug tip: Authentication → Users lists every account that has successfully signed in. No row there = the redirect step (1) is the problem; a row there but still signed out in the app = hard-refresh the app. Common errors: "provider is not enabled" (steps 3/4 unfinished), "Email link is invalid or has expired" (request a fresh link and open it right away).

**Keys:** the browser uses the project's URL + *publishable* key (`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`; baked-in defaults for this deployment live in `src/lib/supabase/client.ts`). The server route `GET /api/me` verifies the user's access token against the project's JWKS (`SUPABASE_JWKS_URL`) — no secret key required. Settings → Account lets users edit their display name and upload a profile picture (square-cropped/resized client-side; stored on-device and also attached to their Supabase profile metadata), view account details (email, member since, last sign-in, user ID, linked providers), sign out everywhere, or delete their account. Deletion runs server-side (`POST /api/account/delete`: JWKS-verified token → Supabase Admin API) and requires the *secret* key in `SUPABASE_SECRET_KEY` — a server-only env var on Vercel (never `NEXT_PUBLIC_`, never committed). Without it the endpoint returns 503 and the UI explains why.

**Cross-device sync (one-time SQL).** While you're signed in, the app keeps a full backup payload (settings, threads, messages) in a per-user `user_data` row in your Supabase Postgres — readable/writable only by your account (row-level security). Sign in on another device and it downloads automatically; the most recent copy wins (last-write-wins). Run this **once** in the Supabase dashboard → SQL Editor:

```sql
create table if not exists public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
grant select, insert, update, delete on public.user_data to authenticated;
create policy "users manage own sync data" on public.user_data
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

Behavior: the first device to sign in uploads its current data (if the account has none); a new device signing in downloads the account copy, replacing its local data. Afterwards changes push automatically a few seconds after they happen, and each tab re-checks on focus. Settings → Account → **Sync across devices** has an auto-sync toggle, an **Include API keys** toggle (default off — keys sync only if you opt in; they then live in your own project, readable only by your account), a manual **Sync now**, and the last-synced time. If the table is missing, sync reports a "table not found" error in that card instead of failing silently.

## Client-side key security

- Keys live in `localStorage` on this device (`tuffbyok-settings`) and are
  **always encrypted at rest** — only an AES-GCM-256 ciphertext blob
  (`secretsEnc`) is ever written. Settings → Account → **Key vault** picks the
  key source:
  - **Passphrase encryption (on by default, recommended).** The key is derived
    from your passphrase with PBKDF2-SHA256 at 600k iterations and only exists
    in memory; a reload re-locks the vault until you enter it again. Nothing
    short of the passphrase decrypts the blob — not your browser profile, not a
    device backup. There is intentionally no recovery: a forgotten passphrase
    means re-entering keys.
  - **Device-key encryption (the fallback when you turn the passphrase off).**
    A random AES-GCM-256 key is generated by WebCrypto and kept in IndexedDB as
    a non-extractable `CryptoKey`, so it unlocks itself with no prompt. Keys
    stay unreadable in a copied `tuffbyok-settings` value, a settings/backup
    export or any localStorage dump, but anyone who can use this browser
    profile can decrypt them. Clearing site data destroys the key and that
    ciphertext with it.

  Legacy plaintext keys are migrated to the device key automatically on first
  load, and you can switch modes at any time without re-entering anything.
  Neither mode defends against a script running inside this page or against
  someone driving your unlocked browser — no in-page scheme can.
- Keys are never sent to any TuffBYOK server: requests go from your browser
  directly to the provider/router you selected, with the key in an
  **Authorization-style header** (`Authorization: Bearer …`, `x-api-key`, or
  `x-goog-api-key` for Gemini) — never in a URL/query string. There is no
  analytics, no error-reporting SDK, and no logging of keys anywhere in the
  client.
- The optional `/api/proxy` (per-provider CORS workaround) forwards the request
  transiently and stores/logs nothing; the key exists only for the life of that
  one request.
- Optional cross-device sync sends your data (settings, chats) to **your own**
  Supabase project. API keys are included only if you explicitly turn on
  **Include API keys** in Settings → Account (default off); with it off, a new
  device keeps its own locally-entered keys.
- Each provider card has a **Test key** button that validates the key against the
  provider's model list and reports the classified failure reason (auth, quota,
  permission…) before you ever send a chat. A second (backup) key per provider
  auto-rotates in on auth/quota/rate-limit failures — and the switch is shown to
  you as a notice above the composer.
- **Budget caps** live in Settings → Data & Backup: an optional soft warning and
  a hard stop that refuses new requests once estimated lifetime spend reaches it.
- **Topic titles** (Settings → Preferences, on by default): after the first reply
  in a new chat, TuffBYOK asks the same model for a 3–6 word title naming the
  topic instead of echoing your question. Manual renames always win, and any
  failure silently keeps the question-derived title. Encryption is only against
  copied/shared storage and locked devices — nothing stored in a web page can
  defend against a hostile script running in that same page, or your own
  unlocked browser.
- Treat exported backup files as secrets (they contain keys); the encrypted
  export format (AES-GCM + passphrase) is there for exactly this reason.
- Use scoped/limited keys where your provider supports them.

## Architecture (backend-ready)

```
src/
  app/            Next.js App Router — layout, page, globals, /api/proxy edge route
  components/     Sidebar · TopBar (model switcher) · Composer · MessageList · SettingsModal
  lib/
    storage/      StorageAdapter interface + IndexedDB (Dexie) impl + backup helpers
    providers/    ProviderAdapter interface · registry · OpenAI-compat / Anthropic / Gemini adapters
    icons/        BrandIcon (Logo.dev CDN logos by domain + monogram fallback)
    models/       family detection + capability inference
    errors.ts     HTTP/CORS classification → structured MessageError
    types.ts      Thread · ChatMessage · Provider · Persona …
  store/          zustand store: persisted settings slice + runtime chat engine (streaming)
```

To plug in a cloud backend later: implement `StorageAdapter` against your API (sync
threads/messages) and/or add a server-side `ProviderAdapter` — the UI only talks to the
store, which only talks to those interfaces.

## Scripts

```bash
npm run dev     # local development
npm run lint    # ESLint (next/core-web-vitals)
npx tsc --noEmit
npm run build   # production build (Vercel)
```

## Notes

- **Ollama**: run `ollama serve` with `OLLAMA_ORIGINS=*` (or your dev origin) so the
  browser may call `http://localhost:11434`.
- **Broader model catalogs**: use *Fetch models* in Settings or *Sync* in the model
  picker; anything else can be typed in as a manual model ID.
