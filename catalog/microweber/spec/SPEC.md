# Spec (generated; do not edit)

**Modular Laravel CMS where merchants build pages and run a shop with session carts, coupons, payment gateways, orders and per-module settings.**  (size M)

**Users:** admin: Site administrator who manages content, shop settings, modules, users and orders; customer: Registered shopper with an account, addresses and order history; guest: Unauthenticated visitor who can browse, fill a session cart and check out; module_developer: Developer who registers controllers, settings components and install hooks for modules

**Scope:** product catalog as content records with price, stock quantity, special price and variants; session cart items, quantities, totals, taxes and coupon discounts; checkout flow, payment gateway selection, order creation and payment confirmation; order listing, statuses, paid flag, stock deduction and admin notifications; content pages with hierarchy, positions, active/deleted flags and login requirements; user accounts, admin flag, customers, addresses and brute-force login throttling; module registry, install/uninstall lifecycle and per-module settings options

**Out of scope:** payment gateway provider implementations and their notify/return scripts; shipping provider implementations and rate calculation internals; tax provider implementations beyond the calculated tax amount on orders; live-edit drag-and-drop UI mechanics and template rendering; REST API serialization, OpenAPI spec maintenance and frontend Livewire components; marketplace, blog editorial workflow and multilanguage internals; installer wizard and update/backup subsystems

## shop (SHP) - Product catalog stored as content, prices and stock fields, session cart items, totals, taxes and coupon discounts.
- **Product**: id, title, content_type, subtype, is_active, is_deleted, parent, price, special_price, qty, sell_oos, max_qty_per_order, sku
- **ProductVariant**: id, parent, title, options
- **CartItem**: id, session_id, order_id, order_completed, for_checkout, rel_type, rel_id, qty, price
- **Coupon**: id, coupon_code, discount_type, discount_value, total_amount, uses_per_coupon, uses_per_customer, is_active
- **CouponLog**: id, coupon_code, customer_email, customer_ip, uses_count
- `SHP-R01` A product is a content record of product type whose sellable price, stock quantity, special price and SKU are stored as content data fields.
- `SHP-R02` The qty content field value nolimit means unlimited stock; any other numeric value is the available quantity.
- `SHP-R03` A product is in stock when sell_oos is enabled, qty is unset or nolimit, or qty is greater than zero.
- `SHP-R04` A special_price lower than price produces a positive integer discount percentage.
- `SHP-R05` Cart items belong to a session_id and are linked to an order_id and flagged order_completed and for_checkout.
- `SHP-R06` Updating cart quantity requires an integer qty of at least 1, never exceeds max_qty_per_order and never exceeds available stock.
- `SHP-R07` Cart total sums item price times quantity, taxes are calculated separately by the tax manager and coupon discounts reduce the payable amount.
- `SHP-R08` A coupon applies only when shop coupons are enabled, the code exists, the cart is non-empty, cart total meets the coupon minimum total_amount and both use limits are not exceeded.
- `SHP-R09` Coupon discount_type percentage or fixed determines how discount_value reduces the cart total, and usage is logged per coupon code and customer IP.
- `SHP-R10` Removing or updating a cart item is scoped to the current session unless the actor is an admin.
- `SHP-R11` Removing a cart item returns the updated cart sum and total item quantity.
- `SHP-R12` Cart sum with amount flag returns the monetary total while without it returns the summed item quantities.
- `SHP-R13` Product variants are child records of a parent product identified by parent id.
- `SHP-R14` Offers link additional price fields to a product so merchants can present multiple price options.
- `SHP-R15` Emptying the cart deletes the session cart rows and clearing caches follows every cart or order write.

**Stories:**
- `SHP-UC01` [P1] Guest adds a product to the session cart and updates quantity (SHP-R05, SHP-R06, SHP-R12)
  - Given a guest session, when a product is added, then a cart row exists with the session_id, price and qty
  - Given a cart item, when qty is updated to 3, then the row qty becomes 3 and cart totals reflect price times quantity
  - Given qty 0 or missing, when update is attempted, then it is rejected as invalid quantity
