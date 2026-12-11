# Spec (generated; do not edit)

**Hotel property management system where guests book rooms online and staff manage room inventory, nightly rates, reservations and stay lifecycle.**  (size M)

**Users:** guest: Customer who searches availability, books rooms and manages their reservation; receptionist: Back-office employee who assigns rooms, checks guests in/out and handles no-shows; manager: Administrator who configures hotels, room types, rates, restrictions and booking statuses

**Scope:** hotel/branch, room type and physical room inventory with amenities; per-night feature pricing with date, weekday and customer-group restrictions; reservation search, booking, room allocation, check-in/check-out and no-show lifecycle; booking constraints: minimum booking offset, maximum checkout offset, length-of-stay limits and disabled room dates; service products attachable to room types or hotels

**Out of scope:** channel manager and OTA connectivity (Google Hotel, CMS connector); payment gateway internals, refunds rules engine and invoices; housekeeping/cleaner module, reviews, reports and dashboards; PrestaShop cart, catalog, CMS and customer account internals; webservice API and multilingual administration

## rooms (RM) - Hotel branch, room type (sellable product) and physical room inventory with disable-date blocks.
- **Hotel**: id_hotel, name, active, check_in_time, check_out_time
- **RoomType**: id_product, id_hotel, name, max_adults, max_children, max_guests, active
- **Room**: id_room, id_hotel, id_product, room_num, id_status, comment
- **RoomDisableDate**: id, id_room, date_from, date_to
- **Amenity**: id, name, type
- States Room: active -> inactive (inactive rooms are excluded from availability search)
- `RM-R01` Every physical room belongs to exactly one hotel branch and one room type product; the room type carries the sellable name and occupancy limits.
- `RM-R02` A room type exposes max_adults, max_children and max_guests, which bound how many people a booking of that type may declare.
- `RM-R03` A room can be set inactive; inactive rooms never appear in availability search results.
- `RM-R04` Staff can block a physical room for a date range; a disabled range makes the room unavailable for any booking overlapping it.
- `RM-R05` Disabled ranges are stored per room with from/to dates and validated so that from precedes to.
- `RM-R06` Deleting a room type removes all its disabled-date rows so stale blocks cannot linger.
- `RM-R07` Hotels and room types can be flagged not sellable at the front office, which hides them from guest search and removes them from the cart at checkout validation.
- `RM-R08` Amenities are catalog entities attachable to hotels, room types and rooms for filtering and display.

**Stories:**
- `RM-UC01` [P1] Manager configures rooms under a room type of a hotel branch (RM-R01, RM-R02)
  - Given a hotel branch, when the manager creates a room type with max occupancy and adds numbered rooms, then guests can search and book that type
  - Given a room without a room type or hotel, when saved, then required-field validation rejects it
- `RM-UC02` [P2] Receptionist blocks a room for maintenance over a date range (RM-R04, RM-R05)
  - Given room 12 free in July, when staff disables 10-20 July, then no booking overlapping that range can allocate room 12
  - Given a disable range whose end precedes its start, when saved, then validation rejects it
- `RM-UC03` [P2] Guest searches only active, front-office sellable room types (RM-R03, RM-R07)
  - Given a room type marked not for front office, when a guest searches, then it is absent from results and purged from the cart
- `RM-UC04` [P3] Manager removes a room type and its disabled dates are cleaned up (RM-R06)
  - Given a room type with disable ranges, when it is deleted, then its disabled-date rows are removed with it

## rates (RAT) - Per-night room-type pricing plans with impact modes and date/weekday/group restrictions.
- **FeaturePrice**: id_feature_price, id_product, id_cart, id_guest, id_room, impact_way, impact_type, impact_value, active, feature_price_name
- **PriceRestriction**: id, id_feature_price, date_from, date_to, date_selection_type, is_special_days_exists, special_days
- `RAT-R01` A feature price belongs to a room-type product and may optionally be scoped to a specific cart, guest or room.
- `RAT-R02` Each price has an impact way (decrease, increase or fix the price) and an impact type (percentage or fixed amount) applied to the room nightly price.
- `RAT-R03` A price becomes eligible on a stay date only when an active restriction covers that date; restrictions are either a date range or specific calendar days.
- `RAT-R04` When several price plans match a date, the applicable plan is chosen by a configurable priority order across specific date, special weekday and date range selections.
- `RAT-R05` Prices can be restricted to customer groups, so different guest segments see different nightly rates.
- `RAT-R06` Cart/guest/room-scoped prices take precedence over generic product prices for the same date.
- `RAT-R07` The stay total is the sum of the per-night resolved prices across the booking date range, computed tax-aware.

