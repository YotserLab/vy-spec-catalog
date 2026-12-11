# Spec (generated; do not edit)

**Headless commerce framework where active orders move through configurable state machines from item composition to payment, fulfillment, delivery and modification.**  (size M)

**Users:** customer: Storefront shopper who owns an active order; administrator: Back-office user who manages orders, payments, inventory and fulfillment; app: API integration acting through administrator or channel-scoped permissions; system: Event bus, jobs and configured process hooks

**Scope:** default order state machine, active-order transitions, modification and cancellation constraints; payment state machine, automatic order payment transitions and payment coverage rules; saleable stock calculation, allocation, adjustment ledger and stock shortfall behavior

**Out of scope:** catalog modeling, product option validation, pricing strategies and tax-zone administration; shipping method configuration, promotion conditions, customer administration and channels beyond stock/order effects; payment provider plugins and external gateway communication details; admin dashboard UI, authentication and permission management

## orders (ORD) - Default order process, checkout prerequisites, placement, cancellation, fulfillment progression and post-payment modification.
- **Order**: id, code, state, active, customer_id, totalWithTax, orderPlacedAt, shippingLines, payments, lines
- **OrderLine**: id, order_id, productVariant_id, quantity, orderPlacedQuantity
- **OrderModification**: id, order_id, payment_id, refund_id, isSettled
- **Fulfillment**: id, state, lines
- States Order: Created -> AddingItems | Draft; AddingItems -> ArrangingPayment | Cancelled; ArrangingPayment -> PaymentAuthorized | PaymentSettled; PaymentSettled -> PartiallyShipped | Shipped -> PartiallyDelivered | Delivered; PaymentAuthorized or PaymentSettled -> Modifying -> ArrangingAdditionalPayment; any nonterminal allowed state -> Cancelled
- `ORD-R01` The default initial order state is Created, which may become an active customer order in AddingItems or a staff Draft.
- `ORD-R02` Order contents may be modified only while the order is in AddingItems or Draft state.
- `ORD-R03` An active AddingItems order may transition only to ArrangingPayment or Cancelled under the default process.
- `ORD-R04` Transition to ArrangingPayment requires at least one order line when the default contents check is enabled.
- `ORD-R05` Transition to ArrangingPayment requires an associated customer when the default customer check is enabled.
- `ORD-R06` Transition to ArrangingPayment requires at least one shipping line and every chosen shipping method must still be eligible after price recalculation when shipping is required.
- `ORD-R07` Transition to ArrangingPayment rejects orders containing product variants or products that have been soft-deleted.
- `ORD-R08` Before payment arrangement the order prices, promotions, taxes and shipping prices are recalculated; an ineligible selected shipping method is rejected rather than silently replaced.
- `ORD-R09` Transition to ArrangingPayment requires each line quantity to fit saleable stock when the default stock check is enabled.
- `ORD-R10` Transition to PaymentAuthorized requires totalWithTax to be covered by Authorized or Settled payments and at least one Authorized payment.
- `ORD-R11` Transition to PaymentSettled requires totalWithTax to be covered by Settled payments.
- `ORD-R12` Leaving ArrangingPayment for PaymentAuthorized or PaymentSettled triggers stock allocation under the default allocation strategy.
- `ORD-R13` When the configured placement strategy first accepts an active order, active becomes false, orderPlacedAt is set, each line stores orderPlacedQuantity, an OrderPlacedEvent is published and seller orders are split.
- `ORD-R14` Cancellation after ArrangingPayment is forbidden unless all order lines are already cancelled; cancellation always ends active checkout behavior.
- `ORD-R15` PartiallyShipped or Shipped states require matching fulfillment items in shipped state, and PartiallyDelivered or Delivered require matching fulfillment items in delivered state.

**Stories:**
- `ORD-UC01` [P1] Customer prepares checkout for payment (ORD-R03, ORD-R04, ORD-R05, ORD-R06, ORD-R08, ORD-R09)
  - Given lines, customer, eligible shipping and sufficient stock, when transition to ArrangingPayment runs, then it succeeds after recalculation
  - Given the chosen shipping method became ineligible, when transition runs, then it is rejected without silently changing the method
