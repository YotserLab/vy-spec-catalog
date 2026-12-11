# Spec (generated; do not edit)

**Federated social reading platform where users track books on shelves, review and rate them, follow other readers, and share activity across the fediverse via ActivityPub.**  (size L)

**Users:** admin: Instance operator who moderates reports, manages automod rules, blocklists, connectors and federation settings; user: Registered reader who shelves books, tracks reading progress, writes reviews, follows others and curates lists; visitor: Unauthenticated reader of public profiles, shelves, lists, statuses and book pages; remote_user: Federated actor from another instance whose books, statuses and relationships arrive via signed activities

**Scope:** local accounts with email confirmation, sessions, profiles, preferences and federated identity; book catalog with works, editions, authors, external data connectors, deduplication and covers; shelves including four non-editable reading-status shelves, custom shelves and privacy; reading progress via readthroughs, progress updates and annual goals; statuses: comments, quotations, reviews, ratings, boosts, favourites and generated notes with four privacy levels; social graph: follows, follow requests, blocks and groups; curated book lists with curation modes, approval workflow and embedding; reports, automod, blocklists and per-user notification center; ActivityPub federation with signed inbox/outbox, remote object caching, moves and a federation kill-switch

**Out of scope:** client-side template and JavaScript rendering details beyond server behaviour; email template contents and delivery provider configuration; database schema internals, caching layers and Celery queue configuration; import formats detail (CSV, StoryGraph, Goodreads) beyond job-level behaviour; read-it-later service integrations (Readwise) beyond sync triggers; ActivityPub wire format and JSON-LD context definitions

## accounts (ACC) - Local and federated user accounts, registration, sessions, profiles, preferences, deletion and account migration.
- **User**: id, username, localname, email, password_hash, local, is_active, key_pair, inbox, shared_inbox, remote_id, last_active_date, manually_approves_followers, moved_to, preferred_timezone, preferred_language, show_goal
- **Session**: session_key, user_id, created_date
- States User: active -> deactivated ; active -> moved | deleted
- `ACC-R01` Local users register with a unique username, email and password; the email receives a confirmation code before full use.
- `ACC-R02` A local account has a validated localname used in its local path, separate from the login username.
- `ACC-R03` Only local users can authenticate with password sessions; federated remote users are stubs and never log in.
- `ACC-R04` Sessions are tracked per user and removed on logout or when the underlying session expires.
- `ACC-R05` User activity refreshes last_active_date, which drives suggestions and directory ordering.
- `ACC-R06` Profiles carry a display name, summary, location-style fields, avatar and preview images; avatar alt text includes the username.
- `ACC-R07` Preferences include preferred timezone, preferred language and whether the annual reading goal is shown.
- `ACC-R08` The manually_approves_followers flag decides whether incoming follow requests need manual approval or auto-accept.
- `ACC-R09` Local users own an ActivityPub key pair, inbox and shared inbox used to sign and receive federation.
- `ACC-R10` Remote users are identified by remote_id with username normalized to name@domain form when needed.
- `ACC-R11` Deleting an account anonymizes it by replacing the email with a generated deleted.user address and clearing personal fields.
- `ACC-R12` Account migration via Move requires the target account to list the source in its alsoKnownAs; on success moved_to is set and the move is broadcast.
- `ACC-R13` Users with the moderate_user permission can edit and act on other users' accounts as administrators.

**Stories:**
- `ACC-UC01` [P1] Visitor registers a local account and confirms email (ACC-R01, ACC-R02, ACC-R03)
  - Given a valid registration, when submitted, then a confirmation email with a code is sent
  - Given the code, when confirmed, then the user can log in with username and password
  - Given a taken username or email, when registering, then the request is rejected
- `ACC-UC02` [P1] User updates profile and preferences (ACC-R06, ACC-R07, ACC-R08)
  - Given a logged-in user, when they set display name, bio, avatar and timezone, then the profile reflects them
  - Given manually_approves_followers enabled, when someone follows, then a request is created instead of an immediate follow
- `ACC-UC03` [P2] User deletes their account (ACC-R11)
  - Given a user, when they delete the account, then the email is anonymized and personal data cleared while public content attribution remains
- `ACC-UC04` [P3] User migrates account to another server (ACC-R12)
  - Given the target lists the source in alsoKnownAs, when the move is processed, then moved_to points to the new remote_id and followers are notified
  - Given the target does not list the source, when the move is attempted, then it is denied

