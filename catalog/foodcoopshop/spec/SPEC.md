# Spec (generated; do not edit)

**Open-source shop for food cooperatives where members order from local producers on weekly delivery rhythms, with credit balance, bottle deposits and per-pickup-day invoicing.**  (size M)

**Users:** member: Registered co-op customer ordering for themselves on the weekly rhythm; manufacturer: Local producer/seller with own products, stock and delivery settings, receiving order lists; self_service_customer: Walk-in customer using the self-service (registrierkasse) terminal mode; staff: Admin/superadmin operating the shop: orders, catalog, members, invoices, reports; system: Cron jobs sending order lists, invoices, reminders and delivery notes

**Scope:** catalog: products with variants (attributes), units with price-per-unit, deposits, barcodes, purchase prices, stock availability and manufacturers; ordering: three cart types (weekly rhythm, instant order, self-service), checkout validation, pickup-day assignment, deposits and order detail creation; delivery: weekly/daily/individual/monthly delivery rhythms, order periods, pickup-day exceptions, delivery breaks and order-list generation; customers: member roles and groups, registration with email activation, password reset, terms of use, credit balance via payments, shopping lists; order processing: order detail state machine, cancellations with stock restore, admin edits, invoices (PDF/HelloCash), feedback and action logs; administration: configurations, admin panel areas, cronjobs, content pages, CSV import, reports and statistics

**Out of scope:** HelloCash fiscal API internals beyond the invoice hand-off contract; storefront HTML/JS rendering details and theme assets; network plugin (multi-instance federation) internals; payment gateway processing; money movement is modeled as credit balance entries, not card payments

## ordering (ORD) - Cart lifecycle with three cart types, checkout validation against live catalog state, pickup-day assignment and order detail creation.
- **Cart**: id_cart, id_customer, cart_type, status
- **CartProduct**: id, product_id, product_attribute_id, amount, pickup_day, deposit, price
- **OrderDetail**: id_order_detail, product_id, product_attribute_id, product_name, product_amount, prices, tax, order_state, pickup_day, deposit
- **OrderDetailUnit**: unit_name, unit_amount, quantity_in_units, product_quantity_in_units, price_incl_per_unit, mark_as_saved
- **PickupDay**: customer_id, pickup_day, comment
- States Cart: open -> saved -> converted to order details
- `ORD-R01` Three cart types exist — weekly rhythm, instant order and self-service — each with its own finish flow, notifications and invoicing behavior.
- `ORD-R02` Lines with amount zero are removed from the cart before checkout validation runs.
- `ORD-R03` In cashless payment mode the customer's credit balance minus the current cart sum must stay at or above the configured minimal credit balance at checkout.
- `ORD-R04` Adding a product to cart checks the buyer's credit balance covers the product gross price when cashless payment is active and the buyer shops at selling price.
- `ORD-R05` Checkout re-validates every line against live state: stock availability, active product and manufacturer, delivery breaks, bulk-order deadlines, purchase-price presence and attribute existence.
- `ORD-R06` A product that gained attributes after being added without one, or lost its attribute, produces a per-line cart error that blocks order placement.
- `ORD-R07` For stock-tracked products of stock-managing manufacturers, available quantity minus the reserved quantity_limit bounds the orderable amount; non-stock or always-available items skip the check.
- `ORD-R08` Order details are created with product name, amounts, tax rate, prices incl/excl tax, pickup day and deposit, all in state OPEN.
- `ORD-R09` The pickup day of a line comes from the product's delivery rhythm, or from the customer-selected pickup day when that feature is enabled; per-day order comments are stored and notified to the owner.
- `ORD-R10` Unit-based products store quantity_in_units and price_incl_per_unit on the order detail unit; mark_as_saved flags returnable containers.
- `ORD-R11` Deposits are computed per product via its deposit product and accumulate into the cart deposit sum shown at checkout.
- `ORD-R12` On successful finish, order details and decreased stock are saved, pickup-day entities are persisted, the cart is marked saved and a confirmation email grouped by pickup day is queued.
- `ORD-R13` Finishing a cart writes an action log entry (customer_order_finished, instant_order_added or self_service_order_added) with actor and cart sum.
- `ORD-R14` Staff ordering for a different customer keeps the original staff identity in session and suppresses or redirects customer-facing emails accordingly.
- `ORD-R15` Self-service checkout can auto-generate an invoice (HelloCash or PDF) depending on configuration and marks paid-in-cash for anonymous self-service buyers.