- `ORD-UC02` [P1] Payment authorization places the order (ORD-R10, ORD-R12, ORD-R13)
  - Given authorized payments cover totalWithTax, when the order enters PaymentAuthorized, then stock is allocated and placement metadata is recorded
- `ORD-UC03` [P1] Fulfillment moves the order through shipping states (ORD-R15)
  - Given only some items are in shipped fulfillments, when transition is evaluated, then PartiallyShipped is allowed but Shipped is not
  - Given all items are delivered, when transition is evaluated, then Delivered is allowed
- `ORD-UC04` [P1] Administrator cancels a pre-payment order (ORD-R03, ORD-R14)
  - Given an ArrangingPayment order, when cancellation is requested, then it may enter Cancelled
  - Given a PaymentSettled order with uncancelled lines, when cancellation is requested, then it is rejected
- `ORD-UC05` [P2] Administrator edits a paid order (ORD-R02, ORD-R15)
  - Given PaymentSettled, when modification starts, then the order can enter Modifying
  - Given ordinary AddingItems checkout, when modification starts through the customer cart flow, then normal line editing applies instead

## payments (PAY) - Payment finite-state machine, payment coverage, automatic order payment transitions and additional-payment settlement constraints.
- **Payment**: id, order_id, amount, state, method, transactionId, metadata, refunds
- **Refund**: id, payment_id, amount, state, transactionId
- **OrderModification**: id, order_id, payment_id, refund_id, isSettled
- States Payment: Created -> Authorized | Settled | Declined | Error | Cancelled; Authorized -> Settled | Error | Cancelled; Settled -> Cancelled; Declined or Error -> Cancelled
- `PAY-R01` The default payment process adds states Authorized, Settled and Declined to base states Created, Error and Cancelled.
- `PAY-R02` Created payments may move directly to Authorized, Settled, Declined, Error or Cancelled according to the payment handler result.
- `PAY-R03` Authorized payments may move to Settled, Error or Cancelled but cannot return to Created.
- `PAY-R04` Settled payments may move only to Cancelled in the default process; Declined and Error payments may also end as Cancelled.
- `PAY-R05` Single-step payment handlers create payments directly in Settled state, while two-step handlers create them in Authorized state before settlement.
- `PAY-R06` A payment may be added to a normal customer order only while the order is ArrangingPayment, with manual payment additionally allowed in ArrangingAdditionalPayment.
- `PAY-R07` Every successful payment state transition writes an order history entry containing payment id, prior state and new state.
- `PAY-R08` After a payment transition, if Settled payments cover totalWithTax and the order is not arranging additional payment, the order is automatically transitioned toward PaymentSettled.
- `PAY-R09` If settled coverage is absent but Authorized plus Settled payments cover totalWithTax, the order is automatically transitioned toward PaymentAuthorized.
- `PAY-R10` Payment coverage uses the sum of payments in the specified states compared with order totalWithTax, not gross payment count or transaction success messages.
- `PAY-R11` A modified order cannot leave Modifying while any order modification has neither a settled payment nor a settled refund associated with its price difference.
- `PAY-R12` Transition from Modifying to ArrangingAdditionalPayment is rejected when every modification is already financially settled.
- `PAY-R13` An order cannot leave ArrangingAdditionalPayment except to Cancelled while total covered by payments is less than totalWithTax.
- `PAY-R14` A payment handler may return Declined for a customer-correctable failure without cancelling the order or treating it as a system error.
- `PAY-R15` Payment methods define create, settle, cancel and refund behavior, while the core process owns legal state transitions and order synchronization.

**Stories:**
- `PAY-UC01` [P1] Customer pays in one-step flow (PAY-R02, PAY-R05, PAY-R08, PAY-R10)
  - Given handler returns Settled for full totalWithTax, when transition completes, then the order can automatically become PaymentSettled
