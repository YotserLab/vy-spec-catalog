# Spec (generated; do not edit)

**Open-source event ticketing platform where organizers publish events with bounded ticket categories, attendees reserve tickets under a payment deadline, and staff run check-in at the venue.**  (size L)

**Users:** admin: System administrator who can access every organization and event regardless of ownership; organizer: Organization owner or member who manages events, categories, prices, codes and reservations; staff: Check-in operator, supervisor, sponsor or API client authenticated per organization for check-in, exports and restricted management actions; attendee: Person who buys or is assigned a ticket and receives a check-in code; payment_provider: External payment gateway that confirms, fails or refunds online payments

**Scope:** event lifecycle (draft, public, disabled), event content and locales, ticket categories with sale windows, prices, bounded quantities, access restriction and check-in strategies; ticket entities: assignment to reservations, status lifecycle, owners, special price codes and promo codes; ticket reservation creation, payment deadline, expiry, cancellation, waiting queue and admin reservation requests; payments and transactions: online provider states, offline payment confirmation, refunds, billing documents (invoice, receipt, credit note) and invoice numbering; check-in evaluation and execution, badge re-entry, on-site payment collection; user roles, organizations and ownership rules

**Out of scope:** payment gateway implementations (Stripe, PayPal, Mollie, Saferpay, bank transfer specifics) and their webhook contracts; extension/plugin mechanism behavior beyond the hooks invoked by core flows; email/PDF template content, i18n catalogs and frontend presentation; wallet passes, exports format details and reporting internals; subscriptions and recurring billing; authentication mechanics (passwords, sessions, OAuth) beyond role and ownership checks

## events (EVN) - Event lifecycle, organization ownership, ticket categories with sale windows, pricing and check-in configuration.
- **Event**: id, short_name, display_name, status, organization_id, begin, end, timezone, currency, vat, vat_status, vat_included, locales
- **TicketCategory**: id, event_id, name, code, status, bounded, max_tickets, src_price_cts, currency_code, inception, expiration, access_restricted, ticket_access_type, ticket_check_in_strategy, valid_check_in_from, valid_check_in_to
- States Event: draft -> public -> disabled
- States TicketCategory: active -> not_active
- `EVN-R01` An event has status draft, public or disabled; only public events are visible and purchasable on public pages.
- `EVN-R02` Every event belongs to exactly one organization; management actions require the caller to be the organization owner/member or a system admin.
- `EVN-R03` A ticket category belongs to one event and has an ACTIVE or NOT_ACTIVE status; inactive categories are not sellable.
- `EVN-R04` A bounded category generates a fixed pool of max_tickets tickets; an unbounded category does not limit the number of sellable tickets.
- `EVN-R05` A category may define inception and expiration timestamps defining its sale window; purchases are only allowed inside the window.
- `EVN-R06` Category prices are integer cents (src_price_cts) plus a currency code; a price of zero marks a free category.
- `EVN-R07` An access-restricted category is hidden from public listings and can only be sold through special price codes or qualifying promo access codes.
- `EVN-R08` Ticket access type is inherit, in_person or online; it controls whether the attendee receives a venue ticket and wallet pass.
- `EVN-R09` A category check-in strategy is once_per_event (single entry) or once_per_day (badge re-entry); once_per_day requires a printed badge for additional entries.
- `EVN-R10` A category may define a valid check-in window (valid_check_in_from/to) evaluated in the event time zone; outside the window check-in is rejected.
- `EVN-R11` An event stores its supported locales; content such as category names and descriptions is localized per locale.

**Stories:**
- `EVN-UC01` [P1] Organizer creates an event with ticket categories and publishes it (EVN-R01, EVN-R02, EVN-R03, EVN-R04, EVN-R05)
  - Given an organization member, when they create an event with a bounded category and publish it, then the event becomes public and its category sellable inside the sale window
  - Given a non-member user, when they try to edit the event, then the operation is rejected
- `EVN-UC02` [P1] Attendee browses a public event and its available categories (EVN-R01, EVN-R05, EVN-R07)
  - Given a public event with an active category inside its sale window, when an attendee opens the event page, then the category and its price are shown
  - Given an access-restricted category, when an anonymous visitor browses, then the category is not listed
