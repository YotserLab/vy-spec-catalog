# Spec (generated; do not edit)

**Personal CRM where a user organizes people into vaults, tracks interactions through reminders and life events, and manages family and social ties through groups and typed relationships.**  (size M)

**Users:** account_owner: Person who owns the account and all vaults containing their contacts, groups and life events; vault_member: Person granted access to a specific vault and its contents

**Scope:** vault containers with colour, slug, visibility toggles and soft delete; contacts with multiple name representations, flags, avatar and keep-in-touch rhythm; reminder rules with cadences, occurrences, answers and cancellation reasons; life events with categories, types, fuzzy dates and participants; groups with dated membership and typed relationships between contacts

**Out of scope:** user authentication, OAuth, passkeys and session handling; subscription billing, Stripe orders and marketplace; file storage internals, avatars binary handling and document vault possessions detail; admin panel, instance settings and support tooling; notifications delivery channels (email/push) beyond reminder generation; import/export mechanics and account migration

## vaults (VAU) - Vault containers that scope contacts, groups, reminders and life events with visibility toggles and trash cascade.
- **Vault**: id, uuid, slug, account_id, name, description, colour, position, is_default, contact_count, shows_people, shows_things, shows_knowledge, last_visited_at, deleted_at
- **Contact**: id, vault_id, account_id, deleted_with_vault
- **Group**: id, vault_id, deleted_with_vault
- **Reminder**: id, vault_id, remindable_type, remindable_id
- **LifeEvent**: id, vault_id, deleted_at
- States Vault: active -> trashed -> restored | purged
- `VAU-R01` A vault belongs to an account and is identified publicly by a slug rather than its numeric id.
- `VAU-R02` Vault name is required and the slug is derived from the name, falling back to a default slug when empty.
- `VAU-R03` Vault colour is one of the defined palette values (blue, green, amber, rust, violet, teal, plum and others).
- `VAU-R04` A vault exposes three visibility toggles controlling whether it shows people, things or knowledge sections.
- `VAU-R05` Vaults have an ordering position and a flag marking the account's default vault.
- `VAU-R06` Contacts, groups, reminders and life events created inside a vault carry both account_id and vault_id.
- `VAU-R07` Vault-owned records carry a deleted_with_vault flag so trashing a vault cascades to its contents.
- `VAU-R08` A vault tracks contact_count and last_visited_at as denormalized summary fields.
- `VAU-R09` A slug already reserved by another vault cannot be reused within the account.
- `VAU-R10` Vault deletion is a soft delete; contents are marked deleted_with_vault rather than physically removed.

**Stories:**
- `VAU-UC01` [P1] User creates a vault for a circle of people (VAU-R01, VAU-R02, VAU-R04)
  - Given the vault form, when name is provided, then a slug is generated and the vault shows people, things and knowledge by default
  - Given an empty name, when saved, then the vault receives the default slug
- `VAU-UC02` [P1] User customizes vault appearance and ordering (VAU-R03, VAU-R05)
  - Given multiple vaults, when the user reorders them, then position values reflect the new order
  - Given a vault colour outside the palette, when saved, then validation rejects it
- `VAU-UC03` [P2] Trashing a vault hides all its contents (VAU-R06, VAU-R07, VAU-R10)
  - Given a vault with contacts and reminders, when the vault is trashed, then its records are flagged deleted_with_vault and hidden from normal views
  - Given a trashed vault, when restored, then its contents become reachable again
- `VAU-UC04` [P3] Vault slug collision is prevented (VAU-R09)
  - Given an existing vault slug, when another vault tries to claim it, then the reservation prevents the duplicate

