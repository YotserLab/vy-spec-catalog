# Spec (generated; do not edit)

**Open-source Rails ecommerce platform where merchants run multi-store storefronts with configurable checkout flows, promotions, multi-location stock and payment refunds.**  (size M)

**Users:** merchant_admin: Store staff member who manages products, orders, stock, promotions, payments and returns; customer: Registered shopper who places and tracks their own orders and addresses; guest: Unauthenticated shopper who can check out without an account when guest checkout is enabled; api_integrator: External system driving checkout, order and payment flows through the REST API

**Scope:** order checkout state machine with configurable steps, line items, adjustments and recalculated totals; payments lifecycle, refunds, return authorizations, customer returns and reimbursements; promotion definitions, codes, conditions, calculators, lanes and usage limits; stock items, stock movements, inventory units, shipments, cartons and backorders; products, variants, prices, option types/values, taxonomies and taxons

**Out of scope:** payment gateway provider implementations and ActiveMerchant integration details; tax calculation providers, VAT zones and invoice generation; shipping carrier integrations and rate provider implementations; user authentication, sessions, roles administration and permission DSL internals; admin backend screens, storefront templates and API serialization formats; Solidus extensions (legacy promotions, wishlists, subscriptions) outside the core gem; email template content and notification delivery mechanics

## orders (ORD) - Order checkout state machine, line items, adjustments, totals recalculation, addresses and order lifecycle.
- **Order**: id, number, store_id, user_id, email, state, payment_state, shipment_state, currency, item_total, shipment_total, adjustment_total, total, payment_total, promo_total, included_tax_total, additional_tax_total, completed_at, guest_token, bill_address_id, ship_address_id
- **LineItem**: id, order_id, variant_id, quantity, price, currency, cost_price
- **Adjustment**: id, order_id, adjustable_type, adjustable_id, label, amount, source_type, source_id
- **Address**: id, user_id, firstname, lastname, address1, city, zipcode, country_id, phone
- States Order: cart -> address -> delivery -> payment -> confirm -> complete | complete -> canceled | complete -> awaiting_return -> returned | canceled -> resumed
- `ORD-R01` An order requires a store and a unique case-sensitive order number generated before validation on create.
- `ORD-R02` Checkout steps are configurable and always end with complete; the default sequence is cart, address, delivery, payment, confirm, complete.
- `ORD-R03` Order state transitions only move forward through configured checkout steps; backward or skipped steps are rejected.
- `ORD-R04` An order cannot leave the cart state without at least one line item.
- `ORD-R05` Order email is required once the order leaves cart or address states, and must be a valid email format when present.
- `ORD-R06` A line item requires a variant, a quantity greater than zero and a numeric price.
- `ORD-R07` Line item total equals price times quantity before tax and promotion adjustments; adjustment amounts may be negative.
- `ORD-R08` Order total equals item_total plus shipment_total plus adjustment_total; payment_total equals the sum of completed payments minus their refunds.
- `ORD-R09` Before completing, the order validates line item availability, promotion eligibility, non-deleted variants, inventory units and payments covering the total.
- `ORD-R10` A payment_failed transition moves the order from confirm back to payment state so the customer can retry payment.
- `ORD-R11` A completed order can only be canceled while its shipment_state is nil, ready, backorder or pending; shipped orders cannot be canceled.
- `ORD-R12` Canceling a completed order releases claimed promotion usage and voids eligible payments; resuming a canceled order reclaims promotion usage.
- `ORD-R13` When the order does not require payment, the payment step is skipped and checkout proceeds directly to confirm and complete.
- `ORD-R14` A customer can only see and modify orders linked to their user account or guest token; staff see all orders.
- `ORD-R15` Order payment_state is derived as failed, void, balance_due, credit_owed or paid from outstanding balance and payment validity.

**Stories:**
- `ORD-UC01` [P1] Customer checks out a cart through address, delivery, payment and confirm to complete (ORD-R02, ORD-R03, ORD-R04, ORD-R05, ORD-R09)
  - Given a cart with line items and a valid address, when the customer advances each checkout step, then the order reaches complete and completed_at is set
  - Given an empty cart, when the customer tries to advance past cart, then the transition is blocked by the line items guard
  - Given an order in confirm with insufficient payment, when completion is attempted, then ensure payments cover the total fails
