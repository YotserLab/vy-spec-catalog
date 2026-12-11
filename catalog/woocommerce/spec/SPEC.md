# Spec (generated; do not edit)

**WordPress plugin that turns a site into an online store: shoppers browse products, build a cart, check out through payment gateways and receive orders merchants fulfill, refund and restock.**  (size M)

**Users:** shopper: Guest or registered customer who browses the catalog, carts, checks out and receives order updates; merchant: Store owner or staff member with a WordPress role granting order, product, coupon and shipping management; payment_gateway: Pluggable payment provider plugin that processes charges and calls back into WooCommerce; shipping_method: Pluggable shipping carrier plugin that quotes and fulfills delivery rates

**Scope:** Cart sessions, classic and block checkout order creation and order resume; Order lifecycle statuses, stock reduction/restoration, notes and paid/completed dates; Refund creation with line items, gateway refund, restock and download revocation; Coupons: types, cart/product restrictions, usage and per-user limits, expiry; Shipping zones, location matching, shipping methods and rate display; Product types, pricing (regular/sale), stock management, backorders and purchasability

**Out of scope:** WordPress user accounts, roles and capabilities internals; Payment gateway implementations, tax provider and shipping carrier provider internals; Storefront themes, block editor and admin React screens; Subscriptions, bookings, memberships and marketplace multi-vendor plugins; Reporting, analytics, import/export tools and email template design

## orders (ORD) - Checkout-created orders - status lifecycle, cart-hash resume, stock reduction/restoration and order notes.
- **Order**: id, number, status, currency, total, cart_hash, created_via, customer_id, payment_method, customer_ip_address, date_created, date_paid, date_completed, date_modified
- **OrderItem**: id, order_id, product_id, variation_id, quantity, subtotal, total, taxes, reduced_stock
- **OrderNote**: id, order_id, note, is_customer_note, added_by
- States Order: draft -> pending -> processing -> completed | on-hold -> processing | failed -> pending | cancelled | refunded
- `ORD-R01` Checkout creates a draft order with status checkout-draft or pending and records the cart hash; a resubmitted checkout with an unchanged cart hash resumes the same pending/failed order instead of creating a new one.
- `ORD-R02` A repeated checkout submit whose session order already moved past payment returns an error naming that order, preventing a double charge.
- `ORD-R03` Order statuses are pending, processing, on-hold, completed, cancelled, refunded, failed plus draft variants; set_status records a transition and fires hooks for the from->to pair.
- `ORD-R04` payment_complete() only applies to orders in pending, failed, on-hold or cancelled status; it marks the order paid and moves it to processing when physical items need fulfillment, else completed.
- `ORD-R05` date_paid is stamped once when the order first reaches its payment-complete status (processing or completed); date_completed is stamped when the order reaches completed.
- `ORD-R06` Every status change appends an order note describing the transition unless the note is explicitly suppressed, skipping drafts as the source status.
- `ORD-R07` Stock reduces when payment completes or the order enters processing, on-hold or completed - each line item is decremented once and marked with a reduced-stock flag.
- `ORD-R08` Stock is restored when a stock-reduced order moves to cancelled, pending or failed, and only when the order still carries the stock-reduced flag.
- `ORD-R09` Stock reduction requires the store-wide manage_stock option; virtual products, unmanaged products and products already reduced are skipped; a failed decrement adds an error note and continues with the other items.
- `ORD-R10` When an order is cancelled or fails, held (reserved) stock for the order is released so the units become purchasable again.
- `ORD-R11` Order totals are computed from line items, fees, shipping lines, tax lines and coupon lines; each order item snapshots product name, SKU and price at creation time.
- `ORD-R12` A shopper may cancel only their own unpaid order; a merchant may change any order status, and every manual change is recorded as a note.
- `ORD-R13` Order lookup and writes are scoped to the current store and customer; shoppers see only their own orders in account areas while merchants see all.

