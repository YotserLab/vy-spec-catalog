# Spec (generated; do not edit)

**Open-source PHP e-commerce platform where shoppers check out into orders managed through data-driven order states, carriers and cart-rule discounts.**  (size M)

**Users:** shopper: Guest or registered customer who fills the cart, picks a carrier and pays; merchant_admin: Back-office employee who manages catalog, carriers, order statuses, invoices and returns

**Scope:** Products, combinations (variants), attributes, categories and per-shop stock; Carriers, delivery zones, price/weight ranges, free shipping and order carriers; Orders, data-driven order states, order history, order details, invoices and payments; Cart lifecycle, checkout validation and order creation from cart; Cart rules (vouchers): validity windows, usage limits, restrictions and reductions

**Out of scope:** Front/back-office UI screens, themes and controllers' rendering; Payment module internals; only the validateOrder contract is specified; Tax calculation engine internals; only totals and tax snapshots are described; Webservice and Admin API resource definitions; CMS, blogs, customer service threads and loyalty programs; Returns/refunds workflow details beyond order-state side effects

## catalog (CAT) - Products and types, combinations as variants, attributes, categories, per-shop stock and default combination resolution.
- **Product**: id, reference, name, product_type, price, unit_price, quantity_discount, minimal_quantity, out_of_stock, available_date, cache_default_attribute, is_virtual, state, id_shop_default
- **Combination**: id, id_product, reference, ean13, price, unit_price_impact, weight, minimal_quantity, default_on, available_date
- **AttributeGroup**: id, name, is_color_group, group_type, public_name
- **Attribute**: id, id_attribute_group, name, color
- **ProductAttribute**: id_product_attribute, id_attribute
- **Category**: id, name, id_parent, active, id_shop_default
- **StockAvailable**: id_product, id_product_attribute, id_shop, quantity
- `CAT-R01` A product has a type - standard, combinations, pack or virtual - and virtual products carry no shipping weight and produce no carrier cost.
- `CAT-R02` A combination is a purchasable variant of a product holding its own price impact, unit price impact, weight, barcode, minimal quantity and availability date.
- `CAT-R03` Combination price adds to the product base price and unit_price_impact adds to the product unit price when computing displayed and order prices.
- `CAT-R04` Attributes are grouped in attribute groups (optionally color groups or dropdown/button types); each attribute belongs to exactly one group.
- `CAT-R05` A product attribute row links a combination to an attribute, so each combination represents one combination of attribute values.
- `CAT-R06` Stock is tracked per product+combination+shop; the default combination is id_product_attribute 0 when no variant is selected.
- `CAT-R07` Default combination resolution prefers a default_on combination that satisfies minimal quantity and stock, then any in-stock combination, then default_on, then a fallback.
- `CAT-R08` Products support quantity discounts via specific prices per quantity tier, and out_of_stock policy decides whether purchase is blocked, allowed or continues selling.
- `CAT-R09` Products and categories are scoped per shop; multi-shop associations replicate catalog rows across shops of a shop group.
- `CAT-R10` A product becomes purchasable only when active, available by date, visible in the shop and its resolved combination has stock unless out-of-stock policy allows overselling.
- `CAT-R11` Pack products expand into their component products for stock and price purposes; their own stock follows the pack stock type configuration.

**Stories:**
- `CAT-UC01` [P1] Shopper picks a combination and sees its adjusted price (CAT-R02, CAT-R03, CAT-R06)
  - Given a product priced 1000 with a combination price impact of 200, when the shopper selects that combination, then the price shown is 1200
  - Given no combination selected, when the price resolves, then the default combination (id_product_attribute 0) is used
- `CAT-UC02` [P1] Merchant creates attribute groups and combinations (CAT-R04, CAT-R05)
  - Given attribute group Size with attributes S and M, when combinations are generated, then each combination links one attribute per group
  - Given a color attribute group, when attributes are listed, then each carries a color hex for swatch display
- `CAT-UC03` [P2] System resolves the default combination honoring stock and minimum quantity (CAT-R07, CAT-R08)
  - Given two combinations where only one has stock above minimal_quantity, when the default resolves, then the in-stock one is returned
  - Given all combinations out of stock and out_of_stock policy allows selling, when the cart adds the product, then the default_on combination is used
