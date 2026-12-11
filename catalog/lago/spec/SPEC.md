# Spec (generated; do not edit)

**Usage-based billing platform where organizations meter customer events, price them through plans and subscriptions, issue invoices and spend prepaid wallet credits.**  (size M)

**Users:** admin: Organization staff member who configures metrics, plans, subscriptions, invoices and wallets; finance_operator: Organization staff member who reviews invoices, retries payments and manages credit adjustments; api_client: External integration authenticated as an organization that ingests usage events and manages billing resources; customer: End customer whose subscriptions, invoices and wallet balances are managed by an organization

**Scope:** billable metric definition and usage event ingestion; plan and charge pricing constraints for usage-based billing; subscription creation, activation, upgrade, downgrade and termination; invoice composition, numbering, finalization, payment, voiding and wallet credit application; prepaid wallet creation, top-ups, balance consumption, restrictions and automatic threshold refills

**Out of scope:** user authentication, membership management and organization onboarding; payment provider implementation details and provider webhook signature verification; product catalog contracts and v2 contract billing engine; coupons, credit notes, tax providers and accounting integrations beyond their direct invoice effects; dashboard screens, PDF layout and customer-facing portal behavior; dunning campaigns, quotes, payment requests and ecommerce checkout

## metering (MET) - Definition of billable metrics and ingestion, validation, deduplication and routing of usage events.
- **BillableMetric**: id, organization_id, name, code, description, aggregation_type, field_name, recurring, rounding_function, rounding_precision, weighted_interval, expression, deleted_at
- **UsageEvent**: id, organization_id, transaction_id, code, external_subscription_id, properties, metadata, timestamp, precise_total_amount_cents, deleted_at
- **EnrichedEvent**: id, event_id, organization_id, subscription_id, billable_metric_id, charge_id, charge_filter_id, timestamp, properties
- States UsageEvent: received -> validated -> persisted -> enriched -> billed | rejected | error_webhooked
- States BillableMetric: active -> attached_to_plan -> soft_deleted
- `MET-R01` A billable metric code is required and unique per organization among metrics whose deleted_at is empty.
- `MET-R02` Supported aggregation types are exactly count, sum, max, unique_count, weighted_sum, latest and legacy custom.
- `MET-R03` Count aggregation stores no field_name; every non-count and non-custom aggregation requires field_name.
- `MET-R04` A recurring billable metric is incompatible with count, max and latest aggregation types.
- `MET-R05` Once a metric is attached to a plan, only name, description and filters remain editable; changing code, aggregation, field, recurrence, rounding or expression is locked or rejected.
- `MET-R06` transaction_id is required for an event and is unique per organization and external_subscription_id; duplicates fail with value_already_exist.
- `MET-R07` A batch event ingest rejects an empty events list and rejects more than 100 events by default, with the limit configurable by LAGO_EVENTS_BATCH_MAX_LENGTH.
- `MET-R08` Event timestamps are finite numbers of seconds, must be at least 1970-01-01T00:00:00Z and before 2300-01-01T00:00:00Z, and optional LAGO_EVENTS_MAX_PAST_DAYS and LAGO_EVENTS_MAX_FUTURE_HOURS windows further restrict them.
- `MET-R09` For sum, max and latest metrics, the configured field_name in event properties must parse as a number or ingestion returns value_is_not_valid_number.
- `MET-R10` An event is matched to subscriptions of the same external id only when started_at truncated to milliseconds is at or before the event timestamp and terminated_at is empty or at or after it.
- `MET-R11` When a backdated recurring-metric event matches no subscription in its timestamp window, it falls back to the currently active subscription with the same external id.
- `MET-R12` If event properties target a wallet code that no active customer wallet has, ingestion emits an event.error webhook with target_wallet_code_not_found instead of rejecting the event.
- `MET-R13` A failed enqueue of post-processing hard-deletes the newly stored event so the client can retry the same transaction_id.

**Stories:**
- `MET-UC01` [P1] API client ingests a usage event for an active subscription (MET-R06, MET-R08, MET-R09, MET-R10)
  - Given an active subscription and a sum metric, when the client sends a unique transaction_id with a numeric metered property, then the event is accepted for billing
  - Given the same organization, subscription and transaction_id already exists, when the client retries ingestion, then the retry is rejected as a duplicate
  - Given a timestamp before 1970 or after the start of 2300, when the client sends the event, then validation rejects it as out of range
