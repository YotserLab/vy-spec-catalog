# Spec (generated; do not edit)

**Billing platform that versions a plan catalog, runs subscription lifecycles, generates invoices and payments, meters usage and enforces overdue states.**  (size M)

**Users:** api_integrator: Developer or system that calls the REST API to create accounts, bundles, subscriptions, invoices, payments and usage records; billing_admin: Operator who uploads catalog versions, overrides prices and configures overdue enforcement per tenant; end_customer: Subscriber whose account, entitlements, invoices and payments are managed through the API

**Scope:** versioned catalog of products, plans, phases, prices and price lists with effective-dated overrides; subscription bundles, base subscriptions and add-ons with creation, change, cancel and uncancel transitions; entitlement and billing blocking states with effective dates and per-service flags; invoice generation from billing events, invoice item types, invoice lifecycle, auto-invoicing controls and usage billing; payment attempts, per-operation transaction state machines, payment control plugins and retry scheduling; overdue configuration, billing state evaluation, account blocking, auto-invoice-off toggling and overdue cancellations

**Out of scope:** account object fields, payment method storage details and invoice rendering/email templates; catalog and overdue XML schemas beyond the behavioral rules they encode; OSGi plugin packaging, bus transport internals and notification queue implementation; tax calculation plugins, invoice plugins and payment gateway plugin implementations; migration APIs, dry-run APIs and junction details beyond the rules they enforce; beatrix integration test suite and packaging/profile concerns

## catalog (CAT) - Versioned catalog of products, plans, phases and prices with effective-dated versions and per-scope price overrides.
- **CatalogVersion**: id, catalog_name, effective_date, supported_currencies, recurring_billing_mode
- **Product**: name, category
- **Plan**: name, product_name, recurring_billing_period, recurring_billing_mode, plans_allowed_in_bundle
- **PlanPhase**: name, phase_type, duration, billing_period
- **Price**: currency, amount, price_type
- **PriceList**: name
- **PriceOverride**: plan_name, phase_name, scope
- States CatalogVersion: uploaded -> resolvable_by_effective_date -> superseded
- States PlanPhase: initial -> active -> final
- States PriceOverride: defined -> resolved_into_plan_variant
- `CAT-R01` A versioned catalog resolves the applicable version as the latest version whose effective date is at or before the requested date.
- `CAT-R02` A requested date before the first catalog version resolves to the first version rather than failing.
- `CAT-R03` Two catalog versions cannot share the same effective date; catalog validation rejects the duplicate.
- `CAT-R04` All versions of a catalog must declare the same catalog name; validation rejects inconsistent names.
- `CAT-R05` Plan names and structure must remain consistent across all versions of a versioned catalog; validation rejects shape drift.
- `CAT-R06` A plan without its own recurring billing mode inherits the catalog-level recurring billing mode.
- `CAT-R07` A plan with NO_BILLING_PERIOD recurring billing needs no recurring billing mode; any other recurring plan requires one.
- `CAT-R08` The final phase of a plan cannot be TRIAL or DISCOUNT; the initial phases cannot be EVERGREEN.
- `CAT-R09` Phase types are FIXEDTERM, TRIAL, DISCOUNT and EVERGREEN, and a plan always ends with a FIXEDTERM or EVERGREEN final phase.
- `CAT-R10` A catalog declares its supported currencies and prices are expressed per currency, including international price maps.
- `CAT-R11` Recurring billing mode defaults to IN_ADVANCE; a plan or catalog may declare IN_ARREAR for usage-style billing.
- `CAT-R12` Price overrides resolve into a plan variant that replaces catalog tier and block prices for the targeted scope while the parent plan stays intact.
- `CAT-R13` An uploaded catalog is serialized and re-validated before commit; an invalid catalog is rejected and never becomes active.
- `CAT-R14` Each plan may cap the number of add-on plans allowed per bundle; exceeding the cap rejects subscription creation.

**Stories:**
- `CAT-UC01` [P1] Billing admin uploads a new catalog version to change prices (CAT-R03, CAT-R04, CAT-R05, CAT-R13)
  - Given an existing catalog version, when the admin uploads a version with the same effective date, then validation rejects the duplicate
  - Given a new effective date and consistent catalog name, when the admin uploads the version, then it becomes resolvable for dates at or after that date
