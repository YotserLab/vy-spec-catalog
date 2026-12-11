# Spec (generated; do not edit)

**API-first PHP e-commerce platform where administrators manage products, rules, promotions, orders and customers across multiple sales channels served by storefront and integrations.**  (size L)

**Users:** admin: Backoffice user authenticated to the administration whose capabilities are limited by assigned ACL roles or unrestricted when admin; customer: Storefront shopper who owns a cart, addresses and orders inside one sales channel, registered or guest; integration: External system authenticated with access key or OAuth that calls Admin, Store and Sync APIs under scoped privileges; storefront: Anonymous storefront visitor acting through the sales channel context without an account

**Scope:** product catalog with versioned entities, variants, tiered prices, visibility per sales channel and stock-aware purchase constraints; configurable rule engine used by promotions, shipping, pricing and advanced product filtering; token-based cart with typed line items, tax calculation, promotion discounts and quantity validation; orders with state machines for order, transactions, deliveries, captures and refunds plus generated documents; promotions with validity windows, redemption limits, code strategies, rule gating and typed discounts; customers with guest and registered accounts, double opt-in, addresses, groups and sales channel scoping; administration access control with privilege-based ACL roles for users and integrations

**Out of scope:** CMS page builder internals, themes, SEO URLs and sitemap generation beyond product visibility; payment provider integrations and shipping provider integrations beyond method assignment; Flow Builder automation, app system and custom entity runtime behavior; Elasticsearch/OpenSearch indexing implementation details; Storefront rendering, Twig templates and administration Vue UI; newsletter campaigns, reviews, wishlists and other engagement modules

## products (PRD) - Product catalog with versioned entities, variant parents, per-sales-channel visibility, tiered prices and purchase quantity constraints.
- **Product**: id, version_id, parent_id, canonical_product_id, product_number, type, active, available, stock, available_stock, tax_id, manufacturer_id, min_purchase, max_purchase, purchase_steps, shipping_free, is_closeout, categories, media, prices
- **ProductPrice**: id, product_id, rule_id, quantity_start, quantity_end, price
- **ProductVisibility**: id, product_id, sales_channel_id, visibility
- `PRD-R01` Product type is either physical or digital.
- `PRD-R02` Every product carries a version id and parent id so variants inherit fields from a parent product.
- `PRD-R03` Product visibility is stored per sales channel with values 10 (hidden in listings and search), 20 (hidden in listings) or 30 (visible everywhere).
- `PRD-R04` A product requires a tax id linking it to a tax rate.
- `PRD-R05` Prices are stored per product in tiers defined by quantity start and quantity end, and may be bound to a price rule.
- `PRD-R06` Purchasable quantity must be a multiple of purchase steps counted from min purchase; default min purchase is 1 and max purchase is optional.
- `PRD-R07` A product marked as closeout can be sold beyond available stock up to max purchase.
- `PRD-R08` Stock is tracked on the product with stock and available stock values maintained by a dedicated stock storage.
- `PRD-R09` The shipping free flag marks a product as not contributing to shipping costs.
- `PRD-R10` Products are assigned to categories and a denormalized read-only category tree accelerates hierarchy queries.
- `PRD-R11` Variants are separate products linked to a parent and consolidate under a canonical product for listing and SEO.
- `PRD-R12` Product listing config controls whether a variant appears in category listings.
- `PRD-R13` Product numbers, EAN and manufacturer numbers serve as external identifiers for import and search.

**Stories:**
- `PRD-UC01` [P1] Admin creates a product with price tiers and category assignment (PRD-R04, PRD-R05, PRD-R10)
  - Given an admin session, when a physical product is created with a tax id, price tiers and categories, then it is persisted and listed in the sales channel
  - Given a product without a tax id, when saved, then validation rejects it
- `PRD-UC02` [P2] Admin configures a variant product under a parent (PRD-R02, PRD-R11, PRD-R12)
  - Given a parent product, when a child product references it via parent id, then the child inherits unspecified fields and consolidates under the canonical product
