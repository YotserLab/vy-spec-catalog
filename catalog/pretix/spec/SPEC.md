# Spec (generated; do not edit)

**Event ticketing platform where organizers configure events, products and capacity quotas, buyers place orders that expire unless paid, and attendees are admitted through scanned check-ins.**  (size M)

**Users:** organizer: Staff member who configures events, products, quotas, vouchers and check-in lists and manages orders in the backend; buyer: Person who purchases tickets through the presale shop and can later view or change their order with the order secret; attendee: Person named on an order position whose ticket is scanned at the venue; device: Check-in scanner or box-office hardware authenticated per event that performs scans, including offline; api_client: External integration authenticated with organizer-level tokens that manages events and orders over the REST API; payment_provider: Pluggable payment method implementation that confirms, fails and refunds payments

**Scope:** event and subevent product catalog with items, variations, add-ons, bundles and per-order limits; quota availability computation, quota blocking by vouchers, close-on-sold-out and release-after-exit; waiting list entries and automatic single-use voucher assignment when capacity frees; cart reservation, order placement, payment deadline and automatic expiry; order approval, cancellation with or without fee, reactivation and expiry extension; voucher lifecycle: usage limits, quota blocking, price effects, budgets and seat binding; payment and refund state machines, overpayment and underpayment bookkeeping; check-in lists, scan validation, entry and exit semantics, custom rules and automatic checkout; seat maps, seat category mapping, seat availability holds and minimal-distance seating

**Out of scope:** payment provider implementations (Stripe, PayPal, bank transfer) and their webhook contracts; plugin system behavior, ticket output formats and PDF rendering; tax rule engine internals and per-country taxation specifics beyond their recorded order effects; customer accounts, membership types and gift card lifecycles beyond order cancellation constraints; organizer and user management, teams, permissions and authentication; invoice numbering, content and transmission beyond the cancellation effects recorded here; widget JavaScript, public shop presentation details and presale page composition; reusable media (NFC), device provisioning and organizer-level settings

## catalog (CAT) - Events, event-series dates and the sellable product catalog of items, variations, add-ons and bundles.
- **Event**: id, organizer_id, slug, name, currency, timezone, date_from, date_to, presale_start, presale_end, has_subevents, live, seating_plan_id
- **SubEvent**: id, event_id, name, date_from, date_to, presale_start, presale_end, active, seating_plan_id
- **Item**: id, event_id, category_id, name, active, default_price, free_price, free_price_suggestion, tax_rule_id, admission, available_from, available_until, require_voucher, require_approval, hide_without_voucher, require_bundling, allow_cancel, min_per_order, max_per_order, all_sales_channels
- **ItemVariation**: id, item_id, value, active, default_price, available_from, available_until, require_approval
- **ItemAddOn**: id, base_item_id, addon_category_id, min_count, max_count, price_included, multi_allowed
- **ItemBundle**: id, base_item_id, bundled_item_id, bundled_variation_id, count, designated_price
- **SubEventItem**: subevent_id, item_id, price, disabled, available_from, available_until
- States Item: inactive -> active; sellable window = available_from .. available_until
- States SubEvent: active -> inactive; independent presale window per date
- `CAT-R01` Orders can only be placed while presale is running, i.e. after presale_start and before presale_end of the event or the selected subevent; ordering before start or after end is rejected.
- `CAT-R02` An item is sellable only when active is true and the current time is inside its available_from and available_until window.
- `CAT-R03` An item outside its sales window is either hidden or shown as unavailable depending on its available_from_mode and available_until_mode.
- `CAT-R04` An item that has variations is never sold directly; every position must reference one specific variation.
- `CAT-R05` Each variation is independently gated by its own active flag and its own available_from/available_until window.
- `CAT-R06` The number of positions for one item in a single order is bounded by the item's min_per_order and max_per_order, and the whole order is bounded by min(event max_items_per_order, system PRETIX_MAX_ORDER_SIZE).
- `CAT-R07` An item with require_voucher can only be ordered when the cart position carries a valid voucher; with hide_without_voucher it is not even listed without one.
- `CAT-R08` If any ordered item or variation has require_approval, the created order is flagged require_approval and stays unpaid until an organizer approves it.
- `CAT-R09` An add-on links an add-on category to a base item with a min_count/max_count range; the pair (base_item, addon_category) is unique, min_count may not exceed max_count, and the same add-on product can be chosen repeatedly only when multi_allowed is set.
- `CAT-R10` Add-ons marked price_included are added to the order at zero price even when the add-on product normally costs money.
- `CAT-R11` A bundle automatically adds count units of the bundled item or variation to every base item sold, and each unit consumes quota of the bundled product.
- `CAT-R12` A bundle's designated_price is a display-only share of the base price for tax attribution and is never added to the order total.
- `CAT-R13` Products in an add-on category and products with require_bundling cannot be sold standalone, only as add-ons or bundle components.
- `CAT-R14` Items and variations are restricted to all_sales_channels or their limit_sales_channels list, and a variation cannot be sold on a channel its product does not allow.
- `CAT-R15` For event series, a subevent is mandatory on positions, quotas, waiting-list entries and quota-blocking vouchers, and SubEventItem/SubEventItemVariation records can disable or reprice a product per date.

**Stories:**
- `CAT-UC01` [P1] Organizer publishes a ticket product with variations for an event (CAT-R02, CAT-R04, CAT-R05)
  - Given an active item with two variations inside its sales window, when the buyer opens the shop, then each active variation is offered separately
  - Given an item with variations, when a position is created without a variation, then the order is rejected