- `SHP-UC02` [P1] Customer applies a valid coupon to a qualifying cart (SHP-R08, SHP-R09)
  - Given coupons enabled and a valid code, when cart total meets the minimum, then the coupon is stored in session with discount type and value
  - Given the coupon uses_per_coupon limit is reached, when applied, then it fails with coupon expired
  - Given an empty cart, when the coupon is applied, then it fails because the cart is empty
- `SHP-UC03` [P1] Customer checks stock limits while shopping (SHP-R02, SHP-R03, SHP-R06)
  - Given a product with qty 5, when cart qty is updated above 5, then the update is rejected with not enough items in stock
  - Given a product with qty nolimit or sell_oos enabled, when evaluated, then it is always in stock
- `SHP-UC04` [P2] Merchant manages products, special prices and variants (SHP-R01, SHP-R04, SHP-R13, SHP-R14)
  - Given a product with price 100 and special_price 80, when discount percentage is computed, then it returns 20
  - Given a parent product, when variants are listed, then each variant references the parent id
- `SHP-UC05` [P2] Guest removes an item from their own cart (SHP-R10, SHP-R11)
  - Given a cart item in the guest session, when removed, then the row is deleted and updated sum and quantity are returned
  - Given another session cart id, when removal is attempted, then the item is not found for this session

## orders (ORD) - Order creation from session cart, checkout submission, payment gateway flow, paid marking, stock deduction and order administration.
- **Order**: id, email, first_name, last_name, country, city, state, zip, address, address2, phone, amount, payment_amount, payment_shipping, shipping, taxes_amount, discount_type, discount_value, currency, payment_currency, transaction_id, payment_gw, shipping_service, order_status, order_completed, is_paid, is_completed, payment_verify_token, user_ip, created_by
- **Shipping**: id, order_id, shipping_method, cost
- `ORD-R01` Placing an order requires an active user session id and stores contact, address, amount, shipping, tax, discount, currency and gateway fields on the order row.
- `ORD-R02` Order input is recursively trimmed, stripped of tags and passed through xss cleaning before persistence.
- `ORD-R03` Order creation and cart relinking run inside a database transaction that assigns every incomplete session cart row to the new order id.
- `ORD-R04` When order_completed is set, cart rows are flagged completed, cart and order caches are cleared and order events are published.
- `ORD-R05` Marking an order paid sets is_paid to 1, publishes an order paid event and deducts purchased quantities from product stock fields.
- `ORD-R06` Choosing payment gateway none completes the order immediately with is_paid equal to 0.
- `ORD-R07` A payment gateway that is not activated is rejected with a no such payment gateway error.
- `ORD-R08` Gateway return handling verifies the payment_verify_token and encrypted _vkey_url parameter before marking the order paid.
- `ORD-R09` The IPN endpoint locates an order by payment_verify_token plus order id or transaction id and delegates verification to the gateway notify script.
- `ORD-R10` Order status values are new, completed and pending while payment statuses are pending, completed and refunded.
- `ORD-R11` The count of new orders counts rows with order_status new and order_completed equal to 1.
- `ORD-R12` Deleting an order requires admin rights, removes the order row and its cart items, and publishes a delete event.
- `ORD-R13` Stock deduction decrements each product qty field by ordered quantity, floors at zero and notifies all admin users when stock reaches zero.
- `ORD-R14` Shipping cost is resolved through the configured shipping provider, defaulting to the default provider and falling back to zero when invalid.
- `ORD-R15` Order amount is the formatted cart total while payment_amount defaults to that amount and payment_shipping mirrors the shipping cost.

