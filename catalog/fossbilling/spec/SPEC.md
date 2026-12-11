# Spec (generated; do not edit)

**Billing platform where clients buy products through a cart, pay issued invoices by gateway or credit, and renew subscriptions while staff manage orders and support tickets.**  (size M)

**Users:** admin: Staff member with module permissions who manages products, orders, invoices, clients, gateways and tickets; client: Registered customer who checks out, pays invoices, manages orders and opens support tickets; guest: Unauthenticated visitor who can create tickets and view shared documents via hash links; cron: Scheduled job runner that suspends expired orders, sends reminders, generates renewal invoices and closes stale tickets

**Scope:** product catalog with types mapped to service modules, payment periods, setup modes, stock and addons; cart checkout that creates orders and invoices atomically with promo and stock validation; order lifecycle pending setup through active, suspended, canceled with renewal, addon and cancel-request flows; invoice drafts, issuance with sequential numbering, payment, reminders, refunds as credit notes, void and reissue; client accounts with groups, balances and credit, currency and tax flags, password reset; payment gateways with transactions, clearing settlement, refunds, subscriptions and saved payment methods; support tickets with messages, notes, ratings, secrets and auto-close

**Out of scope:** service module internals (hosting, VPS, domain registrar, downloadable delivery) beyond order lifecycle hooks; theme rendering, Twig templates, PDF layout details and email template editing; API authentication internals, CSRF handling and permission enforcement mechanics; extension marketplace, module installer and custom page builder; accounting journal exports beyond the internal invoice event journal

## products (PRD) - Product catalog with service-module types, payment periods and prices, setup modes, stock control, addons and promo codes.
- **Product**: id, title, slug, description, type, status, active, hidden, is_addon, setup, category_id, form_id, unit, stock_control, quantity_in_stock, suspension_grace_days, allow_quantity_select, plugin, config
- **ProductPayment**: id, type, once_price, once_setup_price
- **ProductPaymentPeriod**: id, product_payment_id, code, price, setup_price, enabled, sort_order
- **Promo**: id, code, type, value, recurring, once_per_client, max_uses, used, start_at, end_at, client_groups, stacking
- `PRD-R01` Product types are fixed values mapped to service modules, including custom, license, addon, domain, downloadable, hosting, vps and apikey.
- `PRD-R02` Payment types are free, once and recurrent; recurrent products expose billing periods each with its own price, setup price and enabled flag.
- `PRD-R03` Setup mode is after_order, after_payment or manual and decides when provisioning runs relative to payment.
- `PRD-R04` Products carry status enabled or disabled plus active and hidden flags that control storefront visibility and checkout eligibility.
- `PRD-R05` Stock-controlled products decrement quantity atomically at order creation; only never-activated reservations are released on cancellation.
- `PRD-R06` Addon products require an existing master order group and validate their config against the product form.
- `PRD-R07` A promo is absolute or percentage, optionally recurring, restricted by active window, maximum uses, once-per-client and client groups.
- `PRD-R08` Promo usage increments atomically and fails when max uses is reached; each redemption records a checkout or renewal phase.
- `PRD-R09` Checkout rejects disabled products, invalid billing periods and insufficient stock.
- `PRD-R10` Price overrides are a server-side staff mechanism; client-submitted override fields are stripped before pricing.

**Stories:**
- `PRD-UC01` [P1] Client adds a recurrent product with a billing period to the cart (PRD-R02, PRD-R09)
  - Given a recurrent product with monthly and yearly periods enabled, when the client selects monthly, then the cart line stores that period and price
  - Given a disabled product, when the client checks out, then the order creation is rejected
- `PRD-UC02` [P1] Client applies a promo code at checkout (PRD-R07, PRD-R08)
  - Given an active percentage promo within its window and use limit, when the client applies it, then the cart total reflects the discount and usage is reserved
  - Given a promo already used once by this client with once-per-client set, when applied again, then it is rejected
- `PRD-UC03` [P2] Staff creates a stock-controlled product and orders deplete it (PRD-R05)
  - Given a product with stock control and 5 units, when an order for 6 units is created, then it is rejected as out of stock
  - Given 5 units in stock, when two orders for 3 units race, then only one succeeds