- `EVN-UC03` [P2] Organizer disables an event (EVN-R01, EVN-R02)
  - Given a public event, when the organizer disables it, then it disappears from public listings and new reservations are blocked

## tickets (TKT) - Ticket entities, special price codes, promo code discounts and per-reservation ticket limits.
- **Ticket**: id, uuid, ticket_category_id, tickets_reservation_id, status, src_price_cts, final_price_cts, vat_cts, discount_cts, currency_code, vat_status, user_language, email, full_name, first_name, last_name, special_price_id, checked_in, creation_ts
- **SpecialPrice**: id, code, ticket_category_id, status, assignee, email, sent_ts, ticket_id, event_id
- **PromoCodeDiscount**: id, promo_code, code_type, discount_type, discount_amount, max_usage, utc_start, utc_end, categories, hidden_category_id
- States Ticket: free -> pending -> to_be_paid | acquired | expired | cancelled | checked_in | released | pre_reserved | invalidated
- States SpecialPrice: waiting | free -> pending -> taken | cancelled
- `TKT-R01` A ticket status is one of free, pending, to_be_paid, acquired, cancelled, checked_in, expired, invalidated, released or pre_reserved; only acquired tickets may check in.
- `TKT-R02` A reservation atomically claims free tickets; a waiting-queue reservation may instead claim released or pre_reserved tickets.
- `TKT-R03` Special price codes are generated per access-restricted category, bound to an assignee name and email, and marked sent at most once.
- `TKT-R04` A special price code moves waiting or free to pending when bound to a reservation and to taken when the reservation completes; cancelled or expired reservations release it.
- `TKT-R05` A special price code is validated against its category and assignee before use; a token already bound to another session cannot be reused.
- `TKT-R06` Promo code types are discount, access or dynamic; an access code unlocks its hidden category, a discount code reduces the price of eligible categories.
- `TKT-R07` A promo code with max_usage set is locked and usage counted at reservation creation; exceeding the limit aborts the reservation.
- `TKT-R08` The maximum number of tickets per reservation is configurable per ticket category and defaults to 5; a promo code may define a lower per-access-code limit.
- `TKT-R09` Each ticket stores its own price snapshot (src, final, vat, discount in cents) plus currency and VAT status so later price changes do not alter sold tickets.
- `TKT-R10` Releasing a ticket returns it to free and, for access-restricted or unbounded categories, unbinds it from the category so it cannot be resold incorrectly.

**Stories:**
- `TKT-UC01` [P1] Attendee redeems a special price code to buy a restricted ticket (TKT-R03, TKT-R04, TKT-R05)
  - Given an access-restricted category with an assigned code, when the attendee submits the code with the matching assignee, then a pending ticket is reserved at the code price
  - Given the same code used by a different session, when checkout runs, then the token is rejected
- `TKT-UC02` [P1] Attendee applies a discount promo code during reservation (TKT-R06, TKT-R07)
  - Given a discount code within its validity window and usage limit, when the attendee reserves tickets in eligible categories, then the discount is applied and usage counted
  - Given the code already at max_usage, when another reservation tries it, then the reservation is rejected
- `TKT-UC03` [P2] Organizer bulk-assigns special price codes to assignees (TKT-R03, TKT-R08)
  - Given free codes in a restricted category, when the organizer assigns them to names and emails, then the codes become bound and can be sent
  - Given more requested assignments than available codes, when the organizer submits, then the request is rejected

