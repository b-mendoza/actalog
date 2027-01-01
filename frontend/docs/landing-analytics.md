# Landing analytics

See the [runtime reference](architecture.md#runtime) for PostHog initialization and request data flow.

## Capture rules

The [environment schema](../src/shared/config/env/environment.mod.server.ts) controls token requirements. The [browser configuration](../src/shared/config/posthog/posthog-browser-config.mod.server.ts) sets capture options. Deployed previews also send analytics. The application has no production-only gate or browser-host check. Server log export is a separate channel. Production and preview enable it by default; `POSTHOG_SERVER_LOGS=off` disables it without disabling the browser SDK.

## Events and funnel

The visit-to-waitlist funnel starts with `$pageview` on `/` followed by `form_submitted` with `form=waitlist`. The application reports success after a 2xx sink acknowledgement. It cannot independently establish durable storage. Local validation reports the category for the first failed field. Failed saves report `validation`, `network` or `server`. The design-partner form sends at most one `form_error` per submit.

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

Tall sections count as viewed when they enter the viewport. The first scroll-depth measure waits 250 ms after mount. See [the event contract](../src/domains/landing/landing-analytics.mod.ts) for property categories and allowed IDs.

Use `section_viewed` with `section=comparison` to measure comparison views. There is no separate comparison-view or command-copy event.

## Privacy

Explicit event properties omit email, names, and free-text form answers. Framework answers become fixed categories. Outbound links send the destination host, not the full URL.

The application has no custom sanitizer or cookieless mode. It does not remove query strings, fragments, or nested fields from automatic SDK events. The SDK uses its default persistence and automatic capture rules. Do not treat the explicit event contract as a privacy guarantee for all SDK traffic.

The application does not identify visitors. `identified_only` limits person profiles to identified users; it does not disable anonymous events.

Ingestion uses the first-party `/relay` path. [`vercel.json`](../../vercel.json) rewrites it to US Cloud. A move to EU Cloud must change `POSTHOG_UI_HOST` and the `/relay` rewrites together. A first-party relay does not hide the request IP from the ingestion service.

Server diagnostics use a separate allowlist. The server logs generated request and span IDs, support reference, deployment environment, release, timestamps, fixed operations and messages, outcomes, HTTP statuses, timing, retries, controlled failure and system codes, known field names, next actions, validated exception class and sanitized application file/function/line/column locations. A supported SDK session UUID is recorded as `sessionId` for correlation with analytics. It is optional and untrusted. The application diagnostic projector never records a distinct ID, request or response bodies, email, names, free text, raw headers, visitor IP, full URLs, query strings, raw exceptions or schema issues. Neither analytics ID goes to a dependency. The project token authenticates the direct US ingestion request and is not a log field. A region move must change that ingestion destination alongside the browser hosts. Local traces use the same projection. The framework can log React rendering exceptions separately to sensitive platform logs, outside that projection. Session recording remains off.

## Owner-only settings

The application cannot set or confirm these PostHog project settings:

- Turn on Discard client IP.
- Add the public host to authorized URLs. Include preview hosts that should send events.
- Choose the region, event retention, and consent policy.

Session recording is off. Enabling it requires a separate privacy decision.
