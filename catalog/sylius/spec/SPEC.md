# Spec (generated; do not edit)

**Open-source Symfony e-commerce framework where shoppers check out through a state machine while merchants run catalog, shipping, payments and promotions.**  (size M)

**Users:** shopper: Guest or registered customer who fills the cart and walks the checkout state machine; merchant_admin: Back-office user managing catalog, channels, shipping methods, payment methods and promotions

**Scope:** Cart and checkout state machine, order creation cascade and order/payment/shipping/shipment states; Order totals via adjustments: promotions, taxes and shipping charges; Promotion and coupon eligibility, rules, actions, usage tracking and exclusivity; Products, variants, options, channel pricing, taxons and channels; Shipping methods, zones, categories, rules, calculators and shipment lifecycle; Payments, payment methods per channel and the Payum-driven payment state machine

**Out of scope:** Admin/Shop UI screens, themes, forms and Twig rendering; Payment gateway provider internals behind the Payum bridge; Tax engine internals; only the adjustment contract is described; Catalog promotions' scheduling internals beyond their price-discount effect; Customer registration, addresses book UI and account verification flows; Reviews, CMS pages, locales/currency administration screens

## checkout (CHK) - Cart checkout state machine, order creation cascade, order/payment/shipping states, inventory hold-sell-release and totals.
- **Order**: id, token, channel, customer, state, checkout_state, payment_state, shipping_state, items_total, adjustment_total, total, promotion_coupon, promotions, completed_at
- **OrderCheckout**: state
- **OrderPayment**: state
- **OrderShipping**: state
- **OrderItem**: variant, quantity, unit_price, total, adjustments
- **Shipment**: method, state, adjustments, shipping_units
- States Order: cart -> new -> cancelled | fulfilled
- States OrderCheckout: cart -> addressed -> shipping_selected | shipping_skipped -> payment_selected | payment_skipped -> completed
- States OrderPayment: cart -> awaiting_payment -> partially_authorized | authorized -> partially_paid | paid -> partially_refunded | refunded | cancelled
- States OrderShipping: cart -> ready -> partially_shipped | shipped | cancelled
- States Shipment: cart -> ready -> shipped | cancelled
- `CHK-R01` Checkout advances through named transitions - address, select_shipping/skip_shipping, select_payment/skip_payment, complete - each guarded by the state machine graph.
- `CHK-R02` Addressing may be redone from any pre-completion state, and shipping or payment selection may be changed until the order is completed.
- `CHK-R03` The shipping step is auto-skipped when the order does not require shipping, has no shipments, or - only if the channel allows skipping - every shipment has exactly one supported method.
- `CHK-R04` The payment step is auto-skipped when the order total is not positive, or - only if the channel allows skipping - every payment already has exactly one supported method selected.
- `CHK-R05` Re-selecting payment from the payment_skipped state is blocked by a guard, and completing is only allowed from payment_selected or payment_skipped.
- `CHK-R06` Completing checkout cascades order creation - assigns the order number and a unique token, requests shipping and payment states, and creates payments and shipments.
- `CHK-R07` Order creation holds inventory by adding item quantities to onHold of tracked variants, increments promotion and coupon usage counters, saves addresses on the customer and freezes item names.
- `CHK-R08` The order payment state is derived from payment records - full completed coverage means paid, partial coverage partially_paid, full authorization authorized, and full refund refunded; an order with no payments resolves to paid.
- `CHK-R09` The order shipping state resolves to shipped when all shipments are shipped, partially_shipped when only some are, and ready right after creation.
- `CHK-R10` Cancelling a new order cascades cancellation to its payments, shipments and payment/shipping states, releases held stock and decrements promotion usages.
- `CHK-R11` On cancellation, paid or refunded orders return stock to onHand while unpaid ones only release onHold; coupon usage is kept when the coupon is not reusable from cancelled orders.
- `CHK-R12` When an order becomes fully paid, tracked variants lose the sold quantity from both onHold and onHand, failing when either counter would go negative.
- `CHK-R13` Every checkout transition re-runs the order processor, which recomputes promotions, taxes, shipping charges and totals from the current items, shipments and addresses.
- `CHK-R14` Adding or updating a cart item requires stock sufficiency - onHand minus onHold must cover the quantity for tracked variants - while untracked variants are always available and quantity is capped by a configurable limit.
- `CHK-R15` Checkout completion is rejected when any order item lacks stock sufficiency, and payment-method selection is only available while the order total is positive.