- `MET-UC02` [P1] Admin defines a billable metric used by plans (MET-R01, MET-R02, MET-R03, MET-R04)
  - Given a count metric, when the admin saves it, then no aggregation field is stored
  - Given a sum metric without field_name, when the admin saves it, then validation rejects the metric
  - Given a recurring count metric, when the admin saves it, then validation rejects the incompatible recurrence
- `MET-UC03` [P2] Admin corrects metric metadata after the metric is attached to a plan (MET-R05)
  - Given an attached metric, when the admin edits only its description, then the update succeeds
  - Given an attached metric, when a strict update changes its aggregation type, then validation rejects the locked field
- `MET-UC04` [P2] API client sends a batch of usage events atomically (MET-R06, MET-R07)
  - Given 101 events with the default configuration, when the client posts the batch, then the batch is rejected as too_many_events
  - Given a duplicate transaction_id inside a valid batch, when events are bulk inserted, then the duplicate is reported and the batch transaction rolls back
- `MET-UC05` [P2] Operations team diagnoses targeted wallet events (MET-R12)
  - Given an event targeted at a missing active wallet code, when post-processing runs, then an event.error webhook names target_wallet_code_not_found

## plans (PLN) - Plan billing cadence, subscription price, charge pricing models and lifecycle constraints.
- **Plan**: id, organization_id, parent_id, name, code, description, interval, amount_cents, amount_currency, pay_in_advance, trial_period, bill_charges_monthly, bill_fixed_charges_monthly, pending_deletion, deleted_at
- **Charge**: id, organization_id, plan_id, billable_metric_id, parent_id, code, charge_model, properties, pay_in_advance, invoiceable, prorated, min_amount_cents, regroup_paid_fees, accepts_target_wallet, deleted_at
- **MinimumCommitment**: id, organization_id, plan_id, amount_cents, invoice_display_name
- **UsageThreshold**: id, organization_id, plan_id, amount_cents, threshold_display_name, recurring
- States Plan: active -> pending_deletion -> soft_deleted
- States Charge: active -> soft_deleted
- `PLN-R01` Plan interval is one of weekly, monthly, yearly, quarterly or semiannual.
- `PLN-R02` A parent plan code is unique per organization among non-deleted parent plans.
- `PLN-R03` Plan name, code, interval, amount_cents, supported amount_currency and a boolean pay_in_advance flag are required.
- `PLN-R04` After a plan has subscriptions, only name, invoice display name, description and amount_cents remain editable; code, interval, currency, trial and billing flags are frozen.
- `PLN-R05` For upgrade and downgrade comparison, yearly amounts normalize monthly by 12, quarterly by 4, semiannual by 2 and weekly by 52.
- `PLN-R06` Charge models are exactly standard, graduated, package, percentage, volume, graduated_percentage, custom and dynamic.
- `PLN-R07` A parent charge code is unique within its plan among parent charges.
- `PLN-R08` A charge that is not pay_in_advance must be invoiceable.
- `PLN-R09` Pay-in-advance charges cannot use the volume model and require a metric aggregation of count, sum, unique_count or custom.
- `PLN-R10` regroup_paid_fees is valid only on a pay-in-advance, non-invoiceable charge.
- `PLN-R11` A positive minimum amount is incompatible with a pay-in-advance charge.
- `PLN-R12` Dynamic pricing requires a sum-aggregation metric, and the custom charge model requires a custom-aggregation metric.
- `PLN-R13` A prorated charge is rejected except for recurring metrics using standard, volume or graduated pricing in arrears, standard pricing in advance, with weighted-sum aggregation never proratable.
- `PLN-R14` Deleting a plan synchronously terminates its active subscriptions, cancels pending subscriptions, refreshes and finalizes related draft invoices, then soft-deletes the plan.
- `PLN-R15` The graduated_percentage charge model requires a premium license.

**Stories:**
- `PLN-UC01` [P1] Admin creates a usage-based plan with metered charges (PLN-R01, PLN-R02, PLN-R03, PLN-R06, PLN-R07)
  - Given a monthly plan with valid currency and a standard charge, when the admin saves it, then plan and charge are created atomically
  - Given another active parent plan uses the same code in the organization, when the admin saves, then validation rejects the duplicate code
- `PLN-UC02` [P1] Admin configures a charge compatible with advance billing (PLN-R08, PLN-R09, PLN-R10, PLN-R11)
  - Given a volume charge marked pay_in_advance, when the admin saves it, then validation rejects the combination
  - Given a pay-in-advance non-invoiceable charge, when regroup_paid_fees is invoice, then the configuration is accepted
  - Given a charge in arrears with invoiceable false, when the admin saves it, then validation rejects it
