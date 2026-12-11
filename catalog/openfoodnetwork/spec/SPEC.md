# Spec (generated; do not edit)

**Online marketplace where food hubs coordinate producers and distributors through recurring order cycles, and shoppers order via per-distributor shopfronts.**  (size M)

**Users:** shopper: Anonymous or registered buyer browsing a distributor shopfront and placing orders; customer: Registered buyer with an account, order history, subscriptions and credit balance per enterprise; enterprise_manager: User managing one or more enterprises as owner or via enterprise roles; admin: Platform administrator with unrestricted visibility and management; system: Background jobs and services that sync proxy orders, backorders and stock

**Scope:** order cycle lifecycle: open/close windows, schedules, cloning, distributor method selection and subscription sync; order checkout: cart -> address -> delivery -> payment -> confirmation -> complete, cancellation, resume and returns; marketplace catalog: enterprises, producer/distributor roles, exchanges and distributed variants per cycle; customer accounts: per-enterprise customer records, guest checkout, credit balance and account transactions; subscriptions: recurring orders via schedules and lazily created proxy orders per cycle; adjustments: vouchers, enterprise fees and customer account credit

**Out of scope:** DFC/Data Food Consortium external wholesale API integration details; payment gateway internals (Stripe, PayPal) beyond order payment states; admin UI screens, AngularJS frontend behavior and reporting; inventory/stock level internals beyond capping and locking rules; email template contents and invoice PDF rendering details

## order_cycles (OCD) - Order cycle lifecycle, scheduling, exchange topology, distributor method selection and subscription synchronization.
- **OrderCycle**: id, name, coordinator_id, orders_open_at, orders_close_at, opened_at, processed_at, mails_sent
- **OrderCycleSchedule**: order_cycle_id, schedule_id
- **Schedule**: id, order_cycle_ids
- **Exchange**: id, order_cycle_id, sender_id, receiver_id, incoming
- **DistributorPaymentMethod**: id, distributor_id, payment_method_id
- **DistributorShippingMethod**: id, distributor_id, shipping_method_id
- States OrderCycle: undated -> upcoming -> open -> closed
- `OCD-R01` An order cycle belongs to a coordinator enterprise and connects producers and distributors through incoming and outgoing exchanges.
- `OCD-R02` A cycle is upcoming when orders_open_at is in the future, open when now is between open and close, closed when orders_close_at has passed, and undated when either bound is missing.
- `OCD-R03` orders_close_at must be strictly after orders_open_at when both are present.
- `OCD-R04` Moving orders_open_at to a later date resets opened_at; moving orders_close_at to a later date resets processed_at and mails_sent.
- `OCD-R05` When a cycle transitions to open or upcoming with a changed close date after being closed, subscriptions on attached schedules re-sync their proxy orders.
- `OCD-R06` Orders cannot be destroyed together with their order cycle; the cycle restricts deletion while orders exist.
- `OCD-R07` Non-admin users only see cycles they coordinate or cycles exchanging with enterprises they manage; admins see all.
- `OCD-R08` When the coordinator sells 'own' products or no distributor methods are selected, all attachable distributor payment and shipping methods apply; otherwise only explicitly selected methods apply per distributor.
- `OCD-R09` Attachable payment methods must belong to cycle distributors and be available; attachable shipping methods must be frontend-enabled.
- `OCD-R10` Cloning a cycle creates an independent copy through the clone service preserving its exchanges configuration.
- `OCD-R11` A cycle's variants are the distinct variants across all its exchanges; supplied variants come from incoming exchanges and distributed variants from outgoing ones.
- `OCD-R12` earliest_closing_times returns, per distributor, the minimum orders_close_at across active outgoing exchanges.

**Stories:**
- `OCD-UC01` [P1] Coordinator creates an order cycle with open and close windows for producers and distributors (OCD-R01, OCD-R02, OCD-R03)
  - Given a coordinator enterprise, when a cycle is saved with close after open, then it becomes visible as upcoming or open depending on current time
  - Given close_at before open_at, when the cycle is validated, then a validation error is added
