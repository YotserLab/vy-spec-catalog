# Spec (generated; do not edit)

**diaspora* is a federated social network where users publish posts to contact lists, comment, like, reshare and chat across pods.**  (size L)

**Users:** guest: Unauthenticated visitor who can read public posts and profiles; member: Registered user who publishes posts, manages aspects, comments, likes, messages and moderates own content; podmin: Server administrator who reviews abuse reports, manages accounts and pod settings

**Scope:** post lifecycle (status messages, comments, likes, reshares, mentions, photos, locations); visibility: public flag vs aspect-restricted posts and hidden shareables; polls attached to posts with single participation per user; aspect contact lists, memberships and sharing/disconnecting contacts; person profiles, contact relationships (receiving/sharing/mutual) and blocks; private conversations between contacts with unread tracking; notification types, unread state and email preferences; federation delivery, signatures, relays and inbound processing; abuse reports, admin roles and account lifecycle (close, migrate, delete)

**Out of scope:** authentication internals (Devise sessions, password reset, OAuth); protocol wire formats (diaspora* federation XML/JSON payloads, signatures); frontend rendering (Backbone/Ember UI), templates and localization; photo processing pipeline, oEmbed/OpenGraph fetching internals; pod installation, federation whitelist configuration and ops tooling

## posts (PST) - Post lifecycle - status messages, comments, likes, reshares, mentions, attachments, polls and visibility.
- **Post**: guid, author_id, public, text, created_at, comments_count, likes_count, reshares_count, hidden
- **StatusMessage**: guid, text, public, nsfw
- **Comment**: id, commentable_type, commentable_id, text, author_id
- **Like**: id, target_type, target_id, author_id
- **Reshare**: id, root_guid, author_id, text
- **Poll**: id, status_message_guid, question
- **PollAnswer**: id, poll_id, answer, vote_count
- **PollParticipation**: id, poll_id, poll_answer_id, author_id
- **Mention**: id, post_id, person_id
- States Post: published -> deleted
- States Comment: published -> deleted
- States Reshare: published -> deleted
- States PollParticipation: voted -> counted
- `PST-R01` A status message has text up to a configured maximum length and may carry photos, a location and tags; an empty message with no attachments is rejected.
- `PST-R02` A post is either public, visible to every visitor, or restricted to the aspects the author selected; non-public posts require at least one aspect.
- `PST-R03` Only the author can delete their own post, comment, like, reshare or poll participation; deletion is permanent for the local copy.
- `PST-R04` Comments can be attached to posts (status messages and reshares); each comment has an author and text and increments the post's comment counter.
- `PST-R05` Likes can target posts and comments; a user can like a target at most once and removing the like deletes the like record.
- `PST-R06` A reshare references a public root post by guid, may add optional text, and is invalid when the root is not public.
- `PST-R07` Resharing notifies the root author and adds the reshare to the resharer's contacts who can see the root.
- `PST-R08` Mentions of the form name@pod inside post or comment text create mention records for contacts allowed to be mentioned and generate notifications.
- `PST-R09` A poll attached to a post requires a question and at least two answers; each user may participate at most once per poll and the chosen answer's vote count increments.
- `PST-R10` A non-public post can only mention people who are contacts inside the post's selected aspects.
- `PST-R11` Posts can be flagged nsfw; the flag travels with the post to remote pods.
- `PST-R12` Deleting a post cascades to its comments, likes, mentions and reshares' local visibility per federation rules.

**Stories:**
- `PST-UC01` [P1] Member publishes a post to selected aspects (PST-R02, PST-R01)
  - Given a member with two aspects, when they post text restricted to aspect A, then only contacts in aspect A receive it
  - Given a member submits empty text with no photos, when they try to publish, then the post is rejected
- `PST-UC02` [P1] Contacts comment and like a post (PST-R04, PST-R05)
  - Given a visible post, when a member comments, then the comment appears and the post's comment counter increments
  - Given a member already liked a post, when they like it again, then no duplicate like exists
- `PST-UC03` [P2] Member reshares a public post (PST-R06, PST-R07)
  - Given a public post by another author, when a member reshares it, then a reshare appears in their stream and the root author is notified
  - Given a non-public post, when a member tries to reshare it, then the reshare is rejected
- `PST-UC04` [P2] Member creates and votes in a poll (PST-R09)
  - Given a post with a poll of three answers, when a member votes for one answer, then that answer's vote count increases by one
  - Given a member already voted, when they vote again, then the second participation is rejected
