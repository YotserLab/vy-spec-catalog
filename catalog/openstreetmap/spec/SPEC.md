# Spec (generated; do not edit)

**Collaborative map where users read, edit and discuss geographic data via a versioned API, upload GPS traces and report map problems.**  (size L)

**Users:** anonymous: Unauthenticated visitor who can read public map data, notes, diary and public traces, and create notes and changeset-free reads; user: Authenticated account in active or confirmed status who agreed to terms and can write map data, upload traces, post diary entries and comments; mapper: Authenticated user exercising the write_map API scope to create, update and delete nodes, ways and relations inside changesets; moderator: Trusted user who can hide notes, diary entries and comments, manage user blocks, moderation zones and issue reports; administrator: Site administrator who assigns roles, manages users, ACLs and global configuration

**Scope:** OSM API 0.6 element model - nodes, ways and relations with optimistic versioning, changesets and full edit history; changeset lifecycle with time/size limits, tags, comments and subscriptions; map notes with anonymous creation, comments, close/reopen and moderator hiding; diary entries with languages, visibility, comments and subscriptions; GPX trace upload, asynchronous import, visibility levels and soft deletion; user account state machine, roles, spam auto-suspension and moderator user blocks

**Out of scope:** user authentication mechanisms (password, OAuth, SAML, LDAP, session internals) and Doorkeeper token issuance details; rendering frontends - map tiles, MapLibre UI, directions engines and static pages; search engine, Nominatim integration, gazetteer and external routing providers; OAuth2 application management internals beyond scope checks; API rate-limit numeric values, replication diffs and database replication protocol; issue tracker workflow details beyond moderator visibility used by blocks

## map-elements (ELM) - OSM API 0.6 element writes - nodes, ways and relations are created, updated and deleted only inside an owned open changeset, keep full version history, and delete as invisible rather than removed.
- **Node**: id, version, latitude, longitude, changeset_id, visible, timestamp, tags
- **Way**: id, version, node_refs, changeset_id, visible, timestamp, tags
- **Relation**: id, version, members, changeset_id, visible, timestamp, tags
- **OldElement**: element_id, version, changeset_id, visible, timestamp
- States Node: visible -> updated -> deleted | deleted -> updated
- States Way: visible -> updated -> deleted | deleted -> updated
- States Relation: visible -> updated -> deleted | deleted -> updated
- `ELM-R01` Every create, update or delete of a node, way or relation must reference an existing changeset that is open and owned by the caller.
- `ELM-R02` Updating or deleting an element requires the submitted version to equal the stored version, otherwise the request fails as a version conflict.
- `ELM-R03` On update or delete the element id in the payload must equal the id in the request path and cannot be zero.
- `ELM-R04` Every accepted change increments the element version by one, stamps a new timestamp and stores the previous state in a versioned history record.
- `ELM-R05` Deleting an element does not remove it - it becomes invisible, its tags and members are cleared, and its full history is preserved.
- `ELM-R06` Deleting a node fails if any visible way still references it or any visible relation still lists it as a member.
- `ELM-R07` Deleting a way or relation fails if any visible relation still lists it as a member.
- `ELM-R08` A way must reference at least one node, at most 2000 nodes, and every referenced node must exist and be visible.
- `ELM-R09` A relation must have at least one member, at most 32000 members, and members cannot repeat the same type and id pair.
- `ELM-R10` Duplicate tag keys on a single element are forbidden.
- `ELM-R11` Element coordinates must fall inside the valid world bounds or the request is rejected.
- `ELM-R12` Reads of invisible elements return a not-found style response; only moderators may see hidden history.

**Stories:**
- `ELM-UC01` [P1] Mapper creates a node inside an open changeset (ELM-R01, ELM-R04, ELM-R10, ELM-R11)
  - Given an open changeset owned by the mapper, when a node is created with a new negative or missing id, then it gets version 0, becomes visible and the changeset counter increases
  - Given an open changeset, when a node is created with a duplicate tag key, then the request is rejected
- `ELM-UC02` [P1] Mapper updates an element optimistically (ELM-R02, ELM-R04)
  - Given a node at version 3, when an update submits version 3, then the node is saved at version 4 and version 3 is preserved in history
  - Given a node at version 3, when an update submits version 2, then the update is rejected with a version conflict