## reservations (RSV) - Ticket reservation lifecycle from creation through payment deadline, expiry, cancellation, waiting queue and admin reservation requests.
- **TicketReservation**: id, event_id, status, validity, creation_timestamp, confirmation_timestamp, full_name, first_name, last_name, email, billing_address, payment_method, promo_code_discount_id, user_language, customer_reference, src_price_cts, final_price_cts, vat_cts, discount_cts, currency_code, invoice_number, invoice_requested
- **WaitingQueueSubscription**: id, event_id, email, full_name, subscription_type, selected_category_id, status, reservation_id
- **AdminReservationRequest**: id, event_id, status, reservation_id, expires
- States TicketReservation: pending -> in_payment | external_processing_payment | waiting_external_confirmation | custom_offline_payment | offline_payment | deferred_offline_payment -> finalizing | offline_finalizing -> complete | stuck | cancelled | credit_note_issued
- States WaitingQueueSubscription: waiting -> pending -> acquired | expired | cancelled
- States AdminReservationRequest: pending -> success | error
- `RSV-R01` A reservation is created only if enough tickets can be atomically reserved; otherwise creation fails with a not-enough-tickets error and nothing is persisted.
- `RSV-R02` A reservation validity is set to creation time plus the configured reservation timeout in minutes (default 25); waiting-queue reservations use a separate timeout in hours (default 4).
- `RSV-R03` Pending reservations past their validity are cancelled by a periodic job and their tickets, special prices and additional services are released back to free.
- `RSV-R04` An expired or cancelled reservation marks its tickets expired/cancelled, releases promo code usage and bound special price codes, and deletes purchase-context field values.
- `RSV-R05` A reservation status is one of pending, in_payment, external_processing_payment, waiting_external_confirmation, custom_offline_payment, offline_payment, deferred_offline_payment, finalizing, offline_finalizing, complete, stuck, cancelled or credit_note_issued.
- `RSV-R06` A reservation cannot proceed to payment when no payment method is applicable to its ticket categories.
- `RSV-R07` The reservation stores total price components (source, final, VAT, discount in cents) computed at creation so later price or discount changes do not affect it.
- `RSV-R08` Waiting queue subscriptions are of type pre_sales or sold_out; pre_sales subscriptions are only accepted when pre-registration is enabled, sold_out only when no seats are available.
- `RSV-R09` The waiting queue job distributes freed seats to waiting subscribers in order, pre-reserving tickets and creating their reservation before the general public when sales have not started.
- `RSV-R10` Organizer-created admin reservation requests are processed asynchronously with status pending and become success with a reservation id or error; the request itself expires after a configured time.
- `RSV-R11` A reservation can be looked up by full id or a partial id provided by the attendee.

**Stories:**
- `RSV-UC01` [P1] Attendee reserves tickets and pays within the deadline (RSV-R01, RSV-R02, RSV-R05, RSV-R06, RSV-R07)
  - Given a category with enough free tickets, when the attendee submits a reservation request, then a pending reservation with computed totals and a validity deadline is created
  - Given the reservation deadline passes unpaid, when the cleanup job runs, then the reservation is cancelled and tickets return to free
- `RSV-UC02` [P1] Attendee joins the waiting queue when tickets are sold out (RSV-R08, RSV-R09)
  - Given a sold-out event with waiting queue enabled, when a visitor subscribes with name and email, then a waiting subscription is stored and confirmation email sent
  - Given a ticket is released later, when the queue job runs, then the earliest subscriber gets a pre-reserved ticket and reservation
- `RSV-UC03` [P2] Organizer requests a reservation on behalf of an attendee (RSV-R10)
  - Given an organizer submits an admin reservation request, when processing succeeds, then the request becomes success and a reservation exists with an expiry

## payments (PAY) - Online and offline payment processing, transaction states, refunds and billing documents.
- **Transaction**: id, transaction_id, payment_id, reservation_id, timestamp, price_in_cents, currency, description, payment_proxy, platform_fee, gateway_fee, status, metadata
- **BillingDocument**: id, event_id, number, reservation_id, type, model, generation_timestamp, status
- **InvoiceSequence**: organization_id, sequence
- States Transaction: pending -> complete | failed | cancelled | invalid | offline_matching_payment_found | offline_pending_review | offline_disable_match
- `PAY-R01` A transaction has status pending, complete, failed, cancelled, invalid or one of the offline matching states; only complete transactions count toward a paid reservation.
- `PAY-R02` Confirming an offline payment requires the paid amount to equal the reservation total exactly; mismatched amounts are rejected.
- `PAY-R03` When a payment is confirmed the reservation moves toward complete and its tickets become acquired; free reservations complete without a payment.
- `PAY-R04` Billing documents are of type invoice, receipt or credit note with status valid or not valid; a document is generated per reservation and stored with its model data.
- `PAY-R05` Invoice numbers come from a per-organization sequence incremented under lock when the attendee requests an invoice; credit notes get their own per-organization sequence.
- `PAY-R06` Cancelling a reservation that has an invoice generates a credit note and marks the reservation credit_note_issued.
- `PAY-R07` A failed online payment leaves the reservation alive and grants a minimum additional timeout (default 10 minutes) before expiry.
- `PAY-R08` Refunds are processed through the payment provider abstraction; refunded amounts reduce the reservation pending sum and can trigger credit notes.
- `PAY-R09` Payment gateway fees and platform fees are recorded per transaction in cents alongside the charged amount.
- `PAY-R10` Payment methods are filtered by the ticket categories and event configuration; an event with only free categories completes without payment.

