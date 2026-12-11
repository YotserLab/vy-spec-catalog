# Spec (generated; do not edit)

**Restaurant platform where customers order food for delivery or collection and book tables, while staff manage locations, menus, orders and reservations.**  (size M)

**Users:** customer: Guest who browses menus, places orders and makes table reservations, with or without an account; staff: Restaurant employee who manages orders, reservations, menus and stock for assigned locations; manager: Administrator who configures locations, order types, working hours, statuses and payments

**Scope:** locations with per-order-type schedules, timeslot intervals, lead times and order windows; menu catalog: categories, mealtimes, options, allergens, specials, per-location stock; cart validation and order placement for delivery and collection with configurable statuses; table reservations: timeslots, guest caps, table allocation, duration and cancellation rules

**Out of scope:** payment gateway implementations and the payregister extension internals; storefront themes, admin UI screens and the ti-ext-api REST layer; reviews, coupons engine details, drivers/dispatch and automation rules; multi-location staff assignment internals beyond permission checks; TastyIgniter 4.x rewrite (spec covers the 3.x codebase)

## locations (LOC) - Restaurant locations, order types (delivery/collection) and their working schedules that gate when ordering is possible.
- **Location**: location_id, location_name, location_status, options, address fields
- **OrderType**: code (delivery|collection), schedule type, minimum order total, interval, lead time, future days window, schedule restriction ASAP/later/both
- **WorkingHour**: location_id, weekday, type (opening|delivery|collection), opening_time, closing_time, status, open_all_day
- **DeliveryArea**: location_id, area polygon/conditions, priority
- States Location: active -> inactive (inactive locations are hidden from ordering)
- States OrderType: enabled -> disabled per location
- `LOC-R01` Each location stores working hours per weekday and per schedule type (opening, delivery, collection); an entry can be 24 hours or have explicit open/close times.
- `LOC-R02` Ordering is only possible while the selected order type's schedule reports open at the chosen order datetime.
- `LOC-R03` Order types (delivery, collection) are independently enable-able per location; a disabled type cannot be ordered.
- `LOC-R04` Each order type has its own timeslot interval, lead time, minimum order total and allowed scheduling window (ASAP-only, later-only or both).
- `LOC-R05` A chosen order datetime must fall inside the order type's minimum-future-days to maximum-future-days window and inside an open schedule slot.
- `LOC-R06` ASAP orders are allowed only when the schedule restriction permits them and no minimum future days is set; the effective time becomes now.
- `LOC-R07` Delivery orders require a valid customer position when the location enforces user position for delivery.
- `LOC-R08` Delivery carries a computed charge that depends on the cart subtotal; when the charge cannot be computed the order is rejected.
- `LOC-R09` Menus, categories and mealtimes can be restricted to specific locations via locationable relations.

**Stories:**
- `LOC-UC01` [P1] Customer picks delivery vs collection at a location (LOC-R03, LOC-R04)
  - Given a location with collection enabled and delivery disabled, when the customer chooses, then only collection proceeds to checkout
- `LOC-UC02` [P1] Order time validation against schedule and window (LOC-R02, LOC-R05, LOC-R06)
  - Given kitchen closes at 22h, when the customer picks 23h for collection, then checkout rejects with outside-hours error
  - Given ASAP-only restriction, when the customer picks a future slot, then only ASAP is accepted
- `LOC-UC03` [P2] Delivery order below minimum total is blocked (LOC-R04, LOC-R08)
  - Given a $10 minimum for delivery, when the cart totals $8, then checkout reports below-minimum and cannot place the order
- `LOC-UC04` [P3] Manager configures distinct schedules per order type (LOC-R01, LOC-R04)
  - Given delivery hours shorter than opening hours, when a customer orders delivery at a time the kitchen is open but delivery is closed, then the slot is unavailable

