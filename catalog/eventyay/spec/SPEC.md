# Spec (generated; do not edit)

**Open-source event platform combining a call-for-papers submission and review workflow with a pretix-derived ticket shop, quotas, vouchers and door check-in.**  (size M)

**Users:** speaker: Person who submits talk proposals, answers questions and confirms or withdraws them; reviewer: Team member assigned to review submissions during an active review phase; organizer: Event organizer or team member with permissions to manage the event, CFP, schedule and sales; attendee: Person who buys tickets, receives order positions and is checked in at the door; device: Door scanner or box-office terminal authenticated per check-in list that scans tickets

**Scope:** CFP submission lifecycle (draft, submitted, accepted, confirmed, rejected, canceled, withdrawn, deleted) with pending-state confirmation and review phases; Organizer, team and permission model for event management and reviewing; Event lifecycle, public visibility, test mode and schedule publishing; Ticket shop: products, quotas, carts, orders, payment and refund states, vouchers, waiting list; Door check-in lists with entry/exit scans, re-entry rules and pending-order policy

**Out of scope:** payment provider implementations and webhook contracts; agenda/talk scheduling grid internals beyond event and submission state effects; live streaming (Jitsi/BBB/Janus), polls, feedback, chat and video rooms; email templates, i18n catalogs and frontend presentation; API token scopes beyond team permissions; plugin-provided behavior (ticket outputs, bank transfer specifics)

## cfp (CFP) - Call-for-papers submissions, speaker confirmation of pending states, review phases and reviewer assignments.
- **Submission**: id, event_id, title, abstract, state, pending_state, submission_type, content_locale, user_locale
- **Review**: id, submission_id, phase_id, user_id, score, text, internal
- **ReviewPhase**: id, event_id, name, start, end, active, can_change_submission_state
- **SpeakerInvitation**: id, event_id, email, submission_id
- **SpeakerVoucher**: id, event_id, submission_id, product_id, voucher_id
- States Submission: draft -> submitted -> accepted -> confirmed | rejected | canceled | withdrawn -> deleted
- `CFP-R01` A submission state is one of draft, submitted, accepted, confirmed, rejected, canceled, withdrawn or deleted; valid transitions follow a fixed next-state map (e.g. submitted can become accepted, rejected, withdrawn or deleted).
- `CFP-R02` A rejected submission can return to submitted or be accepted; an accepted submission can be confirmed or canceled; canceled can be re-accepted or confirmed; deleted is terminal.
- `CFP-R03` When a state change requires speaker confirmation it is stored as pending_state and applied only when the speaker confirms; applying a pending state calls the same transition method with a pending flag.
- `CFP-R04` A draft submission is excluded from public listings and counts as not yet submitted until the speaker finalizes it.
- `CFP-R05` Only one review phase per event can be active at a time; a phase has start/end dates, assigned reviewers and a flag controlling whether reviewers may change submission state.
- `CFP-R06` A reviewer only sees and scores submissions assigned to them during the active phase; reviews carry a score, optional text and an internal flag hidden from the speaker.
- `CFP-R07` Submission questions are defined per event and answered by the speaker before or during submission; required questions block final submission.
- `CFP-R08` Speaker invitations create submission drafts for invited emails; speaker vouchers grant free product access tied to the speaker's submission.
- `CFP-R09` An accepted or confirmed submission counts as a talk; only accepted-state submissions keep the speaker-facing accepted status while confirmed indicates final speaker agreement.

**Stories:**
- `CFP-UC01` [P1] Speaker submits a talk proposal (CFP-R01, CFP-R04, CFP-R07)
  - Given an open CFP with required questions answered, when the speaker submits, then the submission becomes submitted and enters the review pool
  - Given unanswered required questions, when the speaker tries to submit, then validation blocks it
- `CFP-UC02` [P1] Reviewer scores submissions during an active phase (CFP-R05, CFP-R06)
  - Given an active review phase, when an assigned reviewer submits a review, then the score is stored against the submission for that phase
  - Given a non-assigned submission, when the reviewer tries to review it, then access is denied
