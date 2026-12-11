# Spec (generated; do not edit)

**Open-source Rails ecommerce platform where shoppers build carts and check out into placed orders while merchants run payments, stock fulfillment, shipping and promotions.**  (size M)

**Users:** shopper: Guest or registered customer who builds a cart, checks out and pays; merchant_staff: Store back-office user whose role grants catalog keys such as read_orders or write_orders; seller: Marketplace seller whose panel sees and fulfills only their own goods

**Scope:** Cart lifecycle, checkout requirements and the three-phase completion pipeline; Placed order statuses, totals, line items, cancellation and post-sale returns/exchanges/claims; Payment sessions, captures, voids, refunds, gift cards and store credits; Fulfillments, stock levels and movements, delivery methods and rates; Promotions, coupon codes, promotion rules/actions and discounts; Price lists, price rules, volume pricing and the pricing provider contract

**Out of scope:** Storefront theme, dashboard screens and email template content; Payment gateway, tax engine and shipping carrier provider internals; Marketplace commissions, seller payouts and B2B company/catalog administration; Product catalog authoring, collections merchandising and CMS content; Reporting, analytics, imports/exports and data feeds

## checkout (CHK) - Cart requirements, checkout steps and the idempotent three-phase completion pipeline into a placed order.
- **Cart**: id, token, customer_id, market_id, channel_id, currency, locale, email, ship_address_id, bill_address_id, coupon_code, gift_card_id, completed_at, total, item_total, payment_total, outstanding_balance
- **PaymentSession**: id, external_id, status, payment_method_id, currency, expires_at
- **CartLineItem**: id, cart_id, variant_id, quantity, price, custom_fields
- States PaymentSession: pending -> processing -> completed | failed
- `CHK-R01` Checkout steps are computed per cart from a registry - address, delivery when shipping is needed, payment when the total is positive, confirm when required, complete.
- `CHK-R02` current_checkout_step reports the first unmet requirement's step; a cart missing only line items reports address and a completed cart reports complete.
- `CHK-R03` Advisory requirements cover line items, email, ship address when shipping is required, a market-served address, selected delivery method, satisfied payment, PO number, custom fields and order minimum.
- `CHK-R04` Completion additionally enforces stock availability, discontinued products, quantity rules, variant orderability, assortment membership, payment rules and the guest-checkout policy.
- `CHK-R05` Cart completion runs three phases - a locked prepare that builds the draft order, payment processing outside any DB transaction, then a finalize transaction.
- `CHK-R06` A repeated completion replays to the existing order, and a concurrent in-flight completion is refused with completion_in_progress until its claim TTL expires.
- `CHK-R07` The client-sent expected total is verified against the recalculated total inside the lock; drift rejects the completion before any order row is written.
- `CHK-R08` Completion re-checks coupon-code validity and delivery-rate freshness inside the lock before creating the draft order.
- `CHK-R09` A cart whose total is not positive skips the payment step entirely; store credit is applied through its own endpoint and never appears as a checkout payment method.
- `CHK-R10` A shipping address is required only when the cart ships physical goods; digital-only and pickup carts may omit it.
- `CHK-R11` Lines whose product is excluded from the cart's market or below a catalog order minimum block checkout, and the same exclusions bind staff-created draft orders.
- `CHK-R12` Signing in merges the guest cart into the customer's cart; carts emit lifecycle events on create, update and delete for abandonment tooling.
- `CHK-R13` Placement requires payment coverage of the order total; an uncovered payment fails completion with payment_failed and no order is placed.
- `CHK-R14` Offline payment methods collapse into the finalize phase without gateway calls, while gateway methods run in the dedicated payment phase.
- `CHK-R15` Custom checkout steps and requirements register globally on the checkout registry and are evaluated when cart requirements are computed.

**Stories:**
- `CHK-UC01` [P1] Shopper walks checkout steps until every requirement is met (CHK-R01, CHK-R02, CHK-R03)
  - Given a cart with items but no email, when checkout state is read, then current_checkout_step is address with an email_required requirement
  - Given a cart missing only a delivery method, when checkout state is read, then current_checkout_step is delivery
  - Given a completed cart, when checkout state is read, then current_checkout_step is complete
- `CHK-UC02` [P1] Shopper places the order and the cart becomes a placed order (CHK-R05, CHK-R06, CHK-R07, CHK-R08, CHK-R13)
  - Given a cart with covered payment and matching expected total, when complete runs, then a draft order is created, payment processed outside the transaction and the order placed
  - Given a double-submitted complete, when it replays, then the same order is returned and no duplicate is created
  - Given an expected total that differs from the recalculated total, when complete runs, then it is rejected before any order exists
  - Given a payment that does not cover the total, when complete runs, then it fails with payment_failed
- `CHK-UC03` [P1] Shopper buys a zero-total cart without choosing a payment method (CHK-R09, CHK-R10)
  - Given a cart whose promotions bring the total to zero, when checkout state is read, then the payment step does not apply
  - Given a digital-only cart, when checkout requirements are evaluated, then no ship address is required
- `CHK-UC04` [P2] Guest signs in and their cart merges into the customer account (CHK-R12)
  - Given an anonymous cart with items, when the shopper signs in, then the guest cart is merged into the customer's cart
  - Given a store with guest checkout disabled, when a guest tries to complete, then completion is refused with guest_checkout_not_allowed
- `CHK-UC05` [P3] Merchant staff completes a back-office draft order directly (CHK-R04, CHK-R11, CHK-R14)
  - Given a staff draft order with payment_pending, when it completes, then it places without processing payments
  - Given a draft order containing a market-excluded product, when it completes, then it is refused like a cart would be