## orders (ORD) - Order lifecycle from cart checkout through provisioning, renewal, suspension, cancellation and scheduled batch jobs.
- **Order**: id, client_id, product_id, form_id, promo_id, promo_recurring, promo_used, group_id, group_master, invoice_option, title, currency, unpaid_invoice_id, service_id, service_type, period, quantity, unit, price, discount, status, config, expires_at, suspended_at
- **OrderMeta**: id, order_id, name, value
- **OrderStatus**: id, order_id, status, notes
- **ClientOrderCancelRequest**: id, order_id, client_id, type, reason, status
- **Cart**: id, session_id, currency_id, promo_id
- **CartProduct**: id, cart_id, product_id, config, price
- States Order: pending_setup -> active | failed_setup | failed_renew | active -> suspended -> active | active -> canceled | suspended -> canceled | pending_setup -> canceled
- States ClientOrderCancelRequest: pending -> accepted | stopped | withdrawn
- `ORD-R01` Order statuses are pending_setup, failed_setup, failed_renew, active, canceled and suspended.
- `ORD-R02` A new order starts as pending_setup with a unique group_id; the first order of a group is marked group_master and addons join the master's group.
- `ORD-R03` Addon products require a group_id that resolves to an existing master order of the same client.
- `ORD-R04` Order currency resolves from explicit data, then the client profile currency, then the default currency, and the price converts through the configured rate unless overridden.
- `ORD-R05` Checkout validates promo eligibility, stock availability and enabled products inside one transaction before creating orders and the invoice.
- `ORD-R06` Activation delegates to the service module for the product's service type and is a no-op for already active orders unless forced.
- `ORD-R07` Suspension, unsuspension, cancellation and uncancellation are lifecycle actions dispatched to the order's service module under a per-order lock.
- `ORD-R08` A client cancel request is pending until staff accepts it; type immediate cancels now while end_of_period requires the order to have an expiry date.
- `ORD-R09` The cron batch suspends active orders whose expires_at passed, skipping orders with pending payments or scheduled cancellations.
- `ORD-R10` When enabled, the cron batch cancels suspended orders older than the configured grace days and deletes stale unpaid pending_setup orders with their draft invoices.
- `ORD-R11` Scheduled cancellations marked for period end are finalized when expires_at passes regardless of suspension grace periods.
- `ORD-R12` Renewing an order generates a renewal invoice; a merge-renewals setting can combine several orders of one client into a single invoice.
- `ORD-R13` Abandoned carts older than 7 days are deleted by cron; staff baskets are exempt.

**Stories:**
- `ORD-UC01` [P1] Client checks out a cart and receives orders plus an invoice (ORD-R04, ORD-R05, ORD-R02)
  - Given a cart with one recurrent product and a valid promo, when the client checks out, then orders are created as pending_setup and an unpaid invoice is issued
  - Given an empty cart, when checkout runs, then it is rejected
  - Given insufficient stock for the requested quantity, when checkout runs, then it fails inside the transaction and nothing is created
- `ORD-UC02` [P1] Cron suspends expired orders and later cancels long-suspended ones (ORD-R09, ORD-R10, ORD-R11)
  - Given an active order past expires_at with no pending payment, when the suspend batch runs, then the order becomes suspended with a reason
  - Given a suspended order older than the configured days, when the cancel batch runs with the option enabled, then the order is canceled
  - Given an order marked cancel-at-period-end, when expires_at passes, then it is canceled even inside the suspension grace window
- `ORD-UC03` [P1] Client requests cancellation and staff reviews it (ORD-R08, ORD-R07)
  - Given an active order, when the client creates an end_of_period cancel request, then it stays pending until staff accepts
  - Given a pending request, when the client withdraws it, then its status becomes withdrawn
  - Given staff accepts an immediate request, when the action runs, then the order is canceled through its service module
- `ORD-UC04` [P2] Admin activates an order and its addons (ORD-R06, ORD-R03)
  - Given a pending_setup order paid via invoice, when activation runs, then the service module provisions it and status becomes active
  - Given an addon order whose parent is not yet active, when activation is attempted, then it is deferred until the parent activates