## contacts (CON) - Contact records with multiple name representations, lifecycle flags, avatar, keep-in-touch rhythm and duplicate merging.
- **Contact**: id, uuid, slug, account_id, vault_id, structure_version_id, prefix, first_name, middle_name, last_name, suffix, maiden_name, nickname, formatted_name, display_name_representation_id, name_order, is_me, is_partial, is_archived, is_favourite, avatar_file_id, avatar_colour, sort_name, sort_key, search_key, match_key, last_life_event_at, last_interaction_at, life_event_count, last_consulted_at, deleted_at
- **ContactNameRepresentation**: id, contact_id, locale, script, kind, name, position
- **ContactRhythm**: id, contact_id, interval_count, interval_unit, frequency, started_on, snoozed_until
- **ContactDuplicateCandidate**: id, contact_id, candidate_contact_id
- **ContactMerge**: id, loser_id, winner_id
- States Contact: active -> archived -> active | deleted
- `CON-R01` A contact stores name parts (prefix, first, middle, last, suffix, maiden name, nickname) plus a formatted fallback name.
- `CON-R02` A contact can hold multiple ordered name representations per locale and script, and exactly one is marked as the display representation.
- `CON-R03` sort_name, sort_key, search_key and match_key are denormalized at save time and drive listing order, search and duplicate detection.
- `CON-R04` Contact flags is_me, is_partial, is_archived and is_favourite control identity, completeness, archival and pinning independently.
- `CON-R05` An archived contact remains stored and can be unarchived; is_partial marks records with incomplete name data.
- `CON-R06` Contacts have an optional avatar file plus a fallback avatar_colour when no file exists.
- `CON-R07` The keep-in-touch rhythm belongs to the contact and defines a repeating interval with unit and frequency for outreach reminders.
- `CON-R08` A rhythm can be snoozed until a date, after which normal scheduling resumes.
- `CON-R09` Duplicate detection produces candidate pairs that a user reviews before merging; merge keeps a winner record and absorbs the loser.
- `CON-R10` Contact slug is unique within its scope and reserved slugs cannot be taken by other contacts.
- `CON-R11` Contacts aggregate last_life_event_at, last_interaction_at, life_event_count and last_consulted_at as cached activity summaries.
- `CON-R12` Contact deletion is a soft delete; deleted contacts are excluded from normal listings.

**Stories:**
- `CON-UC01` [P1] User adds a contact with a full name (CON-R01, CON-R02, CON-R03)
  - Given a contact form with first and last name, when saved, then name parts persist and sort/search keys are generated
  - Given a contact with name representations in two scripts, when one is marked display, then listings use that representation
- `CON-UC02` [P1] User flags and archives contacts (CON-R04, CON-R05)
  - Given a contact, when the user marks it is_me, then it is treated as the account owner's own record
  - Given an archived contact, when the user unarchives it, then it returns to active listings
- `CON-UC03` [P1] User sets a keep-in-touch rhythm (CON-R07, CON-R08)
  - Given a contact, when the user sets a monthly rhythm, then outreach reminders are scheduled at that cadence
  - Given an active rhythm, when the user snoozes it until a future date, then reminders pause until then
- `CON-UC04` [P2] User merges duplicate contacts (CON-R09, CON-R10)
  - Given two contacts flagged as duplicates, when the user confirms the merge, then one record survives with the combined data and the other is removed
- `CON-UC05` [P3] Contact summary reflects recent activity (CON-R11)
  - Given a contact with life events, when the user views the card, then last_life_event_at and life_event_count reflect the latest activity