- `PRD-UC03` [P2] Shopper views product only in channels where it is visible (PRD-R03)
  - Given a product with visibility 10 in a sales channel, when the channel storefront lists products, then the product is hidden from listings and search

## rules (RUL) - Configurable rule engine whose rules group typed conditions and match cart, customer or product scopes for promotions, shipping and advanced pricing.
- **Rule**: id, name, description, payload, priority, invalid, areas, tags, module_types
- **RuleCondition**: id, rule_id, type, value, script_id
- `RUL-R01` A rule stores name, description, payload tree, priority, invalid flag, areas and tags.
- `RUL-R02` A rule condition references a registered condition type with a JSON value.
- `RUL-R03` Writing a rule validates every condition type against the condition registry and rejects unknown types.
- `RUL-R04` Conditions may optionally reference a script id for script-based evaluation.
- `RUL-R05` A rule is marked invalid when its conditions cannot be evaluated and invalid rules are skipped.
- `RUL-R06` Rule areas scope where a rule applies, such as cart, customer, promotion or product contexts.
- `RUL-R07` Matching a rule evaluates its condition tree recursively against a typed scope and returns true only when all required conditions hold.
- `RUL-R08` Built-in condition families cover date ranges, time ranges, weekdays, comparisons, custom fields and sales channel fields.
- `RUL-R09` Rules carry tags for grouping and filtering in administration.
- `RUL-R10` Promotion, shipping and pricing features consume rules through shared matchers so one rule definition can gate several behaviors.
- `RUL-R11` Product rule matching can be indexed so catalog queries filter by rule outcome without evaluating every rule per request.

**Stories:**
- `RUL-UC01` [P1] Admin builds a promotion gated by cart and customer conditions (RUL-R02, RUL-R06, RUL-R07)
  - Given a rule with cart amount and customer group conditions, when a shopper cart is evaluated, then the rule matches only when every condition holds
  - Given a condition with an unregistered type, when the rule is saved, then write validation rejects it
- `RUL-UC02` [P2] Admin deactivates a broken rule without deleting it (RUL-R05)
  - Given a rule with invalid conditions, when flagged invalid, then matchers skip it while it remains stored

## cart (CRT) - Token-identified shopping cart with typed line items, price calculation, tax, promotion discounts and stock-aware quantity validation.
- **Cart**: token, sales_channel_id, customer_id, customer_comment, affiliate_code, campaign_code, price, deliveries, errors, line_items, transactions
- **LineItem**: id, type, referenced_id, label, quantity, price, payload, promotion_id
- **CartPrice**: total_price, net_price, tax_amount, tax_state
- `CRT-R01` A cart is identified by a unique token and aggregates line items, deliveries, transactions and price totals.
- `CRT-R02` Line item types are product, custom, promotion, container, credit, quantity or discount.
- `CRT-R03` Each cart change marks the cart modified and the cart processor recalculates prices, taxes, shipping and discounts.
- `CRT-R04` Cart contents are persisted by token through a pluggable persister so anonymous shoppers keep carts across sessions.
- `CRT-R05` When available stock is below the product minimum purchase, the product line item is removed and an out-of-stock error is recorded.
- `CRT-R06` When available stock is below the requested quantity, the quantity is clamped to the largest purchasable multiple of purchase steps and a stock-reached error is recorded.
- `CRT-R07` A quantity below the product minimum purchase is raised to the minimum and a minimum-quantity error is recorded.
- `CRT-R08` A quantity not aligned to purchase steps is fixed to the nearest valid step and a purchase-steps error is recorded.
- `CRT-R09` Promotion discounts are stored as negative promotion line items carrying the promotion id.
- `CRT-R10` Cart price separates net and gross totals, tax amounts, tax rules and calculated taxes.
- `CRT-R11` A cart can carry an affiliate code and a campaign code for attribution.
- `CRT-R12` The customer comment is stored on the cart and copied to the resulting order.
- `CRT-R13` Shipping costs are aggregated into deliveries and included in the cart price.
- `CRT-R14` Validation errors accumulate in the cart error collection so the storefront can explain quantity or stock corrections.
- `CRT-R15` The cart context hash detects changes in customer, language or sales channel context and forces recalculation.