- `CFP-UC03` [P1] Organizer accepts a submission pending speaker confirmation (CFP-R02, CFP-R03, CFP-R09)
  - Given a submitted submission, when the organizer accepts with pending confirmation, then pending_state holds accepted until the speaker confirms
  - Given the speaker confirms the pending state, when applied, then the submission becomes accepted
- `CFP-UC04` [P2] Speaker withdraws or edits their own submission (CFP-R01, CFP-R02)
  - Given a submitted submission, when the speaker withdraws, then the state becomes withdrawn and the organizer can re-accept it later

## events (EVT) - Event lifecycle, public visibility, organizers, teams and permission flags.
- **Event**: id, name, slug, date_from, date_to, timezone, locale, is_public, test_mode, organizer_id
- **Organizer**: id, name, slug, email
- **Team**: id, organizer_id, name, all_events, can_change_teams, can_change_event_settings, can_change_cfp_settings, can_change_schedules, can_change_tickets, can_change_vouchers, can_change_checkin_lists, can_change_releases, can_change_notifications
- **TeamInvite**: id, team_id, email, state
- `EVT-R01` An event belongs to exactly one organizer and has a name, slug, date range, timezone and locale; is_public controls whether it appears on public listings.
- `EVT-R02` An organizer manages one or more events and teams; every event-scoped object is filtered by the event's organizer.
- `EVT-R03` A team grants a fixed set of boolean permission flags (CFP, schedule, tickets, vouchers, check-in lists, notifications, teams, event settings) applied to all events or a subset.
- `EVT-R04` Changing team membership or permissions requires the can_change_teams flag; at least one member must retain permission to change settings or the change is rejected.
- `EVT-R05` Test mode marks an event as a rehearsal; orders and submissions behave normally but are flagged and excluded from real reporting.
- `EVT-R06` An event can enable or disable its CFP, ticket sales and schedule independently via settings; disabled features are hidden from public pages.
- `EVT-R07` Event dates define the valid window for check-in, sales and schedule display; all are interpreted in the event timezone.

**Stories:**
- `EVT-UC01` [P1] Organizer creates an event and publishes it (EVT-R01, EVT-R02, EVT-R06)
  - Given an organizer, when they create a public event with dates and enable tickets, then attendees can see and buy from it
- `EVT-UC02` [P1] Organizer delegates work through a team with limited permissions (EVT-R03, EVT-R04)
  - Given a team with only can_change_cfp_settings, when a member tries to edit ticket products, then the action is denied
  - Given a permission change that would leave no one able to manage settings, when saved, then it is rejected

## shop (ORD) - Ticket shop orders from cart reservation through payment, expiry, cancellation, refunds and the waiting list.
- **Order**: id, code, event_id, status, email, customer_id, secret, datetime, expires, total, testmode, require_approval, valid_if_pending, cancellation_date
- **OrderPosition**: id, order_id, item_id, variation_id, price, secret, canceled, blocked, voucher_id
- **OrderPayment**: id, order_id, state, amount, payment_provider
- **OrderRefund**: id, order_id, state, amount, payment_provider
- **OrderFee**: id, order_id, fee_type, value, tax_rate
- **CartPosition**: id, cart_id, event_id, item_id, expires
- **WaitingListEntry**: id, event_id, email, product_id
- States Order: pending -> paid | expired | canceled
- States OrderPosition: active -> canceled
- States OrderPayment: created -> pending -> confirmed | failed | canceled | refunded
- States OrderRefund: created -> transit -> done | failed | canceled | external
- States WaitingListEntry: waiting -> resolved | expired
- `ORD-R01` An order status is pending, paid, expired or canceled; canceled and expired are terminal for the customer.
- `ORD-R02` An order expires at a deadline computed from payment terms and event settings; unpaid pending orders past expiry are marked expired and their quota released.
- `ORD-R03` A pending order is treated as paid for check-in and downloads when valid_if_pending is set.
- `ORD-R04` An order flagged require_approval can only be approved or denied by the organizer; denying cancels the order.
- `ORD-R05` Order payments move through created, pending, confirmed, failed, canceled and refunded; only confirmed payments count toward the order total.
- `ORD-R06` Confirming a payment flips the order to paid when payments minus refunds cover the total.
- `ORD-R07` Refunds move through created, transit, done, failed, canceled or external states; a done refund reduces the order pending sum and can leave the order underpaid.
- `ORD-R08` A buyer may self-cancel only when enabled by event settings, the order is pending or paid, positions exist and deadline rules allow it.
- `ORD-R09` Cart positions reserve products for a limited time; expired cart positions release quota.
- `ORD-R10` Waiting list entries let attendees join sold-out products; when quota frees, entries are resolved in order.
- `ORD-R11` Order codes and position secrets are random and order-level access requires both code and secret.