- `CAT-UC02` [P1] Buyer orders only products currently inside their sales window (CAT-R01, CAT-R02, CAT-R03)
  - Given an event before presale_start, when the buyer tries to order, then the order is rejected as booking not started
  - Given an item with available_until in the past, when the buyer opens the shop, then it is hidden or shown as unavailable per its mode
- `CAT-UC03` [P1] Organizer limits how many tickets one order may contain (CAT-R06)
  - Given an item with max_per_order 2, when the buyer puts 3 positions of it in one order, then the surplus is refused at checkout
- `CAT-UC04` [P2] Buyer configures add-ons for a base ticket (CAT-R09, CAT-R10, CAT-R13)
  - Given a base item allowing up to 2 add-ons of a category, when the buyer selects 3, then the third add-on is rejected
  - Given a price_included add-on, when the order is placed, then the add-on position has zero price
- `CAT-UC05` [P2] Buyer purchases a bundle that includes merchandise (CAT-R11, CAT-R12)
  - Given a bundle of ticket plus 2 shirts, when one ticket is bought, then two bundled shirt positions are created and consume shirt quota
- `CAT-UC06` [P2] Organizer runs an event series with per-date overrides (CAT-R15)
  - Given a SubEventItem marked disabled for one date, when a buyer orders for that date, then the product is not available but stays orderable for other dates

## quotas (QUA) - Capacity pools linked to products, their five-consumer availability computation, and the waiting list that releases single-use vouchers when capacity frees.
- **Quota**: id, event_id, subevent_id, name, size, items, variations, ignore_for_event_availability, close_when_sold_out, closed, release_after_exit, cached_availability_paid_orders
- **AvailabilityResult**: code, number_left
- **WaitingListEntry**: id, event_id, subevent_id, email, name_parts, item_id, variation_id, voucher_id, priority, created, locale
- States Quota: open -> closed | unlimited; availability ranks OK(100) > RESERVED(20) > ORDERED(10) > GONE(0)
- States WaitingListEntry: waiting -> voucher_assigned (one-way); anonymized entries can no longer receive vouchers
- `QUA-R01` A quota is a named capacity pool bound to one event and optionally one subevent, linked to any number of items and variations; a null size means unlimited capacity.
- `QUA-R02` A product's availability is the worst result across all linked quotas, and the remaining number is the smallest quota remainder divided by the units the product consumes per sale.
- `QUA-R03` Quota consumption counts non-canceled positions of orders in status paid or pending; canceled, expired and refunded orders release their consumption.
- `QUA-R04` A quota with release_after_exit stops counting positions whose latest scan on a non-re-entry check-in list is an exit.
- `QUA-R05` Unexpired vouchers with block_quota consume max_usages minus redeemed per affected quota.
- `QUA-R06` Unexpired cart positions consume quota, except positions whose voucher blocks quota and is still valid.
- `QUA-R07` Waiting list entries without an assigned voucher consume quota whenever the waiting list is counted.
- `QUA-R08` Availability degrades in fixed order: exhausted by paid orders yields GONE, by pending orders, blocking vouchers or waiting list yields ORDERED, by carts yields RESERVED; any leftover yields OK, while null size short-circuits to OK and size 0 to GONE without counting.
- `QUA-R09` A closed quota always reports sold out, and close_when_sold_out automatically closes the quota permanently the first time its computed availability reaches ORDERED or worse.
- `QUA-R11` Quota-affecting writes lock the affected quota rows plus the event so concurrent checkouts cannot oversell, and while read-side availability may come from a per-event cache up to 120 seconds old, the order-time check always recomputes under locks.
- `QUA-R12` A waiting list entry is unique per event, item, variation, subevent and case-insensitive email while no voucher is assigned, up to waiting_list_limit_per_user entries per user.
- `QUA-R13` Sending a waiting-list voucher creates a single-use voucher with block_quota valid for waiting_list_hours, and fails when the product is unavailable without counting the waiting list, the entry already has a voucher, or the email was anonymized.
- `QUA-R14` Automatic waiting-list assignment processes entries ordered by priority descending then creation time, locks all touched quotas, and skips entries whose presale is not running, whose auto-disable deadline passed or whose item is inactive or outside its sales window.
- `QUA-R15` For products mapped to seat categories, waiting-list vouchers are only sent when free seats for that product exceed the already-issued unexpired waiting-list vouchers, since quota alone cannot prove a seat exists.

**Stories:**
- `QUA-UC01` [P1] Buyer sees whether a product can still be bought (QUA-R02, QUA-R03, QUA-R08)
  - Given a quota of 10 with 10 paid positions, when availability is computed, then the product reports GONE
  - Given a quota of 10 with 9 paid and 1 unexpired cart position, when availability is computed, then it reports RESERVED
- `QUA-UC02` [P1] Two buyers race for the last remaining ticket (QUA-R11, QUA-R12)
  - Given one seat of quota left, when two checkouts run concurrently, then the quota rows are locked and only one order is created
- `QUA-UC03` [P1] Buyer joins the waiting list of a sold-out product (QUA-R07, QUA-R12)
  - Given a sold-out variation, when the buyer submits their email, then a waiting list entry is created
  - Given an existing voucher-less entry for the same email and product, when the buyer joins again, then the entry is rejected as duplicate
