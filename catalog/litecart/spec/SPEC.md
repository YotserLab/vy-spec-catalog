# Spec (generated; do not edit)

**Self-hosted PHP storefront and admin panel for a single merchant to sell a catalog with geo-zone shipping, tax rules and pluggable payment modules.**  (size L)

**Users:** shopper: Anonymous visitor browsing categories, products, search and placing guest orders; customer: Registered shopper with account, saved addresses, order history and newsletter preference; admin: Store staff user managing catalog, orders, customers, regions, tax, modules, settings and content; system: Scheduled jobs and module hooks that clean data, report errors and optimize the database

**Scope:** catalog: hierarchical categories, products with per-language info, per-currency prices, campaigns, images, attributes/options with stock combinations, manufacturers, suppliers, quantity units and sold-out/delivery statuses; cart and checkout: persistent guest cart merged on login, quantity rules, product options, address and account creation, shipping and payment selection, order placement; orders: order snapshot model, order statuses with stock actions, totals recalculation, comments, emails and public-key guest access; fulfillment: shipping, payment, order-total, customer, order and job module system with settings, priorities and lifecycle hooks; customers: registration, login, remember-me, password reset, addresses, newsletter recipients and order history; regions and tax: countries, zones, geo zones, currencies, languages, tax classes and rates with address-type and customer-type rules; store administration: admin users and app/widget permissions, settings, content pages, slides, vmods, translations, reports and scheduled jobs

**Out of scope:** payment gateway integrations beyond the module contract (only cash-on-delivery ships by default); theme/template engine details and storefront HTML rendering; vmod (virtual module) PHP code authoring and extension development; multi-store or multi-vendor marketplace features; REST API surface; only a single MCP endpoint and RSS feeds exist upstream

## catalog (CAT) - Product catalog with hierarchical categories, per-language content, per-currency pricing, campaigns, options and stock statuses.
- **Category**: id, parent_id, code, status, priority, keywords, name, description
- **Product**: id, sku, status, quantity, quantity_min, quantity_max, quantity_step, tax_class_id, sold_out_status_id, delivery_status_id, default_category_id, date_valid_from, date_valid_to, prices, campaigns, options, options_stock, reserved
- **Manufacturer**: id, name, image
- **Supplier**: id, name, details
- **AttributeGroup**: id, name, values
- **AttributeValue**: id, group_id, name, price_adjust
- **Image**: id, product_id, category_id, checksum, priority
- **SoldOutStatus**: id, orderable, hidden, name
- **DeliveryStatus**: id, name, orderable
- **QuantityUnit**: id, name, decimals, separate
- `CAT-R01` A category cannot be attached to itself or to one of its own descendants, preventing cycles in the tree.
- `CAT-R02` Category and product visibility on the storefront is controlled by a status flag; disabled entries are hidden from catalog pages and search.
- `CAT-R03` Product, category, manufacturer and order-status content fields are stored per installed language; each language has its own name and description rows.
- `CAT-R04` A product stores one price per enabled currency; a missing currency price is treated as zero.
- `CAT-R05` Every product price change closes the open price-history row (valid_to) and opens a new one; campaign price changes keep separate history rows per campaign.
- `CAT-R06` A product can only be purchased between date_valid_from and date_valid_to when those dates are set; the window is enforced at cart-add time.
- `CAT-R07` Product quantity constraints are quantity_min, quantity_max (0 means unlimited) and quantity_step; step requires the quantity to be an exact multiple.
- `CAT-R08` Quantities are rounded to the decimals of the product quantity unit; units flagged 'separate' force one cart line per addition instead of merging.
- `CAT-R09` Option values belonging to required attribute groups must be selected; each matched value adds its price_adjust to the item price.
- `CAT-R10` When option-stock combinations exist for a product, the matching combination supplies its own SKU, weight and dimensions for the cart item.
- `CAT-R11` Stock enforcement applies only when the product's sold-out status is not orderable and no option-stock rows exist; otherwise availability checks are skipped.
- `CAT-R12` Reserved stock equals the sum of item quantities on orders whose status has stock_action 'reserve'; committed statuses adjust real stock instead.
- `CAT-R13` default_category_id must belong to the product's assigned categories; when invalid it falls back to the first assigned category.
- `CAT-R14` A sold-out status, order status or country referenced by existing products/orders cannot be deleted.
- `CAT-R15` Category keyword and product keyword lists are normalized to trimmed unique comma-separated values for search matching.

**Stories:**
- `CAT-UC01` [P1] Admin creates a product with prices, options and category assignment (CAT-R03, CAT-R04, CAT-R09, CAT-R13)
  - Given a new product, when prices are saved per currency, then each enabled currency has its own price value
  - Given a product with assigned categories, when saved, then default_category_id points to one of them
  - Given a required option group, when a shopper adds the product without selecting it, then an error is shown
- `CAT-UC02` [P1] Shopper browses category tree and product detail pages (CAT-R01, CAT-R02, CAT-R03)
  - Given nested categories, when rendered, then they form a tree without cycles
  - Given a disabled product, when browsing its category, then it does not appear
