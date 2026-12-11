# Spec (generated; do not edit)

**Composable commerce backend where customers build checkouts in channels and staff process resulting orders, payments, allocations and fulfillments.**  (size M)

**Users:** customer: Storefront shopper, anonymous or authenticated, who owns a checkout; staff: Back-office user with order, product or payment permissions; app: Installed integration acting through scoped API permissions; system: Background workers and plugin manager processing webhooks and events

**Scope:** checkout validation, completion, conversion to orders, voucher usage and stock allocation; order lifecycle, editable states, cancellation, fulfillment and refund status derivation; payment and transaction status aggregation, authorization, charge, cancellation and refund semantics

**Out of scope:** storefront UI, dashboard presentation, product catalog modeling and attribute validation; warehouse configuration, shipping zone administration, taxes and discount administration beyond checkout-time effects; payment provider implementations, webhook synchronization internals and app installation lifecycle; account registration, permission administration and multi-site infrastructure

## checkout (CHK) - Checkout composition, completion validation, stock reservation, voucher accounting and conversion into an order.
- **Checkout**: token, user_id, email, channel_id, currency, shipping_address_id, billing_address_id, voucher_code, authorize_status, completing_started_at, tax_error, total
- **CheckoutLine**: id, checkout_id, variant_id, quantity, price_override, undiscounted_unit_price
- **Order**: id, checkout_token, channel_id, status, total, voucher_code
- States Checkout: open -> completing -> converted | failed; converted checkout rows are deleted after order creation
- `CHK-R01` Checkout lines reference purchasable product variants in the checkout channel and must have positive quantities.
- `CHK-R02` Checkout completion revalidates current lines, prices, shipping, billing and payment readiness inside a transaction rather than trusting earlier cached checkout state.
- `CHK-R03` A stored tax error blocks automatic or manual checkout completion until tax data can be recalculated successfully.
- `CHK-R04` Completion uses a locked checkout row; if the row no longer exists, completion returns the existing order bearing the same checkout token instead of creating a duplicate order.
- `CHK-R05` Completion can use the transaction flow when the checkout is fully authorized, has payment transactions without an active legacy payment, allows unpaid orders, or is zero-total in transaction-flow mode.
- `CHK-R06` Otherwise completion uses the legacy payment flow and processes payment after reserving stock but outside the longest stock-locking transaction.
- `CHK-R07` Before order creation, variant stock and preorder quantities are checked in bulk for the checkout lines.
- `CHK-R08` When stock reservations are enabled, completion allocates or reserves stock according to warehouse availability and channel shipping-zone stock configuration.
- `CHK-R09` The payment flow creates temporary additional reservations before gateway processing to reduce races between customers buying the same variant.
- `CHK-R10` Insufficient stock aborts completion as a validation error and must release voucher usage that was provisionally increased.
- `CHK-R11` A voucher attached at checkout is revalidated at completion; expired or no-longer-applicable vouchers abort order placement.
- `CHK-R12` Voucher usage for usage-limited vouchers is increased only once per checkout using an atomic is_voucher_usage_increased guard.
- `CHK-R13` Failed completion releases the checkout voucher usage increment so a retry or voucher removal does not permanently consume the customer's usage.
- `CHK-R14` Gift cards attached to checkout are validated during completion and applied to reduce the amount due; inapplicable gift cards abort completion.
- `CHK-R15` Created orders copy checkout monetary, shipping, billing, language, tax-exemption, metadata, voucher and checkout-token context, and checkout payment or transaction objects are relinked to the order.

**Stories:**
- `CHK-UC01` [P1] Customer completes a normal paid checkout (CHK-R02, CHK-R04, CHK-R07, CHK-R15)
  - Given valid lines, addresses, shipping and authorization, when completion succeeds, then one order is created and the checkout is converted
  - Given a concurrent retry after conversion, when completion runs, then the existing order is returned rather than a second order
- `CHK-UC02` [P1] Customer completes checkout with limited-use voucher (CHK-R10, CHK-R11, CHK-R12, CHK-R13)
  - Given a valid limited voucher, when completion succeeds, then usage is increased once
  - Given stock becomes insufficient after voucher processing, when completion fails, then voucher usage is released
