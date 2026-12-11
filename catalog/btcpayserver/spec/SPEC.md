# Spec (generated; do not edit)

**Self-hosted Bitcoin payment processor where merchants invoice customers and collect funds via payment requests, pull payments and payouts.**  (size L)

**Users:** server_admin: Server-wide administrator holding the ServerAdmin role that can manage server settings and create store roles; store_user: Authenticated store member whose effective rights come from the permissions of the store role they hold; api_client: External integration authenticated by an API key or store credential, scoped to explicit permissions; customer: End user paying an invoice checkout, claiming a pull payment or submitting a payment request form

**Scope:** invoice creation, pricing, payment methods, payment accounting and lifecycle transitions driven by payment detection and manual marking; pull payment creation, claim submission, balance accounting and payout state machine; payout creation for pull payment claims and invoice refunds including approval states; payment request collection goals that aggregate contributions from linked invoices; store configuration: currencies, payment method enablement criteria, checkout appearance, roles and membership; server and store authorization: permission sets, API key scoping and store roles; webhook subscriptions, event delivery, signature, retry and manual redelivery

**Out of scope:** on-chain wallet setup, derivation scheme internals, address generation and NBXplorer synchronization; Lightning node internals, channel management and invoice decoding beyond payment-state effects; point of sale apps, crowdfunding apps and subscription plugin billing cycles; payment provider plugin implementations (card processors, gift cards); email template design, notification channel configuration and multi-language translation management; server hardware, OS deployment, reverse proxy and TLS configuration; the BitPay-compatible API as a separate contract; its invoice rules are already covered under invoices; automatic payout processor scheduling internals beyond payout approval states

## invoices (INV) - Invoice creation, pricing, payment accounting, watcher-driven lifecycle transitions and manual status marking.
- **Invoice**: id, store_id, type, status, exception_status, currency, price, tax_included, payment_tolerance, expiration_time, monitoring_expiration, speed_policy, default_payment_method, redirect_automatically, lazy_payment_methods, archived, metadata, payment_methods
- **Payment**: id, invoice_id, payment_method, status, received_amount, invoice_paid_amount_net, invoice_paid_amount_gross, received_time
- States Invoice: new -> processing | expired | invalid | settled
- States Payment: processing -> settled | unaccounted
- `INV-R01` An invoice is either standard with an explicit amount or a top-up without amount whose price is set by its first payment.
- `INV-R02` Invoice price is clamped between zero and a maximum amount and rounded to the currency significant digits; a zero-price standard invoice is rejected unless the store enables zero-amount invoices.
- `INV-R03` Invoice currency defaults to the store default currency, is uppercased and must be a known currency.
- `INV-R04` A new invoice expires at creation time plus the checkout or store expiration window and stops being monitored one monitoring window after expiration.
- `INV-R05` Checkout payment methods restrict which store payment methods appear; a priced or top-up invoice requires at least one active payment method or creation fails.
- `INV-R06` Underpayment is measured against price minus payment tolerance percent; a payment below the tolerance-adjusted minimum leaves the invoice underpaid.
- `INV-R07` A new invoice past its expiration becomes expired; a new invoice whose payments cover the full price becomes processing, marked paid-over when the paid amount exceeds the price.
- `INV-R08` An expired invoice that later receives full payment keeps expired status and gains the paid-late exception instead of processing.
- `INV-R09` Any payment on an unpaid invoice sets the paid-partial exception; a processing invoice that becomes underpaid reverts to new.
- `INV-R10` A processing invoice becomes settled once confirmed payments cover the tolerance-adjusted minimum due; if monitoring expires first it becomes invalid.
- `INV-R11` Payments progress through processing to settled or unaccounted; only settled payments count toward settled totals.
- `INV-R12` Manual mark-complete is allowed from new, processing, expired, invalid or a marked state and forces status settled with exception marked.
- `INV-R13` Manual mark-invalid is allowed from new, processing, expired or a marked state and forces status invalid with exception marked.
- `INV-R14` Refunds are allowed for settled or invalid invoices and for expired invoices carrying a paid exception; a refund creates payout(s) whose variant chooses rate-then, current-rate, fiat, custom amount or overpaid amount.
- `INV-R15` Archiving only hides the invoice from listings and never changes its status or payment accounting.

