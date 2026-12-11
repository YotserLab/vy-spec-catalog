# Spec (generated; do not edit)

**PHP shopping cart where admins manage products, discounts, coupons, customers, orders and tax rules while shoppers build carts, check out as guests or accounts and track order status history.**  (size M)

**Users:** admin: Back-office operator managing catalog, customers, orders, coupons, tax rules, statuses and settings; customer: Registered shopper with an account, saved cart, wishlist, balance and order history; guest: Unauthenticated visitor who can build a cart and place guest orders tracked by an encrypted cookie

**Scope:** product catalog with options, option values, quantity and purchase limits, stock tracking and specials; quantity and group-based product discounts with tier selection and validity windows; coupons with usage limits, minimum totals, login requirement and product or category restrictions; cart lines keyed by product and option set with stock, minimum/maximum and virtual product handling; order build snapshot with address copies, method keys, product details, totals pipeline and currency ratio; configurable order statuses with history log, customer notification flag and invoice numbering; customer accounts with login, groups, per-store saved carts, merge on login, balance transactions and wishlist; tax rates mapped by country and zone to tax classes with exempt groups, thresholds and inclusive pricing

**Out of scope:** admin and storefront UI screens, templates, themes and SEO URL presentation; payment and shipping provider extension implementations; extension/hook/plugin loading mechanics and the extension marketplace; installer, updater, backup and resource manager internals; multi-store administration beyond the per-store cart key already covered

## catalog (CAT) - Products with SKU, pricing, stock and shipping attributes, configurable options with priced values, special prices, quantity discounts, categories, manufacturers and downloads.
- **Product**: id, model, sku, quantity, minimum, maximum, subtract, stock_checkout, stock_status_id, date_available, manufacturer_id, shipping, ship_individually, free_shipping, shipping_price, price, cost, weight, length, width, height, status, tax_class_id, sort_order, call_to_order
- **ProductOption**: id, product_id, type, required
- **ProductOptionValue**: id, product_option_id, option_id, quantity, subtract, price, price_prefix
- **ProductSpecial**: id, product_id, customer_group_id, quantity, priority, price_prefix, price, date_start, date_end
- **ProductDiscount**: id, product_id, customer_group_id, quantity, priority, price_prefix, price, date_start, date_end
- **Category**: id, parent_id, status
- `CAT-R01` A product carries model, SKU, location, stock quantity, minimum and maximum purchase quantities, a call-to-order flag, subtract flag, stock checkout flag, stock status, availability date, manufacturer, shipping flags, shipping price, price, cost, weight, dimensions, status, tax class and sort order.
- `CAT-R02` Product options attach typed option sets to a product and each option value can carry its own quantity, subtract flag, price and price prefix, allowing variants to adjust stock and price independently.
- `CAT-R03` A product special is a time-windowed price per customer group with a quantity threshold, priority and a price prefix selecting percent, fixed-amount-off or fixed-price semantics.
- `CAT-R04` Product discounts follow the same shape as specials and are selected by the highest quantity tier not exceeding the cart quantity, then lowest priority number, then lowest resulting price.
- `CAT-R05` The price prefix percent subtracts the given percentage of the product price, the delta prefix subtracts a fixed amount, and any other prefix stores an absolute price.
- `CAT-R06` Discount and special windows treat empty dates as unbounded, comparing against the current date.
- `CAT-R07` Categories form a tree through parent_id and products can belong to several categories and manufacturers for navigation and coupon restrictions.
- `CAT-R08` Cloning a product copies its descriptions per language and its option structure into a new product.
- `CAT-R09` Products have a status flag and an availability date controlling storefront visibility.
- `CAT-R10` Ship-individually and free-shipping flags on the product influence shipping cost calculation, and a per-product shipping price can override the default.

**Stories:**
- `CAT-UC01` [P1] Admin creates a product with a size option that changes price and stock (CAT-R01, CAT-R02)
  - Given a product with a required size option, when the shopper selects a value with its own price and quantity, then the cart line prices and stock-check against that option value
  - Given a product with subtract enabled, when stock is insufficient and stock checkout is off, then the item cannot be added
- `CAT-UC02` [P1] Admin schedules a quantity discount for a customer group (CAT-R03, CAT-R04, CAT-R05, CAT-R06)
  - Given discounts at quantity 1 and 10 for the same group, when a cart holds 10 units, then the quantity 10 tier price applies
  - Given a discount whose date_end already passed, when the price is resolved, then it is ignored