- `CAT-UC02` [P1] Integrator reads the catalog applicable to a subscription effective date (CAT-R01, CAT-R02)
  - Given two catalog versions with different effective dates, when the integrator requests the catalog for a date between them, then the earlier version is returned
  - Given a date before the first version, when the integrator requests the catalog, then the first version is returned
- `CAT-UC03` [P2] Billing admin defines a plan with trial, discount and evergreen phases (CAT-R06, CAT-R07, CAT-R08, CAT-R09, CAT-R11)
  - Given a recurring plan without an explicit billing mode, when the catalog is validated, then the catalog default mode applies
  - Given a plan whose final phase is TRIAL, when the catalog is validated, then validation rejects the plan
- `CAT-UC04` [P2] Billing admin overrides prices for a specific customer scope (CAT-R12)
  - Given a plan with tiered prices, when an override targets a scope, then billing resolves the overridden plan variant for that scope
- `CAT-UC05` [P3] Billing admin caps add-ons per bundle on a plan (CAT-R14)
  - Given a plan allowing at most two add-on plans, when a bundle tries to add a third, then subscription creation is rejected

## subscriptions (SUB) - Subscription bundles, base subscriptions and add-ons with transitions, billing policies, bill cycle day and quantity management.
- **Bundle**: id, account_id, external_key, start_date, migrated
- **SubscriptionBase**: id, bundle_id, plan_name, product_category, start_date, end_date, bill_cycle_day_local, quantity, charged_through_date
- **SubscriptionTransition**: type, effective_date, plan_name, requested_date
- **AddOn**: subscription_id, base_subscription_id, plan_name
- States SubscriptionBase: created -> active -> changed -> cancelled -> expired
- States SubscriptionTransition: requested -> effective -> superseded | undone
- States Bundle: active -> all_subscriptions_ended
- `SUB-R01` A bundle may contain at most one base subscription; creating a second base subscription in the same bundle is rejected.
- `SUB-R02` An add-on cannot be created in a bundle that has no base subscription yet.
- `SUB-R03` A single create request cannot mix base/add-on specifiers with standalone specifiers; it must use one style.
- `SUB-R04` A bundle external key must be unique among active bundles of the account.
- `SUB-R05` All effective dates for subscription operations are truncated to milliseconds before being stored or compared.
- `SUB-R06` BillingActionPolicy IMMEDIATE applies at now, END_OF_TERM applies at the charged-through date when it is in the future, and START_OF_TERM aligns to the bill cycle day at or before now.
- `SUB-R07` The effective date of a change, cancel or uncancel never precedes the start of the current plan phase.
- `SUB-R08` The catalog version used for a subscription operation is resolved by the operation effective date, not by upload order.
- `SUB-R09` Subscription transition types are CREATE, TRANSFER, CHANGE, CANCEL, UNCANCEL, UNDO_CHANGE, PHASE, BCD_CHANGE, QUANTITY_CHANGE and blocking-driven billing transitions.
- `SUB-R10` BCD_CHANGE and QUANTITY_CHANGE events take effect at their effective date and feed the next billing cycle day and quantity lookups.
- `SUB-R11` Creating or changing to a plan that would exceed the bundle's allowed add-on count is rejected.
- `SUB-R12` Change plan, cancel and uncancel support dry-run validation that reports the result without persisting transitions.
- `SUB-R13` Subscription and bundle external keys are rejected when they exceed the configured maximum length.
- `SUB-R14` Junction billing events are derived from subscription transitions intersected with entitlement blocking states.
- `SUB-R15` The bill cycle day can be inherited from account or bundle alignment and overridden per subscription through BCD_CHANGE events.

**Stories:**
- `SUB-UC01` [P1] Integrator creates a bundle with a base subscription and an add-on (SUB-R01, SUB-R02, SUB-R03, SUB-R04)
  - Given an account without bundles, when the integrator creates a bundle with a base plan and an add-on, then both subscriptions become active
  - Given a bundle that already has a base subscription, when the integrator adds another base subscription, then creation is rejected
  - Given a bundle with no base subscription, when the integrator tries to add an add-on, then creation is rejected
