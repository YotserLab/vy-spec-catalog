# Spec (generated; do not edit)

**Open-source metering and usage-based billing platform that ingests CloudEvents, aggregates them into meters, and turns plans, subscriptions, entitlements, credits and invoices into billing.**  (size M)

**Users:** api_integrator: Developer or system that ingests usage events and manages meters, catalog, subscriptions, invoices and entitlements through the API; billing_admin: Operator who configures the product catalog, plans, customers and billing workflows; end_customer: Subscriber whose usage, entitlements, balance and invoices are managed through the API or customer portal

**Scope:** CloudEvents ingestion, validation, deduplication, Kafka transport and ClickHouse persistence of usage events; meter definitions with aggregation types, JSONPath value extraction, group-by dimensions and windowed usage queries; product catalog of features, plans, phases, rate cards, prices, addons, effective periods and settlement modes; subscription lifecycle state machine, plan changes, billing anchor and subscription-managed entitlements; invoice lifecycle state machine, line rating from charges and usage, credits, taxes and invoice sanity checks; entitlement types, metered grant consumption, credit balances, resets, rollover and balance snapshots; notification rules, webhook channels, delivery statuses and entitlement value events

**Out of scope:** payment provider integrations, dunning campaigns and accounting ledger internals; Kafka, ClickHouse, PostgreSQL, Redis and Svix infrastructure configuration; portal UI screens, SDK generation and API transport details beyond behavioral rules; streaming cache internals, progress manager and internal worker scheduling beyond captured rules; collector component buffering and multi-region deployment concerns

## metering (MET) - Meter definitions, CloudEvents ingestion, deduplication, Kafka transport, ClickHouse persistence and windowed usage queries.
- **Meter**: id, key, slug, name, event_type, event_from, aggregation, value_property, group_by
- **UsageEvent**: id, source, subject, type, time, data, namespace, ingested_at, stored_at
- **MeterQueryRow**: window_start, window_end, subject, group_values, value
- States UsageEvent: received -> validated -> published -> persisted -> aggregated | dropped
- States Meter: draft -> active -> archived
- `MET-R01` Meter aggregations are exactly SUM, AVG, MIN, MAX, COUNT, LATEST and UNIQUE_COUNT.
- `MET-R02` valueProperty must be a JSONPath starting with $ for every aggregation except COUNT, and must not be set for COUNT.
- `MET-R03` groupBy keys must match alphanumeric-plus-underscore, values must be JSONPaths starting with $, must differ from valueProperty and keys must be unique.
- `MET-R04` A meter requires a key and an event type, and the event type must not match reserved patterns.
- `MET-R05` Ingestion accepts application/json with a single event or batch, application/cloudevents+json and application/cloudevents-batch+json; other content types are rejected.
- `MET-R06` An event without a timestamp is stamped with the current UTC time at ingestion and all timestamps are normalized to UTC.
- `MET-R07` Events are routed to Kafka topics resolved from their namespace, and every stored event carries its namespace.
- `MET-R08` Dedupe identity is namespace plus event id plus source; API-side dedupe is disabled by default and sink dedupe is optional with memory or Redis drivers.
- `MET-R09` The sink drops messages missing the namespace header, failing JSON parsing, failing CloudEvents validation or already processed by dedupe.
- `MET-R10` The sink persists validated events to ClickHouse before storing Kafka offsets, giving at-least-once processing.
- `MET-R11` Each persisted event is resolved to the meters it affects through a meter cache before storage.
- `MET-R12` Usage queries aggregate events into windows of SECOND through MONTH granularity, minimum one second, with filters on subject, customer, type, source and time.
- `MET-R13` Usage is tracked per subject and per groupBy permutation inside each window.
- `MET-R14` Multiple subject filters require subject in groupBy, multiple customer filters require customer_id in groupBy, and customer_id groupBy requires at least one customer filter.
- `MET-R15` The customer id filter supports only the in operator.