## catalog (CAT) - Menu items with categories, mealtimes, options, allergens, specials and per-location stock tracking.
- **Menu**: menu_id, menu_name, menu_description, menu_price, minimum_qty, menu_status, order_restriction
- **Category**: category_id, category_name, priority, category_status, locationable
- **Mealtime**: mealtime_id, mealtime_name, start_time, end_time, mealtime_status, locationable
- **MenuOption**: menu_option_id, option_name, required, display_type, min_selected, max_selected
- **MenuSpecial**: special_id, type, validity (forever|period|recurring), start/end dates, price
- **Stock**: stock_id, stockable_id, location_id, quantity, is_tracked, low_stock_threshold, low_stock_alert_sent
- States Menu: enabled -> disabled (menu_status)
- States Mealtime: enabled -> disabled
- States MenuSpecial: active -> expired (validity period or recurring weekday+time window)
- States Stock: in_stock -> sold | returned | waste | recount (quantity movements, not a status lifecycle)
- `CAT-R01` Only menus with menu_status enabled are listed on the storefront; disabled menus are hidden.
- `CAT-R02` A menu with mealtimes is purchasable only when at least one enabled mealtime window contains the order datetime.
- `CAT-R03` order_restriction can limit a menu to specific order types (delivery/collection); restricted menus are rejected at cart validation for other types.
- `CAT-R04` Menu options may be required and declare min/max selected counts; quantity-type options count summed quantities instead of selections.
- `CAT-R05` Specials have a validity mode - forever, a fixed period, or recurring on selected weekdays within a daily time window; expired specials are inactive.
- `CAT-R06` Specials can override price as fixed amount or percentage of the menu price.
- `CAT-R07` Stock is tracked per menu per location; only tracked items decrement and are validated at checkout.
- `CAT-R08` Stock movements use explicit states (sold, returned, waste, restock, recount, in_stock) recorded in stock history.
- `CAT-R09` When tracked stock reaches zero the item is out of stock; when it falls to the low-stock threshold a one-time low-stock alert email is sent to the location.
- `CAT-R10` A menu's minimum_qty forces order quantities to be multiples of it and at least the minimum.
- `CAT-R11` Categories and mealtimes are locationable, so catalog visibility differs per restaurant location.

**Stories:**
- `CAT-UC01` [P1] Customer orders a menu item with required options (CAT-R02, CAT-R04, CAT-R10)
  - Given a burger requiring a size option with min 1 max 1, when the customer orders without choosing, then cart validation rejects it
  - Given minimum_qty 2, when the customer orders 3, then validation rejects the non-multiple quantity
- `CAT-UC02` [P1] Breakfast menu only sellable in the morning (CAT-R02)
  - Given pancakes available 07:00-11:00, when ordered at 14:00, then the item fails mealtime validation with the window listed
- `CAT-UC03` [P2] Special price applies during its validity window (CAT-R05, CAT-R06)
  - Given a recurring Friday 17:00-19:00 20 percent special, when ordering Friday 18:00, then the discounted price applies; other times pay full price
- `CAT-UC04` [P2] Stock depletion blocks further orders and alerts staff (CAT-R07, CAT-R09)
  - Given 5 units left at the location, when a customer orders 6, then checkout reports low stock; at 0 the item is out of stock
  - Given stock hits the low threshold, when updated, then a single low-stock alert email is sent
- `CAT-UC05` [P3] Manager restricts a menu to delivery only (CAT-R03)
  - Given a family pack restricted to delivery, when ordered for collection, then cart validation rejects it

## orders (ORD) - Cart validation, order placement for delivery/collection, status lifecycle and cancellation rules.
- **Order**: order_id, customer_id, location_id, order_type, order_date, order_time, order_time_is_asap, payment, processed, status_id, total_items, order_total, hash, address_id
- **OrderStatus**: status_id, status_name, status_for (order|reservation), status_color
- **OrderTotal**: order_id, code, title, value, is_summable
- **PaymentLog**: order_id, message, is_success, is_refundable, request, response
- States Order: unpaid/processed -> completed | canceled (statuses from configurable catalog; default, completed and canceled ids are settings)
- `ORD-R01` Checkout validates in order - non-empty cart, location present, order type enabled, order time inside schedule window, then per-item menu, option, quantity and stock rules.
- `ORD-R02` A delivery order requires a delivery address; the address is created or updated and becomes the customer's default.
- `ORD-R03` The placed order records order_type, location, customer, order_date/time; ASAP flag and lead time are applied to the scheduled datetime.
- `ORD-R04` Orders with total 0 skip payment selection; positive totals require an active payment method applicable to the order total, including any payment fee condition.
- `ORD-R05` Every order gets a unique random hash at creation for unauthenticated lookup.
- `ORD-R06` Order lines and totals are snapshotted from the cart at save time; later cart changes do not alter the order.
- `ORD-R07` Status changes append to status history with optional customer notification and assignee; default status comes from settings when none chosen.
- `ORD-R08` An order counts as completed only when payment was processed and it holds the configured completed status; canceled is the configured canceled status.
- `ORD-R09` Cancellation is allowed only while the order datetime is in the future and beyond the location's order-cancellation timeout for that order type.
- `ORD-R10` Payment attempts are logged with success flag, request/response payloads and refundability for reconciliation.
- `ORD-R11` Minimum order total per order type is enforced against the cart subtotal before placement.