- `CAT-UC03` [P2] Admin manages sale campaigns and price history (CAT-R05, CAT-R06)
  - Given a price change, when the product is saved, then the previous open history row is closed and a new one opened
  - Given a product outside its validity window, when a shopper tries to add it, then purchase is rejected
- `CAT-UC04` [P2] Shopper configures product options and stock combination (CAT-R09, CAT-R10, CAT-R11, CAT-R12)
  - Given option stock rows, when matching options are chosen, then the item inherits the combination SKU and weight
  - Given orders in 'reserve' statuses, when availability is computed, then their quantities count as reserved

## cart (CRT) - Persistent shopping cart and multi-step checkout with address, account, shipping and payment selection.
- **Cart**: uid, customer_id, items
- **CartItem**: key, product_id, options, quantity, price, tax, extras, quantity_min, quantity_max, quantity_step, error
- **OrderSession**: order, shipping, payment, customer
- States CartItem: present -> updated -> removed | error
- `CRT-R01` The cart is keyed by a cart_uid kept in the session and a 3-month cookie so guest carts survive across visits.
- `CRT-R02` Cart lines are stored server-side per cart_uid and are merged with the customer's lines when a customer logs in.
- `CRT-R03` A cart line key is derived from product id and selected options; identical product+options merge into one line with summed quantity.
- `CRT-R04` Adding a product validates status, validity window, quantity > 0, min/max/step constraints and availability; violations show an error notice and skip the add.
- `CRT-R05` Required option groups must be answered with a valid value; matched values accumulate price extras and may select a stock combination.
- `CRT-R06` When option-stock combinations exist, the matching row supplies SKU, weight and dimensions and enforces its own availability.
- `CRT-R07` Item price includes base price plus option extras; tax is computed on the extras and amounts may be rounded per store settings.
- `CRT-R08` Updating a quantity re-validates the line as if re-added; quantity <= 0 removes the line.
- `CRT-R09` Cart rows older than 3 months are deleted automatically when the cart initializes.
- `CRT-R10` Checkout requires cart items without errors, customer firstname/lastname/address1/city/country/email/phone, valid email format and country-specific postcode and tax-id formats.
- `CRT-R11` Zone is required at checkout when the country has zones and the store setting customer_field_zone is enabled.
- `CRT-R12` A different shipping address is optional; when unset it copies the billing address fields.
- `CRT-R13` When shipping or payment modules offer options, a valid error-free selection is mandatory; an absent or invalid selection blocks order submission.
- `CRT-R14` Placing an order requires a valid CSRF token, runs payment pre-check/transfer/verify hooks, clears the cart and redirects to the order success page.
- `CRT-R15` Checkout can create a customer account when enabled; it requires a valid unused email, confirmed password of sufficient strength, and is skipped for existing accounts.

**Stories:**
- `CRT-UC01` [P1] Shopper adds products with options to the cart (CRT-R03, CRT-R04, CRT-R05, CRT-R06, CRT-R07)
  - Given a product with a required option group, when added without a selection, then an error notice is shown and nothing is added
  - Given the same product and options added twice, when the cart loads, then one line shows the summed quantity
- `CRT-UC02` [P1] Shopper checks out as guest and places an order (CRT-R10, CRT-R11, CRT-R12, CRT-R13, CRT-R14)
  - Given a valid cart and addresses, when confirm order is submitted with a valid CSRF token, then the order is saved and the cart cleared
  - Given a missing phone number, when checkout validates, then the customer-details section reports the error
- `CRT-UC03` [P2] Customer logs in and merges the guest cart (CRT-R01, CRT-R02, CRT-R15)
  - Given a guest cart, when the shopper logs in, then cart lines are associated with the customer id
  - Given accounts enabled and a new email at checkout, when details are submitted, then a customer account is created and a welcome email sent
- `CRT-UC04` [P2] Shopper manages cart quantities (CRT-R04, CRT-R08)
  - Given a line in cart, when quantity is set to zero, then the line is removed
  - Given a quantity above the product maximum, when updated, then the line is rejected with an error

