# Landing analytics

The root route loads browser-safe configuration through `getPostHogBrowserConfig()`. `PostHogProvider` owns initialization of the `posthog-js` singleton. The landing sends explicit events through `trackLandingEvent`. The SDK also sends automatic events. See the [runtime reference](architecture.md#runtime) for the provider and request data flow.

## Capture rules

The [environment schema](../src/shared/config/env/environment.mod.server.ts) excludes PostHog configuration in development. The root then renders without a PostHog provider. Production and test require a project token. Deployed previews also send analytics. There is no production-only gate or browser-host check in the application.

The provider uses the options in [the browser configuration](../src/shared/config/posthog/posthog-browser-config.mod.server.ts). Ingestion uses `/relay`, and the UI host is US Cloud. Automatic exception capture and web vitals are on. Session recording is off. Person profiles use `identified_only`.

## Events and funnel

The visit-to-waitlist funnel starts with `$pageview` on `/`, followed by `form_submitted` with `form=waitlist`. A form sends `form_submitted` only after the sink stores its row. A save failure sends `form_error` with `error_type` set to `network`, `validation`, or `server`. The design-partner form sends at most one `form_error` per submit.

| Automatic event | When                                                                |
| --------------- | ------------------------------------------------------------------- |
| `$pageview`     | The SDK captures a page view. Filter to `/` for the landing funnel. |
| `$autocapture`  | The SDK captures supported user interactions.                       |
| `$exception`    | The SDK captures an unhandled browser error or promise rejection.   |
| `$web_vitals`   | The SDK reports browser web vitals.                                 |

| Explicit event          | When                                                 | Properties                                |
| ----------------------- | ---------------------------------------------------- | ----------------------------------------- |
| `section_viewed`        | A section first enters the viewport                  | `section`                                 |
| `scroll_depth`          | The page reaches each of 25, 50, 75, and 100 percent | `depth`                                   |
| `cta_clicked`           | A design-partner or waitlist CTA is clicked          | `cta`, `location`                         |
| `form_started`          | First focus inside a form, once per form             | `form`                                    |
| `form_submitted`        | The sink stores the row, once per saved submission   | `form`, `framework`                       |
| `form_error`            | Local validation fails or the save fails             | `form`, `error_type`                      |
| `terminal_tab_changed`  | The visitor changes between Terminal and Log         | `tab`                                     |
| `faq_opened`            | A FAQ item opens                                     | `question_id`                             |
| `theme_changed`         | The visitor selects a theme                          | `theme`                                   |
| `outbound_link_clicked` | A cited source, founder, or social link is clicked   | `link_id`, `destination_host`, `location` |

Tall sections count as viewed when they enter the viewport. The first scroll-depth measure waits 250 ms after load. CTA locations are `header` and `hero`.

The form IDs are `design_partner` and `waitlist`. `framework` is one of `claude_code`, `cursor`, `codex`, `langgraph`, `none`, or `other`. Local error types are `empty_email`, `empty_framework`, `empty_incident`, `invalid_email`, and `validation`.

`tab` is `terminal` for Terminal and `record` for Log. `theme` is `light` or `dark`. Outbound locations are `audience`, `comparison`, `faq`, `founder`, and `incident`. The event types and allowed IDs are defined in [the event contract](../src/domains/landing/landing-analytics.mod.ts).

Use `section_viewed` with `section=comparison` to measure comparison views. There is no separate comparison-view or command-copy event.

## Privacy

Explicit event properties omit email, names, and free-text form answers. Framework answers become fixed categories. Outbound links send the destination host, not the full URL.

The application has no custom sanitizer or cookieless mode. It does not remove query strings, fragments, or nested fields from automatic SDK events. The SDK uses its default persistence and automatic capture rules. Do not treat the explicit event contract as a privacy guarantee for all SDK traffic.

The application does not identify visitors. `identified_only` limits person profiles to identified users; it does not disable anonymous events. Session recording is off.

Ingestion uses the first-party `/relay` path. [`vercel.json`](../../vercel.json) rewrites it to US Cloud. A move to EU Cloud must change `POSTHOG_UI_HOST` and the `/relay` rewrites together. A first-party relay does not hide the request IP from the ingestion service.

## Owner-only settings

The application cannot set or confirm these PostHog project settings:

- Turn on Discard client IP.
- Add the public host to authorized URLs. Include preview hosts that should send events.
- Choose the region, event retention, and consent policy.

Session recording is off. Enabling it requires a separate privacy decision.