- `SUB-UC02` [P1] Integrator changes a subscription plan with a billing policy (SUB-R06, SUB-R07, SUB-R08, SUB-R11, SUB-R12)
  - Given an active subscription, when the integrator changes plan with END_OF_TERM policy and charged-through date is in the future, then the change takes effect at that date
  - Given a change whose effective date precedes the current phase start, when it is requested, then the effective date is clamped to the phase start
  - Given a dry-run change request, when it is evaluated, then the resulting events are returned without persisting them
- `SUB-UC03` [P2] Integrator cancels and later uncancels a subscription before the cancellation date (SUB-R06, SUB-R09)
  - Given an active subscription, when the integrator cancels with IMMEDIATE policy, then a CANCEL transition is recorded at now
  - Given a future cancellation, when the integrator uncancels before that date, then the cancellation transition is superseded
- `SUB-UC04` [P2] Integrator adjusts bill cycle day and quantity mid-subscription (SUB-R05, SUB-R10, SUB-R15)
  - Given an active subscription, when the integrator sets a new BCD, then a BCD_CHANGE event takes effect at the aligned date
  - Given a quantity-based plan, when the integrator updates the quantity, then QUANTITY_CHANGE events apply from the effective date onward
- `SUB-UC05` [P3] Billing admin migrates existing subscriptions into Kill Bill (SUB-R08, SUB-R09)
  - Given migrated subscriptions, when billing events are computed, then TRANSFER transitions mark the start of billing for each migrated subscription

## entitlements (ENT) - Entitlement lifecycle and blocking states that independently control service access, billing and subscription changes.
- **Entitlement**: id, subscription_id, account_id, effective_date, entitlement_state
- **BlockingState**: id, blocked_id, blocking_type, state_name, service, block_change, block_entitlement, block_billing, effective_date, total_ordering
- States Entitlement: not_started -> started -> blocked -> cleared -> cancelled
- States BlockingState: defined -> effective -> superseded
- `ENT-R01` Blocking states are recorded per blocking target type ACCOUNT, SUBSCRIPTION_BUNDLE or SUBSCRIPTION.
- `ENT-R02` Each blocking state carries three independent flags controlling billing, entitlement access and subscription changes, plus an effective date.
- `ENT-R03` The entitlement service defines standard blocking states ENT_STARTED, ENT_BLOCKED, ENT_CLEAR and ENT_CANCELLED.
- `ENT-R04` Cancelling an entitlement writes a blocking state that blocks changes and entitlement but leaves billing to the subscription lifecycle.
- `ENT-R05` Blocking states can be overridden with custom effective dates so service access and billing diverge intentionally.
- `ENT-R06` Junction computes disabled billing intervals by intersecting subscription billing events with blocking states whose block_billing flag is set.
- `ENT-R07` Every blocking transition emits an internal event so invoice and other services react to the new state.
- `ENT-R08` Intervals where billing is blocked produce no recurring invoice items for the disabled period.
- `ENT-R09` A blocking state transition is a no-op when the previous and next state names are identical.
- `ENT-R10` Blocking state ordering is preserved through a total ordering field so later states win at equal effective dates.

**Stories:**
- `ENT-UC01` [P1] Integrator creates an entitlement for a new subscription (ENT-R01, ENT-R03)
  - Given an active subscription, when the integrator creates an entitlement, then an ENT_STARTED blocking state is recorded for the subscription
- `ENT-UC02` [P1] Integrator blocks a customer's service without cancelling billing (ENT-R02, ENT-R05, ENT-R06, ENT-R08)
  - Given an active subscription, when the integrator sets a blocking state that disables entitlement but not billing, then service is suspended while invoicing continues
  - Given a billing-blocked interval, when invoices are generated, then no recurring items are billed for that interval
- `ENT-UC03` [P2] Integrator cancels an entitlement which cascades to its add-ons (ENT-R04, ENT-R07)
  - Given a bundle with base subscription and add-ons, when the integrator cancels the base entitlement, then the associated add-on entitlements are cancelled too
- `ENT-UC04` [P3] Integrator queries the current blocked status of an account (ENT-R01, ENT-R10)
  - Given multiple blocking states across account, bundle and subscription, when the integrator queries blocked status, then the aggregated state reflects the highest-precedence blocking state

