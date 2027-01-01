# Frontend requirements

## Request limits

| Context                         | Stimulus                    | Acceptance                                                                                                                                                                   |
| ------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health client                   | Backend GET                 | 3000 ms per attempt and 5000 ms total, including body handling and delay. At most one retry. Never retry a timeout or cancellation. Cap backoff and `Retry-After` at 250 ms. |
| Early-access sink               | Store a row                 | One 5000 ms attempt with cancellation. No retry.                                                                                                                             |
| Client or validator replacement | Replace transport or schema | Never increase the limits or accept new protocols. Only `BACKEND_URL` permits localhost, literal IPs and single-label service hosts.                                         |

Retry a recognized GET transport failure or status 408, 429, 500, 502, 503 or 504. Status 413 requires a timing header. Honor timing headers for 413, 429 and 503 only. Malformed timing falls back to the capped backoff. Never retry malformed JSON or schema failures.

## Public submissions

| Context              | Stimulus                                                                                | Acceptance                                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server boundary      | Server function or a method other than GET, HEAD or OPTIONS                             | Check CSRF before constructing request services. Give rejected requests a local diagnostic and an opaque reference.                                         |
| Early access         | Submit a form                                                                           | Require an empty trimmed honeypot before sending data. Omit the honeypot from the stored row.                                                               |
| Before launch        | Direct POST to the server function path                                                 | Apply a Vercel WAF rate limit per IP. CSRF and the honeypot do not limit request rates. No threshold is specified here.                                     |
| Analytics            | Emit explicit events or enable recording                                                | Apply the [privacy limits](../landing-analytics.md#privacy). Recording requires a separate privacy decision.                                                |
| Signup failure       | A server response exists                                                                | Show the searchable reference in the focused live status. Without a response never invent a reference.                                                      |
| Server diagnostics   | Record or export a request                                                              | Use [approved fields](../landing-analytics.md#privacy). Do not wait for remote delivery in the response path. Bound each export to 1000 ms and one attempt. |
| Accessibility checks | 320 px dark landing, forced colors, interactive light and dark states, and the 404 page | No violations detected by the configured axe A/AA checks. No horizontal overflow in the 320 px dark case. This is not a certification.                      |

[Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) applies to POST requests under `/_serverFn/` in the recorded launch plan. Live configuration is not verified.
