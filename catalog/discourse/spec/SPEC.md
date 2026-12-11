# Spec (generated; do not edit)

**Open-source forum platform where members create topics and posts, earn trust levels, get moderated through a review queue and collect badges and notifications.**  (size L)

**Users:** guest: Unauthenticated visitor who can read public topics and posts where anonymous permissions allow; member: Registered user who posts, replies, edits own content within limits, flags posts and earns badges; leader: Trust level 4 user (non-staff) who moderates visible topics, sees unlisted topics and has extended editing powers; moderator: Staff member who reviews the flag queue, hides/deletes content, manages users and categories; administrator: Staff member with full access who manages settings, groups, badges and trust levels

**Scope:** topic archetypes (regular, private_message, banner) and their visibility rules; topic lifecycle flags: closed, archived, pinned, unlisted, trashed and scheduled status updates; post types, cooking pipeline, edit windows, revisions, hiding, soft delete and recovery; trust levels 0-4 with automatic promotion/demotion, group-granted levels and manual locks; user penalties: silencing and suspension; flag and reviewable queue lifecycle with automatic hide thresholds; category-scoped moderation groups; badge types, triggers, grants, mass grants, revocation and system protection; notification types, per-topic/category watch levels, auto-subscription and email levels

**Out of scope:** user authentication, registration, email confirmation, OAuth and API keys; chat, workflows, polls, reactions detail and other plugin-provided features beyond core rules cited; frontend rendering, Ember components, themes and localization internals; search engine internals, onebox embedding providers and upload pipeline internals; backup/restore operations, multisite administration and developer tooling

## topics (TOP) - Topic lifecycle - archetypes, category gating, close/archive/pin/unlist flags, soft delete and scheduled status updates.
- **Topic**: id, title, archetype, category_id, user_id, closed, archived, visible, pinned_at, pinned_globally, pinned_until, deleted_at, deleted_by_id, posts_count, reply_count, views, bumped_at, slow_mode_seconds, visibility_reason_id
- **Category**: id, read_restricted, topic_create_allowed_groups
- **TopicTimer**: execute_at, status, enabled
- States Topic: live -> trashed -> recovered
- States TopicTimer: scheduled -> executed
- `TOP-R01` Topics carry an archetype (regular, private_message, banner, plus plugin-registered values) that determines listing eligibility and access rules; only regular topics are listable.
- `TOP-R02` Closing sets closed=true; closed topics reject replies from regular users but still accept posts from staff, TL4 leaders and category moderators, and private messages can be closed too.
- `TOP-R03` Archiving sets archived=true and requires moderator-or-above rights (or category group moderator); archived topics reject new posts and most edits except for staff and configured edit groups.
- `TOP-R04` Topic status changes (close, open, archive, pin, unlist) go through a status updater that writes a moderator-action post, applies the flag atomically and emits topic_status_updated; scheduled updates run later via topic timers.
- `TOP-R05` Setting visible=false marks the topic unlisted with a visibility_reason; unlisted topics stay reachable by direct link but are excluded from discovery for anyone who cannot see unlisted topics (staff and TL4 only, plus the owner).
- `TOP-R06` Trashing a topic is a soft delete that records deleted_at and deleted_by_id, decrements the category topic count when visible and emits topic_trashed; recover reverses it and emits topic_recovered.
- `TOP-R07` Deleting a non-first post never deletes its topic; deleting the first post delegates to topic deletion rules, and a topic is fully removed only through the topic delete path.
- `TOP-R08` Creating a topic requires membership in a group allowed to create topics and a target category that allows topic creation for the actor; when uncategorized topics are disabled a category is mandatory.
- `TOP-R09` Private message topics are visible only to their allowed users plus moderators; a non-participant moderator sees them through the flagged-PM scope rather than the participant list.
- `TOP-R10` Pinning sets pinned_at, optional pinned_globally and optional pinned_until; globally pinned topics surface across categories while local pins stay inside their category.
- `TOP-R11` Duplicate titles are rejected unless the site setting allows duplicates or the topic is a private message; fancy_title is capped at 400 characters.
- `TOP-R12` Editing a topic requires edit rights on its category and is blocked when the first post is locked; edits to the first post additionally respect the post edit time limit.
- `TOP-R13` Converting a topic to or from the private_message or banner archetype requires the corresponding conversion or banner permission, and such topics are excluded from normal lists.
- `TOP-R14` Category topics (is_category_topic) cannot be deleted through the normal topic deletion path.

**Stories:**
- `TOP-UC01` [P1] Member starts a discussion in an allowed category (TOP-R01, TOP-R08, TOP-R11)
  - Given a member belongs to a topic-create-allowed group and the category allows topic creation, when they submit a title and first post, then a regular topic is created with the first post as post_number 1
  - Given a category that does not allow the actor to create topics, when they try to post there, then creation is denied