- `PLN-UC03` [P1] Admin updates a plan already used by subscriptions without breaking billing history (PLN-R04)
  - Given a plan attached to a subscription, when the admin changes its interval, then the stored interval remains unchanged
  - Given the same plan, when the admin changes only amount_cents, then the update is accepted
- `PLN-UC04` [P2] Admin deletes an obsolete plan safely (PLN-R14)
  - Given a plan with active and pending subscriptions and draft invoices, when it is deleted, then active subscriptions terminate, pending ones cancel, drafts finalize and the plan disappears from default listings
- `PLN-UC05` [P2] Admin chooses between upgrade and downgrade using comparable annualized prices (PLN-R05)
  - Given a monthly plan at 12000 cents and a yearly plan at 144000 cents, when subscriptions compare them, then their normalized yearly amounts are equal

## subscriptions (SUB) - Customer subscription lifecycle from creation through activation, plan rotation and termination.
- **Subscription**: id, organization_id, customer_id, plan_id, previous_subscription_id, external_id, name, status, billing_time, subscription_at, started_at, activated_at, terminated_at, canceled_at, ending_at, trial_ended_at, on_termination_credit_note, on_termination_invoice, consolidate_invoice
- **ActivationRule**: id, subscription_id, type, status, expires_at
- **LifetimeUsage**: id, subscription_id, organization_id, total_usage_amount_cents, invoiced_usage_amount_cents, recalculate_invoiced_usage
- States Subscription: pending -> active -> terminated | canceled | incomplete -> active | canceled
- `SUB-R01` Subscription status is one of pending, active, terminated, canceled or incomplete.
- `SUB-R02` external_id and billing_time are required, and billing_time is either calendar or anniversary.
- `SUB-R03` An organization cannot have two active or incomplete subscriptions with the same external_id.
- `SUB-R04` ending_at, when present, must be a valid date after today and after subscription_at.
- `SUB-R05` A subscription starting today is first pending and immediately activated; one starting in the future remains pending; a backdated one is directly marked active.
- `SUB-R06` A backdated subscription start is clamped to the latest termination time already invoiced for the same customer and external_id when that termination generated an invoice.
- `SUB-R07` Creating a subscription for a plan whose normalized yearly amount is greater than or equal to the current plan is an upgrade, while a lower amount is a downgrade.
- `SUB-R08` An upgrade creates a pending successor and activates it immediately, terminating the previous subscription in the same rotation.
- `SUB-R09` A downgrade creates a pending successor while the current subscription stays active until the next billing date.
- `SUB-R10` Terminating a pending subscription marks it canceled; terminating an already terminated subscription leaves it terminated without a duplicate lifecycle effect.
- `SUB-R11` Terminating an active non-upgrade subscription cancels its next pending subscription.
- `SUB-R12` Termination generates in-arrears billing by default and can skip it only with on_termination_invoice skip.
- `SUB-R13` A termination credit note for unconsumed prepaid subscription time is created only for pay-in-advance plans with on_termination_credit_note credit, refund or offset.
- `SUB-R14` Termination that needs an unconsumed-subscription credit note is forbidden while the last subscription invoice has pending taxes.
- `SUB-R15` During the plan trial, started_at plus trial_period days defines trial end and advance billing of the plan is skipped while still in trial.

**Stories:**
- `SUB-UC01` [P1] API client starts a customer subscription (SUB-R02, SUB-R03, SUB-R04, SUB-R05)
  - Given a customer and plan, when the client creates a subscription starting today, then it becomes active immediately
  - Given a future subscription_at, when the client creates it, then it remains pending until activation
  - Given another active subscription uses the external id, when creation is attempted, then validation reports value_already_exist
- `SUB-UC02` [P1] Customer upgrades to a more expensive plan immediately (SUB-R05, SUB-R07, SUB-R08)
  - Given an active monthly subscription and a higher yearly-normalized target plan, when the client changes plan, then a successor activates immediately and the old subscription terminates
- `SUB-UC03` [P1] Customer downgrades to a cheaper plan at period end (SUB-R07, SUB-R09)
  - Given an active subscription and a lower yearly-normalized target plan, when the client changes plan, then the successor is pending and the current subscription remains active
- `SUB-UC04` [P1] Finance operator terminates a subscription and bills the final period (SUB-R10, SUB-R11, SUB-R12, SUB-R13, SUB-R14)
  - Given an active subscription, when termination runs with default options, then it is terminated and final in-arrears billing is scheduled
  - Given a pending successor exists, when the active subscription terminates outside an upgrade, then the successor is canceled
  - Given a pay-in-advance plan whose last invoice has pending taxes, when termination would credit unconsumed time, then termination is rejected
