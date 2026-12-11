# Spec (generated; do not edit)

**Self-hosted event ticketing app where organisers sell tickets through a session checkout with stock reservations, offline payments and QR door check-in.**  (size M)

**Users:** organiser: Account owner or staff who creates events and ticket types, manages orders, attendees, refunds and check-in; attendee: Person who buys one or more tickets for an event, receives a ticket with a private reference, or is invited/imported for free by the organiser; buyer: Alias of the purchaser role used at checkout; collects order and per-attendee details

**Scope:** event configuration: title, venue, dates, currency, live flag, on-sale date, offline payments and organiser fees; ticket types with price, quantity limits, per-person min/max, sale windows, hidden tickets unlocked by access codes and pause flag; session-based checkout that reserves stock for a configurable timeout and completes orders via payment gateway or offline payment; order lifecycle: completed, awaiting payment, cancelled, refunded and partially refunded, with per-attendee cancellation; booking fees charged to the buyer and organiser fees deducted from the organiser, plus optional tax; attendees created per ticket unit with custom questions, free invites and CSV import; door check-in by attendee search or QR private reference with arrival timestamps

**Out of scope:** payment gateway provider implementations and their webhook contracts (Omnipay/Stripe/PayPal specifics); user accounts, organisers, permissions, subscriptions and billing of the Attendize platform itself; email template content, PDF ticket rendering internals and scheduled reminder jobs; surveys, widgets, promote tools, messages broadcast and report exports beyond their recorded effects; API token management and third-party API consumers; installation wizard and platform configuration beyond checkout timeout and fee config references

## events (EVT) - Event configuration owned by an organiser account, including live gating, sale window, venue details, currencies, organiser fees, offline payments and attendee-info requirements.
- **Event**: id, account_id, organiser_id, user_id, title, description, start_date, end_date, on_sale_date, is_live, currency_id, venue_name, location_address, organiser_fee_fixed, organiser_fee_percentage, enable_offline_payments, offline_payment_instructions, ask_for_all_attendees_info, sales_volume
- **Organiser**: id, account_id, name, tax_value, charge_tax
- States Event: draft (is_live false) -> live (is_live true); no scheduled transitions
- `EVT-R01` The public event page is only visible when the event is_live; non-owners see a not-live page otherwise, and anonymous views increment the daily view counter.
- `EVT-R02` An event belongs to one account and one organiser; its currency comes from the account currency configuration and all money is handled in that currency.
- `EVT-R03` Each event configures an organiser fee as a fixed amount plus a percentage applied per ticket sold.
- `EVT-R04` Offline payments can be enabled per event with free-text instructions shown at checkout; when enabled and chosen, the order is created awaiting payment with is_payment_received false.
- `EVT-R05` Checkout is blocked when the event has no configured payment gateway and offline payments are disabled.
- `EVT-R06` ask_for_all_attendees_info controls whether the buyer must supply details for every attendee or only the order contact.
- `EVT-R07` Event statistics accumulate tickets_sold, sales_volume and organiser_fees_volume per day and are incremented on order completion and decremented on cancellation/refund.
- `EVT-R08` The event on_sale_date and start/end dates drive sale-window display; tickets additionally carry their own sale dates.

**Stories:**
- `EVT-UC01` [P1] Organiser publishes an event for public sale (EVT-R01, EVT-R03, EVT-R05)
  - Given a draft event, when the organiser sets is_live, then anonymous visitors can view it and buy tickets
  - Given no payment gateway and offline payments disabled, when a buyer reaches checkout, then an error is shown
- `EVT-UC02` [P1] Buyer chooses to pay offline (EVT-R04)
  - Given offline payments enabled, when the buyer selects pay offline, then the order is created awaiting payment and instructions are shown
- `EVT-UC03` [P2] Sales statistics reflect completed and cancelled orders (EVT-R07)
  - Given a completed order of 3 tickets, when it is later fully refunded, then daily tickets_sold and sales_volume decrease accordingly