## books (BOK) - Book catalog model (works, editions, authors), external data connectors, deduplication/merging, covers, series and popularity.
- **Work**: id, remote_id, title, sort_title, subtitle, description, languages, subjects, authors, cover, first_published_date, popularity_count, lccn, connector_id, last_edited_by
- **Edition**: id, remote_id, title, isbn_10, isbn_13, oclc_number, pages, physical_format, publishers, parent_work_id, edition_rank
- **Author**: id, remote_id, name, aliases
- **Connector**: id, identifier, priority, connector_file, api_key, active, deactivation_reason, most_recent_success, most_recent_error
- `BOK-R01` The catalog distinguishes Author, Work (the abstract book) and Edition (a specific publication); a Work groups one or more Editions.
- `BOK-R02` Each Work picks a default edition by highest edition_rank; author-specific edition lookup falls back when the default lacks the author.
- `BOK-R03` Editions carry validated ISBN-10 and ISBN-13 identifiers when present, plus OCLC number, page count, physical format and publishers.
- `BOK-R04` Book metadata is sourced from external connectors (library APIs) tried in priority order; connector failures are tolerated and logged on the connector record.
- `BOK-R05` Connector records track active flag, deactivation reason and most recent success/error timestamps for operators.
- `BOK-R06` Deduplication keys such as ISBN, ASIN, OpenLibrary and library keys identify duplicate records across sources.
- `BOK-R07` Merging a duplicate redirects it to the canonical record while preserving shelves, lists and statuses that referenced it.
- `BOK-R08` Covers are uploaded images with alt text; generated preview images are produced asynchronously for rated books.
- `BOK-R09` A Work's popularity_count increments when a readthrough is created and decrements when it is deleted.
- `BOK-R10` Users can edit book metadata manually; the last editor is recorded on the record.
- `BOK-R11` Authors are first-class entities with aliases, linkable to works and editions independently of connector data.
- `BOK-R12` Works and editions federate as ActivityPub objects with remote_id URIs; remote catalog items are cached locally.
- `BOK-R13` Series membership and external file links attach ordered metadata to works and editions.

**Stories:**
- `BOK-UC01` [P1] User searches for a book and it is added to the catalog (BOK-R01, BOK-R03, BOK-R04, BOK-R06)
  - Given a title search, when results return, then matching works/editions from connectors and local DB are shown by priority
  - Given an ISBN, when searched, then the matching edition is found or created with validated identifiers
  - Given a connector is down, when searching, then other connectors still return results
- `BOK-UC02` [P1] Duplicate book records are merged (BOK-R06, BOK-R07)
  - Given two records sharing a dedup key, when merged, then references point to the canonical record
  - Given a book on a user's shelf, when its edition is merged, then the shelf entry survives
- `BOK-UC03` [P2] User edits book metadata and adds a cover (BOK-R08, BOK-R10, BOK-R11)
  - Given a book page, when the user edits title or authors, then changes persist with last_edited_by recorded
  - Given a cover upload, when saved, then alt text is required for accessibility and previews regenerate on rating changes
- `BOK-UC04` [P3] Admin manages connectors (BOK-R04, BOK-R05)
  - Given a failing connector, when it errors repeatedly, then its deactivation reason and timestamps are visible to admins
  - Given a deactivated connector, when searching, then it is skipped until reactivated

## shelves (SHF) - Per-user bookshelves including four non-editable reading-status shelves, custom shelves, privacy and federation as collections.
- **Shelf**: id, remote_id, name, identifier, description, user_id, editable, privacy, books
- **ShelfBook**: id, shelf_id, book_id, user_id, shelved_date
- States Shelf: active -> deleted
- States ShelfBook: shelved -> removed
- `SHF-R01` Every new user automatically gets four non-editable default shelves with identifiers to-read, reading, read and stopped-reading.
- `SHF-R02` Custom shelves have a name up to 100 characters, an optional description up to 500 characters and their own privacy level.
- `SHF-R03` A shelf identifier is unique per user, derived from a slug of the name plus the record id.
- `SHF-R04` The same book cannot be placed twice on the same shelf; the join is unique per book and shelf.
- `SHF-R05` Moving a book between reading-status shelves removes it from the previous status shelf automatically.
- `SHF-R06` Shelving a book into a reading-status shelf updates or creates the active readthrough and can publish a generated status announcing the change.
- `SHF-R07` Default shelves can never be deleted; custom shelves can only be deleted when empty.
- `SHF-R08` Shelves federate as ordered collections and shelf items as collection items addressed to remote followers.
- `SHF-R09` Shelf privacy (public, unlisted, followers, direct) controls who can view its contents.
- `SHF-R10` Unshelving removes the shelf-book link and deactivates the book's active readthrough.
- `SHF-R11` Re-shelving into the same reading-status shelf is a no-op that does not duplicate entries or statuses.
- `SHF-R12` Shelf ordering of books is preserved by shelved date and explicit ordering.

**Stories:**
- `SHF-UC01` [P1] New user receives default shelves and shelves a book as to-read (SHF-R01, SHF-R04, SHF-R06, SHF-R11)
  - Given a new account, when created, then the four default shelves exist and cannot be deleted
  - Given a book, when shelved to to-read, then it appears once and optionally a 'wants to read' status is posted
  - Given the book already on to-read, when shelved again, then nothing duplicates
- `SHF-UC02` [P1] User moves a book from reading to read (SHF-R05, SHF-R06, SHF-R10)
  - Given a book on the reading shelf, when moved to read, then it leaves reading and the readthrough records finish
  - Given a book on a custom shelf, when unshelved, then only that shelf entry is removed
- `SHF-UC03` [P2] User creates a custom shelf with privacy (SHF-R02, SHF-R03, SHF-R07, SHF-R09)
  - Given a name and privacy, when the shelf is created, then it is editable and listable per its privacy
  - Given a non-empty custom shelf, when delete is attempted, then it is refused until emptied
