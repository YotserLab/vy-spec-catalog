# Spec (generated; do not edit)

**Kolibri is an offline-first learning platform where facilities manage users, classes and content channels on devices that sync with peers and a central server.**  (size L)

**Users:** facility_admin: Administrator of a facility who manages users, classes, roles, device settings and content import; coach: User with a coach role on a collection who manages learners and their progress within that scope; learner: User who consumes content, is tracked by progress logs and may have restricted or passwordless sign-in; superuser: Device-level superuser (OS-level or seeded) with admin rights across all facilities on the device; guest: Unauthenticated visitor allowed to browse content when allow_guest_access is enabled; device: The Kolibri instance itself acting as a sync peer or content source through the network location and sync queue machinery

**Scope:** facility users with username/password, picture-password and passwordless learner sign-in, soft-delete and restore; role model: admin, coach, classroom-assignable coach and learner kinds attached to collections; collection hierarchy (facility, classroom, learner group, ad hoc learner group) with memberships and roles; content library: content node tree, kinds, channels, file availability, channel import/export and content requests; learning progress logs: session logs, summary progress, mastery logs, attempt logs and exports; lessons and course sessions with assignments to collections or users; device settings, network discovery, peer pinning, sync queue scheduling and morango-based data sync

**Out of scope:** frontend rendering of content (video/pdf/exercise viewers) and H5P/QTI internals; morango protocol internals beyond the queue, session states and model names recorded here; exams engine question types and grading internals beyond attempt and exam logs; analytics dashboards and report generation beyond log storage; plugin authoring and custom channel publishing pipeline details; OIDC/external identity providers and onboarding wizard screens

## users (USR) - Facility users with password, picture-password and passwordless learner authentication, role kinds, facility dataset settings and soft-delete/restore lifecycle.
- **FacilityUser**: id, username, full_name, facility_id, dataset_id, gender, birth_year, id_number, date_joined, date_deleted, last_login, password, picture_password
- **FacilityDataset**: preset, learner_can_edit_password, learner_can_login_with_no_password, picture_password_settings
- **Role**: user_id, collection_id, kind
- States FacilityUser: active -> soft_deleted -> active
- `USR-R01` A FacilityUser belongs to exactly one facility and carries demographic fields (gender, birth_year, id_number) validated by the facility dataset schema.
- `USR-R02` Learners may have no password (NOT_SPECIFIED); sign-in then requires either a picture password or facility-allowed passwordless access.
- `USR-R03` Picture passwords are dot-separated picture sequences stored per user and unique within the dataset; picture-password sign-in is only enabled when the facility dataset configures picture_password_settings.
- `USR-R04` facility_admin and coach role kinds grant management scope; learners have no role rows and are identified as such when they hold no admin/coach role.
- `USR-R05` A user is a superuser only via an explicit devicepermission row, which grants admin rights across all facilities on the device.
- `USR-R06` Deleting a user is a soft delete setting date_deleted; the default manager hides soft-deleted users and a scheduled cleanup task performs the eventual hard delete.
- `USR-R07` Soft-deleted users can be restored by clearing date_deleted; restoring learners without roles and without a picture password assigns one when the facility enables picture passwords.
- `USR-R08` A superuser cannot delete themselves, neither through single nor bulk deletion.
- `USR-R09` When a learner updates their own password the session auth hash is refreshed so they are not logged out.
- `USR-R10` Password policy flags on the facility dataset control whether learners can edit passwords and whether picture passwords or passwordless login are permitted.

**Stories:**
- `USR-UC01` [P1] Admin creates a learner account (USR-R01, USR-R02, USR-R10)
  - Given a facility admin, when they create a learner with username and full name, then the user is stored under the facility dataset and may receive a generated picture password
- `USR-UC02` [P1] Learner signs in with picture password (USR-R02, USR-R03)
  - Given a learner with a picture password on a facility with picture-password settings, when they submit the sequence, then they are authenticated
  - Given a learner without password and passwordless login disabled, when they submit empty credentials, then authentication fails
- `USR-UC03` [P1] Admin deletes and restores a user (USR-R06, USR-R07, USR-R08)
  - Given an admin deletes a user, when the delete executes, then date_deleted is set and the user disappears from default queries until restored
  - Given the superuser attempts self-deletion, when the request runs, then it is denied