**Stories:**
- `MET-UC01` [P1] Integrator defines a meter that sums token usage per model (MET-R01, MET-R02, MET-R03, MET-R04)
  - Given a SUM meter with valueProperty $.tokens and groupBy model, when it is created, then events of its type feed the aggregation
  - Given a COUNT meter with a valueProperty, when it is validated, then creation is rejected
  - Given a groupBy value that is not a $-prefixed JSONPath, when the meter is validated, then creation is rejected
- `MET-UC02` [P1] Integrator ingests a batch of CloudEvents (MET-R05, MET-R06, MET-R07)
  - Given a cloudevents-batch+json payload, when the integrator posts it, then each event is forwarded to the namespace topic and acknowledged
  - Given an unsupported content type, when the integrator posts events, then the request is rejected
  - Given an event without time, when it is ingested, then it is stamped with current UTC time
- `MET-UC03` [P1] System deduplicates and persists retried events exactly once (MET-R08, MET-R09, MET-R10)
  - Given dedupe enabled, when the same id and source arrive twice, then only the first is persisted
  - Given a message missing the namespace header, when the sink processes it, then it is dropped with a reason
  - Given a Kafka offset commit failure after persistence, when the batch is reprocessed, then dedupe prevents double counting
- `MET-UC04` [P2] Integrator queries aggregated usage over a window (MET-R12, MET-R13, MET-R14, MET-R15)
  - Given usage events across two hours, when the integrator queries with HOUR windows and groupBy model, then one row per window and model is returned
  - Given two subject filters without subject groupBy, when the query is validated, then it is rejected as ambiguous
  - Given a customer_id groupBy without customer filter, when the query is validated, then it is rejected
- `MET-UC05` [P3] Support inspects raw events stored for a meter (MET-R07, MET-R12)
  - Given stored events, when the integrator lists meter events with time filters, then matching CloudEvents are returned

## catalog (CAT) - Product catalog of features, plans, phases, rate cards and prices with effective periods, versions, addons and settlement modes.
- **Feature**: id, key, name, meter_id
- **Plan**: key, version, name, phases, effective_from, effective_to, settlement_mode, deleted_at
- **Phase**: key, name, duration, rate_cards
- **RateCard**: key, type, feature_reference, price, billing_cadence, entitlement_template
- **Price**: type, amount, currency, payment_term, tiers
- **Addon**: key, plan_key, effective_from, effective_to
- States Plan: draft -> scheduled -> active -> archived | invalid
- States Phase: configured -> rated -> billed
- States Price: defined -> validated -> rated
- `CAT-R01` Plan status is derived from its effective period: draft when unbounded, scheduled when effectiveFrom is in the future, active when effectiveFrom passed and effectiveTo unset or future, archived when effectiveTo passed.
- `CAT-R02` effectiveTo requires effectiveFrom, and effectiveFrom must not be after effectiveTo.
- `CAT-R03` A plan must contain at least one phase and every phase must contain at least one rate card.
- `CAT-R04` A phase duration, when set, must be non-negative and at least one hour.
- `CAT-R05` Rate card types are flat_fee and usage_based.
- `CAT-R06` Price types are flat, unit, tiered, dynamic and package; amounts must not be negative and every price needs a payment term.
- `CAT-R07` A tiered price requires at least one tier and exactly one open-ended tier, and duplicate tier UpToAmount values are rejected.
- `CAT-R08` Each price tier must provide either a flat price or a unit price.
- `CAT-R09` Rate cards sharing a key must be compatible in price, feature, billing cadence, entitlement template, discounts and unit configuration.
- `CAT-R10` Subscription creation requires the referenced plan to be ACTIVE at the current time; deleted or non-active plans are rejected.
- `CAT-R11` Catalog resources are versioned per namespace by key and version and are soft-deleted, preserving historical meaning.
- `CAT-R12` Addons attach to a plan with their own effective period and follow the same lifecycle validation.
- `CAT-R13` Plan and rate card tax codes are validated against the tax code resolver; deleted tax codes remain on existing lines and charges.
- `CAT-R14` Settlement mode is credit_then_invoice or credit_only and can be overridden per subscription at creation or change.