- `PST-UC05` [P3] Member mentions a contact (PST-R08, PST-R10)
  - Given a private post to aspect A, when the author mentions a contact outside aspect A, then the mention is filtered out

## aspects (ASP) - Contact lists (aspects) - named groups of contacts, memberships, post visibility scopes and sharing control.
- **Aspect**: id, user_id, name, order_id, hidden
- **AspectMembership**: id, aspect_id, contact_id
- **AspectVisibility**: id, aspect_id, shareable_id, shareable_type
- **Contact**: id, user_id, person_id, receiving, sharing
- States Aspect: visible -> hidden
- States Contact: not-receiving -> receiving
- `ASP-R01` Every user gets seeded default aspects at signup; aspects are named contact lists owned by one user.
- `ASP-R02` An aspect name is required, unique per user case-insensitively and limited to a configured maximum length.
- `ASP-R03` Aspects have a manual order; new aspects are appended at the end of the user's list.
- `ASP-R04` A non-public post records which aspects it is visible to; the same post can be shared with several aspects at once.
- `ASP-R05` Removing an aspect deletes it and its memberships; posts already restricted to it keep their stored visibility records.
- `ASP-R06` Sharing with a contact places that contact in a chosen aspect and sets the contact's receiving flag so the contact receives the user's posts.
- `ASP-R07` Disconnecting removes the contact and their aspect memberships; it can cut one direction (receiving or sharing) or both.
- `ASP-R08` Auto-follow-back optionally adds new incoming contacts to a configured aspect automatically.
- `ASP-R09` Users can hide individual shareables from their stream without unfollowing the author; hidden items stay hidden across sessions.
- `ASP-R10` Contacts can belong to multiple aspects; aspect membership is what determines which restricted posts a contact receives.

**Stories:**
- `ASP-UC01` [P1] Member creates an aspect and adds a contact (ASP-R02, ASP-R03, ASP-R10)
  - Given a member, when they create an aspect named family and add contact C, then C is a member of that aspect
  - Given an aspect named Family already exists, when the member creates family again, then it is rejected as duplicate
- `ASP-UC02` [P1] Member restricts a post to an aspect (ASP-R04, ASP-R06)
  - Given a member with aspect A containing contact C, when they post restricted to A, then C receives the post and outsiders do not
- `ASP-UC03` [P2] Member disconnects from a contact (ASP-R07)
  - Given a mutual contact, when the member disconnects both directions, then the contact is removed and no new posts flow either way
- `ASP-UC04` [P3] Member hides a noisy post (ASP-R09)
  - Given a post in the member's stream, when they hide it, then it no longer appears for them while remaining visible to others

## contacts (CON) - People and relationships - person profiles, contact flags (receiving/sharing/mutual), blocks and invitations.
- **Person**: id, guid, diaspora_handle, owner_id, pod_id, closed_account, public_key
- **Profile**: id, person_id, first_name, last_name, bio, tags, photo
- **Contact**: id, user_id, person_id, receiving, sharing
- **Block**: id, user_id, person_id
- States Person: active -> closed
- States Contact: mutual -> blocked
- `CON-R01` A person is identified by a diaspora handle (username@pod) and a guid; local people are owned by a user account, remote people are cached copies.
- `CON-R02` A contact links one local user to one person; the pair is unique per user and the same person cannot be added twice.
- `CON-R03` Contact flags are directional - receiving means the user receives the person's posts, sharing means the person receives the user's posts; mutual means both.
- `CON-R04` Starting to share with a person creates or updates the contact with the sharing flag and notifies the person that sharing started.
- `CON-R05` Blocking a person prevents all interaction in both directions - no posts, comments, likes, messages or notifications between them.
- `CON-R06` A user cannot block themselves; blocking the same person twice is rejected by uniqueness.
- `CON-R07` Profiles carry first name, last name, bio, tags and photo; profile updates are federated to contacts so remote copies stay in sync.
- `CON-R08` A closed remote account stops producing new content; its cached posts remain visible per their original visibility.
- `CON-R09` Invitations let a member invite new users by email or link; accepting an invitation links the new account.
- `CON-R10` Contact suggestions recommend people based on mutual contacts and followed tags.

**Stories:**
- `CON-UC01` [P1] Member adds a remote person and starts sharing (CON-R01, CON-R04, CON-R03)
  - Given a remote handle, when the member adds them and shares, then a contact record exists with sharing=true and the person is notified