**Stories:**
- `ORD-UC01` [P1] Guest checks out and places an order from the session cart (ORD-R01, ORD-R02, ORD-R03, ORD-R04)
  - Given a session cart with items, when checkout submits valid data, then an order row is created and all cart rows are linked to it
  - Given malicious markup in fields, when the order is placed, then input is stripped and cleaned before saving
  - Given no session id, when place_order runs, then it returns the falsy session id without creating an order
- `ORD-UC02` [P1] Customer pays through a payment gateway and order is marked paid (ORD-R05, ORD-R08, ORD-R13)
  - Given an order awaiting payment, when the gateway return confirms payment, then is_paid becomes 1 and product quantities are deducted
  - Given a forged return URL without valid token, when handled, then the order is not marked paid
  - Given a product whose stock reaches zero, when deduction runs, then all admin users receive an out-of-stock notification
- `ORD-UC03` [P1] Customer chooses no-payment checkout (ORD-R06)
  - Given payment gateway none, when checkout completes, then the order is created with order_completed set and is_paid equal to 0
- `ORD-UC04` [P2] Payment gateway sends IPN notification (ORD-R09, ORD-R10)
  - Given a valid payment_verify_token and order id, when the IPN endpoint runs, then the matching order is updated by the gateway script
  - Given an unknown token, when IPN runs, then it returns an order completed or expired error
- `ORD-UC05` [P2] Admin reviews and deletes orders (ORD-R10, ORD-R11, ORD-R12)
  - Given completed orders with status new, when the admin count runs, then only order_completed rows with status new are counted
  - Given an admin request, when an order is deleted, then the order and its cart rows are removed
  - Given a non-admin API call, when delete is attempted, then it returns a not logged in as admin error

## content (CNT) - Unified content model for pages, posts and products, hierarchy, ordering, active and deleted flags, custom data fields and login requirements.
- **Content**: id, title, url, content, content_body, content_type, subtype, subtype_value, parent, position, is_home, is_shop, is_active, is_deleted, require_login, layout_file, active_site_template, created_by, content_meta_title, content_meta_keywords, description
- **ContentData**: id, content_id, field_name, field_value, field_type
- **Menu**: id, title, location
- `CNT-R01` Content records carry a content_type such as page, post or product plus subtype fields distinguishing their role.
- `CNT-R02` Active content requires is_active equal to 1 and is_deleted null or 0; trashed content has is_deleted equal to 1.
- `CNT-R03` Exactly one content record can be flagged is_home as the site homepage.
- `CNT-R04` Content forms a parent-child tree where a record cannot be its own parent and children get ordered positions.
- `CNT-R05` Content titles, URLs and bodies are translatable fields stored per language.
- `CNT-R06` Arbitrary custom fields are stored as content data rows keyed by field_name and content_id.
- `CNT-R07` Content flagged require_login is only visible to authenticated users.
- `CNT-R08` Soft-deleting content sets is_deleted rather than removing the row, preserving the record for restoration.
- `CNT-R09` SEO metadata fields content_meta_title, content_meta_keywords and description are stored on the content record.
- `CNT-R10` Pages default to content_type page when created through page helpers.
- `CNT-R11` Content can be scoped to a site template through active_site_template and rendered with a layout_file.
- `CNT-R12` Related content records link items with an explicit position ordering.
- `CNT-R13` Only admin users may create, update, delete or reorder content records.
- `CNT-R14` Searching content matches across title, content, body, description, url and meta fields.

**Stories:**
- `CNT-UC01` [P1] Admin creates and publishes a page (CNT-R01, CNT-R02, CNT-R10)
  - Given admin access, when a page is created with content_type page, then it is stored active and not deleted by default
  - Given is_active set to 0, when public listing runs, then the page is excluded from active scope
- `CNT-UC02` [P1] Admin organizes pages in a hierarchy (CNT-R04, CNT-R03)
  - Given a parent page, when a child is created with parent id, then it appears under the parent with an ordered position
  - Given a record set as its own parent, when saved, then validation rejects it
  - Given a new homepage, when flagged is_home, then it becomes the single homepage record