- `SHF-UC04` [P3] Remote user views a public shelf (SHF-R08, SHF-R09)
  - Given a public shelf, when a remote instance fetches it, then its ordered book items are returned
  - Given a followers-only shelf, when a non-follower fetches it, then access is denied

## reading (RDT) - Reading progress tracking via readthroughs and progress updates, tied to shelf changes, plus the annual reading goal.
- **ReadThrough**: id, user_id, book_id, progress, progress_mode, start_date, finish_date, stopped_date, is_active
- **ProgressUpdate**: id, user_id, readthrough_id, progress, mode
- **AnnualGoal**: id, user_id, goal, year, privacy
- States ReadThrough: active -> finished | stopped ; finished -> active ; stopped -> active
- `RDT-R01` A readthrough records one user's progress through an edition with optional progress value in page or percent mode.
- `RDT-R02` Setting a finish or stopped date deactivates the readthrough; only one readthrough per user-book is active at a time.
- `RDT-R03` A database constraint forbids a finish date earlier than the start date.
- `RDT-R04` Creating a readthrough increments the parent work's popularity_count; deleting it decrements the count.
- `RDT-R05` Dates entered by the user are interpreted in their preferred timezone and stored in UTC.
- `RDT-R06` Shelving into a reading-status shelf deactivates existing active readthroughs and creates or updates one matching the new status.
- `RDT-R07` Shelving into to-read only deactivates active readthroughs without creating new date entries.
- `RDT-R08` Progress updates are separate timestamped entries appended to a readthrough.
- `RDT-R09` An annual goal declares books-to-read per year, is unique per user and year, and its visibility follows a privacy level.
- `RDT-R10` Readthroughs and progress updates are local-only records and are not federated to other instances.

**Stories:**
- `RDT-UC01` [P1] User starts reading a book and logs progress (RDT-R01, RDT-R02, RDT-R08)
  - Given a book shelved as reading, when the user enters progress, then a readthrough and progress updates exist
  - Given an active readthrough, when the user sets a finish date, then it becomes inactive
  - Given a finish date before start, when saved, then the constraint rejects it
- `RDT-UC02` [P1] Shelving changes drive readthrough state (RDT-R06, RDT-R07, RDT-R04)
  - Given an active readthrough, when the book moves to read, then the readthrough finishes and popularity_count reflects it
  - Given a finished book, when moved back to reading, then a new active readthrough is created
- `RDT-UC03` [P2] User sets a yearly reading goal (RDT-R09)
  - Given a goal of N books for the current year, when saved, then progress toward it is computed from finished readthroughs
  - Given a second goal for the same year, when saved, then it updates the existing one

## statuses (STA) - User-generated statuses: comments, quotations, reviews and ratings on books, boosts, favourites, generated notes, privacy and soft deletion.
- **Status**: id, remote_id, user_id, content, raw_content, content_warning, sensitive, privacy, published_date, edited_date, deleted, deleted_date, reply_parent_id, thread_id, local, ready
- **Comment**: status_id, book_id, reading_status, progress, progress_mode
- **Quotation**: status_id, book_id, quote, position, endposition
- **Review**: status_id, book_id, name, rating
- **Boost**: status_id, boosted_status_id, user_id
- **Favorite**: user_id, status_id
- **GeneratedNote**: status_id, book_id
- States Status: published -> edited -> deleted
- States Boost: active -> removed
- `STA-R01` Status is the base entity; comments, quotations, reviews, ratings, boosts and generated notes are single-table subtypes with distinct ActivityPub types.
- `STA-R02` Every status has a privacy level of public, unlisted, followers or direct; direct restricts visibility to mentioned users.
- `STA-R03` A status may carry a content warning (spoiler text) and a sensitive flag that marks media as needing a click-through.
- `STA-R04` Book statuses (comment, quotation, review) attach to a specific edition and can record the user's reading status on that book.
- `STA-R05` Comments optionally cite reading progress in page or percent mode; quotations store quote text plus start/end position.
- `STA-R06` A review may include a free-text name and a rating from 0.5 to 5; a rating-only subtype requires the numeric rating.
- `STA-R07` Replies link to a parent status and share its thread_id so conversations group together.
- `STA-R08` Deleting a status is a soft delete that clears user content, sets deleted and deleted_date, and federates a tombstone; boosts are hard-deleted instead.
- `STA-R09` A boost wraps another user's status; the same user cannot boost the same status twice.
- `STA-R10` A favourite is unique per user and status; un-favouriting removes the record.
- `STA-R11` Generated notes are system-created statuses announcing shelf changes like 'wants to read' or 'finished reading'.
- `STA-R12` Remote statuses are stored with local=false and remote_id; incoming activities for unknown objects may be ignored.
- `STA-R13` Statuses related to books the viewer has blocked are filtered out of feeds and profiles server-side.
- `STA-R14` Mentions of users, books and hashtags are parsed from content into separate reference fields.
- `STA-R15` Editing updates content and edited_date while preserving raw_content; reply parents keep their thread linkage.

**Stories:**
- `STA-UC01` [P1] User writes a review with rating for a book (STA-R01, STA-R04, STA-R06)
  - Given a book edition, when the user submits a review with rating 4.5, then a Review status is created visible per its privacy
  - Given a rating outside 0.5-5, when submitted, then validation rejects it
  - Given a rating-only post, when created, then it requires a numeric rating
