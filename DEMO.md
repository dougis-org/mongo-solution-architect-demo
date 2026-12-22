# Demo runbook: payments idempotency with OpenSpec

Goal: show one change going from spec to merge, with people approving the spec before the agent writes code. The scenario is a retried `POST /payments` that must never double-charge a customer.

## Before the interview (do once)

1. Use Node 26 (the current LTS, as of December 2026; `.nvmrc` pins it, so `nvm use` works), then `npm install`.
2. `npm run db:up` (MongoDB 9 in Docker) and wait for it to be healthy.
3. `npm test` should pass (the integration tests need MongoDB on `mongodb://localhost:27017`, or set `MONGODB_URI`).
4. Install OpenSpec (`npm install -g @fission-ai/openspec@latest`; it needs Node 20.19+ and was verified with 2.4.1 and 2.4.2) and run `openspec init --tools claude` in this repo. This writes the agent skills for your assistant (on 2.4.2 they land in `~/.claude/skills` and `~/.agents/skills`, user-wide, so nothing generated appears in the repo). Check which commands it created before the interview, because the names have changed between versions. On 2.4.1 and 2.4.2 the core workflow is `/openspec-explore`, `/openspec-propose`, `/openspec-apply-change` and `/openspec-archive-change`. Older versions use `/opsx:propose`, `/opsx:apply` and `/opsx:archive`. Update slide notes and the script to match what you see.
5. `openspec validate --specs` should report `payments` as valid, and `openspec list --specs` should show 3 requirements.
6. Create the checkpoint tags (see below) and the `vibe` branch contrast.
7. Record a 3-minute screen capture of the full flow as the fallback.

Turn telemetry off if asked about data: `openspec config set telemetry.enabled false`.

## What is in the repo

| Path | Purpose |
|---|---|
| `src/` | Express + MongoDB payments service. No idempotency yet, by design. |
| `test/payments.test.ts` | Integration tests for today's behavior, including a test that documents the retry gap. |
| `test/validation.test.ts` | Unit tests that need no database. |
| `openspec/specs/payments/spec.md` | Seeded spec of current behavior (3 requirements). |
| `openspec/config.yaml` | Project context and per-artifact rules the agent receives. |
| `docker-compose.yml` | Local MongoDB 9. |

## Live flow (about 12 minutes)

Use your assistant's commands as created by `openspec init`.

**0. Setup (1 min).** Show the tree and `openspec/specs/payments/spec.md`. Say: "This is today's behavior, written down."

**1. Explore / propose (3 min).** Use this prompt to start (with `/openspec-explore` first if you want to think it through, then `/openspec-propose`; or straight to `/openspec-propose`):

> Retried POST /payments requests must not create duplicate charges. Clients already send an Idempotency-Key header with a value they supply (the web UI at / and the Bruno collection do; the server ignores it today). Call the change add-payment-idempotency.

Show the generated folder under `openspec/changes/add-payment-idempotency/`: proposal, spec delta, design and tasks. Open the spec delta. No code has been written.

**2. Review (3 min).** Read the requirements aloud and hand control to the technical stakeholder: "What would you change?" Make their edit live. Fallback edits if they have none:

- change retention from 24 to 72 hours (if the proposal has no expiry, add one: the agent chooses differently from run to run), or
- add a scenario: same key with a different body returns 422 (skip this if the proposal already has it).

After any edit to the spec delta, tell the agent: "I edited the spec delta. Update the proposal, design and tasks to match, no code yet." In the dry run, apply stopped and asked a question because `design.md` and `tasks.md` still contradicted the edited spec. This costs about 40 seconds.

Ask the business stakeholder: "What does a duplicate charge cost you?"

**3. Apply (3 min).** Run the apply command. Show tasks being checked off, the unique and TTL indexes appearing in `src/db.ts`, and tests named after the scenarios.

**4. Verify (1 min).** Run `npm test` and `openspec validate add-payment-idempotency`. Show the duplicate-request scenario passing.

**5. Archive (2 min).** Run the archive command. It asks whether to sync the delta into the main spec first; answer yes (sync now). Show `openspec/specs/payments/spec.md` now containing the new requirement, and the change moved under `openspec/changes/archive/`.

**Optional contrast (1 min).** On branch `vibe`, show the diff from the one-line prompt below and the questions it silently answered.

## Keep the answer key away from the agent

This file is in the repo, so an agent can read it, and the output then matches the key too well. Before any live or rehearsal run, move it out of the tree to a unique path (`HOLD=$(mktemp) && mv DEMO.md "$HOLD"`) and move that same file back afterwards (`mv "$HOLD" DEMO.md`). Note that `scripts/reset-demo.sh` restores it, because it runs `git reset --hard`.

## The no-spec contrast (prepare on branch `vibe`)

From `step-0-clean`, give the agent only this, with no OpenSpec:

> Add idempotency to payments.

Keep the diff. Note what it guessed: header name, retention window, whether the key is scoped per customer, what happens when the body differs, and how concurrent duplicates are handled.

## Answer key (do not show the agent; use it to judge the spec)

A good spec delta covers:

- Header `Idempotency-Key` on `POST /payments`. A repeat with the same key and the same body replays the original status and body, creates no second payment, and marks the response as a replay.
- Same key with a different body returns 422.
- Keys expire after a documented window (24 hours is the default in the script).
- Two concurrent requests with the same key create one payment.

Likely MongoDB design to discuss with a technical audience:

- A unique index on the key (scoped by customer if you choose) turns concurrency into a database guarantee: insert the key first, and the loser of the race gets a duplicate-key error (code 11000) and replays.
- Duplicate-key replay is only safe once the first request has finished. Decide what a concurrent duplicate sees while the first is still in flight (for example `409` or a short wait), and what happens if the first request crashes after inserting the key (store a status such as `in_progress` or `completed` with the key, and let the TTL or a retry reclaim a stuck one). A good spec states this, or says it is out of scope.
- A TTL index (`expireAfterSeconds`) on a date field expires keys without a cleanup job. Note the TTL monitor runs about once a minute, so expiry is approximate and tests should not wait for it.
- Store a hash of the request body with the key to detect the "different body" case.
- All index creation belongs in `ensureIndexes` in `src/db.ts` so tests and startup agree.

## Checkpoints

Create these during a dry run so you can jump forward if the agent stalls:

| Tag | State |
|---|---|
| `step-0-clean` | This skeleton, before any change |
| `step-1-proposed` | After propose, spec delta generated |
| `step-2-reviewed` | After your live edit to the spec |
| `step-3-applied` | After apply, tests passing |
| `step-4-archived` | After archive |

`scripts/reset-demo.sh` returns the working tree to `step-0-clean` (it asks first).

## If something goes wrong

- Agent slow or stuck: say so, `git checkout` the next tag, keep narrating.
- MongoDB not running: `npm run db:up`. If Docker is unavailable, point `MONGODB_URI` at an Atlas free-tier cluster.
- Network down: play the recorded capture.
- Command names differ: run `openspec --help` and show the real ones. Do not bluff.
