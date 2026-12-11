# Spec (generated; do not edit)

**PHP e-commerce platform (Magento 1 lineage maintained as OpenMage LTS) with EAV catalog, layered pricing, stock management, quote checkout, sales orders and cart price rules.**  (size L)

**Users:** admin: Backoffice user authenticated into the admin panel whose access is limited by role and resource ACL; customer: Registered storefront shopper with a customer group, addresses and order history; guest: Anonymous shopper who checks out without an account using guest quote data; api_user: External integration authenticated with API keys authorized through assigned roles; storefront: Storefront visitor browsing catalog, categories and search without purchase intent

**Scope:** EAV product catalog with product types, categories, websites and stores, attributes and visibility; layered pricing with base, special, tier, group prices, catalog rules, tax and price index tables; per-product stock items with backorders, sale bounds, increments and stock status indexing; session quote with items, addresses, payment and shipping methods, coupons and atomic order conversion; sales orders with state machine, customizable statuses, invoices, shipments, credit memos and stock effects; shopping cart price rules with coupon types, serialized conditions/actions and usage limits; event-driven indexer framework rebuilding flat index tables per process mode; administration ACL with hierarchical roles, resource trees and API user authorization

**Out of scope:** CMS pages/blocks, widgets, RSS, reviews, wishlist and other peripheral modules; payment gateway implementations beyond method assignment on orders; shipping carrier integrations and rate calculation internals; import/export profiles, dataflow and admin UI grids beyond catalog behavior; OAuth provider internals and SOAP/XML-RPC API transport details; theme/layout XML and JavaScript frontend

## catalog (CAT) - EAV product catalog with product types, categories, websites and stores, attributes, visibility and composite product structures.
- **Product**: entity_id, type_id, attribute_set_id, sku, name, status, visibility, price, website_ids, category_ids, stock_item
- **Category**: entity_id, name, path, level, is_active, include_in_menu, parent_id
- **ProductAttribute**: attribute_id, attribute_code, backend_type, frontend_input, is_global
- `CAT-R01` Product types are simple, configurable, grouped, bundle, virtual or downloadable.
- `CAT-R02` Products are EAV entities whose attributes are typed values scoped per website and store view.
- `CAT-R03` Products are assigned to websites and stores, and visibility controls catalog, search, both or not-visible per store.
- `CAT-R04` Categories form a nested tree per store with is_active and include_in_menu flags.
- `CAT-R05` Configurable products reference simple child products through super links while the child carries price and stock.
- `CAT-R06` Grouped products reference multiple simple products and bundle products compose items with selection rules.
- `CAT-R07` Virtual and downloadable products skip shipping requirements at checkout.
- `CAT-R08` SKU is the unique product identifier within an attribute set and required attributes are enforced on save.
- `CAT-R09` Product status enabled or disabled controls storefront availability independently of stock.
- `CAT-R10` Custom options and required options allow variants without dedicated child SKUs.
- `CAT-R11` Media gallery attributes store images per store scope.
- `CAT-R12` Catalog data is importable and exportable in batches scoped per website and store.

**Stories:**
- `CAT-UC01` [P1] Admin creates a simple product with price and category assignment (CAT-R02, CAT-R03, CAT-R08, CAT-R09)
  - Given a product attribute set, when a simple product is saved with sku, name, price and categories, then it appears in assigned websites
  - Given a missing required attribute, when the product is saved, then validation rejects it
- `CAT-UC02` [P1] Admin builds a configurable product from simple children (CAT-R05, CAT-R07)
  - Given simple children with distinct attribute values, when linked as configurable children, then the parent product offers them as selectable variants
- `CAT-UC03` [P2] Admin organizes categories in the store tree (CAT-R04)
  - Given an inactive category, when the storefront renders navigation, then the category is hidden