- `CAT-UC04` [P3] Virtual product order skips shipping entirely (CAT-R01)
  - Given a cart containing only virtual products, when shipping cost is computed, then it is zero and no carrier is required

## carriers (CAR) - Shipping carriers with zones, price/weight ranges, free shipping, delivery options and order carriers with tracking.
- **Carrier**: id, name, delay, active, shipping_method, is_free, shipping_handling, need_range, max_weight, max_width, max_height, max_depth, position, is_module, url
- **Zone**: id, name, active, zone_members
- **Delivery**: id_carrier, id_zone, id_range_weight, id_range_price, price
- **RangeWeight**: id_carrier, delimiter1, delimiter2
- **RangePrice**: id_carrier, delimiter1, delimiter2
- **OrderCarrier**: id_order, id_carrier, id_order_invoice, weight, shipping_cost_tax_excl, shipping_cost_tax_incl, tracking_number
- `CAR-R01` A carrier's shipping_method selects pricing by weight, by order price or free; free carriers always charge zero.
- `CAR-R02` Delivery prices are stored per carrier+zone+range, where ranges are half-open delimiter intervals on weight or on order total.
- `CAR-R03` When the package weight or order total falls outside configured ranges, the price falls back to the highest defined range price for that zone.
- `CAR-R04` A carrier is offered only for zones containing the delivery address country, group or shop; zone membership decides availability.
- `CAR-R05` Carriers may declare max weight and dimensions; packages exceeding them are not eligible for that carrier.
- `CAR-R06` A cart rule with free_shipping and no carrier restriction makes shipping free regardless of the selected carrier.
- `CAR-R07` Virtual carts and carts without physical products compute zero shipping cost and skip carrier selection.
- `CAR-R08` Shipping cost is computed per address package, cached by cart+address+carrier+zone, and can be overridden by module hooks.
- `CAR-R09` Checkout offers a delivery option list per address; when the chosen option is invalid, the first valid carrier option is used.
- `CAR-R10` Order creation snapshots the chosen carrier into an OrderCarrier with weight, shipping cost excl/incl tax and invoice linkage.
- `CAR-R11` The merchant can set a tracking number on the OrderCarrier, which feeds the carrier tracking URL template shown to the customer.
- `CAR-R12` Carrier delay text and position order the delivery options presented to the shopper.

**Stories:**
- `CAR-UC01` [P1] Shopper sees carriers valid for their address and pays the right shipping cost (CAR-R01, CAR-R02, CAR-R03, CAR-R04, CAR-R12)
  - Given a package weighing 3kg to a zone covered by a weight-range carrier, when options resolve, then the price of the matching range applies
  - Given a weight above all ranges, when price resolves, then the highest range price is used
  - Given a delivery address outside the carrier's zones, when options resolve, then the carrier is not offered
- `CAR-UC02` [P1] Shopper gets free shipping via voucher or free carrier (CAR-R01, CAR-R06, CAR-R07)
  - Given an applied cart rule with free_shipping, when shipping cost computes, then it is zero for any carrier without carrier restriction
  - Given a cart with only virtual products, when checkout reaches delivery, then shipping cost is zero
- `CAR-UC03` [P2] Merchant configures weight-based and price-based carriers (CAR-R02, CAR-R05)
  - Given a carrier priced by order total ranges, when the cart total crosses a delimiter, then the shipping price switches range
  - Given a package heavier than the carrier max_weight, when options resolve, then the carrier is excluded
- `CAR-UC04` [P2] Order records carrier and tracking for the customer (CAR-R10, CAR-R11)
  - Given an order created with carrier DHL, when details load, then an OrderCarrier holds the weight, shipping costs and invoice link
  - Given the merchant sets tracking number 123 on the OrderCarrier, when the shipping state email renders, then the carrier tracking URL includes it