**Stories:**
- `ORD-UC01` [P1] Customer places a delivery order end to end (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R06)
  - Given a valid cart and address, when the customer pays, then an order is saved with lines, totals, order_type and a unique hash
  - Given an empty cart, when checkout runs, then validation fails before any order is created
- `ORD-UC02` [P1] ASAP order gets lead-time-shifted datetime (ORD-R03)
  - Given ASAP selected with a 30-minute lead, when the order is placed at 19:00, then order_time becomes 19:30 and order_time_is_asap is set
- `ORD-UC03` [P2] Staff advances order status with notification (ORD-R07, ORD-R08)
  - Given a new order, when staff sets status to preparing with notify, then history records it and the customer is emailed; completed requires processed payment
- `ORD-UC04` [P2] Customer cancels within the allowed window (ORD-R09)
  - Given an order 2 hours ahead and a 1-hour cancellation timeout, when the customer cancels, then the canceled status is applied; inside the timeout it is refused
- `ORD-UC05` [P3] Zero-total order skips payment (ORD-R04)
  - Given a fully discounted cart totaling 0, when placing the order, then no payment method is required

## reservations (RSV) - Table booking flow: timeslot generation, per-slot guest caps, table allocation and reservation lifecycle.
- **Reservation**: reservation_id, customer_id, location_id, table_id, guest_num, occasion_id, reserve_date, reserve_time, duration, status_id, notify, hash
- **ReservationTable**: reservation_id, table_id
- **Table**: table_id, table_name, min_capacity, max_capacity, extra_capacity, is_joinable, table_status, priority
- **ReservationStatus**: status_id, status_name, status_for=reservation, status_color
- States Reservation: pending -> confirmed | canceled (statuses from configurable reservation catalog; default, confirmed and canceled ids are settings)
- `RSV-R01` Bookable timeslots are generated from the location opening schedule at the reservation interval, filtered by lead time and maximum advance days.
- `RSV-R02` When the location enforces a guest limit per timeslot, a slot is fully booked once summed guest_num of non-canceled reservations within a 2-minute window would exceed the limit.
- `RSV-R03` A reservation stores reserve_date, reserve_time and guest_num; duration defaults to the location reservation stay time unless overridden.
- `RSV-R04` Table allocation picks the first non-reserved active table whose min/max capacity fits the party; failing that, joinable tables are combined until all guests are seated.
- `RSV-R05` A table is considered reserved for a datetime when the reservation window (start minus duration-2 minutes to start plus duration) contains that datetime and the status is the confirmed status.
- `RSV-R06` New reservations start with the configured default reservation status and record status history.
- `RSV-R07` Cancellation is allowed only for future reservations beyond the location's reservation-cancellation timeout.
- `RSV-R08` Every reservation gets a unique random hash; lookup by hash can be restricted to the owning customer.
- `RSV-R09` Staff can assign or reassign tables and guests after creation; table links sync through a pivot.
- `RSV-R10` Occasion is a fixed vocabulary (birthday, anniversary, celebrations, parties) defaulting to not applicable.

**Stories:**
- `RSV-UC01` [P1] Customer books a table for a party (RSV-R01, RSV-R03, RSV-R04, RSV-R06)
  - Given free timeslots tonight, when a party of 4 books 19:00, then a reservation is created with the default status, stay-time duration and allocated tables
  - Given only joinable 2-tops free, when a party of 5 books, then two joinable tables are allocated together
- `RSV-UC02` [P1] Popular slot hits the guest cap (RSV-R02)
  - Given a 20-guest slot limit and 18 booked, when a party of 3 tries the same slot, then the slot reports fully booked
