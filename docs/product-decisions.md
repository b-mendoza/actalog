# Product decisions

This file lists decisions that apply to all product text. Update it when a decision changes.

## Focus (Oct 29, Oct 30, Nov 1, and Nov 3, 2026)

- The public product name is Actalog. Bedrock is a private codename.
- Actalog builds, for each agent and each task, the supporting net that checks what the agent does and why. That net is a practice world as real as the operator's world, the checks, and a locked record. Actalog generates that net and changes it when the job changes. A person does not write the rule set. A person does not watch the agent. A person does not approve each step.
- Take-back and the locked record stay as the safety net. They are not the headline.
- The identity and permissions layer is part of the current scope.
- The identity and permissions layer will be open source. The license is still an open decision.
- Actalog is not a firewall. Blocking is not its main control. It builds the net that lets an agent own a destructive or irreversible action.
- Actalog does not hold payments or other irreversible actions for a person to approve. The practice world runs first. A real payment or a sent message cannot be taken back. The locked record still shows that they happened, and why. Actalog also builds checks that are specific to payments.
- Payment providers have their own checks. Actalog does not depend on those checks. Stripe Link Agent Wallet asks the customer to approve a spend request before the agent gets a payment credential. Source: https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online
- Coding work on git and Postgres is a starting note only. It is not the whole product.
- Do not write "nobody does undo". Name Rubrik and the open source and source-available tools.

## Text rules

- Pitch and application text describes what Actalog does and what Actalog builds.
- Do not write that Actalog has no code. Do not write that take-back works before it works.
- Do not present Actalog as a fixed rule set or as a setup a person writes.
- Do not present Actalog as a watcher or as an approval queue.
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

- Which surfaces let Actalog build the practice world for a task without blocking the task?
- Which single segment does Actalog serve first?