**Stories:**
- `CAT-UC01` [P1] Billing admin publishes a usage-based plan (CAT-R01, CAT-R03, CAT-R04, CAT-R05)
  - Given a plan with effectiveFrom in the past and no effectiveTo, when its status is computed, then it is active
  - Given a plan whose only phase has no rate cards, when it is validated, then validation fails
  - Given a phase duration of 30 minutes, when it is validated, then it is rejected as under one hour
- `CAT-UC02` [P1] Billing admin defines tiered and package prices (CAT-R06, CAT-R07, CAT-R08)
  - Given a tiered price with two tiers sharing UpToAmount, when it is validated, then it is rejected
  - Given a tiered price with no open-ended tier, when it is validated, then it is rejected
  - Given a negative flat price amount, when it is validated, then it is rejected
- `CAT-UC03` [P2] Integrator resolves a plan reference for a new subscription (CAT-R10, CAT-R11)
  - Given a plan version deleted last week, when a subscription references it, then creation is rejected as deleted
  - Given a scheduled plan, when a subscription is created now, then it is rejected as not active
- `CAT-UC04` [P2] Billing admin schedules a plan for future activation (CAT-R01, CAT-R02)
  - Given effectiveFrom next month, when the plan status is computed today, then it is scheduled
  - Given effectiveFrom after effectiveTo, when the plan is validated, then validation rejects the period
- `CAT-UC05` [P3] Billing admin attaches an addon with its own pricing (CAT-R09, CAT-R12)
  - Given an addon for a plan, when its rate card duplicates a key with incompatible cadence, then validation rejects the collection

## subscriptions (SUB) - Subscription lifecycle state machine, creation from catalog or custom plans, changes, billing anchor and subscription-managed entitlements.
- **Subscription**: id, customer_id, plan_key, plan_version, status, billing_anchor, settlement_mode, starting_phase, deleted_at
- **SubscriptionAddon**: id, subscription_id, addon_key, quantity
- **SubscriptionSyncState**: subscription_id, revision, synced_at
- States Subscription: scheduled -> active -> canceled -> active | inactive -> active -> deleted
- `SUB-R01` Subscription statuses are scheduled, active, canceled and inactive.
- `SUB-R02` Transitions are limited to create from inactive to active, reentrant update and change_addons on active, cancel from active to canceled, continue from canceled to active, and delete on scheduled; every other transition is rejected.
- `SUB-R03` A canceled subscription remains active and billed until its cancellation takes effect; continue restores it to active.
- `SUB-R04` Creation accepts a plan reference that must be ACTIVE at the current time, or an inline custom plan validated with the same catalog rules.
- `SUB-R05` Tax codes of an inline custom plan are validated against the tax code resolver and failures reject creation.
- `SUB-R06` A startingPhase option zeroes all phases before the chosen phase when materializing the subscription.
- `SUB-R07` Settlement mode may be overridden per subscription at creation or change with credit_then_invoice or credit_only.
- `SUB-R08` A subscription change validates the new plan or custom plan exactly like creation before applying.
- `SUB-R09` Each subscription carries a billing anchor time used to align billing cadences.
- `SUB-R10` Subscription-managed entitlements are materialized and superseded by the subscription schedule rather than edited directly.
- `SUB-R11` The billing worker synchronizes subscription revisions into gathering invoices and records sync state per revision.
- `SUB-R12` Deleting a scheduled subscription removes it entirely; deleting is not allowed from other states.

**Stories:**
- `SUB-UC01` [P1] Integrator creates a subscription from an active plan (SUB-R02, SUB-R04, SUB-R09)
  - Given an active catalog plan, when the integrator creates a subscription, then it becomes active with a billing anchor
  - Given a draft or deleted plan, when creation is attempted, then it is rejected
- `SUB-UC02` [P1] Integrator cancels and later continues a subscription (SUB-R02, SUB-R03)
  - Given an active subscription, when the integrator cancels it, then its status becomes canceled while billing continues to the cancellation date
  - Given a canceled subscription, when the integrator continues it, then its status returns to active
  - Given an inactive subscription, when the integrator tries to cancel, then the transition is rejected
