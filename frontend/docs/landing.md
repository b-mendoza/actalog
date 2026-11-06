# Current Actalog landing

The public home route renders the Actalog landing page. It contains static sections and early-access forms. See the [runtime reference](architecture.md#runtime) for request handling and server boundaries.

## What the page does

The primary call to action uses the configured contact URL. The hero also has a waitlist link. The page states that the product is early stage and in design.

Both forms use React Hook Form and shared Zod schemas for client and server validation. Their modules load lazily. Each valid submission goes to the configured early-access endpoint. During a save and after success, the fields stay `readOnly` and the submit control stays `aria-disabled`. Failed saves allow a retry. Completion moves focus to the status output.

Privacy text states what the forms store and that we keep it until the visitor asks us to delete it. Each form provides the configured privacy email as a removal contact. The founder block names Bryan Mendoza and links to X and LinkedIn.

The comparison describes Rubrik Agent Rewind and Keycard as alternatives for different needs. It does not claim that nobody else can undo agent actions. The comparison dates its review as 1 November 2026. The coverage matrix dates its update as 5 November 2026.

The coverage matrix lists local files, git state, Postgres databases on Neon or Supabase, and objects in S3 or Cloudflare R2 as planned targets. The comparison names Claude Code, git, and Postgres as the planned first stack. These targets follow the [product decisions](../../docs/product-decisions.md#mvp-scope). The page warns that a database restore can lose data and cause downtime.

The page uses daisyUI light and dark themes. The OS preference selects the theme by default. The Theme group contains Light and Dark `theme-controller` radios. A selection overrides the OS preference for that page. The choice is not saved, so a reload returns to the OS preference. The terminal always uses dark colors. In forced-colors mode, it uses system colors.

`robots.txt` and `sitemap.xml` are TanStack server routes. They use the configured public site origin, as does the landing head. The page emits a canonical link, absolute social-image URLs, and WebSite and Organization JSON-LD. The sitemap lists the home page. Unknown paths return HTTP 404.

`NODE_ENV` selects the rules in the [environment schema](../src/shared/config/env/environment.mod.server.ts). Deployed builds use `production`, which requires the PostHog values. The `development` object has no PostHog values, so local development sends no analytics. The server reads the values on each request. A Vercel environment change needs a new deployment.

[`vercel.json`](../../vercel.json) sets `Cache-Control: public, max-age=0, must-revalidate` on `/`. Hashed assets use `public, max-age=31536000, immutable`. Vercel Skew Protection is an owner setting, not a repository setting.

## Analytics on this page

See the [analytics taxonomy](landing-analytics.md) for events, capture rules, privacy controls, and owner-only PostHog settings. Analytics startup failures leave the page working.

## Layout checks

The comparison and coverage tables sit in named, always-focusable sections with horizontal scrolling. Playwright checks keyboard scrolling at narrow widths, including forced colors. It also checks for horizontal page overflow at 320 px and 390 px.

Fontsource packages supply Geist and Geist Mono. The production document head preloads the Geist Latin variable font through a Vite asset import. It does not preload Geist Mono. The fallback fonts use adjusted metrics to reduce layout movement. These settings do not prove a Cumulative Layout Shift score.

## Open owner questions

- What exact CLI command and quickstart should the page show?
- What can the product restore today, rather than in the planned design?
- Where do snapshots live? What encrypts them? Who holds the signing key? What is the default retention?
- What does "signed log" mean in the shipped design?
- Is there an uncut demo video?
- What founder bio and design-partner terms are approved?
- Do the competitor descriptions and planned coverage rows still match the intended first release?
- Who owns hosting, Search Console, and the Open Graph image?
- Should a later hero experiment use a second `hero_variant`? The current value is always `control`.

## Launch warning

Before the early-access endpoint goes live, add a Vercel WAF rate-limit rule per IP address on the server function path. `submitEarlyAccess` is a public POST server function. Its only abuse control is the honeypot, and a direct caller can leave that field empty. The build serves server functions under `/_serverFn/`. `submitEarlyAccess` is the only POST server function, so a rule on POST requests to that path covers it. See [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).