## pricing (PRC) - Layered pricing with base, special, tier and group prices plus catalog rules and tax, materialized into price index tables.
- **TierPrice**: entity_id, product_id, customer_group_id, website_id, qty, price
- **CatalogRule**: rule_id, name, is_active, from_date, to_date, simple_action, discount_amount, stop_rules_processing
- **ProductPriceIndex**: entity_id, customer_group_id, website_id, price, final_price
- `PRC-R01` Final price combines base price, catalog rule discounts, special price, tier price and tax per customer group and website.
- `PRC-R02` Special price applies only between its from and to dates.
- `PRC-R03` Tier price applies when purchased quantity reaches the tier threshold, scoped per customer group and website.
- `PRC-R04` Catalog rules apply product-level discounts through serialized conditions and actions evaluated into price index tables.
- `PRC-R05` Catalog rule actions set price to a percentage of base, subtract a fixed amount or set a percentage of price.
- `PRC-R06` Stop rules processing prevents lower-priority rules from affecting the same products.
- `PRC-R07` Group prices extend the base price per customer group and website.
- `PRC-R08` Tax classes link products and customer groups to tax rates which apply per shipping origin and destination.
- `PRC-R09` The minimal price index computes the cheapest sellable price for composite products.
- `PRC-R10` Price index tables are rebuilt by indexers whenever products, attributes, rules or customer groups change.
- `PRC-R11` Displayed prices include or exclude tax according to display settings and the customer group tax class.

**Stories:**
- `PRC-UC01` [P1] Shopper sees tier price when buying in bulk (PRC-R03, PRC-R10)
  - Given a tier price of 10 for quantity 10, when a cart requests 10 units, then the unit price drops to the tier price after totals collection
- `PRC-UC02` [P1] Admin runs a catalog-wide percentage discount (PRC-R04, PRC-R05, PRC-R06)
  - Given an active catalog rule with percent-of-price action, when products match its conditions, then the price index reflects reduced final prices until the rule ends
- `PRC-UC03` [P2] Admin sets special price for a limited campaign (PRC-R02)
  - Given a special price with date window, when the current date is outside it, then the base price is used

## inventory (INV) - Per-product stock items with quantity, backorder policy, sale quantity bounds, increments and stock status indexing.
- **StockItem**: item_id, product_id, stock_id, qty, min_qty, min_sale_qty, max_sale_qty, qty_increments, is_in_stock, manage_stock, backorders, notify_stock_qty, use_config_manage_stock, use_config_backorders
- **Stock**: stock_id, stock_name, website_id
- **StockStatusIndex**: product_id, website_id, stock_id, qty, stock_status
- `INV-R01` Each product has a stock item per stock holding qty, min qty, sale bounds and backorder policy.
- `INV-R02` Quantity checks are bypassed when manage stock is disabled or the store context is admin.
- `INV-R03` A sale is rejected when qty minus min qty minus requested quantity is negative unless backorders allow it.
- `INV-R04` Backorders are none, yes with customer notification or yes without notification.
- `INV-R05` Min qty reduces the sellable quantity used by the availability check.
- `INV-R06` Min sale qty and max sale qty bound the purchasable quantity per item.
- `INV-R07` Qty increments force purchases in fixed steps and report a qty_increments error to the quote.
- `INV-R08` Notify stock qty defines the threshold for low-stock notifications.
- `INV-R09` Stock status indexing materializes in-stock and out-of-stock per product, stock and website.
- `INV-R10` The can subtract option controls whether stock decrements at order placement or later in fulfillment.
- `INV-R11` The can back in stock option controls whether canceled order quantities return to stock.
- `INV-R12` Child products of composite types manage stock individually while the parent aggregates availability.

**Stories:**
- `INV-UC01` [P1] Shopper cannot order more than available stock (INV-R02, INV-R03, INV-R04)
  - Given stock qty 5 and min qty 0, when a quote requests 6, then checkQty fails unless backorders are enabled
  - Given backorders yes, when the same request is checked, then the sale is allowed and flagged for notification
- `INV-UC02` [P1] Admin sells in fixed increments (INV-R07)
  - Given qty increments 6, when a quote requests quantity 4, then checkQtyIncrements reports an error with suggested quantity
- `INV-UC03` [P2] Canceled order restores stock (INV-R11)
  - Given can back in stock enabled, when an order is canceled, then previously decremented quantities return to stock

