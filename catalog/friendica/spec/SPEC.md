# Spec (generated; do not edit)

**Friendica is a decentralized social network where users on different servers (pods) publish posts, follow contacts, join groups and federate content through open protocols.**  (size L)

**Users:** guest: Unauthenticated visitor who can read public posts and profiles where visibility allows; member: Registered user who publishes posts, follows contacts, joins groups, chats and moderates own content; group-moderator: Member who moderates a specific group or community contact (membership, posts, settings); administrator: Local server administrator who manages users, server settings, blocklists and moderation tools

**Scope:** post lifecycle and types (notes, articles, pages, media, events, polls, personal notes); visibility scopes public, private and unlisted plus circle-based sharing; comments, likes and other engagement on posts; contact relationships (follower, sharing, friend), introductions and blocks; contact circles (lists) and their privacy; community/group contacts, group membership and group conversations; private conversations between contacts; user profiles, account types and privacy settings; moderation reports, domain blocklists and administrator powers; federation via open protocols for public and scoped content

**Out of scope:** user authentication internals, password storage, OAuth flows and session mechanics; protocol wire formats (ActivityPub JSON-LD details, diaspora protocol payloads); frontend rendering, templates, themes and client-side JavaScript; photo/media transcoding internals, search index internals and worker queue mechanics; installation wizard, addon/plugin API surface and translation files

## posts (POST) - Post lifecycle - item types, public/private/unlisted visibility, comments, likes, edits, deletes, polls, events and pages.
- **Post**: uri_id, uid, author_contact_id, post_type, visibility, parent_uri_id, conversation_id, deleted, private, visible, edited, created, attach
- **Poll**: uri_id, question, ends, multiple_choice
- **PollOption**: poll_id, text, votes
- States Post: scheduled -> published
- States Poll: open -> closed
- `POST-R01` Posts have a type such as note, article, page, image, audio, video, document, event, poll or personal note, and the type determines how the post is rendered and federated.
- `POST-R02` Post visibility is public, private or unlisted; an unlisted post is reachable by direct link but excluded from feeds, search and discovery lists.
- `POST-R03` A private post is visible only to its author and the contacts or circles explicitly included in its audience.
- `POST-R04` A public post is visible to every visitor of the pod and is delivered to followers and subscribed contacts on remote pods.
- `POST-R05` Comments are posts that reference a parent post; a parent post can forbid replies or comments through capability flags.
- `POST-R06` A like is a post with a like verb linked to the target post; the same user can like a post at most once and can remove their like.
- `POST-R07` Only the author can edit the body of a post, and each edit keeps a previous-version history entry.
- `POST-R08` Only the author, or an administrator acting under moderation policy, can delete a post; deletion marks the post as deleted instead of erasing it immediately.
- `POST-R09` A personal note post is visible only to its author and is never delivered to contacts or remote recipients.
- `POST-R10` A poll post carries a question with a set of options; each voter selects one or more options depending on the poll configuration and votes are tallied per option.
- `POST-R11` An event post references a calendar event with start, finish, location and an optional no-finish flag; the post shows the event details.
- `POST-R12` A page groups several related posts under one container so visitors can browse them together.
- `POST-R13` Private posts are only delivered to recipients inside their declared audience; no delivery record is created for contacts outside the scope.
- `POST-R14` A post can reference one or more contacts, hashtags or attachments; mentions create notifications for the mentioned contacts.

**Stories:**
- `POST-UC01` [P1] Member publishes a public post (POST-R02, POST-R04)
  - Given a member with publish rights, when they submit a note with public visibility, then a public post is stored, delivered to their contacts and shown in followers' streams
  - Given an unauthenticated guest, when they open a public post by link, then the post content is readable
- `POST-UC02` [P1] Member shares a private post with selected contacts (POST-R03, POST-R13)
  - Given a member and two contacts in a circle, when they post privately scoped to that circle, then only the author and circle members can read it
  - Given a private post scoped to circle A, when a contact outside circle A requests it, then access is denied
- `POST-UC03` [P1] Members comment and like a post (POST-R05, POST-R06)
  - Given a readable post that allows comments, when a member replies, then a child post is created and the author is notified
  - Given a member already liked a post, when they like it again, then no duplicate like is created