**Stories:**
- `RAT-UC01` [P1] Guest sees seasonal nightly price during search and checkout (RAT-R03, RAT-R04, RAT-R07)
  - Given a weekend surcharge price plan covering Saturdays, when a guest books Friday to Sunday, then Saturday night uses the surcharge and other nights the base price
- `RAT-UC02` [P2] Manager stacks a percentage discount for a customer group (RAT-R02, RAT-R05)
  - Given a 10 percent decrease price restricted to the VIP group, when a VIP books, then each night is 10 percent below the resolved base price
- `RAT-UC03` [P2] Priority resolves overlapping price plans on the same date (RAT-R04)
  - Given both a specific-date price and a date-range price covering the same night, when the priority order lists specific date first, then the specific-date price wins
- `RAT-UC04` [P3] Inactive prices never apply (RAT-R03)
  - Given a price plan deactivated by the manager, when any stay date is priced, then the plan is ignored

## bookings (BKG) - Reservation lifecycle from cart booking to room assignment, check-in, check-out, no-show and cancellation.
- **Booking**: id, id_order, id_order_detail, id_cart, id_room, id_hotel, id_customer, id_product, booking_type, id_status, date_from, date_to, check_in, check_out, adults, children, child_ages, total_price_tax_excl, total_price_tax_incl, total_paid_amount, is_back_order, comment
- **BookingStatus**: id_status, name, color, is_terminal
- **BookingStatusHistory**: id, id_booking, id_status, date_add
- **GuestDetail**: id, booking reference, guest fields per configurable registry
- States Booking: assigned -> checked_in -> checked_out | no_show | cancelled (transitions per status catalog; checked_out and no_show may revert to assigned/checked_in)
- `BKG-R01` A booking requires a room type product, hotel, customer, status, booking type and the stay date range; prices and guest counts are required fields.
- `BKG-R02` Booking type is either auto-allotment (system picks a room) or manual (staff assigns a specific room).
- `BKG-R03` New cart bookings start in the assigned status with room allocation resolved by the availability engine.
- `BKG-R04` Status transitions are restricted to the allowed-next list of the current status; checked-in can revert to assigned, checked-out can revert to assigned or checked-in, and no-show can move to assigned, checked-in or cancelled when not terminal.
- `BKG-R05` A booking records check-in and check-out timestamps plus planned checkout; after check-out the effective end of stay becomes the check-out timestamp for availability purposes.
- `BKG-R06` Cancelled and no-show bookings never count as occupying a room; refunded bookings are excluded via the order-return linkage.
- `BKG-R07` Overlapping active bookings on the same physical room conflict; a checked-out booking only blocks until its check-out time, not its original date_to.
- `BKG-R08` Guests per booking declare adults and children with optional child ages; counts must fit the room type occupancy limits.
- `BKG-R09` Every status change appends a row to the booking status history with timestamp.
- `BKG-R10` Bookings can be reallocated or swapped to another available room of the same room type, with a price difference carried to the order.
- `BKG-R11` Cart validation before payment removes room types not sellable at front office and service products whose room/hotel associations no longer hold.
- `BKG-R12` Guest registry fields (identity, travel, billing sections) are configurable per installation through a guest-customization registry.

**Stories:**
- `BKG-UC01` [P1] Guest completes a room booking through checkout (BKG-R01, BKG-R02, BKG-R03, BKG-R11)
  - Given available rooms for the dates, when the guest pays, then a booking per room line is created in assigned status linked to the order
  - Given a cart holding a room type hidden from front office, when checkout validation runs, then that booking data is removed and payment is blocked with an error