- `SUB-UC05` [P2] API client backfills a subscription that started in the past (SUB-R05, SUB-R06)
  - Given a previous terminated subscription already invoiced through noon, when a backdated replacement starts before noon, then its billable started_at is clamped to noon
- `SUB-UC06` [P2] Customer evaluates a plan during a free trial (SUB-R15)
  - Given a plan with a positive trial period, when the subscription starts, then advance plan billing is skipped until the trial end

## invoices (INV) - Invoice composition, numbering, lifecycle, totals, payment attempts, overdue state and voiding.
- **Invoice**: id, organization_id, customer_id, billing_entity_id, invoice_type, status, payment_status, tax_status, number, sequential_id, billing_entity_sequential_id, issuing_date, payment_due_date, currency, fees_amount_cents, coupons_amount_cents, taxes_amount_cents, credit_notes_amount_cents, total_amount_cents, total_due_amount_cents, payment_attempts, payment_overdue, ready_for_payment_processing
- **Fee**: id, organization_id, invoice_id, subscription_id, charge_id, fee_type, payment_status, units, events_count, amount_cents, taxes_amount_cents, total_amount_cents, precise_amount_cents, pay_in_advance_event_transaction_id, properties
- **Payment**: id, organization_id, payable_type, payable_id, payment_provider_id, payment_method_id, amount_cents, amount_currency, status, payable_payment_status, provider_payment_id
- **InvoiceSubscription**: id, invoice_id, subscription_id, timestamp, invoicing_reason, recurring
- States Invoice: generating -> draft -> finalized -> voided | draft -> deleted | pending -> finalized | open -> finalized | closed
- States Payment: pending -> processing -> succeeded | failed | refunded
- `INV-R01` Invoice types are exactly subscription, add_on, credit, one_off, advance_charges, progressive_billing and contract.
- `INV-R02` The invoice state machine allows only draft to finalized, draft to deleted and finalized to voided transitions.
- `INV-R03` Before finalization the invoice number is the billing entity document prefix plus -DRAFT; finalization replaces it with a generated customer or billing-entity sequence.
- `INV-R04` Per-customer invoice numbers format the customer sequential id and invoice sequential id as three digits; per-entity numbers include year-month and a three-digit billing entity sequence.
- `INV-R05` Billing-entity sequential ids are generated under a transaction-scoped advisory lock with a 10 second timeout and skip ids already present on generated invoices.
- `INV-R06` fees_amount_cents is the sum of fee amount cents, subtotal excluding taxes is fees minus progressive billing credits and coupons, and total is subtotal including taxes minus credit notes.
- `INV-R07` Invoice total_amount_cents is validated as greater than or equal to zero.
- `INV-R08` A zero-fee invoice is finalized only when the customer setting is finalize or inherits a billing entity setting of finalize; otherwise it becomes closed.
- `INV-R09` A payment-gated subscription invoice stays open while its total is positive or its tax status is pending.
- `INV-R10` Refreshing a subscription draft destroys and recreates its fees and invoice subscriptions, resets taxes and totals, and only proceeds while the invoice is draft.
- `INV-R11` When total_amount_cents is not positive, payment processing marks invoice payment_status succeeded without calling a provider.
- `INV-R12` A real payment attempt increments payment_attempts and creates or reuses one pending payment for the invoice total due amount.
- `INV-R13` Payment retry is forbidden for draft, voided or payment-succeeded invoices and while the invoice is not ready for payment processing.
- `INV-R14` An invoice can be marked payment overdue only when finalized, not payment-succeeded, past its payment due date and without a lost dispute.
- `INV-R15` Voiding is limited to finalized invoices; without credit-note generation it recredits active wallets for outbound wallet transactions and cancels any pending or processing provider payment.

**Stories:**
- `INV-UC01` [P1] Billing engine creates and finalizes a subscription invoice (INV-R02, INV-R03, INV-R04, INV-R06, INV-R08, INV-R09)
  - Given a draft invoice with positive fees, when finalization runs, then its number changes from draft form to a sequential final number
  - Given a zero-fee invoice and customer setting finalize, when final status is chosen, then the invoice is finalized
  - Given a payment-gated positive invoice, when final status is chosen, then it remains open rather than finalized
- `INV-UC02` [P1] Finance operator retries collection for a finalized unpaid invoice (INV-R11, INV-R12, INV-R13)
  - Given a finalized invoice ready for processing with a positive total, when retry is requested, then payment_attempts increments and a provider payment is created
  - Given a draft invoice, when retry is requested, then it is rejected as invalid_status
  - Given a zero-total invoice, when payment processing runs, then payment_status becomes succeeded without a provider call