- `QUA-UC04` [P1] Waiting list entry receives a time-limited voucher when capacity frees (QUA-R13, QUA-R14)
  - Given a waiting entry and freed quota, when assignment runs, then a single-use quota-blocking voucher valid for the configured hours is created and mailed
  - Given an entry that already has a voucher, when assignment runs again, then no second voucher is issued
- `QUA-UC05` [P2] Organizer permanently closes a quota once it sold out (QUA-R09)
  - Given a quota with close_when_sold_out, when availability first reaches ORDERED, then closed is set and later cancellations do not reopen sales
- `QUA-UC06` [P2] Seated event sends waiting-list vouchers only when seats exist (QUA-R14, QUA-R15)
  - Given a product mapped to seat categories with free quota but no free seat, when assignment runs, then no voucher is issued

## orders (ORD) - Cart reservation and order lifecycle from placement through payment deadline, expiry, approval, cancellation and reactivation.
- **Order**: id, code, status, organizer_id, event_id, customer_id, email, secret, datetime, expires, total, testmode, require_approval, valid_if_pending, cancellation_date, sales_channel_id
- **OrderPosition**: id, order_id, positionid, item_id, variation_id, subevent_id, seat_id, price, secret, canceled, blocked, addon_to_id, voucher_id, valid_from, valid_until
- **CartPosition**: id, cart_id, event_id, item_id, variation_id, subevent_id, seat_id, price, expires, voucher_id
- **OrderFee**: id, order_id, fee_type, value, tax_rate, tax_value, canceled
- States Order: pending -> paid | expired | canceled; expired -> pending (extend); canceled -> pending|paid (reactivate)
- States OrderPosition: active -> canceled (soft delete; hidden from default manager)
- States CartPosition: reserved(expires in future) -> expired | converted to OrderPosition
- `ORD-R01` Order status is one of pending, paid, expired or canceled.
- `ORD-R02` The order code is unique per organizer and generated from an alphabet without ambiguous characters; testmode orders carry a 0 at the second position, a character otherwise unused.
- `ORD-R03` Accessing or changing an order as a buyer requires the order code plus its secret.
- `ORD-R04` expires is the earlier of the configured payment term and payment_term_last; term mode days adds whole days ending 23:59:59 in the event timezone shifted off weekends when payment_term_weekdays is set, while mode minutes adds minutes directly.
- `ORD-R05` A cart position reserves its products for reservation_time minutes (default 30); after expiry it releases quota and seat holds.
- `ORD-R06` Checkout re-validates quotas, voucher usages and budgets, and always rechecks seats since seats may never be overbooked, even inside the reservation window.
- `ORD-R07` A pending order whose expires passed is marked expired by the periodic task only when payment_term_expire_automatically is set, the grace period payment_term_expire_delay_days (weekend-shifted, capped at payment_term_last) elapsed, and the order has no cancellation fee, is not valid_if_pending and is not awaiting approval; valid_if_pending also makes a pending order behave as paid for check-in and downloads.
- `ORD-R08` Cancellation is allowed only while the order is pending, paid or expired and has positions; cancelling without a fee sets status canceled, cancels all positions, decrements redeemed on used vouchers, cancels granted memberships and generates a cancellation invoice when an uncanceled invoice exists.
- `ORD-R09` Cancelling with a cancellation fee cancels all positions but keeps the order at total equal to the fee with status paid if payments already cover it or pending otherwise; the fee may never exceed the order total.
- `ORD-R10` Cancellation fails when a gift card issued by the order was already partially redeemed; otherwise the card value is rolled back by a negative transaction.
- `ORD-R11` A buyer may self-cancel only while enabled by event settings, all items allow cancellation, no position is checked in or blocked, issued gift cards are unredeemed, granted memberships unused and the change deadline has not passed.
- `ORD-R12` An order flagged require_approval can only be approved or denied while pending; approving clears the flag, recomputes the expiry and confirms a zero-amount free payment for zero totals, while denying cancels the order, generates a cancellation invoice and decrements voucher usages.
- `ORD-R13` Extending moves expires to a future date and reactivating restores a canceled order; both re-check quota, vouchers and memberships unless forced, and a reactivated order becomes paid when payments minus refunds already cover the total, else pending.
- `ORD-R14` Only testmode orders may be hard-deleted; deletion decrements voucher usages, detaches gift-card transactions and memberships, and removes positions, fees, payments and refunds.
- `ORD-R15` pending_sum equals total minus confirmed payments plus active refunds, computed against a zero total for canceled orders; a paid order with positive pending_sum is underpaid, a negative remainder is overpaid.

**Stories:**
- `ORD-UC01` [P1] Buyer places an order from a reserved cart (ORD-R01, ORD-R02, ORD-R04, ORD-R05, ORD-R06)
  - Given a cart inside its reservation window with quota left, when the buyer confirms checkout, then an order in status pending is created with a unique code and a payment deadline
  - Given a cart whose seat was taken meanwhile, when the buyer confirms checkout, then the seat position is rejected even though the reservation was still valid
- `ORD-UC02` [P1] Unpaid order expires automatically after its grace period (ORD-R07)
  - Given payment_term_expire_automatically and a pending order past expires plus delay, when the periodic task runs, then the order is marked expired and its quota is released
  - Given a valid_if_pending order past expires, when the task runs, then the order stays pending
- `ORD-UC03` [P1] Buyer cancels their own order (ORD-R08, ORD-R11)
  - Given a paid order with cancellable items and no check-ins, when the buyer cancels before the deadline, then the order is canceled and voucher usages released
  - Given a position already checked in, when the buyer tries to cancel, then self-cancel is refused