- `OCD-UC02` [P1] Coordinator reschedules a cycle and subscriptions follow (OCD-R04, OCD-R05, OCD-R08)
  - Given an open cycle, when orders_close_at is moved later, then processed_at and mails_sent are reset
  - Given schedules attached to the cycle, when it re-opens after being closed, then subscription proxy orders are re-synced
- `OCD-UC03` [P2] Distributor sees only cycles and methods relevant to them (OCD-R07, OCD-R08, OCD-R09, OCD-R12)
  - Given a non-admin user, when cycles are listed, then only coordinated or exchanged-with-managed-enterprises cycles appear
  - Given selected distributor payment methods, when methods are listed for checkout, then only selected or all attachable methods appear per OCD-R08

## orders (ORD) - Order checkout state machine, cart mutations, distribution validation, cancellation, resume and stock handling.
- **Order**: id, number, state, payment_state, shipment_state, order_cycle_id, distributor_id, customer_id, user_id, email, total
- **LineItem**: id, order_id, variant_id, quantity, price
- **Payment**: id, order_id, amount, state
- **Shipment**: id, order_id, state, shipping_rates
- **StateChange**: order_id, name, previous_state, next_state
- States Order: cart -> address -> delivery -> payment -> confirmation -> complete | canceled | awaiting_return | returned | resumed
- `ORD-R01` Checkout flows cart -> address -> delivery -> payment (only when payment is required or the order is zero-priced) -> confirmation -> complete.
- `ORD-R02` Entering delivery requires line items and creates proposed shipments; the transition fails when no shipping rates are available.
- `ORD-R03` Entering payment applies customer credit, and entering confirmation halts when checkout processing has no payment selected.
- `ORD-R04` Completing the order finalizes it by processing payments and updating totals; payment_state is tracked separately from order state.
- `ORD-R05` Cancellation is allowed only for completed orders not already canceled whose shipment_state is nil, ready, backorder or pending; it voids checkout payments and cancels shipments.
- `ORD-R06` Resume is allowed only when state-change history exists; it restores shipments and payments and updates payment_state.
- `ORD-R07` An order requires a customer when required, a valid email, and on distribution checkout both an order_cycle and a distributor.
- `ORD-R08` Guest checkout is rejected when the email belongs to a registered user account.
- `ORD-R09` Changing the distribution (order cycle and distributor) is rejected unless every line item variant is distributed by that distributor in that cycle.
- `ORD-R10` Line item mutations go through the order contents service: adding merges quantity per variant, removing destroys items at zero, empty line items are discarded and totals plus shipments are refreshed.
- `ORD-R11` Order numbers are generated as 'R' followed by 9 random digits, retried until unique.
- `ORD-R12` When billing is reused or no shipping address exists, billing address attributes are cloned onto the shipping address.
- `ORD-R13` The checkout workflow retries each 'next' transition up to 3 times on stale-object errors, selects the shipping method at delivery and persists payments at payment.
- `ORD-R14` Stock capping reduces line items to available stock, zeroes variants not distributed by the order's distributor and refreshes affected fees.
- `ORD-R15` Checkout mutations pessimistically lock the order and all its variant rows ordered by id to prevent overselling and deadlocks.

**Stories:**
- `ORD-UC01` [P1] Shopper builds a cart and checks out through the state machine (ORD-R01, ORD-R02, ORD-R10, ORD-R13)
  - Given a cart with items, when the shopper advances, then state moves address -> delivery with proposed shipments
  - Given no shipping rates, when advancing to delivery, then the transition fails with an error
  - Given items in cart, when a variant is added twice, then quantities merge into one line item
- `ORD-UC02` [P1] Shopper places an order for a chosen distribution (ORD-R03, ORD-R04, ORD-R07, ORD-R09)
  - Given an order cycle and distributor, when checkout completes, then the order reaches complete state with processed payments
  - Given a line item not distributed by the chosen distributor, when distribution is assigned, then validation fails