- `CHK-UC03` [P1] Customer races another buyer for final stock (CHK-R07, CHK-R08, CHK-R09)
  - Given one unit remaining and two completions, when both are processed, then at most one can create an order
- `CHK-UC04` [P2] Zero-total checkout completes without payment capture (CHK-R05, CHK-R14)
  - Given gift cards reduce total to zero in transaction-flow mode, when completion runs, then the order is created without requiring payment authorization
- `CHK-UC05` [P2] Tax service failure interrupts checkout (CHK-R03)
  - Given checkout has a stored tax error, when completion is requested, then it fails validation until recalculation succeeds

## orders (ORD) - Order status lifecycle, draft editability, cancellation, fulfillment, returns and derived event side effects.
- **Order**: id, number, status, origin, channel_id, user_id, total, authorize_status, charge_status, checkout_token
- **OrderLine**: id, order_id, variant_id, quantity, quantity_fulfilled, unit_price, is_shipping_required
- **Fulfillment**: id, order_id, status, tracking_number, fulfillment_order
- **FulfillmentLine**: id, fulfillment_id, order_line_id, quantity, stock_id
- States Order: draft -> unconfirmed -> unfulfilled -> partially fulfilled -> fulfilled; unfulfilled or partially fulfilled -> canceled; fulfilled -> partially returned -> returned; unconfirmed -> expired
- States Fulfillment: waiting for approval -> fulfilled -> returned | refunded | replaced | canceled
- `ORD-R01` Order status values are draft, unconfirmed, unfulfilled, partially fulfilled, fulfilled, partially returned, returned, canceled and expired.
- `ORD-R02` Only draft and unconfirmed orders are editable through draft-order modification flows.
- `ORD-R03` Checkout-created orders have origin checkout; staff-created editable orders have origin draft, replacement drafts use reissue, and imports may use bulk create.
- `ORD-R04` Cancellation is atomic with creation of the cancellation event, deallocation of unfulfilled stock, status update, webhook emission and customer notification scheduling.
- `ORD-R05` Cancelling an order sets status canceled and releases allocations for unfulfilled lines rather than deleting the order.
- `ORD-R06` Fulfillment status values include waiting for approval, fulfilled, refunded, returned, refunded and returned, replaced, and canceled.
- `ORD-R07` Fulfillment creation or approval updates stock allocations, creates fulfillment events, recalculates order status and emits order update webhooks in the same successful flow.
- `ORD-R08` When site auto-approval is disabled, new fulfillments remain waiting for approval until a staff user or app approves them.
- `ORD-R09` Order status becomes fulfilled only when all fulfillable quantities are fulfilled; partial quantities produce partially fulfilled.
- `ORD-R10` Returned quantities move the order to partially returned until all relevant lines are returned, then returned.
- `ORD-R11` Automatic confirmation settings can move newly created non-draft orders out of unconfirmed status, while draft orders remain staff-controlled.
- `ORD-R12` Non-shippable gift-card lines can be fulfilled automatically after payment when the channel enables automatic fulfillment for them.
- `ORD-R13` Order authorize and charge statuses are derived aggregates rather than independent fulfillment states.
- `ORD-R14` Order events and asynchronous order webhooks are emitted only after the database transaction that creates the state change commits.
- `ORD-R15` Order confirmation, cancellation, fulfillment, refund and return operations create auditable order events identifying user or app actors when present.

**Stories:**
- `ORD-UC01` [P1] Staff fulfills part of an order (ORD-R06, ORD-R07, ORD-R08, ORD-R09)
  - Given two unfulfilled units and a fulfillment for one, when fulfillment succeeds, then the order is partially fulfilled
  - Given auto-approval disabled, when fulfillment is created, then it waits for approval before final fulfillment effects
- `ORD-UC02` [P1] Staff cancels an unfulfilled order (ORD-R04, ORD-R05, ORD-R15)
  - Given allocated stock and no fulfillment, when cancellation succeeds, then stock is deallocated and status is canceled
  - Given cancellation occurs, when events are inspected, then an order cancellation event exists
