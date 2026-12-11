# Spec (generated; do not edit)

**Self-hosted event ticketing platform where organizers sell dated events, buyers check out with promo codes and waitlist, and door staff check attendees in.**  (size M)

**Users:** organizer: Event staff or team member who configures events, products, prices, promo codes, check-in lists and the waitlist, and manages orders, attendees and refunds; buyer: Person who browses a public event page and purchases tickets, optionally with a promo code or waitlist offer, and can abandon or report offline payment; door_operator: Person at the venue who scans or looks up attendees through a public check-in list identified by its UUID

**Scope:** event catalog with multiple dated occurrences and per-occurrence visibility and overrides; ticket and general products with price tiers, sale windows, hidden products and per-order quantity limits; shared capacity pools across products and per-event or per-occurrence quantity accounting; public checkout creating reserved orders with a configurable timeout, payment via Stripe or offline methods, and order completion; order lifecycle: reservation, completion, offline payment confirmation, cancellation, abandonment and refunds; promo codes with fixed, percentage or access-only discounts scoped per event and per product; attendees created per ticket unit with per-order or per-ticket detail collection and custom questions; public check-in lists with active windows, check-in and mark-as-paid actions, and check-in deletion; waitlist entries with sequential positions, organizer or automatic offers that create reserved orders, and offer expiry

**Out of scope:** CRM audience, campaigns, segments, imports and email/SMS marketing automation; reserved seating maps, box office sales, ticket resale marketplace and lineup/schedule features (licensed ee code paths); organizer accounts, teams, roles, API keys, SSO, OAuth and two-factor authentication internals; payment provider integrations beyond the order state effects they produce (Stripe specifics, webhooks payloads); tax and fee engine configuration details beyond their recorded effect on order totals; invoice PDF rendering, email template content and delivery tracking beyond lifecycle triggers; reports, statistics dashboards, widgets, announcements and homepage sections

## catalog (CAT) - Event catalog with dated occurrences, ticket and general products, price types, sale windows, shared capacity pools and derived sold-out state.
- **Event**: id, organizer_id, status, currency, title, starts_at, ends_at
- **EventOccurrence**: id, event_id, starts_at, ends_at, status, capacity
- **Product**: id, event_id, type, title, is_hidden, is_hidden_without_promo_code, sale_start_date, sale_end_date, waitlist_enabled, min_per_order, max_per_order, quantity_available, initial_quantity_available, quantity_applies_to
- **ProductPrice**: id, product_id, type, price, quantity_available, sale_start_date, sale_end_date
- **CapacityAssignment**: id, event_id, capacity, product_ids
- States Event: draft -> live | archived; pending_manual_review also exists and rejects orders
- States EventOccurrence: active -> cancelled (sold_out is derived at read time, never stored)
- States Product: active -> inactive
- `CAT-R01` An event starts as draft, can be published to live and later archived; orders are only accepted while the event is live unless the caller is authorized to order unpublished events.
- `CAT-R02` An event holds one or more dated occurrences; each occurrence can be independently cancelled and a cancelled occurrence rejects new purchases and waitlist offers.
- `CAT-R03` A product belongs to exactly one event, has type ticket or general, can be hidden or hidden-unless-a-promo-code-applies, and can define sale start and end dates.
- `CAT-R04` A product is on public sale only when it is not hidden, the current time is inside its sale window, and it is not hidden-without-promo-code unless the supplied promo code lists the product.
- `CAT-R05` A product price has type paid, free, donation, tiered or registration; donation prices may accept a buyer-supplied amount within configured bounds.
- `CAT-R06` A product can enforce minimum and maximum quantities per order; a tiered product must have at least one price to be purchasable.
- `CAT-R07` Available quantity equals the configured quantity minus sold units minus unexpired reserved orders minus live waitlist-offer holds, plus any listed resale stock.
- `CAT-R08` A product quantity applies either to the whole event or to each occurrence independently; per-occurrence products track sold and reserved units per date.
- `CAT-R09` A product reports sold out when its computed available quantity reaches zero; sold-out is derived, never stored, and a capacity pool can make a product sold out while its own stock remains.
- `CAT-R10` Capacity assignments group products into a shared pool so combined sales across member products cannot exceed the pool capacity.
- `CAT-R11` Occurrences can override product price and availability for a specific date without changing the product defaults.
- `CAT-R12` Products can be restricted to specific occurrences through occurrence visibility rules.