- `POST-UC04` [P2] Member runs a poll (POST-R10)
  - Given a poll post with three options, when a member votes for two options, then both option counters increase by one
  - Given a closed poll, when a member tries to vote, then the vote is rejected
- `POST-UC05` [P3] Member writes a personal note (POST-R09)
  - Given a member, when they create a personal note, then only they can see it in their own stream

## contacts (CNT) - Contact relationships - follower/sharing/friend states, friend-request introductions, blocks and contact circles.
- **Contact**: id, uid, nurl, type, following, followers, contact_type, blocked, pending, profile_id
- **Introduction**: id, uid, cid, sid, contact_id, status, dupe
- **Circle**: id, uid, name, public, updated
- States Contact: confirmed -> unfollowed
- States Introduction: received -> confirmed | rejected
- States Circle: private -> public
- `CNT-R01` Each user-contact pair has a relation state - nothing, follower, sharing, friend or self - stored as independent follow and share flags on the contact.
- `CNT-R02` A friend request arrives as an introduction addressed to a contact; confirming it makes the requester a follower of the recipient and sends a confirmation back.
- `CNT-R03` Confirming an introduction can be duplex, meaning both sides become mutual followers in a single step.
- `CNT-R04` A friend relationship requires both directions of connection; one-sided following produces follower or sharing states, not friend.
- `CNT-R05` Blocking a contact immediately hides their posts and interactions from the user and revokes any pending introductions in both directions.
- `CNT-R06` Unblocking a contact restores the contact record but does not automatically recreate the previous relationship state.
- `CNT-R07` Every account has a self contact that represents the owner and receives self-addressed posts such as personal notes.
- `CNT-R08` Circles are named, user-owned lists of contacts; a circle can be marked public or private.
- `CNT-R09` A private circle's membership is visible only to its owner, while a public circle may be named in posts without exposing members.
- `CNT-R10` Members can add or remove contacts to and from their own circles; circle edits only affect the owner account.
- `CNT-R11` Contacts carry an account type - person, organisation, news, community or relay - which affects how they publish and interact.
- `CNT-R12` A contact can be a remote (federated) identity whose profile is cached locally; remote contacts cannot log in locally.
- `CNT-R13` Following a contact subscribes the user to that contact's public posts; unfollowing stops future deliveries without deleting history.
- `CNT-R14` Duplicate introductions to the same contact are rejected or flagged so the same request cannot be sent twice.

**Stories:**
- `CNT-UC01` [P1] Member sends and confirms a friend request (CNT-R02, CNT-R03)
  - Given contact A wants to connect with contact B, when A sends an introduction, then B sees a pending request
  - Given B confirms the introduction, when the confirmation is processed, then A becomes a follower of B and receives a confirmation notification
- `CNT-UC02` [P1] Member blocks an abusive contact (CNT-R05)
  - Given member M has contact C, when M blocks C, then C's posts disappear from M's streams and pending requests are revoked
- `CNT-UC03` [P2] Member organizes contacts into circles (CNT-R08, CNT-R09, CNT-R10)
  - Given member M, when M creates a private circle and adds two contacts, then only M sees the circle and its members
- `CNT-UC04` [P3] Member follows a remote profile (CNT-R12, CNT-R13)
  - Given a remote profile URL, when M follows it, then the profile is cached as a remote contact and M receives its public posts

## groups (GRP) - Community groups - community-type contacts with membership, group feeds, group conversations and moderator powers.
- **Group**: contact_id, name, profile_id, owner_uid, public
- **Member**: group_contact_id, user_contact_id, role, pending
- States Member: pending -> active -> removed
- States Group: private -> public
- `GRP-R01` A group is a contact of community type with its own profile, avatar and public feed, federated like any other contact.
- `GRP-R02` Users connect to a group through the same contact relationship mechanism used for people, with follow and share directions.
- `GRP-R03` Membership requests to a group are pending until approved by a group moderator or the group owner.
- `GRP-R04` Group members can publish posts addressed to the group; those posts are delivered to the group's audience rather than to personal contacts.
- `GRP-R05` Only active members can read private group content and participate in group conversations.
- `GRP-R06` Group moderators approve or reject membership requests, remove members and moderate content inside the group.
- `GRP-R07` The group owner has full control over the group, including settings, moderators and ownership transfer.
- `GRP-R08` Group conversations are chat threads that include the group contact as a participant; messages are visible to members only.
- `GRP-R09` A group can be public or private; a private group's feed and membership are hidden from non-members.
- `GRP-R10` Leaving a group removes the member from the audience of future group posts but does not delete past messages they already received.
- `GRP-R11` Posts addressed to a group use the group's audience marker so remote servers deliver them to group followers.