## activities (ACT) - Reminder rules that materialize dated occurrences, plus life events with fuzzy dates and participants.
- **Reminder**: id, uuid, account_id, vault_id, remindable_type, remindable_id, field_id, field_value_id, name, source, starts_on, cadence, frequency_interval, inactive_reason, deleted_at
- **ReminderOccurrence**: id, uuid, reminder_id, local_date, generation_key, scheduled_for, notifications_created_at, notified_at, answer, answered_at, cancelled_at, cancelled_reason
- **LifeEvent**: id, uuid, account_id, vault_id, name, description, category, type, happened_on, ended_on, date_precision, source, deleted_at
- **LifeEventParticipant**: id, life_event_id, participant_type, participant_id
- States ReminderOccurrence: scheduled -> notified -> answered | cancelled
- `ACT-R01` A reminder is polymorphic and attaches to a contact, group or vault through remindable_type and remindable_id.
- `ACT-R02` Reminder source is either manual or field_value, and exactly one of starts_on or field_id drives the schedule.
- `ACT-R03` Reminder cadence is once, weekly, monthly or yearly; recurring cadences use a frequency interval.
- `ACT-R04` Field-value reminders derive their date from a contact field such as a birthday and deactivate with a reason when the value is cleared or the field removed.
- `ACT-R05` Reminder inactive reasons are value_cleared, record_archived, record_deleted or field_removed.
- `ACT-R06` Each reminder firing materializes a ReminderOccurrence keyed by generation_key with a local_date and scheduled_for timestamp.
- `ACT-R07` An occurrence is answered remembered or forgotten, and the answer is stored per occurrence with answered_at.
- `ACT-R08` An occurrence is cancelled with an explicit reason such as rule_deleted, rule_changed, source_changed, record_archived, record_deleted, field_removed or value_cleared.
- `ACT-R09` Occurrences are categorized as upcoming, today or overdue relative to the current date.
- `ACT-R10` A life event requires a category from the defined set (relationships_and_family, work_and_education, health_and_wellbeing, home_and_daily_life, leisure_and_culture, travel_and_experiences, personal, other).
- `ACT-R11` A life event type is one of the defined set covering calls, meals, visits, marriage, birth, jobs, health events, trips, achievements and others.
- `ACT-R12` Life event dates accept fuzzy precision of day, month, year, decade or unknown via date_precision, with optional ended_on for spans.
- `ACT-R13` Life events link participants polymorphically so one event can involve multiple contacts.

**Stories:**
- `ACT-UC01` [P1] User creates a manual reminder on a contact (ACT-R01, ACT-R02, ACT-R03)
  - Given a contact, when the user creates a yearly reminder with starts_on, then occurrences are generated for each recurrence
  - Given a reminder without starts_on or field_id, when saved, then validation rejects it
- `ACT-UC02` [P1] Birthday reminder derives from a contact field (ACT-R02, ACT-R04, ACT-R05)
  - Given a contact with a birthday field value, when a field_value reminder exists, then occurrences generate on the birthday each year
  - Given the birthday field is cleared, when the reminder evaluates, then it becomes inactive with reason value_cleared
- `ACT-UC03` [P1] User answers a due occurrence (ACT-R06, ACT-R07, ACT-R09)
  - Given a notified occurrence due today, when the user marks it remembered, then answer and answered_at are stored for that occurrence only
  - Given next year's occurrence of the same reminder, when this year's is answered, then next year's remains unanswered
- `ACT-UC04` [P2] Rule change cancels pending occurrences (ACT-R08)
  - Given pending occurrences, when the reminder cadence changes, then they are cancelled with reason rule_changed
- `ACT-UC05` [P2] User logs a life event with participants (ACT-R10, ACT-R11, ACT-R12, ACT-R13)
  - Given two contacts, when the user logs a dinner life event with month precision, then the event stores happened_on with month precision and both contacts as participants

## relationships (REL) - Groups with dated membership (households, circles) and typed directional relationships between contacts.
- **Group**: id, uuid, slug, account_id, vault_id, name, description, started_on, started_precision, ended_on, ended_precision, dav_uri, deleted_with_vault, deleted_at
- **GroupMember**: id, group_id, contact_id, started_on, ended_on
- **Relationship**: id, uuid, account_id, vault_id, relationship_type_id, contact_a_id, contact_b_id, status, started_on, ended_on, notes, deleted_at
- **RelationshipType**: id, name
- **RelationshipCategory**: id, name
- States GroupMember: active -> ended
- States Relationship: current -> ended
- `REL-R01` A group belongs to a vault and has a name plus optional description; dates use precision rather than exact timestamps.
- `REL-R02` Group membership is dated: each member has started_on and optional ended_on with day-or-coarser precision.
- `REL-R03` A group can be ended with ended_on while remaining stored for history.
- `REL-R04` Groups expose a dav_uri for calendar interop and a deleted_with_vault flag tied to vault trash.
- `REL-R05` A relationship connects exactly two contacts as contact_a and contact_b and is typed by a relationship_type within a category.
- `REL-R06` Relationship status is current or ended; ended relationships keep their history.
- `REL-R07` Relationships are scoped to account and vault, so the same contact pair can have distinct relationships per vault.
- `REL-R08` Relationships support independent started_on and ended_on dates with notes.
- `REL-R09` Group notes can be attached to a group for shared context.
- `REL-R10` Membership end dates cannot precede start dates; ended members no longer count as current members.