- `TOP-UC02` [P1] Moderator closes a heated topic (TOP-R02, TOP-R04)
  - Given an open topic, when a moderator sets status closed, then closed becomes true, a moderator-action post is written and topic_status_updated fires
  - Given a closed topic, when a regular member replies, then the reply is rejected while a TL4 leader or moderator can still post
- `TOP-UC03` [P2] Staff unlists a topic from discovery (TOP-R05, TOP-R06)
  - Given a listed topic, when staff toggle visibility off, then visible=false with a manually_unlisted reason and the topic disappears from lists but stays readable by direct link
  - Given an unlisted topic, when a regular member browses discovery, then the topic is hidden while staff and TL4 leaders still see it and the owner keeps access by link
- `TOP-UC04` [P2] Members exchange private messages (TOP-R09, TOP-R13)
  - Given two users allowed to send private messages, when one creates a PM topic, then only participants and moderators can see it
  - Given a regular topic, when a non-moderator tries to convert it to a private message, then conversion is denied
- `TOP-UC05` [P3] Scheduled topic close via timer (TOP-R04)
  - Given a topic timer scheduled to close the topic, when it executes, then the topic is closed with the configured silent or visible status update

## posts (PST) - Post types, cooking pipeline, edit windows, revisions, hiding, soft delete, recovery and undo windows.
- **Post**: id, topic_id, post_number, user_id, post_type, raw, cooked, hidden, hidden_reason, hidden_at, deleted_at, deleted_by_id, user_deleted, locked, wiki, last_editor_id, version, last_version_at
- **PostRevision**: id, post_id, version, user_id, modifications
- **PostAction**: id, post_id, user_id, post_action_type_id, deleted_at, staff_only
- States Post: published -> hidden -> published | published -> trashed -> recovered
- `PST-R01` Post types are regular, moderator_action, small_action and whisper; regular posts are the only publicly visible type and whisper posts additionally require whisperer status (staff or configured group).
- `PST-R02` Post numbers are sequential per topic starting at 1; post_number 1 is the topic's primary content and drives first-post rules for editing, deletion and flagging.
- `PST-R03` Post content is cooked (markdown rendered and sanitized) at creation and after each content edit, while the raw source is retained for editing and revision diffs.
- `PST-R04` Editing your own post requires trusted-with-post-edits group membership, is blocked when silenced, locked-post or archived-topic conditions apply, and expires after a time limit that is shorter for users below TL2.
- `PST-R05` Every content change creates a PostRevision with an incremented version and editor id, and updates last_version_at which flag review uses to detect edits after flagging.
- `PST-R06` Hiding a post sets hidden, hidden_reason and hidden_at; reasons include flag thresholds reached, flags by TL3/TL4 users, new-user spam threshold, email spam headers and imported-as-unlisted.
- `PST-R07` The user who hid a post can unhide it only after the configured cooldown unless staff; all-hidden posts are visible only to staff or groups configured in hidden_post_visible_groups.
- `PST-R08` Deleting your own non-first post is allowed subject to per-minute and per-day deletion rate limits; the first post cannot be deleted through the post path.
- `PST-R09` Trashing a post is a soft delete recording deleted_at, deleted_by_id and user_deleted; recovering restores topic links, quoted posts, reply relationships and refreshes the category's latest activity.
- `PST-R10` A post action (like, flag) can be undone only within the configured undo window and never on an archived topic; undoing removes the action row logically.
- `PST-R11` Submitting raw content identical to a recent post by the same user in the same topic is rejected via a unique-post key; private message topics use a separate dedup namespace.
- `PST-R12` Edit history is public for wiki posts or when the site setting allows it; otherwise only the author, staff and category group moderators can view revisions of a post.
- `PST-R13` Hidden post types (moderator_action, small_action, whisper) are excluded from public post lists and their realtime messages are restricted to staff user ids, with PM audience bounds applied on top.
- `PST-R14` Posts in topics with slow_mode_seconds set reject replies from non-staff humans until the slow mode window passes.

**Stories:**
- `PST-UC01` [P1] Member replies to a topic (PST-R01, PST-R02, PST-R03, PST-R14)
  - Given a member can create posts on the topic, when they submit a reply, then a regular post is created with the next post_number and cooked content
  - Given the topic has slow mode active, when a non-staff member replies too soon, then the reply is rejected
- `PST-UC02` [P1] Member edits their own post within the window (PST-R04, PST-R05, PST-R12)
  - Given a member edits their post within the trust-level time limit, when saved, then a new PostRevision is recorded and last_version_at updates
  - Given the edit window expired for a TL0 user, when they try to edit, then the edit is denied while a TL2 user still can