**Stories:**
- `PAY-UC01` [P1] Attendee pays a reservation online through a payment provider (PAY-R01, PAY-R03, PAY-R07)
  - Given a pending reservation with paid categories, when the provider confirms the payment, then the transaction is complete, the reservation completes and tickets are acquired
  - Given the provider reports failure, when the reservation deadline logic runs, then the reservation stays alive for at least the minimum post-failure timeout
- `PAY-UC02` [P1] Organizer confirms an offline payment (bank transfer, on-site) (PAY-R02, PAY-R03)
  - Given an offline reservation whose paid amount equals the total, when the organizer confirms, then the payment is recorded and the reservation completes
  - Given a paid amount different from the total, when the organizer tries to confirm, then it is rejected
- `PAY-UC03` [P2] Attendee requests an invoice for a paid reservation (PAY-R04, PAY-R05)
  - Given a paid reservation with invoice requested, when billing documents are generated, then an invoice with the next organization sequence number is produced
- `PAY-UC04` [P2] Organizer cancels a paid reservation and issues a credit note (PAY-R06, PAY-R08)
  - Given a paid reservation with an invoice, when the organizer cancels it, then a credit note is generated and the reservation is marked credit_note_issued

## checkin (CHK) - Attendee check-in evaluation and execution, badge re-entry, on-site payment and check-in auditing.
- **TicketCheckIn**: ticket_id, event_id, result, timestamp, actor
- **CheckInLogEntry**: event_id, ticket_id, type, timestamp, actor
- `CHK-R01` A valid check-in requires presenting the ticket code derived from the ticket UUID and the event private key; a blank or mismatched code is rejected.
- `CHK-R02` Only tickets in acquired state can check in; to_be_paid tickets return must_pay, checked_in tickets return already_check_in, and any other state is invalid.
- `CHK-R03` The category check-in window (valid_check_in_from/to in the event time zone) is enforced before the ticket code is validated.
- `CHK-R04` For the once_per_day strategy, a checked-in attendee may re-enter only via badge scan and only once per calendar day; same-day duplicate badge scans are rejected.
- `CHK-R05` Every check-in, manual check-in and badge scan is recorded in the audit log with event, ticket and actor; manual check-ins can be reverted by staff.
- `CHK-R06` On-site payment at the door confirms the payment and checks in the ticket in one operation for to_be_paid tickets.
- `CHK-R07` Attendee search and exports are restricted to events the staff member's organization owns.
- `CHK-R08` Check-in statistics and log entries are only available for events with statistics enabled and to authorized staff.

**Stories:**
- `CHK-UC01` [P1] Staff scans a ticket QR code at the entrance (CHK-R01, CHK-R02, CHK-R03)
  - Given an acquired ticket inside its check-in window, when staff scans a valid code, then the ticket is marked checked_in and the scan audited
  - Given a to_be_paid ticket, when staff scans it, then the result is must_pay prompting on-site payment
  - Given an already checked-in ticket, when staff scans it again, then the result is already_check_in
- `CHK-UC02` [P2] Attendee re-enters using a printed badge under once_per_day (CHK-R04, CHK-R05)
  - Given a checked-in attendee under once_per_day, when staff performs a badge scan on the same day, then it succeeds; a second badge scan the same day is rejected
