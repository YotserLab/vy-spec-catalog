# Spec (generated; do not edit)

**Multi-site e-commerce core where admins manage sites, catalogs, products, prices and coupons while customers build orders with typed addresses, services and payment status tracking.**  (size L)

**Users:** admin: Back-office operator managing sites, languages, currencies, catalogs, products, prices, rules and coupons; customer: Shopper with a customer account who fills the basket, applies coupons and tracks order status; api_client: Programmatic client using the same managers and validation rules as the storefront

**Scope:** site tree with languages, currencies and locale resolution that scopes every item by site; catalog structure and products with typed list references, variants, properties, availability windows and datasets; price items with quantity tiers, costs, rebates, tax rates and flags attached to sellable items; catalog price and tax rules applied through the rule provider mechanism; order base with positions, addresses, services and attributes, transactions, coupons and status logs; payment and delivery status enums, invoice number allocation and unfinished-order reservation window; coupon definitions, codes, providers (percent/fixed rebate, present, free shipping, tip, voucher) and redemption limits; customer accounts with addresses, groups and verification state

**Out of scope:** storefront and admin UI screens, templates and themes; payment and delivery provider implementations (plugins and extensions); basket session handling and controller/frontend basket logic; authentication, registration, password reset and session handling; media, attribute and text domain internals beyond their list-reference role; stock levels, reviews, subscriptions and supplier marketplace settlement internals

## locale (LOC) - Site tree with languages and currencies that scopes every item, plus locale resolution from site, language and currency into the active shop context.
- **Site**: id, code, label, level, parentid, status, invoiceno, refid, theme, logo, icon
- **Language**: id, code, label, status
- **Currency**: id, code, label, status, decimals
- **Locale**: id, siteid, languageid, currencyid, status, position
- `LOC-R01` Sites form a tree through parentid and every domain item carries a siteid binding it to exactly one site.
- `LOC-R02` Site codes are sanitized to at most 255 characters and codes containing path separators, dot segments or whitespace are rejected so codes stay safe as directory names.
- `LOC-R03` Site visibility levels are SITE_ONE (only the site itself), SITE_PATH (site and ancestors), SITE_SUBTREE (site and descendants) and SITE_ALL (every site).
- `LOC-R04` A locale entry binds one site to one language and one currency with a sort position and status flag.
- `LOC-R05` Items created without an explicit siteid inherit the site of the current context.
- `LOC-R06` Each site stores its own invoice number counter that is incremented atomically when an order becomes payable.
- `LOC-R07` Locale resolution matches site, language and currency, falling back to shorter language codes and to the site defaults when no exact locale exists.
- `LOC-R08` An item is available only when its status is positive and, where defined, within its start and end dates.
- `LOC-R09` Language and currency entries carry a status flag controlling whether they can be selected.
- `LOC-R10` Searches paginate through criteria with a start offset and a page size that defaults to 100 records.

**Stories:**
- `LOC-UC01` [P1] Admin creates a sub-site under an existing site for a marketplace seller (LOC-R01, LOC-R02, LOC-R03)
  - Given an existing site, when a child site is created with a valid code, then it appears in the site tree under its parent
  - Given a site code containing a slash or equal to "..", when it is set, then it is rejected
  - Given products in the parent site, when the child site is queried with subtree level, then parent items are visible but child items are not visible to the parent
- `LOC-UC02` [P1] Shopper browses the shop in a language and currency pair (LOC-R04, LOC-R07, LOC-R09)
  - Given a site with locales en/USD and de/EUR, when the shopper selects de and EUR, then the locale resolves to the matching entry
  - Given only en is requested for a de-only site, when resolution runs, then the site default locale is used
- `LOC-UC03` [P2] Admin disables a language so it is no longer selectable (LOC-R09, LOC-R08)
  - Given an active language, when its status is set to zero, then locale resolution skips it