- `PST-UC03` [P2] Member deletes their own reply (PST-R08, PST-R09, PST-R10)
  - Given a member deletes their own non-first post within rate limits, when confirmed, then the post is soft-deleted with user_deleted set and can be recovered by the author
  - Given the per-day deletion limit is reached, when they try to delete another post, then deletion is denied
- `PST-UC04` [P2] Moderator hides an abusive post (PST-R06, PST-R07)
  - Given a moderator hides a post, when saved, then hidden, hidden_reason and hidden_at are recorded and regular members no longer see it
  - Given the same moderator tries to unhide immediately, when within the cooldown, then unhiding is denied unless they are staff
- `PST-UC05` [P3] Staff changes a post type or rebakes content (PST-R01, PST-R13)
  - Given staff change a post to moderator_action or whisper, when saved, then the post disappears from public lists and realtime messages go only to staff

## trust (TRU) - Trust levels 0-4, automatic promotion/demotion criteria, group-granted levels, manual locks and user penalties (silence, suspension).
- **TrustLevel**: level, name
- **User**: id, trust_level, manual_locked_trust_level, silenced_till, suspended_till, approved, staged, admin, moderator
- **UserStat**: user_id, topics_entered, posts_read_count, time_read, days_visited, likes_given, likes_received, topic_reply_count
- **Group**: id, grant_trust_level, automatic
- States TrustLevel: newuser -> basic -> member -> regular -> leader
- States User: unapproved -> approved
- `TRU-R01` Trust levels are integers 0 through 4 named newuser, basic, member, regular and leader; has_trust_level?(n) means the user's level is greater than or equal to n.
- `TRU-R02` Effective trust level is the maximum of manual_locked_trust_level, the highest group-granted level, the redeemed invitee default, the site default level and the previous level, with manual lock always winning.
- `TRU-R03` Automatic promotion to TL1 and TL2 reviews UserStat thresholds configured by site settings - topics entered, posts read, time read, days visited and, for TL2, likes given/received and topic replies.
- `TRU-R04` TL3 promotion and demotion run in a daily scheduled job comparing all-time topics viewed, posts read, likes and days-visited thresholds, with a grace period protecting freshly promoted users from immediate demotion.
- `TRU-R05` Demotion is refused while the user still meets the requirements of their current level, so a recalculation cannot silently downgrade an active member.
- `TRU-R06` Groups can carry grant_trust_level; group membership changes recalculate the member's effective trust level and move them between automatic trust-level groups.
- `TRU-R07` TL4 leader is granted manually by staff; leaders can moderate topics they can see, create unlisted topics, skip bump and rebake posts.
- `TRU-R08` Silencing sets silenced_till in the future; silenced users cannot post, flag, send private messages or moderate, and their profile status is visible only to themselves and staff.
- `TRU-R09` Suspending sets suspended_till in the future and blocks the user from normal forum use; anonymous shadow users can be suspended when their owner is suspended.
- `TRU-R10` Trust level changes are recorded in UserHistory (auto or staff-logged) and trigger badge grants through the trust_level_change trigger.
- `TRU-R11` New users posting replies on their first day are limited to a configured daily reply count enforced by a rate limiter.
- `TRU-R12` Only admins, or moderators when the site setting allows and the target is not staff, can change another user's trust level, and the new level must be within the valid 0-4 range.
- `TRU-R13` Users below TL2 can only edit featured links on topics where the category allows it, and newuser-level users cannot set featured links at all.
- `TRU-R14` When must_approve_users is enabled, unapproved users cannot access the forum unless they are staff.

**Stories:**
- `TRU-UC01` [P1] Active new user is promoted automatically (TRU-R02, TRU-R03, TRU-R10)
  - Given a TL0 user meets the TL1 thresholds, when promotion review runs, then trust_level becomes basic and a UserHistory auto_trust_level_change entry is written
  - Given the user also qualifies for the member badge, when promoted, then the welcome badge flow is enqueued
- `TRU-UC02` [P1] TL3 user loses activity and is demoted (TRU-R04, TRU-R05)
  - Given a TL3 user no longer meets the all-time thresholds after the grace period, when the daily job runs, then trust_level drops to member
  - Given a TL2 user still meets TL2 requirements, when recalculation runs, then they are not demoted
- `TRU-UC03` [P2] Moderator silences an abusive user (TRU-R08, TRU-R12)
  - Given a moderator silences a user, when silenced_till is set in the future, then the user cannot post, flag or send PMs and their status is hidden from regular members
  - Given the silence expires, when the user acts again, then normal abilities resume
- `TRU-UC04` [P2] Admin grants leader status via group or manual level (TRU-R06, TRU-R07, TRU-R12)
  - Given a user joins a group with grant_trust_level 4, when membership recalculates, then their effective level becomes leader and they gain unlisted-topic and topic-moderation rights
  - Given a non-admin moderator tries to change a staff member's trust level, when attempted, then it is denied

