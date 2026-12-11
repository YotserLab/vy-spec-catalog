# Spec (generated; do not edit)

**Federated social network where users publish notes, follow each other over ActivityPub, and organize content via timelines, antennas and drive.**  (size L)

**Users:** guest: Unauthenticated visitor who can read public timelines, search and view public notes where visibility allows; user: Registered local account that posts notes, follows users and channels, uploads drive files and manages own settings; moderator: Staff member with moderation rights who reviews abuse reports, suspends users and reads moderation logs; administrator: Staff member with full rights including roles, instance metadata, relays, system webhooks and account deletion; remote-instance: Federated peer identified by its actor that receives deliveries and sends signed inbox activities

**Scope:** note creation rules: visibility levels, renote/quote/reply constraints, mentions, polls, channels, local-only and prohibited words; note deletion with federation of tombstone and undo-announcer activities; fanout timelines stored in Redis: home, local, user, channel, list and antenna timelines with per-user caches; antennas as user-defined filtered timelines with keyword sources and limits; user accounts: signup validation, follows and follow requests, blocking, muting, suspension, 2FA, export/import and deletion; drive file storage: folders, MIME allowlist, per-file and per-user quotas, dedup by hash, remote expiry and sensitive detection; ActivityPub inbox signature and digest validation, activity dispatch, collections, actor refresh and relay delivery; moderation: role policies aggregation, abuse reports lifecycle, moderation logs and user suspension effects

**Out of scope:** frontend Vue components, MFM rendering details and client-side timeline behavior; pages, clips, galleries, flash, chat rooms, reversi and other secondary content types beyond notes; federation of non-note objects in detail (emoji, stickers) and relay instance crawling; job queue internals, Redis stream implementation details and database schema specifics; instance configuration file schema, SMTP and push notification delivery internals; search engine implementation details and chart/statistics aggregation

## notes (NOT) - Notes - creation with visibility and renote/reply constraints, channels, polls, mentions, prohibited words, deletion and federation.
- **Note**: text, cw, visibility, localOnly, replyId, renoteId, channelId, fileIds, visibleUserIds, createdAt, deletedAt, repliesCount, renoteCount
- **Poll**: noteId, choices, multiple, expiresAt
- **Channel**: name, isSensitive, allowRenoteToExternal
- States Note: public -> home | followers | specified
- States Poll: open -> closed -> expired
- `NOT-R01` Note visibility is one of public, home, followers or specified; home shows on home timelines only, followers limits viewers to the author's followers and specified lists explicit visibleUserIds.
- `NOT-R02` Channel notes are always public and localOnly, clear visibleUsers and cannot carry replies outside the channel scope; replying adjusts channel to match the reply target.
- `NOT-R03` A pure renote cannot be renoted again; only quote renotes (renote with own text) can be re-renoted.
- `NOT-R04` Renoting a followers-visibility note is only allowed for its author; renoting a specified note is rejected entirely.
- `NOT-R05` Replying to a specified note forces the reply visibility to specified and the author is auto-added to visibleUserIds.
- `NOT-R06` Visibility never widens through renote/reply - the resulting note visibility is clamped to the target's visibility (public->home->followers->specified ordering).
- `NOT-R07` Public notes from remote users on silenced hosts are downgraded to home visibility; public notes are also downgraded when sensitive keywords match or the role policy canPublicNote is false.
- `NOT-R08` Notes containing prohibited words (in text, cw or poll choices) are rejected at creation.
- `NOT-R09` Mention count is capped by the role policy mentionLimit; exceeding it rejects the note.
- `NOT-R10` Text is truncated to the database max length and trimmed; empty text becomes null (media-only notes are allowed).
- `NOT-R11` Polls require a future expiresAt and choices are validated; multiple-choice polls allow several votes per user.
- `NOT-R12` Deleting a note removes it from timelines, decrements the reply target counter, writes a moderation log when moderator-deleted and federates a Delete tombstone (or Undo Announce for pure renotes).
- `NOT-R13` Local-only notes are never federated; renoting or replying to a local-only note propagates localOnly to the new note.
- `NOT-R14` Users can pin a limited number of notes on their profile (pinLimit policy); unpinning frees a slot.