- `CON-UC02` [P1] Member blocks an abuser (CON-R05, CON-R06)
  - Given member M and person P, when M blocks P, then P's posts and interactions stop reaching M and M cannot interact with P
  - Given M already blocked P, when M blocks P again, then it is rejected
- `CON-UC03` [P2] Member edits their public profile (CON-R07)
  - Given a member updates bio and tags, when the profile is saved, then contacts' remote copies receive the update
- `CON-UC04` [P3] Member invites a friend (CON-R09)
  - Given a member generates an invitation, when a new user signs up through it, then the inviter is credited and optionally auto-connected

## messaging (MSG) - Private conversations - message threads between contacts, unread counters and delivery.
- **Conversation**: id, author_id, subject
- **Message**: id, conversation_id, author_id, text, created_at
- **ConversationVisibility**: id, conversation_id, person_id, unread
- States ConversationVisibility: unread -> read
- States Message: sent -> delivered
- `MSG-R01` A conversation is a private thread between two people; only the participants can read its messages.
- `MSG-R02` Starting a conversation requires an existing contact relationship; strangers cannot open private threads.
- `MSG-R03` Messages inside a conversation are visible only to the two participants and are never posted publicly.
- `MSG-R04` Each participant has an independent unread counter; reading the conversation resets it for that participant only.
- `MSG-R05` Sending a message increments the recipient's unread count and generates a private-message notification.
- `MSG-R06` Messages are delivered to remote participants through federation addressed to their inboxes.
- `MSG-R07` A participant can hide or archive the conversation from their own view without affecting the other participant.

**Stories:**
- `MSG-UC01` [P1] Member starts a private conversation (MSG-R02, MSG-R03)
  - Given member M and contact C, when M starts a conversation, then both see the same thread and no one else does
  - Given M has no contact with stranger S, when M tries to message S, then it is rejected
- `MSG-UC02` [P2] Recipient reads messages (MSG-R04, MSG-R05)
  - Given C has two unread messages, when C opens the conversation, then C's unread count resets while M's view is unaffected

## notifications (NTF) - Notifications - event types, unread state, notification actors and email preferences.
- **Notification**: id, recipient_id, type, target_id, target_type, unread
- **NotificationActor**: id, notification_id, person_id
- **UserPreference**: id, user_id, email_type, enabled
- States Notification: unread -> read
- `NTF-R01` Notifications exist for mentions in posts, mentions in comments, comments on own posts, likes on own content, reshares, contacts starting to share, private messages and contact birthdays.
- `NTF-R02` Each notification has an unread flag; opening the notification or the related content marks it read.
- `NTF-R03` A notification records the actor person responsible so the UI can show who triggered it.
- `NTF-R04` Users can disable email delivery per notification type through notification preferences; disabling removes the email block.
- `NTF-R05` Only the recipient sees their notifications; notification lists are private per user.
- `NTF-R06` Duplicate events collapse where the product defines it, such as marking earlier started-sharing notifications read when sharing is re-established.

**Stories:**
- `NTF-UC01` [P1] Member is notified of interactions on their post (NTF-R01, NTF-R02)
  - Given member M's post, when contact C comments on it, then M gets an unread comment notification naming C
  - Given M opens the notification, when it is marked read, then it no longer counts as unread
- `NTF-UC02` [P2] Member controls email notifications (NTF-R04)
  - Given member M disables email for likes, when someone likes M's post, then no email is sent for that event

## federation (FED) - Federation - signed delivery of entities between pods, signature verification, relays and inbound processing.
- **Delivery**: id, entity_guid, recipient_pod_id, status
- **Relay**: id, url, public
- **InboundEntity**: id, guid, author_diaspora_id, signature_valid
- States Delivery: queued -> delivered | failed -> retry
- States InboundEntity: received -> processed | rejected
- `FED-R01` Every federated entity (post, comment, like, reshare, message, profile update) is delivered to the inboxes of its subscribers' pods.
- `FED-R02` Outbound payloads are signed with the author's RSA private key; inbound entities are verified against the author's published public key.
- `FED-R03` Non-public posts are delivered only to the pods of contacts inside the post's selected aspects; public posts go to all subscribers.
- `FED-R04` Entities are deduplicated by guid so re-delivered or replayed payloads do not create duplicate local records.
- `FED-R05` Inbound entities from authors the local user has blocked are rejected and never stored.
- `FED-R06` Relay pods can redistribute public entities to their subscribers; relayed copies are deduplicated by guid.
- `FED-R07` Failed deliveries are retried with backoff and marked failed after exhausting attempts without duplicating processed entities.
- `FED-R08` Remote people, posts and profiles are cached locally; pods can purge cached remote data without notifying origin pods.
- `FED-R09` Profile updates propagate to contacts so remote copies of the profile stay synchronized.