## orders (ORD) - Placed-order lifecycle - status, derived payment/fulfillment rollups, totals, line items, cancellation and post-sale records.
- **Order**: id, number, status, payment_status, fulfillment_status, currency, email, customer_id, cart_id, order_group_id, seller_id, market_id, total, item_total, delivery_total, discount_total, fee_total, tax_total, completed_at, canceled_at
- **LineItem**: id, order_id, variant_id, quantity, price, price_source, amount, discount_total, tax_total
- **OrderGroup**: id, cart_id
- **Return**: id, order_id, status, reason_id, stock_location_id
- **Exchange**: id, order_id, status
- **Claim**: id, order_id, status, reason_id
- States Order: draft -> placed -> canceled
- States Return: requested -> approved -> received -> refunded | canceled
- States Exchange: requested -> approved -> received -> fulfilled | canceled
- States Claim: open -> approved -> resolved | denied | canceled
- `ORD-R01` An order's status is draft, placed or canceled; placement stamps completed_at and retains the source cart with its own completed_at marker.
- `ORD-R02` Once an order is placed its typed adjustment rows (discounts, tax lines, fees) are frozen - totals recalculation only re-sums them and never regenerates them.
- `ORD-R03` Order completion is idempotent - the unique orders.cart_id plus a replay path return the already-created order instead of duplicating it.
- `ORD-R04` payment_status and fulfillment_status are derived columns written only by the order status updater from payment, refund, store-credit and fulfillment records.
- `ORD-R05` payment_status resolves to none, authorized, partially_paid, paid, partially_refunded, refunded, overcharged or voided by comparing quantized captured, authorized and refunded money against the payable total.
- `ORD-R06` fulfillment_status resolves to backorder, canceled, unfulfilled, partial, fulfilled, delivered, pending, ready or shipped from the order's live fulfillment statuses.
- `ORD-R07` An order whose net captured money exceeds its payable total reads overcharged; a canceled order whose captures were all voided reads voided.
- `ORD-R08` Refunded money is subtracted from the comparison target, and store-credit refunds count toward refunded even though they write no refund row.
- `ORD-R09` Money columns are validated within plus/minus 10^15 and may carry no more decimals than the currency precision, never fewer than two.
- `ORD-R10` A line item's unit price is snapshotted when the line is added and is recalculated on totals recalculation unless its price source marks a staff-negotiated price.
- `ORD-R11` Line item quantity must be an integer within database bounds and pass the stock availability validator, which pools sibling lines of the same variant.
- `ORD-R12` Canceling an order always releases payment authorizations and cancels fulfillments so stock returns; captured money is refunded only when refund_payments is requested.
- `ORD-R13` Cancellation is refused while a payment capture is in flight, and the in-flight check plus status flip happen under the order row lock.
- `ORD-R14` Cancellation requires a reason belonging to the order's store when one is given, and never resurrects - there is no transition back from canceled.
- `ORD-R15` A checkout spanning several sellers splits into one placed order per seller under an order group, with payment splits recording each child's share of the money.

**Stories:**
- `ORD-UC01` [P1] Shopper completes checkout and the cart becomes a placed, immutable order (ORD-R01, ORD-R02, ORD-R03)
  - Given a validated cart with covered payment, when completion finalizes, then an order with status placed and completed_at exists and the cart keeps completed_at
  - Given a completion retried after success, when it runs again, then the same order is returned and no second order is created
  - Given a placed order, when totals are recalculated, then existing discount and tax rows are re-summed, not regenerated
- `ORD-UC02` [P1] System derives payment and fulfillment rollups after money or parcels move (ORD-R04, ORD-R05, ORD-R06, ORD-R07, ORD-R08)
  - Given a placed order fully captured for its total, when statuses update, then payment_status is paid
  - Given a paid order partially refunded, when statuses update, then payment_status is partially_refunded
  - Given an order with one fulfilled and one unfulfilled fulfillment, when statuses update, then fulfillment_status is partial
  - Given a canceled order whose captures were all voided, when statuses update, then payment_status is voided
- `ORD-UC03` [P1] Merchant staff cancels an order, optionally refunding captured money (ORD-R12, ORD-R13, ORD-R14)
  - Given a placed order with an authorized payment, when it is canceled without refund_payments, then the authorization is voided and stock is released
  - Given a placed order with captured payment and refund_payments true, when it is canceled, then a refund is issued for the paid amount
  - Given an order with a capture in flight, when cancellation is requested, then it is refused until the capture settles
- `ORD-UC04` [P2] Marketplace checkout splits one basket into per-seller orders (ORD-R15)
  - Given a cart containing goods from two sellers, when checkout completes, then an order group holds one placed order per seller
  - Given a split checkout, when payment statuses update, then each child order derives its status from its recorded payment split share
- `ORD-UC05` [P2] Customer requests a return, exchange or claim against a placed order (ORD-R06)
  - Given a placed order, when a return is requested, then it enters status requested and can progress to approved, received and refunded
  - Given a placed order, when an exchange is approved and received, then replacement units are sent through a fulfillment owned by the exchange