**Stories:**
- `GRP-UC01` [P1] Member joins a group and posts to it (GRP-R03, GRP-R04, GRP-R05)
  - Given a public group, when a member requests to join, then a moderator approves the pending membership
  - Given an active member, when they post to the group, then the post is delivered to group followers and readable by members
- `GRP-UC02` [P2] Group moderator manages membership (GRP-R06)
  - Given a pending membership request, when the moderator approves it, then the member becomes active
  - Given an abusive member, when the moderator removes them, then they lose access to private group content
- `GRP-UC03` [P3] Members chat inside a group conversation (GRP-R08)
  - Given an active member, when they send a message in the group conversation, then all members see it and outsiders do not

## messaging (MSG) - Private conversations - chat threads between contacts, message items, read state and mail notifications.
- **Conversation**: id, uid, contact_id, group_contact_id, unread, unread_reply
- **Message**: id, conversation_id, uid, body, created, edited
- States Conversation: unread -> read
- States Message: sent -> received -> read
- `MSG-R01` A conversation is a private thread between the owner and one contact or one group contact; only participants can read it.
- `MSG-R02` Messages inside a conversation are private items never delivered to contacts outside the participant list.
- `MSG-R03` Sending a message marks the conversation unread for recipients and increments the unread counter.
- `MSG-R04` Reading a conversation clears its unread state and records the read position for each participant.
- `MSG-R05` A member can start a conversation only with a contact they are allowed to message; blocked contacts reject new conversations.
- `MSG-R06` A message can be edited or deleted by its author within the same rules that govern post edits.
- `MSG-R07` Messages can notify participants by email or push according to each participant's notification settings.
- `MSG-R08` A conversation with a group contact behaves like a group chat where every active member sees the same thread.
- `MSG-R09` Deleting a conversation removes it from the owner's view only; other participants keep their copy.
- `MSG-R10` Messages are federated to remote participants through the conversation's declared recipients so remote pods can deliver them.

**Stories:**
- `MSG-UC01` [P1] Member chats privately with a contact (MSG-R01, MSG-R02, MSG-R03)
  - Given member M and contact C, when M sends a message, then C sees an unread conversation with the message and no one else does
- `MSG-UC02` [P2] Recipient reads and replies (MSG-R04)
  - Given C has an unread conversation, when C opens it, then the unread counter resets and C can reply in the same thread
- `MSG-UC03` [P3] Members chat in a group conversation (MSG-R08)
  - Given a group conversation with three members, when one sends a message, then all members see it in the shared thread

## profiles (PRF) - User profiles and accounts - account types, profile fields, privacy of contact data, avatars and account lifecycle.
- **Account**: id, nickname, account_type, email, verified, deleted, suspended
- **Profile**: id, uid, name, about, location, gender, birthday, photo, header, pubkey
- States Account: active -> suspended -> deleted
- `PRF-R01` Accounts have a type - person, organisation, news, community or relay - that changes available features and how the account publishes.
- `PRF-R02` Registration requires a unique nickname and a valid email; the account stays limited until the email address is verified.
- `PRF-R03` A profile carries display name, about text, location, gender, birthday and optional fields controlled by the account.
- `PRF-R04` Contact information such as email address, birthday and gender can be hidden from visitors according to per-field privacy settings.
- `PRF-R05` Every account has a profile photo and an optional header image served through the pod's media pipeline.
- `PRF-R06` The profile publishes a public key used to sign federated activities so remote servers can verify authorship.
- `PRF-R07` An administrator can suspend an account, which blocks login and stops deliveries without deleting stored content.
- `PRF-R08` Account deletion anonymizes or removes personal data while keeping federation consistency for content already delivered.
- `PRF-R09` Visitors see only the fields the owner chose to publish; hidden fields never appear in public profile pages or federation payloads.
- `PRF-R10` A nickname is unique per pod and forms part of the account's webfinger-style address used by remote servers.