## invoices (INV) - Invoice drafts, issuance with sequential numbering, payment and credit settlement, reminders, refunds as credit notes, void and reissue.
- **Invoice**: id, client_id, serie, nr, hash, currency, currency_rate, credit, base_income, base_refund, base_refund_tax, refund, status, issued, subscription_payment_draft, credit_note_for_invoice_id, debit_note_for_invoice_id, replaces_invoice_id, replaced_by_invoice_id, gateway_id, taxname, taxrate, due_at, reminded_at, paid_at, hash_expires_at
- **InvoiceItem**: id, invoice_id, rel_id, type, task, status, title, price, quantity, unit, taxed
- **InvoiceEvent**: id, invoice_id, type, extra
- **Transaction**: id, invoice_id, client_id, gateway_id, txn_id, type, status, txn_status, amount
- **InvoiceCredit**: id, client_id, invoice_id, amount
- States Invoice: unpaid -> paid | refunded | canceled | unpaid -> canceled | paid -> refunded
- States InvoiceItem: pending_payment -> pending_setup -> queued -> executed | failed
- States Transaction: received -> approved -> processing -> processed | error
- `INV-R01` Invoice statuses are unpaid, paid, refunded and canceled; the issued flag distinguishes a draft from an issued document.
- `INV-R02` Only issued or unpaid invoices can be issued; first issuance requires the unpaid status while re-issuing an issued invoice is idempotent.
- `INV-R03` The invoice number is claimed at issuance from the system invoice_starting_number counter with the configured series and zero padding, inside the issuance transaction.
- `INV-R04` Issuance freezes the seller and buyer party snapshot onto the invoice and records an issued journal event atomically.
- `INV-R05` A recorded payment must be at least the expected total minus 0.01; overpayments above 1.00 are accepted but logged as possibly misdirected.
- `INV-R06` Marking an invoice paid executes its pending item tasks such as activate, renew and void through the linked order.
- `INV-R07` Client account credit can settle an issued unpaid invoice automatically but never pays deposit-type invoices.
- `INV-R08` Only paid invoices can be refunded, and a refund creates a linked credit-note invoice; money returns via gateway or to client credit, never both.
- `INV-R09` Canceling voids only issued unpaid invoices, detaches their transactions without deleting them, and releases reserved promo redemptions and stock.
- `INV-R10` Reissue cancels an issued unpaid invoice and creates a replacement with a new number; credit and debit notes cannot be reissued and an invoice can be reissued only once.
- `INV-R11` Invoice item tasks progress pending_payment to pending_setup to queued to executed or failed, driving order provisioning after payment.
- `INV-R12` Unpaid issued invoices receive reminders before and after the due date at configured day intervals, claimed atomically via reminded_at at most once per day and skipped while a bank debit is clearing.
- `INV-R13` Cron generates renewal invoices for soon-expiring active orders and issues them with client credits applied.
- `INV-R14` Invoice access for guests uses a unique hash with a computed expiration that can be extended; the hash also gates PDF download and payment.
- `INV-R15` Deleting an invoice is refused when it is issued, paid-linked or referenced by live orders unless admin override rules pass.

**Stories:**
- `INV-UC01` [P1] System issues a draft invoice and the client pays it (INV-R02, INV-R03, INV-R04, INV-R05, INV-R06)
  - Given an unpaid draft invoice, when it is issued, then it receives the next sequential number, a party snapshot and an issued journal event
  - Given an issued unpaid invoice, when a payment covering the balance arrives, then the invoice becomes paid and pending item tasks execute
  - Given a payment short by more than 0.01, when it is recorded, then it is rejected
- `INV-UC02` [P1] Admin refunds a paid invoice to client credit (INV-R08, INV-R10)
  - Given a paid invoice, when admin refunds it to credit, then a credit-note invoice is created and the amount lands in the client's balance
  - Given an unpaid issued invoice, when admin tries to refund it, then it is rejected; cancel or reissue applies instead
- `INV-UC03` [P1] Cron sends payment reminders for due invoices (INV-R12)
  - Given an unpaid issued invoice 5 days before due, when the reminder batch runs at the configured interval, then one reminder email is sent and reminded_at is set
  - Given the same invoice reminded today already, when the batch runs again, then no duplicate reminder is sent
  - Given a bank debit still clearing for the invoice, when the batch runs, then no reminder is sent
- `INV-UC04` [P2] Admin reissues an unpaid invoice with corrections (INV-R09, INV-R10)
  - Given an issued unpaid invoice, when admin reissues it, then the original is canceled and a replacement with a new number carries the corrected lines
  - Given a credit note invoice, when reissue is attempted, then it is rejected