- `USR-UC04` [P2] Learner changes own password (USR-R09, USR-R10)
  - Given a learner allowed to edit passwords, when they update their password, then the change persists and their session remains valid

## collections (COL) - Hierarchical collections (facility, classroom, learner group, ad hoc learner group) with memberships and role assignments that scope coach and admin permissions.
- **Collection**: id, name, kind, parent_id, dataset_id
- **Membership**: user_id, collection_id
- **Role**: user_id, collection_id, kind
- States Collection: active -> deleted
- States Membership: member -> removed
- States Role: granted -> revoked
- `COL-R01` Collections form a tree with four kinds in fixed hierarchy order: facility at the root, then classroom, then learnergroup or adhoclearnersgroup below a classroom.
- `COL-R02` A Facility is itself a Collection of kind facility and every FacilityUser is implicitly a member of their own facility.
- `COL-R03` Membership is unique per (user, collection); adding a duplicate membership is rejected by the unique constraint.
- `COL-R04` A Role is unique per (user, collection, kind); role kinds are admin, coach or classroom-assignable coach.
- `COL-R05` Coach permissions cascade downward: a coach on a classroom can manage learner groups inside it but cannot act on sibling classrooms.
- `COL-R06` Creating a collection requires admin permission on the parent collection; the new collection inherits relevant structure but not member rows.
- `COL-R07` Assignable-coach roles let a classroom coach promote learners or assistants to coach within a specific collection without facility-wide rights.
- `COL-R08` Collections are facility-scoped through the dataset; cross-facility membership or role assignment is invalid.
- `COL-R09` Deleting a collection cascades to its memberships and roles and to child collections.

**Stories:**
- `COL-UC01` [P1] Admin builds class structure (COL-R01, COL-R02, COL-R06)
  - Given a facility admin, when they create a classroom under the facility and learner groups under it, then the tree respects the kind hierarchy
- `COL-UC02` [P1] Coach manages learners in their classroom (COL-R04, COL-R05)
  - Given a coach role on a classroom, when they view or edit learners in that classroom's groups, then access is granted while sibling classrooms remain denied
- `COL-UC03` [P2] Learner joins a learner group (COL-R03, COL-R08)
  - Given a learner, when they are added to a learner group, then a unique membership row links user and collection within the same dataset
  - Given the learner is already a member, when add is repeated, then the unique constraint prevents a duplicate

## content (CNT) - Content library — MPTT content node trees grouped into channels, kinds, files and local availability, channel import/export and user-initiated content requests.
- **ContentNode**: id, parent_id, tree_id, lft, rght, title, kind, content_id, channel_id, description, duration, available, sort_order, coach_content, options
- **ChannelMetadata**: id, name, version, min_schema_version, root_id, public, partial, library
- **File**: id, contentnode_id, local_file_id, preset, supplementary, thumbnail, priority
- **LocalFile**: id, extension, available, file_size, upstream_url
- **ContentRequest**: id, facility_id, type, reason, status, priority, contentnode_id, channel_version
- States ContentNode: unavailable -> available
- States LocalFile: missing -> downloading -> available -> missing
- States ContentRequest: pending -> in_progress -> completed | failed
- `CNT-R01` Content is organized as MPTT trees of ContentNode rows sharing a channel_id; each node carries kind (video, exercise, document, audio, webpage, html5 and others), title, description and optional duration in seconds.
- `CNT-R02` content_id identifies substantially similar copies of the same content across channels so user progress can be shared between copies.
- `CNT-R03` A node is only usable when available is true; marking content unavailable hides it from learners without deleting it.
- `CNT-R04` Files reference LocalFile rows whose primary key is the file checksum; a LocalFile is available only when its bytes exist on device storage.
- `CNT-R05` ChannelMetadata describes each imported channel with name, integer version, minimum schema version, public flag and optional partial flag for metadata-only imports.
- `CNT-R06` Importing a channel loads a versioned schema (CONTENT_SCHEMA_VERSION and legacy versions) and rebuilds the node tree, tags, languages and file references inside a transaction.
- `CNT-R07` Channels can be exported as zip archives for transfer to other devices or the content portal.
- `CNT-R08` Content requests track download or removal work per facility with type (DOWNLOAD/REMOVAL), reason (user or sync initiated), priority (critical to low) and per-channel version, unique per source and content.
- `CNT-R09` Content requests progress through pending, in progress, completed or failed; sync-initiated requests are created when assignments or lessons reference content not yet present.
- `CNT-R10` Deleting a channel removes its whole node tree and associated files in batches when large; content cache keys are invalidated afterwards.
- `CNT-R11` Guest access to content requires the device setting allow_guest_access; peer devices can import non-public channels only when allow_peer_unlisted_channel_import is enabled.
- `CNT-R12` AssessmentMetaData on exercise-like nodes stores question ids, a serialized mastery model and randomization flags that drive mastery tracking.