## cart (CRT) - Session quote with items, addresses, payment and shipping methods, coupon application and atomic order conversion.
- **Quote**: entity_id, reserved_order_id, store_id, website_id, customer_id, customer_group_id, currency, coupon_code, is_active, is_virtual, totals_collected_flag, items_count, items_qty, grand_total, base_grand_total
- **QuoteItem**: item_id, quote_id, product_id, sku, qty, price, row_total, parent_item_id, options
- **QuoteAddress**: address_id, quote_id, address_type, firstname, lastname, street, city, country_id, totals
- States Quote: active -> converted | abandoned
- `CRT-R01` A quote belongs to a session and optionally a customer, and reserves an order id for the eventual order.
- `CRT-R02` Quote items reference products with quantity, price, row totals and parent-child structure for composites.
- `CRT-R03` collectTotals aggregates per-address totals into quote totals and is skipped while totals_collected_flag is set.
- `CRT-R04` A quote has billing and shipping addresses; virtual quotes skip shipping.
- `CRT-R05` Payment and shipping methods must be assigned on the quote before order creation.
- `CRT-R06` A coupon code applied to the quote is validated against sales rule eligibility.
- `CRT-R07` Quantity changes re-run stock checks and mark totals for recollection.
- `CRT-R08` Guest checkout is allowed: a quote without customer id converts using guest email and address data.
- `CRT-R09` Quote stores store, website, currency and customer group to fix pricing and tax context.
- `CRT-R10` Order creation from a quote copies addresses, items, totals and payment data atomically.
- `CRT-R11` Quote item options capture custom option selections for configurable and bundle products.
- `CRT-R12` Each address collects its own shipping, tax and discount totals during collectTotals.
- `CRT-R13` Grand total sanity is checked when totals are collected.

**Stories:**
- `CRT-UC01` [P1] Shopper adds products and reaches order review (CRT-R02, CRT-R03, CRT-R12)
  - Given a quote with items, when collectTotals runs, then subtotal, discount, shipping, tax and grand total are aggregated per address
  - Given totals already collected, when collectTotals is called again, then it returns early until the flag is cleared
- `CRT-UC02` [P1] Guest shopper checks out without an account (CRT-R08, CRT-R10)
  - Given a quote with no customer, when payment and shipping are set, then submitOrder creates an order with guest details
- `CRT-UC03` [P2] Shopper applies a coupon code (CRT-R06)
  - Given a valid coupon, when applied to the quote, then the sales rule discount is reflected after totals recollection

## orders (ORD) - Sales orders with state machine, customizable statuses, invoices, shipments, credit memos and stock effects.
- **Order**: entity_id, increment_id, state, status, store_id, customer_id, grand_total, total_paid, total_refunded, is_virtual, can_ship_flag
- **OrderItem**: item_id, order_id, product_id, qty_ordered, qty_invoiced, qty_shipped, qty_refunded, qty_canceled
- **Invoice**: entity_id, increment_id, order_id, state, grand_total
- **Shipment**: entity_id, increment_id, order_id, state
- **Creditmemo**: entity_id, increment_id, order_id, state, grand_total
- **OrderStatusHistory**: entity_id, parent_id, status, comment, is_customer_notified
- States Order: new -> pending_payment | processing | payment_review | holded -> complete -> closed | canceled
- States Invoice: open -> paid | canceled
- States Creditmemo: open -> refunded | canceled
- `ORD-R01` Order states are new, pending_payment, processing, complete, closed, canceled, holded or payment_review.
- `ORD-R02` Order statuses are customizable labels mapped to states, with a default status per state.
- `ORD-R03` Invoicing requires the order not canceled, complete, closed, held or in payment review, the invoice action flag and items with uninvoiced quantity not locked.
- `ORD-R04` Shipping requires a non-virtual order, not canceled, items with unshipped quantity and the ship action flag.
- `ORD-R05` Cancellation requires not fully invoiced, not canceled/complete/closed, not held or payment review, and a voidable payment when applicable.
- `ORD-R06` Credit memo requires paid amount exceeding refunded amount within a small tolerance and the order not canceled or closed.
- `ORD-R07` Hold moves an order to holded and unhold returns it; held orders block invoice, ship and cancel actions.
- `ORD-R08` Registering an invoice decrements uninvoiced quantities and moves the order to processing.
- `ORD-R09` Registering a shipment decrements unshipped quantities; full shipment moves the order to complete.
- `ORD-R10` Credit memos refund amounts and restore stock when the can back in stock option is enabled.
- `ORD-R11` Every status change appends an order status history record with comment, user and customer notification flag.
- `ORD-R12` Order increment ids are sequential per store generated from a sequence table.
- `ORD-R13` Invoices, shipments and credit memos carry their own increment ids and independent states.
- `ORD-R14` A forced can creditmemo flag allows refunds even when paid and refunded totals match.
- `ORD-R15` Canceling an order restores stock for canceled quantities and attempts payment void when supported.