**Stories:**
- `CAT-UC01` [P1] Organizer publishes an event with two dated occurrences and ticket products (CAT-R01, CAT-R02, CAT-R03, CAT-R06)
  - Given a draft event with two occurrences, when the organizer publishes it, then buyers can place orders for either occurrence
  - Given a cancelled occurrence, when a buyer tries to buy its product, then the purchase is rejected
- `CAT-UC02` [P1] Buyer sees real-time availability and sold-out state (CAT-R07, CAT-R08, CAT-R09)
  - Given a product with quantity 10 and 7 sold plus 2 reserved, when the buyer views it, then 1 unit is available
  - Given an occurrence-scoped product sold out on one date, when the buyer views another date, then stock is computed independently
- `CAT-UC03` [P2] Organizer shares one capacity pool across VIP and GA products (CAT-R10)
  - Given a pool of 100 shared by two products with 80 sold combined, when a buyer orders 25 more, then only 20 are available
- `CAT-UC04` [P2] Organizer hides a product behind a promo code (CAT-R03, CAT-R04)
  - Given a product marked hidden-without-promo-code, when a buyer browses without a valid code, then the product is not purchasable

## promo (PRM) - Promo codes scoped per event that unlock hidden products and apply fixed, percentage or access-only discounts, with usage limits enforced by live order counts.
- **PromoCode**: id, event_id, code, discount_type, discount, discount_applies_to, applicable_product_ids, expiry_date, max_allowed_usages, order_usage_count
- States PromoCode: usable (not expired and usage below max) -> expired | exhausted; validity is derived, not stored
- `PRM-R01` A promo code is unique per event, matched case-insensitively, and stored/compared normalized (lowercase, trimmed).
- `PRM-R02` A promo code is valid while its expiry date is unset or in the future and, when max_allowed_usages is set, active usage is below that limit; null max means unlimited.
- `PRM-R03` Active usage is counted live from orders that are completed, awaiting offline payment or holding an unexpired reservation; the stored usage counter only updates asynchronously and is not authoritative.
- `PRM-R04` Discount type is none (access-only), fixed amount or percentage; a fixed discount marked order-level applies once to the whole order while other discounts apply per product line.
- `PRM-R05` An order-level fixed discount is allocated across the order's line items as per-unit discounts so each line records its share.
- `PRM-R06` A promo code may restrict itself to a list of product ids; products not listed are unaffected by its discount but the code still validates.
- `PRM-R07` Products hidden without a promo code become purchasable only when the submitted code is valid and lists that product; an invalid submitted code produces a validation error instead of a silent drop in that case.
- `PRM-R08` An unusable or unknown promo code at checkout is ignored and the order proceeds at full price, except when it is required to unlock a selected hidden product.
- `PRM-R09` The chosen promo code is recorded on the order (id and code snapshot) at creation so later code edits do not rewrite history.
- `PRM-R10` Percentage discounts reduce each applicable unit price by the configured percent before taxes and fees are computed.

**Stories:**
- `PRM-UC01` [P1] Buyer applies a percentage discount code at checkout (PRM-R01, PRM-R02, PRM-R10)
  - Given a 20 percent code on a 50.00 ticket, when the buyer checks out, then the line price is 40.00 before taxes
  - Given an expired code, when the buyer submits it, then the order proceeds at full price
- `PRM-UC02` [P1] Organizer limits a code to 100 uses (PRM-R02, PRM-R03)
  - Given 99 completed orders using the code, when another buyer checks out, then the discount applies
  - Given 100 active usages, when a buyer submits the code, then it is treated as unusable
- `PRM-UC03` [P2] Promo code unlocks a hidden product (PRM-R06, PRM-R07, PRM-R08)
  - Given a hidden-without-promo product listed in code VIP, when a buyer checks out with VIP, then the product is purchasable at its discounted price
  - Given the same product selected with an invalid code, when checkout runs, then a promo code validation error is returned
- `PRM-UC04` [P2] Fixed order-level discount is shared across ticket types (PRM-R04, PRM-R05)
  - Given a fixed 10.00 order-level code on a two-line order, when checkout completes, then the 10.00 is distributed across the lines and each order item records its share