**Stories:**
- `CHK-UC01` [P1] Shopper walks addressing, shipping and payment steps and completes the order (CHK-R01, CHK-R06, CHK-R07, CHK-R13)
  - Given a cart with items and a shipping address, when the shopper confirms the address, then checkout state becomes addressed and totals are recalculated
  - Given an addressed order, when the shopper selects a shipping method and payment method, then checkout state reaches payment_selected
  - Given a payment_selected order, when the shopper completes checkout, then order state becomes new, payments and shipments are created and inventory is held
- `CHK-UC02` [P1] Shopper buys a zero-total order without choosing payment (CHK-R04, CHK-R05, CHK-R15)
  - Given an order whose promotions bring the total to zero, when checkout state is resolved, then payment step is skipped automatically
  - Given a payment_skipped order with positive total, when the shopper tries select_payment, then the transition is blocked
  - Given an order with total zero, when payment method selection availability is checked, then it is unavailable
- `CHK-UC03` [P1] Shopper buys a digital-only order without choosing shipping (CHK-R03)
  - Given an order whose items do not require shipping, when checkout state is resolved after addressing, then shipping step is skipped
  - Given a channel that allows skipping and a shipment with a single supported method, when checkout state is resolved, then shipping step is skipped
- `CHK-UC04` [P2] Shopper goes back to change address or shipping method mid-checkout (CHK-R02, CHK-R13)
  - Given a payment_selected order, when the shopper re-addresses, then checkout returns to addressed and shipping and payment selections reset
  - Given an addressed order, when the shopper re-selects shipping, then totals and shipment charges are recomputed
- `CHK-UC05` [P2] Merchant cancels a placed order and stock/promotions are rolled back (CHK-R10, CHK-R11)
  - Given a new unpaid order, when the merchant cancels it, then onHold is released back and promotion usage counters decrement
  - Given a new paid order, when it is cancelled, then onHand is incremented by the sold quantities
  - Given a cancelled order whose coupon is not reusable from cancelled orders, when usages decrement, then the coupon usage counter is not decremented
- `CHK-UC06` [P3] Shopper cannot complete checkout when stock ran out meanwhile (CHK-R14, CHK-R15)
  - Given an order item whose variant no longer has sufficient onHand minus onHold, when the shopper tries to complete checkout, then completion is rejected