- `CNT-UC03` [P2] Admin stores custom fields on content (CNT-R06, CNT-R09)
  - Given a product content record, when price and qty fields are saved, then content data rows exist keyed by field name
  - Given meta title and keywords, when saved, then they persist on the content record for SEO output
- `CNT-UC04` [P2] Visitor views login-protected content (CNT-R07, CNT-R02)
  - Given content with require_login enabled, when a guest requests it, then access is denied
  - Given a logged-in customer, when the same content is requested, then it is visible
- `CNT-UC05` [P3] Admin trashes and restores content (CNT-R08, CNT-R13)
  - Given an admin deleting content, when saved, then is_deleted becomes 1 and the row remains
  - Given a non-admin, when delete is attempted, then it is rejected

## users (USR) - User accounts with admin flag, customers and addresses, login throttling by IP, roles and session identity.
- **User**: id, username, email, password, is_active, is_admin, role, first_name, last_name, last_login_at, api_key
- **Customer**: id, user_id, first_name, last_name, email, phone
- **Address**: id, customer_id, address, city, state, zip, country
- **Role**: id, name, description
- `USR-R01` A user defaults to is_active 1 and is_admin 0; the admin flag grants full administrative rights.
- `USR-R02` Login accepts username or email with password or pre-hashed password and establishes a session on success.
- `USR-R03` After 5 failed login attempts from an IP within one minute, further attempts are blocked for one minute.
- `USR-R04` More than 25 failed attempts within ten minutes blocks the IP for ten minutes.
- `USR-R05` More than 100 failed attempts within fifteen minutes on the server remote address blocks for fifteen minutes.
- `USR-R06` Failed login attempts are recorded as login_failed log entries keyed by user IP.
- `USR-R07` Successful login clears prior failed attempt logs for the IP and updates last login time.
- `USR-R08` A customer record links to a user and stores name, email and phone for shop buyers.
- `USR-R09` Customers can store multiple addresses used to prefill checkout fields.
- `USR-R10` Only admin users may assign or change the is_admin flag and manage other users.
- `USR-R11` Roles group permissions and are manageable only by admins.
- `USR-R12` Session identity provides the session_id used to scope carts, orders and checkout.
- `USR-R13` The admin check returns false when the application is not installed or no user is authenticated.
- `USR-R14` Passwords are hashed through the user password mutator before storage.

**Stories:**
- `USR-UC01` [P1] Visitor logs in with username and password (USR-R02, USR-R12, USR-R14)
  - Given valid credentials, when login runs, then a session is established and last login time updates
  - Given an invalid password, when login runs, then a failed attempt is logged against the IP
- `USR-UC02` [P1] Brute-force login attempts are throttled (USR-R03, USR-R04, USR-R05, USR-R06)
  - Given 5 failed attempts in the last minute, when another login is attempted, then it is blocked for 1 minute
  - Given more than 25 failures in ten minutes, when login is attempted, then it is blocked for 10 minutes
  - Given more than 100 failures in fifteen minutes on REMOTE_ADDR, when login is attempted, then it is blocked for 15 minutes
- `USR-UC03` [P1] Admin manages users and promotes an admin (USR-R01, USR-R10, USR-R13)
  - Given an admin session, when a user is saved with is_admin 1, then the flag persists
  - Given a non-admin, when attempting to set is_admin, then it is rejected
  - Given no authenticated user, when is_admin is checked, then it returns false
- `USR-UC04` [P2] Customer manages addresses for checkout (USR-R08, USR-R09)
  - Given a registered customer, when an address is saved, then it is linked to the customer record
  - Given checkout, when contact data is submitted, then customer addresses can prefill the fields
- `USR-UC05` [P2] Successful login clears throttling (USR-R07)
  - Given prior failed attempts, when a successful login occurs, then failed attempt logs for the IP are cleared

