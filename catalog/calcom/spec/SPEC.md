# Spec (generated; do not edit)

**Scheduling platform where hosts publish event types with availability rules and bookers reserve time slots that become confirmed meetings.**  (size M)

**Users:** host: Organizer who owns event types, availability schedules and receives bookings; booker: Visitor who picks a slot on a booking page and attends the meeting; team_admin: Team or organization admin who manages shared and round-robin event types; api_client: External integration calling the API or consuming webhooks

**Scope:** event type configuration with duration, buffers, notices and booking limits; availability schedules, working hours, date overrides and timezone handling; slot generation, reservation and release; booking creation, confirmation, cancellation and rescheduling lifecycle; seated events, recurring events and round-robin host assignment

**Out of scope:** user authentication, SSO and account provisioning; payment collection and Stripe integration details; video conferencing provider integrations (Zoom, Meet, CalVideo); routing forms and lead routing logic; workflows, SMS credits and phone-based reminders

## bookings (BKG) - Lifecycle of a booking from slot selection through confirmation, rescheduling and cancellation.
- **Booking**: id, uid, idempotencyKey, userId, eventTypeId, title, startTime, endTime, status, paid, cancellationReason, rejectionReason, rescheduled, fromReschedule, recurringEventId, rescheduledBy, cancelledBy, iCalUID, iCalSequence, rating, noShowHost, createdAt, updatedAt
- **Attendee**: id, email, name, timeZone, locale, bookingId, phoneNumber
- **BookingReference**: id, type, uid, meetingId, meetingPassword, meetingUrl, bookingId, externalCalendarId
- **BookingSeat**: id, bookingId, referenceUid, data, metadata
- States Booking: pending -> accepted | rejected ; accepted -> cancelled ; accepted -> rescheduled (reschedule creates a new booking and cancels the original with rescheduled flag)
- `BKG-R01` Booking status is one of cancelled, accepted, rejected, pending or awaiting_host; new bookings default to accepted unless the event type requires confirmation, in which case they are created as pending.
- `BKG-R02` When the event type metadata defines requiresConfirmationThreshold, a booking whose start time is further in the future than the threshold does not require confirmation and is accepted immediately.
- `BKG-R03` Cancelling a booking that is already cancelled is rejected with status 400 to prevent deleting calendar events recreated by a reschedule.
- `BKG-R04` Cancelling a booking whose end time is in the past is rejected with status 400.
- `BKG-R05` When the event type disables cancellation (disableCancelling), every cancellation attempt is rejected with status 400.
- `BKG-R06` A cancellation reason is mandatory when the event type requires it for the actor cancelling — by default mandatory for hosts only; missing reason is rejected with status 400.
- `BKG-R07` Cancelling a seated-event booking without a seat reference requires the user to be a host or the event type owner, otherwise rejected with status 401.
- `BKG-R08` A unique-constraint violation when persisting the booking (including the idempotency key unique per booking) surfaces as status 409 booking conflict, preventing double booking of the same slot.
- `BKG-R09` Non-organizer users cannot reschedule a booking within the event type minimumRescheduleNotice minutes before its start; violation is rejected with status 403, while organizers are exempt.
- `BKG-R10` Rescheduling a round-robin booking to a different host deletes the original host calendar events and meetings using the original host credentials before creating the new ones.
- `BKG-R11` When the event type requires booker email verification, booking creation without a valid verification code is rejected with status 400 email_verification_required.
- `BKG-R12` When the event type sets maxActiveBookingsPerBooker, a booker email with that many active bookings cannot create a new one; the system may instead offer to reschedule the last booking when configured.
- `BKG-R13` Booker emails matching the organization blocklist are rejected with status 403 before any booking is created.
- `BKG-R14` Each booking carries a uid unique across the platform and an incrementing iCalSequence used for calendar sync updates.

**Stories:**
- `BKG-UC01` [P1] Booker picks a slot and gets an instantly accepted booking (BKG-R01, BKG-R08, BKG-R13, BKG-R14)
  - Given an event type without confirmation requirement, when the booker submits valid booking data, then the booking is created with status accepted
  - Given two concurrent requests for the same slot, when both are persisted, then the second fails with 409 conflict