**Stories:**
- `ORD-UC01` [P1] Shopper checks out and the cart becomes a placed order awaiting payment (ORD-R01, ORD-R11)
  - Given a cart with items and a chosen payment method, when checkout submits, then an order exists with status pending, the cart hash and line items snapshotting prices
  - Given a checkout submit repeated with an unchanged cart, when it runs again, then the same pending order is resumed, not duplicated
- `ORD-UC02` [P1] Payment gateway confirms payment and the order advances with stock reduced (ORD-R04, ORD-R05, ORD-R07, ORD-R09)
  - Given a pending order with physical products, when payment_complete is called, then status becomes processing, date_paid is set and each managed product's stock decreases by the item quantity
  - Given a pending order containing only virtual products, when payment completes, then status becomes completed
  - Given an order whose stock was already reduced, when payment completes again, then no line item is decremented twice
- `ORD-UC03` [P1] Merchant cancels an order and stock returns to the catalog (ORD-R03, ORD-R08, ORD-R10, ORD-R12)
  - Given a processing order that reduced stock, when it is cancelled, then stock is increased by the reduced quantities and the flag clears
  - Given a pending order that never reduced stock, when it is cancelled, then no stock is added back
  - Given a cancelled order, when payment_complete is called, then the order still advances because cancelled is a valid payment-complete source
- `ORD-UC04` [P2] Shopper or gateway marks a failed payment and retries checkout (ORD-R01, ORD-R08, ORD-R03)
  - Given a pending order whose payment failed, when the shopper resubmits the same cart, then the failed order resumes and can reach pending again
  - Given a stock-reduced order that failed after an async payment, when it moves to failed, then stock is restored

## refunds (REF) - Order refunds - amount caps, negative line items, gateway refund, restock and download revocation.
- **Refund**: id, parent_id, amount, reason, currency, refunded_by, refunded_payment, date_created
- **RefundLineItem**: id, refund_id, refunded_item_id, quantity, total, taxes
- `REF-R01` A refund amount must be non-negative and cannot exceed the order's remaining refundable amount, which is the order total minus amounts already refunded.
- `REF-R02` A refund stores negative copies of the refunded line items (products, fees, shipping) with negative quantities and totals, each linked back to its original item.
- `REF-R03` Tax lines on refunded items preserve every numeric tax entry including zero-percent rates; a row with zero qty, zero total and zero tax sum creates no refund line.
- `REF-R04` refund_payment triggers a gateway refund; when the gateway call fails the local refund is deleted and the error is returned, keeping order and provider state consistent.
- `REF-R05` A successful gateway refund marks the refund as refunded_payment; the gateway refund cannot be rolled back even if a later local save fails.
- `REF-R06` restock_items restores stock for refunded quantities through the same stock functions used by orders, recording a stock history entry per product.
- `REF-R07` When a downloadable product is refunded, its customer download permissions for that order are revoked.
- `REF-R08` After each refund the order decides partially vs fully refunded: if money or refundable items remain it emits partially_refunded, otherwise fully_refunded and the order status becomes refunded.
- `REF-R09` A refund records the acting user id when one exists; when created by a gateway webhook or cron with no logged-in user it records none instead of falling back to user 1.
- `REF-R10` Refund currency, prices-include-tax flag and parent order are inherited from the order; the refund amount is stored as a negative total.
- `REF-R11` Only a merchant may issue refunds; a shopper may only request one, and refund requests never move money without the merchant or gateway path.

**Stories:**
- `REF-UC01` [P1] Merchant refunds part of a paid order through the gateway and optionally restocks (REF-R01, REF-R02, REF-R04, REF-R06, REF-R08)
  - Given a paid order with remaining refundable amount, when the merchant refunds 20 with two line items and restock enabled, then a refund of -20 exists with negative item rows and stock increases
  - Given a refund that would exceed the remaining amount, when it is created, then it is rejected as an invalid amount
  - Given a gateway refund that returns an error, when creation runs, then the refund row is deleted and the order keeps its previous refunded total