## moderation (MOD) - Flag types, post actions that spawn reviewables, the review queue lifecycle, automatic hiding thresholds, penalties and category-scoped moderators.
- **Flag**: id, name, name_key, applies_to, enabled, auto_action_type, notify_type, require_message, position, score_type
- **PostAction**: id, post_id, user_id, post_action_type_id, deleted_at, staff_only
- **Reviewable**: id, type, status, target_type, target_id, created_by_id, topic_id, category_id, reject_reason
- **ReviewableScore**: id, reviewable_id, reviewable_score_type, score
- **ReviewableHistory**: id, reviewable_id, action, user_id
- States Reviewable: pending -> approved | rejected | ignored | deleted
- `MOD-R01` Flags are post action types applicable to Post, Topic or UserProfile; system flags have ids below 1000, custom flags at or above 1000, and each carries position, enabled, auto_action_type, notify_type, require_message and score_type attributes.
- `MOD-R02` Flagging a post creates a PostAction plus a pending ReviewableFlaggedPost with one ReviewableScore per flag type; the same user cannot re-flag the same unedited post with the same flag type.
- `MOD-R03` Reviewables move pending -> approved, rejected, ignored or deleted, and every transition appends a ReviewableHistory entry recording the acting user and action.
- `MOD-R04` The actions offered on a flagged post are built from the flag type - agree variants hide or delete the post, disagree variants restore it, and ignore dismisses the reviewable.
- `MOD-R05` When a pending reviewable's accumulated score reaches the configured hide threshold, the post is hidden automatically; flagging a topic's first post also unlists the whole topic with reason op_flag_threshold_reached.
- `MOD-R06` A TL3-or-higher user flagging spam on a TL0 author's post hides the post immediately when the auto-hide site setting is enabled, recording reason flagged_by_tl3_user.
- `MOD-R07` Staff can force queue-for-review on a post, which hides it with reason queued_by_staff and unlists the topic when the flagged post is the first one.
- `MOD-R08` Silencing sets silenced_till and strips posting, flagging, PM and moderation abilities until it expires; the silenced user's status becomes visible only to themselves and staff.
- `MOD-R09` Suspending sets suspended_till and blocks forum access; suspension of a user also suspends their anonymous shadow users.
- `MOD-R10` Members of a category's moderation group can close, archive, pin, move and review content in that category without holding staff rights, scoped to categories they moderate.
- `MOD-R11` Posts can enter review automatically via spam-check integrations and email headers, producing hidden reasons such as email_spam_header_found and email_authentication_result_header.
- `MOD-R12` ReviewableNote rows let reviewers attach free-text notes to a reviewable for audit context, and ReviewablePrioritySetting controls queue ordering.
- `MOD-R13` Custom flags can require a message from the flagger and can be restricted by applies_to types; unused flags cannot be deleted once referenced.

**Stories:**
- `MOD-UC01` [P1] Member flags an abusive post (MOD-R01, MOD-R02, MOD-R04)
  - Given a member in the flag-allowed group flags a post as spam, when submitted, then a PostAction and a pending ReviewableFlaggedPost with a spam score are created
  - Given the same member flags the same unedited post again with spam, when submitted, then it is rejected as already performed
- `MOD-UC02` [P1] Moderator agrees and hides the flagged post (MOD-R03, MOD-R04, MOD-R05)
  - Given a pending reviewable, when a moderator performs agree_and_keep, then the post is hidden, the reviewable is approved and a history entry records the action
  - Given the post's accumulated flag score crosses the hide threshold, when scores update, then the post is hidden automatically without manual action
- `MOD-UC03` [P2] Trusted flagger auto-hides spam on a new user (MOD-R06)
  - Given a TL3 user flags spam on a TL0 author's post and auto-hide is enabled, when the flag lands, then the post is hidden immediately with reason flagged_by_tl3_user
- `MOD-UC04` [P2] Category moderator reviews content in their category (MOD-R10)
  - Given a user moderates category X, when they close a topic in X, then it succeeds while the same action on category Y is denied
- `MOD-UC05` [P3] Staff silences a repeat offender (MOD-R08, MOD-R09)
  - Given staff silence a user for N days, when the period is active, then the user cannot post or moderate and only staff see their silenced status