- `ELM-UC03` [P1] Mapper deletes an element that is still in use (ELM-R05, ELM-R06)
  - Given a visible node used by a way, when delete is requested, then the delete is rejected listing the ways
  - Given an unused visible node, when delete is requested, then it becomes invisible with tags cleared and history kept
- `ELM-UC04` [P2] Mapper builds a way from nodes created in the same batch (ELM-R08)
  - Given nodes created earlier in the same batch with negative placeholder ids, when the way references them, then the placeholders resolve to real ids
  - Given a way referencing 2001 nodes, when submitted, then the request is rejected
- `ELM-UC05` [P3] Editor re-creates a previously deleted element (ELM-R05)
  - Given an invisible node, when a create request reuses its id through the update path, then the element becomes visible again at a higher version

## changesets (CHG) - Changeset lifecycle - a changeset is created open, auto-extends its close time on activity, accepts bounded element counts and area, can only be edited by its owner, and auto-closes when idle.
- **Changeset**: id, user_id, created_at, closed_at, min_lat, max_lat, min_lon, max_lon, num_changes, tags
- **ChangesetComment**: id, changeset_id, author_id, body, visible
- **ChangesetSubscription**: changeset_id, user_id
- States Changeset: created -> open -> closed
- `CHG-R01` A new changeset starts open with an initial close time one hour ahead, and the creator is automatically subscribed to it.
- `CHG-R02` Every modification extends closed_at by one hour, but never beyond 24 hours after created_at.
- `CHG-R03` A changeset accepts at most 10000 element changes; once exceeded it is treated as closed even if closed_at is in the future.
- `CHG-R04` The changeset bounding box is expanded by each element written and rejected if its linear size exceeds the per-user API size limit.
- `CHG-R05` Only the user who created the changeset may modify its tags, and only while it is open.
- `CHG-R06` Duplicate tag keys inside a changeset are forbidden.
- `CHG-R07` Changeset tags are stored atomically with the changeset update in a single transaction.
- `CHG-R08` Comments on a changeset are visible to all readers; moderators may hide individual comments and hidden comments are excluded from default reads.
- `CHG-R09` Users and anonymous clients can query changesets filtered by bounding box, user, time range, open/closed status and id list.
- `CHG-R10` Changesets of a user who is not public are only visible to that user themselves.
- `CHG-R11` Changeset element counters track created, modified and deleted nodes, ways and relations separately per type.

**Stories:**
- `CHG-UC01` [P1] Mapper opens a changeset and uploads elements over time (CHG-R01, CHG-R02, CHG-R03)
  - Given a mapper creating a changeset, when the first element is uploaded, then closed_at is set about one hour ahead
  - Given an idle changeset for over an hour, when a new upload arrives, then the changeset is treated as closed and the upload is rejected
- `CHG-UC02` [P1] Mapper edits changeset tags before finishing (CHG-R05, CHG-R06, CHG-R07)
  - Given an open changeset owned by the mapper, when tags are resubmitted, then tags are replaced atomically and the owner stays subscribed
  - Given a changeset owned by another user, when tags are updated, then the update is rejected
- `CHG-UC03` [P2] Researcher queries recent changes in an area (CHG-R09)
  - Given a bbox and time range, when changesets are listed, then only changesets intersecting the box and created within the window are returned, newest first
  - Given an open filter, when listing, then only changesets with a future close time and under the element limit are returned
- `CHG-UC04` [P2] Subscriber receives comment notifications on a changeset (CHG-R08, CHG-R01)
  - Given a user subscribed to a changeset, when a comment is added, then subscribers are notified and hidden comments are not shown by default
- `CHG-UC05` [P3] Mapper edits a changeset approaching the 24-hour cap (CHG-R02)
  - Given a changeset created 23 hours ago, when a new element arrives, then closed_at is clipped to created_at plus 24 hours rather than now plus one hour