- `REF-UC02` [P1] Fully refunding an order moves it to the refunded status (REF-R08, REF-R10)
  - Given a paid order whose entire remaining amount is refunded, when the refund saves, then the order emits fully_refunded and its status becomes refunded
  - Given an order partially refunded earlier, when a second refund still leaves money, then only partially_refunded is emitted and status is unchanged
- `REF-UC03` [P2] Refunding a digital product revokes its downloads (REF-R07)
  - Given an order containing a downloadable product, when that product is refunded, then the customer's download permission rows for the order are deleted

## coupons (CUP) - Discount coupons - types, cart eligibility checks, usage counters, per-user and email restrictions.
- **Coupon**: id, code, discount_type, amount, date_expires, usage_count, usage_limit, usage_limit_per_user, limit_usage_to_x_items, individual_use, free_shipping, product_ids, excluded_product_ids, product_categories, excluded_product_categories, exclude_sale_items, minimum_amount, maximum_amount, email_restrictions, used_by
- **CouponLineItem**: id, order_id, code, discount
- `CUP-R01` A coupon code must be unique per store; applying a non-existent or disabled coupon is rejected with a not-found error.
- `CUP-R02` Discount types are percent (of each item price), fixed_cart (amount spread proportionally across eligible items) and fixed_product (amount off each eligible item, capped at the item price).
- `CUP-R03` A percent coupon amount must be between 0 and 100 and never negative; fixed amounts cannot be negative either.
- `CUP-R04` A coupon fails validation when expired, when its usage count plus tentative held usages reaches the usage limit, or when the user's own usage reaches the per-user limit.
- `CUP-R05` The cart subtotal must satisfy the coupon minimum and must not exceed the maximum spend amount when those limits are configured.
- `CUP-R06` Product-restricted coupons only discount the listed products/categories; excluded products and categories are always skipped, and exclude_sale_items skips products currently on sale.
- `CUP-R07` An individual-use coupon cannot be combined with other coupons in the same cart.
- `CUP-R08` limit_usage_to_x_items caps the discount to the first N eligible units across the cart.
- `CUP-R09` Coupons with email restrictions only apply when the logged-in user's email or the billing email matches a restricted address.
- `CUP-R10` Applying a coupon increments usage_count and records the user id or billing email in used_by; removing it or deleting the order decrements the count.
- `CUP-R11` The fixed_cart discount is distributed across items proportionally to each item's share of the cart subtotal so differently taxed lines get a fair share.
- `CUP-R12` A free_shipping coupon marks the cart for free shipping; it grants no product discount by itself.
- `CUP-R13` Every coupon validation failure returns a distinct error (expired, limit reached, minimum not met, not applicable, excluded items, wrong email) instead of a generic failure.

**Stories:**
- `CUP-UC01` [P1] Shopper applies a valid coupon and the cart total drops accordingly (CUP-R01, CUP-R02, CUP-R11, CUP-R13)
  - Given a cart with eligible items, when a 10 percent coupon is applied, then each eligible line's discount is 10 percent of its price
  - Given a fixed_cart coupon of 10 on a cart split across tax rates, when it applies, then the discount is split proportionally to each item's subtotal share
  - Given a coupon code that does not exist, when applied, then a not-found error is returned
- `CUP-UC02` [P1] Coupon usage limits and expiry block ineligible carts (CUP-R04, CUP-R05)
  - Given a coupon with usage_limit reached, when a shopper tries to apply it, then a limit-reached error is returned
  - Given a coupon with minimum_amount above the cart subtotal, when applied, then a minimum-spend error is returned
  - Given an expired coupon, when applied, then an expired error is returned
- `CUP-UC03` [P2] Coupon restrictions scope discounts to products, emails and single use (CUP-R06, CUP-R07, CUP-R08, CUP-R09)
  - Given a coupon restricted to one category, when the cart holds items inside and outside it, then only inside items are discounted
  - Given an individual-use coupon already in the cart, when a second coupon is applied, then it is rejected
  - Given an email-restricted coupon, when the billing email is not listed, then the coupon is rejected