## orders (ORD) - Public checkout orders that reserve stock for a configurable timeout, complete on payment or instantly when free, support offline payment, cancellation, abandonment and partial refunds.
- **Order**: id, event_id, short_id, public_id, session_id, status, payment_status, refund_status, reserved_until, currency, promo_code_id, total_before_additions, total_tax, total_fee, total_gross, total_refunded
- **OrderItem**: id, order_id, product_id, product_price_id, quantity, price, total_gross, purchase_status
- **OrderRefund**: id, order_id, amount, status
- States Order: reserved -> awaiting_offline_payment | completed | cancelled | abandoned
- States OrderItem: awaiting_payment -> sold | cancelled
- States OrderRefund: pending -> refunded | partially_refunded | failed
- `ORD-R01` Creating an order requires the event to be live (or the caller authorized for unpublished events), revalidates every requested quantity against live availability per occurrence inside a transaction with the event locked, and rejects the order when any line exceeds availability.
- `ORD-R02` A new checkout deletes the buyer session's previous reserved orders that have no payment link before creating the new reserved order.
- `ORD-R03` The created order starts as reserved with reserved_until equal to now plus the event's configured order timeout in minutes, and its currency is copied from the event.
- `ORD-R04` Prices are always computed server-side from the product's configured prices and promo code; client-supplied prices are not trusted for public checkout.
- `ORD-R05` Order totals are the sum of line items where each line records unit price after discount plus taxes, fees and platform fee; total_gross is the payable amount in event currency.
- `ORD-R06` Completing an order that requires no payment creates attendees, marks items sold, updates stock counters and finishes the order as completed in one transaction after re-validating occurrence purchasability.
- `ORD-R07` Completing an order that requires payment leaves it awaiting payment; a confirmed payment marks payment_status PAYMENT_RECEIVED, status COMPLETED, activates attendees and notifies the buyer.
- `ORD-R08` An order awaiting offline payment can be marked as paid by authorized staff after the organizer confirms receipt; this flips the latest invoice to paid, activates attendees and sends the order summary.
- `ORD-R09` Completing a reserved order after reserved_until has passed is rejected with an expired-order error once a small grace window elapses, releasing the held stock.
- `ORD-R10` A buyer can abandon their own reserved order by short id plus session identifier; the order becomes abandoned and its reserved stock is released.
- `ORD-R11` Cancelling an order sets it cancelled, cancels its attendees, releases reserved stock, reverts waitlist offers bound to it and sends a cancellation email; when requested and refundable, the remaining gross minus already refunded is refunded.
- `ORD-R12` Refunds accept a partial amount; refund status is refunded when cumulative refunds reach total gross, otherwise partially_refunded, and offline refunds are recorded manually by staff.
- `ORD-R13` Public checkout enforces a per-client-IP budget of live reserved ticket quantity per event over a rolling 30-day window, rejecting orders that would exceed it.
- `ORD-R14` Orders created from a waitlist offer are reserved with an offer expiry equal to the earlier of the waitlist offer timeout and the order's reserved_until.
- `ORD-R15` A payment link created for an order protects it from session cleanup; reserved orders without a payment link are the only ones replaced on a new checkout.

**Stories:**
- `ORD-UC01` [P1] Buyer checks out tickets for a live event (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05)
  - Given 5 available tickets, when the buyer orders 3, then a reserved order exists with reserved_until set and line prices computed server-side
  - Given an existing unpaid reserved order in the same session, when the buyer checks out again, then the old order is deleted first
- `ORD-UC02` [P1] Free order completes instantly (ORD-R06)
  - Given a free product order, when checkout completes, then attendees are created, stock is decremented and the order is completed
- `ORD-UC03` [P1] Paid order completes after Stripe confirms payment (ORD-R07, ORD-R09)
  - Given a reserved paid order, when the payment succeeds before reserved_until, then the order becomes completed and attendees activate
  - Given the same order after reserved_until, when completion is attempted, then it is rejected as expired
- `ORD-UC04` [P1] Organizer confirms an offline bank transfer and marks the order paid (ORD-R08, ORD-R11)
  - Given an order awaiting offline payment, when staff marks it paid, then the invoice becomes paid, attendees activate and the buyer is emailed
  - Given the same order, when staff cancels with refund, then attendees are cancelled, stock released and the remaining amount refunded
