# Spec (generated; do not edit)

**Self-hosted ActivityPub microblogging server (Mastodon-compatible client API) that lets instances publish statuses, build social graphs and federate with the wider fediverse.**  (size L)

**Users:** admin: Instance operator who reviews signups, suspends accounts, manages emoji, relay and domain permissions; user: Local account holder who posts statuses, follows others, manages lists, filters and notifications; visitor: Unauthenticated reader of public timelines, tags, profiles and media; remote_account: Federated actor from another instance whose activities arrive via signed inbox deliveries

**Scope:** local account registration with admin-approved backlog, OAuth2 login and profile management; statuses with six visibility levels, content warnings, polls, scheduled posts, edits, boosts, favourites, bookmarks and pins; computed timelines (home, public, list, tag, favourites, notifications) with markers and websocket streaming; social graph: follows and follow requests, mutes, blocks, domain blocks, lists and keyword filters; media pipeline for images, audio, video and GIFs plus custom emoji, avatars, headers and remote media fetching; ActivityPub federation: signed inbox/outbox, remote object dereferencing, tombstones, account moves and relay subscriptions

**Out of scope:** client application UI details beyond the REST and streaming APIs; email notification templates and delivery internals beyond account recovery; search engine implementation details beyond query behaviour; deployment packaging, TLS certificates and database administration; ActivityPub wire format details and JSON-LD context definitions; mobile push notification payload formats beyond subscription management

## accounts (ACC) - Local account registration, login, profiles, suspension and account moves on a federated microblogging server.
- **Account**: id, username, display_name, note, note_raw, fields, locked, avatar_media_attachment_id, header_media_attachment_id, local, suspended_at, moved_to_uri, remote_url
- **User**: id, email, account_id, created_at
- **Application**: id, name, client_id, client_secret, redirect_uris
- States Account: active -> suspended -> active ; active -> moved | deleted
- `ACC-R01` Local registration is gated by a server flag; when closed, accounts can only be created through an admin invite.
- `ACC-R02` Registration requires a reason between configured minimum and maximum lengths when the instance requires one; the reason is visible to admins for approval.
- `ACC-R03` Registration is rate-limited per day per instance and a bounded backlog of pending signups can queue for admin approval.
- `ACC-R04` A username is required, unique per instance, lowercase, and contains only letters, numbers and underscores up to a maximum length.
- `ACC-R05` A password must meet a minimum entropy threshold; weak passwords are rejected at signup.
- `ACC-R06` Email must parse as a valid address and is required at registration; it is used for password recovery.
- `ACC-R07` An account profile allows a display name, a free-text note and up to a configured number of labelled profile fields.
- `ACC-R08` Custom CSS on profiles is only honoured when the instance explicitly enables it, capped at a configured length.
- `ACC-R09` Avatar and header images must be media attachments processed by the media pipeline; they are referenced by media ID, not raw upload.
- `ACC-R10` An account can toggle "locked" mode, which makes new followers require approval instead of being accepted automatically.
- `ACC-R11` Deleting a local account removes the user's personal data and can trigger an account move or tombstone; the username is not reusable immediately.
- `ACC-R12` Account move records the new remote URI so followers and mentions can be redirected to the new account.
- `ACC-R13` Instance admins can suspend and reactivate accounts; every admin action is recorded in an audit log.
- `ACC-R14` OAuth2 applications register with redirect URIs; users authorize scopes and access tokens can be listed and revoked.

**Stories:**
- `ACC-UC01` [P1] Visitor registers a new local account and logs in (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06)
  - Given registration is open, when a visitor submits valid username, email, password and reason, then an account is created
  - Given registration is closed, when a visitor submits the form, then registration is rejected without an invite
  - Given a weak password, when the visitor submits, then an error explains the password strength
- `ACC-UC02` [P1] User customizes profile and toggles locked mode (ACC-R07, ACC-R08, ACC-R09, ACC-R10)
  - Given a logged-in user, when they set a display name and note, then the profile shows them
  - Given custom CSS is disabled, when the user submits CSS, then it is ignored or rejected
  - Given an unlocked account, when the user enables locked mode, then new follows become requests
