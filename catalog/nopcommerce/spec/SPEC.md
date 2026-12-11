# Spec (generated; do not edit)

**ASP.NET Core e-commerce platform where customers browse a multi-store catalog, fill carts, apply discounts and check out into orders merchants ship, capture, refund and return.**  (size M)

**Users:** customer: Registered or guest shopper who browses the catalog, manages carts and places orders; admin_staff: Back-office user whose permission grants catalog, discount, order and shipping administration; payment_plugin: Payment provider plugin that processes charges and reports payment status back to the platform; shipping_plugin: Shipping rate provider plugin that quotes delivery options for cart packages

**Scope:** Product catalog: types, publishing, prices, tier prices, stock methods, backorders and low-stock actions; Discount engine: types, coupon codes, requirements, usage limitations and cumulative stacking; Shopping cart and checkout: add/update rules, order placement, totals recalculation; Order lifecycle: order/payment/shipping statuses, capture, refund, void, cancel, reorder; Shipments and warehouses: stock reservation, booking, shipping options and multi-location packages

**Out of scope:** Storefront and admin UI screens, themes and widgets; Payment gateway implementations, tax calculation providers and currency conversion internals; CMS, blogs, forums, affiliates, vendors marketplace and B2B company accounts; Recurring payments detail, rentals pricing internals and gift card purchase flows beyond order effects; Reporting, exports, SEO and multi-language resource management

## catalog (CAT) - Product catalog - publishing and visibility, price resolution, stock management methods, backorders and low-stock actions.
- **Product**: id, name, product_type, parent_grouped_product_id, published, visible_individually, price, old_price, product_cost, sku, manage_inventory_method, stock_quantity, warehouse_id, use_multiple_warehouses, backorder_mode, order_minimum_quantity, order_maximum_quantity, allowed_quantities, is_gift_card, call_for_price, customer_enters_price
- **TierPrice**: id, product_id, store_id, customer_role_id, quantity, price, start_date_utc, end_date_utc
- **ProductWarehouseInventory**: id, product_id, warehouse_id, stock_quantity, reserved_quantity
- **ProductAttributeCombination**: id, product_id, attributes_xml, stock_quantity, allow_out_of_stock_orders
- States Product: draft -> published -> unpublished
- `CAT-R01` A product is publicly visible only when published and (for grouped children) visible_individually; unpublished or ACL/store-restricted products are hidden from the storefront.
- `CAT-R02` Product types are SimpleProduct and GroupedProduct; grouped products are containers whose child products carry the actual prices and stock.
- `CAT-R03` The displayed price resolves to the lowest applicable tier price for the customer's quantity, store, role and current date; Price is the fallback when no tier matches.
- `CAT-R04` OldPrice is only a compare-at display value and never affects the charged amount; CallForPrice products show no buy button for regular customers.
- `CAT-R05` ManageInventoryMethod selects stock tracking: DontManageStock ignores quantities, ManageStock tracks one counter, ManageStockByAttributes tracks per attribute-combination counters.
- `CAT-R06` For multi-warehouse products the sellable quantity is the sum of warehouse stock minus reserved quantity; reserved units are released or booked when orders ship or cancel.
- `CAT-R07` BackorderMode allows NoBackorders (reject when out), AllowQtyBelow0 (sell negative) or AllowQtyBelow0AndNotifyCustomer (sell negative and flag the customer).
- `CAT-R08` LowStockActivity reacts when stock drops below the threshold: nothing, DisableBuyButton or Unpublish the product.
- `CAT-R09` Every stock change writes a StockQuantityHistory entry with delta, resulting quantity, message and optional warehouse/combination reference.
- `CAT-R10` Quantity rules are enforced at cart time: minimum/maximum order quantity, an allowed-quantities whitelist and customer-entered price bounds.
- `CAT-R11` Bundle products adjust inventory of associated products recursively, multiplying the bundle quantity by each association's quantity.
- `CAT-R12` When only existing attribute combinations are allowed, a cart add with a nonexistent combination is rejected with an out-of-stock style warning.
- `CAT-R13` Stock decrements happen at order placement through AdjustInventory; shipment books reserved warehouse stock and cancel/delete returns it.

