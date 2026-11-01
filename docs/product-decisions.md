# Product decisions

This file lists decisions that apply to all product text. Update it when a decision changes.

## Focus (Oct 29 and 30, 2026)

- Bedrock leads with undo and a signed record. Identity and access are later stages.
- Bedrock is not a firewall. Blocking is not its main control. It builds guardrails that reduce the risk and the impact of destructive or irreversible actions.
- Bedrock holds payments and other irreversible actions for approval. Bedrock also builds controls that are specific to payments.
- Payment providers have their own checks. Bedrock does not depend on those checks. Stripe Link Agent Wallet asks the customer to approve a spend request before the agent gets a payment credential. Source: https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online
- Bedrock builds a sandbox where an agent can run destructive or irreversible tasks in a safe and controlled way. For these tasks, prevention is better than recovery.
- Do not write "nobody does undo". Name Rubrik and the open source tools.

## Text rules

- Pitch and application text describes what Bedrock does and what Bedrock builds.
- Do not write that Bedrock has no code. Do not write that undo works before it works.
- Factual references, such as `docs/architecture.md`, stay exact with the code. Never copy their status lines into pitch text.
- Sign outreach with "Bryan" only. Write "teams", not "small teams".
- Do not describe a destructive action as easy to reverse. A database restore can lose data and cause downtime. Do not rank a database delete as less serious than an unwanted payment.

## Validation plan

- Interview 10 teams. Ask what the agent may do without asking, what it may not do, and what happened the last time it failed.
- Go: at least 3 of 10 had a real incident in the last 30 days and fixed it by hand. At least 2 name a price or accept to be design partners.
- Kill or pivot: fewer than 3 of 10 had an incident, or most say existing approvals or limits are enough.
- Extra question: did the incident happen although an approval or permission existed? Need at least 3 of 10 where no prior control existed or it was bypassed.
- Contact goal: 20 to 100 people, starting with 5. Stop rule: on Wed Nov 4, 0 conversations and fewer than 5 messages sent.

## Open questions

- Which surfaces let Bedrock capture the state before an action without blocking the action?
- Which single segment does Bedrock serve first?
