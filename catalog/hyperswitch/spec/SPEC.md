# Spec (generated; do not edit)

**Payment orchestration platform where merchants route payments across connectors, manage the payment lifecycle, handle refunds, disputes and payouts, and receive normalized webhook events.**  (size L)

**Users:** merchant: Merchant account holder authenticated by API key who creates payments, refunds, disputes evidence and routing configurations; platform: Platform operator who provisions merchant accounts and manages connector accounts on behalf of merchants; customer: End payer interacting through client sessions, payment methods and 3DS actions; connector: External payment processor that receives routed operations and delivers signed webhook notifications

**Scope:** payment intent and payment attempt lifecycle including confirm, capture, cancel and void operations; automatic and manual payment retries across routed connectors; refund creation, validation, status tracking and surcharge refunds; dispute ingestion from connector webhooks, evidence submission and dispute status lifecycle; payout creation, confirmation and status lifecycle for merchant payouts; payment routing through static rules, dynamic algorithms, volume splits and connector fallback; incoming connector webhook verification and normalization plus outgoing merchant webhook delivery with retries

**Out of scope:** individual connector implementations and their provider-specific request/response transformations; vault/tokenization internals, network token provisioning and card scheme details; revenue recovery campaigns, subscriptions billing cycles and offer engines; 3DS decision rule engine internals and authentication flow orchestration; reconciliation reporting, analytics dashboards and tax calculation engines; deployment topology, Kafka/drainer infrastructure tuning and database schema management

## payments (PAY) - Payment intent and attempt lifecycle covering creation, confirmation, authorization, capture, cancellation, retries and status derivation.
- **PaymentIntent**: id, merchant_id, amount, currency, amount_captured, amount_authorized, status, capture_method, confirm, client_secret, merchant_order_id, description, metadata
- **PaymentAttempt**: id, payment_id, merchant_connector_id, status, amount, currency, connector, error_code, retry_type, created_at, updated_at
- States PaymentIntent: requires_payment_method -> requires_confirmation -> requires_capture | processing | succeeded | failed | cancelled | expired | requires_customer_action | requires_merchant_action | review | conflicted | partially_captured
- States PaymentAttempt: started -> authorized -> charged | pending -> succeeded | failed | cancelled
- `PAY-R01` A payment intent requires an amount in minor units and a currency; amounts are stored as integers and interpreted per currency precision.
- `PAY-R02` Payment status derivation prefers payment-method-required states, then confirmation, processing, capture-required, customer or merchant action, succeeded, failed and cancelled based on attempt outcomes.
- `PAY-R03` Confirming an intent with stored payment method data or new payment method data routes a payment attempt to a connector selected by routing.
- `PAY-R04` Authorization-only payments wait in requires-capture until capture; capture requests may specify amount-to-capture for partial captures and cannot exceed the remaining authorized amount.
- `PAY-R05` Cancellation is allowed from non-terminal statuses except processing; cancel post-capture reverses a captured payment through a dedicated operation.
- `PAY-R06` Failed intents are eligible for manual retry which creates a new payment attempt; succeeded, cancelled and expired intents cannot be retried.
- `PAY-R07` Automatic retries are driven by a retry feature that creates new attempts across eligible connectors until attempts are exhausted or the merchant maximum auto-retry count is reached.
- `PAY-R08` Each payment attempt records connector, status, error code, amounts and timestamps; attempt status terminals include charged, failure, expired, voided and auto-refunded.
- `PAY-R09` Payment status changes emit outgoing webhook events such as payment-succeeded, payment-failed, payment-processing, payment-cancelled and payment-authorized to subscribed merchants.
- `PAY-R10` Discrepancies between requested and connector-confirmed amount or currency mark the intent conflicted rather than silently succeeding.

**Stories:**
- `PAY-UC01` [P1] Merchant creates and confirms a payment that succeeds (PAY-R01, PAY-R02, PAY-R03, PAY-R08)
  - Given a valid amount and currency, when a payment is created and confirmed, then an attempt is routed and the intent reaches succeeded on charge
  - Given insufficient payment method data, when confirming, then the intent stays requires-payment-method
- `PAY-UC02` [P1] Merchant authorizes then captures a payment (PAY-R04, PAY-R05)
  - Given an authorized intent, when capture is requested within the authorized amount, then amount-captured increases and status updates
  - Given a captured intent, when cancel post-capture is requested, then a reversal flow is triggered