- `CHK-UC03` [P2] Staff collects on-site payment and admits the attendee (CHK-R06)
  - Given a to_be_paid ticket, when staff confirms the on-site payment, then the payment is recorded and the ticket is checked in atomically

## access (ACC) - Users, roles, organizations and ownership rules governing who can manage events and operate check-in.
- **User**: id, username, first_name, last_name, email, enabled, language, timezone
- **UserOrganization**: user_id, organization_id, role
- **Role**: name, role_name
- **Organization**: id, name, email, slug
- `ACC-R01` Roles are admin, owner, supervisor, operator, sponsor and api_client; admin is a system-wide role while the others operate within organizations.
- `ACC-R02` An organization owner sees and manages only events of organizations they own or belong to; the admin bypasses this check.
- `ACC-R03` Supervisor, operator, sponsor and api_client roles authenticate via API keys and are limited to check-in, export and statistics operations, not event management.
- `ACC-R04` Creating an event requires the caller to select or own a target organization they are authorized for.
- `ACC-R05` Every event-scoped management action re-checks organization ownership at call time, not only at login.
- `ACC-R06` Attendees may hold a public user account linked to their reservations but have no management permissions.
- `ACC-R07` A user may belong to multiple organizations through membership rows; the active organization context selects which events are manageable.

**Stories:**
- `ACC-UC01` [P1] Organization owner manages events of their organization (ACC-R01, ACC-R02, ACC-R04)
  - Given a user owning an organization, when they create an event under it, then the event is manageable by them and their members
  - Given a user with no membership in the organization, when they open its event, then access is denied
- `ACC-UC02` [P1] Check-in operator uses an API key to scan tickets (ACC-R01, ACC-R03, ACC-R05)
  - Given a valid operator API key for the organization, when a check-in request arrives, then ticket evaluation proceeds for that event
  - Given an API key without check-in scope, when it requests event management, then it is rejected

## Non-functional
- `NF01` Monetary amounts are stored as integer cents (srcPriceCts, finalPriceCts, vatCts, discountCts) with an explicit currency code per event and per ticket category.
- `NF02` Every event-owned query and mutation is filtered by organization ownership; the admin role bypasses the check, API keys carry their own role targets.
- `NF03` Reservation creation locks the ticket category rows and only succeeds when enough tickets of the requested status can be atomically reserved; partial reservations are rolled back.
- `NF04` Audit records are appended for reservation creation, cancellation, check-in, ticket release and document generation, keyed by reservation, event and actor username.
- `NF05` The check-in code is derived from the ticket UUID and the event private key, so validation requires event-scoped secret material.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream alfio-event/alf.io at commit d1d0c802218fd16434bab02ce644a0c2d9c88a5f on branch main.
- `A02` Only core Spring backend behavior in models, managers and controllers is extracted; plugin-provided behavior and payment provider internals are excluded.
- `A03` Polls, feedback, exhibitions, chat, video rooms and other non-ticketing features of alf.io are out of scope.
- `A04` User authentication (passwords, OAuth, remember-me) is out of scope; only roles and ownership are specified.

## Constraints
- **team**: Alf.io core team; GPL-3.0 license
- **deadline**: na: ongoing open-source project
- **budget_monthly**: na: self-hosted open-source application
- **infra_allowed**: ['PostgreSQL database', 'single JVM Spring Boot deployment', 'external payment gateways (Stripe, PayPal, Mollie, Saferpay, bank transfer)', 'SMTP server for notifications and ticket emails']
- **infra_forbidden**: ['multi-node cluster state outside the database', 'external event bus required for core domain flows']

## Technical plan
- **language**: Java with Spring Boot
- **backend**: Spring MVC monolith with manager classes, JPA/Hibernate and Flyway migrations
- **database**: PostgreSQL
- **payments**: provider abstraction over Stripe, PayPal, Mollie, Saferpay, bank transfer and offline confirmation
- **tenancy**: organization ownership re-checked on every event-scoped action (NF02)
- **money**: integer cents (srcPriceCts, finalPriceCts, vatCts, discountCts) plus explicit currency (NF01)
- **jobs**: scheduled tasks for reservation expiry, waiting-queue distribution and admin reservation requests
- `D01` Bounded categories generate a fixed pool of max_tickets Ticket rows up front
  - because: EVN-R04 makes availability a count of free tickets, enabling atomic claims without overselling
  - rejected: counter-based capacity without materialized ticket rows
  - accepted_loss: large categories create many rows and bounded events need capacity planning
  - revisit_when: categories with very large max_tickets make row creation too slow