**Stories:**
- `FED-UC01` [P1] Post reaches subscribers on remote pods (FED-R01, FED-R02, FED-R03)
  - Given a member posts to aspect A, when delivery runs, then each remote contact in aspect A's pod receives a signed entity
  - Given a remote pod receives the entity, when the signature verifies, then the post is stored and shown to matching users
- `FED-UC02` [P1] Replay and duplicate deliveries are ignored (FED-R04)
  - Given the same entity delivered twice, when it is processed again, then no duplicate post is created
- `FED-UC03` [P2] Blocked author's content is refused (FED-R05)
  - Given user M blocked person P, when P's pod delivers a post, then the pod rejects it and nothing is stored for M
- `FED-UC04` [P3] Public post amplified through a relay (FED-R06)
  - Given a public post, when a relay redistributes it, then relay subscribers receive it once despite multiple paths

## moderation (MOD) - Moderation and account lifecycle - abuse reports, podmin roles, account closing, migration and data export.
- **Report**: id, user_id, item_type, item_id, text, created_at
- **Role**: id, name, user_id
- **AccountMigration**: id, user_id, old_diaspora_id, new_diaspora_id
- States Report: filed -> reviewed
- `MOD-R01` Members can file an abuse report against a post or comment; each report requires text and cannot be duplicated for the same item by the same user.
- `MOD-R02` Creating a report notifies the podmin users so abuse is reviewed.
- `MOD-R03` Podmins and admins hold roles that grant moderation powers; a podmin-only account cannot perform admin-only actions.
- `MOD-R04` Members can export their own data (posts, contacts, profile) as a downloadable archive.
- `MOD-R05` Closing an account anonymizes the user's profile and personal data while keeping federation consistent for already-delivered content.
- `MOD-R06` Account migration moves a user's identity to a new diaspora ID and notifies contacts so subscriptions follow the new ID.
- `MOD-R07` Podmins can purge locally cached remote content and inspect reports but cannot edit other users' posts directly.
- `MOD-R08` Flagging content for removal schedules automated cleanup for accounts marked for deletion after the retention period.

**Stories:**
- `MOD-UC01` [P1] Member reports abusive content (MOD-R01, MOD-R02)
  - Given member M sees an abusive comment, when M files a report with text, then podmins are notified and a report record exists
  - Given M already reported that comment, when M reports it again, then the duplicate is rejected
- `MOD-UC02` [P2] Member exports and closes their account (MOD-R04, MOD-R05)
  - Given member M requests an export, when it completes, then M downloads an archive of their data
  - Given M closes their account, when it completes, then their profile is anonymized and personal data removed
- `MOD-UC03` [P3] Member migrates their account to a new ID (MOD-R06)
  - Given member M starts a migration, when contacts accept it, then subscriptions point to the new diaspora ID

## Non-functional
- `NF01` Federated deliveries are queued asynchronously; a failed delivery retries without blocking local writes.
- `NF02` Every federated entity is signed with the author's RSA key and verified against the author's public key before processing.
- `NF03` Post and comment counters (comments_count, likes_count, reshares_count) are maintained via counters rather than recomputed per request.
- `NF04` Streams paginate by created_at/id ranges and precomputed aspect memberships instead of scanning all posts.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream diaspora/diaspora at commit d382e334db882976a42e39a90e00cfe2619c3398 on branch develop.
- `A02` Concrete limits (post text length, aspect count, photo size) are pod configuration whose values vary per installation.
- `A03` Blocking is modeled as a single Block relation per user-person pair; there is no separate per-shareable ignore in the extracted scope.
- `A04` The spec covers the diaspora* protocol federation model; ActivityPub bridges and other protocols are out of scope.