- `BKG-UC02` [P1] Receptionist checks a guest in and out (BKG-R04, BKG-R05, BKG-R09)
  - Given an assigned booking, when the receptionist marks check-in then check-out, then timestamps are stored, history rows are appended and the room frees at check-out time
  - Given a checked-in booking, when staff tries an illegal transition, then it is rejected by the transition table
- `BKG-UC03` [P2] Guest cancels or staff marks no-show (BKG-R04, BKG-R06)
  - Given an assigned booking, when it is cancelled, then it stops occupying the room in all availability queries
  - Given a past arrival never checked in, when staff marks no-show, then the booking is flagged and excluded from occupancy
- `BKG-UC04` [P2] Staff moves a booking to a different physical room (BKG-R10, BKG-R07)
  - Given a booking on room A and a free room B of the same type for the stay, when staff reallocates, then the booking points to room B and any price difference is recorded
  - Given room B already booked over the stay, when reallocation is attempted, then no overlapping assignment is allowed
- `BKG-UC05` [P3] Booking survives a room-type deletion edge through cart revalidation (BKG-R11)
  - Given a service product linked to a room type that lost its association, when the cart is validated, then the service line is dropped

## availability (AVL) - Room search and allocation engine computing bookable rooms, occupancy fit and unavailable reasons.
- **SearchResult**: room_type, available_count, unavailable reasons per room
- **CartBooking**: id_cart, id_product, id_room, date_from, date_to, adults, children, booking_type
- `AVL-R01` Availability is computed per stay range; two ranges conflict when they overlap as half-open intervals, so a checkout day equals the next check-in day.
- `AVL-R02` Cancelled, no-show and refunded bookings are excluded from occupancy; a checked-out booking occupies only until its check-out timestamp.
- `AVL-R03` Physical rooms disabled for a date range are reported unavailable with a dedicated reason during that range.
- `AVL-R04` A room type is bookable only if the number of sellable physical rooms of that type covers the requested quantity for every night of the stay.
- `AVL-R05` Search results distinguish fully available room types from partially available ones and from types with no availability.
- `AVL-R06` When a requested room type cannot satisfy occupancy, the engine reports the specific unsatisfied constraint (capacity, dates, disabled rooms).
- `AVL-R07` Back-order bookings (is_back_order) represent demand exceeding physical inventory and are tracked separately from guaranteed allocations.
- `AVL-R08` Cart bookings participate in availability as pseudo-bookings so concurrent cart lines cannot double-book the same room.
- `AVL-R09` Search can be scoped by hotel branch and room type, and results are cached per parameter set.

**Stories:**
- `AVL-UC01` [P1] Guest searches rooms for a date range and occupancy (AVL-R01, AVL-R04, AVL-R05)
  - Given 2 Deluxe rooms and a request for 3, when searching, then Deluxe shows partial/no availability while other types remain bookable
  - Given a stay ending the day another begins, when both are booked, then neither conflicts with the other
- `AVL-UC02` [P1] System allocates a physical room for an auto-allotment booking (AVL-R01, AVL-R02, AVL-R08)
  - Given two rooms of a type and overlapping cart bookings for both, when allocation runs, then each booking gets a distinct non-conflicting room or one becomes back-order
- `AVL-UC03` [P2] Staff inspects why a room type is unavailable (AVL-R03, AVL-R06)
  - Given all rooms of a type blocked by disable dates, when staff searches, then the result reports the disabled-rooms reason instead of a generic failure
- `AVL-UC04` [P2] Overbooking demand creates back orders (AVL-R07)
  - Given demand exceeding sellable rooms for a date, when the hotel allows back orders, then excess lines are recorded flagged as back orders