- `SUB-UC03` [P2] Integrator changes a subscription to a different plan (SUB-R04, SUB-R08)
  - Given an active subscription, when the integrator changes to another active plan, then the change is validated and applied with a reentrant update
  - Given a change to a non-active plan, when it is validated, then the change is rejected
- `SUB-UC04` [P2] Integrator schedules a subscription for future start (SUB-R01, SUB-R12)
  - Given a future-dated subscription, when created, then its status is scheduled
  - Given a scheduled subscription, when the integrator deletes it, then it is removed entirely
- `SUB-UC05` [P3] Billing worker reconciles subscription changes into invoices (SUB-R10, SUB-R11)
  - Given a subscription plan change, when the sync worker runs, then gathering invoice lines are regenerated for affected periods and the sync revision is acknowledged

## billing (BIL) - Invoice lifecycle state machine, line rating from subscription charges and metered usage, credits, taxes and invoice sanity checks.
- **Invoice**: id, customer_id, status, currency, invoice_at, period, totals
- **InvoiceLine**: id, invoice_id, type, name, amount, currency, service_period, tax_code, subscription_id
- **Charge**: id, subscription_id, rate_card_key, status
- **GatheringInvoice**: id, customer_id, lines, pending_lines
- States Invoice: draft_created -> draft_waiting_for_collection -> draft_collecting -> draft_validating -> draft_syncing -> issuing -> issued -> payment_processing -> paid | overdue | uncollectible | voided | deleted
- States InvoiceLine: pending -> rated -> finalized | voided
- `BIL-R01` API invoice statuses are draft, gathering, issuing, issued, payment_processing, paid, overdue, uncollectible and voided.
- `BIL-R02` The draft pipeline runs created, waiting_for_collection, collecting, validating, syncing and ready_to_issue; failures produce invalid or sync_failed substates that can be retried.
- `BIL-R03` Validation issues block progression; non-critical issues route the invoice to manual approval or auto-approval waits.
- `BIL-R04` Issuing runs line finalization, then charge booking, then synchronization, each with its own failed substates.
- `BIL-R05` Payment processing tracks pending, authorized, action_required, settled and failed substates including charge booking variants.
- `BIL-R06` Workflow triggers are next, failed, delete, updated, force_collect, retry, approve, void, paid, payment_overdue, payment_uncollectible and authorized.
- `BIL-R07` Invoice lines are produced by the line engine from subscription charges and metered usage; usage-based charges read aggregated meter data.
- `BIL-R08` Credits may settle all or part of an invoice depending on the settlement mode credit_then_invoice or credit_only.
- `BIL-R09` Gathering invoices accumulate rated and pending lines until finalized; sanity checks can block invoice calls when enforceInvoiceSanityChecks is enabled.
- `BIL-R10` Invoice edits and line patches are validated and report validation issues before being applied.
- `BIL-R11` Tax is applied per line from tax codes resolved during rating; deleted tax codes are preserved on existing lines and charges.
- `BIL-R12` Subscription changes trigger invoice regeneration for affected service periods through the advance worker.
- `BIL-R13` An invoice has a single currency and its service periods are truncated to the minimum window size.

**Stories:**
- `BIL-UC01` [P1] System generates and issues a monthly invoice for a customer (BIL-R01, BIL-R02, BIL-R04, BIL-R07)
  - Given a customer with active subscriptions, when the advance worker runs, then a gathering invoice collects rated lines and progresses to issued
  - Given a validation failure during drafting, when the invoice validates, then it moves to an invalid substate and can be retried
- `BIL-UC02` [P1] System rates usage-based charges from meter data (BIL-R07, BIL-R11, BIL-R13)
  - Given a usage_based rate card, when the invoice period closes, then USAGE lines reflect aggregated meter values priced by the rate card
  - Given a line with a tax code, when the invoice is rated, then tax is computed per line
- `BIL-UC03` [P2] Customer balance settles an invoice via credits (BIL-R08, BIL-R09)
  - Given a credit_only settlement subscription, when its invoice is generated, then the balance is consumed and no invoice is issued for covered amounts
  - Given credit_then_invoice, when credits cover part of the invoice, then only the remainder is invoiced