**Stories:**
- `CAT-UC01` [P1] Shopper sees the right price and can buy an in-stock product (CAT-R01, CAT-R03, CAT-R07)
  - Given a product with tier prices for quantity 10 at 8.00 and base price 10.00, when a customer adds 10 units, then the unit price resolves to 8.00
  - Given an out-of-stock product with NoBackorders, when added to cart, then a warning is returned and no item is created
  - Given an out-of-stock product with AllowQtyBelow0, when added to cart, then the item is accepted
- `CAT-UC02` [P1] Admin manages stock across warehouses and attribute combinations (CAT-R05, CAT-R06, CAT-R09)
  - Given a multi-warehouse product with stock 5 in WH1 and 3 in WH2, when total stock is queried, then it reports 8 minus reserved
  - Given a stock decrement of 2, when applied, then a history entry records -2 and the new quantity
  - Given ManageStockByAttributes, when a combination's stock changes, then only that combination counter moves
- `CAT-UC03` [P2] Admin publishes, unpublishes and reacts to low stock (CAT-R01, CAT-R08, CAT-R11)
  - Given a product whose stock falls below MinStockQuantity with LowStockActivity Unpublish, when adjusted, then the product becomes unpublished
  - Given a bundle containing an associated product, when the bundle is ordered, then the associated product's stock decreases by quantity times association count

## discounts (DSC) - Discount engine - discount types, coupon codes, requirement trees, usage limitations and cumulative stacking.
- **Discount**: id, name, discount_type, use_percentage, discount_percentage, discount_amount, maximum_discount_amount, start_date_utc, end_date_utc, requires_coupon_code, coupon_code, is_cumulative, discount_limitation, limitation_times, maximum_discounted_quantity, applied_to_sub_categories, is_active
- **DiscountRequirement**: id, discount_id, parent_id, interaction_type, rule_system_name, is_group
- **DiscountUsageHistory**: id, discount_id, order_id, customer_id
- States Discount: inactive -> active (is_active flag; date window gates validity, not a stored state)
- `DSC-R01` A discount is valid only when is_active, inside its start/end UTC window, and - when RequiresCouponCode - the coupon code matches case-insensitively.
- `DSC-R02` Discount types target order total, order subtotal, SKUs, categories, manufacturers or shipping; each type maps to different cart line selection.
- `DSC-R03` Discounts are percentage-based (UsePercentage) or fixed-amount; MaximumDiscountAmount caps the computed value when set.
- `DSC-R04` Order-total and order-subtotal discounts are refused when the cart contains a gift card product, preventing discounted gift-card purchases.
- `DSC-R05` DiscountLimitation gates reuse: Unlimited, NTimesOnly (global usage history count) or NTimesPerCustomer (per registered customer history).
- `DSC-R06` Requirement trees combine rules with And/Or interaction per group; the top-level group's interaction decides whether all or any child rules must pass.
- `DSC-R07` Built-in requirement rules cover billing/shipping country, state, zip, customer role, email, product, category, manufacturer and order total amount.
- `DSC-R08` For each price calculation the engine picks the single best discount by amount, unless multiple cumulative discounts together beat it - then all cumulative ones apply.
- `DSC-R09` Cumulative discounts are evaluated against the original amount, not sequentially discounted amounts, so stacking order does not change the result.
- `DSC-R10` MaximumDiscountedQuantity caps how many units of an item a SKU/category-scoped discount can reduce.
- `DSC-R11` AppliedToSubCategories extends a category-scoped discount to products in descendant categories.
- `DSC-R12` Every placed order writes DiscountUsageHistory rows so NTimesOnly and NTimesPerCustomer limitations can be enforced.
- `DSC-R13` Discount names sort cumulative candidates deterministically; a discount with no requirements is valid for everyone once the base checks pass.

**Stories:**
- `DSC-UC01` [P1] Customer applies a coupon code and the cart total reflects the best valid discount (DSC-R01, DSC-R02, DSC-R08)
  - Given an active 10 percent order-subtotal discount, when a customer checks out, then the subtotal discount is 10 percent capped by MaximumDiscountAmount if set
  - Given a coupon code entered in different case, when validated, then it still matches
  - Given two valid non-cumulative discounts, when totals compute, then only the larger applies
- `DSC-UC02` [P1] Discount requirements restrict who can use a promotion (DSC-R06, DSC-R07, DSC-R13)
  - Given a discount requiring billing country BR and customer role Guest, when a registered customer from US checks out, then the discount is invalid with errors
  - Given a requirement group with Or interaction, when only one child rule passes, then the group passes