**Stories:**
- `ORD-UC01` [P1] Admin invoices a processing order (ORD-R03, ORD-R08, ORD-R13)
  - Given an order with uninvoiced items, when an invoice is registered, then item qty_invoiced increases and the order moves to processing
  - Given a fully invoiced order, when invoice is requested, then canInvoice returns false
- `ORD-UC02` [P1] Admin ships goods and completes the order (ORD-R04, ORD-R09)
  - Given an order with shippable items, when all quantities ship, then the order state becomes complete
  - Given a virtual order, when ship is requested, then canShip returns false
- `ORD-UC03` [P1] Admin refunds part of an order (ORD-R06, ORD-R10, ORD-R15)
  - Given a paid order, when a credit memo is registered, then refunded totals increase and stock is restored per configuration
  - Given an order where paid equals refunded, when credit memo is requested, then canCreditmemo returns false
- `ORD-UC04` [P2] Admin holds and unholds an order (ORD-R07)
  - Given a processing order, when held, then invoice, ship and cancel are blocked until unhold

## promotions (PRM) - Shopping cart price rules with coupon types, serialized conditions and actions, usage limits and per-store labels.
- **SalesRule**: rule_id, name, description, is_active, from_date, to_date, website_ids, customer_group_ids, coupon_type, coupon_code, uses_per_coupon, uses_per_customer, times_used, simple_action, discount_amount, discount_step, simple_free_shipping, stop_rules_processing, sort_order, conditions_serialized, actions_serialized
- **Coupon**: id, rule_id, code, times_used, usage_limit
- `PRM-R01` A sales rule is active within from and to dates and scoped to websites and customer groups.
- `PRM-R02` Coupon types are no coupon, specific coupon or auto coupon generated when conditions match.
- `PRM-R03` Specific coupon codes are unique, uses per coupon cap total redemptions and uses per customer cap redemptions per customer.
- `PRM-R04` Times used counters increment atomically and decrement never below zero.
- `PRM-R05` Conditions are serialized rule trees combining address and product conditions.
- `PRM-R06` Actions are by percent, by fixed amount, cart fixed amount, buy X get Y or to percent, with discount amount and step values.
- `PRM-R07` Simple free shipping grants free shipping when the rule applies.
- `PRM-R08` Stop rules processing prevents lower-priority rules from applying to the same quote.
- `PRM-R09` Product attributes referenced by conditions and actions are tracked per rule for index maintenance.
- `PRM-R10` Rule labels are stored per store for localized display.
- `PRM-R11` Coupon usage is aggregated per period, store, order status and code for reporting.
- `PRM-R12` Auto coupons are generated with a configurable code format.
- `PRM-R13` Rule customer and product tables record which entities each rule affected.
- `PRM-R14` Discounts are calculated as nominal amounts on items or shipping through discount calculators.

**Stories:**
- `PRM-UC01` [P1] Shopper applies a percentage coupon at checkout (PRM-R01, PRM-R02, PRM-R03, PRM-R06)
  - Given an active rule with specific coupon and by percent action, when the code is entered on an eligible quote, then the discount applies to matching items
  - Given the coupon usage limit reached, when applied again, then redemption is rejected
- `PRM-UC02` [P1] Admin runs a free shipping promotion (PRM-R07, PRM-R05)
  - Given a rule with simple free shipping and cart amount condition, when the quote qualifies, then shipping cost becomes zero
- `PRM-UC03` [P2] Admin stacks promotions with stop rules (PRM-R08, PRM-R01)
  - Given two active rules by sort order, when the first has stop rules processing, then the second does not apply