## promotions (PRM) - Promotion and coupon eligibility, rule checkers, discount actions, exclusivity, usage tracking and catalog promotions.
- **Promotion**: id, code, name, priority, exclusive, usage_limit, used, starts_at, ends_at, coupon_based, applies_to_discounted, channels, rules, actions, archived_at
- **PromotionCoupon**: id, code, usage_limit, per_customer_usage_limit, used, expires_at, reusable_from_cancelled_orders, track_usage_since
- **PromotionRule**: type, configuration
- **PromotionAction**: type, configuration
- **OrderPromotionUsage**: promotion, coupon, used
- `PRM-R01` A promotion is eligible only when it is not archived, now is within startsAt/endsAt, and - when usage tracking is on - used is below usageLimit.
- `PRM-R02` A coupon is eligible only when it is unexpired, its global usage limit is not reached under usage tracking, and its per-customer limit - counting the customer's placed orders since trackUsageSince - is not reached.
- `PRM-R03` Every promotion rule must pass for eligibility (AND semantics); a promotion without rules applies to every subject.
- `PRM-R04` Bundled rules cover item total per channel, cart item quantity, contains product, has taxon, total of items from taxon, nth order, customer group, shipping country and a per-channel wrapper that scopes any rule to channel configuration.
- `PRM-R05` The nth-order rule compares the customer's previous order count plus one to the configured nth; guests without an id are treated as placing their first order.
- `PRM-R06` Promotion processing first reverts every currently applied promotion's adjustments, then re-evaluates only pre-qualified promotions against current eligibility.
- `PRM-R07` Exclusive promotions short-circuit processing - the first eligible exclusive promotion applies and no further promotions are evaluated; non-exclusive eligible promotions all apply.
- `PRM-R08` Promotion actions write signed adjustments - percentage or fixed discount on the order, per-unit fixed or percentage discount on items, and percentage discount on shipment shipping charges - and zero-amount results are skipped.
- `PRM-R09` When appliesToDiscounted is false, items that already carry catalog or promotion discounts are excluded from the discount base so discounts do not stack on discounted amounts.
- `PRM-R10` Coupon-based promotions require a valid coupon to apply; on order creation a coupon that did not produce an applied promotion is detached from the order.
- `PRM-R11` On order creation, usage counters increment for every applied promotion and the coupon when they track usage; on cancellation they decrement, except a coupon not reusable from cancelled orders keeps its usage.
- `PRM-R12` Channel-scoped rules and actions are configured per channel code; a subject whose channel has no configuration fails eligibility or application for that element.
- `PRM-R13` Catalog promotions are a separate mechanism that discounts variant channel prices inside configured scopes (variants, taxons, price ranges) rather than writing order adjustments.
- `PRM-R14` Promotion eligibility checkers are composable - duration, archival, rules, usage limits and coupon-specific checks are combined so any failure rejects the promotion.

**Stories:**
- `PRM-UC01` [P1] Shopper applies a coupon and eligible promotions discount the order (PRM-R01, PRM-R03, PRM-R06, PRM-R08)
  - Given a cart over the configured item total, when promotions process, then the promotion applies and a negative order adjustment appears
  - Given an expired promotion, when promotions process, then it is not applied and no adjustment remains
  - Given an applied promotion whose rule stops matching after a cart change, when promotions reprocess, then its adjustments are reverted and removed
- `PRM-UC02` [P1] Shopper uses a coupon code limited by usage and per-customer caps (PRM-R02, PRM-R10, PRM-R11)
  - Given a coupon whose global usage limit is reached, when the shopper applies it, then it is rejected as ineligible
  - Given a customer who already used the coupon perCustomerUsageLimit times, when they apply it again, then it is rejected
  - Given an order created with an applied coupon, when the order is cancelled and the coupon is not reusable, then the coupon usage counter is not decremented
- `PRM-UC03` [P2] Merchant configures an exclusive promotion that wins over others (PRM-R06, PRM-R07)
  - Given an eligible exclusive promotion and other eligible promotions, when promotions process, then only the exclusive one applies
  - Given a non-exclusive promotion and an eligible exclusive one, when processing runs, then non-exclusive adjustments are reverted before the exclusive applies
- `PRM-UC04` [P2] Merchant scopes a promotion to a customer group or nth order (PRM-R04, PRM-R05)
  - Given a promotion restricted to group_code VIP, when a shopper in another group checks out, then the promotion is not eligible
  - Given a first-order promotion, when a customer with two previous orders checks out, then the promotion is not eligible
  - Given a guest shopper, when a first-order promotion is evaluated, then it is eligible
- `PRM-UC05` [P3] Merchant runs a catalog promotion that lowers variant prices in a taxon (PRM-R13)
  - Given an active catalog promotion scoped to a taxon with a percentage discount, when it is processed, then channel prices of matching variants are reduced