## orders (ORD) - Order entity with denormalized snapshots, configurable statuses with stock actions, totals, comments and notifications.
- **Order**: id, uid, public_key, order_status_id, customer, shipping_address, payment_option, shipping_option, items, order_total, comments, subtotal, payment_due, tax_total, weight_total, currency_code, currency_value, language_code, date_paid, date_dispatched, date_created, date_updated, unread, starred, client_ip, user_agent
- **OrderItem**: id, product_id, name, sku, gtin, taric, options, option_stock_combination, quantity, price, tax, weight, dim_x, dim_y, dim_z
- **OrderTotalRow**: id, module_id, title, value, tax, calculate, priority
- **OrderComment**: id, author, author_id, text, hidden, notify, date_created
- **OrderStatus**: id, state, icon, color, is_sale, is_archived, is_trackable, stock_action, notify, priority
- `ORD-R01` An order stores a denormalized snapshot of customer, billing and shipping addresses, selected payment and shipping options, currency, language, IP, user agent and domain at save time.
- `ORD-R02` Every order receives a random 128-bit hex public_key on first save; guest order viewing requires order id plus this key.
- `ORD-R03` Order items keep a snapshot of product name, SKU, GTIN, TARIC, price including extras, tax, weight and dimensions so later catalog edits do not rewrite history.
- `ORD-R04` Saving an order recalculates subtotal, tax_total, payment_due and weight_total from items plus order-total rows flagged 'calculate'.
- `ORD-R05` Order-total rows come from modules; the subtotal row mirrors item sums and fee rows add their value and tax when 'calculate' is set.
- `ORD-R06` Changing order_status_id writes a hidden system comment and, when the new status has notify enabled, sends the status's templated email to the customer.
- `ORD-R07` Each order status defines stock_action 'none', 'reserve' or 'commit'; commit adjusts product and option-stock quantities on save, reserve only marks quantities as reserved, and none does neither.
- `ORD-R08` When an order leaves a 'commit' status, its previous items are restocked before the new status applies.
- `ORD-R09` The stock_action of a status cannot be changed while orders use it, and a status cannot be deleted while orders reference it.
- `ORD-R10` A payment verification result may set date_paid, order_status_id, payment_transaction_id, payment_receipt_url and payment_terms on the order.
- `ORD-R11` Placing an order marks it unread; admins can star and mark orders read.
- `ORD-R12` Staff comments with notify enabled and not hidden trigger an email to the customer listing the new comments.
- `ORD-R13` Deleting an order first empties items, totals and comments and saves (restoring stock), then removes the order row.
- `ORD-R14` Order confirmation email is sent after placement when the store setting is enabled, optionally BCC-ing configured copy addresses.
- `ORD-R15` Customer deletion unlinks orders by setting customer_id to 0 instead of deleting order history.

**Stories:**
- `ORD-UC01` [P1] Shopper places an order and receives confirmation (ORD-R01, ORD-R02, ORD-R04, ORD-R14)
  - Given a validated checkout, when the order is saved, then it stores snapshots and a public_key and the cart is cleared
  - Given send_order_confirmation enabled, when the order is placed, then the customer receives a confirmation email
- `ORD-UC02` [P1] Admin processes an order through statuses (ORD-R06, ORD-R07, ORD-R08, ORD-R09, ORD-R12)
  - Given an order in a reserve status, when moved to a commit status, then product stock decreases by item quantities
  - Given an order in a commit status, when moved back, then previous items are restocked
  - Given a status with notify enabled, when an order enters it, then the customer gets the status email
- `ORD-UC03` [P2] Customer views order history and order details (ORD-R02, ORD-R15)
  - Given a guest order, when viewed with the correct public_key, then order details are shown
  - Given a deleted customer, when their orders are listed, then they remain with customer_id 0
- `ORD-UC04` [P2] Admin edits order items and totals (ORD-R03, ORD-R04, ORD-R05, ORD-R13)
  - Given an order with manual items, when saved, then totals recalculate from items and calculate-flagged rows
  - Given an order deletion, when confirmed, then stock is restored before the row is removed

## fulfillment (FUL) - Pluggable module system for shipping, payment, order totals, customers, orders, jobs and virtual modules with settings and lifecycle hooks.
- **Module**: id, type, name, settings, priority, status
- **ShippingOption**: module_id, option_id, name, cost, tax_class_id, error, exclude_cheapest
- **PaymentOption**: module_id, option_id, name, cost, tax_class_id, fee, order_status_id, geo_zones
- **OrderTotalModule**: id, title, value, tax, calculate
- States Module: installed -> configured -> enabled | disabled | uninstalled
- `FUL-R01` Modules come in types shipping, payment, order_total, customer, order, job and vmod; each exposes settings schema, install/uninstall and lifecycle hooks.
- `FUL-R02` Module instances are sorted by their priority setting before their options are aggregated into checkout.
- `FUL-R03` Shipping and payment options may be restricted to geo zones matching the customer's shipping address; non-matching modules return no options.
- `FUL-R04` The zone-weight shipping module offers up to three geo-zone rate tables plus a fallback 'zone_x' table used when no zone matches.
- `FUL-R05` Weight rate tables map weight thresholds to costs using a configurable comparison method (<, <=, >, >=) and add a handling fee and tax class.
- `FUL-R06` When no shipping or payment option is selected, the cheapest error-free option not flagged exclude_cheapest is auto-selected.
- `FUL-R07` A previously selected option that disappears or gains an error is cleared; selection of a non-existent or errored option is rejected.
- `FUL-R08` Payment modules run pre_check before order save, transfer to redirect/POST/HTML the customer to the gateway, and verify the result to set paid status, transaction id, receipt url and terms.
- `FUL-R09` Order-total modules append rows to the order; calculate-flagged rows add value plus tax to payment_due and tax to tax_total.
- `FUL-R10` The shipping-fee order-total row charges the selected shipping cost with its tax class; a free-shipping table zeroes it when item subtotal meets a per-country/zone minimum ('XX' matches any country).
- `FUL-R11` The payment-fee module adds a configurable fee with its own tax class when enabled.
- `FUL-R12` Module settings are stored as JSON per module and editable through the admin modules app; uninstall removes the module record.