## invoices (INV) - Invoice generation from billing events, invoice lifecycle and statuses, item types, auto-invoicing controls and usage billing.
- **Invoice**: id, account_id, invoice_date, target_date, currency, status, parent_invoice_id
- **InvoiceItem**: id, invoice_id, item_type, amount, currency, service_period_start, service_period_end
- **InvoicePayment**: id, invoice_id, payment_id, amount
- **UsageRecord**: subscription_id, unit_type, date, amount, tracking_id
- States Invoice: draft -> committed -> voided
- States InvoiceItem: pending -> billed -> adjusted
- `INV-R01` Invoices are generated per account at its bill cycle day from computed billing events, and the target date cannot exceed the configured number of months in the future.
- `INV-R02` The generation target date is adjusted forward to the latest target date of an existing invoice that contains RECURRING or USAGE items.
- `INV-R03` An auto-generated invoice starts COMMITTED unless the account is configured for draft invoicing, in which case it starts DRAFT.
- `INV-R04` Invoice statuses are DRAFT, COMMITTED and VOID; transitioning to the same status or modifying a VOID invoice is rejected.
- `INV-R05` Committing a DRAFT invoice emits an invoice creation event; voiding an invoice emits an adjustment event and deactivates its usage tracking ids.
- `INV-R06` Invoice item types are RECURRING, USAGE, FIXED, TAX, EXTERNAL_CHARGE, PARENT_SUMMARY and adjustments ITEM_ADJ, CREDIT_ADJ, CBA_ADJ and REPAIR_ADJ.
- `INV-R07` The AUTO_INVOICING_OFF account tag disables automatic invoice generation; removing the tag reprocesses the account's unpaid invoices.
- `INV-R08` Usage billing is IN_ARREAR only, with usage types CONSUMABLE (tiered blocks) and CAPACITY (capacity tiers).
- `INV-R09` Recording rolled-up usage requires a tracking id; an already-used tracking id is rejected and an empty one generates a random UUID.
- `INV-R10` Usage reads prefer plugin-provided raw usage and fall back to stored rolled-up usage rows when no plugin answers.
- `INV-R11` Invoice balance is computed from item amounts minus recorded payments and refunds; payments and refunds are tracked per invoice.
- `INV-R12` Credit balance adjustments are recomputed whenever an invoice changes status.
- `INV-R13` Dry-run invoice generation computes the resulting items without persisting an invoice.
- `INV-R14` Invoices may be parent invoices aggregating children; child invoices are excluded when the parent is DRAFT or VOID.
- `INV-R15` Each invoice has a single currency resolved at generation time from the account and catalog.

**Stories:**
- `INV-UC01` [P1] System generates the monthly invoice for an account at its bill cycle day (INV-R01, INV-R02, INV-R03, INV-R06)
  - Given an account with recurring subscriptions, when its bill cycle day arrives, then an invoice is generated containing RECURRING items for the period
  - Given a target date beyond the configured future limit, when generation is requested, then it is rejected as too far in the future
  - Given an account tagged AUTO_INVOICING_DRAFT, when the invoice is generated, then it starts in DRAFT status
- `INV-UC02` [P1] Integrator records usage that is billed in arrears (INV-R08, INV-R09, INV-R10)
  - Given a consumable usage plan, when the integrator records daily rolled-up amounts with a new tracking id, then the usage is stored for billing
  - Given a tracking id already recorded, when the integrator retries with the same id, then ingestion is rejected as a duplicate
  - Given usage billed in arrears, when the invoice is generated, then USAGE items reflect the recorded consumption for the period
- `INV-UC03` [P2] Integrator reviews and commits a draft invoice (INV-R04, INV-R05)
  - Given a DRAFT invoice, when the integrator commits it, then an invoice creation event is emitted and the status becomes COMMITTED
  - Given a VOID invoice, when the integrator tries to change its status, then the transition is rejected
- `INV-UC04` [P2] Billing admin pauses automatic invoicing for an account (INV-R07, INV-R12)
  - Given an account tagged AUTO_INVOICING_OFF, when its bill cycle day arrives, then no automatic invoice is generated
  - Given the tag is removed while unpaid invoices exist, when reprocessing runs, then the unpaid invoices are handled
- `INV-UC05` [P3] Integrator previews an invoice without persisting it (INV-R13)
  - Given an account with upcoming charges, when the integrator requests a dry-run invoice, then the computed items are returned without creating an invoice

