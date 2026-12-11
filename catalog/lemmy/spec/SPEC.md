# Spec (generated; do not edit)

**Federated link aggregator where local and remote users share posts and comments inside moderated communities, ranked by votes across ActivityPub instances.**  (size M)

**Users:** admin: Local user with the admin flag who manages the site, communities, users and federation policy; moderator: Local user ranked in a community mod team who removes content, manages members and resolves reports there; user: Registered local user who posts, comments, votes, follows communities and reports content; visitor: Unauthenticated reader who can browse public content unless the instance is private; remote_user: Federated user from another instance whose actions arrive through ActivityPub activities

**Scope:** community creation, visibility modes, follows, moderator teams and ownership transfer; post and comment lifecycle including validation, locking, scheduling, editing, deletion and removal; up/down votes, per-community vote modes and hot/active/scaled/controversial ranking; ActivityPub inbound and outbound federation including instance allow and block lists; moderation workflows: reports, removals and restores, community and site bans, modlog recording; local accounts: registration modes, invites, applications, email verification, password, TOTP and OAuth login; private messages between users

**Out of scope:** lemmy-ui frontend screens and rendering behavior; ActivityPub wire protocol details, HTTP signatures and object JSON schemas; pictrs image hosting pipeline beyond stored image references and site image limits; plugin system internals and WASM plugin authoring; multi-community aggregation feature beyond entity presence; custom emoji, taglines, sitemap, nodeinfo and RSS feed generation details; search indexing internals and cursor pagination implementation

## communities (COM) - Community creation, visibility modes, follow lifecycle, moderator teams and ownership transfer.
- **Community**: id, name, title, summary, sidebar, icon, banner, nsfw, removed, deleted, local_removed, ap_id, local, public_key, private_key, inbox_url, followers_url, moderators_url, featured_url, posting_restricted_to_mods, visibility, instance_id, subscribers, subscribers_local, post_upvotes, post_downvotes, comment_upvotes, comment_downvotes
- **CommunityActions**: person_id, community_id, followed_at, follow_state, follow_approver_id, follow_activity_id, blocked_at, became_moderator_at, received_ban_at, ban_expires_at, notifications
- **CommunityLanguage**: community_id, language_id
- **MultiCommunity**: id, creator_id, name, ap_id, local, deleted, subscribers, subscribers_local
- States CommunityActions: none -> pending -> accepted | denied ; none -> approval_required -> accepted | denied
- `COM-R01` A community name is 2 to 20 characters of letters, digits and underscores drawn from a single script (Latin, Cyrillic or Arabic); mixed scripts and dashes are rejected.
- `COM-R02` Community names are unique per instance; creation whose local actor URL already exists is rejected as already exists.
- `COM-R03` When the site sets community_creation_admin_only, only admins can create communities.
- `COM-R04` The community creator automatically becomes its first moderator and an accepted follower.
- `COM-R05` Community visibility is one of public, unlisted, local_only_public, local_only_private or private; the two local_only variants never federate.
- `COM-R06` An unlisted community is hidden from the community list and its posts are excluded from Local and All feeds for non-subscribers.
- `COM-R07` Posting and browsing in a private community require an accepted follow, except moderators and local admins who bypass approval.
- `COM-R08` When posting_restricted_to_mods is set, only community moderators can create posts.
- `COM-R09` A community title is at most 50 chars with at least 2 visible characters, no newline and no leading at-sign; a summary is at most 150 chars; a sidebar at most 10000 UTF-16 code units.
- `COM-R10` Following a local community is accepted immediately; following a remote community stays pending until a federated accept; private communities require moderator approval first.
- `COM-R11` A deleted or removed community rejects every user action on it, including posts, comments, votes and reports.
- `COM-R12` Only an admin can remove or restore a community; only the top-ranked moderator can delete it.
- `COM-R13` A community's discussion languages must be a subset of the site's enabled languages; when unset they default to the creator's languages intersected with site languages.
- `COM-R14` Moderators are ranked by became_moderator_at; a mod can only add, remove or ban persons ranked below them, and the last remaining moderator cannot leave.
- `COM-R15` Only the top moderator or an admin can transfer community ownership, which moves the target person to the top of the moderator list.

**Stories:**
- `COM-UC01` [P1] User creates a new community (COM-R01, COM-R02, COM-R03, COM-R04, COM-R09)
  - Given a valid unique name, when a user creates a community, then it is created with the creator as top moderator and accepted follower
  - Given a name whose actor URL already exists, when creation is attempted, then it is rejected as already exists
  - Given community_creation_admin_only and a non-admin user, when creation is attempted, then it is rejected
- `COM-UC02` [P1] User follows a community (COM-R05, COM-R07, COM-R10)
  - Given a local public community, when a user follows it, then the follow is accepted immediately
  - Given a remote community, when a user follows it, then the follow stays pending until the remote instance accepts
  - Given a private community and a user who is not a mod or local admin, when they follow, then the follow requires moderator approval
- `COM-UC03` [P1] Moderator manages the community mod team (COM-R14)
  - Given a higher-ranked moderator, when they add another person as mod, then the person joins the mod team below them
  - Given a lower-ranked mod, when they try to remove a higher-ranked mod, then the action is rejected as not higher mod
  - Given the last remaining moderator, when they try to leave, then the action is rejected as cannot leave mod