- `ORD-UC05` [P2] Buyer abandons checkout (ORD-R10, ORD-R15)
  - Given a reserved order with a payment link, when the buyer abandons it, then it becomes abandoned but is not deleted by a later checkout
- `ORD-UC06` [P2] Partial refund on a completed order (ORD-R12)
  - Given a completed order of 100.00 with 30.00 already refunded, when staff refunds 40.00, then refund status becomes partially_refunded

## attendees (ATT) - Attendee records created per purchased ticket unit at order completion, with per-order or per-ticket detail collection, custom question answers and lifecycle tied to the order.
- **Attendee**: id, event_id, order_id, product_id, product_price_id, event_occurrence_id, public_id, first_name, last_name, email, status, ticket_token
- **QuestionAnswer**: id, attendee_id, order_id, question_id, answer
- States Attendee: awaiting_payment -> active | cancelled
- `ATT-R01` Completing an order creates one attendee record per purchased ticket unit, each linked to the order, product, price and occurrence.
- `ATT-R02` Attendee detail collection mode is per event setting: once per order or once per ticket; per-ticket mode requires details for every unit.
- `ATT-R03` Custom questions configured on the event or its products are answered during checkout and stored as question answers linked to the attendee or the order.
- `ATT-R04` Attendees of orders awaiting payment are created with status awaiting_payment and become active only when the order is paid or completed.
- `ATT-R05` Cancelling an order cancels all of its attendees; attendees of abandoned or expired orders never reach active.
- `ATT-R06` Each attendee receives a public id and ticket credential used for check-in scanning and self-service lookup; credentials can be rotated.
- `ATT-R07` Authorized staff or the buyer can edit attendee details before the event; changes trigger a notification to the attendee.
- `ATT-R08` When invoicing is enabled, completing an order generates an invoice that is marked paid when an offline order is confirmed.
- `ATT-R09` A ticket summary email with the attendee's ticket is sent when the order completes or is marked paid.

**Stories:**
- `ATT-UC01` [P1] Buyer provides attendee details during checkout (ATT-R01, ATT-R02, ATT-R03)
  - Given per-ticket collection for a 3-ticket order, when the buyer submits checkout, then 3 attendee records exist each with their own name and answers
  - Given per-order collection, when the buyer submits once, then a single set of details applies to all units of that product
- `ATT-UC02` [P1] Attendees activate when payment is confirmed (ATT-R04, ATT-R09)
  - Given a paid order awaiting payment, when Stripe confirms, then all its attendees become active and tickets are emailed
- `ATT-UC03` [P2] Staff corrects a misspelled attendee name (ATT-R07)
  - Given an active attendee, when staff edits the name, then the attendee record updates and a change notification is sent
- `ATT-UC04` [P2] Order cancellation invalidates tickets (ATT-R05)
  - Given a completed order, when it is cancelled, then every attendee shows cancelled and can no longer be checked in

## checkin (CHK) - Public check-in lists scoped to an event that let door operators scan attendees, optionally mark unpaid offline orders as paid, undo check-ins and view per-list stats.
- **CheckInList**: id, event_id, name, uuid, activates_at, expires_at, product_ids
- **AttendeeCheckIn**: id, event_id, check_in_list_id, attendee_id, order_id, product_id, event_occurrence_id, short_id, ip_address, checked_in_at
- States CheckInList: inactive (before activates_at) -> active -> expired (after expires_at); window is derived from timestamps
- `CHK-R01` A check-in list belongs to one event, is identified publicly by its uuid, and can be restricted to a subset of the event's products.
- `CHK-R02` Check-in endpoints are public and authorized solely by the list uuid; the list must be inside its activates_at/expires_at window or the request is rejected.
- `CHK-R03` Checking in an attendee who already has a check-in on that list returns an already-checked-in error together with the existing record; a concurrent duplicate is caught by a uniqueness constraint and resolved the same way.
- `CHK-R04` A cancelled attendee can never be checked in; an attendee awaiting payment can only be checked in when the event setting allows it and the order is not awaiting offline payment.
- `CHK-R05` The check-in-and-mark-as-paid action marks the attendee's order as paid only when the event setting permits it and the attendee is awaiting payment; otherwise it is rejected.
- `CHK-R06` Every check-in records the attendee, order, list, product, occurrence, scanner IP address and timestamp.
- `CHK-R07` A check-in can be deleted while the list is still active, reverting the attendee to not-checked-in on that list.
- `CHK-R08` Check-in of a ticket listed for resale is refused with a conflict error.
- `CHK-R09` Public check-in responses never expose attendee PII beyond what the door operation needs.
- `CHK-R10` Check-in lists report aggregate stats (checked-in counts) scoped to the list.