**Stories:**
- `INV-UC01` [P1] Merchant creates an invoice and customer pays it to settlement (INV-R01, INV-R04, INV-R05, INV-R07, INV-R10, INV-R11)
  - Given a store with an active payment method, when a standard invoice is created, then it starts new with expiration and monitoring windows
  - Given a new invoice, when a payment covering the price confirms, then the invoice becomes processing then settled
- `INV-UC02` [P1] Unpaid invoice expires and late payment is flagged (INV-R04, INV-R07, INV-R08, INV-R09)
  - Given a new invoice past expiration, when the watcher runs, then it becomes expired
  - Given an expired invoice, when a full payment arrives, then it stays expired with paid-late exception
- `INV-UC03` [P2] Merchant manually marks invoice status (INV-R12, INV-R13)
  - Given a new invoice, when a user with manage-invoice-status marks it complete, then status is settled with marked exception
  - Given a settled invoice without marked exception, when marking invalid is attempted, then it is rejected
- `INV-UC04` [P2] Merchant refunds a settled invoice (INV-R14)
  - Given a settled invoice with settled payments, when a refund is requested at current rate, then a pull payment funding the refund is created
  - Given a new invoice, when a refund is requested, then it is rejected as non-refundable

## pull_payments (PP) - Pull payment crowdfunding goals whose claims create payouts denominated in supported payout methods.
- **PullPayment**: id, store_id, name, description, currency, amount, divisibility, minimum_claim, starts_at, expires_at, archived, auto_approve_claims, supported_payout_methods, bolt11_expiration, view_link
- States PullPayment: future -> active -> expired | archived
- `PP-R01` A pull payment state is future before its start time, active within its window, expired after expiry and archived when archived.
- `PP-R02` Claims are rejected while the pull payment is archived, expired or not yet started.
- `PP-R03` A claim must target one of the payout methods listed as supported by the pull payment and known to the store.
- `PP-R04` When the claim amount is omitted it defaults to the remaining balance; an explicit amount below the minimum claim or equal to zero is rejected.
- `PP-R05` The sum of payout amounts cannot exceed the pull payment amount; claims beyond the remaining balance are rejected as overdraft.
- `PP-R06` A claim destination already used by another payout of the same pull payment is rejected as duplicate.
- `PP-R07` An amount embedded in the claim destination must not exceed the claimed amount when both currencies match; a Bitcoin payout claim against a satoshi-denominated pull payment converts units.
- `PP-R08` A claim creates a payout in awaiting-approval unless the pull payment auto-approves claims or the claim is pre-approved, in which case it advances to awaiting-payment.
- `PP-R09` Pull payment and payout amounts are decimal values rounded to the significant digits of their currency.
- `PP-R10` The claim destination must parse as a valid destination for the chosen payout method, such as an on-chain address or Lightning invoice.
- `PP-R11` Lightning claims carry a BOLT11 expiration defaulting to 30 days, configurable per pull payment.
- `PP-R12` A top-up invoice can fund a pull payment balance only when its currency is BTC or SATS matching the pull payment currency.

**Stories:**
- `PP-UC01` [P1] Merchant creates a pull payment and a customer claims it (PP-R01, PP-R03, PP-R04, PP-R05, PP-R08, PP-R10)
  - Given an active pull payment, when a customer claims with a valid address, then a payout is created for the claimed amount
  - Given a claim exceeding the remaining balance, when submitted, then it is rejected as overdraft
- `PP-UC02` [P1] Duplicate and invalid claims are rejected (PP-R02, PP-R06, PP-R10)
  - Given a pull payment that expired, when a claim is submitted, then it is rejected
  - Given the same destination claimed twice, when the second claim arrives, then it is rejected as duplicate
