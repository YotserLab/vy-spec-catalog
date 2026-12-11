# Spec (generated; do not edit)

**Open-source notification infrastructure where developers model multi-channel workflows with digest and delay steps, and subscribers control per-channel delivery preferences.**  (size M)

**Users:** developer: API integrator who models workflows, triggers events and manages subscribers through the API; subscriber: End user whose channel preferences and schedule decide what gets delivered; workflow_worker: Background worker that executes jobs step by step per subscriber

**Scope:** workflow and step type structure across in-app, email, sms, chat, push and tool channels plus action steps; digest and delay step semantics including backoff, timed and dynamic scheduling; subscriber identity, per-channel preferences, preference override precedence and critical workflows

**Out of scope:** provider integrations and credential management for email, sms, chat and push vendors; the inbox component, websocket fan-out and real-time delivery internals; environments v2 management, layouts, content templates and translation editing; billing, enterprise edition gating and cloud-specific behavior; audit logging pipelines, analytics and ClickHouse trace storage

## workflows (WKF) - Workflow composition out of channel and action steps, trigger semantics and worker execution model.
- **Workflow**: id, workflowId, name, description, tags, active, critical, severity, steps, created_at
- **Step**: stepId, type, name, controlValues
- **Job**: id, workflowRun_id, step_id, subscriber_id, type, status, created_at
- States Job: pending -> running -> completed | failed | delayed | canceled
- States Workflow: inactive -> active
- `WKF-R01` Channel step types are in_app, email, sms, chat, push and tool, while action step types are trigger, digest, delay, throttle, custom and http_request.
- `WKF-R02` Only the six channel types map to delivery channels; action steps never produce channel messages themselves.
- `WKF-R03` Digest and delay are the delayed step types whose jobs are scheduled rather than executed immediately.
- `WKF-R04` Email and sms are the channels carrying primary message content distinctions through CHANNELS_WITH_PRIMARY.
- `WKF-R05` Workflows execute once per subscriber per step: each triggered event fans out into per-subscriber jobs for every step in order.
- `WKF-R06` Steps execute sequentially so a digest or delay step gates all downstream channel steps until it completes.
- `WKF-R07` A workflow may be flagged critical, which downstream preference logic treats as mandatory delivery.
- `WKF-R08` Workflows carry tags and severity levels used to organize and prioritize delivery behavior.
- `WKF-R09` The worker chain queues the next job only after the current step resolves, so skipping or failing a step deterministically shapes downstream execution.
- `WKF-R10` Workflow identifiers are stable slugs that API triggers reference instead of database ids.

**Stories:**
- `WKF-UC01` [P1] Developer triggers a three-step workflow (WKF-R01, WKF-R05, WKF-R06, WKF-R09)
  - Given a workflow with digest then email then in_app steps, when an event triggers for two subscribers, then independent job chains execute per subscriber
  - Given the digest step pending, when time passes, then no email job exists before the digest completes
- `WKF-UC02` [P2] Developer uses an action step type (WKF-R02, WKF-R03)
  - Given a throttle step, when the chain runs, then no channel message is produced by the throttle step itself

## digest_delay (DGD) - Digest batching types, backoff behavior, timed scheduling and delay step semantics.
- **DigestMetadata**: type, amount, unit, digestKey, digestValue, backoff, backoffAmount, backoffUnit, updateMode, timed
- **TimedConfig**: atTime, weekDays, monthDays, ordinal, ordinalValue
- **DelayMetadata**: type, amount, unit, dynamic
- **Job**: id, status
- States Job: collecting -> merged -> delivered | expired
- `DGD-R01` Digest types are regular, backoff and timed, while delay types are regular, timed and dynamic with a deprecated scheduled variant.
- `DGD-R02` Regular and backoff digests batch events for an amount and unit window, optionally keyed by digestKey and digestValue so unrelated events never merge.
- `DGD-R03` Backoff digests extend the window by backoffAmount and backoffUnit whenever new events arrive during the collection window.
- `DGD-R04` The updateMode flag controls whether repeated triggers update the in-flight digest rather than starting a new collection.
- `DGD-R05` Timed digests and delays schedule delivery at clock times using atTime, weekDays, monthDays, ordinal and ordinalValue rules.
- `DGD-R06` Ordinal values are first through fifth or last, and ordinal targets are day, weekday, weekend or a specific weekday name.
- `DGD-R07` Monthly scheduling distinguishes each-day-of-month versus on-specific-days semantics through the monthly type enum.
- `DGD-R08` Digest output presents the batched events as one message whose content can iterate the collected event payloads.
- `DGD-R09` Dynamic delays compute the wait at runtime from trigger payload data instead of static metadata.
- `DGD-R10` Units for amounts are minutes, hours, days, weeks or months through the digest unit enum.