- `BKG-UC02` [P1] Host confirms or rejects a pending booking (BKG-R01, BKG-R02)
  - Given a pending booking on an event type with requiresConfirmation, when the host confirms, then the booking becomes accepted
  - Given requiresConfirmationThreshold of 48 hours and a booking 7 days ahead, when it is created, then it skips confirmation and is accepted
- `BKG-UC03` [P1] Booker cancels an upcoming booking giving a reason (BKG-R03, BKG-R04, BKG-R05, BKG-R06)
  - Given an accepted future booking, when the booker cancels with a reason, then the booking becomes cancelled
  - Given a booking that already ended, when the booker tries to cancel, then the request is rejected with status 400
  - Given an already cancelled booking, when cancellation is attempted again, then it is rejected with status 400
- `BKG-UC04` [P1] Booker reschedules a booking to a new slot (BKG-R09, BKG-R10)
  - Given a booking starting in 30 minutes and minimumRescheduleNotice of 60 minutes, when the booker reschedules, then it is rejected with 403
  - Given the organizer reschedules within the notice window, when the request is made, then it is allowed
- `BKG-UC05` [P2] Booker with verification-required event type confirms their email before booking (BKG-R11)
  - Given an event type with requiresBookerEmailVerification, when the booker submits without a code, then creation is rejected with email_verification_required
- `BKG-UC06` [P2] Booker hits the active bookings limit for the event type (BKG-R12)
  - Given maxActiveBookingsPerBooker of 2 and two active bookings, when the booker tries a third, then creation is rejected

## event-types (EVT) - Configuration of bookable event types including duration, buffers, notices, limits and scheduling behavior.
- **EventType**: id, title, slug, length, offsetStart, hidden, userId, teamId, schedulingType, minimumBookingNotice, beforeEventBuffer, afterEventBuffer, minimumRescheduleNotice, slotInterval, seatsPerTimeSlot, requiresConfirmation, disableGuests, disableCancelling, disableRescheduling, periodType, periodDays, periodStartDate, periodEndDate, bookingLimits, durationLimits, recurringEvent, maxActiveBookingsPerBooker, lockTimeZoneToggleOnBookingPage, lockedTimeZone, useBookerTimezone, createdAt, updatedAt
- **Host**: id, eventTypeId, userId, priority, weight, isFixed, scheduleId
- **HashedLink**: id, link, eventTypeId
- States EventType: draft_config -> active -> hidden (hidden removes it from public listing but keeps existing links functional) | active
- `EVT-R01` The pair (userId, slug) is unique per user and the pair (teamId, slug) unique per team; duplicates are rejected at the database level.
- `EVT-R02` Event length must be at least 1 minute; minimumBookingNotice is expressed in minutes and defaults to 120.
- `EVT-R03` bookingLimits cap the number of bookings per interval (per day, week, month or year); the window is computed in the organizer timezone and reschedules are excluded from the count.
- `EVT-R04` durationLimits cap the total minutes booked per interval using the same interval keys as bookingLimits.
- `EVT-R05` beforeEventBuffer and afterEventBuffer minutes are added around each busy calendar event when computing availability, shrinking the bookable window.
- `EVT-R06` periodType controls how far ahead slots are offered - UNLIMITED has no end, RANGE uses fixed start and end dates, ROLLING and ROLLING_WINDOW count a rolling number of days starting from today.
- `EVT-R07` For rolling period types, periodCountCalendarDays decides whether the window counts calendar days or only weekdays.
- `EVT-R08` schedulingType of a team event is ROUND_ROBIN or COLLECTIVE; collective requires all hosts available while round-robin assigns a single host per booking.
- `EVT-R09` Seats events (seatsPerTimeSlot set) allow multiple attendees to share one slot up to the seat count, each tracked by a booking seat reference.
- `EVT-R10` When lockTimeZoneToggleOnBookingPage is enabled with a lockedTimeZone, bookers cannot change the displayed timezone of the booking page.
- `EVT-R11` A recurring event definition limits how many occurrences a booker can book in one series, and all occurrences share a recurringEventId on their bookings.
- `EVT-R12` Instant meeting event types expire the generated meeting token after instantMeetingExpiryTimeOffsetInSeconds, defaulting to 90 seconds.