- `RSV-UC03` [P2] Customer cancels a future reservation (RSV-R07, RSV-R08)
  - Given a reservation tomorrow beyond the timeout, when the customer cancels via hash, then the canceled status is applied and tables free up
  - Given a reservation inside the timeout window, when cancel is attempted, then it is refused
- `RSV-UC04` [P2] Staff manages the floor plan calendar (RSV-R05, RSV-R09)
  - Given overlapping reservations on the same table, when viewed on the calendar, then each shows its guest count, tables and status color
- `RSV-UC05` [P3] Reservation emails go to configured recipients (RSV-R06)
  - Given reservation_email settings include customer and location, when a reservation is saved, then both receive the templated mail

## Non-functional
- `NF01` Order and reservation datetimes are location-local wall-clock times; ASAP orders shift forward by the configured lead time at placement.
- `NF02` Order and reservation statuses are configurable catalogs flagged per type (order vs reservation); completed/canceled/default ids come from settings.
- `NF03` Public order and reservation records carry a unique random hash used to fetch them without login.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes the 3.x codebase at commit bf5602e on branch 3.x; the repository default branch 4.x is only an application skeleton and the restaurant modules live in app/admin plus ti-ext-* extensions.
- `A02` Location options (stay time, intervals, timeouts) are stored as JSON location_options rows; option keys are treated as configuration, not entities.

## Constraints
- **team**: TastyIgniter open-source maintainers plus the ti-ext-* extension ecosystem contributors
- **deadline**: na: rolling open-source releases on the 3.x branch with no fixed delivery deadline
- **budget_monthly**: na: self-hosted Laravel application; cost is the web server, database and queue worker
- **infra_allowed**: ['PHP 7.4+ web server running Laravel 8', 'MySQL database (SQLite supported for tests)', 'Laravel queue worker on the database or Redis driver', 'SMTP server for transactional mail such as low-stock alerts']
- **infra_forbidden**: ['serverless-only deployment (long-running PHP process and queue workers required)', 'multi-tenant SaaS control plane (the model is one restaurant business with branch locations)']

## Technical plan
- **language**: PHP 7.4+ with Laravel 8
- **db**: MySQL via Eloquent (SQLite for tests)
- **storefront**: server-rendered storefront pages with cart and checkout forms
- **admin**: ti-ext-admin extension modules under app/admin for staff and managers
- **jobs**: Laravel queues on the database or Redis driver for mail and deferred work
- **extensions**: ti-ext-* composer extensions provide ordering, payments and API extras
- `D01` Order and reservation scheduling uses location-local wall-clock times
  - because: opening hours, lead times, timeslot intervals and ASAP windows are per-location business schedules (NF01, LOC-R01, LOC-R04)
  - rejected: UTC-normalized scheduling across locations
  - accepted_loss: daylight-saving edge cases must be handled per location
  - revisit_when: locations span multiple timezones as first-class configuration
- `D02` Order and reservation statuses are configurable catalogs flagged per type
  - because: each restaurant customizes its lifecycles without code changes; completed, canceled and default ids come from settings (NF02)
  - rejected: hardcoded status enums in the domain model
  - accepted_loss: every flow must resolve status ids from settings rather than constants
  - revisit_when: statuses need per-status behavior beyond enabled flags
- `D03` Public order and reservation records carry a unique random hash for unauthenticated lookup
  - because: guests order and book without accounts, so lookup needs a bearer-style secret (NF03)
  - rejected: session-bound or account-required record access
  - accepted_loss: the hash is a bearer secret; leaking it exposes the record
  - revisit_when: guest lookup needs finer-grained authorization
- `D04` Stock is tracked per menu per location with explicit movement states
  - because: inventory differs across branches and movements need audit (CAT-R07, CAT-R08)
  - rejected: a single global stock counter per menu
  - accepted_loss: stock arithmetic is duplicated and reconciled per location
  - revisit_when: shared central-kitchen stock must be modeled

## Data model
- **Location**: location_id, location_name, location_status, options, address fields
  - location_id -> WorkingHour (one-to-many)
  - location_id -> DeliveryArea (one-to-many)
  - location_id -> Order (one-to-many)
  - location_id -> Reservation (one-to-many)
  - location_id -> Table (one-to-many)
  - location_id -> Stock (one-to-many)