## catalog (CAT) - Sellable products typed as article, bundle, event, group, select or voucher, linked to prices, attributes, media, texts and catalog nodes through typed list entries with positions and date windows.
- **Product**: id, siteid, typeid, code, label, url, dataset, datestart, dateend, instock, status, scale
- **ProductList**: id, parentid, domain, type, refid, position, status, datestart, dateend
- **ProductProperty**: id, parentid, type, code, value, langid
- `CAT-R01` Product types are article (default), bundle, event, group, select and voucher.
- `CAT-R02` Product list types are default, config, variant, hidden, custom, promotion, suggestion and bought-together.
- `CAT-R03` A product references other domains such as price, attribute, media, text and catalog through list entries that carry domain, refid, list type, position, status and optional start and end dates.
- `CAT-R04` List entries are ordered by an integer position so referenced items keep a stable display order.
- `CAT-R05` A product has an availability window (datestart to dateend), an integer status flag, an instock flag and a quantity scale controlling the sellable quantity step.
- `CAT-R06` The dataset field holds serialized configuration data for composite products such as bundle parts or selection options.
- `CAT-R07` The product code is the SKU and is used to look up a product uniquely within its site.
- `CAT-R08` Product properties such as package dimensions attach to the product through typed property entries with code, value and language.
- `CAT-R09` Every product is scoped to a siteid so the same SKU can exist independently per sub-site.
- `CAT-R10` Searching products defaults to the current site level, so subtree sites see their own catalog plus inherited entries according to the configured site mode.

**Stories:**
- `CAT-UC01` [P1] Admin publishes a configurable product with variant and price references (CAT-R01, CAT-R02, CAT-R03, CAT-R04)
  - Given a select product, when variant list entries are added pointing to child products, then each entry keeps its type, refid and position
  - Given price list entries for the product, when they are stored, then they are ordered by position
- `CAT-UC02` [P1] Shopper views only products that are available now (CAT-R05, LOC-R08)
  - Given a product with status 1 and a dateend in the past, when availability is checked, then it is not available
  - Given a product with instock 0, when it is displayed, then it is flagged as out of stock
- `CAT-UC03` [P2] Admin schedules a promotion product for a limited time (CAT-R03, CAT-R04)
  - Given a list entry of type promotion with a datestart tomorrow, when today it is loaded, then the reference is not yet active

## price (PRC) - Price items carrying value, shipping costs, rebate, quantity tier, currency, tax rate(s) and flag, attached to sellable items through typed list entries.
- **Price**: id, siteid, typeid, domain, currencyid, label, quantity, value, costs, rebate, taxrate, taxflag, status
- `PRC-R01` A price item holds type, domain, currency, label, quantity threshold, regular value, shipping costs, rebate, tax rate(s) stored as JSON, tax flag and status.
- `PRC-R02` Value, costs and rebate are stored as decimal strings formatted to the currency precision; a non-numeric value is rejected and an empty value is stored as null.
- `PRC-R03` The quantity field enables quantity-dependent price tiers for the same item.
- `PRC-R04` Tax rates are stored as a JSON encoded map so a price can carry different rates per tax type.
- `PRC-R05` When a currency is configured on the context, default price searches are automatically restricted to that currency.
- `PRC-R06` Two prices are considered equal only when value, costs, rebate, tax flag, tax rates, quantity and currency all match, which lets callers deduplicate price entries.
- `PRC-R07` Price types include default for regular prices plus rebate, payment, cost, value and percent types used for surcharges and discounts in the order pipeline.
- `PRC-R08` Prices attach to products through list entries in the price domain, so one product can expose several price variants by type and quantity.
- `PRC-R09` Every price is scoped to a siteid and defaults to the context site when created.

**Stories:**
- `PRC-UC01` [P1] Admin configures tiered pricing for a product (PRC-R01, PRC-R03, PRC-R08)
  - Given a product, when two price entries with quantity 1 and 10 are added, then both are stored under the price domain of the product lists
  - Given a price entry in EUR while the context currency is USD, when searched with defaults, then it is filtered out
- `PRC-UC02` [P2] System stores an order price snapshot (PRC-R02, PRC-R06)
  - Given a price value of "abc", when it is set, then it is rejected
  - Given two price items differing only in rebate, when compare runs, then they are not equal