**Stories:**
- `ORD-UC01` [P1] Member builds a weekly-rhythm cart and checks out (ORD-R02, ORD-R05, ORD-R07, ORD-R08, ORD-R12)
  - Given a cart with valid lines, when checkout runs, then order details are created in state OPEN with snapshots and stock is decreased
  - Given a line exceeding available stock, when checkout runs, then a per-line error blocks the order
- `ORD-UC02` [P1] Member orders with credit balance in cashless mode (ORD-R03, ORD-R04)
  - Given credit below the configured minimum after the cart sum, when checkout validates, then a global error blocks the order
  - Given a product whose gross price exceeds remaining credit, when adding to cart, then the add is rejected with a credit message
- `ORD-UC03` [P2] Customer selects pickup day and comments per day (ORD-R09, ORD-R10, ORD-R11)
  - Given pickup-day selection enabled, when the customer picks a day, then all order details store that pickup_day
  - Given a deposit product, when ordered, then the deposit amount is included in the cart deposit sum
- `ORD-UC04` [P2] Staff places an order for a member (ORD-R14, ORD-R15)
  - Given order-for-different-customer mode, when staff checks out, then the action log credits the staff member and customer emails follow the configured suppression

## catalog (CAT) - Product catalog with variants, units, deposits, barcodes, purchase prices, stock availability and manufacturer settings.
- **Product**: id_product, name, active, is_stock_product, tax, delivery_rhythm fields, prices
- **ProductAttribute**: id_product_attribute, combination, price, stock, unit, deposit, purchase_price
- **Attribute**: id_attribute, name, position
- **StockAvailable**: quantity, quantity_limit, sold_out_limit, always_available
- **UnitProduct**: unit_name, quantity_in_units, price_incl_per_unit, price_per_unit_enabled
- **DepositProduct**: deposit
- **BarcodeProduct**: barcode, product_id, attribute_id
- **PurchasePriceProduct**: price, tax
- **Manufacturer**: id_manufacturer, name, active, stock_management_enabled, no_delivery_days, send_instant_order_notification
- **Category**: id_category, name, position
- **StorageLocation**: id, name
- `CAT-R01` Stock is tracked per product or per attribute in a stock-available record with quantity, quantity_limit, sold_out_limit and always_available flag.
- `CAT-R02` A stock quantity check applies only when the product is a stock product of a stock-managing manufacturer or the stock record is not always_available.
- `CAT-R03` For stock-managed products the orderable amount is quantity minus quantity_limit, where quantity_limit represents already reserved units.
- `CAT-R04` Attributes act as product variants with own price, stock, unit, deposit and purchase price; a barcode can point to product plus attribute.
- `CAT-R05` Unit products support price-per-unit selling where the customer enters quantity_in_units and the line price derives from price_incl_per_unit.
- `CAT-R06` Deposit products attach a refundable deposit amount to a product; the deposit is added to the cart deposit sum separately from the product price.
- `CAT-R07` When purchase-price mode is enabled, customers see purchase prices (PP) or zero prices (ZP) instead of selling prices, and a product or attribute without a purchase price cannot be ordered.
- `CAT-R08` A product cannot be deleted while order details in OPEN or ORDER_LIST_SENT_TO_MANUFACTURER state reference it.
- `CAT-R09` Changing a product's selling price propagates to still-open order details of the same product/attribute, preserving the price type (per-unit vs per-piece).
- `CAT-R10` Manufacturers own their products and carry settings for stock management, delivery break days and instant-order notifications.
- `CAT-R11` Categories organize the catalog for members; storage locations provide additional stock partitioning for staff.
- `CAT-R12` Product stock value is computed from stock quantities times purchase prices for reporting.

**Stories:**
- `CAT-UC01` [P1] Member browses catalog and adds a variant to cart (CAT-R02, CAT-R03, CAT-R04)
  - Given a product with attributes, when a variant is chosen, then its own stock and price apply
  - Given managed stock, when ordered amount exceeds quantity minus limit, then availability fails
- `CAT-UC02` [P1] Member orders a unit-priced product (CAT-R05, CAT-R06)
  - Given a unit product with price_per_unit_enabled, when the member enters quantity_in_units, then the line price is computed per unit
  - Given a product with a deposit, when added to cart, then the deposit sum increases separately