**Stories:**
- `NOT-UC01` [P1] As a user I publish a public note with text and media to my followers' home timelines. (NOT-R01, NOT-R10, NOT-R14)
  - Given I am a user, when I create a note with visibility public, then followers receive it on their home timelines and it appears on local timeline.
- `NOT-UC02` [P1] As a user I quote-renote another user's note adding my comment. (NOT-R03, NOT-R04, NOT-R06)
  - Given a public note exists, when I create a quote renote, then my note shows my text plus the embedded original.
  - Given a followers-only note by someone else, when I try to renote it, then creation fails.
- `NOT-UC03` [P1] As a user I delete my note and remote followers see it disappear. (NOT-R12, NOT-R13)
  - Given my note was federated, when I delete it, then a Delete activity is delivered and remote copies become tombstones.
- `NOT-UC04` [P2] As a moderator I delete a user's abusive note. (NOT-R08, NOT-R12)
  - Given a note violates rules, when I delete it as moderator, then it is removed and a moderation log entry records the action.

## timelines (TIM) - Timelines - fanout-to-Redis lists for home, local, user, channel and list timelines, antennas with keyword filters and per-user cache limits.
- **TimelineList**: name, maxlen, noteIds
- **Antenna**: name, src, userListId, keywords, excludeKeywords, hasUserList
- **Following**: followerId, followeeId, withReplies, isFollowerHibernated
- States Antenna: created -> updated -> deleted
- States TimelineList: live -> trimmed
- `TIM-R01` When fanout is enabled, every new note is pushed to Redis lists per timeline type; reads paginate by note-id cursors (untilId/sinceId) over those lists.
- `TIM-R02` Notes older than three minutes are only prepended to a timeline if their id is newer than the list tail, preventing out-of-order remote notes from breaking pagination.
- `TIM-R03` Lists are trimmed probabilistically (~10% of pushes) to their configured max length; home timelines are capped per user, local and channel timelines have fixed caps.
- `TIM-R04` Home timeline fanout targets followers (skipping hibernated followers), channel followers, and the author's own home timeline; specified-visibility notes only reach listed users.
- `TIM-R05` Replies are excluded from followers' home timelines unless the follow or list membership has withReplies enabled.
- `TIM-R06` Notes with files go to separate WithFiles variants of home, user and local timelines with half the cache length.
- `TIM-R07` Public local notes go to the local timeline; public local replies go to a replies variant and per-reply-target lists.
- `TIM-R08` Channel notes go to the channel timeline and to home timelines of the channel's followers.
- `TIM-R09` User lists produce their own timelines fed by list memberships, honoring withReplies and specified-visibility restrictions.
- `TIM-R10` Antennas are user-created filtered timelines with a source (home, all, users, list, users_blacklist) and required keyword or excludeKeyword groups; creation is limited by the antennaLimit policy.
- `TIM-R11` When fanout is disabled or Redis misses, endpoints fall back to database queries filtered by visibility and followings.
- `TIM-R12` Deleting a note removes it from timelines via stream events; remote deletes propagate through federation tombstones.

**Stories:**
- `TIM-UC01` [P1] As a user I open my home timeline and see notes from accounts I follow. (TIM-R01, TIM-R04, TIM-R05)
  - Given I follow a user, when they post a public note, then it appears on my home timeline but replies appear only if I enabled withReplies.
- `TIM-UC02` [P2] As a user I create an antenna tracking keywords across all public notes. (TIM-R10)
  - Given I have antenna slots left, when I create an antenna with keywords, then matching notes stream into my antenna timeline.
