# Current Actalog landing

> **Factual reference.** This file describes the current state of the code. Update it when the code changes. The code is the source of truth.

The public home route renders an Actalog landing page. The public brand is Actalog. The page does not use Bedrock as a product name.

## What the page does

The index route renders static landing sections. The server renders `/` for each request. The page does not load the backend health query. The landing client does not load tRPC, TanStack Query, or Zod.

The page has one primary call to action. When `CONTACT_URL` is set, that control uses it. When it is empty, the control goes to https://x.com/beMendoza_ with the label **Talk about your last incident on X**. The hero has one waitlist link. One status line says the product is early stage and in design.

When `EARLY_ACCESS_ENDPOINT` is set, both forms stay on the page. They validate locally and on the server. They send each submission to that endpoint. After a stored row, the submit stays `aria-disabled` and the fields stay `readOnly`. When the sink is empty, the forms are hidden. The page says early access is not open yet and points to X or LinkedIn. It fires `form_unavailable` only when a visitor clicks that unavailable CTA. It does not pretend to accept.

Privacy text states what is stored and that we keep it until the visitor asks us to delete it. `PRIVACY_CONTACT_EMAIL` adds a mailto removal route when set. When it is empty, removal uses the founder X and LinkedIn links.

The founder block is the name Bryan Mendoza and links to X and LinkedIn.

The comparison table and coverage matrix use honest wording. They do not claim that nobody else can undo agent actions. Rubrik announced Agent Rewind on 12 August 2025. Rubrik Agent Cloud for Claude Code and Cowork launched on 9 June 2026, with Agent Rewind as a capability. They describe Keycard as identity and permissions for agents, and as an alternative for the identity and permissions layer that Actalog plans. They date the review as 1 November 2026.

A bootstrap script in the document head sets the `data-theme` attribute before the first paint. It uses the stored choice, or `prefers-color-scheme` when no choice is stored. When no choice is stored, the attribute follows system theme changes. A choice that another tab stores also updates the attribute. A toggle stores the choice in `localStorage`. When storage is blocked, the choice lasts for the current page only. The toggle reads the rendered `data-theme` attribute, so its state always matches the theme on screen. The accessible name of the toggle is **Dark mode**. `aria-pressed` is true in dark. The terminal block always uses dark tokens. In forced-colors, terminal tokens use system colors so text and background stay paired.

`robots.txt` and `sitemap.xml` are TanStack server routes. They use `SITE_URL` from the same environment schema as the landing head. An empty `SITE_URL` keeps `noindex, nofollow` and still allows crawlers in `robots.txt` so they can read that noindex tag. With `VERCEL_ENV=production` and an empty `SITE_URL`, the environment schema rejects each request unless `ALLOW_NOINDEX_BUILD=true`. They never emit `https://actalog.example`. Unknown paths return HTTP 404.

The server reads `CONTACT_URL`, `EARLY_ACCESS_ENDPOINT`, `SITE_URL`, `PRIVACY_CONTACT_EMAIL`, and the PostHog settings on each request. A change does not need a rebuild. A change to a Vercel environment variable takes effect in the next deployment, so redeploy after the change.

`vercel.json` alone sets `Cache-Control: public, max-age=0, must-revalidate` on `/`. Hashed `/assets/*` and `/fonts/*` use `public, max-age=31536000, immutable`. Vercel drops `stale-while-revalidate`. Vercel Skew Protection is an owner setting. It is not set in this repository.

## Analytics on this page

The index loader supplies the analytics configuration with the landing data. `LandingPage` passes it to the lazy `LandingAnalyticsRuntime`. The runtime queues `landing_viewed` when it starts. It loads `posthog-js` after idle time. See [landing-analytics.md](landing-analytics.md).