## payments (PAY) - Payment sessions, gateway processing, capture/void lifecycle, refunds, gift cards and store credits.
- **Payment**: id, number, amount, currency, status, payment_method_id, source_id, payment_session_id, response_code, order_id, cart_id
- **PaymentSession**: id, external_id, status, payment_method_id, amount, currency, expires_at
- **Refund**: id, payment_id, order_id, amount, currency, transaction_id, status, refund_reason_id, originator_type, originator_id
- **GiftCard**: id, code, amount, amount_used, amount_authorized, currency, status, customer_id
- **StoreCredit**: id, user_id, amount, amount_used, currency, category, originator_type, originator_id
- **PaymentCaptureEvent**: id, payment_id, amount, status
- States Payment: checkout -> processing -> pending -> requested -> completed | failed | void | invalid
- States Refund: requested -> completed | failed
- States PaymentCaptureEvent: requested -> completed | failed
- States GiftCard: active -> partially_redeemed -> redeemed | canceled
- `PAY-R01` A payment's status is checkout, processing, pending, requested, completed, failed, void or invalid, defaulting to checkout.
- `PAY-R02` Capture events and refunds carry their own settlement status of requested, completed or failed; a missing status reads as completed for pre-backfill rows.
- `PAY-R03` Only payments in checkout, pending, processing or failed can be atomically claimed for gateway processing; claiming a void or invalid payment raises a gateway error.
- `PAY-R04` Completion is allowed only from processing, pending or checkout; voiding from pending, processing, completed or checkout; capturing from checkout or pending.
- `PAY-R05` Status requested means the provider accepted a capture or void and awaits its webhook; nothing may start on the payment until the provider answers.
- `PAY-R06` void! is a compare-and-swap that publishes payment.voided exactly once, so a second racing void is an idempotent no-op.
- `PAY-R07` The capture workflow refuses payments that cannot be captured, amounts above the payment amount or above the amount still owed, then authorizes first when needed and records a capture event.
- `PAY-R08` A refund requires a positive amount not exceeding the refundable balance of its payment, a reason, and an order covered by that payment; the transaction id is set only after the gateway credit.
- `PAY-R09` A refund may be paid as store credit instead of a gateway credit, in which case it writes a store-credit ledger entry rather than a gateway transaction.
- `PAY-R10` Refunds are editable only while their order is not canceled, and money-moving calls run as explicit workflow steps, never from model callbacks.
- `PAY-R11` Payment methods offered at checkout are filtered by their eligibility rules for the cart; store credit is never offered as a checkout payment method.
- `PAY-R12` Payment sessions in pending or processing are active; sessions left unused by a placed order are canceled asynchronously by a job.
- `PAY-R13` Payment processing stops once settled payments cover the order total, never charges beyond amount_left_to_pay, and treats completed-but-unapplied payments as returning money.
- `PAY-R14` A failed payment stays claimable so the same row is retried - response_code is unique per order, so a session payment's intent can live on only one payment row.
- `PAY-R15` Gift cards require a store-unique code, a positive amount and immutable amount/currency once used; their status moves active to partially_redeemed to redeemed or canceled.

**Stories:**
- `PAY-UC01` [P1] Shopper pays a cart through a gateway payment method (PAY-R01, PAY-R03, PAY-R11, PAY-R13)
  - Given a cart with positive total and an eligible payment method, when payment is processed, then a payment in checkout is claimed to processing and completed on success
  - Given settled payments already covering the total, when process_payments runs, then no further gateway call is made
  - Given a store-credit balance, when checkout payment methods are listed, then store credit is not among them
- `PAY-UC02` [P1] Staff captures, voids or refunds a payment from the back office (PAY-R04, PAY-R05, PAY-R06, PAY-R07, PAY-R08, PAY-R10)
  - Given a pending payment, when staff captures it, then a capture event is recorded and the payment completes
  - Given a completed payment, when staff voids it, then status becomes void and payment.voided is published once
  - Given a payment awaiting a provider webhook in requested, when staff tries to capture, then the action is refused
  - Given a completed payment, when staff refunds part of it, then a refund row is created with amount within the refundable balance
- `PAY-UC03` [P1] Customer returns goods and the refund settles against the original payment (PAY-R08, PAY-R09, PAY-R10)
  - Given an approved return, when its refund workflow runs, then a refund is created against the order's payment with the return as originator
  - Given a refund issued as store credit, when it completes, then a store-credit entry is written and no gateway credit happens
  - Given a refund larger than the remaining refundable amount, when created, then it is rejected
- `PAY-UC04` [P2] Shopper pays part of an order with a gift card or store credit (PAY-R09, PAY-R15)
  - Given a cart with a gift card covering part of the total, when checkout completes, then the gift card is redeemed and the remainder is charged
  - Given a gift card already fully redeemed, when applied to a new cart, then it cannot cover the balance
  - Given an order canceled with refund_payments, when issued gift cards are untouched by the buyer, then they are canceled with the order
- `PAY-UC05` [P2] Payment provider answers asynchronously via webhook (PAY-R02, PAY-R05, PAY-R12)
  - Given a payment in requested awaiting a capture answer, when the webhook arrives, then the capture event and payment settle to completed
  - Given a payment session abandoned at checkout, when the order is placed through another method, then the unused session is canceled by a job