- `DSC-UC03` [P2] Usage limits and cumulative stacking control repeat and combined use (DSC-R05, DSC-R08, DSC-R09, DSC-R12)
  - Given a discount limited to 100 uses, when usage history reaches 100, then it stops applying
  - Given two cumulative discounts of 5 and 7 on a 100 cart, when combined they exceed a single 10 discount, then both apply for 12
  - Given a placed order, when saved, then a usage history row links the discount to the order and customer

## orders (ORD) - Shopping cart, checkout and order lifecycle - statuses, totals, payment capture/refund/void, cancel and reorder.
- **Order**: id, custom_order_number, order_guid, order_status, payment_status, shipping_status, order_total, refunded_amount, customer_id, store_id, payment_method_system_name, customer_ip, paid_date_utc, completed_date_utc, canceled_date_utc
- **OrderItem**: id, order_id, product_id, quantity, unit_price, price_includes_tax, discount_amount, attributes_xml
- **ShoppingCartItem**: id, customer_id, product_id, quantity, attributes_xml, shopping_cart_type, store_id
- States Order: pending -> processing -> complete | cancelled
- `ORD-R01` Placing an order requires a non-empty OrderGuid and moves every ShoppingCart row of type ShoppingCart into OrderItem rows, then clears coupon codes and checkout attributes.
- `ORD-R02` Order placement is serialized per customer by a mutex plus a minimum-placement-interval cache key, so rapid double submits return an interval error instead of a second order.
- `ORD-R03` Order status derives from payment and shipping: pending becomes processing once payment is authorized/paid or goods ship; complete requires paid plus delivered (or shipped) unless shipping is not required.
- `ORD-R04` PaymentStatus transitions are pending -> authorized -> paid -> partially_refunded -> refunded, or -> voided; Paid stamps PaidDateUtc once.
- `ORD-R05` Capture is allowed only on non-cancelled, non-pending orders whose payment is authorized and whose method supports capture; success sets payment status and may complete the order.
- `ORD-R06` Full refund requires paid status, zero prior refunded amount, a non-zero total and a method supporting refund; partial refund is a separate path with an amount cap.
- `ORD-R07` After a successful refund the RefundedAmount accumulates and payment status moves to partially_refunded or refunded depending on the provider result; notes and emails record the action.
- `ORD-R08` Void is the cancel-payment counterpart allowed only when the provider supports it and the payment is not already captured.
- `ORD-R09` Canceling an order is blocked only when already cancelled; it returns reward points, deletes gift-card usage history per settings, cancels recurring payments, and returns stock.
- `ORD-R10` Order totals are recalculated on every update: subtotal minus discounts plus shipping plus payment fee plus tax, with tax rates stored per rate bucket.
- `ORD-R11` Minimum order subtotal and minimum order total settings can block checkout before payment is attempted.
- `ORD-R12` Re-order copies an existing order's items back into a new cart for the same customer.
- `ORD-R13` Cart add/update validates quantity, stock, attributes and required products before persisting; the same product+attributes merges quantities into one row.

**Stories:**
- `ORD-UC01` [P1] Customer completes checkout and cart items become a placed order (ORD-R01, ORD-R02, ORD-R10, ORD-R11)
  - Given a cart meeting minimum totals and a successful payment, when PlaceOrder runs, then an order exists with items copied, totals set and checkout data cleared
  - Given a second PlaceOrder within the minimum interval, when submitted, then it fails with the interval error and no new order is created
- `ORD-UC02` [P1] Payment lifecycle drives order status transitions (ORD-R03, ORD-R04, ORD-R05)
  - Given a pending order with authorized payment, when status is checked, then order status becomes processing
  - Given a paid order fully shipped with shipping required, when delivered, then order status becomes complete
  - Given a paid order with shipping not required, when payment completes, then order status becomes complete immediately
- `ORD-UC03` [P1] Admin captures, refunds, voids and cancels orders (ORD-R05, ORD-R06, ORD-R07, ORD-R08, ORD-R09)
  - Given an authorized order, when admin captures, then payment status becomes paid and the order may complete
  - Given a paid order, when admin refunds fully, then RefundedAmount equals the total and payment status becomes refunded
  - Given a cancelled order, when admin cancels again, then the operation is refused