- `PAY-UC03` [P2] Failed payment is retried automatically and manually (PAY-R06, PAY-R07)
  - Given a failed intent, when manual retry is requested, then a new attempt is created
  - Given auto-retry enabled, when an attempt fails, then a new attempt is routed to the next eligible connector
- `PAY-UC04` [P3] Amount mismatch is flagged (PAY-R10)
  - Given connector confirms a different amount than requested, when the response is processed, then the intent becomes conflicted

## refunds (REF) - Refund lifecycle validating cumulative amounts against captured totals and tracking connector refund outcomes.
- **Refund**: id, payment_id, attempt_id, merchant_id, amount, currency, refund_amount, refund_surcharge_amount, net_refund_amount, status, reason, connector_refund_id, metadata
- **RefundAttempt**: id, refund_id, status, error_code
- States Refund: pending -> success | failure | transaction_failure | manual_review
- `REF-R01` A refund requires a payment id and amount; refunds can only be created against payments that reached a successful captured state.
- `REF-R02` Cumulative refund amounts including surcharge never exceed the payment amount captured minus previously refunded amounts.
- `REF-R03` The number of refund attempts per payment is bounded by a configurable maximum; exceeding it is rejected.
- `REF-R04` Refund status starts pending and resolves to success, failure, transaction-failure or manual-review based on connector response.
- `REF-R05` Surcharge refunds validate the requested order amount against the original order and track a separate surcharge amount added to the net refund.
- `REF-R06` Refund integrity checks compare the connector refund id and amounts; mismatches surface as integrity errors rather than silent acceptance.
- `REF-R07` Successful refunds emit a refund-succeeded webhook event and failed or review refunds emit refund-failed or refund-review events.
- `REF-R08` Refunds are scoped to the owning merchant; retrieving or listing another merchant's refunds is denied.

**Stories:**
- `REF-UC01` [P1] Merchant refunds a captured payment (REF-R01, REF-R02, REF-R04)
  - Given a succeeded payment, when a refund within the captured amount is created, then a refund attempt is routed and status becomes success
  - Given refunds already totaling the captured amount, when another refund is requested, then it is rejected
- `REF-UC02` [P2] Partial and surcharge refunds (REF-R02, REF-R05)
  - Given a partially refunded payment, when a refund for the remainder is requested, then it succeeds within remaining refundable amount
  - Given a surcharge refund, when created, then net refund amount includes the surcharge component
- `REF-UC03` [P3] Failed refund enters review or failure (REF-R04, REF-R06, REF-R07)
  - Given a connector refund failure, when processed, then refund status becomes failure and a refund-failed event is emitted

## disputes (DSP) - Dispute ingestion from connector webhooks, evidence submission by merchants and dispute status lifecycle.
- **Dispute**: id, payment_id, merchant_id, amount, currency, status, dispute_stage, reason, connector_dispute_id, evidence, deadline, submitted_at
- States Dispute: dispute_opened -> dispute_expired | dispute_accepted | dispute_cancelled | dispute_challenged -> dispute_won | dispute_lost
- `DSP-R01` Disputes are created or updated from verified connector webhook events keyed by the connector dispute id.
- `DSP-R02` Dispute status starts dispute-opened and can expire, be accepted, cancelled or challenged; a challenged dispute resolves to won or lost.
- `DSP-R03` Disputes progress through stages pre-dispute, dispute, pre-arbitration, arbitration and dispute-reversal.
- `DSP-R04` Merchants can submit dispute evidence and accept a dispute; evidence is attached to the dispute record.
- `DSP-R05` Dispute amounts and currency are normalized from the connector payload into minor units.
- `DSP-R06` Dispute webhook events emitted to merchants mirror the dispute lifecycle, including dispute-opened, dispute-won and dispute-lost.
- `DSP-R07` Disputes are scoped to the owning merchant account.

**Stories:**
- `DSP-UC01` [P1] Connector dispute notification creates a dispute (DSP-R01, DSP-R02, DSP-R05)
  - Given a verified dispute webhook, when processed, then a dispute is created in dispute-opened status with normalized amounts
  - Given an existing dispute, when a new webhook arrives for the same connector dispute id, then it is updated not duplicated
- `DSP-UC02` [P1] Merchant submits evidence and the dispute resolves (DSP-R04, DSP-R02, DSP-R06)
  - Given an open dispute, when the merchant submits evidence, then it is stored on the dispute
  - Given a challenged dispute, when the scheme rules against the merchant, then status becomes dispute-lost
- `DSP-UC03` [P3] Dispute expires or is accepted (DSP-R02, DSP-R03)
  - Given a dispute past its deadline without challenge, when updated, then it becomes dispute-expired

