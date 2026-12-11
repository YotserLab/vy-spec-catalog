# Spec (generated; do not edit)

**Self-hosted forum where members create categorized topics and posts, earn reputation by voting, and moderators govern content via flags, queues, bans and privilege groups.**  (size M)

**Users:** guest: Unauthenticated visitor or crawler who can read public categories and post only when guest privileges allow; member: Registered user who creates topics and posts, votes, follows threads and earns reputation; privileged_member: Member holding admin, global-moderator or any category-moderator role who bypasses reputation limits; moderator: Category or global moderator who locks, pins, deletes, restores, purges, flags and manages the post queue; administrator: Full administrator who bypasses category privilege checks and configures groups and settings

**Scope:** topic creation, replies, editing, scheduled publishing, pinning, locking, moving, tagging and deletion lifecycle; post editing windows, soft delete, purge, post-to-post replies and voting with reputation effects; category hierarchy, per-category privilege grants and default privilege assignment on creation; flag reporting workflow, user bans, mutes, reputation-gated posting restrictions and the moderation post queue; post attachment and upload lifecycle discovered from post content

**Out of scope:** user authentication, sessions, password reset, OAuth and registration flows beyond post eligibility checks; plugin and theme development, hook implementation and admin panel screens; chat/messaging, rewards, digests, emails and ActivityPub federation protocol details; search engine internals, analytics and sitemap generation; payment, billing or premium license enforcement

## topics (TOP) - Topic creation, replies, validation, tags, scheduling, pinning, locking, moving and soft-delete lifecycle.
- **Topic**: tid, uid, cid, mainPid, title, slug, timestamp, lastposttime, postcount, viewcount, upvotes, downvotes, locked, pinned, pinExpiry, deleted, scheduled, tags, thumbs
- **TopicEvent**: tid, type, uid, timestamp, fromCid
- **Tag**: name, topic_count
- States Topic: active -> locked | scheduled | deleted -> restored -> purged
- States Tag: active -> orphaned -> removed
- `TOP-R01` Creating a topic requires the topics:create privilege in an existing local category, plus topics:tag when tags are supplied; guests post only when guest privileges allow.
- `TOP-R02` A missing title is generated from the first sentence of the post content and marked as generated.
- `TOP-R03` Title and content length are validated against configured minimum and maximum lengths after stripping HTML tags, and the check is skipped for administrators.
- `TOP-R04` Tags are deduplicated, cleaned to the configured maximum tag length, must each be at least the minimum tag length (default 3) and must satisfy the category minTags and maxTags bounds.
- `TOP-R05` A topic whose timestamp is in the future is stored as scheduled, auto-pinned, excluded from normal category listings and published by a per-minute job that restores, notifies followers and unpins it.
- `TOP-R06` Scheduled topics cannot be pinned or unpinned manually, cannot be soft-deleted (only purged) and are readable only by users holding topics:schedule.
- `TOP-R07` Locking or unlocking a topic requires admin-or-mod of its category; a locked topic rejects replies and edits or deletes by non-moderators while admins and moderators retain access.
- `TOP-R08` Deleting a topic is a soft delete that hides it from listings; restore reverses it; deleting an already deleted topic or restoring a live one is rejected, and scheduled topics reject delete entirely.
- `TOP-R09` Replies to a deleted topic are rejected for non-admin/moderators, and replies to a scheduled topic are timestamped one millisecond after the topic lastposttime.
- `TOP-R10` Pinning a topic also pins it in every crosspost category and removes it from that category's normal listing sets; unpinning restores entries scored by lastposttime, postcount, votes and viewcount.
- `TOP-R11` A pin expiry must be a numeric timestamp in the future; expired pins are automatically unpinned when pinned topic lists are read.
- `TOP-R12` Moving a topic to a different category rewrites every category index including tag sets, updates tag counts, logs a move event with the origin category and is rejected when source and target are equal.
- `TOP-R13` A topic owner who is not admin or moderator may move their own topic only while it is unlocked, not deleted and has at most movingTopicsMaxPosts posts, which defaults to 5 when the setting is not numeric.
- `TOP-R14` Editing the main post can rename the topic title and regenerate its slug as tid/slug, update tags (requiring topics:tag) and replace thumbnails; editing a non-main post cannot rename the topic.
- `TOP-R15` Scheduled-topic rescheduling is only allowed on the main post by a user holding topics:schedule, and the new timestamp must be numeric.