**Stories:**
- `CRT-UC01` [P1] Shopper adds products and sees corrected quantities with explanations (CRT-R03, CRT-R05, CRT-R06, CRT-R07, CRT-R08, CRT-R14)
  - Given a product with min purchase 2 and steps 2, when a shopper requests quantity 3 with stock 10, then the cart sets quantity 4 and records a purchase-steps error
  - Given a product with available stock 1 and min purchase 2, when the cart is recalculated, then the line item is removed with an out-of-stock error
- `CRT-UC02` [P1] Shopper applies a promotion code and sees the discount as a line item (CRT-R09, CRT-R10)
  - Given an eligible promotion, when its code is applied, then a negative promotion line item reduces the cart total and taxes are recalculated
- `CRT-UC03` [P2] Anonymous shopper keeps cart across sessions (CRT-R01, CRT-R04)
  - Given a cart token, when the shopper returns in a new session, then the persisted cart restores line items and price

## orders (ORD) - Orders created from carts with independent state machines for order, transactions, deliveries, captures and refunds, plus generated documents.
- **Order**: id, order_number, sales_channel_id, customer_id, state, order_date_time, billing_address, shipping_address, price, currency_id, order_line_items, transactions, deliveries
- **OrderLineItem**: id, order_id, product_id, promotion_id, quantity, unit_price, total_price, tax
- **OrderTransaction**: id, order_id, state, payment_method_id, amount
- **OrderDelivery**: id, order_id, state, shipping_method_id, shipping_costs
- **OrderDocument**: id, order_id, document_type_id, file
- **OrderTransactionCapture**: id, order_transaction_id, state, amount
- **OrderTransactionCaptureRefund**: id, order_transaction_capture_id, state, amount
- States Order: open -> in_progress -> completed | cancelled
- States OrderTransaction: open -> paid | paid_partially | refunded | refunded_partially | cancelled | reminded | authorized | failed | in_progress | chargeback | unconfirmed
- States OrderDelivery: open -> shipped_partially -> shipped -> returned | returned_partially | cancelled
- States OrderTransactionCapture: pending -> completed | failed
- States OrderTransactionCaptureRefund: open -> in_progress -> completed | cancelled | failed
- `ORD-R01` Order states are open, in_progress, completed or cancelled and change only through the order state machine.
- `ORD-R02` Transaction states cover open, paid, paid_partially, refunded, refunded_partially, cancelled, reminded, authorized, failed, in_progress, chargeback and unconfirmed.
- `ORD-R03` Delivery states are open, shipped_partially, shipped, returned, returned_partially or cancelled.
- `ORD-R04` Payment captures move from pending to completed or failed, and capture refunds move through open, in_progress, completed, cancelled or failed.
- `ORD-R05` Completing checkout converts the cart atomically into an order with line items, deliveries, transactions and a generated order number.
- `ORD-R06` Order line items keep the promotion id so discounted lines stay traceable to their promotion.
- `ORD-R07` Billing and shipping addresses are snapshotted onto the order so later customer address changes do not alter history.
- `ORD-R08` Documents such as invoices, delivery notes and credit notes are generated per document type for each order.
- `ORD-R09` Transactions record the payment method and amount; captures record actual money movement per transaction.
- `ORD-R10` Order totals combine product prices, promotion discounts, shipping costs and taxes in the order currency.
- `ORD-R11` Every state machine transition fires a state change event and is validated against allowed transitions.
- `ORD-R12` Guest orders are stored with a guest customer record and support the same state machines.
- `ORD-R13` Order line items support custom and promotion types in addition to product references.
- `ORD-R14` Order validation hooks run before transitions so business constraints can block invalid state changes.

**Stories:**
- `ORD-UC01` [P1] Shopper completes checkout and the cart becomes an order (ORD-R05, ORD-R10)
  - Given a cart with items, delivery and payment, when checkout completes, then an order is created atomically with the cart totals and an order number
  - Given an order, when its transaction is paid, then the transaction state becomes paid through the state machine
