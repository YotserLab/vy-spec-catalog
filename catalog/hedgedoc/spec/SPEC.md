# Spec (generated; do not edit)

**Collaborative markdown note platform where users and guests create, share and edit notes in real time with versioned history and fine-grained access control.**  (size M)

**Users:** registered: Registered user with a username who can create, share and manage notes, groups and permissions; guest: Anonymous visitor identified by a session guest UUID who can edit notes up to a configured permission level; admin: Instance administrator managing config, forbidden aliases and user lifecycle

**Scope:** note creation, aliases, content update and deletion; permission model (owner, users, groups, public visibility, guest caps); revision history, patches, metadata, retention and purge; explore listings (my/shared/public/pinned/recently visited notes); registered vs guest user lifecycle and note pinning

**Out of scope:** authentication providers (local, LDAP, OIDC) and session issuance; real-time WebSocket/Yjs protocol details and media upload backends; frontend rendering of markdown and presentation layer; API tokens, CSRF internals and monitoring endpoints; group administration screens beyond note sharing semantics

## notes (NOTE) - Note document with human-readable aliases, owned content, public visibility flag and pin/visit tracking.
- **Note**: id, owner_id, version, publicly_visible, created_at, updated_at
- **Alias**: id, note_id, alias, primary
- **VisitedNote**: note_id, user_id, visited_at
- **PinnedNote**: note_id, user_id
- `NOTE-R01` Creating a note requires content length not exceeding the configured maximum, default 100000 characters.
- `NOTE-R02` Every new note is created at schema version 2 and gets a first revision even when the content is empty.
- `NOTE-R03` A note without a requested alias receives a randomly generated alias; a requested alias must be available and is made primary.
- `NOTE-R04` Aliases are case-insensitive and resolve to a note only if the alias is not on the administrator forbidden list.
- `NOTE-R05` Deleting a note hard-deletes the row and cascades to its aliases and revisions.
- `NOTE-R06` Updating note content closes any active realtime session for the note and creates a revision only when content actually changed.
- `NOTE-R07` Only registered users may create notes unless the configured maximum guest permission level is FULL.
- `NOTE-R08` A note's primary alias cannot be deleted; deleting it is rejected.
- `NOTE-R09` Metadata (title, description, tags, permissions, timestamps) is derived from the latest revision, not stored on the note.
- `NOTE-R10` Visiting a note upserts the visit timestamp for that user and note pair.
- `NOTE-R11` While a realtime editing session is active for a note, reads return the live document content instead of the latest stored revision.

**Stories:**
- `NOTE-UC01` [P1] Registered user creates a new note (NOTE-R01, NOTE-R02, NOTE-R03)
  - Given a registered user, when they create a note with empty content, then a note with version 2, a random primary alias and one revision exists
  - Given content longer than the configured maximum, when create is attempted, then it is rejected
- `NOTE-UC02` [P1] Editor updates note content and a revision is recorded (NOTE-R06)
  - Given an existing note, when content is replaced with different text, then a new revision is appended
  - Given identical content, when update is sent, then no new revision is created
- `NOTE-UC03` [P2] Owner deletes a note permanently (NOTE-R05)
  - Given a note id, when delete is executed, then the note and its aliases no longer resolve
- `NOTE-UC04` [P3] User marks a note as visited (NOTE-R10)
  - Given a user visited the note before, when they visit again, then the visit timestamp is updated not duplicated

## access (ACC) - Note access control resolving owner, per-user and per-group permissions capped by guest level and public visibility.
- **NoteUserPermission**: note_id, user_id, can_edit
- **NoteGroupPermission**: note_id, group_id, can_edit
- **Group**: id, name
- `ACC-R01` Permission levels are DENY 0, READ 1, WRITE 2, FULL 3 and only FULL holders (owners) may change permissions, change owner, toggle visibility, purge revisions or delete the note.
- `ACC-R02` The note owner always resolves to FULL regardless of explicit permission rows.
- `ACC-R03` A non-owner user's level is the maximum of their direct user permission and the best permission across all groups they belong to.
- `ACC-R04` User and group permission rows store only a can_edit boolean mapping to READ or WRITE; DENY means the row is absent.
- `ACC-R05` Permissions can never be granted to guest users; attempting it is rejected.
- `ACC-R06` Guest users resolve to the best group permission capped at the configured maxGuestLevel, default WRITE.
- `ACC-R07` New notes get default group permissions for the special EVERYONE and LOGGED_IN groups according to configuration, defaulting to READ for everyone and WRITE for logged-in users.
- `ACC-R08` Default group permission levels may never be FULL since FULL is reserved for owners.
- `ACC-R09` publiclyVisible on a note exposes it to anonymous access independent of group permissions.
- `ACC-R10` Removing a user's permission also removes their visited-note record for that note.
- `ACC-R11` Permission and visibility changes emit an event that closes or refreshes realtime sessions of other clients.