**Stories:**
- `EVT-UC01` [P1] Host creates a 30-minute event type with buffers and a minimum notice (EVT-R01, EVT-R02, EVT-R05)
  - Given slug 'consulta' free for the host, when the event type is created, then it is saved with the unique slug
  - Given minimumBookingNotice default, when no notice is set, then bookers cannot book slots starting in less than 120 minutes
- `EVT-UC02` [P1] Host limits bookings to 5 per day (EVT-R03)
  - Given bookingLimits of 5 per day, when a sixth booking is attempted the same day, then it is rejected
  - Given the window boundary in the organizer timezone, when a booking sits in a different day for the booker but same day for the host, then it counts in the host day
- `EVT-UC03` [P2] Host creates a round-robin team event with weighted hosts (EVT-R08)
  - Given a round-robin event, when a booking arrives, then exactly one host is assigned
  - Given a collective event, when one host is busy, then the slot is not offered
- `EVT-UC04` [P2] Host configures a rolling 14-day booking window counting weekdays (EVT-R06, EVT-R07)
  - Given ROLLING period with 14 days counting weekdays only, when slots are generated, then no slot beyond the window is offered
- `EVT-UC05` [P2] Host locks the booking page timezone for a global webinar (EVT-R10)
  - Given lockedTimeZone America/New_York, when a booker opens the page, then times display in New York time with no timezone selector
- `EVT-UC06` [P3] Host publishes a seated workshop with 10 seats per slot (EVT-R09)
  - Given seatsPerTimeSlot 10, when ten attendees book the same slot, then the eleventh is not accepted

## availability (AVL) - Weekly working hours, date-specific overrides, travel schedules and out-of-office entries that define when a host can be booked.
- **Schedule**: id, userId, name, timeZone
- **Availability**: id, userId, eventTypeId, scheduleId, days, startTime, endTime, date
- **TravelSchedule**: id, userId, startDate, endDate, timeZone
- **OutOfOfficeEntry**: id, uuid, userId, start, end, toUserId, reasonId, notes
- States OutOfOfficeEntry: scheduled -> active -> expired (redirects bookings to the cover user while active)
- `AVL-R01` An availability entry is either recurring weekly (list of days with start and end time) or a date override (specific date); date overrides replace the recurring hours for that date entirely.
- `AVL-R02` Working hours are stored as wall-clock time and converted through the schedule timezone; when the shift overflows past midnight, the hours spill into the previous or next weekday with days wrapping around the 0-6 week.
- `AVL-R03` On days with a DST transition the date is anchored at midnight in the schedule timezone and the offset difference of the day is applied to both start and end so wall-clock hours survive the clock change.
- `AVL-R04` An availability end time of 23:59 is internally extended by one minute so the host is available until midnight.
- `AVL-R05` Overlapping availability ranges for the same day are merged into continuous ranges taking the earliest start and latest end.
- `AVL-R06` A travel schedule overrides the schedule timezone for dates inside its start and end range, so working hours follow the travel timezone while traveling.
- `AVL-R07` The default schedule used for new users is Monday to Friday, 09:00 to 17:00, with weekends empty.
- `AVL-R08` When a date falls inside an out-of-office entry, the host is marked away on that date and generated slots carry the away flag with optional redirect user.
- `AVL-R09` Each user owns multiple named schedules but exactly one default schedule applies per event type unless the event type pins its own schedule.

**Stories:**
- `AVL-UC01` [P1] Host defines weekday working hours in their timezone (AVL-R01, AVL-R02, AVL-R07)
  - Given a new host, when no schedule exists, then availability defaults to Monday-Friday 09:00-17:00
  - Given hours 22:00-02:00 in a timezone ahead of UTC, when ranges are computed, then the hours spill into the correct weekday
- `AVL-UC02` [P1] Host adds a date override for a holiday working half day (AVL-R01)
  - Given recurring hours 9-17 on Mondays and an override 9-12 on a specific Monday, when slots are generated for that date, then only 9-12 is offered
- `AVL-UC03` [P1] Host traveling to another timezone keeps correct availability (AVL-R06)
  - Given a travel schedule for next week in Tokyo time, when ranges are computed for those dates, then working hours use Tokyo time instead of the schedule timezone
- `AVL-UC04` [P2] Availability survives the DST transition week (AVL-R03, AVL-R04)
  - Given a DST change on Sunday, when the week is computed, then Monday hours still start at 09:00 wall-clock in the host timezone