- `ORD-UC02` [P1] Admin cancels an order before fulfillment (ORD-R01, ORD-R11)
  - Given an open order, when an admin triggers cancel, then the state becomes cancelled and a state change event fires
  - Given a completed order, when cancel is requested, then the transition is rejected by the state machine
- `ORD-UC03` [P2] Admin ships part of an order and refunds a transaction (ORD-R03, ORD-R04, ORD-R02)
  - Given an order with two deliveries, when one ships, then delivery state becomes shipped while order state stays in_progress
  - Given a paid transaction, when a capture refund completes, then the transaction can move to refunded_partially or refunded

## promotions (PRM) - Promotions with validity windows, redemption limits, code strategies, rule gating, sales channel assignment and typed discount calculators.
- **Promotion**: id, name, active, code, valid_from, valid_until, priority, exclusive, use_codes, use_individual_codes, individual_code_pattern, prevent_combination, max_redemptions_global, max_redemptions_per_customer, order_count, exclusion_ids, cart_rules, persona_rules, order_rules
- **PromotionDiscount**: id, promotion_id, type, value
- **PromotionIndividualCode**: id, promotion_id, code, code_count, individual_use
- `PRM-R01` A promotion is inactive by default and only applies while its active flag is set.
- `PRM-R02` valid from and valid until bound the period in which a promotion can be redeemed.
- `PRM-R03` max redemptions global caps total uses worldwide and max redemptions per customer caps uses per customer; null means unlimited.
- `PRM-R04` use codes enables manual code entry and individual codes generate unique codes per customer.
- `PRM-R05` The individual code pattern defines how generated codes are formatted.
- `PRM-R06` When several promotions are eligible, higher priority wins and prevent combination restricts stacking.
- `PRM-R07` Exclusive promotions exclude other promotion codes on the configured products.
- `PRM-R08` Discount calculators support absolute, percentage, fixed price and fixed unit price discount types.
- `PRM-R09` Promotions are assigned to sales channels and only apply inside those channels.
- `PRM-R10` Cart, persona and order rules gate whether a promotion is eligible for a given cart or customer.
- `PRM-R11` The order count is maintained by the system and protected from manual writes.
- `PRM-R12` Exclusion ids exclude selected entities from the promotion.
- `PRM-R13` Set groups allow promotions that apply only to certain product sets to combine with others.
- `PRM-R14` Promotions keep translated names and require at least a name to be meaningful in storefronts.

**Stories:**
- `PRM-UC01` [P1] Shopper redeems a percentage code within its validity window (PRM-R01, PRM-R02, PRM-R04, PRM-R08)
  - Given an active promotion with a code and percentage discount, when the code is entered in a valid sales channel, then a negative promotion line item is added to the cart
  - Given a promotion outside its valid until date, when the code is entered, then it is rejected
- `PRM-UC02` [P1] Admin limits a promotion to N global and per-customer redemptions (PRM-R03, PRM-R11)
  - Given a promotion with max redemptions per customer 1, when a customer who already used it applies it again, then redemption is rejected
  - Given the global limit is reached, when any customer applies the code, then redemption is rejected
- `PRM-UC03` [P2] Admin generates individual codes for targeted customers (PRM-R04, PRM-R05)
  - Given individual codes enabled with a pattern, when codes are generated, then each code is unique and redeemable once per its configuration