- `COM-UC04` [P2] Admin removes a community (COM-R11, COM-R12)
  - Given an admin, when they remove a community, then it is marked removed and all its open reports are resolved
  - Given a regular moderator, when they try to remove the community, then the action is rejected
- `COM-UC05` [P2] Moderator approves a pending follower of a private community (COM-R07, COM-R10)
  - Given a private community with an approval_required follow, when a mod approves it, then the follow becomes accepted and the member can post
- `COM-UC06` [P3] Top moderator transfers community ownership (COM-R15)
  - Given the top mod, when they transfer to another mod, then that mod becomes the top-ranked moderator

## content (CNT) - Post, comment and private message lifecycle including validation, locking, scheduling, editing and deletion.
- **Post**: id, name, url, body, creator_id, community_id, removed, locked, deleted, nsfw, ap_id, local, language_id, featured_community, featured_local, published_at, scheduled_publish_time_at, newest_comment_time_at, newest_comment_time_necro_at, comments, score, upvotes, downvotes, hot_rank, hot_rank_active, controversy_rank, scaled_rank, federation_pending, thumbnail_url, alt_text
- **Comment**: id, creator_id, post_id, community_id, content, path, removed, deleted, locked, distinguished, ap_id, local, language_id, published_at, score, upvotes, downvotes, child_count, hot_rank, controversy_rank, federation_pending
- **PostActions**: person_id, post_id, read_at, saved_at, voted_at, hidden_at, vote_is_upvote, notifications, read_comments_at, read_comments_amount
- **CommentActions**: person_id, comment_id, voted_at, saved_at, vote_is_upvote
- **PrivateMessage**: id, creator_id, recipient_id, content, deleted, removed, deleted_by_recipient, ap_id, local, published_at
- States Post: published -> locked | removed | deleted
- States Comment: published -> distinguished -> locked | removed | deleted
- `CNT-R01` A post title is 2 to 200 characters after trimming, contains no newline and has at least 2 non-invisible characters.
- `CNT-R02` A post URL is optional but when present must use the http, https or magnet scheme, be at most 2000 chars and not match the site URL blocklist.
- `CNT-R03` A post body is at most 50000 UTF-16 code units; comments, private messages, report reasons context and other body fields are at most 10000.
- `CNT-R04` Post alt text is limited to 1500 UTF-16 code units.
- `CNT-R05` Every markdown text input is checked against the site slur filter and the URL blocklist before it is stored.
- `CNT-R06` The site slur regex must compile case-insensitively and is rejected if it matches a trivial string such as "1"; an empty pattern matches nothing.
- `CNT-R07` The creator automatically upvotes their own new post or comment.
- `CNT-R08` Only the creator can edit or delete their own post or comment.
- `CNT-R09` Comments cannot be created on a deleted or removed post, under a locked post or locked parent unless the author is a mod or admin, or with a parent from a different post.
- `CNT-R10` Comment nesting is limited to 50 levels of depth.
- `CNT-R11` Comments are stored as a materialized tree path and locking a comment locks its whole subtree.
- `CNT-R12` A post in an NSFW community is forced NSFW, and any NSFW post or community is rejected when the site disallows NSFW content.
- `CNT-R13` A scheduled publish time must be in the future, non-admins can have at most 10 scheduled posts, and a scheduled post does not federate until it is published.
- `CNT-R14` A private message requires sender and recipient to have private messages enabled and is rejected when the recipient has blocked the sender.
- `CNT-R15` Deleted and removed posts and comments are hidden from listings and a daily job overwrites their text in the database.

**Stories:**
- `CNT-UC01` [P1] User publishes a post in a community (CNT-R01, CNT-R02, CNT-R05, CNT-R07, CNT-R12)
  - Given a valid title in an active community, when a user creates a post, then it is published and the user automatically upvotes it
  - Given a title containing a newline, when the user submits the post, then it is rejected as invalid post title
  - Given a URL on the site blocklist, when the user submits the post, then it is rejected as blocked url
  - Given an NSFW community, when the user posts without the nsfw flag, then the post is stored as NSFW anyway
- `CNT-UC02` [P1] User replies to a post or another comment (CNT-R03, CNT-R07, CNT-R09, CNT-R10)
  - Given an open post, when a user creates a comment, then it is appended to the tree path and the user auto-upvotes it
  - Given a locked post and a non-mod user, when they comment, then it is rejected as locked
  - Given a parent comment at depth 50, when a reply is attempted, then it is rejected
  - Given a parent comment belonging to another post, when a reply references it, then creation is rejected
- `CNT-UC03` [P1] Creator deletes their own post or comment (CNT-R08, CNT-R15)
  - Given their own post, when the creator deletes it, then it is marked deleted and hidden from listings
  - Given another user's post, when a non-mod tries to delete it, then it is rejected as no post edit allowed
- `CNT-UC04` [P2] User schedules a post for later publication (CNT-R13)
  - Given a future timestamp, when a user schedules a post, then it is stored unpublished until the scheduled job publishes it
  - Given a timestamp in the past, when a user schedules a post, then it is rejected
  - Given 10 already scheduled posts, when a non-admin schedules another, then it is rejected