**Stories:**
- `ORD-UC01` [P1] Attendee buys tickets through cart and checkout (ORD-R01, ORD-R02, ORD-R05, ORD-R06, ORD-R09)
  - Given available quota, when the attendee completes checkout, then a pending order with an expiry is created and quota is reserved
  - Given the payment provider confirms, when the payment is recorded, then the order becomes paid
- `ORD-UC02` [P1] Unpaid order expires automatically (ORD-R02, ORD-R09)
  - Given a pending order past its expiry, when the periodic job runs, then it is marked expired and quota released
- `ORD-UC03` [P1] Attendee joins waiting list for a sold-out product (ORD-R10)
  - Given a sold-out product, when the attendee joins the waiting list, then an entry is stored and they are notified when a seat frees
- `ORD-UC04` [P2] Organizer refunds a paid order (ORD-R06, ORD-R07)
  - Given a paid order, when the organizer issues a refund, then a refund record moves to done and the order pending sum decreases
- `ORD-UC05` [P2] Organizer approves an order requiring approval (ORD-R04)
  - Given a pending order flagged require_approval, when the organizer approves, then the order proceeds; denying cancels it

## tickets (TKT) - Products, quotas, order positions, vouchers and door check-in lists with entry/exit semantics.
- **Product**: id, event_id, name, product_type, position, price, admission, available_from, available_until
- **Quota**: id, event_id, name, size, closed, products
- **OrderPosition**: id, order_id, item_id, variation_id, price, secret, canceled, attendee_name, attendee_email
- **Voucher**: id, event_id, code, max_usages, redeemed, valid_until, block_quota, allow_ignore_quota, price_mode, value
- **CheckinList**: id, event_id, name, all_products, limit_products, include_pending, allow_entry_after_exit, allow_multiple_entries, limit_one_checkin_per_day, limit_one_checkin_per_gate
- **Checkin**: id, position_id, checkin_list_id, datetime, nonce, type
- States OrderPosition: active -> canceled
- `TKT-R01` A product belongs to one event, has a type (admission, donation, merchandise), a price and an optional availability window; admission products generate check-in positions.
- `TKT-R02` Quotas bound a set of products to a maximum size; when a quota is closed or sold out its products stop selling.
- `TKT-R03` A voucher has a code, max_usages, redeemed counter and optional validity; redeemed can never exceed max_usages.
- `TKT-R04` Voucher price modes are none, set, subtract or percent; block_quota vouchers reserve quota for their holder and allow_ignore_quota permits redemption on sold-out events.
- `TKT-R05` A voucher must target a product or quota (or neither for all products), cannot combine a quota with product limits, and cannot block quota for a variation product without a chosen variation.
- `TKT-R06` An order position stores attendee name and email plus a secret; check-in requires the position belonging to a paid (or pending-allowed) order.
- `TKT-R07` A check-in list defines which products it admits, whether pending orders may enter, whether re-entry after exit is allowed, whether multiple entries per ticket warn, and per-day or per-gate single-entry limits.
- `TKT-R08` A check-in record is either entry or exit with timestamp, nonce and list; exit scans enable re-entry policies and attendance duration reports.
- `TKT-R09` A position checked in on one list cannot be checked in again on the same list unless allow_multiple_entries or the per-day/per-gate limits permit it.