## indexing (IDX) - Event-driven indexer framework that marks indexers invalid on data changes and rebuilds flat index tables per process mode.
- **Indexer**: indexer_id, code, model, mode, status, schedule
- **IndexProcess**: process_id, indexer_code, status, started_at, ended_at
- **IndexEvent**: event_id, type, entity, entity_id, process_id
- **IndexData**: indexer_code, entity_id, value
- States IndexProcess: pending -> working -> done | error | require_reindex
- `IDX-R01` Indexers are registered per module in configuration with a model class extending the indexer abstract.
- `IDX-R02` Catalog indexer types include product EAV attributes, price, tier price, minimal price and stock status.
- `IDX-R03` Data changes fire events that mark the affected indexer status as require reindex.
- `IDX-R04` A process can run in real time on save, manually from admin or on schedule.
- `IDX-R05` Process status moves pending to working to done, error or require reindex.
- `IDX-R06` A lock prevents concurrent runs of the same index process.
- `IDX-R07` Full reindex rebuilds all index data while partial reindex processes only pending events.
- `IDX-R08` Index tables are flat denormalized structures keyed by entity and store for fast reads.
- `IDX-R09` Events are tracked per process with new, done, error or working status for observability.
- `IDX-R10` Changing attributes used in layered navigation or catalog rules requires reindexing to refresh storefront filters.

**Stories:**
- `IDX-UC01` [P1] Admin reindexes prices after a catalog rule change (IDX-R03, IDX-R04, IDX-R07)
  - Given a catalog rule update, when the price indexer is invalidated, then a manual or scheduled process rebuilds price index tables
- `IDX-UC02` [P2] Storefront reads stay fast via flat index tables (IDX-R08, IDX-R02)
  - Given indexed products, when the storefront lists a category, then reads come from flat index tables instead of EAV joins

## access (ACL) - Administration ACL with users, hierarchical roles and resource trees plus customer groups and API access.
- **AdminUser**: user_id, username, firstname, lastname, email, is_active, role_id
- **AclRole**: role_id, parent_id, tree_level, sort_order, role_type, user_id, role_name
- **AclResource**: resource_id, resource_name, parent_id, sort_order, acl_allowed
- **CustomerGroup**: customer_group_id, customer_group_code, tax_class_id, price_display
- `ACL-R01` Admin users authenticate into the admin session and are linked to exactly one role.
- `ACL-R02` Roles form a tree with parent roles; child roles inherit parent resources.
- `ACL-R03` Role types distinguish user roles and group roles.
- `ACL-R04` Resources form a tree of admin sections and each role grants allow or deny per resource.
- `ACL-R05` Effective permission is computed by walking the role hierarchy and applying resource allow rules.
- `ACL-R06` Access checks run server-side per controller action and block unauthorized requests.
- `ACL-R07` API users authenticate with keys and are authorized through assigned roles.
- `ACL-R08` Customer groups determine tax class and price display for storefront pricing.
- `ACL-R09` Group price and catalog rule scoping use customer group ids.
- `ACL-R10` Deactivating an admin user blocks further admin access.

**Stories:**
- `ACL-UC01` [P1] Admin creates a restricted backoffice role (ACL-R02, ACL-R04, ACL-R06)
  - Given a role allowing only catalog resources, when its user opens the sales section, then the server denies access
- `ACL-UC02` [P2] Admin assigns customer group for wholesale pricing (ACL-R08, ACL-R09)
  - Given a wholesale customer group, when a member shops, then group prices and tax class apply

## Non-functional
- `NF01` Monetary totals are stored in base and display currency with per-address subtotal, discount, shipping, tax and grand total fields.
- `NF02` Websites and stores scope products, prices, rules, customers and index data so one install serves multiple storefronts.
- `NF03` Indexers rebuild flat tables from EAV sources so storefront reads avoid heavy joins.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream OpenMage/magento-lts at commit e111849eba6c6a4cf19a81666ab79ebe14076255 on the main branch.
- `A02` Coverage targets core commerce domains; CMS, reviews, wishlist, dataflow and admin UI internals are out of scope.
- `A03` Order state transitions are described by availability guards; the full action flag configuration per payment method was not exhaustively transcribed.
- `A04` Serialized condition and action rule trees are described abstractly; individual condition operators were not enumerated.
- `A05` Payment and shipping method implementations are treated as pluggable; only their role on quote and order is specified.