## badges (BAD) - Badge types and groupings, grant triggers, automatic grants via queries and events, manual mass grants, revocation and system-badge protection.
- **Badge**: id, name, badge_type_id, badge_grouping_id, enabled, trigger, query, multiple_grant, auto_revoke, allow_title, listable, show_posts
- **BadgeType**: id, name
- **BadgeGrouping**: id, name, position
- **UserBadge**: id, user_id, badge_id, granted_by_id, granted_at, reason
- States UserBadge: granted -> revoked
- States Badge: enabled -> disabled
- `BAD-R01` Badge types are gold (1), silver (2) and bronze (3); every badge references a badge_type and a badge_grouping for display.
- `BAD-R02` Each badge declares a trigger - none, post_action, post_revision, trust_level_change or user_change - and badges with a SQL query are granted by a scheduled grant job that scans qualifying users.
- `BAD-R03` System badges cannot be deleted and their protected fields (name, type, trigger, query, multiple_grant, target_posts, show_posts, auto_revoke, listable) cannot be edited through normal updates.
- `BAD-R04` Granting a badge creates a UserBadge row with granted_at, granted_by and optional reason; badges with multiple_grant=false can be held only once per user.
- `BAD-R05` Like-based badges require fixed like counts - NicePost/GoodPost/GreatPost and NiceTopic/GoodTopic/GreatTopic need 10, 25 and 50 likes respectively.
- `BAD-R06` Trust-level badges exist for levels 1 through 4 and are queued automatically whenever a user's trust level changes.
- `BAD-R07` Badges flagged auto_revoke are revoked when the qualifying condition stops holding, such as when the qualifying post is deleted.
- `BAD-R08` Administrators can manually grant and revoke badges; mass grants accept usernames or emails and enqueue per-user award jobs that skip disabled badges and already-holders when requested.
- `BAD-R09` A manual grant reason must resolve to a post, topic or nested-topic URL that the granter is allowed to see, otherwise the grant is rejected.
- `BAD-R10` Disabling a badge triggers a consistency pass so existing UserBadge rows for the disabled badge are cleaned up.
- `BAD-R11` The member badge is granted when a user reaches TL1 and triggers the member welcome message; trust-level badge ids 1-4 map to TL1-TL4.
- `BAD-R12` Badges with allow_title let holders display the badge name as a user title when permitted by trust level rules.

**Stories:**
- `BAD-UC01` [P1] Member earns a like badge automatically (BAD-R02, BAD-R05)
  - Given a member's post reaches 10 likes, when the badge grant job runs, then the NicePost badge is granted once
  - Given the post later loses likes below the threshold and the badge auto-revokes, when re-evaluated, then the badge is removed
- `BAD-UC02` [P1] User is promoted and receives the trust-level badge (BAD-R06, BAD-R11)
  - Given a user is promoted from TL0 to TL1, when the trust_level_change trigger fires, then the member badge is granted and the welcome message enqueued
- `BAD-UC03` [P2] Admin grants a badge to many users (BAD-R08, BAD-R09)
  - Given an admin mass-grants a badge by username list with ensure-once, when the jobs run, then each matched user gets one UserBadge and unmatched entries are reported
  - Given a grant reason links to a post the granter cannot see, when submitted, then the grant is rejected
- `BAD-UC04` [P3] Admin edits a custom badge (BAD-R03, BAD-R12)
  - Given a custom badge exists, when an admin edits its name or query, then the change is allowed while system badge protected fields remain immutable

## notifications (NTF) - Notification types, per-topic/category watch levels, auto-subscription reasons, read state, consolidation and email digests.
- **Notification**: id, user_id, notification_type, topic_id, post_number, data, read, created_at
- **TopicUser**: user_id, topic_id, notification_level, notifications_reason_id, last_read_post_number, bookmarked
- **CategoryUser**: user_id, category_id, notification_level, email_avoided_categories
- States Notification: unread -> read
- States TopicUser: muted -> regular -> tracking -> watching -> watching_first_post
- `NTF-R01` Notification types cover mentions, replies, quotes, edits, likes, private messages, invites, badges, posts, links, custom types, watching_first_post, topic reminders, post approvals, bookmark reminders, reactions, votes and membership requests.
- `NTF-R02` Watch levels are ordered muted(0), regular(1), tracking(2), watching(3) and watching_first_post(4); topics store the level per user in TopicUser and categories in CategoryUser.
- `NTF-R03` An auto-notification only changes a stored level when the current level sits above regular and below the computed level, so muted or regular entries are never lifted by this path and explicit higher choices are preserved.
- `NTF-R04` Creating a topic or interacting with one auto-assigns watch levels with recorded reasons such as created_topic, user_interacted, auto_watch_category, auto_track_category and auto_mute_category.
- `NTF-R05` High-priority notification types (private_message, bookmark_reminder) are separated from normal-priority types for digest and ordering purposes.
- `NTF-R06` Reading a topic advances last_read_post_number and marks its notifications read; notifications can also be marked read individually or in bulk.
- `NTF-R07` Watching_first_post notifies only about the first post of a topic; muted topics and muted categories produce no notifications.
- `NTF-R08` Repeated likes on the same target are consolidated into liked_consolidated notifications to reduce noise, and reply notifications can be consolidated with a count.
- `NTF-R09` Email delivery frequency is controlled per user through email-level options, choosing between immediate, digest and never for each notification category.
- `NTF-R10` Mention notifications include group_mentioned and group_message_summary variants that reach group members who can see the target.
- `NTF-R11` Notification emails and the in-app list respect category-level email avoidance lists so users can mute noisy categories per channel.