## orders (ORD) - Orders with data-driven order states and flags, order history transitions, order details, stock movements, invoices and payments.
- **Order**: id, reference, secure_key, id_cart, id_customer, id_carrier, current_state, valid, payment, module, total_paid, total_paid_real, total_products, total_shipping, total_discounts, invoice_number, delivery_number, invoice_date, delivery_date, id_shop
- **OrderState**: id, name, logable, invoice, delivery, paid, shipped, send_email, hidden, unremovable, color, module_name
- **OrderHistory**: id_order, id_order_state, id_employee, date_add
- **OrderDetail**: id_order, id_product, id_product_attribute, product_quantity, product_price, total_price_tax_incl, total_price_tax_excl, tax_calculator
- **OrderPayment**: order_reference, amount, payment_method, transaction_id
- **OrderInvoice**: id_order, invoice_number, delivery_number
- States Order: awaiting_payment -> payment_accepted -> preparation_in_progress -> shipped -> delivered | canceled | refund | payment_error
- `ORD-R01` Order states are configurable rows whose flags - logable, invoice, delivery, paid, shipped, send_email, hidden, unremovable - drive every side effect; transitions are not a fixed graph.
- `ORD-R02` Changing an order's status creates an OrderHistory row with the new state, the acting employee and timestamp, and fires order-status hooks before and after.
- `ORD-R03` The order's valid flag mirrors the new state's logable flag, so only logable states produce a valid order visible to accounting flows.
- `ORD-R04` When the target state has the invoice flag and the order lacks an invoice number, an invoice is generated and its number assigned per shop sequence.
- `ORD-R05` When the target state has the delivery flag and no delivery number exists, a delivery slip is generated and the delivery date is set.
- `ORD-R06` When the target state has the paid flag and an invoice has unpaid remainder, an OrderPayment is recorded for the rest and total_paid_real accumulates it.
- `ORD-R07` Order detail creation decrements stock for the product+combination+shop unless the target state is canceled or error, and marks outOfStock when stock goes negative under stock management.
- `ORD-R08` On status change, stock is adjusted when crossing logable boundaries or entering/leaving canceled/error states, and a shipped-flag flip records a stock movement for the unrefunded quantity.
- `ORD-R09` Product sale counters increment the first time an order becomes logable and decrement when it becomes unlogable, excluding pack products from stock adjustments.
- `ORD-R10` The first transition of an order containing virtual products into a logable state sends a download email with per-product secure download links and deadlines.
- `ORD-R11` Entering the payment-confirmation states triggers the payment confirmation hook so modules can finalize the payment asynchronously.
- `ORD-R12` Each order detail snapshots product price, quantity, taxes and the tax calculator result at purchase time; later catalog changes do not rewrite history.
- `ORD-R13` Payments link to invoices through order_invoice_payment; invoice numbers and delivery numbers are sequential per shop.
- `ORD-R14` Status changes to states flagged send_email email the customer; entering a shipping state enriches the template with the carrier tracking URL.
- `ORD-R15` Back-office product removal from an order deletes the detail row, refunds proportionally and adjusts stock and totals for the removed quantity.

**Stories:**
- `ORD-UC01` [P1] Merchant advances an order through preparation, shipping and delivery (ORD-R01, ORD-R02, ORD-R03, ORD-R14)
  - Given an order in payment_accepted, when the merchant sets preparation_in_progress, then an OrderHistory row is created and the customer is emailed per the state flag
  - Given an order in preparation, when it moves to shipped, then a stock movement is recorded and the delivery flag generates the delivery number
  - Given the order reaches delivered, when history loads, then the full transition trail with employees and timestamps is visible
- `ORD-UC02` [P1] Order reaches a paid state and the unpaid invoice remainder is booked (ORD-R04, ORD-R05, ORD-R06, ORD-R13)
  - Given an order whose state has invoice flag and no invoice number, when status changes, then an invoice is generated with the next shop sequence number
  - Given an invoice with unpaid remainder and a paid-flagged state, when status changes, then an OrderPayment records the rest and total_paid_real grows
- `ORD-UC03` [P1] Order is canceled and stock is restored (ORD-R03, ORD-R07, ORD-R08, ORD-R09)
  - Given a logable order with decremented stock, when it moves to canceled, then stock is restored and sale counters are removed
  - Given an order in error state, when stock was already decremented, then the error transition does not double-decrement