## notes (NOT) - Map notes - anyone may report a problem at a coordinate, comments extend the discussion, notes transition open -> closed -> hidden with moderator control and subscription notifications.
- **Note**: id, latitude, longitude, status, closed_at, description, user_id, user_ip
- **NoteComment**: id, note_id, author_id, author_ip, body, event, visible
- **NoteSubscription**: note_id, user_id
- States Note: open -> closed -> open | open -> hidden | closed -> open
- `NOT-R01` A note is created at a coordinate inside world bounds and always gets an opening comment duplicating its description, atomically.
- `NOT-R02` Unauthenticated note creation is allowed but is blocked by ACL rules and moderation zones that restrict anonymous posting in the area.
- `NOT-R03` Any authenticated active user may close an open note or reopen a closed note; reopening a hidden note requires moderator rights.
- `NOT-R04` Commenting on a closed or hidden note is rejected; reopening requires the note to be closed or hidden.
- `NOT-R05` Hidden notes are excluded from all default reads; only moderators can read or reopen them.
- `NOT-R06` Notes closed more than a configurable number of days ago (default 7) are excluded from listings unless a closed parameter requests them.
- `NOT-R07` Note listing requires a bounding box whose area does not exceed the configured maximum request area.
- `NOT-R08` Every comment, close, reopen or hide event records an event type and notifies subscribers.
- `NOT-R09` Authenticated users who comment are automatically subscribed to the note; anonymous users cannot subscribe.
- `NOT-R10` Only moderators may delete (hide) a note; hiding sets status hidden without removing the record.

**Stories:**
- `NOT-UC01` [P1] Anonymous user reports a broken map feature (NOT-R01, NOT-R02)
  - Given valid coordinates and text, when an anonymous user creates a note, then the note is open and an opening comment exists
  - Given the coordinate falls inside an active moderation zone, when an anonymous user creates a note, then the request is rejected
- `NOT-UC02` [P1] Mapper discusses and closes a note (NOT-R03, NOT-R04, NOT-R08, NOT-R09)
  - Given an open note, when the author comments then closes it, then the note status is closed and subscribers were notified
  - Given a closed note, when anyone tries to comment, then the request is rejected
- `NOT-UC03` [P2] Moderator removes abusive notes (NOT-R05, NOT-R10)
  - Given a visible note, when a moderator deletes it, then it becomes hidden and invisible to non-moderators
  - Given a hidden note, when a regular user requests it, then it is reported as already deleted
- `NOT-UC04` [P2] Researcher searches notes by text and area (NOT-R06, NOT-R07)
  - Given a query text and bbox, when notes are searched, then open notes and notes closed within the window matching the text are returned
  - Given a bbox larger than the allowed area, when listing notes, then the request is rejected
- `NOT-UC05` [P3] Author reopens a note that was closed prematurely (NOT-R03, NOT-R04)
  - Given a closed note, when any authenticated user reopens it, then the note status returns to open and closed_at is cleared

## diary (DIA) - Diary entries - users publish titled markdown posts in a language, optionally geolocated, with comments, subscriptions and moderator hiding; private entries are visible only to their author.
- **DiaryEntry**: id, user_id, title, body, language_code, latitude, longitude, visible, body_format
- **DiaryComment**: id, diary_entry_id, user_id, body, visible
- **DiaryEntrySubscription**: diary_entry_id, user_id
- States DiaryEntry: visible -> hidden | hidden -> visible
- `DIA-R01` A diary entry requires a title of 1 to 255 characters and a body of 1 to 262144 characters, both free of control characters.
- `DIA-R02` Optional coordinates must be within latitude -90 to 90 and longitude -180 to 180.
- `DIA-R03` The entry language must be a known language; the author's default diary language is updated on each save.
- `DIA-R04` Only the author may update or hide their own entry; moderators may hide or unhide any entry or comment.
- `DIA-R05` Entries marked not visible are readable only by their author unless the reader is a moderator or administrator.
- `DIA-R06` The author is automatically subscribed to their entry's comments on creation.
- `DIA-R07` Comments from users whose accounts are not active or confirmed, or whose comments are hidden, are excluded from the visible comment list.
- `DIA-R08` Creating or updating an entry runs the author's spam check and can auto-suspend the account.
- `DIA-R09` Listings can be filtered by author, followed users, nearby users or language, and only include entries from active or confirmed accounts.