**Stories:**
- `CNT-UC01` [P1] Admin imports a content channel (CNT-R05, CNT-R06)
  - Given a channel export archive, when an admin imports it, then the channel metadata, node tree and file references are created transactionally at the channel's schema version
- `CNT-UC02` [P1] Learner opens available content (CNT-R03, CNT-R04, CNT-R11)
  - Given an available node with local files present, when a learner opens it, then the content renders offline
  - Given the same node marked unavailable, when the learner lists content, then it is hidden
- `CNT-UC03` [P1] Assignment triggers content download (CNT-R08, CNT-R09)
  - Given a lesson assigns content missing from the device, when the assignment syncs, then a sync-initiated DOWNLOAD request is queued with regular priority
  - Given the download finishes, when the request updates, then status becomes completed and the local file becomes available
- `CNT-UC04` [P2] Admin removes a channel (CNT-R10)
  - Given an imported channel, when the admin deletes it, then the entire node tree and file references are removed and the content cache is invalidated

## progress (PRG) - Learning progress tracking — per-session logs, per-content summary progress, mastery levels for assessments, attempt logs and CSV export requests.
- **ContentSessionLog**: user_id, content_id, channel_id, start_timestamp, end_timestamp, time_spent, progress, kind
- **ContentSummaryLog**: user_id, content_id, channel_id, start_timestamp, end_timestamp, completion_timestamp, time_spent, progress
- **MasteryLog**: user_id, summarylog_id, mastery_criterion, mastery_level, complete, time_spent
- **AttemptLog**: user_id, item, masterylog_id, sessionlog_id, correct, hinted, complete, error
- **UserSessionLog**: user_id, start_timestamp, last_interaction_timestamp, device_info
- States ContentSummaryLog: in_progress -> completed
- States MasteryLog: in_progress -> complete
- States ContentSessionLog: open -> closed
- `PRG-R01` Every learner interaction with content writes a ContentSessionLog with start/end timestamps, time_spent in seconds and a progress value that must be non-negative.
- `PRG-R02` ContentSummaryLog aggregates all sessions per (user, content_id) with progress bounded between 0 and 1.01; exceeding the bound raises a validation error.
- `PRG-R03` A completed summary records completion_timestamp; progress near 1 marks content as completed for the learner.
- `PRG-R04` content_id (not the node id) is the tracking key so progress carries over to equivalent copies of the same content in other channels.
- `PRG-R05` Assessment-like content produces MasteryLog rows per mastery level; the mastery criterion is snapshotted at start so mid-engagement criterion changes do not apply.
- `PRG-R06` Mastery levels use incrementing integers for exercise attempts and random negative integers to disambiguate quiz attempts.
- `PRG-R07` Each AttemptLog records the item, correctness score between 0 and 1, hint usage, completion and error flags tied to the mastery and session logs.
- `PRG-R08` UserSessionLog tracks app sessions; a session is continued when the last interaction is under 5 minutes old, otherwise a new one opens, recording OS and browser info.
- `PRG-R09` Progress CSV exports are requested asynchronously through GenerateCSVLogRequest records filtered by user, content or date range.
- `PRG-R10` Exam attempts reuse the attempt-log machinery through ExamLog and ExamAttemptLog tied to the exam entity.

**Stories:**
- `PRG-UC01` [P1] Learner watches a video (PRG-R01, PRG-R02, PRG-R03)
  - Given a learner opens a video, when they watch and leave, then a session log is written and the summary log progress and time_spent are updated
  - Given progress would exceed 1.01, when the summary saves, then validation rejects it
- `PRG-UC02` [P1] Learner completes an exercise to mastery (PRG-R05, PRG-R06, PRG-R07)
  - Given an exercise with a mastery model, when the learner answers items, then mastery logs advance levels and attempt logs record correctness and hints
  - Given a quiz attempt, when it starts, then a distinct negative mastery level disambiguates it from exercise levels