## tickets (TKT) - Ticket types belonging to an event with price, stock accounting across sold and live session reservations, sale windows, per-person quantity bounds, hidden access codes and pause state.
- **Ticket**: id, event_id, account_id, title, description, price, quantity_available, quantity_sold, min_per_person, max_per_person, start_sale_date, end_sale_date, is_hidden, is_paused, sort_order, sales_volume
- **ReservedTickets**: id, ticket_id, event_id, session_id, quantity_reserved, expires
- **EventAccessCode**: id, event_id, code, usage_count
- States Ticket: on sale -> before sale | sales ended | sold out | off sale | paused; status is derived, not stored
- `TKT-R01` A ticket requires a title and a numeric price >= 0; quantity_available is nullable and null means unlimited stock.
- `TKT-R02` Remaining stock equals quantity_available minus quantity_sold minus the sum of unexpired ReservedTickets for that ticket; when quantity_available is null the ticket is treated as having effectively unlimited stock.
- `TKT-R03` The derived sale status is not-on-sale-yet before start_sale_date, sales-ended after end_sale_date or once the event start date passed, sold-out when remaining reaches zero with finite stock, otherwise on sale.
- `TKT-R04` A purchase quantity per ticket must be >= min_per_person and <= min(max_per_person, remaining); max_per_person caps per-order purchases regardless of stock.
- `TKT-R05` Setting quantity_available below quantity_sold plus current reservations is rejected by validation.
- `TKT-R06` Hidden tickets are only listed when a valid access code is submitted; codes match case-insensitively (stored/compared uppercase), are scoped per event and per ticket, and each successful unlock increments usage_count.
- `TKT-R07` A paused ticket is displayed but cannot be reserved or purchased.
- `TKT-R08` The buyer-facing booking fee per ticket unit is round(price * configured percentage + configured fixed, 2) and is zero for free tickets; the organiser fee per unit is round(price * event percentage + event fixed, 2), also zero for free tickets.
- `TKT-R09` Tickets with quantity_sold greater than zero cannot be deleted; edits to sold tickets are restricted accordingly.
- `TKT-R10` Selecting tickets in checkout deletes all prior session reservations for the buyer session before creating new ReservedTickets rows expiring at now plus the configured checkout timeout.

**Stories:**
- `TKT-UC01` [P1] Buyer reserves tickets during checkout (TKT-R02, TKT-R04, TKT-R10)
  - Given a ticket with 10 available, 3 sold and 2 reserved, when the buyer selects 4, then remaining is 5 and the order passes validation
  - Given max_per_person 2, when the buyer selects 3, then validation fails with a max error
- `TKT-UC02` [P1] Sold-out and off-sale states are derived (TKT-R01, TKT-R03)
  - Given quantity_available 5 and 5 sold, when the buyer views the event, then the ticket shows sold out
  - Given end_sale_date in the past, when the buyer views the event, then the ticket shows sales ended
- `TKT-UC03` [P2] Hidden ticket unlocked by access code (TKT-R06)
  - Given a hidden ticket tied to code VIP, when a visitor submits vip, then only matching hidden tickets are listed and usage_count increments
  - Given a code matching no ticket, when submitted, then an error is returned
- `TKT-UC04` [P2] Organiser pauses a ticket type (TKT-R07)
  - Given a paused ticket, when the buyer reaches checkout selection, then it cannot be reserved