- `ACC-UC03` [P2] Admin reviews signup backlog and suspends an abusive account (ACC-R03, ACC-R13)
  - Given pending signups, when the admin opens the queue, then each shows the signup reason
  - Given an abusive account, when the admin suspends it, then its content is hidden and the action is logged
- `ACC-UC04` [P3] User deletes account and optionally moves it to another instance (ACC-R11, ACC-R12)
  - Given a user with an account, when they confirm deletion, then personal data is removed and followers get a tombstone or move
  - Given a move, when processed, then the old account points to the new URI

## statuses (STA) - Creation, editing, deletion, visibility and interaction of statuses (posts) with polls, media, mentions, tags and schedules.
- **Status**: id, uri, url, content, text, content_warning, visibility, language, created_at, edited_at, in_reply_to_id, boost_of_id, thread_id, poll_id, attachment_ids, tag_ids, mention_ids, emoji_ids, link_ids, flags
- **StatusEdit**: id, status_id, content, created_at
- **Poll**: id, options, votes, voters, multiple, hide_counts, expires_at
- **ScheduledStatus**: id, status, scheduled_at, processed_at
- States Status: published -> edited -> deleted
- States ScheduledStatus: scheduled -> published | cancelled
- States Poll: open -> closed | expired
- `STA-R01` A status must contain text, media or a poll; text plus content warning must not exceed the configured maximum character count.
- `STA-R02` A status can carry at most a configured number of media attachments (default six).
- `STA-R03` A poll requires between two and a configured maximum of non-empty options, each capped at a configured character length.
- `STA-R04` Poll options can be single or multiple choice, can hide vote counts until close, and local polls always have an expiry time.
- `STA-R05` A poll vote is recorded once per account; multiple-choice polls allow one vote per option; votes cannot change after the poll closes or expires.
- `STA-R06` Status visibility is one of public, unlocked, followers-only, mutuals-only or direct, defaulting to unlocked when unset.
- `STA-R07` Direct visibility restricts the status to mentioned recipients only.
- `STA-R08` Editing a published status creates a new StatusEdit entry preserving prior content and updates edited timestamp.
- `STA-R09` Deleting a status is a soft delete that clears user content, marks it deleted and federates a tombstone; replies remain visible.
- `STA-R10` A boost is a wrapper status referencing the boosted status; unboosting removes only the wrapper, never the original.
- `STA-R11` Favouriting and unfavouriting are idempotent toggles recorded per account.
- `STA-R12` Mentions, hashtags and custom emoji shortcodes are parsed from status text into separate references.
- `STA-R13` A reply references its parent and inherits the parent's thread identifier.
- `STA-R14` Scheduled statuses are created ahead of time, count against per-user total and daily caps, publish at their scheduled time, and can be cancelled before then.
- `STA-R15` Bookmarks are private per account and do not federate.

**Stories:**
- `STA-UC01` [P1] User posts a status with text and visibility (STA-R01, STA-R06, STA-R12)
  - Given text within limits, when the user posts with unlocked visibility, then the status appears on their profile
  - Given empty text without media or poll, when the user posts, then the request is rejected
  - Given text exceeding max chars, when the user posts, then an error reports the limit
- `STA-UC02` [P1] User creates a poll and followers vote (STA-R03, STA-R04, STA-R05)
  - Given two or more options, when the user posts a poll, then it is open until expiry
  - Given an open poll, when an account votes once, then counts update and a second identical vote does not double count
  - Given a closed poll, when an account votes, then the vote is rejected
- `STA-UC03` [P1] User edits then deletes their status (STA-R08, STA-R09)
  - Given a published status, when the user edits it, then an edit entry is kept and followers see the update
  - Given a published status, when the user deletes it, then content is cleared and a tombstone is federated
- `STA-UC04` [P2] User boosts and favourites remote statuses (STA-R10, STA-R11)
  - Given a visible status, when the user boosts it, then a wrapper appears on their profile and home timelines
  - Given a boosted status, when the user unboosts, then only the wrapper is removed
  - Given a status, when the user favourites it, then it appears in their favourites; un-favouriting removes it
