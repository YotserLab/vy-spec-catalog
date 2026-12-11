# Spec (generated; do not edit)

**Conference and event management platform where organizers publish categorized events, collect registrations with payments, and build a timetable of contributions.**  (size M)

**Users:** admin: Instance administrator who manages categories, users and global settings; category_manager: User managing a category subtree who can create and organize events; event_manager: Event role member (e.g. manager, submitter) who edits an event and its content; registrant: Person who fills a registration form, pays and receives a ticket/check-in code; speaker: Author submitting contributions and managing their own submission data; reviewer: Event role member who reviews and accepts/rejects contributions

**Scope:** event lifecycle: types, dates, timezone, location, visibility depth, protection mode, soft delete/restore and event series; category tree with protection inheritance, event creation modes and event move requests; registration forms with typed items, personal-data fields, limits, moderation, modification and withdrawal rules, participant publishing and check-in; payment transactions with a provider-agnostic state machine linked to registrations; schedule building: contribution types, contributions, session blocks, timetable entries and breaks; authorization model: protection modes, ACL principals, event roles and category roles

**Out of scope:** user account lifecycle, authentication backends and OAuth client flows; payment provider implementations (Stripe, PayPal, bank transfer) and their webhooks; email templates, iCal export details, badge printing and frontend screens; plugins, custom fields engine internals and third-party integrations beyond payment providers; abstract/paper review workflow details beyond contribution acceptance state

## events (EVN) - Event entity lifecycle - types, schedule window, location, visibility depth, protection mode, soft delete/restore and recurring event series.
- **Event**: id, type, title, description, start_dt, end_dt, timezone, location, category_id, series_id, visibility, protection_mode, is_deleted
- **EventSeries**: id, title, organizer
- `EVN-R01` An event has a type of lecture, meeting or conference and must satisfy end_dt >= start_dt.
- `EVN-R02` Every event belongs to a category; only events with inheriting protection mode may lack a category.
- `EVN-R03` An event stores its own timezone and a visibility depth controlling how deep it appears in category overviews; visibility NULL means default listing behavior.
- `EVN-R04` Event protection_mode is public, inheriting or protected; the effective mode resolves through the category chain when inheriting.
- `EVN-R05` Deleting an event is a soft delete that sets is_deleted; restore clears the flag and dependent queries filter on NOT is_deleted.
- `EVN-R06` Events sharing a series_id form a recurring series whose occurrences share metadata managed at series level.
- `EVN-R07` Event settings (display options, registration links) are stored per event and merged with category defaults according to the inheritable config mode.
- `EVN-R08` Cloning an event copies its configuration, registration forms and schedule structure into a new event with fresh ids and cleared dates.
- `EVN-R09` A public event ignores ancestor protection entirely; inheriting consults the effective category mode before falling back to the event's own mode.
- `EVN-R10` Event addresses and locations are structured entities linkable to multiple events with optional inheritance from the category.

**Stories:**
- `EVN-UC01` [P1] Organizer creates and publishes a conference event (EVN-R01, EVN-R02, EVN-R04)
  - Given a category manager, when they create a conference event with valid dates inside a category, then the event is stored with inheriting protection
  - Given an event in a protected category set to public mode, when it is viewed anonymously, then it is visible regardless of the category protection
- `EVN-UC02` [P1] Organizer deletes and restores an event (EVN-R05, EVN-R06)
  - Given an existing event, when a manager deletes it, then is_deleted is set and it disappears from listings
  - Given a deleted event, when it is restored, then it reappears and its registrations remain
- `EVN-UC03` [P2] Organizer clones an event for the next edition (EVN-R08, EVN-R06)
  - Given a configured event, when it is cloned, then a new event copies forms and schedule with empty dates for the organizer to fill