- `ORD-UC02` [P1] Customer payment fails during confirm and returns to payment step (ORD-R10)
  - Given an order in confirm whose payment processing fails, when payment_failed fires, then the order state becomes payment
  - Given the order is already in complete, when payment_failed is attempted, then no transition occurs
- `ORD-UC03` [P1] Merchant cancels a completed order that has not shipped (ORD-R11, ORD-R12)
  - Given a completed order with shipment_state pending, when cancel is requested, then the order becomes canceled and promotion usage is released
  - Given a completed order already shipped, when cancel is requested, then the transition is rejected
- `ORD-UC04` [P2] Merchant resumes a canceled order after restocking (ORD-R12, ORD-R15)
  - Given a canceled order whose line item variants are still available, when resume runs, then the order returns to resumed and promotion usage is reclaimed
  - Given a canceled order with a deleted variant, when resume runs, then the resumed transition fails validation
- `ORD-UC05` [P2] Adding and removing line items recalculates order totals (ORD-R06, ORD-R07, ORD-R08)
  - Given an order with one line item, when a second line item is added, then item_total and total increase by the new line total
  - Given a line item removed, when totals recalculate, then order total decreases and inventory units are destroyed

## payments (PAY) - Payment lifecycle, refunds, return authorizations, customer returns, return items and reimbursements.
- **Payment**: id, order_id, payment_method_id, source_id, amount, state, response_code, avs_response, cvv_response_code, created_at, updated_at
- **Refund**: id, payment_id, amount, reason_id, created_by_id, created_at
- **Reimbursement**: id, order_id, customer_return_id, number, total, reimbursement_status
- **ReturnAuthorization**: id, order_id, stock_location_id, return_reason_id, number, memo, state
- **CustomerReturn**: id, order_id, number, stock_location_id, created_at
- **ReturnItem**: id, return_authorization_id, inventory_unit_id, customer_return_id, amount, acceptance_status, reception_status, exchange_variant_id
- States Payment: checkout -> pending -> completed | checkout -> processing -> completed | pending -> failed | processing -> failed | checkout -> invalid | pending -> void | processing -> void | completed -> void | checkout -> void
- States Reimbursement: pending -> reimbursed | pending -> errored | errored -> reimbursed
- States ReturnAuthorization: authorized -> canceled
- States ReturnItem: reception awaiting -> received | given_to_customer | lost_in_transit | shipped_wrong_item | short_shipped | in_transit | expired | cancelled | unexchanged; acceptance pending -> accepted | rejected | manual_intervention_required
- `PAY-R01` Payment states are checkout, pending, processing, completed, failed, invalid and void, with forward transitions driven by gateway events.
- `PAY-R02` Payments in failed, invalid or void states are excluded from the valid payments scope used for totals.
- `PAY-R03` A payment amount must be numeric and can never be less than the sum of its refunds.
- `PAY-R04` A refund requires a payment and a positive amount not exceeding the payment credit allowed, which is amount minus existing refunds.
- `PAY-R05` Refunds are only created for payments in refundable states, defaulting to completed and pending, with strictness configurable.
- `PAY-R06` Creating a non-credit checkout-state payment invalidates other checkout-state non-credit payments on the same order.
- `PAY-R07` A zero-amount checkout payment is set to the order total minus other valid payments when automatic balancing is enabled.
- `PAY-R08` Saving a completed, voided or on a completed order payment triggers order recalculation of totals and payment state.
- `PAY-R09` Order payment_state is failed when all payments are invalid and balance is nonzero, void when canceled with zero payment total, balance_due or credit_owed by outstanding balance, else paid.
- `PAY-R10` A return authorization requires an order, a stock location and shipped inventory units, and cannot include previously exchanged units.
- `PAY-R11` Return authorizations and customer returns get unique generated numbers at creation.
- `PAY-R12` A customer return requires all return items to belong to a single order and to reference returnable shipped inventory units.
- `PAY-R13` A return item in reception awaiting can transition to received or an exception status; receiving processes its inventory unit back to stock.
- `PAY-R14` Completing reception auto-attempts acceptance: eligible items become accepted, items needing review become manual_intervention_required, others rejected.
- `PAY-R15` A reimbursement pays out through refund and credit models; it becomes reimbursed only when unpaid amount is within tolerance, otherwise errored.