- `ORD-UC03` [P2] Customer cancels or resumes a completed order (ORD-R05, ORD-R06)
  - Given a completed order with shippable state, when canceled, then payments in checkout are voided and shipments canceled
  - Given a canceled order with state history, when resumed, then shipments and payments are restored
- `ORD-UC04` [P2] System caps stock and prevents overselling during checkout (ORD-R14, ORD-R15)
  - Given insufficient stock, when quantities are capped, then line items reduce to stock and unavailable variants are zeroed with fees recalculated
  - Given concurrent checkouts, when variants are locked by id order, then no deadlock or oversell occurs

## catalog (CAT) - Marketplace enterprises, producer/distributor roles, exchanges and distributed product visibility per order cycle.
- **Enterprise**: id, name, sells, visible, is_primary_producer, permalink, owner_id
- **Exchange**: id, order_cycle_id, sender_id, receiver_id, incoming
- **ExchangeVariant**: exchange_id, variant_id
- **EnterpriseFee**: id, enterprise_id, fee_type, name, calculator_type, tax_category_id
- **Product**: id, name, variants
- **Variant**: id, product_id, sku, price, on_demand, deleted
- `CAT-R01` An enterprise's sells attribute is one of unspecified, none, own or any, where unspecified is inactive, none is producer-only, own sells its own products and any acts as a hub selling others' products.
- `CAT-R02` An enterprise is activated only when sells is not unspecified and its contact user is confirmed; visible scope distinguishes public and hidden shops.
- `CAT-R03` An enterprise is ready for checkout only when it has at least one available payment method and one frontend shipping method.
- `CAT-R04` An exchange links a sender to a receiver inside an order cycle; incoming exchanges supply producer products and outgoing exchanges define a distributor's shopfront listing.
- `CAT-R05` The same sender cannot appear twice for the same receiver and incoming flag within one order cycle.
- `CAT-R06` An outgoing exchange with open semantic links (backorders) cannot be destroyed.
- `CAT-R07` Products visible in a cycle come from variants across its exchanges; products bought by a user are scoped back to their hub.
- `CAT-R08` Coordinator fees attach to order cycles and exchange fees attach to exchanges, with fee types packing, transport, admin, sales or fundraising.
- `CAT-R09` Exchange caches apply only to outgoing exchanges on dated, not-yet-closed cycles.
- `CAT-R10` Shopfront presentation order (taxons, producers, properties, order cycles, product sorting) is configured through enterprise preferences.

**Stories:**
- `CAT-UC01` [P1] Shopper browses a distributor shopfront fed by exchanges (CAT-R04, CAT-R07, CAT-R02)
  - Given outgoing exchanges on an active cycle, when the shopfront lists products, then only variants linked through those exchanges appear
  - Given a hidden enterprise, when a shopper queries it, then it is excluded from visible scope
- `CAT-UC02` [P1] Coordinator assembles an order cycle with producers and distributors (CAT-R01, CAT-R04, CAT-R05, CAT-R08)
  - Given producer and distributor enterprises, when exchanges are created, then incoming links supply products and outgoing links define the storefront
  - Given a duplicate sender/receiver/incoming triple, when saved, then uniqueness validation fails
- `CAT-UC03` [P2] Enterprise manager configures fees and shopfront ordering (CAT-R08, CAT-R10, CAT-R03)
  - Given an enterprise, when fees are attached to an exchange or cycle, then they apply during order totals
  - Given no payment or shipping methods, when checkout readiness is checked, then the enterprise is not ready