## payouts (POU) - Merchant payout lifecycle from creation through confirmation to terminal processor outcomes.
- **Payout**: id, merchant_id, amount, currency, payout_type, status, payout_link, destination, failure_reason, metadata
- **PayoutAttempt**: id, payout_id, connector, status, error_code
- States Payout: requires_creation -> requires_confirmation -> requires_payout_method_data -> requires_vendor_account_creation -> initiated -> processing -> success | failed | cancelled | expired | reversed | requires_review | ineligible | not_permitted
- `POU-R01` A payout requires amount, currency and payout type; payout type is mandatory and must be set before confirmation.
- `POU-R02` Payouts progress through requires-creation, requires-confirmation, requires-payout-method-data, vendor-account creation, initiated and processing before reaching a terminal status.
- `POU-R03` Terminal payout statuses are success, failed, cancelled, expired, reversed and not-permitted; ineligible is deliberately non-terminal and emits no webhook.
- `POU-R04` Payout failure statuses include failed, cancelled, expired, ineligible and not-permitted; not-permitted is a conclusive refusal such as payee verification failure.
- `POU-R05` Payout status changes emit outgoing webhook events payout-success, payout-failed, payout-initiated, payout-processing, payout-cancelled, payout-expired, payout-reversed, payout-not-permitted and payout-review-required.
- `POU-R06` Payouts are scoped to the owning merchant account.
- `POU-R07` Payout attempts record connector routing and processor outcomes similar to payment attempts.

**Stories:**
- `POU-UC01` [P1] Merchant creates and confirms a payout (POU-R01, POU-R02, POU-R03)
  - Given valid payout details, when created and confirmed, then the payout is initiated to the connector and reaches success or a terminal failure
  - Given a payout without payout type, when confirmation is attempted, then it is rejected
- `POU-UC02` [P2] Payout fails at the processor (POU-R04, POU-R05)
  - Given an initiated payout, when the processor refuses it, then status becomes not-permitted or failed and payout-failed is emitted
- `POU-UC03` [P3] Payout requires manual review (POU-R02, POU-R05)
  - Given a payout flagged for review, when status updates, then requires-review is set and payout-review-required is emitted

## routing (RTE) - Connector selection for payments through static rule programs, dynamic algorithms, volume splits and ordered fallbacks.
- **RoutingAlgorithm**: id, profile_id, name, kind, algorithm, is_active, version
- **ConnectorChoice**: connector, merchant_connector_id, weight, priority
- `RTE-R01` Each profile can have routing algorithms of kinds static rules, straight-through, dynamic success-based, elimination-based, contract-based or volume split.
- `RTE-R02` Static routing evaluates a rule program over payment attributes such as currency, amount, payment method and card details to produce an ordered list of routable connectors.
- `RTE-R03` Straight-through routing selects exactly one predetermined connector for the profile.
- `RTE-R04` Volume split distributes traffic across connectors proportionally to configured weights.
- `RTE-R05` Dynamic routing orders connectors by predicted success metrics such as success rate and latency; elimination removes connectors below thresholds.
- `RTE-R06` When routing yields no eligible connector, payment creation fails rather than falling back to an arbitrary connector.
- `RTE-R07` Only one routing algorithm version is active per profile at a time; activating a new version replaces the previous one.
- `RTE-R08` Routing decisions respect connector eligibility for the payment method, currency and amount filters.

**Stories:**
- `RTE-UC01` [P1] Payment is routed to an eligible connector (RTE-R02, RTE-R06, RTE-R08)
  - Given a static rule matching the payment attributes, when a payment is created, then the chosen connector receives the attempt
  - Given no connector matches the filters, when payment is created, then it fails with a routing error
- `RTE-UC02` [P2] Merchant activates a new routing version (RTE-R01, RTE-R07)
  - Given multiple algorithm versions, when one is activated, then it becomes the single active version for the profile
- `RTE-UC03` [P3] Volume split distributes payments (RTE-R04)
  - Given two connectors with weights, when payments are created, then distribution approximates the configured weights

