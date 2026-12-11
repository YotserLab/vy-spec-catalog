# Spec (generated; do not edit)

**Composable commerce backend where storefront customers build carts and operators manage regions, inventory and fulfillment through admin or API workflows.**  (size M)

**Users:** customer: Storefront visitor or authenticated customer who owns a cart and completes checkout; admin: Back-office operator who configures regions, inventory and shipping and manages fulfillments; fulfillment_operator: Operator or integration that marks packing, shipping, delivery and cancellation; api_client: External integration invoking workflows or module services through API tokens

**Scope:** cart line items, totals, taxes, payment validation and order completion; regions and country assignment that control currency and automatic tax behavior; inventory items, stock levels, availability and reservations per location; fulfillment sets, service zones, shipping options, provider-backed fulfillments and cancellation

**Out of scope:** product catalog modeling, pricing rules and promotions beyond their cart-total effects; order post-completion claims, exchanges, returns, edits and payment refunds; customer authentication, admin users, RBAC and API key issuance; payment provider implementation and external webhook processing; admin dashboard screens, storefront rendering and design behavior

## carts (CRT) - Cart composition, computed totals, checkout validation and idempotent conversion into an order.
- **Cart**: id, region_id, customer_id, sales_channel_id, email, currency_code, locale, shipping_address, billing_address, metadata, completed_at, subtotal, total, tax_total, discount_total, discount_subtotal, credit_line_total, shipping_subtotal, shipping_tax_total
- **LineItem**: id, cart_id, variant_id, product_id, quantity, unit_price, raw_unit_price, requires_shipping, is_discountable, is_giftcard, is_tax_inclusive, is_custom_price, metadata, adjustments, tax_lines
- **ShippingMethod**: id, cart_id, shipping_option_id, amount, raw_amount, is_tax_inclusive, data, tax_lines, adjustments
- **PaymentSession**: id, provider_id, status, amount, currency_code
- States Cart: open -> completed; completed is terminal for cart mutation
- States PaymentSession: pending -> authorized | captured
- `CRT-R01` Cart and item totals are computed values, not stored facts; retrieving a cart without totals does not persist or refresh them.
- `CRT-R02` Cart total is computed as subtotal plus tax total minus discount subtotal and credit-line total, using decimal arithmetic.
- `CRT-R03` Tax-inclusive item subtotal is unit price times quantity divided by one plus the sum of applicable tax rates divided by 100; tax total is the difference between gross subtotal and net subtotal.
- `CRT-R04` A line item merges with an existing line only when both items represent the same variant, have equal metadata, and either both are custom-priced at the same unit price or neither is custom-priced.
- `CRT-R05` A cart line item defaults to requiring shipping, while discountable, gift-card, tax-inclusive and custom-price flags default to false unless explicitly supplied.
- `CRT-R06` A completed cart cannot be mutated or completed again as a new checkout; completion returns the existing linked order instead of creating a duplicate.
- `CRT-R07` Cart completion requires at least one line item in the cart.
- `CRT-R08` Unless non-negative credit lines cover a total of zero or less, completion requires a payment collection containing at least one processable payment session in pending, requires_more, authorized, captured or pending_authorization status.
- `CRT-R09` Every processable payment session provider must be enabled for the cart region when the cart has a region; otherwise completion is rejected before order creation.
- `CRT-R10` If any cart item requires shipping, completion requires at least one selected shipping method, and every required product shipping profile must be satisfied by the selected shipping options.
- `CRT-R11` When a region uses automatic taxes, has at least one country, and the cart has taxable items or shipping methods, completion rejects a shipping address without a country code.
- `CRT-R12` Cart completion first creates a pending order and cart-order link, then marks the cart completed, reserves inventory, registers promotion usage, emits placement events and authorizes payment last to reduce compensation risk.
- `CRT-R13` Cart completion does not validate that the payment session amount equals the cart total; payment synchronization is a separate pre-completion concern.
- `CRT-R14` If checkout compensation runs, an already authorized payment is canceled and an already captured payment is refunded unless another order is concurrently being created from the same cart.