## fulfillment (FUL) - Fulfillment packages, stock allocation and release, delivery methods and rates, tracking and digital auto-fulfillment.
- **Fulfillment**: id, number, order_id, cart_id, status, cost, currency, stock_location_id, delivery_method_id, tracking, fulfilled_at, delivered_at
- **FulfillmentItem**: id, fulfillment_id, line_item_id, variant_id, quantity, status
- **DeliveryMethod**: id, name, store_id, seller_id, storefront_visible, pickup_point_provider, fulfillment_provider
- **DeliveryRate**: id, fulfillment_id, delivery_method_id, cost, selected, unpriced
- **StockLocation**: id, store_id, name, backorderable, propagate_all_variants
- **StockLevel**: id, stock_location_id, variant_id, count_on_hand, backorderable
- **StockMovement**: id, stock_level_id, quantity, kind, cause_type, cause_id, reason
- States Fulfillment: unfulfilled -> fulfilled -> delivered | canceled
- States FulfillmentItem: on_hand -> backordered -> shipped | returned
- `FUL-R01` A fulfillment's status is unfulfilled, fulfilled, delivered or canceled and describes only what the merchant did - payment and stock readiness live in the fulfill workflow.
- `FUL-R02` A fulfillment can be fulfilled only when not already fulfilled or delivered, not canceled, and its provider allows it; delivery confirmation requires the fulfilled status.
- `FUL-R03` Order completion allocates stock by writing an allocated stock movement per tracked variant per fulfillment, raising the level's allocated count without moving physical stock.
- `FUL-R04` Canceling or shrinking a fulfillment writes released movements that withdraw the promise; manual corrections write signed adjusted movements that require a reason.
- `FUL-R05` A stock level's fill status yields on-hand units up to available count and backordered units only when the location is backorderable or the variant is a preorder.
- `FUL-R06` Available quantity is the physical pool minus allocated units minus active checkout reservations, clamped at zero; untracked variants report infinite supply.
- `FUL-R07` A manually created fulfillment (3PL or carrier API) moves requested units out of source fulfillments under the order row lock and restocks the source while unstocking the target across different locations.
- `FUL-R08` A fulfillment registered as already shipped keeps its explicit cost frozen, while a pending one is re-priced by the delivery rate engine before totals recalculation.
- `FUL-R09` Delivery methods are store- or seller-scoped, storefront-visibility gated, and eligible through rules, services, zones and pickup-point providers.
- `FUL-R10` A freight or 3PL rate may be unpriced and displays as quoted after review rather than as a zero cost.
- `FUL-R11` Digital fulfillment providers auto-fulfill at order placement with the payment gate forced, and ensure download links idempotently per unit quantity.
- `FUL-R12` The order's fulfillment_status is rolled up from live fulfillments - a single status wins, mixed shipped and unshipped reads partial, and all-canceled reads canceled or unfulfilled.
- `FUL-R13` Tracking numbers and carrier data update through the delivery tracking workflow, and shipping labels move through purchased, refund_requested and refunded.
- `FUL-R14` Returned goods re-enter stock through the returns receive workflow, which restocks the agreed stock location for the returned quantities.

**Stories:**
- `FUL-UC01` [P1] Order placement reserves stock without moving it (FUL-R03, FUL-R05, FUL-R06)
  - Given a placed order with tracked variants, when completion finalizes fulfillments, then allocated stock movements raise each level's allocated count
  - Given a variant with insufficient stock that is not backorderable, when availability is checked, then the shortfall is not sellable as backorder
  - Given a preorder variant, when stock runs out, then the shortfall becomes backordered units
- `FUL-UC02` [P1] Staff ships a fulfillment and marks it delivered (FUL-R01, FUL-R02, FUL-R13)
  - Given an unfulfilled fulfillment with stock allocated, when staff fulfills it, then status becomes fulfilled and units ship
  - Given a fulfilled fulfillment, when staff confirms delivery, then status becomes delivered
  - Given a delivered fulfillment, when staff tries to fulfill again, then it is refused
- `FUL-UC03` [P1] Staff creates a fulfillment for externally managed shipping (FUL-R07, FUL-R08)
  - Given a placed order, when staff creates a fulfillment with status shipped and an explicit cost, then units move from source fulfillments and the cost stays frozen
  - Given a pending manual fulfillment, when totals recalculate, then its cost is re-priced by the delivery rate engine
  - Given units moving between different stock locations, when the fulfillment is created, then the source is restocked and the target unstocked
- `FUL-UC04` [P2] Shopper chooses a delivery method and sees its rate at checkout (FUL-R09, FUL-R10)
  - Given a cart with a ship address, when delivery options are computed, then only eligible delivery methods with rates are offered
  - Given a freight delivery method returning an unpriced rate, when rates display, then it shows quoted after review instead of a zero price
- `FUL-UC05` [P2] Digital order delivers itself on placement (FUL-R11)
  - Given an order containing only digital goods, when it is placed, then its fulfillment auto-fulfills and download links are generated
  - Given a replayed completion, when auto-fulfillment runs again, then links are not duplicated

## promotions (PRM) - Promotions with rules and actions, coupon codes, eligibility windows and discount rows on carts and orders.
- **Promotion**: id, name, code, kind, match_policy, usage_limit, starts_at, expires_at, advertise, promotion_category_id
- **PromotionRule**: id, promotion_id, type, preferred_match_policy, preferences
- **PromotionAction**: id, promotion_id, type, preferences
- **CouponCode**: id, code, promotion_id, state, order_id, cart_id, deleted_at
- **OrderPromotion**: id, order_id, promotion_id, cart_id
- **Discount**: id, kind, amount, currency, line_item_id, fulfillment_id, promotion_id, promotion_action_id, code
- States CouponCode: unused -> used
- `PRM-R01` A promotion is either coupon_code or automatic kind, combines its rules under match_policy all or any, and may carry a usage limit plus a starts_at/expires_at window where expires_at must be later than starts_at.
- `PRM-R02` A promotion is active only inside its window - starts_at absent or past and expires_at absent or future - and ineligible once expired.
- `PRM-R03` Eligibility requires the promotion not expired, usage limit not exceeded, the promotable not blacklisted, and a coupon-code promotion's code actually held by the cart or order.
- `PRM-R04` A promotion without rules is eligible by default; exclusion rules must hold but never count toward the match policy and never pick the discounted lines.
- `PRM-R05` With match policy all every applicable rule must hold, with any at least one must hold, and applicable rules are only those whose applicability matches the promotable type.
- `PRM-R06` Built-in rule types cover user login, user, taxon, product, option value, one-use-per-user, market, item total, first order, customer group, currency, country, collection and channel.
- `PRM-R07` Promotion actions are create_adjustment for whole-order discounts, create_item_adjustments for per-line discounts, free_shipping for delivery discounts and create_line_items for free items.
- `PRM-R08` Every discount row must carry a non-positive amount enforced by validation and database check, and attach to exactly one of a line item or a fulfillment.
- `PRM-R09` Order-level promotion discounts are distributed proportionally across discountable line items using largest-remainder at application time; no order-attached discount rows exist.
- `PRM-R10` A discount never exceeds the line item amount or the order's item total, and products flagged not discountable are excluded from every promotion.
- `PRM-R11` Coupon codes are unique per store ignoring soft-deleted rows, move unused to used only when an order is placed with them, and a code left on an abandoned cart stays spendable by someone else.
- `PRM-R12` Usage limits count checkouts rather than orders, so a basket split across sellers spends the promotion once, measured through the discount rows its actions wrote.
- `PRM-R13` Switching a promotion from coupon to automatic kind or disabling multi-codes soft-deletes its coupon codes, and a random generated code is guaranteed unique.
- `PRM-R14` Deleting a promotion nullifies the discount rows' promotion foreign keys but keeps their provenance snapshot of code, value and value type.
- `PRM-R15` A persisted coupon code keeps its promotion in candidacy so the discount activates on the exact recalculation where the cart first qualifies, and deactivates the same way when it stops qualifying.

