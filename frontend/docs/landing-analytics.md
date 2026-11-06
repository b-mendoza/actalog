# Landing analytics taxonomy

The landing sends explicit PostHog events through `trackLandingEvent` in `landing-analytics.mod.ts`. It does not send automatic pageviews or capture user actions automatically. Event names are snake_case. Event properties exclude email, names, free-text answers, and raw URLs with query strings.

See the [runtime reference](architecture.md#runtime) for server data flow and SDK loading. See [page behavior](landing.md#what-the-page-does) for forms and deployment settings.

The runtime queues `landing_viewed` when it starts. SDK startup configures the tracker and processes the queue. Debug output uses `console.debug`. Every captured event gets `site_env` and `hero_variant`. The hero variant is always `control`; no A/B test is active.

## Capture rules

Capture requires the site environment to equal `production` and the browser hostname to match the configured site host. Other environments and hosts do not capture events. Debug logging does not bypass this gate.

## Events and funnel

The visit-to-waitlist funnel is `landing_viewed` followed by `form_submitted` with `form=waitlist`. A form sends `form_submitted` only after the sink stores its row. A save failure sends `form_error` with `error_type` set to `network`, `validation`, or `server`. The design-partner form sends at most one `form_error` per submit.

| Event                   | When                                                 | Properties                                                                                             | Measurement                                                                   |
| ----------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `landing_viewed`        | The landing runtime starts                           | `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `referrer_host`, `hero_variant`, `site_env` | Qualified visits; denominator for the waitlist visit rate.                    |
| `section_viewed`        | A section first enters the viewport                  | `section`                                                                                              | Drop-off before comparison, coverage, FAQ, or CTA. Tall sections still count. |
| `scroll_depth`          | The page reaches each of 25, 50, 75, and 100 percent | `depth`                                                                                                | Read depth. The first measure waits 250 ms after load.                        |
| `cta_clicked`           | A design-partner or waitlist CTA is clicked          | `cta`, `location`                                                                                      | CTA interest at `header` or `hero`.                                           |
| `form_started`          | First focus inside a form, once per form             | `form`                                                                                                 | CTA click to form start.                                                      |
| `form_submitted`        | The sink stores the row, once per saved submission   | `form`, `framework`                                                                                    | Waitlist and design-partner conversions.                                      |
| `form_error`            | Local validation fails or the save fails             | `form`, `error_type`                                                                                   | Form friction and save failures.                                              |
| `terminal_tab_changed`  | The visitor changes between Terminal and Log         | `tab`                                                                                                  | Interest in the proposed log.                                                 |
| `faq_opened`            | A FAQ item opens                                     | `question_id`                                                                                          | Questions visitors inspect.                                                   |
| `theme_changed`         | The visitor selects a theme                          | `theme`                                                                                                | Theme use, not conversion.                                                    |
| `outbound_link_clicked` | A cited source, founder, or social link is clicked   | `link_id`, `destination_host`, `location`                                                              | Source interest; destination host only.                                       |

The form IDs are `design_partner` and `waitlist`. `framework` is one of `claude_code`, `cursor`, `codex`, `langgraph`, `none`, or `other`. Local error types are `empty_email`, `empty_framework`, `empty_incident`, `invalid_email`, and `validation`.

`tab` is `terminal` for Terminal and `record` for Log. `theme` is `light` or `dark`. Outbound locations are `audience`, `comparison`, `faq`, `founder`, and `incident`. The event types and allowed IDs are defined in `landing-analytics.mod.ts`.

Use `section_viewed` with `section=comparison` to measure comparison views. There is no separate comparison-view or command-copy event.

## Privacy

The code keeps analytics cookieless and does not identify visitors or create person profiles. Session replay, feature flags, and automatic exception capture are off. Web vitals remain on. Attribution accepts bounded campaign tokens and a referrer host, not a full referrer URL.

The tracker rejects sensitive property keys and email-like values. Before capture, the SDK sanitizer removes `email` and `$ip` and strips query strings and fragments from HTTP URL values, including nested web-vitals fields. These are separate checks. Keep both when changing capture code.

Removing `$ip` does not prevent PostHog from seeing the request IP. The owner must enable the project setting below.

Ingestion uses the first-party `/relay` path. [`vercel.json`](../../vercel.json) rewrites it to US Cloud. A move to EU Cloud must change `POSTHOG_UI_HOST` and the `/relay` rewrites together.

## Owner-only settings

The application cannot set or confirm these PostHog project settings:

1. Enable cookieless server hash mode.
2. Turn on **Discard client IP**.
3. Add the public host to authorized URLs and keep it aligned with the configured site origin.

The owner must also choose the region, event retention, and consent policy. Session replay is off; enabling it requires a separate privacy decision.