- `CAT-UC03` [P2] Admin clones a product for a seasonal variant (CAT-R08)
  - Given an existing product with options, when it is cloned, then the copy keeps descriptions per language and option structure under a new id

## cart (CRT) - Session or customer-persisted cart whose lines are keyed by product and option set, recalculated with stock checks, quantity limits, promotions and virtual products.
- **CartLine**: key, product_id, qty, options
- **VirtualProduct**: key, data
- `CRT-R01` A cart line key is the product id alone when no options are given, or product id plus a hash of the serialized options, so identical option sets merge quantities while different option sets stay separate lines.
- `CRT-R02` Adding a product requires a positive integer quantity; adding the same key again increases the line quantity instead of duplicating it.
- `CRT-R03` Setting a line quantity to zero or a negative value removes the line, and removing any line also clears the stored used balance.
- `CRT-R04` On recalculation each line is rebuilt from the catalog and validated against the product minimum and maximum purchase quantities, recording an error naming the product when violated.
- `CRT-R05` Stock is enforced per option value when the selected values subtract stock, otherwise against the product quantity, unless the product allows checkout without stock.
- `CRT-R06` When no stock-trackable option is selected, the sum of quantities of the same product already in the cart plus the new quantity must not exceed tracked stock.
- `CRT-R07` The unit price prefers quantity and group discounts over the plain product discount, resolved through the promotion engine with the total quantity of that product in the cart.
- `CRT-R08` Virtual products can be added under arbitrary keys for non-stock charges such as deposits or fees and are recalculated and removed independently.
- `CRT-R09` Cart content persists through shopping data keyed by cart and customer session, and for logged-in or unauthenticated customers it is additionally saved serialized per store inside the customer record.
- `CRT-R10` Cart totals are exposed through getSubTotal and getTaxes which aggregate line totals and tax classes before order building.

**Stories:**
- `CRT-UC01` [P1] Shopper adds the same product twice with different sizes (CRT-R01, CRT-R02)
  - Given a product added once without options and once with a size option, when the cart is read, then two separate lines exist
  - Given the same option set added again, when the cart is read, then the existing line quantity increased
- `CRT-UC02` [P1] Shopper exceeds available stock at checkout review (CRT-R05, CRT-R06, CAT-R01)
  - Given a product with stock 5 and subtract enabled, when a cart line requests 6, then stock is reported false and the item cannot be purchased
  - Given stock checkout allowed on the product, when the same request runs, then the stock check is bypassed
- `CRT-UC03` [P2] Shopper updates a line quantity to zero (CRT-R03)
  - Given a cart with a stored used balance, when the last line quantity is set to 0, then the line is removed and the used balance is cleared

## promotion (PRM) - Quantity and group product discounts, special prices and coupons with validity windows, usage limits, minimum totals and product or category restrictions.
- **ProductDiscount**: id, product_id, customer_group_id, quantity, priority, price_prefix, price, date_start, date_end
- **Coupon**: id, code, type, discount, shipping, total, uses_total, uses_customer, logged, status, date_start, date_end
- **CouponProduct**: coupon_id, product_id
- **CouponCategory**: coupon_id, category_id
- `PRM-R01` Product discounts are scoped per product and customer group, carry a quantity threshold, priority, price prefix, value and optional start and end dates.
- `PRM-R02` The applicable discount is the one with the highest quantity threshold not exceeding the cart quantity of that product, then the lowest priority number, then the lowest resulting price.
- `PRM-R03` Discount price prefixes percent and delta compute a reduced unit price while any other prefix yields an absolute price, and results are cached per product, quantity and customer group.
- `PRM-R04` A coupon must exist with status enabled and its current date inside the start and end window where empty dates mean unbounded.
- `PRM-R05` A coupon flagged as logged-in only can be redeemed solely by authenticated customers.
- `PRM-R06` A coupon with a minimum total is rejected when the cart subtotal is below it.
- `PRM-R07` Global usage is counted from orders with a status greater than incomplete; when the count reaches uses_total the coupon is exhausted, and uses_customer applies the same count per customer.
- `PRM-R08` Coupons can be restricted to products and categories; category restrictions expand to all descendant categories and the condition rule requires either any match (OR) or both product and category matches (AND).
- `PRM-R09` Coupon types determine whether the discount reduces the order total, the shipping cost or both, applied through the order totals pipeline.