- `STA-UC02` [P1] User comments on a book with progress citation (STA-R04, STA-R05, STA-R07)
  - Given a book and progress value, when the user comments, then the citation shows book title and position
  - Given a reply, when posted, then it joins the parent's thread
- `STA-UC03` [P1] User deletes their status (STA-R08)
  - Given a published status, when the author deletes it, then content is cleared, deleted flag set, and a tombstone federated
  - Given a boost, when deleted, then the boost record is removed entirely
- `STA-UC04` [P2] User boosts and favourites statuses (STA-R09, STA-R10)
  - Given a visible status, when boosted, then it appears on the user's profile and followers' feeds
  - Given an already boosted status, when boosted again, then no duplicate is created
  - Given a favourited status, when unfavourited, then the favorite record is removed
- `STA-UC05` [P2] Remote review arrives via federation (STA-R12, STA-R13, STA-R14)
  - Given a signed Create activity for a review, when processed, then the status is stored with remote_id and its mentions resolved
  - Given the book's author is blocked by the viewer, when the status would appear, then it is filtered

## relationships (REL) - Federated social graph: user follows and follow requests, blocks, groups and membership.
- **UserFollows**: id, user_subject_id, user_object_id, remote_id, status
- **UserFollowRequest**: id, user_subject_id, user_object_id, remote_id, status
- **UserBlocks**: id, user_subject_id, user_object_id, remote_id, status
- **Group**: id, remote_id, name, description, privacy, user_id
- **GroupMember**: id, group_id, user_id
- States UserFollowRequest: pending -> accepted | rejected
- States UserFollows: active -> removed
- States UserBlocks: active -> removed
- States Group: active -> deleted
- `REL-R01` A follow creates a UserFollows relationship between subject and object, federated as a Follow activity.
- `REL-R02` Following a local user with manually_approves_followers disabled auto-accepts; enabled creates a pending UserFollowRequest.
- `REL-R03` Accepting a follow request converts it into a UserFollows row and broadcasts an Accept to the remote origin.
- `REL-R04` Rejecting or deleting a pending request broadcasts a Reject to the requester when local.
- `REL-R05` A new follow request arriving for an already-followed user triggers an accept broadcast without changing local state.
- `REL-R06` Blocks are bidirectional: neither side can follow the other, and creating a block deletes any follows or requests in both directions.
- `REL-R07` Following a user who has blocked the requester is rejected with an integrity error in either direction.
- `REL-R08` Deleting an accepted follow sends a Reject activity to the remote object when applicable.
- `REL-R09` Groups have a name, description and privacy, are owned by a user, and gain members through GroupMember rows.
- `REL-R10` Group members can see followers-only and direct group content that non-members cannot.
- `REL-R11` A user's followers and following collections are exposed as federated ordered collections.

**Stories:**
- `REL-UC01` [P1] User follows another user and sees their statuses (REL-R01, REL-R02, REL-R11)
  - Given a target with auto-approve, when the user follows, then a UserFollows row exists immediately
  - Given a target requiring approval, when the user follows, then a pending request appears for the target
  - Given an approved request, when accepted, then the follow is active and an Accept was sent
- `REL-UC02` [P1] User blocks an abusive account (REL-R06, REL-R07, REL-R08)
  - Given a follow relationship, when the user blocks the target, then follows and requests in both directions are deleted
  - Given a blocked pair, when either tries to follow, then the operation is rejected
- `REL-UC03` [P2] Users collaborate in a private group (REL-R09, REL-R10)
  - Given a group with members, when a member posts a followers-only group list, then other members can see it and outsiders cannot
  - Given a user leaves the group, when they next view group content, then access is removed

## lists (LST) - Curated book lists owned by users or groups, with curation modes, ordered items, approval workflow and federation as collections.
- **List**: id, remote_id, embed_key, name, description, privacy, curation, group_id, user_id
- **ListItem**: id, book_list_id, edition_id, order, approved
- States List: active -> deleted
- States ListItem: pending -> approved ; approved -> removed
- `LST-R01` A list is a named collection of book editions with description, privacy level and optional owning group.
- `LST-R02` Curation mode is closed (owner only), open (anyone may add), curated (owner approves additions) or group (members curate).
- `LST-R03` Each list item references an edition with an explicit order position; a book may appear only once per list and each order is unique.
- `LST-R04` Unapproved items are treated as private (direct) until approved; approved items inherit the list's privacy.
- `LST-R05` List owners and members of the owning group can delete items; pending items do not appear in public collection views.
- `LST-R06` Lists federate as ActivityPub ordered collections and items as collection pages visible to permitted followers.
- `LST-R07` Every list has a UUID embed key enabling embeddable widgets of its contents.
- `LST-R08` Adding or removing items updates the parent list's updated timestamp.

**Stories:**
- `LST-UC01` [P1] User creates a curated reading list and adds books (LST-R01, LST-R02, LST-R03, LST-R04)
  - Given a name and curation mode, when the list is created, then it exists with its privacy
  - Given a book, when added, then it gets the next order position and appears once approved or immediately if open
  - Given curated mode, when a non-owner adds a book, then the item stays pending until approved