## customers (CST) - Storefront customers with guest and registered accounts, double opt-in, addresses, groups and sales channel scoping.
- **Customer**: id, email, first_name, last_name, company, account_type, guest, active, customer_number, customer_group_id, sales_channel_id, default_billing_address_id, default_shipping_address_id, password, hash, double_opt_in_registration, double_opt_in_confirm_date, double_opt_in_email_sent_date, order_count, order_total_amount, last_order_date, first_login, last_login
- **CustomerAddress**: id, customer_id, first_name, last_name, street, zipcode, city, country_id
- **CustomerGroup**: id, name, display_gross
- `CST-R01` Customer account type is either private or business; business accounts may carry a company name.
- `CST-R02` The guest flag marks accounts created through guest checkout without registration.
- `CST-R03` Double opt-in can be enabled separately for registrations and guest orders via sales channel configuration and sends a confirmation hash by email.
- `CST-R04` Customer email must be unique within the sales channel.
- `CST-R05` Display name is derived from the contact person or, for business accounts without one, the company name.
- `CST-R06` Customers have default billing and shipping addresses used by checkout.
- `CST-R07` Customer groups determine pricing display and can be requested for admin approval via requested customer group.
- `CST-R08` Customers track order count, order total amount, last order date, first and last login for segmentation.
- `CST-R09` Addresses are validated by an address validation factory before being stored.
- `CST-R10` Passwords are validated by a password policy and legacy password hashes remain verifiable.
- `CST-R11` Customers can subscribe to newsletters scoped per sales channel.
- `CST-R12` Affiliate and campaign codes are captured at registration or checkout for attribution.
- `CST-R13` Unused guest customer records are removed by a scheduled cleanup task.
- `CST-R14` Each customer receives a customer number as its storefront identifier.

**Stories:**
- `CST-UC01` [P1] Shopper registers with double opt-in enabled (CST-R03, CST-R04)
  - Given double opt-in enabled for the sales channel, when a shopper registers, then the account stores a hash and confirmation date is set only after the link is used
  - Given an existing email in the channel, when registering, then the email uniqueness check rejects it
- `CST-UC02` [P1] Shopper checks out as guest (CST-R02, CST-R03, CST-R06)
  - Given guest checkout, when the shopper provides email and addresses, then a guest customer is created and the order is attached to it
- `CST-UC03` [P2] Admin manages customer groups and addresses (CST-R06, CST-R07, CST-R09)
  - Given a customer, when addresses are added, then validation enforces required address fields before saving

## access (ACC) - Administration access control with privilege-based ACL roles for users and integrations, plus sales channel context isolation.
- **User**: id, username, first_name, last_name, email, admin, active, acl_roles
- **AclRole**: id, name, privileges
- **Integration**: id, label, admin, active, access_key, secret_access_key, acl_roles
- **SalesChannel**: id, name, type_id, active, maintenance, currency_id, language_id
- States User: active -> disabled
- States Integration: active -> disabled
- States SalesChannel: active -> maintenance -> active | disabled
- `ACC-R01` Every admin API operation requires privileges scoped to the target entity and action.
- `ACC-R02` Privileges are derived from the API schema per entity and operation such as create, read, update and delete.
- `ACC-R03` ACL roles bundle privilege sets and users and integrations are linked to roles through a many-to-many relation.
- `ACC-R04` An unrestricted role allows every privilege, which is how admin users bypass granular checks.
- `ACC-R05` A request missing a required privilege fails with a missing privilege exception.
- `ACC-R06` Privilege checks run on reads via criteria validation and on writes via write validation.
- `ACC-R07` Integrations authenticate with an access key and secret and carry their own ACL roles.
- `ACC-R08` Sales channels isolate storefront content, customers and orders by channel context.
- `ACC-R09` A sales channel can be switched to maintenance mode with an IP allowlist for administrators.
- `ACC-R10` API tokens and OAuth clients carry scopes that restrict which privileges they may use.
- `ACC-R11` Privilege changes are validated across API versions so role grants stay consistent.

**Stories:**
- `ACC-UC01` [P1] Admin restricts a backoffice user to catalog privileges only (ACC-R03, ACC-R04, ACC-R06)
  - Given a user linked to a catalog-only role, when the user calls the order API, then the missing privilege check rejects the request
  - Given an admin user with unrestricted roles, when any API is called, then all privileges are allowed
- `ACC-UC02` [P2] Integration connects with scoped credentials (ACC-R07, ACC-R10)
  - Given an integration with access key and secret, when it calls the API within its scopes, then requests succeed only for granted privileges