**Stories:**
- `TOP-UC01` [P1] Member creates a topic with title, content and tags in a category (TOP-R01, TOP-R03, TOP-R04)
  - Given a member with topics:create and topics:tag privileges, when they post a valid title, content and in-range tags, then a topic and main post are created and the member follows it when followTopicsOnCreate is set
  - Given a title shorter than the configured minimum, when a non-admin submits it, then creation fails with title-too-short
  - Given more tags than the category maxTags, when the member submits, then creation fails with too-many-tags
- `TOP-UC02` [P1] Member replies to an open topic (TOP-R07, TOP-R09)
  - Given an unlocked, non-deleted topic, when a privileged member replies, then a post is appended, topic lastposttime advances and followers are notified
  - Given a locked topic, when a non-moderator replies, then the reply is rejected with topic-locked
  - Given a deleted topic, when a non-moderator replies, then the reply is rejected with topic-deleted
- `TOP-UC03` [P2] Moderator schedules a topic for future publication (TOP-R05, TOP-R06, TOP-R15)
  - Given a future timestamp and topics:schedule privilege, when a topic is created, then it is pinned, hidden from category listings and published automatically when the time arrives
  - Given a scheduled topic, when a moderator tries to pin or delete it, then the operation is rejected
- `TOP-UC04` [P2] Moderator pins, locks and later moves a topic (TOP-R07, TOP-R10, TOP-R11, TOP-R12)
  - Given an admin-or-mod, when they pin a topic, then it leaves the normal category sets and appears in the pinned set of its own and crosspost categories
  - Given a pin expiry in the past, when the expiry check runs, then the topic is automatically unpinned
  - Given a move to another category, when it completes, then the topic appears in the target category indexes and a move event records fromCid
- `TOP-UC05` [P3] Member edits the main post to retitle the topic (TOP-R14)
  - Given the author edits the main post with a new title, when the edit succeeds, then the topic title and slug are regenerated and a history diff is stored when post history is enabled
  - Given a non-main post edit with a title, when submitted, then the topic title remains unchanged

## posts (POST) - Post editing windows and privileges, soft delete and purge, post-to-post replies, voting and reputation effects.
- **Post**: pid, uid, tid, cid, content, sourceContent, timestamp, edited, deleted, deleterUid, toPid, upvotes, downvotes, votes, replies, uploads
- **PostVote**: pid, uid, type, timestamp
- **PostDiff**: pid, uid, oldContent, newContent, edited, timestamp
- States Post: active -> edited -> deleted -> restored -> purged
- States PostVote: none -> upvoted | downvoted -> unvoted
- `POST-R01` Post creation requires a valid uid where 0 denotes a guest and a toPid reply target must be numeric or a remote URI.
- `POST-R02` Non-moderator edits are allowed only within postEditDuration seconds of the post timestamp; users below newbieReputationThreshold get the shorter newbiePostEditDuration when it is configured above zero.
- `POST-R03` Editing requires the posts:edit privilege in the post's category plus ownership, per-post editor membership, group editor membership or moderator status; administrators always may.
- `POST-R04` A locked topic blocks edits and deletes for non-moderators, and a deleted post can be edited only by its deleterUid or a moderator.
- `POST-R05` Non-moderator deletes are allowed only within postDeleteDuration seconds, and an owner may delete only while deleterUid is 0 or equals the owner uid.
- `POST-R06` Purging posts permanently removes them from every index including votes, bookmarks, reply chains, diffs, editor groups and upload associations, and requires purge privilege plus owner-or-moderator status or administrator.
- `POST-R07` The main post of a topic cannot be moved to another topic.
- `POST-R08` Editing the main post may change topic title, slug, tags and thumbnails while editing any other post cannot rename the topic.
- `POST-R09` A content history diff is saved only when post history is enabled and the content, title, tags or thumbnails actually changed.
- `POST-R10` A user holds at most one vote per post; casting the opposite vote first removes the previous one, and unvote clears whichever vote exists.
- `POST-R11` Voting on your own post is rejected with a self-vote error.
- `POST-R12` Upvoting and downvoting require the posts:upvote or posts:downvote privilege in the post's category; both are blocked when the reputation system is disabled and downvotes additionally when downvote:disabled is set.
- `POST-R13` Non-privileged voters need reputation at least min:rep:upvote or min:rep:downvote and stay under configured per-day vote totals and per-target-user daily caps.
- `POST-R14` Each vote recomputes upvotes, downvotes and votes equal to upvotes minus downvotes, updates the post and topic vote rankings and changes the author reputation by plus or minus one.
- `POST-R15` When a post's vote total falls at or below the negative auto-flag threshold, a flag is automatically created on behalf of the first administrator and moderators are notified.