**Stories:**
- `ACC-UC01` [P1] Owner shares a note read-only with another user (ACC-R01, ACC-R04)
  - Given a note, when owner grants canEdit false to a registered user, then that user resolves to READ and cannot edit
  - Given a note, when owner grants permission to a guest user, then it is rejected
- `ACC-UC02` [P1] Group member gets write through group membership (ACC-R03, ACC-R06)
  - Given a user in a group with canEdit true on the note, when they open it, then they resolve to WRITE
  - Given a guest in the same group while maxGuestLevel is READ, when they open it, then they resolve to READ
- `ACC-UC03` [P2] Owner revokes access and the visitor history resets (ACC-R10)
  - Given a user with a permission row, when the row is removed, then the note no longer resolves for them and their visited record is deleted
- `ACC-UC04` [P3] Anonymous visitor reads a public note (ACC-R09)
  - Given a note with publiclyVisible true, when an unauthenticated request arrives, then content is readable

## revisions (REV) - Immutable revision snapshots of note content carrying diff patches, authorship, derived metadata and retention cleanup.
- **Revision**: uuid, note_id, content, patch, title, description, note_type, yjs_state_vector, created_at
- **AuthorshipInfo**: revision_uuid, author_id, created_at
- **RevisionTag**: revision_uuid, tag
- States Revision: stored -> superseded (the latest revision by created_at is the current content)
- `REV-R01` A revision stores the full markdown content, a unified diff patch against the previous revision, extracted title, description, tags and note type.
- `REV-R02` A new revision is not created when the new content equals the latest revision content.
- `REV-R03` Revision UUIDs are time-ordered UUIDv7 values.
- `REV-R04` Multiple authors can be attached to one revision via authorship records; revision listings aggregate usernames and count guest authors separately.
- `REV-R05` The latest revision of a note is determined by created_at descending.
- `REV-R06` Purging a note's history deletes all revisions except the newest and rewrites the newest patch to a diff from empty content.
- `REV-R07` Scheduled cleanup deletes revisions older than revisionRetentionDays while always keeping at least one revision per note and keeping the boundary revision with a reset patch.
- `REV-R08` Cleanup is skipped entirely when revisionRetentionDays is zero or negative.
- `REV-R09` Revision metadata listing returns revisions newest first with aggregated authors and tags.
- `REV-R10` Fetching a single revision requires the revision to belong to the requested note.

**Stories:**
- `REV-UC01` [P1] Editor saves content and history records the change (REV-R01, REV-R02, REV-R03)
  - Given a note, when content changes, then a new revision with patch and extracted metadata exists
  - Given unchanged content, when save runs, then no revision row is added
- `REV-UC02` [P1] User reviews revision history and restores content (REV-R05, REV-R09)
  - Given revisions exist, when listed, then they appear newest first with authors and tags
- `REV-UC03` [P2] Owner purges note history for privacy (REV-R06)
  - Given a note with several revisions, when purge runs, then only the latest remains and its patch covers the whole content
- `REV-UC04` [P3] Old revisions are cleaned up automatically (REV-R07, REV-R08)
  - Given retention of 30 days, when cleanup runs, then revisions older than 30 days are removed but every note keeps its newest revision