- `PRG-UC03` [P2] Coach exports progress report (PRG-R09)
  - Given a coach requests a CSV export for their learners, when the request is processed, then a GenerateCSVLogRequest produces the report asynchronously

## lessons (LES) - Lessons and course sessions — coach/admin-created bundles of content assigned to collections or individual users, tracked through assignments that trigger content downloads.
- **Lesson**: id, title, description, resources, is_active, collection_id, created_by
- **LessonAssignment**: id, lesson_id, collection_id, user_id, assigned_by
- **CourseSession**: id, title, description, is_active, collection_id, created_by, channel_version
- **CourseSessionAssignment**: id, course_session_id, collection_id, assigned_by
- States Lesson: draft -> active -> deleted
- States LessonAssignment: assigned -> removed
- States CourseSession: draft -> active -> deleted
- `LES-R01` A Lesson bundles a list of content resources (JSON) with title and description and is owned by the collection it was created for.
- `LES-R02` Only active lessons expose their resources to learners; is_active gates visibility independently of assignments.
- `LES-R03` A LessonAssignment links a lesson to a collection or individual user and records who assigned it; assignment is scoped to the same dataset as the lesson.
- `LES-R04` A learner sees a lesson when it is active and assigned to a collection they belong to or directly to them.
- `LES-R05` Assigning content that is not on the device creates sync-initiated content download requests so learners get resources offline.
- `LES-R06` CourseSession is a richer assignment unit with title, description, channel version pinning and computed completion state per learner.
- `LES-R07` CourseSessionAssignment links a course session to collections or users and enforces that course session and assignment share the same dataset.
- `LES-R08` Course sessions track per-learner progress including opened tests, completed units and resume data for the next unfinished unit.
- `LES-R09` Clearing assignment recipients deletes assignment rows without deactivating the lesson or session itself.
- `LES-R10` Deleting a lesson or course session cascades to its assignments.

**Stories:**
- `LES-UC01` [P1] Coach creates and assigns a lesson (LES-R01, LES-R02, LES-R03)
  - Given a coach in a classroom, when they create a lesson with resources and assign it to a learner group, then members of that group can see it while it is active
- `LES-UC02` [P1] Learner works through a course session (LES-R06, LES-R07, LES-R08)
  - Given a learner assigned to a course session, when they open it, then progress and resume data reflect completed units and pending tests
- `LES-UC03` [P2] Assignment triggers offline content sync (LES-R05)
  - Given a lesson referencing content absent from the device, when the assignment syncs, then download requests are queued for the missing files

## fleet-sync (FLT) - Offline-first device fleet — device settings singleton, network discovery of peer Kolibri devices, pinned devices, sync queue scheduling and morango-based data synchronization.
- **DeviceSettings**: id, default_facility_id, landing_page, allow_guest_access, allow_peer_unlisted_channel_import, allow_learner_unassigned_resource_access, subset_of_users_device, name
- **NetworkLocation**: id, type, base_url, connection_status, last_checked
- **PinnedDevice**: id, network_location_id
- **SyncQueue**: id, status, keep_alive, last_sync, next_attempt, attempt_count, time_to_attempt
- **UserSyncStatus**: user_id, status, sync_session_id
- States SyncQueue: queued -> available -> stale -> unavailable
- States NetworkLocation: unknown -> available | unavailable
- States UserSyncStatus: pending -> syncing -> completed | failed
- `FLT-R01` DeviceSettings is a singleton row (pk forced to 1) holding device-wide flags: default facility, landing page, guest access, peer channel import policy, learner unassigned-resource access and subset-of-users mode.
- `FLT-R02` NetworkLocation records discovered Kolibri instances as static (manually configured) or dynamic (found via local network discovery) with a base URL and connection status.
- `FLT-R03` PinnedDevice marks selected network locations for prioritized or persistent pairing.
- `FLT-R04` SyncQueue schedules peer devices by score computed from time since last successful sync minus time_to_attempt, implementing fair rendezvous scheduling.
- `FLT-R05` A queue entry becomes stale when the device misses its keep-alive plus the stale threshold; stale and unavailable devices are retried with incremental backoff.
- `FLT-R06` Sync sessions follow morango states from session creation through remote queueing, pulling, local queueing, pushing and dequeuing to completed, cancelled or failed.
- `FLT-R07` Facility data sync uses morango model names and dataset partitions so each facility's users, collections, progress and content metadata merge deterministically across devices.
- `FLT-R08` subset_of_users_device restricts which users sync to the device; UserSyncStatus reports per-user sync state aggregated by priority order.
- `FLT-R09` LearnerDeviceStatus tracks sync status for learners on devices operating under a learner-only filter.
- `FLT-R10` Content files themselves are fetched on demand through content requests rather than through the metadata sync session.