- `ORD-UC03` [P1] Customer returns all items (ORD-R06, ORD-R10)
  - Given a fulfilled order with all lines returned, when return processing finishes, then order status is returned
- `ORD-UC04` [P2] Automatic gift-card fulfillment runs after payment (ORD-R12)
  - Given a channel with automatic non-shippable gift-card fulfillment, when payment completes, then gift-card lines are fulfilled without warehouse shipment
- `ORD-UC05` [P2] Staff edits a draft order (ORD-R02, ORD-R03)
  - Given status draft, when staff updates lines, then editing is allowed
  - Given status unfulfilled, when the same edit is attempted, then it is rejected

## payments (PAY) - Legacy payments, transaction items, event-driven fund aggregation, authorization and charge status derivation.
- **Payment**: id, checkout_id, order_id, gateway, currency, total, captured_amount, charge_status, is_active, customer_id
- **TransactionItem**: id, checkout_id, order_id, currency, authorized_value, charged_value, refunded_value, canceled_value, psp_reference
- **TransactionEvent**: id, transaction_id, type, amount_value, currency, psp_reference, created_at
- States Payment: not charged -> pending | partially charged -> fully charged -> partially refunded -> fully refunded; pending -> refused | cancelled
- States TransactionItem: authorized -> charged | canceled; charged -> partially refunded -> refunded
- `PAY-R01` Legacy payment charge statuses are not charged, pending, partially charged, fully charged, partially refunded, fully refunded, refused and cancelled.
- `PAY-R02` Transaction kinds distinguish external reference, authorization, pending, action-to-confirm, refund, refund-in-progress, capture, void, confirm and cancel outcomes.
- `PAY-R03` Payment storage mode is none, on-session or off-session and controls whether a gateway payment method may be reused while the customer is present or absent.
- `PAY-R04` Order authorization is none, partial or full by comparing authorized plus charged funds with order total minus granted refunds.
- `PAY-R05` An order is fully authorized only when aggregated authorized and charged funds cover the refundable-adjusted total; zero funds are none and lower nonzero coverage is partial.
- `PAY-R06` Order charge status is none, partial, full or overcharged by comparing transaction charged funds with order total minus granted refunds.
- `PAY-R07` Charged funds above the refundable-adjusted total make the order overcharged rather than merely full.
- `PAY-R08` Transaction events model requests, successes, failures, adjustments and additional customer actions separately for authorization, charge, refund and cancellation.
- `PAY-R09` Transaction monetary totals are recalculated from successful payment events and stored as authorized, charged, refunded and canceled values on transaction items.
- `PAY-R10` When checkout converts to order, checkout payments and transaction items are relinked to the order and no longer attached to the checkout.
- `PAY-R11` Payment processing during checkout occurs after stock reservation but outside the long inventory transaction so slow gateways do not hold stock row locks.
- `PAY-R12` If payment becomes inactive during processing, completion must not treat its result as a valid payment for order creation.
- `PAY-R13` Refund side effects sum successful legacy refund transactions and transaction-item refunded values to decide whether the order is fully refunded.
- `PAY-R14` A payment refund event records actor, amount and payment reference before customer notification and refund webhooks are scheduled.
- `PAY-R15` Payment and transaction changes update order charge and authorization aggregates so staff views reflect current funds without replacing fulfillment status.

**Stories:**
- `PAY-UC01` [P1] Staff captures an authorized transaction (PAY-R02, PAY-R06, PAY-R08, PAY-R09, PAY-R15)
  - Given full authorization and successful charge events covering total, when aggregation runs, then order charge status is full
  - Given charge events cover only half the total, when aggregation runs, then charge status is partial
- `PAY-UC02` [P1] Customer payment is processed during checkout (PAY-R10, PAY-R11, PAY-R12)
  - Given successful payment and conversion, when order creation completes, then payment belongs to the order
  - Given the payment is deactivated before completion finishes, when processing resumes, then completion does not use that payment
- `PAY-UC03` [P1] Staff refunds captured funds (PAY-R01, PAY-R08, PAY-R13, PAY-R14)
  - Given a partial successful refund, when refund processing completes, then the payment becomes partially refunded
  - Given successful refunds equal to total gross, when refund processing completes, then a fully-refunded order event is emitted