- `STA-UC05` [P2] User schedules a status for later (STA-R14)
  - Given a future time within daily caps, when the user schedules, then the status publishes automatically at that time
  - Given a scheduled status, when the user cancels before the time, then it never publishes

## timelines (TIM) - Computed chronological feeds (home, public, list, tag, favourites, notifications) with pagination, markers and streaming.
- **Marker**: id, account_id, timeline, last_read_id, last_read_at
- `TIM-R01` Home timeline shows statuses from followed accounts, including their boosts, newest first, filtered by the viewer's permissions.
- `TIM-R02` Public timeline shows statuses with public or unlocked visibility that the viewer is allowed to see.
- `TIM-R03` List timeline shows statuses from accounts that are members of the viewer's list, respecting visibility rules.
- `TIM-R04` Tag timeline shows statuses tagged with a given hashtag, filtered by visibility and viewer permissions.
- `TIM-R05` Favourites and notifications are per-account timelines showing only the viewer's own data.
- `TIM-R06` Timelines paginate with since_id, max_id and min_id style cursors, defaulting to newest first with a bounded page size.
- `TIM-R07` Visibility is enforced on every timeline entry; followers-only, mutuals-only and direct statuses are excluded unless the viewer qualifies.
- `TIM-R08` Muted, blocked or domain-blocked accounts and filtered statuses are removed from timeline results server-side.
- `TIM-R09` A marker per timeline records the last read status so clients can resume where they left off.
- `TIM-R10` Streaming endpoints deliver new statuses over websocket for authenticated users on timelines they can access.

**Stories:**
- `TIM-UC01` [P1] User reads their home timeline and catches up via marker (TIM-R01, TIM-R06, TIM-R07, TIM-R09)
  - Given the user follows accounts, when they open home, then statuses from those accounts appear newest first
  - Given they read up to a status, when they return later, then the marker reflects the last read position
  - Given a followers-only status from a non-followed account, when timelines load, then it never appears
- `TIM-UC02` [P1] Visitor browses the public timeline (TIM-R02, TIM-R06, TIM-R07, TIM-R08)
  - Given no authentication, when the visitor opens public timeline, then only public/unlocked statuses are listed
  - Given an unauthenticated request, when fetching followers-only content, then it is absent
- `TIM-UC03` [P2] User reads a list timeline (TIM-R03, TIM-R07, TIM-R08)
  - Given a list with members, when the user opens its timeline, then only member statuses appear
  - Given a member is muted by the user, when the timeline loads, then that member's statuses are hidden
- `TIM-UC04` [P2] Authenticated client streams new statuses live (TIM-R10)
  - Given a valid token, when the client subscribes to home stream, then new eligible statuses arrive in real time
  - Given no token, when subscribing to a private stream, then the connection is rejected

## social-graph (SOC) - Follows and follow requests, account and domain mutes/blocks, user-curated lists, filters and notifications.
- **Follow**: id, uri, account_id, target_account_id, flags
- **FollowRequest**: id, uri, account_id, target_account_id, created_at
- **AccountMute**: id, account_id, target_account_id, notifications
- **AccountBlock**: id, account_id, target_account_id
- **DomainBlock**: id, account_id, domain
- **List**: id, title, owner_account_id, member_account_ids
- **Filter**: id, account_id, phrase, contexts, whole_word
- States Follow: active -> removed
- States FollowRequest: pending -> accepted | rejected | withdrawn
- States List: active -> deleted
- `SOC-R01` Following an unlocked local account creates an accepted follow immediately; following a locked or remote account creates a pending follow request.
- `SOC-R02` A follow carries flags for showing reblogs (default on) and notifying on new posts (default off).
- `SOC-R03` Unfollowing removes both an active follow and any pending request to the same target.
- `SOC-R04` A follow request is approved or rejected by the target account; approval converts it to a follow.
- `SOC-R05` An account can remove one of its own followers without their consent.
- `SOC-R06` A block is bidirectional: the blocker stops seeing the blocked account and the blocked account cannot see or interact with the blocker's content.
- `SOC-R07` A domain block applies the block to every account on that domain and hides their content from the blocker.
- `SOC-R08` A mute hides an account's statuses and notifications from the muter's timelines without notifying the muted account.
- `SOC-R09` Mutes and blocks cannot target the account itself, and cannot be applied to accounts already blocked in a conflicting way.
- `SOC-R10` A list is owned by one account, has a title, and holds member accounts whose statuses appear on its timeline.
- `SOC-R11` Lists can be renamed and deleted; deleting a list does not unfollow its members.
- `SOC-R12` A keyword filter hides matching statuses from chosen contexts such as home, public or notifications, optionally matching whole words only.
- `SOC-R13` Notifications are generated for favourites, boosts, replies, mentions and follow requests addressed to the account.
- `SOC-R14` Notification types can be muted individually per account so some events never notify.