The tracker uses `cookieless_mode: "always"` and `person_profiles: "never"`. It does not use cookies, session replay, or autocapture. An empty `POSTHOG_PROJECT_TOKEN` is a silent no-op. Preview and local builds do not send unless `POSTHOG_CAPTURE_NON_PRODUCTION=true`. `POSTHOG_DEBUG` may be empty. `ui_host` is the constant `POSTHOG_UI_HOST`, `https://us.posthog.com`. The JavaScript SDK `ip` option has no effect. IP discard remains a PostHog project setting.

PostHog does not start on another host when an authorized host is set. The tracker sends only when a sink exists. Debug output uses `console.debug`. Ad-blocker or init failures leave the page working.

## Layout checks

Playwright checks that `document.documentElement.scrollWidth <= window.innerWidth` at 320 px and 390 px.

The production document head preloads Geist Sans only. It does not preload Geist Mono. The fallback fonts use `ascent-override: 96%`, `descent-override: 28%`, and `line-gap-override: 0%` to control font metrics. These settings do not prove a Cumulative Layout Shift score.

## First JavaScript budget

The first JavaScript budget is the unique `/assets/*.js` files that the TanStack Start manifest lists for the routes `__root__` and `/`. These are the files that the SSR HTML of `/` loads. The check reads the newest `nitro.json` in `.output` or `.vercel/output` to find the build output. The check uses Node `gzipSync` and `brotliCompressSync`. It prints each file, the gzip and brotli totals, and the remaining gzip margin. It warns at 125,000 gzip bytes. It fails at 130,000 gzip bytes. Vite's displayed kB line is a different compressor. Do not mix it with this check.

The build runs this check and prints the current totals and remaining margin. Read these values from the build output, not from an old report. The check also rejects `QueryClient`, `createTRPCClient`, and `createTRPCContext` in the first JavaScript. PostHog is not in that first sum. It loads after idle time.

## Known gaps

- The first JavaScript budget is 130 KB gzip. The build prints the measured number.
- Snapshot location, signing, retention, CLI commands, license, and coverage rows are design intent. They are not shipped facts.
- There is no public benchmark script and no threat-model document.
- The founder block keeps name and profile links. It omits an unapproved bio.
- The host is a placeholder. Search Console and a real domain are not set.

## Open questions for Bryan

1. What is the exact CLI command, and does a quickstart exist?
2. What is the license? `docs/product-decisions.md` already decides which parts are open source (Open source boundary, Nov 3, 2026).
3. What can the product restore today: files, database rows, git state?
4. Where do snapshots live? What encrypts them? Who holds the signing key? What is the default retention?
5. What does **signed log** mean in the shipped design?
6. Does a demo video exist, uncut?
7. What founder bio wording is approved?
8. Do the Rubrik and Keycard one-line descriptions still match their live sites?
9. Are the coverage matrix rows accurate for the first release?
10. What is the real canonical host?
11. Who owns hosting, Search Console, and the Open Graph image once a domain exists?
12. Should the landing keep cookieless mode always, or add a consent banner?
13. Should PostHog use US Cloud or EU Cloud? A move to EU Cloud must change `POSTHOG_UI_HOST` and the `/relay` rewrites in `vercel.json` together.
14. What retention should the PostHog project use?
15. Is cookieless mode enabled in the PostHog project settings?
16. Is **Discard IP data** on in the PostHog project? The JavaScript SDK `ip` option has no effect.
17. What email should `PRIVACY_CONTACT_EMAIL` use, if any?
18. Design-partner terms remain for the owner to set.
19. Set `CONTACT_URL` or `EARLY_ACCESS_ENDPOINT` before the page is public. The server reads them on each request. Redeploy after you change them.
20. What is the first supported database? The coverage note says it is not decided.
21. Before `EARLY_ACCESS_ENDPOINT` goes live, add a Vercel WAF rate-limit rule that limits requests from each IP address on the server function path. `submitEarlyAccess` is a public POST server function. Its only abuse control is the honeypot, and a direct caller can send an empty honeypot. The build serves server functions under `/_serverFn/`, and `submitEarlyAccess` is the only POST server function, so a rule on POST requests to that path covers it. See https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting.