- `ORD-UC04` [P2] Virtual product order delivers download links on first validation (ORD-R10)
  - Given an order with a virtual product in awaiting-payment state, when it first becomes logable, then a download email with secure links is sent once
  - Given the order later changes between logable states, when status updates, then no duplicate download email is sent
- `ORD-UC05` [P3] Merchant removes a product line from an order (ORD-R15)
  - Given an order with two lines, when the merchant deletes one with partial quantity, then totals, stock and the order detail are adjusted for that quantity

## checkout (CHK) - Cart contents and rules, delivery options, checkout steps and the locked validateOrder pipeline that creates orders.
- **Cart**: id, id_shop, id_customer, id_guest, id_currency, id_address_delivery, id_address_invoice, id_carrier, delivery_option, secure_key, gift, gift_message, checked_tos, date_add, date_upd
- **CartProduct**: id_product, id_product_attribute, quantity, id_customization, id_address_delivery
- **DeliveryOption**: id_address, carrier_list, package_list
- States Cart: active -> ordered -> deleted
- `CHK-R01` A cart groups products by id_product+combination+customization+delivery address, each line carrying quantity; adding an existing line increases quantity up to limits.
- `CHK-R02` Each cart has a secure_key used to authorize order validation and a carrier plus per-address delivery_option chosen during checkout.
- `CHK-R03` Checkout proceeds through ordered steps - personal information, addresses, delivery option, payment - each validated before advancing.
- `CHK-R04` Delivery options resolve per delivery address into carrier lists with prices; an invalid stored choice falls back to the first valid option.
- `CHK-R05` validateOrder acquires a per-cart creation lock; a concurrent call on the same cart fails with an error instead of duplicating the order.
- `CHK-R06` validateOrder rejects carts that already produced an order and carts whose secure_key does not match, and generates a unique order reference.
- `CHK-R07` Order creation produces one order per delivery-address package by default, or one order per carrier when the multi-shipment feature is enabled.
- `CHK-R08` When the paid amount differs from the cart total at computing precision and the target state is logable, the order is forced into the error state instead.
- `CHK-R09` An OrderPayment is recorded only when the resulting order state is logable; payment modules validate asynchronously afterwards.
- `CHK-R10` Cart rule quantities are reserved before order creation and committed only for orders not landing in error or canceled states; leftovers are released on exceptions.
- `CHK-R11` The order address country must be active, and the cart's tax address type (delivery vs invoice) decides which address drives tax and shipping calculations.
- `CHK-R12` Cart totals aggregate product prices, specific prices, cart-rule discounts, gift wrapping, taxes and shipping per the shop tax calculation method.
- `CHK-R13` Terms of service acceptance is recorded on the cart (checkedTos) and gift flag/message fields support gift orders.

**Stories:**
- `CHK-UC01` [P1] Shopper checks out and the cart becomes one or more orders (CHK-R04, CHK-R05, CHK-R06, CHK-R07, CHK-R09)
  - Given a cart with a delivery address and chosen carrier, when the shopper confirms payment, then an order is created per package with the carrier snapshotted
  - Given a second validateOrder call while the first runs, when it executes, then it fails because the cart creation lock is held
  - Given a cart that already has an order, when validateOrder runs, then it throws instead of duplicating
- `CHK-UC02` [P1] Payment amount mismatch lands the order in error state (CHK-R08, CHK-R09, CHK-R10)
  - Given a cart total of 1000 and amount_paid 900 with a logable target state, when validateOrder runs, then the order is created in the error state and no payment is recorded
  - Given cart rules with limited quantity applied, when the order lands in error, then their quantities are released for reuse
- `CHK-UC03` [P2] Shopper ships to multiple addresses and gets one order per address (CHK-R04, CHK-R07)
  - Given a cart split across two delivery addresses, when the shopper picks carriers for each, then validateOrder creates one order per address package
  - Given the multi-shipment flag enabled, when the same cart validates, then orders are grouped by carrier instead of address