**Stories:**
- `FUL-UC01` [P1] Shopper selects shipping and payment at checkout (FUL-R02, FUL-R03, FUL-R06, FUL-R07)
  - Given multiple shipping modules, when options load, then they appear ordered by module priority
  - Given no selection, when options render, then the cheapest valid option is preselected
  - Given a geo-zone-limited payment method, when the address is outside the zone, then the method is not offered
- `FUL-UC02` [P1] Shopper pays via a payment module (FUL-R08)
  - Given a selected payment method, when the order is confirmed, then pre_check, transfer and verify hooks run in order
  - Given a verify result with is_paid, when processed, then date_paid and payment_transaction_id are set
- `FUL-UC03` [P2] Admin configures modules and order totals (FUL-R01, FUL-R04, FUL-R05, FUL-R09, FUL-R10, FUL-R11, FUL-R12)
  - Given a weight rate table '5:8.95;10:15.95' with method >=, when cart weighs 12, then shipping cost is 15.95
  - Given free shipping threshold met for the country, when totals compute, then a negative free-shipping row offsets the fee
- `FUL-UC04` [P2] Admin installs and prioritizes modules (FUL-R01, FUL-R02, FUL-R12)
  - Given a new module, when installed and configured, then its settings persist as JSON and its options join checkout
  - Given two modules, when priorities differ, then lower priority value processes first

## customers (CUS) - Customer accounts with registration, login, remember-me, password reset, addresses, newsletter and order history.
- **Customer**: id, code, status, email, password_hash, tax_id, company, firstname, lastname, address1, address2, postcode, city, country_code, zone_code, phone, different_shipping_address, shipping_address, notes, newsletter, password_reset_token, date_expire_sessions, last_ip, last_host, last_agent
- **NewsletterRecipient**: id, email, firstname, lastname, client_ip, hostname, user_agent, date_created
- `CUS-R01` Customer email is unique case-insensitively and stored lowercase; login uses email plus password.
- `CUS-R02` Passwords are hashed with password_hash(PASSWORD_DEFAULT) and transparently rehashed when verification triggers a rehash.
- `CUS-R03` Login failures return a generic wrong-credentials error that does not reveal whether the account exists; successful login rotates the CSRF token.
- `CUS-R04` A remember-me option issues a signed token cookie (HttpOnly, SameSite=Lax, Secure on HTTPS) with a configurable expiry in days.
- `CUS-R05` Password reset emails a token with expiry; verification attempts are rate-limited per IP+email and always return generic responses to prevent enumeration.
- `CUS-R06` Reset token comparison uses hash_equals and expired or malformed tokens are rejected.
- `CUS-R07` Checkout can create an account only when accounts are enabled, the email is unused, and the password is confirmed and strong enough.
- `CUS-R08` A customer with status disabled cannot place an order using that email address.
- `CUS-R09` Guest checkout is allowed without an account; orders store address snapshots and are not linked to a customer by email.
- `CUS-R10` When different_shipping_address is off, shipping address fields mirror the billing address.
- `CUS-R11` Newsletter membership lives in a separate recipients table keyed by email; toggling it on a customer inserts or deletes the matching recipient row, and email changes propagate to the recipient.
- `CUS-R12` Checking 'save to account' during checkout updates the logged-in customer's profile with the submitted details.
- `CUS-R13` Deleting a customer unlinks their orders (customer_id = 0) and removes the newsletter recipient sharing the email.
- `CUS-R14` date_expire_sessions can force session expiry per customer; last_ip, last_host and last_agent are recorded on login and account creation.
- `CUS-R15` Order history is visible to the logged-in customer; guest orders are reachable only via the order public_key.

**Stories:**
- `CUS-UC01` [P1] Shopper registers and logs in (CUS-R01, CUS-R02, CUS-R03, CUS-R04)
  - Given valid credentials, when the customer logs in, then the session is established and the CSRF token rotates
  - Given wrong credentials for an existing email, when login is attempted, then the same generic error appears as for unknown emails
- `CUS-UC02` [P1] Customer resets a forgotten password (CUS-R05, CUS-R06)
  - Given a registered email, when reset is requested, then a generic success message is shown regardless of account existence
  - Given a valid unexpired token, when a new password is submitted, then the password is updated
  - Given repeated bad token attempts from one IP+email, when the limit is hit, then further attempts are blocked
- `CUS-UC03` [P1] Shopper checks out and optionally creates an account (CUS-R07, CUS-R08, CUS-R09, CUS-R10, CUS-R12)
  - Given accounts enabled and a new email, when checkout details are submitted, then an account is created and a welcome email sent
  - Given a disabled customer email, when checkout validates, then the order is rejected
  - Given different shipping address off, when the order saves, then shipping fields copy billing values