- `CAT-UC03` [P2] Staff changes selling price and open orders follow (CAT-R09)
  - Given open order details for a product, when its price changes, then those details are repriced keeping unit vs piece type
  - Given billed order details, when the product price changes, then they are untouched
- `CAT-UC04` [P2] Staff imports and manages catalog via admin (CAT-R08, CAT-R10, CAT-R11, CAT-R12)
  - Given open orders on a product, when deletion is attempted, then it is blocked
  - Given stock quantities and purchase prices, when stock value is reported, then value = quantity times purchase price

## delivery (DEL) - Delivery rhythms, order periods, pickup-day exceptions, delivery breaks and scheduled order-list/invoice generation.
- **PickupDayException**: original_pickup_day, pickup_day, order_possible_until
- **ProductRhythm**: delivery_rhythm_type, delivery_rhythm_count, delivery_rhythm_send_order_list_weekday, delivery_rhythm_first_delivery_day, delivery_rhythm_order_possible_until
- **PickupDay**: pickup_day, customer_id, comment
- **Cronjob**: type, frequency, last_run
- **DeliveryNote**: pickup_day, content
- States PickupDayException: scheduled -> active -> consumed per order period
- `DEL-R01` The shop has a configured weekly pickup weekday; the send-order-lists weekday is the pickup weekday minus a configurable delta, wrapping around the week.
- `DEL-R02` The order period for a given day is derived from weekday offsets around the send-order-list day, and the delivery day is the order period's last day plus a fixed offset.
- `DEL-R03` A pickup-day exception replaces a regular pickup day; the earlier of the regular and exception order deadlines decides eligibility, and missing the deadline rolls the order to the next order period.
- `DEL-R04` Products support delivery rhythms of type week (every N weeks anchored to a first delivery day), month (ordinal weekday of month), individual (explicit dates) or default weekly behavior for stock-managed products.
- `DEL-R05` Global no-delivery days and per-manufacturer no_delivery_days act as delivery breaks that block ordering for affected products when the next delivery falls inside the break.
- `DEL-R06` When customer pickup-day selection is enabled, delivery-break checks are bypassed because the customer chooses the day explicitly.
- `DEL-R07` Products with weekly rhythm count 1 or 2 can be restricted by configuration to orders placed only in the week before delivery, otherwise reported as a rhythm-triggered delivery break.
- `DEL-R08` The order-list cronjob maps each run day to the pickup days whose order lists are due, honoring exceptions, and sends lists to manufacturers on the configured weekdays.
- `DEL-R09` Pickup-day reminders and order reminders are sent by dedicated cron commands; delivery notes are generated per pickup day.
- `DEL-R10` The weekly pickup weekday can be shifted by one day via an artisan command for operational adjustments.

**Stories:**
- `DEL-UC01` [P1] Member sees next delivery day for a product (DEL-R01, DEL-R02, DEL-R04, DEL-R05)
  - Given the weekly pickup configuration, when a member views a product, then the next pickup day is computed from the order period
  - Given an active delivery break covering the next pickup, when the member tries to order, then the product is rejected
- `DEL-UC02` [P1] System sends weekly order lists to manufacturers (DEL-R03, DEL-R08)
  - Given the send-order-lists weekday, when the cronjob runs, then products grouped by pickup day produce order lists for each manufacturer
  - Given a pickup-day exception, when deadlines are evaluated, then the earlier deadline wins and missed orders roll forward
- `DEL-UC03` [P2] Staff manages exceptions and rhythm changes (DEL-R03, DEL-R07, DEL-R10)
  - Given a pickup-day exception, when an order is placed before the earlier deadline, then it lands on the exception pickup day
  - Given a one/two-week rhythm product ordered too early, when configured, then it reports a delivery break until the allowed week