- `INV-UC03` [P1] Finance operator voids an incorrect finalized invoice (INV-R02, INV-R15)
  - Given a finalized invoice paid partly with wallet credits, when it is voided without generating a credit note, then outbound wallet transactions are recredited to active wallets
  - Given a draft invoice, when void is requested, then the state machine rejects the transition
- `INV-UC04` [P2] Finance operator marks a finalized invoice overdue (INV-R14)
  - Given a finalized unpaid invoice whose due date passed, when overdue marking runs, then payment_overdue becomes true and an invoice.payment_overdue webhook is emitted
  - Given the due date is in the future, when overdue marking runs, then it is rejected
- `INV-UC05` [P2] Billing operator refreshes a draft after plan usage changed (INV-R10)
  - Given a draft subscription invoice, when refresh runs, then old fee rows are replaced and totals are recalculated
  - Given a finalized invoice, when refresh is requested, then no recalculation occurs

## wallets (WAL) - Prepaid customer wallets, credit top-ups, restrictions, consumption ordering and automatic threshold refills.
- **Wallet**: id, organization_id, customer_id, name, code, status, currency, rate_amount, balance_cents, credits_balance, consumed_amount_cents, consumed_credits, ongoing_balance_cents, credits_ongoing_balance, expiration_at, priority, allowed_fee_types, traceable, invoice_requires_successful_payment, terminated_at
- **WalletTransaction**: id, wallet_id, organization_id, invoice_id, credit_note_id, status, transaction_type, transaction_status, source, amount, credit_amount, remaining_amount_cents, priority, metadata, settled_at, failed_at
- **RecurringTransactionRule**: id, wallet_id, trigger, interval, threshold_credits, paid_credits, granted_credits, status, invoice_requires_successful_payment
- **WalletTarget**: id, wallet_id, billable_metric_id, organization_id
- States Wallet: active -> terminated
- States WalletTransaction: pending -> settled | failed
- `WAL-R01` Wallet rate_amount must be greater than zero and currency must be a supported ISO currency.
- `WAL-R02` Wallet priority is an integer from 1 to 50, defaults to 50, and wallets apply in priority, expiration ascending with empty expiration last, then creation order.
- `WAL-R03` An active wallet code is unique per customer; when omitted it is generated from the parameterized wallet name or default, with an epoch suffix if already taken.
- `WAL-R04` Paid top-up minimum and maximum amounts must be positive when set, and maximum cannot be lower than minimum.
- `WAL-R05` Wallet transaction status is pending, settled or failed; transaction type is inbound or outbound; transaction status is purchased, granted, voided or invoiced; source is manual, interval, threshold or x402.
- `WAL-R06` Top-up credit amounts must be decimal values from 0 through 10^25 - 1, and transaction metadata accepts at most 15 keys.
- `WAL-R07` A top-up on a terminated wallet is rejected, and a credit amount that converts to zero monetary cents at the wallet rate is rejected as amount_rounds_to_zero.
- `WAL-R08` Voided credits cannot exceed the wallet credits_balance; targeting a specific inbound grant requires a traceable wallet and remaining_amount_cents greater than zero.
- `WAL-R09` Only traceable inbound granted transactions initialize remaining_amount_cents, while outbound transactions must never have remaining_amount_cents.
- `WAL-R10` Available inbound transactions are consumed in priority order, granted before purchased, voided or invoiced, then creation order.
- `WAL-R11` Applying a settled paid top-up is idempotent for an already settled transaction and otherwise settles it and increases balance_cents and credits_balance atomically.
- `WAL-R12` Consuming a wallet transaction decreases balance_cents and credits_balance and increases consumed_credits and consumed_amount_cents by the same transaction amounts.
- `WAL-R13` Wallet fee applicability first requires matching currency; targeted usage applies only to the wallet code, otherwise the wallet must target the metric, allow the fee type or be unrestricted.
- `WAL-R14` Ongoing usage is allocated to larger positive fee amounts first; a threshold-rule wallet absorbs all remaining applicable usage and may go negative, while other wallets stop at their real balance except the final overflow wallet.
- `WAL-R15` Threshold top-ups are skipped when ongoing balance plus pending top-ups is above threshold, enqueue a unique transaction after 2 seconds, report bursts of at least 3 top-ups in 10 minutes, and back off for 1 hour after a failed paid top-up until one settles.