**Stories:**
- `DIA-UC01` [P1] User publishes a diary entry (DIA-R01, DIA-R03, DIA-R06, DIA-R08)
  - Given a valid title, body and language, when the user saves, then the entry is visible, the author is subscribed and their default language updates
  - Given an empty title, when saving, then the entry is rejected with a validation error
- `DIA-UC02` [P1] User writes a private entry (DIA-R05)
  - Given an entry with visible false, when another user lists entries, then it is excluded; when the author views it, then it appears
- `DIA-UC03` [P2] Reader comments on an entry and follows discussion (DIA-R07)
  - Given an entry, when a confirmed user comments, then the comment appears in the visible list and notifies subscribers
  - Given a comment from a suspended user, when the entry is shown, then that comment is hidden
- `DIA-UC04` [P2] Moderator removes abusive content (DIA-R04)
  - Given an abusive entry, when a moderator hides it, then only the author and moderators can still see it
  - Given a hidden entry, when the author edits it, then they may still update their own entry
- `DIA-UC05` [P3] Reader browses entries by language or followed users (DIA-R09)
  - Given a language filter, when listing the diary, then only entries in that language from active accounts are returned
  - Given the friends filter, when listing, then only entries by followed users appear

## traces (TRC) - GPX trace upload and lifecycle - users upload GPS tracks in several archive formats, choose trackable or identifiable visibility, points are imported asynchronously, and only owners (or moderators/admins) can edit or delete.
- **Trace**: id, user_id, name, description, visibility, visible, inserted, size, timestamp, latitude, longitude, tags
- **Tracepoint**: id, gpx_id, latitude, longitude, altitude, timestamp, trackid
- States Trace: uploaded -> importing -> imported | uploaded -> deleted
- `TRC-R01` New uploads only accept the visibilities trackable or identifiable; legacy private and public values remain valid only for pre-existing traces.
- `TRC-R02` A trace cannot be changed back to a legacy visibility once it uses a current visibility.
- `TRC-R03` Uploads require a name of 1 to 255 characters and a description of at most 255 characters.
- `TRC-R04` The uploaded file must be a real GPX or supported archive (tar, zip, gzip, bzip2); content type is sniffed, not trusted from the extension.
- `TRC-R05` Accepted files are limited to a configured maximum number of track points during import.
- `TRC-R06` On upload the trace is stored with inserted false and a background job imports points, computes bounds, size and preview images.
- `TRC-R07` Import replaces all existing trace points for the trace and marks it inserted only when at least one point was parsed.
- `TRC-R08` Only the owner may update metadata or delete a trace; moderators and administrators may also delete.
- `TRC-R09` Deletion is a soft delete - the visible flag is cleared and asynchronous destruction removes the record and files.
- `TRC-R10` Public listings show traces with public or identifiable visibility; owners additionally see their own trackable traces.
- `TRC-R11` The visibility chosen on upload is remembered as the user's default trace visibility preference.

**Stories:**
- `TRC-UC01` [P1] User uploads a GPX track (TRC-R01, TRC-R04, TRC-R06, TRC-R11)
  - Given a valid GPX file and trackable visibility, when uploaded, then the trace is stored unimported and a background import is scheduled
  - Given visibility private on a new upload, when submitted, then the request is rejected
- `TRC-UC02` [P1] Owner edits trace metadata after import (TRC-R02, TRC-R08, TRC-R03)
  - Given an owned trace, when the owner changes description and tags, then the update succeeds and visibility may move between current values
  - Given a trace owned by someone else, when a user tries to edit, then access is forbidden
- `TRC-UC03` [P1] Owner deletes a trace (TRC-R09)
  - Given an owned trace, when deleted, then it immediately disappears from listings and is destroyed asynchronously
- `TRC-UC04` [P2] Visitor browses public tracks (TRC-R10)
  - Given anonymous access, when listing traces, then only visible traces with public or identifiable visibility appear
  - Given a logged-in owner, when listing all traces, then their own trackable traces also appear
- `TRC-UC05` [P2] System imports a large track file (TRC-R05, TRC-R07)
  - Given a GPX with many points, when import runs, then points are bulk-inserted in slices, bounds and preview images are generated and inserted becomes true
  - Given a file with zero usable points, when import finishes, then the trace remains not inserted