**Stories:**
- `FLT-UC01` [P1] Device discovers and syncs with a peer (FLT-R02, FLT-R04, FLT-R06)
  - Given a peer Kolibri on the LAN, when discovery finds it, then a NetworkLocation is recorded and the sync queue schedules sessions by score
  - Given a sync session starts, when it completes the morango phases, then facility data converges on both devices
- `FLT-UC02` [P1] Offline device catches up after reconnect (FLT-R05, FLT-R08)
  - Given a device was offline past its keep-alive, when it reconnects, then stale queue entries are retried with backoff and per-user sync statuses update
- `FLT-UC03` [P2] Admin configures guest and peer access (FLT-R01, FLT-R03)
  - Given an admin enables allow_guest_access, when an unauthenticated visitor opens the device, then they can browse permitted content
  - Given allow_peer_unlisted_channel_import is disabled, when a peer requests a non-public channel, then the import is refused

## Non-functional
- `NF01` Facility data and content are designed to work fully offline; synchronization is asynchronous through morango sessions and a per-device sync queue.
- `NF02` FacilityUser passwords are Django-hashed; learners may have no password (NOT_SPECIFIED) and sign in via picture password or facility-allowed passwordless access.
- `NF03` Progress fields are bounded: summary progress must be between 0 and 1.01 and session progress cannot be negative.
- `NF04` Content and facility data use UUID primary keys and morango source ids so records merge deterministically across devices.
- `NF05` Every facility-scoped model carries a dataset foreign key partitioning data per facility for sync and permission checks.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream learningequality/kolibri at commit 9fbdf1b8018c6ab7b3c5d1b6539082b4ec751259 on branch develop.
- `A02` Coverage is partial: plugins (learn, coach, facility UIs), exam engines and content viewers are summarized only where core models expose business rules.
- `A03` The facility dataset model is treated as the tenant boundary for multi-device sync; its certificate and preset machinery is out of scope.

## Constraints
- **team**: Learning Equality upstream (Kolibri core team)
- **deadline**: na: continuously developed upstream project on develop
- **budget_monthly**: na: open-source offline-first learning platform without a hosting budget
- **infra_allowed**: ['single-device Django deployment on Linux, Windows, macOS or Android', 'embedded SQLite database by default with optional PostgreSQL', 'peer-to-peer or central-server HTTP sync over LAN or internet', 'content libraries stored on local filesystem or attached storage']
- **infra_forbidden**: ['mandatory cloud backend or hosted multi-tenant control plane', 'Kafka or external message broker for core sync', 'microservices split of the Django monolith']

## Technical plan
- **backend**: Python 3 / Django 3.2 + Django REST Framework monolith; plugins (learn, coach, facility) extend core via viewsets and frontend modules
- **sync**: morango 0.8 sync framework exchanging facility and content data between peer Kolibri devices and a central server
- **database**: embedded SQLite by default (separate content database for channel trees) with optional PostgreSQL; django-mptt for content trees
- **frontend**: Vue.js 2.7 single-page app in packages/kolibri and packages/kolibri-common
- **content**: versioned channel zips imported/exported over HTTP; files fetched on demand via content requests
- `D01` Keep the whole platform offline-capable on a single device with asynchronous peer sync via morango sessions
  - because: NF01 requires full function without connectivity; FLT rules schedule sync through SyncQueue and per-user sync status
  - rejected: a client-server-only architecture that requires a central backend for every operation
  - accepted_loss: conflict handling and ordering are delegated to morango's session protocol rather than custom logic
  - revisit_when: sync scale exceeds what a single SQLite device can merge
- `D02` Partition every facility-scoped model by a dataset foreign key
  - because: NF05 requires facility datasets to bound permissions and morango sync partitions per facility
  - rejected: a single global namespace with facility ids only on users
  - accepted_loss: every facility query must filter by dataset, adding join cost
  - revisit_when: a deployment mode without facility boundaries is supported