**Stories:**
- `CHK-UC01` [P1] Door operator scans tickets at the entrance (CHK-R02, CHK-R03, CHK-R06)
  - Given an active list, when the operator submits a valid attendee, then a check-in record is created with IP and timestamp
  - Given the same attendee scanned twice, when submitted again, then an already-checked-in error is returned
- `CHK-UC02` [P1] Cash sale at the door marks an unpaid order as paid (CHK-R04, CHK-R05)
  - Given an attendee awaiting offline payment and the setting enabled, when the operator uses check-in-and-mark-as-paid, then the order becomes paid and the attendee is checked in
- `CHK-UC03` [P2] Operator undoes a mistaken check-in (CHK-R07)
  - Given a checked-in attendee, when the operator deletes the check-in while the list is active, then the attendee can be checked in again
- `CHK-UC04` [P2] Expired or future-dated list rejects scans (CHK-R02)
  - Given a list whose expires_at passed, when a scan is attempted, then it is rejected as expired

## waitlist (WLT) - Waitlist for sold-out or waitlist-enabled products where entries queue by position, organizers or the system offer reserved orders with an expiry, and completion or cancellation resolves the entry.
- **WaitlistEntry**: id, event_id, product_price_id, event_occurrence_id, email, first_name, last_name, status, position, offer_token, offered_at, offer_expires_at, order_id, cancel_token, locale
- States WaitlistEntry: waiting -> offered | cancelled | offer_expired; offered -> purchased when its order completes; cancelled offered orders revert to waiting
- `WLT-R01` A waitlist entry is only accepted when the product has waitlist enabled, is on public sale and is not a seated product.
- `WLT-R02` At most one active entry (waiting or offered) may exist per normalized email, event, product price and occurrence; duplicates are rejected.
- `WLT-R03` Each entry receives a sequential position per product price and occurrence, and entries are offered in position order.
- `WLT-R04` Offering entries creates a reserved order for the entry's quantity and marks the entry offered with a random offer token and an expiry equal to the earlier of the waitlist offer timeout (default 12 hours) and the order's reserved_until.
- `WLT-R05` Before each offer, live availability is recomputed without cache per occurrence; entries whose occurrence became ineligible or sold out are skipped.
- `WLT-R06` A periodic job expires offered entries past offer_expires_at: the bound reserved order is deleted or abandoned, the entry becomes offer_expired and capacity is released.
- `WLT-R07` Completing the offered order marks the entry purchased; cancelling that order reverts the entry to waiting and clears its offer fields.
- `WLT-R08` An organizer can offer the next waiting entries in bulk or offer a specific entry, but only from waiting or offer_expired status.
- `WLT-R09` A buyer can cancel their own entry using the cancel token; cancellation frees nothing but removes them from future offers.
- `WLT-R10` Waitlist offer emails carry the offer token and session needed to complete checkout before expiry.

**Stories:**
- `WLT-UC01` [P1] Buyer joins the waitlist for a sold-out product (WLT-R01, WLT-R02, WLT-R03)
  - Given a sold-out waitlist-enabled product, when the buyer joins, then an entry is created at the next position and a confirmation is sent
  - Given an active entry for the same email and price, when the buyer joins again, then it is rejected as duplicate
- `WLT-UC02` [P1] Organizer offers freed capacity to the next entries (WLT-R04, WLT-R05)
  - Given 3 freed units and 5 waiting entries, when the organizer offers, then the first 3 entries become offered with reserved orders and expiry
  - Given an entry whose occurrence was cancelled, when offering runs, then that entry is skipped
- `WLT-UC03` [P1] Offer expires unused and capacity returns to the pool (WLT-R06)
  - Given an offered entry past its expiry, when the job runs, then the entry becomes offer_expired, its reserved order is removed and the unit is sellable again
- `WLT-UC04` [P2] Buyer completes purchase from a waitlist offer (WLT-R04, WLT-R07)
  - Given an offered entry, when the buyer completes checkout before expiry, then the order completes and the entry becomes purchased
  - Given the same order cancelled afterwards, when cancellation runs, then the entry returns to waiting