**Stories:**
- `PRF-UC01` [P1] Member completes and publishes a profile (PRF-R03, PRF-R04, PRF-R05)
  - Given a verified member, when they fill profile fields and set email visibility to contacts only, then guests see the profile without the email
- `PRF-UC02` [P2] Administrator suspends an abusive account (PRF-R07)
  - Given an active account reported for abuse, when an admin suspends it, then the user cannot log in and remote deliveries stop
- `PRF-UC03` [P3] Member deletes their account (PRF-R08)
  - Given a member, when they delete their account, then personal data is removed or anonymized and their posts become unattributed

## moderation (MOD) - Moderation - abuse reports, server blocklists, administrator powers over users and content.
- **Report**: id, reporter_uid, target_type, target_id, reason, status, created
- **BlocklistEntry**: domain_or_ip, reason, until
- States Report: open -> reviewed -> actioned | dismissed
- `MOD-R01` Any member can report a post, comment, profile or message with a reason; reports are stored for administrator review.
- `MOD-R02` Reports progress through open, reviewed and actioned or dismissed states; actioned reports record the enforcement taken.
- `MOD-R03` Administrators can block domains, IP ranges or URL patterns so content from or links to them are refused or stripped.
- `MOD-R04` Blocklist entries can carry an expiry so temporary blocks lift automatically.
- `MOD-R05` An administrator can delete any post or comment regardless of author, and the deletion is attributed in audit data.
- `MOD-R06` An administrator can purge remote content cached on the pod without affecting the origin server.
- `MOD-R07` Administrators manage user accounts including suspend, reactivate, remove and inspect limited account metadata.
- `MOD-R08` Members can block individual contacts directly; contact-level blocks are separate from server blocklists.
- `MOD-R09` Moderation actions on federated content only affect the local copy; the remote origin is untouched unless the remote server moderates it.
- `MOD-R10` Reported private content remains visible only to its authorized audience while under review.

**Stories:**
- `MOD-UC01` [P1] Member reports abusive content (MOD-R01, MOD-R02)
  - Given a member sees a spam post, when they file a report with a reason, then an open report is created for admins
  - Given an admin reviews the report, when they delete the post, then the report becomes actioned and the post is marked deleted
- `MOD-UC02` [P2] Admin blocks a malicious domain (MOD-R03, MOD-R04)
  - Given repeated spam from example-bad.tld, when admin adds a blocklist entry, then posts from that domain are refused until expiry
- `MOD-UC03` [P3] Member blocks an individual harasser (MOD-R08)
  - Given a member, when they block a contact, then that contact's posts and messages stop reaching them

## federation (FED) - Federation - delivering and receiving activities across pods, signatures, deduplication and relay behavior.
- **RemoteContact**: url, inbox, sharedinbox, public_key
- **Delivery**: id, item_uri_id, contact_id, status, queue
- **InboxActivity**: id, id_uri, type, signature_valid
- States Delivery: queued -> delivered | failed -> retry
- States InboxActivity: received -> processed | rejected
- `FED-R01` Outbound activities (posts, likes, follows, comments) are delivered to each recipient's inbox or shared inbox according to the audience.
- `FED-R02` Deliveries are signed with the author's private key and recipients verify the signature against the author's published public key.
- `FED-R03` A private post is only sent to inboxes belonging to its declared audience; relays and public inboxes never receive private content.
- `FED-R04` Inbound activities are deduplicated by their URI so re-delivered or replayed activities do not create duplicate local items.
- `FED-R05` Received activities are processed into local items only after signature and sender validation pass; invalid activities are rejected.
- `FED-R06` Follows, likes and announces received from remote actors are applied to the matching local contacts and posts when the sender is allowed.
- `FED-R07` Relay servers can redistribute public activities to their followers; relayed copies are deduplicated by URI.
- `FED-R08` Remote content cached locally (posts, profiles, media) can be refreshed or purged by administrators without notifying the origin.
- `FED-R09` Failed deliveries are retried with backoff and eventually marked failed; retries do not duplicate already-processed activities.
- `FED-R10` Public posts may be sent to relay actors so they reach users on pods the author does not directly follow.