## modules (MOD) - Module registry, discovery by scanning, install and uninstall lifecycle, module settings components and module-scoped options.
- **Module**: id, name, module, type, as_element, installed, is_system, ui, ui_admin, categories, settings, parent_id, icon, description
- **ModuleTemplate**: id, title, content
- **Option**: id, option_key, option_value, option_group
- `MOD-R01` Modules are discovered by scanning module directories and stored with name, module path, type, ui flags, categories and settings.
- `MOD-R02` A module is considered installed only when its record has installed equal to 1; admin suffixes resolve to the root module.
- `MOD-R03` Installing a module runs its config on_install function when defined and marks it installed.
- `MOD-R04` Uninstalling a module removes its installed flag and runs cleanup hooks.
- `MOD-R05` Module admin settings are registered per module through settings components and resolved by module name.
- `MOD-R06` Skin-specific settings components are registered per module and skin name.
- `MOD-R07` Module-scoped options store key-value settings such as shop toggles under an option group.
- `MOD-R08` Reordering modules requires admin rights and updates module positions.
- `MOD-R09` Module templates can be saved and deleted to reproduce module configurations.
- `MOD-R10` Modules can be loaded by name to render their output with formatted attributes.
- `MOD-R11` System modules cannot be uninstalled through the regular uninstall flow.
- `MOD-R12` Deleting a module removes its record and clears related module data.

**Stories:**
- `MOD-UC01` [P1] Admin installs a module from the registry (MOD-R01, MOD-R02, MOD-R03)
  - Given a scanned module directory, when the scan runs, then a module record exists describing it
  - Given a module with an on_install hook, when install runs, then the hook executes and installed becomes 1
  - Given an uninstalled module, when is_installed is checked, then it returns false
- `MOD-UC02` [P1] Admin configures module settings (MOD-R05, MOD-R06, MOD-R07)
  - Given a registered settings component, when admin opens module settings, then the component renders for that module
  - Given a shop option like enable_coupons, when read through the option manager, then it returns the stored group value
- `MOD-UC03` [P2] Admin uninstalls a module (MOD-R04, MOD-R11)
  - Given an installed non-system module, when uninstall runs, then the installed flag is cleared and cleanup runs
  - Given a system module, when uninstall is attempted, then it is not removed through the normal flow
- `MOD-UC04` [P2] Admin saves a module configuration as a template (MOD-R09)
  - Given a configured module set, when saved as template, then a template record stores the configuration
  - Given a template, when deleted, then the saved module template is removed
- `MOD-UC05` [P3] Frontend renders a module by name (MOD-R10)
  - Given an installed module, when loaded with attributes, then its rendered output is returned with formatted attribute values

## Non-functional
- `NF01` Prices, totals and tax amounts are floating-point values formatted to two decimals before storage on orders.
- `NF02` Cart and order mutations that span multiple rows run inside database transactions.
- `NF03` Cached aggregates for cart and orders are explicitly invalidated after writes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream microweber/microweber at commit 585df2adb20c536f43a66508cf8ab1f9d0b3f787 on the master branch, covering the core packages and the shop module.
- `A02` Checkout is treated as a single submission flow with shipping method, payment gateway and contact data collected together, matching the extracted CheckoutManager behavior.
- `A03` Shop settings are stored as module-scoped options (for example enable_coupons, enable_taxes, currency) read through the option manager.

## Constraints
- **team**: na: open-source project maintained by Microweber contributors
- **deadline**: na: rolling open-source maintenance
- **budget_monthly**: na: PHP shared-hosting friendly deployment with no mandated spend
- **infra_allowed**: ['php 8.4+', 'mysql or mariadb', 'apache or nginx web server']
- **infra_forbidden**: []