**Stories:**
- `WAL-UC01` [P1] Admin creates a prepaid wallet and grants initial credits (WAL-R01, WAL-R03, WAL-R07, WAL-R11)
  - Given a customer without an active wallet of the same code, when the admin creates a wallet with positive rate and granted credits, then the wallet becomes active and the top-up is scheduled
  - Given credits that round to zero cents at the wallet rate, when creation is attempted, then validation rejects amount_rounds_to_zero
- `WAL-UC02` [P1] API client tops up an active wallet (WAL-R05, WAL-R06, WAL-R07, WAL-R09, WAL-R11)
  - Given an active wallet, when the client sends valid paid credits, then a pending inbound transaction is created and settlement increases the balance
  - Given a terminated wallet, when the client sends a top-up, then it is rejected as wallet_is_terminated
  - Given a settled transaction is applied twice, when the second application runs, then it is a no-op
- `WAL-UC03` [P1] Billing consumes prepaid credits for usage (WAL-R10, WAL-R12, WAL-R13, WAL-R14)
  - Given two applicable wallets with different priorities, when usage is allocated, then the lower numeric priority wallet is used first
  - Given usage in a different currency, when allocation runs, then the wallet is not applicable
  - Given a wallet with an active threshold rule, when usage exceeds its balance, then it absorbs the overflow and may go negative
- `WAL-UC04` [P2] Finance operator voids unused granted credits (WAL-R08, WAL-R09)
  - Given voided credits above credits_balance, when the operator submits the transaction, then validation rejects insufficient_credits
  - Given a traceable grant with remaining amount, when the operator targets it, then the void can proceed
  - Given an untraceable wallet, when the operator targets a transaction, then validation rejects wallet_not_traceable
- `WAL-UC05` [P2] Wallet automatically refills when usage crosses its threshold (WAL-R15)
  - Given ongoing balance plus pending top-ups above the threshold, when the threshold check runs, then no new top-up is enqueued
  - Given a failed automatic paid top-up 30 minutes ago and none settled since, when the threshold check runs, then another paid top-up is skipped during backoff

## Non-functional
- `NF01` Monetary amounts are stored as integer cents beside a currency, while unrounded intermediate values use decimal precise-cent fields and final rounding happens once.
- `NF02` Tenant data is isolated by organization on billing resources and uniqueness constraints are scoped to the organization rather than global.
- `NF03` Billing period boundaries are computed in the applicable customer timezone, falling back to organization timezone and then UTC.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream getlago/lago at commit d7355d425efe78911726ce095cd05d1629d9d4b6, whose pinned lago-api submodule is af1b5856563440f4244cab0ebcdaf48710ccecf2.
- `A02` Coverage targets the legacy plan/subscription billing engine; the newer product-catalog contract engine is explicitly out of scope.
- `A03` Premium-license gates are recorded when visible in code, but license procurement and entitlement management are out of scope.

## Constraints
- **team**: na: upstream getlago/lago maintained by Lago SAS and community contributors; no fixed delivery team
- **deadline**: na: no fixed deadline; continuous development on main
- **budget_monthly**: na: no budget; AGPL-3.0 self-hosted platform
- **infra_allowed**: ['PostgreSQL', 'Redis', 'Sidekiq-compatible background workers', 'SMTP', 'object storage for invoice documents']
- **infra_forbidden**: ['non-PostgreSQL primary databases', 'databases without advisory lock support']

## Technical plan
- **api**: Ruby on Rails API (lago-api submodule) exposing REST endpoints for billing resources
- **frontend**: Vue.js single-page dashboard (lago-front) calling the API
- **database**: PostgreSQL via ActiveRecord; advisory locks for sequential invoice numbering (INV-R05)
- **queue**: Sidekiq workers on Redis for usage-event enrichment and invoice/payment jobs
- **money**: integer cents columns plus decimal precise-cent fields; single final rounding (NF01)
- **payments**: payment provider abstraction creating Payment rows per invoice
- `D01` Usage events are ingested synchronously then enriched asynchronously against subscriptions and metrics
  - because: ingestion must be fast and idempotent while matching requires subscription windows evaluated off the request path (MET-R06, MET-R10, MET-R13)
  - rejected: synchronous pricing during event ingestion
  - accepted_loss: events are visible before they are billed; failed enrichment requires client retry via transaction_id
  - revisit_when: real-time pricing latency becomes a hard requirement
- `D02` Money is stored as integer cents with separate decimal precise-cent intermediates and one final rounding
  - because: billing must avoid float drift while still supporting unrounded aggregation (NF01)
  - rejected: floating-point amounts or per-step integer rounding
  - accepted_loss: two representations of the same amount must be kept consistent
  - revisit_when: a decimal-native money type replaces the cents columns