## explore (EXP) - Explore listings exposing a user's own, shared, public, pinned and recently visited notes with filtering, sorting and pagination.
- **ExploreEntry**: note_id, primary_alias, title, description, tags, pinned, visited_at
- `EXP-R01` My notes listing returns only notes where the user is the owner.
- `EXP-R02` Shared-with-me listing returns notes having an explicit user permission row for that user.
- `EXP-R03` Public notes listing returns notes flagged publiclyVisible that also carry a permission row for the special EVERYONE group.
- `EXP-R04` Pinned notes listing returns notes pinned by the user through pin records.
- `EXP-R05` Recently visited listing orders notes by the user's last visit timestamp.
- `EXP-R06` Every explore entry represents the note's latest revision title, description and tags plus the primary alias.
- `EXP-R07` Explore results are paginated at 20 entries per page.
- `EXP-R08` Results support sorting by title, creation date, last revision date and last visit date, each ascending or descending.
- `EXP-R09` Results can be filtered by note type and free-text search.
- `EXP-R10` Setting a pin creates a pin record for the user-note pair; unpinning removes it.

**Stories:**
- `EXP-UC01` [P1] User browses their own notes (EXP-R01, EXP-R06, EXP-R07)
  - Given a user owns 25 notes, when page 1 is requested, then 20 entries with latest-revision titles are returned
- `EXP-UC02` [P1] User finds notes shared with them (EXP-R02, EXP-R03)
  - Given a note shared via user permission, when shared-with-me is listed, then it appears
  - Given a public note without an EVERYONE group permission, when public listing runs, then it does not appear
- `EXP-UC03` [P2] User pins important notes (EXP-R04, EXP-R10)
  - Given a note, when the user pins it, then it appears in the pinned listing; unpinning removes it

## Non-functional
- `NF01` Note content is capped at a configurable maximum length, default 100000 characters.
- `NF02` Every content change stores a revision with a full-text diff patch; identical consecutive content creates no revision.
- `NF03` Revision cleanup runs daily at midnight plus 90 seconds after startup and keeps revisions newer than revisionRetentionDays, never deleting the last revision of a note.
- `NF04` The newest realtime document content, when a note is being edited live, is returned as current content instead of the latest stored revision.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 389206f on develop; coverage is partial (notes, access, revisions, explore).
- `A02` Permission levels are numeric DENY 0, READ 1, WRITE 2, FULL 3; FULL is reserved for note owners.
- `A03` Note content is markdown text; title, description and tags are derived from the content on every revision.

## Constraints
- **team**: hedgedoc maintainers and community contributors
- **deadline**: na: open-source project with continuous releases
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['PostgreSQL 15', 'Docker Compose (docker/docker-compose.yml)', 'Kubernetes via upstream deployment docs', 'LDAP/OIDC identity providers (optional)']
- **infra_forbidden**: ['SQLite-only persistence', 'MySQL-only persistence']

## Technical plan
- **backend**: NestJS (TypeScript) modular monolith under backend/src — api/private + api/public modules
- **database**: PostgreSQL 15 via knex + nest-knexjs with versioned migrations (backend/src/database/migrations)
- **realtime**: WebSocket (ws / @nestjs/platform-ws) channel carrying Yjs updates for collaborative editing
- **collaboration**: Yjs CRDT documents persisted as yjs_state_vector snapshots in revisions
- **frontend**: React SPA (frontend/) — out of spec scope
- **auth**: local, LDAP (ldapauth-fork) and OIDC providers — out of spec scope except guest caps
- `D01` Model note content as a Yjs CRDT document synced over WebSocket, persisted periodically as state-vector snapshots
  - because: NOTE rules require real-time collaborative editing with mergeable concurrent edits and recoverable history
  - rejected: last-write-wins text blobs or operational-transform-only sync
  - accepted_loss: binary Yjs state plus markdown projection must both be stored and kept consistent
  - revisit_when: snapshot size or sync conflicts become a storage problem
- `D02` Keep a single NestJS backend with knex-managed PostgreSQL schema as the only datastore
  - because: the upstream architecture is a modular monolith; notes, permissions and revisions share transactions
  - rejected: splitting note, permission and revision stores
  - accepted_loss: all load concentrates on one PostgreSQL instance
  - revisit_when: write throughput outgrows a single primary