## payments (PAY) - Payment attempts, gateway-routed transactions with per-operation state machines, payment control plugins and retry scheduling.
- **Payment**: id, account_id, payment_method_id, amount, currency, state
- **PaymentAttempt**: id, payment_id, state, retries
- **PaymentTransaction**: id, payment_id, transaction_type, state, amount, currency
- **PaymentMethod**: id, account_id, plugin_name, is_default
- States PaymentTransaction: init -> pending -> success | failed | errored
- States PaymentAttempt: initiated -> processing -> completed | aborted | requires_payment_action
- `PAY-R01` Each payment transaction type runs its own state machine with operations AUTHORIZE, PURCHASE, CAPTURE, CREDIT, REFUND, VOID and CHARGEBACK, each moving from INIT to PENDING, SUCCESS, FAILED or ERRORED based on the gateway result.
- `PAY-R02` Payment state machines are configurable per tenant through XML state machine configuration rather than hard-coded transitions.
- `PAY-R03` A payment groups one or more attempts; an attempt groups one or more transactions of different types.
- `PAY-R04` Incomplete payment attempts stuck in the initial state are detected and completed by a scheduled janitor task.
- `PAY-R05` Incomplete payment transactions in non-terminal states are also completed by the janitor.
- `PAY-R06` Failed payments are retried through a chain of payment control plugins; each plugin decides whether to retry, abort or mark the attempt successful.
- `PAY-R07` A scheduled retry is keyed by payment attempt id and the list of payment control plugin names, and is dispatched through a dedicated retry notification queue.
- `PAY-R08` Payment operations are routed to the gateway plugin registered for the payment method's plugin name.
- `PAY-R09` Payment methods are stored per account and plugin, and an account may designate a default payment method.
- `PAY-R10` Invoice payments link payment transactions to invoices so invoice paid, refunded and balance amounts stay consistent.
- `PAY-R11` Payment info and error events reported by plugins are propagated as bus events for invoice and audit consumers.

**Stories:**
- `PAY-UC01` [P1] Integrator charges an invoice through a stored payment method (PAY-R01, PAY-R03, PAY-R08, PAY-R10)
  - Given an account with a default payment method, when the integrator creates a payment for an invoice, then a PURCHASE transaction runs through its state machine and the invoice balance updates on success
  - Given a gateway that returns PENDING, when the transaction completes asynchronously, then the transaction moves to SUCCESS or FAILED
- `PAY-UC02` [P1] System retries a failed payment through payment control plugins (PAY-R06, PAY-R07)
  - Given a failed payment attempt, when a payment control plugin schedules a retry, then a retry notification is queued for the configured time
  - Given a plugin that decides not to retry, when the control chain finishes, then the attempt moves to a terminal state
- `PAY-UC03` [P2] Janitor recovers payments interrupted mid-flight (PAY-R04, PAY-R05)
  - Given an attempt left in its initial state, when the janitor runs, then the attempt is completed or moved forward
- `PAY-UC04` [P2] Integrator authorizes and later captures a payment (PAY-R01, PAY-R03)
  - Given an account, when the integrator authorizes a payment, then an AUTH transaction reaches AUTH_SUCCESS before any capture
  - Given a successful authorization, when the integrator captures an amount, then a CAPTURE transaction records the captured amount
- `PAY-UC05` [P3] Integrator issues a refund or credit against a successful payment (PAY-R01, PAY-R10)
  - Given a successful purchase, when the integrator refunds part of it, then a REFUND transaction succeeds and the invoice refunded amount updates