- `WLT-UC05` [P2] Buyer cancels their waitlist entry (WLT-R09)
  - Given a waiting entry, when the buyer cancels with the token, then the entry is cancelled and never offered

## Non-functional
- `NF01` All order, attendee and check-in writes that change stock or status run inside database transactions that take row or event-level locks, so concurrent checkouts cannot oversell capacity.
- `NF02` Public order creation revalidates product availability with cache disabled inside the transaction; cached availability is only for display.
- `NF03` Availability counts subtract sold units, unexpired reserved orders, waitlist offer holds and live resale claims from the configured quantity, and are further capped by capacity pool membership.
- `NF04` Order, waitlist and promo identifiers exposed publicly are random short/public ids or 64-char tokens; session-bound operations require the checkout session identifier.
- `NF05` Money is stored and computed in the event currency with per-line tax, fee and discount breakdowns persisted on order items so totals survive later configuration changes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream HiEventsDev/Hi.Events at commit 2acdc4c39ff1cecff1ab4d4d5878ac11ddb23b5f on branch develop, core (non-ee) behavior only.
- `A02` Licensed enterprise features (reserved seating, box office, ticket resale, CRM) appear only as constraints where core services call into them; their own rules are not specified.
- `A03` Stripe is treated as one payment provider among others; provider-specific webhook handling is out of scope and only the resulting order/payment states are specified.
- `A04` Affiliate attribution, widget attribution and SMS opt-in are recorded on orders but their own campaigns and configuration are out of scope.

## Constraints
- **team**: HiEventsDev open-source maintainers plus community contributors
- **deadline**: na: community-driven roadmap, no fixed release deadline
- **budget_monthly**: na: AGPL community edition self-hosted at no license cost
- **infra_allowed**: ['Laravel PHP backend', 'PostgreSQL', 'Redis queues and cache', 'S3-compatible object storage (MinIO)', 'Docker Compose all-in-one image', 'Stripe or offline payment methods']

## Technical plan
- **backend**: Laravel (PHP) DDD layers: Action -> Handler -> Domain Service -> Repository
- **frontend**: React server-side rendered storefront and organizer dashboard (TypeScript)
- **database**: PostgreSQL
- **queue_cache**: Redis for Laravel queues and cache
- **storage**: S3-compatible object storage (MinIO in dev) for invoices and uploads, dompdf for invoice PDFs
- **payments**: Stripe via stripe-php plus organizer-confirmed offline payment methods
- `D01` Run order creation, attendee creation and stock updates inside one database transaction behind an event-level lock.
  - because: Concurrent checkouts must never oversell shared capacity pools (NF01-NF03, ORD-R01).
  - rejected: Post-commit counter reconciliation or cache-based availability for writes.
  - accepted_loss: Checkout throughput is serialized per event.
  - revisit_when: Event volumes require sharded or eventually-consistent stock.
- `D02` Derive sold-out and check-in-window states at read time instead of storing them.
  - because: Derived states cannot drift from the counters that produce them (CAT-R09, CHK-R02).
  - rejected: Persisted status flags updated by jobs.
  - accepted_loss: Every read recomputes availability, requiring indexed counters.
  - revisit_when: Read latency on hot events demands a materialized cache.
- `D03` Keep promo usage authoritative as a live order count and update the stored counter only asynchronously.
  - because: The stored counter drifts under concurrency; the live count is the source of truth (PRM-R03).
  - rejected: Trusting the persisted usage counter for validation.
  - accepted_loss: Promo validation queries orders on each checkout.
  - revisit_when: Promo checks become a measurable hotspot.
- `D04` Authorize public check-in endpoints solely by list UUID plus an activation/expiry window.
  - because: Door staff need frictionless scanning without accounts (CHK-R01, CHK-R02).
  - rejected: Authenticated check-in sessions or per-scanner tokens.
  - accepted_loss: Anyone holding the UUID inside the window can check in attendees.
  - revisit_when: Organizers request scanner-level accountability.