## customers (CUS) - Per-enterprise customer records linking users or guest emails, with credit balance and lifecycle guards.
- **Customer**: id, enterprise_id, user_id, email, code, customer_type, first_name, last_name, enterprise_name, enterprise_abn
- **CustomerAccountTransaction**: id, customer_id, amount, balance, currency, payment_id
- **SpreeUser**: id, email, admin, confirmed_at
- `CUS-R01` A customer record links an enterprise to either a registered user or a guest email and is created on first order or manually.
- `CUS-R02` Email is required, validated and unique per enterprise; code is unique per enterprise when present and blank codes are stored as nil.
- `CUS-R03` Emails are downcased before validation and an existing user is associated by email at customer creation.
- `CUS-R04` Enterprise-type customers require enterprise_name and enterprise_abn; individuals use first and last name.
- `CUS-R05` The visible scope returns customers with at least one completed order or manually created records.
- `CUS-R06` credit_balance equals the balance of the customer's latest account transaction, defaulting to zero.
- `CUS-R07` Customer account transactions are immutable after creation; each new transaction computes a running balance under a customer row lock.
- `CUS-R08` Destroying a customer is blocked while credit_balance is non-zero or uncanceled subscriptions exist; cleanup destroys subscriptions and deletes transactions atomically.
- `CUS-R09` Customer orders are nullified on destroy while transactions are removed manually in the same cleanup transaction.
- `CUS-R10` managed_by scope returns customers belonging to the user or to enterprises managed by that user.
- `CUS-R11` Registering a user associates their existing customers and orders by email.

**Stories:**
- `CUS-UC01` [P1] Guest places a first order and a customer record is created (CUS-R01, CUS-R02, CUS-R03, CUS-R10)
  - Given a guest email never seen by the enterprise, when the first order completes, then a customer record links email to enterprise
  - Given the same email ordering again, when the order is placed, then the existing customer is reused
- `CUS-UC02` [P1] Customer uses store credit accumulated from transactions (CUS-R06, CUS-R07)
  - Given credit transactions, when balance is queried, then it reflects the latest running balance
  - Given two concurrent transactions, when created, then the customer lock keeps balances consistent
- `CUS-UC03` [P2] Admin attempts to delete a customer with obligations (CUS-R08, CUS-R09)
  - Given outstanding credit or active subscriptions, when destroy is attempted, then validation errors abort the deletion
  - Given a clean customer, when destroyed, then subscriptions are destroyed and transactions deleted in one transaction

## subscriptions (SUB) - Recurring customer subscriptions that materialize lazily into proxy orders per order cycle.
- **Subscription**: id, shop_id, customer_id, schedule_id, shipping_method_id, payment_method_id, begins_at, ends_at, paused_at, canceled_at
- **SubscriptionLineItem**: id, subscription_id, variant_id, quantity
- **Schedule**: id, order_cycle_ids
- **ProxyOrder**: id, subscription_id, order_cycle_id, order_id, canceled_at
- **SpreeOrder**: id, state, order_cycle_id
- States Subscription: pending -> active -> paused | canceled | ended
- States ProxyOrder: pending -> cart -> complete | canceled
- `SUB-R01` A subscription belongs to a shop enterprise, a customer, a schedule, shipping and payment methods and billing/shipping addresses, with line items via subscription_line_items.
- `SUB-R02` Subscription state is derived with priority canceled, paused, pending, ended, then active; active requires not canceled, not ended, not paused and begins_at in the past or null.
- `SUB-R03` Subscription payment methods are restricted to check and StripeSCA gateway types.
- `SUB-R04` Each subscription has one proxy order per order cycle of its schedule; the real order is created lazily through the order factory skipping stock checks.
- `SUB-R05` A proxy order is pending while it has no order or its cycle has not opened, and cart when its order is complete while the cycle remains open.
- `SUB-R06` Canceling a subscription sets canceled_at and cancels all proxy orders except explicitly kept ids inside one transaction.
- `SUB-R07` Proxy order cancel and resume are only allowed while the order cycle close time is still in the future.
- `SUB-R08` When a cycle opens or re-opens, subscriptions attached to its schedules have their proxy orders re-synced.
- `SUB-R09` A schedule's current_or_next_order_cycle is the earliest-closing cycle whose close time is still in the future.

**Stories:**
- `SUB-UC01` [P1] Customer subscribes to weekly produce from a shop (SUB-R01, SUB-R02, SUB-R03, SUB-R04)
  - Given a shop schedule and customer, when a subscription is created, then proxy orders materialize lazily per cycle
  - Given a disallowed payment method type, when saving, then it is rejected by the allowed-types constraint