## Technical plan
- **backend**: PHP Laravel modular CMS (MicroweberPackages modules on Laravel)
- **database**: MySQL/MariaDB via Laravel Eloquent
- **frontend**: Blade/Livewire admin and storefront templates
- **shop**: Session-scoped cart rows on shared content/cart tables
- **integrations**: Pluggable payment, shipping and tax providers resolved through managers
- `D01` Products, pages and orders share the generic content/cart tables instead of dedicated shop tables
  - because: SHP-R01 stores price, stock and SKU as content data fields so the CMS page builder and shop reuse one record model.
  - rejected: Dedicated product/order schemas would duplicate the content hierarchy and field system.
  - accepted_loss: Sellable attributes live in key-value content data rows, not typed columns.
  - revisit_when: Catalog size or query complexity demands a normalized shop schema.
- `D02` Payment confirmation is asynchronous and token-verified via payment_verify_token plus an encrypted _vkey_url
  - because: ORD-R08 and ORD-R09 require gateway return URLs and IPN callbacks to prove order ownership before marking paid.
  - rejected: Trusting the gateway redirect alone allows forged payment confirmations.
  - accepted_loss: Order payment state is eventually consistent with gateway callbacks.
  - revisit_when: A synchronous payment API replaces redirect/IPN flows.
- `D03` Stock deduction happens only when an order is marked paid, flooring at zero
  - because: ORD-R13 ties inventory changes to payment confirmation, not order placement.
  - rejected: Deducting at checkout would leak stock for unpaid orders.
  - accepted_loss: Concurrent checkouts can oversell until payment confirms.
  - revisit_when: Merchants require reservation-style stock holds.
- `D04` Login abuse is throttled by counting login_failed log entries per IP with escalating windows (USR-R03 to USR-R05)

## Data model
- **Content**: id: int pk, title: string, url: string, content: text, content_body: text, content_type: string, subtype: string, subtype_value: string, parent: int fk nullable, position: int, is_home: boolean, is_shop: boolean, is_active: boolean, is_deleted: boolean, require_login: boolean, layout_file: string, active_site_template: string, created_by: int fk, content_meta_title: string, content_meta_keywords: string, description: text
  - parent -> Content (many-to-one)
  - content_id -> ContentData (one-to-many)
  - id -> Product (one-to-one)
  - created_by -> User (many-to-one)
- **ContentData**: id: int pk, content_id: int fk, field_name: string, field_value: text, field_type: string
  - content_id -> Content (many-to-one)
- **Menu**: id: int pk, title: string, location: string
- **Module**: id: int pk, name: string, module: string path, type: string, as_element: boolean, installed: boolean, is_system: boolean, ui: string, ui_admin: string, categories: json, settings: json, parent_id: int fk nullable, icon: string, description: text
  - parent_id -> Module (many-to-one)
  - module_id -> ModuleTemplate (one-to-many)
  - option_group -> Option (one-to-many)
- **ModuleTemplate**: id: int pk, title: string, content: json
- **Option**: id: int pk, option_key: string, option_value: text, option_group: string
- **Order**: id: int pk, email: string, first_name: string, last_name: string, country: string, city: string, state: string, zip: string, address: string, address2: string, phone: string, amount: decimal, payment_amount: decimal, payment_shipping: decimal, shipping: decimal, taxes_amount: decimal, discount_type: string, discount_value: decimal, currency: string, payment_currency: string, transaction_id: string, payment_gw: string, shipping_service: string, order_status: enum new|completed|pending, order_completed: boolean, is_paid: boolean, is_completed: boolean, payment_verify_token: string, user_ip: string, created_by: int fk
  - order_id -> Shipping (one-to-many)
  - order_id -> CartItem (one-to-many)
  - created_by -> User (many-to-one)
- **Shipping**: id: int pk, order_id: int fk, shipping_method: string, cost: decimal
  - order_id -> Order (many-to-one)