## restrictions (RST) - Booking window limits and per-room-type length-of-stay rules enforced on search and checkout.
- **OrderRestrictDate**: id_hotel, min_booking_offset, max_checkout_offset, use_global_min_booking_offset, use_global_max_checkout_offset
- **LosRestriction**: id, id_room_type, date_from, date_to, min_los, max_los
- `RST-R01` A stay start date must be at least today plus the hotel minimum booking offset; when the hotel does not override, the global configured offset applies.
- `RST-R02` A stay end date must not exceed today plus the maximum checkout offset; per-hotel override wins over the global setting.
- `RST-R03` The stay end must be strictly after the stay start, and both dates must parse as valid dates.
- `RST-R04` Room types can carry length-of-stay restrictions per date range, each with a minimum and maximum number of nights.
- `RST-R05` Length-of-stay restriction date ranges for the same room type must not overlap each other.
- `RST-R06` Saving a LOS restriction validates required fields, unsigned-integer min/max, min <= max and strictly ordered dates.
- `RST-R07` Checkout-time validation re-runs booking restriction checks and blocks payment when cart bookings violate them.

**Stories:**
- `RST-UC01` [P1] Guest cannot book inside the minimum offset window (RST-R01, RST-R03)
  - Given a hotel with 2-day minimum offset, when a guest picks tomorrow, then the date is rejected and search offers only eligible dates
- `RST-UC02` [P1] Manager caps how far ahead guests can book (RST-R02)
  - Given max checkout offset of 365 days, when a stay ends beyond that date, then validation rejects it
- `RST-UC03` [P2] Manager enforces minimum nights during high season (RST-R04, RST-R05, RST-R06)
  - Given a July range requiring 3-7 nights, when a guest books 2 nights overlapping July, then the stay is rejected
  - Given two LOS ranges that overlap, when saved, then validation reports the conflicting rows

## Non-functional
- `NF01` Booking date ranges are half-open intervals [date_from, date_to); a booking ends exactly when the next one may begin.
- `NF02` Booking statuses are a configurable catalog; only transitions listed for the current status are allowed.
- `NF03` Room-night prices are computed per stay date and summed; the applicable price plan is chosen by a configurable priority order.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit dad4ef2 on develop of QloApps/QloApps; coverage is partial (hotel domain only, not the inherited PrestaShop shop core).
- `A02` Employees share one permission system (profiles); the spec names roles by function, not by profile id.

## Constraints
- **team**: na: upstream open-source project (QloApps/QloApps); no delivery team
- **deadline**: na: upstream open-source project; no delivery deadline
- **budget_monthly**: na: upstream open-source project; no hosting budget
- **infra_allowed**: ['classic PHP deployment on Apache/Nginx with PHP-FPM', 'MySQL/MariaDB relational database (PrestaShop core schema)', 'single-server or shared-hosting PHP runtime', 'optional Varnish page cache and cron workers for scheduled tasks']
- **infra_forbidden**: ['NoSQL or non-relational primary datastore', 'serverless PHP runtime without a persistent MySQL/MariaDB database']

## Technical plan
- **backend**: PHP on the PrestaShop-derived QloApps core (classes/, controllers/, override/)
- **frontend**: Smarty templates with jQuery for the hotel front office and back office
- **database**: MySQL/MariaDB through the PrestaShop Db layer
- **cache**: optional file/Redis page cache plus cron workers for scheduled tasks
- **integrations**: channel managers, payment gateways and the webservice API stay external/out of scope
- `D01` Keep hotel booking logic inside the PrestaShop override layer (override/ + classes/) instead of forking the shop core.
  - because: Upstream QloApps inherits the PrestaShop cart, order and customer model; constraints.infra_forbidden rules out replacing the relational store.
  - rejected: A standalone booking engine decoupled from the shop core
  - accepted_loss: Hotel rules stay coupled to the cart/order schema and upgrade path.
  - revisit_when: If upstream ever drops the PrestaShop base.
- `D02` Model stay ranges as half-open date intervals [date_from, date_to) evaluated per night.
  - because: NF01 fixes the interval semantics so a checkout day equals the next check-in day without overlap.
  - rejected: Closed intervals or pure timestamp overlap checks
  - accepted_loss: Boundary-day cases must be handled explicitly in every availability query.
  - revisit_when: If upstream moves to per-night inventory rows.