- `CUP-UC04` [P2] Coupon counters track usage per order lifecycle (CUP-R10)
  - Given a coupon applied at checkout, when the order is created, then usage_count increases and the user or email is recorded
  - Given an order removed before payment, when the coupon is released, then usage_count decreases

## shipping (SHIP) - Shipping zones and methods - geographic matching, ordered precedence, method instances and rate quoting.
- **ShippingZone**: id, name, zone_order, locations
- **ZoneLocation**: zone_id, type, code
- **ShippingMethod**: id, instance_id, method_id, title, enabled, method_order, settings
- **ShippingPackage**: destination, contents, contents_cost
- `SHIP-R01` A zone matches a destination when any of its locations equals the destination country, state (country:state code), continent, or a postcode pattern that matches.
- `SHIP-R02` Zones are evaluated in zone_order ascending then zone_id ascending; the first matching zone wins, and zones without location constraints act as the rest-of-world fallback.
- `SHIP-R03` A zone that has postcode rules is excluded from matching when the destination postcode does not satisfy any of its postcode locations.
- `SHIP-R04` Continent locations match any country inside that continent; a country location also covers states belonging to that country.
- `SHIP-R05` Zone matching results are cached per normalized country+state+postcode and invalidated when zones or locations change.
- `SHIP-R06` A higher-priority zone that fully covers a lower zone's regions produces a shadowing warning so the merchant knows the lower zone is unreachable.
- `SHIP-R07` Each zone holds an ordered list of shipping method instances; only enabled instances quote rates, and methods are looked up by registered method class.
- `SHIP-R08` At checkout the cart is split into shipping packages grouped by shipping needs; each enabled method in the matched zone returns rates per package.
- `SHIP-R09` When multiple packages exist, only shipping options present in every package survive, with their rates summed across packages.
- `SHIP-R10` A shipping method plugin may mark an option free when order or package conditions are met (free shipping threshold, coupon free_shipping flag).
- `SHIP-R11` Zone names are generated from their locations when left blank, and locations may be bulk-cleared by type (postcode, state, country, continent).
- `SHIP-R12` Shipping methods carry per-instance settings validated by the method's settings schema; unknown method classes are skipped when resolving instances.

**Stories:**
- `SHIP-UC01` [P1] Shopper at checkout sees shipping rates for their destination zone (SHIP-R01, SHIP-R02, SHIP-R07, SHIP-R08)
  - Given a zone ordered first covering country BR, when a cart ships to BR, then only that zone's enabled methods quote rates
  - Given no zone matches the destination, when rates are requested, then the zone without location constraints provides the rates
- `SHIP-UC02` [P1] Merchant configures zones and methods with correct precedence (SHIP-R02, SHIP-R04, SHIP-R06, SHIP-R11)
  - Given two zones where a country zone precedes a continent zone covering it, when zones are listed, then the lower zone shows a shadowing warning
  - Given a zone with state locations, when a destination in that state checks out, then the zone matches
- `SHIP-UC03` [P2] Multi-package carts merge shipping options across packages (SHIP-R08, SHIP-R09, SHIP-R10)
  - Given a cart split into two packages, when methods quote both, then only options offered for both packages appear and their rates are summed
  - Given a free-shipping coupon applied, when rates are computed, then eligible methods return a zero rate