## clients (CLT) - Client accounts with groups, balances and credit, currency and tax flags, signup confirmation and password reset.
- **Client**: id, email, password_hash, name, first_name, last_name, company, status, currency, group_ids, taxable, document_number, custom_fields, email_approved
- **ClientGroup**: id, name, description
- **ClientGroupMembership**: client_id, group_id
- **ClientBalance**: id, client_id, type, amount, description
- **ClientPasswordReset**: id, client_id, hash, ip, created_at
- States Client: active -> suspended -> active | suspended -> canceled | active -> canceled
- `CLT-R01` Client statuses are active, suspended and canceled.
- `CLT-R02` Client email must be unique across the system.
- `CLT-R03` Clients belong to groups that gate promo availability and module access.
- `CLT-R04` Client balance is the sum of balance entries; funds are added through gateway payments or admin credit.
- `CLT-R05` Account credit pays issued unpaid invoices but is never applied to deposit-type invoices.
- `CLT-R06` Password reset links are single-use hashes valid for 15 minutes and then pruned.
- `CLT-R07` The taxable flag decides whether a client's invoice lines carry tax.
- `CLT-R08` Client currency is set from the first checkout currency and checkout rejects a cart currency that differs from the profile currency.
- `CLT-R09` Email changes and signup may require confirmation through a hashed link before taking effect.
- `CLT-R10` Deleting a client removes or detaches their orders, invoices, tickets and balances under lifecycle locks.

**Stories:**
- `CLT-UC01` [P1] Client signs up and confirms email before ordering (CLT-R02, CLT-R09)
  - Given a new email, when the client signs up, then an account is created pending email confirmation
  - Given the confirmation hash link, when opened, then the email is approved
  - Given an already registered email, when signup is attempted, then it is rejected
- `CLT-UC02` [P1] Client uses account credit to pay an invoice automatically (CLT-R04, CLT-R05)
  - Given a client with positive balance and an issued unpaid invoice, when credits are applied, then the invoice is paid without a gateway call
  - Given a deposit-type invoice, when credits are applied, then the balance is untouched
- `CLT-UC03` [P2] Client resets a forgotten password (CLT-R06)
  - Given a valid reset hash within 15 minutes, when the client submits a new password, then the reset succeeds
  - Given an expired or reused hash, when submitted, then it is rejected as expired

## gateways (GAT) - Payment gateways, transaction lifecycle and settlement, gateway refunds, subscriptions and saved payment methods.
- **PayGateway**: id, title, plugin, environment, visibility
- **PayGatewayProduct**: id, gateway_id, product_id
- **Transaction**: id, invoice_id, client_id, gateway_id, txn_id, type, status, txn_status, amount, currency, created_at, updated_at
- **GatewayChargeAttempt**: id, invoice_id, gateway_id, status, provider_object_id
- **GatewayRefundAttempt**: id, invoice_id, gateway_id, status, fingerprint, refund_id
- **PayGatewayCustomer**: id, client_id, gateway_id, token
- **Subscription**: id, client_id, gateway_id, sid, rel_type, rel_id, period, amount, currency, status
- States Transaction: received -> approved -> processing -> processed | error
- States Subscription: active -> canceled | active -> past_due
- `GAT-R01` Pay gateways are admin-configured providers with plugin, environment and per-product visibility; credentials are stored server-side.
- `GAT-R02` Transactions move through received, approved, processing and processed or error, with a separate gateway completion flag.
- `GAT-R03` Gateway receipts are deduplicated by provider object id so a replayed webhook does not record the payment twice.
- `GAT-R04` A clearing transaction settles atomically: it validates the invoice is unpaid or paid and the amount covers the balance before marking paid.
- `GAT-R05` A gateway refund first creates a pending attempt with a fingerprint of invoice, lines and amount; it blocks further refunds until reconciled by refund id or dismissed by admin.
- `GAT-R06` Subscription status updates apply only when the gateway sid and gateway id match the stored link.
- `GAT-R07` Subscription cancellation is immediate or at period end and is confirmed either by a matching gateway callback or by admin action.
- `GAT-R08` A subscription renewal generates a fresh invoice for the linked order through the invoice service.
- `GAT-R09` Saved payment methods enable off-session charges and autopay; free renewing orders may redirect the client to set up autopay.

**Stories:**
- `GAT-UC01` [P1] Client pays an invoice through a gateway and the payment settles (GAT-R02, GAT-R03, GAT-R04)
  - Given an unpaid issued invoice, when the gateway confirms payment, then a transaction is recorded and the invoice becomes paid
  - Given the same webhook delivered twice, when processed again, then no duplicate payment is recorded
  - Given a clearing payment for an already paid invoice, when settlement runs, then the state check decides whether to accept it
- `GAT-UC02` [P1] Admin refunds a gateway payment and reconciles it (GAT-R05, INV-R08)
  - Given a paid invoice with a gateway payment, when admin initiates a refund, then a pending refund attempt is created and the gateway is called inside the credit-note transaction
  - Given a pending refund attempt, when another refund is requested, then it is rejected until the attempt is reconciled or dismissed
