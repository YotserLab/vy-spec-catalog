# Spec (generated; do not edit)

**Open-source forum framework where users start discussions, comment, subscribe to threads and moderators govern content via group permissions, locks, flags, suspension and approval.**  (size M)

**Users:** guest: Unauthenticated visitor who can read public content and post only where guest permissions allow; member: Registered user who creates discussions, comments, edits own posts, subscribes and follows tags; moderator: Member of the moderator group who locks, stickies, flags, approves, suspends and tags content; administrator: Member of the administrator group who implicitly holds every permission and manages groups and settings; extension_developer: Developer who extends the forum through the extender API without modifying core

**Scope:** discussion lifecycle: creation via first post, rename, hide, restore and hard delete cascades; comment posts, per-discussion numbering, editing, hiding and visibility scoping; group-based permission model with policy checks and built-in group ids; moderation behaviors shipped as bundled extensions: lock, sticky, flags, suspend, approval; tag taxonomy with hierarchy, per-user read state and visibility rules; notification types, per-user channel preferences, subscriptions and email unsubscribe

**Out of scope:** user authentication, registration, email confirmation, password and OAuth flows; frontend rendering, themes, locales and admin panel screens; full-text search driver internals and realtime transport; payment, billing or premium features; every bundled extension beyond the business rules captured here (mentions, likes detail, messages, gdpr, ai, mcp)

## discussions (DIS) - Discussion lifecycle from creation through first post, rename, hide, restore and cascading delete, plus visibility scoping and metadata counters.
- **Discussion**: id, title, slug, user_id, first_post_id, created_at, last_posted_at, last_posted_user_id, last_post_id, last_post_number, comment_count, participant_count, is_private, is_approved, hidden_at, hidden_user_id, is_locked, is_sticky
- **UserState**: discussion_id, user_id, last_read_post_number, last_read_at, subscription
- States Discussion: active -> hidden -> restored
- States UserState: unread -> reading -> followed | ignored
- `DIS-R01` A discussion is created together with its first post; created_at and user_id are taken from that post and first_post_id points to it.
- `DIS-R02` Setting a discussion title automatically generates its slug by transliterating the title in the site default locale.
- `DIS-R03` Renaming is allowed only to the author who can reply to the discussion, and only while the allow_renaming setting permits it — always, only for single-participant discussions, or within a configured number of minutes after creation.
- `DIS-R04` The author may hide their own discussion only while participant_count is at most 1, it is not already hidden by someone else, and they can still reply; hiding records hidden_at and hidden_user_id and restore clears both.
- `DIS-R05` Discussion visibility hides private discussions unless the actor can viewPrivate, hidden discussions unless the actor authored them or can hide, and zero-comment discussions unless the actor authored them or can editPosts or viewEmpty.
- `DIS-R06` comment_count counts only public, non-hidden comment posts and participants are the distinct users of those posts.
- `DIS-R07` last_posted_at, last_posted_user_id, last_post_id and last_post_number mirror the latest public comment and are recomputed whenever a post is posted, hidden, restored or deleted.
- `DIS-R08` Deleting the last remaining post of a discussion deletes the discussion itself, and deleting a discussion deletes all its posts and notifications.
- `DIS-R09` Event posts such as lock, sticky, rename and tag changes are merged into the timeline — an adjacent mergeable post of the same kind absorbs the new one, and a rename reverted to the original title deletes its event post.
- `DIS-R10` Each post receives a per-discussion number equal to the current maximum plus one, computed atomically at insert time.
- `DIS-R11` A user's read state per discussion stores last_read_post_number and last_read_at, and reading only ever moves the marker forward.
- `DIS-R12` A user may subscribe to a discussion with states follow, ignore or null, and the subscription survives mark-all-as-read.

**Stories:**
- `DIS-UC01` [P1] Member starts a discussion with a first comment (DIS-R01, DIS-R02, DIS-R10)
  - Given a member submits a title and first comment, when the discussion is saved, then the discussion exists with the first post linked, a generated slug and the post numbered 1
  - Given the title contains accented characters, when the slug is generated, then it is transliterated in the site locale