- `ORD-UC04` [P1] Organizer cancels an order keeping a cancellation fee (ORD-R09, ORD-R10)
  - Given a paid order and a fee below the total, when the organizer cancels with fee, then all positions are canceled, the total becomes the fee and the order stays paid
  - Given a fee above the total, when the organizer cancels, then the request is rejected
- `ORD-UC05` [P2] Organizer approves or denies an order requiring approval (ORD-R12)
  - Given a pending order with require_approval, when the organizer approves, then the flag clears and the payment deadline is recomputed
  - Given a pending order with require_approval, when the organizer denies, then the order is canceled and the invoice canceled
- `ORD-UC06` [P2] Organizer revives an expired or canceled order (ORD-R13)
  - Given an expired order whose quota is gone, when the organizer extends the deadline without force, then the extension is rejected
  - Given a canceled order with sufficient payments, when it is reactivated, then it returns to status paid

## vouchers (VCH) - Voucher codes that reserve quota, unlock hidden products, change prices within a discount budget or hold a specific seat.
- **Voucher**: id, event_id, subevent_id, code, max_usages, redeemed, min_usages, budget, valid_until, block_quota, allow_ignore_quota, price_mode, value, item_id, variation_id, quota_id, seat_id, tag, show_hidden_items, all_addons_included, all_bundles_included
- States Voucher: usable (redeemed < max_usages and not expired) -> exhausted | expired; no reverse transition
- `VCH-R01` The voucher code is unique per event case-insensitively, at least 5 characters long and stored uppercase.
- `VCH-R02` A voucher is redeemable only while redeemed is below max_usages and valid_until is unset or in the future.
- `VCH-R03` max_usages can never be lowered below the current redeemed count nor below min_usages, and a voucher can only be deleted while redeemed is zero and no order position references it.
- `VCH-R04` min_usages requires the first redemption of the voucher to cover at least min_usages minus already redeemed matching products; later usages may be smaller.
- `VCH-R05` A voucher must target either one item optionally with one variation or one quota, never both, and a quota-blocking voucher always requires one of the two.
- `VCH-R06` Vouchers cannot be created for products in add-on categories or products with require_bundling.
- `VCH-R07` A block_quota voucher reserves max_usages minus redeemed units in every affected quota while valid, and creating or reactivating quota blocking is rejected when the quotas cannot absorb the reservation.
- `VCH-R08` An allow_ignore_quota voucher can be redeemed even when the product's quotas are sold out.
- `VCH-R09` price_mode set replaces the price by value, subtract reduces it by value floored at zero, percent reduces it by value percent, and none leaves it unchanged; results are rounded per currency, and currencies configured with fewer than two decimals requantize the voucher-adjusted price.
- `VCH-R10` When budget is set, the per-position discount is recorded as voucher_budget_use and the sum over pending and paid orders may never exceed the budget; later redemptions are discounted less or not at all.
- `VCH-R11` A seat voucher requires an existing currently available seat, a subevent for event series, the product mapped to that seat, and single use with min and max usages equal to one.
- `VCH-R12` A quota voucher applies to every item and variation linked to that quota; an item voucher applies to the item; a variation voucher only to that variation.
- `VCH-R13` Turning a cart or order position with a voucher into an order increments redeemed; cancelling, denying or deleting positions decrements it but never below zero.
- `VCH-R14` For event series a block_quota voucher must name a subevent, and a subevent may never be set on vouchers of a non-series event.
- `VCH-R15` Waiting-list vouchers are auto-created with max_usages 1, block_quota true and a validity of waiting_list_hours.

**Stories:**
- `VCH-UC01` [P1] Organizer issues a voucher that reserves quota for invitees (VCH-R01, VCH-R05, VCH-R07)
  - Given a quota with 5 free units, when the organizer creates a block_quota voucher with max_usages 3, then the product immediately reports 3 fewer available units
  - Given a sold-out quota, when a blocking voucher is created without allow_ignore_quota, then it is rejected
- `VCH-UC02` [P1] Buyer redeems a discount voucher (VCH-R02, VCH-R09, VCH-R13)
  - Given a percent voucher of 25 on a 40.00 product, when the buyer redeems it, then the position price is 30.00
  - Given an already exhausted voucher, when the buyer redeems it, then it is refused and the position removed
- `VCH-UC03` [P1] Buyer uses a voucher to bypass a sold-out product (VCH-R08)
  - Given a GONE quota and an allow_ignore_quota voucher, when the buyer checks out, then the order succeeds despite the sold-out state
- `VCH-UC04` [P2] Voucher discount budget is consumed across orders (VCH-R10)
  - Given a voucher with budget 100 of which 80 is used, when a redemption would discount 30, then only 20 is discounted on that position
- `VCH-UC05` [P2] Organizer pins a voucher to a specific seat (VCH-R11)
  - Given a free seat mapped to product P, when a seat voucher for P is created, then the seat is held for that voucher until it expires
- `VCH-UC06` [P2] Multi-use voucher enforces its minimum on first redemption (VCH-R04)
  - Given a voucher with min_usages 3 used for the first time, when the cart contains only 1 matching product, then checkout is rejected