**Stories:**
- `SOC-UC01` [P1] User follows an unlocked local account and sees its posts (SOC-R01, SOC-R02, SOC-R03)
  - Given an unlocked local target, when the user follows, then the follow is accepted immediately
  - Given an active follow, when the user unfollows, then the target's statuses leave the home timeline
  - Given a pending request, when the user unfollows, then the request is withdrawn
- `SOC-UC02` [P1] Locked account owner approves a follow request (SOC-R01, SOC-R04)
  - Given a pending request, when the owner approves, then it becomes a follow
  - Given a pending request, when the owner rejects, then the requester is not following
- `SOC-UC03` [P1] User blocks an abusive account (SOC-R06, SOC-R07, SOC-R09)
  - Given a target account, when the user blocks it, then both directions stop seeing each other's content
  - Given a blocked domain, when statuses from it arrive, then they are hidden from the blocker
- `SOC-UC04` [P2] User mutes an account and creates a list (SOC-R08, SOC-R10, SOC-R11)
  - Given a muted account, when timelines load, then its statuses and notifications are hidden
  - Given a list, when the user adds members, then their statuses appear on the list timeline
  - Given a list, when the user deletes it, then members remain followed
- `SOC-UC05` [P2] User configures a keyword filter and mutes notification types (SOC-R12, SOC-R13, SOC-R14)
  - Given a filter phrase, when matching statuses would appear in home, then they are hidden
  - Given muted notification type, when that event occurs, then no notification is created

## media (MED) - Media upload and processing pipeline for images, audio, video and GIFs, custom emoji, avatars/headers and remote media fetching.
- **MediaAttachment**: id, uri, url, type, remote_url, content_type, size, description, blurhash, thumbnail_uri, status_ids, avatar_of, header_of
- **Emoji**: id, uri, shortcode, image_uri, category
- `MED-R01` Media is uploaded via multipart request; the real content type is detected from file content, not only the extension.
- `MED-R02` Accepted types are image, audio, video and animated GIF variants, each bounded by configured local and remote size limits.
- `MED-R03` Thumbnails and blurhashes are generated asynchronously after upload, with thumbnail dimensions capped by configuration.
- `MED-R04` Each attachment can carry an accessibility description capped at a configured character length.
- `MED-R05` A media attachment can be attached to a status up to the per-status attachment limit, and reused as avatar or header.
- `MED-R06` Avatar and header media must be images and are served through the account profile.
- `MED-R07` Remote media referenced by federated statuses is fetched asynchronously from the remote URL; failures leave a stub rather than blocking the status.
- `MED-R08` Custom emoji are uploaded by instance admins, have a unique shortcode and category, and can be used in statuses by shortcode.
- `MED-R09` Media files are served publicly by URL without authentication; sensitive content is flagged at status level, not hidden by the file server.
- `MED-R10` Unattached orphaned media is pruned periodically by a background job, with dry-run reporting available to admins.
- `MED-R11` Emoji and media size limits differ between locally uploaded content and remotely fetched content.

**Stories:**
- `MED-UC01` [P1] User uploads an image and attaches it to a status (MED-R01, MED-R02, MED-R03, MED-R04, MED-R05)
  - Given an image file, when the user uploads it, then an attachment ID is returned and a thumbnail is generated
  - Given an attachment, when the user attaches it to a status within the limit, then it appears in the post
  - Given a file over the size limit, when uploaded, then the request is rejected
- `MED-UC02` [P1] User sets avatar and header from uploaded media (MED-R05, MED-R06)
  - Given image attachments, when the user selects them as avatar and header, then the profile shows them
  - Given a non-image attachment, when used as avatar, then it is rejected