## catalog (CAT) - Products, variants generated from option values, channel pricing, taxons, product attributes and sales channels.
- **Product**: id, code, enabled, options, variants, taxons, channels, attributes, associations
- **ProductVariant**: id, code, product, option_values, channel_pricings, on_hand, on_hold, tracked, shipping_required, enabled, position
- **ProductOption**: code, values, position
- **ProductOptionValue**: code, option
- **Taxon**: code, parent, children, products
- **Channel**: code, name, base_currency, default_locale, currencies, locales, countries, default_tax_zone, tax_calculation_strategy, menu_taxon, skipping_shipping_step_allowed, skipping_payment_step_allowed
- **ChannelPricing**: channel, price, original_price
- `CAT-R01` A product without options sells through its variants directly; a product with options generates the cartesian product of every option's values into variants.
- `CAT-R02` Variant generation skips combinations that duplicate an existing variant's option-value set, detected by a parity check against the product's variants.
- `CAT-R03` A variant holds exactly one option value per product option, and option values belong to a single option.
- `CAT-R04` Each variant resolves its sell price per channel through ChannelPricing entries carrying price and optional originalPrice; a variant without pricing for the channel has no sellable price.
- `CAT-R05` Variant flags control behavior - enabled gates sellability, tracked enables stock accounting and shippingRequired decides whether the item needs shipment.
- `CAT-R06` Taxons organize products in a tree and a product may belong to several taxons; products are also associated to channels controlling where they are sold.
- `CAT-R07` Product attributes carry translatable descriptive values (color, material) separate from purchasable options, and products link to each other through typed associations.
- `CAT-R08` A channel scopes base currency, allowed currencies and locales, served countries, default tax zone and tax calculation strategy for its storefront.
- `CAT-R09` Channel flags skippingShippingStepAllowed and skippingPaymentStepAllowed permit auto-skipping checkout steps when selection is unambiguous.
- `CAT-R10` Only enabled variants of enabled products are exposed for purchase; disabled variants are excluded from listings and cart operations.

**Stories:**
- `CAT-UC01` [P1] Merchant creates a configurable product and its variants are generated (CAT-R01, CAT-R02, CAT-R03)
  - Given a product with options Color(red, blue) and Size(S, M), when variants are generated, then four variants exist each holding one value per option
  - Given generation run twice, when a variant with the same option values already exists, then the duplicate is not added
- `CAT-UC02` [P1] Shopper sees channel-specific prices for a variant (CAT-R04, CAT-R10)
  - Given a variant priced 1000 in channel WEB and 1200 in channel MOBILE, when a shopper browses MOBILE, then the variant shows 1200
  - Given a variant without channel pricing for the current channel, when the product page resolves price, then no sellable price is returned
  - Given a disabled variant, when the catalog lists products, then the variant is excluded
- `CAT-UC03` [P2] Merchant organizes catalog with taxons and attributes (CAT-R06, CAT-R07)
  - Given a taxon tree Electronics > Phones, when a product is assigned to Phones, then it appears under that branch
  - Given a product with a Color attribute value, when the product detail renders, then the attribute shows as descriptive text rather than a purchasable option
- `CAT-UC04` [P2] Channel configuration drives storefront behavior (CAT-R08, CAT-R09)
  - Given a channel with base currency USD and allowed locales en_US, when an order is placed there, then totals are computed in USD with the channel tax zone
  - Given a channel allowing payment-step skipping, when checkout resolves an unambiguous payment, then the payment step is skipped