- `PP-UC03` [P2] Auto-approved claims pay out without manual approval (PP-R08, PP-R11)
  - Given a pull payment with auto-approve claims, when a claim succeeds, then the payout is created awaiting payment not approval

## payouts (PO) - Payouts that move funds to claim destinations or refund recipients, moving through approval and payment states.
- **Payout**: id, store_id, pull_payment_id, destination, payout_method_id, original_amount, original_currency, payout_amount, payout_currency, state, revision, payment_proof, metadata, date
- States Payout: awaiting_approval -> awaiting_payment -> in_progress -> completed | cancelled
- `PO-R01` A payout is created for a pull payment claim or an invoice refund with destination, payout method, original and payout amounts and currencies.
- `PO-R02` Payouts start awaiting-approval unless auto-approved, then move to awaiting-payment once approved or scheduled.
- `PO-R03` A payout awaiting payment can be marked in-progress when payment begins and completed only with a payment proof such as a transaction id or Lightning payment hash.
- `PO-R04` A payout awaiting approval can be cancelled; cancelled payouts never reach payment.
- `PO-R05` Payout amounts and currencies are distinct from the pull payment currency when a rate conversion applies, and are rounded to the payout currency digits.
- `PO-R06` Refund payouts are created by the invoice refund flow with auto-approve behavior controlled by the refund variant.
- `PO-R07` Payout state changes increment a revision counter so concurrent updates are detected.
- `PO-R08` Only payouts of the owning store can be viewed or modified by store-scoped actors.

**Stories:**
- `PO-UC01` [P1] Merchant approves a pending payout and marks it paid (PO-R02, PO-R03, PO-R07)
  - Given an awaiting-approval payout, when the merchant approves it, then it becomes awaiting-payment
  - Given an awaiting-payment payout, when payment proof is recorded, then it becomes completed
- `PO-UC02` [P2] Merchant cancels an unwanted payout (PO-R04)
  - Given an awaiting-approval payout, when cancelled, then its state is cancelled and it cannot be paid
- `PO-UC03` [P2] Refund payout pays the invoice payer (PO-R01, PO-R06)
  - Given a refundable invoice, when a refund is issued, then a payout is created whose destination is provided by the claimer

## payment_requests (PR) - Payment request collection goals that aggregate contributions from invoices paid by contributors.
- **PaymentRequest**: id, store_id, amount, currency, status, expirable, expiry, archived, allow_custom_payment_amounts, form_id, form_response, description, email
- States PaymentRequest: pending -> processing -> completed | expired
- `PR-R01` A payment request starts pending and becomes processing once paid contributions reach the requested amount, then completed once settled contributions reach it.
- `PR-R02` An expirable payment request past its expiry becomes expired; moving the expiry to the future returns it to pending and completed requests never regress.
- `PR-R03` Contributions are computed by summing payments of invoices linked to the request, converted into the request currency.
- `PR-R04` Paying a request creates or reuses a pending invoice for the remaining amount due; invoice state changes drive request status recomputation.
- `PR-R05` Archiving hides the request without changing its status or contribution accounting.
- `PR-R06` A request may require a form whose response is stored on the request before payment proceeds.
- `PR-R07` Custom payment amounts are allowed only when the request enables them.

**Stories:**
- `PR-UC01` [P1] Contributors pay a payment request until it completes (PR-R01, PR-R03, PR-R04)
  - Given a pending payment request, when invoice payments cover the amount, then status becomes processing
  - Given contributions fully settled, when status is recomputed, then the request becomes completed
- `PR-UC02` [P2] Payment request expires unpaid (PR-R02)
  - Given an expirable request past expiry without full payment, when recomputed, then it becomes expired
  - Given an expired request whose expiry is extended, when recomputed, then it returns to pending
- `PR-UC03` [P3] Contributor submits request form then pays (PR-R06, PR-R07)
  - Given a request with a form, when a contributor submits responses and pays, then the form response is stored on the request