- `LST-UC02` [P2] Group members collaboratively curate a list (LST-R02, LST-R05)
  - Given a group-owned list, when a member adds or removes items, then changes apply for all members
  - Given a non-member, when they try to add an item, then it is rejected
- `LST-UC03` [P3] Remote user embeds or views a public list (LST-R06, LST-R07)
  - Given a public list, when fetched via its embed key or remote_id, then ordered approved items are returned
  - Given a followers-only list, when a non-follower fetches it, then access is denied

## federation (FED) - ActivityPub federation: signed inbox/outbox delivery, remote object resolution, account moves, federation kill-switch and scoped event handling.
- **Activity**: id, type, actor, object, received_at
- **RemoteObject**: remote_id, local_cache_id
- **Move**: id, user_id, object, origin, target_id
- **MoveUser**: move_id, user_id, target_id
- States Activity: received -> processed | rejected | ignored
- `FED-R01` Every federated object is addressed by a unique ActivityPub remote_id URI; local objects live under the instance base URL.
- `FED-R02` Inbound activities arrive at user inbox or shared inbox endpoints and must pass HTTP signature verification against the actor's public key.
- `FED-R03` The site-level disable_federation setting blocks federation send and receive paths when enabled.
- `FED-R04` Outbound activities are broadcast to followers' inboxes through asynchronous Celery tasks after local commit.
- `FED-R05` Remote objects referenced by activities are fetched and cached on demand; resolution failures are tolerated without blocking local state.
- `FED-R06` Deletes propagate as tombstone activities; undo activities remove the corresponding local record.
- `FED-R07` Account migration uses Move/MoveUser activities and requires the target's alsoKnownAs to reference the source account.
- `FED-R08` Remote users are represented with key pairs so their signatures can be verified; usernames normalize to name@domain.
- `FED-R09` The inbox handles Follow, Accept, Reject, Like, Announce, Flag, Create, Update, Delete, Undo, Move and collection activities.
- `FED-R10` Activities targeting unknown objects may be ignored rather than fetched, to bound federation crawl.
- `FED-R11` Each inbound activity type maps to a dedicated handler that validates the payload before mutating local state.
- `FED-R12` Blocked users cannot federate content to or from the blocking instance.

**Stories:**
- `FED-UC01` [P1] Local status is delivered to remote followers (FED-R01, FED-R04, FED-R06)
  - Given a public status, when created, then Create activities are queued to each follower inbox
  - Given a remote Undo, when received, then the local record is removed and a tombstone left if needed
- `FED-UC02` [P1] Remote follow request is received and approved (FED-R02, FED-R09, FED-R10)
  - Given a signed Follow activity, when received, then a follow request is created for the local target
  - Given the target approves, when processed, then an Accept is broadcast back to the origin inbox
- `FED-UC03` [P2] Remote book and review are ingested (FED-R05, FED-R10, FED-R11)
  - Given a Create activity for a remote work, when processed, then the object is fetched, cached and linked to its editions
  - Given the remote server is unreachable, when the object fetch fails, then local state is unchanged and the error is logged
- `FED-UC04` [P3] Admin disables federation on the instance (FED-R03)
  - Given disable_federation enabled, when federation paths run, then send and receive are blocked while local use continues

## moderation (MOD) - Trust and safety: user reports, automated moderation rules, email/IP blocklists and admin notifications.
- **Report**: id, remote_id, user_id, reported_user_id, note, statuses, links, resolved, allow_broadcast
- **ReportAction**: id, report_id, action
- **AutoMod**: id, string_match, flag_users, flag_statuses, created_by
- **EmailBlocklist**: id, domain, is_active
- **IPBlocklist**: id, address, is_active
- States Report: open -> resolved
- `MOD-R01` A report references a reported user optionally with a note, attached statuses and links.
- `MOD-R02` Reports against remote users are broadcast as Flag activities to the offender's public inbox only when the reporter opted in and the target is remote.
- `MOD-R03` Admins resolve reports; the resolved flag marks them handled and resolution actions are recorded.
- `MOD-R04` Automod rules match case-insensitive substrings against user fields or status content and automatically create reports for admins.
- `MOD-R05` Automod skips users and statuses that already have reports to avoid duplicates.
- `MOD-R06` Email-domain and IP blocklists maintained by admins reject or flag matching registrations and activity.
- `MOD-R07` Admin-relevant events such as reports, invite requests and link-domain flags generate notifications for administrators.

**Stories:**
- `MOD-UC01` [P1] User reports an abusive account (MOD-R01, MOD-R02, MOD-R07)
  - Given a target user and optional note, when the user reports, then a Report is created and admins are notified
  - Given a remote target and broadcast allowed, when reported, then a Flag activity is sent to their public inbox
  - Given a local target, when reported, then no federation broadcast occurs
- `MOD-UC02` [P2] Admin triages reports and resolves one (MOD-R03, MOD-R07)
  - Given open reports, when the admin reviews, then each shows reporter, target and attached content
  - Given a report, when the admin resolves it, then the resolved flag is set and the action recorded
