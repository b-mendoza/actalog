# Frontend requirements

## Request limits

| Context            | Stimulus          | Acceptance                                                                                                       |
| ------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| Health client      | Backend request   | Attempt: 3000 ms. Total: 5000 ms. Retry: One retry. Backoff and `Retry-After` caps are 250 ms. No timeout retry. |
| Early-access sink  | Store a row       | Attempt: 5-second abort signal. Total: Same request. Retry: No retry loop.                                       |
| Client replacement | Replace Ky or Zod | Do not increase request limits or accept new protocols.                                                          |

## Public submissions

| Context              | Stimulus                                                                                | Acceptance                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Server boundary      | Server function or a method other than GET, HEAD or OPTIONS                             | Check CSRF before request bindings.                                                                                                    |
| Early access         | Submit a form                                                                           | Require an empty trimmed honeypot before sending data. Omit the honeypot from the stored row.                                          |
| Before launch        | Direct POST to the server function path                                                 | Apply a Vercel WAF rate limit per IP. CSRF and the honeypot do not limit request rates. No threshold is specified here.                |
| Analytics            | Emit explicit events or enable recording                                                | Apply the [privacy limits](../landing-analytics.md#privacy). Recording requires a separate privacy decision.                           |
| Accessibility checks | 320 px dark landing, forced colors, interactive light and dark states, and the 404 page | No violations detected by the configured axe A/AA checks. No horizontal overflow in the 320 px dark case. This is not a certification. |

[Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) applies to POST requests under `/_serverFn/` in the recorded launch plan. Live configuration is not verified.