## categories (CAT) - Category tree organizing events - parent hierarchy, protection inheritance, event creation modes, inheritable settings and event move requests.
- **Category**: id, parent_id, title, description, protection_mode, is_deleted, event_creation_mode
- **EventMoveRequest**: id, event_id, category_id, state
- States EventMoveRequest: pending -> approved | rejected
- `CAT-R01` Categories form a tree under a protected root; the root category cannot be deleted and cannot use inheriting protection.
- `CAT-R02` A category's effective protection resolves through ancestors: inheriting delegates to the parent, public ignores ancestors and protected applies to the subtree.
- `CAT-R03` A category controls how events are created in it via event_creation_mode (e.g. anyone, managers only, category managers only).
- `CAT-R04` Category settings cascade to child categories and events according to an inheritable config mode deciding whether children may override.
- `CAT-R05` Deleting a category is a soft delete; children categories and events are handled per the category's delete policy rather than cascade-deleted silently.
- `CAT-R06` Moving an event between categories requires a move request approved by a manager of the target category when protection or permissions demand it.
- `CAT-R07` Category roles grant management rights over the whole subtree; a category manager can create events only where event_creation_mode allows.
- `CAT-R08` Category overviews list events filtered by each event's visibility depth so deep events do not leak into parent summaries.
- `CAT-R09` Category plugins may attach extra functionality (e.g. CFP, payments) enabled per category settings.

**Stories:**
- `CAT-UC01` [P1] Admin builds a category tree for conferences (CAT-R01, CAT-R02, CAT-R07)
  - Given an admin, when they create a protected category under the root, then its subtree requires explicit rights to view
  - Given a category manager, when they create a subcategory, then they manage it and its descendants
- `CAT-UC02` [P1] Event is moved to another category (CAT-R06, CAT-R02)
  - Given an event in category A, when a manager requests a move to protected category B, then a pending move request is created
  - Given the target category manager approves, when the request is accepted, then the event's category_id changes and effective protection is recomputed
- `CAT-UC03` [P2] Category settings propagate to events (CAT-R04, CAT-R08)
  - Given a category setting locked by inheritable config, when an event tries to override it, then the category value wins

## registrations (REG) - Registration forms and registrations - typed form items, personal data, limits, moderation, state machine, modification/withdrawal, publishing and check-in.
- **RegistrationForm**: id, event_id, title, is_participation, start_dt, end_dt, modification_mode, modification_end_dt, registration_limit, require_login, require_user, require_captcha, moderation_enabled, publish_registrations_public, publish_registrations_participants, publish_registration_count, publish_checkin_enabled, private, uuid, base_price, currency, tickets_enabled, retention_period, is_purged, is_deleted
- **RegistrationFormItem**: id, form_id, type, personal_data_type, title, is_enabled, is_required, position, price, places_limit
- **Registration**: id, uuid, friendly_id, event_id, registration_form_id, user_id, transaction_id, state, email, first_name, last_name, checked_in, checked_in_dt, visibility, is_deleted
- **RegistrationData**: id, registration_id, field_id, item_id, data, price
- States Registration: pending -> complete | unpaid -> pending | complete -> rejected | withdrawn | deleted
- `REG-R01` A registration form belongs to one event; at most one participation form exists per event via a unique partial index on event_id.
- `REG-R02` Form items are sections, fields, text blocks or personal-data fields; personal-data fields map to fixed types (name, email, affiliation, address, phone, country, picture) and are disabled by default.
- `REG-R03` Billable items carry a price and optional places_limit; the form's base_price plus item prices and the transaction determine the registration cost.
- `REG-R04` A registration is unique per user and per email per form among non-deleted rows whose state is not rejected or withdrawn.
- `REG-R05` Registration states are pending, complete, rejected, withdrawn and unpaid; the state is recomputed from moderation, payment and approval flags by sync_state.
- `REG-R06` With moderation enabled, new registrations start as pending until a manager approves, rejects or leaves them; unpaid registrations await payment completion.
- `REG-R07` Modification is governed by modification_mode - always, until deadline, until payment, until approved or never - and optionally resets approval on modification.
- `REG-R08` A registrant can withdraw only within the allowed modification window unless withdraw_outside_modification is enabled.
- `REG-R09` Registrations may require login, an existing user account or a captcha; private forms are hidden from public listings.
- `REG-R10` Registration limit caps the number of accepted registrations; billable items cap places per item.
- `REG-R11` Participant lists are published according to publish_registrations mode - hidden, only consenting participants, or all - filtered by each registration's visibility setting.
- `REG-R12` Check-in is a boolean flag with a timestamp set on first check-in; check-in can be published or restricted to managers.
- `REG-R13` Registration personal data can carry a retention period after which records are purged.
- `REG-R14` Registration emails are stored lowercase and the friendly_id is a per-event sequence unique among non-deleted registrations.
- `REG-R15` Registration data values are stored per form item with price snapshots so later form edits do not change existing registrations.