- `D03` Store content as MPTT trees of ContentNode rows per channel with UUID primary keys and morango source ids
  - because: CNT rules require efficient subtree operations and deterministic cross-device merge of content metadata
  - rejected: nested JSON documents or per-file rows without tree structure
  - accepted_loss: tree rebuilds on channel import are batch operations that temporarily lock large subtrees
  - revisit_when: channel sizes outgrow batched MPTT rebuild performance
- `D04` Fetch content files on demand through content requests instead of syncing binaries with metadata
  - because: FLT-R10 keeps metadata sync small while CNT-R09 tracks file acquisition separately
  - rejected: eager replication of all channel files to every device
  - accepted_loss: learners may wait for file downloads after assignment
  - revisit_when: pre-fetch or delta file sync becomes a product requirement

## Data model
- **FacilityUser**: id, username, full_name, facility_id, dataset_id, gender, birth_year, id_number, date_joined, date_deleted, last_login, password, picture_password
  - dataset_id -> FacilityDataset (many-to-one)
  - id -> Membership (one-to-many)
  - id -> Role (one-to-many)
  - id -> ContentSessionLog (one-to-many)
  - id -> ContentSummaryLog (one-to-many)
  - id -> MasteryLog (one-to-many)
  - id -> AttemptLog (one-to-many)
  - id -> UserSessionLog (one-to-many)
  - id -> UserSyncStatus (one-to-many)
  - id -> LessonAssignment (one-to-many)
- **FacilityDataset**: preset, learner_can_edit_password, learner_can_login_with_no_password, picture_password_settings
  - dataset_id -> Collection (one-to-many)
  - id -> ContentRequest (one-to-many)
  - dataset_id -> FacilityUser (one-to-many)
- **Collection**: id, name, kind, parent_id, dataset_id
  - parent_id -> Collection (many-to-one)
  - dataset_id -> FacilityDataset (many-to-one)
  - id -> Membership (one-to-many)
  - id -> Role (one-to-many)
  - id -> Lesson (one-to-many)
  - id -> CourseSession (one-to-many)
  - id -> LessonAssignment (one-to-many)
  - id -> CourseSessionAssignment (one-to-many)
- **Membership**: user_id, collection_id
  - user_id -> FacilityUser (many-to-one)
  - collection_id -> Collection (many-to-one)
- **Role**: user_id, collection_id, kind
  - user_id -> FacilityUser (many-to-one)
  - collection_id -> Collection (many-to-one)
- **ContentNode**: id, parent_id, tree_id, lft, rght, title, kind, content_id, channel_id, description, duration, available, sort_order, coach_content, options
  - parent_id -> ContentNode (many-to-one)
  - channel_id -> ChannelMetadata (many-to-one)
  - id -> File (one-to-many)
  - id -> ContentRequest (one-to-many)
- **ChannelMetadata**: id, name, version, min_schema_version, root_id, public, partial, library
  - root_id -> ContentNode (many-to-one)
- **File**: id, contentnode_id, local_file_id, preset, supplementary, thumbnail, priority
  - contentnode_id -> ContentNode (many-to-one)
  - local_file_id -> LocalFile (many-to-one)
- **LocalFile**: id, extension, available, file_size, upstream_url
- **ContentRequest**: id, facility_id, type, reason, status, priority, contentnode_id, channel_version
  - facility_id -> FacilityDataset (many-to-one)
  - contentnode_id -> ContentNode (many-to-one)
- **DeviceSettings**: id, default_facility_id, landing_page, allow_guest_access, allow_peer_unlisted_channel_import, allow_learner_unassigned_resource_access, subset_of_users_device, name
  - default_facility_id -> FacilityDataset (many-to-one)
  - id -> PinnedDevice (one-to-many)
- **NetworkLocation**: id, type, base_url, connection_status, last_checked
  - id -> PinnedDevice (one-to-many)
- **PinnedDevice**: id, network_location_id
  - network_location_id -> NetworkLocation (many-to-one)
- **SyncQueue**: id, status, keep_alive, last_sync, next_attempt, attempt_count, time_to_attempt
  - sync_session_id -> UserSyncStatus (one-to-many)
- **UserSyncStatus**: user_id, status, sync_session_id
  - user_id -> FacilityUser (many-to-one)
  - sync_session_id -> SyncQueue (many-to-one)