- `TIM-UC03` [P2] As an instance with fanout disabled I still get timelines from the database. (TIM-R11)
  - Given enableFanoutTimeline is false, when I request the home timeline, then notes are queried from the database with the same visibility rules.

## users (USR) - Users and social graph - signup validation, follows and follow requests, blocking, muting, suspension, 2FA, export/import and account deletion.
- **User**: username, usernameLower, host, isSuspended, isBot, isLocked, avatarId, bannerId
- **UserProfile**: password, twoFactorEnabled, twoFactorSecret, twoFactorBackupSecret, notificationRecieveConfig, autoAcceptFollowed
- **Following**: followerId, followeeId, withReplies, isFollowerHibernated
- **FollowRequest**: followerId, followeeId
- **Blocking**: blockerId, blockeeId
- **Muting**: muterId, muteeId
- **UsedUsername**: username
- States FollowRequest: pending -> accepted | rejected | cancelled
- States Following: active -> removed
- States User: active -> suspended -> unsuspended -> deleted
- `USR-R01` Local signup validates username format and password strength, rejects duplicates against live users, used usernames and preserved/prohibited names, then creates user, profile, keys and system records atomically.
- `USR-R02` A deleted username is recorded in UsedUsername so it cannot be reused by a new account.
- `USR-R03` Remote users cannot follow remote users; follows are only created between a local and a remote party.
- `USR-R04` Following is rejected when either side blocks the other; a remote followee that blocks the follower gets an explicit Reject activity instead of a silent drop.
- `USR-R05` Locked accounts, accounts with carefulBot policy facing a bot follower, new accounts requiring age-based approval and followers from silenced hosts produce follow requests instead of immediate follows.
- `USR-R06` Follow requests can be accepted, rejected or cancelled; mutual follows and autoAcceptFollowed profiles can auto-accept; accepting creates the Following record.
- `USR-R07` Unfollowing decrements counters and, for remote parties, delivers an Undo Follow activity to the remote inbox.
- `USR-R08` Blocking is directional and checked on follow, renote and reply; muting hides a user's notes and notifications without blocking interaction.
- `USR-R09` Suspending a user sets isSuspended, clears their follow requests, unfollows everyone silently and federates a Delete for the actor; unsuspending sends the Undo.
- `USR-R10` Two-factor authentication uses a TOTP secret plus one-time backup codes; enabling requires validating a token and disabling requires the current 2FA or password.
- `USR-R11` Users can export their data (following, lists, muting, notes, favorites, clips, antennas) as JSON archives and import blocking/following/muting/list/antenna data back.
- `USR-R12` Account deletion removes the user and associated data, anonymizes content according to policy and is irreversible.
- `USR-R13` Users can move their account to a new username; the move federates and keeps follows when validated as also-known-as.

**Stories:**
- `USR-UC01` [P1] As a visitor I sign up with a unique username and password. (USR-R01, USR-R02)
  - Given a free username, when I sign up, then my account, profile and keypair are created atomically and I can log in.
  - Given I delete my account, when someone tries to reuse my username, then signup is rejected as used.
- `USR-UC02` [P1] As a user I follow another user and the follow is requested when approval is needed. (USR-R04, USR-R05, USR-R06)
  - Given the followee has a locked account, when I follow, then a follow request is created and the follow activates only after acceptance.
- `USR-UC03` [P2] As a moderator I suspend a spammer and their graph is cleaned up. (USR-R09)
  - Given a user is suspended, when suspension completes, then their follow requests are deleted, they unfollow everyone and remote instances receive a Delete activity.
- `USR-UC04` [P2] As a user I enable two-factor authentication on my account. (USR-R10)
  - Given I confirm a valid TOTP token, when I finish setup, then twoFactorEnabled is set and backup codes are stored hashed.