## Non-functional
- `NF01` Monetary amounts are stored as calculated prices with net, gross, tax and currency precision handled by the price calculator.
- `NF02` Sales channel context scopes customers, carts, orders, prices and visibility so one install serves multiple storefronts.
- `NF03` Every entity write is versioned and transactional with events dispatched on state changes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream shopware/shopware at commit 1d13ee151af3f49feb146a2e07702a0745a495a4 on the trunk branch.
- `A02` Coverage targets core commerce domains; CMS, Flow Builder, apps, search engine internals and the Vue administration are out of scope.
- `A03` State machine transition graphs are described by their states and guards; the full transition XML configuration was not exhaustively transcribed.
- `A04` Promotion discount stacking and exclusion semantics are simplified; the composition builder internals were only partially traced.
- `A05` Store API authentication mechanisms beyond customer login and sales channel context were not fully verified.

## Constraints
- **team**: shopware/shopware open-source community (Shopware AG); commercial extensions and support are separate offerings
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget for core commerce
- **infra_allowed**: ['PHP 8.2+ with Symfony 7 runtime', 'MySQL 8 or MariaDB 10.11 database', 'Node.js toolchain for the Vue administration build', 'Redis cache (optional) and OpenSearch/Elasticsearch (optional)', 'Docker or classic web-server deployment']
- **infra_forbidden**: ['proprietary database required for core commerce', 'mandatory SaaS account for core shop operation']

## Technical plan
- **backend**: PHP 8.2+ Symfony 7 monolith (src/Core) with a custom Data Abstraction Layer over Doctrine DBAL 4
- **database**: MySQL 8 / MariaDB 10.11 with versioned entity writes
- **admin_frontend**: Vue 3 + Pinia/Vuex + Vite + TypeScript administration (src/Administration)
- **storefront**: Twig + Bootstrap 5 + Webpack storefront (src/Storefront)
- **apis**: three distinct APIs: Admin /api, Store /store-api and Sync /api/_action/sync
- **async**: Symfony Messenger async transport for state-change events, scheduled tasks and document generation
- **search**: optional OpenSearch/Elasticsearch indexing behind src/Elasticsearch
- **cache**: Symfony Cache with optional Redis backend
- `D01` Persist entities through a custom Data Abstraction Layer instead of Doctrine ORM
  - because: Upstream Shopware replaced Doctrine ORM with its own DAL: every entity write is versioned and transactional (NF03) and all three APIs share the same entity definitions
  - rejected: Standard Doctrine ORM entities and repositories
  - accepted_loss: A bespoke query and hydration layer must be maintained instead of a mature ORM
  - revisit_when: Upstream reintroduces an ORM or changes the DAL contract
- `D02` Expose three separate APIs (Admin, Store, Sync) with privilege-scoped ACL instead of one generic CRUD surface
  - because: ACC-R01/R02 derive privileges per entity and operation; ACC-R07/R10 scope integrations and OAuth tokens; NF02 sales-channel context scopes storefront data
  - rejected: A single API surface shared by admin, storefront and integrations
  - accepted_loss: Three API schemas must be kept consistent for the same entities
  - revisit_when: Upstream merges or restructures the API split
- `D03` Dispatch domain events on every state change and process side effects asynchronously
  - because: NF03: every entity write is transactional with events dispatched on state changes; ORD-R11 validates transitions and fires state change events
  - rejected: Synchronous side effects inside the request that mutates state
  - accepted_loss: Side effects (documents, notifications) are eventually consistent
  - revisit_when: Upstream changes the event dispatch model or makes processing synchronous
- `D04` Scope customers, carts, orders, prices and visibility per sales channel
  - because: NF02 and ACC-R08: one install serves multiple storefronts and ProductVisibility stores visibility per sales channel (PRD-R03)
  - rejected: A single global catalog and customer base per installation
  - accepted_loss: Every commerce query must carry sales-channel context
  - revisit_when: Upstream adds a channel-less mode or restructures channel scoping

## Data model
- **User**: id, username, first_name, last_name, email, admin, active, acl_roles
  - acl_roles -> AclRole (many-to-many)
- **AclRole**: id, name, privileges
  - acl_roles -> User (many-to-many)
  - acl_roles -> Integration (many-to-many)
- **Integration**: id, label, admin, active, access_key, secret_access_key, acl_roles
  - acl_roles -> AclRole (many-to-many)