**Stories:**
- `POST-UC01` [P1] Member edits their own recent post (POST-R02, POST-R03, POST-R09)
  - Given a member who authored a post within the edit window, when they submit new content, then the post is updated, reparsed and a diff is stored when history is enabled
  - Given a post older than postEditDuration, when a non-moderator tries to edit, then the edit is rejected with post-edit-duration-expired
  - Given a locked topic, when a non-moderator edits a post, then the edit is rejected with topic-locked
- `POST-UC02` [P1] Member deletes own post and moderator restores it (POST-R05, POST-R04)
  - Given a post within the delete window, when the owner deletes it, then it is soft-deleted, removed from category recent posts and its flag is resolved
  - Given a deleted post, when a user without posts:view_deleted or ownership views it, then it is filtered out of listings
- `POST-UC03` [P1] Members upvote and downvote a post (POST-R10, POST-R11, POST-R12, POST-R13, POST-R14)
  - Given two distinct members with sufficient reputation, when one upvotes and the other downvotes, then votes equals zero and the author reputation is unchanged
  - Given a user who already upvoted, when they upvote again, then the previous vote is removed and the new one applied
  - Given a user voting on their own post, when the vote is submitted, then it is rejected with self-vote
  - Given a voter below min:rep:upvote who is not privileged, when they try to upvote, then the vote is rejected for insufficient reputation
- `POST-UC04` [P2] Moderator purges a spam post (POST-R06, POST-R07)
  - Given a moderator with purge privilege in the category, when they purge a non-main post, then the post and all its associations are permanently removed and open flags on it are resolved
  - Given the main post of a topic, when a move is attempted, then it is rejected with cant-move-mainpost
- `POST-UC05` [P3] System auto-flags a heavily downvoted post (POST-R15)
  - Given a post whose votes reach the negative threshold, when vote counts are recomputed, then an auto-flag is created and moderators are notified

## moderation (MOD) - Content flagging workflow, user bans and mutes, reputation-gated posting delays and the moderation post queue.
- **Flag**: flagId, type, targetId, targetUid, cid, state, assignee, datetime, reports
- **FlagReport**: flagId, uid, reason, timestamp
- **BanRecord**: key, uid, type, timestamp, expire, reason
- **QueueItem**: id, uid, type, data, timestamp
- States Flag: open -> wip -> resolved | rejected
- States QueueItem: queued -> approved | rejected -> removed
- States BanRecord: active -> expired -> lifted
- `MOD-R01` Flag states are exactly open, wip, resolved and rejected, and update requests carrying any other state name are ignored.
- `MOD-R02` Flagging a post requires reputation at least min:rep:flag or admin-or-moderator status, and a non-privileged reporter cannot flag a privileged target.
- `MOD-R03` Flagging a target that already has an open flag adds a report to the existing flag and resets its state to open instead of creating a duplicate.
- `MOD-R04` Deleting a flagged post automatically resolves its flag.
- `MOD-R05` Resolving or rejecting a flag rescinds related flag notifications when the corresponding action configuration is set to rescind.
- `MOD-R06` Banning removes the user from every system group except banned-users and joins banned-users; a missing or past until value stores a permanent ban with expire 0.
- `MOD-R07` Unbanning restores only registered-users plus verified-users or unverified-users based on email confirmation; previous moderator or administrator memberships are not restored.
- `MOD-R08` A timed ban whose expire timestamp has passed is treated as expired when user data is read, and a banned user may still log in if the banned-users group or an override grants local:login.
- `MOD-R09` A mute with mutedUntil equal to 0 is indefinite; a future mutedUntil blocks posting and queueing until it passes, and the error reports the remaining minutes or hours.
- `MOD-R10` Accounts younger than initialPostDelay seconds cannot post, every user must wait postDelay seconds between posts and administrators or moderators are exempt.
- `MOD-R11` Users with reputation below newbieReputationThreshold must wait newbiePostDelay seconds between posts unless they belong to a group exempt from new-user restrictions.
- `MOD-R12` When the post queue is enabled, non-privileged users who are below the reputation threshold, have zero posts or submit content with disallowed external links have their topic, reply or crosspost queued instead of published.
- `MOD-R13` Queue entries are validated on submission with the matching create, reply or crosspost privilege plus title, content and tag rules, and queueing enforces the queue-specific post delay.
- `MOD-R14` Rejecting a queued crosspost records its topic id in the rejected set so future crossposts of the same topic are refused with crosspost-already-rejected.
- `MOD-R15` Queue review notifications are pushed to administrators, global moderators and the moderators of the target category.