**Stories:**
- `REG-UC01` [P1] Attendee completes a registration form and pays (REG-R03, REG-R05, REG-R06)
  - Given an open registration form, when an attendee submits valid data, then a registration is created and its state is computed from moderation and payment
  - Given a paid registration on a moderated form, when payment succeeds, then the state becomes complete only after approval
- `REG-UC02` [P1] Attendee modifies or withdraws a registration (REG-R07, REG-R08)
  - Given a registration within its modification window, when the attendee edits it, then the changes are saved and approval may reset
  - Given a modification mode of never, when the attendee tries to edit, then the change is rejected
- `REG-UC03` [P2] Manager reviews pending registrations (REG-R06, REG-R11, REG-R12)
  - Given pending registrations, when a manager approves one, then its state becomes complete and it appears in the participant list per publish mode
  - Given check-in enabled, when staff mark a registration, then checked_in and its timestamp are set

## payments (PAY) - Payment transactions for registrations - provider-agnostic state machine, manual and provider actions, registration linkage and currency handling.
- **PaymentTransaction**: id, registration_id, provider, status, amount, currency, data, pending_since, completed_at
- States PaymentTransaction: initial -> successful | pending -> successful | rejected | cancelled -> cancelled
- `PAY-R01` A transaction belongs to a registration and a payment provider plugin; providers are configured per event or globally.
- `PAY-R02` Transaction statuses are successful, cancelled, failed, pending and rejected; actions are complete, cancel, pending and reject.
- `PAY-R03` From an initial state (no transaction or cancelled/failed/rejected), a provider complete action yields successful and a pending action yields pending.
- `PAY-R04` A successful transaction can only be cancelled manually; a second complete action on a successful transaction is rejected as a double payment.
- `PAY-R05` A pending transaction can be completed to successful, cancelled to cancelled or rejected to rejected by provider or manual actions.
- `PAY-R06` Manual actions are restricted: manual complete is only allowed from initial states and manual cancel/pending rules differ from provider-driven transitions.
- `PAY-R07` A registration counts as paid when its linked transaction is successful or pending; its state syncs accordingly (complete vs unpaid).
- `PAY-R08` Transaction amounts use the registration form's currency; price snapshots on registration data are not recomputed when prices change later.
- `PAY-R09` Provider plugins register payment methods per event; an event without applicable payment methods cannot be paid online.
- `PAY-R10` Transaction data stores provider-specific payload (tokens, references) without exposing card details; refunds are handled as manual or provider-specific operations.

**Stories:**
- `PAY-UC01` [P1] Attendee pays a registration online (PAY-R03, PAY-R07)
  - Given a registration with a price, when the provider confirms payment, then the transaction becomes successful and the registration state syncs to complete or pending approval
  - Given a failed payment attempt, when the provider reports failure, then the transaction becomes failed and the registration stays unpaid
- `PAY-UC02` [P1] Manager completes a payment manually (e.g. bank transfer) (PAY-R04, PAY-R06)
  - Given a registration awaiting offline payment, when a manager marks it complete manually, then the transaction becomes successful
  - Given an already successful transaction, when another complete action arrives, then it is rejected as a double payment
- `PAY-UC03` [P2] Pending payment is approved or rejected by provider (PAY-R05)
  - Given a pending transaction, when the provider rejects it, then the transaction becomes rejected and the registration returns to unpaid