- `CHK-UC04` [P3] Shopper applies vouchers and gift options during checkout (CHK-R12, CHK-R13)
  - Given an applied cart rule and gift message, when the order total computes, then discounts and gift fields are reflected in the order

## discounts (DSC) - Cart rules (vouchers) with validity windows, usage limits, restrictions, reduction types, free shipping, gifts and priority ordering.
- **CartRule**: id, name, code, id_customer, date_from, date_to, quantity, quantity_per_user, priority, partial_use, minimum_amount, minimum_amount_currency, minimum_amount_shipping, minimum_product_quantity, country_restriction, carrier_restriction, group_restriction, shop_restriction, product_restriction, cart_rule_restriction, free_shipping, reduction_percent, reduction_amount, reduction_product, reduction_exclude_special, gift_product, gift_product_attribute, active, id_cart_rule_type
- **CartRuleRestriction**: id_cart_rule, type, value
- **OrderCartRule**: id_order, id_cart_rule, name, value, deleted
- **CartCartRule**: id_cart, id_cart_rule
- `DSC-R01` A cart rule is valid only when active, within date_from/date_to, under its global quantity and - for logged customers - under quantity_per_user counted from non-error orders.
- `DSC-R02` Cart rules may be restricted by country, carrier, customer group, shop and product selection; all configured restrictions must pass.
- `DSC-R03` Cart rule restrictions can forbid combining with other rules via cart_rule_restriction, and product restrictions support at-least-one or all-products semantics.
- `DSC-R04` Minimum conditions gate applicability - minimum cart amount (optionally excluding shipping and in a currency), minimum product quantity and product-specific thresholds.
- `DSC-R05` Reductions come in types - percentage of cart, fixed amount, fixed amount on a specific product or the cheapest product - with tax inclusion mode per rule.
- `DSC-R06` partial_use allows a quantity-limited rule to keep applying until its quantity is exhausted; without it the rule is consumed on first use.
- `DSC-R07` Rules are applied in priority order and cart-rule discounts reduce the order's total_discounts before order creation snapshots them.
- `DSC-R08` free_shipping rules zero the shipping cost unless the rule carries a carrier restriction.
- `DSC-R09` A cart rule may attach a gift product with a chosen combination, added to the cart automatically when the rule applies.
- `DSC-R10` Rules with a code can be entered by the shopper; code lookup is unique and BO_ORDER_-prefixed codes are reserved for back-office generation.
- `DSC-R11` Applied rules persist onto the order via OrderCartRule rows so usage counting and invoices keep the historical discount breakdown.
- `DSC-R12` Automatic rules (auto add/remove) are evaluated on cart changes so eligibility changes remove or restore discounts without shopper action.
- `DSC-R13` A rule restricted to a specific customer (id_customer) applies only to that customer; otherwise it is a public voucher.

**Stories:**
- `DSC-UC01` [P1] Shopper applies a voucher code and sees the discount (DSC-R01, DSC-R05, DSC-R07, DSC-R10)
  - Given an active percentage rule within its dates, when the shopper enters its code, then the cart total drops by the percentage and the rule appears in cart rules
  - Given a rule past date_to, when the shopper enters the code, then it is rejected as expired
  - Given a customer who used the rule quantity_per_user times, when they apply it again, then it is rejected for usage limit
- `DSC-UC02` [P1] Voucher grants free shipping (DSC-R08)
  - Given an applied rule with free_shipping and no carrier restriction, when shipping cost computes, then it is zero regardless of carrier
  - Given the same rule with a carrier restriction not matching the chosen carrier, when shipping computes, then normal carrier price applies
- `DSC-UC03` [P2] Rule restricted by cart contents and minimum spend (DSC-R02, DSC-R03, DSC-R04)
  - Given a rule requiring minimum_amount 5000, when the cart total is 4000, then the rule is not applicable
  - Given a rule requiring a specific product, when the cart lacks it, then the rule does not apply
  - Given a rule with cart_rule_restriction, when another conflicting rule is already applied, then the new one is rejected