**Stories:**
- `CRT-UC01` [P1] Customer completes a valid cart and receives the order id (CRT-R06, CRT-R07, CRT-R08, CRT-R09, CRT-R10, CRT-R11, CRT-R12)
  - Given a cart with items, a processable payment session and valid shipping, when checkout completes, then a pending order is created and the cart is marked completed
  - Given the same cart id is submitted again after successful completion, when checkout completes, then the same order id is returned without creating a second order
- `CRT-UC02` [P1] Checkout rejects missing payment or shipping prerequisites (CRT-R07, CRT-R08, CRT-R09, CRT-R10)
  - Given a cart with no items, when checkout starts, then completion fails before order creation
  - Given an item requiring shipping and no selected shipping method, when checkout starts, then completion fails
  - Given a positive total and no processable payment session, when checkout starts, then completion fails
- `CRT-UC03` [P1] System computes totals for mixed items, taxes and discounts (CRT-R01, CRT-R02, CRT-R03)
  - Given a tax-exclusive item with tax lines, when totals are requested, then subtotal, tax total and total are returned as computed values
  - Given a tax-inclusive item, when totals are requested, then the tax portion is extracted by dividing gross amount by one plus the applicable rate
- `CRT-UC04` [P2] Customer adds the same variant twice with compatible data (CRT-R04, CRT-R05)
  - Given two non-custom-priced items with identical metadata, when the second is added, then quantity is increased on the existing line
  - Given different metadata, when the second item is added, then a separate line item is created
- `CRT-UC05` [P2] Automatic-tax checkout requires taxable destination country (CRT-R11)
  - Given automatic taxes and a shipping address without country, when completion is attempted for a taxable cart, then checkout is rejected
- `CRT-UC06` [P2] Payment compensation protects checkout after authorization failure downstream (CRT-R12, CRT-R14)
  - Given payment was authorized before a later step fails, when compensation runs, then the authorization is canceled or a capture is refunded as appropriate

## regions (REG) - Region currency, automatic-tax behavior and exclusive assignment of countries to commerce regions.
- **Region**: id, name, currency_code, automatic_taxes, metadata, created_at, updated_at, deleted_at
- **Country**: iso_2, iso_3, num_code, name, display_name, region_id
- States Region: active -> soft_deleted; restoring a region does not restore prior country assignments
- `REG-R01` Region names are trimmed, currency codes and country codes are normalized to lowercase before persistence.
- `REG-R02` A region defaults to automatic_taxes true unless explicitly configured otherwise.
- `REG-R03` A country is globally identified by its ISO 3166-1 alpha-2 code and can belong to at most one region at a time.
- `REG-R04` The pair region id plus country ISO code is unique among non-deleted rows, so the same country cannot be assigned twice to the same region.
- `REG-R05` Creating or updating regions with duplicate country codes in the same batch is rejected as invalid data.
- `REG-R06` Assigning an unknown country code or a country already assigned to another region is rejected before the region update is applied.
- `REG-R07` Updating a region's countries is a replacement operation - existing assignments for that region are first removed, then submitted countries are validated and assigned.
- `REG-R08` Soft-deleting a region unassigns all of its countries, and restoring the region does not automatically reassign those countries.
- `REG-R09` The platform seeds or updates the master country list at module startup; country records are static reference data rather than tenant-owned records.

**Stories:**
- `REG-UC01` [P1] Admin creates a region for a currency and assigns exclusive countries (REG-R01, REG-R02, REG-R03, REG-R05, REG-R06)
  - Given valid lowercase country codes, when the region is created, then each country points to that region
  - Given a country already assigned elsewhere, when creation is attempted, then validation rejects the assignment
- `REG-UC02` [P1] Admin replaces the countries of an existing region (REG-R03, REG-R05, REG-R06, REG-R07)
  - Given countries us and ca currently assigned, when only ca is submitted, then us becomes unassigned and ca remains assigned
  - Given duplicate country codes in the payload, when update is attempted, then the batch is rejected
- `REG-UC03` [P2] Admin deletes and later restores a region (REG-R08)
  - Given a region with assigned countries, when it is soft-deleted, then the countries become unassigned
  - Given the same region is restored, when countries are read, then they are still unassigned unless explicitly reassigned
- `REG-UC04` [P2] Region defaults affect cart tax behavior (REG-R02)
  - Given a region created without automatic_taxes, when it is persisted, then automatic tax calculation is enabled by default