## schedule (SCH) - Event schedule building - contribution types with custom fields, contributions, session blocks, timetable entries and breaks.
- **ContributionType**: id, event_id, name, description, is_private
- **Contribution**: id, event_id, contribution_type_id, title, description, track_id, session_id, session_block_id, abstract_id, is_deleted
- **SessionBlock**: id, event_id, session_id, title, description, location
- **TimetableEntry**: id, event_id, type, start_dt, duration, parent_id, session_block_id, contribution_id, break_id
- **Break**: id, event_id, title, description, color
- `SCH-R01` Each event defines contribution types with name, description and privacy flag; types carry custom form fields for submission.
- `SCH-R02` A contribution belongs to an event, has a type, title and description, and may link to a track, session, session block and abstract.
- `SCH-R03` Contribution persons are separate link entities so one contribution can have multiple authors with ordering and corresponding-author flags.
- `SCH-R04` Sub-contributions extend a parent contribution (e.g. poster plus talk) and inherit event scope.
- `SCH-R05` Session blocks group contributions into schedulable units with location; sessions organize blocks into tracks-like groupings.
- `SCH-R06` Timetable entries are typed - session block, contribution or break - with exactly one matching foreign key set per type enforced by check constraints.
- `SCH-R07` Timetable entries have a start time and duration; child entries may be nested under a parent entry but session-block-typed entries cannot have a parent.
- `SCH-R08` Breaks are standalone timetable items with title, description, color and location used for intermissions.
- `SCH-R09` Schedule conflicts and overlaps are the organizer's responsibility; the model stores absolute start times and durations without enforcing non-overlap.
- `SCH-R10` Deleting a contribution or block is a soft delete that removes it from timetable listings while preserving history.
- `SCH-R11` Speaker submission protection can be set separately from event management so external submitters create contributions without full event rights.
- `SCH-R12` Contribution acceptance is tracked via paper revisions reaching an accepted state; rejected revisions do not publish the contribution as accepted.

**Stories:**
- `SCH-UC01` [P1] Speaker submits a contribution for review (SCH-R01, SCH-R02, SCH-R03, SCH-R12)
  - Given an event accepting submissions, when a speaker submits a contribution with type and authors, then it is stored pending review
  - Given a reviewer accepts the paper revision, when the contribution is viewed, then it shows as accepted
- `SCH-UC02` [P1] Organizer builds the timetable (SCH-R05, SCH-R06, SCH-R07)
  - Given contributions and session blocks, when the manager creates timetable entries, then each entry references exactly one of block, contribution or break
  - Given a break entry, when it is placed between sessions, then attendees see it in the schedule
- `SCH-UC03` [P2] Organizer reschedules a contribution (SCH-R07, SCH-R09)
  - Given a scheduled contribution, when its timetable entry start time changes, then the new slot is stored without overlap enforcement

## access (ACC) - Authorization model - protection modes with category inheritance, ACL principals (users, groups, event roles, category roles) and management rights per object.
- **Principal**: type, id, name
- **EventRole**: id, event_id, code, name, color
- **CategoryRole**: id, category_id, code, name
- `ACC-R01` Every protectable object has a protection_mode of public, inheriting or protected; inheriting resolves the effective mode from the protection parent.
- `ACC-R02` Events inherit protection from their category chain; categories inherit from their parent category up to the protected root.
- `ACC-R03` A public object ignores ancestor protection entirely; a protected object requires an explicit ACL grant regardless of ancestors.
- `ACC-R04` ACL entries bind a principal - user, group, event role or category role - to an object with rights such as read, modify, submit or manage.
- `ACC-R05` Event roles are custom per event with unique uppercase codes and member lists; members gain the role's ACL rights on that event.
- `ACC-R06` Category roles apply to a category subtree and are checked when managing categories and events within.
- `ACC-R07` can_manage evaluates ACL grants and role membership; admins bypass all checks.
- `ACC-R08` Some objects have their own ACLs even when inheriting protection (inheriting_have_acl); most child objects rely on the parent check.
- `ACC-R09` Speaker submission rights are a separate check so submitters can create contributions without event management rights.
- `ACC-R10` Event settings have their own ACL principals so sensitive settings can be restricted independently of the event itself.
- `ACC-R11` Deleting an event or category requires manage rights on that object; restore follows the same authorization.
- `ACC-R12` API access uses per-user API keys or OAuth tokens carrying the same effective user identity for authorization.