**Stories:**
- `REL-UC01` [P1] User creates a family group (REL-R01, REL-R02)
  - Given contacts in a vault, when the user creates a group named Family and adds members, then each membership records its start date
  - Given a group with ended_on set, when viewed, then it shows as a past group while members remain listed
- `REL-UC02` [P1] User records a typed relationship between two contacts (REL-R05, REL-R06, REL-R08)
  - Given two contacts, when the user creates a relationship of a chosen type, then status is current with started_on set
  - Given an ended relationship, when the user views the contact, then it appears under ended rather than current ties
- `REL-UC03` [P2] Membership changes over time (REL-R02, REL-R03, REL-R10)
  - Given an active member, when the user sets ended_on, then the member leaves currentMembers but stays in history
  - Given an ended_on before started_on, when saved, then validation rejects it
- `REL-UC04` [P3] Same pair related differently across vaults (REL-R07)
  - Given the same two contacts in two vaults, when a relationship is created in one vault, then the other vault is unaffected

## Non-functional
- `NF01` All vault-scoped records are isolated by account_id and vault_id and use UUID route keys.
- `NF02` Contacts denormalize sort_name, sort_key, search_key and match_key at save time for fast listing and deduplication.
- `NF03` Fuzzy dates store a precision level (day, month, year, decade, unknown) alongside the date value.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream monicahq/monica at commit 142dfecc19192f484b3b1bf13a1d261258778207 on main.
- `A02` The extraction covers the current vault-based architecture; older account-level modules were superseded by vault scoping.
- `A03` Possessions (documents/things) and knowledge notes exist but are treated as vault content outside this extraction's focus.

## Constraints
- **team**: na: upstream open-source project (monicahq/monica); no product team behind this spec
- **deadline**: na: spec documents existing upstream behavior, no delivery deadline
- **budget_monthly**: na: self-hosted open-source software, no recurring budget
- **infra_allowed**: ['single PHP-FPM/Laravel application', 'SQLite, MySQL, MariaDB or PostgreSQL database', 'local filesystem storage for avatars and files', 'cron scheduler for reminders and maintenance']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **language**: PHP 8.4 on Laravel 13
- **frontend**: server-rendered Blade views enhanced with Alpine.js, bundled by Vite
- **database**: SQLite by default; MySQL, MariaDB or PostgreSQL supported
- **storage**: local filesystem via Laravel Storage for avatars and attachments
- **async**: Laravel scheduler and queue workers for reminders and maintenance
- **api**: web routes with JSON endpoints; CardDAV/CalDAV endpoints for contact and group export
- `D01` Scope every vault-owned record by account_id and vault_id
  - because: one account can hold several vaults and members must only see their vault's data (VAU-R06, NF01)
  - rejected: single flat contact list per account
  - accepted_loss: every query must carry the vault scope
  - revisit_when: vault count per account makes scoping indexes insufficient
- `D02` Denormalize sort_name, sort_key, search_key and match_key at save time
  - because: listing order, search and duplicate detection must stay fast without recomputing per query (NF02, CON-R03)
  - rejected: compute keys on read or in a separate indexing pass
  - accepted_loss: write amplification and stale-key risk on bulk edits
  - revisit_when: key derivation rules change often enough to make drift likely
- `D03` Store life event and group dates as fuzzy dates with a precision level
  - because: users rarely know exact dates; precision day/month/year/decade/unknown keeps data honest (NF03, ACT-R12)
  - rejected: force a single exact date or free text
  - accepted_loss: date math must handle partial precision everywhere
  - revisit_when: reporting needs exact-date semantics
- `D04` Soft-delete vaults and cascade via deleted_with_vault flags
  - because: trashing a vault must hide all contents without physical removal and allow restore (VAU-R07, VAU-R10)
  - rejected: hard delete of vault contents
  - accepted_loss: queries must filter deleted flags and purges run separately
  - revisit_when: storage growth from soft-deleted records becomes a problem

