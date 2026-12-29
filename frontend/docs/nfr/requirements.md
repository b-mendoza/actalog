# Frontend requirements

## HTTP limits

- **Met now.** Health requests have 3000 ms per attempt and 5000 ms total, at most one retry, 250 ms caps for backoff and `Retry-After`, and no retry on timeout. Early-access storage uses a 5000 ms abort signal without a retry loop.
- **Met now.** Accept only HTTP or HTTPS for backend, sink and site URLs. The contact URL accepts HTTPS or `mailto:` with a valid email address.
- **Met now.** Isolate server request state and return a fixed public error for health failures. Apply [CSRF checks](../architecture.md#server-boundaries) before bindings.

## Privacy

- **Met now.** Explicit landing events omit email, names and free-text answers. Use fixed framework categories. Send the destination host rather than the full outbound URL. This does not cover [automatic traffic](../landing-analytics.md#privacy).
- **Met now.** Disable session recording and omit browser analytics configuration in development.

## Launch

- **Planned.** Before launch, rate-limit the public early-access POST per IP with Vercel WAF. Confirm the server-function path in the deployed build before targeting `/_serverFn/`.