- `CUS-UC04` [P2] Customer manages newsletter and account data (CUS-R11, CUS-R13, CUS-R14, CUS-R15)
  - Given newsletter checked on the account, when saved, then a recipient row exists for the email
  - Given the customer is deleted by admin, when orders are viewed, then they persist unlinked
  - Given a logged-in customer, when order history opens, then only their orders are listed

## regions (REG) - Countries, zones, geo zones, currencies, languages, tax classes and tax rates driving localization, shipping zones and tax calculation.
- **Country**: id, iso_code_1, iso_code_2, iso_code_3, name, domestic_name, status, tax_id_format, address_format, postcode_format, language_code, currency_code, phone_code, zones
- **Zone**: id, country_code, code, name
- **GeoZone**: id, code, name, zones
- **GeoZoneEntry**: country_code, zone_code, city
- **Currency**: id, status, code, name, value, decimals, prefix, suffix, priority
- **Language**: id, code, status, name, currency_code, formats
- **TaxClass**: id, name
- **TaxRate**: id, tax_class_id, geo_zone_id, rate, type, address_type, rule flags
- `REG-R01` A geo zone groups country/zone/city entries; an empty zone_code matches all zones of that country and city matching is optional and case-insensitive.
- `REG-R02` A customer address belongs to a geo zone when a country entry matches its country code, optional zone code and optional city.
- `REG-R03` Tax rates belong to a tax class, target a geo zone and an address type ('payment' uses billing address, 'shipping' uses shipping address).
- `REG-R04` Each tax rate is either 'fixed' (adds rate amount) or 'percent' (adds value*rate/100) and may be filtered by four customer-type flags covering company/individual crossed with tax-id present/absent.
- `REG-R05` Applicable tax rates for a tax class are those whose geo zone matches the relevant address and whose customer-type flags match the buyer.
- `REG-R06` Tax on a price depends on the customer's display_prices_including_tax preference; either price+tax or the raw price is presented.
- `REG-R07` A country cannot be disabled or deleted while it is the store country or the default country.
- `REG-R08` Country ISO alpha-2/alpha-3 codes must not collide with another country in the database.
- `REG-R09` Each country defines postcode_format, tax_id_format and address_format regexes used to validate checkout addresses, plus default language and currency codes.
- `REG-R10` Currency selection follows a fixed chain: language currency, URL parameter, session, cookie, customer country currency, default currency, store currency, first enabled.
- `REG-R11` Guests only see enabled currencies; logged-in admin users see all currencies.
- `REG-R12` Currency conversion multiplies by the ratio of currency 'value' fields relative to the store currency; product prices are stored per currency with missing values treated as zero.
- `REG-R13` An order snapshots the selected currency code and value so totals remain interpretable after rate changes.
- `REG-R14` Languages carry their own date, time and datetime formats plus an optional preferred currency used in the selection chain.
- `REG-R15` Store settings define default country, zone, currency and language plus default tax class, weight class and incoterm used across checkout.

**Stories:**
- `REG-UC01` [P1] System resolves tax for a cart item (REG-R01, REG-R02, REG-R03, REG-R04, REG-R05, REG-R06)
  - Given a shipping-address rate for the buyer's geo zone, when tax is computed, then the percent rate applies to the item value
  - Given a company customer with tax id, when rates resolve, then only matching customer-type flags apply
- `REG-UC02` [P1] Shopper sees prices in their currency (REG-R10, REG-R11, REG-R12, REG-R14)
  - Given a country currency enabled, when the shopper picks that country, then the storefront currency follows
  - Given a guest, when selecting currencies, then only enabled ones are offered
- `REG-UC03` [P2] Admin manages countries, geo zones and tax rules (REG-R07, REG-R08, REG-R09, REG-R15)
  - Given the store country, when disabling it, then the save is rejected until the store country changes
  - Given a country with zones, when a geo zone references it without zone code, then all zones of the country match
- `REG-UC04` [P2] Order keeps historical currency context (REG-R12, REG-R13)
  - Given an order placed in EUR, when the EUR rate later changes, then the order totals still display with the snapshot value