## payments (PAY) - Payment and refund state machines on orders, race-safe confirmation, late-payment policy and refund allocation across payments.
- **OrderPayment**: id, order_id, local_id, state, amount, provider, fee_id, info, created, payment_date
- **OrderRefund**: id, order_id, payment_id, local_id, state, source, amount, provider, comment, created, execution_date
- **OrderFee**: id, order_id, fee_type, value, tax_rate, tax_value, canceled
- States OrderPayment: created -> pending -> confirmed | failed | canceled; confirmed -> refunded
- States OrderRefund: created -> transit -> done | failed | canceled; external -> done
- `PAY-R01` A payment state is one of created, pending, confirmed, failed, canceled or refunded.
- `PAY-R02` Confirming an already confirmed payment is ignored under a row lock, so duplicate provider callbacks are idempotent.
- `PAY-R03` Failing a payment that is already confirmed, failed or refunded is ignored; a canceled payment may still be marked failed, and failure mails are never sent when the payment was canceled or the order is already paid, canceled or expired.
- `PAY-R04` The order is marked paid only when confirmed plus refunded payments minus active refunds reach the order total; a partial confirmation leaves the order pending.
- `PAY-R05` Marking the order paid re-validates quota inside the transaction and aborts with a quota-exceeded error unless force is set.
- `PAY-R06` A payment is rejected after payment_term_last unless explicitly ignored, and after order expiry it requires the payment_term_accept_late setting or force.
- `PAY-R07` An order flagged require_approval cannot be marked paid until it is approved.
- `PAY-R08` A refund state is one of created, transit, done, failed, canceled or external, and its source is admin, buyer or external.
- `PAY-R09` A payment becomes refunded only when the sum of its done, transit and created refunds reaches its amount.
- `PAY-R10` A refund marked done sets its execution date without changing the order status, and a refund recorded from an external source is marked done automatically when it zeroes the order's open balance.
- `PAY-R11` The open balance of an order is total minus confirmed payments plus refunds in created, transit or done state, computed against a zero total for canceled orders.
- `PAY-R12` Automatic refund proposals prefer a payment with exactly the refundable amount, then the smallest payment covering it partially, then the largest refundable remainder, restricted to providers that support the needed refund type.
- `PAY-R13` Payments and refunds carry per-order sequence numbers, producing human-readable identifiers CODE-P-n and CODE-R-n.
- `PAY-R14` Fee types are payment, shipping, service, giftcard, cancellation or other and non-canceled fees count into the total; a cancellation fee is taxed by the configured cancellation tax mode and may never exceed the order total.
- `PAY-R15` Approving a zero-total order creates and confirms a zero-amount payment with provider 'free'.

**Stories:**
- `PAY-UC01` [P1] Buyer pays for a pending order (PAY-R02, PAY-R04, PAY-R05)
  - Given a pending order of 50.00, when a 50.00 payment confirms, then the order becomes paid and the payer is mailed
  - Given a confirmed payment of 20.00 on a 50.00 order, when confirmation finishes, then the order stays pending
- `PAY-UC02` [P1] Provider callbacks arrive twice or out of order (PAY-R02, PAY-R03)
  - Given an already confirmed payment, when a second confirm callback arrives, then it is ignored without error
  - Given a confirmed payment, when a late failure callback arrives, then it is ignored and the payment stays confirmed
- `PAY-UC03` [P1] Organizer refunds a paid order (PAY-R08, PAY-R09, PAY-R12)
  - Given two confirmed payments, when the organizer refunds the order total, then refunds are proposed so the smallest number of provider refunds is needed
  - Given a payment whose refunds reach its amount, when the last refund completes, then the payment turns refunded
- `PAY-UC04` [P2] Payment arrives after the deadline (PAY-R05, PAY-R06, PAY-R07)
  - Given an expired order without payment_term_accept_late, when the payment confirms, then marking paid is rejected
  - Given a pending order past expiry whose quota is gone, when the payment confirms without force, then the quota check fails the confirmation
- `PAY-UC05` [P2] Provider reports a refund executed outside the system (PAY-R10)
  - Given an order whose open balance equals the external refund, when the refund is recorded, then it is immediately marked done
- `PAY-UC06` [P2] Organizer approves a free order (PAY-R15)
  - Given a pending approval order totaling 0.00, when it is approved, then a free payment is confirmed and the order becomes paid