## inventory (INV) - Inventory items, per-location stock levels, availability calculation and reservation-driven reserved quantities.
- **InventoryItem**: id, sku, origin_country, hs_code, mid_code, material, unit_of_measure, weight, length, height, width, requires_shipping, description, title, thumbnail, metadata, stocked_quantity, reserved_quantity
- **InventoryLevel**: id, inventory_item_id, location_id, stocked_quantity, reserved_quantity, incoming_quantity, available_quantity, metadata
- **ReservationItem**: id, inventory_item_id, line_item_id, location_id, quantity, allow_backorder, external_id, description, created_by, metadata
- States InventoryLevel: available -> reserved | depleted
- States ReservationItem: active -> deleted | restored
- `INV-R01` Inventory item SKU is unique across non-deleted inventory items when present.
- `INV-R02` An inventory level is unique per inventory item and stock location pair among non-deleted rows.
- `INV-R03` Inventory item aggregate stocked and reserved quantities are computed from location levels rather than independently editable fields.
- `INV-R04` Available quantity at a location is stocked quantity minus reserved quantity; incoming quantity is tracked separately and is not available stock.
- `INV-R05` Direct creation or update of inventory levels strips any reserved_quantity input because reserved quantity may only change through reservation lifecycle operations.
- `INV-R06` Creating a reservation requires an existing item/location inventory level; missing levels are rejected as not found.
- `INV-R07` Creating a reservation validates available quantity at that location unless the reservation explicitly allows backorder; insufficient availability is rejected.
- `INV-R08` Creating one or more reservations atomically increments reserved quantity on the affected levels by the sum of reservation quantities per item and location.
- `INV-R09` Updating a reservation quantity applies only the positive or negative delta to the location's reserved quantity; moving it between locations decrements the old location and increments the new one.
- `INV-R10` Deleting reservations decrements reserved quantity by each reservation quantity, while restoring them increments it again.
- `INV-R11` Stock adjustment is a signed delta applied to stocked_quantity for an existing item/location level and fails when that level does not exist.
- `INV-R12` Availability, stocked and reserved queries across an empty location list return zero, and inventory confirmation returns true only when available quantity is greater than or equal to requested quantity.

**Stories:**
- `INV-UC01` [P1] API client reserves stock for checkout at a stocked location (INV-R04, INV-R06, INV-R07, INV-R08)
  - Given stocked quantity 10 and reserved quantity 2, when a reservation for 5 is created, then reserved quantity becomes 7
  - Given available quantity 3 and no backorder, when a reservation for 5 is created, then it is rejected and stock is unchanged
- `INV-UC02` [P1] Admin adjusts physical stock after a cycle count (INV-R02, INV-R11)
  - Given an existing level with stocked quantity 8, when adjustment minus 3 is applied, then stocked quantity becomes 5
  - Given no level for the item and location, when adjustment is applied, then the operation fails as not found
- `INV-UC03` [P1] Operator moves a reservation to another fulfillment location (INV-R06, INV-R07, INV-R09)
  - Given enough availability at the destination, when location changes, then source reserved quantity decreases and destination reserved quantity increases
  - Given insufficient destination availability and no backorder, when location changes, then the update is rejected
- `INV-UC04` [P2] System protects reservation accounting on delete and restore (INV-R10)
  - Given a reservation of 4, when it is deleted, then reserved quantity decreases by 4
  - Given the same reservation is restored, when restore completes, then reserved quantity increases by 4
- `INV-UC05` [P2] Integration checks availability across locations (INV-R03, INV-R04, INV-R12)
  - Given no locations are supplied, when availability is requested, then zero is returned
  - Given aggregate availability equals requested quantity, when inventory is confirmed, then confirmation is true