## overdue (ODU) - Configurable overdue state machine that evaluates unpaid invoices, blocks accounts, toggles auto-invoicing and optionally cancels subscriptions.
- **OverdueStateSet**: name, initial_reevaluation_interval, states, clear_state
- **OverdueState**: name, condition, auto_reevaluation_interval, block_changes, disable_entitlement_and_changes_blocked, subscription_cancellation_policy, is_clear_state
- **BillingState**: account_id, number_of_unpaid_invoices, balance_of_unpaid_invoices, date_of_earliest_unpaid_invoice, response_for_last_failed_payment, tags
- States OverdueState: configured -> evaluated -> applied -> reevaluated -> cleared
- `ODU-R01` Overdue states are defined in a per-tenant XML configuration as an ordered set with conditions, reevaluation intervals, blocking flags and a mandatory clear state.
- `ODU-R02` The billing state is computed from unpaid invoices: count, total balance, earliest unpaid invoice date, last failed payment response and account control tags.
- `ODU-R03` A state condition matches when all configured thresholds hold, including days since earliest unpaid invoice, unpaid invoice count, unpaid balance, last failed payment response and control tag inclusion or exclusion.
- `ODU-R04` States are evaluated in configured order and the first matching condition wins; when none matches the clear state applies.
- `ODU-R05` Applying a state stores an account blocking state whose flags come from the state config; disable-entitlement states also block billing.
- `ODU-R06` Entering a billing-blocking overdue state adds the AUTO_INVOICING_OFF tag to the account and leaving it removes the tag.
- `ODU-R07` Every state change posts an overdue change event carrying previous and next state names plus blocked and unblocked billing flags.
- `ODU-R08` The next reevaluation notification is scheduled at the earlier of the state's reevaluation interval and the next time-based threshold date.
- `ODU-R09` A state with no time-based reevaluation interval schedules no further overdue check.
- `ODU-R10` Reaching the clear state clears all scheduled overdue check notifications for the account.
- `ODU-R11` A state configured with subscription cancellation policy IMMEDIATE or END_OF_TERM cancels every non-add-on entitlement of the account.
- `ODU-R12` The OVERDUE_ENFORCEMENT_OFF account tag disables overdue processing for that account.

**Stories:**
- `ODU-UC01` [P1] System escalates an account through overdue states as invoices stay unpaid (ODU-R01, ODU-R02, ODU-R03, ODU-R04, ODU-R07)
  - Given an account with an unpaid invoice older than the first threshold, when overdue evaluation runs, then the first matching state is applied and an overdue change event is posted
  - Given all invoices are paid, when evaluation runs, then the clear state applies
- `ODU-UC02` [P1] Overdue escalation blocks billing and pauses invoicing (ODU-R05, ODU-R06, ODU-R08)
  - Given a state that disables entitlement and blocks billing, when it is applied, then an account blocking state is stored and AUTO_INVOICING_OFF is added
  - Given the account returns to a non-blocking state, when it is applied, then AUTO_INVOICING_OFF is removed and unpaid invoices are processed
- `ODU-UC03` [P2] Overdue escalation cancels subscriptions at end of term (ODU-R11)
  - Given a state with END_OF_TERM cancellation policy, when it is applied, then all non-add-on entitlements are cancelled with END_OF_TERM policy and add-ons cascade
- `ODU-UC04` [P2] Billing admin exempts an account from overdue enforcement (ODU-R12)
  - Given an account tagged OVERDUE_ENFORCEMENT_OFF, when overdue evaluation runs, then no state change is applied for that account
- `ODU-UC05` [P3] System schedules the next overdue check at the right time (ODU-R08, ODU-R09, ODU-R10)
  - Given a state with a reevaluation interval shorter than the next time threshold, when the state is applied, then the next check is scheduled at the interval
  - Given the clear state, when it is applied, then pending overdue notifications are cleared

## Non-functional
- `NF01` Catalog versions are resolved by effective date; subscriptions and invoices always reference the catalog version effective at their effective date.
- `NF02` All billing resources are scoped by tenant record id and account record id; tenant isolation is enforced through internal contexts.
- `NF03` Effective dates are truncated to milliseconds before use in subscription and invoice computations.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream killbill/killbill at commit e891cf3acf31b7aab9da27c1a8742b3246beda02 (branch master, version 0.25.8-SNAPSHOT); public API enums come from the killbill-api dependency, not this repository.
- `A02` Coverage is partial and targets core billing behavior; plugin contracts (invoice, payment, catalog, usage, payment-control) are described only where they change core rules.
- `A03` Dunning beyond the overdue state machine and payment-control retry chain is out of scope because it is implemented by external plugins.