- **SalesChannel**: id, name, type_id, active, maintenance, currency_id, language_id
  - sales_channel_id -> ProductVisibility (one-to-many)
  - sales_channel_id -> Cart (one-to-many)
  - sales_channel_id -> Order (one-to-many)
  - sales_channel_id -> Customer (one-to-many)
- **Cart**: token, sales_channel_id, customer_id, customer_comment, affiliate_code, campaign_code, price, deliveries, errors, line_items, transactions
  - sales_channel_id -> SalesChannel (many-to-one)
  - customer_id -> Customer (many-to-one)
  - line_items -> LineItem (one-to-many)
  - price -> CartPrice (one-to-one)
- **LineItem**: id, type, referenced_id, label, quantity, price, payload, promotion_id
  - referenced_id -> Product (many-to-one)
  - promotion_id -> Promotion (many-to-one)
- **CartPrice**: total_price, net_price, tax_amount, tax_state
- **Customer**: id, email, first_name, last_name, company, account_type, guest, active, customer_number, customer_group_id, sales_channel_id, default_billing_address_id, default_shipping_address_id, password, hash, double_opt_in_registration, double_opt_in_confirm_date, double_opt_in_email_sent_date, order_count, order_total_amount, last_order_date, first_login, last_login
  - customer_group_id -> CustomerGroup (many-to-one)
  - sales_channel_id -> SalesChannel (many-to-one)
  - default_billing_address_id -> CustomerAddress (many-to-one)
  - default_shipping_address_id -> CustomerAddress (many-to-one)
- **CustomerAddress**: id, customer_id, first_name, last_name, street, zipcode, city, country_id
  - customer_id -> Customer (many-to-one)
- **CustomerGroup**: id, name, display_gross
- **Order**: id, order_number, sales_channel_id, customer_id, state, order_date_time, billing_address, shipping_address, price, currency_id, order_line_items, transactions, deliveries
  - sales_channel_id -> SalesChannel (many-to-one)
  - customer_id -> Customer (many-to-one)
  - order_line_items -> OrderLineItem (one-to-many)
  - transactions -> OrderTransaction (one-to-many)
  - deliveries -> OrderDelivery (one-to-many)
  - order_id -> OrderDocument (one-to-many)
- **OrderLineItem**: id, order_id, product_id, promotion_id, quantity, unit_price, total_price, tax
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
  - promotion_id -> Promotion (many-to-one)
- **OrderTransaction**: id, order_id, state, payment_method_id, amount
  - order_id -> Order (many-to-one)
  - order_transaction_id -> OrderTransactionCapture (one-to-many)
- **OrderDelivery**: id, order_id, state, shipping_method_id, shipping_costs
  - order_id -> Order (many-to-one)
- **OrderDocument**: id, order_id, document_type_id, file
  - order_id -> Order (many-to-one)
- **OrderTransactionCapture**: id, order_transaction_id, state, amount
  - order_transaction_id -> OrderTransaction (many-to-one)
  - order_transaction_capture_id -> OrderTransactionCaptureRefund (one-to-many)
- **OrderTransactionCaptureRefund**: id, order_transaction_capture_id, state, amount
  - order_transaction_capture_id -> OrderTransactionCapture (many-to-one)
- **Product**: id, version_id, parent_id, canonical_product_id, product_number, type, active, available, stock, available_stock, tax_id, manufacturer_id, min_purchase, max_purchase, purchase_steps, shipping_free, is_closeout, categories, media, prices
  - parent_id -> Product (many-to-one)
  - canonical_product_id -> Product (many-to-one)
  - product_id -> ProductPrice (one-to-many)
  - product_id -> ProductVisibility (one-to-many)
- **ProductPrice**: id, product_id, rule_id, quantity_start, quantity_end, price
  - product_id -> Product (many-to-one)
  - rule_id -> Rule (many-to-one)
- **ProductVisibility**: id, product_id, sales_channel_id, visibility
  - product_id -> Product (many-to-one)
  - sales_channel_id -> SalesChannel (many-to-one)
