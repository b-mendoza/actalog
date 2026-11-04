# Landing analytics taxonomy

> **Factual reference.** This file describes the current event names. Update it when the code changes.

The landing sends explicit PostHog events through `trackLandingEvent` in `landing-analytics.mod.ts`. The browser does not use autocapture. It does not send `$pageview`. Event names are snake_case. Properties never include email, names, free-text answers, or raw URLs with query strings.

The server renders `/` for each request. The middleware validates the environment settings and puts them in request-scoped bindings. The index loader calls a GET server function. `getLandingPageData()` returns the public analytics configuration with the landing data. `LandingPage` passes it to the lazy `LandingAnalyticsRuntime`. Form visibility follows the list sink setting. A change does not need a rebuild. A change to a Vercel environment variable takes effect in the next deployment, so redeploy after the change.

`POSTHOG_PROJECT_TOKEN` empty disables the tracker. `POSTHOG_DEBUG` empty keeps debug logs off. A missing key or debug flag does not break the page.

The client loads `posthog-js` after idle time. The runtime queues `landing_viewed` when it starts. SDK startup then configures the tracker and processes the queue. The tracker sends only when a sink exists. Debug output uses `console.debug`. An ad-blocker or an init failure leaves the page working.

Every event also gets `site_env` and `hero_variant` from `posthog.register`. `hero_variant` is property plumbing. It is always `control` today. It is not an A/B test.

## Capture rules

| `site_env`    | Source                      | Capture default                                  |
| ------------- | --------------------------- | ------------------------------------------------ |
| `production`  | `VERCEL_ENV=production`     | On when a project token is set                   |
| `preview`     | `VERCEL_ENV=preview`        | Off unless `POSTHOG_CAPTURE_NON_PRODUCTION=true` |
| `development` | Unset `VERCEL_ENV` or local | Off unless `POSTHOG_CAPTURE_NON_PRODUCTION=true` |

When `SITE_URL` is set, `startLandingPostHog` compares `location.hostname` with the authorized host. PostHog does not start on another host. `before_send` does not check the host.

## Events and funnel

The visit to waitlist funnel is `landing_viewed` then `form_submitted` with `form=waitlist`. `form_submitted` fires only after the list sink stores the row, and only once per saved submission. A missing sink hides the form. `form_unavailable` fires when a visitor clicks the unavailable CTA or a waitlist contact link. A save failure fires `form_error` with `error_type` `network`, `validation`, or `server`. The design-partner form sends at most one `form_error` per submit.

| Event                   | When                                                    | Properties                                                                                             | Funnel metric it answers                                                               |
| ----------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `landing_viewed`        | As soon as the landing runtime starts                   | `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `referrer_host`, `hero_variant`, `site_env` | Qualified landing visits. Denominator for waitlist visit rate.                         |
| `section_viewed`        | A section first enters the viewport                     | `section`                                                                                              | Drop-off before comparison, coverage, FAQ, or CTA. Tall sections still fire.           |
| `scroll_depth`          | The page reaches 25, 50, 75, or 100 percent, once each  | `depth`                                                                                                | Did the visitor read past the hero? The first measure waits 250 ms after load.         |
| `cta_clicked`           | A design-partner or waitlist CTA is clicked             | `cta`, `location`                                                                                      | `location` is `header`, `hero`, or `design_partner`.                                   |
| `form_started`          | First focus inside a form, once per form                | `form`                                                                                                 | CTA click to form start.                                                               |
| `form_submitted`        | The list sink stores the row, once per saved submission | `form`, `framework`                                                                                    | Waitlist conversion (`waitlist`) and design-partner applications (`design_partner`).   |
| `form_error`            | Local validation fails, or the sink rejects the row     | `form`, `error_type`                                                                                   | `network`, `validation`, and `server` are sink failures. Other types are local checks. |
| `form_unavailable`      | The visitor clicks the unavailable CTA or waitlist link | `form`                                                                                                 | The page did not pretend to accept. This is not a conversion metric.                   |
| `terminal_tab_changed`  | Terminal or Log is selected and the tab changes         | `tab`                                                                                                  | Do visitors inspect the proposed log?                                                  |
| `faq_opened`            | A FAQ item opens                                        | `question_id`                                                                                          | Which objections fire.                                                                 |
| `theme_changed`         | The theme toggle is used                                | `theme`                                                                                                | Theme use. This is not a funnel kill metric.                                           |
| `outbound_link_clicked` | A cited source, founder, or social link is clicked      | `link_id`, `destination_host`, `location`                                                              | Founder links use `founder`, `design_partner`, or `waitlist` by block. Host only.      |

`framework` is one of `claude_code`, `cursor`, `codex`, `langgraph`, `none`, or `other`.

`tab` is `terminal` for the Terminal tab and `record` for the Log tab.

`comparison_viewed` is not sent. Use `section_viewed` with `section=comparison`.

Nothing sends `command_copied`.

## Privacy settings in code

- `cookieless_mode: "always"`
- `person_profiles: "never"`
- Autocapture, pageview, pageleave, and exception capture are off
- Session replay is off
- `mask_personal_data_properties` is on. The extra mask list includes `email`
- Web vitals stay on. `capture_performance.web_vitals_attribution` is `false` so `posthog-js` loads the light `web-vitals` flavor while external loading is off. `before_send` strips query strings from every `http://` or `https://` string, including nested `$web_vitals` fields. A local debug init produced `$web_vitals`. Playwright's user agent looks like a bot to `posthog-js`. Debug init sets `opt_out_useragent_filter: true` so the event is kept. Production config does not set that flag.
- Ingest uses the first-party `/relay` path. `ui_host` is the constant `POSTHOG_UI_HOST`, `https://us.posthog.com`
- The tracker does not call `identify()`
- `posthog-js` loads after idle time. The tRPC client does not import it. It reads the instance only after init

The JavaScript SDK `ip` option has no effect. `before_send` deletes `$ip` and `email` and strips query strings from URL strings. PostHog can still store the request IP unless the project setting **Discard client IP** is on. The SDK cannot set that project setting.

`vercel.json` rewrites `/relay` to US Cloud. A move to EU Cloud must change `POSTHOG_UI_HOST` and the `/relay` rewrites in `vercel.json` together.

## What Bryan must set in PostHog

These are project settings. The application cannot set them.

1. Turn on cookieless server hash mode. Projects `685759` and `685729` currently have `cookieless_server_hash_mode` `0`. PostHog discards 100 percent of cookieless events until that setting is on.
2. Turn on **Discard client IP**.
3. After a public domain exists, add that host to authorized URLs. Set `SITE_URL` to that origin.

## Open product decisions

- Consent banner versus cookieless always
- US Cloud versus EU Cloud. A move changes `POSTHOG_UI_HOST` and the `/relay` rewrites in `vercel.json` together
- Event and recording retention in the PostHog project
- Whether a later hero experiment uses a second `hero_variant`. The property exists. No second variant is wired.