**Stories:**
- `DGD-UC01` [P1] Product batches comment notifications into a daily digest (DGD-R01, DGD-R02, DGD-R05)
  - Given a timed daily digest, when three comment events arrive during the day, then one digest message is delivered at the configured time
  - Given events with different digestKey values, when they arrive in the same window, then they collect into separate digests
- `DGD-UC02` [P1] Bursty events extend a backoff digest (DGD-R03, DGD-R04)
  - Given a backoff of 10 minutes, when a new event arrives 2 minutes before the window closes, then the window extends by another backoff interval
- `DGD-UC03` [P2] Delay until a payload-provided date (DGD-R01, DGD-R09)
  - Given a dynamic delay reading a timestamp from the payload, when the step executes, then downstream steps wait until that timestamp

## preferences (PRF) - Subscriber identity, channel-level preferences, override precedence, schedules and critical workflow bypass.
- **Subscriber**: id, subscriberId, email, phone, firstName, lastName, channels, created_at
- **SubscriberPreference**: level, enabled, channels, overrides, schedule
- **WorkflowOverride**: workflow_id, preference channels, active
- States SubscriberPreference: default -> overridden -> reset
- `PRF-R01` Subscriber identity is the external subscriberId, unique per environment through a unique index designed so concurrent creation cannot produce duplicates.
- `PRF-R02` Preferences exist at global level applying to all workflows and template level applying to one workflow.
- `PRF-R03` Each preference carries an enabled flag plus per-channel booleans for email, sms, in_app, chat, push and tool.
- `PRF-R04` Preference resolution merges overrides in precedence order from workflow override, then template defaults, then subscriber choices.
- `PRF-R05` Critical workflows ignore subscriber opt-out preferences so mandatory notifications always deliver.
- `PRF-R06` Subscribers can restrict delivery windows through a schedule attached to their preference.
- `PRF-R07` Preference override records name both the channel and the source that set it: template, subscriber or workflow override.
- `PRF-R08` Template-level preferences expose the workflow critical flag, tags, triggers and severity so clients can render meaningful subscription UIs.
- `PRF-R09` Deleting a subscriber requires environment-scoped filtering so cross-environment subscriber rows are never affected.
- `PRF-R10` Tenant isolation applies to every preference and subscriber query through mandatory environment or organization filtering.

**Stories:**
- `PRF-UC01` [P1] Subscriber disables sms but keeps email (PRF-R02, PRF-R03, PRF-R04)
  - Given default-enabled channels, when the subscriber sets sms false at template level, then sms jobs for that workflow are suppressed while email still sends
- `PRF-UC02` [P1] Critical security workflow bypasses opt-out (PRF-R05)
  - Given a critical workflow and a subscriber who disabled all channels, when it triggers, then delivery is not suppressed by preferences
- `PRF-UC03` [P2] Concurrent signups race to create the same subscriber (PRF-R01)
  - Given two simultaneous creations with the same subscriberId in one environment, when both commit, then exactly one subscriber row exists

## Non-functional
- `NF01` Every datastore query is filtered by environment or organization id so tenant isolation holds across all reads and writes.
- `NF02` The trigger-to-worker-to-provider path executes once per subscriber per step and avoids unnecessary datastore reads on the hot path.
- `NF03` Integration credentials and connection secrets stay encrypted at rest and never reach logs, API responses or clients.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 8d9ccb7 on next; coverage is partial and limited to the stated focus.

## Constraints
- **team**: Novu open-source community (novuhq/novu) plus hosted cloud offering
- **deadline**: na: open-source project without a delivery deadline
- **budget_monthly**: na: self-hosted community edition without hosting budget
- **infra_allowed**: ['MongoDB datastore', 'Redis broker for BullMQ job queues', 'ClickHouse analytics store', 'NestJS api/worker/ws services', 'React dashboard SPA', 'Docker Compose self-hosting']
- **infra_forbidden**: ['PostgreSQL as primary datastore', 'mandatory SaaS-only control plane', 'kubernetes as a required runtime']