## stores (ST) - Merchant store configuration covering currencies, payment method criteria, checkout appearance, rates and lifecycle.
- **Store**: id, name, website, default_currency, invoice_expiration, monitoring_expiration, payment_tolerance, speed_policy, redirect_automatically, lazy_payment_methods, allow_zero_amount_invoices, no_active_user, archived
- **StorePaymentMethodCriteria**: id, store_id, payment_method_id, currency_code, amount, above
- `ST-R01` A store defines a default currency, invoice and monitoring expirations, payment tolerance, speed policy and checkout defaults used when invoice-level options are absent.
- `ST-R02` Payment method criteria enable or disable a payment method per store by comparing invoice amount in a currency against a threshold, with an above flag selecting the comparison direction.
- `ST-R03` Zero-amount invoices are rejected unless the store enables them; top-up invoices are exempt.
- `ST-R04` Checkout appearance settings control branding color, logo and CSS URLs, receipt options, celebration and sound feedback.
- `ST-R05` Excluded payment methods are filtered out of every invoice checkout for the store.
- `ST-R06` Store rate settings define a primary and optional fallback exchange with spread and scripting; the configured spread widens the bid-ask rate used for crypto amounts.
- `ST-R07` A store marked as having no active user rejects invoice creation entirely.
- `ST-R08` The store creator receives a role granting all store permissions; removing the last user holding store-modify permission is blocked.

**Stories:**
- `ST-UC01` [P1] Merchant configures payment methods and currencies for the store (ST-R01, ST-R02, ST-R05)
  - Given a store, when a payment method criterion matches an invoice amount, then that payment method is offered at checkout
  - Given an excluded payment method, when an invoice is created, then the method never appears
- `ST-UC02` [P2] Merchant customizes checkout appearance (ST-R04)
  - Given checkout appearance settings, when saved, then invoices render with the configured branding
- `ST-UC03` [P3] Store without active users cannot invoice (ST-R07, ST-R08)
  - Given a store with no active user, when an invoice is created, then creation fails with a disabled-store error

## access_control (AC) - Server and store authorization built on permission sets attached to store roles, store membership and scoped API keys.
- **User**: id, email, is_server_admin
- **StoreRole**: id, store_id, role_name, permissions
- **UserStore**: user_id, store_id, role_id
- **APIKey**: id, store_id, permissions, label
- `AC-R01` Server-level permissions require the ServerAdmin role; non-admins are denied server-scoped actions.
- `AC-R02` A store-scoped permission is granted when the user is a member of that store and their role permission set contains the permission.
- `AC-R03` API keys carry an explicit permission set optionally restricted to a store scope; usage of each permission is recorded.
- `AC-R04` Store roles are defined per store with a named permission list; global server roles exist separately from store roles.
- `AC-R05` Removing the last store member holding the store-modify permission is blocked to prevent orphaned stores.
- `AC-R06` Users join a store through invitations and lose access when their membership is removed.
- `AC-R07` The unrestricted permission bypasses store-level permission checks for the scoped store.

**Stories:**
- `AC-UC01` [P1] Store member performs an action allowed by their role (AC-R02, AC-R04)
  - Given a store member whose role includes create-invoice, when they create an invoice, then the action is authorized
  - Given a store member without manage-store-settings, when they change settings, then it is denied
- `AC-UC02` [P1] API client calls store endpoints with scoped key (AC-R03, AC-R07)
  - Given an API key scoped to one store, when it calls another store's endpoint, then access is denied
- `AC-UC03` [P2] Merchant removes a store member (AC-R05, AC-R06)
  - Given the last member with modify-store-settings permission, when removal is attempted, then it is blocked
  - Given a regular member, when removed, then their store access ends