**Stories:**
- `PRM-UC01` [P1] Shopper applies a valid coupon at checkout (PRM-R04, PRM-R05, PRM-R06, PRM-R07)
  - Given an enabled coupon inside its window and above the minimum total, when a logged-in customer applies it, then it is accepted for the order
  - Given the coupon already used uses_total times in non-incomplete orders, when it is applied again, then it is rejected
- `PRM-UC02` [P1] Coupon restricted to a category tree (PRM-R08)
  - Given a coupon restricted to category electronics with OR rule, when the cart holds a product in a child category, then the coupon applies
  - Given an AND rule coupon requiring both a listed product and category, when only the category matches, then it is rejected
- `PRM-UC03` [P2] Quantity discount kicks in at ten units (PRM-R01, PRM-R02, PRM-R03)
  - Given tiered discounts at quantity 1 and 10, when the cart holds 10 units of the product, then the tier 10 price is used for every unit

## order (ORD) - Order aggregate built from the cart into a denormalized snapshot with address copies, method keys, product rows, totals pipeline entries, coupons, configurable statuses, history and invoice numbering.
- **Order**: id, store_id, customer_id, customer_group_id, order_status_id, firstname, lastname, email, telephone, shipping_fields, payment_fields, shipping_method, payment_method, coupon_id, comment, total, currency, value, language_id, ip, invoice_id, invoice_prefix, date_added
- **OrderProduct**: id, order_id, product_id, name, model, quantity, price, total, tax, weight, dimensions
- **OrderOption**: id, order_product_id, name, value, price
- **OrderTotal**: id, order_id, code, title, value, sort_order
- **OrderHistory**: id, order_id, order_status_id, notify, comment, date_added
- `ORD-R01` Building an order snapshots the store identity, customer identity and group, names, email, telephone, comment, chosen coupon, remote IP, language and currency.
- `ORD-R02` Shipping and payment addresses are copied into shipping_* and payment_* columns; when the order has no shipping, all shipping fields are stored empty.
- `ORD-R03` Shipping and payment methods are stored as display titles plus machine keys parsed from the method id.
- `ORD-R04` Order product rows snapshot name, model, quantity, unit price, line total, computed tax, weight and dimensions, and virtual cart products are included as rows too.
- `ORD-R05` Totals are computed by every enabled total extension executed in ascending configured calculation order, each allowed to mutate the accumulated total data and taxes before the final total is fixed.
- `ORD-R06` The order stores the order-currency total, a converted amount and a currency value ratio guarded against zero or negative totals by falling back to the currency rate or 1.
- `ORD-R07` Guest orders are permitted and store customer id 0, the configured default customer group and the guest form data including instant-messaging protocol fields.
- `ORD-R08` Registered customers order against their profile and selected address books; the telephone falls back to the customer telephone when not provided.
- `ORD-R09` Base order statuses are incomplete 0, pending 1, processing 2, shipped 3, completed 5, canceled 7, denied 8, canceled_reversal 9, failed 10, refunded 11, reversed 12, chargeback 13 and canceled_by_customer 14, and merchants can register additional statuses with unique ids and text keys.
- `ORD-R10` Changing the order status updates the order row and appends an order history entry with the status, an optional notify flag and a tag-stripped comment.
- `ORD-R11` When the history notify flag is set, a status email is sent to the customer in the order language.
- `ORD-R12` Invoice numbers are generated as configured prefix plus MAX(invoice_id) plus one, starting at the configured starting invoice id when no higher number exists.
- `ORD-R13` Deleting order products in the admin restores stock to products or option values according to their subtract flags, reverts per-location stock and removes the stock location rows.
- `ORD-R14` The full order can be deleted, restoring product and option stock the same way before removing the order and its products.

**Stories:**
- `ORD-UC01` [P1] Shopper checks out and the order snapshot is stored (ORD-R01, ORD-R02, ORD-R04, ORD-R05, ORD-R06)
  - Given a cart with products and a coupon, when the order is built, then it stores address copies, method keys, product rows with tax, totals entries and the coupon id
  - Given a guest checkout, when the order is stored, then customer id is 0 and the default group is used