- `BIL-UC04` [P2] Operator reviews and approves a draft invoice needing manual approval (BIL-R03, BIL-R06, BIL-R10)
  - Given a draft invoice flagged for manual approval, when the operator approves it, then it proceeds to issuing
  - Given an invoice edit with invalid lines, when the patch is validated, then validation issues are reported and the edit is rejected
- `BIL-UC05` [P3] Payment provider events move an issued invoice through payment processing (BIL-R05, BIL-R06)
  - Given an issued invoice, when a payment is authorized, then the invoice enters payment_processing and tracks booking states until paid
  - Given a payment marked uncollectible, when the trigger fires, then the invoice moves to uncollectible

## entitlements (ENT) - Entitlement types, metered grant consumption, credit balances, usage periods, resets, rollover and balance snapshots.
- **Entitlement**: id, customer_id, feature_id, type, start, end, measurement_start, deleted_at, subscription_id
- **CreditGrant**: id, entitlement_id, amount, priority, effective_from, effective_to, recurrence, rollover_min, rollover_max
- **Balance**: entitlement_id, at_time, remaining_grants, overage
- **UsagePeriod**: entitlement_id, start, end, anchor
- States Entitlement: inactive -> active -> expired | deleted
- States CreditGrant: scheduled -> active -> expired | voided
- States Balance: calculating -> snapshot_saved -> superseded
- `ENT-R01` Entitlement types are boolean (grants access while active), static (access plus immutable JSON config) and metered (access derived from usage and grants).
- `ENT-R02` An entitlement belongs to a customer and feature; at most one entitlement per feature is active for a customer at a time.
- `ENT-R03` An entitlement is active from its start or creation time until its end, which is exclusive, or until deletion.
- `ENT-R04` Deleting an entitlement ends it at a timestamp and overriding supersedes the previous definition without rewriting history.
- `ENT-R05` Metered usage burns active grants in deterministic order: lower priority number first, then earlier expiry, then earlier creation.
- `ENT-R06` Usage not covered by grants becomes overage; a soft limit keeps allowing access after the balance is exhausted.
- `ENT-R07` A grant is an immutable time-effective allocation; voiding ends its effective period without changing its earlier meaning.
- `ENT-R08` Credit calculations use one-minute temporal resolution; a balance read at a sub-minute timestamp rounds up to include that partial minute.
- `ENT-R09` A usage-period reset constrains active grant balances by rollover limits and burns preserved overage from rolled-over balances in the new period.
- `ENT-R10` Balance snapshots are cached derived state at minute-aligned breakpoints; reads resume calculation from the newest usable snapshot.
- `ENT-R11` Metered measurement begins at the entitlement measurement start; earlier usage is excluded from the calculation.
- `ENT-R12` Entitlement value events are emitted on balance threshold crossings and usage-period resets; event consumers must process them idempotently.
- `ENT-R13` Entitlements may be created directly or materialized and superseded by subscription schedules.
- `ENT-R14` Usage periods partition metered usage over time; an explicit reset may retain the recurrence anchor or establish a new one.
- `ENT-R15` Crossing a future activation or expiry time does not by itself emit a value event, though reads reflect the new state immediately.

**Stories:**
- `ENT-UC01` [P1] Integrator grants a customer metered access to a feature (ENT-R01, ENT-R02, ENT-R03, ENT-R05)
  - Given a customer without an entitlement for a feature, when the integrator creates a metered entitlement, then usage consumes its grants in priority order
  - Given an active entitlement for the same feature, when a second is created, then it is rejected
- `ENT-UC02` [P1] System computes remaining balance after usage (ENT-R05, ENT-R06, ENT-R08, ENT-R11)
  - Given grants with different priorities, when usage arrives, then lower priority grants burn first and uncovered usage becomes overage
  - Given usage before the measurement start, when the balance is queried, then it is excluded
- `ENT-UC03` [P2] Operator resets a usage period with rollover (ENT-R09, ENT-R14)
  - Given active grants with rollover limits, when a reset runs, then balances are clamped to rollover bounds and preserved overage is burnt in the new period