- `DSC-UC04` [P3] Order keeps the discount breakdown for invoices (DSC-R11, DSC-R06)
  - Given an order created with two cart rules, when the order loads, then OrderCartRule rows preserve names, values and deletion flags
  - Given a partial_use rule with quantity 10 already used 9 times, when applied again, then it discounts once more and is then exhausted

## Non-functional
- `NF01` Money is float with shop currency precision (computing precision); comparisons use number_format at that precision to avoid float drift.
- `NF02` Order creation is serialized per cart by a lock; a second validateOrder on the same cart is rejected while one is in flight.
- `NF03` Stock is tracked per product+combination+shop in StockAvailable; order detail creation decrements it unless the target order state is canceled or error.
- `NF04` Order states are data rows (OrderState) flagged logable/invoice/delivery/paid/shipped; side effects derive from flags, not a fixed transition graph.
- `NF05` Cart rule usage is counted from non-error orders via order_cart_rule; quantities are reserved during order creation and released on failure or error states.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes PrestaShop/PrestaShop at commit 87b8e8974148ae3a15703310584570166915379f on branch develop (9.x).
- `A02` Coverage is partial: catalog variants, carriers and order states extracted; payments modules, taxes and promotions UI are summarized.
- `A03` Multi-shop context exists (id_shop on nearly every entity); rules describe per-shop behavior where it matters.
- `A04` Custom order states created by merchants are valid as long as flags are set; canonical states are the install seeds.
- `A05` The multi-shipment feature flag changes order granularity from per-address to per-carrier packages.

## Constraints
- **team**: PrestaShop upstream community; OSL-3.0
- **deadline**: na: ongoing open-source e-commerce project
- **budget_monthly**: na: self-hosted PHP application on commodity hosting
- **requires_mysql**: True
- **infra_allowed**: ['PHP-FPM behind Apache or Nginx', 'MySQL or MariaDB database', 'single installation hosting multiple shops in one database', 'module-based payment, carrier and tax extensions']
- **infra_forbidden**: ['mandatory managed SaaS hosting', 'mandatory external message broker', 'NoSQL-only datastore']

## Technical plan
- **language**: PHP 8.x, PrestaShop 9.x module and core architecture
- **datastore**: MySQL or MariaDB accessed through PrestaShop's Db/Doctrine-style layer
- **shop_model**: multi-shop groups sharing one installation and database via id_shop scoping
- **extensibility**: module system for payment, carrier and tax providers
- **frontend**: Smarty-templated storefront plus admin back office
- `D01` Model order states as data rows (OrderState) flagged logable/invoice/delivery/paid/shipped instead of a fixed transition graph
  - because: NF04 lets merchants create custom states while side effects derive from flags
  - rejected: a hard-coded enum state machine in code
  - accepted_loss: every state change must be validated against flag combinations at runtime
  - revisit_when: state semantics become too complex for flag-driven behavior
- `D02` Implement cart rules as a first-class entity with CartRuleRestriction rows and usage counted from non-error orders via order_cart_rule
  - because: NF05 keeps voucher usage auditable and releases quantities on failure or error states
  - rejected: ephemeral discount codes evaluated without persisted usage records
  - accepted_loss: every order stores its applied rules in join tables
  - revisit_when: promotion complexity outgrows the single cart-rule model
- `D03` Scope catalog, cart and order entities per shop with id_shop inside one shared database
  - because: A03: multi-shop groups share one installation; per-shop scoping is the tenancy model
  - rejected: one database per shop or fully isolated instances
  - accepted_loss: every query must remember shop context to avoid cross-shop leakage
  - revisit_when: shop isolation requirements exceed shared-database scoping
- `D04` Store money as float but compare at the shop currency precision via number_format
  - because: NF01 documents the upstream convention; comparisons at fixed precision avoid float drift in totals
  - rejected: integer cents or Decimal end to end
  - accepted_loss: rounding discipline must be applied at every comparison site
  - revisit_when: upstream migrates to a decimal or integer money type
- `D05` Serialize order creation per cart with a lock so a second validateOrder is rejected while one is in flight
  - because: NF02 prevents double orders and double stock decrements on concurrent submits
  - rejected: allowing parallel validation of the same cart
  - accepted_loss: a stuck validation blocks retries until the lock expires
  - revisit_when: checkout throughput requires optimistic concurrency instead