- `MED-UC03` [P2] Remote status with remote media is displayed locally (MED-R07, MED-R09)
  - Given a federated status referencing remote media, when processed, then media is fetched and cached locally
  - Given the remote server is down, when the media fetch fails, then the status still exists without the image
- `MED-UC04` [P3] Admin uploads a custom emoji used in statuses (MED-R08, MED-R11)
  - Given an admin, when they upload an emoji image with a shortcode, then users can insert :shortcode: in statuses
  - Given a duplicate shortcode, when uploading, then it is rejected

## federation (FED) - ActivityPub federation layer: signed inbox/outbox delivery, remote object fetching, tombstones, follow negotiation and relay subscriptions.
- **Activity**: id, type, actor_uri, object_uri, received_at
- **Tombstone**: uri, deleted_at
- **Relay**: uri, inbox_uri, subscribed
- States Activity: received -> processed | rejected | failed
- `FED-R01` Every local object is published under a unique ActivityPub URI on the instance domain, separate from its public web URL.
- `FED-R02` Inbound activities arrive at actor inbox endpoints and must carry a valid HTTP signature from the claimed actor's public key.
- `FED-R03` Inbound activities from blocked accounts or blocked domains are rejected before processing.
- `FED-R04` Unknown or malformed activities are rejected with an error status and never partially applied.
- `FED-R05` Remote objects referenced by activities are fetched and cached locally; dereference failures are recorded as federation errors.
- `FED-R06` Outbound activities (create, update, delete, follow, boost, favourite) are signed and delivered to follower inboxes through a background queue.
- `FED-R07` Failed deliveries are retried with backoff; permanent failures mark the federation error without blocking local actions.
- `FED-R08` Deletes propagate as tombstones so remote copies are removed; undo activities remove the corresponding local record.
- `FED-R09` Follow and follow-request negotiation happens over federation: accepts and rejects are delivered back to the origin inbox.
- `FED-R10` Account moves are federated as Move activities so followers and mentions redirect to the new URI.
- `FED-R11` An instance can subscribe to a relay to receive public statuses from the wider fediverse into its public timeline.
- `FED-R12` Domain permission rules (allow, block, silence) filter inbound and outbound federation per remote domain.

**Stories:**
- `FED-UC01` [P1] Local status is delivered to remote followers (FED-R01, FED-R06, FED-R07)
  - Given a public status, when created, then a signed Create activity is queued to each follower inbox
  - Given a follower inbox is down, when delivery fails, then it retries and the local status is unaffected
- `FED-UC02` [P1] Remote follow request arrives and is approved (FED-R02, FED-R03, FED-R09)
  - Given a signed Follow activity, when received, then a follow request is created for the target account
  - Given the target is blocked locally, when the Follow arrives, then it is rejected
  - Given the owner approves, when processed, then an Accept is delivered back to the remote inbox
- `FED-UC03` [P2] Remote status referencing unknown objects is ingested (FED-R05, FED-R12)
  - Given a Create activity for a remote note, when processed, then the status and referenced objects are fetched and stored
  - Given the remote server is unreachable, when fetching fails, then a federation error is recorded and processing continues
- `FED-UC04` [P3] Admin configures relay and domain permissions (FED-R11, FED-R12)
  - Given a relay URI, when subscribed, then relayed public statuses appear in the public timeline
  - Given a domain block rule, when activities from that domain arrive, then they are rejected

## Non-functional
- `NF01` All timestamps are stored in UTC and rendered in the viewer's locale; identifiers are ULID-style sortable strings, not sequential integers.
- `NF02` Remote deliveries and media fetches are asynchronous through worker queues so federation failures never block local writes.
- `NF03` Timeline queries are paginated with bounded page sizes and database indexes on thread, remote URI and account foreign keys.
- `NF04` Inbound federation requires valid HTTP signatures verified against the actor's public key before any state change.
- `NF05` Media uploads validate real content type from file bytes, not the client-declared extension.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes codeberg.org/superseriousbusiness/gotosocial at commit 6870d981e1890f65a9132358492d973b1246d97a on branch main, since the historical github.com/superseriousbusiness/gotosocial repository now returns 404 and github.com/uniteddiversity/gotosocial is a stale March-2021 snapshot.
- `A02` Default configuration values cited (5000 status chars, 6 media files, 6 poll options, 50-char options, 300 scheduled total, 25 daily) come from internal/config/defaults.go and are operator-tunable.
- `A03` "unlocked" visibility is treated as the Mastodon-compatible default where public posts appear on home timelines only for followers and in lists.