## fulfillments (FUL) - Shipping topology, rule-filtered shipping options and provider-backed fulfillment creation, cancellation and deletion.
- **FulfillmentSet**: id, name, type, metadata
- **ServiceZone**: id, name, fulfillment_set_id, geo_zones
- **GeoZone**: id, type, country_code, province_code, city, postal_expression, service_zone_id, metadata
- **ShippingOption**: id, name, price_type, data, metadata, service_zone_id, shipping_profile_id, provider_id, type_id, rules
- **Fulfillment**: id, location_id, shipping_option_id, provider_id, packed_at, shipped_at, delivered_at, canceled_at, data, requires_shipping, items, labels, delivery_address, metadata, marked_shipped_by, created_by
- States Fulfillment: created -> packed -> shipped -> delivered; created or packed may become canceled, while shipped and delivered cannot be canceled
- `FUL-R01` Shipping topology is hierarchical - fulfillment sets contain service zones, service zones contain geo zones, and shipping options belong to a service zone.
- `FUL-R02` Geo zone granularity is country, province, city or postal expression; country code is mandatory for every geo zone.
- `FUL-R03` A shipping option with no rules is valid for every context; an option with rules is available only when its rule set matches the supplied address or context.
- `FUL-R04` Shipping options default to flat price type unless explicitly created as calculated.
- `FUL-R05` Provider price calculation accepts only calculated shipping options; submitting any non-calculated option rejects the whole validation batch.
- `FUL-R06` Fulfillment creation first persists the fulfillment, then invokes the provider, then stores provider-returned data and labels; if the provider call fails, the newly created fulfillment row is deleted and the error propagates.
- `FUL-R07` Return fulfillment creation follows the same provider-error compensation as outbound fulfillment creation and passes the related shipping option data to the provider.
- `FUL-R08` A fulfillment cannot be canceled after shipped_at or delivered_at is set.
- `FUL-R09` Canceling a fulfillment is idempotent - if canceled_at is already set, the provider cancellation is not invoked again and the existing canceled state is returned.
- `FUL-R10` A fulfillment cannot be deleted unless it has been canceled first.
- `FUL-R11` Deleting a fulfillment cascades its delivery address, items and labels.
- `FUL-R12` A shipping profile cannot be deleted or soft-deleted while shipping options still reference it.
- `FUL-R13` Nested updates of fulfillment sets, service zones and shipping-option rules replace omitted children by deleting them rather than merging only supplied children.
- `FUL-R14` Fulfillment provider rows are synchronized from configuration - newly configured providers are inserted, configured providers are enabled, and providers removed from configuration are disabled rather than deleted.

**Stories:**
- `FUL-UC01` [P1] Customer-facing integration lists shipping options valid for a destination context (FUL-R01, FUL-R02, FUL-R03)
  - Given an option without rules, when any valid context is evaluated, then the option remains available
  - Given a country rule that does not match the address, when options are listed, then the option is excluded
- `FUL-UC02` [P1] Operator creates a provider-backed fulfillment (FUL-R06)
  - Given the provider accepts creation, when fulfillment creation finishes, then provider data and labels are stored on the fulfillment
  - Given the provider rejects creation, when the workflow finishes, then no new fulfillment row remains and the caller receives the provider error
- `FUL-UC03` [P1] Operator cancels an unshipped fulfillment exactly once (FUL-R08, FUL-R09)
  - Given no shipped or delivered timestamp, when cancel is called, then provider cancellation is invoked and canceled_at is set
  - Given canceled_at is already set, when cancel is called again, then provider cancellation is not invoked again
- `FUL-UC04` [P2] Admin calculates a calculated shipping price (FUL-R04, FUL-R05)
  - Given a flat-rate option in the batch, when price calculation validation runs, then the batch is rejected
  - Given only calculated options supported by providers, when calculation runs, then provider prices are returned
- `FUL-UC05` [P2] Admin cleans up shipping configuration safely (FUL-R10, FUL-R11, FUL-R12, FUL-R13)
  - Given a shipping profile referenced by options, when deletion is attempted, then it is rejected
  - Given an active fulfillment, when deletion is attempted before cancellation, then it is rejected
  - Given a canceled fulfillment, when deletion succeeds, then its items, labels and delivery address are removed

## Non-functional
- `NF01` Monetary calculations use exact decimal arithmetic and currency decimal precision, not binary floating point.
- `NF02` Cart completion serializes concurrent executions with a lock keyed by cart id, using a 30 second acquisition timeout and a 2 minute lock TTL.
- `NF03` Persisted uniqueness is enforced in the database for inventory SKU, inventory item/location level and region country assignment.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 6f1009668857e595a5d476d2137e07dabe26d4ec on develop; coverage is partial.
- `A02` The monorepo is MIT licensed for the extracted modules, while separately marked enterprise materials are outside this extraction.
- `A03` Workflow orchestration, module links and provider calls are treated as business behavior; framework implementation details are abstracted.