## admission (ADM) - Check-in lists and scan validation for entries and exits, custom admission rules, and seat-level allocation with seat holds and distancing.
- **CheckinList**: id, event_id, subevent_id, name, all_products, limit_products, include_pending, addon_match, allow_entry_after_exit, allow_multiple_entries, consider_tickets_used, ignore_in_statistics, exit_all_at, rules
- **Checkin**: id, position_id, list_id, type, successful, error_reason, datetime, created, device_id, gate_id, nonce, forced, force_sent, auto_checked_in
- **Seat**: id, event_id, subevent_id, seat_guid, zone_name, row_name, seat_label, product_id, blocked
- **SeatingPlan**: id, organizer_id, name, layout
- **SeatCategoryMapping**: id, event_id, subevent_id, layout_category, product_id
- States Checkin: scan -> successful entry|exit | failed(error_reason)
- States Seat: free -> held(cart|voucher) -> sold(pending|paid order) | blocked
- `ADM-R01` A check-in is of type entry or exit; failed scans are also recorded with successful false and one of the documented error reasons.
- `ADM-R02` Check-in requires a non-canceled position of a paid order, or a pending order only when it is valid_if_pending or the list include_pending flag is set and unpaid orders are accepted.
- `ADM-R03` A scan is rejected when the position is blocked, the order still awaits approval, the ticket validity window valid_from/valid_until does not cover an entry scan, the product is not on the list, or the subevent does not match the list.
- `ADM-R04` An entry scan is allowed when no check-in exists on the list, all previous scans on the list are exits, or allow_entry_after_exit is set and the last scan was an exit; allow_multiple_entries accepts repeated entries.
- `ADM-R05` Repeating a scan with the same nonce is silently ignored, making device uploads idempotent.
- `ADM-R06` Forced scans record forced and force_sent so offline-granted entries that would have failed online remain distinguishable.
- `ADM-R07` Custom list rules are a whitelisted JSON-logic subset whose top level must be a comparison, and/or, and a scan is rejected with reason rules when evaluation is false or fails.
- `ADM-R08` Questions flagged ask_during_checkin must be answered at scan time unless the check-in is forced or the device does not support questions.
- `ADM-R09` exit_all_at automatically creates exit check-ins for every position still inside at that instant and then reschedules itself to the same time on the next day in the event timezone.
- `ADM-R10` A check-in on a list counts the ticket as used for customer cancellation and change restrictions only when the list's consider_tickets_used flag is set.
- `ADM-R11` A seat is available only when it is not blocked (unless the sales channel may use blocked seats), no pending or paid order position references it, no unexpired cart holds it and no valid voucher is bound to it.
- `ADM-R12` With seating_minimal_distance above zero, a seat is unavailable when any sold, held or vouchered seat lies within that distance, optionally restricted to the same row.
- `ADM-R13` SeatCategoryMapping assigns layout categories of the seating plan to products per event or subevent, and a seat can only be sold with its mapped product.
- `ADM-R14` A voucher bound to a seat holds it exclusively until the voucher is redeemed or expires.
- `ADM-R15` Scanning a base ticket can auto-check-in its add-on position only when the list has addon_match and exactly one matching add-on exists; ambiguous matches are rejected.

**Stories:**
- `ADM-UC01` [P1] Attendee is admitted by scanning their ticket at the entrance (ADM-R01, ADM-R02, ADM-R03, ADM-R04)
  - Given a paid order position on the list, when the device scans it, then a successful entry check-in is recorded
  - Given the same ticket already checked in and re-entry not allowed, when it is scanned again, then it is rejected as already redeemed
- `ADM-UC02` [P1] Device uploads scans recorded offline (ADM-R05, ADM-R06)
  - Given a batch upload repeating a nonce already stored, when it is processed, then no duplicate check-in is created
  - Given an offline scan that violated a rule and was forced, when it is uploaded, then the check-in is stored flagged as forced
- `ADM-UC03` [P2] List rejects tickets outside a custom admission window (ADM-R07)
  - Given a rule requiring entry before a cutoff time, when a ticket is scanned after it, then the scan is rejected with reason rules
- `ADM-UC04` [P2] Everyone is checked out automatically at closing time (ADM-R09)
  - Given a list with exit_all_at, when the time passes, then exit check-ins are created for all positions inside and the next day's auto-checkout is scheduled
- `ADM-UC05` [P2] Buyer selects a seat that another cart meanwhile took (ADM-R11)
  - Given a seat held by an unexpired cart, when another buyer tries to order it, then the seat is reported unavailable
- `ADM-UC06` [P3] Distanced seating blocks neighbors of a sold seat (ADM-R12, ADM-R13)
  - Given minimal distance seating, when a seat is sold, then adjacent seats within the distance become unavailable

## Non-functional
- `NF01` Monetary amounts are stored as Decimal(13,2) in the event currency; each position and fee also records its tax rate, tax value and tax rule at purchase time so totals survive later tax rule changes.
- `NF02` Every event-owned entity is queried through an organizer-scoped manager, and uniqueness of order codes, position secrets and voucher codes is enforced per organizer or per event, never globally.
- `NF03` Quota availability may be served from a Redis cache up to 120 seconds old; the authoritative check inside order placement always recomputes under row locks.
- `NF04` Order placement, payment confirmation and check-in lock the involved quota, voucher and seat rows (SELECT FOR UPDATE) so concurrent sales cannot oversell capacity.
- `NF05` Order codes, position secrets and order secrets are random strings from an ambiguity-reduced alphabet and order-level access requires both the code and the secret.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream pretix/pretix (Community Edition) at commit 823b478c89c17813ef295f97563db3ea94032a5a on branch master.
- `A02` Only core behavior in base models, services and the presale flow is extracted; plugin-provided behavior is excluded even when the core invokes plugin hooks.
- `A03` Gift cards, memberships and reusable media appear only as constraints on order cancellation and check-in; their own entities and rules are not specified.
- `A04` Invoice behavior is captured only through its effects on orders (a cancellation invoice is generated on cancel, expire and deny); invoice content and numbering are out of scope.

## Constraints
- **team**: pretix upstream community; AGPL-3.0 Community Edition
- **deadline**: na: ongoing open-source event ticketing project
- **budget_monthly**: na: self-hosted Django application; pretix.eu hosting is optional
- **infra_allowed**: ['Django application served by gunicorn behind a reverse proxy', 'PostgreSQL as the required event store', 'Redis for quota availability caching with bounded staleness', 'Celery workers for asynchronous tasks such as order expiry and emails', 'plugin-provided payment, output and check-in hardware integrations']
- **infra_forbidden**: ['SQLite as the production event store', 'mandatory multi-region database replication', 'managed-only hosting dependency']