## admin (ADM) - Store administration covering staff users, settings, modules, vmods, content pages, translations, reports and scheduled jobs.
- **User**: id, username, email, password_hash, status, apps, widgets, date_valid_from, date_valid_to, date_expire_sessions
- **Setting**: key, value
- **Page**: id, title, content, status
- **Slide**: id, title, image, link, status, priority
- **Vmod**: id, name, file, status, modifications
- **Translation**: code, text_en, translations
- **Job**: id, type, settings, frequency, status
- States Vmod: installed -> enabled | disabled
- `ADM-R01` Staff users authenticate separately from customers; username and email must be unique case-insensitively.
- `ADM-R02` Each staff user has JSON lists of allowed admin apps and widgets that gate access to admin areas.
- `ADM-R03` A staff account can be bounded by date_valid_from/date_valid_to and date_expire_sessions; expired or disabled users cannot administer.
- `ADM-R04` Store settings are a key-value store read through settings::get with defaults; storefront behavior keys include store identity, default country/currency/language, display tax mode, maintenance_mode and catalog_only_mode.
- `ADM-R05` maintenance_mode shows a maintenance page to shoppers; catalog_only_mode disables ordering while keeping the catalog browsable.
- `ADM-R06` Content pages and homepage slides are managed with enabled flags and priority ordering.
- `ADM-R07` vmods are XML modification files stored in the vmods directory; enabled files are parsed and applied as search/replace changes to PHP files at runtime, and renaming to .disabled turns them off.
- `ADM-R08` Scheduled jobs (cleaner, error reporter, MySQL optimizer) run on configured frequencies via the jobs runner and can be triggered manually from admin.
- `ADM-R09` Admin edits to catalog, orders, customers, regions and tax go through the same entity save logic as the storefront, keeping derived values consistent.
- `ADM-R10` UI translation strings are stored per language with an English source; admin manages translations and language packs.
- `ADM-R11` Reports, graphs and stats widgets aggregate order and catalog data for the admin dashboard.
- `ADM-R12` Order emails templates per order status (subject and message with placeholders) are editable by admin.
- `ADM-R13` Newsletter campaigns and email sending use the ent_email pipeline with recipient, CC and BCC support.
- `ADM-R14` Security-relevant settings include CSRF protection, cookie policy consent gating of cookies, bot challenge and password strength rules.
- `ADM-R15` Admin order management supports editing items and totals, changing status, adding comments, starring, marking read and deleting orders.

**Stories:**
- `ADM-UC01` [P1] Admin manages staff users (ADM-R01, ADM-R02, ADM-R03)
  - Given a duplicate username or email, when saving a user, then a conflict error is raised
  - Given a user outside its validity window, when they log in, then access is denied
- `ADM-UC02` [P1] Admin configures store behavior (ADM-R04, ADM-R05, ADM-R14)
  - Given maintenance_mode enabled, when a shopper visits, then the maintenance page is shown
  - Given catalog_only_mode enabled, when a shopper reaches checkout, then ordering is disabled
- `ADM-UC03` [P1] Admin manages orders (ADM-R09, ADM-R12, ADM-R15)
  - Given an order, when admin changes its status, then totals and stock follow the order rules and a notification may be sent
  - Given an order status template, when edited, then the next status email uses the new subject and message
- `ADM-UC04` [P2] Admin installs modules and vmods (ADM-R07, ADM-R08)
  - Given a vmod XML file, when enabled, then its modifications apply to target PHP files at runtime
  - Given a scheduled job, when its frequency elapses, then it runs via the jobs runner

## Non-functional
- `NF01` Order and catalog writes go through entity save() methods that recalculate derived values and clear affected caches.
- `NF02` Guest order access is protected by a random 128-bit public key; guest orders are never linked to customers by email alone.
- `NF03` Passwords are stored with password_hash (PASSWORD_DEFAULT) and rehashed automatically when the algorithm improves.
- `NF04` Password reset tokens expire and verification attempts are rate-limited per IP+email to prevent brute force.
- `NF05` Checkout order submission verifies the CSRF token when csrf_protection setting is enabled.
- `NF06` Cart items older than 3 months are purged automatically on cart initialization.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 415616a on branch dev of litecart/litecart; coverage is partial and limited to storefront pages, entities, libraries and shipped modules.
- `A02` Custom payment/shipping modules installed by merchants follow the same module contract but their internals are out of scope.
- `A03` Admin app and widget permission flags (apps/widgets JSON) are treated as coarse access control; fine-grained per-action ACLs were not verified.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint verified
- **deadline**: na: no deadline; continuous upstream development on dev branch
- **budget_monthly**: na: self-hosted PHP + MySQL stack with no mandated cloud spend
- **infra_allowed**: ['single PHP host or container (Apache/nginx + PHP) with MySQL/MariaDB (docker-compose ships mysql:8.0)', 'writable directories for cache, data, logs and vmod files under public_html', 'SMTP relay for order status, comment and newsletter emails', 'outbound HTTPS for payment gateway redirects and catalog resource fetches']
- **infra_forbidden**: ['multi-store or multi-vendor hosting topologies; each installation serves one store', 'environments without MySQL/MariaDB or without a writable filesystem for cache, sessions, uploads and vmods']

## Technical plan
- **language**: PHP storefront and admin panel (OpenCart-derived litecart), server-rendered pages under public_html
- **db**: MySQL/MariaDB (docker-compose ships mysql:8.0); entity save() methods maintain derived values and caches (NF01)
- **modules**: pluggable shipping, payment, order-total, customer, order and job modules with JSON settings and priorities (FUL-R01)
- **assets**: filesystem storage under public_html for images, cache, logs and vmod XML files
- **jobs**: admin-configured scheduled jobs (cleaner, error reporter, MySQL optimizer) run by a jobs runner (ADM-R08)
- `D01` Orders and catalog writes go through entity save() methods that recalculate derived totals and clear caches in one place
  - because: NF01 requires derived values (subtotal, tax_total, payment_due, weight_total per ORD-R04) to stay consistent whether the write comes from storefront checkout or admin edits (ADM-R09)
  - rejected: scattered recalculation in controllers or DB triggers (rejected: NF01 centralizes the rule; controllers would drift)
  - accepted_loss: save() does heavy work per write; bulk imports pay per-row cost
  - revisit_when: catalog import or bulk order operations need a batch path
