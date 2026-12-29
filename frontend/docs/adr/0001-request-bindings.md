# Bind server dependencies per request

Status: Current

Use `AsyncLocalStorage` for each request’s validated environment and Ky client. Expose them through a server-only getter.

Reason: isolate concurrent requests and prevent browser execution of server code.