- `ORD-UC04` [P2] Customer manages the cart before checkout (ORD-R13, ORD-R12)
  - Given a cart item already present, when the same product+attributes is added again, then quantities merge into one row
  - Given a past order, when reorder runs, then its items return to the customer's cart

## shipping (SHP) - Shipping - warehouses, stock reservation and booking, shipping option computation across packages and shipment lifecycle.
- **Warehouse**: id, name, priority, country_id, state_province_id, city, zip_postal_code, address, phone, fax
- **Shipment**: id, order_id, tracking_number, total_weight, shipped_date_utc, delivery_date_utc
- **ShipmentItem**: id, shipment_id, order_item_id, quantity
- **ShippingOption**: shipping_rate_computation_method_system_name, rate, name, transit_days, is_pickup_in_store
- **ShippingMethod**: id, name, display_order
- States Shipment: pending -> shipped -> delivered | cancelled
- `SHP-R01` Cart items are grouped into shipping packages per warehouse by shipping-needs rules; a cart spanning warehouses produces multiple packages.
- `SHP-R02` Each active shipping rate computation plugin receives every package request; errors from a plugin are logged and it contributes no options.
- `SHP-R03` When several packages exist, only shipping options offered for every package survive, with rates summed across packages.
- `SHP-R04` An option missing a system name inherits the plugin's system name; rates are rounded when the store rounds prices during calculation.
- `SHP-R05` If a setting returns valid options despite errors from other plugins, the errors are suppressed and valid options are returned.
- `SHP-R06` Free shipping applies when the cart qualifies (subtotal threshold, free-shipping product or discount) and zeroes the shipping rate.
- `SHP-R07` Pickup-in-store options carry IsPickupInStore and let the customer collect at a chosen pickup point instead of delivery.
- `SHP-R08` On shipment, reserved warehouse stock is booked (ReservedQuantity consumed) and a Shipment with items is created per order.
- `SHP-R09` Shipment lifecycle is pending -> shipped -> delivered, or cancelled; shipping status on the order aggregates shipment states.
- `SHP-R10` Canceling an order reverses booked inventory for shipped shipments and returns unshipped stock to availability.
- `SHP-R11` Warehouses carry address fields used to compute distance-based and pickup options; a default warehouse handles single-location stores.
- `SHP-R12` Shipping methods are localized named records ordered by DisplayOrder; transit days and descriptions come from the provider plugin.

**Stories:**
- `SHP-UC01` [P1] Customer sees shipping options for their cart and address (SHP-R01, SHP-R02, SHP-R03, SHP-R04)
  - Given a cart shipping from one warehouse, when options are requested, then each active plugin contributes its rates for that package
  - Given a cart split across two warehouses, when methods quote both packages, then only common option names survive with summed rates
- `SHP-UC02` [P1] Admin ships an order and stock moves from reserved to booked (SHP-R08, SHP-R09, SHP-R10)
  - Given a paid order with reserved stock, when admin ships it, then a shipment is created and reserved quantities are booked
  - Given a shipped order that is canceled, when processed, then booked inventory is reversed and stock returns
- `SHP-UC03` [P2] Customer picks pickup or free shipping when eligible (SHP-R05, SHP-R06, SHP-R07)
  - Given a cart above the free-shipping threshold, when options compute, then eligible methods return rate zero
  - Given pickup points configured, when the customer chooses pickup, then the option is marked IsPickupInStore

## Non-functional
- `NF01` All money is decimal computed in the primary store currency; cart and order totals are recalculated from line items on every mutation.
- `NF02` Order placement uses a per-customer mutex plus a minimum-order-placement-interval cache key so a double submit cannot create two orders.
- `NF03` Stock availability is computed as sum of warehouse stock minus reserved quantity; reservations convert to booked stock on shipment.
- `NF04` Discount and shipping lookups are cached by entity keys and invalidated on writes; requirement trees are cached per discount.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes nopSolutions/nopCommerce at commit bfc8d50e56ab9746aa6746dad7d11e3c7c5344c8 on develop (4.6 line); classic MVC admin and the newer endpoints share the same services.
- `A02` Coverage targets the single-store purchase path; multi-store context switching and vendor marketplaces are summarized only where they intersect cart rules.
- `A03` Payment, shipping, tax and discount plugins are providers behind service contracts; rules describe the core contract, not any single provider.
- `A04` Permissions are described at business level; concrete StandardPermission constants map to admin roles.
- `A05` Customer accounts, addresses and currency/workflow settings are host concerns summarized only where checkout reads them.