- `PAY-UC02` [P1] Customer authorizes then capture settles later (PAY-R03, PAY-R05, PAY-R08, PAY-R09)
  - Given Authorized payment covers total, when it is created, then the order can become PaymentAuthorized
  - Given the same payment later settles, when transition completes, then the order can become PaymentSettled
- `PAY-UC03` [P1] Payment is declined by provider (PAY-R02, PAY-R04, PAY-R14)
  - Given a provider decline, when payment creation ends, then payment state is Declined rather than Error
  - Given a declined payment, when it is later cancelled, then Cancelled is legal
- `PAY-UC04` [P1] Administrator collects additional payment after modification (PAY-R11, PAY-R12, PAY-R13)
  - Given an unsettled positive modification, when leaving Modifying is attempted without payment, then transition is rejected
  - Given ArrangingAdditionalPayment and insufficient payment coverage, when returning to fulfillment states is attempted, then transition is rejected
- `PAY-UC05` [P2] Staff audits payment changes (PAY-R07, PAY-R15)
  - Given a payment moves from Authorized to Settled, when history is inspected, then it contains that transition with the payment id

## inventory (INV) - Stock levels by location, saleable availability, allocation at payment transition, manual adjustment ledger and fulfillment stock movement.
- **ProductVariant**: id, trackInventory, useGlobalOutOfStockThreshold, outOfStockThreshold, stockOnHand, stockAllocated
- **StockLevel**: id, productVariant_id, stockLocation_id, stockOnHand, stockAllocated
- **Allocation**: id, orderLine_id, productVariant_id, stockLocation_id, quantity
- **StockAdjustment**: id, productVariant_id, stockLocation_id, quantity
- States StockLevel: untracked -> tracked; tracked stockOnHand changes through adjustments, allocations, sales, cancellations and fulfillment movements
- `INV-R01` A variant with inventory tracking disabled directly or through inherited global settings is treated as having effectively unlimited saleable and fulfillable stock.
- `INV-R02` Saleable stock is stockOnHand minus stockAllocated minus the effective out-of-stock threshold.
- `INV-R03` The effective out-of-stock threshold is global when useGlobalOutOfStockThreshold is true, otherwise the variant-specific threshold.
- `INV-R04` Fulfillable stock for a tracked variant is stockOnHand without subtracting allocations or threshold.
- `INV-R05` Displayed storefront stock is derived from saleable stock through the configured stock display strategy rather than exposing a raw quantity invariant.
- `INV-R06` Stock levels are held per product variant and stock location, and allocation can draw quantities from multiple channel-eligible locations.
- `INV-R07` Manual stock adjustment locks all relevant stock-level rows before computing deltas, then writes one StockAdjustment ledger row per changed location.
- `INV-R08` Manual stock adjustment input is an absolute new stockOnHand value; the persisted StockAdjustment quantity is the signed delta from the locked current value.
- `INV-R09` Repeated location entries in one adjustment batch apply sequentially to the evolving per-location value rather than independently to the original value.
- `INV-R10` Creating allocations runs in a transaction and pessimistically locks stock levels for all affected variants before quantities are allocated.
- `INV-R11` Default allocation occurs when an order moves from ArrangingPayment to PaymentAuthorized or PaymentSettled.
- `INV-R12` Allocation rows increase stockAllocated only for variants configured to track inventory.
- `INV-R13` If allocation locations cannot cover a tracked order line, allocation is capped rather than failed and a stock shortfall warning plus StockShortfallEvent identifies requested and allocated quantities.
- `INV-R14` When allocated items are fulfilled or sold, stockAllocated is reduced and stockOnHand is reduced by the fulfilled order-line quantity.
- `INV-R15` Cancelling or releasing allocated but unsold quantities reduces stockAllocated without reducing stockOnHand, making the stock saleable again.

**Stories:**
- `INV-UC01` [P1] Customer checkout checks availability (INV-R01, INV-R02, INV-R03)
  - Given stockOnHand 10, allocated 4 and threshold 1, when saleable stock is computed, then the result is 5
  - Given inventory tracking disabled, when saleable stock is computed, then the variant is effectively unlimited