- `GAT-UC03` [P2] Client manages a gateway subscription (GAT-R06, GAT-R07, GAT-R08)
  - Given an active subscription, when the client cancels at period end, then it stays active until the period expires
  - Given a subscription renewal callback, when processed, then a new invoice is generated for the order
  - Given a status callback with a mismatched sid, when applied, then it is ignored

## support (SUP) - Support tickets with client and guest access, messages, internal notes, ratings, secrets and auto-close.
- **SupportTicket**: id, client_id, support_helpdesk_id, subject, status, priority, rel_status, hash
- **SupportTicketMessage**: id, ticket_id, client_id, content, is_admin, created_at
- **SupportTicketNote**: id, ticket_id, admin_id, content
- **SupportTicketMessageRating**: id, message_id, rating
- **SupportTicketSecret**: id, ticket_id, kind, value, expires_at
- **Helpdesk**: id, title, priority, close_after
- States SupportTicket: open -> on_hold -> closed | open -> closed | on_hold -> open | closed -> open
- `SUP-R01` Ticket statuses are open, on_hold and closed, with open as the default.
- `SUP-R02` Creating a ticket requires subject, content and a helpdesk; guest creation is rate limited per IP.
- `SUP-R03` Clients see and act only on their own tickets while staff see all tickets.
- `SUP-R04` Closing a ticket sets status closed and rel_status complete; reopening is allowed when the ticket rules permit.
- `SUP-R05` On-hold tickets auto-close after the helpdesk's configured close_after hours without a new message.
- `SUP-R06` Ticket messages distinguish staff replies from client messages, support internal notes invisible to clients, and per-message ratings.
- `SUP-R07` Ticket secrets such as shared passwords are stored in dedicated expiring records, listed and deletable separately from messages.
- `SUP-R08` Helpdesk configuration defines priorities, the auto-close delay and whether guest or public ticket creation is enabled.
- `SUP-R09` Ticket maintenance expires old secrets and runs escalation and auto-close jobs on a schedule.

**Stories:**
- `SUP-UC01` [P1] Client opens a ticket and staff replies (SUP-R02, SUP-R03, SUP-R06)
  - Given a client with a valid helpdesk, when they create a ticket with subject and content, then a ticket in open status is created
  - Given an open ticket, when staff replies, then the message is stored as a staff message and the client is notified
  - Given another client, when they request the ticket by id, then access is denied
- `SUP-UC02` [P1] On-hold ticket auto-closes after the configured delay (SUP-R05, SUP-R04)
  - Given an on-hold ticket untouched beyond close_after hours, when maintenance runs, then the ticket becomes closed
  - Given an on-hold ticket with a recent reply, when maintenance runs, then it stays open
- `SUP-UC03` [P2] Guest creates and follows up a ticket via hash (SUP-R02, SUP-R08)
  - Given guest tickets enabled, when a guest submits subject and content, then a ticket is created and a hash is returned for follow-up
  - Given the ticket hash, when the guest replies, then the message is appended to that ticket only

## Non-functional
- `NF01` Monetary amounts are decimal strings in invoice and product period currency, converted to a base currency via configured rates for reporting.
- `NF02` Lifecycle mutations run under row or named locks with transactions so concurrent cron, gateway callbacks and admin actions cannot double-apply effects.
- `NF03` Invoice and order numbers are claimed from system counters inside the same transaction as issuance, never client-supplied.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream FOSSBilling/FOSSBilling at commit 308c963fefd6e011191ab767c5b15bf7f8c37b46 on branch main.
- `A02` License is Apache-2.0 per LICENSE and composer.json.
- `A03` Coverage targets core modules; third-party service and payment extension internals are out of scope.
- `A04` Staff is the actor name used for admin-side permissions; guest access is hash-based for tickets and invoices.

## Constraints
- **team**: FOSSBilling core team and community (fossbilling.org); self-hosted by hosting businesses
- **deadline**: na: continuously released open-source billing product, no fixed deadline
- **budget_monthly**: na: community-funded Apache-2.0 project, no tracked budget
- **infra_allowed**: ['PHP >= 8.3 with Symfony 7.4 components (console, event-dispatcher, messenger, mailer, http-client)', 'Doctrine ORM/DBAL over MySQL/MariaDB (pdo_mysql default)', 'PostgreSQL (pdo_pgsql) and SQLite (pdo_sqlite) drivers', 'cron.php CLI entry point and system cron', 'ipn.php gateway callback endpoint', 'SMTP email via Symfony Mailer; Docker and DDEV dev environments']
- **infra_forbidden**: ['MongoDB or document-store primary database', 'serverless deployment without cron and CLI access']