- `MOD-UC03` [P3] Automod flags spam patterns automatically (MOD-R04, MOD-R05)
  - Given an automod rule string, when matching local content appears, then a report is auto-created for admins
  - Given an already-reported user, when the rule matches again, then no duplicate report is created

## notifications (NTF) - In-app notification center aggregating social, import, moderation, group and migration events per user.
- **Notification**: id, user_id, notification_type, related_user_id, related_status_id, related_report_id, read, created_date
- States Notification: unread -> read
- `NTF-R01` Notification types cover favourites, boosts, replies, mentions, tags, follows, follow requests, imports, list additions, reports, invites and group events.
- `NTF-R02` A notification is stored per recipient user with a type, optional related objects and a read flag.
- `NTF-R03` Social interactions such as favourites, boosts, replies, mentions and new followers generate notifications for the affected user.
- `NTF-R04` Administrative events such as reports, invite requests and suspicious link domains notify users with admin permissions.
- `NTF-R05` Group lifecycle events (invite, accept, join, leave, remove, privacy and name changes) notify group members.
- `NTF-R06` Import and export job completion notifies the requesting user.
- `NTF-R07` Account move events notify involved users so they can update their graphs.

**Stories:**
- `NTF-UC01` [P1] User sees who interacted with their content (NTF-R02, NTF-R03)
  - Given a status, when another user favourites or boosts it, then a notification is created for the author
  - Given a mention, when the status is created, then the mentioned user is notified
- `NTF-UC02` [P1] User reviews and clears notifications (NTF-R02)
  - Given unread notifications, when the user opens the notification center, then they are listed newest first with read state
  - Given a notification, when the user marks it read, then its read flag is set
- `NTF-UC03` [P2] Admin receives moderation notifications (NTF-R04, NTF-R07)
  - Given a new report, when created, then admin users receive a REPORT notification
  - Given a group event, when it occurs, then affected members are notified per type

## Non-functional
- `NF01` All datetimes are stored in UTC; user-entered dates are interpreted in the user's preferred timezone.
- `NF02` Federated and connector fetches run as asynchronous Celery tasks so external failures never block local writes.
- `NF03` Timeline, shelf and list queries paginate with bounded sizes and database indexes on privacy, thread and foreign keys.
- `NF04` Inbound federation requires valid HTTP signatures verified against the actor's public key.
- `NF05` Status and catalog HTML content fields are stored separately from raw text to allow safe rendering.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes bookwyrm-social/bookwyrm at commit 99ffe50c970826ea2398139cfecfe9658477e847 on branch main.
- `A02` Rating scale is 0.5 to 5 with up to two decimal places per the model validators.
- `A03` Readthroughs and progress updates are treated as local-only because the models define no ActivityPub serializer.

## Constraints
- **team**: upstream community (bookwyrm-social maintainers)
- **deadline**: na: community-driven federation project, no fixed delivery deadline
- **budget_monthly**: na: BSL-1.1 open-source project; instance costs borne by operators
- **infra_allowed**: ['postgresql', 'redis', 'celery workers', 'gunicorn/nginx', 'docker containers', 's3-compatible storage']
- **infra_forbidden**: ['mongodb', 'kafka', 'rabbitmq', 'elasticsearch']

## Technical plan
- **language**: Python on Django 5.2
- **persistence**: PostgreSQL via psycopg3
- **async**: Celery + Redis for federation delivery, connector fetches and scheduled jobs
- **federation**: ActivityPub with HTTP signatures, per-user and shared inboxes
- **frontend**: server-rendered Django templates with minimal progressive JS
- `D01` Federation uses ActivityPub activities addressed by remote_id URIs, verified by HTTP signatures
  - because: the platform is a federated social network; remote actors, objects and inboxes are first-class (FED-R01, FED-R02)
  - rejected: a centralized-only social graph
  - accepted_loss: signature verification, remote object caching and tombstone handling add complexity
  - revisit_when: federation is disabled or replaced by a different protocol
- `D02` Statuses are a single table with single-table subtypes (Comment, Quotation, Review, Boost, GeneratedNote)
  - because: feeds, threads, privacy filtering and federation share one query path (STA-R01, STA-R07)
  - rejected: separate tables per status subtype
  - accepted_loss: subtype fields share one wide row
  - revisit_when: subtype divergence makes the single table unwieldy
- `D03` All federated and connector fetches run as asynchronous Celery tasks
  - because: external failures must never block local writes (NF02, BOK-R04)
  - rejected: synchronous outbound federation in the request path
  - accepted_loss: eventual consistency between local state and remote delivery
  - revisit_when: delivery latency requirements tighten
- `D04` Four non-editable default shelves per user double as reading-status triggers that publish generated notes
  - because: shelving into reading/reading-status shelves drives readthroughs and statuses transactionally (SHF-R01, SHF-R06, RDT-R06)
  - rejected: a separate explicit 'update reading status' action
  - accepted_loss: shelf semantics are overloaded with progress tracking
  - revisit_when: users need statuses independent of shelves