## products (PROD) - Product catalog - types, sale pricing, stock management, backorders and purchasability.
- **Product**: id, name, type, status, regular_price, sale_price, price, sku, manage_stock, stock_quantity, stock_status, backorders, low_stock_amount, virtual, downloadable, parent_id
- **ProductVariation**: id, product_id, attributes, price, stock_quantity, stock_status
- **ProductAttribute**: id, name, options, is_variation
- States Product: draft -> publish | private
- `PROD-R01` Product types are simple, variable, grouped, external and variation; a variable product sells through variations that carry their own price and stock.
- `PROD-R02` A product is purchasable only when it exists, is viewable and has a non-empty price; virtual and downloadable flags change fulfillment, not purchasability.
- `PROD-R03` is_on_sale is true only when a sale price exists and is lower than the regular price, and the current time is inside the optional sale-from/sale-to window.
- `PROD-R04` When manage_stock is disabled the product clears stock quantity, backorders and low-stock amount, and stock status is left to the merchant.
- `PROD-R05` Stock status derives automatically for managed products: in stock while quantity exceeds the notify-no-stock threshold, on backorder when allowed and at/below it, otherwise out of stock.
- `PROD-R06` Backorders accept 'no', 'yes' or 'notify'; 'notify' sells below zero and additionally notifies the customer that the item is on backorder.
- `PROD-R07` A product whose stock status is out_of_stock cannot be added to cart; on-backorder products can, and the storefront may hide out-of-stock items entirely.
- `PROD-R08` Products with empty price cannot be purchased; grouped products are containers whose children carry the prices.
- `PROD-R09` A downloadable product grants download access after payment and the access is tied to the order, revocable on refund.
- `PROD-R10` Variable product variations can override price, sale price and stock independently; the parent price is informational only.
- `PROD-R11` Deleting a product is a soft operation in listings - trashed products disappear from the catalog but can be restored.
- `PROD-R12` Product attributes marked as variations generate the combination matrix; attribute changes require re-saving the product to recompute stock status.

**Stories:**
- `PROD-UC01` [P1] Shopper sees correct price and availability for a product (PROD-R02, PROD-R03, PROD-R07)
  - Given a product with regular 100 and sale 80 inside the sale window, when viewed, then the displayed price is 80 and it is marked on sale
  - Given a managed product with zero stock and backorders 'no', when added to cart, then it is rejected as out of stock
  - Given the same product with backorders 'yes', when added to cart, then it is accepted and stock can go negative
- `PROD-UC02` [P1] Merchant manages stock and backorders per product (PROD-R04, PROD-R05, PROD-R06)
  - Given a managed product at quantity 0 with backorders 'no', when saved, then stock status becomes out_of_stock
  - Given manage_stock turned off, when the product saves, then quantity, backorders and low-stock fields are cleared
  - Given backorders 'notify' and stock below threshold, when saved, then status is on_backorder and customers get a notification flag
- `PROD-UC03` [P2] Merchant sells a variable product through priced variations (PROD-R01, PROD-R10)
  - Given a variable product with two variations at different prices, when a shopper picks one, then the cart line carries that variation's price
  - Given a variation with its own stock, when the parent sells out conceptually, then each variation keeps independent stock status

## Non-functional
- `NF01` All money is stored and computed through wc_format_decimal with wc_get_rounding_precision; coupon discounts are rounded to that precision and never exceed the discounted amount.
- `NF02` Every order and coupon mutation runs under an order lock and order/cart hashes so a resubmitted checkout never creates a duplicate order.
- `NF03` External gateway calls never run inside a DB transaction; a refund whose gateway refund fails is deleted locally so state stays consistent.
- `NF04` Zone matching and cart state are cached by destination and cart-hash keys and invalidated on the corresponding writes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes woocommerce/woocommerce at commit 4d5520d6c403f50e6c388d8a43f852a03d649b80 on trunk (WooCommerce 11.x line); legacy class-wc-* files and modern src/ coexist.
- `A02` Coverage targets the classic/blocks checkout purchase flow in a single store; HPOS order storage and legacy post storage are treated as interchangeable data stores.
- `A03` Payment gateways, tax classes and shipping carriers are pluggable; rules describe core contracts, not any single provider.
- `A04` WordPress multisite and marketplace extensions exist upstream but are summarized only where they intersect core order rules.
- `A05` Permissions are described at business level; concrete WordPress capabilities (manage_woocommerce, edit_shop_orders) map to merchant actions.
- `A06` Currency, locale and timezone are store settings owned by the host WordPress site.