**Stories:**
- `PRM-UC01` [P1] Shopper applies a coupon code and gets a discount at checkout (PRM-R01, PRM-R03, PRM-R11, PRM-R15)
  - Given an active coupon promotion within its window, when the shopper enters the code on a qualifying cart, then the promotion applies and discount rows appear on recalculation
  - Given the cart stops qualifying, when totals recalculate, then the promotion's discounts deactivate
  - Given a code abandoned on a cart, when another shopper presents the same code, then it can still be used
- `PRM-UC02` [P1] Automatic promotion discounts qualifying carts without a code (PRM-R02, PRM-R04, PRM-R05, PRM-R06)
  - Given an automatic promotion with an item-total rule, when a cart crosses the threshold, then the discount applies without any code
  - Given a promotion with match policy all and two rules, when only one holds, then the promotion does not apply
  - Given a promotion whose only applicable rule is an exclusion that fails, when eligibility is checked, then the promotion is ineligible
- `PRM-UC03` [P1] Order-level discount distributes across line items (PRM-R07, PRM-R08, PRM-R09, PRM-R10)
  - Given an order-level percent promotion, when it applies, then the discount is split proportionally across discountable line items by largest remainder
  - Given a line item whose amount is smaller than its share, when distribution runs, then the discount never exceeds the line amount
  - Given a product flagged not discountable, when a promotion applies, then that line receives no discount
- `PRM-UC04` [P2] Merchant limits a promotion to first-time buyers or once per user (PRM-R06, PRM-R12)
  - Given a first-order promotion, when a returning customer checks out, then the promotion is ineligible
  - Given a usage-limited promotion already redeemed in another checkout of the same basket group, when eligibility is checked, then the limit blocks further use
- `PRM-UC05` [P2] Merchant generates batch coupon codes and retires them (PRM-R11, PRM-R13, PRM-R14)
  - Given a multi-code promotion, when codes are generated, then each code is unique and spendable once the order places
  - Given a promotion switched to automatic kind, when it saves, then its unused coupon codes are soft-deleted
  - Given a promotion deleted after orders used it, when discount rows are inspected, then they keep their code and value snapshot with null promotion link

## pricing (PRC) - Price resolution through catalogs and price lists, base prices per currency, volume tiers and money rounding.
- **Price**: id, variant_id, price_list_id, amount, compare_at_amount, currency, price_source
- **PriceList**: id, name, store_id, catalog_id, status, match_policy, currency, price_adjustment_percentage, starts_at, ends_at
- **PriceRule**: id, price_list_id, type, preferred_match_policy, preferences
- **Catalog**: id, name, store_id, parent_id
- **CatalogPrice**: id, catalog_id, variant_id, amount, currency
- **PriceHistory**: id, price_id, amount, currency
- States PriceList: draft -> active -> inactive | scheduled -> active
- `PRC-R01` Price resolution tries catalog-attached price lists first ordered nearest catalog node first, then rule-matched lists, then falls back to the variant's base price.
- `PRC-R02` Price lists sharing the same catalog node rank equally and the cheapest matching price wins, keeping list order stable on ties.
- `PRC-R03` The base price is the price row with no price_list for the requested currency; a variant without one in the store currency is not sellable there.
- `PRC-R04` A product sold at face value, such as a gift card denomination, is never priced from a price list.
- `PRC-R05` A line item's price is resolved through the pricing provider with a context of variant, owner, quantity, currency, market, channel, user and company, and snapshotted onto the line.
- `PRC-R06` Price lists carry statuses draft, active, inactive and scheduled, with explicit activate, deactivate and schedule workflows.
- `PRC-R07` Price list rules can target zone, volume quantity, user, market, customer group or channel, and the list's own match policy combines them.
- `PRC-R08` Volume pricing is expressed as price adjustment tiers or catalog price tiers, capped at ten breaks per variant per list per currency.
- `PRC-R09` A price list may compute prices automatically from a percentage adjustment over a base amount, and price writes publish events and record price history.
- `PRC-R10` Money is never a float - amounts are BigDecimal, persisted amounts round once to the currency precision and unit prices allow up to four decimals.
- `PRC-R11` A compare-at amount equal to the amount is removed before save, and compare-at drives the was-price display for sales.
- `PRC-R12` Cost price and cost currency are tracked separately from the sale price and are never exposed on storefront serializers.
- `PRC-R13` When a configured external pricing provider cannot answer under the store's strict pricing policy, resolution raises a provider-unavailable error instead of silently falling back.
- `PRC-R14` All money columns on carts and orders validate within plus/minus 10^15 and reject totals carrying more decimals than the currency allows.
- `PRC-R15` Price list prices may be placeholders with nil amount for lists that price on demand, while base prices require a non-negative amount within decimal(19,4) bounds.