**Stories:**
- `FED-UC01` [P1] Public post reaches remote followers (FED-R01, FED-R02)
  - Given a member posts publicly, when delivery runs, then each remote follower's inbox receives a signed activity
  - Given a remote server receives the activity, when it verifies the signature, then it accepts and stores the post
- `FED-UC02` [P1] Private post stays inside its audience (FED-R03)
  - Given a private post scoped to two contacts on remote pods, when deliveries are computed, then only those two inboxes receive it
- `FED-UC03` [P2] Replay attack is deduplicated (FED-R04, FED-R05)
  - Given the same activity delivered twice, when it is processed again, then no duplicate item is created

## Non-functional
- `NF01` Remote deliveries are queued and retried asynchronously; a failed federation delivery does not block the local write.
- `NF02` Content addressed to remote recipients is signed per-recipient so private posts are never exposed to unauthorized inboxes.
- `NF03` Activity deduplication relies on URI/URI-ID so re-delivered remote activities do not create duplicate local items.
- `NF04` Feed queries paginate by item id ranges and use precomputed counters instead of computing aggregates per request.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream friendica/friendica at commit 8c8d169cec980c0257fdd7aa55c48c58deddfe0c on branch 2026.08-rc.
- `A02` Concrete limits (post length, upload size, poll option counts, rate limits) are server settings whose values vary per pod.
- `A03` Local groups are modeled as community-type contacts; group-specific rules cover the federated community model rather than a separate local group engine.
- `A04` Multi-protocol federation (ActivityPub, OStatus/diaspora legacy) is summarized at the business-rule level; wire details are out of scope.

## Constraints
- **team**: friendica open-source community (friendi.ca)
- **deadline**: na: rolling community releases on the maintainer schedule
- **budget_monthly**: na: self-hosted PHP application without hosted infrastructure
- **infra_allowed**: ['single PHP host with Apache or nginx and PHP runtime', 'MySQL/MariaDB or PostgreSQL database via PDO or mysqli', 'optional Redis for cache and locking', 'cron scheduler for background tasks']
- **infra_forbidden**: ['mandatory container orchestration', 'dedicated search cluster requirement', 'mandatory message broker for federation delivery']

## Technical plan
- **web**: Friendica modular PHP 8.2+ application on Apache or nginx with PHP runtime
- **orm**: Friendica DB layer over PDO or mysqli against MySQL/MariaDB or PostgreSQL with database.sql schema
- **jobs**: cron-driven background worker (bin/console) processing federation delivery, retries and maintenance
- **cache**: optional Redis for locking and caching; file-based fallbacks otherwise
- **federation**: ActivityPub and diaspora* protocol endpoints signing per-recipient deliveries
- **frontend**: PHP templates with minimal client-side JavaScript
- `D01` Keep all content and contacts in one relational database with soft-delete flags instead of splitting federation state
  - because: NF03 relies on URI/URI-ID deduplication and CNT/POST rules need transactional visibility and circle checks in one store
  - rejected: separate federation store or graph database for social graph
  - accepted_loss: large pods carry federation, messaging and posts in a single schema
  - revisit_when: write volume makes the single database a bottleneck
- `D02` Queue outbound federation deliveries and retry with backoff instead of delivering synchronously
  - because: NF01 requires failed remote deliveries to not block local writes; FED rules describe Delivery records with status and queue
  - rejected: synchronous HTTP delivery inside the request path
  - accepted_loss: delivery latency adds seconds to minutes depending on the worker interval
  - revisit_when: real-time federation expectations require faster delivery