## Constraints
- **team**: na: upstream is maintained by Automattic/woocommerce community; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: runs as a WordPress plugin; only hosting for the site, its database and HTTPS endpoint applies
- **infra_allowed**: ['a WordPress host site running PHP with the plugin activated', 'the MySQL or MariaDB database backing the WordPress install', 'HTTPS endpoint for storefront checkout and wp-admin', 'outbound HTTP from the site to payment gateways, shipping carriers, tax providers and webhook consumers', 'WP-Cron or system cron for scheduled actions']
- **infra_forbidden**: ['standalone service or daemon outside the WordPress process', 'mandatory message broker, cache layer or search service', 'Kubernetes or container orchestration as a requirement', 'centralized multi-store control plane']

## Technical plan
- **runtime**: PHP plugin inside the WordPress request lifecycle (classic and block checkout)
- **language**: PHP (legacy class-wc-* classes and modern src/ namespace coexist)
- **storage**: WordPress MySQL/MariaDB database; orders via HPOS custom tables or legacy posts interchangeably
- **session_state**: cart and checkout session stored as WC session data keyed by cart/customer hash
- **money**: wc_format_decimal with wc_get_rounding_precision everywhere (NF01)
- **integration**: pluggable payment gateway, shipping method and tax provider contracts
- `D01` All commerce state lives inside the host WordPress database as plugin data (HPOS tables or postmeta)
  - because: ORD-R01/R11 and PROD-R04 make orders and products first-class plugin records on the site database; constraints.infra_allowed lists only the WordPress MySQL/MariaDB database
  - rejected: A separate commerce database or service outside WordPress
  - accepted_loss: Plugin inherits WordPress schema limits and backup boundaries
  - revisit_when: A deployment needs store data isolated from the WordPress database
- `D02` Payment gateways and shipping methods are pluggable contracts called synchronously outside DB transactions
  - because: NF03 forbids gateway calls inside a DB transaction and REF-R04 deletes the local refund when the gateway call fails; gateway internals are out of scope
  - rejected: Hard-coded single provider or gateway logic inside core checkout
  - accepted_loss: Core must reconcile provider state through callbacks and order status transitions
  - revisit_when: A provider contract (webhooks, idempotency keys) cannot be expressed through the pluggable interface
- `D03` Checkout idempotency is anchored on cart_hash and order locks rather than client idempotency keys
  - because: NF02 and ORD-R01/R02 resume or reject resubmitted checkouts by cart hash so a double submit never creates a duplicate order or double charge
  - rejected: Relying on browser-side disable or gateway-side dedup alone
  - accepted_loss: A changed cart produces a new checkout attempt and abandons the old draft order
  - revisit_when: Headless/API checkouts need explicit idempotency keys beyond cart hash

## Data model
- **Order**: id, number, status, currency, total, cart_hash, created_via, customer_id, payment_method, customer_ip_address, date_created, date_paid, date_completed, date_modified
  - order_id -> OrderItem (one-to-many)
  - order_id -> OrderNote (one-to-many)
  - parent_id -> Refund (one-to-many)
- **OrderItem**: id, order_id, product_id, variation_id, quantity, subtotal, total, taxes, reduced_stock
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
  - variation_id -> ProductVariation (many-to-one)
- **OrderNote**: id, order_id, note, is_customer_note, added_by
  - order_id -> Order (many-to-one)
- **Refund**: id, parent_id, amount, reason, currency, refunded_by, refunded_payment, date_created
  - parent_id -> Order (many-to-one)
  - refund_id -> RefundLineItem (one-to-many)
- **RefundLineItem**: id, refund_id, refunded_item_id, quantity, total, taxes
  - refund_id -> Refund (many-to-one)
  - refunded_item_id -> OrderItem (many-to-one)