## Constraints
- **team**: GoToSocial contributors (codeberg community project)
- **deadline**: na: self-hosted federated server without a delivery deadline
- **budget_monthly**: na: open-source project without paid hosting budget
- **infra_allowed**: ['single Go binary', 'PostgreSQL or SQLite via bun ORM', 'filesystem or S3-compatible object storage for media', 'reverse proxy terminating TLS']
- **infra_forbidden**: ['Kubernetes as a deployment requirement', 'Kafka or external message broker', 'microservices split across services', 'managed cloud services as a hard requirement']

## Technical plan
- **backend**: Go single binary exposing a Mastodon-compatible REST API, streaming API and ActivityPub endpoints
- **database**: bun ORM over PostgreSQL (pgdialect) or SQLite (sqlitedialect) selected by config
- **federation**: ActivityPub via HTTPSigned inbox/outbox; remote delivery and media fetch run on async worker queues (NF02)
- **media**: filesystem or S3-compatible object storage (MinIO) for attachments, avatars, headers and emoji
- **realtime**: websocket streaming for home/public/list timelines and notifications
- `D01` Model every federated object with a public ActivityPub URI plus ULID-style sortable local ids (NF01)
  - because: federation is the product core; remote actors address objects by URI while local queries stay index-friendly
  - rejected: sequential integer ids exposed as public identifiers or URI-less internal objects
  - accepted_loss: every entity carries both an id and a uri/url triple, increasing schema width
  - revisit_when: ActivityPub addressing requirements change or a second federation protocol is added
- `D02` Deliver outbound activities and fetch remote objects through asynchronous worker queues instead of synchronous remote calls
  - because: NF02 requires federation failures to never block local writes; FED-R06/R07 define signed delivery with backoff
  - rejected: synchronous HTTP delivery inside the request path
  - accepted_loss: remote state is eventually consistent; followers may see posts seconds late
  - revisit_when: latency requirements demand synchronous fan-out for specific activity types
- `D03` Authenticate inbound federation with per-actor HTTP signatures verified against the actor's public key (NF04)
  - because: remote instances have no local accounts; signature verification is the only trust anchor before any state change (FED-R02)
  - rejected: shared secrets, IP allowlists or unauthenticated inbox acceptance
  - accepted_loss: key fetching and rotation for remote actors adds a dereference dependency on the hot path
  - revisit_when: a WebFinger/actor-resolution cache redesign or signature algorithm changes require it
- `D04` Ship one Mastodon-compatible client API alongside the native ActivityPub surface
  - because: the vision targets existing fediverse clients; STA and TIM rules mirror Mastodon semantics such as visibility levels and cursors
  - rejected: a bespoke client protocol requiring new apps
  - accepted_loss: API compatibility surface must track Mastodon de-facto behavior, constraining internal refactors
  - revisit_when: the fediverse client ecosystem converges on a different API contract
- `D05` Support both PostgreSQL and SQLite through bun dialects for a single-binary self-hosted deployment (constraints.infra_allowed)
  - because: small instances want zero-dependency SQLite while larger ones need Postgres; bun abstracts both
  - rejected: PostgreSQL-only or a separate embedded mode
  - accepted_loss: queries must stay within the dialect intersection; SQLite loses some concurrency and features
  - revisit_when: a required query feature is only expressible in one dialect

## Data model
- **Account**: id, username, display_name, note, note_raw, fields, locked, avatar_media_attachment_id, header_media_attachment_id, local, suspended_at, moved_to_uri, remote_url
  - avatar_media_attachment_id -> MediaAttachment (many-to-one)
  - header_media_attachment_id -> MediaAttachment (many-to-one)
- **User**: id, email, account_id, created_at
  - account_id -> Account (many-to-one)