## Technical plan
- **api**: NestJS API (apps/api) exposing REST endpoints for workflows, triggers, subscribers and preferences
- **worker**: NestJS worker (apps/worker) consuming BullMQ jobs on Redis and executing workflow steps per subscriber
- **realtime**: WebSocket service (apps/ws) for inbox delivery to subscribers
- **datastore**: MongoDB via libs/dal (mongoose) with mandatory environment/organization scoping (NF01)
- **queue**: Redis + BullMQ for per-step job queues, retries and delayed scheduling
- **analytics**: ClickHouse for trace/log storage, also filtered by environment and organization (NF01)
- **dashboard**: React SPA (apps/dashboard) for workflow, subscriber and preference management
- `D01` Fan out each trigger into one job chain per subscriber per step, queued through BullMQ on Redis
  - because: WKF-R05/R06/R09 require independent per-subscriber chains where a digest or delay gates downstream steps, and NF02 keeps the hot path free of extra datastore reads
  - rejected: a single synchronous run per event shared across subscribers
  - accepted_loss: job volume scales with subscribers times steps, so queue depth and worker count must be sized accordingly
  - revisit_when: subscriber counts make per-subscriber job fan-out too expensive
- `D02` Store all domain data in MongoDB through the libs/dal repositories with environment or organization filters on every query
  - because: NF01 requires tenant isolation on every read and write, and the upstream DAL already centralizes scoping
  - rejected: per-module ad-hoc queries without tenant filters
  - accepted_loss: schema flexibility of MongoDB shifts integrity checks into application code
  - revisit_when: relational invariants become too costly to enforce in application code
- `D03` Model digest and delay as action steps that schedule jobs instead of executing immediately
  - because: WKF-R03 and DGD rules require batching windows, backoff extension, timed scheduling and dynamic delays that gate downstream channel steps
  - rejected: collapsing batching into the delivery provider or the trigger handler
  - accepted_loss: scheduled state must be persisted and resumable across worker restarts
  - revisit_when: a scheduling primitive outside the job queue can express the same semantics more simply
- `D04` Resolve channel delivery through merged preference overrides in order workflow, template, subscriber, with critical workflows bypassing opt-out
  - because: PRF-R04/R05 define the precedence and the mandatory-delivery path for critical workflows
  - rejected: single-level per-subscriber toggles only
  - accepted_loss: preference resolution adds a lookup on the delivery path for every job
  - revisit_when: preference lookup latency shows up on the hot path (NF02)

## Data model
- **Workflow**: id, workflowId, name, description, tags, active, critical, severity, steps, created_at
  - steps -> Step (one-to-many)
- **Step**: stepId, type, name, controlValues
- **Job**: id, workflowRun_id, step_id, subscriber_id, type, status, created_at
  - step_id -> Step (many-to-one)
  - subscriber_id -> Subscriber (many-to-one)
- **DigestMetadata**: type, amount, unit, digestKey, digestValue, backoff, backoffAmount, backoffUnit, updateMode, timed
- **TimedConfig**: atTime, weekDays, monthDays, ordinal, ordinalValue
- **DelayMetadata**: type, amount, unit, dynamic
- **Subscriber**: id, subscriberId, email, phone, firstName, lastName, channels, created_at
  - subscriber_id -> SubscriberPreference (one-to-many)
- **SubscriberPreference**: level, enabled, channels, overrides, schedule
  - workflow_id -> Workflow (many-to-one)
- **WorkflowOverride**: workflow_id, preference channels, active
  - workflow_id -> Workflow (many-to-one)

## Contracts
- Contract `trigger_event` [http] Novu API clients -> workflows (WKF-R05, WKF-R06, WKF-R09, WKF-R10)
  - idempotency: triggers are keyed by the developer-supplied event id so a retried trigger does not duplicate job chains
  - on_failure: an invalid or unprocessable trigger returns an API error before any job is queued
- Contract `job_queue` [queue] workflows -> workflows -> digest_delay (WKF-R03, WKF-R06, WKF-R09, DGD-R03, DGD-R04)
  - idempotency: each job carries a stable id and a per-step position, so a retried enqueue is deduplicated by the worker
  - on_failure: a failed step marks its job failed and the chain stops deterministically instead of skipping ahead (WKF-R09)
- Contract `preference_api` [http] subscriber preference clients -> preferences (PRF-R01, PRF-R02, PRF-R03, PRF-R04, PRF-R06, PRF-R09, PRF-R10)
- Contract `provider_dispatch` [event] workflows -> email providers -> sms providers -> push providers -> chat providers (WKF-R01, WKF-R02, WKF-R04, WKF-R07)
  - idempotency: delivery attempts are keyed by job id and provider message id to avoid duplicate sends on retry
  - on_failure: a failed provider send retries the job with backoff and eventually marks it failed for inspection
- Contract `digest_schedule` [job] digest_delay -> workflows (DGD-R02, DGD-R05, DGD-R06, DGD-R07, DGD-R08, DGD-R10)
  - idempotency: the collected digest produces a single delivery job when the window closes; re-triggering inside the window updates or extends instead of duplicating
  - on_failure: an expired or unmergeable digest window drops the batch and the chain continues to the next step

---
Gate status: OK