## shipping (SHP) - Shipping methods with zones, categories, rules and calculators; shipment lifecycle and shipping charges as adjustments.
- **ShippingMethod**: id, code, position, category, category_requirement, calculator, configuration, rules, zones, min_delivery_time_days, max_delivery_time_days
- **ShippingCategory**: code, name
- **Zone**: code, members, zones
- **Shipment**: id, order, method, state, adjustments, shipping_units
- **ShippingMethodRule**: type, configuration
- States Shipment: cart -> ready -> shipped | cancelled
- `SHP-R01` A shipping method is eligible for a shipment only when the destination address belongs to one of the method's zones.
- `SHP-R02` All shipping method rules must pass (AND semantics); bundled rules compare order totals against per-channel minimum or maximum amounts.
- `SHP-R03` The method's category requirement decides how shipment shipping categories must relate to the method category - match any, match all or none.
- `SHP-R04` The shipping charge is computed by the method's calculator - flat_rate returns a configured amount, per_unit_rate multiplies it by the shipment's shipping unit count.
- `SHP-R05` The computed charge is written as a shipping adjustment on the shipment, and order totals include shipment adjustments alongside item adjustments.
- `SHP-R06` A shipping-percentage promotion discounts the shipment's shipping adjustment total, capped so the discount never exceeds the shipping charge.
- `SHP-R07` Methods may declare minDeliveryTimeDays and maxDeliveryTimeDays, and position orders the methods offered to the shopper.
- `SHP-R08` On order creation each shipment transitions cart to ready; shipping it stamps a shipping date and resolves the order shipping state.
- `SHP-R09` A shipment in ready state can be cancelled, which cascades to the order shipping state; shipped shipments cannot transition back.
- `SHP-R10` When every shipment of an order is shipped, the order shipping state resolves to shipped; partial shipment yields partially_shipped.
- `SHP-R11` Shipping charges are recomputed whenever the order processor runs, so method or address changes update adjustments idempotently.

**Stories:**
- `SHP-UC01` [P1] Shopper sees only shipping methods valid for their destination and order (SHP-R01, SHP-R02, SHP-R03)
  - Given a shipment to Germany, when methods resolve, then only methods whose zones cover Germany are offered
  - Given a method with an order-total minimum rule, when the order total is below it, then the method is not offered
  - Given a method requiring category match_all, when the shipment mixes shipping categories, then the method is excluded
- `SHP-UC02` [P1] Shopper selects a method and the shipping charge lands on the order total (SHP-R04, SHP-R05, SHP-R11)
  - Given a flat_rate method configured at 500, when the shopper selects it, then a shipping adjustment of 500 appears on the shipment and the order total
  - Given a per_unit_rate method at 200 with 3 shipping units, when selected, then the charge is 600
  - Given the shopper changes the shipping address to another zone, when the order reprocesses, then the charge is recomputed for the new method set
- `SHP-UC03` [P2] Merchant ships an order and the order shipping state advances (SHP-R08, SHP-R09, SHP-R10)
  - Given a ready shipment, when the merchant marks it shipped, then a shipping date is assigned and the order shipping state resolves
  - Given an order with two shipments where only one shipped, when shipping state resolves, then it is partially_shipped
  - Given a ready shipment, when it is cancelled, then it cannot be shipped afterwards
- `SHP-UC04` [P3] Promotion discounts the shipping charge (SHP-R06)
  - Given a shipment with shipping charge 1000 and an eligible shipping-percentage promotion of 50%, when promotions process, then a shipping promotion adjustment of 500 is applied

## payments (PAY) - Payments per order, payment methods per channel, the Payum-driven payment state machine and order payment state derivation.
- **Payment**: id, order, method, amount, currency_code, state, details
- **PaymentMethod**: id, code, environment, position, gateway_config, channels, enabled
- **PaymentGatewayConfig**: factory_name, environment, config
- States Payment: cart -> new -> processing -> authorized -> completed -> refunded | failed | cancelled
- `PAY-R01` Each order payment carries a method, amount, currency and state; payments are created automatically when the order is created from checkout.
- `PAY-R02` Payment transitions follow cart -> new -> processing -> authorized -> completed, with fail and cancel allowed from new, processing or authorized, and refund only from completed.
- `PAY-R03` Gateway operations are delegated to Payum - capture, authorize, cancel and refund are executed through the payment's gateway extension using its stored details.
- `PAY-R04` When a payment fails or is cancelled after checkout, the order's payment processor re-runs so another payment method or payment can be arranged.
- `PAY-R05` Supported payment methods resolve per payment from enabled methods assigned to the order's channel, ordered by position and filtered by environment.
- `PAY-R06` Payment method selection is only required while the order total is positive; a zero-total order skips payment entirely.
- `PAY-R07` Completing or refunding a payment triggers re-resolution of the order payment state, which aggregates all payments' amounts and states.
- `PAY-R08` An order may hold multiple payments; the payment state reflects aggregate coverage of the order total across completed, authorized and refunded payments.
- `PAY-R09` Payment currency must match the order's currency; amounts are integer minor units and never mixed across currencies.
- `PAY-R10` Payment methods store gateway configuration per environment (sandbox/production) and are enabled or disabled per channel.