## users (USR) - User accounts and moderation - account status is a state machine from pending through active/confirmed to suspended/deleted, roles grant moderator/administrator powers, and moderator blocks restrict API access until expiry or revocation.
- **User**: id, email, display_name, status, data_public, terms_agreed, created_at
- **UserRole**: user_id, role
- **UserBlock**: id, user_id, creator_id, reason, ends_at, needs_view, deactivates_at, revoker_id
- **UserMute**: user_id, muted_user_id
- States User: pending -> active -> confirmed -> active | pending -> suspended -> active | any -> deleted
- `USR-R01` A new account starts pending; activation moves it to active and email confirmation moves pending, active or suspended accounts to confirmed.
- `USR-R02` Confirmed accounts can be unconfirmed back to active, re-enabling spam scoring.
- `USR-R03` Suspension is allowed from pending, active or confirmed and returns to active on unsuspend; suspending closes the user's open issues.
- `USR-R04` Only users in active or confirmed status count as active for write permissions; pending and suspended users are read-only.
- `USR-R05` Map writes additionally require the user to have agreed to the current terms.
- `USR-R06` After each save a non-confirmed user's spam score is evaluated and the account is auto-suspended when it exceeds the configured threshold.
- `USR-R07` Moderator and administrator powers come from user role assignments created only by administrators.
- `USR-R08` A user block requires a moderator creator, a reason of at most 10000 characters, an end time and a configured duration period.
- `USR-R09` A block flagged needs_view requires moderator review, forbids a deactivation date and stays active until revoked.
- `USR-R10` A block is active while it needs review or its end time is in the future; revoking sets end and deactivation to now, clears needs_view and records the revoking moderator.
- `USR-R11` Any active block makes authenticated API calls fail with forbidden, including a distinct error for zero-hour blocks.
- `USR-R12` Only moderators or administrators may create or revoke blocks; a moderator may update only blocks they created, revoked or that are active.

**Stories:**
- `USR-UC01` [P1] New user registers and confirms email (USR-R01, USR-R04)
  - Given a new registration, when the account is activated then email-confirmed, then status is confirmed and write permissions are granted
  - Given a pending account, when it calls a write endpoint, then access is denied
- `USR-UC02` [P1] System auto-suspends a spammy account (USR-R06, USR-R03)
  - Given a non-confirmed user whose spam score exceeds the threshold after a save, when the check runs, then the account is suspended and open issues are closed
- `USR-UC03` [P1] Moderator blocks an abusive mapper (USR-R08, USR-R09, USR-R11, USR-R12)
  - Given a moderator, when they create a block with a duration, then the user cannot call the API until ends_at and the block appears in their received list
  - Given a blocked user, when they authenticate to the API, then requests fail with forbidden
- `USR-UC04` [P2] Moderator revokes a mistaken block (USR-R10)
  - Given an active block, when a moderator revokes it, then ends_at and deactivates_at become now, needs_view clears and the revoker is recorded
  - Given a needs_view block, when revoked, then the user regains API access immediately
- `USR-UC05` [P3] Administrator grants moderator role (USR-R07)
  - Given an administrator, when a user role is created for a user, then that user gains moderator abilities such as hiding notes and diary entries

## Non-functional
- `NF01` Map element writes are transactional - element state, history record, tags and changeset counters commit or roll back together.
- `NF02` Element and changeset counters can drift; readers fall back to counting history rows to report accurate change totals.
- `NF03` Large trace imports run asynchronously with points bulk-inserted in slices of 1000.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openstreetmap/openstreetmap-website at commit 7996d5b3c18425274bfd8150932390f01823417c on branch master.
- `A02` OAuth scopes are summarized as capabilities (write_map, write_notes, write_gpx, read_gpx, write_prefs, consume_messages, send_messages, write_changeset_comments, write_redactions, write_blocks, read_prefs) rather than exhaustively enumerated.
- `A03` Frontend controllers for HTML pages are covered only where they enforce business rules shared with the API.