**Stories:**
- `PRC-UC01` [P1] Shopper sees the right price for their market, currency and quantity (PRC-R01, PRC-R02, PRC-R05, PRC-R07)
  - Given an active price list matching the shopper's market, when a variant is priced, then the list price wins over the base price
  - Given two catalog-attached lists at the same node pricing the variant, when resolved, then the cheaper price wins
  - Given a quantity crossing a volume tier, when the line is priced, then the tier-adjusted amount applies
- `PRC-UC02` [P1] Catalog-attached price list overrides for a B2B company (PRC-R01, PRC-R04)
  - Given a company whose catalog attaches a price list, when its member checks out, then catalog lists resolve nearest node first
  - Given a gift card product, when priced, then only its base denomination applies and no list price can raise it
- `PRC-UC03` [P2] Merchant schedules and retires price lists (PRC-R06, PRC-R09)
  - Given a draft price list, when scheduled, then it activates at its window and deactivates outside it
  - Given a price change on an active list, when saved, then a price history row records the change and price events publish
- `PRC-UC04` [P2] External pricing engine failure under strict policy (PRC-R13)
  - Given a store configured with strict pricing and an unreachable external provider, when a price resolves, then the request fails with provider-unavailable rather than returning a wrong base price

## Non-functional
- `NF01` All money is BigDecimal; totals are validated to the currency's decimal precision (minimum two places) and unit prices to four.
- `NF02` Store-owned records are scoped per store; API lookups must be store-scoped and one store per installation is assumed.
- `NF03` External payment and shipping provider I/O never runs inside a DB transaction; gateway calls carry idempotency key spree-<payment.number>.
- `NF04` Order completion, payment claims and voids are idempotent and replay-safe via unique cart linkage, atomic status claims and compare-and-swap updates.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes spree/spree at commit 4d845ae7f2fa1a6a880a9574b04e27c18bcc8b08 (Spree 6.x); legacy state-machine APIs survive only as deprecated aliases.
- `A02` Coverage targets the core single-store purchase lifecycle; marketplace seller economics are summarized only where they intersect order completion.
- `A03` Payment gateways, tax providers and fulfillment providers are pluggable engines; rules describe the core contract, not any single provider.
- `A04` Store, Admin and Seller APIs are versioned v3; deprecated fields and webhook names keep working for five minor releases before removal.
- `A05` Admin and Store APIs paginate collections and filter them through model-declared allowlists; storefront reads use a publishable key while writes need secret keys or JWT.
- `A06` All API-facing identifiers are prefixed strings (cart_, prod_, promo_) resolved server-side; raw integer ids are never exposed.
- `A07` Payment-method credentials are stored as encrypted model preferences; rotation happens at the provider, not in core.

## Constraints
- **team**: Spree Commerce open-source community with commercial maintainers
- **deadline**: na: rolling releases on the Spree 6 line, no fixed deadline
- **budget_monthly**: na: self-hosted open-source platform; infrastructure budget belongs to each adopter
- **infra_allowed**: ['Ruby on Rails application server (Puma)', 'MySQL', 'PostgreSQL', 'SQLite', 'Redis', 'Docker container image']

## Technical plan
- **language**: Ruby on Rails engine (spree/core)
- **api**: Versioned REST APIs v3 (Store, Admin, Seller) with prefixed string identifiers
- **database**: ActiveRecord on MySQL, PostgreSQL or SQLite
- **cache_queue**: Redis for caching and ActiveJob/que backends
- **payments**: Pluggable payment-method engines calling external gateways
- **frontend**: Separate storefront and dashboard packages outside core
- `D01` Replace the single order state machine with three orthogonal axes - status, payment_status and fulfillment_status - written only by one status updater
  - because: Payment, refund and fulfillment records evolve independently; a single derived writer keeps the axes consistent (ORD-R04, ORD-R05, ORD-R06).
  - rejected: One linear order state machine encoding payment and fulfillment progress
  - accepted_loss: Callers must read three fields instead of one state and cannot infer payment progress from status alone
  - revisit_when: A new lifecycle axis is introduced that the updater cannot derive
- `D02` Ship a headless commerce engine: core plus separate versioned APIs and storefront/dashboard packages
  - because: Merchants and marketplaces need custom channels and UIs; core stays focused on domain rules (CHK-R15, PAY-R11).
  - rejected: A monolithic platform with the admin UI and storefront bundled into core
  - accepted_loss: Adopters must assemble, host and version more packages themselves
  - revisit_when: na: architectural direction is stable
- `D03` Model payments, taxes, shipping rates and pricing as pluggable provider engines behind core contracts
  - because: Providers differ per market and must be swapped without core changes; gateway calls carry idempotency keys and stay outside DB transactions (NF03, PAY-R03).
  - rejected: Hardcoded integrations with a single gateway, tax engine and carrier API
  - accepted_loss: The provider contract surface must stay backward compatible across minor releases (A04)
  - revisit_when: A provider API change forces a breaking contract revision
- `D04` Expose prefixed opaque identifiers (cart_, prod_, promo_) in APIs instead of raw integer primary keys
  - because: Prefixed ids prevent enumeration, clarify resource kinds and allow server-side resolution (A06, ORD-R03).
  - rejected: Exposing database primary keys directly in public API payloads
  - accepted_loss: Every API lookup pays an extra server-side resolution step
  - revisit_when: na: identifier scheme is contractual