## Technical plan
- **language**: Python 3.12 with Django 5.x
- **datastore**: PostgreSQL as the required event store with row-level locking
- **cache**: Redis for quota availability with bounded staleness
- **async**: Celery workers for order expiry, emails and background tasks
- **extensibility**: plugin system for payment providers, ticket outputs and check-in hardware
- **web**: Django presale shop and organizer backend plus a REST API
- `D01` Serialize order placement, payment confirmation and check-in with SELECT FOR UPDATE row locks on quota, voucher and seat rows
  - because: NF04 prevents overselling when concurrent buyers race for the last ticket
  - rejected: optimistic availability checks without row locks
  - accepted_loss: contended sales serialize on hot quota rows
  - revisit_when: sales volume per event outgrows row-lock throughput
- `D02` Store money as Decimal(13,2) and snapshot tax rate, tax value and tax rule on each position and fee
  - because: NF01 keeps totals correct in the event currency even after later tax rule changes
  - rejected: float amounts or recomputing tax at read time
  - accepted_loss: every order row carries duplicated tax metadata
  - revisit_when: multi-currency events become a first-class requirement
- `D03` Serve quota availability from a Redis cache up to 120 seconds stale but always recompute authoritatively inside order placement
  - because: NF03 keeps the presale shop fast while the locked recheck guarantees correctness
  - rejected: always computing availability synchronously or trusting the cache for purchases
  - accepted_loss: shoppers may briefly see availability that is already sold out
  - revisit_when: cache staleness causes measurable support load
- `D04` Require both the random order code and the order secret for order-level access
  - because: NF05 keeps order lookup unguessable while staying shareable by link
  - rejected: sequential order ids or code-only access
  - accepted_loss: losing the secret locks the buyer out of self-service order changes
  - revisit_when: account-based order ownership replaces secret links
- `D05` Enforce uniqueness of order codes, position secrets and voucher codes per organizer or per event, never globally
  - because: NF02 keeps multi-tenant event data isolated inside one installation
  - rejected: globally unique codes across all organizers
  - accepted_loss: code collisions are possible across organizers and must be resolved per scope
  - revisit_when: a global code namespace is required by an integration

## Data model
- **Event**: id, organizer_id, slug, name, currency, timezone, date_from, date_to, presale_start, presale_end, has_subevents, live, seating_plan_id
  - seating_plan_id -> SeatingPlan (many-to-one)
  - event_id -> SubEvent (one-to-many)
  - event_id -> Item (one-to-many)
  - event_id -> Quota (one-to-many)
  - event_id -> Voucher (one-to-many)
  - event_id -> Order (one-to-many)
  - event_id -> Seat (one-to-many)
- **SubEvent**: id, event_id, name, date_from, date_to, presale_start, presale_end, active, seating_plan_id
  - event_id -> Event (many-to-one)
  - seating_plan_id -> SeatingPlan (many-to-one)
  - subevent_id -> SubEventItem (one-to-many)
  - subevent_id -> CheckinList (one-to-many)
  - subevent_id -> Quota (one-to-many)
  - subevent_id -> Voucher (one-to-many)
  - subevent_id -> OrderPosition (one-to-many)
  - subevent_id -> CartPosition (one-to-many)
  - subevent_id -> WaitingListEntry (one-to-many)
- **Item**: id, event_id, category_id, name, active, default_price, free_price, free_price_suggestion, tax_rule_id, admission, available_from, available_until, require_voucher, require_approval, hide_without_voucher, require_bundling, allow_cancel, min_per_order, max_per_order, all_sales_channels
  - event_id -> Event (many-to-one)
  - item_id -> ItemVariation (one-to-many)
  - base_item_id -> ItemAddOn (one-to-many)
  - base_item_id -> ItemBundle (one-to-many)
  - item_id -> SubEventItem (one-to-many)
  - item_id -> OrderPosition (one-to-many)
  - item_id -> CartPosition (one-to-many)
  - item_id -> WaitingListEntry (one-to-many)
  - item_id -> Voucher (one-to-many)
  - product_id -> Seat (one-to-many)
  - product_id -> SeatCategoryMapping (one-to-many)
- **ItemVariation**: id, item_id, value, active, default_price, available_from, available_until, require_approval
  - item_id -> Item (many-to-one)
  - variation_id -> OrderPosition (one-to-many)
  - variation_id -> CartPosition (one-to-many)
  - variation_id -> WaitingListEntry (one-to-many)
  - variation_id -> Voucher (one-to-many)
- **ItemAddOn**: id, base_item_id, addon_category_id, min_count, max_count, price_included, multi_allowed
  - base_item_id -> Item (many-to-one)
- **ItemBundle**: id, base_item_id, bundled_item_id, bundled_variation_id, count, designated_price
  - base_item_id -> Item (many-to-one)
  - bundled_item_id -> Item (many-to-one)
  - bundled_variation_id -> ItemVariation (many-to-one)
- **SubEventItem**: subevent_id, item_id, price, disabled, available_from, available_until
  - subevent_id -> SubEvent (many-to-one)
  - item_id -> Item (many-to-one)