- `SUB-UC02` [P1] Customer pauses or cancels a subscription before cycle close (SUB-R06, SUB-R07, SUB-R05)
  - Given an active subscription, when canceled with keep ids, then canceled_at is set and other proxy orders cancel in one transaction
  - Given a cycle already closed, when cancel is attempted, then it is refused
- `SUB-UC03` [P2] System syncs subscriptions when a new cycle opens (SUB-R08, SUB-R09)
  - Given a schedule attached to a cycle that opens, when sync runs, then each subscription's proxy orders are recreated or updated
  - Given multiple cycles, when current_or_next is queried, then the soonest closing unclosed cycle is returned

## adjustments (ADJ) - Vouchers, enterprise fees and customer account credit that adjust order totals.
- **Voucher**: id, enterprise_id, code, type, amount, external_voucher_id
- **SpreeAdjustment**: id, order_id, originator_type, amount, included_tax, label, state
- **EnterpriseFee**: id, enterprise_id, fee_type, name, calculator_type, inherits_tax_category, tax_category_id
- **CustomerAccountTransaction**: id, customer_id, amount, balance, currency
- **OrderBalance**: order_id, amount, label
- `ADJ-R01` Vouchers belong to an enterprise, are soft-deleted to deactivate while preserving order adjustments, and store codes stripped of whitespace.
- `ADJ-R02` Only one voucher adjustment per order is supported; concrete voucher types implement compute_amount, rate and display_value.
- `ADJ-R03` A percentage voucher computes amount as rate times pre-discount total with rate equal to negative percentage over 100, and percentage must be greater than 0 and at most 100.
- `ADJ-R04` Flat-rate and VINE vouchers share flat-rate calculation; a VINE voucher code is unique per enterprise and external voucher id.
- `ADJ-R05` Applying a voucher creates a zero-amount adjustment that the voucher adjustments service later fills with the computed amount.
- `ADJ-R06` Voucher tax is stored as included_tax on the adjustment when tax is included in price, or as a separate 'Tax '-labeled adjustment when tax is excluded.
- `ADJ-R07` Enterprise fee types are packing, transport, admin, sales and fundraising; per-order versus per-item behavior is determined by the calculator type.
- `ADJ-R08` Setting an explicit tax category disables tax inheritance; inheritance is only allowed with per-item calculators.
- `ADJ-R09` Order fee refresh updates order-level fees via update_order_fees and each line item's fees via update_line_item_fees; clearing destroys non-line-item enterprise fee adjustments.
- `ADJ-R10` Customer account transactions are read-only after creation and compute a running balance under a customer row lock.
- `ADJ-R11` An order's outstanding balance is labeled credit_owed when negative and balance_due otherwise.

**Stories:**
- `ADJ-UC01` [P1] Customer applies a percentage voucher to an order (ADJ-R02, ADJ-R03, ADJ-R05, ADJ-R06)
  - Given an order, when a percentage voucher is applied, then a zero-amount voucher adjustment is created and later recalculated to rate times pre-discount total
  - Given tax-included prices, when the adjustment updates, then included_tax is stored on the voucher adjustment
- `ADJ-UC02` [P1] Coordinator configures enterprise fees on exchanges and cycles (ADJ-R07, ADJ-R08, ADJ-R09)
  - Given a fee with a per-order calculator, when order totals update, then the fee applies once per order
  - Given tax inheritance with a per-order calculator, when saved, then validation rejects it
- `ADJ-UC03` [P2] Customer spends accumulated store credit (ADJ-R10, ADJ-R11)
  - Given credit transactions, when a new one is created, then its balance extends the previous running balance under lock
  - Given a negative outstanding balance, when displayed, then it is labeled credit_owed

## Non-functional
- `NF01` Customer balance and subscription/proxy-order multi-row writes run inside transactions so partial updates cannot persist.
- `NF02` Checkout mutations lock the order row and all variant rows ordered by id to prevent overselling and deadlocks.
- `NF03` Order and cycle visibility is always scoped by managed enterprises unless the user is an admin.
- `NF04` Vouchers and enterprise fees are soft-deleted so historical order adjustments remain explainable.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d778461 on master of openfoodfoundation/openfoodnetwork (formerly openfoodnetwork/openfoodnetwork); coverage is partial and limited to models and services in the stated focus.
- `A02` Enterprise roles beyond owner and enterprise_roles membership, plus fine-grained CanCan abilities, are summarized rather than exhaustively mapped.