## customers (CUS) - Member accounts with groups and roles, registration activation, terms of use, credit balance payments, shopping lists and self-service mode.
- **Customer**: id_customer, email, passwd, group_id, member_type, active, shopping_price, credit fields, terms_of_use_accepted_date, activate_email_code, activate_new_password_code
- **AddressCustomer**: billing and shipping addresses
- **Payment**: id, customer_id, type, amount, text
- **ShoppingList**: id, name, position, is_default
- **ShoppingListProduct**: list_id, product_id, amount
- States Customer: registered -> email activated -> active member | passive member
- `CUS-R01` Customer groups define roles — self-service customer, member, admin, superadmin — and manufacturers are recognized when the customer email matches a manufacturer address.
- `CUS-R02` Registration requires email activation via a random code sent by email; the code is cleared on activation and hidden from serialization.
- `CUS-R03` Password changes use a time-limited activation code (valid for a configured number of hours) that is cleared after use.
- `CUS-R04` Terms of use must be accepted and the accepted date must be at or after the configured terms version date.
- `CUS-R05` Members can be active or passive; info channels (WhatsApp, Signal, SMS) are configured per deployment.
- `CUS-R06` Credit balance equals sum of product-type payments minus payback payments plus deposit payments, minus ordered product and deposit sums.
- `CUS-R07` Payments have types product, payback and deposit with per-type maximum amounts; manufacturers may only record deposit payments.
- `CUS-R08` Shopping lists are available only to members ordering for themselves — not to manufacturers, self-service customers, instant orders or staff ordering for others.
- `CUS-R09` Self-service mode is detected by URL or referer and provides a restricted terminal flow ending in an invoice and sign-out.
- `CUS-R10` Ordering for a different customer is tracked via session identity so staff actions are logged against the staff member, not the customer.
- `CUS-R11` Customer shopping price mode can be selling price, purchase price or zero price depending on member configuration.
- `CUS-R12` Customer addresses support separate billing and shipping address records.

**Stories:**
- `CUS-UC01` [P1] New member registers and activates account (CUS-R02, CUS-R04)
  - Given a registration, when the email activation code is confirmed, then the account activates and the code is cleared
  - Given outdated terms acceptance, when the member logs in, then they must re-accept the current terms
- `CUS-UC02` [P1] Member tops up credit and checks balance (CUS-R06, CUS-R07)
  - Given a product-type payment recorded, when balance is computed, then it increases by the payment amount
  - Given a payback payment, when balance is computed, then it decreases by the payback amount
  - Given an amount above the type maximum, when the payment is validated, then it is rejected
- `CUS-UC03` [P2] Member manages shopping lists (CUS-R08)
  - Given a member ordering for themselves, when lists are opened, then they can create and reuse lists
  - Given staff ordering for another customer, when lists are requested, then they are unavailable
- `CUS-UC04` [P2] Self-service customer uses the terminal (CUS-R09, CUS-R11)
  - Given the self-service URL, when a customer shops, then the restricted flow applies and checkout can generate an invoice
  - Given a member configured for purchase price, when browsing, then purchase prices are shown

## order-processing (OPS) - Order detail lifecycle from open to billed, cancellations with stock restore, admin edits, invoicing and feedback.
- **OrderDetail**: id_order_detail, order_state, product snapshot, amounts, pickup_day
- **OrderDetailUnit**: unit fields, mark_as_saved
- **OrderDetailFeedback**: order_detail_id, feedback
- **Invoice**: id, customer_id, filename, amounts
- **InvoiceTax**: invoice_id, tax breakdown
- **Payment**: type, amount, customer_id
- **ActionLog**: type, user_id, entity, message
- States OrderDetail: open -> order_list_sent_to_manufacturer -> billed_cashless | billed_cash
- `OPS-R01` Order details move through states OPEN, ORDER_LIST_SENT_TO_MANUFACTURER, BILLED_CASHLESS and BILLED_CASH; cashless orders track the cashless subset of states.
- `OPS-R02` Cancelling an order detail deletes it, restores the reserved stock quantity, and logs an action entry.
- `OPS-R03` Cancellation emails the customer when they opted in, and emails the manufacturer only when the detail was already sent to them and the manufacturer enabled that notification.
- `OPS-R04` Editing an order detail amount or pickup day by staff or manufacturer updates totals; amount changes on already-sent details notify the manufacturer when enabled.
- `OPS-R05` Changing an order detail's pickup day resets its state back to OPEN so it re-enters the unprocessed pool.
- `OPS-R06` Invoices are generated per customer for a pickup day, either as PDF files or via the HelloCash API when enabled, and can be sent to customers and manufacturers by cron commands.
- `OPS-R07` Order details can carry customer feedback records linked to the order line.
- `OPS-R08` Admin edits to order details (amount, price, pickup day, customer, name) write action log entries and trigger configured notifications.
- `OPS-R09` Stock restore on cancellation adds back the ordered quantity, converted through unit quantities when the line is unit-based.
- `OPS-R10` Delivery notes summarizing orders per pickup day are generated and sent to manufacturers by command.