- `D02` Guest orders are protected by a random 128-bit public_key and store denormalized snapshots of addresses, options, currency and items
  - because: NF02 forbids email-based guest order access; ORD-R01/R03 snapshots keep orders interpretable after catalog, address or currency changes (REG-R13)
  - rejected: session-bound guest orders or live references to catalog rows (rejected: sessions expire; catalog edits would rewrite order history)
  - accepted_loss: order rows duplicate catalog/customer data; snapshots cannot reflect later corrections
  - revisit_when: order volume makes snapshot storage or snapshot-vs-live divergence a problem
- `D03` Checkout shipping/payment/tax are resolved through the module system and geo-zone/tax-rate tables at request time, not precomputed
  - because: FUL-R02/R03 and REG-R01..R05 require options filtered by address geo zone, customer type and selected currency on every checkout
  - rejected: cached shipping/tax quotes per cart (rejected: address and currency changes mid-checkout must re-resolve; no NF sanctions staleness)
  - accepted_loss: checkout recomputes rates per request; heavy tax rule sets cost CPU per order
  - revisit_when: checkout latency or tax-rule count grows enough to need caching with invalidation
- `D04` Payment modules own the gateway handshake: pre_check, redirect/POST/HTML transfer and verify hooks set paid status and transaction data
  - because: FUL-R08 and ORD-R10 require each gateway's flow (redirect, POST, embedded HTML) behind one module contract; only cash-on-delivery ships by default
  - rejected: hard-coded per-gateway code in the order controller (rejected: module contract keeps gateways pluggable and out of core)
  - accepted_loss: module authors must implement the full contract correctly; buggy modules can corrupt order payment state
  - revisit_when: a payments API or webhook standard (e.g. PSP webhooks) needs first-class support beyond the verify hook

## Data model
- **User**: id, username, email, password_hash, status, apps, widgets, date_valid_from, date_valid_to, date_expire_sessions
- **Setting**: key, value
- **Page**: id, title, content, status
- **Slide**: id, title, image, link, status, priority
- **Vmod**: id, name, file, status, modifications
- **Translation**: code, text_en, translations
- **Job**: id, type, settings, frequency, status
- **Cart**: uid, customer_id, items
  - customer_id -> Customer (many-to-one)
  - items -> CartItem (one-to-many)
- **CartItem**: key, product_id, options, quantity, price, tax, extras, quantity_min, quantity_max, quantity_step, error
  - product_id -> Product (many-to-one)
- **OrderSession**: order, shipping, payment, customer
  - order -> Order (many-to-one)
  - customer -> Customer (many-to-one)
- **Category**: id, parent_id, code, status, priority, keywords, name, description
  - parent_id -> Category (many-to-one)
- **Product**: id, sku, status, quantity, quantity_min, quantity_max, quantity_step, tax_class_id, sold_out_status_id, delivery_status_id, default_category_id, date_valid_from, date_valid_to, prices, campaigns, options, options_stock, reserved
  - default_category_id -> Category (many-to-one)
  - tax_class_id -> TaxClass (many-to-one)
  - sold_out_status_id -> SoldOutStatus (many-to-one)
  - delivery_status_id -> DeliveryStatus (many-to-one)
  - product_id -> Image (one-to-many)
  - product_id -> OrderItem (one-to-many)
- **Manufacturer**: id, name, image
- **Supplier**: id, name, details
- **AttributeGroup**: id, name, values
  - group_id -> AttributeValue (one-to-many)
- **AttributeValue**: id, group_id, name, price_adjust
  - group_id -> AttributeGroup (many-to-one)
- **Image**: id, product_id, category_id, checksum, priority
  - product_id -> Product (many-to-one)
  - category_id -> Category (many-to-one)
- **SoldOutStatus**: id, orderable, hidden, name
- **DeliveryStatus**: id, name, orderable
- **QuantityUnit**: id, name, decimals, separate
- **Customer**: id, code, status, email, password_hash, tax_id, company, firstname, lastname, address1, address2, postcode, city, country_code, zone_code, phone, different_shipping_address, shipping_address, notes, newsletter, password_reset_token, date_expire_sessions, last_ip, last_host, last_agent
  - customer_id -> Cart (one-to-many)
  - customer -> Order (one-to-many)
- **NewsletterRecipient**: id, email, firstname, lastname, client_ip, hostname, user_agent, date_created
- **Module**: id, type, name, settings, priority, status
  - module_id -> ShippingOption (one-to-many)
  - module_id -> PaymentOption (one-to-many)
  - module_id -> OrderTotalRow (one-to-many)