**Stories:**
- `MOD-UC01` [P1] Member reports an abusive post and moderator resolves the flag (MOD-R02, MOD-R03, MOD-R04)
  - Given a member with enough reputation, when they flag a post, then a flag is created in state open and moderators are notified
  - Given a second member flags the same post, when the report is added, then the existing flag reopens with an additional report rather than duplicating
  - Given a moderator resolves the flag, when the flag is updated, then its state becomes resolved and related notifications may be rescinded
  - Given a flagged post is deleted, when the deletion completes, then its flag is automatically resolved
- `MOD-UC02` [P1] Moderator bans a spammer temporarily (MOD-R06, MOD-R08)
  - Given a moderator bans a user with a future expiry, when the ban is applied, then the user joins banned-users, leaves other system groups and receives a ban email
  - Given the expiry passes, when the user's data is next read, then the ban is treated as expired
  - Given a permanently banned user, when they attempt to log in, then login is denied unless a local:login override exists
- `MOD-UC03` [P2] New member hits posting rate limits and mute (MOD-R09, MOD-R10, MOD-R11)
  - Given an account younger than initialPostDelay, when they try to post, then the post is rejected as user-too-new
  - Given a low-reputation user posting twice within newbiePostDelay, when the second post arrives, then it is rejected with the newbie delay error
  - Given a muted user, when they attempt to post before mutedUntil, then the post is rejected reporting the remaining mute time
- `MOD-UC04` [P2] Moderator reviews the post queue (MOD-R12, MOD-R13, MOD-R14, MOD-R15)
  - Given queue enabled and a low-reputation member submits a topic, when it is submitted, then a queue item is created and moderators plus category moderators are notified
  - Given a queued crosspost is rejected, when the rejection is recorded, then resubmitting a crosspost for the same topic returns crosspost-already-rejected
  - Given a queued item is approved, when submission runs, then the stored topic, reply or crosspost payload is published through the normal creation path

## categories (CAT) - Category hierarchy, creation defaults, privilege assignment, ordering, disabling and counters.
- **Category**: cid, name, handle, slug, description, parentCid, order, disabled, link, topic_count, post_count, numRecentReplies, subCategoriesPerPage, minTags, maxTags, postQueue
- **CategoryPrivilege**: cid, groupName, privilege
- States Category: active -> disabled -> deleted
- `CAT-R01` A category without a name defaults to Category followed by its cid, and its slug is always cid/slugified-name.
- `CAT-R02` Category ids come from the global nextCid counter and each category gets a unique handle derived from its slug.
- `CAT-R03` A category created without an explicit order is placed at the top of its parent's children by scoring one below the current first child.
- `CAT-R04` On creation the default privilege set goes to registered-users and fediverse, the moderator set adds schedule, view_deleted and purge for administrators and Global Moderators, and guests and spiders receive only find, read and topics:read.
- `CAT-R05` Categories support a parentCid hierarchy whose children are listed ordered by the order score, and subcategories paginate at subCategoriesPerPage.
- `CAT-R06` A disabled category is excluded from topic and post listings and its privileges resolve as inaccessible for regular members.
- `CAT-R07` topic_count and post_count on the category object track created and purged topics and posts.
- `CAT-R08` cloneFromCid copies settings from an existing category and cloneChildren additionally duplicates its subcategory tree.
- `CAT-R09` Category names are indexed lowercase truncated to 200 characters and suffixed with the cid to keep the name index unique.
- `CAT-R10` Per-category minTags and maxTags bound topic tagging, and a per-category postQueue flag controls whether the moderation queue applies to it.