## orders (ORD) - Session-based checkout that creates orders with booking fees, tax and payment-gateway or offline-payment completion, plus cancellation and refund flows driven by selected attendees.
- **Order**: id, event_id, account_id, order_reference, order_status_id, first_name, last_name, email, amount, booking_fee, organiser_booking_fee, discount, taxamt, amount_refunded, is_payment_received, is_cancelled, is_refunded, is_partially_refunded, transaction_id, payment_gateway_id, payment_intent
- **OrderItem**: id, order_id, title, quantity, unit_price, unit_booking_fee
- States Order: awaiting_payment -> completed | cancelled; completed -> refunded | partially_refunded | cancelled
- `ORD-R01` Checkout state lives in the buyer session under a per-event key; ticket selection first clears the session's previous ReservedTickets rows and stores the order payload server-side, never trusting client-computed totals.
- `ORD-R02` For each selected ticket the buyer must provide first name, last name and email per attendee unit, plus answers to required enabled custom questions.
- `ORD-R03` The order records amount as the ticket subtotal, booking_fee as the buyer booking fees total, organiser_booking_fee as the organiser fees total and discount as zero in this version.
- `ORD-R04` Grand total equals amount plus booking fees plus tax, where tax is (amount + booking fees) * organiser tax rate percent and is only applied when the organiser has charge_tax enabled.
- `ORD-R05` An order requiring payment is created awaiting payment with is_payment_received false when the buyer chooses offline payment; otherwise a successful gateway return completes it with is_payment_received true.
- `ORD-R06` An order not requiring payment completes immediately; in all cases completion generates a unique order_reference, increments each ticket's quantity_sold and sales_volume, creates OrderItems and one Attendee per unit, then clears the session reservations.
- `ORD-R07` Completion updates daily event statistics (tickets_sold, sales_volume, organiser_fees_volume) and queues order and attendee ticket emails.
- `ORD-R08` An awaiting-payment order can be marked payment received by the organiser, which sets order_status completed and is_payment_received true.
- `ORD-R09` Cancelling an order awaiting payment performs no gateway refund: it marks attendees cancelled and the order cancelled while decrementing ticket sold counters and event stats.
- `ORD-R10` Cancelling a paid order first attempts a gateway refund when the order's payment gateway supports refunds; attendees are always marked cancelled and ticket counters decremented regardless of refund success path taken for awaiting-payment orders.
- `ORD-R11` The refund amount is computed per selected attendee as (ticket price + organiser fee) times (1 + organiser tax rate); the maximum refundable is organiser_amount minus amount_refunded and exceeding it is rejected.
- `ORD-R12` After a refund the order becomes refunded when nothing refundable remains, otherwise partially_refunded; is_cancelled is set only on the awaiting-payment cancel path.
- `ORD-R13` Order details and ticket downloads are public by order_reference; editing an order by the organiser can adjust attendee details and amounts within validation rules.

**Stories:**
- `ORD-UC01` [P1] Buyer completes a paid checkout (ORD-R01, ORD-R02, ORD-R05, ORD-R06, ORD-R07)
  - Given tickets reserved in session, when payment succeeds at the gateway, then the order completes with attendees created and reservations cleared
  - Given a required question unanswered, when checkout is submitted, then validation fails
- `ORD-UC02` [P1] Buyer pays offline (ORD-R04, ORD-R05, ORD-R08)
  - Given offline payments enabled, when the buyer chooses pay offline, then the order is awaiting payment and later marked completed by the organiser
- `ORD-UC03` [P1] Organiser cancels an order and refunds attendees (ORD-R09, ORD-R10, ORD-R11, ORD-R12)
  - Given a completed paid order, when the organiser cancels all attendees, then a gateway refund is attempted, attendees are cancelled and ticket counters decrement
  - Given the same order awaiting payment, when cancelled, then no gateway call is made and the order is cancelled
- `ORD-UC04` [P2] Partial refund of one attendee (ORD-R11, ORD-R12)
  - Given a 2-attendee order, when one attendee is cancelled, then refund covers that attendee's price plus fee plus tax and order becomes partially_refunded

## attendees (ATT) - Attendee records created per purchased ticket unit, with per-attendee custom question answers, free invites and CSV imports by the organiser, individual cancellation and ticket resend.
- **Attendee**: id, event_id, order_id, ticket_id, account_id, first_name, last_name, email, reference_index, private_reference_number, has_arrived, arrival_time, is_cancelled, is_refunded
- **QuestionAnswer**: id, attendee_id, event_id, account_id, question_id, answer_text
- States Attendee: active -> cancelled | refunded; has_arrived toggles independently for door check-in
- `ATT-R01` Order completion creates exactly one attendee per purchased ticket unit, each with buyer-supplied first name, last name and email, a sequential reference_index and a unique random private_reference_number used for QR check-in.
- `ATT-R02` Custom questions configured on a ticket are answered per attendee at checkout; multi-select answers are joined into a single answer text and empty answers are not stored.
- `ATT-R03` The organiser can invite a free attendee by creating a completed zero-amount order plus attendee, optionally emailing the ticket.
- `ATT-R04` The organiser can bulk-import attendees for an event, creating the same order/attendee/question-answer records as checkout.
- `ATT-R05` An attendee can be cancelled individually through the order cancellation flow scoped to that attendee, producing a proportional refund and optional notification emails.
- `ATT-R06` Analready-cancelled attendee cannot be cancelled again; the request returns an already-cancelled notice.
- `ATT-R07` The organiser can edit attendee details and resend the ticket email; attendee records are excluded from check-in searches once cancelled.
- `ATT-R08` Each attendee's full reference combines the order_reference and reference_index for display and lookup.