- `D03` All tenant data carries organization_id and uniqueness constraints are organization-scoped
  - because: multi-tenant isolation must hold at the database level for codes, external ids and sequential numbering (NF02, MET-R01, SUB-R03, WAL-R03)
  - rejected: global uniqueness with application-level tenant filters
  - accepted_loss: every query must include the organization scope
  - revisit_when: row-level security replaces application scoping
- `D04` Billing period boundaries are computed in the customer timezone with organization then UTC fallback
  - because: customers expect invoices aligned to their local calendar (NF03)
  - rejected: a single UTC boundary for all customers
  - accepted_loss: period math is more complex and must handle DST edges
  - revisit_when: upstream simplifies to UTC-only billing
- `D05` Wallet credits are consumed in a deterministic order: priority, granted before purchased, then creation order
  - because: consumption order determines which grants are voided first and must be reproducible for audits (WAL-R02, WAL-R10)
  - rejected: arbitrary or LIFO consumption
  - accepted_loss: consumers cannot choose which grant to spend first
  - revisit_when: wallets gain explicit grant-selection APIs

## Data model
- **BillableMetric**: id, organization_id, name, code, description, aggregation_type, field_name, recurring, rounding_function, rounding_precision, weighted_interval, expression, deleted_at
  - attached_to_plan -> Charge (one-to-many)
  - billable_metric_id -> WalletTarget (one-to-many)
  - billable_metric_id -> EnrichedEvent (one-to-many)
- **UsageEvent**: id, organization_id, transaction_id, code, external_subscription_id, properties, metadata, timestamp, precise_total_amount_cents, deleted_at
  - event_id -> EnrichedEvent (one-to-many)
  - external_subscription_id -> Subscription (many-to-one)
- **EnrichedEvent**: id, event_id, organization_id, subscription_id, billable_metric_id, charge_id, charge_filter_id, timestamp, properties
  - event_id -> UsageEvent (many-to-one)
  - subscription_id -> Subscription (many-to-one)
  - billable_metric_id -> BillableMetric (many-to-one)
  - charge_id -> Charge (many-to-one)
- **Plan**: id, organization_id, parent_id, name, code, description, interval, amount_cents, amount_currency, pay_in_advance, trial_period, bill_charges_monthly, bill_fixed_charges_monthly, pending_deletion, deleted_at
  - parent_id -> Plan (many-to-one)
  - plan_id -> Charge (one-to-many)
  - plan_id -> MinimumCommitment (one-to-many)
  - plan_id -> UsageThreshold (one-to-many)
  - plan_id -> Subscription (one-to-many)
- **Charge**: id, organization_id, plan_id, billable_metric_id, parent_id, code, charge_model, properties, pay_in_advance, invoiceable, prorated, min_amount_cents, regroup_paid_fees, accepts_target_wallet, deleted_at
  - plan_id -> Plan (many-to-one)
  - billable_metric_id -> BillableMetric (many-to-one)
  - parent_id -> Charge (many-to-one)
  - charge_id -> Fee (one-to-many)
  - charge_id -> EnrichedEvent (one-to-many)
- **MinimumCommitment**: id, organization_id, plan_id, amount_cents, invoice_display_name
  - plan_id -> Plan (many-to-one)
- **UsageThreshold**: id, organization_id, plan_id, amount_cents, threshold_display_name, recurring
  - plan_id -> Plan (many-to-one)
- **Subscription**: id, organization_id, customer_id, plan_id, previous_subscription_id, external_id, name, status, billing_time, subscription_at, started_at, activated_at, terminated_at, canceled_at, ending_at, trial_ended_at, on_termination_credit_note, on_termination_invoice, consolidate_invoice
  - plan_id -> Plan (many-to-one)
  - previous_subscription_id -> Subscription (many-to-one)
  - subscription_id -> ActivationRule (one-to-many)
  - subscription_id -> LifetimeUsage (one-to-many)
  - subscription_id -> InvoiceSubscription (one-to-many)
  - subscription_id -> Fee (one-to-many)
- **ActivationRule**: id, subscription_id, type, status, expires_at
  - subscription_id -> Subscription (many-to-one)
- **LifetimeUsage**: id, subscription_id, organization_id, total_usage_amount_cents, invoiced_usage_amount_cents, recalculate_invoiced_usage
  - subscription_id -> Subscription (many-to-one)