- `D03` Resolve the nightly price per stay date and sum it, choosing the plan by configurable priority.
  - because: NF03 and RAT-R04 require per-date price resolution across specific date, weekday and range selections.
  - rejected: A single flat price per room type per booking
  - accepted_loss: Price computation cost grows linearly with stay length.
  - revisit_when: If upstream simplifies to flat per-room-type pricing.

## Data model
- **SearchResult**: room_type, available_count, unavailable reasons per room
  - room_type -> RoomType (many-to-one)
- **CartBooking**: id_cart, id_product, id_room, date_from, date_to, adults, children, booking_type
  - id_room -> Room (many-to-one)
  - id_product -> RoomType (many-to-one)
- **Booking**: id, id_order, id_order_detail, id_cart, id_room, id_hotel, id_customer, id_product, booking_type, id_status, date_from, date_to, check_in, check_out, adults, children, child_ages, total_price_tax_excl, total_price_tax_incl, total_paid_amount, is_back_order, comment
  - id_room -> Room (many-to-one)
  - id_hotel -> Hotel (many-to-one)
  - id_product -> RoomType (many-to-one)
  - id_status -> BookingStatus (many-to-one)
- **BookingStatus**: id_status, name, color, is_terminal
- **BookingStatusHistory**: id, id_booking, id_status, date_add
  - id_booking -> Booking (many-to-one)
  - id_status -> BookingStatus (many-to-one)
- **GuestDetail**: id, booking reference, guest fields per configurable registry
  - booking reference -> Booking (many-to-one)
- **FeaturePrice**: id_feature_price, id_product, id_cart, id_guest, id_room, impact_way, impact_type, impact_value, active, feature_price_name
  - id_product -> RoomType (many-to-one)
  - id_room -> Room (many-to-one)
- **PriceRestriction**: id, id_feature_price, date_from, date_to, date_selection_type, is_special_days_exists, special_days
  - id_feature_price -> FeaturePrice (many-to-one)
- **OrderRestrictDate**: id_hotel, min_booking_offset, max_checkout_offset, use_global_min_booking_offset, use_global_max_checkout_offset
  - id_hotel -> Hotel (many-to-one)
- **LosRestriction**: id, id_room_type, date_from, date_to, min_los, max_los
  - id_room_type -> RoomType (many-to-one)
- **Hotel**: id_hotel, name, active, check_in_time, check_out_time
  - id_hotel -> RoomType (one-to-many)
  - id_hotel -> Room (one-to-many)
- **RoomType**: id_product, id_hotel, name, max_adults, max_children, max_guests, active
  - id_hotel -> Hotel (many-to-one)
  - id_product -> Room (one-to-many)
  - id_room_type -> LosRestriction (one-to-many)
- **Room**: id_room, id_hotel, id_product, room_num, id_status, comment
  - id_hotel -> Hotel (many-to-one)
  - id_product -> RoomType (many-to-one)
  - id_room -> RoomDisableDate (one-to-many)
- **RoomDisableDate**: id, id_room, date_from, date_to
  - id_room -> Room (many-to-one)
- **Amenity**: id, name, type

## Contracts
- Contract `availability-search` [http] availability -> PrestaShop storefront (AVL-R01, AVL-R02, AVL-R03, AVL-R04, AVL-R05)
  - idempotency: Search is read-only and results are cached per parameter set (AVL-R09)
- Contract `cart-pseudo-booking` [http] PrestaShop cart -> availability (AVL-R08, BKG-R11)
  - idempotency: Cart lines re-validate on every cart update; pseudo-bookings expire with the cart (AVL-R08)
- Contract `nightly-pricing` [http] rates -> bookings (RAT-R01, RAT-R02, RAT-R03, RAT-R04, RAT-R06, RAT-R07)
  - idempotency: Price resolution is deterministic per (product, date, scope); recompute on cart change (RAT-R07)
- Contract `checkout-validation` [http] bookings -> availability -> restrictions (BKG-R11, RST-R01, RST-R02, RST-R07)
  - idempotency: Validation is re-run at payment time and blocks on any violation (RST-R07)
- Contract `booking-lifecycle` [screen] Back office -> bookings (BKG-R02, BKG-R04, BKG-R09, BKG-R10)

---
Gate status: OK