## drive (DRV) - Drive - file upload to folders, MIME allowlist and size/quota policies, hash dedup, thumbnails, remote-user expiry and deletion.
- **DriveFile**: name, type, size, md5, folderId, isLink, isSensitive, maybeSensitive, maybePorn, thumbnailUrl, userId, userHost
- **DriveFolder**: name, parentId, userId
- States DriveFile: uploading -> stored -> attached | deleted
- States DriveFolder: active -> deleted
- `DRV-R01` Uploaded files must match the role policy uploadableFileTypes MIME allowlist; disallowed types are rejected with an error.
- `DRV-R02` Each file must be under the role maxFileSizeMb and the instance server max file size; exceeding it rejects the upload for local users.
- `DRV-R03` Per-user drive capacity is driveCapacityMb; local users exceeding it get a no-free-space error while remote users have their oldest non-avatar/banner files auto-expired.
- `DRV-R04` A file whose md5 already exists for the same user is deduplicated - the existing file is returned or updated instead of storing a duplicate.
- `DRV-R05` File names are validated and corrected with the detected extension; invalid names fall back to untitled.
- `DRV-R06` Images get generated thumbnails and a webpublic variant; videos get a generated thumbnail; SVG files never get a webpublic variant for security.
- `DRV-R07` Files can be organized in nested folders owned by the user; moving files between folders updates folderId in bulk.
- `DRV-R08` Sensitive-media detection marks files maybeSensitive/maybePorn based on configured sensitivity thresholds; role policy alwaysMarkNsfw forces the flag.
- `DRV-R09` Remote users' files that exceed capacity are expired oldest-first via a cumulative-size query excluding avatar and banner.
- `DRV-R10` Deleting a file removes stored objects (original, thumbnail, webpublic) and updates notes referencing it; deletion can be triggered manually or by expiry.
- `DRV-R11` Link-type files store a remote URL instead of bytes and federate as Link objects.

**Stories:**
- `DRV-UC01` [P1] As a user I upload an image to my drive and attach it to a note. (DRV-R01, DRV-R02, DRV-R06)
  - Given my role allows image uploads, when I upload a PNG under the size limit, then a DriveFile with thumbnail and webpublic variants is created.
- `DRV-UC02` [P1] As a remote instance's user I sync files but my drive capacity is capped. (DRV-R03, DRV-R09)
  - Given a remote user's cumulative size exceeds capacity, when a new file arrives, then their oldest files are deleted to make room.
- `DRV-UC03` [P2] As a user I re-upload the same file and avoid duplicates. (DRV-R04)
  - Given I already uploaded a file with the same md5, when I upload it again, then the existing file is reused.

## federation (FED) - Federation - ActivityPub inbox signature and digest verification, activity type dispatch, collections, actor refresh, delivery queue and relays.
- **Activity**: id, type, actor, object
- **InboxJob**: activity, signature
- **Actor**: uri, lastFetchedAt, isSuspended
- **Relay**: inbox, status
- States InboxJob: received -> queued -> processed | failed
- States Relay: requested -> accepted | rejected
- `FED-R01` Inbox endpoints reject requests when federation is disabled, the HTTP signature is missing or unparseable, or the signed host does not match the instance host.
- `FED-R02` Inbox bodies are limited to 64KB and must carry a Digest header with SHA-256 matching the raw body; mismatches get 401.
- `FED-R03` Activities without an actor field are rejected with 400 before enqueueing; valid ones are queued and answered 202.
- `FED-R04` performOneActivity ignores activities whose actor is suspended and dispatches by type - Create, Delete, Update, Follow, Accept, Reject, Add, Remove, Announce, Like, Undo, Block, Flag, Move.
- `FED-R05` Collection activities are resolved item by item; items whose id host differs from the actor host or that would exceed the recursion limit are skipped.
- `FED-R06` Each inbox activity result records an ok/reason string; failures of one item do not abort the rest of the collection.
- `FED-R07` Actors whose data is older than 24h are refreshed asynchronously after processing their activities, deduplicated per actor URI.
- `FED-R08` Outbound delivery goes through a queue that posts signed requests to followers' and relays' shared inboxes.
- `FED-R09` Relays are registered, accepted or rejected by admins; accepted relays receive announcements of public local notes.
- `FED-R10` Remote users and notes are resolved by their ActivityPub URI and stored locally; remote-only objects never create local users implicitly.
- `FED-R11` A remote instance cannot follow a remote user through this instance - follows are always anchored on a local party.
- `FED-R12` Suspend and account-move federate Delete/Undo activities to every known shared inbox.