- `INV-UC02` [P1] Payment authorization allocates stock (INV-R06, INV-R10, INV-R11, INV-R12)
  - Given two order lines and available locations, when the order reaches payment success, then Allocation rows are created and stockAllocated is increased
- `INV-UC03` [P1] Administrator adjusts warehouse stock (INV-R07, INV-R08, INV-R09)
  - Given current stock 8 and absolute input 12, when adjustment succeeds, then a plus-four StockAdjustment is recorded
  - Given two inputs for one location in one batch, when adjustment runs, then the second delta is based on the first adjusted value
- `INV-UC04` [P1] Stock runs short after payment (INV-R13)
  - Given payment already succeeded and only part of a line can be allocated, when allocation runs, then the shortfall is surfaced instead of silently treating full stock as allocated
- `INV-UC05` [P2] Fulfillment consumes allocated stock (INV-R14, INV-R15)
  - Given allocated quantity is fulfilled, when stock movement completes, then both allocated and on-hand quantities decrease
  - Given allocated quantity is cancelled before fulfillment, when release completes, then only allocated quantity decreases

## Non-functional
- `NF01` Order and payment state transitions are serialized through finite-state machines and write history entries for every successful transition.
- `NF02` Stock allocation and manual stock adjustment use transactions plus pessimistic stock-level row locks to avoid lost updates under concurrency.
- `NF03` Money totals are integer minor units in the channel currency and order payment coverage is compared against totalWithTax.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit be5496848310c87dfd7fcdd10332d18879814a30 on the default branch; coverage is partial.
- `A02` Rules describe the built-in default order, payment, stock-allocation and fulfillment processes; custom process hooks can alter behavior by configuration.
- `A03` Payment states Authorized, Settled and Declined are contributed by the default payment process even though payment methods can extend the state machine.

## Constraints
- **team**: vendure-ecommerce open-source community
- **deadline**: na: framework released on maintainer schedule
- **budget_monthly**: na: self-hosted open-source framework without hosted billing
- **infra_allowed**: ['single Node.js server process', 'SQL database (PostgreSQL or MySQL)', 'optional Redis for event transport and scheduled jobs']
- **infra_forbidden**: ['mandatory external message broker', 'multi-tenant SaaS hosting requirement', 'serverless-only runtime']

## Technical plan
- **api**: NestJS/TypeScript GraphQL API (vendure-core) serving storefront and admin clients through one schema
- **state**: configurable finite-state machines owning legal order and payment transitions
- **persistence**: TypeORM repositories on a SQL database (PostgreSQL or MySQL)
- **async**: Vendure EventBus (in-process or Redis transport) plus scheduled jobs for order side effects
- **stock**: per-variant per-location stock levels with allocation rows and a signed adjustment ledger
- `D01` Model order and payment lifecycles as configurable finite-state machines with explicit transition guards
  - because: NF01 requires serialized, auditable transitions; upstream OrderProcess and PaymentProcess define states, guards and onTransition hooks this way
  - rejected: free-form status flags updated ad hoc by services
  - accepted_loss: custom processes must re-declare transition tables instead of inheriting implicit behavior
  - revisit_when: a workflow engine replaces the built-in state machine for order/payment
- `D02` Expose a single GraphQL schema for both storefront and admin clients, scoped by channel and permission
  - because: upstream vendure exposes one API surface; storefront checkout and admin operations share order/payment resolvers
  - rejected: separate REST endpoints per domain
  - accepted_loss: clients must handle a larger schema and channel-scoped field visibility
  - revisit_when: a second API surface (e.g. REST) becomes a first-class requirement
- `D03` Publish domain events (OrderPlacedEvent, StockShortfallEvent) through the EventBus so plugins react after commit
  - because: NF01 keeps transition writes atomic; side effects like order splitting and seller notifications run asynchronously on subscribers
  - rejected: synchronous side effects inside the transition transaction
  - accepted_loss: event subscribers are eventually consistent and must tolerate replay
  - revisit_when: strictly synchronous post-transition hooks become required