## Constraints
- **team**: na: community-maintained OpenMage LTS fork with distributed contributors
- **deadline**: na: rolling LTS maintenance line, no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source project without dedicated infrastructure budget
- **infra_allowed**: ['PHP-FPM application server', 'MySQL/MariaDB database', 'Redis cache and sessions', 'Varnish full-page cache', 'Elasticsearch/OpenSearch search', 'RabbitMQ message queue', 'cron workers']
- **infra_forbidden**: ['Kubernetes as a hard runtime requirement', 'SaaS-only hosting dependencies']

## Technical plan
- **backend**: PHP monolith (OpenMage/Magento 1 architecture) served via PHP-FPM with cron.php consumers
- **database**: MySQL/MariaDB holding EAV attribute tables plus flat index tables
- **cache**: Redis for application cache and sessions where configured
- **frontend_cache**: Varnish full-page cache in front of the storefront
- **search**: Elasticsearch/OpenSearch optional for catalog search
- **async**: cron consumers plus RabbitMQ where the deployment enables it
- **frontend**: PHP templates; admin panel and RequireJS/Knockout storefront scripts (out of spec scope)
- `D01` Catalog is EAV: product attributes are typed values scoped per website and store view.
  - because: CAT-R02 and CAT-R03 need per-store attribute values without one column per attribute.
  - rejected: Fixed-column product tables.
  - accepted_loss: Read paths need flat index tables to avoid heavy EAV joins (NF03).
  - revisit_when: Attribute count or storefront read latency makes EAV untenable.
- `D02` Quote-to-order conversion copies addresses, items, totals and payment data atomically in one transaction.
  - because: CRT-R10 guarantees a checkout either produces a complete order or nothing.
  - rejected: Asynchronous order creation after checkout submit.
  - accepted_loss: Very large carts lengthen the checkout transaction.
  - revisit_when: Checkout latency targets require a staged async conversion.
- `D03` Indexers rebuild flat denormalized tables from EAV sources on save events, manually or on a schedule.
  - because: NF03 keeps storefront reads join-free; IDX-R08 materializes index tables keyed by entity and store.
  - rejected: Querying EAV attribute tables directly on every storefront request.
  - accepted_loss: Index data can be stale between reindex runs.
  - revisit_when: Real-time index freshness becomes a hard requirement.
- `D04` Sales rules and catalog rules store serialized condition/action trees evaluated at runtime.
  - because: PRM-R05 and PRM-R06 need flexible promotion logic configurable without code changes.
  - rejected: A fixed set of discount types only.
  - accepted_loss: Rule trees are opaque to static analysis and debugging.
  - revisit_when: Promotion complexity outgrows the serialized rule DSL.

## Data model
- **AdminUser**: user_id, username, firstname, lastname, email, is_active, role_id
  - role_id -> AclRole (many-to-one)
- **AclRole**: role_id, parent_id, tree_level, sort_order, role_type, user_id, role_name
  - parent_id -> AclRole (many-to-one)
  - user_id -> AdminUser (many-to-one)
- **AclResource**: resource_id, resource_name, parent_id, sort_order, acl_allowed
  - parent_id -> AclResource (many-to-one)
- **CustomerGroup**: customer_group_id, customer_group_code, tax_class_id, price_display
- **Quote**: entity_id, reserved_order_id, store_id, website_id, customer_id, customer_group_id, currency, coupon_code, is_active, is_virtual, totals_collected_flag, items_count, items_qty, grand_total, base_grand_total
  - customer_group_id -> CustomerGroup (many-to-one)
- **QuoteItem**: item_id, quote_id, product_id, sku, qty, price, row_total, parent_item_id, options
  - quote_id -> Quote (many-to-one)
  - product_id -> Product (many-to-one)
  - parent_item_id -> QuoteItem (many-to-one)
- **QuoteAddress**: address_id, quote_id, address_type, firstname, lastname, street, city, country_id, totals
  - quote_id -> Quote (many-to-one)
- **Product**: entity_id, type_id, attribute_set_id, sku, name, status, visibility, price, website_ids, category_ids, stock_item
  - category_ids -> Category (many-to-many)
  - stock_item -> StockItem (one-to-one)
- **Category**: entity_id, name, path, level, is_active, include_in_menu, parent_id
  - parent_id -> Category (many-to-one)