## webhooks (WH) - Store webhook subscriptions that deliver signed event notifications with retry and manual redelivery.
- **WebhookSubscription**: id, store_id, url, secret, active, automatic_redelivery, authorized_events
- **WebhookDelivery**: id, webhook_id, event_type, event_payload, status, http_code, error_message, delivery_time, is_redelivery, original_delivery_id
- `WH-R01` Webhook subscriptions belong to a store and authorize either all events or an explicit list of event types.
- `WH-R02` Invoice, payment request, payout and pending-transaction events are published to matching active subscriptions of the event's store.
- `WH-R03` Each delivery is an HTTP POST of the JSON event body with a BTCPay-Sig header carrying the hex HMAC-SHA256 of the body keyed by the subscription secret.
- `WH-R04` A delivery is recorded HttpSuccess on a 2xx response, HttpError on any other HTTP status and Failed on transport errors.
- `WH-R05` Automatic redelivery retries failed deliveries on 5xx, 408, 429 or missing HTTP code with delays of 10 seconds, 1 minute then 10 minutes repeated, only while automatic redelivery is enabled.
- `WH-R06` Deliveries for the same subscription are processed serially so events arrive in emission order.
- `WH-R07` Manual redelivery creates a new delivery for the same event marked as redelivery referencing the original delivery.
- `WH-R08` Stored delivery request payloads are pruned to the event type to bound storage of sensitive payload data.
- `WH-R09` Subscription secrets are capped at 64 characters and the subscription must be active for events to be delivered.

**Stories:**
- `WH-UC01` [P1] Invoice event triggers signed webhook delivery (WH-R02, WH-R03, WH-R04)
  - Given an active subscription authorized for invoice events, when an invoice is paid, then a POST with BTCPay-Sig signature is sent
  - Given the endpoint returns 500, when delivery completes, then status is HttpError and retry is scheduled
- `WH-UC02` [P2] Failed delivery is automatically retried (WH-R05)
  - Given automatic redelivery enabled, when a delivery fails with 503, then a redelivery is attempted after 10 seconds
  - Given a delivery fails with 400, when evaluated, then no automatic retry occurs
- `WH-UC03` [P3] Merchant manually redelivers an event (WH-R07)
  - Given a past delivery, when redelivered manually, then a new delivery is created referencing the original

## Non-functional
- `NF01` Monetary values use decimal precision, prices are clamped between zero and a maximum amount and are rounded to the currency significant digits at creation.
- `NF02` All invoice, pull payment and payout resources are scoped to a store, and store-scoped permissions never cross store boundaries.
- `NF03` Invoice updates are concurrency-safe via optimistic locking that retries a bounded number of times before failing.
- `NF04` Webhook deliveries are serialized per subscription so events reach each endpoint in emission order.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream btcpayserver/btcpayserver at commit 1686771dd5af8522caf2b621834cbe1d53198fe4 on the master branch.
- `A02` Coverage focuses on the invoice, pull payment, payout, payment request, store, authorization and webhook subsystems; wallet and Lightning internals are deliberately excluded.
- `A03` Webhooks are a bundled plugin in this repository, so they are treated as part of the core behavioral surface.

## Constraints
- **team**: upstream community (btcpayserver maintainers)
- **deadline**: na: community-driven project, no fixed delivery deadline
- **budget_monthly**: na: MIT open-source project; hosting costs borne by self-hosters
- **infra_allowed**: ['postgresql', 'docker containers', 'nbxplorer', 'bitcoin and lightning nodes', 'linux hosts']
- **infra_forbidden**: ['mongodb', 'kafka', 'rabbitmq', 'elasticsearch', 'mysql']

## Technical plan
- **language**: C# on ASP.NET Core
- **persistence**: PostgreSQL via EF Core (Npgsql) plus Dapper for hot queries
- **chain_access**: NBXplorer for on-chain tracking and Lightning node clients for off-chain payments
- **extensibility**: bundled plugin system (webhooks ship as a plugin)
- **deployment**: single Docker container plus postgres and NBXplorer sidecars
- `D01` Invoice lifecycle is a status plus exception_status pair driven by an InvoiceWatcher reacting to payment events and deadlines
  - because: payments arrive asynchronously from chain and Lightning watchers; transitions must be re-evaluated rather than written directly (INV-R07..INV-R13)
  - rejected: direct state writes on payment callbacks
  - accepted_loss: status is only as fresh as the last watcher evaluation
  - revisit_when: payment sources become synchronous webhooks only