## Technical plan
- **backend**: PHP >= 8.3 custom application (src/) with Symfony 7.4 components and a module system in src/modules
- **database**: Doctrine ORM/DBAL; pdo_mysql (MySQL/MariaDB) default, pdo_pgsql and pdo_sqlite supported
- **jobs**: cron.php CLI entry driven by system cron; Symfony Messenger/event-dispatcher for invoice event journal
- **api**: REST-style endpoints plus ipn.php for payment gateway callbacks; Twig templates and hash-gated guest access
- **email**: Symfony Mailer over SMTP for invoices, reminders and ticket notifications
- **deploy**: Docker image and DDEV for development; single-server PHP deployment
- `D01` Product types map to service modules that own provisioning hooks
  - because: Each product type (hosting, VPS, domain) has different activate/suspend/cancel semantics; a module per type keeps lifecycle logic cohesive
  - rejected: A single generic provisioning pipeline - cannot express per-type side effects and locks
  - accepted_loss: Order lifecycle depends on module availability; unknown types cannot provision
  - revisit_when: Service types converge enough to share a common provisioning contract
- `D02` Invoice numbers are claimed from a system counter inside the issuance transaction
  - because: Sequential legal numbering must be atomic with issuance and never client-supplied (see NF03)
  - rejected: Client-provided or post-commit numbering - gaps, duplicates and races under concurrency
  - accepted_loss: Issuance transactions hold counter locks briefly
  - revisit_when: Multi-datacenter issuance makes a single counter a bottleneck
- `D03` Refunds are modeled as linked credit-note invoices rather than mutating the original
  - because: Issued invoices are legal documents; a credit note preserves the audit trail while returning money (see INV-R08)
  - rejected: Editing or deleting the paid invoice - destroys the fiscal record
  - accepted_loss: Refund reporting must join credit notes to originals
  - revisit_when: Regulatory changes require credit notes to carry additional structured fields
- `D04` Renewal invoicing is quote-based: cron collects expiring orders, merges by key and refuses issuance if the order set changed
  - because: Prices and eligibility may change between quote and issue; the quote check prevents billing a stale set (see INV-R13, ORD-R12)
  - rejected: Issuing directly from expiring orders - risks billing orders that were canceled or repriced meanwhile
  - accepted_loss: Renewal batch can abort and retry on the next cron run
  - revisit_when: Renewal volume makes aborted batches frequent
- `D05` Lifecycle mutations run under row or named locks with database transactions
  - because: Cron, gateway IPN callbacks and admin actions race on the same orders and invoices (see NF02)
  - rejected: Optimistic checks without locks - double-apply of payments, suspensions and provisioning
  - accepted_loss: Lock contention serializes some concurrent operations
  - revisit_when: Lock wait times appear in production metrics

## Data model
- **Client**: id: int, email: string, password_hash: string, name: string, first_name: string, last_name: string, company: string, status: string, currency: string, group_ids: list, taxable: bool, document_number: string, custom_fields: json, email_approved: bool
  - client_id -> ClientGroupMembership (one-to-many)
  - client_id -> ClientBalance (one-to-many)
  - client_id -> ClientPasswordReset (one-to-many)
  - client_id -> Order (one-to-many)
  - client_id -> Invoice (one-to-many)
  - client_id -> Transaction (one-to-many)
  - client_id -> Subscription (one-to-many)
  - client_id -> PayGatewayCustomer (one-to-many)
  - client_id -> SupportTicket (one-to-many)
  - client_id -> InvoiceCredit (one-to-many)
- **ClientGroup**: id: int, name: string, description: string
  - group_id -> ClientGroupMembership (one-to-many)
- **ClientGroupMembership**: client_id: int, group_id: int
  - client_id -> Client (many-to-one)
  - group_id -> ClientGroup (many-to-one)
- **ClientBalance**: id: int, client_id: int, type: string, amount: decimal, description: string
  - client_id -> Client (many-to-one)
- **ClientPasswordReset**: id: int, client_id: int, hash: string, ip: string, created_at: datetime
  - client_id -> Client (many-to-one)
- **Product**: id: int, title: string, slug: string, description: string, type: string, status: string, active: bool, hidden: bool, is_addon: bool, setup: string, category_id: int, form_id: int, unit: string, stock_control: bool, quantity_in_stock: int, suspension_grace_days: int, allow_quantity_select: bool, plugin: string, config: json
  - product_id -> ProductPayment (one-to-many)
  - product_id -> Order (one-to-many)
  - product_id -> CartProduct (one-to-many)
  - product_id -> PayGatewayProduct (one-to-many)