**Stories:**
- `OPS-UC01` [P1] Staff processes weekly orders through billing states (OPS-R01, OPS-R05, OPS-R08)
  - Given open order details for a pickup day, when staff sends order lists, then details move to ORDER_LIST_SENT_TO_MANUFACTURER
  - Given a detail whose pickup day is edited, when saved, then its state resets to OPEN
- `OPS-UC02` [P1] Staff cancels an order line (OPS-R02, OPS-R03, OPS-R09)
  - Given an order detail, when cancelled with a reason, then it is deleted, stock is restored and an action log entry is written
  - Given a customer with cancellation emails enabled, when the detail is cancelled, then they receive a notification email
- `OPS-UC03` [P2] System generates and delivers invoices (OPS-R06, OPS-R10)
  - Given a pickup day with orders, when the invoice cronjob runs, then per-customer invoices are generated as PDF or HelloCash receipts
  - Given the send-invoices command, when executed, then invoices go to customers and manufacturers per configuration
- `OPS-UC04` [P3] Member leaves feedback on an order line (OPS-R07)
  - Given a delivered order detail, when the member submits feedback, then it is stored against that order detail

## admin (ADM) - Store administration covering configurations, admin areas, cronjobs, content, imports, reports and authorization policies.
- **Configuration**: key, value
- **Cronjob**: id, type, active, time_interval, last run
- **CronjobLog**: cronjob_id, run info
- **Page**: id, title, content, active
- **BlogPost**: id, title, content, date
- **Slider**: id, title, image, link, position
- **Block**: id, position, content
- **Feedback**: id, order_detail_id, text, status
- States Cronjob: scheduled -> executed -> logged; old logs purged
- `ADM-R01` Administration is split into per-area controllers (products, order details, customers, manufacturers, invoices, payments, taxes, attributes, categories, deposits, lists, pages, blog posts, sliders, feedbacks, cronjobs, configurations, reports, statistics, stock products, storage locations, tools, HelloCash) each guarded by a policy.
- `ADM-R02` Shop behavior is driven by a key-value configuration store; dozens of FCS_* flags toggle features such as purchase-price mode, pickup-day selection, self-service mode, order comments and HelloCash.
- `ADM-R03` Active cronjobs run on configured time intervals via the cron runner; each run is logged and old cronjob logs are purged.
- `ADM-R04` Scheduled commands cover sending order lists, invoices to customers and manufacturers, pickup reminders, order reminders, delivery notes, credit-balance checks and database backup.
- `ADM-R05` Content areas manage pages, blog posts, sliders and blocks for the storefront.
- `ADM-R06` Product data can be imported via CSV using dedicated import traits.
- `ADM-R07` Reports and statistics areas aggregate sales, stock and member data for the admin dashboard.
- `ADM-R08` The HelloCash integration is administered from a dedicated area for fiscal receipt handling.
- `ADM-R09` Feedback submitted on order details is reviewed in the feedbacks admin area.
- `ADM-R10` Action logs record who did what for orders, cancellations, edits and member changes, and are viewable in admin.
- `ADM-R11` Stock products and storage locations are managed separately for inventory operations.
- `ADM-R12` Policies scope each admin area to the actor's group, so admins and superadmins have different access.

**Stories:**
- `ADM-UC01` [P1] Admin configures shop features (ADM-R02)
  - Given a configuration flag like purchase-price mode, when changed, then storefront pricing behavior changes accordingly
- `ADM-UC02` [P1] Admin runs scheduled jobs (ADM-R03, ADM-R04)
  - Given an active cronjob past its interval, when the cron endpoint runs, then the job executes and a log entry is written
  - Given old cronjob logs, when a run happens, then logs older than retention are deleted
- `ADM-UC03` [P2] Admin manages catalog and members (ADM-R01, ADM-R05, ADM-R06, ADM-R11, ADM-R12)
  - Given an admin actor, when opening an area, then the policy decides access per group
  - Given a CSV file, when imported, then products are created or updated via the import trait
- `ADM-UC04` [P2] Admin reviews reports and feedback (ADM-R07, ADM-R09, ADM-R10)
  - Given order feedback, when opened in admin, then it is listed for review
  - Given a cancelled order, when action logs are viewed, then the cancellation entry shows actor and reason