## Data model
- **User**: id: uuid, username: string, localname: string, email: string, password_hash: string, local: bool, is_active: bool, key_pair: blob, inbox: url, shared_inbox: url, remote_id: url, last_active_date: date, manually_approves_followers: bool, moved_to: ref, preferred_timezone: string, preferred_language: string, show_goal: bool
  - user_id -> Session (one-to-many)
  - user_id -> Shelf (one-to-many)
  - user_id -> ReadThrough (one-to-many)
  - user_id -> AnnualGoal (one-to-many)
  - user_id -> Status (one-to-many)
  - user_subject_id -> UserFollows (one-to-many)
  - user_object_id -> UserFollows (one-to-many)
  - user_subject_id -> UserFollowRequest (one-to-many)
  - user_subject_id -> UserBlocks (one-to-many)
  - user_id -> Group (one-to-many)
  - user_id -> List (one-to-many)
  - user_id -> Notification (one-to-many)
  - user_id -> Move (one-to-many)
- **Session**: session_key: string, user_id: ref, created_date: timestamp
  - user_id -> User (many-to-one)
- **Work**: id: uuid, remote_id: url, title: string, sort_title: string, subtitle: string, description: text, languages: list, subjects: list, authors: list, cover: ref, first_published_date: date, popularity_count: int, lccn: string, connector_id: ref, last_edited_by: ref
  - authors -> Author (many-to-many)
  - connector_id -> Connector (many-to-one)
  - parent_work_id -> Edition (one-to-many)
  - book_id -> Comment (one-to-many)
  - book_id -> Quotation (one-to-many)
  - book_id -> Review (one-to-many)
  - book_id -> GeneratedNote (one-to-many)
- **Edition**: id: uuid, remote_id: url, title: string, isbn_10: string, isbn_13: string, oclc_number: string, pages: int, physical_format: string, publishers: list, parent_work_id: ref, edition_rank: int
  - parent_work_id -> Work (many-to-one)
  - book_id -> ShelfBook (one-to-many)
  - book_id -> ReadThrough (one-to-many)
  - book_id -> Comment (one-to-many)
  - book_id -> Quotation (one-to-many)
  - book_id -> Review (one-to-many)
  - book_id -> GeneratedNote (one-to-many)
  - edition_id -> ListItem (one-to-many)
- **Author**: id: uuid, remote_id: url, name: string, aliases: list
  - authors -> Work (many-to-many)
- **Connector**: id: uuid, identifier: string, priority: int, connector_file: string, api_key: string, active: bool, deactivation_reason: string, most_recent_success: timestamp, most_recent_error: string
  - connector_id -> Work (one-to-many)
  - connector_id -> Edition (one-to-many)
- **Shelf**: id: uuid, remote_id: url, name: string, identifier: string, description: text, user_id: ref, editable: bool, privacy: enum, books: list
  - user_id -> User (many-to-one)
  - shelf_id -> ShelfBook (one-to-many)
- **ShelfBook**: id: uuid, shelf_id: ref, book_id: ref, user_id: ref, shelved_date: date
  - shelf_id -> Shelf (many-to-one)
  - book_id -> Edition (many-to-one)
  - user_id -> User (many-to-one)
- **ReadThrough**: id: uuid, user_id: ref, book_id: ref, progress: decimal, progress_mode: enum, start_date: date, finish_date: date, stopped_date: date, is_active: bool
  - user_id -> User (many-to-one)
  - book_id -> Edition (many-to-one)
  - readthrough_id -> ProgressUpdate (one-to-many)
- **ProgressUpdate**: id: uuid, user_id: ref, readthrough_id: ref, progress: decimal, mode: enum
  - readthrough_id -> ReadThrough (many-to-one)
  - user_id -> User (many-to-one)
- **AnnualGoal**: id: uuid, user_id: ref, goal: int, year: int, privacy: enum
  - user_id -> User (many-to-one)
- **Status**: id: uuid, remote_id: url, user_id: ref, content: text, raw_content: text, content_warning: string, sensitive: bool, privacy: enum, published_date: timestamp, edited_date: timestamp, deleted: bool, deleted_date: timestamp, reply_parent_id: ref, thread_id: ref, local: bool, ready: bool
  - user_id -> User (many-to-one)
  - reply_parent_id -> Status (many-to-one)
  - thread_id -> Status (many-to-one)
  - status_id -> Comment (one-to-one)
  - status_id -> Quotation (one-to-one)
  - status_id -> Review (one-to-one)
  - status_id -> Boost (one-to-one)
  - status_id -> GeneratedNote (one-to-one)
  - status_id -> Favorite (one-to-many)
  - related_status_id -> Notification (one-to-many)
- **Comment**: status_id: ref, book_id: ref, reading_status: string, progress: decimal, progress_mode: enum
  - status_id -> Status (one-to-one)
  - book_id -> Edition (many-to-one)
- **Quotation**: status_id: ref, book_id: ref, quote: text, position: int, endposition: int
  - status_id -> Status (one-to-one)
  - book_id -> Edition (many-to-one)
- **Review**: status_id: ref, book_id: ref, name: string, rating: decimal
  - status_id -> Status (one-to-one)
  - book_id -> Edition (many-to-one)
- **Boost**: status_id: ref, boosted_status_id: ref, user_id: ref
  - status_id -> Status (one-to-one)
  - boosted_status_id -> Status (many-to-one)
  - user_id -> User (many-to-one)