**Stories:**
- `PAY-UC01` [P1] Customer completes checkout payment and order becomes paid (PAY-R01, PAY-R06, PAY-R07, PAY-R09)
  - Given an order in payment step with total 100, when a checkout payment is created with zero amount, then it is balanced to the outstanding amount
  - Given the payment completes, when order recalculates, then payment_state becomes paid
- `PAY-UC02` [P1] Merchant refunds a completed payment partially (PAY-R03, PAY-R04, PAY-R05)
  - Given a completed payment of 100 with a 30 refund, when a second refund of 80 is attempted, then it is rejected because credit allowed is 70
  - Given a payment in failed state, when a refund is created and strict refundable states are required, then it is rejected
- `PAY-UC03` [P1] Merchant authorizes, receives and reimburses a customer return (PAY-R10, PAY-R13, PAY-R14, PAY-R15)
  - Given a shipped order, when a return authorization is created with shipped inventory units, then it gets a generated number and state authorized
  - Given a return item in reception awaiting, when it is received, then its reception_status becomes received and the inventory unit is processed
  - Given all return items decided, when a customer return is created, then a reimbursement is generated and performed
- `PAY-UC04` [P2] Payment fails during checkout and order returns to payment step (PAY-R01, PAY-R09)
  - Given a processing payment, when the gateway reports failure, then payment state becomes failed and order payment_state may become failed
  - Given all order payments are failed or void and balance is not zero, when payment_state recalculates, then it is failed
- `PAY-UC05` [P2] Merchant voids a payment before capture (PAY-R01, PAY-R08)
  - Given a pending payment, when void is requested, then state becomes void and order totals recalculate
  - Given a completed payment, when void is attempted, then the transition to void is allowed only per state machine rules

## promotions (PRM) - Promotion definitions, coupon codes, eligibility conditions, calculators, ordered lanes and usage limit claiming.
- **Promotion**: id, name, description, customer_label, path, code, promotion_category_id, lane, apply_automatically, usage_limit, per_code_usage_limit, starts_at, expires_at
- **PromotionCode**: id, promotion_id, value, promotion_code_batch_id
- **PromotionCodeBatch**: id, prefix, expires_at, number_of_codes
- **Condition**: id, promotion_id, type, preferred_match_policy
- **Calculator**: id, promotion_id, type, preferred_flat_percent, preferred_amount, preferred_currency, preferred_tier_order
- **Benefit**: id, promotion_id, type, calculator_id
- `PRM-R01` A promotion requires name and customer_label, description is at most 255 characters and usage_limit must be greater than zero when present.
- `PRM-R02` Promotion path must be unique case-sensitively and may be blank.
- `PRM-R03` A promotion is active only when starts_at is nil or past and expires_at is nil or future at evaluation time.
- `PRM-R04` apply_automatically cannot be enabled when the promotion has a path or promotion codes.
- `PRM-R05` A promotion code requires a unique value that is normalized before validation.
- `PRM-R06` A promotion code cannot belong to a promotion that applies automatically.
- `PRM-R07` Promotion lanes are ordered pre, default, post and adjustments are computed lane by lane so later lanes see earlier discounts.
- `PRM-R08` Conditions gate eligibility using match policies such as include, exclude, any and all over products, taxons, item totals, users and stores.
- `PRM-R09` Calculators compute discounts as percent, flat rate, flexi rate, percent with cap or tiered variants.
- `PRM-R10` Benefits apply the calculator to line items, line item quantity groups or shipments, or create discounted items.
- `PRM-R11` Usage limits count orders using the promotion and per-code usage limits count orders using each code, excluding specified orders.
- `PRM-R12` Promotion usage is claimed around order completion, released on cancel and reclaimed on resume.
- `PRM-R13` A promotion code falls back to the promotion usage limit when it has no per-code limit.
- `PRM-R14` The one_use_per_user condition restricts a promotion to a single use per user.
- `PRM-R15` A code batch generates a set of unique promotion codes sharing a prefix and optional expiry.

**Stories:**
- `PRM-UC01` [P1] Merchant creates an automatic percentage promotion on item total (PRM-R01, PRM-R03, PRM-R04, PRM-R09, PRM-R10)
  - Given an active automatic promotion with a percent calculator and item-total condition, when a qualifying order completes, then a negative line-item adjustment applies the discount
  - Given the promotion is expired, when the order is evaluated, then the promotion is not active and no adjustment is created
  - Given the promotion has a code defined, when apply_automatically is attempted, then validation rejects it