- **Quota**: id, event_id, subevent_id, name, size, items, variations, ignore_for_event_availability, close_when_sold_out, closed, release_after_exit, cached_availability_paid_orders
  - event_id -> Event (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - quota_id -> Voucher (one-to-many)
- **AvailabilityResult**: code, number_left
- **WaitingListEntry**: id, event_id, subevent_id, email, name_parts, item_id, variation_id, voucher_id, priority, created, locale
  - event_id -> Event (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - item_id -> Item (many-to-one)
  - variation_id -> ItemVariation (many-to-one)
  - voucher_id -> Voucher (many-to-one)
- **Voucher**: id, event_id, subevent_id, code, max_usages, redeemed, min_usages, budget, valid_until, block_quota, allow_ignore_quota, price_mode, value, item_id, variation_id, quota_id, seat_id, tag, show_hidden_items, all_addons_included, all_bundles_included
  - event_id -> Event (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - item_id -> Item (many-to-one)
  - variation_id -> ItemVariation (many-to-one)
  - quota_id -> Quota (many-to-one)
  - seat_id -> Seat (many-to-one)
  - voucher_id -> OrderPosition (one-to-many)
  - voucher_id -> CartPosition (one-to-many)
  - voucher_id -> WaitingListEntry (one-to-many)
- **Order**: id, code, status, organizer_id, event_id, customer_id, email, secret, datetime, expires, total, testmode, require_approval, valid_if_pending, cancellation_date, sales_channel_id
  - event_id -> Event (many-to-one)
  - order_id -> OrderPosition (one-to-many)
  - order_id -> OrderFee (one-to-many)
  - order_id -> OrderPayment (one-to-many)
  - order_id -> OrderRefund (one-to-many)
- **OrderPosition**: id, order_id, positionid, item_id, variation_id, subevent_id, seat_id, price, secret, canceled, blocked, addon_to_id, voucher_id, valid_from, valid_until
  - order_id -> Order (many-to-one)
  - item_id -> Item (many-to-one)
  - variation_id -> ItemVariation (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - seat_id -> Seat (many-to-one)
  - addon_to_id -> OrderPosition (many-to-one)
  - voucher_id -> Voucher (many-to-one)
- **CartPosition**: id, cart_id, event_id, item_id, variation_id, subevent_id, seat_id, price, expires, voucher_id
  - event_id -> Event (many-to-one)
  - item_id -> Item (many-to-one)
  - variation_id -> ItemVariation (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - seat_id -> Seat (many-to-one)
  - voucher_id -> Voucher (many-to-one)
- **OrderFee**: id, order_id, fee_type, value, tax_rate, tax_value, canceled
  - order_id -> Order (many-to-one)
  - fee_id -> OrderPayment (one-to-many)
- **OrderPayment**: id, order_id, local_id, state, amount, provider, fee_id, info, created, payment_date
  - order_id -> Order (many-to-one)
  - fee_id -> OrderFee (many-to-one)
- **OrderRefund**: id, order_id, payment_id, local_id, state, source, amount, provider, comment, created, execution_date
  - order_id -> Order (many-to-one)
  - payment_id -> OrderPayment (many-to-one)
- **CheckinList**: id, event_id, subevent_id, name, all_products, limit_products, include_pending, addon_match, allow_entry_after_exit, allow_multiple_entries, consider_tickets_used, ignore_in_statistics, exit_all_at, rules
  - event_id -> Event (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - list_id -> Checkin (one-to-many)
- **Checkin**: id, position_id, list_id, type, successful, error_reason, datetime, created, device_id, gate_id, nonce, forced, force_sent, auto_checked_in
  - list_id -> CheckinList (many-to-one)
  - position_id -> OrderPosition (many-to-one)
- **Seat**: id, event_id, subevent_id, seat_guid, zone_name, row_name, seat_label, product_id, blocked
  - event_id -> Event (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - product_id -> Item (many-to-one)
- **SeatingPlan**: id, organizer_id, name, layout
  - seating_plan_id -> Event (one-to-many)
  - seating_plan_id -> SubEvent (one-to-many)
- **SeatCategoryMapping**: id, event_id, subevent_id, layout_category, product_id
  - event_id -> Event (many-to-one)
  - subevent_id -> SubEvent (many-to-one)
  - product_id -> Item (many-to-one)

## Contracts
- Contract `presale_order_placement` [http] orders -> catalog -> quotas -> vouchers (ORD-R01, ORD-R05, ORD-R08, QUA-R01, QUA-R05, VCH-R05)
  - idempotency: cart positions expire and order placement is atomic; retries create a new order unless the cart secret is reused
- Contract `payment_confirmation` [http] payments -> orders -> quotas (PAY-R01, PAY-R04, PAY-R08, PAY-R12)
  - idempotency: payment state transitions are guarded so duplicate provider callbacks are no-ops
- Contract `order_expiry` [job] orders -> orders -> quotas -> vouchers (ORD-R10, ORD-R12, QUA-R08)
  - idempotency: expiry only applies to unpaid pending orders past their deadline
  - on_failure: a failed expiry run is retried by the scheduler; orders stay pending until the next successful run
- Contract `checkin_scan` [http] admission -> admission -> orders (ADM-R01, ADM-R04, ADM-R07, ADM-R11)
  - idempotency: scans carry device nonce and list rules; duplicate or out-of-order scans are rejected or recorded per ADM rules
- Contract `quota_availability` [http] quotas -> orders -> catalog (QUA-R01, QUA-R03, QUA-R06, QUA-R13)
- Contract `waiting_list_promotion` [job] quotas -> vouchers -> orders (QUA-R09, QUA-R11, VCH-R09)
  - idempotency: promotion assigns a single-use voucher to the highest-priority waiting entry when capacity frees
  - on_failure: failed promotion leaves the waiting entry queued for the next availability change

---
Gate status: OK