- `DIS-UC02` [P1] Member renames their recent discussion (DIS-R03, DIS-R09)
  - Given the author can reply and allow_renaming permits, when they change the title, then the title updates, a renamed event post is added to the timeline and subscribers are notified
  - Given the discussion is older than the configured rename window, when the author tries to rename, then the change is denied
  - Given the author reverts the title to the original, when saved, then the rename event post is removed by merge logic
- `DIS-UC03` [P2] Member hides their unanswered discussion (DIS-R04, DIS-R05)
  - Given a discussion with at most one participant and no replies, when the author hides it, then hidden_at and hidden_user_id are set and it disappears from listings for others
  - Given a discussion already hidden by a moderator, when the author tries to hide it, then the action is denied
  - Given a hidden discussion, when the author views their own listings, then they still see it while others do not
- `DIS-UC04` [P2] Member deletes a discussion and its posts cascade (DIS-R08, DIS-R07)
  - Given a discussion exists, when it is deleted, then all its posts and related notifications are removed
  - Given the last post of a discussion is deleted, when the deletion completes, then the discussion itself is deleted

## posts (POST) - Comment posts, extensible post types, editing, hiding, privacy flags and the shared creation throttle.
- **Post**: id, discussion_id, number, user_id, type, content, is_private, is_approved, edited_at, edited_user_id, hidden_at, hidden_user_id, created_via, ip_address
- **PostType**: type, class
- States Post: published -> edited -> hidden -> restored -> deleted
- `POST-R01` Posts share one table discriminated by an extensible type column; core registers the comment type and bundled extensions register event types for lock, sticky, rename, tag and approval changes.
- `POST-R02` Revising a comment updates content, sets edited_at and edited_user_id and raises a revised event; an unchanged content revision is a no-op.
- `POST-R03` Post creation and content-bearing edits share a single throttle window — any post created or content-edited by the actor within the last 10 seconds causes subsequent creates and content edits to be throttled unless the actor holds postWithoutThrottle.
- `POST-R04` Hiding a post sets hidden_at and hidden_user_id and restore clears both; hidden posts are excluded from the discussion's public comments and counters.
- `POST-R05` A post flagged is_private is excluded from public comment counts, participant lists and discussion visibility for actors without the matching view permission.
- `POST-R06` Deleting a post removes its notifications, and posts belonging to a deleted discussion are removed with it.
- `POST-R07` Unapproved posts are stored with is_approved false and are treated as private until approved, at which point an approval flag is cleared.
- `POST-R08` ip_address is recorded on posts and created_via records the channel through which the post was created.

**Stories:**
- `POST-UC01` [P1] Member replies to a discussion (POST-R01, POST-R03, DIS-R10)
  - Given a member can reply, when they submit a comment, then a post of type comment is created with the next per-discussion number and the discussion counters refresh
  - Given the same member immediately posts again within the throttle window, when the second create arrives, then it is throttled unless they hold postWithoutThrottle
- `POST-UC02` [P1] Member edits their comment (POST-R02, POST-R03)
  - Given a member edits their comment content, when saved, then edited_at and edited_user_id are set and the content is re-parsed
  - Given a posts.update request that changes no content attribute, when submitted, then it is not throttled
- `POST-UC03` [P2] Moderator hides an abusive comment (POST-R04, POST-R05)
  - Given a moderator hides a comment, when saved, then hidden_at and hidden_user_id are recorded and the post disappears from public comments and counts for regular members
  - Given the hidden post is restored, when restored, then the discussion counters are recomputed
- `POST-UC04` [P3] Extension registers a new post type (POST-R01, DIS-R09)
  - Given an extension registers a MergeableInterface post type, when the event fires, then the post merges with an adjacent same-type post or is deleted when fully reverted