## Data model
- **Product**: id, reference, name, product_type, price, unit_price, quantity_discount, minimal_quantity, out_of_stock, available_date, cache_default_attribute, is_virtual, state, id_shop_default
  - id_category -> Category (many-to-many)
  - id_product -> Combination (one-to-many)
  - id_product -> StockAvailable (one-to-many)
  - id_product_attribute -> ProductAttribute (one-to-many)
  - id_product -> OrderDetail (one-to-many)
  - id_product -> CartProduct (one-to-many)
- **Combination**: id, id_product, reference, ean13, price, unit_price_impact, weight, minimal_quantity, default_on, available_date
  - id_product -> Product (many-to-one)
  - id_product_attribute -> StockAvailable (one-to-many)
  - id_product_attribute -> OrderDetail (one-to-many)
  - id_product_attribute -> CartProduct (one-to-many)
- **AttributeGroup**: id, name, is_color_group, group_type, public_name
  - id_attribute_group -> Attribute (one-to-many)
- **Attribute**: id, id_attribute_group, name, color
  - id_attribute_group -> AttributeGroup (many-to-one)
  - id_attribute -> ProductAttribute (one-to-many)
- **ProductAttribute**: id_product_attribute, id_attribute
  - id_attribute -> Attribute (many-to-one)
- **Category**: id, name, id_parent, active, id_shop_default
  - id_parent -> Category (many-to-one)
  - id_category -> Product (many-to-many)
- **StockAvailable**: id_product, id_product_attribute, id_shop, quantity
  - id_product -> Product (many-to-one)
  - id_product_attribute -> Combination (many-to-one)
- **Carrier**: id, name, delay, active, shipping_method, is_free, shipping_handling, need_range, max_weight, max_width, max_height, max_depth, position, is_module, url
  - id_carrier -> Delivery (one-to-many)
  - id_carrier -> RangeWeight (one-to-many)
  - id_carrier -> RangePrice (one-to-many)
  - id_carrier -> OrderCarrier (one-to-many)
  - id_carrier -> Order (one-to-many)
  - id_carrier -> Cart (one-to-many)
- **Zone**: id, name, active, zone_members
  - id_zone -> Delivery (one-to-many)
- **Delivery**: id_carrier, id_zone, id_range_weight, id_range_price, price
  - id_carrier -> Carrier (many-to-one)
  - id_zone -> Zone (many-to-one)
  - id_range_weight -> RangeWeight (many-to-one)
  - id_range_price -> RangePrice (many-to-one)
- **RangeWeight**: id_carrier, delimiter1, delimiter2
  - id_carrier -> Carrier (many-to-one)
- **RangePrice**: id_carrier, delimiter1, delimiter2
  - id_carrier -> Carrier (many-to-one)
- **OrderCarrier**: id_order, id_carrier, id_order_invoice, weight, shipping_cost_tax_excl, shipping_cost_tax_incl, tracking_number
  - id_order -> Order (many-to-one)
  - id_carrier -> Carrier (many-to-one)
  - id_order_invoice -> OrderInvoice (many-to-one)
- **Cart**: id, id_shop, id_customer, id_guest, id_currency, id_address_delivery, id_address_invoice, id_carrier, delivery_option, secure_key, gift, gift_message, checked_tos, date_add, date_upd
  - id -> CartProduct (one-to-many)
  - id_cart -> CartCartRule (one-to-many)
  - id_cart -> Order (one-to-one)
  - id_carrier -> Carrier (many-to-one)
- **CartProduct**: id_product, id_product_attribute, quantity, id_customization, id_address_delivery
  - id_product -> Product (many-to-one)
  - id_product_attribute -> Combination (many-to-one)
  - id -> Cart (many-to-one)
- **DeliveryOption**: id_address, carrier_list, package_list
  - carrier_list -> Carrier (many-to-many)