- **Promotion**: id, name, active, code, valid_from, valid_until, priority, exclusive, use_codes, use_individual_codes, individual_code_pattern, prevent_combination, max_redemptions_global, max_redemptions_per_customer, order_count, exclusion_ids, cart_rules, persona_rules, order_rules
  - promotion_id -> PromotionDiscount (one-to-many)
  - promotion_id -> PromotionIndividualCode (one-to-many)
  - cart_rules -> Rule (many-to-many)
- **PromotionDiscount**: id, promotion_id, type, value
  - promotion_id -> Promotion (many-to-one)
- **PromotionIndividualCode**: id, promotion_id, code, code_count, individual_use
  - promotion_id -> Promotion (many-to-one)
- **Rule**: id, name, description, payload, priority, invalid, areas, tags, module_types
  - rule_id -> RuleCondition (one-to-many)
- **RuleCondition**: id, rule_id, type, value, script_id
  - rule_id -> Rule (many-to-one)

## Contracts
- Contract `admin_api` [http] access -> administration_ui -> integration_clients (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R10, ACC-R11)
  - idempotency: Admin API operations require privileges scoped to entity and action; writes go through criteria/write validation (ACC-R01, ACC-R06)
- Contract `store_api` [http] cart -> storefront -> integration_clients (CRT-R01, CRT-R03, CRT-R04, CRT-R14, CRT-R15, CST-R03, CST-R04, CST-R06, ORD-R05)
  - idempotency: Carts are persisted by token through a pluggable persister so anonymous shoppers keep state across sessions (CRT-R04)
- Contract `sync_api` [http] products -> integration_clients (ACC-R06, PRD-R02, PRD-R03, PRD-R05, PRD-R13, ORD-R11)
  - idempotency: Sync API pushes versioned entity changes; reads are criteria-scoped and writes go through write validation (ACC-R06, PRD-R02)
- Contract `checkout_conversion` [http] cart -> orders -> customers (CRT-R01, CRT-R12, ORD-R05, ORD-R07, ORD-R10, ORD-R12, CST-R06)
  - idempotency: Checkout converts the cart atomically into an order with line items, deliveries, transactions and a generated order number (ORD-R05)
- Contract `order_state_events` [event] orders -> payment_providers -> shipping_providers -> document_renderer (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R08, ORD-R09, ORD-R11, ORD-R14)
  - idempotency: Every state machine transition fires a state change event and is validated against allowed transitions (ORD-R11); transactions and captures record money movement idempotently per amount (ORD-R09)
  - on_failure: Failed transitions are blocked by validation hooks (ORD-R14); async side effects retry via the Messenger transport without rolling back committed state
- Contract `rule_evaluation` [job] rules -> cart -> promotions -> products (RUL-R01, RUL-R02, RUL-R03, RUL-R05, RUL-R06, RUL-R07, RUL-R08, RUL-R10, RUL-R11)
  - idempotency: Rule matching evaluates the condition tree against a typed scope; invalid rules are skipped so evaluation is deterministic (RUL-R05, RUL-R07)
  - on_failure: Rules that cannot be evaluated are marked invalid and skipped rather than failing the caller (RUL-R05)
- Contract `stock_validation` [job] products -> cart (PRD-R06, PRD-R07, PRD-R08, CRT-R05, CRT-R06, CRT-R07, CRT-R08, CRT-R14)
  - idempotency: Cart recalculation revalidates stock on every change; corrections are recorded as cart errors instead of failing silently (CRT-R05, CRT-R14)
  - on_failure: Out-of-stock or step-misaligned quantities are corrected deterministically and reported in the cart error collection (CRT-R05, CRT-R06, CRT-R07, CRT-R08)
- Contract `promotion_redemption` [event] promotions -> cart -> orders (PRM-R01, PRM-R02, PRM-R03, PRM-R04, PRM-R06, PRM-R09, PRM-R10, PRM-R11, CRT-R09)
  - idempotency: Promotion order_count is system-maintained and protected from manual writes; redemption caps are checked per global and per-customer limits (PRM-R03, PRM-R11)
  - on_failure: Ineligible promotions are filtered by validity windows, priority and rule gating before discounts apply (PRM-R01, PRM-R02, PRM-R06, PRM-R10)

---
Gate status: OK