## Constraints
- **team**: na: open-source project maintained by Medusa Inc. and community contributors
- **deadline**: na: library-style release cadence, no fixed delivery deadline
- **budget_monthly**: na: self-hosted backend; infrastructure spend is operator-defined
- **infra_allowed**: ['node.js', 'postgresql', 'redis for cache and job queues']
- **infra_forbidden**: []

## Technical plan
- **api**: Node.js/TypeScript Medusa server exposing module services and workflows
- **database**: PostgreSQL via MikroORM per module
- **cache_and_queue**: Redis with BullMQ workers and the Medusa cache module
- **modules**: Modular monolith packages (cart, inventory, fulfillment, region) linked through module links
- **admin**: Separate React admin dashboard app
- `D01` Cart completion is a single workflow that creates the order, reserves inventory and authorizes payment in a fixed order
  - because: NF02 serializes concurrent completions with a cart-keyed lock; ordering payment authorization last reduces compensation risk (CRT-R12, CRT-R14).
  - rejected: Independent per-module calls would allow partial checkouts without compensation.
  - accepted_loss: The workflow couples cart, order, inventory and payment steps in one orchestration path.
  - revisit_when: Checkout needs to support payment methods that must be authorized before order creation.
- `D02` Inventory quantities are derived from per-location levels; reserved_quantity only changes through reservation lifecycle operations
  - because: INV-R03 and INV-R05 forbid direct edits of reserved quantities and aggregate fields, keeping stock math consistent.
  - rejected: Editable aggregate counters drift from level rows under concurrency.
  - accepted_loss: Every availability read aggregates location levels.
  - revisit_when: Inventory volume demands precomputed aggregates with reconciliation jobs.
- `D03` Fulfillment and shipping providers are pluggable interfaces whose configuration rows are synchronized, not hard-coded
  - because: FUL-R05 and FUL-R14 require provider-backed price calculation and config-synced provider rows.
  - rejected: Hard-coding carrier integrations blocks operator customization.
  - accepted_loss: Provider behavior must be validated defensively at call time.
  - revisit_when: A provider contract stabilizes enough to be inlined.
- `D04` Regions are the currency and automatic-tax boundary; country assignment is a replacement operation guarded by uniqueness (REG-R03 to REG-R07)

## Data model
- **Cart**: id: uuid pk, region_id: uuid fk, customer_id: uuid fk nullable, sales_channel_id: uuid fk, email: string, currency_code: char(3), locale: string, shipping_address: json, billing_address: json, metadata: json, completed_at: timestamp nullable, subtotal: decimal, total: decimal, tax_total: decimal, discount_total: decimal, discount_subtotal: decimal, credit_line_total: decimal, shipping_subtotal: decimal, shipping_tax_total: decimal
  - region_id -> Region (many-to-one)
  - cart_id -> LineItem (one-to-many)
  - cart_id -> ShippingMethod (one-to-many)
- **LineItem**: id: uuid pk, cart_id: uuid fk, variant_id: uuid fk, product_id: uuid fk, quantity: decimal, unit_price: decimal, raw_unit_price: decimal, requires_shipping: boolean, is_discountable: boolean, is_giftcard: boolean, is_tax_inclusive: boolean, is_custom_price: boolean, metadata: json, adjustments: json, tax_lines: json
  - cart_id -> Cart (many-to-one)
  - line_item_id -> ReservationItem (one-to-many)
- **ShippingMethod**: id: uuid pk, cart_id: uuid fk, shipping_option_id: uuid fk, amount: decimal, raw_amount: decimal, is_tax_inclusive: boolean, data: json, tax_lines: json, adjustments: json
  - cart_id -> Cart (many-to-one)
  - shipping_option_id -> ShippingOption (many-to-one)
- **PaymentSession**: id: uuid pk, provider_id: string, status: enum, amount: decimal, currency_code: char(3)
- **FulfillmentSet**: id: uuid pk, name: string, type: string, metadata: json
  - fulfillment_set_id -> ServiceZone (one-to-many)