- `D02` Store all money as integer cents with an explicit currency code per event and category
  - because: NF01 avoids floating-point drift across prices, VAT, discounts and gateway fees
  - rejected: decimal or floating-point amounts
  - accepted_loss: every display and gateway call must convert cents to major units
  - revisit_when: a currency with non-two-decimal precision breaks the cents assumption
- `D03` Re-check organization ownership on every event-scoped management action
  - because: NF02 scopes all event data to owning organizations; ownership is verified at call time, not cached
  - rejected: trusting a role or session flag granted earlier
  - accepted_loss: an ownership lookup on each management call
  - revisit_when: ownership checks become a measurable hot path
- `D04` Route all online payments through a provider abstraction supporting multiple gateways plus offline confirmation
  - because: PAY rules require provider states, fees in cents and exact-amount offline confirmation regardless of gateway
  - rejected: a single hard-coded gateway
  - accepted_loss: per-provider adapters, webhook handling and fee accounting
  - revisit_when: a provider-specific feature cannot be expressed through the abstraction
- `D05` Reservations carry a validity deadline and a periodic job cancels expired ones
  - because: RSV-R02/R03 free tickets after a payment timeout without holding inventory forever
  - rejected: indefinite pending reservations
  - accepted_loss: inventory is tied up until the sweeper runs
  - revisit_when: sweep latency causes visible sold-out windows on hot events

## Data model
- **Event**: id, short_name, display_name, status, organization_id, begin, end, timezone, currency, vat, vat_status, vat_included, locales
  - organization_id -> Organization (many-to-one)
  - event_id -> TicketCategory (one-to-many)
  - event_id -> TicketReservation (one-to-many)
  - event_id -> BillingDocument (one-to-many)
  - event_id -> TicketCheckIn (one-to-many)
  - event_id -> CheckInLogEntry (one-to-many)
- **TicketCategory**: id, event_id, name, code, status, bounded, max_tickets, src_price_cts, currency_code, inception, expiration, access_restricted, ticket_access_type, ticket_check_in_strategy, valid_check_in_from, valid_check_in_to
  - event_id -> Event (many-to-one)
  - ticket_category_id -> Ticket (one-to-many)
  - ticket_category_id -> SpecialPrice (one-to-many)
  - selected_category_id -> WaitingQueueSubscription (one-to-many)
  - hidden_category_id -> PromoCodeDiscount (many-to-one)
  - categories -> PromoCodeDiscount (many-to-many)
- **Ticket**: id, uuid, ticket_category_id, tickets_reservation_id, status, src_price_cts, final_price_cts, vat_cts, discount_cts, currency_code, vat_status, user_language, email, full_name, first_name, last_name, special_price_id, checked_in, creation_ts
  - ticket_category_id -> TicketCategory (many-to-one)
  - tickets_reservation_id -> TicketReservation (many-to-one)
  - special_price_id -> SpecialPrice (many-to-one)
  - ticket_id -> TicketCheckIn (one-to-many)
  - ticket_id -> CheckInLogEntry (one-to-many)
- **SpecialPrice**: id, code, ticket_category_id, status, assignee, email, sent_ts, ticket_id, event_id
  - ticket_category_id -> TicketCategory (many-to-one)
  - event_id -> Event (many-to-one)
  - ticket_id -> Ticket (many-to-one)
  - special_price_id -> TicketReservation (one-to-many)
- **PromoCodeDiscount**: id, promo_code, code_type, discount_type, discount_amount, max_usage, utc_start, utc_end, categories, hidden_category_id
  - hidden_category_id -> TicketCategory (many-to-one)
  - categories -> TicketCategory (many-to-many)
  - promo_code_discount_id -> TicketReservation (one-to-many)