- `AVL-UC05` [P2] Host marks a week out of office with a colleague covering (AVL-R08)
  - Given an OOO entry covering Friday, when slots are generated, then Friday slots are flagged away and reference the covering user
- `AVL-UC06` [P3] Host merges fragmented overlapping availability (AVL-R05)
  - Given two overlapping ranges 9-12 and 11-17 the same day, when ranges are computed, then bookers see one continuous 9-17 range

## slots (SLT) - Generation of bookable time slots from availability ranges and their temporary reservation during checkout.
- **Slot**: time, userIds, away, fromUser, toUser, reason
- **SelectedSlot**: id, eventTypeId, userId, slotUtcStartDate, slotUtcEndDate, uid, releaseAt, isSeat
- States SelectedSlot: reserved -> released (releaseAt passes or booking completes) | consumed_by_booking
- `SLT-R01` Slot start times are aligned to the largest divisor of the slot frequency among 60, 30, 20, 15, 10 and 5 minutes; a frequency not divisible by any falls back to 1-minute interval.
- `SLT-R02` Slot rounding is computed in the target timezone before aligning minutes, so half-hour-offset timezones like Asia/Kolkata produce correctly aligned slots.
- `SLT-R03` No slot is offered before now plus the event type minimumBookingNotice minutes; slots inside the notice window are dropped.
- `SLT-R04` Slot start times are normalized to zero seconds and zero milliseconds before being compared or stored.
- `SLT-R05` Only one slot can exist per start time; overlapping candidate slots are deduplicated by start time.
- `SLT-R06` Reserving a slot creates a SelectedSlot row unique per (userId, slot start, slot end, uid) with a releaseAt of now plus 5 minutes by default; expired reservations stop blocking the slot.
- `SLT-R07` A slot already reserved by someone else (different reservation uid) cannot be reserved again until released.
- `SLT-R08` For seated events the slot is only reserved when an accepted booking already exists and remaining seats are below capacity; the first seat of an empty slot is never reserved.
- `SLT-R09` When showOptimizedSlots is enabled, slot starts shift forward only when enough spare minutes remain in the range to align to the hour, the next 15-minute or the next 5-minute mark, maximizing the number of slots.
- `SLT-R10` Slots are only returned for dates inside the requested range computed in the organizer timezone; adjacent-day leakage from timezone conversion is filtered out.
- `SLT-R11` Slots falling on out-of-office dates are still generated but flagged away with the redirect user, reason and emoji of the OOO entry.

**Stories:**
- `SLT-UC01` [P1] Booker lists slots for a 30-minute event next week (SLT-R01, SLT-R03, SLT-R04, SLT-R10)
  - Given frequency 30 minutes, when slots are generated, then starts align to :00 and :30 in the display timezone
  - Given minimumBookingNotice of 120 minutes, when listing today's slots, then nothing starts within the next 2 hours
- `SLT-UC02` [P1] Booker reserves a slot while filling the booking form (SLT-R06, SLT-R07)
  - Given a free slot, when the booker reserves it, then other visitors see it as taken for 5 minutes
  - Given a reservation older than releaseAt, when another visitor loads the page, then the slot is available again
- `SLT-UC03` [P1] Booker in India sees correctly aligned slots (SLT-R02)
  - Given display timezone Asia/Kolkata, when slots are generated, then starts land on :00 or :30 local time, not on UTC-aligned half hours
- `SLT-UC04` [P2] Two attendees grab the last seats of a seated workshop slot (SLT-R08)
  - Given a slot with one seat left and an existing booking, when an attendee reserves, then the slot is blocked for others
  - Given an empty seated slot, when the first attendee opens the form, then no reservation row is created
- `SLT-UC05` [P3] Optimized slots maximize a fragmented availability window (SLT-R09)
  - Given availability 9:05-12:00 and 60-minute events, when optimized slots are on, then slots show 10:00 and 11:00 instead of 9:05 and 10:05
- `SLT-UC06` [P3] Away slots display the covering colleague (SLT-R11)
  - Given an OOO Friday with a redirect user, when slots are listed, then Friday slots carry the away flag and the colleague identity