## webhooks (WHK) - Bidirectional webhook handling: verified inbound connector notifications and signed outbound merchant event deliveries with retries.
- **IncomingWebhookEvent**: id, merchant_id, connector, event_type, payload, received_at
- **OutgoingWebhookEndpoint**: id, merchant_id, url, description, enabled, event_types
- **WebhookEvent**: id, merchant_id, event_type, primary_object_id, content, delivery_attempt, status
- `WHK-R01` Incoming connector webhooks are authenticated per connector through signature verification, source IP allowlists and optional mTLS before processing.
- `WHK-R02` Unverified incoming webhooks are rate limited before authentication completes.
- `WHK-R03` Verified incoming webhooks are normalized into domain updates for payments, refunds, disputes and payouts; unknown or malformed events are logged without corrupting state.
- `WHK-R04` Outgoing webhook endpoints belong to a merchant, declare a URL and subscribe to a set of event types.
- `WHK-R05` Domain state changes emit typed events such as payment-succeeded, refund-failed, dispute-opened and payout-success mapped from internal status transitions.
- `WHK-R06` Outgoing deliveries are signed requests to the endpoint URL; delivery attempts are tracked per event with an attempt counter.
- `WHK-R07` Failed outgoing deliveries are retried on a configurable schedule defaulting to first retry after 60 seconds then 5 retries at 300 second intervals; non-retryable errors stop the schedule.
- `WHK-R08` Merchants can list delivery attempts for an event and manually retry a failed delivery attempt.
- `WHK-R09` Duplicate outgoing deliveries are prevented through idempotent event ids derived from the primary object, event type and delivery attempt.

**Stories:**
- `WHK-UC01` [P1] Connector webhook updates payment status (WHK-R01, WHK-R02, WHK-R03)
  - Given a signed connector webhook, when received, then the matching payment attempt is updated and an outgoing event is queued
  - Given an invalid signature, when received, then the webhook is rejected
- `WHK-UC02` [P1] Merchant receives and retries outgoing webhooks (WHK-R04, WHK-R06, WHK-R07, WHK-R08)
  - Given a subscribed endpoint, when a payment succeeds, then a signed webhook event is delivered
  - Given a failed delivery, when retries are scheduled, then attempts continue per the retry schedule until success or exhaustion
- `WHK-UC03` [P3] Merchant manually retries a delivery (WHK-R08, WHK-R09)
  - Given a failed delivery attempt, when manually retried, then a new attempt is recorded for the same event

## Non-functional
- `NF01` Monetary amounts are integer minor units; currency determines the number of fractional digits.
- `NF02` Every resource is scoped to a merchant account, and cross-merchant access is denied even when identifiers are known.
- `NF03` Payment and refund amount integrity is enforced so cumulative refunds never exceed the captured amount.
- `NF04` Outgoing webhook retries use a configurable schedule whose default starts after 60 seconds then retries 5 times at 300 second intervals.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream juspay/hyperswitch at commit 5ad99ffa351aef7737fbc51d1cd8dbaa8c001d1a on main, tag 2026.12.09.0.
- `A02` Coverage is partial and focuses on the payment, refund, dispute, payout, routing and webhook core; connector-specific behavior and v2-only subsystems are excluded.
- `A03` Both the v1 and v2 payment flows share the same business rules described here; connector-level differences are out of scope.

## Constraints
- **team**: na: catalog spec; upstream maintained by Juspay with a dedicated payments platform team
- **deadline**: na: catalog spec extracted from upstream, not a delivery project
- **budget_monthly**: na: open-source self-hosted; only infrastructure costs apply
- **infra_allowed**: ['docker-compose self-hosted stack (router, producer, consumer, PostgreSQL, Redis, Kafka broker)', 'external HTTPS payment connector endpoints']
- **infra_forbidden**: ['serverless-only deployment (long-running Rust services plus Kafka and PostgreSQL are required)']

## Technical plan
- **backend**: Rust workspace split into services: router (HTTP API), producer, consumer, scheduler, drainer and shared crates (hyperswitch_domain_models, common_utils)
- **database**: PostgreSQL via diesel models for all domain state
- **queue**: Kafka for internal event streaming between services; Redis for caches and locks
- **connectors**: per-provider connector implementations behind a common connector framework, invoked over HTTPS
- **rules_engine**: euclid WASM-based rule program evaluating static and dynamic routing decisions
- **delivery**: signed outgoing webhook deliveries retried by the drainer service
- `D01` Split the platform into router, producer, consumer and drainer Rust services sharing domain-model crates
  - because: Payment traffic needs an async event pipeline decoupled from the synchronous API; upstream ships exactly this split in docker-compose
  - rejected: single monolith serving API and async workers
  - accepted_loss: more moving parts and deployment orchestration for self-hosters
  - revisit_when: constraints allow a single-binary deployment without losing throughput isolation