**Stories:**
- `FED-UC01` [P1] As a remote instance I deliver a signed Create Note activity to a user's inbox. (FED-R01, FED-R02, FED-R03, FED-R04)
  - Given a valid signature and digest, when I POST an activity with an actor, then it is queued, processed asynchronously and returns 202.
- `FED-UC02` [P1] As the instance I reject forged inbox traffic. (FED-R01, FED-R02)
  - Given a request without a Digest header or with a wrong SHA-256, when it hits the inbox, then it is rejected with 401 before processing.
- `FED-UC03` [P2] As an admin I accept a relay so public notes are announced to it. (FED-R09, FED-R08)
  - Given a relay in requested status, when I accept it, then its inbox is added to the delivery targets for public notes.

## moderation (MOD) - Moderation - role-based policies aggregation, abuse reports lifecycle and forwarding, moderation logs and user suspension effects.
- **Role**: name, policies
- **RoleAssignment**: userId, roleId
- **AbuseUserReport**: reporterId, targetUserId, comment, resolved, resolvedAs, forwarded, assigneeId
- **ModerationLog**: moderatorId, type, info
- States AbuseUserReport: open -> resolved -> forwarded
- States RoleAssignment: assigned -> revoked
- `MOD-R01` Effective user policies are computed by aggregating assigned roles - per policy, priority-2 roles win, then priority-1, then server defaults; lists are merged and scalars combined per policy type.
- `MOD-R02` Default policies include canPublicNote true, mentionLimit 20, driveCapacityMb 100, maxFileSizeMb 30 and a default uploadable MIME allowlist of text, json, image, video and audio.
- `MOD-R03` Abuse reports are filed against a target user with a comment; creation notifies admins via stream, system webhook and email.
- `MOD-R04` Resolving a report marks it resolved with resolvedAs and assignee, writes a moderation log and notifies via system webhook.
- `MOD-R05` Reports against remote users can be forwarded to the target's origin instance as a Flag activity; forwarding is idempotent (forwarded flag prevents duplicates).
- `MOD-R06` Suspending a user logs the action, deletes their follow requests, unfollows all their followings silently and federates a Delete of their actor.
- `MOD-R07` Unsuspending logs the action and federates an Undo of the Delete so remote instances restore the actor.
- `MOD-R08` Moderation logs record moderator, action type and payload for suspend, unsuspend, resolveAbuseReport and other admin actions; they are queryable by admins.
- `MOD-R09` Admins can reset a user's password, unset MFA, delete accounts and delete all files of a user.
- `MOD-R10` Role assignment grants policy bundles to users; unassigning revokes them and caches are invalidated.

**Stories:**
- `MOD-UC01` [P1] As a user I report an abusive account to the moderators. (MOD-R03)
  - Given I file an abuse report, when moderators are notified, then they receive it via admin stream, webhook and email.
- `MOD-UC02` [P1] As a moderator I resolve an abuse report and suspend the offender. (MOD-R04, MOD-R06, MOD-R08)
  - Given an open report, when I resolve it and suspend the user, then the report is marked resolved, a moderation log entry is written and the user's federation graph is torn down.
- `MOD-UC03` [P2] As a moderator I forward a report about a remote user to their home instance. (MOD-R05)
  - Given a report targets a remote user, when I forward it, then a Flag activity is sent to the origin inbox and the report is marked forwarded.
- `MOD-UC04` [P2] As an admin I grant a custom role that raises drive capacity. (MOD-R01, MOD-R02, MOD-R10)
  - Given a role with driveCapacityMb 500, when assigned to a user, then their effective drive capacity becomes 500MB.