## Non-functional
- `NF01` All booking start and end times are stored in UTC; availability is defined in wall-clock time per schedule timezone and converted at slot generation time.
- `NF02` Slot generation must account for DST transitions so that availability always starts at wall-clock midnight in the host timezone even on DST change days.
- `NF03` The pair (userId, slug) and the pair (teamId, slug) of an event type are unique, enforced at the database level.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit ae027bb on main; coverage is partial (booking lifecycle, availability and slots).
- `A02` Payment-gated bookings are mentioned only where they gate lifecycle transitions; the payment provider integration itself is out of scope.

## Constraints
- **team**: Cal.com open-source community (calcom/cal.com maintainers)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: open-source self-hostable codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['postgresql (Prisma)', 'redis (queues and caching)', 'smtp or transactional email provider', 'calendar provider APIs (Google, Microsoft, CalDAV)']
- **infra_forbidden**: ['vendor-hosted-only services required for core runtime']

## Technical plan
- **backend**: TypeScript monorepo: Next.js app (apps/web) + tRPC API layer (packages/trpc) + feature packages
- **database**: PostgreSQL via Prisma ORM (packages/prisma schema and migrations)
- **cache_queue**: Redis for queues, caching and rate limiting
- **api**: tRPC routers plus REST API v2; webhooks for booking lifecycle events
- **scheduling_core**: availability schedules, slot generation and booking lifecycle in packages/features
- `D01` All booking times are stored in UTC while availability is stored as wall-clock time per schedule timezone
  - because: instants stay comparable worldwide while hosts think in local working hours (NF01)
  - rejected: storing availability already converted to UTC
  - accepted_loss: every slot computation must convert wall-clock ranges through the schedule timezone with DST correction (AVL-R02, AVL-R03)
  - revisit_when: hosts need sub-minute timezone precision beyond IANA zones
- `D02` Slot rounding is computed in the display timezone before aligning minutes
  - because: half-hour-offset zones like Asia/Kolkata get locally aligned slots instead of UTC-aligned ones (SLT-R02)
  - rejected: rounding slot starts in UTC then converting for display
  - accepted_loss: slot boundaries differ per viewer timezone
  - revisit_when: a single canonical slot grid per event type is required
- `D03` Double booking is prevented by a unique idempotency key at the database layer surfacing as 409
  - because: application-level availability checks race under concurrency; the DB constraint is authoritative (BKG-R08)
  - rejected: check-then-insert availability validation only
  - accepted_loss: clients must handle 409 conflicts and retry with fresh slots
  - revisit_when: booking sources that cannot supply idempotency keys appear
- `D04` Booking limits and duration limits are counted in the organizer timezone and exclude rescheduled bookings
  - because: quotas reflect the host's business days and moving a booking does not consume quota twice (EVT-R03, EVT-R04, BKG-R09)
  - rejected: counting windows in UTC or the booker's timezone
  - accepted_loss: limit windows shift with the organizer's DST transitions
  - revisit_when: teams span timezones with conflicting quota expectations
- `D05` Slot reservation is a short-lived SelectedSlot row with releaseAt that must be converted by a booking
  - because: bookers can hold a slot briefly without blocking it forever; expired reservations free the slot (SLT-R06, SLT-R07)
  - rejected: immediate booking creation at slot selection time
  - accepted_loss: abandoned reservations leave rows until releaseAt cleanup
  - revisit_when: reservation abuse requires shorter TTLs or captcha

## Data model
- **EventType**: id, title, slug, length, offsetStart, hidden, userId, teamId, schedulingType, minimumBookingNotice, beforeEventBuffer, afterEventBuffer, minimumRescheduleNotice, slotInterval, seatsPerTimeSlot, requiresConfirmation, disableGuests, disableCancelling, disableRescheduling, periodType, periodDays, periodStartDate, periodEndDate, bookingLimits, durationLimits, recurringEvent, maxActiveBookingsPerBooker, lockTimeZoneToggleOnBookingPage, lockedTimeZone, useBookerTimezone, createdAt, updatedAt
  - Host.eventTypeId -> Host (one-to-many)
  - Availability.eventTypeId -> Availability (one-to-many)
  - HashedLink.eventTypeId -> HashedLink (one-to-many)
  - SelectedSlot.eventTypeId -> SelectedSlot (one-to-many)
  - Booking.eventTypeId -> Booking (one-to-many)