**Stories:**
- `ATT-UC01` [P1] Attendees are generated from a purchase (ATT-R01, ATT-R02)
  - Given an order for 3 units of a ticket with 2 questions, when checkout completes, then 3 attendees exist each with their own answers
- `ATT-UC02` [P1] Organiser invites a comp ticket (ATT-R03)
  - Given the organiser invites an attendee with a ticket type, when submitted, then a zero-amount completed order and attendee are created and the ticket can be emailed
- `ATT-UC03` [P2] Individual attendee cancellation with partial refund (ATT-R05, ATT-R06)
  - Given a paid order with 2 attendees, when one is cancelled, then only that attendee is marked cancelled/refunded and the order becomes partially_refunded
- `ATT-UC04` [P2] CSV import of attendees (ATT-R04)
  - Given a valid CSV, when the organiser imports it, then attendees are created for the event with orders marked completed

## checkin (CHK) - Door check-in for an event's attendees by name/order/reference search or QR private reference, recording arrival timestamps and supporting check-in/check-out toggling.
- **Attendee**: id, has_arrived, arrival_time
- States Attendee: not_arrived -> arrived -> not_arrived (check-out allowed)
- `CHK-R01` The check-in page lists the event's attendees and supports search by first-name prefix, full-name prefix, last-name prefix, order_reference or private_reference_number, always excluding cancelled attendees.
- `CHK-R02` QR check-in resolves an attendee by event_id plus private_reference_number; unknown tokens return an invalid-ticket error.
- `CHK-R03` Checking in an attendee who already has_arrived returns an error including the original arrival time; checking out an attendee who never arrived is likewise rejected.
- `CHK-R04` A successful check-in sets has_arrived true and arrival_time to now; check-out clears has_arrived and refreshes arrival_time.
- `CHK-R05` Check-in and check-out endpoints require authenticated organiser-side access scoped to the event.
- `CHK-R06` Search results expose attendee name, email, ticket title, order reference and payment-received flag needed at the door.
- `CHK-R07` A successful QR check-in returns the attendee name, reference and ticket title for door display.

**Stories:**
- `CHK-UC01` [P1] Door staff finds an attendee by search and checks them in (CHK-R01, CHK-R03, CHK-R04)
  - Given an attendee not yet arrived, when staff searches by order reference and checks in, then has_arrived becomes true with arrival_time set
  - Given the same attendee checked in again, when submitted, then an already-checked-in error shows the arrival time
- `CHK-UC02` [P1] QR code scan check-in (CHK-R02, CHK-R04, CHK-R07)
  - Given a valid private_reference_number, when scanned, then the attendee is marked arrived and name/ticket are returned
  - Given an invalid token, when scanned, then an invalid-ticket error is returned
- `CHK-UC03` [P2] Check-out for re-entry or correction (CHK-R03, CHK-R04)
  - Given an arrived attendee, when staff checks them out, then has_arrived clears and a later check-in is allowed again

