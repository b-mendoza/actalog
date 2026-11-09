# grok-bot-cli assessment — 2026-11-09

Question from the user: can Actalog use or port `ScriptedAlchemy/grok-bot-cli`; does it breach xAI/Cursor terms; is it suitable for the product; can credentials be requested on demand and never stored? Not legal advice.

## Source review (read-only; commit `96079dbcb3cc9bc3a6154fe404d0f0def1d4c910`, v0.12.5)

- Auth: automatically decrypts the desktop app's stored session (macOS: `security find-generic-password -w -s "Grok Bot Safe Storage"`, Chromium v10 AES-128-CBC; `gateway-descriptor.json`, `sand-secrets.json` → `cursor-access-token`). No OAuth/device-code/API-key path. Verified by the orchestrator at `src/core/app-session.js:61,205`.
- Identity: sends `x-cursor-client-type: sand` and the installed app version (`src/core/headers.js:46–54`), so the backend sees the official desktop client. Verified by the orchestrator.
- Endpoints: `api2.cursor.sh/aiserver.v1.GrokBotService/EnsureSandBox` and `<gateway>/api/<method>` (`sendPrompt`, `getAgentThread`, `getAgentTranscriptTail`, `importAgentWorkflowText`, `deleteAgentWorkflow`, `createAgent`, `deleteAgent`, `resolveLocalToolPermission`, `resolveAutoReviewApproval`, …). No MCP-config method.
- Thread data: messages and some approval-card details; no complete tool-call/result schema.
- Stability: ~6 distinct internal-contract breaks in about one month. Issue #165 (open since 2026-11-05): `sendPrompt failed: 502 A Sand box session is not permitted on this endpoint` after Grok Bot 0.78.5. Verified by the orchestrator via `gh issue view`.
- Verdicts: setup automation — port declarative parts only; messaging — avoid; capture — port read/cursor logic only behind an authorized interface; never port `app-session.js`.

## Terms (quotes retrieved 2026-11-09)

- Cursor AUP (updated 2026-08-11), verified by the orchestrator: "Accessing the Service through automated or non-human means, whether through a bot, script, or otherwise"; no official-API exception; applies "regardless of subscription tier or how the Service is accessed".
- Cursor ToS §1.5: "harvest, scrape, or extract data from the Service"; "knowingly permit any third party to do any of the foregoing". Cursor MSA §2(b)(viii): "use unauthorized third-party programs to harvest, scrape, or extract data from the Service".
- Cursor Grok Bot Terms (2026-10-31): "Grok Bot is deemed part of the 'Service' or 'Services' … when Customer enables or accesses it."
- xAI AUP (effective 2026-08-14): "Accessing the Services through unauthorized automated or non-human means, whether through a bot, script, or otherwise"; also bars reverse engineering and bypassing protective measures (written-consent exception).
- xAI consumer terms §2 (2026-10-27): "You may not share your account credentials or make your account available to anyone else".
- xAI enterprise §2: "will not permit any Permitted User, End User, or other third party to use the Services except as expressly authorized under this Agreement."
- xAI Grok Bot terms (2026-10-31) §1.2: "Customer and its Users will use Grok Bot in accordance with Provider's Documentation"; §2.3 requires suitable human review before consequential actions.
- Contracting party under the retrieved xAI agreements: SpaceX Super Intelligence LLC; under Cursor agreements: per the customer's agreement. No xAI/Cursor statement approves this CLI.

## Official alternatives

Setup: command/URL MCP, skills, marketplace plugin (Marketplace Publisher Terms §3.1 forbids charging for plugin access through the Marketplace), Enterprise Admin API setup manifests. Send work: routine webhooks. Capture: Enterprise OpenTelemetry export (Grok Bot conversation content opt-in; agent action metadata). Everything else: Partner Network with a request for written authorization and a supported API.

## X reception (Grok child, grok-4.6, retrieved 2026-11-09; quotes with URLs in the child report)

- Author: Zack Jackson (@ScriptedAlchemy), "Infra Architect @ ByteDance" — no xAI/SpaceXSI/Cursor affiliation found. He wrote: "can't say much about it otherwise cursor will close the vulnerabilities that allow me to access most of the products code" (2026-10-17) and "I have 80% of grokbots source" (2026-11-06).
- Usage: real but niche — named users, a migration fork (@iml1s / @l1s_ai), listicles. The recurring selling point is reuse of the desktop app's login.
- Breakage reports: @MENZlESS (2026-10-18 to 10-29): "Tokens are deleted, and the payloads are incompatible"; wake-up of sleeping Bots disabled. @bot did not reply.
- Staff: no post by @bot, @xai, @poteto, @mattyp, @ericzakariasson, or @elonmusk names, endorses, or warns about it. No ban reports found.
- Security commentary: FarVision Cybersecurity (2026-10-01) rated grok-bot-cli MEDIUM RISK: it decrypts the app's secrets via Keychain/DPAPI, "the same technique infostealers use".
- No official Grok Bot API/SDK/CLI announcement found; official programmatic surfaces remain routine webhooks, MCP plugins, @bot on X, admin settings.