## Non-functional
- `NF01` Timelines are fanout to per-user Redis lists on note creation so reads do not scan the notes table; DB fallback exists when fanout is disabled.
- `NF02` Notifications are written to a capped Redis stream per user and published over the main stream; read-state is tracked separately.
- `NF03` Background delivery to remote inboxes goes through a BullMQ queue decoupled from API responses.
- `NF04` Inbox requests are size-limited (64KB body) and require a valid HTTP signature plus SHA-256 digest of the raw body.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream misskey-dev/misskey at commit a999470c8a56211ab30434a229fa307630a9357b on the develop branch, covering packages/backend.
- `A02` Policy values (mention limit, drive capacity, uploadable MIME types, invite limits) are role-based defaults that instance admins can override per role.
- `A03` Coverage is partial: pages, clips, galleries, chat, polls voting UI details and federation of auxiliary objects are summarized or omitted.

## Constraints
- **team**: na: upstream open-source project (misskey-dev/misskey); community-maintained, no product team
- **deadline**: na: spec documents existing upstream behavior, no delivery deadline
- **budget_monthly**: na: self-hosted open-source software, no recurring budget
- **infra_allowed**: ['single Node.js process', 'PostgreSQL database', 'Redis for queues, cache and timeline lists', 'local filesystem or S3-compatible blob storage for drive files', 'optional Meilisearch for full-text search']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **language**: TypeScript monorepo (packages/backend, packages/frontend)
- **api**: Fastify HTTP server with NestJS-style modules; Vue 3 + Vite frontend
- **database**: PostgreSQL via TypeORM entities
- **queues_cache**: Redis with BullMQ queues; per-user timeline lists and capped notification streams
- **search**: Meilisearch optional for full-text search
- **federation**: ActivityPub over HTTPS with HTTP signatures; inbound inbox plus outbound delivery queue
- **storage**: local filesystem or S3-compatible blob store for drive files
- `D01` Fan out notes into per-user Redis timeline lists on write
  - because: timeline reads must not scan the notes table; DB fallback exists when fanout is disabled (NF01, TIM rules)
  - rejected: read-time fanout queries against the notes table
  - accepted_loss: storage amplification per user and lazy trim complexity
  - revisit_when: timeline list memory or trim cost grows beyond Redis headroom
- `D02` Deliver federation activities through BullMQ queues decoupled from API responses
  - because: remote inbox delivery is slow and retryable; API must answer 202 before processing (NF03, FED-R03)
  - rejected: synchronous outbound HTTP inside the request
  - accepted_loss: queue operational dependency on Redis
  - revisit_when: delivery volume needs partitioning beyond one queue
- `D03` Authenticate inbox requests with HTTP signatures plus a SHA-256 body digest
  - because: unsigned or tampered activities must be rejected before enqueueing (NF04, FED-R01, FED-R02)
  - rejected: unauthenticated or token-only inbox endpoints
  - accepted_loss: signature verification cost per request
  - revisit_when: a cheaper attestation mechanism becomes standard in ActivityPub
- `D04` Deduplicate drive files by md5 and evict oldest remote files at capacity
  - because: storage is bounded per user and remote content must not grow unboundedly (DRV rules)
  - rejected: store every upload as a new blob
  - accepted_loss: hash collisions share one blob and eviction deletes user-visible files
  - revisit_when: dedup by md5 proves insufficient for large binary types

## Data model
- **Note**: text, cw, visibility, localOnly, replyId, renoteId, channelId, fileIds, visibleUserIds, createdAt, deletedAt, repliesCount, renoteCount
  - channelId -> Channel (many-to-one)
  - noteId -> Poll (one-to-many)
- **Poll**: noteId, choices, multiple, expiresAt
  - noteId -> Note (many-to-one)