## Non-functional
- `NF01` Checkout stock safety relies on session-scoped ReservedTickets rows with an expiry timestamp; availability subtracts only unexpired reservations, and order completion happens inside a DB transaction.
- `NF02` Order and attendee public identifiers are random unique strings (order_reference, private_reference_number) generated with retry-on-collision loops.
- `NF03` Money is stored as decimals in the event/account currency; booking fee, organiser fee and tax are computed at order time and persisted on the order and order items.
- `NF04` Public order details are reachable by order_reference alone; check-in QR lookup requires the attendee private_reference_number scoped to the event.
- `NF05` Quantity validation compares requested amounts against min_per_person, max_per_person and remaining stock computed from quantity_available minus sold minus live reservations.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream attendize/Attendize at commit 9289acbab1583898fd85aeee66c7b613d8971deb on branch develop (version 2.8.0), license AAL.
- `A02` The DiscountCode model exists but no checkout path applies discount codes in this version; discount handling is treated as absent.
- `A03` Only core web checkout, manage-event and check-in flows are extracted; the REST API surface is noted but its per-endpoint rules are out of scope.
- `A04` Affiliate referral stats are recorded on orders but the affiliate program configuration is out of scope.
- `A05` The DiscountCode model exists but no checkout path applies discount codes in this version; treated as dead code.

## Constraints
- **team**: attendize/Attendize upstream community (AAL license)
- **deadline**: na: continuously developed upstream project on develop
- **budget_monthly**: na: open-source self-hosted app without an infrastructure budget
- **infra_allowed**: ['mysql', 'redis_cache_queue', 'smtp_mail', 'stripe_payments', 'apache_nginx']
- **infra_forbidden**: ['nosql_primary_store', 'kubernetes_required']

## Technical plan
- **backend**: PHP 7.3+ Laravel 6 monolith (app/Http/Controllers + app/Models + app/Services)
- **datastore**: MySQL relational store
- **cache_queue**: Redis optional for cache/queue; queue defaults to sync driver
- **frontend**: server-rendered Blade views with jQuery, Bootstrap 3 and Vue 1
- **payments**: Stripe via stripe-php and omnipay/stripe plus a Dummy gateway for offline/testing
- **mail**: SMTP for order and ticket emails
- **web**: Apache/Nginx + PHP-FPM (docker-compose: web, worker, mysql, maildev, redis)
- `D01` Stock safety via session-scoped ReservedTickets rows with expiry inside the checkout DB transaction (NF01).
  - because: Holds are cheap, expire automatically and keep availability math inside one store.
  - rejected: Redis-based holds or external inventory service.
  - accepted_loss: Expired reservations linger until read; availability queries must filter expiry (TKT-R02).
  - revisit_when: High-concurrency onsales outgrow row-level holds.
- `D02` Public order access by random order_reference and check-in by private_reference_number scoped to the event (NF04).
  - because: No accounts for buyers; unguessable references are the access control.
  - rejected: Buyer accounts or signed URLs with short expiry.
  - accepted_loss: Anyone holding the reference can view the order; QR tokens must stay private.
  - revisit_when: GDPR/privacy requirements demand authenticated order access.
- `D03` Money persisted as decimals with booking fee, organiser fee and tax computed at order time (NF03).
  - because: Fee rules change per event/account; persisting the computed amounts keeps orders auditable.
  - rejected: Recomputing totals at read time from current fee config.
  - accepted_loss: Fee formula changes do not retroactively affect existing orders.
  - revisit_when: Multi-currency or fee-engine requirements appear.
- `D04` Payments abstracted behind a PaymentGateway factory with Stripe implementations and a Dummy gateway (EVT-R05).
  - because: Events can enable offline payments or use the dummy gateway; Stripe SCA variants share one interface.
  - rejected: Hard-coding Stripe calls in the checkout flow.
  - accepted_loss: Gateway-specific features (3DS flows) leak slightly into the abstraction.
  - revisit_when: A second real gateway (e.g. Mollie/Paystack) is added upstream.

## Data model
- **Event**: id, account_id, organiser_id, user_id, title, description, start_date, end_date, on_sale_date, is_live, currency_id, venue_name, location_address, organiser_fee_fixed, organiser_fee_percentage, enable_offline_payments, offline_payment_instructions, ask_for_all_attendees_info, sales_volume
  - organiser_id -> Organiser (many-to-one)
  - id -> Ticket (one-to-many)
  - id -> Order (one-to-many)
  - id -> Attendee (one-to-many)
  - id -> EventAccessCode (one-to-many)
  - event_id -> ReservedTickets (one-to-many)
- **Organiser**: id, account_id, name, tax_value, charge_tax
  - organiser_id -> Event (one-to-many)
