# Landing analytics

See the [runtime reference](architecture.md#runtime) for PostHog initialization and request data flow.

## Capture rules

The [environment schema](../src/shared/config/env/environment.mod.server.ts) controls token requirements. The [browser configuration](../src/shared/config/posthog/posthog-browser-config.mod.server.ts) sets capture options. Deployed previews also send analytics. The application has no production-only gate or browser-host check.

## Events and funnel

The visit-to-waitlist funnel starts with `$pageview` on `/`, followed by `form_submitted` with `form=waitlist`. A form sends `form_submitted` only after the sink stores its row. A save failure sends `form_error` with `error_type` set to `network`, `validation`, or `server`. The design-partner form sends at most one `form_error` per submit.

| Automatic event | When                                                                |
| --------------- | ------------------------------------------------------------------- |
| `$pageview`     | The SDK captures a page view. Filter to `/` for the landing funnel. |
| `$autocapture`  | The SDK captures supported user interactions.                       |
| `$exception`    | The SDK captures an unhandled browser error or promise rejection.   |
| `$web_vitals`   | The SDK reports browser web vitals.                                 |

| Explicit event          | When                                                                          | Properties                   |
| ----------------------- | ----------------------------------------------------------------------------- | ---------------------------- |
| `section_viewed`        | A rendered section first enters the viewport                                  | `section`                    |
| `scroll_depth`          | The page reaches each of 25, 50, 75, and 100 percent                          | `depth`                      |
| `cta_clicked`           | A visitor clicks a waitlist or design-partner CTA in `header` or `hero`       | `cta`, `location`            |
| `form_started`          | First focus occurs inside a form, once per form                               | `form`                       |
| `form_submitted`        | The sink stores the row, once per saved submission                            | `form`, `framework`          |
| `form_error`            | Local validation fails or the save fails                                      | `form`, `error_type`         |
| `terminal_tab_changed`  | The visitor changes between Terminal and Log                                  | `tab`                        |
| `theme_changed`         | A visitor selects `dark` or `light`                                           | `theme`                      |
| `scenario_tab_changed`  | A visitor selects a different scenario tab by pointer or keyboard             | `scenario`                   |
| `timeline_control_used` | A visitor uses `back`, `run`, `pause`, `forward`, or changes the `scrub` step | `scenario`, `action`, `step` |
| `planned_log_opened`    | A visitor opens the planned signed log disclosure                             | `scenario`                   |

Tall sections count as viewed when they enter the viewport. The first scroll-depth measure waits 250 ms after mount. See [the event contract](../src/domains/landing/landing-analytics.mod.ts) for property categories and allowed IDs.

`cta_clicked` keeps `secondary_waitlist` (`#waitlist`) and `primary_design_partner` (`#partners`) in `header` and `hero`. These historical names mark destinations, not visual hierarchy. Design-partner CTAs open the local `#partners` disclosure instead of an external URL. Form submits and timeline controls do not send `cta_clicked`.

`scenario_tab_changed` accepts `staging`, `tests`, `git`, and `production`. It ignores initial load and same-tab clicks. `timeline_control_used` sends the resulting `step` (`1` to `4`) once per user action. It ignores timer ticks, disabled limit clicks, tab resets, and motion-preference changes. `planned_log_opened` ignores closes, rerenders, forced closes, and other disclosures. See [the event contract](../src/domains/landing/landing-analytics.mod.ts) for property categories and allowed IDs.

## Privacy

Explicit event properties omit email, names, and free-text form answers. Framework answers become fixed categories.

The application has no custom sanitizer or cookieless mode. It does not remove query strings, fragments, or nested fields from automatic SDK events. The SDK uses its default persistence and automatic capture rules. Do not treat the explicit event contract as a privacy guarantee for all SDK traffic.

The application does not identify visitors. `identified_only` limits person profiles to identified users; it does not disable anonymous events.

Ingestion uses the first-party `/relay` path. [`vercel.json`](../../vercel.json) rewrites it to US Cloud. A move to EU Cloud must change `POSTHOG_UI_HOST` and the `/relay` rewrites together. A first-party relay does not hide the request IP from the ingestion service.

## Owner-only settings

The application cannot set or confirm these PostHog project settings:

- Turn on Discard client IP.
- Add the public host to authorized URLs. Include preview hosts that should send events.
- Choose the region, event retention, and consent policy.

Session recording is off. Enabling it requires a separate privacy decision.