**Stories:**
- `NTF-UC01` [P1] Member replies and watchers get notified (NTF-R02, NTF-R04, NTF-R06)
  - Given a user watches a topic, when someone replies, then a replied notification is created and reading the topic marks it read
  - Given a user muted the topic, when a reply arrives, then no notification is created
- `NTF-UC02` [P1] User is mentioned in a post (NTF-R01, NTF-R06)
  - Given a member is @mentioned in a visible post, when the post is created, then a mentioned notification is delivered to them
- `NTF-UC03` [P2] User controls watch level per topic (NTF-R02, NTF-R03, NTF-R07)
  - Given a user sets a topic to watching_first_post, when the second post arrives, then no notification is sent while the first post did notify
  - Given auto-watch logic computes a higher level, when the user had explicitly chosen tracking, then the explicit choice is preserved per the raise-only rule
- `NTF-UC04` [P3] Likes are consolidated (NTF-R08)
  - Given a post receives many likes in a short window, when notifications are generated, then they are consolidated into a single liked_consolidated entry with a count

## permissions (PER) - Guardian-based authorization - per-request policy dispatch, staff and trust-level shortcuts, group-granted abilities, category scoping and memoization.
- **Guardian**: user, anonymous, staff, admin, moderator
- **GroupUser**: user_id, group_id
- **CategoryGroup**: category_id, group_id
- **CategoryGroupModerationGroup**: category_id, group_id
- `PER-R01` All authorization flows through Guardian, a per-request object bound to the current user where nil user means anonymous.
- `PER-R02` can_see?, can_edit?, can_delete? and can_create? dispatch to per-model see_, edit_, delete_ and create_ methods, and can_create? without a custom method defaults to allowed for authenticated users.
- `PER-R03` can_moderate? is true for staff and for TL4 users on topics they can see, and is always false for silenced users.
- `PER-R04` Anonymous users receive read-only access shaped by anonymous-visible groups and staged-user restrictions; unapproved users lose forum access when approval is required.
- `PER-R05` Admins bypass most checks via is_admin? early returns, except that suppress_secured_categories_from_admin can hide secured categories even from admins.
- `PER-R06` Moderators gain staff abilities via is_moderator?, and category-scoped moderation comes from category moderation groups checked per topic category.
- `PER-R07` Trust-level checks use has_trust_level?(n) meaning level >= n; several abilities key off specific levels (TL1 reply-as-topic, TL2 post edits window, TL4 moderation powers).
- `PER-R08` Private message visibility is participant-scoped for regular users while moderators see PM topics through a dedicated scope that includes flagged PMs.
- `PER-R09` Guardian memoizes per-request results (can_create_post, can_see_post_topic, allowed category ids) to avoid repeated queries within one request.
- `PER-R10` Silenced users fail can_moderate? and cannot create posts, flags or PMs; suspended users are blocked from forum access at a higher level than Guardian.
- `PER-R11` Many abilities are group-driven through site settings mapping group ids, such as create_topic_allowed_groups, edit_post_allowed_groups, hidden_post_visible_groups and flag_post_allowed_groups.
- `PER-R12` can_see_category? respects read_restricted categories, secure category ids for staged users, and moderator overrides per category.
- `PER-R13` Permission helpers include is_my_own?, is_staff? (admin or moderator flag), is_category_group_moderator? and in_any_groups? which resolve against the user's group memberships.

**Stories:**
- `PER-UC01` [P1] Member posts where groups allow (PER-R02, PER-R11)
  - Given a member belongs to a create-topic-allowed group, when they create a topic, then can_create_topic? passes through the group check
  - Given a member outside all allowed groups, when they try the same, then creation is denied
- `PER-UC02` [P1] TL4 leader moderates without staff flag (PER-R03, PER-R07)
  - Given a TL4 user who can see a topic, when they close it, then can_moderate_topic? passes even without moderator or admin flag
  - Given a silenced TL4 user, when they attempt moderation, then it is denied
- `PER-UC03` [P2] Category moderator acts only in their category (PER-R06, PER-R12)
  - Given a user moderates category X, when they review a post in X, then allowed while the same post in category Y is denied
- `PER-UC04` [P3] Admin sees everything except suppressed secured categories (PER-R05)
  - Given suppress_secured_categories_from_admin is enabled, when an admin lists topics, then secured categories they could normally see are filtered out