## Constraints
- **team**: Open-source community project (diaspora/diaspora) with podmin-run independent pods.
- **deadline**: na: evergreen federated social network without a fixed delivery deadline
- **budget_monthly**: na: self-hosted Rails pod; infrastructure costs are borne by each podmin
- **infra_allowed**: ['Ruby on Rails 6.1 app served by Puma', 'PostgreSQL database (MySQL supported as an optional group)', 'Sidekiq + sidekiq-cron background workers for federated deliveries', 'SMTP for email notifications (optional)', 'HTTPS federation between diaspora* pods']
- **infra_forbidden**: ['centralized non-federated message backbone (content must federate pod-to-pod, FED-R01)', 'proprietary push-notification or analytics SaaS for core features']

## Technical plan
- **backend**: Ruby on Rails 6.1 monolith served by Puma
- **database**: PostgreSQL (MySQL supported as an optional bundle group)
- **jobs**: Sidekiq + sidekiq-cron workers for federated deliveries and maintenance
- **federation**: diaspora_federation-* gems; HTTPS pod-to-pod delivery with RSA signatures and guid dedup
- **frontend**: Backbone/Ember single-page app assets
- **mail**: SMTP delivery for notification emails (optional)
- `D01` Federation via signed entity deliveries to subscriber pods with guid-based deduplication
  - because: FED-R01 to FED-R04 and NF02 define signed, replay-safe pod-to-pod delivery; constraints.infra_forbidden bars a centralized non-federated backbone
  - rejected: A central message bus owned by one provider
  - accepted_loss: Delivery latency and retry complexity across unreliable pods
  - revisit_when: the federation protocol changes shape (e.g. ActivityPub bridging becomes core)
- `D02` Rails monolith with Sidekiq workers so federated deliveries never block local writes
  - because: NF01 requires asynchronous queued deliveries and constraints.infra_allowed lists Sidekiq for background work
  - rejected: Synchronous inline federation delivery inside web requests
  - accepted_loss: A worker tier must be operated alongside the web tier
  - revisit_when: delivery volume outgrows a single Sidekiq deployment under constraints.infra_allowed
- `D03` Post visibility modeled by aspect memberships plus per-shareable visibility records
  - because: ASP-R04, ASP-R10 and PST-R02 restrict non-public posts to selected aspects without per-user ACLs
  - rejected: Per-user permission lists stored on every post
  - accepted_loss: Removing an aspect keeps stored visibility records (ASP-R05)
  - revisit_when: fine-grained per-user sharing becomes a product requirement
- `D04` Remote people, posts and profiles are cached locally with explicit purge paths
  - because: FED-R08 and CON-R08 cache remote copies so streams never do live remote lookups
  - rejected: Fetching remote entities on every stream render
  - accepted_loss: Cached remote data can go stale until purged or refreshed
  - revisit_when: cache consistency requirements tighten beyond purge-on-demand

## Data model
- **Aspect**: id, user_id, name, order_id, hidden
  - aspect_id -> AspectMembership (one-to-many)
  - aspect_id -> AspectVisibility (one-to-many)
- **AspectMembership**: id, aspect_id, contact_id
  - aspect_id -> Aspect (many-to-one)
  - contact_id -> Contact (many-to-one)
- **AspectVisibility**: id, aspect_id, shareable_id, shareable_type
  - aspect_id -> Aspect (many-to-one)
  - shareable_id -> Post (many-to-one)
- **Contact**: id, user_id, person_id, receiving, sharing
  - person_id -> Person (many-to-one)
  - contact_id -> AspectMembership (one-to-many)
  - person_id -> Block (one-to-one)
- **Person**: id, guid, diaspora_handle, owner_id, pod_id, closed_account, public_key
  - person_id -> Profile (one-to-one)
  - person_id -> Contact (one-to-many)
  - person_id -> Block (one-to-many)
  - author_diaspora_id -> InboundEntity (one-to-many)
  - person_id -> NotificationActor (one-to-many)
  - person_id -> ConversationVisibility (one-to-many)
  - person_id -> Mention (one-to-many)
  - author_id -> PollParticipation (one-to-many)
- **Profile**: id, person_id, first_name, last_name, bio, tags, photo
  - person_id -> Person (many-to-one)
- **Block**: id, user_id, person_id
  - person_id -> Person (many-to-one)
- **Delivery**: id, entity_guid, recipient_pod_id, status
  - entity_guid -> Post (many-to-one)
  - recipient_pod_id -> Relay (many-to-one)
- **Relay**: id, url, public
- **InboundEntity**: id, guid, author_diaspora_id, signature_valid
  - author_diaspora_id -> Person (many-to-one)
  - guid -> Post (one-to-one)