## rule (RUL) - Catalog rules that adjust product prices and tax rates when products are loaded, implemented by providers with decorator chains.
- **Rule**: id, siteid, typeid, provider, config, status, pos
- `RUL-R01` Rules are typed catalog rules carrying a provider class name, a configuration map, a status flag and a position controlling evaluation order.
- `RUL-R02` The percent provider requires a numeric percent configuration and adjusts every referenced price of the product by that percentage.
- `RUL-R03` A negative percent adjustment lowers the price value and records the absolute difference as the price rebate so the discount stays visible.
- `RUL-R04` For select-type products the percent provider first applies the adjustment to all default sub-products and then to the product itself.
- `RUL-R05` The taxrate provider overwrites the tax rate of every price referenced by the product, including the prices of its default sub-products.
- `RUL-R06` Decorators such as the category decorator wrap providers to restrict when a rule applies, for example only inside a given catalog category.
- `RUL-R07` Providers declare their backend configuration schema so the admin UI can validate required fields before a rule is saved.
- `RUL-R08` Rules are scoped to a siteid like every other domain item.

**Stories:**
- `RUL-UC01` [P1] Admin creates a 10 percent discount rule for a category (RUL-R01, RUL-R02, RUL-R03, RUL-R06)
  - Given a product priced at 100 referenced by a percent rule of -10, when the rule is applied, then the price value becomes 90 and the rebate is 10
  - Given a select product with two sub-products, when the rule applies, then all three products get adjusted
- `RUL-UC02` [P2] Admin sets a uniform tax rate via a rule (RUL-R05)
  - Given a product with prices at different tax rates, when the taxrate rule applies, then every price carries the configured rate

## order (ORD) - Order aggregate storing the price snapshot, positions, typed addresses and services with attributes and transactions, coupons, and an append-only status log for payment and delivery.
- **Order**: id, siteid, customerid, channel, comment, price, costs, rebate, taxvalue, taxflag, currencyid, languageid, statuspayment, statusdelivery, invoiceno, datepayment, datedelivery, relatedid
- **OrderProduct**: id, orderid, position, productid, productcode, name, quantity, quantityopen, price, attributes
- **OrderAddress**: id, orderid, type, address fields snapshot
- **OrderService**: id, orderid, type, code, price, attributes
- **OrderStatus**: id, orderid, parentid, type, value, mtime
- `ORD-R01` An order stores a denormalized price snapshot with value, costs, rebate, tax value, tax flag, currency and language so later catalog changes never alter the order.
- `ORD-R02` Payment status values are unfinished -1, deleted 0, canceled 1, refused 2, refund 3, pending 4, authorized 5, received 6 and transferred 7.
- `ORD-R03` Delivery status values are unfinished -1, deleted 0, pending 1, progress 2, dispatched 3, delivered 4, lost 5, refused 6 and returned 7.
- `ORD-R04` Orders are created with unfinished payment and delivery statuses until a provider or operator confirms them.
- `ORD-R05` When an order without an invoice number reaches payment status pending or higher, the site invoice counter is incremented inside a serializable transaction and the previous value becomes the invoice number; a deadlock retries the allocation once.
- `ORD-R06` Saving an order persists its dependent items together, namely status entries, addresses, services with attributes and transactions, product positions and coupons.
- `ORD-R07` Order addresses are typed payment or delivery and store a snapshot of the address fields.
- `ORD-R08` Order services are typed payment or delivery, carry their own price and rebate, attribute items and payment transactions.
- `ORD-R09` Order products keep an explicit position, the product code and name snapshot, quantity and quantityOpen for the not yet delivered or canceled remainder, plus their own price and attribute selections.
- `ORD-R10` Changing payment or delivery status appends an entry to the order status log typed status-payment or status-delivery; status entries support a parentid hierarchy for substates.
- `ORD-R11` Orders with payment status pending or higher, plus unfinished orders younger than the configured window (default 24 hours), count as reserved so coupon codes and free products cannot be redeemed twice.
- `ORD-R12` Order searches default to the site subtree level so a sub-site sees orders of itself and its descendants.
- `ORD-R13` An order records the customer id, sales channel, comment, creation dates and optional related order id for follow-up documents.

**Stories:**
- `ORD-UC01` [P1] Customer places an order that becomes payable (ORD-R01, ORD-R02, ORD-R04, ORD-R06, ORD-R09)
  - Given a basket with two products and one payment service, when the order is stored, then it has product positions, a payment service with attributes and unfinished statuses
  - Given the stored order, when its payment status is read later, then the price snapshot is unchanged even if catalog prices changed