**Stories:**
- `PAY-UC01` [P1] Shopper picks a payment method and pays the order (PAY-R01, PAY-R02, PAY-R05, PAY-R10)
  - Given an order awaiting payment, when the shopper selects an enabled method of the channel, then a payment in state new is created for the order total
  - Given a payment in new state, when the gateway authorizes it, then the payment transitions to authorized and the order payment state resolves to authorized
  - Given a completed payment covering the total, when order payment state resolves, then it becomes paid
- `PAY-UC02` [P1] Gateway declines the payment and the shopper can retry another method (PAY-R02, PAY-R04, PAY-R07)
  - Given a processing payment, when the gateway reports failure, then the payment transitions to failed and the order payment processor re-runs
  - Given a failed payment, when the shopper selects a different method, then a new payment can be created and the order payment state reflects the retry
- `PAY-UC03` [P2] Merchant refunds a paid order (PAY-R02, PAY-R03, PAY-R07, PAY-R08)
  - Given a completed payment, when the merchant refunds it through the gateway, then the payment transitions to refunded and the order payment state resolves to refunded or partially_refunded
  - Given two payments where only one is refunded, when order payment state resolves, then it becomes partially_refunded
- `PAY-UC04` [P3] Merchant configures payment methods per channel and environment (PAY-R05, PAY-R10)
  - Given a payment method enabled only for channel WEB in sandbox, when a shopper pays in channel MOBILE, then the method is not offered

## Non-functional
- `NF01` All money is integer minor units (cents); adjustment totals are signed and recalculated on every order processing run.
- `NF02` Order state transitions are guarded by winzou state machine graphs; illegal transitions are rejected before callbacks run.
- `NF03` Promotion eligibility is recomputed on every cart change; adjustments are reverted and re-applied, never accumulated blindly.
- `NF04` Inventory accounting is variant-level: tracked variants keep onHand and onHold counters updated by order lifecycle callbacks.
- `NF05` Checkout completion re-validates stock sufficiency for every order item before the complete transition is applied.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes Sylius/Sylius at commit a6ebe86756b099c46e5da36fd5d6bd70964981ca on branch 2.3; legacy shop controllers coexist with the API Platform shop API.
- `A02` Coverage is partial: core purchase domains extracted; marketplace, B2B quotes and custom order types are out of scope.
- `A03` Payment gateways are Payum extensions; rules describe the core payment contract, not any single gateway.
- `A04` Channels act as storefront scopes (currency, locale, countries, tax zone) rather than fully isolated tenants.
- `A05` Promotion rules and actions are registry-based and extensible; only the bundled checkers/commands are specified.

## Constraints
- **team**: Sylius core team plus open-source contributors on a rolling 2.x release line
- **deadline**: na: continuous open-source releases with no fixed delivery deadline
- **budget_monthly**: na: self-hosted PHP application; cost is the app server, database and optional Messenger broker
- **infra_allowed**: ['PHP 8.x application server running Symfony', 'MySQL or PostgreSQL via Doctrine ORM', 'Redis or RabbitMQ for Symfony Messenger/Scheduler transports', 'API Platform shop API and legacy Twig shop/admin bundles behind a web server']
- **infra_forbidden**: ['serverless-only deployment (the app expects a long-running PHP process and worker consumers)', 'database-per-channel multi-tenancy (channels are configuration scopes, not separate databases)']