- **CartRule**: id, name, code, id_customer, date_from, date_to, quantity, quantity_per_user, priority, partial_use, minimum_amount, minimum_amount_currency, minimum_amount_shipping, minimum_product_quantity, country_restriction, carrier_restriction, group_restriction, shop_restriction, product_restriction, cart_rule_restriction, free_shipping, reduction_percent, reduction_amount, reduction_product, reduction_exclude_special, gift_product, gift_product_attribute, active, id_cart_rule_type
  - id_cart_rule -> CartRuleRestriction (one-to-many)
  - id_cart_rule -> OrderCartRule (one-to-many)
  - id_cart_rule -> CartCartRule (one-to-many)
  - reduction_product -> Product (many-to-one)
  - gift_product_attribute -> Combination (many-to-one)
- **CartRuleRestriction**: id_cart_rule, type, value
  - id_cart_rule -> CartRule (many-to-one)
- **OrderCartRule**: id_order, id_cart_rule, name, value, deleted
  - id_order -> Order (many-to-one)
  - id_cart_rule -> CartRule (many-to-one)
- **CartCartRule**: id_cart, id_cart_rule
  - id_cart -> Cart (many-to-one)
  - id_cart_rule -> CartRule (many-to-one)
- **Order**: id, reference, secure_key, id_cart, id_customer, id_carrier, current_state, valid, payment, module, total_paid, total_paid_real, total_products, total_shipping, total_discounts, invoice_number, delivery_number, invoice_date, delivery_date, id_shop
  - id_cart -> Cart (one-to-one)
  - id_carrier -> Carrier (many-to-one)
  - current_state -> OrderState (many-to-one)
  - id_order -> OrderHistory (one-to-many)
  - id_order -> OrderDetail (one-to-many)
  - order_reference -> OrderPayment (one-to-many)
  - id_order -> OrderInvoice (one-to-many)
  - id_order -> OrderCartRule (one-to-many)
  - id_order -> OrderCarrier (one-to-many)
- **OrderState**: id, name, logable, invoice, delivery, paid, shipped, send_email, hidden, unremovable, color, module_name
  - id_order_state -> OrderHistory (one-to-many)
  - current_state -> Order (one-to-many)
- **OrderHistory**: id_order, id_order_state, id_employee, date_add
  - id_order -> Order (many-to-one)
  - id_order_state -> OrderState (many-to-one)
- **OrderDetail**: id_order, id_product, id_product_attribute, product_quantity, product_price, total_price_tax_incl, total_price_tax_excl, tax_calculator
  - id_order -> Order (many-to-one)
  - id_product -> Product (many-to-one)
  - id_product_attribute -> Combination (many-to-one)
- **OrderPayment**: order_reference, amount, payment_method, transaction_id
  - order_reference -> Order (many-to-one)
- **OrderInvoice**: id_order, invoice_number, delivery_number
  - id_order -> Order (many-to-one)
  - id_order_invoice -> OrderCarrier (one-to-many)

## Contracts
- Contract `checkout_order_creation` [http] checkout -> orders -> catalog -> carriers -> discounts (CHK-R01, CHK-R05, CHK-R09, ORD-R01, ORD-R05, DSC-R05)
  - idempotency: NF02 serializes validation per cart; a second validateOrder while one is in flight is rejected
- Contract `carrier_selection` [http] checkout -> carriers (CHK-R06, CHK-R08, CAR-R03, CAR-R07)
- Contract `stock_update` [event] orders -> catalog (ORD-R08, CAT-R07, CAT-R10)
  - idempotency: stock decrements once per order detail at order creation; canceled or error states release or skip per NF03
  - on_failure: a failed stock update rolls back with the order transaction so no order is created without stock consistency
- Contract `payment_validation` [http] orders -> payment modules (bankwire, cheques, PayPal and other installed modules) (ORD-R10, ORD-R12, ORD-R14)
  - idempotency: module validateOrder runs once per cart lock; the order state change and stock effects commit atomically
- Contract `cart_rule_application` [http] discounts -> checkout -> orders (DSC-R01, DSC-R05, DSC-R09, DSC-R12)
  - idempotency: rule usage is counted from non-error orders; failed orders release reserved quantities per NF05

---
Gate status: OK