- `D02` Top-up invoices are created with price zero and adopt the net amount of their first positive payment
  - because: they fund pull payment balances and fiat refunds without a preset amount (PP-R12, INV-R01)
  - rejected: requiring an amount upfront like standard invoices
  - accepted_loss: the invoice price is unknown until paid
  - revisit_when: pull payment funding moves to a different mechanism
- `D03` Authorization is permission-set based: per-store roles carry permission lists, API keys carry scoped permission sets, and the last store-modify holder cannot be removed
  - because: merchants delegate access without sharing credentials, and stores must never be orphaned (AC-R02..AC-R05, NF02)
  - rejected: a single global admin flag per user
  - accepted_loss: every endpoint must resolve the caller's effective permission set
  - revisit_when: fine-grained per-resource ACLs are required
- `D04` Webhooks are a bundled plugin delivering serialized, HMAC-SHA256-signed HTTP POSTs per subscription
  - because: merchants need ordered, verifiable event delivery without running extra infrastructure (WH-R03..WH-R07, NF04)
  - rejected: a separate message broker for outbound events
  - accepted_loss: delivery is at-least-once with application-level ordering per subscription
  - revisit_when: delivery volume demands broker-backed fan-out

## Data model
- **Invoice**: id: uuid, store_id: ref, type: enum, status: enum, exception_status: enum, currency: string, price: decimal, tax_included: bool, payment_tolerance: decimal, expiration_time: int, monitoring_expiration: int, speed_policy: enum, default_payment_method: string, redirect_automatically: bool, lazy_payment_methods: bool, archived: bool, metadata: json, payment_methods: json
  - store_id -> Store (many-to-one)
  - invoice_id -> Payment (one-to-many)
- **Payment**: id: uuid, invoice_id: ref, payment_method: enum, status: enum, received_amount: decimal, invoice_paid_amount_net: decimal, invoice_paid_amount_gross: decimal, received_time: timestamp
  - invoice_id -> Invoice (many-to-one)
- **PullPayment**: id: uuid, store_id: ref, name: string, description: text, currency: string, amount: decimal, divisibility: int, minimum_claim: decimal, starts_at: timestamp, expires_at: timestamp, archived: bool, auto_approve_claims: bool, supported_payout_methods: list, bolt11_expiration: int, view_link: string
  - store_id -> Store (many-to-one)
  - pull_payment_id -> Payout (one-to-many)
- **Payout**: id: uuid, store_id: ref, pull_payment_id: ref, destination: string, payout_method_id: string, original_amount: decimal, original_currency: string, payout_amount: decimal, payout_currency: string, state: enum, revision: int, payment_proof: string, metadata: json, date: timestamp
  - store_id -> Store (many-to-one)
  - pull_payment_id -> PullPayment (many-to-one)
- **PaymentRequest**: id: uuid, store_id: ref, amount: decimal, currency: string, status: enum, expirable: bool, expiry: timestamp, archived: bool, allow_custom_payment_amounts: bool, form_id: ref, form_response: json, description: text, email: string
  - store_id -> Store (many-to-one)
- **Store**: id: uuid, name: string, website: string, default_currency: string, invoice_expiration: int, monitoring_expiration: int, payment_tolerance: decimal, speed_policy: enum, redirect_automatically: bool, lazy_payment_methods: bool, allow_zero_amount_invoices: bool, no_active_user: bool, archived: bool
  - store_id -> Invoice (one-to-many)
  - store_id -> PullPayment (one-to-many)
  - store_id -> Payout (one-to-many)
  - store_id -> PaymentRequest (one-to-many)
  - store_id -> StorePaymentMethodCriteria (one-to-many)
  - store_id -> StoreRole (one-to-many)
  - store_id -> UserStore (one-to-many)
  - store_id -> APIKey (one-to-many)
  - store_id -> WebhookSubscription (one-to-many)
- **StorePaymentMethodCriteria**: id: uuid, store_id: ref, payment_method_id: string, currency_code: string, amount: decimal, above: bool
  - store_id -> Store (many-to-one)