- `PAY-UC04` [P2] Gateway reports overcapture (PAY-R06, PAY-R07)
  - Given charged value greater than total minus granted refunds, when aggregation runs, then order charge status is overcharged
- `PAY-UC05` [P2] Customer saves a payment method (PAY-R03)
  - Given storage mode off-session, when the gateway tokenizes the method, then it may be reused without the customer present
  - Given storage mode none, when payment completes, then no reusable method is stored

## Non-functional
- `NF01` Monetary totals use decimal money values with explicit channel currency and tax gross or net decomposition.
- `NF02` Checkout completion uses row locking, atomic persistence and post-commit event dispatch to remain safe under concurrent pods.
- `NF03` All commerce objects are channel-aware and API access is constrained by user, customer ownership or app permission scope.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f2f4d44476e0237916c37ff3cffcda2e8b87af8e on the default branch; coverage is partial.
- `A02` Saleor can use either the legacy payment flow or transaction flow; both are represented where they change externally visible behavior.
- `A03` Rules describe backend invariants, not every GraphQL input detail or plugin-specific extension.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint applies
- **deadline**: na: continuously released upstream software, no deadline
- **budget_monthly**: na: open-source BSD-3-Clause project, no budget constraint
- **infra_allowed**: ['Python 3 with Django and Graphene GraphQL API', 'PostgreSQL relational database', 'Redis or RabbitMQ as Celery broker and cache', 'Celery workers for async jobs and webhook delivery', 'SMTP server for transactional email', 'containerized deployment (Docker Compose or orchestrated pods)']
- **infra_forbidden**: ['Kubernetes operators, CRDs or service mesh required for core operation', 'dedicated message broker beyond Redis/RabbitMQ required', 'NoSQL-only datastore as the primary persistence']

## Technical plan
- **language**: Python 3, Django ORM, Celery for async work
- **api**: GraphQL via Graphene (saleor/graphql) with permission-scoped fields
- **data**: PostgreSQL; Redis/Valkey for cache and Celery broker
- **extensibility**: plugin manager for taxes, payments, shipping and webhooks
- **deploy**: containerized pods behind a load balancer (horizontal scale-out, NF02)
- `D01` Expose commerce operations through a channel-aware GraphQL API over Django domain services
  - because: NF03 requires every object and API call to be scoped by channel, user, customer or app permission.
  - rejected: REST-only API or direct ORM access from clients
  - accepted_loss: clients must learn the GraphQL schema
  - revisit_when: GraphQL tooling becomes a blocker for integrators
- `D02` Run checkout completion inside a DB transaction with a locked row and dispatch events only after commit
  - because: NF02 demands safety under concurrent pods; CHK-R04 and ORD-R14 require atomicity plus post-commit webhooks.
  - rejected: Optimistic check-then-act completion
  - accepted_loss: long transactions must be kept short to protect the shared DB
  - revisit_when: never: concurrent checkout races corrupt orders
- `D03` Support both legacy Payment and TransactionItem flows and derive order aggregates from them
  - because: A02 documents both flows; PAY-R04..R07 and ORD-R13 make authorize/charge status derived, not stored state.
  - rejected: Forcing a single payment model
  - accepted_loss: two code paths for payment state
  - revisit_when: the legacy flow is fully deprecated upstream
- `D04` Keep provider integrations (taxes, payments, shipping, notifications) behind the plugin manager
  - because: Provider implementations are out of scope; plugins are the extension seam the core calls.
  - rejected: Hard-coding gateway logic in the domain layer
  - accepted_loss: plugin failures surface as commerce errors
  - revisit_when: plugin isolation becomes a security requirement

## Data model
- **Checkout**: token: string, user_id: string, email: string, channel_id: int, currency: string, shipping_address_id: int, billing_address_id: int, voucher_code: string, authorize_status: enum, completing_started_at: timestamp, tax_error: string, total: decimal
  - token -> CheckoutLine (one-to-many)
  - checkout_token -> Order (one-to-one)
  - checkout_id -> Payment (one-to-many)
  - checkout_id -> TransactionItem (one-to-many)
