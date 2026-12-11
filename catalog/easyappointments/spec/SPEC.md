# Spec (generated; do not edit)

**Web scheduler where customers self-book appointments with providers of services, computed from working plans, breaks and existing bookings.**  (size S)

**Users:** customer: End user who books, reschedules or cancels an appointment through the public booking page; provider: Staff member who offers services and owns a working plan; secretary: Back-office user who manages appointments for assigned providers; admin: Administrator who configures services, users and business settings

**Scope:** service definitions with duration, slot interval and group attendance; availability computation from working plans, exceptions, breaks, unavailabilities and blocked periods; booking, rescheduling and cancellation of appointments; booking constraints: advance timeout and future booking limit

**Out of scope:** user authentication, roles administration and LDAP; Google Calendar and CalDAV synchronization; email notifications and webhooks delivery; consents, captcha and API key management; payments (not supported upstream)

## availability (AVL) - Computation of bookable time slots for a service and provider on a given date.
- **Service**: id, name, duration, slot_interval, attendants_number, price, currency, category_id
- **WorkingPlan**: weekday_start_end_breaks_per_provider
- **WorkingPlanException**: date, start, end, breaks, provider_id
- **Unavailability**: id, start_datetime, end_datetime, provider_id, is_unavailability
- **BlockedPeriod**: id, start_datetime, end_datetime, notes
- `AVL-R01` If the entire requested date is covered by a blocked period, no slots are returned regardless of any other rule.
- `AVL-R02` The working plan for a date is the provider weekly plan for that weekday, unless a working plan exception exists for the exact date, in which case the exception fully replaces the weekly entry.
- `AVL-R03` If the provider has no working plan entry for the date, no slots are returned.
- `AVL-R04` Breaks defined in the applicable working plan are subtracted from the working periods before generating slots.
- `AVL-R05` Provider unavailability events and blocked periods overlapping the date are subtracted from the working periods.
- `AVL-R06` Candidate slots start at the working period start and advance by the service slot interval, which defaults to 15 minutes when the service does not define one.
- `AVL-R07` A slot is only offered when the full service duration fits inside the remaining working period.
- `AVL-R08` For services with attendants_number greater than 1, a slot stays available while the overlapping bookings of the same service are below attendants_number, but any overlapping appointment of a different service removes the slot entirely.
- `AVL-R09` Slots whose start is within the book advance timeout in minutes from now, measured in the provider timezone, are removed; the timeout defaults to 0.
- `AVL-R10` Dates beyond the future booking limit in days from today are never bookable; the limit defaults to 90 days.
- `AVL-R11` When rebooking or editing, the excluded appointment id does not count as a conflict for its own slots.

**Stories:**
- `AVL-UC01` [P1] Customer sees bookable hours for a service on a weekday (AVL-R02, AVL-R04, AVL-R05, AVL-R06, AVL-R07)
  - Given a provider working 9h to 17h with a lunch break 12h-13h and a 30-minute service, when the customer asks for slots, then hours are offered in 15-minute steps outside the break
  - Given an unavailability from 14h to 15h, when slots are computed, then no slot overlapping that window appears
- `AVL-UC02` [P1] Customer cannot book a slot starting in a few minutes (AVL-R09)
  - Given a book advance timeout of 120 minutes, when the customer asks for today slots, then slots starting less than 2 hours from now are hidden
- `AVL-UC03` [P1] Group service allows multiple attendants in the same slot (AVL-R08)
  - Given a service with attendants number 3 and 2 overlapping bookings, when slots are computed, then the slot is still offered
  - Given the same service with 3 overlapping bookings, when slots are computed, then the slot is not offered
  - Given an overlapping booking of a different service at the same time, when slots are computed, then the slot is not offered
- `AVL-UC04` [P2] Provider blocks a holiday and all availability disappears (AVL-R01)
  - Given a blocked period covering an entire date, when the customer asks for slots, then the answer is empty
- `AVL-UC05` [P2] Customer cannot book beyond the future booking limit (AVL-R10)
  - Given the default 90-day limit, when the customer asks for a date 120 days ahead, then no slots are returned
- `AVL-UC06` [P2] Admin sets a one-off working plan exception for a specific date (AVL-R02)
  - Given a Friday exception of 9h-12h replacing the usual 9h-17h, when slots are computed for that date, then only morning slots appear

## appointments (APT) - Booking lifecycle of appointments linking a customer, a service and a provider.
- **Appointment**: id, book_datetime, start_datetime, end_datetime, location, meeting_link, color, status, notes, hash, is_unavailability, service_id, provider_id, customer_id, google_calendar_id, caldav_calendar_id
- **Customer**: id, first_name, last_name, email, phone, address, city, zip, notes, timezone
- States Appointment: booked -> rescheduled | cancelled (status vocabulary is configurable per installation)
- `APT-R01` An appointment requires start and end datetimes, a service, a provider and a customer; saving without any of them is rejected.
- `APT-R02` The appointment status vocabulary is configurable through the appointment status options setting, and new appointments take the first configured option as their initial status.
- `APT-R03` When the require notes setting is enabled, saving an appointment without notes is rejected.
- `APT-R04` Every appointment gets a random 12-character alphanumeric hash at creation, which authenticates the public reschedule and cancellation links.
- `APT-R05` Rescheduling through the public link reopens the booking flow pre-filled with the appointment data and excluding the appointment itself from availability conflicts.
- `APT-R06` The end datetime of a booking is its start plus the service duration, never entered freely by the customer.
- `APT-R07` Updating an appointment that does not exist or that is an unavailability block is rejected with an error.
- `APT-R08` Unavailability blocks are stored in the same appointments table flagged with is_unavailability, so they conflict with real bookings naturally.
- `APT-R09` Secretaries can only manage appointments of providers explicitly assigned to them; providers see only their own calendar.
- `APT-R10` Cancellation through the public link requires the appointment hash and only affects the appointment it identifies.