- `ENT-UC04` [P2] Integrator queries balance history efficiently (ENT-R10, ENT-R08)
  - Given stored balance snapshots, when a history is requested, then calculation resumes from the newest usable snapshot at or before the query time
- `ENT-UC05` [P3] Notification rules react to balance threshold crossings (ENT-R12, ENT-R15)
  - Given a balance-threshold rule, when recalculated usage crosses the threshold, then a value event is emitted for the rule
  - Given only a future grant expiry passing, when no recalculation triggers, then no value event is emitted

## notifications (NTF) - Notification rules matching domain events to webhook channels, creating notification events and tracking per-channel delivery statuses.
- **NotificationChannel**: id, namespace, name, type, url, custom_headers, signing_secret, disabled, deleted_at
- **NotificationRule**: id, namespace, name, event_type, conditions, channel_ids, deleted_at
- **NotificationEvent**: id, rule_id, event_type, payload, created_at
- **EventDeliveryStatus**: event_id, channel_id, state, next_attempt_at, failure_reason, provider_attempts
- States NotificationEvent: matched -> pending_delivery -> delivered | failed
- States EventDeliveryStatus: pending -> sending -> resending -> success | failed
- `NTF-R01` A notification rule selects one event type, type-specific conditions and one to five channels; rule and channel types are immutable.
- `NTF-R02` The only channel type is webhook; a channel owns its URL, custom headers, signing secret, disabled state and provider data.
- `NTF-R03` Channels and rules are namespaced and soft-deleted; a channel cannot be deleted while a rule still references it.
- `NTF-R04` A matched source event creates a notification event per rule and trigger containing a payload snapshot and one delivery status per assigned channel.
- `NTF-R05` Delivery states are PENDING, SENDING, RESENDING, SUCCESS and FAILED.
- `NTF-R06` Disabling a channel stops delivery but keeps its rule assignment, and rule reads still include disabled channels.
- `NTF-R07` Balance-threshold rules select ordinary balance recalculations while reset rules independently select usage-period reset operations.
- `NTF-R08` Notification events have no update or delete lifecycle; payload compatibility and retention matter for historical data.
- `NTF-R09` Channel event type filters are refreshed in the same transaction as rule assignment changes.

**Stories:**
- `NTF-UC01` [P1] Billing admin wires a webhook channel to a balance threshold rule (NTF-R01, NTF-R02, NTF-R03)
  - Given a webhook channel, when the admin creates a rule selecting the entitlement value event and the channel, then matching events produce deliveries to that channel
  - Given a rule still references a channel, when the admin deletes the channel, then deletion is rejected
- `NTF-UC02` [P1] System delivers a notification event to its channels (NTF-R04, NTF-R05)
  - Given a matched source event, when the notification event is created, then each assigned channel gets a delivery status starting at PENDING
  - Given a failed delivery, when retries run, then the status cycles through RESENDING until SUCCESS or FAILED
- `NTF-UC03` [P2] Billing admin disables a noisy channel without removing assignments (NTF-R06, NTF-R09)
  - Given a channel assigned to rules, when the admin disables it, then deliveries stop but the rule still lists the channel
  - Given the last rule referencing a channel is removed, when assignments refresh, then the channel filter becomes empty and the channel stays enabled
- `NTF-UC04` [P3] Balance worker selects which recalculations emit events (NTF-R07, NTF-R08)
  - Given an active balance-threshold rule, when usage changes, then an ordinary recalculation emits a value event for that rule
  - Given only a reset rule, when a reset runs, then the reset operation is selected without needing a threshold rule

## Non-functional
- `NF01` Credit and metered entitlement calculations use one-minute temporal resolution inherited from minute-windowed metering.
- `NF02` Every resource is namespaced; queries and writes are filtered by namespace and soft-deleted resources keep their history.
- `NF03` Event ingestion is at-least-once: offsets are stored only after successful persistence, so reprocessing is possible.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openmeterio/openmeter at commit 159c48007a33ed0b444a5f6d8879f0ce92cf371c (branch main); behavior is extracted from code and package READMEs.
- `A02` Coverage is partial; payment collection providers, ledger accounting and the optional collector are out of scope.
- `A03` Public API enum spellings come from generated models and may differ from internal domain type names.