- `ORD-UC02` [P1] System assigns an invoice number once payment is pending (ORD-R05, LOC-R06)
  - Given a site whose invoice counter is 41, when an order reaches status pending, then it gets invoice number 41 and the counter becomes 42
  - Given an order still unfinished, when it is saved, then no invoice number is allocated
- `ORD-UC03` [P1] Operator updates delivery status and the change is logged (ORD-R03, ORD-R10)
  - Given an order in delivery progress, when it is marked dispatched, then a status-delivery entry with value 3 is appended
  - Given the order history, when statuses are listed, then each change appears with its type and value
- `ORD-UC04` [P2] Customer redeems a limited coupon code in two orders quickly (ORD-R11, CPO-R08)
  - Given a coupon limited to one redemption, when an unfinished order already used it minutes ago, then a second order within the window cannot redeem it

## coupon (CPO) - Coupon definitions with validity window, status and provider class plus redeemable codes with usage counts, evaluated against the order before it is stored.
- **Coupon**: id, siteid, label, provider, config, datestart, dateend, status
- **CouponCode**: id, parentid, code, count, datestart, dateend, ref
- `CPO-R01` A coupon carries a label, a provider class name, a configuration map, a status flag and optional start and end dates.
- `CPO-R02` Coupon codes belong to a coupon, hold the redeemable string, a remaining count, optional start and end dates and a reference field.
- `CPO-R03` Built-in providers are percent rebate, fixed rebate, present, free shipping, tip, voucher and none.
- `CPO-R04` The percent rebate provider requires a product code and a percentage; it rebates that percentage of the order value plus costs plus rebate, rounded to the configured precision and optional round value.
- `CPO-R05` The fixed rebate provider requires a product code and a per-currency rebate map; it applies only when the order currency matches and caps the rebate at the order sum.
- `CPO-R06` Rebate-style providers add rebate products to the order referencing the configured product code so the discount appears as negative order positions.
- `CPO-R07` Providers declare their backend configuration schema and reject invalid or missing required configuration when updating the order.
- `CPO-R08` A code is checked for availability and redeemability while locked before the order is stored, so concurrent orders cannot exceed the configured redemption count.
- `CPO-R09` Unfinished orders inside the configured time window count as redemptions so a code cannot be reused before the first payment is confirmed.
- `CPO-R10` Coupons and codes are scoped to a siteid.

**Stories:**
- `CPO-UC01` [P1] Customer applies a percent rebate coupon to the basket (CPO-R03, CPO-R04, CPO-R06)
  - Given a coupon with 10 percent rebate on a product code, when applied to an order of 100 plus 5 costs, then a rebate product of 10.50 is added
  - Given the same coupon without a product code configured, when it is applied, then an exception is raised
- `CPO-UC02` [P1] Two customers race to redeem a single-use code (CPO-R08, ORD-R11)
  - Given a code with count 1, when two orders try to redeem it concurrently, then only the first stored order keeps the redemption
- `CPO-UC03` [P2] Admin schedules a coupon for a promotion period (CPO-R01, CPO-R02)
  - Given a coupon with a datestart tomorrow, when a customer tries today, then it is not available

## customer (CUS) - Customer accounts embedding a payment address, carrying profile fields, groups, verification date, status and a write-only password hash.
- **Customer**: id, siteid, code, label, email, status, groups, dateverified, password
- **CustomerAddress**: id, parentid, type, address fields snapshot
- `CUS-R01` A customer embeds a payment address object whose id mirrors the customer id and whose fields are exposed flat on the customer as address1 to address3, postal, city, state, country and telephone data.
- `CUS-R02` Customer profile fields include code, label, salutation, company, vat id, title, first and last name, email, website, mobile, fax, birthday and geo coordinates.
- `CUS-R03` A customer is available only when its status is positive on top of the generic availability checks.
- `CUS-R04` Customers can belong to groups stored as a list of group ids used for segmentation and pricing.
- `CUS-R05` The password is stored as a private hash and is never serialized to JSON output.
- `CUS-R06` dateverified records when the customer account was verified and remains null until then.
- `CUS-R07` Customer code acts as the login name and may fall back to the email address.
- `CUS-R08` The isSuper flag marks a customer as super user when provided by the surrounding context.
- `CUS-R09` Every customer is scoped to a siteid and defaults to the context site when created.