**Stories:**
- `CAT-UC01` [P1] Administrator creates a discussion category (CAT-R01, CAT-R02, CAT-R03, CAT-R04)
  - Given an administrator creates a category named Announcements, when it is saved, then it receives the next cid, a slug of cid/announcements and default privileges for members, moderators and guests
  - Given a parent category with children, when a child is created without order, then it is inserted at the top of the children list
- `CAT-UC02` [P2] Administrator disables a category (CAT-R06)
  - Given an administrator disables a category, when members list topics, then that category's topics no longer appear and its privileges resolve as inaccessible
- `CAT-UC03` [P3] Administrator clones a category tree (CAT-R08)
  - Given an existing category with subcategories, when a new category is created with cloneFromCid and cloneChildren, then settings and the child tree are duplicated

## users (USR) - User reputation, privilege resolution through groups, posting eligibility thresholds and remote-user handling.
- **User**: uid, username, userslug, reputation, postcount, topiccount, flags, banned, banned:expire, joindate, lastposttime, lastqueuetime, email:confirmed
- **GroupMembership**: uid, groupName
- States User: registered -> verified | banned -> unbanned
- `USR-R01` Reputation is an integer per user that increases by one for each upvote received and decreases by one for each downvote, and is also kept in the users:reputation ranking.
- `USR-R02` A user counts as privileged when they are an administrator, a global moderator or a moderator of any category, and privileged status bypasses vote limits, the post queue and external-link restrictions.
- `USR-R03` Default category privileges map registered-users and fediverse to the standard member set, administrators and Global Moderators to the extended moderator set, and guests and spiders to read-only access.
- `USR-R04` A post containing external links is rejected for a non-privileged user whose reputation is below min:rep:post-links; internal links do not count toward the limit.
- `USR-R05` Login is denied to a banned user unless the banned-users group or a per-user override grants the local:login privilege.
- `USR-R06` Unbanning rejoins only registered-users and verified-users or unverified-users based on email confirmation; prior moderator and administrator group memberships are not restored.
- `USR-R07` Guest posting with a handle is allowed only when guest handles are enabled, the handle is within maximumUsernameLength and its slug does not collide with an existing user.
- `USR-R08` Remote ActivityPub users identified by URI bypass local post-delay and mute checks and may purge their own remote content.
- `USR-R09` postcount, topiccount and flag counters are recomputed from per-user sorted sets after mutations rather than trusted as stored fields.

**Stories:**
- `USR-UC01` [P1] Member earns reputation through votes (USR-R01, USR-R02)
  - Given a member receives an upvote, when the vote is counted, then their reputation increases by one and the users:reputation ranking updates
  - Given a member receives a downvote, when the vote is counted, then their reputation decreases by one
  - Given a privileged member, when they vote, then reputation minimums and daily caps do not apply
- `USR-UC02` [P1] Member posts content containing links (USR-R02, USR-R04)
  - Given a member below min:rep:post-links who is not privileged, when their post contains an external link, then posting fails with the not-enough-reputation-to-post-links error
  - Given the same member posts only internal links, when validated, then the post is accepted
- `USR-UC03` [P2] Banned member attempts to return (USR-R05, USR-R06)
  - Given a banned member, when they try to log in, then access is denied unless a local:login override exists
  - Given the ban is lifted, when the unban completes, then the member regains only baseline groups and must be re-granted moderator roles manually

## uploads (UPL) - Upload discovery from post content, association lifecycle on edit and purge, and orphan cleanup.
- **Upload**: path, md5, size, timestamp
- **PostUpload**: pid, path
- States Upload: referenced -> associated -> orphaned -> deleted
- `UPL-R01` Upload references are extracted from post content by matching assets upload file paths, normalized to posix form with resized suffixes stripped, and only paths under the upload root that exist on disk are kept.
- `UPL-R02` Upload paths that would escape the upload root through traversal segments are rejected during extraction.
- `UPL-R03` Thumbnails of the main post's topic are added as uploads for that post, while thumbnails that are absolute URLs are excluded.
- `UPL-R04` Saving a post associates every discovered upload path with the pid, and file size metadata is stored per upload keyed by the md5 of its path.
- `UPL-R05` Editing a post syncs its upload set so newly referenced paths are associated and removed paths are dissociated.
- `UPL-R06` Purging a post dissociates all of its uploads, and a scheduled job periodically deletes upload files that no post references anymore.