- `D02` Use a Kafka broker for internal event streaming between services
  - because: high event volume, replay and multiple consumers are required; upstream docker-compose bundles Kafka, which constraints.infra_allowed covers for self-hosted deployments
  - rejected: Redis-only queues or in-process channels
  - accepted_loss: extra broker to operate in self-hosted installs
  - revisit_when: constraints change to disallow running a Kafka broker
- `D03` Isolate each payment processor behind a connector framework with normalized request/response types
  - because: dozens of providers with divergent APIs must not leak into core payment logic; connector crates live in hyperswitch_connectors
  - rejected: provider-specific code paths inside the router
  - accepted_loss: connector maintenance burden per provider
  - revisit_when: a provider family converges on a shared API (e.g. all card-network compliant)
- `D04` Evaluate routing rules as euclid WASM programs instead of hardcoded matchers
  - because: static rules, volume splits and dynamic algorithms share one sandboxed execution model (RTE-R01, RTE-R02)
  - rejected: per-algorithm imperative matcher code
  - accepted_loss: WASM toolchain complexity for rule authors
  - revisit_when: rule expressions become simple enough for a DSL interpreter
- `D05` Deliver merchant webhooks through a dedicated drainer with signed payloads, attempt tracking and scheduled retries
  - because: at-least-once delivery with idempotent event ids is required by WHK-R05 to WHK-R09
  - rejected: synchronous webhook calls inside the request path
  - accepted_loss: duplicate deliveries possible; consumers must dedupe by event id
  - revisit_when: consumers adopt webhook signature verification plus event-id dedupe universally

## Data model
- **PaymentIntent**: id, merchant_id, amount, currency, amount_captured, amount_authorized, status, capture_method, confirm, client_secret, merchant_order_id, description, metadata
- **PaymentAttempt**: id, payment_id, merchant_connector_id, status, amount, currency, connector, error_code, retry_type, created_at, updated_at
  - payment_id -> PaymentIntent (many-to-one)
- **Refund**: id, payment_id, attempt_id, merchant_id, amount, currency, refund_amount, refund_surcharge_amount, net_refund_amount, status, reason, connector_refund_id, metadata
  - payment_id -> PaymentIntent (many-to-one)
  - attempt_id -> PaymentAttempt (many-to-one)
- **RefundAttempt**: id, refund_id, status, error_code
  - refund_id -> Refund (many-to-one)
- **Dispute**: id, payment_id, merchant_id, amount, currency, status, dispute_stage, reason, connector_dispute_id, evidence, deadline, submitted_at
  - payment_id -> PaymentIntent (many-to-one)
- **Payout**: id, merchant_id, amount, currency, payout_type, status, payout_link, destination, failure_reason, metadata
  - payout_id -> PayoutAttempt (one-to-many)
- **PayoutAttempt**: id, payout_id, connector, status, error_code
  - payout_id -> Payout (many-to-one)
- **RoutingAlgorithm**: id, profile_id, name, kind, algorithm, is_active, version
- **ConnectorChoice**: connector, merchant_connector_id, weight, priority
- **IncomingWebhookEvent**: id, merchant_id, connector, event_type, payload, received_at
- **OutgoingWebhookEndpoint**: id, merchant_id, url, description, enabled, event_types
- **WebhookEvent**: id, merchant_id, event_type, primary_object_id, content, delivery_attempt, status

## Contracts
- Contract `connector_operations` [http] payments -> payment_connectors (PAY-R03, PAY-R04, PAY-R08)
  - idempotency: connector calls carry idempotency semantics per payment attempt
- Contract `connector_incoming_webhooks` [http] payment_connectors -> webhooks -> payments -> refunds -> disputes -> payouts (WHK-R01, WHK-R03, DSP-R01)
  - idempotency: events keyed by connector dispute/payment ids make replays safe
- Contract `merchant_outgoing_webhooks` [http] webhooks -> merchant_endpoints (WHK-R05, WHK-R06, WHK-R07, WHK-R09)
  - idempotency: event ids derived from primary object, event type and content prevent duplicate deliveries (WHK-R09)
- Contract `automatic_payment_retries` [job] payments -> payments (PAY-R06, PAY-R07, RTE-R06)
  - idempotency: each retry creates a new PaymentAttempt row; attempt ids are unique
  - on_failure: failed attempts re-enter the retry feature until the attempt limit is exhausted (PAY-R07)
- Contract `routing_decision` [http] routing -> payments (RTE-R02, RTE-R04, RTE-R05, RTE-R08)
  - idempotency: deterministic rule evaluation over the same payment attributes

---
Gate status: OK