- `PRM-UC02` [P1] Customer applies a coupon code to their cart (PRM-R05, PRM-R06, PRM-R08)
  - Given a valid promotion code, when the customer applies it to a qualifying cart, then the promotion is added to the order and discounted on recalculation
  - Given a cart containing an excluded taxon, when the code is applied, then the eligibility check fails with has_excluded_taxon
  - Given an automatically applied promotion, when a code is created for it, then validation rejects the code
- `PRM-UC03` [P1] Promotion usage limit is enforced at checkout completion (PRM-R11, PRM-R12, PRM-R13)
  - Given a promotion with usage_limit 10 already used 10 times, when a new order tries to complete, then completion is blocked by usage limit reached
  - Given an order that claimed promotion usage, when it is canceled, then the usage count is released
  - Given a code without per-code limit, when counting code usage, then the promotion usage limit applies
- `PRM-UC04` [P2] Merchant generates a batch of coupon codes (PRM-R15)
  - Given a batch with prefix SUMMER and 100 codes, when generation runs, then 100 unique codes are created sharing the prefix
  - Given a generated code value already in use, when the batch generates, then the duplicate is avoided by uniqueness validation
- `PRM-UC05` [P2] Multiple promotions stack across lanes (PRM-R07, PRM-R08)
  - Given a pre-lane and a post-lane promotion, when both apply, then the post-lane condition sees totals after the pre-lane discount
  - Given two promotions in the same lane both qualifying, when the order recalculates, then both adjustments apply to the order

## inventory (INV) - Stock items and movements, inventory units lifecycle, shipments, cartons, backorders and stock locations.
- **StockLocation**: id, name, active, propagate_all_variants
- **StockItem**: id, stock_location_id, variant_id, count_on_hand, backorderable_default
- **StockMovement**: id, stock_item_id, quantity, originator_type, originator_id
- **InventoryUnit**: id, variant_id, line_item_id, shipment_id, carton_id, state, pending
- **Shipment**: id, order_id, stock_location_id, shipping_method_id, state, cost, tracking, shipped_at
- **Carton**: id, number, address_id, stock_location_id, shipping_method_id
- States InventoryUnit: on_hand -> shipped | backordered -> on_hand | on_hand -> canceled | backordered -> canceled | shipped -> canceled | shipped -> returned | on_hand -> returned
- States Shipment: pending -> ready -> shipped | pending -> canceled | ready -> canceled | canceled -> pending | canceled -> ready
- `INV-R01` A stock item's count_on_hand must be zero or positive unless its variant is backorderable, in which case it may go negative.
- `INV-R02` A stock item is unique per variant and stock location among non-deleted records.
- `INV-R03` Adjusting or setting count_on_hand runs under a row lock and processes backorders by the quantity delta received.
- `INV-R04` fill_status splits a requested quantity into on_hand up to available count and backordered remainder only when backorderable.
- `INV-R05` Creating a stock movement adjusts its stock item's count_on_hand by the movement quantity after create.
- `INV-R06` Each ordered quantity produces inventory units starting on_hand or backordered depending on available stock at shipment creation.
- `INV-R07` An inventory unit can only ship from on_hand state; backordered units fill to on_hand when stock arrives.
- `INV-R08` Inventory units are cancelable from on_hand, backordered and shipped states when not pending.
- `INV-R09` An inventory unit cannot be destroyed unless it is backordered or on_hand and its shipment is neither shipped nor canceled.
- `INV-R10` Shipment transitions are pending to ready to shipped, with ready able to return to pending, cancel allowed from pending or ready, and resume from canceled.
- `INV-R11` Shipping a shipment transitions its inventory units to shipped and finalizes pending units.
- `INV-R12` Order shipment_state is backorder when any unit is backordered, partial when shipments have multiple states, otherwise the shared shipment state or nil.
- `INV-R13` Backordered inventory units are fulfilled in order of order completed_at within the same stock location.
- `INV-R14` A carton requires an address, stock location, shipping method, inventory units and shipped_at timestamp.
- `INV-R15` Creating a variant auto-creates stock items for stock locations configured to propagate all variants.

**Stories:**
- `INV-UC01` [P1] Order checkout creates proposed shipments and inventory units (INV-R06, INV-R07, INV-R15)
  - Given a line item for a variant with stock 5, when delivery step creates shipments, then 5 inventory units are on_hand and remainder backordered only if backorderable
  - Given a stock location propagating all variants, when a new variant is created, then a stock item exists for that location