## Non-functional
- `NF01` Guardian permission checks are memoized per request so repeated ability checks do not re-query.
- `NF02` Topic and post counters (posts_count, reply_count, views, category counts) are maintained through callbacks and background jobs rather than computed per request.
- `NF03` Realtime updates go through MessageBus channels scoped per topic with audience restrictions for hidden post types.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream discourse/discourse at commit 64ba4d20148d67e76f0164f70d61de892d797782 on the main branch, covering app/, lib/ and plugins/ core paths.
- `A02` Threshold values for trust promotion, edit windows, flag hiding and rate limits are site settings whose concrete values vary per installation.
- `A03` Plugin-registered archetypes, flag types, badge triggers and post types extend the enums described here without changing the core rules.

## Constraints
- **team**: na: upstream open-source community project (discourse/discourse); no single delivery team
- **deadline**: na: upstream open-source project; no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infra
- **infra_allowed**: ['ruby on rails application server (puma/unicorn)', 'postgresql database', 'redis for cache, sidekiq queues and messagebus', 'sidekiq worker processes', 's3-compatible file storage (optional)']
- **infra_forbidden**: []

## Technical plan
- **backend**: Ruby on Rails monolith (app/, lib/); Guardian for authorization; MessageBus for realtime
- **database**: PostgreSQL as primary store; Redis for cache, Sidekiq queues and MessageBus fan-out
- **jobs**: Sidekiq workers for post cooking, badges, notifications, reviewables and scheduled jobs
- **realtime**: MessageBus channels scoped per topic with audience restrictions (NF03)
- **frontend**: Ember.js SPA (out of spec scope)
- `D01` Single Rails monolith with PostgreSQL and Redis rather than a service split
  - because: Discourse ships as one deployable app; domain logic shares models and Guardian checks (NF01 memoizes them per request)
  - rejected: Microservices decomposition per domain
  - accepted_loss: Horizontal scaling relies on Rails processes plus Sidekiq/MessageBus, not independent services
  - revisit_when: A single domain needs isolated scaling or a separate release cadence
- `D02` Topic/post counters maintained by model callbacks and background jobs, never computed per request
  - because: Counters like posts_count and reply_count are read on every topic list; recomputing them would be O(posts) per request (NF02)
  - rejected: Counter caches recomputed on read or materialized views refreshed per request
  - accepted_loss: Counters can drift if a job is lost; repairs run via scheduled reconciliation
  - revisit_when: Counter drift becomes observable to users at scale
- `D03` Raw post markdown cooked to HTML asynchronously; cooked content cached on the post row
  - because: Cooking is CPU-bound and plugin-extensible; doing it in a Sidekiq job keeps request latency flat (PST rules)
  - rejected: Synchronous cooking inside the post-create request
  - accepted_loss: New posts may briefly show uncooked content until the job runs
  - revisit_when: Job latency exceeds acceptable freshness for cooked content
- `D04` Guardian memoizes ability checks per request instead of re-querying groups and flags
  - because: Permission checks run dozens of times per request across topics, posts and categories (NF01)
  - rejected: Fresh permission queries on every ability check
  - accepted_loss: Permission changes mid-request are not visible until the next request
  - revisit_when: Long-lived requests (e.g. streaming) need fresher permission state

## Data model
- **Topic**: id, title, archetype, category_id, user_id, closed, archived, visible, pinned_at, pinned_globally, pinned_until, deleted_at, deleted_by_id, posts_count, reply_count, views, bumped_at, slow_mode_seconds, visibility_reason_id
  - category_id -> Category (many-to-one)
  - user_id -> User (many-to-one)
  - topic_id -> Post (one-to-many)
  - topic_id -> TopicUser (one-to-many)
  - topic_id -> Notification (one-to-many)
  - topic_id -> Reviewable (one-to-many)
- **Category**: id, read_restricted, topic_create_allowed_groups
  - category_id -> Topic (one-to-many)
  - category_id -> CategoryUser (one-to-many)
  - category_id -> CategoryGroup (one-to-many)
  - category_id -> CategoryGroupModerationGroup (one-to-many)
- **TopicTimer**: execute_at, status, enabled
- **Post**: id, topic_id, post_number, user_id, post_type, raw, cooked, hidden, hidden_reason, hidden_at, deleted_at, deleted_by_id, user_deleted, locked, wiki, last_editor_id, version, last_version_at
  - topic_id -> Topic (many-to-one)
  - user_id -> User (many-to-one)
  - post_id -> PostRevision (one-to-many)
  - post_id -> PostAction (one-to-many)
- **PostRevision**: id, post_id, version, user_id, modifications
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
- **PostAction**: id, post_id, user_id, post_action_type_id, deleted_at, staff_only
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
- **Flag**: id, name, name_key, applies_to, enabled, auto_action_type, notify_type, require_message, position, score_type
- **Reviewable**: id, type, status, target_type, target_id, created_by_id, topic_id, category_id, reject_reason
  - reviewable_id -> ReviewableScore (one-to-many)
  - reviewable_id -> ReviewableHistory (one-to-many)
  - topic_id -> Topic (many-to-one)
  - category_id -> Category (many-to-one)
