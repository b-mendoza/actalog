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

The landing queues `landing_viewed` as soon as the page starts. It loads `posthog-js` after idle time. See [landing-analytics.md](landing-analytics.md).

The tracker uses `cookieless_mode: "always"` and `person_profiles: "never"`. It does not use cookies, session replay, or autocapture. An empty `POSTHOG_PROJECT_TOKEN` is a silent no-op. Preview and local builds do not send unless `POSTHOG_CAPTURE_NON_PRODUCTION=true`. `POSTHOG_DEBUG` may be empty. `ui_host` is the constant `POSTHOG_UI_HOST`, `https://us.posthog.com`. The JavaScript SDK `ip` option has no effect. IP discard remains a PostHog project setting.

The root no longer starts PostHog during the first paint. Ad-blocker or init failures leave the page working.

## Screenshots

These images were captured from the local production preview at 1440px, 768px, 390px, and 320px. Playwright also checks that `document.documentElement.scrollWidth <= window.innerWidth` at 320px and 390px.

| Image                                                                            | Caption                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------- |
| [desktop-light-hero.png](screenshots/desktop-light-hero.png)                     | Desktop hero in light theme.                |
| [desktop-dark-hero.png](screenshots/desktop-dark-hero.png)                       | Desktop hero in dark theme.                 |
| [hero-768-light.png](screenshots/hero-768-light.png)                             | Tablet hero in light theme.                 |
| [hero-768-dark.png](screenshots/hero-768-dark.png)                               | Tablet hero in dark theme.                  |
| [mobile-light-hero.png](screenshots/mobile-light-hero.png)                       | Mobile hero in light theme.                 |
| [mobile-dark-hero.png](screenshots/mobile-dark-hero.png)                         | Mobile hero in dark theme.                  |
| [hero-320-light.png](screenshots/hero-320-light.png)                             | 320 px hero in light theme.                 |
| [hero-320-dark.png](screenshots/hero-320-dark.png)                               | 320 px hero in dark theme.                  |
| [desktop-light-comparison.png](screenshots/desktop-light-comparison.png)         | Desktop comparison table in light theme.    |
| [desktop-dark-comparison.png](screenshots/desktop-dark-comparison.png)           | Desktop comparison table in dark theme.     |
| [mobile-light-comparison.png](screenshots/mobile-light-comparison.png)           | Mobile comparison table in light theme.     |
| [mobile-dark-comparison.png](screenshots/mobile-dark-comparison.png)             | Mobile comparison table in dark theme.      |
| [desktop-light-design-partner.png](screenshots/desktop-light-design-partner.png) | Desktop design-partner form in light theme. |
| [desktop-dark-design-partner.png](screenshots/desktop-dark-design-partner.png)   | Desktop design-partner form in dark theme.  |
| [mobile-light-design-partner.png](screenshots/mobile-light-design-partner.png)   | Mobile design-partner form in light theme.  |
| [mobile-dark-design-partner.png](screenshots/mobile-dark-design-partner.png)     | Mobile design-partner form in dark theme.   |
| [desktop-light-error.png](screenshots/desktop-light-error.png)                   | Desktop waitlist error in light theme.      |
| [desktop-dark-error.png](screenshots/desktop-dark-error.png)                     | Desktop waitlist error in dark theme.       |
| [mobile-light-error.png](screenshots/mobile-light-error.png)                     | Mobile waitlist error in light theme.       |
| [mobile-dark-error.png](screenshots/mobile-dark-error.png)                       | Mobile waitlist error in dark theme.        |
| [desktop-light-404.png](screenshots/desktop-light-404.png)                       | Desktop 404 in light theme.                 |
| [desktop-dark-404.png](screenshots/desktop-dark-404.png)                         | Desktop 404 in dark theme.                  |
| [mobile-light-404.png](screenshots/mobile-light-404.png)                         | Mobile 404 in light theme.                  |
| [mobile-dark-404.png](screenshots/mobile-dark-404.png)                           | Mobile 404 in dark theme.                   |
| [form-unavailable-light.png](screenshots/form-unavailable-light.png)             | Desktop form-unavailable state, light.      |
| [form-unavailable-dark.png](screenshots/form-unavailable-dark.png)               | Desktop form-unavailable state, dark.       |
| [form-unavailable-768-light.png](screenshots/form-unavailable-768-light.png)     | Tablet form-unavailable state, light.       |
| [form-unavailable-768-dark.png](screenshots/form-unavailable-768-dark.png)       | Tablet form-unavailable state, dark.        |
| [form-unavailable-320-light.png](screenshots/form-unavailable-320-light.png)     | 320 px form-unavailable state, light.       |
| [form-unavailable-320-dark.png](screenshots/form-unavailable-320-dark.png)       | 320 px form-unavailable state, dark.        |

## Lighthouse

JSON reports from Lighthouse 13.6.0 against the local production preview live in [lighthouse/](lighthouse/). These reports predate the change from a prerendered `/` to SSR on each request, and they predate the latest copy changes. Regenerate them before you use their numbers. The numbers below come from these reports. Desktop performance is 100. Mobile performance is 100. Accessibility and best practices are 100. SEO is 63 because `is-crawlable` fails while `noindex` is on. `robots.txt` still allows crawlers. Mobile LCP is 907 ms.

A second pair of reports loads PostHog with a dummy token and a 4 second pause after load. See [lighthouse/posthog-cost.json](lighthouse/posthog-cost.json). Desktop TBT rises from 0 ms to 177 ms. Mobile TBT rises from 0 ms to 53 ms. A Playwright click after idle measured 16 ms. Lighthouse navigation does not emit INP.

Cumulative Layout Shift is 0 on desktop and mobile. `layout-shift-elements` is empty. The page preloads Geist Sans only. Geist Mono is not preloaded so it does not compete with the LCP font. Fallback `ascent-override` is 96 percent. Fallback `descent-override` is 28 percent.

## First JavaScript budget

The first JavaScript budget is the unique `/assets/*.js` files that the TanStack Start manifest lists for the routes `__root__` and `/`. These are the files that the SSR HTML of `/` loads. The check reads the newest `nitro.json` in `.output` or `.vercel/output` to find the build output. The check uses Node `gzipSync` and `brotliCompressSync`. It prints each file, the gzip and brotli totals, and the remaining gzip margin. It warns at 125,000 gzip bytes. It fails at 130,000 gzip bytes. Vite's displayed kB line is a different compressor. Do not mix it with this check.

The build runs this check and prints the current totals. Read the totals from your build output. The remaining margin is less than 250 gzip bytes, so a small addition to the first JavaScript can fail the build. [lighthouse/posthog-cost.json](lighthouse/posthog-cost.json) (`firstJsBudget`) records the totals of an earlier build of the prerendered page. PostHog is not in that first sum. It loads after idle time.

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