- **ProductAttribute**: attribute_id, attribute_code, backend_type, frontend_input, is_global
- **Indexer**: indexer_id, code, model, mode, status, schedule
- **IndexProcess**: process_id, indexer_code, status, started_at, ended_at
  - indexer_code -> Indexer (many-to-one)
- **IndexEvent**: event_id, type, entity, entity_id, process_id
  - process_id -> IndexProcess (many-to-one)
- **IndexData**: indexer_code, entity_id, value
  - indexer_code -> Indexer (many-to-one)
- **StockItem**: item_id, product_id, stock_id, qty, min_qty, min_sale_qty, max_sale_qty, qty_increments, is_in_stock, manage_stock, backorders, notify_stock_qty, use_config_manage_stock, use_config_backorders
  - product_id -> Product (many-to-one)
  - stock_id -> Stock (many-to-one)
- **Stock**: stock_id, stock_name, website_id
- **StockStatusIndex**: product_id, website_id, stock_id, qty, stock_status
  - product_id -> Product (many-to-one)
  - stock_id -> Stock (many-to-one)
- **Order**: entity_id, increment_id, state, status, store_id, customer_id, grand_total, total_paid, total_refunded, is_virtual, can_ship_flag
- **OrderItem**: item_id, order_id, product_id, qty_ordered, qty_invoiced, qty_shipped, qty_refunded, qty_canceled
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
- **Invoice**: entity_id, increment_id, order_id, state, grand_total
  - order_id -> Order (many-to-one)
- **Shipment**: entity_id, increment_id, order_id, state
  - order_id -> Order (many-to-one)
- **Creditmemo**: entity_id, increment_id, order_id, state, grand_total
  - order_id -> Order (many-to-one)
- **OrderStatusHistory**: entity_id, parent_id, status, comment, is_customer_notified
  - parent_id -> Order (many-to-one)
- **TierPrice**: entity_id, product_id, customer_group_id, website_id, qty, price
  - product_id -> Product (many-to-one)
  - customer_group_id -> CustomerGroup (many-to-one)
- **CatalogRule**: rule_id, name, is_active, from_date, to_date, simple_action, discount_amount, stop_rules_processing
- **ProductPriceIndex**: entity_id, customer_group_id, website_id, price, final_price
  - customer_group_id -> CustomerGroup (many-to-one)
- **SalesRule**: rule_id, name, description, is_active, from_date, to_date, website_ids, customer_group_ids, coupon_type, coupon_code, uses_per_coupon, uses_per_customer, times_used, simple_action, discount_amount, discount_step, simple_free_shipping, stop_rules_processing, sort_order, conditions_serialized, actions_serialized
- **Coupon**: id, rule_id, code, times_used, usage_limit
  - rule_id -> SalesRule (many-to-one)

## Contracts
- Contract `admin_api` [http] API integration client -> access -> catalog -> orders (ACL-R07, ACL-R06, CAT-R12)
  - idempotency: API calls are authenticated per request with keys mapped to roles
- Contract `checkout_submit` [http] cart -> orders (CRT-R10, ORD-R01, ORD-R12)
  - idempotency: quote to order conversion is atomic, so a retried submit cannot create a duplicate order
- Contract `indexer_run` [job] indexing -> indexing (IDX-R05, IDX-R06, IDX-R07)
  - idempotency: a process lock prevents concurrent runs of the same indexer
  - on_failure: process status records error and pending events remain for the next run
- Contract `cron_dispatch` [job] indexing -> indexing -> orders (IDX-R04, ORD-R11)
  - idempotency: cron jobs are idempotent per scheduled task
  - on_failure: failed jobs are retried on the next cron tick and logged in the process tables
- Contract `payment_gateway_call` [http] orders -> Payment gateway (ORD-R03, ORD-R08, ORD-R05)
  - idempotency: invoice registration decrements uninvoiced quantities once per invoice
- Contract `shipping_rate_call` [http] cart -> Shipping carrier API (CRT-R05, CRT-R12)
  - idempotency: rate lookups are read-only and recomputed per quote address
- Contract `order_notification_mail` [job] orders -> Mail transport (ORD-R11, ORD-R13)
  - idempotency: status history records are appended once per status change
  - on_failure: mail failures are logged and do not roll back the order state change

---
Gate status: OK