- **Conversation**: id, author_id, subject
  - conversation_id -> Message (one-to-many)
  - conversation_id -> ConversationVisibility (one-to-many)
- **Message**: id, conversation_id, author_id, text, created_at
  - conversation_id -> Conversation (many-to-one)
  - author_id -> Person (many-to-one)
- **ConversationVisibility**: id, conversation_id, person_id, unread
  - conversation_id -> Conversation (many-to-one)
  - person_id -> Person (many-to-one)
- **Report**: id, user_id, item_type, item_id, text, created_at
  - item_id -> Post (many-to-one)
- **Role**: id, name, user_id
- **AccountMigration**: id, user_id, old_diaspora_id, new_diaspora_id
  - new_diaspora_id -> Person (many-to-one)
- **Notification**: id, recipient_id, type, target_id, target_type, unread
  - notification_id -> NotificationActor (one-to-many)
  - target_id -> Post (many-to-one)
- **NotificationActor**: id, notification_id, person_id
  - notification_id -> Notification (many-to-one)
  - person_id -> Person (many-to-one)
- **UserPreference**: id, user_id, email_type, enabled
- **Post**: guid, author_id, public, text, created_at, comments_count, likes_count, reshares_count, hidden
  - author_id -> Person (many-to-one)
  - guid -> StatusMessage (one-to-one)
  - commentable_id -> Comment (one-to-many)
  - target_id -> Like (one-to-many)
  - root_guid -> Reshare (one-to-many)
  - post_id -> Mention (one-to-many)
  - shareable_id -> AspectVisibility (one-to-many)
  - status_message_guid -> Poll (one-to-many)
  - entity_guid -> Delivery (one-to-many)
  - guid -> InboundEntity (one-to-one)
  - target_id -> Notification (one-to-many)
- **StatusMessage**: guid, text, public, nsfw
  - guid -> Post (one-to-one)
  - status_message_guid -> Poll (one-to-one)
- **Comment**: id, commentable_type, commentable_id, text, author_id
  - commentable_id -> Post (many-to-one)
  - author_id -> Person (many-to-one)
- **Like**: id, target_type, target_id, author_id
  - target_id -> Post (many-to-one)
  - author_id -> Person (many-to-one)
- **Reshare**: id, root_guid, author_id, text
  - root_guid -> Post (many-to-one)
  - author_id -> Person (many-to-one)
- **Poll**: id, status_message_guid, question
  - status_message_guid -> StatusMessage (many-to-one)
  - poll_id -> PollAnswer (one-to-many)
  - poll_id -> PollParticipation (one-to-many)
- **PollAnswer**: id, poll_id, answer, vote_count
  - poll_id -> Poll (many-to-one)
  - poll_answer_id -> PollParticipation (one-to-many)
- **PollParticipation**: id, poll_id, poll_answer_id, author_id
  - poll_id -> Poll (many-to-one)
  - poll_answer_id -> PollAnswer (many-to-one)
  - author_id -> Person (many-to-one)
- **Mention**: id, post_id, person_id
  - post_id -> Post (many-to-one)
  - person_id -> Person (many-to-one)