**Stories:**
- `UPL-UC01` [P1] Member embeds an uploaded file in a post (UPL-R01, UPL-R02, UPL-R04)
  - Given a post whose content references an existing file under the uploads directory, when the post is saved, then the upload path is associated with the pid and its size metadata is stored
  - Given content referencing a path that escapes the upload root, when the post is parsed, then the path is rejected and not associated
- `UPL-UC02` [P2] Member edits a post to swap images (UPL-R05)
  - Given a post with an associated upload, when the edit removes the reference and adds another, then the old upload is dissociated and the new one associated
- `UPL-UC03` [P3] System cleans orphaned uploads (UPL-R06)
  - Given an upload file no post references, when the cleanup job runs, then the orphaned file is deleted

## Non-functional
- `NF01` Content is stored as per-entity hashes plus sorted-set indexes; counters such as postcount, votes and topic_count are derived aggregates recomputed on every mutation rather than incremented blindly.
- `NF02` Privileges are resolved through group membership evaluated per category, and plugin hooks can alter every authorization result, so access decisions are never purely static.
- `NF03` Federated remote entities use URI identifiers stored in parallel remote indexes so they never collide with local numeric ids, and remote categories are identified by cid -1.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream NodeBB/NodeBB at commit cffa0bae48f892b1491caa2e28f654523a663cd5 on the master branch.
- `A02` ActivityPub federation is modeled only where it changes local business rules (remote ids, cid -1, self-purge, bypass of local rate limits).
- `A03` Configuration thresholds referenced in rules (post delays, reputation minimums, queue settings) are site settings whose defaults vary by installation.

## Constraints
- **team**: NodeBB community (NodeBB/NodeBB maintainers)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hostable open-source codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['node.js runtime', 'mongodb as primary datastore', 'postgresql (supported datastore)', 'redis for pub/sub and caching', 'smtp for outbound mail']
- **infra_forbidden**: ['vendor-hosted-only control plane required for core runtime', 'non-document primary datastore other than postgres']

## Technical plan
- **backend**: Node.js monolith (app.js + src/) on Express with socket.io for realtime; plugin system via hook/loader
- **database**: MongoDB as primary datastore; PostgreSQL supported as alternative
- **cache_queue**: Redis for pub/sub fan-out, session and cache data
- **frontend**: webpack-built public and admin bundles served by the same Node.js process
- **api**: Express routes plus socket.io events; plugin hooks extend every domain
- `D01` Content is stored as per-entity hashes plus sorted-set indexes, with counters recomputed on every mutation
  - because: MongoDB offers no joins or transactions across collections; derived aggregates stay consistent by recomputation (NF01)
  - rejected: incremental counter updates trusting write order
  - accepted_loss: every mutation pays a recompute cost proportional to the entity
  - revisit_when: write volume makes counter recomputation a measured bottleneck
- `D02` Authorization is resolved through group membership with per-category privilege grants and default privilege assignment
  - because: moderators and members share the same content model; privileges must be auditable per category (CAT-R05, USR-R05)
  - rejected: per-user permission flags scattered across entities
  - accepted_loss: privilege changes require group edits and cache invalidation
  - revisit_when: fine-grained per-user grants beyond group membership are demanded
- `D03` Realtime updates travel over socket.io rooms on the same Node.js process, backed by Redis pub/sub across nodes
  - because: a forum needs live topic/post updates without a separate message broker in single-node installs (constraints.infra_allowed)
  - rejected: external message broker as a hard dependency
  - accepted_loss: multi-node deployments must run Redis for cross-node fan-out
  - revisit_when: deployments without Redis need degraded realtime
- `D04` Moderation is a flag -> report -> queue -> resolve state machine with bans, mutes and reputation-gated posting
  - because: community content needs graduated enforcement; queue items aggregate reports before moderator action (MOD-R01, MOD-R07)
  - rejected: immediate auto-deletion on first flag
  - accepted_loss: abusive content stays visible until a moderator drains the queue
  - revisit_when: trust-and-safety policy demands automated pre-moderation

## Data model
- **Category**: cid, name, handle, slug, description, parentCid, order, disabled, link, topic_count, post_count, numRecentReplies, subCategoriesPerPage, minTags, maxTags, postQueue
  - parentCid -> Category (many-to-one)
  - cid -> CategoryPrivilege (one-to-many)
  - cid -> Topic (one-to-many)
  - cid -> Post (one-to-many)