- **ShippingOption**: module_id, option_id, name, cost, tax_class_id, error, exclude_cheapest
  - module_id -> Module (many-to-one)
  - tax_class_id -> TaxClass (many-to-one)
  - geo_zones -> GeoZone (many-to-many)
- **PaymentOption**: module_id, option_id, name, cost, tax_class_id, fee, order_status_id, geo_zones
  - module_id -> Module (many-to-one)
  - tax_class_id -> TaxClass (many-to-one)
  - order_status_id -> OrderStatus (many-to-one)
  - geo_zones -> GeoZone (many-to-many)
- **OrderTotalModule**: id, title, value, tax, calculate
- **Order**: id, uid, public_key, order_status_id, customer, shipping_address, payment_option, shipping_option, items, order_total, comments, subtotal, payment_due, tax_total, weight_total, currency_code, currency_value, language_code, date_paid, date_dispatched, date_created, date_updated, unread, starred, client_ip, user_agent
  - order_status_id -> OrderStatus (many-to-one)
  - customer -> Customer (many-to-one)
  - shipping_option -> ShippingOption (many-to-one)
  - payment_option -> PaymentOption (many-to-one)
  - items -> OrderItem (one-to-many)
  - order_total -> OrderTotalRow (one-to-many)
  - comments -> OrderComment (one-to-many)
- **OrderItem**: id, product_id, name, sku, gtin, taric, options, option_stock_combination, quantity, price, tax, weight, dim_x, dim_y, dim_z
  - product_id -> Product (many-to-one)
- **OrderTotalRow**: id, module_id, title, value, tax, calculate, priority
  - module_id -> Module (many-to-one)
- **OrderComment**: id, author, author_id, text, hidden, notify, date_created
  - author_id -> User (many-to-one)
- **OrderStatus**: id, state, icon, color, is_sale, is_archived, is_trackable, stock_action, notify, priority
- **Country**: id, iso_code_1, iso_code_2, iso_code_3, name, domestic_name, status, tax_id_format, address_format, postcode_format, language_code, currency_code, phone_code, zones
  - language_code -> Language (many-to-one)
  - currency_code -> Currency (many-to-one)
  - zones -> Zone (one-to-many)
- **Zone**: id, country_code, code, name
  - country_code -> Country (many-to-one)
- **GeoZone**: id, code, name, zones
  - zones -> GeoZoneEntry (one-to-many)
- **GeoZoneEntry**: country_code, zone_code, city
  - country_code -> Country (many-to-one)
  - zone_code -> Zone (many-to-one)
- **Currency**: id, status, code, name, value, decimals, prefix, suffix, priority
- **Language**: id, code, status, name, currency_code, formats
  - currency_code -> Currency (many-to-one)
- **TaxClass**: id, name
  - tax_class_id -> TaxRate (one-to-many)
  - tax_class_id -> Product (one-to-many)
- **TaxRate**: id, tax_class_id, geo_zone_id, rate, type, address_type, rule flags
  - tax_class_id -> TaxClass (many-to-one)
  - geo_zone_id -> GeoZone (many-to-one)

## Contracts
- Contract `checkout_flow` [screen] cart -> shopper -> customer (CRT-R01, CRT-R02, CRT-R04, CRT-R10, CRT-R13, CRT-R14, ORD-R01, ORD-R02)
  - idempotency: cart lines merge by product+options key; placing an order clears the cart and creates one order (CRT-R03, CRT-R14)
- Contract `payment_gateway` [http] fulfillment -> payment gateway providers (FUL-R08, ORD-R10, FUL-R06, FUL-R07)
  - idempotency: payment verify sets paid status, transaction id, receipt url and terms once per order (ORD-R10)
- Contract `order_notifications` [job] orders -> SMTP relay -> customer (ORD-R06, ORD-R12, ORD-R14, ADM-R12, ADM-R13)
  - idempotency: status-change and comment emails are sent once per transition/comment with notify enabled (ORD-R06, ORD-R12)
  - on_failure: failed sends do not roll back the order; admin can resend via order emails (ORD-R14)
- Contract `scheduled_maintenance` [job] admin -> scheduled job runner (ADM-R08, CRT-R09, ADM-R11)
  - idempotency: each Job runs on its configured frequency; cleaner removes cart rows older than 3 months (CRT-R09, ADM-R08)
  - on_failure: job failures are captured by the error reporter job and visible to admins (ADM-R08)
- Contract `admin_panel` [screen] admin -> store administrator (ADM-R01, ADM-R02, ADM-R03, ADM-R09, ADM-R15)
  - idempotency: admin saves reuse entity save() so derived values stay consistent (ADM-R09)
- Contract `public_catalog` [http] catalog -> shopper -> search engine crawlers (CAT-R01, CAT-R02, CAT-R04, CAT-R06, CAT-R07, CAT-R11)
  - idempotency: catalog reads are side-effect free; price changes open new history rows without altering orders (CAT-R05)

---
Gate status: OK