- **ProductPayment**: id: int, product_id: int, type: string, once_price: decimal, once_setup_price: decimal
  - product_id -> Product (many-to-one)
  - product_payment_id -> ProductPaymentPeriod (one-to-many)
- **ProductPaymentPeriod**: id: int, product_payment_id: int, code: string, price: decimal, setup_price: decimal, enabled: bool, sort_order: int
  - product_payment_id -> ProductPayment (many-to-one)
- **Promo**: id: int, code: string, type: string, value: decimal, recurring: bool, once_per_client: bool, max_uses: int, used: int, start_at: datetime, end_at: datetime, client_groups: list, stacking: string
  - promo_id -> Order (one-to-many)
  - promo_id -> Cart (one-to-many)
- **Order**: id: int, client_id: int, product_id: int, form_id: int, promo_id: int, promo_recurring: bool, promo_used: bool, group_id: int, group_master: bool, invoice_option: string, title: string, currency: string, unpaid_invoice_id: int, service_id: int, service_type: string, period: string, quantity: int, unit: string, price: decimal, discount: decimal, status: string, config: json, expires_at: datetime, suspended_at: datetime
  - client_id -> Client (many-to-one)
  - product_id -> Product (many-to-one)
  - promo_id -> Promo (many-to-one)
  - unpaid_invoice_id -> Invoice (many-to-one)
  - order_id -> OrderMeta (one-to-many)
  - order_id -> OrderStatus (one-to-many)
  - order_id -> ClientOrderCancelRequest (one-to-many)
  - rel_id -> Subscription (one-to-many)
- **OrderMeta**: id: int, order_id: int, name: string, value: string
  - order_id -> Order (many-to-one)
- **OrderStatus**: id: int, order_id: int, status: string, notes: string
  - order_id -> Order (many-to-one)
- **ClientOrderCancelRequest**: id: int, order_id: int, client_id: int, type: string, reason: string, status: string
  - order_id -> Order (many-to-one)
  - client_id -> Client (many-to-one)
- **Cart**: id: int, session_id: string, currency_id: int, promo_id: int
  - cart_id -> CartProduct (one-to-many)
  - promo_id -> Promo (many-to-one)
- **CartProduct**: id: int, cart_id: int, product_id: int, config: json, price: decimal
  - cart_id -> Cart (many-to-one)
  - product_id -> Product (many-to-one)
- **Invoice**: id: int, client_id: int, serie: string, nr: string, hash: string, currency: string, currency_rate: decimal, credit: decimal, base_income: decimal, base_refund: decimal, base_refund_tax: decimal, refund: decimal, status: string, issued: bool, subscription_payment_draft: bool, credit_note_for_invoice_id: int, debit_note_for_invoice_id: int, replaces_invoice_id: int, replaced_by_invoice_id: int, gateway_id: int, taxname: string, taxrate: decimal, due_at: datetime, reminded_at: datetime, paid_at: datetime, hash_expires_at: datetime
  - client_id -> Client (many-to-one)
  - gateway_id -> PayGateway (many-to-one)
  - credit_note_for_invoice_id -> Invoice (many-to-one)
  - invoice_id -> InvoiceItem (one-to-many)
  - invoice_id -> InvoiceEvent (one-to-many)
  - invoice_id -> Transaction (one-to-many)
  - invoice_id -> InvoiceCredit (one-to-many)
- **InvoiceItem**: id: int, invoice_id: int, rel_id: int, type: string, task: string, status: string, title: string, price: decimal, quantity: int, unit: string, taxed: bool
  - invoice_id -> Invoice (many-to-one)
- **InvoiceEvent**: id: int, invoice_id: int, type: string, extra: json
  - invoice_id -> Invoice (many-to-one)
- **InvoiceCredit**: id: int, client_id: int, invoice_id: int, amount: decimal
  - invoice_id -> Invoice (many-to-one)
  - client_id -> Client (many-to-one)
- **Transaction**: id: int, invoice_id: int, client_id: int, gateway_id: int, txn_id: string, type: string, status: string, txn_status: string, amount: decimal, currency: string, created_at: datetime, updated_at: datetime
  - invoice_id -> Invoice (many-to-one)
  - client_id -> Client (many-to-one)
  - gateway_id -> PayGateway (many-to-one)