## Constraints
- **team**: nopCommerce community (nopSolutions/nopCommerce maintainers)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hostable open-source codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['dotnet runtime (net10)', 'mssql, mysql/mariadb or postgresql datastores', 'redis as optional distributed cache', 'smtp for outbound mail']
- **infra_forbidden**: ['vendor-hosted-only storefront required for core runtime', 'oracle database for primary storage']

## Technical plan
- **backend**: ASP.NET Core monolith (.NET 10): Nop.Web storefront + admin area, service layer with plugin contracts
- **database**: EF Core over MS SQL Server by default; MySQL/MariaDB and PostgreSQL supported via FluentMigrator providers
- **cache**: IMemoryCache/IDistributedCache with optional Redis for distributed deployments
- **plugins**: plugin architecture: payment, shipping, discount-requirement, tax and widget providers behind service contracts
- **api**: MVC controllers for storefront/admin plus a REST API area sharing the same services
- `D01` All money is decimal in the primary store currency and cart/order totals are recomputed from line items on every mutation
  - because: floating point and cached totals drift; recomputation keeps money exact and audit-friendly (NF01, constraints.infra_allowed)
  - rejected: storing totals incrementally without recompute
  - accepted_loss: every cart mutation pays a full totals pipeline
  - revisit_when: totals computation becomes a measured hot path needing caching
- `D02` Order placement is guarded by a per-customer mutex plus a minimum-order-placement-interval cache key
  - because: double submits and concurrent checkouts must not create duplicate orders; the guard is cheap and effective (NF02)
  - rejected: relying on client-side disable of the submit button
  - accepted_loss: legitimate rapid re-orders are delayed by the interval
  - revisit_when: B2B flows need sub-second repeat ordering
- `D03` Stock availability is sum(warehouse stock) minus reserved; reservations become booked stock when shipments are created
  - because: multi-warehouse inventory must reflect committed vs reserved units without overselling (NF03, SHP rules)
  - rejected: single global stock counter per product
  - accepted_loss: reservation bookkeeping adds rows on every cart/checkout mutation
  - revisit_when: real-time inventory sync across warehouses needs event-driven updates
- `D04` Discount evaluation uses a requirement tree (groups and rules) cached per discount, with cumulative stacking controlled per discount
  - because: promotions combine complex conditions; caching the tree keeps cart recalculation fast (NF04, DSC rules)
  - rejected: evaluating raw rule lists on every totals computation
  - accepted_loss: requirement tree cache must be invalidated on every discount write
  - revisit_when: discount rule complexity outgrows the tree model
- `D05` Payments, shipping rates and taxes are provider plugins behind service contracts; core owns the order state machine
  - because: merchants swap providers without forking core; the platform defines status callbacks and contracts (ORD payment/shipping status rules)
  - rejected: hard-coded single provider integrations
  - accepted_loss: plugin contract bugs surface as order lifecycle failures
  - revisit_when: plugin sandboxing or marketplace signing becomes necessary

## Data model
- **Product**: id, name, product_type, parent_grouped_product_id, published, visible_individually, price, old_price, product_cost, sku, manage_inventory_method, stock_quantity, warehouse_id, use_multiple_warehouses, backorder_mode, order_minimum_quantity, order_maximum_quantity, allowed_quantities, is_gift_card, call_for_price, customer_enters_price
  - parent_grouped_product_id -> Product (many-to-one)
  - product_id -> TierPrice (one-to-many)
  - product_id -> ProductWarehouseInventory (one-to-many)
  - product_id -> ProductAttributeCombination (one-to-many)
  - product_id -> OrderItem (one-to-many)
  - product_id -> ShoppingCartItem (one-to-many)
- **TierPrice**: id, product_id, store_id, customer_role_id, quantity, price, start_date_utc, end_date_utc
  - product_id -> Product (many-to-one)
- **ProductWarehouseInventory**: id, product_id, warehouse_id, stock_quantity, reserved_quantity
  - product_id -> Product (many-to-one)
  - warehouse_id -> Warehouse (many-to-one)