- `CNT-UC05` [P2] User sends a private message (CNT-R14)
  - Given sender and recipient with private messages enabled, when a message is sent, then the recipient gets a private message notification
  - Given a recipient who blocked the sender, when a message is sent, then it is rejected
- `CNT-UC06` [P3] Moderator locks a comment thread (CNT-R09, CNT-R11)
  - Given a comment with replies, when a mod locks it, then the whole subtree becomes locked and non-mods cannot reply anywhere under it

## voting (VOT) - Up/down votes on posts and comments, per-community vote modes, karma aggregation and rank computation.
- **Vote**: person_id, item_id, item_kind, vote_is_upvote, voted_at
- **PersonActions**: person_id, target_id, followed_at, blocked_at, follow_pending, noted_at, note, voted_at, upvotes, downvotes
- **RankStats**: score, upvotes, downvotes, hot_rank, hot_rank_active, controversy_rank, scaled_rank, interactions_month
- States Vote: none -> upvote -> none ; none -> downvote -> none ; upvote -> downvote ; downvote -> upvote
- `VOT-R01` A vote value is upvote, downvote or removal (none); each person holds at most one vote per post or comment.
- `VOT-R02` A vote in the opposite direction replaces the previous vote, and a removed vote can be cast again later.
- `VOT-R03` Bot accounts flagged bot_account cannot vote.
- `VOT-R04` Each community configures post upvotes, post downvotes, comment upvotes and comment downvotes independently as all, local, subscribed or disable, defaulting to the site settings.
- `VOT-R05` A vote rejected by the community's vote mode removes any existing vote of that person on the item before returning vote not allowed.
- `VOT-R06` A subscribed-only vote requires the voter to have an accepted follow on the community, and a local-only vote requires a local account.
- `VOT-R07` Item score equals upvotes minus downvotes and is maintained by database triggers on every vote change.
- `VOT-R08` hot_rank equals log(greatest(2, score plus 2)) divided by (hours since publish plus 2) to the power 1.8, and is zero for items older than 7 days or dated in the future.
- `VOT-R09` hot_rank_active applies the hot formula to newest_comment_time_necro instead of the publish time.
- `VOT-R10` newest_comment_time_necro only counts comments published within 2 days after the post, so late comments cannot bump old posts in the Active sort.
- `VOT-R11` scaled_rank equals hot_rank divided by log(2 plus community interactions_month), boosting posts from smaller communities.
- `VOT-R12` controversy_rank equals (upvotes plus downvotes) raised to the smaller/larger ratio, computed only when both sides are non-zero and unequal.
- `VOT-R13` Ranks are recomputed in batches every 10 minutes by a scheduled task in addition to per-item trigger updates.
- `VOT-R14` Post sorts are active, hot, new, old, top, most_comments, new_comments, controversial and scaled; comment sorts are hot, top, new, old and controversial; feed listing scope is all, local, subscribed, moderator_view or suggested.
- `VOT-R15` The list of who voted on a post or comment is only readable by moderators of that community or admins.

**Stories:**
- `VOT-UC01` [P1] User upvotes or downvotes a post (VOT-R01, VOT-R02, VOT-R07)
  - Given a post, when a user casts an upvote, then the post score increases by one
  - Given an existing upvote, when the user casts a downvote, then their vote switches and the score drops by two
  - Given an existing vote, when the user sends vote none, then the vote is removed
- `VOT-UC02` [P1] Votes are checked against community vote modes (VOT-R04, VOT-R05, VOT-R06)
  - Given a community with downvotes disabled, when a user downvotes, then it is rejected and their previous vote on the item is removed
  - Given a local-only upvote mode and a remote user, when they upvote, then it is rejected
  - Given a subscribed-only mode and a user with an accepted follow, when they vote, then the vote is allowed
- `VOT-UC03` [P1] Fresh posts surface through the hot sort (VOT-R08, VOT-R13, VOT-R14)
  - Given two posts of equal score, when the newer one is ranked, then it has the higher hot_rank
  - Given a post older than 7 days, when ranks are recomputed, then its hot_rank is zero
- `VOT-UC04` [P2] Active sort resists necrobumping (VOT-R09, VOT-R10)
  - Given a comment added 5 days after its post, when hot_rank_active is recomputed, then the post keeps its original necro-capped time
- `VOT-UC05` [P2] Small communities compete in the scaled sort (VOT-R11)
  - Given two posts of equal hot_rank in communities with different monthly interactions, when scaled_rank is computed, then the smaller community's post ranks higher
- `VOT-UC06` [P3] Moderator audits who voted on a post (VOT-R15)
  - Given a moderator of the community, when they list post likes, then they see voters and directions; a regular user is rejected