- **TicketReservation**: id, event_id, status, validity, creation_timestamp, confirmation_timestamp, full_name, first_name, last_name, email, billing_address, payment_method, promo_code_discount_id, user_language, customer_reference, src_price_cts, final_price_cts, vat_cts, discount_cts, currency_code, invoice_number, invoice_requested
  - event_id -> Event (many-to-one)
  - promo_code_discount_id -> PromoCodeDiscount (many-to-one)
  - tickets_reservation_id -> Ticket (one-to-many)
  - reservation_id -> Transaction (one-to-many)
  - reservation_id -> BillingDocument (one-to-many)
  - reservation_id -> WaitingQueueSubscription (one-to-many)
  - reservation_id -> AdminReservationRequest (one-to-many)
- **WaitingQueueSubscription**: id, event_id, email, full_name, subscription_type, selected_category_id, status, reservation_id
  - event_id -> Event (many-to-one)
  - selected_category_id -> TicketCategory (many-to-one)
  - reservation_id -> TicketReservation (many-to-one)
- **AdminReservationRequest**: id, event_id, status, reservation_id, expires
  - event_id -> Event (many-to-one)
  - reservation_id -> TicketReservation (many-to-one)
- **Transaction**: id, transaction_id, payment_id, reservation_id, timestamp, price_in_cents, currency, description, payment_proxy, platform_fee, gateway_fee, status, metadata
  - reservation_id -> TicketReservation (many-to-one)
- **BillingDocument**: id, event_id, number, reservation_id, type, model, generation_timestamp, status
  - event_id -> Event (many-to-one)
  - reservation_id -> TicketReservation (many-to-one)
- **InvoiceSequence**: organization_id, sequence
  - organization_id -> Organization (many-to-one)
- **TicketCheckIn**: ticket_id, event_id, result, timestamp, actor
  - ticket_id -> Ticket (many-to-one)
  - event_id -> Event (many-to-one)
- **CheckInLogEntry**: event_id, ticket_id, type, timestamp, actor
  - event_id -> Event (many-to-one)
  - ticket_id -> Ticket (many-to-one)
- **User**: id, username, first_name, last_name, email, enabled, language, timezone
  - user_id -> UserOrganization (one-to-many)
- **UserOrganization**: user_id, organization_id, role
  - user_id -> User (many-to-one)
  - organization_id -> Organization (many-to-one)
  - role -> Role (many-to-one)
- **Role**: name, role_name
- **Organization**: id, name, email, slug
  - organization_id -> UserOrganization (one-to-many)
  - organization_id -> Event (one-to-many)
  - organization_id -> InvoiceSequence (one-to-many)

## Contracts
- Contract `gateway_payment_callback` [http] payment_gateways -> payments (PAY-R01, PAY-R03, PAY-R07, PAY-R08, PAY-R09)
  - idempotency: each provider payment_id maps to one Transaction; repeated callbacks for the same payment are deduplicated
- Contract `reservation_expiry_sweep` [job] reservations -> tickets -> payments (RSV-R03, RSV-R04, TKT-R10, PAY-R06)
  - idempotency: cancelling an expired reservation is idempotent; already-cancelled reservations are skipped
  - on_failure: a failed sweep leaves reservations pending until the next run; tickets stay reserved but no double-cancel occurs
- Contract `waiting_queue_distribution` [job] reservations -> tickets (RSV-R08, RSV-R09, TKT-R02, TKT-R04)
  - idempotency: each freed seat is pre-reserved to the next subscriber once; subscribers keep their queue position
  - on_failure: if distribution fails, freed seats remain unassigned and the next run retries in subscriber order
- Contract `admin_reservation_processing` [job] reservations -> tickets (RSV-R10, RSV-R11, RSV-R01)
  - idempotency: each admin request is processed once into a reservation or a rejection
  - on_failure: a failed request stays pending and expires per its expires timestamp; the organizer can retry
- Contract `checkin_scan` [http] checkin -> tickets -> payments (CHK-R01, CHK-R02, CHK-R03, CHK-R05, CHK-R06, PAY-R03)
  - idempotency: a ticket code checks in once; repeat scans return the existing result instead of duplicating entries

---
Gate status: OK