- **ServiceZone**: id: uuid pk, name: string, fulfillment_set_id: uuid fk, geo_zones: json
  - fulfillment_set_id -> FulfillmentSet (many-to-one)
  - service_zone_id -> GeoZone (one-to-many)
  - service_zone_id -> ShippingOption (one-to-many)
- **GeoZone**: id: uuid pk, type: enum country|province|city|postal_expression, country_code: string, province_code: string, city: string, postal_expression: string, service_zone_id: uuid fk, metadata: json
  - service_zone_id -> ServiceZone (many-to-one)
- **ShippingOption**: id: uuid pk, name: string, price_type: enum flat_rate|calculated, data: json, metadata: json, service_zone_id: uuid fk, shipping_profile_id: uuid fk, provider_id: string, type_id: string, rules: json
  - service_zone_id -> ServiceZone (many-to-one)
  - shipping_option_id -> ShippingMethod (one-to-many)
  - shipping_option_id -> Fulfillment (one-to-many)
- **Fulfillment**: id: uuid pk, location_id: uuid fk, shipping_option_id: uuid fk, provider_id: string, packed_at: timestamp nullable, shipped_at: timestamp nullable, delivered_at: timestamp nullable, canceled_at: timestamp nullable, data: json, requires_shipping: boolean, items: json, labels: json, delivery_address: json, metadata: json, marked_shipped_by: string, created_by: string
  - shipping_option_id -> ShippingOption (many-to-one)
- **InventoryItem**: id: uuid pk, sku: string unique, origin_country: string, hs_code: string, mid_code: string, material: string, unit_of_measure: string, weight: decimal, length: decimal, height: decimal, width: decimal, requires_shipping: boolean, description: text, title: string, thumbnail: string, metadata: json, stocked_quantity: int, reserved_quantity: int
  - inventory_item_id -> InventoryLevel (one-to-many)
  - inventory_item_id -> ReservationItem (one-to-many)
- **InventoryLevel**: id: uuid pk, inventory_item_id: uuid fk, location_id: uuid fk, stocked_quantity: int, reserved_quantity: int, incoming_quantity: int, available_quantity: int, metadata: json
  - inventory_item_id -> InventoryItem (many-to-one)
- **ReservationItem**: id: uuid pk, inventory_item_id: uuid fk, line_item_id: uuid fk, location_id: uuid fk, quantity: int, allow_backorder: boolean, external_id: string, description: string, created_by: string, metadata: json
  - inventory_item_id -> InventoryItem (many-to-one)
  - line_item_id -> LineItem (many-to-one)
- **Region**: id: uuid pk, name: string, currency_code: char(3), automatic_taxes: boolean, metadata: json, created_at: timestamp, updated_at: timestamp, deleted_at: timestamp nullable
  - region_id -> Country (one-to-many)
  - region_id -> Cart (one-to-many)
- **Country**: iso_2: char(2) pk, iso_3: char(3), num_code: int, name: string, display_name: string, region_id: uuid fk nullable
  - region_id -> Region (many-to-one)

## Contracts
- Contract `cart_completion` [http] carts -> regions -> inventory -> fulfillments (CRT-R06, CRT-R07, CRT-R08, CRT-R09, CRT-R10, CRT-R11, CRT-R12, CRT-R13)
  - idempotency: A completed cart returns the existing linked order instead of creating a duplicate; concurrent completions serialize on a cart-keyed lock
- Contract `inventory_reservation` [event] carts -> inventory (CRT-R12, INV-R06, INV-R07, INV-R08, INV-R09)
  - idempotency: Reservations are created atomically per item and location; updating applies only the quantity delta
  - on_failure: Checkout compensation cancels an authorized payment or refunds a captured one unless another order is being completed (CRT-R14)
- Contract `shipping_option_pricing` [http] shipping-provider -> fulfillments (FUL-R04, FUL-R05)
  - idempotency: Only calculated shipping options are priced; submitting non-calculated options rejects the whole validation batch
- Contract `fulfillment_provider_call` [http] fulfillments -> shipping-provider (FUL-R06, FUL-R07, FUL-R08, FUL-R09, FUL-R14)
  - idempotency: Provider rows are config-synced; canceling a fulfillment is idempotent and skipped once shipped or delivered

---
Gate status: OK