- `INV-UC02` [P1] Merchant receives stock and backorders are fulfilled (INV-R01, INV-R03, INV-R04, INV-R13)
  - Given a backorderable stock item at -3, when 10 units arrive via stock movement, then count becomes 7 and oldest backordered units fill first by completed_at
  - Given a non-backorderable item at 0, when fill_status requests 2, then both units are backordered zero and on_hand zero
- `INV-UC03` [P1] Merchant ships a ready shipment (INV-R10, INV-R11)
  - Given a shipment in ready state, when ship is invoked, then state becomes shipped and its inventory units transition to shipped
  - Given a shipment in pending, when ship is attempted directly, then the transition is rejected by the state machine
- `INV-UC04` [P2] Merchant cancels and resumes a shipment (INV-R10, INV-R08)
  - Given a pending shipment, when cancel runs, then it becomes canceled and its pre-shipment units become cancelable
  - Given a canceled shipment, when resume runs, then it returns to pending or ready depending on stock
- `INV-UC05` [P2] Order shipment_state summarizes fulfillment progress (INV-R12)
  - Given an order with one backordered unit, when shipment_state recalculates, then it reports backorder
  - Given shipments in two different states, when recalculated, then shipment_state reports partial

## catalog (CAT) - Products, variants, prices, option types and values, taxonomies, taxons, properties and classifications.
- **Product**: id, name, slug, description, meta_title, meta_description, meta_keywords, price, available_on, discontinue_on, deleted_at, stores
- **Variant**: id, product_id, is_master, sku, price, cost_price, track_inventory, weight, height, width, depth, position
- **Taxonomy**: id, name
- **Taxon**: id, taxonomy_id, parent_id, name, permalink, position
- **OptionType**: id, name, presentation, position
- **OptionValue**: id, option_type_id, name, presentation, position
- **Price**: id, variant_id, amount, currency
- **Classification**: id, product_id, taxon_id, position
- **Property**: id, name, presentation
- `CAT-R01` A product requires a name, a unique slug and, when required by configuration, a master price.
- `CAT-R02` Discarding a product soft-deletes the product and all its variants including the master.
- `CAT-R03` A product is available for purchase only when not deleted, available_on is in the past and it is not discontinued.
- `CAT-R04` Every product has exactly one master variant; sellable variants are non-master and ordered by position.
- `CAT-R05` A variant requires a product, non-negative price and cost_price, and a sku unique among non-deleted variants.
- `CAT-R06` The master variant inherits price from the product; variant prices are validated as non-negative decimals.
- `CAT-R07` A variant is considered in stock when it does not track inventory or any stock item has count_on_hand greater than zero.
- `CAT-R08` A taxonomy requires a name and can have only one root taxon.
- `CAT-R09` A taxon name must be unique under the same parent and its permalink derives from name and parent permalink, cascading to children on change.
- `CAT-R10` Classifications order products within a taxon by position and removing a taxon removes its classifications.
- `CAT-R11` Option types and values define variant axes; a product can auto-build variants from an option values hash on creation.
- `CAT-R12` Prices are stored per variant per currency and listed ordered by variant position then currency.
- `CAT-R13` Product property rules restrict which property values are valid for each variant combination.
- `CAT-R14` Taxons form a nested tree where reordering updates positions consistently.

**Stories:**
- `CAT-UC01` [P1] Merchant creates a product with option-based variants (CAT-R01, CAT-R04, CAT-R05, CAT-R11)
  - Given a product with option values hash for size and color, when created, then master plus variant combinations are built automatically
  - Given a duplicate slug, when product is saved, then uniqueness validation fails
- `CAT-UC02` [P1] Customer browses available products in a taxonomy (CAT-R03, CAT-R07, CAT-R10)
  - Given a product available_on yesterday not discontinued, when listed, then it appears as available
  - Given a product discontinued or deleted, when evaluated, then it is not available for purchase
  - Given a taxon with classified products, when products are listed, then they follow classification position order
- `CAT-UC03` [P2] Merchant manages taxonomy tree and taxon permalinks (CAT-R08, CAT-R09, CAT-R14)
  - Given a taxon renamed under a parent, when saved, then its permalink and all children permalinks update
  - Given a second root taxon in the same taxonomy, when saved, then validation rejects it