**Stories:**
- `TKT-UC01` [P1] Organizer configures products under a quota and sells tickets (TKT-R01, TKT-R02, TKT-R03)
  - Given a quota of 100 covering two products, when 100 positions are sold, then the quota closes and no more sales succeed
- `TKT-UC02` [P1] Attendee redeems a voucher at checkout (TKT-R03, TKT-R04, TKT-R05)
  - Given a valid percent voucher with usages left, when the attendee applies it, then the price is discounted and redeemed increments on order completion
  - Given a voucher already at max_usages, when applied, then it is rejected
- `TKT-UC03` [P1] Door staff scans tickets on a check-in list (TKT-R06, TKT-R07, TKT-R08, TKT-R09)
  - Given a paid order position and an admission list, when staff scans the ticket, then an entry check-in is recorded
  - Given the same ticket scanned twice on a single-entry list, when scanned again, then a warning/rejection is returned
- `TKT-UC04` [P2] Attendee exits and re-enters the venue (TKT-R07, TKT-R08)
  - Given allow_entry_after_exit, when the attendee scans exit then entry again, then both records exist and re-entry succeeds

## Non-functional
- `NF01` All event-owned ORM queries are wrapped in a django-scopes event scope so tenant isolation is enforced at the query layer.
- `NF02` Order monetary totals are Decimal values in the event currency; each position records price, tax rate and voucher effects at purchase time.
- `NF03` Quota availability is recomputed under row locks during order placement so concurrent sales cannot oversell capacity.
- `NF04` Submission state changes are validated against an explicit next-state map and emit a state-change signal for every transition.
- `NF05` Check-in scans are stored per position with entry/exit type, nonce and list, enabling re-entry and per-day/per-gate limits.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream fossasia/eventyay at commit 39544b27872bc2520f462817dd409c46e60fddc3 on branch dev.
- `A02` The pretix-derived presale code under base/models and presale is treated as core behavior; plugin apps are excluded.
- `A03` Talk scheduling (agenda grid) is captured only through its dependency on accepted/confirmed submissions; timetable algorithms are out of scope.
- `A04` Multi-domain/white-label hosting behavior is out of scope.

## Constraints
- **team**: FOSSASIA community plus Eventyay core maintainers
- **deadline**: na: community open-source project without fixed deadlines
- **budget_monthly**: na: open-source event platform; self-hosted by organizers
- **infra_allowed**: ['single server or container running Django with PostgreSQL', 'Redis for cache, Celery broker and Channels layer', 'Celery workers for background jobs', 'Node toolchain for Vue 3 frontend builds', 'payment provider webhooks over HTTPS']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: Django 5 application with django-scopes tenant isolation
- **database**: PostgreSQL
- **cache_and_queue**: Redis as cache, Celery broker and Channels layer
- **realtime**: Django Channels over Redis
- **frontend**: Vue 3 single-page client
- `D01` Single Django codebase combining CFP and the pretix-derived ticket shop
  - because: NF01: django-scopes wraps every event-owned query so both modules share one tenant boundary
  - rejected: separate CFP and shop services
  - accepted_loss: one deployable for all event functionality
  - revisit_when: a module needs independent scaling or release cadence
- `D02` Redis-backed Celery workers for background jobs
  - because: constraints.infra_allowed lists Celery workers; mail, imports and scheduled checks must not run in the request path
  - rejected: synchronous in-request background work
  - accepted_loss: an extra broker dependency (Redis)
  - revisit_when: job volume outgrows a single worker pool
- `D03` Quota availability recomputed under row locks during order placement
  - because: NF03 prevents overselling under concurrent purchases
  - rejected: optimistic quota counters without locking
  - accepted_loss: order placement serializes on quota rows
  - revisit_when: lock contention becomes measurable at peak sales
- `D04` Django Channels for realtime updates
  - because: live order, check-in and CFP state needs push; Channels reuses the same Redis infrastructure
  - rejected: client polling only
  - accepted_loss: an additional realtime layer to operate
  - revisit_when: realtime features are dropped