## Constraints
- **team**: OpenStreetMap Foundation plus volunteer core developers
- **deadline**: na: continuously deployed community service
- **budget_monthly**: na: open-source project operated by the OSMF and mirror operators
- **infra_allowed**: ['PostgreSQL with PostGIS (required)', 'Memcached', 'nginx', 'osm2pgsql for bulk planet imports', 'Ruby on Rails + Puma']
- **infra_forbidden**: ['MySQL-only persistence', 'MongoDB', 'proprietary hosted control plane']

## Technical plan
- **language**: Ruby on Rails monolith serving API 0.6, web UI and diary/notes/traces controllers
- **database**: PostgreSQL + PostGIS for nodes, ways, relations, notes, diary, traces and users
- **cache**: Memcached for sessions, blocks and hot lookups
- **import**: osm2pgsql and osm2pgsql-based bulk importers for planet/minutely diffs
- **frontend**: MapLibre GL JS map UI plus ERB/JS assets
- **auth**: Doorkeeper OAuth2 provider plus session login
- `D01` Model map data as versioned nodes, ways and relations uploaded inside atomic changesets
  - because: ELM/CHG rules require optimistic versioning, per-element history and transactional multi-element edits
  - rejected: unversioned CRUD or per-element independent commits
  - accepted_loss: every edit bumps versions and history tables grow fast
  - revisit_when: storage or replication cost of full history becomes dominant
- `D02` Process GPX trace uploads asynchronously with bulk point inserts
  - because: TRC/NF03 rules require large imports not to block requests; points insert in 1000-row slices
  - rejected: synchronous trace parsing in the request
  - accepted_loss: traces appear after a delay and import failures need status tracking
  - revisit_when: import latency or failure observability becomes a user-facing problem
- `D03` Keep a single Rails monolith for API and site instead of splitting services
  - because: USR/NOT/DIA rules share user state, moderation and blocking logic across controllers
  - rejected: separate microservices per feature area
  - accepted_loss: all features deploy together and scale as one unit
  - revisit_when: a subsystem (e.g. traces or notes) needs independent scaling
- `D04` Implement moderation as role-gated hiding flags rather than deletion
  - because: NOT/DIA/TRC/USR rules require reversible hiding of notes, diary entries and comments
  - rejected: hard delete on moderation action
  - accepted_loss: hidden content remains in storage and queries must filter it
  - revisit_when: legal takedown requirements demand physical removal

## Data model
- **Changeset**: id, user_id, created_at, closed_at, min_lat, max_lat, min_lon, max_lon, num_changes, tags
  - user_id -> User (many-to-one)
  - changeset_id -> ChangesetComment (one-to-many)
  - changeset_id -> Node (one-to-many)
  - changeset_id -> Way (one-to-many)
  - changeset_id -> Relation (one-to-many)
  - changeset_id -> OldElement (one-to-many)
- **ChangesetComment**: id, changeset_id, author_id, body, visible
  - changeset_id -> Changeset (many-to-one)
  - author_id -> User (many-to-one)
- **ChangesetSubscription**: changeset_id, user_id
  - changeset_id -> Changeset (many-to-one)
  - user_id -> User (many-to-one)
- **DiaryEntry**: id, user_id, title, body, language_code, latitude, longitude, visible, body_format
  - user_id -> User (many-to-one)
  - diary_entry_id -> DiaryComment (one-to-many)
  - diary_entry_id -> DiaryEntrySubscription (one-to-many)
- **DiaryComment**: id, diary_entry_id, user_id, body, visible
  - diary_entry_id -> DiaryEntry (many-to-one)
  - user_id -> User (many-to-one)
- **DiaryEntrySubscription**: diary_entry_id, user_id
  - diary_entry_id -> DiaryEntry (many-to-one)
  - user_id -> User (many-to-one)
- **Node**: id, version, latitude, longitude, changeset_id, visible, timestamp, tags
  - changeset_id -> Changeset (many-to-one)
- **Way**: id, version, node_refs, changeset_id, visible, timestamp, tags
  - changeset_id -> Changeset (many-to-one)
  - node_refs -> Node (many-to-many)
- **Relation**: id, version, members, changeset_id, visible, timestamp, tags
  - changeset_id -> Changeset (many-to-one)