- `CAT-UC04` [P2] Merchant sets variant prices and stock tracking (CAT-R05, CAT-R06, CAT-R12, CAT-R07)
  - Given a variant with negative price, when saved, then numericality validation fails
  - Given a variant not tracking inventory, when stock is checked, then it is always considered in stock
  - Given prices in two currencies, when listed, then they order by variant position then currency
- `CAT-UC05` [P3] Merchant deletes a product (CAT-R02, CAT-R03)
  - Given a product with variants, when discarded, then product and all variants including master are soft-deleted
  - Given a discarded product, when availability is checked, then it is unavailable

## Non-functional
- `NF01` Monetary amounts are stored as decimal values and order totals are recomputed by a single updater that runs promotion adjustments before tax adjustments.
- `NF02` Stock mutations use row locks so concurrent count adjustments and backorder processing stay consistent.
- `NF03` Order and customer-return numbers are generated uniquely at creation time with retry on collision.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream solidusio/solidus at commit 104e83476e6cf968d0f381bf2d998e0e44e52e93 on the main branch, covering the core, promotions and admin/backend shared models.
- `A02` Checkout steps are host-configurable; the spec assumes the canonical sequence cart, address, delivery, payment, confirm, complete observed in core defaults and tests.
- `A03` The extracted promotion behavior is the solidus_promotions engine in the promotions gem; the legacy_promotions extension is out of scope.

## Constraints
- **team**: na: upstream is maintained by the Solidus core team with community contributors; no fixed delivery team
- **deadline**: na: continuously released open-source platform with no fixed delivery deadline
- **budget_monthly**: na: self-hosted Rails app; no dedicated infrastructure budget upstream
- **infra_allowed**: ['Ruby on Rails host (Puma/Passenger)', 'PostgreSQL or MySQL database', 'Redis or other Rails cache/session store (optional)', 'background job runner (ActiveJob/Sidekiq-compatible)']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'microservices']

## Technical plan
- **backend**: Ruby on Rails monolith (solidus_core gem) with ActiveRecord models, state machines for order/payment/shipment and Solidus engine extensions
- **storefront**: Rails storefront and admin/backend engines plus JSON REST API (solidus_api)
- **storage**: relational database (PostgreSQL/MySQL) via ActiveRecord; multi-store scoping on Store records
- **extensions**: gems per concern: solidus_promotions, solidus_backend, solidus_api, solidus_frontend
- `D01` Composable Rails engines (core, promotions, backend, api, storefront) instead of one flat app
  - because: Merchants and host apps can swap engines; upstream ships them as separate gems (solidus.gemspec, core/, promotions/, api/, backend/)
  - rejected: Single monolithic application
  - accepted_loss: Cross-engine coupling via Spree/ Solidus core APIs; upgrade coordination between gems
  - revisit_when: Extension API stability becomes a release bottleneck
- `D02` Checkout as a configurable forward-only state machine ending in complete
  - because: ORD-R02/R03: hosts reorder steps but transitions only move forward; payment_failed loops back to payment (ORD-R10)
  - rejected: Free-form order status field
  - accepted_loss: Custom flows must fit the step/wizard model; skipped states need explicit rules (ORD-R13)
  - revisit_when: A merchant needs non-linear checkout graphs
- `D03` Promotions as rules engine: conditions gate, calculators price, benefits apply, lanes order lanes
  - because: PRM-R07..R10: lane-ordered adjustments let later lanes see earlier discounts; usage limits claimed around completion (PRM-R11/R12)
  - rejected: Hard-coded discount codes
  - accepted_loss: Complex eligibility needs many condition/calculator/benefit rows; debugging requires tracing adjustments
  - revisit_when: Promotion combinatorial complexity hurts order recalculation performance
- `D04` Inventory tracked per stock location via count_on_hand plus per-unit InventoryUnit states
  - because: INV-R03 row locks keep counts consistent; INV-R06 units split on_hand/backordered at shipment creation
  - rejected: Single global stock counter
  - accepted_loss: Backorder fulfillment ordering rules (INV-R13) and multi-location bookkeeping complexity
  - revisit_when: Warehouse-scale inventory needs dedicated OMS

## Data model
- **Product**: id, name, slug, description, meta_title, meta_description, meta_keywords, price, available_on, discontinue_on, deleted_at, stores
  - product_id -> Variant (one-to-many)
  - product_id -> Classification (one-to-many)