## Non-functional
- `NF01` Checkout validates every cart line against live stock, product and manufacturer state before creating order details.
- `NF02` Credit balance is derived from payments minus orders and is checked against a configurable minimum before cashless checkout.
- `NF03` Order details store product name, prices, tax and pickup day snapshots so later catalog edits do not rewrite placed orders.
- `NF04` Sensitive customer fields (passwords, activation codes) are hidden from serialization and activation codes expire.
- `NF05` Every significant action (order placed, cancelled, edited) writes an action log entry with actor and message.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 12bc8b8 on branch develop of foodcoopshop/foodcoopshop (version 4.4.0-dev); coverage is partial and limited to src/ services, entities and the Admin plugin.
- `A02` Manufacturer identity is derived from the customer's email matching a manufacturer address, not a separate account type.
- `A03` FCS_* configuration flags gate optional behaviors; rules describe behavior when the feature is enabled.

## Constraints
- **team**: Small volunteer community around maintainer Mario Rothauer; each food co-op self-hosts the shop
- **deadline**: na: open-source project with continuous releases, no fixed deadline
- **budget_monthly**: na: community-maintained open-source project, no tracked budget
- **infra_allowed**: ['PHP >= 8.5 with intl, imagick, gd, mbstring, curl and bzip2 extensions', 'MySQL >= 8.0', 'Apache with mod_rewrite and shell access with cronjobs', 'Docker / Docker Compose deployment', 'SMTP email delivery', 'HelloCash fiscal receipt API endpoint (optional)']
- **infra_forbidden**: ['kubernetes orchestration', 'payment card processing gateways']

## Technical plan
- **backend**: PHP 8.5 / CakePHP 5.2 monolith (src/Controller, src/Model/Table ORM, src/Services)
- **database**: MySQL 8.0 via CakePHP ORM and migrations in config/Migrations
- **frontend**: CakePHP server-rendered views and theme assets (storefront rendering out of scope)
- **jobs**: CakePHP console commands in src/Command driven by system cron and app_queue.php
- **payments**: Derived credit balance (payments minus orders); HelloCash HTTP API for fiscal receipts
- **email**: CakePHP mailer over SMTP for activation, order confirmations, invoices and reminders
- **devops**: Dockerfile + docker-compose.yml; single-server Apache deployment with shell cron access
- `D01` Monolithic CakePHP app with cron-driven console commands instead of a message queue
  - because: Co-op order volumes are small and scheduled jobs (order lists, invoices, reminders) fit daily/weekly cron intervals
  - rejected: Redis/RabbitMQ job queue - adds infrastructure a volunteer-run co-op cannot operate
  - accepted_loss: Coarser scheduling granularity and no retry semantics beyond command-level error handling
  - revisit_when: Order volume or notification volume outgrows cron intervals
- `D02` Credit balance derived from payment rows minus order sums instead of a stored wallet column
  - because: Derivation keeps the ledger auditable and cannot drift from recorded payments (see NF02)
  - rejected: Stored balance field updated on each order - risks silent divergence
  - accepted_loss: Balance computation cost grows with payment and order history
  - revisit_when: Balance queries become a measurable performance bottleneck
- `D03` Delivery schedule computed from weekday offsets and rhythm rules instead of stored per-order dates
  - because: Weekly rhythms repeat; computing pickup days from configuration keeps exceptions cheap (see NF03 for the stored snapshots on order details)
  - rejected: Materializing delivery dates per product per week - duplicates state that config changes would stale
  - accepted_loss: Complexity concentrated in order-period and pickup-day-exception resolution
  - revisit_when: Pickup-day exception volume makes computed schedules hard to audit
- `D04` Order details snapshot product name, prices, tax, pickup day and deposit at creation
  - because: Catalog edits and price changes must not rewrite placed orders (see NF03)
  - rejected: Referencing live catalog rows at read time - historical invoices would change retroactively
  - accepted_loss: Snapshot fields duplicate catalog data and need propagation rules for still-open details (see CAT-R09)
  - revisit_when: Snapshot drift bugs appear between open order details and catalog edits

## Data model
- **Configuration**: key: string unique, value: string
- **Cronjob**: id: int, type: string, active: bool, time_interval: string, last_run: datetime
  - cronjob_id -> CronjobLog (one-to-many)
- **CronjobLog**: id: int, cronjob_id: int, run info: string
  - cronjob_id -> Cronjob (many-to-one)