## Data model
- **Cart**: id, token, customer_id, market_id, channel_id, currency, locale, email, ship_address_id, bill_address_id, coupon_code, gift_card_id, completed_at, total, item_total, payment_total, outstanding_balance
  - cart_id -> CartLineItem (one-to-many)
  - cart_id -> Order (one-to-many)
  - cart_id -> OrderGroup (one-to-one)
  - gift_card_id -> GiftCard (many-to-one)
  - cart_id -> Payment (one-to-many)
  - cart_id -> CouponCode (one-to-many)
  - cart_id -> OrderPromotion (one-to-many)
  - cart_id -> Fulfillment (one-to-many)
- **CartLineItem**: id, cart_id, variant_id, quantity, price, custom_fields
  - cart_id -> Cart (many-to-one)
- **PaymentSession**: id, external_id, status, payment_method_id, currency, amount, expires_at
  - payment_session_id -> Payment (one-to-many)
- **Order**: id, number, status, payment_status, fulfillment_status, currency, email, customer_id, cart_id, order_group_id, seller_id, market_id, total, item_total, delivery_total, discount_total, fee_total, tax_total, completed_at, canceled_at
  - cart_id -> Cart (many-to-one)
  - order_group_id -> OrderGroup (many-to-one)
  - order_id -> LineItem (one-to-many)
  - order_id -> Return (one-to-many)
  - order_id -> Exchange (one-to-many)
  - order_id -> Claim (one-to-many)
  - order_id -> Payment (one-to-many)
  - order_id -> Refund (one-to-many)
  - order_id -> Fulfillment (one-to-many)
  - order_id -> OrderPromotion (one-to-many)
  - order_id -> CouponCode (one-to-many)
- **LineItem**: id, order_id, variant_id, quantity, price, price_source, amount, discount_total, tax_total
  - order_id -> Order (many-to-one)
  - line_item_id -> FulfillmentItem (one-to-many)
  - line_item_id -> Discount (one-to-many)
- **OrderGroup**: id, cart_id
  - cart_id -> Cart (many-to-one)
  - order_group_id -> Order (one-to-many)
- **Return**: id, order_id, status, reason_id, stock_location_id
  - order_id -> Order (many-to-one)
  - stock_location_id -> StockLocation (many-to-one)
- **Exchange**: id, order_id, status
  - order_id -> Order (many-to-one)
- **Claim**: id, order_id, status, reason_id
  - order_id -> Order (many-to-one)
- **Payment**: id, number, amount, currency, status, payment_method_id, source_id, payment_session_id, response_code, order_id, cart_id
  - order_id -> Order (many-to-one)
  - cart_id -> Cart (many-to-one)
  - payment_session_id -> PaymentSession (many-to-one)
  - payment_id -> PaymentCaptureEvent (one-to-many)
  - payment_id -> Refund (one-to-many)
- **Refund**: id, payment_id, order_id, amount, currency, transaction_id, status, refund_reason_id, originator_type, originator_id
  - payment_id -> Payment (many-to-one)
  - order_id -> Order (many-to-one)
- **GiftCard**: id, code, amount, amount_used, amount_authorized, currency, status, customer_id
  - gift_card_id -> Cart (one-to-many)
- **StoreCredit**: id, user_id, amount, amount_used, currency, category, originator_type, originator_id
- **PaymentCaptureEvent**: id, payment_id, amount, status
  - payment_id -> Payment (many-to-one)
- **Fulfillment**: id, number, order_id, cart_id, status, cost, currency, stock_location_id, delivery_method_id, tracking, fulfilled_at, delivered_at
  - order_id -> Order (many-to-one)
  - cart_id -> Cart (many-to-one)
  - stock_location_id -> StockLocation (many-to-one)
  - delivery_method_id -> DeliveryMethod (many-to-one)
  - fulfillment_id -> FulfillmentItem (one-to-many)
  - fulfillment_id -> DeliveryRate (one-to-many)
  - fulfillment_id -> Discount (one-to-many)
- **FulfillmentItem**: id, fulfillment_id, line_item_id, variant_id, quantity, status
  - fulfillment_id -> Fulfillment (many-to-one)
  - line_item_id -> LineItem (many-to-one)
- **DeliveryMethod**: id, name, store_id, seller_id, storefront_visible, pickup_point_provider, fulfillment_provider
  - delivery_method_id -> Fulfillment (one-to-many)
  - delivery_method_id -> DeliveryRate (one-to-many)
- **DeliveryRate**: id, fulfillment_id, delivery_method_id, cost, selected, unpriced
  - fulfillment_id -> Fulfillment (many-to-one)
  - delivery_method_id -> DeliveryMethod (many-to-one)
- **StockLocation**: id, store_id, name, backorderable, propagate_all_variants
  - stock_location_id -> StockLevel (one-to-many)
  - stock_location_id -> Fulfillment (one-to-many)
  - stock_location_id -> Return (one-to-many)
- **StockLevel**: id, stock_location_id, variant_id, count_on_hand, backorderable
  - stock_location_id -> StockLocation (many-to-one)
  - stock_level_id -> StockMovement (one-to-many)
- **StockMovement**: id, stock_level_id, quantity, kind, cause_type, cause_id, reason
  - stock_level_id -> StockLevel (many-to-one)
- **Promotion**: id, name, code, kind, match_policy, usage_limit, starts_at, expires_at, advertise, promotion_category_id
  - promotion_id -> PromotionRule (one-to-many)
  - promotion_id -> PromotionAction (one-to-many)
  - promotion_id -> CouponCode (one-to-many)
  - promotion_id -> OrderPromotion (one-to-many)
  - promotion_id -> Discount (one-to-many)
- **PromotionRule**: id, promotion_id, type, preferred_match_policy, preferences
  - promotion_id -> Promotion (many-to-one)
- **PromotionAction**: id, promotion_id, type, preferences
  - promotion_id -> Promotion (many-to-one)
  - promotion_action_id -> Discount (one-to-many)