- **OrderType**: code, schedule type, minimum order total, interval, lead time, future days window, schedule restriction
  - location_id -> Location (many-to-one)
  - schedule type -> WorkingHour (one-to-many)
- **WorkingHour**: location_id, weekday, type, opening_time, closing_time, status, open_all_day
  - location_id -> Location (many-to-one)
- **DeliveryArea**: location_id, area polygon/conditions, priority
  - location_id -> Location (many-to-one)
- **Menu**: menu_id, menu_name, menu_description, menu_price, minimum_qty, menu_status, order_restriction
  - menu_options -> MenuOption (many-to-many)
  - menu_id -> MenuSpecial (one-to-many)
  - stockable_id -> Stock (one-to-many)
- **Category**: category_id, category_name, priority, category_status, locationable
- **Mealtime**: mealtime_id, mealtime_name, start_time, end_time, mealtime_status, locationable
- **MenuOption**: menu_option_id, option_name, required, display_type, min_selected, max_selected
  - menu_options -> Menu (many-to-many)
- **MenuSpecial**: special_id, type, validity, start/end dates, price
  - menu_id -> Menu (many-to-one)
- **Stock**: stock_id, stockable_id, location_id, quantity, is_tracked, low_stock_threshold, low_stock_alert_sent
  - location_id -> Location (many-to-one)
  - stockable_id -> Menu (many-to-one)
- **Order**: order_id, customer_id, location_id, order_type, order_date, order_time, order_time_is_asap, payment, processed, status_id, total_items, order_total, hash, address_id
  - location_id -> Location (many-to-one)
  - status_id -> OrderStatus (many-to-one)
  - order_id -> OrderTotal (one-to-many)
  - order_id -> PaymentLog (one-to-many)
- **OrderStatus**: status_id, status_name, status_for, status_color
  - status_id -> Order (one-to-many)
  - status_id -> Reservation (one-to-many)
- **OrderTotal**: order_id, code, title, value, is_summable
  - order_id -> Order (many-to-one)
- **PaymentLog**: order_id, message, is_success, is_refundable, request, response
  - order_id -> Order (many-to-one)
- **Reservation**: reservation_id, customer_id, location_id, table_id, guest_num, occasion_id, reserve_date, reserve_time, duration, status_id, notify, hash
  - location_id -> Location (many-to-one)
  - status_id -> ReservationStatus (many-to-one)
  - table_id -> Table (many-to-one)
  - reservation_id -> ReservationTable (one-to-many)
- **ReservationTable**: reservation_id, table_id
  - reservation_id -> Reservation (many-to-one)
  - table_id -> Table (many-to-one)
- **Table**: table_id, table_name, min_capacity, max_capacity, extra_capacity, is_joinable, table_status, priority
  - location_id -> Location (many-to-one)
  - table_id -> Reservation (one-to-many)
  - table_id -> ReservationTable (one-to-many)
- **ReservationStatus**: status_id, status_name, status_for, status_color
  - status_id -> Reservation (one-to-many)

## Contracts
- Contract `order-checkout` [http] orders -> customer storefront (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05, ORD-R06, ORD-R09, ORD-R11)
  - idempotency: checkout validation is deterministic per cart snapshot; order lines and totals are frozen at save time (ORD-R01, ORD-R06)
- Contract `payment-callbacks` [http] payment gateways -> orders (ORD-R04, ORD-R08, ORD-R10)
  - idempotency: payment attempts are logged with request/response payloads so retries reconcile against the same payment record (ORD-R10)
- Contract `reservation-booking` [http] reservations -> customer storefront (RSV-R01, RSV-R02, RSV-R03, RSV-R04, RSV-R05, RSV-R06, RSV-R07, RSV-R08)
  - idempotency: timeslot capacity is enforced by summing non-canceled reservations in a window, so repeated bookings cannot oversell a slot (RSV-R02, RSV-R05)
- Contract `stock-alert-mail` [job] catalog -> location managers (CAT-R07, CAT-R08, CAT-R09)
  - idempotency: the low_stock_alert_sent flag makes the alert one-time per stock record until quantity recovers (CAT-R09)
  - on_failure: a failed send retries through the Laravel queue; the flag prevents duplicate alerts on retry

---
Gate status: OK