## Data model
- **Event**: id: bigint, organizer_id: ref User, status: enum, currency: string, title: string, starts_at: datetime, ends_at: datetime
  - event_id -> EventOccurrence (one-to-many)
  - event_id -> Product (one-to-many)
  - event_id -> CapacityAssignment (one-to-many)
  - event_id -> CheckInList (one-to-many)
  - event_id -> PromoCode (one-to-many)
  - event_id -> Order (one-to-many)
  - event_id -> WaitlistEntry (one-to-many)
- **EventOccurrence**: id: bigint, event_id: ref Event, starts_at: datetime, ends_at: datetime, status: enum, capacity: int
  - event_id -> Event (many-to-one)
- **Product**: id: bigint, event_id: ref Event, type: enum, title: string, is_hidden: bool, is_hidden_without_promo_code: bool, sale_start_date: datetime, sale_end_date: datetime, waitlist_enabled: bool, min_per_order: int, max_per_order: int, quantity_available: int, initial_quantity_available: int, quantity_applies_to: enum
  - event_id -> Event (many-to-one)
  - product_id -> ProductPrice (one-to-many)
  - product_id -> Attendee (one-to-many)
  - product_id -> OrderItem (one-to-many)
  - product_price_id -> WaitlistEntry (one-to-many)
- **ProductPrice**: id: bigint, product_id: ref Product, type: enum, price: decimal, quantity_available: int, sale_start_date: datetime, sale_end_date: datetime
  - product_id -> Product (many-to-one)
  - product_price_id -> WaitlistEntry (one-to-many)
  - product_price_id -> Attendee (one-to-many)
- **CapacityAssignment**: id: bigint, event_id: ref Event, capacity: int, product_ids: list
  - event_id -> Event (many-to-one)
- **Order**: id: bigint, event_id: ref Event, short_id: string, public_id: string, session_id: string, status: enum, payment_status: enum, refund_status: enum, reserved_until: datetime, currency: string, promo_code_id: ref PromoCode, total_before_additions: decimal, total_tax: decimal, total_fee: decimal, total_gross: decimal, total_refunded: decimal
  - event_id -> Event (many-to-one)
  - promo_code_id -> PromoCode (many-to-one)
  - order_id -> OrderItem (one-to-many)
  - order_id -> OrderRefund (one-to-many)
  - order_id -> Attendee (one-to-many)
  - order_id -> WaitlistEntry (one-to-many)
  - order_id -> AttendeeCheckIn (one-to-many)
  - order_id -> QuestionAnswer (one-to-many)
- **OrderItem**: id: bigint, order_id: ref Order, product_id: ref Product, product_price_id: ref ProductPrice, quantity: int, price: decimal, total_gross: decimal, purchase_status: enum
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
  - product_price_id -> ProductPrice (many-to-one)
- **OrderRefund**: id: bigint, order_id: ref Order, amount: decimal, status: enum
  - order_id -> Order (many-to-one)
- **PromoCode**: id: bigint, event_id: ref Event, code: string, discount_type: enum, discount: decimal, discount_applies_to: enum, applicable_product_ids: list, expiry_date: datetime, max_allowed_usages: int, order_usage_count: int
  - event_id -> Event (many-to-one)
  - promo_code_id -> Order (one-to-many)
- **Attendee**: id: bigint, event_id: ref Event, order_id: ref Order, product_id: ref Product, product_price_id: ref ProductPrice, event_occurrence_id: ref EventOccurrence, public_id: string, first_name: string, last_name: string, email: string, status: enum, ticket_token: string
  - event_id -> Event (many-to-one)
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
  - product_price_id -> ProductPrice (many-to-one)
  - event_occurrence_id -> EventOccurrence (many-to-one)
  - attendee_id -> AttendeeCheckIn (one-to-many)
  - attendee_id -> QuestionAnswer (one-to-many)
- **QuestionAnswer**: id: bigint, attendee_id: ref Attendee, order_id: ref Order, question_id: string, answer: string
  - attendee_id -> Attendee (many-to-one)
  - order_id -> Order (many-to-one)
- **CheckInList**: id: bigint, event_id: ref Event, name: string, uuid: string, activates_at: datetime, expires_at: datetime, product_ids: list
  - event_id -> Event (many-to-one)
  - check_in_list_id -> AttendeeCheckIn (one-to-many)