- **Host**: id, eventTypeId, userId, priority, weight, isFixed, scheduleId
  - eventTypeId -> EventType (many-to-one)
  - scheduleId -> Schedule (many-to-one)
- **HashedLink**: id, link, eventTypeId
  - eventTypeId -> EventType (many-to-one)
- **Schedule**: id, userId, name, timeZone
  - scheduleId -> Availability (one-to-many)
  - scheduleId -> Host (one-to-many)
- **Availability**: id, userId, eventTypeId, scheduleId, days, startTime, endTime, date
  - scheduleId -> Schedule (many-to-one)
  - eventTypeId -> EventType (many-to-one)
- **TravelSchedule**: id, userId, startDate, endDate, timeZone
- **OutOfOfficeEntry**: id, uuid, userId, start, end, toUserId, reasonId, notes
  - away flag on generated slots (AVL-R08, SLT-R11) -> Slot (one-to-many)
- **Slot**: time, userIds, away, fromUser, toUser, reason
- **SelectedSlot**: id, eventTypeId, userId, slotUtcStartDate, slotUtcEndDate, uid, releaseAt, isSeat
  - eventTypeId -> EventType (many-to-one)
  - uid -> Booking (many-to-one)
- **Booking**: id, uid, idempotencyKey, userId, eventTypeId, title, startTime, endTime, status, paid, cancellationReason, rejectionReason, rescheduled, fromReschedule, recurringEventId, rescheduledBy, cancelledBy, iCalUID, iCalSequence, rating, noShowHost, createdAt, updatedAt
  - eventTypeId -> EventType (many-to-one)
  - Attendee.bookingId -> Attendee (one-to-many)
  - BookingReference.bookingId -> BookingReference (one-to-many)
  - BookingSeat.bookingId -> BookingSeat (one-to-many)
  - recurringEventId -> Booking (many-to-one)
- **Attendee**: id, email, name, timeZone, locale, bookingId, phoneNumber
  - bookingId -> Booking (many-to-one)
- **BookingReference**: id, type, uid, meetingId, meetingPassword, meetingUrl, bookingId, externalCalendarId
  - bookingId -> Booking (many-to-one)
- **BookingSeat**: id, bookingId, referenceUid, data, metadata
  - bookingId -> Booking (many-to-one)
  - referenceUid -> BookingReference (many-to-one)

## Contracts
- Contract `slot_api` [http] slots -> bookings -> event-types (SLT-R01, SLT-R02, SLT-R03, SLT-R05, SLT-R09, SLT-R10, SLT-R11)
  - idempotency: slot reads are side-effect free; reservations are the only mutating step (SLT-R06)
- Contract `slot_reservation` [queue] slots -> bookings (SLT-R06, SLT-R07, SLT-R08)
  - idempotency: SelectedSlot unique per (userId, slot start, slot end, uid); releaseAt frees expired holds (SLT-R06, SLT-R07)
  - on_failure: expired or failed reservations release the slot; a slot reserved by another uid cannot be re-reserved (SLT-R07)
- Contract `availability_resolution` [http] availability -> slots -> bookings (AVL-R01, AVL-R02, AVL-R03, AVL-R05, AVL-R06, AVL-R08, AVL-R09)
  - idempotency: availability computation is deterministic per schedule timezone and date (AVL-R02, AVL-R03)
  - on_failure: na: pure computation; invalid ranges are rejected at write time (AVL-R05)
- Contract `booking_lifecycle` [http] bookings -> bookers -> hosts -> event-types (BKG-R01, BKG-R02, BKG-R03, BKG-R04, BKG-R05, BKG-R08, BKG-R11, BKG-R12, BKG-R13, BKG-R14)
  - idempotency: idempotencyKey unique per booking; duplicate submissions surface 409 (BKG-R08)
- Contract `booking_webhooks` [event] bookings -> calendar_providers -> payment_providers -> video_conferencing_providers -> email_recipients (BKG-R08, BKG-R10, BKG-R14)
  - idempotency: iCalUID plus incrementing iCalSequence make calendar updates idempotent (BKG-R14)
  - on_failure: booking state persists even if a downstream webhook fails; reschedule/cancel retries emit updated sequences

---
Gate status: OK