**Stories:**
- `CUS-UC01` [P1] Customer registers with billing details (CUS-R01, CUS-R02, CUS-R05, CUS-R09)
  - Given registration data with address fields, when the customer is saved, then the payment address carries the same id as the customer
  - Given the customer is serialized, when the output is inspected, then no password hash is present
- `CUS-UC02` [P1] Disabled customer cannot log in or check out (CUS-R03, CUS-R07)
  - Given a customer with status 0, when availability is checked, then it reports unavailable
- `CUS-UC03` [P2] Admin assigns a customer to a group for targeted pricing (CUS-R04)
  - Given a group id, when it is added to the customer groups, then the customer carries the group reference

## Non-functional
- `NF01` Every persisted item carries a siteid taken from the current context site and searches are restricted to a configurable site level (single site, path, subtree or all sites).
- `NF02` Monetary values are stored and compared as formatted decimal strings at the currency precision; price comparisons cover value, costs, rebate, tax rates, quantity and currency.
- `NF03` Invoice number allocation runs in a serializable transaction on the site row, retrying once on deadlock, so concurrent orders of one site never share a number.
- `NF04` Order and basket writes persist the aggregate and its dependent items (addresses, services, products, coupons, statuses) together through the manager save path.
- `NF05` Item availability combines a positive status flag with optional start/end date windows and, for the site node, a status greater than zero.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes aimeos/aimeos-core at commit 8d7ab736e8eeef93184eae3cb1c7055675297a70 on master, the domain library used by the aimeos/aimeos Laravel application at commit 978bd6161f5a8a27f65b9895a1fbbb65d846058a.
- `A02` Coverage targets the MShop domain layer; basket building, plugin execution and provider implementations live in controller and extension packages outside this extraction.
- `A03` Permission lists describe the operations each actor performs through the managers; the core library itself enforces site scoping rather than role checks.

## Constraints
- **team**: Aimeos core team and community; MIT-licensed domain library
- **deadline**: na: ongoing open-source project
- **budget_monthly**: na: open-source library, no hosted service
- **infra_allowed**: ['MySQL as the default Laravel database connection', 'PostgreSQL or SQLite through Laravel database adapters', 'single-node PHP-FPM or Laravel application server']
- **infra_forbidden**: ['external message queue or cache required for domain correctness', 'shared catalog without siteid scoping']

## Technical plan
- **language**: PHP 8 with the Laravel application framework
- **backend**: MShop domain managers in aimeos-core exposing CRUD, search and validation per domain
- **database**: MySQL by default; PostgreSQL and SQLite through Laravel database adapters
- **tenancy**: siteid column on every item with configurable site-level search restriction (NF01)
- **money**: decimal strings formatted at currency precision, never floats (NF02)
- **concurrency**: serializable invoice-number allocation on the site row (NF03)
- **integration**: in-process manager calls and plugin/provider extension points; no message bus in scope
- `D01` Every persisted item carries siteid and searches are restricted by a configurable site level
  - because: NF01 requires multi-site tenancy where catalogs, prices, orders and coupons are scoped per site
  - rejected: one global catalog shared by all sites, or a separate schema per site
  - accepted_loss: every query and write pays a site filter plus a denormalized siteid column
  - revisit_when: cross-site reporting or site counts outgrow row-level siteid scoping
- `D02` Store monetary values as decimal strings formatted at the currency precision
  - because: NF02 forbids float drift in prices, costs, rebates and tax values
  - rejected: float or bare integer minor units without currency-aware formatting
  - accepted_loss: prices need string formatting and parsing on every read and write
  - revisit_when: a currency with non-decimal precision breaks the formatted-string model
- `D03` Allocate invoice numbers in a serializable transaction on the site row, retrying once on deadlock
  - because: NF03 must guarantee unique invoice numbers per site under concurrent orders
  - rejected: auto-increment columns or non-locking counters
  - accepted_loss: invoice allocation serializes on the site row during checkout
  - revisit_when: checkout throughput on a single hot site becomes the bottleneck