- `ORD-UC02` [P1] Admin changes order status and notifies the customer (ORD-R09, ORD-R10, ORD-R11)
  - Given an order in processing, when the admin sets shipped with notify, then the order status updates, a history row is appended and the customer receives the status email
- `ORD-UC03` [P2] Admin generates the invoice number for a paid order (ORD-R12)
  - Given orders with max invoice id 1042 and prefix INV-, when the invoice is generated, then it becomes INV-1043

## customer (CUS) - Customer accounts with case-insensitive login, approval and status gates, customer groups, per-store serialized carts merged on login, encrypted guest cookies, balance transactions and wishlists.
- **Customer**: id, loginname, email, password, salt, status, approved, customer_group_id, cart, ip
- **CustomerGroup**: id, name, approval
- **CustomerTransaction**: id, customer_id, order_id, type, amount, description, date_added
- `CUS-R01` Login matches the login name case-insensitively and requires status enabled plus approval when approval is configured.
- `CUS-R02` Passwords verify as iterated salted SHA1 hashes, with a legacy MD5-plus-salt comparison kept for migrated stores.
- `CUS-R03` A successful login merges the saved customer cart into the session cart keeping session lines on key conflicts, persists the merged cart and registers an active session.
- `CUS-R04` Customer carts are stored serialized inside the customer record keyed per store id so multi-store accounts keep one cart per store, and saving also updates the customer IP.
- `CUS-R05` Returning guests are recognized through an encrypted cookie holding first name, customer id and script name, valid for one year with httponly and secure flags.
- `CUS-R06` Customer validity is rechecked against status enabled before cart or order operations, covering both logged-in and unauthenticated customer ids.
- `CUS-R07` Account balance equals the sum of credits minus debits in customer transactions, and debit and credit entries record amount, order, type, description and creator.
- `CUS-R08` Customers belong to a group that drives pricing, discounts, tax exemptions and approval requirements.
- `CUS-R09` Wishlists store product ids per customer for later purchase.
- `CUS-R10` Logging out clears the session customer id and group; deleting active sessions can target one session or all sessions of a customer.

**Stories:**
- `CUS-UC01` [P1] Returning customer logs in and keeps both carts (CUS-R01, CUS-R02, CUS-R03, CUS-R04)
  - Given a customer with a saved cart and an active session cart, when login succeeds, then session lines win on conflicts and the merged cart is persisted
  - Given a wrong password or disabled status, when login is attempted, then it fails
- `CUS-UC02` [P1] Guest returns later and is recognized (CUS-R05, CUS-R06)
  - Given a valid encrypted customer cookie, when the guest browses again, then the unauthenticated customer id is restored
  - Given the customer status is disabled, when validity is checked, then it reports invalid
- `CUS-UC03` [P2] Admin credits store balance to a customer (CUS-R07)
  - Given a customer with balance 10, when a credit of 25 is recorded, then the balance becomes 35 and a transaction row stores the details

## tax (TAX) - Tax rates mapped from country and zone to tax classes through prioritized rules, with exempt customer groups, threshold conditions, fixed or percent rates and inclusive price handling.
- **TaxRate**: id, tax_class_id, country_id, zone_id, rate, rate_prefix, threshold, threshold_condition, priority, tax_exempt_groups, status
- **TaxClass**: id, title
- `TAX-R01` Applicable tax rates are resolved by matching the order country and zone against tax rules that map tax classes to rates, ordered by priority.
- `TAX-R02` A rate applies only when its threshold condition compares successfully against the taxable amount; without a condition it always applies.
- `TAX-R03` A rate carrying the fixed-amount prefix adds a flat amount in the default currency per calculation while any other prefix computes the percentage of the amount.
- `TAX-R04` Inclusive prices extract the tax by dividing the amount by 100 plus the rate and multiplying back, keeping the net plus tax equal to the gross.
- `TAX-R05` Calculation is skipped entirely when the customer is flagged tax exempt or belongs to a group listed in the rate's tax_exempt_groups.
- `TAX-R06` The total tax for a line sums the applicable rates of its tax class, and each product row stores its computed tax at order build time.
- `TAX-R07` Tax classes group rates so different product types can carry different tax treatments.
- `TAX-R08` A rate applies when its zone is 0 for all zones or equals the customer zone resolved through the location mapping, and descriptions fall back to the default language when the storefront language lacks one.