- **Page**: id: int, title: string, content: text, active: bool
- **BlogPost**: id: int, title: string, content: text, date: date
- **Slider**: id: int, title: string, image: string, link: string, position: int
- **Block**: id: int, position: int, content: text
- **Feedback**: id: int, order_detail_id: int, text: string, status: string
  - order_detail_id -> OrderDetail (many-to-one)
- **Product**: id_product: int, name: string, active: bool, is_stock_product: bool, tax: decimal, delivery_rhythm fields, prices: decimal
  - manufacturer_id -> Manufacturer (many-to-one)
  - product_id -> ProductAttribute (one-to-many)
  - product_id -> StockAvailable (one-to-one)
  - product_id -> DepositProduct (one-to-one)
  - product_id -> UnitProduct (one-to-one)
  - product_id -> BarcodeProduct (one-to-one)
  - product_id -> PurchasePriceProduct (one-to-one)
  - storage_location_id -> StorageLocation (many-to-one)
  - category_products -> Category (many-to-many)
- **ProductAttribute**: id_product_attribute: int, combination: string, price: decimal, stock: int, unit: string, deposit: decimal, purchase_price: decimal
  - product_id -> Product (many-to-one)
  - product_attribute_id -> StockAvailable (one-to-one)
- **Attribute**: id_attribute: int, name: string, position: int
- **StockAvailable**: id: int, product_id: int, product_attribute_id: int, quantity: int, quantity_limit: int, sold_out_limit: int, always_available: bool
  - product_id -> Product (many-to-one)
  - product_attribute_id -> ProductAttribute (many-to-one)
- **UnitProduct**: id: int, product_id: int, unit_name: string, quantity_in_units: int, price_incl_per_unit: decimal, price_per_unit_enabled: bool
  - product_id -> Product (many-to-one)
- **DepositProduct**: id: int, product_id: int, deposit: decimal
  - product_id -> Product (many-to-one)
- **BarcodeProduct**: id: int, barcode: string, product_id: int, attribute_id: int
  - product_id -> Product (many-to-one)
  - attribute_id -> ProductAttribute (many-to-one)
- **PurchasePriceProduct**: id: int, product_id: int, price: decimal, tax: decimal
  - product_id -> Product (many-to-one)
- **Manufacturer**: id_manufacturer: int, name: string, active: bool, stock_management_enabled: bool, no_delivery_days: list, send_instant_order_notification: bool
  - customer_id -> Customer (many-to-one)
  - manufacturer_id -> Product (one-to-many)
  - manufacturer_id -> Payment (one-to-many)
- **Category**: id_category: int, name: string, position: int
  - category_products -> Product (many-to-many)
- **StorageLocation**: id: int, name: string
  - storage_location_id -> Product (one-to-many)
- **Customer**: id_customer: int, email: string, passwd: string hidden, group_id: int, member_type: string, active: bool, shopping_price: string, credit fields, terms_of_use_accepted_date: date, activate_email_code: string hidden, activate_new_password_code: string hidden
  - customer_id -> Cart (one-to-many)
  - customer_id -> OrderDetail (one-to-many)
  - customer_id -> Invoice (one-to-many)
  - customer_id -> Payment (one-to-many)
  - customer_id -> PickupDay (one-to-many)
  - customer_id -> ShoppingList (one-to-many)
  - customer_id -> AddressCustomer (one-to-one)
  - customer_id -> Manufacturer (one-to-many)
- **AddressCustomer**: id: int, customer_id: int, billing address fields, shipping address fields
  - customer_id -> Customer (many-to-one)
- **Payment**: id: int, type: string, amount: decimal, customer_id: int, manufacturer_id: int, invoice_id: int, text: string
  - customer_id -> Customer (many-to-one)
  - invoice_id -> Invoice (many-to-one)
  - manufacturer_id -> Manufacturer (many-to-one)
- **ShoppingList**: id: int, customer_id: int, name: string, position: int, is_default: bool
  - customer_id -> Customer (many-to-one)
  - shopping_list_id -> ShoppingListProduct (one-to-many)
- **ShoppingListProduct**: id: int, shopping_list_id: int, product_id: int, amount: int
  - shopping_list_id -> ShoppingList (many-to-one)
  - product_id -> Product (many-to-one)
- **PickupDayException**: id: int, original_pickup_day: date, pickup_day: date, order_possible_until: datetime, product_id: int
  - product_id -> Product (many-to-one)