## permissions (PER) - Group-based permission model, built-in groups, policy checks, permission caching and suspension-driven group reduction.
- **Group**: id, name, is_hidden
- **GroupPermission**: group_id, permission
- **PermissionCache**: actor, permissions
- States GroupPermission: granted -> revoked
- `PER-R01` Permissions are stored as group_id plus permission string pairs, and a user's effective permissions are the union of the permissions of all groups they belong to.
- `PER-R02` Members of the administrator group implicitly hold every permission regardless of stored grants.
- `PER-R03` Built-in group ids are administrators 1, guests 2, members 3 and moderators 4.
- `PER-R04` Ability checks go through per-model policies that return allow, deny or null, where null defers the decision to other registered policies or the permission string check.
- `PER-R05` Default grants ship via migrations — members receive discussion.flagPosts, discussion.likePosts, discussion.startWithoutApproval and discussion.replyWithoutApproval; moderators receive discussion.lock, discussion.sticky, discussion.viewFlags, user.suspend, discussion.approvePosts and discussion.tag.
- `PER-R06` A user whose suspended_until is in the future resolves permissions as the guests group only.
- `PER-R07` Permission lookups are cached per request and hasPermissionLike matches permissions by suffix for wildcard-style checks.
- `PER-R08` Visibility of models is enforced by query scopes registered per model class that filter rows the actor may not see.

**Stories:**
- `PER-UC01` [P1] Moderator gains moderation abilities through group membership (PER-R01, PER-R03, PER-R05)
  - Given a user is added to the moderators group, when they request a lock or suspend ability, then the check passes because the group holds the permission
  - Given a regular member, when they attempt the same ability, then the policy denies or the permission string is absent
- `PER-UC02` [P1] Administrator bypasses explicit grants (PER-R02)
  - Given a user in the administrators group, when any permission is checked, then it returns true even without a stored grant
- `PER-UC03` [P2] Suspended member loses privileges (PER-R06, MOD-R04)
  - Given a member with suspended_until in the future, when their permissions resolve, then only guest-group permissions apply
  - Given the suspension timestamp passes, when permissions resolve again, then normal group permissions apply

## moderation (MOD) - Moderation behaviors shipped as bundled extensions covering discussion lock and sticky, post flags, user suspension and content approval.
- **Discussion**: is_locked, is_sticky
- **User**: suspended_until, suspend_reason, suspend_message
- **Flag**: post_id, user_id, type, reason, reason_detail, created_at
- **EventPost**: type, discussion_id
- States Discussion: unlocked -> locked -> unlocked
- States Flag: flagged -> cleared
- States User: active -> suspended -> unsuspended
- `MOD-R01` Setting is_locked on a discussion raises lock or unlock events; while locked, only actors who can lock may reply, and toggling creates a merged event post in the timeline.
- `MOD-R02` Locking or unlocking by someone other than the discussion author notifies the author through a dedicated blueprint.
- `MOD-R03` Sticky discussions are pinned to the top of tag and default discussion listings while the sticky flag is set.
- `MOD-R04` Flags attach to posts with a type, optional reason and reason detail; members can flag by default, viewing flags requires discussion.viewFlags possibly scoped per tag, and deleting a post deletes its flags.
- `MOD-R05` Suspending a user sets suspended_until, suspend_reason and suspend_message, revokes their sessions and reduces their permissions to the guest group until the timestamp passes; administrators and the actor themselves cannot be suspended.
- `MOD-R06` Unsuspending clears the suspension fields and sends an unsuspended notification by alert and email.
- `MOD-R07` When approval is required, new posts are stored with is_approved false, treated as private and paired with an approval-type flag; users holding startWithoutApproval or replyWithoutApproval skip the gate for new discussions or replies respectively.
- `MOD-R08` Approving content clears the approval flag and makes the post and its discussion visible; hiding unapproved content keeps it private.
- `MOD-R09` Moderation actions raise audit events when the audit extension is enabled, recording actor and target identifiers.

**Stories:**
- `MOD-UC01` [P1] Moderator locks a discussion (MOD-R01, MOD-R02)
  - Given a moderator sets is_locked, when saved, then replies are denied for non-moderators, a locked event post appears in the timeline and the author is notified
  - Given a locked discussion, when a user without lock permission replies, then the reply is denied
  - Given the discussion is unlocked, when saved, then an unlocked event post appears and normal reply rules resume