## Technical plan
- **language**: PHP 8 with the Symfony framework and Sylius bundles
- **orm**: Doctrine ORM over the Sylius resource model
- **db**: MySQL or PostgreSQL
- **state**: winzou state machine graphs guarding order, payment, shipping and shipment transitions (NF02)
- **payments**: Payum bridge delegating capture, authorize, cancel and refund to gateway extensions
- **api**: API Platform shop API coexisting with legacy Twig shop and admin bundles
- **processing**: synchronous order processor recomputing adjustments on every cart change (NF01, NF03)
- **jobs**: Symfony Messenger and Scheduler for asynchronous tasks such as notifications
- `D01` Every money-relevant entity moves through a declared state machine graph
  - because: illegal order, payment, shipping or shipment transitions must be rejected before callbacks run (NF02)
  - rejected: ad-hoc status updates spread across controllers and forms
  - accepted_loss: each new state requires graph configuration and transition tests
  - revisit_when: checkout flows outgrow the four named state machines
- `D02` Order totals are recomputed by an order processor that reverts then re-applies adjustments
  - because: promotions and shipping charges must never accumulate stale discounts (NF01, NF03)
  - rejected: incremental delta updates of adjustment totals
  - accepted_loss: every cart change pays a full reprocessing pass over items, shipments and addresses
  - revisit_when: catalog size makes reprocessing a measurable latency problem
- `D03` Payments delegate gateway operations to Payum extensions configured per channel and environment
  - because: gateway diversity is absorbed by extensions while core keeps one payment contract (PAY-R03, PAY-R10)
  - rejected: bespoke per-gateway implementations inside core
  - accepted_loss: core cannot express gateway-specific behavior outside the Payum contract
  - revisit_when: a gateway needs semantics the Payum action model cannot express
- `D04` Channels scope currency, locale, countries, tax zone and checkout flags rather than full tenancy
  - because: one deployment serves multiple storefronts without separate databases (A04)
  - rejected: database-per-channel multi-tenant architecture
  - accepted_loss: channel isolation is configuration-level, not infrastructure-level
  - revisit_when: channels need independent scaling, teams or data residency

## Data model
- **Order**: id, token, channel, customer, state, checkout_state, payment_state, shipping_state, items_total, adjustment_total, total, promotion_coupon, promotions, completed_at
  - channel -> Channel (many-to-one)
  - order -> OrderItem (one-to-many)
  - order -> Shipment (one-to-many)
  - order -> Payment (one-to-many)
  - promotion_coupon -> PromotionCoupon (many-to-one)
  - promotions -> Promotion (many-to-many)
  - checkout_state -> OrderCheckout (one-to-one)
  - payment_state -> OrderPayment (one-to-one)
  - shipping_state -> OrderShipping (one-to-one)
- **OrderCheckout**: state
  - order -> Order (many-to-one)
- **OrderPayment**: state
  - order -> Order (many-to-one)
  - payments -> Payment (one-to-many)
- **OrderShipping**: state
  - order -> Order (many-to-one)
  - shipments -> Shipment (one-to-many)
- **OrderItem**: variant, quantity, unit_price, total, adjustments
  - order -> Order (many-to-one)
  - variant -> ProductVariant (many-to-one)
- **Shipment**: id, order, method, state, adjustments, shipping_units
  - order -> Order (many-to-one)
  - method -> ShippingMethod (many-to-one)
- **Payment**: id, order, method, amount, currency_code, state, details
  - order -> Order (many-to-one)
  - method -> PaymentMethod (many-to-one)
- **PaymentMethod**: id, code, environment, position, gateway_config, channels, enabled
  - gateway_config -> PaymentGatewayConfig (many-to-one)
  - channels -> Channel (many-to-many)
- **PaymentGatewayConfig**: factory_name, environment, config
- **Product**: id, code, enabled, options, variants, taxons, channels, attributes, associations
  - variants -> ProductVariant (one-to-many)
  - taxons -> Taxon (many-to-many)
  - channels -> Channel (many-to-many)
  - product -> OrderItem (one-to-many)
- **ProductVariant**: id, code, product, option_values, channel_pricings, on_hand, on_hold, tracked, shipping_required, enabled, position
  - product -> Product (many-to-one)
  - option_values -> ProductOptionValue (many-to-many)
  - channel_pricings -> ChannelPricing (one-to-many)
  - variant -> OrderItem (one-to-many)