- **Favorite**: user_id: ref, status_id: ref
  - user_id -> User (many-to-one)
  - status_id -> Status (many-to-one)
- **GeneratedNote**: status_id: ref, book_id: ref
  - status_id -> Status (one-to-one)
  - book_id -> Edition (many-to-one)
- **UserFollows**: id: uuid, user_subject_id: ref, user_object_id: ref, remote_id: url, status: enum
  - user_subject_id -> User (many-to-one)
  - user_object_id -> User (many-to-one)
- **UserFollowRequest**: id: uuid, user_subject_id: ref, user_object_id: ref, remote_id: url, status: enum
  - user_subject_id -> User (many-to-one)
  - user_object_id -> User (many-to-one)
- **UserBlocks**: id: uuid, user_subject_id: ref, user_object_id: ref, remote_id: url, status: enum
  - user_subject_id -> User (many-to-one)
  - user_object_id -> User (many-to-one)
- **Group**: id: uuid, remote_id: url, name: string, description: text, privacy: enum, user_id: ref
  - user_id -> User (many-to-one)
  - group_id -> GroupMember (one-to-many)
  - group_id -> List (one-to-many)
- **GroupMember**: id: uuid, group_id: ref, user_id: ref
  - group_id -> Group (many-to-one)
  - user_id -> User (many-to-one)
- **List**: id: uuid, remote_id: url, embed_key: uuid, name: string, description: text, privacy: enum, curation: enum, group_id: ref, user_id: ref
  - user_id -> User (many-to-one)
  - group_id -> Group (many-to-one)
  - book_list_id -> ListItem (one-to-many)
- **ListItem**: id: uuid, book_list_id: ref, edition_id: ref, order: int, approved: bool
  - book_list_id -> List (many-to-one)
  - edition_id -> Edition (many-to-one)
- **Activity**: id: uuid, type: string, actor: ref, object: ref, received_at: timestamp
- **RemoteObject**: remote_id: url, local_cache_id: ref
- **Move**: id: uuid, user_id: ref, object: ref, origin: url, target_id: ref
  - user_id -> User (many-to-one)
  - move_id -> MoveUser (one-to-many)
- **MoveUser**: move_id: ref, user_id: ref, target_id: ref
  - move_id -> Move (many-to-one)
  - user_id -> User (many-to-one)
- **Report**: id: uuid, remote_id: url, user_id: ref, reported_user_id: ref, note: text, statuses: list, links: list, resolved: bool, allow_broadcast: bool
  - user_id -> User (many-to-one)
  - reported_user_id -> User (many-to-one)
  - report_id -> ReportAction (one-to-many)
  - related_report_id -> Notification (one-to-many)
- **ReportAction**: id: uuid, report_id: ref, action: string
  - report_id -> Report (many-to-one)
- **AutoMod**: id: uuid, string_match: string, flag_users: bool, flag_statuses: bool, created_by: ref
  - created_by -> User (many-to-one)
- **EmailBlocklist**: id: uuid, domain: string, is_active: bool
- **IPBlocklist**: id: uuid, address: string, is_active: bool
- **Notification**: id: uuid, user_id: ref, notification_type: enum, related_user_id: ref, related_status_id: ref, related_report_id: ref, read: bool, created_date: timestamp
  - user_id -> User (many-to-one)
  - related_user_id -> User (many-to-one)
  - related_status_id -> Status (many-to-one)
  - related_report_id -> Report (many-to-one)

## Contracts
- Contract `activitypub_inbox` [http] fediverse instances -> federation (FED-R02, FED-R03, FED-R09, FED-R11)
  - idempotency: Each inbound activity type maps to a dedicated handler that validates the payload before mutating local state; unknown objects may be ignored (FED-R09, FED-R10, FED-R11)
- Contract `activitypub_outbox` [event] federation -> fediverse instances (FED-R04, FED-R05, FED-R06, FED-R07, FED-R12)
  - idempotency: Outbound activities are broadcast after local commit; tombstone deletes propagate as Delete activities (FED-R04, FED-R06)
  - on_failure: Delivery runs as Celery tasks; fetch and delivery failures are tolerated and do not block local state (FED-R04, FED-R05)
- Contract `connector_fetch` [job] books -> metadata connectors (BOK-R04, BOK-R05, BOK-R06, BOK-R07)
  - idempotency: Connectors are tried in priority order; dedup keys merge duplicates while preserving shelf and status references (BOK-R06, BOK-R07)
  - on_failure: Connector failures are tolerated and logged on the connector record with deactivation reason (BOK-R04, BOK-R05)
- Contract `notification_fanout` [event] relationships -> notifications (NTF-R01, NTF-R03, NTF-R04, NTF-R05)
  - idempotency: Notifications are stored per recipient with a read flag; repeated interactions create distinct records (NTF-R02, NTF-R03)
  - on_failure: na: in-process generation on the writing transaction; failures surface as request errors
- Contract `reader_ui` [screen] shelves -> browser clients (SHF-R09, STA-R02, STA-R13)
  - idempotency: na: server-rendered pages; privacy levels control visibility per request (SHF-R09, STA-R02)

---
Gate status: OK