- `D03` Sign each outbound activity per recipient inbox and verify inbound signatures before processing
  - because: NF02 forbids exposing private posts to unauthorized inboxes; FED-R02 and FED-R05 require per-recipient signatures
  - rejected: one shared signature for all recipients or unsigned public-only delivery
  - accepted_loss: signature key management adds operational complexity for pod admins
  - revisit_when: a federation protocol replaces per-recipient signing
- `D04` Deduplicate inbound activities by URI so re-deliveries and relay copies do not create duplicates
  - because: NF03 and FED-R04/FED-R07 require idempotent processing of replayed activities
  - rejected: processing every delivery independently
  - accepted_loss: activity URIs must be globally unique; collisions drop legitimate items
  - revisit_when: protocols move to content-addressed IDs

## Data model
- **Account**: id, nickname, account_type, email, verified, deleted, suspended
- **Profile**: id, uid, name, about, location, gender, birthday, photo, header, pubkey
  - uid -> Account (many-to-one)
- **Contact**: id, uid, nurl, type, following, followers, contact_type, blocked, pending, profile_id
  - uid -> Account (many-to-one)
  - profile_id -> Profile (many-to-one)
  - contact_id -> Introduction (one-to-many)
- **Introduction**: id, uid, cid, sid, contact_id, status, dupe
  - uid -> Account (many-to-one)
  - contact_id -> Contact (many-to-one)
- **Circle**: id, uid, name, public, updated
  - uid -> Account (many-to-one)
- **RemoteContact**: url, inbox, sharedinbox, public_key
- **Delivery**: id, item_uri_id, contact_id, status, queue
  - contact_id -> Contact (many-to-one)
  - item_uri_id -> Post (many-to-one)
- **InboxActivity**: id, id_uri, type, signature_valid
- **Group**: contact_id, name, profile_id, owner_uid, public
  - contact_id -> Contact (one-to-one)
  - profile_id -> Profile (many-to-one)
  - owner_uid -> Account (many-to-one)
- **Member**: group_contact_id, user_contact_id, role, pending
  - group_contact_id -> Contact (many-to-one)
  - user_contact_id -> Contact (many-to-one)
- **Conversation**: id, uid, contact_id, group_contact_id, unread, unread_reply
  - uid -> Account (many-to-one)
  - contact_id -> Contact (many-to-one)
  - group_contact_id -> Contact (many-to-one)
  - conversation_id -> Message (one-to-many)
- **Message**: id, conversation_id, uid, body, created, edited
  - conversation_id -> Conversation (many-to-one)
  - uid -> Account (many-to-one)
- **Post**: uri_id, uid, author_contact_id, post_type, visibility, parent_uri_id, conversation_id, deleted, private, visible, edited, created, attach
  - uid -> Account (many-to-one)
  - author_contact_id -> Contact (many-to-one)
  - parent_uri_id -> Post (many-to-one)
  - conversation_id -> Conversation (many-to-one)
- **Poll**: uri_id, question, ends, multiple_choice
  - poll_id -> PollOption (one-to-many)
- **PollOption**: poll_id, text, votes
  - poll_id -> Poll (many-to-one)
- **Report**: id, reporter_uid, target_type, target_id, reason, status, created
  - reporter_uid -> Account (many-to-one)
- **BlocklistEntry**: domain_or_ip, reason, until

## Contracts
- Contract `federation_inbound` [event] federation -> posts -> contacts -> groups -> messaging -> moderation (FED-R04, FED-R05, FED-R06, FED-R07, CNT-R02, POST-R04)
  - on_failure: invalid signatures are rejected before processing; malformed activities are logged and deduplicated retries do not create duplicates
- Contract `federation_outbound` [queue] posts -> contacts -> groups -> messaging -> federation (FED-R01, FED-R02, FED-R03, FED-R09, FED-R10, POST-R04)
  - on_failure: failed deliveries are retried with backoff and eventually marked failed without duplicating already-processed activities
- Contract `private_messaging` [http] messaging -> contacts -> groups (MSG-R01, MSG-R02, MSG-R03, MSG-R04, MSG-R05, GRP-R05)
- Contract `moderation_review` [screen] moderation -> posts -> profiles (MOD-R01, MOD-R02, MOD-R03, MOD-R04, MOD-R05)

---
Gate status: OK