## Constraints
- **team**: Open Food Foundation contributors
- **deadline**: na: ongoing open-source project released on maintainer schedule
- **budget_monthly**: na: community-maintained open source without commercial hosting budget
- **infra_allowed**: ['postgresql', 'redis', 'sidekiq', 'docker', 'capistrano deployment', 'rails engines']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service mesh']

## Technical plan
- **framework**: Ruby on Rails monolith with engines (catalog, web, order_management, dfc_provider)
- **database**: PostgreSQL via ActiveRecord
- **cache_queue**: Redis with Sidekiq and sidekiq-scheduler for background jobs
- **frontend**: HAML server-rendered admin plus AngularJS shopper UI (shakapacker/sprockets)
- **payments**: Stripe and PayPal SDKs behind order payment states
- **auth**: Devise plus OpenID Connect for the Data Food Consortium realm
- **api**: JSON:API style endpoints documented with rswag
- `D01` Single Rails deployable split into engines (catalog, web, order_management, dfc_provider)
  - because: upstream ships one application with engine boundaries; constraints.infra_allowed lists postgresql, redis and sidekiq
  - rejected: separately deployed per-domain services
  - accepted_loss: engine boundaries are weaker than network isolation
  - revisit_when: a service extraction is justified by scale or team ownership
- `D02` Order, cycle and subscription lifecycles modeled with state_machines-activerecord
  - because: checkout and order-cycle transitions need explicit states, transition guards and history
  - rejected: ad-hoc status flag columns without transition rules
  - accepted_loss: the state machine DSL constrains the most complex transitions
  - revisit_when: transitions outgrow the state machine DSL
- `D03` Recurring and deferred work (proxy orders, mails, sync) runs on Sidekiq over Redis
  - because: order-cycle schedules and subscription proxy orders are asynchronous by nature
  - rejected: synchronous in-request processing of cycle work
  - accepted_loss: job retries and queue monitoring become operational concerns
  - revisit_when: job volume outgrows a single Sidekiq deployment
- `D04` Financial and catalog records use paranoia-style soft-deletes
  - because: vouchers, fees and orders must remain explainable historically per NF04
  - rejected: hard deletes with separate archive tables
  - accepted_loss: every query must respect the deleted_at default scope
  - revisit_when: soft-delete scoping leaks into hot read paths
- `D05` Data Food Consortium integration via the dfc_provider engine and datafoodconsortium-connector with OpenID Connect
  - because: wholesale buyers require DFC-compliant catalog and order exchange
  - rejected: custom bilateral integrations per buyer
  - accepted_loss: DFC specification changes require connector updates
  - revisit_when: DFC publishes a new connector version

## Data model
- **Enterprise**: id, name, sells, visible, is_primary_producer, permalink, owner_id
- **Exchange**: id, order_cycle_id, sender_id, receiver_id, incoming
  - order_cycle_id -> OrderCycle (many-to-one)
  - sender_id -> Enterprise (many-to-one)
  - receiver_id -> Enterprise (many-to-one)
- **ExchangeVariant**: exchange_id, variant_id
  - exchange_id -> Exchange (many-to-one)
  - variant_id -> Variant (many-to-one)
- **EnterpriseFee**: id, enterprise_id, fee_type, name, calculator_type, inherits_tax_category, tax_category_id
  - enterprise_id -> Enterprise (many-to-one)
- **Product**: id, name, variants
- **Variant**: id, product_id, sku, price, on_demand, deleted
  - product_id -> Product (many-to-one)
- **OrderCycle**: id, name, coordinator_id, orders_open_at, orders_close_at, opened_at, processed_at, mails_sent
- **OrderCycleSchedule**: order_cycle_id, schedule_id
  - order_cycle_id -> OrderCycle (many-to-one)
  - schedule_id -> Schedule (many-to-one)