- **Channel**: name, isSensitive, allowRenoteToExternal
- **TimelineList**: name, maxlen, noteIds
  - noteIds -> Note (many-to-many)
- **Antenna**: name, src, userListId, keywords, excludeKeywords, hasUserList
  - userListId -> Following (many-to-one)
- **Following**: followerId, followeeId, withReplies, isFollowerHibernated
  - followerId -> User (many-to-one)
  - followeeId -> User (many-to-one)
- **User**: username, usernameLower, host, isSuspended, isBot, isLocked, avatarId, bannerId
  - userId -> UserProfile (one-to-one)
  - followerId -> Following (one-to-many)
  - userId -> RoleAssignment (one-to-many)
- **UserProfile**: password, twoFactorEnabled, twoFactorSecret, twoFactorBackupSecret, notificationRecieveConfig, autoAcceptFollowed
  - userId -> User (one-to-one)
- **FollowRequest**: followerId, followeeId
  - followerId -> User (many-to-one)
  - followeeId -> User (many-to-one)
- **Blocking**: blockerId, blockeeId
  - blockerId -> User (many-to-one)
  - blockeeId -> User (many-to-one)
- **Muting**: muterId, muteeId
  - muterId -> User (many-to-one)
  - muteeId -> User (many-to-one)
- **UsedUsername**: username
- **DriveFile**: name, type, size, md5, folderId, isLink, isSensitive, maybeSensitive, maybePorn, thumbnailUrl, userId, userHost
  - folderId -> DriveFolder (many-to-one)
  - userId -> User (many-to-one)
- **DriveFolder**: name, parentId, userId
  - userId -> User (many-to-one)
  - parentId -> DriveFolder (many-to-one)
- **Activity**: id, type, actor, object
  - actor -> Actor (many-to-one)
  - activity -> InboxJob (one-to-many)
- **InboxJob**: activity, signature
  - activity -> Activity (many-to-one)
- **Actor**: uri, lastFetchedAt, isSuspended
- **Relay**: inbox, status
- **Role**: name, policies
  - roleId -> RoleAssignment (one-to-many)
- **RoleAssignment**: userId, roleId
  - userId -> User (many-to-one)
  - roleId -> Role (many-to-one)
- **AbuseUserReport**: reporterId, targetUserId, comment, resolved, resolvedAs, forwarded, assigneeId
  - reporterId -> User (many-to-one)
  - targetUserId -> User (many-to-one)
  - assigneeId -> User (many-to-one)
- **ModerationLog**: moderatorId, type, info
  - moderatorId -> User (many-to-one)

## Contracts
- Contract `activitypub_inbox` [http] remote Misskey instance -> federation (FED-R01, FED-R02, FED-R03, FED-R04)
  - idempotency: Digest header must match SHA-256 of the raw body; duplicate deliveries are safe to reprocess
- Contract `federation_delivery` [queue] federation -> remote Misskey instance -> relay server (FED-R08, FED-R09, FED-R12)
  - idempotency: each activity is signed per target inbox; retries resend the same signed payload
  - on_failure: failed deliveries retry with backoff and are logged; inbox processing records per-item ok/reason (FED-R06)
- Contract `timeline_fanout` [event] notes -> timelines (TIM-R01, TIM-R04, TIM-R05)
  - idempotency: fanout pushes are idempotent per user list; lazy trim bounds list length (TIM-R03)
  - on_failure: DB fallback serves timelines when fanout is disabled or a push is missed (NF01)
- Contract `drive_upload` [http] drive -> Misskey client (DRV-R01, DRV-R02, DRV-R06)
  - idempotency: re-uploading identical content deduplicates by md5 into one DriveFile
- Contract `abuse_notification` [event] moderation -> Misskey client -> webhook endpoint -> SMTP server (MOD-R03, MOD-R04)
  - idempotency: report notifications are emitted once per report creation
  - on_failure: notification failures are logged and do not roll back the stored report

---
Gate status: OK