- **CouponCode**: id, code, promotion_id, state, order_id, cart_id, deleted_at
  - promotion_id -> Promotion (many-to-one)
  - order_id -> Order (many-to-one)
  - cart_id -> Cart (many-to-one)
- **OrderPromotion**: id, order_id, promotion_id, cart_id
  - order_id -> Order (many-to-one)
  - promotion_id -> Promotion (many-to-one)
  - cart_id -> Cart (many-to-one)
- **Discount**: id, kind, amount, currency, line_item_id, fulfillment_id, promotion_id, promotion_action_id, code
  - line_item_id -> LineItem (many-to-one)
  - fulfillment_id -> Fulfillment (many-to-one)
  - promotion_id -> Promotion (many-to-one)
  - promotion_action_id -> PromotionAction (many-to-one)
- **Price**: id, variant_id, price_list_id, amount, compare_at_amount, currency, price_source
  - price_list_id -> PriceList (many-to-one)
  - price_id -> PriceHistory (one-to-many)
- **PriceList**: id, name, store_id, catalog_id, status, match_policy, currency, price_adjustment_percentage, starts_at, ends_at
  - catalog_id -> Catalog (many-to-one)
  - price_list_id -> Price (one-to-many)
  - price_list_id -> PriceRule (one-to-many)
- **PriceRule**: id, price_list_id, type, preferred_match_policy, preferences
  - price_list_id -> PriceList (many-to-one)
- **Catalog**: id, name, store_id, parent_id
  - parent_id -> Catalog (many-to-one)
  - catalog_id -> CatalogPrice (one-to-many)
  - catalog_id -> PriceList (one-to-many)
- **CatalogPrice**: id, catalog_id, variant_id, amount, currency
  - catalog_id -> Catalog (many-to-one)
- **PriceHistory**: id, price_id, amount, currency
  - price_id -> Price (many-to-one)

## Contracts
- Contract `cart-checkout-completion` [job] checkout -> orders -> payments (t, h, r, e, e, -, p, h, a, s, e,  , p, r, e, p, a, r, e, /, p, a, y, m, e, n, t, /, f, i, n, a, l, i, z, e,  , p, i, p, e, l, i, n, e,  , -, >,  , C, H, K, -, R, 0, 5, ;,  , e, x, p, e, c, t, e, d, -, t, o, t, a, l,  , r, e, c, h, e, c, k,  , i, n, s, i, d, e,  , l, o, c, k,  , -, >,  , C, H, K, -, R, 0, 7)
  - idempotency: unique orders.cart_id plus replay path returns the existing order (CHK-R06, ORD-R03)
  - on_failure: Cart stays in draft; completion error is surfaced to the shopper and can be retried
- Contract `payment-gateway-calls` [http] payments -> payment-gateway (a, t, o, m, i, c,  , c, l, a, i, m,  , b, e, f, o, r, e,  , c, a, p, t, u, r, e,  , -, >,  , P, A, Y, -, R, 0, 3, ;,  , c, a, p, t, u, r, e, /, v, o, i, d,  , c, o, m, p, a, r, e, -, a, n, d, -, s, w, a, p,  , -, >,  , P, A, Y, -, R, 0, 5, ,,  , P, A, Y, -, R, 0, 6)
  - idempotency: gateway calls carry the idempotency key spree-<payment.number> outside DB transactions (NF03)
- Contract `order-lifecycle-events` [event] orders -> webhook-subscribers -> storefront (s, t, a, t, u, s, /, p, a, y, m, e, n, t, _, s, t, a, t, u, s, /, f, u, l, f, i, l, l, m, e, n, t, _, s, t, a, t, u, s,  , d, e, r, i, v, e, d,  , a, x, e, s,  , -, >,  , O, R, D, -, R, 0, 4, ;,  , c, a, n, c, e, l, l, a, t, i, o, n,  , r, e, l, e, a, s, e, s,  , p, a, y, m, e, n, t, s,  , a, n, d,  , f, u, l, f, i, l, l, m, e, n, t, s,  , -, >,  , O, R, D, -, R, 1, 2)
  - idempotency: order completion emits lifecycle events once; repeated completion replays without re-emitting (CHK-R12, ORD-R03)
  - on_failure: Event delivery failures are retried by the dispatcher; order state is already committed
- Contract `stock-movement-writes` [event] fulfillment -> orders -> pricing (a, l, l, o, c, a, t, e, d, /, r, e, l, e, a, s, e, d,  , m, o, v, e, m, e, n, t,  , k, i, n, d, s,  , -, >,  , F, U, L, -, R, 0, 3, ,,  , F, U, L, -, R, 0, 4, ;,  , a, v, a, i, l, a, b, l, e,  , p, o, o, l,  , m, a, t, h,  , -, >,  , F, U, L, -, R, 0, 5, ,,  , F, U, L, -, R, 0, 6)
  - idempotency: allocation and release movements are written once per fulfillment transition (FUL-R03, FUL-R04)
  - on_failure: Movement write fails inside the same transaction as the fulfillment change, so stock and fulfillment never diverge
- Contract `post-sale-returns-api` [http] orders -> admin-dashboard (r, e, t, u, r, n,  , a, n, d,  , e, x, c, h, a, n, g, e,  , s, t, a, t, e,  , m, a, c, h, i, n, e, s,  , -, >,  , O, R, D,  , d, o, m, a, i, n, ;,  , r, e, s, t, o, c, k,  , o, n,  , r, e, c, e, i, v, e,  , -, >,  , F, U, L, -, R, 1, 4)
  - idempotency: return/exchange/claim transitions are state-machine guarded and repeatable reads are safe

---
Gate status: OK