## Data model
- **Vault**: id, uuid, slug, account_id, name, description, colour, position, is_default, contact_count, shows_people, shows_things, shows_knowledge, last_visited_at, deleted_at
- **Contact**: id, uuid, slug, account_id, vault_id, structure_version_id, prefix, first_name, middle_name, last_name, suffix, maiden_name, nickname, formatted_name, display_name_representation_id, name_order, is_me, is_partial, is_archived, is_favourite, avatar_file_id, avatar_colour, sort_name, sort_key, search_key, match_key, last_life_event_at, last_interaction_at, life_event_count, last_consulted_at, deleted_at
  - vault_id -> Vault (many-to-one)
  - contact_id -> ContactNameRepresentation (one-to-many)
  - contact_id -> ContactRhythm (one-to-one)
  - contact_id -> ContactDuplicateCandidate (one-to-many)
  - contact_id -> GroupMember (one-to-many)
  - contact_a_id+contact_b_id -> Relationship (many-to-many)
- **ContactNameRepresentation**: id, contact_id, locale, script, kind, name, position
  - contact_id -> Contact (many-to-one)
- **ContactRhythm**: id, contact_id, interval_count, interval_unit, frequency, started_on, snoozed_until
  - contact_id -> Contact (many-to-one)
- **ContactDuplicateCandidate**: id, contact_id, candidate_contact_id
  - contact_id -> Contact (many-to-one)
  - candidate_contact_id -> Contact (many-to-one)
- **ContactMerge**: id, loser_id, winner_id
  - loser_id -> Contact (many-to-one)
  - winner_id -> Contact (many-to-one)
- **Reminder**: id, uuid, account_id, vault_id, remindable_type, remindable_id, field_id, field_value_id, name, source, starts_on, cadence, frequency_interval, inactive_reason, deleted_at
  - vault_id -> Vault (many-to-one)
  - reminder_id -> ReminderOccurrence (one-to-many)
- **ReminderOccurrence**: id, uuid, reminder_id, local_date, generation_key, scheduled_for, notifications_created_at, notified_at, answer, answered_at, cancelled_at, cancelled_reason
  - reminder_id -> Reminder (many-to-one)
- **LifeEvent**: id, uuid, account_id, vault_id, name, description, category, type, happened_on, ended_on, date_precision, source, deleted_at
  - vault_id -> Vault (many-to-one)
  - life_event_id -> LifeEventParticipant (one-to-many)
- **LifeEventParticipant**: id, life_event_id, participant_type, participant_id
  - life_event_id -> LifeEvent (many-to-one)
  - participant_type+participant_id -> Contact (many-to-one)
- **Group**: id, uuid, slug, account_id, vault_id, name, description, started_on, started_precision, ended_on, ended_precision, dav_uri, deleted_with_vault, deleted_at
  - vault_id -> Vault (many-to-one)
  - group_id -> GroupMember (one-to-many)
- **GroupMember**: id, group_id, contact_id, started_on, ended_on
  - group_id -> Group (many-to-one)
  - contact_id -> Contact (many-to-one)
- **Relationship**: id, uuid, account_id, vault_id, relationship_type_id, contact_a_id, contact_b_id, status, started_on, ended_on, notes, deleted_at
  - vault_id -> Vault (many-to-one)
  - relationship_type_id -> RelationshipType (many-to-one)
  - contact_a_id -> Contact (many-to-one)
  - contact_b_id -> Contact (many-to-one)
- **RelationshipType**: id, name
- **RelationshipCategory**: id, name

## Contracts
- Contract `vault_scoped_api` [http] vaults -> Monica client (VAU-R01, VAU-R06, CON-R01)
  - idempotency: writes are idempotent per UUID route key; vault scope is enforced on every request (NF01)
- Contract `carddav_export` [http] ['contacts', 'relationships'] -> CalDAV/CardDAV client (CON-R01, REL-R01)
  - idempotency: DAV resources are regenerated per request; etag-style updates let clients sync incrementally
- Contract `reminder_scheduler` [job] activities -> in-app notification -> SMTP server (ACT-R06, ACT-R07, ACT-R09)
  - idempotency: occurrences are keyed by generation_key so a reminder fires once per generation (ACT-R06)
  - on_failure: failed notification runs retry on the next scheduler tick; occurrences stay scheduled until notified

---
Gate status: OK