- `D04` Lock stock-level rows pessimistically inside transactions for allocation and manual adjustment
  - because: NF02 requires no lost updates when payment allocation races with warehouse stock edits
  - rejected: optimistic locking or read-modify-write without row locks
  - accepted_loss: high-contention stock locations serialize allocation work
  - revisit_when: measured contention makes lock waits a bottleneck

## Data model
- **Order**: id, code, state, active, customer_id, totalWithTax, orderPlacedAt, shippingLines, payments, lines
  - lines -> OrderLine (one-to-many)
  - payments -> Payment (one-to-many)
  - modifications -> OrderModification (one-to-many)
- **OrderLine**: id, order_id, productVariant_id, quantity, orderPlacedQuantity
  - order_id -> Order (many-to-one)
  - productVariant_id -> ProductVariant (many-to-one)
  - allocations -> Allocation (one-to-many)
- **OrderModification**: id, order_id, payment_id, refund_id, isSettled
  - order_id -> Order (many-to-one)
  - payment_id -> Payment (many-to-one)
  - refund_id -> Refund (many-to-one)
- **Fulfillment**: id, state, lines
  - lines -> OrderLine (many-to-many)
- **Payment**: id, order_id, amount, state, method, transactionId, metadata, refunds
  - order_id -> Order (many-to-one)
  - refunds -> Refund (one-to-many)
- **Refund**: id, payment_id, amount, state, transactionId
  - payment_id -> Payment (many-to-one)
- **ProductVariant**: id, trackInventory, useGlobalOutOfStockThreshold, outOfStockThreshold, stockOnHand, stockAllocated
  - stockLevels -> StockLevel (one-to-many)
  - allocations -> Allocation (one-to-many)
  - adjustments -> StockAdjustment (one-to-many)
- **StockLevel**: id, productVariant_id, stockLocation_id, stockOnHand, stockAllocated
  - productVariant_id -> ProductVariant (many-to-one)
  - allocations -> Allocation (one-to-many)
- **Allocation**: id, orderLine_id, productVariant_id, stockLocation_id, quantity
  - order_line_id -> OrderLine (many-to-one)
  - productVariant_id -> ProductVariant (many-to-one)
  - stockLocation_id -> StockLevel (many-to-one)
- **StockAdjustment**: id, productVariant_id, stockLocation_id, quantity
  - productVariant_id -> ProductVariant (many-to-one)

## Contracts
- Contract `storefront_graphql_api` [http] orders -> storefront clients (GraphQL) (ORD-R01, ORD-R03, ORD-R04, ORD-R05, ORD-R06, ORD-R08, ORD-R09, PAY-R06)
  - idempotency: order mutations are guarded by state-machine legality so repeated calls are rejected once state advanced
- Contract `admin_graphql_api` [http] payments -> admin dashboard (GraphQL) (PAY-R05, PAY-R07, PAY-R11, PAY-R12, PAY-R13, INV-R08, INV-R09)
  - idempotency: admin transitions and stock adjustments are idempotent only within the same request; retries need explicit re-check of state
- Contract `order_placed_event` [event] orders -> plugin subscribers (VendureEventBus) (ORD-R13)
  - idempotency: published once per placement; subscribers must tolerate at-least-once redelivery
  - on_failure: subscriber failures are logged and retried by the event bus without rolling back the committed order transition
- Contract `stock_shortfall_event` [event] inventory -> plugin subscribers (VendureEventBus) (INV-R13)
  - idempotency: emitted once per allocation run that cannot cover a tracked line
  - on_failure: delivery failure leaves the capped allocation committed and the shortfall visible in logs/metrics
- Contract `payment_method_plugin_call` [http] payments -> payment gateway providers (via payment method plugins) (PAY-R02, PAY-R05, PAY-R14, PAY-R15)
  - idempotency: each plugin defines its own transactionId semantics; core stores the returned state
  - on_failure: handler errors map to payment state Error while unexpected exceptions propagate to the caller

---
Gate status: OK