- **Variant**: id, product_id, is_master, sku, price, cost_price, track_inventory, weight, height, width, depth, position
  - product_id -> Product (many-to-one)
  - variant_id -> Price (one-to-many)
  - variant_id -> StockItem (one-to-many)
  - variant_id -> InventoryUnit (one-to-many)
  - variant_id -> LineItem (one-to-many)
- **Taxonomy**: id, name
  - taxonomy_id -> Taxon (one-to-many)
- **Taxon**: id, taxonomy_id, parent_id, name, permalink, position
  - taxonomy_id -> Taxonomy (many-to-one)
  - parent_id -> Taxon (many-to-one)
  - taxon_id -> Classification (one-to-many)
- **OptionType**: id, name, presentation, position
  - option_type_id -> OptionValue (one-to-many)
- **OptionValue**: id, option_type_id, name, presentation, position
  - option_type_id -> OptionType (many-to-one)
- **Price**: id, variant_id, amount, currency
  - variant_id -> Variant (many-to-one)
- **Classification**: id, product_id, taxon_id, position
  - product_id -> Product (many-to-one)
  - taxon_id -> Taxon (many-to-one)
- **Property**: id, name, presentation
- **StockLocation**: id, name, active, propagate_all_variants
  - stock_location_id -> StockItem (one-to-many)
  - stock_location_id -> Shipment (one-to-many)
  - stock_location_id -> Carton (one-to-many)
- **StockItem**: id, stock_location_id, variant_id, count_on_hand, backorderable_default
  - stock_location_id -> StockLocation (many-to-one)
  - variant_id -> Variant (many-to-one)
  - stock_item_id -> StockMovement (one-to-many)
- **StockMovement**: id, stock_item_id, quantity, originator_type, originator_id
  - stock_item_id -> StockItem (many-to-one)
- **InventoryUnit**: id, variant_id, line_item_id, shipment_id, carton_id, state, pending
  - variant_id -> Variant (many-to-one)
  - line_item_id -> LineItem (many-to-one)
  - shipment_id -> Shipment (many-to-one)
  - carton_id -> Carton (many-to-one)
  - inventory_unit_id -> ReturnItem (one-to-many)
- **Shipment**: id, order_id, stock_location_id, shipping_method_id, state, cost, tracking, shipped_at
  - order_id -> Order (many-to-one)
  - stock_location_id -> StockLocation (many-to-one)
  - shipment_id -> InventoryUnit (one-to-many)
- **Carton**: id, number, address_id, stock_location_id, shipping_method_id
  - stock_location_id -> StockLocation (many-to-one)
  - carton_id -> InventoryUnit (one-to-many)
- **Order**: id, number, store_id, user_id, email, state, payment_state, shipment_state, currency, item_total, shipment_total, adjustment_total, total, payment_total, promo_total, included_tax_total, additional_tax_total, completed_at, guest_token, bill_address_id, ship_address_id
  - bill_address_id -> Address (many-to-one)
  - order_id -> LineItem (one-to-many)
  - order_id -> Adjustment (one-to-many)
  - order_id -> Payment (one-to-many)
  - order_id -> Shipment (one-to-many)
  - order_id -> ReturnAuthorization (one-to-many)
  - order_id -> CustomerReturn (one-to-many)
  - order_id -> Reimbursement (one-to-many)
- **LineItem**: id, order_id, variant_id, quantity, price, currency, cost_price
  - order_id -> Order (many-to-one)
  - variant_id -> Variant (many-to-one)
  - line_item_id -> InventoryUnit (one-to-many)
- **Adjustment**: id, order_id, adjustable_type, adjustable_id, label, amount, source_type, source_id
  - order_id -> Order (many-to-one)
- **Address**: id, user_id, firstname, lastname, address1, city, zipcode, country_id, phone
  - bill_address_id -> Order (one-to-many)
- **Payment**: id, order_id, payment_method_id, source_id, amount, state, response_code, avs_response, cvv_response_code, created_at, updated_at
  - order_id -> Order (many-to-one)
  - payment_id -> Refund (one-to-many)
- **Refund**: id, payment_id, amount, reason_id, created_by_id, created_at
  - payment_id -> Payment (many-to-one)
- **ReturnAuthorization**: id, order_id, stock_location_id, return_reason_id, number, memo, state
  - order_id -> Order (many-to-one)
  - return_authorization_id -> ReturnItem (one-to-many)