- `MOD-UC02` [P1] Moderator suspends a disruptive user (MOD-R05, MOD-R06, PER-R06)
  - Given a moderator suspends a member with a future suspended_until, when saved, then the member's sessions are revoked, an alert and email are sent and their permissions resolve as guest
  - Given an administrator or the actor themselves, when suspension is attempted, then it is denied
  - Given the suspension is lifted, when unsuspended, then the member regains permissions and receives an unsuspended notification
- `MOD-UC03` [P2] Member flags a post and moderator reviews flags (MOD-R04)
  - Given a member flags a post, when the flag is created, then it records post, user, type and reason and appears to users with viewFlags
  - Given a user without viewFlags, when listing flags, then flags on discussions in tags they cannot view are excluded
  - Given the flagged post is deleted, when the deletion completes, then its flags are deleted
- `MOD-UC04` [P2] New member content awaits approval (MOD-R07, MOD-R08)
  - Given a member without startWithoutApproval creates a discussion, when saved, then the post and discussion are marked unapproved, treated as private and an approval flag is created
  - Given a moderator approves the post, when approved, then the flag clears and the content becomes visible
  - Given a member holding replyWithoutApproval, when they reply, then the reply is approved immediately without a flag

## tags (TAG) - Tag taxonomy with hierarchy, primary and visibility flags, per-user read state, discussion tagging and metadata counters.
- **Tag**: id, name, slug, description, color, icon, icon_image_path, position, parent_id, is_primary, is_restricted, is_hidden, default_sort, discussion_count, last_posted_at, last_posted_discussion_id, last_posted_user_id
- **TagState**: tag_id, user_id, marked_as_read_at, is_hidden
- States Tag: active -> hidden -> restored
- States TagState: unread -> read -> hidden
- `TAG-R01` A tag carries name, unique slug, description, color, icon, position, parent hierarchy, is_primary, is_restricted, is_hidden, default_sort and discussion counters.
- `TAG-R02` discussion_count and the last_posted fields are refreshed whenever discussions are tagged or untagged so tag listings reflect activity.
- `TAG-R03` Changing a discussion's tags requires the discussion.tag permission, granted to moderators by default.
- `TAG-R04` Each user has a per-tag state storing marked_as_read_at and is_hidden, used for unread indicators and hiding tags from personal listings.
- `TAG-R05` Hidden tags are excluded from the all-discussions page and tag listings for actors without permission, and restricted tags gate visibility of their discussions through tag-scoped permission checks.
- `TAG-R06` Tag changes on a discussion create a tagged event post merged into the timeline.
- `TAG-R07` Tag slugs are generated through a UTF-8 aware slug driver and uniqueness is enforced at the database level.

**Stories:**
- `TAG-UC01` [P1] Moderator creates a tag and tags a discussion (TAG-R01, TAG-R02, TAG-R03, TAG-R06)
  - Given a moderator creates a tag named Bug Reports, when saved, then it receives a unique slug, default color and position and appears in tag listings
  - Given the moderator tags a discussion, when saved, then the tag's discussion_count increments, last_posted fields update and a tagged event post is added
- `TAG-UC02` [P2] Member manages personal tag state (TAG-R04, TAG-R05)
  - Given a member marks a tag as read, when saved, then marked_as_read_at is stored per user and unread indicators clear
  - Given a member hides a tag, when listings render, then that tag no longer appears for them while remaining visible to others
- `TAG-UC03` [P3] Member without tag permission attempts to retag (TAG-R03)
  - Given a member lacks discussion.tag, when they submit tag changes on a discussion, then the change is denied