- `D04` Model product references as typed list entries (domain, type, refid) instead of per-type join tables
  - because: catalog ProductList lets one product reference media, texts, prices and attributes polymorphically
  - rejected: a dedicated join table for every referenced domain
  - accepted_loss: refid is not a database foreign key; referential integrity stays at the application level
  - revisit_when: orphaned references become a measurable data-quality problem

## Data model
- **Product**: id, siteid, typeid, code, label, url, dataset, datestart, dateend, instock, status, scale
  - siteid -> Site (many-to-one)
  - parentid -> ProductList (one-to-many)
  - parentid -> ProductProperty (one-to-many)
- **ProductList**: id, parentid, domain, type, refid, position, status, datestart, dateend
  - parentid -> Product (many-to-one)
- **ProductProperty**: id, parentid, type, code, value, langid
  - parentid -> Product (many-to-one)
- **Coupon**: id, siteid, label, provider, config, datestart, dateend, status
  - siteid -> Site (many-to-one)
  - parentid -> CouponCode (one-to-many)
- **CouponCode**: id, parentid, code, count, datestart, dateend, ref
  - parentid -> Coupon (many-to-one)
- **Customer**: id, siteid, code, label, email, status, groups, dateverified, password
  - siteid -> Site (many-to-one)
  - parentid -> CustomerAddress (one-to-many)
- **CustomerAddress**: id, parentid, type, address fields snapshot
  - parentid -> Customer (many-to-one)
- **Site**: id, code, label, level, parentid, status, invoiceno, refid, theme, logo, icon
  - parentid -> Site (one-to-many)
- **Language**: id, code, label, status
- **Currency**: id, code, label, status, decimals
- **Locale**: id, siteid, languageid, currencyid, status, position
  - siteid -> Site (many-to-one)
  - languageid -> Language (many-to-one)
  - currencyid -> Currency (many-to-one)
- **Order**: id, siteid, customerid, channel, comment, price, costs, rebate, taxvalue, taxflag, currencyid, languageid, statuspayment, statusdelivery, invoiceno, datepayment, datedelivery, relatedid
  - siteid -> Site (many-to-one)
  - customerid -> Customer (many-to-one)
  - currencyid -> Currency (many-to-one)
  - languageid -> Language (many-to-one)
  - orderid -> OrderProduct (one-to-many)
  - orderid -> OrderAddress (one-to-many)
  - orderid -> OrderService (one-to-many)
  - orderid -> OrderStatus (one-to-many)
- **OrderProduct**: id, orderid, position, productid, productcode, name, quantity, quantityopen, price, attributes
  - orderid -> Order (many-to-one)
  - productid -> Product (many-to-one)
- **OrderAddress**: id, orderid, type, address fields snapshot
  - orderid -> Order (many-to-one)
- **OrderService**: id, orderid, type, code, price, attributes
  - orderid -> Order (many-to-one)
- **OrderStatus**: id, orderid, parentid, type, value, mtime
  - orderid -> Order (many-to-one)
  - parentid -> OrderStatus (one-to-many)
- **Price**: id, siteid, typeid, domain, currencyid, label, quantity, value, costs, rebate, taxrate, taxflag, status
  - siteid -> Site (many-to-one)
  - currencyid -> Currency (many-to-one)
- **Rule**: id, siteid, typeid, provider, config, status, pos
  - siteid -> Site (many-to-one)

## Contracts
- Contract `site_locale_context` [http] locale -> catalog -> price -> rule -> order -> coupon -> customer (LOC-R04, LOC-R05, LOC-R07)
  - idempotency: context resolution is deterministic per site, language and currency with documented fallbacks
- Contract `price_resolution` [http] price -> catalog -> order (PRC-R05, PRC-R06, PRC-R08, CAT-R03)
  - idempotency: price lookups are read-only; equal criteria return the same price item
- Contract `coupon_redemption` [http] coupon -> order (CPO-R08, CPO-R09, ORD-R11)
  - idempotency: codes are locked and remaining counts decremented inside the order save, so retries cannot double-redeem
- Contract `invoice_numbering` [http] order -> locale (ORD-R05, LOC-R06)
  - idempotency: serializable site-row allocation with one deadlock retry yields exactly one number per order

---
Gate status: OK