- **PayGateway**: id: int, title: string, plugin: string, environment: string, visibility: string
  - gateway_id -> PayGatewayProduct (one-to-many)
  - gateway_id -> Transaction (one-to-many)
  - gateway_id -> GatewayChargeAttempt (one-to-many)
  - gateway_id -> GatewayRefundAttempt (one-to-many)
  - gateway_id -> PayGatewayCustomer (one-to-many)
  - gateway_id -> Subscription (one-to-many)
- **PayGatewayProduct**: id: int, gateway_id: int, product_id: int
  - gateway_id -> PayGateway (many-to-one)
  - product_id -> Product (many-to-one)
- **GatewayChargeAttempt**: id: int, invoice_id: int, gateway_id: int, status: string, provider_object_id: string
  - invoice_id -> Invoice (many-to-one)
  - gateway_id -> PayGateway (many-to-one)
- **GatewayRefundAttempt**: id: int, invoice_id: int, gateway_id: int, status: string, fingerprint: string, refund_id: int
  - invoice_id -> Invoice (many-to-one)
  - gateway_id -> PayGateway (many-to-one)
- **PayGatewayCustomer**: id: int, client_id: int, gateway_id: int, token: string
  - client_id -> Client (many-to-one)
  - gateway_id -> PayGateway (many-to-one)
- **Subscription**: id: int, client_id: int, gateway_id: int, sid: string, rel_type: string, rel_id: int, period: string, amount: decimal, currency: string, status: string
  - client_id -> Client (many-to-one)
  - gateway_id -> PayGateway (many-to-one)
  - rel_id -> Order (many-to-one)
- **SupportTicket**: id: int, client_id: int, support_helpdesk_id: int, subject: string, status: string, priority: string, rel_status: string, hash: string
  - client_id -> Client (many-to-one)
  - support_helpdesk_id -> Helpdesk (many-to-one)
  - ticket_id -> SupportTicketMessage (one-to-many)
  - ticket_id -> SupportTicketNote (one-to-many)
  - ticket_id -> SupportTicketSecret (one-to-many)
- **SupportTicketMessage**: id: int, ticket_id: int, client_id: int, content: string, is_admin: bool, created_at: datetime
  - ticket_id -> SupportTicket (many-to-one)
  - client_id -> Client (many-to-one)
  - message_id -> SupportTicketMessageRating (one-to-many)
- **SupportTicketNote**: id: int, ticket_id: int, admin_id: int, content: string
  - ticket_id -> SupportTicket (many-to-one)
- **SupportTicketMessageRating**: id: int, message_id: int, rating: int
  - message_id -> SupportTicketMessage (many-to-one)
- **SupportTicketSecret**: id: int, ticket_id: int, kind: string, value: string, expires_at: datetime
  - ticket_id -> SupportTicket (many-to-one)
- **Helpdesk**: id: int, title: string, priority: string, close_after: int
  - support_helpdesk_id -> SupportTicket (one-to-many)

## Contracts
- Contract `gateway_ipn_callback` [http] Payment gateway providers -> gateways (GAT-R02, GAT-R03, GAT-R04, GAT-R06)
  - idempotency: Receipts are deduplicated by provider object id so replays do not double-record payments
  - on_failure: Unmatched or invalid callbacks are rejected without state change; clearing settlement revalidates amount and status atomically
- Contract `invoice_email_delivery` [job] invoices -> SMTP mail server (INV-R12, INV-R13, INV-R14)
  - idempotency: Reminders are claimed atomically via reminded_at at most once per day per invoice
  - on_failure: Failed sends are retried by cron; issued invoices remain accessible via hash links
- Contract `renewal_invoicing_batch` [job] orders -> invoices (INV-R13, ORD-R09, ORD-R12)
  - idempotency: Renewal quotes refuse issuance if the collected order set changed since quoting
  - on_failure: A stale quote aborts the batch; the next cron run re-collects expiring orders
- Contract `order_lifecycle_dispatch` [job] orders -> products (ORD-R06, ORD-R07, ORD-R10)
  - idempotency: Lifecycle actions run under a per-order lock and are no-ops on already-active orders unless forced
  - on_failure: Failed setup marks the order failed_setup for retry instead of leaving it stuck
- Contract `ticket_guest_access` [http] support -> Guest hash-link visitor (SUP-R02, SUP-R03, INV-R14)
  - idempotency: Ticket and invoice access is gated by unique hashes with computed expiration
  - on_failure: Expired or invalid hashes return no access; guest creation is rate limited per IP

---
Gate status: OK