- **CheckoutLine**: id: int, checkout_id: string, variant_id: int, quantity: int, price_override: decimal, undiscounted_unit_price: decimal
  - checkout_id -> Checkout (many-to-one)
- **Order**: id: int, number: int, status: enum, origin: enum, channel_id: int, user_id: int, total: decimal, authorize_status: enum, charge_status: enum, checkout_token: string
  - checkout_token -> Checkout (one-to-one)
  - order_id -> OrderLine (one-to-many)
  - order_id -> Fulfillment (one-to-many)
  - order_id -> Payment (one-to-many)
  - order_id -> TransactionItem (one-to-many)
- **OrderLine**: id: int, order_id: int, variant_id: int, quantity: int, quantity_fulfilled: int, unit_price: decimal, is_shipping_required: bool
  - order_id -> Order (many-to-one)
  - order_line_id -> FulfillmentLine (one-to-many)
- **Fulfillment**: id: int, order_id: int, status: enum, tracking_number: string, fulfillment_order: int
  - order_id -> Order (many-to-one)
  - fulfillment_id -> FulfillmentLine (one-to-many)
- **FulfillmentLine**: id: int, fulfillment_id: int, order_line_id: int, quantity: int, stock_id: int
  - fulfillment_id -> Fulfillment (many-to-one)
  - order_line_id -> OrderLine (many-to-one)
- **Payment**: id: int, checkout_id: string, order_id: int, gateway: string, currency: string, total: decimal, captured_amount: decimal, charge_status: enum, is_active: bool, customer_id: int
  - checkout_id -> Checkout (many-to-one)
  - order_id -> Order (many-to-one)
- **TransactionItem**: id: int, checkout_id: string, order_id: int, currency: string, authorized_value: decimal, charged_value: decimal, refunded_value: decimal, canceled_value: decimal, psp_reference: string
  - checkout_id -> Checkout (many-to-one)
  - order_id -> Order (many-to-one)
  - transaction_id -> TransactionEvent (one-to-many)
- **TransactionEvent**: id: int, transaction_id: int, type: enum, amount_value: decimal, currency: string, psp_reference: string, created_at: timestamp
  - transaction_id -> TransactionItem (many-to-one)

## Contracts
- Contract `graphql-api` [http] GraphQL API -> checkout -> orders -> payments (CHK-R02, ORD-R02, PAY-R15)
  - idempotency: queries are read-only; mutations are permission-scoped and channel-aware (NF03)
- Contract `checkout-completion` [job] checkout -> orders -> payments (CHK-R02, CHK-R04, CHK-R10, CHK-R11, CHK-R13, PAY-R11)
  - idempotency: completion locks the checkout row; a retried completion returns the existing order with the same token (CHK-R04)
  - on_failure: transaction rolls back; voucher usage is released and stock reservations freed (CHK-R10, CHK-R13)
- Contract `order-webhooks` [event] orders -> Apps (ORD-R04, ORD-R07, ORD-R14)
  - idempotency: events are emitted only after the state-change transaction commits; order events are auditable (ORD-R14, ORD-R15)
  - on_failure: delivery is retried asynchronously; the order state itself is already committed
- Contract `payment-events` [event] payments -> Apps (PAY-R08, PAY-R09, PAY-R14)
  - idempotency: transaction item totals are recalculated from successful events, so redelivery is safe (PAY-R09)
  - on_failure: events are persisted first; webhook delivery retries without changing funds
- Contract `payment-gateway-calls` [job] payments -> payment gateway plugins (PAY-R02, PAY-R08, PAY-R12)
  - idempotency: gateway calls carry psp_reference and transaction kind so retries map to the same outcome (PAY-R02)
  - on_failure: failure is recorded as a transaction failure event; the order aggregate is unaffected
- Contract `background-tasks` [queue] checkout -> Celery workers (CHK-R02, ORD-R14)
  - idempotency: tasks are scheduled via on_commit and are safe to retry on any pod (NF02)
  - on_failure: task retries are bounded; checkout expiry and webhook delivery are idempotent

---
Gate status: OK