- **Ticket**: id, event_id, account_id, title, description, price, quantity_available, quantity_sold, min_per_person, max_per_person, start_sale_date, end_sale_date, is_hidden, is_paused, sort_order, sales_volume
  - event_id -> Event (many-to-one)
  - ticket_id -> ReservedTickets (one-to-many)
  - id -> OrderItem (one-to-many)
  - ticket_id -> Attendee (one-to-many)
- **ReservedTickets**: id, ticket_id, event_id, session_id, quantity_reserved, expires
  - ticket_id -> Ticket (many-to-one)
  - event_id -> Event (many-to-one)
- **EventAccessCode**: id, event_id, code, usage_count
  - event_id -> Event (many-to-one)
- **Order**: id, event_id, account_id, order_reference, order_status_id, first_name, last_name, email, amount, booking_fee, organiser_booking_fee, discount, taxamt, amount_refunded, is_payment_received, is_cancelled, is_refunded, is_partially_refunded, transaction_id, payment_gateway_id, payment_intent
  - event_id -> Event (many-to-one)
  - order_id -> OrderItem (one-to-many)
  - order_id -> Attendee (one-to-many)
- **OrderItem**: id, order_id, title, quantity, unit_price, unit_booking_fee
  - order_id -> Order (many-to-one)
  - title -> Ticket (many-to-one)
- **Attendee**: id, event_id, order_id, ticket_id, account_id, first_name, last_name, email, reference_index, private_reference_number, has_arrived, arrival_time, is_cancelled, is_refunded
  - event_id -> Event (many-to-one)
  - order_id -> Order (many-to-one)
  - ticket_id -> Ticket (many-to-one)
  - attendee_id -> QuestionAnswer (one-to-many)
- **QuestionAnswer**: id, attendee_id, event_id, account_id, question_id, answer_text
  - attendee_id -> Attendee (many-to-one)
  - event_id -> Event (many-to-one)

## Contracts
- Contract `checkout_reservation` [http] tickets -> orders (TKT-R02, TKT-R04, TKT-R05, TKT-R07, TKT-R10, ORD-R01, ORD-R02, ORD-R05)
  - idempotency: Checkout session clears prior reservations before creating new ones; stock checks use unexpired ReservedTickets (TKT-R02, TKT-R10, ORD-R01).
- Contract `order_completion` [job] orders -> attendees -> events (ORD-R05, ORD-R06, ORD-R07, ORD-R08, ATT-R01, EVT-R07)
  - idempotency: Completion creates exactly one attendee per ticket unit with a unique order_reference; stats increment once (ORD-R06, ORD-R07, ATT-R01, EVT-R07).
  - on_failure: Awaiting-payment orders stay unconfirmed until the organiser marks payment received or cancels (ORD-R05, ORD-R08, ORD-R09).
- Contract `payment_refund` [http] orders -> Stripe payment gateway (stripe-php, omnipay/stripe, StripeSCA) (ORD-R10, ORD-R11, ORD-R12, ATT-R05, ATT-R06)
  - idempotency: Refund amount computed per selected attendee; repeated cancels are blocked once cancelled (ORD-R11, ORD-R12, ATT-R06).
- Contract `checkin_scan` [http] checkin -> attendees (CHK-R02, CHK-R03, CHK-R04, CHK-R05, CHK-R07)
  - idempotency: QR lookup by event_id plus private_reference_number; re-scan of arrived attendee errors with original arrival time (CHK-R02, CHK-R03, CHK-R04).
- Contract `ticket_delivery` [job] attendees -> SMTP mail server for order and ticket emails (ORD-R07, ATT-R07, ATT-R08, ORD-R13)
  - idempotency: Order completion queues the confirmation email; organiser can resend the ticket email per attendee (ORD-R07, ATT-R07).
  - on_failure: Email failures do not roll back attendee creation; resend is available manually (ATT-R07).
- Contract `attendee_import` [job] attendees -> orders (ATT-R03, ATT-R04)
  - idempotency: Bulk import creates the same order/attendee/question-answer records as checkout, including free zero-amount orders (ATT-R03, ATT-R04).
  - on_failure: Import failures are reported per row; partial imports do not corrupt existing attendees (ATT-R04).

---
Gate status: OK