**Stories:**
- `ACC-UC01` [P1] Anonymous visitor views a public event but not a protected one (ACC-R01, ACC-R02, ACC-R03)
  - Given a public event, when an anonymous user opens it, then it is visible
  - Given a protected event without an ACL grant, when an anonymous user opens it, then access is denied
- `ACC-UC02` [P1] Event manager edits event content via role (ACC-R04, ACC-R05, ACC-R07)
  - Given a user assigned the manager event role, when they edit the event, then can_manage returns true
  - Given a user with no role or ACL, when they try to edit, then access is denied
- `ACC-UC03` [P2] Speaker submits without management rights (ACC-R09)
  - Given speaker submission enabled, when a submitter creates a contribution, then it is allowed while event settings remain read-only

## Non-functional
- `NF01` All business data lives in a single relational database accessed through SQLAlchemy models; uniqueness is enforced by partial indexes filtered on is_deleted.
- `NF02` Registrations store their own price snapshot and currency at creation time.
- `NF03` Registration email is stored lowercased and enforced by a database check constraint.
- `NF04` Event and category protection resolves through a recursive inheritance chain down to the root category.
- `NF05` Timestamps are stored in UTC; events carry an explicit IANA timezone for display.
- `NF06` Deletion is soft (is_deleted flag) with dedicated restore paths; dependent queries filter on NOT is_deleted.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream indico/indico at commit 1b6f8ced241389acf1bb5f0f74af890e253bc967 on branch master.
- `A02` Only core module behavior is extracted; plugin-provided fields, wallets and payment methods are described at the abstraction level.
- `A03` The spec covers the conference/event features listed in scope; ancillary modules (news, surveys, VC, designer) are excluded.

## Constraints
- **team**: na: catalog spec; upstream is a community-maintained conference management platform
- **deadline**: na: catalog spec extracted from upstream, not a delivery project
- **budget_monthly**: na: open-source; only self-hosted infrastructure costs apply
- **infra_allowed**: ['single-host deployment with PostgreSQL', 'optional Redis cache and Celery workers for background tasks', 'pluggable HTTP payment providers configured per event']
- **infra_forbidden**: ['multi-tenant SaaS partitioning (one Indico instance serves one organization)']

## Technical plan
- **backend**: Python 3 Flask monolith with SQLAlchemy ORM and Alembic migrations; modules under indico/modules
- **database**: PostgreSQL single database; uniqueness enforced by partial indexes filtered on is_deleted
- **async**: Celery workers for background tasks; optional Redis-backed cache
- **frontend**: server-rendered Jinja templates with jQuery/legacy JS modules
- **payments**: pluggable provider plugins invoked over HTTP per event
- `D01` Keep Indico as one Flask monolith organized in modules
  - because: events, categories, registrations, payments and schedule share one ACL and protection model; splitting would duplicate it
  - rejected: per-domain services or a microservice split
  - accepted_loss: scaling is vertical and every module shares one release cycle
  - revisit_when: constraints require independent scaling of registration traffic
- `D02` Soft-delete rows with is_deleted and enforce uniqueness through partial indexes
  - because: NF01 requires historical registrations and events to remain while new duplicates are blocked
  - rejected: hard deletes plus audit-only history
  - accepted_loss: every unique constraint must remember the is_deleted filter
  - revisit_when: storage growth from soft-deleted rows becomes a problem
- `D03` Resolve protection through an inheritance chain (public, inheriting, protected) on categories and events
  - because: EVN-R04/CAT-R02 need one predictable rule for visibility without copying settings per object
  - rejected: per-object permission flags duplicated down the tree
  - accepted_loss: effective protection requires walking ancestors
  - revisit_when: category trees grow deep enough to need materialized paths
- `D04` Abstract payment providers behind plugins exposing a common transaction state machine
  - because: PAY-R01 to PAY-R10 keep provider specifics out of registration logic
  - rejected: hardcoded support for a single payment provider
  - accepted_loss: each provider needs a plugin implementing the full state machine
  - revisit_when: providers converge on a common API (e.g. all PSP-agnostic protocols)

## Data model
- **Principal**: type, id, name
- **EventRole**: id, event_id, code, name, color
  - event_id -> Event (many-to-one)
- **CategoryRole**: id, category_id, code, name
  - category_id -> Category (many-to-one)