## Data model
- **Submission**: id: uuid, event_id: uuid FK Event, title: string, abstract: text, state: enum, pending_state: enum, submission_type: enum, content_locale: string, user_locale: string
  - event_id -> Event (many-to-one)
  - submission_id -> Review (one-to-many)
  - submission_id -> SpeakerInvitation (one-to-many)
  - submission_id -> SpeakerVoucher (one-to-many)
- **Review**: id: uuid, submission_id: uuid FK Submission, phase_id: uuid FK ReviewPhase, user_id: uuid, score: float, text: text, internal: bool
  - submission_id -> Submission (many-to-one)
  - phase_id -> ReviewPhase (many-to-one)
- **ReviewPhase**: id: uuid, event_id: uuid FK Event, name: string, start: datetime, end: datetime, active: bool, can_change_submission_state: bool
  - event_id -> Event (many-to-one)
  - phase_id -> Review (one-to-many)
- **SpeakerInvitation**: id: uuid, event_id: uuid FK Event, email: string, submission_id: uuid FK Submission
  - event_id -> Event (many-to-one)
  - submission_id -> Submission (many-to-one)
- **SpeakerVoucher**: id: uuid, event_id: uuid FK Event, submission_id: uuid FK Submission, product_id: uuid FK Product, voucher_id: uuid FK Voucher
  - event_id -> Event (many-to-one)
  - submission_id -> Submission (many-to-one)
  - product_id -> Product (many-to-one)
  - voucher_id -> Voucher (many-to-one)
- **Event**: id: uuid, name: string, slug: string unique, date_from: datetime, date_to: datetime, timezone: string, locale: string, is_public: bool, test_mode: bool, organizer_id: uuid FK Organizer
  - organizer_id -> Organizer (many-to-one)
  - event permissions -> Team (one-to-many)
  - event_id -> Submission (one-to-many)
  - event_id -> ReviewPhase (one-to-many)
  - event_id -> Order (one-to-many)
  - event_id -> Product (one-to-many)
  - event_id -> Quota (one-to-many)
  - event_id -> Voucher (one-to-many)
  - event_id -> CheckinList (one-to-many)
- **Organizer**: id: uuid, name: string, slug: string unique, email: string
  - organizer_id -> Event (one-to-many)
  - organizer_id -> Team (one-to-many)
- **Team**: id: uuid, organizer_id: uuid FK Organizer, name: string, all_events: bool, can_change_teams: bool, can_change_event_settings: bool, can_change_cfp_settings: bool, can_change_schedules: bool, can_change_tickets: bool, can_change_vouchers: bool, can_change_checkin_lists: bool, can_change_releases: bool, can_change_notifications: bool
  - organizer_id -> Organizer (many-to-one)
  - team_id -> TeamInvite (one-to-many)
- **TeamInvite**: id: uuid, team_id: uuid FK Team, email: string, state: enum
  - team_id -> Team (many-to-one)
- **Order**: id: uuid, code: string, event_id: uuid FK Event, status: enum, email: string, customer_id: uuid, secret: string, datetime: datetime, expires: datetime, total: decimal, testmode: bool, require_approval: bool, valid_if_pending: bool, cancellation_date: datetime
  - event_id -> Event (many-to-one)
  - order_id -> OrderPosition (one-to-many)
  - order_id -> OrderPayment (one-to-many)
  - order_id -> OrderRefund (one-to-many)
  - order_id -> OrderFee (one-to-many)
- **OrderPosition**: id: uuid, order_id: uuid FK Order, item_id: uuid FK Product, variation_id: uuid, price: decimal, secret: string, canceled: bool, blocked: bool, voucher_id: uuid FK Voucher, attendee_name: string, attendee_email: string
  - order_id -> Order (many-to-one)
  - item_id -> Product (many-to-one)
  - voucher_id -> Voucher (many-to-one)
  - position_id -> Checkin (one-to-many)
- **OrderPayment**: id: uuid, order_id: uuid FK Order, state: enum, amount: decimal, payment_provider: string
  - order_id -> Order (many-to-one)