- **Lesson**: id, title, description, resources, is_active, collection_id, created_by
  - collection_id -> Collection (many-to-one)
  - created_by -> FacilityUser (many-to-one)
  - id -> LessonAssignment (one-to-many)
- **LessonAssignment**: id, lesson_id, collection_id, user_id, assigned_by
  - lesson_id -> Lesson (many-to-one)
  - collection_id -> Collection (many-to-one)
  - user_id -> FacilityUser (many-to-one)
  - assigned_by -> FacilityUser (many-to-one)
- **CourseSession**: id, title, description, is_active, collection_id, created_by, channel_version
  - collection_id -> Collection (many-to-one)
  - created_by -> FacilityUser (many-to-one)
  - id -> CourseSessionAssignment (one-to-many)
- **CourseSessionAssignment**: id, course_session_id, collection_id, assigned_by
  - course_session_id -> CourseSession (many-to-one)
  - collection_id -> Collection (many-to-one)
  - assigned_by -> FacilityUser (many-to-one)
- **ContentSessionLog**: user_id, content_id, channel_id, start_timestamp, end_timestamp, time_spent, progress, kind
  - user_id -> FacilityUser (many-to-one)
  - content_id -> ContentNode (many-to-one)
  - channel_id -> ChannelMetadata (many-to-one)
  - id -> AttemptLog (one-to-many)
- **ContentSummaryLog**: user_id, content_id, channel_id, start_timestamp, end_timestamp, completion_timestamp, time_spent, progress
  - user_id -> FacilityUser (many-to-one)
  - content_id -> ContentNode (many-to-one)
  - channel_id -> ChannelMetadata (many-to-one)
  - summarylog_id -> MasteryLog (one-to-many)
- **MasteryLog**: user_id, summarylog_id, mastery_criterion, mastery_level, complete, time_spent
  - user_id -> FacilityUser (many-to-one)
  - summarylog_id -> ContentSummaryLog (many-to-one)
  - masterylog_id -> AttemptLog (one-to-many)
- **AttemptLog**: user_id, item, masterylog_id, sessionlog_id, correct, hinted, complete, error
  - user_id -> FacilityUser (many-to-one)
  - masterylog_id -> MasteryLog (many-to-one)
  - sessionlog_id -> ContentSessionLog (many-to-one)
- **UserSessionLog**: user_id, start_timestamp, last_interaction_timestamp, device_info
  - user_id -> FacilityUser (many-to-one)

## Contracts
- Contract `kolibri-rest-api` [http] content -> Kolibri client apps -> peer Kolibri devices (C, N, T, -, R, 0, 1,  , C, N, T, -, R, 0, 6,  , U, S, R, -, R, 0, 1,  , C, O, L, -, R, 0, 1,  , L, E, S, -, R, 0, 1,  , P, R, G, -, R, 0, 1)
  - idempotency: na: DRF viewsets are request/response; mutations validate per call
- Contract `morango-device-sync` [event] fleet-sync -> peer Kolibri devices (F, L, T, -, R, 0, 4,  , F, L, T, -, R, 0, 5,  , F, L, T, -, R, 0, 6,  , F, L, T, -, R, 0, 7,  , F, L, T, -, R, 0, 8)
  - idempotency: morango sessions queue changes per model partition; replayed batches deduplicate by source id
  - on_failure: failed sessions stay queued in SyncQueue with attempt_count/next_attempt backoff until keep_alive expires
- Contract `channel-import-export` [http] content -> content portal -> peer Kolibri devices (C, N, T, -, R, 0, 5,  , C, N, T, -, R, 0, 6,  , C, N, T, -, R, 0, 7,  , C, N, T, -, R, 1, 0)
  - idempotency: channel zips carry a schema version; re-import rebuilds the node tree deterministically
- Contract `content-file-fetch` [http] content -> learner devices (F, L, T, -, R, 1, 0,  , C, N, T, -, R, 0, 9,  , C, N, T, -, R, 1, 1)
  - idempotency: files are content-addressed by channel version; repeated fetches return the same bytes
- Contract `progress-export` [job] progress -> facility admin exports (P, R, G, -, R, 0, 9,  , P, R, G, -, R, 1, 0)
  - idempotency: CSV exports are generated from stored logs; regenerating produces the same filtered dataset
  - on_failure: the GenerateCSVLogRequest record keeps the job retryable instead of losing the request

---
Gate status: OK