## moderation (MOD) - Reports, removals and restores, community and site bans, mod hierarchy checks, purges and the public modlog.
- **Report**: id, creator_id, target_id, target_kind, original_content, reason, resolved, resolver_id, violates_instance_rules, conclusion, published_at
- **Modlog**: id, kind, is_revert, mod_id, reason, target_person_id, target_community_id, target_post_id, target_comment_id, target_instance_id, expires_at, bulk_action_parent_id, child_count, published_at
- **InstanceActions**: person_id, instance_id, received_ban_at, ban_expires_at, blocked_communities_at, blocked_persons_at
- **CommunityBan**: person_id, community_id, received_ban_at, ban_expires_at
- States Report: unresolved -> resolved -> unresolved
- States CommunityBan: none -> banned -> unbanned ; banned -> expired -> unbanned
- `MOD-R01` A report reason is required, at most 1000 characters and checked against the slur filter.
- `MOD-R02` A report stores a snapshot of the reported content's original title, url, body or text at report time.
- `MOD-R03` A report flagged violates_instance_rules is kept for local admins only and is not federated to the community's instance.
- `MOD-R04` A report can be resolved and unresolved by a moderator of the community or an admin, recording resolver and optional conclusion.
- `MOD-R05` Removing a post or comment resolves all its open reports.
- `MOD-R06` Only a community moderator or admin can remove or restore content, and the acting mod must outrank the content creator in the mod hierarchy.
- `MOD-R07` Removing a post can cascade to remove all its comments, each recorded as its own modlog entry under one bulk parent.
- `MOD-R08` A comment the creator deleted themselves cannot be removed or restored by mods, to avoid revealing its text in the modlog.
- `MOD-R09` Community bans are issued by mods or admins who must outrank the target; site bans are admin-only and require outranking the target among admins.
- `MOD-R10` A ban expiration in the past is rejected, while one more than 10 years in the future is converted to a permanent ban.
- `MOD-R11` An hourly task clears bans and instance blocks whose ban_expires_at has passed.
- `MOD-R12` Banning with remove_or_restore_data flags all the user's posts, comments and private messages removed, deletes their votes and images, clears profile fields and removes communities where they were top mod.
- `MOD-R13` Unbanning with remove_or_restore_data restores the content flagged by the earlier removal.
- `MOD-R14` Every moderation action is written to the public modlog with kind, actor, targets, reason, expiry and revert flag; mod names are hidden from non-mods unless a community filter is given.
- `MOD-R15` Purging a person permadeletes their posts and comments, removes them from all mod teams, deletes oauth links and login tokens, and deletes the account; purging is admin-only.

**Stories:**
- `MOD-UC01` [P1] User reports a post (MOD-R01, MOD-R02, MOD-R03)
  - Given a live post, when a user files a report with a reason, then a report is stored with a snapshot of the original post fields
  - Given an empty reason, when a user files a report, then it is rejected as report reason required
  - Given violates_instance_rules true, when the report is created, then it is not federated to the community's instance
- `MOD-UC02` [P1] Moderator removes a post (MOD-R05, MOD-R06, MOD-R07, MOD-R14)
  - Given a moderator outranking the creator, when they remove a post, then it is marked removed, its open reports resolve and a modlog entry is written
  - Given a mod ranked below the creator, when they try to remove the post, then it is rejected as not higher mod
  - Given remove_children true, when a post is removed, then all its comments are also removed with individual modlog entries
- `MOD-UC03` [P1] Moderator bans a member from the community (MOD-R09, MOD-R10, MOD-R12, MOD-R14)
  - Given a mod outranking the target, when they ban with an expiry, then the member cannot act in that community until the ban is lifted or expires
  - Given an expiry in the past, when the ban is submitted, then it is rejected
  - Given an expiry 20 years ahead, when the ban is submitted, then it is stored as permanent
  - Given remove_or_restore_data true, when the ban lands, then all the member's content in that community is marked removed
- `MOD-UC04` [P1] Admin bans a user from the site (MOD-R09, MOD-R12, MOD-R13)
  - Given an admin outranking the target among admins, when they site-ban with data removal, then the user's content and votes are removed and their top-mod communities are removed
  - Given a later unban with restore, when processed, then the flagged content is restored
- `MOD-UC05` [P2] Moderator resolves a report (MOD-R04)
  - Given an open report in their community, when a mod resolves it with a conclusion, then it records the resolver and conclusion
- `MOD-UC06` [P2] Admin purges an account (MOD-R15)
  - Given an admin, when they purge a person, then that person's content is permadeleted, mod memberships end and sessions are invalidated