## Constraints
- **team**: openmeter.io open-source community contributors
- **deadline**: na: ongoing open-source project released on maintainer schedule
- **budget_monthly**: na: community-maintained open source without commercial hosting budget
- **infra_allowed**: ['postgresql', 'clickhouse', 'kafka', 'cloudevents', 'go runtime', 'docker']
- **infra_forbidden**: ['kubernetes', 'service mesh']

## Technical plan
- **api**: Go (chi router) OpenAPI-generated HTTP API for meters, catalog, subscriptions, billing, entitlements
- **events**: CloudEvents over Kafka topics per namespace (sarama/confluent-kafka-go, watermill)
- **analytics**: ClickHouse columnar store for aggregated usage windows
- **transactional**: PostgreSQL via ent ORM with Atlas migrations
- **workers**: Go background workers (billing, advance, notification delivery) scheduled with gocron
- **notifications**: signed webhook delivery to customer endpoints
- `D01` Usage events flow through Kafka topics between ingest and sink/aggregator
  - because: constraints.infra_allowed lists kafka and cloudevents; durable streaming decouples ingestion from aggregation per MET-R07 and MET-R10
  - rejected: synchronous in-request aggregation of usage
  - accepted_loss: Kafka becomes an operational dependency of the pipeline
  - revisit_when: event volume no longer justifies running a broker
- `D02` Aggregated usage windows stored in ClickHouse
  - because: time-series aggregation at meter scale needs columnar storage; constraints.infra_allowed lists clickhouse
  - rejected: PostgreSQL-only aggregation of usage data
  - accepted_loss: a second datastore to operate and keep consistent
  - revisit_when: ClickHouse operational cost outweighs its query performance
- `D03` Transactional catalog, subscription, entitlement and invoice state in Postgres via ent ORM with Atlas migrations
  - because: billing state requires ACID guarantees; constraints.infra_allowed lists postgresql
  - rejected: document or key-value stores for billing state
  - accepted_loss: schema migrations depend on the Atlas toolchain
  - revisit_when: sharding needs exceed a single Postgres deployment
- `D04` All usage events normalized to CloudEvents JSON and batch formats
  - because: MET-R05 defines cloudevents content types as the ingest contract and MET-R09 validates them in the sink
  - rejected: a proprietary event envelope
  - accepted_loss: CloudEvents validation and normalization overhead per event
  - revisit_when: a new event format standard supersedes CloudEvents
- `D05` Notifications delivered to customer webhook channels with signed payloads
  - because: downstream systems need entitlement and balance events; NTF-R02 defines webhook-only channels
  - rejected: email or polling as the primary notification mechanism
  - accepted_loss: customers must operate reachable webhook endpoints
  - revisit_when: a pull-based notification API is demanded

## Data model
- **Meter**: id, key, slug, name, event_type, event_from, aggregation, value_property, group_by
- **UsageEvent**: id, source, subject, type, time, data, namespace, ingested_at, stored_at
- **MeterQueryRow**: window_start, window_end, subject, group_values, value
- **Feature**: id, key, name, meter_id
  - meter_id -> Meter (many-to-one)
- **Plan**: key, version, name, phases, effective_from, effective_to, settlement_mode, deleted_at
  - phases -> Phase (one-to-many)
- **Phase**: key, name, duration, rate_cards
  - rate_cards -> RateCard (one-to-many)
- **RateCard**: key, type, feature_reference, price, billing_cadence, entitlement_template
  - feature_reference -> Feature (many-to-one)
  - price -> Price (one-to-one)
- **Price**: type, amount, currency, payment_term, tiers
- **Addon**: key, plan_key, effective_from, effective_to
  - plan_key -> Plan (many-to-one)
- **Subscription**: id, customer_id, plan_key, plan_version, status, billing_anchor, settlement_mode, starting_phase, deleted_at
  - plan_key -> Plan (many-to-one)