## Contracts
- Contract `federated-delivery` [job] posts -> remote diaspora* pods (N, o, n, -, p, u, b, l, i, c,  , p, o, s, t, s,  , g, o,  , o, n, l, y,  , t, o,  , a, s, p, e, c, t,  , c, o, n, t, a, c, t, s, ',  , p, o, d, s, ;,  , p, u, b, l, i, c,  , p, o, s, t, s,  , t, o,  , a, l, l,  , s, u, b, s, c, r, i, b, e, r, s,  , -, >,  , P, S, T, -, R, 0, 2, ,,  , P, S, T, -, R, 1, 1, ,,  , F, E, D, -, R, 0, 1, ,,  , F, E, D, -, R, 0, 2, ,,  , F, E, D, -, R, 0, 3, ,,  , F, E, D, -, R, 0, 4, ,,  , F, E, D, -, R, 0, 7)
  - idempotency: entities deduplicated by guid so replays do not duplicate records (FED-R04)
  - on_failure: failed deliveries retry with backoff and are marked failed after exhausting attempts (FED-R07, NF01)
- Contract `inbound-federation` [http] ['remote diaspora* pods', 'relay pods'] -> federation (I, n, b, o, u, n, d,  , e, n, t, i, t, i, e, s,  , a, r, e,  , s, i, g, n, a, t, u, r, e, -, v, e, r, i, f, i, e, d, ,,  , d, e, d, u, p, l, i, c, a, t, e, d,  , a, n, d,  , c, a, c, h, e, d,  , -, >,  , F, E, D, -, R, 0, 2, ,,  , F, E, D, -, R, 0, 4, ,,  , F, E, D, -, R, 0, 5, ,,  , F, E, D, -, R, 0, 6, ,,  , F, E, D, -, R, 0, 8)
  - idempotency: inbound entities verified by signature and deduplicated by guid (FED-R02, FED-R04)
- Contract `aspect-scoping` [http] aspects -> posts -> federation (A, s, p, e, c, t,  , m, e, m, b, e, r, s, h, i, p, s,  , d, e, c, i, d, e,  , w, h, i, c, h,  , r, e, s, t, r, i, c, t, e, d,  , p, o, s, t, s,  , a,  , c, o, n, t, a, c, t,  , r, e, c, e, i, v, e, s,  , -, >,  , A, S, P, -, R, 0, 4, ,,  , A, S, P, -, R, 0, 6, ,,  , A, S, P, -, R, 1, 0, ,,  , P, S, T, -, R, 0, 2, ,,  , P, S, T, -, R, 1, 0, ,,  , F, E, D, -, R, 0, 3)
  - idempotency: aspect membership reads are stable until membership changes (ASP-R10)
- Contract `private-messaging` [job] messaging -> remote diaspora* pods (P, r, i, v, a, t, e,  , c, o, n, v, e, r, s, a, t, i, o, n, s,  , b, e, t, w, e, e, n,  , c, o, n, t, a, c, t, s,  , f, e, d, e, r, a, t, e,  , t, o,  , p, a, r, t, i, c, i, p, a, n, t,  , p, o, d, s,  , -, >,  , M, S, G, -, R, 0, 1, ,,  , M, S, G, -, R, 0, 2, ,,  , M, S, G, -, R, 0, 3, ,,  , M, S, G, -, R, 0, 5, ,,  , M, S, G, -, R, 0, 6)
  - idempotency: messages addressed to participant inboxes; guid dedup applies (MSG-R06, FED-R04)
  - on_failure: failed deliveries retry via the federation queue without exposing messages publicly (MSG-R03, MSG-R06, FED-R07)
- Contract `notification-dispatch` [event] ['posts', 'messaging', 'contacts'] -> notifications (C, o, n, t, e, n, t,  , e, v, e, n, t, s,  , c, r, e, a, t, e,  , p, e, r, -, r, e, c, i, p, i, e, n, t,  , n, o, t, i, f, i, c, a, t, i, o, n, s,  , w, i, t, h,  , a, c, t, o, r, s,  , -, >,  , N, T, F, -, R, 0, 1, ,,  , N, T, F, -, R, 0, 2, ,,  , N, T, F, -, R, 0, 3, ,,  , N, T, F, -, R, 0, 5, ,,  , N, T, F, -, R, 0, 6, ,,  , P, S, T, -, R, 0, 7, ,,  , P, S, T, -, R, 0, 8)
  - idempotency: one notification per actor-target pair; duplicate events collapse per NTF-R06
  - on_failure: notification creation failure does not roll back the triggering content write (NTF-R01)
- Contract `email-notify` [job] notifications -> SMTP mail server (P, e, r, -, t, y, p, e,  , e, m, a, i, l,  , p, r, e, f, e, r, e, n, c, e, s,  , g, a, t, e,  , n, o, t, i, f, i, c, a, t, i, o, n,  , e, m, a, i, l, s,  , -, >,  , N, T, F, -, R, 0, 4)
  - idempotency: each notification generates at most one email per enabled type (NTF-R04)
  - on_failure: failed sends retry through Sidekiq; the notification record persists (NTF-R04, NF01)
- Contract `abuse-reporting` [http] posts -> moderation (M, e, m, b, e, r, s,  , f, i, l, e,  , a, b, u, s, e,  , r, e, p, o, r, t, s,  , o, n,  , p, o, s, t, s,  , a, n, d,  , c, o, m, m, e, n, t, s,  , -, >,  , M, O, D, -, R, 0, 1, ,,  , M, O, D, -, R, 0, 2, ,,  , M, O, D, -, R, 0, 7)
  - idempotency: one report per user per item enforced by uniqueness (MOD-R01)

---
Gate status: OK