## Constraints
- **team**: killbill/killbill upstream community (Kill Bill project)
- **deadline**: na: continuously developed upstream project on master
- **budget_monthly**: na: open-source billing platform without a hosting budget
- **infra_allowed**: ['JVM 11+ running the Kill Bill server profile', 'MySQL, MariaDB or PostgreSQL as the system of record', 'in-JVM event bus or DB-backed persistent bus', 'OSGi plugin runtime for payment gateways and catalog extensions']
- **infra_forbidden**: ['SQLite as the production billing database', 'stateless serverless functions without a persistent bus and database']

## Technical plan
- **backend**: Java multi-module Maven build; per-domain modules (catalog, subscription, entitlement, invoice, payment, overdue, junction) wired with Google Guice
- **api**: JAX-RS REST API exposed by the killbill server profile for accounts, bundles, subscriptions, invoices, payments and usage
- **persistence**: per-module SQL DAOs over MySQL/MariaDB or PostgreSQL; tenant and account record ids scope every row
- **events**: in-JVM or DB-backed persistent event bus carrying bus events between billing modules and OSGi plugins
- **plugins**: OSGi plugin runtime for payment gateways, invoice rendering, catalog and payment-control extensions
- `D01` Version the plan catalog and resolve the applicable version by effective date at subscription and invoice time
  - because: CAT-R01 and NF01 require historical billing to keep using the catalog version effective when the event occurred
  - rejected: a single mutable catalog where price changes rewrite history
  - accepted_loss: catalog uploads must be complete immutable versions; partial edits are not supported
  - revisit_when: a catalog diff/patch format replaces full version uploads
- `D02` Model subscriptions as bundles containing a base subscription plus add-ons, with transitions recorded as explicit effective-dated events
  - because: SUB-R rules require creation, change, cancel and uncancel to be auditable and re-evaluable at any date
  - rejected: mutable subscription rows updated in place without a transition log
  - accepted_loss: subscription state is derived by replaying transitions, which costs extra reads
  - revisit_when: transition replay cost exceeds acceptable API latency at scale
- `D03` Route cross-module reactions through the event bus instead of direct synchronous calls
  - because: entitlement blocking, invoice generation and overdue evaluation react to subscription and payment events asynchronously (ENT, INV, ODU rules)
  - rejected: synchronous in-process calls between billing modules on every mutation
  - accepted_loss: eventual consistency between modules; ordering relies on bus_event_uuid and effective dates
  - revisit_when: a deployment needs strictly synchronous cross-module effects
- `D04` Keep payment gateway specifics behind payment-control and payment plugins over the OSGi runtime
  - because: PAY rules define state machines and retry scheduling while gateway calls are delegated to plugins
  - rejected: hard-coding a single payment provider inside the payment module
  - accepted_loss: core cannot guarantee gateway behavior; correctness depends on plugin conformance
  - revisit_when: a gateway contract change breaks plugin isolation assumptions

## Data model
- **CatalogVersion**: id, catalog_name, effective_date, supported_currencies, recurring_billing_mode
- **Product**: name, category
- **Plan**: name, product_name, recurring_billing_period, recurring_billing_mode, plans_allowed_in_bundle
  - product_name -> Product (many-to-one)
- **PlanPhase**: name, phase_type, duration, billing_period
- **Price**: currency, amount, price_type
- **PriceList**: name
- **PriceOverride**: plan_name, phase_name, scope
  - plan_name -> Plan (many-to-one)
  - phase_name -> PlanPhase (many-to-one)
- **Entitlement**: id, subscription_id, account_id, effective_date, entitlement_state
  - subscription_id -> SubscriptionBase (many-to-one)
- **BlockingState**: id, blocked_id, blocking_type, state_name, service, block_change, block_entitlement, block_billing, effective_date, total_ordering
  - blocked_id -> Entitlement (many-to-one)
- **Invoice**: id, account_id, invoice_date, target_date, currency, status, parent_invoice_id
  - parent_invoice_id -> Invoice (many-to-one)
  - id -> InvoiceItem (one-to-many)
  - id -> InvoicePayment (one-to-many)
- **InvoiceItem**: id, invoice_id, item_type, amount, currency, service_period_start, service_period_end
  - invoice_id -> Invoice (many-to-one)
- **InvoicePayment**: id, invoice_id, payment_id, amount
  - invoice_id -> Invoice (many-to-one)
  - payment_id -> Payment (many-to-one)
- **UsageRecord**: subscription_id, unit_type, date, amount, tracking_id
  - subscription_id -> SubscriptionBase (many-to-one)