- **Coupon**: id, code, discount_type, amount, date_expires, usage_count, usage_limit, usage_limit_per_user, limit_usage_to_x_items, individual_use, free_shipping, product_ids, excluded_product_ids, product_categories, excluded_product_categories, exclude_sale_items, minimum_amount, maximum_amount, email_restrictions, used_by
  - code -> CouponLineItem (one-to-many)
- **CouponLineItem**: id, order_id, code, discount
  - order_id -> Order (many-to-one)
  - code -> Coupon (many-to-one)
- **Product**: id, name, type, status, regular_price, sale_price, price, sku, manage_stock, stock_quantity, stock_status, backorders, low_stock_amount, virtual, downloadable, parent_id
  - parent_id -> Product (many-to-one)
  - product_id -> ProductVariation (one-to-many)
  - product_id -> OrderItem (one-to-many)
- **ProductVariation**: id, product_id, attributes, price, stock_quantity, stock_status
  - product_id -> Product (many-to-one)
  - attributes -> ProductAttribute (many-to-many)
- **ProductAttribute**: id, name, options, is_variation
  - attributes -> ProductVariation (many-to-many)
- **ShippingZone**: id, name, zone_order, locations
  - zone_id -> ZoneLocation (one-to-many)
  - instance_id -> ShippingMethod (one-to-many)
- **ZoneLocation**: zone_id, type, code
  - zone_id -> ShippingZone (many-to-one)
- **ShippingMethod**: id, instance_id, method_id, title, enabled, method_order, settings
  - instance_id -> ShippingZone (many-to-one)
- **ShippingPackage**: destination, contents, contents_cost
  - contents -> ShippingMethod (many-to-many)

## Contracts
- Contract `checkout_order` [http] shoppers -> orders (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05, ORD-R11, ORD-R12, ORD-R13)
  - idempotency: resubmitted checkouts resume or reject on unchanged cart hash; orders past payment return a named-order error (ORD-R01, ORD-R02, NF02)
- Contract `payment_gateway_callback` [http] payment_gateways -> orders (ORD-R02, ORD-R04, ORD-R05, REF-R04, REF-R05)
  - idempotency: payment_complete applies only to pending/failed/on-hold/cancelled orders; date_paid is stamped once on first payment-complete status (ORD-R04, ORD-R05)
  - on_failure: failed gateway calls never run inside a DB transaction (NF03); refund gateway failure deletes the local refund (REF-R04)
- Contract `coupon_apply` [http] shoppers -> coupons (CUP-R01, CUP-R04, CUP-R07, CUP-R10, CUP-R11, CUP-R13)
  - idempotency: each apply increments usage_count and records used_by; remove or order deletion decrements it (CUP-R10)
- Contract `shipping_quote` [http] shoppers -> shipping (SHIP-R01, SHIP-R02, SHIP-R05, SHIP-R08, SHIP-R09, SHIP-R10)
  - idempotency: zone matching is cached per destination and invalidated on zone/location writes (SHIP-R05, NF04)
- Contract `refund_execution` [http] merchants -> refunds (REF-R01, REF-R04, REF-R05, REF-R06, REF-R07, REF-R08, REF-R11)
  - idempotency: refund amount cannot exceed remaining refundable total; gateway refund is marked refunded_payment and cannot be rolled back (REF-R01, REF-R05)
  - on_failure: when the gateway refund fails the local refund is deleted and the error returned, keeping order and provider state consistent (REF-R04, NF03)
- Contract `stock_sync` [event] orders -> products (ORD-R07, ORD-R08, ORD-R09, ORD-R10, PROD-R05, PROD-R07)
  - idempotency: stock is reduced once per line item via the reduced_stock flag and restored only when the flag is still set (ORD-R07, ORD-R08, ORD-R10)
  - on_failure: a failed decrement adds an error note and continues with remaining items; held stock is released on cancel/fail (ORD-R09, ORD-R10)

---
Gate status: OK