- **ProductAttributeCombination**: id, product_id, attributes_xml, stock_quantity, allow_out_of_stock_orders
  - product_id -> Product (many-to-one)
- **Discount**: id, name, discount_type, use_percentage, discount_percentage, discount_amount, maximum_discount_amount, start_date_utc, end_date_utc, requires_coupon_code, coupon_code, is_cumulative, discount_limitation, limitation_times, maximum_discounted_quantity, applied_to_sub_categories, is_active
  - discount_id -> DiscountRequirement (one-to-many)
  - discount_id -> DiscountUsageHistory (one-to-many)
- **DiscountRequirement**: id, discount_id, parent_id, interaction_type, rule_system_name, is_group
  - discount_id -> Discount (many-to-one)
  - parent_id -> DiscountRequirement (many-to-one)
- **DiscountUsageHistory**: id, discount_id, order_id, customer_id
  - discount_id -> Discount (many-to-one)
  - order_id -> Order (many-to-one)
- **Order**: id, custom_order_number, order_guid, order_status, payment_status, shipping_status, order_total, refunded_amount, customer_id, store_id, payment_method_system_name, customer_ip, paid_date_utc, completed_date_utc, canceled_date_utc
  - order_id -> OrderItem (one-to-many)
  - order_id -> Shipment (one-to-many)
  - order_id -> DiscountUsageHistory (one-to-many)
- **OrderItem**: id, order_id, product_id, quantity, unit_price, price_includes_tax, discount_amount, attributes_xml
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
  - ShipmentItem.order_item_id -> ShipmentItem (one-to-many)
- **ShoppingCartItem**: id, customer_id, product_id, quantity, attributes_xml, shopping_cart_type, store_id
  - product_id -> Product (many-to-one)
- **Warehouse**: id, name, priority, country_id, state_province_id, city, zip_postal_code, address, phone, fax
  - warehouse_id -> ProductWarehouseInventory (one-to-many)
- **Shipment**: id, order_id, tracking_number, total_weight, shipped_date_utc, delivery_date_utc
  - order_id -> Order (many-to-one)
  - shipment_id -> ShipmentItem (one-to-many)
- **ShipmentItem**: id, shipment_id, order_item_id, quantity
  - shipment_id -> Shipment (many-to-one)
  - order_item_id -> OrderItem (many-to-one)
- **ShippingOption**: shipping_rate_computation_method_system_name, rate, name, transit_days, is_pickup_in_store
  - shipping_rate_computation_method_system_name -> ShippingMethod (many-to-one)
- **ShippingMethod**: id, name, display_order
  - shipping_rate_computation_method_system_name -> ShippingOption (one-to-many)

## Contracts
- Contract `storefront_catalog` [http] catalog -> browser_client -> discounts -> orders (CAT-R02, CAT-R03, CAT-R06, CAT-R08, CAT-R11)
  - idempotency: catalog reads are side-effect free; price and stock reflect the current published state (CAT-R03, CAT-R08)
- Contract `discount_evaluation` [http] discounts -> orders -> catalog (DSC-R02, DSC-R05, DSC-R07, DSC-R09, DSC-R12)
  - idempotency: discount application is recomputed on every totals pass; usage limits are enforced against DiscountUsageHistory (DSC-R05, DSC-R09)
- Contract `order_placement` [http] orders -> catalog -> discounts -> shipping -> browser_client (ORD-R02, ORD-R04, ORD-R06, ORD-R09, ORD-R11)
  - idempotency: placement is guarded by customer mutex + interval key; totals are recomputed from line items before commit (NF01, NF02)
- Contract `payment_callback` [event] payment_gateway -> orders (ORD-R05, ORD-R07, ORD-R08, ORD-R10, ORD-R12)
  - idempotency: callbacks match by order_guid/payment_method and are applied once; duplicate notifications are no-ops (ORD-R07, ORD-R10)
  - on_failure: unmatched or failed callbacks leave payment_status pending; order capture/refund retries go through the payment provider contract (ORD-R08, ORD-R12)
- Contract `shipping_quote` [http] shipping -> orders -> browser_client (SHP-R02, SHP-R03, SHP-R05, SHP-R07, SHP-R10)
  - idempotency: rate quotes are computed from package weight/destination and cached per cart; reservations convert to bookings on shipment (SHP-R03, SHP-R07)

---
Gate status: OK
