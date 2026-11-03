# Product decisions

This file lists decisions that apply to all product text. Update it when a decision changes.

## Focus (Oct 29, Oct 30 and Nov 1, 2026)

- Actalog leads with undo and a signed log.
- The identity and permissions layer is part of the current scope.
- Actalog is not a firewall. Blocking is not its main control. It builds guardrails that reduce the risk and the impact of destructive or irreversible actions.
- Actalog holds payments and other irreversible actions for approval. Actalog also builds controls that are specific to payments.
- Payment providers have their own checks. Actalog does not depend on those checks. Stripe Link Agent Wallet asks the customer to approve a spend request before the agent gets a payment credential. Source: https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online
- Actalog builds a sandbox where an agent can run destructive or irreversible tasks in a safe and controlled way. For these tasks, prevention is better than recovery.
- Do not write "nobody does undo". Name Rubrik and the open source and source-available tools.

## Open source boundary (Nov 3, 2026)

- These parts are open source from the first commit: the identity and permissions layer, the signed log specification and the verifier.
- These parts are closed source: undo, extensions and their interface contract, the integrations that Bedrock builds, and the engine that runs and manages them.
- Only Bedrock builds extensions.
- The license is still an open decision.
- Reason for the open parts: open trust layers help people trust Bedrock from the start. Competitors such as Keycard and Agent Fabriq already exist. A closed version of these layers adds no value. Open layers let companies and individuals build on Bedrock instead of paying for a competitor service.
- Reason for the closed parts: open extensions and integrations give other people what they need to build a replacement. The tested integrations are the hard part.

## Term changes (Nov 3, 2026)

- Write "signed log". Do not write "signed record".
- Write "identity and permissions layer". Do not write "identity and access layer".
- Write "signed log specification". Do not write "signed records specification".
- Call a Bedrock extension package an "extension". Do not call it a "plugin".

## Text rules

- Pitch and application text describes what Actalog does and what Actalog builds.
- Do not write that Actalog has no code. Do not write that undo works before it works.
- Factual references, such as `docs/architecture.md`, stay exact with the code. Never copy their status lines into pitch text.
- Sign outreach with "Bryan" only. Write "teams", not "small teams".
- Do not describe a destructive action as easy to reverse. A database restore can lose data and cause downtime. Do not rank a database delete as less serious than an unwanted payment.

## Validation plan

- Interview 10 teams. Ask what the agent may do without asking. Ask what it may not do. Ask what happened the last time it failed.
- A qualifying incident is a real incident in the last 30 days that the team fixed by hand.
- Extra questions: did an approval or permission control apply to the action? If yes, did the agent follow the control or bypass it? Count a team when one of its qualifying incidents had no control or a bypassed control. Do not count an incident where the agent followed the control.
- Go: choose this outcome only if all three conditions hold and no Kill or pivot condition holds. At least 3 of 10 teams had a qualifying incident. At least 2 of 10 name a price or accept to be design partners. At least 3 of 10 had a qualifying incident with no control or a bypassed control.
- Kill or pivot: fewer than 3 of 10 teams had a qualifying incident, or most teams say existing approvals or limits are enough.
- Continue: choose this outcome for any other result. Interview 5 more teams. Then decide again for all 15 teams.
- After 15 interviews, check all three conditions. At least 5 of 15 teams had a qualifying incident. At least 3 of 15 name a price or accept to be design partners. At least 5 of 15 had a qualifying incident with no control or a bypassed control. Choose Kill or pivot if any condition fails or most teams say existing approvals or limits are enough. Otherwise, choose Go. Do not choose Continue again.
- Contact goal: 20 to 100 people, starting with 5. Stop rule: on Wed Nov 4, 0 conversations and fewer than 5 messages sent.

## Open questions

- Which surfaces let Actalog capture the state before an action without blocking the action?
- Which single segment does Actalog serve first?