## federation (FED) - ActivityPub federation between instances — inbound verification and dedup, outbound queues and retries, allow/block lists.
- **Instance**: id, domain, software, version, published_at, updated_at
- **FederationAllowList**: id, instance_id, published_at, updated_at
- **FederationBlockList**: id, instance_id, expires_at, published_at, updated_at
- **ReceivedActivity**: ap_id, published_at
- **SentActivity**: id, ap_id, data, sensitive, actor_type, actor_apub_id, send_all_instances, send_community_followers_of, send_inboxes, published_at
- **FederationQueueState**: id, instance_id, last_successful_id, last_successful_published_time_at, fail_count, last_retry_at
- States FederationQueueState: queued -> sending -> succeeded ; sending -> failed -> retrying -> succeeded | cancelled
- `FED-R01` When the site disables federation, inbound object verification fails and no activities are sent or accepted.
- `FED-R02` The instance allowlist and blocklist are mutually exclusive; writing one while the other is non-empty is rejected.
- `FED-R03` With a non-empty allowlist only allowlisted domains may federate; with a non-empty blocklist blocked domains are rejected for inbound and outbound traffic.
- `FED-R04` Instance blocks may carry an expiry, and an hourly task deletes blocks whose expiry has passed.
- `FED-R05` Every inbound activity is deduplicated by its activity id; a repeated id cannot be inserted and is processed only once.
- `FED-R06` Inbound activity processing is bounded by a 9-second timeout so a slow fetch does not get the receiving instance marked as dead by the sender.
- `FED-R07` Outgoing activities are queued per target instance and retried with backoff of 1.25 to the power (fail count minus 1) seconds capped at one day, without a fixed retry limit.
- `FED-R08` When federation_signed_fetch is enabled, remote instances must sign object fetch requests with their actor key.
- `FED-R09` A local post or comment in a remote community is stored federation_pending until the remote instance accepts it, and the flag is only used when the community has local followers.
- `FED-R10` A local user following a remote community stays in pending follow state until the remote community sends an accept activity.
- `FED-R11` A user can block a remote instance for themselves, hiding either its communities or its persons from their own views.
- `FED-R12` Local actors hold a generated keypair whose private key signs outgoing HTTP requests and whose public key is published on the actor.
- `FED-R13` An instance that stops responding is marked dead and no send workers are started for dead or disallowed instances.
- `FED-R14` Fetching a single object may spawn at most 100 outgoing HTTP requests, so a community with posts, moderators and featured posts fits the limit.
- `FED-R15` Content in communities with local_only visibility is never federated in either direction.

**Stories:**
- `FED-UC01` [P1] Admin blocks a hostile instance (FED-R02, FED-R03, FED-R04)
  - Given no allowlist entries, when an admin blocks an instance, then inbound and outbound federation with that domain stops
  - Given a non-empty allowlist, when an admin tries to block an instance, then it is rejected because the lists cannot combine
  - Given a block with an expiry, when the expiry passes, then the hourly task deletes the block
- `FED-UC02` [P1] Local user follows a remote community (FED-R10)
  - Given a remote community, when a local user follows it, then a follow activity is sent and the local follow stays pending until the accept arrives
- `FED-UC03` [P1] Remote activity is delivered exactly once (FED-R05, FED-R06)
  - Given an activity id never seen, when it arrives at the inbox, then it is recorded and processed
  - Given a repeated activity id, when it arrives again, then the insert fails and processing is skipped
- `FED-UC04` [P2] Outgoing activity survives a down peer (FED-R07, FED-R13)
  - Given a send failure, when the worker retries, then the delay grows as 1.25 to the power of the previous fail count capped at one day
  - Given an instance marked dead, when the send manager starts, then no worker is created for it
- `FED-UC05` [P2] Admin restricts federation to an allowlist (FED-R02, FED-R03)
  - Given no blocklist entries, when an admin allows one instance, then only allowlisted domains may send or receive activities
- `FED-UC06` [P3] User blocks an instance for their own view (FED-R11)
  - Given a local user, when they block an instance, then that instance's communities and persons disappear from their listings without affecting other users

## accounts (ACC) - Local user accounts — registration modes, invites, applications, email verification, password and OAuth login, sessions and account data.
- **Person**: id, name, display_name, avatar, banner, bio, ap_id, local, public_key, private_key, inbox_url, bot_account, deleted, instance_id, matrix_user_id, post_count, post_score, comment_count, comment_score
- **LocalUser**: id, person_id, password_encrypted, email, email_verified, accepted_application, admin, show_nsfw, totp_2fa_secret, totp_2fa_enabled, private_messages_enabled, invited_by_local_user_id, default_listing_type, default_post_sort_type, default_comment_sort_type, interface_language
- **LoginToken**: token, user_id, published_at, ip, user_agent, feed_only
- **LocalUserInvite**: id, token, local_user_id, max_uses, uses_count, expires_at, published_at
- **RegistrationApplication**: id, local_user_id, answer, admin_id, deny_reason, published_at
- **OAuthProvider**: id, display_name, issuer, client_id, auto_verify_email, account_linking_enabled, enabled, use_pkce, username_claim
- **OAuthAccount**: oauth_provider_id, local_user_id, oauth_user_id
- **PasswordResetRequest**: id, token, local_user_id, published_at
- States RegistrationApplication: pending -> approved | denied ; approved -> denied
- States LocalUser: registered -> active -> banned | deleted
- `ACC-R01` Registration mode is closed, require_application, require_invitation or open; closed mode rejects registration outright.
- `ACC-R02` In require_invitation mode a valid unexpired invite token is required; each use increments uses_count and the invite is deleted once it reaches max_uses.
- `ACC-R03` In require_application mode an application answer is required and the account stays unusable until an admin approves or denies it.
- `ACC-R04` A password must be 10 to 60 characters and match its verification field.
- `ACC-R05` A username must be a valid actor name (2 to 20 single-script characters), unique across persons, and the email must be unique and is stored lowercase.
- `ACC-R06` Registration and post creation reject requests whose honeypot field is filled.
- `ACC-R07` When email verification is required, registering without an email is rejected and login is blocked until verified; admins are exempt.
- `ACC-R08` A registration only returns a login token when neither email verification nor application approval is pending, otherwise it reports verify_email_sent or registration_created.
- `ACC-R09` Login accepts username or email and verifies bcrypt, running a dummy verify on unknown users for constant timing; an OAuth-only account without password fails as incorrect login without revealing the reason.
- `ACC-R10` With TOTP 2FA enabled, login requires a valid current token checked against the stored secret.
- `ACC-R11` OAuth login requires an enabled provider, the exact instance callback as redirect_uri and a valid PKCE verifier when the provider uses PKCE; the authorization code is at most 300 characters.
- `ACC-R12` OAuth sign-in links to an existing account by email only when the provider reports a verified email, account linking is enabled on the provider and the site requires email verification.
- `ACC-R13` Before the site is set up, the first registered user automatically becomes an admin and triggers a welcome post plus a bootstrap community fetch.
- `ACC-R14` Each login token records the client IP and user agent, and password change, account deletion or an application denial after an earlier approve invalidates all tokens.
- `ACC-R15` On a private instance every unauthenticated read is rejected.