## notifications (NTF) - Notification model, typed blueprints with alert and email channels, per-user preferences, discussion subscriptions and unsubscribe tokens.
- **Notification**: id, user_id, from_user_id, type, subject_id, data, created_at, read_at, deleted_at, is_deleted
- **NotificationBlueprint**: type, channels, subject
- **UnsubscribeToken**: token, user_id
- States Notification: unread -> read -> deleted
- `NTF-R01` A notification belongs to a user, optionally records from_user, carries a type registered through a blueprint, points to a morph subject such as a post or discussion and stores created_at, read_at and soft-delete fields.
- `NTF-R02` Each notification type declares which channels it supports, alert and/or email, and per-user preferences keyed by type decide whether each channel is used.
- `NTF-R03` NotificationSyncer syncs blueprint notifications to their visible recipients, and blueprints define both the subject and who may see it.
- `NTF-R04` Users can subscribe to a discussion as follow, ignore or unsubscribed; the followAfterCreate preference automatically follows a discussion the user creates, and the subscription survives mark-all-as-read.
- `NTF-R05` New public replies enqueue a notification job to the discussion's followers excluding the author, and approval of pending content triggers the same notification path.
- `NTF-R06` Notifications whose subject is no longer visible to the recipient are filtered out before delivery.
- `NTF-R07` Email unsubscribe tokens let recipients opt out of notification emails without logging in.

**Stories:**
- `NTF-UC01` [P1] Follower is notified of a new reply (NTF-R04, NTF-R05, NTF-R06)
  - Given a user follows a discussion, when someone else posts a public reply, then a new-post notification job runs for the followers excluding the author
  - Given a follower lacks visibility of the new post, when notifications are prepared, then that notification is filtered out
- `NTF-UC02` [P1] User controls notification channels per type (NTF-R02, NTF-R07)
  - Given a user disables email for a notification type, when the notification fires, then only the alert channel is used according to preferences
  - Given a recipient clicks an unsubscribe link, when the token is validated, then email notifications for that type stop without requiring login
- `NTF-UC03` [P2] User reads and clears notifications (NTF-R01)
  - Given unread notifications exist, when the user marks all as read, then read_at is set and unread counts drop while discussion subscriptions are preserved

## Non-functional
- `NF01` Discussion counters (comment_count, participant_count, last_post fields) are recomputed from the posts table on every post lifecycle event rather than incremented incrementally.
- `NF02` Permission resolution is group-union based with an administrator bypass, cached per request, and every ability check flows through overridable model policies.
- `NF03` Post creation and content edits share one throttle window so re-parsing content cannot be spammed through either path.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream flarum/framework at commit 74d12231b857606147482f40e6a6578e40381b49 on the 2.x branch, including the bundled extensions under extensions/.
- `A02` Lock, sticky, flags, suspend and approval behaviors are treated as core product behavior even though they ship as bundled extensions.
- `A03` Configuration settings such as allow_renaming and notification preferences are site-level settings whose defaults vary by installation.

## Constraints
- **team**: Flarum core team plus community extension maintainers
- **deadline**: na: rolling 2.x releases driven by the community roadmap
- **budget_monthly**: na: MIT-licensed open-source project without a paid budget
- **infra_allowed**: ['PHP >= 8.1 runtime', 'MySQL or MariaDB', 'Redis for cache and queues (optional)']
- **infra_forbidden**: ['Kafka', 'Elasticsearch', 'serverless-only runtime']

## Technical plan
- **backend**: PHP 8.1+ framework (flarum/framework) on Illuminate components, extended via the extender API
- **database**: MySQL/MariaDB via Eloquent ORM
- **cache_queue**: Illuminate cache and queue contracts; Redis optional
- **realtime**: none in core; realtime is delegated to optional extensions
- **frontend**: forum JavaScript frontend and admin (out of scope)
- `D01` Store all post kinds in one polymorphic posts table discriminated by a type column
  - because: event posts (lock, sticky, rename, tag, approval) merge into a single timeline and NF01 recomputes counters from the posts table
  - rejected: a dedicated table per post type
  - accepted_loss: type-specific fields live in JSON-ish columns and validation moves to the application layer
  - revisit_when: post-table query performance degrades at scale