- **OverdueStateSet**: name, initial_reevaluation_interval, states, clear_state
  - states -> OverdueState (one-to-many)
  - clear_state -> OverdueState (many-to-one)
- **OverdueState**: name, condition, auto_reevaluation_interval, block_changes, disable_entitlement_and_changes_blocked, subscription_cancellation_policy, is_clear_state
- **BillingState**: account_id, number_of_unpaid_invoices, balance_of_unpaid_invoices, date_of_earliest_unpaid_invoice, response_for_last_failed_payment, tags
- **Payment**: id, account_id, payment_method_id, amount, currency, state
  - payment_method_id -> PaymentMethod (many-to-one)
  - id -> PaymentAttempt (one-to-many)
  - id -> PaymentTransaction (one-to-many)
  - id -> InvoicePayment (one-to-many)
- **PaymentAttempt**: id, payment_id, state, retries
  - payment_id -> Payment (many-to-one)
- **PaymentTransaction**: id, payment_id, transaction_type, state, amount, currency
  - payment_id -> Payment (many-to-one)
- **PaymentMethod**: id, account_id, plugin_name, is_default
- **Bundle**: id, account_id, external_key, start_date, migrated
  - id -> SubscriptionBase (one-to-many)
- **SubscriptionBase**: id, bundle_id, plan_name, product_category, start_date, end_date, bill_cycle_day_local, quantity, charged_through_date
  - bundle_id -> Bundle (many-to-one)
  - plan_name -> Plan (many-to-one)
  - id -> Entitlement (one-to-many)
  - id -> UsageRecord (one-to-many)
  - id -> AddOn (one-to-many)
- **SubscriptionTransition**: type, effective_date, plan_name, requested_date
  - plan_name -> Plan (many-to-one)
- **AddOn**: subscription_id, base_subscription_id, plan_name
  - subscription_id -> SubscriptionBase (many-to-one)
  - base_subscription_id -> SubscriptionBase (many-to-one)
  - plan_name -> Plan (many-to-one)

## Contracts
- Contract `killbill-rest-api` [http] catalog -> Kill Bill API clients (C, A, T, -, R, 0, 1,  , C, A, T, -, R, 0, 3,  , C, A, T, -, R, 0, 4,  , S, U, B, -, R, 0, 1,  , I, N, V, -, R, 0, 1,  , P, A, Y, -, R, 0, 1,  , O, D, U, -, R, 0, 1)
  - idempotency: na: resource APIs are caller-driven; catalog uploads replace a whole version atomically
- Contract `subscription-bus-events` [event] subscriptions -> invoices -> entitlements -> overdue (S, U, B, -, R, 0, 7,  , S, U, B, -, R, 1, 0,  , I, N, V, -, R, 0, 2,  , E, N, T, -, R, 0, 1,  , O, D, U, -, R, 0, 2)
  - idempotency: bus events carry a uuid; consumers deduplicate by event id and effective date
  - on_failure: the persistent queue retries failed handlers; poison events are parked for operator inspection
- Contract `payment-settlement-events` [event] payments -> invoices (P, A, Y, -, R, 0, 4,  , P, A, Y, -, R, 0, 7,  , I, N, V, -, R, 0, 8,  , I, N, V, -, R, 0, 9)
  - idempotency: payment transaction uuids deduplicate settlement notifications
  - on_failure: failed invoice notifications are retried by the notification queue until acknowledged
- Contract `overdue-control-events` [event] overdue -> entitlements -> subscriptions (O, D, U, -, R, 0, 4,  , O, D, U, -, R, 0, 6,  , O, D, U, -, R, 0, 8,  , E, N, T, -, R, 0, 4,  , S, U, B, -, R, 1, 2)
  - idempotency: overdue state transitions are effective-dated and idempotent per account
  - on_failure: missed reevaluation is rescheduled by the overdue job's next interval
- Contract `payment-gateway-plugin` [http] payments -> payment gateway plugins (P, A, Y, -, R, 0, 2,  , P, A, Y, -, R, 0, 5,  , P, A, Y, -, R, 0, 8,  , P, A, Y, -, R, 1, 0)
  - idempotency: gateway calls use payment/transaction ids as idempotency keys where the plugin supports it

---
Gate status: OK