- **ProductRhythm**: id: int, product_id: int, delivery_rhythm_type: string, delivery_rhythm_count: int, delivery_rhythm_send_order_list_weekday: int, delivery_rhythm_first_delivery_day: date, delivery_rhythm_order_possible_until: string
  - product_id -> Product (many-to-one)
- **PickupDay**: id: int, customer_id: int, pickup_day: date, comment: string
  - customer_id -> Customer (many-to-one)
- **DeliveryNote**: id: int, pickup_day: date, content: text
  - pickup_day_id -> PickupDay (many-to-one)
- **Cart**: id_cart: int, id_customer: int, cart_type: string, status: string
  - customer_id -> Customer (many-to-one)
  - cart_id -> CartProduct (one-to-many)
- **CartProduct**: id: int, cart_id: int, product_id: int, product_attribute_id: int, amount: int, pickup_day: date, deposit: decimal, price: decimal
  - cart_id -> Cart (many-to-one)
  - product_id -> Product (many-to-one)
  - product_attribute_id -> ProductAttribute (many-to-one)
  - cart_product_id -> OrderDetail (one-to-one)
- **OrderDetail**: id_order_detail: int, customer_id: int, product_id: int, product_attribute_id: int, product_name: string, product_amount: int, prices: decimal, tax: decimal, order_state: string, pickup_day: date, deposit: decimal
  - customer_id -> Customer (many-to-one)
  - product_id -> Product (many-to-one)
  - product_attribute_id -> ProductAttribute (many-to-one)
  - pickup_day_id -> PickupDay (many-to-one)
  - cart_product_id -> CartProduct (one-to-one)
  - order_detail_id -> OrderDetailUnit (one-to-one)
  - order_detail_id -> OrderDetailFeedback (one-to-one)
  - invoice_id -> Invoice (many-to-one)
- **OrderDetailUnit**: id: int, order_detail_id: int, unit_name: string, unit_amount: decimal, quantity_in_units: int, product_quantity_in_units: int, price_incl_per_unit: decimal, mark_as_saved: bool
  - order_detail_id -> OrderDetail (many-to-one)
- **OrderDetailFeedback**: id: int, order_detail_id: int, feedback: string
  - order_detail_id -> OrderDetail (many-to-one)
- **Invoice**: id: int, customer_id: int, filename: string, amounts: decimal, pickup_day: date
  - customer_id -> Customer (many-to-one)
  - invoice_id -> InvoiceTax (one-to-many)
  - invoice_id -> OrderDetail (one-to-many)
  - invoice_id -> Payment (one-to-many)
- **InvoiceTax**: id: int, invoice_id: int, tax breakdown: decimal
  - invoice_id -> Invoice (many-to-one)
- **ActionLog**: id: int, type: string, user_id: int, entity: string, message: string
  - user_id -> Customer (many-to-one)

## Contracts
- Contract `order_lists_to_manufacturers` [job] delivery -> customers (DEL-R08, ORD-R12, OPS-R10)
  - idempotency: Order lists are regenerated per pickup day from order details; rerunning the cron command produces the same grouping
  - on_failure: Cronjob run is logged in CronjobLog; failed sends are retried on the next scheduled run
- Contract `invoices_to_customers` [job] order-processing -> customers (OPS-R06, ADM-R04)
  - idempotency: Invoice generation per customer per pickup day; PDF filename deduplicates repeated runs
  - on_failure: Send commands log failures; customers can be re-sent manually from the admin invoices area
- Contract `order_confirmation_email` [job] ordering -> customers (ORD-R12, ORD-R13)
  - idempotency: Confirmation email is queued once per finished cart, grouped by pickup day
  - on_failure: Email failure does not roll back the order; logged for admin follow-up
- Contract `hellocash_fiscal_receipt` [http] order-processing -> HelloCash (OPS-R06, ORD-R15, ADM-R08)
  - idempotency: Receipt creation is keyed to the invoice; configuration flag gates the API path vs PDF
  - on_failure: HelloCashApiException surfaces to the admin invoice area; PDF fallback remains available
- Contract `activation_and_password_reset_email` [job] customers -> SMTP mail server (CUS-R02, CUS-R03)
  - idempotency: Activation and reset codes are single-use and cleared on consumption
  - on_failure: Codes expire by configuration; member can request a new code

---
Gate status: OK