**Stories:**
- `ACC-UC01` [P1] Visitor registers on an open instance (ACC-R01, ACC-R04, ACC-R05, ACC-R06, ACC-R08)
  - Given open registration, when a visitor submits a unique username and matching passwords, then person and local_user are created in one transaction and a login token is returned
  - Given a username that exists, when registration is attempted, then it is rejected
  - Given a filled honeypot field, when registration is attempted, then it is rejected
  - Given an instance where email verification is required, when a visitor registers without email, then it is rejected
- `ACC-UC02` [P1] User logs in with password (ACC-R07, ACC-R09, ACC-R10)
  - Given a registered user, when they log in with correct password, then a login token recording ip and user agent is issued
  - Given an unknown username, when login is attempted, then a dummy bcrypt verify still runs and incorrect login is returned
  - Given TOTP enabled, when the token is missing or wrong, then login is rejected
- `ACC-UC03` [P1] Registration with required application (ACC-R03, ACC-R08, ACC-R14)
  - Given require_application mode, when a visitor registers with an answer, then no token is issued and the application stays pending
  - Given a pending application, when an admin approves it, then the user can log in; when denied with a reason, then login reports the denial
- `ACC-UC04` [P2] Visitor registers with an invite (ACC-R01, ACC-R02)
  - Given require_invitation mode and a valid token, when registration completes, then uses_count increments and the invite is deleted when max_uses is reached
  - Given an expired or unknown token, when registration is attempted, then it is rejected as invalid invite token
- `ACC-UC05` [P2] User signs in through an OAuth provider (ACC-R11, ACC-R12)
  - Given an enabled provider and matching redirect_uri, when a new oauth identity arrives, then a person, local_user and oauth_account are created in one transaction
  - Given a verified provider email matching an existing account with linking enabled, when sign-in completes, then the oauth identity is linked and the user logs in
  - Given a disabled provider or mismatched redirect_uri, when sign-in is attempted, then it is rejected
- `ACC-UC06` [P3] User resets a forgotten password (ACC-R14)
  - Given a reset request, when the stored token is presented with a new valid password, then the password changes and all previous login tokens are invalidated

## Non-functional
- `NF01` Field lengths are validated in UTF-16 code units to match HTML maxlength semantics, while names count characters.
- `NF02` Rank scores are maintained by database triggers on vote changes and recomputed in batches by a scheduled task every 10 minutes.
- `NF03` Multi-row writes such as registration, post creation and ban cascades run inside a single database transaction.
- `NF04` Content aggregates (counts, ranks, report counters) are denormalized onto the post, comment, community and person rows and updated asynchronously.
- `NF05` Federation deliverability is bounded: outgoing sends are queued per target instance with a configurable concurrency limit of 1 by default.
- `NF06` Per-action rate limits for message, post, register, image, comment, search, settings import and resend verification are enforced with configurable request buckets per interval.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream LemmyNet/lemmy at commit 15d30a45713e062f73c6ffe5118e42b8f219afc6 on branch main.
- `A02` The default lemmy-ui is the reference client; API behavior is described as observed in the backend handlers.
- `A03` Multi-community is an unreleased feature at this commit and is recorded as entity presence only.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint verified
- **deadline**: na: no deadline; continuous upstream development on main
- **budget_monthly**: na: self-hosted open-source stack with no mandated cloud spend
- **infra_allowed**: ['single VPS or small VM running lemmy backend + PostgreSQL via docker-compose or equivalent', 'pictrs image service reachable by the backend for media storage', 'SMTP relay for verification, password-reset and notification email', 'public HTTP/HTTPS endpoints reachable by remote instances for ActivityPub inboxes and object fetches']
- **infra_forbidden**: ['deployments behind authentication proxies or private networks that block inbound ActivityPub activities', 'fully managed SaaS platforms that do not allow controlling public inbox paths, background workers or federation signing']

## Technical plan
- **api**: lemmy_api Axum REST/JSON endpoints over lemmy_db Diesel models (Rust)
- **db**: PostgreSQL single database; pictrs sidecar for images; SMTP for mail
- **federation**: ActivityPub over plain HTTP inboxes with a DB-backed per-instance send queue (NF05)
- **background**: scheduled tasks for rank recompute, ban/block expiry, scheduled posts and content purge (NF02, NF04)
- `D01` Single Rust backend (lemmy_api + lemmy_server) serving both the web API and ActivityPub federation, with PostgreSQL as the only datastore
  - because: Multi-row writes must be atomic across domains (NF03), which a shared database transaction model guarantees; splitting into microservices would force distributed transactions for no federation benefit
  - rejected: microservices split per domain (rejected: NF03 favors one transactional store); separate federation service (rejected: federation shares the same tables and actor keys)
  - accepted_loss: API and federation share one deployable, so scaling and release coupling are coarser
  - revisit_when: federation or API load requires independent scaling beyond what vertical growth provides