- **ReviewableScore**: id, reviewable_id, reviewable_score_type, score
  - reviewable_id -> Reviewable (many-to-one)
- **ReviewableHistory**: id, reviewable_id, action, user_id
  - reviewable_id -> Reviewable (many-to-one)
  - user_id -> User (many-to-one)
- **TrustLevel**: level, name
- **User**: id, trust_level, manual_locked_trust_level, silenced_till, suspended_till, approved, staged, admin, moderator
  - user_id -> UserBadge (one-to-many)
  - user_id -> UserStat (one-to-one)
  - user_id -> GroupUser (one-to-many)
  - user_id -> TopicUser (one-to-many)
  - user_id -> CategoryUser (one-to-many)
  - user_id -> Notification (one-to-many)
- **UserStat**: user_id, topics_entered, posts_read_count, time_read, days_visited, likes_given, likes_received, topic_reply_count
  - user_id -> User (many-to-one)
- **Group**: id, grant_trust_level, automatic
  - group_id -> GroupUser (one-to-many)
  - group_id -> CategoryGroup (one-to-many)
  - group_id -> CategoryGroupModerationGroup (one-to-many)
- **GroupUser**: user_id, group_id
  - user_id -> User (many-to-one)
  - group_id -> Group (many-to-one)
- **CategoryGroup**: category_id, group_id
  - category_id -> Category (many-to-one)
  - group_id -> Group (many-to-one)
- **CategoryGroupModerationGroup**: category_id, group_id
  - category_id -> Category (many-to-one)
  - group_id -> Group (many-to-one)
- **Badge**: id, name, badge_type_id, badge_grouping_id, enabled, trigger, query, multiple_grant, auto_revoke, allow_title, listable, show_posts
  - badge_type_id -> BadgeType (many-to-one)
  - badge_grouping_id -> BadgeGrouping (many-to-one)
  - badge_id -> UserBadge (one-to-many)
- **BadgeType**: id, name
- **BadgeGrouping**: id, name, position
- **UserBadge**: id, user_id, badge_id, granted_by_id, granted_at, reason
  - user_id -> User (many-to-one)
  - badge_id -> Badge (many-to-one)
- **Notification**: id, user_id, notification_type, topic_id, post_number, data, read, created_at
  - user_id -> User (many-to-one)
  - topic_id -> Topic (many-to-one)
- **TopicUser**: user_id, topic_id, notification_level, notifications_reason_id, last_read_post_number, bookmarked
  - user_id -> User (many-to-one)
  - topic_id -> Topic (many-to-one)
- **CategoryUser**: user_id, category_id, notification_level, email_avoided_categories
  - user_id -> User (many-to-one)
  - category_id -> Category (many-to-one)
- **Guardian**: user, anonymous, staff, admin, moderator

## Contracts
- Contract `forum_http_api` [http] topics -> permissions (TOP-R01, TOP-R05, PER-R01, PER-R04)
  - idempotency: GET reads are side-effect free; POST creates topics/posts; PUT/PATCH update own content within edit windows
  - on_failure: na: synchronous request/response
- Contract `post_cooking_and_counters` [job] posts -> topics -> notifications (PST-R01, PST-R04, NTF-R01, TOP-R02)
  - idempotency: cooking is deterministic on raw + version; counters apply increment deltas
  - on_failure: failed cook retries via Sidekiq; post stays hidden until cooked content exists
- Contract `review_queue_processing` [job] moderation -> staff review UI (MOD-R01, MOD-R05, MOD-R08)
  - idempotency: each flag creates one reviewable; scores aggregate until threshold triggers auto-hide
  - on_failure: failed reviewable creation is retried; flag remains pending in queue
- Contract `notification_delivery` [job] notifications -> email delivery (NTF-R02, NTF-R05, NTF-R07)
  - idempotency: one notification row per user per event; email level decides digest vs immediate
  - on_failure: failed email retries via Sidekiq; in-app notification row is already persisted
- Contract `badge_grant_pipeline` [job] badges -> notifications (BAD-R01, BAD-R04, BAD-R07)
  - idempotency: badge grant checks multiple_grant before insert; auto_revoke removes on trigger loss
  - on_failure: grant job retries; user badge row is the idempotent record
- Contract `trust_level_evaluation` [job] trust -> notifications (TRU-R01, TRU-R05, TRU-R09)
  - idempotency: promotion/demotion evaluated from UserStat aggregates; manual_locked_trust_level wins
  - on_failure: evaluation reruns on next stat update; level stays at last computed value

---
Gate status: OK