**Stories:**
- `TAX-UC01` [P1] Order totals include the right taxes for the shipping country (TAX-R01, TAX-R02, TAX-R06)
  - Given a product in a taxable class shipping to a configured country, when totals are computed, then the matching rates by priority are applied
  - Given a rate whose threshold exceeds the amount, when tax is calculated, then that rate is skipped
- `TAX-UC02` [P1] Tax-exempt customer group pays no tax (TAX-R05)
  - Given a customer in an exempt group, when the tax amount is calculated, then exempt rates contribute zero
- `TAX-UC03` [P2] VAT-inclusive price shows the embedded tax (TAX-R03, TAX-R04)
  - Given a gross price of 119 with a 19 percent inclusive rate, when tax is extracted, then the tax amount is 19 and the net is 100

## Non-functional
- `NF01` Discount and coupon lookups are cached per product, quantity tier and customer group and revalidated against the database on misses.
- `NF02` Order totals are computed by a pipeline of total extensions executed in ascending configured calculation order, each allowed to mutate the accumulated total data and taxes.
- `NF03` Customer carts are stored serialized per store inside the customer record so one account can hold a cart per store in a multi-store installation.
- `NF04` Passwords are stored as iterated salted SHA1 hashes with a legacy MD5 fallback for migrated stores.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes abantecart/abantecart-src at commit 05a12d530ce6b0891b8352aedfd2a6aa4835d57a on master, the canonical source repository for AbanteCart (the abantecart/abantecart name does not exist).
- `A02` Coverage targets core libraries under public_html/core and admin models; storefront controllers and extension implementations are referenced only where they define shared behavior.
- `A03` Permission lists describe operations each actor performs; the application does not enforce a granular permission matrix in the extracted code.

## Constraints
- **team**: AbanteCart open-source community
- **deadline**: na: community project without a delivery deadline
- **budget_monthly**: na: open-source community project without commercial hosting budget
- **infra_allowed**: ['shared-hosting PHP 8.2+', 'Apache/nginx with PHP-FPM', 'MySQL 8 / MariaDB 10.5+', 'single-node deployment']
- **infra_forbidden**: ['PostgreSQL as primary store', 'Redis dependency', 'container-orchestrated multi-node topology']

## Technical plan
- **backend**: PHP 8.2+ custom MVC engine (admin/controller/model + core engine) on Apache/nginx with PHP-FPM
- **storefront**: Mustache-themed storefront under public_html driven by the same PHP runtime
- **admin_ui**: admin/ controller+view panels rendered by the same PHP engine
- **database**: MySQL 8 / MariaDB 10.5+ via PDO
- **integrations**: extension plugins for payment, shipping and tax providers plus Symfony Mailer transports
- `D01` Compute order totals through a pipeline of enabled total extensions executed in ascending configured calculation order
  - because: NF02 requires a deterministic totals pipeline where each extension may mutate accumulated totals and taxes; this mirrors the upstream OpenCart-derived engine
  - rejected: hard-coded subtotal/shipping/tax/total formulas in a single function
  - accepted_loss: extension ordering bugs can silently change totals; mitigated by the configured calculation sort
  - revisit_when: a second totals engine or external tax provider needs to bypass the pipeline
- `D02` Persist per-store serialized carts inside the customer record instead of a separate cart table
  - because: NF03 and upstream design keep one account usable across multiple stores with a cart per store id
  - rejected: a dedicated cart table keyed by session
  - accepted_loss: cart reads require loading the customer row and unserializing PHP data
  - revisit_when: cart size or query patterns outgrow serialized blobs
- `D03` Store passwords as iterated salted SHA1 with a legacy MD5-plus-salt comparison kept for migrated stores
  - because: NF04 preserves upstream hash compatibility so existing customer passwords keep working
  - rejected: immediate bcrypt migration of all stored hashes
  - accepted_loss: SHA1 iterated hashing is weaker than modern KDFs; legacy rows migrate lazily
  - revisit_when: a forced password-reset migration or security audit requires stronger hashing
- `D04` Snapshot addresses, product rows and method keys into the order at build time instead of referencing live records
  - because: ORD-R01 to ORD-R04 require orders to remain immutable when catalog or customer data later changes
  - rejected: order rows that join to live product/customer tables at read time
  - accepted_loss: order history duplicates catalog data and cannot reflect later catalog edits
  - revisit_when: regulatory reporting needs live references to current catalog state