- **SubscriptionAddon**: id, subscription_id, addon_key, quantity
  - subscription_id -> Subscription (many-to-one)
  - addon_key -> Addon (many-to-one)
- **SubscriptionSyncState**: subscription_id, revision
  - subscription_id -> Subscription (one-to-one)
- **Entitlement**: id, customer_id, feature_id, type, start, end, measurement_start, deleted_at, subscription_id
  - feature_id -> Feature (many-to-one)
  - subscription_id -> Subscription (many-to-one)
- **CreditGrant**: id, entitlement_id, amount, priority, effective_from, effective_to, recurrence, rollover_min, rollover_max
  - entitlement_id -> Entitlement (many-to-one)
- **Balance**: entitlement_id, at_time, remaining_grants, overage
  - entitlement_id -> Entitlement (one-to-one)
- **UsagePeriod**: entitlement_id, start, end, anchor
  - entitlement_id -> Entitlement (many-to-one)
- **Invoice**: id, customer_id, status, currency, invoice_at, period, totals
- **InvoiceLine**: id, invoice_id, type, name, amount, currency, service_period, tax_code, subscription_id
  - invoice_id -> Invoice (many-to-one)
  - subscription_id -> Subscription (many-to-one)
- **Charge**: id, subscription_id, rate_card_key, status
  - subscription_id -> Subscription (many-to-one)
- **GatheringInvoice**: id, customer_id, lines, pending_lines
- **NotificationChannel**: id, namespace, name, type, url, custom_headers, signing_secret, disabled, deleted_at
- **NotificationRule**: id, namespace, name, event_type, conditions, channel_ids, deleted_at
  - channel_ids -> NotificationChannel (many-to-many)
- **NotificationEvent**: id, rule_id, event_type, payload, created_at
  - rule_id -> NotificationRule (many-to-one)
- **EventDeliveryStatus**: event_id, channel_id, state, next_attempt_at, failure_reason, provider_attempts
  - event_id -> NotificationEvent (many-to-one)
  - channel_id -> NotificationChannel (many-to-one)

## Contracts
- Contract `event_ingest` [http] usage event producers (API clients) -> metering (MET-R05, MET-R06, MET-R08)
- Contract `kafka_event_stream` [queue] metering -> metering -> ClickHouse usage store (MET-R07, MET-R09, MET-R10)
  - idempotency: namespace plus event id plus source dedupe identity per MET-R08; sink dedupe optional
  - on_failure: the sink persists validated events to ClickHouse before storing Kafka offsets, giving at-least-once processing per MET-R10
- Contract `billing_pipeline` [job] billing -> subscriptions -> catalog -> entitlements -> metering (BIL-R02, BIL-R04, BIL-R07, SUB-R11)
  - idempotency: invoice workflow states and sync revisions make reruns converge instead of duplicating charges
  - on_failure: failed substates (invalid, sync_failed, charge booking failures) are retryable via workflow triggers per BIL-R02 and BIL-R04
- Contract `subscription_materialization` [job] subscriptions -> catalog -> entitlements -> billing (SUB-R10, SUB-R11, ENT-R13)
  - idempotency: SubscriptionSyncState records the last synced revision so each revision materializes once
  - on_failure: failed syncs stay pending in SubscriptionSyncState and are retried by the billing worker per SUB-R11
- Contract `entitlement_value_events` [event] entitlements -> notifications (ENT-R12, NTF-R04, NTF-R07)
  - idempotency: consumers must process value events idempotently per ENT-R12
  - on_failure: event consumers retry; missed threshold events are recoverable from balance recalculation per NTF-R07
- Contract `notification_delivery` [event] notifications -> customer webhook endpoints (NTF-R02, NTF-R04, NTF-R05)
  - idempotency: one delivery status per event per channel prevents duplicate sends per NTF-R04
  - on_failure: FAILED deliveries get next_attempt_at reschedules and track provider_attempts per NTF-R05
- Contract `payment_collection` [http] billing -> Stripe (BIL-R05, BIL-R08)

---
Gate status: OK