- **ProductOption**: code, values, position
  - values -> ProductOptionValue (one-to-many)
- **ProductOptionValue**: code, option
  - option -> ProductOption (many-to-one)
  - option_values -> ProductVariant (many-to-many)
- **Taxon**: code, parent, children, products
  - parent -> Taxon (many-to-one)
  - products -> Product (many-to-many)
- **Channel**: code, name, base_currency, default_locale, currencies, locales, countries, default_tax_zone, tax_calculation_strategy, menu_taxon, skipping_shipping_step_allowed, skipping_payment_step_allowed
  - channel -> Order (one-to-many)
  - channel -> ChannelPricing (one-to-many)
  - channels -> PaymentMethod (many-to-many)
  - channels -> Promotion (many-to-many)
  - channels -> ShippingMethod (many-to-many)
- **ChannelPricing**: channel, price, original_price
  - channel -> Channel (many-to-one)
  - variant -> ProductVariant (many-to-one)
- **Promotion**: id, code, name, priority, exclusive, usage_limit, used, starts_at, ends_at, coupon_based, applies_to_discounted, channels, rules, actions, archived_at
  - coupon -> PromotionCoupon (one-to-one)
  - rules -> PromotionRule (one-to-many)
  - actions -> PromotionAction (one-to-many)
  - promotions -> Order (many-to-many)
  - promotion -> OrderPromotionUsage (one-to-many)
- **PromotionCoupon**: id, code, usage_limit, per_customer_usage_limit, used, expires_at, reusable_from_cancelled_orders, track_usage_since
  - promotion -> Promotion (one-to-one)
  - promotion_coupon -> Order (many-to-one)
  - coupon -> OrderPromotionUsage (one-to-many)
- **PromotionRule**: type, configuration
  - promotion -> Promotion (many-to-one)
- **PromotionAction**: type, configuration
  - promotion -> Promotion (many-to-one)
- **OrderPromotionUsage**: promotion, coupon, used
  - promotion -> Promotion (many-to-one)
  - coupon -> PromotionCoupon (many-to-one)
- **ShippingMethod**: id, code, position, category, category_requirement, calculator, configuration, rules, zones, min_delivery_time_days, max_delivery_time_days
  - category -> ShippingCategory (many-to-one)
  - rules -> ShippingMethodRule (one-to-many)
  - zones -> Zone (many-to-many)
  - method -> Shipment (one-to-many)
- **ShippingCategory**: code, name
  - category -> ShippingMethod (one-to-many)
- **Zone**: code, members, zones
  - zones -> ShippingMethod (many-to-many)
  - parent -> Zone (many-to-one)
- **ShippingMethodRule**: type, configuration
  - method -> ShippingMethod (many-to-one)

## Contracts
- Contract `shop-api` [http] checkout -> shopper storefront -> headless API clients (CHK-R01, CHK-R02, CHK-R06, CAT-R04, CAT-R10)
  - idempotency: checkout transitions are guarded by the state machine graph so retried requests cannot skip or repeat steps (CHK-R01, CHK-R05)
- Contract `gateway-callbacks` [http] Payum payment gateways -> payments (PAY-R02, PAY-R03, PAY-R05, PAY-R07, PAY-R09)
  - idempotency: gateway actions are idempotent per payment and action; state transitions follow the payment graph and completed payments can only be refunded (PAY-R02, PAY-R03)
- Contract `order-processing` [job] checkout -> promotions -> shipping (CHK-R13, CHK-R14, CHK-R15, PRM-R06, SHP-R11)
  - idempotency: the processor reverts applied adjustments then re-applies them, so repeated runs converge to the same totals (CHK-R13, PRM-R06, SHP-R11)
  - on_failure: a processor failure aborts the transition and the order keeps its previous state; completion re-validates stock first (CHK-R15, NF02)

---
Gate status: OK