- `D02` Federation outbound delivery uses a Postgres-backed per-instance queue with bounded workers instead of an external message broker
  - because: NF05 requires bounded per-target-instance concurrency and durable retry state; SentActivity and FederationQueueState rows already model exactly that, and an external broker adds operational cost with no NF requirement
  - rejected: Kafka/RabbitMQ/Redis queue (rejected: no NF mandates a broker; DB queue keeps federation state inspectable and transactional with content writes)
  - accepted_loss: Queue throughput is limited by database polling; backoff is coarse-grained
  - revisit_when: queue latency or worker throughput becomes a measured bottleneck under federation load
- `D03` Content aggregates (score, counts, ranks) are denormalized onto post/comment/community/person rows and maintained by DB triggers plus a 10-minute batch recompute
  - because: NF04 and VOT-R07 require cheap reads of scores and ranks; trigger maintenance avoids write amplification in request handlers
  - rejected: computing ranks at read time (rejected: VOT-R08..R13 formulas over every row would not meet listing performance expectations)
  - accepted_loss: denormalized values can drift between trigger updates and batch recompute
  - revisit_when: drift causes user-visible ranking errors not corrected by the batch job
- `D04` All federation traffic is ActivityPub JSON over signed HTTPS inboxes; remote objects are cached as local rows keyed by ap_id
  - because: ActivityPub is the federation protocol the ecosystem speaks; caching objects locally (FED-R05 dedup, FED-R09 federation_pending) keeps reads fast and offline-tolerant
  - rejected: custom federation protocol or event-sourced replication (rejected: no NF requires either; interoperability demands ActivityPub)
  - accepted_loss: remote content availability depends on refetching; deleted remote objects may linger
  - revisit_when: a supported federation protocol other than ActivityPub emerges in the ecosystem

## Data model
- **Person**: id, name, display_name, avatar, banner, bio, ap_id, local, public_key, private_key, inbox_url, bot_account, deleted, instance_id, matrix_user_id, post_count, post_score, comment_count, comment_score
  - instance_id -> Instance (many-to-one)
- **LocalUser**: id, person_id, password_encrypted, email, email_verified, accepted_application, admin, show_nsfw, totp_2fa_secret, totp_2fa_enabled, private_messages_enabled, invited_by_local_user_id, default_listing_type, default_post_sort_type, default_comment_sort_type, interface_language
  - person_id -> Person (many-to-one)
  - invited_by_local_user_id -> LocalUser (many-to-one)
- **LoginToken**: token, user_id, published_at, ip, user_agent, feed_only
  - user_id -> LocalUser (many-to-one)
- **LocalUserInvite**: id, token, local_user_id, max_uses, uses_count, expires_at, published_at
  - local_user_id -> LocalUser (many-to-one)
- **RegistrationApplication**: id, local_user_id, answer, admin_id, deny_reason, published_at
  - local_user_id -> LocalUser (many-to-one)
  - admin_id -> LocalUser (many-to-one)
- **OAuthProvider**: id, display_name, issuer, client_id, auto_verify_email, account_linking_enabled, enabled, use_pkce, username_claim
- **OAuthAccount**: oauth_provider_id, local_user_id, oauth_user_id
  - oauth_provider_id -> OAuthProvider (many-to-one)
  - local_user_id -> LocalUser (many-to-one)
- **PasswordResetRequest**: id, token, local_user_id, published_at
  - local_user_id -> LocalUser (many-to-one)
- **Community**: id, name, title, summary, sidebar, icon, banner, nsfw, removed, deleted, local_removed, ap_id, local, public_key, private_key, inbox_url, followers_url, moderators_url, featured_url, posting_restricted_to_mods, visibility, instance_id, subscribers, subscribers_local, post_upvotes, post_downvotes, comment_upvotes, comment_downvotes
  - instance_id -> Instance (many-to-one)
- **CommunityActions**: person_id, community_id, followed_at, follow_state, follow_approver_id, follow_activity_id, blocked_at, became_moderator_at, received_ban_at, ban_expires_at, notifications
  - person_id -> Person (many-to-one)
  - community_id -> Community (many-to-one)
  - follow_approver_id -> Person (many-to-one)
- **CommunityLanguage**: community_id, language_id
  - community_id -> Community (many-to-one)
- **MultiCommunity**: id, creator_id, name, ap_id, local, deleted, subscribers, subscribers_local
  - creator_id -> Person (many-to-one)
- **Post**: id, name, url, body, creator_id, community_id, removed, locked, deleted, nsfw, ap_id, local, language_id, featured_community, featured_local, published_at, scheduled_publish_time_at, newest_comment_time_at, newest_comment_time_necro_at, comments, score, upvotes, downvotes, hot_rank, hot_rank_active, controversy_rank, scaled_rank, federation_pending, thumbnail_url, alt_text
  - creator_id -> Person (many-to-one)
  - community_id -> Community (many-to-one)