**Stories:**
- `APT-UC01` [P1] Customer books an appointment in an available slot (APT-R01, APT-R02, APT-R04, APT-R06)
  - Given a free 10h slot for a 30-minute service, when the customer books with their details, then an appointment from 10h to 10h30 is created with the first configured status and a random hash
  - Given a booking without a selected service, when it is saved, then validation rejects it
- `APT-UC02` [P1] Customer cancels the appointment through the email link (APT-R04, APT-R10)
  - Given the hash link, when the customer confirms cancellation, then the appointment is cancelled
  - Given a wrong hash, when the cancellation page opens, then no appointment is found and nothing changes
- `APT-UC03` [P2] Customer reschedules to a different day through the public link (APT-R05)
  - Given the hash link, when the customer picks a new slot, then the appointment moves to the new time and the old time never blocks the choice
- `APT-UC04` [P2] Secretary manages appointments only for their assigned providers (APT-R09)
  - Given a secretary assigned to provider A, when they open the calendar, then appointments of provider B are not manageable
- `APT-UC05` [P3] Admin enforces mandatory notes for compliance reasons (APT-R03)
  - Given require notes enabled, when a booking is saved without notes, then validation rejects it

## Non-functional
- `NF01` All slot computations happen in the provider timezone, never the server default timezone.
- `NF02` Public reschedule and cancellation links authenticate with a random 12-character alphanumeric hash stored on the appointment.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit b81e68d on develop; coverage is partial (booking and availability core only).
- `A02` Settings keys are instance-wide configuration; their administration UI is out of scope.

## Constraints
- **team**: na: upstream open-source project (alextselegidis/easyappointments) maintained by a small team; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on develop
- **budget_monthly**: na: no budget; classic PHP/MySQL deployment on shared hosting
- **infra_allowed**: ['shared hosting', 'apache or nginx', 'php 8.2+', 'mysql or mariadb']
- **infra_forbidden**: []

## Technical plan
- **backend**: PHP 8.2 custom MVC application (application/controllers|models|views) with a service layer for booking and availability
- **database**: MySQL/MariaDB through mysqli; appointments table also stores unavailability blocks flagged is_unavailability (APT-R08)
- **frontend**: server-rendered views plus JS assets for the public booking page
- **jobs**: na: no background workers; slot computation runs synchronously per request
- `D01` Slot availability is computed on demand as a pure function over working plans, exceptions, breaks, unavailabilities, blocked periods and existing bookings
  - because: availability must always reflect the latest bookings and plan edits; precomputed slots would go stale (AVL-R01..AVL-R11)
  - rejected: persisting pre-generated free slots per provider
  - accepted_loss: every availability request recomputes the slot set
  - revisit_when: providers with very large calendars need caching or materialized slots
- `D02` Public reschedule and cancellation authenticate with a random 12-character alphanumeric hash stored on the appointment
  - because: customers have no accounts; the hash is the only credential on public links (APT-R04, NF02)
  - rejected: session or login-based access for the public booking flow
  - accepted_loss: anyone holding the link can reschedule or cancel the appointment
  - revisit_when: customers demand stronger proof of identity on public links

## Data model
- **Appointment**: id, book_datetime, start_datetime, end_datetime, location, meeting_link, color, status, notes, hash, is_unavailability, service_id, provider_id, customer_id, google_calendar_id, caldav_calendar_id
  - service_id -> Service (many-to-one)
  - customer_id -> Customer (many-to-one)
- **Customer**: id, first_name, last_name, email, phone, address, city, zip, notes, timezone
  - customer_id -> Appointment (one-to-many)
- **Service**: id, name, duration, slot_interval, attendants_number, price, currency, category_id
  - service_id -> Appointment (one-to-many)
- **WorkingPlan**: weekday_start_end_breaks_per_provider
- **WorkingPlanException**: date, start, end, breaks, provider_id
- **Unavailability**: id, start_datetime, end_datetime, provider_id, is_unavailability
- **BlockedPeriod**: id, start_datetime, end_datetime, notes

## Contracts
- Contract `availability_lookup` [http] availability -> appointments (AVL-R01, AVL-R02, AVL-R04, AVL-R07, AVL-R09, AVL-R10, AVL-R11)
  - idempotency: availability is a read-only computation; repeated calls with the same inputs return the same slots (AVL-R02..AVL-R11)
- Contract `public_booking_lifecycle` [http] appointments -> availability (APT-R01, APT-R04, APT-R05, APT-R06, APT-R10)
  - idempotency: booking checks the computed slot set before insert; reschedules exclude the appointment itself (APT-R05, AVL-R11)

---
Gate status: OK