- **Schedule**: id, order_cycle_ids
- **DistributorPaymentMethod**: id, distributor_id, payment_method_id
  - distributor_id -> Enterprise (many-to-one)
- **DistributorShippingMethod**: id, distributor_id, shipping_method_id
  - distributor_id -> Enterprise (many-to-one)
- **Order**: id, number, state, payment_state, shipment_state, order_cycle_id, distributor_id, customer_id, user_id, email, total
  - order_cycle_id -> OrderCycle (many-to-one)
  - distributor_id -> Enterprise (many-to-one)
  - customer_id -> Customer (many-to-one)
  - user_id -> SpreeUser (many-to-one)
- **LineItem**: id, order_id, variant_id, quantity, price
  - order_id -> Order (many-to-one)
  - variant_id -> Variant (many-to-one)
- **Payment**: id, order_id, amount, state
  - order_id -> Order (many-to-one)
- **Shipment**: id, order_id, state, shipping_rates
  - order_id -> Order (many-to-one)
- **StateChange**: order_id, name, previous_state, next_state
  - order_id -> Order (many-to-one)
- **SpreeOrder**: id, state, order_cycle_id
  - order_cycle_id -> OrderCycle (many-to-one)
- **OrderBalance**: order_id, amount, label
  - order_id -> Order (one-to-one)
- **SpreeAdjustment**: id, order_id, originator_type, amount, included_tax, label, state
  - order_id -> Order (many-to-one)
- **Voucher**: id, enterprise_id, code, type, amount, external_voucher_id
  - enterprise_id -> Enterprise (many-to-one)
- **Customer**: id, enterprise_id, user_id, email, code, customer_type, first_name, last_name, enterprise_name, enterprise_abn
  - enterprise_id -> Enterprise (many-to-one)
  - user_id -> SpreeUser (many-to-one)
- **CustomerAccountTransaction**: id, customer_id, amount, balance, currency, payment_id
  - customer_id -> Customer (many-to-one)
  - payment_id -> Payment (many-to-one)
- **SpreeUser**: id, email, admin, confirmed_at
- **Subscription**: id, shop_id, customer_id, schedule_id, shipping_method_id, payment_method_id, begins_at, ends_at, paused_at, canceled_at
  - shop_id -> Enterprise (many-to-one)
  - customer_id -> Customer (many-to-one)
  - schedule_id -> Schedule (many-to-one)
- **SubscriptionLineItem**: id, subscription_id, variant_id, quantity
  - subscription_id -> Subscription (many-to-one)
  - variant_id -> Variant (many-to-one)
- **ProxyOrder**: id, subscription_id, order_cycle_id, order_id, canceled_at
  - subscription_id -> Subscription (many-to-one)
  - order_cycle_id -> OrderCycle (many-to-one)
  - order_id -> SpreeOrder (many-to-one)

## Contracts
- Contract `checkout_flow` [http] orders -> catalog -> customers -> order_cycles -> adjustments (ORD-R01, ORD-R07, ORD-R09, ORD-R10)
- Contract `payment_gateways` [http] orders -> Stripe -> PayPal (ORD-R03, ORD-R04, SUB-R03)
- Contract `proxy_order_sync` [job] subscriptions -> order_cycles -> orders (SUB-R04, SUB-R05, SUB-R06, SUB-R08, OCD-R05)
  - idempotency: one proxy order per subscription per order cycle; re-sync updates the same proxy instead of duplicating
  - on_failure: sync retries on the next cycle transition and canceled proxies stay canceled per SUB-R06 and SUB-R08
- Contract `cycle_notifications` [job] order_cycles -> customers -> subscriptions (OCD-R04, OCD-R05, SUB-R08)
  - idempotency: mails_sent and processed_at flags make mailer runs idempotent per cycle
  - on_failure: failed mailer runs leave the flags unset so the next scheduler pass retries
- Contract `dfc_integration` [http] catalog -> Data Food Consortium connector (CAT-R04, CAT-R05, OCD-R01)

---
Gate status: OK