- `D03` Resolve note permissions per request from owner, user ACL, group ACL, public flag and guest cap rules
  - because: ACC rules require the intersection of explicit grants and the instance guest permission ceiling
  - rejected: a single stored effective-permission flag per note
  - accepted_loss: permission checks cost several lookups per request
  - revisit_when: permission checks dominate request latency
- `D04` Store every content change as a Revision row holding full content, a patch, title/description metadata and authorship info
  - because: REV rules require browsable, restorable history with per-revision authorship
  - rejected: diff-only storage without materialized content
  - accepted_loss: storage grows linearly with edit frequency
  - revisit_when: revision storage cost requires compaction
- `D05` Identify guests by a session guest UUID instead of accounts, capped by configured guest permissions
  - because: NOTE/ACC rules require anonymous editing up to a configurable ceiling without registration
  - rejected: requiring accounts for all editors
  - accepted_loss: guest sessions cannot be recovered across browsers
  - revisit_when: abuse of guest editing requires stronger identity

## Data model
- **Note**: id, owner_id, version, publicly_visible, created_at, updated_at
  - note_id -> Alias (one-to-many)
  - note_id -> NoteUserPermission (one-to-many)
  - note_id -> NoteGroupPermission (one-to-many)
  - note_id -> VisitedNote (one-to-many)
  - note_id -> PinnedNote (one-to-many)
  - note_id -> Revision (one-to-many)
  - note_id -> ExploreEntry (one-to-many)
- **Alias**: id, note_id, alias, primary
  - note_id -> Note (many-to-one)
- **VisitedNote**: note_id, user_id, visited_at
  - note_id -> Note (many-to-one)
- **PinnedNote**: note_id, user_id
  - note_id -> Note (many-to-one)
- **NoteUserPermission**: note_id, user_id, can_edit
  - note_id -> Note (many-to-one)
- **NoteGroupPermission**: note_id, group_id, can_edit
  - note_id -> Note (many-to-one)
  - group_id -> Group (many-to-one)
- **Group**: id, name
- **ExploreEntry**: note_id, primary_alias, title, description, tags, pinned, visited_at
  - note_id -> Note (many-to-one)
- **Revision**: uuid, note_id, content, patch, title, description, note_type, yjs_state_vector, created_at
  - note_id -> Note (many-to-one)
  - revision_uuid -> AuthorshipInfo (one-to-many)
  - revision_uuid -> RevisionTag (one-to-many)
- **AuthorshipInfo**: revision_uuid, author_id, created_at
  - revision_uuid -> Revision (many-to-one)
- **RevisionTag**: revision_uuid, tag
  - revision_uuid -> Revision (many-to-one)

## Contracts
- Contract `note_api` [http] notes -> app clients (NOTE-R01, NOTE-R02, NOTE-R03, NOTE-R04, NOTE-R05, NOTE-R06, NOTE-R07, NOTE-R08, NOTE-R09, NOTE-R10, NOTE-R11)
  - idempotency: note updates carry a version field; stale writes are rejected
- Contract `realtime_collab` [event] notes -> realtime editor clients (NOTE-R01, NOTE-R02, NOTE-R03, NOTE-R04, NOTE-R05, NOTE-R06, NOTE-R07, NOTE-R08, NOTE-R09, NOTE-R10, NOTE-R11)
  - idempotency: Yjs updates are CRDT-merged; replayed updates converge to the same document state
  - on_failure: clients resync from the persisted yjs_state_vector snapshot after reconnect
- Contract `permission_api` [http] access -> app clients (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10, ACC-R11)
  - idempotency: permission grants are idempotent per note, user or group
- Contract `revision_api` [http] revisions -> app clients (REV-R01, REV-R02, REV-R03, REV-R04, REV-R05, REV-R06, REV-R07, REV-R08, REV-R09, REV-R10)
  - idempotency: revision reads are pure; restores create a new revision rather than mutating history
- Contract `explore_api` [http] explore -> app clients (EXP-R01, EXP-R02, EXP-R03, EXP-R04, EXP-R05, EXP-R06, EXP-R07, EXP-R08, EXP-R09, EXP-R10)
  - idempotency: explore listings are read-only projections of note metadata

---
Gate status: OK