- **Invoice**: id, organization_id, customer_id, billing_entity_id, invoice_type, status, payment_status, tax_status, number, sequential_id, billing_entity_sequential_id, issuing_date, payment_due_date, currency, fees_amount_cents, coupons_amount_cents, taxes_amount_cents, credit_notes_amount_cents, total_amount_cents, total_due_amount_cents, payment_attempts, payment_overdue, ready_for_payment_processing
  - invoice_id -> Fee (one-to-many)
  - invoice_id -> InvoiceSubscription (one-to-many)
  - payable_id -> Payment (one-to-many)
  - invoice_id -> WalletTransaction (one-to-many)
- **Fee**: id, organization_id, invoice_id, subscription_id, charge_id, fee_type, payment_status, units, events_count, amount_cents, taxes_amount_cents, total_amount_cents, precise_amount_cents, pay_in_advance_event_transaction_id, properties
  - invoice_id -> Invoice (many-to-one)
  - subscription_id -> Subscription (many-to-one)
  - charge_id -> Charge (many-to-one)
- **Payment**: id, organization_id, payable_type, payable_id, payment_provider_id, payment_method_id, amount_cents, amount_currency, status, payable_payment_status, provider_payment_id
  - payable_id -> Invoice (many-to-one)
- **InvoiceSubscription**: id, invoice_id, subscription_id, timestamp, invoicing_reason, recurring
  - invoice_id -> Invoice (many-to-one)
  - subscription_id -> Subscription (many-to-one)
- **Wallet**: id, organization_id, customer_id, name, code, status, currency, rate_amount, balance_cents, credits_balance, consumed_amount_cents, consumed_credits, ongoing_balance_cents, credits_ongoing_balance, expiration_at, priority, allowed_fee_types, traceable, invoice_requires_successful_payment, terminated_at
  - wallet_id -> WalletTransaction (one-to-many)
  - wallet_id -> RecurringTransactionRule (one-to-many)
  - wallet_id -> WalletTarget (one-to-many)
- **WalletTransaction**: id, wallet_id, organization_id, invoice_id, credit_note_id, status, transaction_type, transaction_status, source, amount, credit_amount, remaining_amount_cents, priority, metadata, settled_at, failed_at
  - wallet_id -> Wallet (many-to-one)
  - invoice_id -> Invoice (many-to-one)
- **RecurringTransactionRule**: id, wallet_id, trigger, interval, threshold_credits, paid_credits, granted_credits, status, invoice_requires_successful_payment
  - wallet_id -> Wallet (many-to-one)
- **WalletTarget**: id, wallet_id, billable_metric_id, organization_id
  - wallet_id -> Wallet (many-to-one)
  - billable_metric_id -> BillableMetric (many-to-one)

## Contracts
- Contract `usage_event_ingest` [http] event_ingestion_clients -> metering (MET-R01, MET-R06, MET-R07, MET-R08, MET-R09)
  - idempotency: transaction_id is unique per organization and external_subscription_id; duplicate submits are rejected (MET-R06)
- Contract `usage_event_webhooks` [event] metering -> webhook_endpoints (MET-R10, MET-R11, MET-R12, MET-R13)
  - idempotency: enriched events carry event ids so receivers can deduplicate deliveries
  - on_failure: a failed post-processing enqueue hard-deletes the stored event so the client can retry the same transaction_id (MET-R13); wallet misses emit event.error webhooks (MET-R12)
- Contract `subscription_lifecycle` [job] subscriptions -> invoices -> plans (SUB-R05, SUB-R08, SUB-R09, SUB-R10, SUB-R12, SUB-R13, SUB-R14, SUB-R15)
  - idempotency: upgrade terminates the previous subscription and activates the successor in one transaction (SUB-R08); downgrade stays pending until the next billing date (SUB-R09)
  - on_failure: termination billing is generated in-arrears and can be skipped only via on_termination_invoice skip (SUB-R12, SUB-R13, SUB-R14)
- Contract `invoice_payment` [http] invoices -> payment_providers (INV-R02, INV-R03, INV-R09, INV-R11, INV-R12, INV-R13, INV-R14, INV-R15)
  - idempotency: one pending payment per invoice total due; a retry reuses it instead of duplicating (INV-R12)
- Contract `wallet_settlement` [job] wallets -> invoices (WAL-R05, WAL-R07, WAL-R10, WAL-R11, WAL-R12, WAL-R13, WAL-R14, WAL-R15)
  - idempotency: settling an already settled top-up is a no-op; consumption order is deterministic by priority and grant type (WAL-R10, WAL-R11)
  - on_failure: failed transactions move to failed status and can be retried; threshold top-ups enqueue a unique transaction (WAL-R05, WAL-R15)

---
Gate status: OK