- **User**: id: uuid, email: string, is_server_admin: bool
  - user_id -> UserStore (one-to-many)
- **StoreRole**: id: uuid, store_id: ref, role_name: string, permissions: list
  - store_id -> Store (many-to-one)
  - role_id -> UserStore (one-to-many)
- **UserStore**: user_id: ref, store_id: ref, role_id: ref
  - user_id -> User (many-to-one)
  - store_id -> Store (many-to-one)
  - role_id -> StoreRole (many-to-one)
- **APIKey**: id: uuid, store_id: ref, permissions: list, label: string
  - store_id -> Store (many-to-one)
- **WebhookSubscription**: id: uuid, store_id: ref, url: string, secret: string, active: bool, automatic_redelivery: bool, authorized_events: list
  - store_id -> Store (many-to-one)
  - webhook_id -> WebhookDelivery (one-to-many)
- **WebhookDelivery**: id: uuid, webhook_id: ref, event_type: string, event_payload: json, status: enum, http_code: int, error_message: string, delivery_time: timestamp, is_redelivery: bool, original_delivery_id: ref
  - webhook_id -> WebhookSubscription (many-to-one)
  - original_delivery_id -> WebhookDelivery (many-to-one)

## Contracts
- Contract `greenfield_invoices_api` [http] invoices -> btcpay api clients -> btcpay web ui (INV-R01, INV-R02, INV-R05, INV-R07, INV-R10, INV-R12, INV-R14)
  - idempotency: Invoice creation is idempotent per caller key; updates use optimistic locking with bounded retries (INV-R02, NF03)
- Contract `pull_payments_api` [http] pull_payments -> btcpay api clients -> btcpay customers (PP-R02, PP-R04, PP-R05, PP-R06, PP-R08, PP-R10, PP-R12)
  - idempotency: Claims validate remaining balance, minimum claim, supported methods and destination dedup before creating a payout (PP-R04..PP-R08)
- Contract `payouts_api` [http] payouts -> btcpay api clients -> btcpay web ui (PO-R01, PO-R02, PO-R03, PO-R04, PO-R05, PO-R08)
  - idempotency: Payout state changes increment a revision counter so concurrent updates are detected (PO-R07)
- Contract `payment_requests_api` [http] payment_requests -> btcpay api clients -> btcpay customers (PR-R01, PR-R03, PR-R04, PR-R06, PR-R07)
  - idempotency: Contributions are derived by summing linked invoice payments; paying reuses a pending invoice for the remaining amount (PR-R03, PR-R04)
- Contract `store_admin_api` [http] stores -> btcpay web ui -> server admins (ST-R01, ST-R02, ST-R03, ST-R05, ST-R07, ST-R08)
  - idempotency: na: request/response administration endpoints
- Contract `chain_payment_events` [event] nbxplorer -> invoices (INV-R07, INV-R08, INV-R09, INV-R10, INV-R11)
  - idempotency: Payment detection feeds the InvoiceWatcher, which re-evaluates coverage, expiration and monitoring deadlines idempotently (INV-R07..INV-R11)
  - on_failure: Unconfirmed or late payments leave the invoice in its current state; expired invoices that later get paid keep expired status with a paid-late exception (INV-R08)
- Contract `webhook_delivery` [event] webhooks -> merchant webhook endpoints (WH-R02, WH-R03, WH-R04, WH-R05, WH-R06, WH-R07, WH-R08)
  - idempotency: Deliveries are serialized per subscription so events arrive in emission order; redelivery creates a new delivery referencing the original (WH-R06, WH-R07)
  - on_failure: Automatic redelivery retries on 5xx, 408, 429 or missing HTTP code with 10s/1m/10m backoff; deliveries record HttpSuccess, HttpError or Failed (WH-R04, WH-R05)
- Contract `checkout_screen` [screen] invoices -> btcpay customers (INV-R05, ST-R02, ST-R05)
  - idempotency: na: checkout renders payment methods filtered by store criteria and invoice state (INV-R05, ST-R02, ST-R05)

---
Gate status: OK