- **Comment**: id, creator_id, post_id, community_id, content, path, removed, deleted, locked, distinguished, ap_id, local, language_id, published_at, score, upvotes, downvotes, child_count, hot_rank, controversy_rank, federation_pending
  - creator_id -> Person (many-to-one)
  - post_id -> Post (many-to-one)
  - community_id -> Community (many-to-one)
  - path -> Comment (one-to-many)
- **PostActions**: person_id, post_id, read_at, saved_at, voted_at, hidden_at, vote_is_upvote, notifications, read_comments_at, read_comments_amount
  - person_id -> Person (many-to-one)
  - post_id -> Post (many-to-one)
- **CommentActions**: person_id, comment_id, voted_at, saved_at, vote_is_upvote
  - person_id -> Person (many-to-one)
  - comment_id -> Comment (many-to-one)
- **PrivateMessage**: id, creator_id, recipient_id, content, deleted, removed, deleted_by_recipient, ap_id, local, published_at
  - creator_id -> Person (many-to-one)
  - recipient_id -> Person (many-to-one)
- **Instance**: id, domain, software, version, published_at, updated_at
- **FederationAllowList**: id, instance_id, published_at, updated_at
  - instance_id -> Instance (many-to-one)
- **FederationBlockList**: id, instance_id, expires_at, published_at, updated_at
  - instance_id -> Instance (many-to-one)
- **ReceivedActivity**: ap_id, published_at
- **SentActivity**: id, ap_id, data, sensitive, actor_type, actor_apub_id, send_all_instances, send_community_followers_of, send_inboxes, published_at
- **FederationQueueState**: id, instance_id, last_successful_id, last_successful_published_time_at, fail_count, last_retry_at
  - instance_id -> Instance (many-to-one)
  - last_successful_id -> SentActivity (many-to-one)
- **Report**: id, creator_id, target_id, target_kind, original_content, reason, resolved, resolver_id, violates_instance_rules, conclusion, published_at
  - creator_id -> Person (many-to-one)
  - resolver_id -> Person (many-to-one)
- **Modlog**: id, kind, is_revert, mod_id, reason, target_person_id, target_community_id, target_post_id, target_comment_id, target_instance_id, expires_at, bulk_action_parent_id, child_count, published_at
  - mod_id -> Person (many-to-one)
  - bulk_action_parent_id -> Modlog (many-to-one)
- **InstanceActions**: person_id, instance_id, received_ban_at, ban_expires_at, blocked_communities_at, blocked_persons_at
  - person_id -> Person (many-to-one)
  - instance_id -> Instance (many-to-one)
- **CommunityBan**: person_id, community_id, received_ban_at, ban_expires_at
  - person_id -> Person (many-to-one)
  - community_id -> Community (many-to-one)
- **Vote**: person_id, item_id, item_kind, vote_is_upvote, voted_at
  - person_id -> Person (many-to-one)
- **PersonActions**: person_id, target_id, followed_at, blocked_at, follow_pending, noted_at, note, voted_at, upvotes, downvotes
  - person_id -> Person (many-to-one)
- **RankStats**: score, upvotes, downvotes, hot_rank, hot_rank_active, controversy_rank, scaled_rank, interactions_month

## Contracts
- Contract `federation_inbox` [http] remote ActivityPub instances -> federation (FED-R01, FED-R05, FED-R06, FED-R08, FED-R15)
  - idempotency: deduplicated by activity ap_id; a repeated id cannot be inserted (FED-R05)
- Contract `federation_outbox` [queue] federation -> remote ActivityPub instances (FED-R07, FED-R09, FED-R10, FED-R13)
  - idempotency: each SentActivity row is one queued delivery keyed by ap_id; retries reuse the same row
  - on_failure: exponential backoff 1.25^(fail_count-1) capped at one day, unbounded retries; dead or disallowed instances get no workers (FED-R07, FED-R13)
- Contract `account_api` [http] accounts -> lemmy-ui client (ACC-R01, ACC-R04, ACC-R05, ACC-R09, ACC-R10)
  - idempotency: registration rejects duplicate names and emails; login is stateless per request (ACC-R05, ACC-R09)
- Contract `oauth_login` [http] OAuth identity providers -> accounts (ACC-R11, ACC-R12)
  - idempotency: authorization code is single-use at the provider; account link by verified email only (ACC-R12)
- Contract `email_notifications` [job] accounts -> SMTP relay (ACC-R07, ACC-R08)
  - idempotency: verification state lives on LocalUser.email_verified; resend regenerates a token
  - on_failure: a failed send leaves verify_email_sent pending and the resend endpoint retries (ACC-R08)
- Contract `content_api` [http] content -> lemmy-ui client (CNT-R01, CNT-R05, CNT-R07, CNT-R08, CNT-R09)
  - idempotency: post/comment create is guarded by honeypot and uniqueness; edits are creator-only (CNT-R05, CNT-R08)
- Contract `pictrs_media` [http] pictrs image server -> content -> communities -> accounts (MOD-R12, CNT-R15)
  - idempotency: image references are stored URLs; deleted content purges associated images (MOD-R12)

---
Gate status: OK