## Data model
- **Product**: id, model, sku, quantity, minimum, maximum, subtract, stock_checkout, stock_status_id, date_available, manufacturer_id, shipping, ship_individually, free_shipping, shipping_price, price, cost, weight, length, width, height, status, tax_class_id, sort_order, call_to_order
  - tax_class_id -> TaxClass (many-to-one)
- **ProductOption**: id, product_id, type, required
  - product_id -> Product (many-to-one)
- **ProductOptionValue**: id, product_option_id, option_id, quantity, subtract, price, price_prefix
  - product_option_id -> ProductOption (many-to-one)
- **ProductSpecial**: id, product_id, customer_group_id, quantity, priority, price_prefix, price, date_start, date_end
  - product_id -> Product (many-to-one)
  - customer_group_id -> CustomerGroup (many-to-one)
- **ProductDiscount**: id, product_id, customer_group_id, quantity, priority, price_prefix, price, date_start, date_end
  - product_id -> Product (many-to-one)
  - customer_group_id -> CustomerGroup (many-to-one)
- **Category**: id, parent_id, status
  - parent_id -> Category (many-to-one)
- **CartLine**: key, product_id, qty, options
  - product_id -> Product (many-to-one)
- **VirtualProduct**: key, data
- **Coupon**: id, code, type, discount, shipping, total, uses_total, uses_customer, logged, status, date_start, date_end
- **CouponProduct**: coupon_id, product_id
  - coupon_id -> Coupon (many-to-one)
  - product_id -> Product (many-to-one)
- **CouponCategory**: coupon_id, category_id
  - coupon_id -> Coupon (many-to-one)
  - category_id -> Category (many-to-one)
- **Order**: id, store_id, customer_id, customer_group_id, order_status_id, firstname, lastname, email, telephone, shipping_fields, payment_fields, shipping_method, payment_method, coupon_id, comment, total, currency, value, language_id, ip, invoice_id, invoice_prefix, date_added
  - customer_id -> Customer (many-to-one)
  - customer_group_id -> CustomerGroup (many-to-one)
  - coupon_id -> Coupon (many-to-one)
- **OrderProduct**: id, order_id, product_id, name, model, quantity, price, total, tax, weight, dimensions
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
- **OrderOption**: id, order_product_id, name, value, price
  - order_product_id -> OrderProduct (many-to-one)
- **OrderTotal**: id, order_id, code, title, value, sort_order
  - order_id -> Order (many-to-one)
- **OrderHistory**: id, order_id, order_status_id, notify, comment, date_added
  - order_id -> Order (many-to-one)
- **Customer**: id, loginname, email, password, salt, status, approved, customer_group_id, cart, ip
  - customer_group_id -> CustomerGroup (many-to-one)
- **CustomerGroup**: id, name, approval
- **CustomerTransaction**: id, customer_id, order_id, type, amount, description, date_added
  - customer_id -> Customer (many-to-one)
  - order_id -> Order (many-to-one)
- **TaxRate**: id, tax_class_id, country_id, zone_id, rate, rate_prefix, threshold, threshold_condition, priority, tax_exempt_groups, status
  - tax_class_id -> TaxClass (many-to-one)
- **TaxClass**: id, title

## Contracts
- Contract `storefront_cart_flow` [http] cart -> catalog -> promotion -> tax -> customer (CRT-R01, CRT-R04, CRT-R07, CRT-R09, CAT-R01, CAT-R07, PRM-R01, TAX-R01, CUS-R06)
- Contract `checkout_order_build` [http] order -> cart -> customer -> promotion -> tax (ORD-R01, ORD-R04, ORD-R05, ORD-R07, ORD-R10, CRT-R10, PRM-R05, TAX-R02)
- Contract `coupon_validation` [http] promotion -> cart -> order (PRM-R01, PRM-R02, PRM-R03, PRM-R04, ORD-R11)
- Contract `customer_auth_and_cart_merge` [http] customer -> cart -> order (CUS-R01, CUS-R03, CUS-R05, CUS-R06, ORD-R07, ORD-R08)
- Contract `admin_catalog_management` [http] catalog -> cart -> promotion (CAT-R01, CAT-R02, CAT-R03, CAT-R04, CAT-R08, CAT-R09)

---
Gate status: OK