- `D02` Ship lock, sticky, flags, suspend and approval as bundled extensions over the core extender API
  - because: keeps core minimal while the spec treats them as product behavior (assumption A02)
  - rejected: hard-coding moderation into the framework core
  - accepted_loss: behavior is split across extension boundaries
  - revisit_when: extension indirection measurably slows moderation paths
- `D03` Resolve permissions as a group-union with an administrator bypass, cached per request, through overridable model policies
  - because: NF02 requires fast cached checks and every ability check flows through policies
  - rejected: per-endpoint ACL lists
  - accepted_loss: cache invalidation must be handled on group changes
  - revisit_when: permission resolution latency becomes measurable
- `D04` Share one throttle window between post creation and content edits
  - because: NF03: both paths trigger the same expensive content re-parsing
  - rejected: independent throttles per action
  - accepted_loss: edit-heavy users consume the same window as posters
  - revisit_when: legitimate editing workflows are throttled

## Data model
- **Discussion**: id, title, slug, user_id, first_post_id, created_at, last_posted_at, last_posted_user_id, last_post_id, last_post_number, comment_count, participant_count, is_private, is_approved, hidden_at, hidden_user_id, is_locked, is_sticky
  - first_post_id -> Post (many-to-one)
  - last_post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
- **UserState**: discussion_id, user_id, last_read_post_number, last_read_at, subscription
  - discussion_id -> Discussion (many-to-one)
  - user_id -> User (many-to-one)
- **User**: suspended_until, suspend_reason, suspend_message
- **Flag**: post_id, user_id, type, reason, reason_detail, created_at
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
- **EventPost**: type, discussion_id
  - discussion_id -> Discussion (many-to-one)
- **Notification**: id, user_id, from_user_id, type, subject_id, data, created_at, read_at, deleted_at, is_deleted
  - user_id -> User (many-to-one)
  - from_user_id -> User (many-to-one)
- **NotificationBlueprint**: type, channels, subject
- **UnsubscribeToken**: token, user_id
  - user_id -> User (many-to-one)
- **Group**: id, name, is_hidden
- **GroupPermission**: group_id, permission
  - group_id -> Group (many-to-one)
- **PermissionCache**: actor, permissions
- **Post**: id, discussion_id, number, user_id, type, content, is_private, is_approved, edited_at, edited_user_id, hidden_at, hidden_user_id, created_via, ip_address
  - discussion_id -> Discussion (many-to-one)
  - user_id -> User (many-to-one)
  - type -> PostType (many-to-one)
- **PostType**: type, class
- **Tag**: id, name, slug, description, color, icon, icon_image_path, position, parent_id, is_primary, is_restricted, is_hidden, default_sort, discussion_count, last_posted_at, last_posted_discussion_id, last_posted_user_id
  - parent_id -> Tag (many-to-one)
  - last_posted_discussion_id -> Discussion (many-to-one)
- **TagState**: tag_id, user_id, marked_as_read_at, is_hidden
  - tag_id -> Tag (many-to-one)
  - user_id -> User (many-to-one)

## Contracts
- Contract `post_lifecycle_api` [http] posts -> discussions (POST-R01, POST-R02, DIS-R01, DIS-R08, DIS-R10)
  - idempotency: post numbering is atomic per discussion; deletes are idempotent
- Contract `moderation_actions` [http] moderation -> posts -> notifications -> discussions (MOD-R01, MOD-R03, MOD-R05, MOD-R07, MOD-R08)
  - idempotency: lock/sticky/approve toggles are idempotent state changes
- Contract `notification_dispatch` [job] notifications -> Notification email channel (NTF-R01, NTF-R02, NTF-R05, NTF-R06, NTF-R07)
  - idempotency: each notification row is delivered once per channel per user preference
  - on_failure: failed deliveries stay queued/retried by the queue driver; unsubscribe tokens gate email (NTF-R07)
- Contract `permission_enforcement` [http] permissions -> discussions -> posts -> moderation -> tags (PER-R01, PER-R04, PER-R06, PER-R07, PER-R08)
  - idempotency: ability checks are pure reads cached per request

---
Gate status: OK