- **CategoryPrivilege**: cid, groupName, privilege
  - cid -> Category (many-to-one)
- **Topic**: tid, uid, cid, mainPid, title, slug, timestamp, lastposttime, postcount, viewcount, upvotes, downvotes, locked, pinned, pinExpiry, deleted, scheduled, tags, thumbs
  - uid -> User (many-to-one)
  - cid -> Category (many-to-one)
  - mainPid -> Post (many-to-one)
  - tags -> Tag (many-to-many)
  - tid -> TopicEvent (one-to-many)
- **TopicEvent**: tid, type, uid, timestamp, fromCid
  - tid -> Topic (many-to-one)
  - uid -> User (many-to-one)
- **Tag**: name, topic_count
  - tags -> Topic (many-to-many)
- **Post**: pid, uid, tid, cid, content, sourceContent, timestamp, edited, deleted, deleterUid, toPid, upvotes, downvotes, votes, replies, uploads
  - uid -> User (many-to-one)
  - tid -> Topic (many-to-one)
  - cid -> Category (many-to-one)
  - toPid -> Post (many-to-one)
  - pid -> PostVote (one-to-many)
  - pid -> PostDiff (one-to-many)
  - pid -> PostUpload (one-to-many)
- **PostVote**: pid, uid, type, timestamp
  - pid -> Post (many-to-one)
  - uid -> User (many-to-one)
- **PostDiff**: pid, uid, oldContent, newContent, edited, timestamp
  - pid -> Post (many-to-one)
  - uid -> User (many-to-one)
- **Upload**: path, md5, size, timestamp
  - path -> PostUpload (one-to-many)
- **PostUpload**: pid, path
  - pid -> Post (many-to-one)
  - path -> Upload (many-to-one)
- **User**: uid, username, userslug, reputation, postcount, topiccount, flags, banned, banned:expire, joindate, lastposttime, lastqueuetime, email:confirmed
  - uid -> GroupMembership (one-to-many)
  - uid -> Post (one-to-many)
  - uid -> Topic (one-to-many)
  - uid -> BanRecord (one-to-many)
  - uid -> QueueItem (one-to-many)
- **GroupMembership**: uid, groupName
  - uid -> User (many-to-one)
- **Flag**: flagId, type, targetId, targetUid, cid, state, assignee, datetime, reports
  - flagId -> FlagReport (one-to-many)
  - targetUid -> User (many-to-one)
- **FlagReport**: flagId, uid, reason, timestamp
  - flagId -> Flag (many-to-one)
  - uid -> User (many-to-one)
- **BanRecord**: key, uid, type, timestamp, expire, reason
  - uid -> User (many-to-one)
- **QueueItem**: id, uid, type, data, timestamp
  - uid -> User (many-to-one)

## Contracts
- Contract `content_api` [http] topics -> posts -> categories -> browser_client -> api_client (TOP-R02, TOP-R05, POST-R02, POST-R04, CAT-R04)
  - idempotency: topic and post reads are side-effect free; writes validate category state and privilege before commit (TOP-R02, POST-R02)
- Contract `reputation_pipeline` [event] posts -> users -> moderation (POST-R09, POST-R10, POST-R12, USR-R03, USR-R04)
  - idempotency: each vote is keyed by (pid, uid); duplicate votes are rejected and reputation deltas recompute atomically (POST-R09, USR-R03)
  - on_failure: vote or reputation write failures roll back the mutation; no partial vote state is persisted (POST-R10, USR-R04)
- Contract `moderation_flow` [event] moderation -> posts -> topics -> users (MOD-R01, MOD-R02, MOD-R05, MOD-R07, MOD-R10, MOD-R12)
  - idempotency: flag state transitions are guarded; reports accumulate on the same flagId until resolution (MOD-R02, MOD-R05)
  - on_failure: failed flag writes leave content untouched; bans expire automatically by timestamp (MOD-R10, MOD-R12)
- Contract `upload_pipeline` [job] uploads -> posts (UPL-R01, UPL-R02, UPL-R04, UPL-R05, UPL-R06)
  - idempotency: uploads are content-addressed by md5 path; re-uploading the same file reuses the record (UPL-R02, UPL-R04)
  - on_failure: failed or orphaned uploads are removed by lifecycle cleanup; posts only reference persisted paths (UPL-R05, UPL-R06)

---
Gate status: OK