- **AttendeeCheckIn**: id: bigint, event_id: ref Event, check_in_list_id: ref CheckInList, attendee_id: ref Attendee, order_id: ref Order, product_id: ref Product, event_occurrence_id: ref EventOccurrence, short_id: string, ip_address: string, checked_in_at: datetime
  - event_id -> Event (many-to-one)
  - check_in_list_id -> CheckInList (many-to-one)
  - attendee_id -> Attendee (many-to-one)
  - order_id -> Order (many-to-one)
  - product_id -> Product (many-to-one)
  - event_occurrence_id -> EventOccurrence (many-to-one)
- **WaitlistEntry**: id: bigint, event_id: ref Event, product_price_id: ref ProductPrice, event_occurrence_id: ref EventOccurrence, email: string, first_name: string, last_name: string, status: enum, position: int, offer_token: string, offered_at: datetime, offer_expires_at: datetime, order_id: ref Order, cancel_token: string, locale: string
  - event_id -> Event (many-to-one)
  - product_price_id -> ProductPrice (many-to-one)
  - event_occurrence_id -> EventOccurrence (many-to-one)
  - order_id -> Order (many-to-one)

## Contracts
- Contract `public-checkout` [http] orders -> catalog -> promo (O, R, D, -, R, 0, 1, ,,  , O, R, D, -, R, 0, 2, ,,  , O, R, D, -, R, 0, 3, ,,  , O, R, D, -, R, 0, 4, ,,  , O, R, D, -, R, 0, 5)
  - idempotency: new checkout deletes the session's previous unpaid reserved orders before creating the new one (ORD-R02)
- Contract `payment-webhook` [http] Stripe -> orders (O, R, D, -, R, 0, 7)
  - idempotency: confirmed payment marks payment_status and completes the order once (ORD-R07)
- Contract `offline-payment-confirmation` [http] orders -> attendees (O, R, D, -, R, 0, 8, ,,  , A, T, T, -, R, 0, 4)
  - idempotency: staff confirmation marks the latest invoice paid and activates attendees once (ORD-R08)
- Contract `waitlist-offer` [job] waitlist -> orders (W, L, T, -, R, 0, 3, ,,  , W, L, T, -, R, 0, 4, ,,  , W, L, T, -, R, 0, 5, ,,  , W, L, T, -, R, 0, 8, ,,  , O, R, D, -, R, 1, 4)
  - idempotency: offers create a real reserved order with offer token; expiry is capped by offer timeout and reserved_until (WLT-R04, ORD-R14)
  - on_failure: expired offers are cleaned by a periodic job that releases capacity and reverts entries (WLT-R06)
- Contract `order-reservation-cleanup` [job] orders -> waitlist -> catalog (O, R, D, -, R, 0, 9, ,,  , O, R, D, -, R, 1, 0, ,,  , O, R, D, -, R, 1, 1, ,,  , W, L, T, -, R, 0, 6, ,,  , W, L, T, -, R, 0, 7)
  - idempotency: only unexpired-grace reservations are touched; released stock returns to availability (ORD-R09)
  - on_failure: abandoned/cancelled orders release stock and revert bound waitlist offers (ORD-R10, ORD-R11, WLT-R07)
- Contract `public-checkin` [http] checkin -> attendees -> orders (C, H, K, -, R, 0, 1, ,,  , C, H, K, -, R, 0, 2, ,,  , C, H, K, -, R, 0, 3, ,,  , C, H, K, -, R, 0, 4, ,,  , C, H, K, -, R, 0, 5, ,,  , C, H, K, -, R, 0, 9)
  - idempotency: duplicate scans return the existing check-in; uniqueness constraint resolves races (CHK-R03)
- Contract `attendee-notifications` [job] attendees -> SMTP mail service (A, T, T, -, R, 0, 7, ,,  , A, T, T, -, R, 0, 8, ,,  , A, T, T, -, R, 0, 9)
  - idempotency: ticket summary and edit notifications sent once per order completion or detail change (ATT-R07, ATT-R09)
  - on_failure: failed sends are retried by the queue; invoice marked paid on offline confirmation (ATT-R08)
- Contract `invoice-generation` [job] orders -> S3-compatible object storage (A, T, T, -, R, 0, 8, ,,  , O, R, D, -, R, 0, 8)
  - idempotency: invoice generated once per completed order via dompdf and stored on the public/private disks (ATT-R08)
  - on_failure: invoice marked paid later by offline confirmation path (ORD-R08)

---
Gate status: OK