- **Category**: id, parent_id, title, description, protection_mode, is_deleted, event_creation_mode
  - parent_id -> Category (many-to-one)
- **EventMoveRequest**: id, event_id, category_id, state
  - event_id -> Event (many-to-one)
  - category_id -> Category (many-to-one)
- **Event**: id, type, title, description, start_dt, end_dt, timezone, location, category_id, series_id, visibility, protection_mode, is_deleted
  - category_id -> Category (many-to-one)
  - series_id -> EventSeries (many-to-one)
  - series_id -> Event (one-to-many)
- **EventSeries**: id, title, organizer
  - series_id -> Event (one-to-many)
- **PaymentTransaction**: id, registration_id, provider, status, amount, currency, data, pending_since, completed_at
  - registration_id -> Registration (many-to-one)
- **RegistrationForm**: id, event_id, title, is_participation, start_dt, end_dt, modification_mode, modification_end_dt, registration_limit, require_login, require_user, require_captcha, moderation_enabled, publish_registrations_public, publish_registrations_participants, publish_registration_count, publish_checkin_enabled, private, uuid, base_price, currency, tickets_enabled, retention_period, is_purged, is_deleted
  - event_id -> Event (many-to-one)
  - form_id -> RegistrationFormItem (one-to-many)
- **RegistrationFormItem**: id, form_id, type, personal_data_type, title, is_enabled, is_required, position, price, places_limit
  - form_id -> RegistrationForm (many-to-one)
  - item_id -> RegistrationData (one-to-many)
- **Registration**: id, uuid, friendly_id, event_id, registration_form_id, user_id, transaction_id, state, email, first_name, last_name, checked_in, checked_in_dt, visibility, is_deleted
  - event_id -> Event (many-to-one)
  - registration_form_id -> RegistrationForm (many-to-one)
  - transaction_id -> PaymentTransaction (many-to-one)
  - registration_id -> RegistrationData (one-to-many)
- **RegistrationData**: id, registration_id, field_id, item_id, data, price
  - registration_id -> Registration (many-to-one)
  - item_id -> RegistrationFormItem (many-to-one)
- **ContributionType**: id, event_id, name, description, is_private
  - event_id -> Event (many-to-one)
  - contribution_type_id -> Contribution (one-to-many)
- **Contribution**: id, event_id, contribution_type_id, title, description, track_id, session_id, session_block_id, abstract_id, is_deleted
  - event_id -> Event (many-to-one)
  - contribution_type_id -> ContributionType (many-to-one)
  - session_block_id -> SessionBlock (many-to-one)
- **SessionBlock**: id, event_id, session_id, title, description, location
  - event_id -> Event (many-to-one)
  - session_block_id -> TimetableEntry (one-to-many)
- **TimetableEntry**: id, event_id, type, start_dt, duration, parent_id, session_block_id, contribution_id, break_id
  - event_id -> Event (many-to-one)
  - session_block_id -> SessionBlock (many-to-one)
  - contribution_id -> Contribution (many-to-one)
  - break_id -> Break (many-to-one)
  - parent_id -> TimetableEntry (many-to-one)
- **Break**: id, event_id, title, description, color
  - event_id -> Event (many-to-one)

## Contracts
- Contract `registration_checkout` [screen] registrations -> registrants (REG-R04, REG-R05, REG-R10)
  - idempotency: unique (user,email) per form plus places_limit make duplicate submits safe (REG-R04, REG-R10)
- Contract `payment_provider_calls` [http] payments -> payment_providers (PAY-R01, PAY-R03, PAY-R09, PAY-R10)
  - idempotency: provider complete/cancel actions are state-guarded so replays cannot double-charge (PAY-R03, PAY-R04)
- Contract `background_tasks` [job] registrations -> registrations (REG-R05, REG-R12)
  - idempotency: tasks carry registration ids; resending a notification is an acceptable duplicate
  - on_failure: Celery retries failed tasks; permanent failures are logged
- Contract `api_access` [http] access -> api_clients (ACC-R12)
  - idempotency: per-user API keys and OAuth tokens resolve to the same effective user

---
Gate status: OK