- **OrderRefund**: id: uuid, order_id: uuid FK Order, state: enum, amount: decimal, payment_provider: string
  - order_id -> Order (many-to-one)
- **OrderFee**: id: uuid, order_id: uuid FK Order, fee_type: enum, value: decimal, tax_rate: decimal
  - order_id -> Order (many-to-one)
- **CartPosition**: id: uuid, cart_id: string, event_id: uuid FK Event, item_id: uuid FK Product, expires: datetime
  - event_id -> Event (many-to-one)
  - item_id -> Product (many-to-one)
- **WaitingListEntry**: id: uuid, event_id: uuid FK Event, email: string, product_id: uuid FK Product
  - event_id -> Event (many-to-one)
  - product_id -> Product (many-to-one)
- **Product**: id: uuid, event_id: uuid FK Event, name: string, product_type: enum, position: int, price: decimal, admission: bool, available_from: datetime, available_until: datetime
  - event_id -> Event (many-to-one)
  - item_id -> OrderPosition (one-to-many)
  - products -> Quota (many-to-many)
- **Quota**: id: uuid, event_id: uuid FK Event, name: string, size: int, closed: bool, products: json
  - event_id -> Event (many-to-one)
  - products -> Product (many-to-many)
- **Voucher**: id: uuid, event_id: uuid FK Event, code: string, max_usages: int, redeemed: int, valid_until: datetime, block_quota: bool, allow_ignore_quota: bool, price_mode: enum, value: decimal
  - event_id -> Event (many-to-one)
  - voucher_id -> OrderPosition (one-to-many)
  - voucher_id -> SpeakerVoucher (one-to-many)
- **CheckinList**: id: uuid, event_id: uuid FK Event, name: string, all_products: bool, limit_products: json, include_pending: bool, allow_entry_after_exit: bool, allow_multiple_entries: bool, limit_one_checkin_per_day: bool, limit_one_checkin_per_gate: bool
  - event_id -> Event (many-to-one)
  - checkin_list_id -> Checkin (one-to-many)
- **Checkin**: id: uuid, position_id: uuid FK OrderPosition, checkin_list_id: uuid FK CheckinList, datetime: datetime, nonce: string, type: enum
  - position_id -> OrderPosition (many-to-one)
  - checkin_list_id -> CheckinList (many-to-one)

## Contracts
- Contract `event_management_api` [http] events -> cfp -> shop -> tickets (EVT-R01, EVT-R02, EVT-R03, EVT-R04, EVT-R05)
  - idempotency: team permissions gate every event mutation; repeated settings writes converge to the same state
- Contract `cfp_submission_api` [http] cfp -> Eventyay web client -> Speaker portal (CFP-R01, CFP-R02, CFP-R03, CFP-R04, CFP-R05)
  - idempotency: submission state changes validate against the next-state map (NF04) and are rejected when invalid
- Contract `order_placement_event` [event] shop -> tickets (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05, TKT-R01, TKT-R02)
  - idempotency: positions reserve quota under row locks (NF03); a failed order releases its reservations
  - on_failure: order placement rolls back atomically; no partial quota consumption remains
- Contract `payment_webhook` [http] Payment provider -> shop (ORD-R06, ORD-R07, ORD-R08)
  - idempotency: webhook delivery is deduplicated by provider event id; order payment state converges
- Contract `checkin_scan_api` [http] tickets -> Door scanner terminal (TKT-R03, TKT-R04, TKT-R05, TKT-R06)
  - idempotency: each scan stores entry/exit with nonce (NF05); replays of the same nonce do not double-count
- Contract `review_notification_job` [job] cfp -> Email server (CFP-R06, CFP-R07, CFP-R08)
  - idempotency: phase transitions notify each reviewer once per phase
  - on_failure: failed mail leaves the phase transition committed; notification retries next run
- Contract `order_status_job` [job] shop -> Email server (ORD-R09, ORD-R10, ORD-R11)
  - idempotency: pending orders expire by their expires timestamp; each expiry notice sends once
  - on_failure: expired pending orders are re-evaluated on the next run

---
Gate status: OK