- **Product**: id: int pk (content id), title: string, content_type: string, subtype: string, is_active: boolean, is_deleted: boolean, parent: int fk, price: decimal, special_price: decimal, qty: int|string nolimit, sell_oos: boolean, max_qty_per_order: int, sku: string
  - id -> Content (one-to-one)
  - parent -> ProductVariant (one-to-many)
  - rel_id -> CartItem (one-to-many)
  - coupon_code -> CouponLog (one-to-many)
- **ProductVariant**: id: int pk, parent: int fk, title: string, options: json
  - parent -> Product (many-to-one)
- **CartItem**: id: int pk, session_id: string, order_id: int fk nullable, order_completed: boolean, for_checkout: boolean, rel_type: string, rel_id: int, qty: int, price: decimal
  - order_id -> Order (many-to-one)
  - rel_id -> Product (many-to-one)
- **Coupon**: id: int pk, coupon_code: string, discount_type: enum percentage|fixed, discount_value: decimal, total_amount: decimal, uses_per_coupon: int, uses_per_customer: int, is_active: boolean
  - coupon_code -> CouponLog (one-to-many)
- **CouponLog**: id: int pk, coupon_code: string, customer_email: string, customer_ip: string, uses_count: int
  - coupon_code -> Coupon (many-to-one)
- **User**: id: int pk, username: string, email: string, password: string hashed, is_active: boolean, is_admin: boolean, role: int fk, first_name: string, last_name: string, last_login_at: timestamp, api_key: string
  - role -> Role (many-to-one)
  - user_id -> Customer (one-to-many)
  - created_by -> Order (one-to-many)
  - created_by -> Content (one-to-many)
- **Customer**: id: int pk, user_id: int fk, first_name: string, last_name: string, email: string, phone: string
  - user_id -> User (many-to-one)
  - customer_id -> Address (one-to-many)
- **Address**: id: int pk, customer_id: int fk, address: string, city: string, state: string, zip: string, country: string
  - customer_id -> Customer (many-to-one)
- **Role**: id: int pk, name: string, description: string
  - role -> User (one-to-many)

## Contracts
- Contract `checkout_submit` [http] shop -> orders -> users (ORD-R01, ORD-R02, ORD-R03, SHP-R05, SHP-R07, USR-R12)
  - idempotency: Order creation and cart relinking run in one transaction assigning every incomplete session cart row to the new order id
- Contract `order_payment_confirmation` [http] payment-gateway -> orders (ORD-R08, ORD-R09, ORD-R10, ORD-R05)
  - idempotency: Return URLs carry payment_verify_token plus encrypted _vkey_url; the IPN endpoint matches order by token and transaction id before marking paid
- Contract `payment_gateway_return` [http] orders -> payment-gateway (ORD-R06, ORD-R07, ORD-R15)
  - idempotency: Gateway selection is validated per order; a non-activated gateway is rejected
- Contract `coupon_validation` [http] shop -> orders (SHP-R08, SHP-R09)
  - idempotency: Coupons apply only when enabled, the code exists, the cart is non-empty, the minimum total is met and both use limits allow it
- Contract `stock_deduction` [job] orders -> shop (ORD-R05, ORD-R13, SHP-R02, SHP-R03)
  - idempotency: Paid orders decrement product qty content fields once, flooring at zero; admin users are notified on out-of-stock
  - on_failure: na: deduction runs inline on payment confirmation; failures leave the order paid flag unchanged
- Contract `admin_notification` [event] orders -> users -> notification-channels (ORD-R04, ORD-R11, ORD-R12, ORD-R13)
  - idempotency: Order events publish on completion and deletion; notifications are best-effort side effects
  - on_failure: Notification delivery failures do not roll back the order write
- Contract `module_install` [job] modules -> modules (MOD-R02, MOD-R03, MOD-R04, MOD-R11, MOD-R12)
  - idempotency: Install/uninstall toggles the installed flag and runs config hooks; system modules cannot be uninstalled
  - on_failure: Failed hooks leave the module record in its previous installed state

---
Gate status: OK