- **CustomerReturn**: id, order_id, number, stock_location_id, created_at
  - order_id -> Order (many-to-one)
  - customer_return_id -> ReturnItem (one-to-many)
  - customer_return_id -> Reimbursement (one-to-many)
- **ReturnItem**: id, return_authorization_id, inventory_unit_id, customer_return_id, amount, acceptance_status, reception_status, exchange_variant_id
  - return_authorization_id -> ReturnAuthorization (many-to-one)
  - customer_return_id -> CustomerReturn (many-to-one)
  - inventory_unit_id -> InventoryUnit (many-to-one)
- **Reimbursement**: id, order_id, customer_return_id, number, total, reimbursement_status
  - order_id -> Order (many-to-one)
  - customer_return_id -> CustomerReturn (many-to-one)
- **Promotion**: id, name, description, customer_label, path, code, promotion_category_id, lane, apply_automatically, usage_limit, per_code_usage_limit, starts_at, expires_at
  - promotion_id -> PromotionCode (one-to-many)
  - promotion_id -> Condition (one-to-many)
  - promotion_id -> Calculator (one-to-many)
  - promotion_id -> Benefit (one-to-many)
- **PromotionCode**: id, promotion_id, value, promotion_code_batch_id
  - promotion_id -> Promotion (many-to-one)
  - promotion_code_batch_id -> PromotionCodeBatch (many-to-one)
- **PromotionCodeBatch**: id, prefix, expires_at, number_of_codes
  - promotion_code_batch_id -> PromotionCode (one-to-many)
- **Condition**: id, promotion_id, type, preferred_match_policy
  - promotion_id -> Promotion (many-to-one)
- **Calculator**: id, promotion_id, type, preferred_flat_percent, preferred_amount, preferred_currency, preferred_tier_order
  - promotion_id -> Promotion (many-to-one)
  - calculator_id -> Benefit (one-to-many)
- **Benefit**: id, promotion_id, type, calculator_id
  - promotion_id -> Promotion (many-to-one)
  - calculator_id -> Calculator (many-to-one)

## Contracts
- Contract `checkout_flow` [screen] orders -> payments -> promotions -> inventory -> catalog -> customer (ORD-R02, ORD-R04, ORD-R09, ORD-R10, ORD-R13)
  - idempotency: Forward-only state machine (ORD-R02/R03); completion validates items, promotions, inventory and payments (ORD-R09)
- Contract `payment_gateway` [http] payments -> payment gateway -> orders (PAY-R01, PAY-R02, PAY-R06, PAY-R08, PAY-R09)
  - idempotency: Gateway events drive payment state transitions; invalid/void/failed payments excluded from totals (PAY-R01, PAY-R02)
  - on_failure: Failed gateway callbacks leave payment in pending/failed; order payment_state recomputes as balance_due (PAY-R08, PAY-R09)
- Contract `order_recalculation` [job] orders -> payments -> promotions (ORD-R07, ORD-R08, ORD-R15, PRM-R07)
  - idempotency: Single totals updater recomputes item/shipment/adjustment/payment totals; promotions before tax (NF01, ORD-R08)
  - on_failure: Recalculation runs inside the order save transaction; failure rolls back the triggering change
- Contract `promotion_usage` [job] promotions -> orders (PRM-R11, PRM-R12, PRM-R13, ORD-R12)
  - idempotency: Usage claimed around order completion, released on cancel, reclaimed on resume (PRM-R12); per-code limits fall back to promotion limit (PRM-R13)
  - on_failure: Claim/release happen in the same transaction as the order state change; failures roll back completion or cancel
- Contract `stock_mutation` [job] inventory -> orders -> catalog (INV-R03, INV-R04, INV-R05, INV-R06, INV-R13)
  - idempotency: count_on_hand changes run under row lock and process backorders by delta (INV-R03); stock movements adjust counts after create (INV-R05)
  - on_failure: Locked adjustment failure aborts the movement; inventory units stay unfilled until stock arrives (INV-R07)
- Contract `rest_api` [http] orders -> api_integrator -> payments -> promotions -> inventory -> catalog (ORD-R14, CAT-R03, PAY-R04)
  - idempotency: REST endpoints expose checkout, order and payment flows; guest access gated by guest_token (ORD-R14)

---
Gate status: OK