- **Application**: id, name, client_id, client_secret, redirect_uris
- **Activity**: id, type, actor_uri, object_uri, received_at
- **Tombstone**: uri, deleted_at
- **Relay**: uri, inbox_uri, subscribed
- **MediaAttachment**: id, uri, url, type, remote_url, content_type, size, description, blurhash, thumbnail_uri, status_ids, avatar_of, header_of
  - status_ids -> Status (many-to-many)
  - avatar_of -> Account (many-to-one)
  - header_of -> Account (many-to-one)
- **Emoji**: id, uri, shortcode, image_uri, category
- **Follow**: id, uri, account_id, target_account_id, flags
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **FollowRequest**: id, uri, account_id, target_account_id, created_at
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **AccountMute**: id, account_id, target_account_id, notifications
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **AccountBlock**: id, account_id, target_account_id
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **DomainBlock**: id, account_id, domain
  - account_id -> Account (many-to-one)
- **List**: id, title, owner_account_id
  - owner_account_id -> Account (many-to-one)
- **Filter**: id, account_id, phrase, contexts, whole_word
  - account_id -> Account (many-to-one)
- **Status**: id, uri, url, content, text, content_warning, visibility, language, created_at, edited_at, in_reply_to_id, boost_of_id, thread_id, poll_id, attachment_ids, tag_ids, mention_ids, emoji_ids, link_ids, flags
  - in_reply_to_id -> Status (many-to-one)
  - boost_of_id -> Status (many-to-one)
  - thread_id -> Status (many-to-one)
  - poll_id -> Poll (many-to-one)
- **StatusEdit**: id, status_id, content, created_at
  - status_id -> Status (many-to-one)
- **Poll**: id, options
- **ScheduledStatus**: id, status, scheduled_at, processed_at
  - status -> Status (many-to-one)
- **Marker**: id, account_id, timeline, last_read_id, last_read_at
  - account_id -> Account (many-to-one)

## Contracts
- Contract `activitypub_inbox_delivery` [http] remote fediverse instances -> federation (FED-R02, FED-R03, FED-R04, FED-R09)
  - idempotency: signature verification and blocked-actor checks run before any state change; malformed activities are rejected atomically (FED-R02 to FED-R04)
- Contract `outbound_activity_delivery` [queue] federation -> remote instance inboxes (FED-R06, FED-R07, FED-R08, FED-R10)
  - idempotency: activities carry unique URIs; retries with backoff are safe because receivers deduplicate by activity id
  - on_failure: failed deliveries retry with backoff; permanent failures are recorded as federation errors without blocking local actions (FED-R07)
- Contract `remote_object_dereference` [job] federation -> statuses -> media -> remote fediverse instances (FED-R05, FED-R12, MED-R07)
  - idempotency: fetched remote objects are cached locally by URI; refetches update the same record
  - on_failure: dereference failures are recorded as federation errors; statuses keep stubs and media leaves placeholders (FED-R05, MED-R07)
- Contract `client_api_reads` [http] api clients -> timelines -> statuses -> social-graph -> media (TIM-R01, TIM-R06, TIM-R07, TIM-R08, STA-R06)
  - idempotency: na: reads are naturally idempotent; cursors make pagination resumable (TIM-R06)
- Contract `status_publish_pipeline` [http] statuses -> social-graph -> federation -> media (STA-R01, STA-R06, STA-R08, STA-R09, STA-R12, STA-R13)
  - idempotency: status creation is atomic per request; boosts and favourites are idempotent toggles (STA-R10, STA-R11)
- Contract `media_upload_processing` [job] media -> media -> statuses (MED-R01, MED-R02, MED-R03, MED-R05, MED-R10)
  - idempotency: thumbnail/blurhash generation is recomputable from the stored original; orphan pruning is a periodic sweep (MED-R03, MED-R10)
  - on_failure: processing failures leave the attachment without thumbnail; remote fetch failures leave a stub (MED-R07)
- Contract `oauth2_authorization` [http] accounts -> third-party OAuth2 client apps (ACC-R14)
  - idempotency: na: standard OAuth2 authorize/token exchange semantics

---
Gate status: OK