- **OldElement**: element_id, version, changeset_id, visible, timestamp
- **Note**: id, latitude, longitude, status, closed_at, description, user_id, user_ip
  - user_id -> User (many-to-one)
  - note_id -> NoteComment (one-to-many)
  - note_id -> NoteSubscription (one-to-many)
- **NoteComment**: id, note_id, author_id, author_ip, body, event, visible
  - note_id -> Note (many-to-one)
  - author_id -> User (many-to-one)
- **NoteSubscription**: note_id, user_id
  - note_id -> Note (many-to-one)
  - user_id -> User (many-to-one)
- **Trace**: id, user_id, name, description, visibility, visible, inserted, size, timestamp, latitude, longitude, tags
  - user_id -> User (many-to-one)
  - gpx_id -> Tracepoint (one-to-many)
- **Tracepoint**: id, gpx_id, latitude, longitude, altitude, timestamp, trackid
  - gpx_id -> Trace (many-to-one)
- **User**: id, email, display_name, status, data_public, terms_agreed, created_at
  - user_id -> UserRole (one-to-many)
  - user_id -> UserBlock (one-to-many)
  - muted_user_id -> UserMute (many-to-many)
  - user_id -> DiaryEntry (one-to-many)
  - user_id -> Note (one-to-many)
  - user_id -> Trace (one-to-many)
  - user_id -> Changeset (one-to-many)
- **UserRole**: user_id, role
  - user_id -> User (many-to-one)
- **UserBlock**: id, user_id, creator_id, reason, ends_at, needs_view, deactivates_at, revoker_id
  - user_id -> User (many-to-one)
  - creator_id -> User (many-to-one)
  - revoker_id -> User (many-to-one)
- **UserMute**: user_id, muted_user_id
  - user_id -> User (many-to-one)
  - muted_user_id -> User (many-to-one)

## Contracts
- Contract `osm_api_diff_upload` [http] changesets -> map-elements (CHG-R01, CHG-R02, CHG-R03, CHG-R04, CHG-R05, CHG-R06, CHG-R07, CHG-R08, CHG-R09, CHG-R10, CHG-R11, ELM-R01, ELM-R02, ELM-R03, ELM-R04, ELM-R05, ELM-R06, ELM-R07, ELM-R08, ELM-R09, ELM-R10, ELM-R11, ELM-R12)
- Contract `element_read_api` [http] map-elements -> changesets -> notes (ELM-R01, ELM-R02, ELM-R03, ELM-R04, ELM-R05, ELM-R06, ELM-R07, ELM-R08, ELM-R09, ELM-R10, ELM-R11, ELM-R12, CHG-R01, CHG-R02, NOT-R01, NOT-R02)
- Contract `note_lifecycle` [http] notes -> users -> map-elements (NOT-R01, NOT-R02, NOT-R03, NOT-R04, NOT-R05, NOT-R06, NOT-R07, NOT-R08, NOT-R09, NOT-R10, USR-R01, USR-R02, USR-R03, USR-R04, USR-R05, USR-R06, USR-R07, USR-R08, USR-R09, USR-R10, USR-R11, USR-R12)
- Contract `diary_and_comments` [http] diary -> users (DIA-R01, DIA-R02, DIA-R03, DIA-R04, DIA-R05, DIA-R06, DIA-R07, DIA-R08, DIA-R09, USR-R01, USR-R02, USR-R03)
- Contract `gpx_upload_import` [job] traces -> traces -> users (TRC-R01, TRC-R02, TRC-R03, TRC-R04, TRC-R05, TRC-R06, TRC-R07, TRC-R08, TRC-R09, TRC-R10, TRC-R11, USR-R01, USR-R02)
  - idempotency: trace import is keyed by trace id; re-importing the same GPX updates rather than duplicates points
  - on_failure: failed import marks the trace not inserted/hidden and notifies the owner; partial slices are rolled back
- Contract `user_block_moderation` [http] users -> notes -> diary -> traces -> map-elements (USR-R01, USR-R02, USR-R03, USR-R04, USR-R05, USR-R06, USR-R07, USR-R08, USR-R09, USR-R10, USR-R11, USR-R12, NOT-R01, NOT-R02, DIA-R01, TRC-R01)

---
Gate status: OK
