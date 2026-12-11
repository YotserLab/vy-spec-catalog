# Spec (generated; do not edit)

**Open-source community publishing platform (powers dev.to) where members write articles, comment, react, moderate via roles and flags, and follow authors and tags.**  (size L)

**Users:** guest: Unauthenticated visitor who can read published articles, comments and public reaction counts; member: Registered user who writes articles and comments, reacts publicly, follows and blocks users; trusted: Member holding the trusted role who can apply privileged reactions and moderate comments; tag_moderator: Member with tag_moderator or subforem_moderator role scoped to specific tags or communities; moderator: Staff member (admin, super moderator, support or tech admin variants) who manages roles, content and audits; administrator: Admin or super admin with full moderation and role management rights

**Scope:** article types, publish/schedule lifecycle, automod labels, spam marking and editing rights; threaded comments on articles and podcast episodes with delete/hide and score thresholds; reaction categories (public vs privileged), statuses, points and counter caches; classified listings publish state, expiry and ownership; rolify-based roles, trusted powers, spam escalation, banished users, flag appeals and audits; user score/trust tiers, blocks, follows and per-channel notification settings; polymorphic notifications, follower/comment/reaction flows, delays and org aggregation

**Out of scope:** user authentication, registration, OAuth providers, API keys and sessions; organization management, credits/billing, billboards and subscription internals; frontend rendering, feeds ranking internals, search engine (Algolia) configuration; podcast, survey, event and other secondary content types beyond commentable references; ML/AI service internals (spam labelers, embeddings) beyond the rules they trigger

## articles (ART) - Articles and posts - types, publishing and scheduling, automod scoring, spam marking, editing rights and publication management.
- **Article**: id, user_id, organization_id, title, body_markdown, processed_html, published, published_at, type_of, automod_label, marked_as_spam_at, canonical_url, tag_list, score, featured, archived, discussion_lock, nth_published_by_author, comments_count, reactions_count, page_views_count, video_source_url, subforem_id
- **CoAuthorInvitation**: id, article_id, user_id, status
- States Article: draft -> scheduled -> published -> unpublished
- `ART-R01` Articles have a type_of of full_post, status or fullscreen_embed; status posts derive their title from content and restrict body edits once published.
- `ART-R02` An article is publicly visible only when published is true and published_at is not in the future, so future-dated articles act as scheduled posts.
- `ART-R03` published_at is immutable once an article has been published (60-second tolerance), while drafts and scheduled articles may set future dates and feed-imported articles may set past dates.
- `ART-R04` Each article carries an automod_label whose AUTOMOD_SCORE_ADJUSTMENTS map label to score deltas from -10 for clear spam to +20 for great on-topic content.
- `ART-R05` Articles marked_as_spam cannot be published; marking requires elevated users and sets marked_as_spam_at, after which the article is excluded from search indexing.
- `ART-R06` Title length limits vary by type_of and a blank title on a status post defaults to "[Boost]".
- `ART-R07` Article creation requires a user in good standing (not spam or suspended), is denied in the root subforem and becomes admin-only when limit_post_creation_to_admins is enabled.
- `ART-R08` Update and destroy are allowed for the author, the organization admin, any admin or super admin; manage-level actions additionally require the article to be published and not scheduled.
- `ART-R09` Featuring, unpublishing and moderator actions on articles are restricted to elevated users (any admin or super moderator) and never apply to the author's own article for moderation.
- `ART-R10` canonical_url must be unique among published articles and must not contain whitespace.
- `ART-R11` Organization co-authors credited on an article must all be active members of that organization or validation fails.
- `ART-R12` A discussion_lock on an article rejects new comments on it.
- `ART-R13` nth_published_by_author records the author's publication ordinal, incrementing for each published article in the subforem.
- `ART-R14` Mass-assigning video_source_url is restricted to an allowlist of linked-video URL patterns.
- `ART-R15` Comment, reaction and page-view counters on articles are maintained by counter caches rather than recomputed per request.

**Stories:**
- `ART-UC01` [P1] Member publishes an article (ART-R02, ART-R03, ART-R07)
  - Given a member in good standing submits a published article, when saved with no published_at, then published_at defaults to now and the article becomes visible
  - Given published_at is set in the future, when saved, then the article stays hidden until that time passes
- `ART-UC02` [P1] Member schedules a post for later (ART-R02, ART-R03)
  - Given a draft with a future published_at, when time passes the date, then the published scope includes it automatically
  - Given a published article, when someone tries to change published_at beyond 60 seconds, then validation rejects it
- `ART-UC03` [P2] Moderator marks spam and unpublishes (ART-R05, ART-R08, ART-R09)
  - Given an elevated user marks an article as spam, when saved, then marked_as_spam_at is set and publishing is blocked
  - Given a regular member tries the same action on another's article, when attempted, then it is denied
- `ART-UC04` [P2] Trusted user moderates comments on an article (ART-R08, ART-R12)
  - Given a trusted user who is not the author, when they moderate the article, then allowed while the author's own article is excluded from self-moderation
- `ART-UC05` [P3] Author adds organization co-authors (ART-R11)
  - Given an author invites org members as co-authors, when all invitees are active org members, then validation passes; otherwise it fails with invalid_coauthor

## comments (COM) - Comments on articles and podcast episodes - threaded replies, soft/hard delete, hiding, quality score thresholds and spam checks.
- **Comment**: id, user_id, commentable_type, commentable_id, parent_id, ancestry, body_markdown, processed_html, deleted, hidden_by_commentable_user, score, markdown_character_count, favorited_by_user_id, receive_notifications, positive_reactions_count, public_reactions_count, reactions_count
- States Comment: live -> hidden | live -> deleted
- `COM-R01` Comments are polymorphic on Article or PodcastEpisode and must reference a published article; the commentable must exist at creation time.
- `COM-R02` body_markdown must be 1 to 25,000 characters and is unique per user, ancestry path and commentable.
- `COM-R03` Comments form an ancestry tree; the parent must not be deleted at creation and depth is adjusted automatically on create.
- `COM-R04` Destroying a comment with replies soft-deletes it (deleted flag preserved for the tree) while a comment without replies is hard destroyed; both paths decrement counters when counted.
- `COM-R05` deleted or hidden_by_commentable_user comments are excluded from public display and have their notifications removed or updated.
- `COM-R06` Comment score is recalculated asynchronously after create/update; LOW_QUALITY_THRESHOLD is -75 and comments scoring below -400 are hidden.
- `COM-R07` Synchronous spam checks penalize new accounts (<48h) posting links with -3 points and rate-limit spam patterns with -5 points before async scoring.
- `COM-R08` Users with spam or suspended roles cannot create or edit comments, and comment_suspended role members cannot create or edit either.
- `COM-R09` Only the comment author can edit or destroy their comment; trusted users and admins can moderate comments that are not their own.
- `COM-R10` The commentable's author can hide comments on their content except comments written by the staff account.
- `COM-R11` Reply email notifications are delayed 120 seconds and sent only when the parent author opted in, the commenter has at least one badge and the article accepts notifications.
- `COM-R12` Mentions in comment markdown are rate-limited per comment and per hour based on the commenter's trust tier.
- `COM-R13` Comments cannot be created on articles with a discussion_lock or on unpublished articles.
- `COM-R14` Favoriting a comment sets favorited_by_user_id; favorite state is exposed through the favorited scope.

**Stories:**
- `COM-UC01` [P1] Member comments on an article (COM-R01, COM-R02, COM-R03)
  - Given a member comments on a published article, when valid, then the comment is created with markdown processed and counters updated
  - Given the same member posts identical body under the same parent, when submitted, then uniqueness validation rejects it
- `COM-UC02` [P1] Member replies to a comment thread (COM-R03, COM-R12)
  - Given a reply targets a live parent comment, when created, then ancestry is set and depth limits are adjusted
  - Given the parent comment is deleted, when replying, then creation fails with parent_deleted
- `COM-UC03` [P2] Article author hides an abusive comment (COM-R05, COM-R09, COM-R10)
  - Given the article author hides a comment on their article, when saved, then hidden_by_commentable_user is set and notifications are removed
  - Given a regular member tries to hide another's comment, when attempted, then it is denied
- `COM-UC04` [P2] Comment is downvoted below the hide threshold (COM-R06, COM-R07)
  - Given privileged downvotes push a comment's score below -400, when score recalculates, then the comment is hidden from public view
  - Given a brand-new account posts a link, when the synchronous check runs, then the comment starts at -3 score
- `COM-UC05` [P3] Suspended user attempts to comment (COM-R08, COM-R13)
  - Given a user with the suspended role, when they try to comment, then creation is denied
  - Given an article has a discussion_lock, when anyone comments, then creation fails with locked

## reactions (REA) - Emoji-style reactions on articles, comments and users - public vs privileged categories, statuses, scoring points and counter caches.
- **Reaction**: id, user_id, reactable_type, reactable_id, category, status, points, created_at
- **ReactionCategory**: slug, name, position, icon, score, privileged, published
- States Reaction: valid -> confirmed -> archived | valid -> invalid
- `REA-R01` Reaction categories are declared in configuration (like, unicorn, fire, readinglist and others); categories marked privileged are thumbsup, thumbsdown and vomit.
- `REA-R02` Privileged categories carry score multipliers - thumbsup +5.0, thumbsdown -10.0 and vomit -50.0 - while public categories default to 1.0.
- `REA-R03` Only admins and trusted users may create privileged reactions; public reactions can be created by any user.
- `REA-R04` A user may hold at most one reaction per reactable per category, enforced by a uniqueness validation.
- `REA-R05` Reactions can target only Comment, Article or User records.
- `REA-R06` Reaction status moves through valid, confirmed, archived and invalid; only admins set status and support admins may additionally invalidate flags on comments.
- `REA-R07` Reaction points are the category score multiplied by a status factor where confirmed reactions count double.
- `REA-R08` Counter caches split public_reactions_count (public categories) from reactions_count (all categories) on the reactable.
- `REA-R09` The readinglist category is not published, so it acts as a private per-user reading list rather than a public reaction.
- `REA-R10` Vomit reactions notify a Slack moderation channel on creation and feed spam detection when confirmed on a user.
- `REA-R11` Deleting or toggling a reaction busts the reactable and counts caches and updates the reactable's aggregates.
- `REA-R12` Reaction categories flagged published:false (readinglist, thinking, hands) are hidden from the public reaction picker.

**Stories:**
- `REA-UC01` [P1] Member likes an article (REA-R01, REA-R04, REA-R08)
  - Given a member reacts with a public category on an article, when saved, then the reaction is unique per category and public_reactions_count increments
  - Given the member already reacted with that category, when they try again, then uniqueness validation rejects the duplicate
- `REA-UC02` [P1] Trusted user downvotes a comment (REA-R02, REA-R03, REA-R07)
  - Given a trusted user applies thumbsdown to a comment, when saved, then points reflect the -10.0 category score
  - Given a regular member tries the same privileged category, when attempted, then creation is denied
- `REA-UC03` [P2] Community flags spam with vomit (REA-R02, REA-R06, REA-R10)
  - Given a vomit reaction is created on an article, when saved, then a Slack notification fires and the reaction carries -50.0 points
  - Given an admin confirms the flag, when status becomes confirmed, then points double and the reactable's spam signals update
- `REA-UC04` [P3] Member saves article to reading list (REA-R09, REA-R12)
  - Given a member adds the readinglist category reaction, when saved, then it is stored privately and does not appear in public reaction counts

## listings (LST) - Classified listings (buy/sell-style ads) - publish state, expiry, bump ordering, categories and ownership rights.
- **Listing**: id, user_id, organization_id, classified_listing_category_id, title, body_markdown, processed_html, location, published, slug, expires_at, bumped_at, originally_published_at, cached_tag_list
- **ClassifiedListingCategory**: id, name, slug
- States Listing: unpublished -> published -> expired
- `LST-R01` A listing belongs to a user, optionally an organization and a classified_listing_category, and carries title, body, location, tags, slug and publish metadata.
- `LST-R02` Listings are publicly listed only when published is true; display ordering uses bumped_at descending.
- `LST-R03` expires_at and originally_published_at record the listing's lifetime; bumped_at tracks the last bump for ordering.
- `LST-R04` Only the listing author or an admin of the posting organization may edit or delete a listing.
- `LST-R05` The article sidebar shows up to 5 published listings ordered by bumped_at.
- `LST-R06` The v0 and v1 listings API controllers are stubs returning empty collections and ok headers, so listing management is not exercised through those endpoints.
- `LST-R07` Listings support full-text search across title, body, location, slug and cached tags via a generated tsvector index.

**Stories:**
- `LST-UC01` [P1] Member publishes a classified ad (LST-R01, LST-R02)
  - Given a member creates a listing with published true, when saved, then it appears in published listings ordered by bumped_at
  - Given a listing has published false, when listed, then it is excluded from public display
- `LST-UC02` [P2] Organization member manages a company listing (LST-R04)
  - Given an org admin edits a listing posted under their organization, when saved, then the update is allowed
  - Given an unrelated member tries to edit it, when attempted, then it is denied
- `LST-UC03` [P3] Browse sidebar listings (LST-R02, LST-R05)
  - Given published listings exist, when the article sidebar renders, then up to 5 most recently bumped are shown

## moderation (MOD) - Role-based moderation - rolify roles, trusted-user powers, spam escalation pipeline, banished users, flag appeals and audit logging.
- **Role**: id, name, resource_type, resource_id
- **UserRole**: user_id, role_id
- **AuditLog**: id, category, user_id, data
- **FlagAppeal**: id, user_id, appealable_type, appealable_id, status, ai_recommendation, resolved_by_id
- **ModeratorAction**: action_name, role, target_user_id, status
- States FlagAppeal: open -> ai_reviewed -> approved | open -> ai_reviewed -> rejected
- `MOD-R01` Roles are managed via rolify with a fixed name list including admin, super_admin, trusted, tag_moderator, super_moderator, subforem_moderator, comment_suspended, suspended, spam, warned, limited, tech_admin, support_admin, single_resource_admin, creator and community_leader levels.
- `MOD-R02` tag_moderator and subforem_moderator roles can be scoped to a specific Tag or Subforem resource; community_leader implies tag moderation on any tag.
- `MOD-R03` The trusted role check is cached for up to 200 hours; trusted users gain privileged reactions, comment moderation and moderation response templates.
- `MOD-R04` spam_or_suspended users are blocked from creating articles (good-standing requirement) and from creating or editing comments.
- `MOD-R05` The spam handler assigns an automod_label to articles; clear-violation labels trigger an immediate spam reaction and author escalation while high-quality labels bypass spam checks entirely.
- `MOD-R06` Spam escalation adds spam or suspended roles to users, writes an audit entry via audit_automatic_block and can unpublish all of the user's posts when the feature flag is enabled.
- `MOD-R07` New accounts flooding comments (threshold count) or posting from extensively spammy domains are auto-marked as spam with an explanatory moderator note.
- `MOD-R08` Banished users are identified by a username starting with "spam_" and are excluded from normal participation.
- `MOD-R09` Users can appeal flags through FlagAppeal with status open -> ai_reviewed -> approved or rejected; resolution removes only the automated mascot vomit reactions.
- `MOD-R10` Confirmed vomit reactions on a user feed spam signals that can trigger automatic suspension; too many spammy comment reactions suspend the author.
- `MOD-R11` Automated role grants for suspended and spam emit dedicated moderation events and every automated block is recorded in the audit log.
- `MOD-R12` Admins and super moderators can mark articles as spam or unmark them; the action is audited and reversible only while not already flagged.
- `MOD-R13` comment_suspended role blocks comment creation and editing without affecting article publishing.
- `MOD-R14` Reaction status changes stay admin-only; support admins may additionally invalidate flags on comments to restore downvoted scores.

**Stories:**
- `MOD-UC01` [P1] Spam article triggers automated escalation (MOD-R05, MOD-R06, MOD-R11)
  - Given an article receives a clear_and_obvious_spam automod label, when the spam handler runs, then a spam reaction is issued and the author is escalated
  - Given escalation adds the spam role, when audited, then an audit_automatic_block entry records the reason
- `MOD-UC02` [P1] Trusted user moderates a comment (MOD-R03, MOD-R04)
  - Given a trusted user moderates another's comment, when allowed, then the action succeeds
  - Given a suspended user tries to comment, when attempted, then creation is denied by good-standing checks
- `MOD-UC03` [P2] User appeals a spam flag (MOD-R09)
  - Given a flagged user submits an appeal with a reason, when created, then a FlagAppeal enters open status pending AI or human review
  - Given the appeal is approved, when resolved, then only the mascot's automated vomit reactions are removed
- `MOD-UC04` [P2] Tag moderator adjusts tags on an article (MOD-R02, MOD-R12)
  - Given a user moderates tag X, when they adjust tags on an article carrying X, then allowed while articles without their tags are denied
- `MOD-UC05` [P3] Admin suspends a spammer (MOD-R01, MOD-R08, MOD-R11)
  - Given an admin adds the suspended role, when saved, then the user loses participation rights and banished username handling applies where relevant

## users (USR) - User accounts - score and trust tiers, spam/suspended role effects, blocks, follows, notification settings and eligibility rules.
- **User**: id, username, email, name, score, type_of, confirmed_at, registered_at, current_subscriber_status, cached_role_names
- **Profile**: user_id, summary, website_url, location
- **UsersNotificationSetting**: user_id, email_newsletter, email_digest_periodic, email_comment_notifications, email_mention_notifications, email_badge_notifications, email_follower_notifications, email_unread_notifications, reaction_notifications
- **Follow**: id, follower_type, follower_id, followable_type, followable_id
- **UserBlock**: blocker_id, blocked_id
- States User: active -> suspended -> active | active -> spam_flagged -> active
- `USR-R01` User score equals badge_achievements_count times 10 plus the sum of vomit reaction points received, minus 500 when the user holds spam or suspended roles.
- `USR-R02` author_trust_score maps score to tiers 0-4 with boundaries at 25, 75, 175 and 300 points.
- `USR-R03` Users have a type_of of member, community_bot or member_bot; bots are excluded from several participation paths.
- `USR-R04` Spam or suspended users score at least 500 lower and their profiles render noindex meta as an anti-spam measure.
- `USR-R05` Actively-suspended checks use cached_role_names with an authoritative role re-check when the cache reports suspended, so lifted suspensions are not shown stale.
- `USR-R06` A UserBlock row prevents notifications, follows visibility and reactions between blocker and blocked in both directions as implemented per feature.
- `USR-R07` Follows are polymorphic - followers can be users, organizations, podcasts or tags and followables can be users, organizations, tags, podcasts or subforems - with counter columns per type.
- `USR-R08` Each user has a notification_setting row with boolean toggles per channel (newsletter, digest, comments, mentions, badges, followers, unread, reactions, mobile).
- `USR-R09` Newsletter eligibility requires a registered user with email, not spam or suspended, subscribed flag set and score not below zero.
- `USR-R10` Flipping an email consent boolean emits a dedicated subscribed or unsubscribed event per channel so external consent systems stay in sync.
- `USR-R11` Suspended and spam role additions emit dedicated moderation events so downstream systems can react to role changes.
- `USR-R12` Users can be merged via merge_user_id handling and deleted users are represented by a deleted_user record type.

**Stories:**
- `USR-UC01` [P1] Member follows authors and tags (USR-R07)
  - Given a member follows a user and a tag, when saved, then follow rows exist with correct polymorphic types and follower counters update
- `USR-UC02` [P1] Member blocks another user (USR-R06)
  - Given a member blocks another user, when the blocked user reacts or the member would be notified, then the block suppresses the interaction
- `USR-UC03` [P2] Spam flag lowers user score (USR-R01, USR-R04)
  - Given a user receives the spam role, when score recalculates, then score drops by 500 and their profile becomes noindex
- `USR-UC04` [P2] User toggles email preferences (USR-R08, USR-R10)
  - Given a user disables comment email notifications, when saved, then the boolean flips and an unsubscribed event is emitted for that channel
- `USR-UC05` [P3] Trust tier affects visibility (USR-R02)
  - Given a user's score crosses 75, when trust is computed, then author_trust_score returns tier 2

## notifications (NTF) - In-app and email notifications - polymorphic targets, actions, follower/comment/reaction flows, delays, blocks and per-channel settings.
- **Notification**: id, user_id, organization_id, notifiable_type, notifiable_id, action, read, subforem_id, created_at
- **NotificationSubscription**: id, user_id, notifiable_type, notifiable_id
- States Notification: unread -> read
- `NTF-R01` Notifications are polymorphic - notifiable can be an Article (Published or CoAuthor actions), Comment, Mention or Reaction - and are unique per user or organization plus notifiable plus action.
- `NTF-R02` Exactly one of user_id or organization_id must be present; organization notifications aggregate comments and mentions for the org rather than individuals.
- `NTF-R03` New-follower notifications are delayed by one hour when the follower registered less than 48 hours ago, as a spam check, and are skipped entirely when a UserBlock exists between the parties.
- `NTF-R04` Comment reply email notifications are delayed 120 seconds and require the parent author's email opt-in, the commenter having badges and the article accepting notifications.
- `NTF-R05` Reaction notifications are skipped when the reaction is configured to skip that receiver or when a user block exists between reactor and receiver.
- `NTF-R06` Publishing an article or adding a co-author sends notifications to followers through a background worker carrying the action name.
- `NTF-R07` Old notifications are cleaned up automatically after each new notification is created, bounding table growth.
- `NTF-R08` Comment and mention notifications also produce notification_subscriptions rows so users can unsubscribe per thread.
- `NTF-R09` Each notification channel has its own boolean in users_notification_settings, and every toggle emits a consent event for external sync.
- `NTF-R10` Moderator role holders receive tag-moderator and community-moderator newsletters driven by their roles rather than manual toggles.
- `NTF-R11` Notifications carry a subforem_id so multi-subforem deployments scope delivery to the right community.

**Stories:**
- `NTF-UC01` [P1] Follower gets notified of new article (NTF-R01, NTF-R06)
  - Given users follow an author, when the author publishes an article, then Published notifications are enqueued to followers
  - Given a user block exists between author and follower, when notified, then the notification is suppressed
- `NTF-UC02` [P1] Parent author gets reply email (NTF-R04)
  - Given a comment replies to a user's comment and all conditions hold, when 120 seconds pass, then the email notification is sent
  - Given the commenter has no badges, when the comment is created, then no email is sent
- `NTF-UC03` [P2] New user follow is delayed for spam check (NTF-R03)
  - Given a follower registered 10 hours ago follows a user, when the follow happens, then the notification job runs after 1 hour instead of immediately
- `NTF-UC04` [P2] User unsubscribes from a thread (NTF-R08)
  - Given a user is subscribed to a comment thread, when they unsubscribe, then the notification_subscription row is removed and future replies do not notify them
- `NTF-UC05` [P3] Organization aggregates notifications (NTF-R02)
  - Given comments mention an organization, when notifications are created, then they target organization_id with user_id nil

## Non-functional
- `NF01` Authorization uses Pundit policies per resource plus an Authorizer role facade with cached role-name lookups.
- `NF02` Counter caches (comments_count, reactions counts, follower counts) are maintained via counter_culture callbacks rather than recomputed.
- `NF03` Heavy work (score calculation, emails, notifications, embeddings) runs in Sidekiq workers with delays for spam checks.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream forem/forem at commit c55600f2c57eef6760014ddc914abddb0bea4723 on the main branch.
- `A02` Reaction categories, automod labels and role names are configuration/code-defined and extensible without schema changes.
- `A03` Listings API endpoints are stubs in this revision; listing behavior described reflects the model, policy and sidebar usage only.

## Constraints
- **team**: Forem core team plus dev.to community contributors; primarily operated by Forem Inc. as dev.to
- **deadline**: na: continuously released open-source platform, no fixed deadline
- **budget_monthly**: na: open-source project funded by the operating company, no tracked budget
- **infra_allowed**: ['Ruby on Rails 8 on MRI Ruby', 'PostgreSQL 15/16 with pgvector >= 0.8 extension', 'Redis 7 / Valkey for sessions, cache and Sidekiq queues', 'Sidekiq background workers (sidekiq-cron, sidekiq-throttled, sidekiq-unique-jobs)', 'Kamal + Docker single-host deployment with object storage', 'Algolia search API, reCAPTCHA, optional Sentry/Better Stack']
- **infra_forbidden**: ['kubernetes orchestration', 'service mesh', 'kafka event bus']

## Technical plan
- **backend**: Ruby on Rails 8 monolith (app/models, app/services, app/controllers, Pundit policies)
- **database**: PostgreSQL 15/16 with pgvector >= 0.8 for embeddings and pg_search for full text
- **cache_queue**: Redis 7 / Valkey for sessions, Rails cache and Sidekiq queues
- **jobs**: Sidekiq workers with sidekiq-cron, sidekiq-throttled and sidekiq-unique-jobs
- **frontend**: Rails server-rendered views with Stimulus/vanilla JS bundled via jsbundling-rails
- **authz**: Pundit policies per resource plus rolify roles behind an Authorizer facade with cached role names
- **search**: Algolia via algoliasearch-rails; PostgreSQL pg_search fallback
- **deploy**: Kamal + Docker single-host deploys with managed PostgreSQL/Redis/object storage options
- `D01` Dual authorization: Pundit policies per resource plus rolify roles exposed through an Authorizer facade
  - because: Object-level rules (who may edit this article) need Pundit, while community-scoped powers (trusted, tag moderators) need named roles (see NF01)
  - rejected: Single authorization mechanism - neither Pundit alone nor roles alone express both dimensions
  - accepted_loss: Two systems to keep consistent; role lookups are cached for 200 hours so revocation is delayed
  - revisit_when: Role revocation latency causes moderation incidents
- `D02` All heavy work (score recalculation, emails, notifications, search indexing, embeddings) runs in Sidekiq workers
  - because: Request paths stay fast and spam checks can be delayed without blocking publishes (see NF03)
  - rejected: Synchronous in-request processing - publish latency and failure coupling
  - accepted_loss: Eventual consistency: counters and notifications lag writes
  - revisit_when: Sidekiq queue latency makes moderation actions feel unresponsive
- `D03` Polymorphic associations for commentable, reactable, notifiable and followable targets
  - because: Articles, comments, podcast episodes, users and listings share comments, reactions and notifications without per-type join tables
  - rejected: Concrete per-target join tables - combinatorial duplication of identical behavior
  - accepted_loss: No database-level foreign keys on polymorphic columns; integrity enforced in services
  - revisit_when: Orphaned polymorphic references become a data-quality problem
- `D04` counter_culture maintains denormalized counters (comments_count, reactions counts, follower counts)
  - because: Feed and article pages cannot afford COUNT queries per row at community scale (see NF02)
  - rejected: Live COUNT aggregates - unbounded cost on hot read paths
  - accepted_loss: Counters can drift on bugs; repair requires recalculation tasks
  - revisit_when: Counter drift reports exceed acceptable levels
- `D05` pgvector embeddings power feed generation and are a hard database requirement
  - because: Upstream deploys pgvector/pgvector:pg16 with HNSW indexing as a hard prerequisite for migrations
  - rejected: Application-side vector store - extra moving part the Kamal deploy does not provide
  - accepted_loss: PostgreSQL must run the pgvector extension on every environment
  - revisit_when: Embedding workloads justify a dedicated vector database

## Data model
- **Article**: id: bigint, user_id: bigint, organization_id: bigint, title: string, body_markdown: text, processed_html: text, published: bool, published_at: datetime, type_of: string, automod_label: string, marked_as_spam_at: datetime, canonical_url: string, tag_list: list, score: int, featured: bool, archived: bool, discussion_lock: bool, nth_published_by_author: int, comments_count: int, reactions_count: int, page_views_count: int, video_source_url: string, subforem_id: bigint
  - user_id -> User (many-to-one)
  - commentable_id -> Comment (one-to-many)
  - reactable_id -> Reaction (one-to-many)
  - notifiable_id -> Notification (one-to-many)
  - article_id -> CoAuthorInvitation (one-to-many)
- **CoAuthorInvitation**: id: bigint, article_id: bigint, user_id: bigint, status: string
  - article_id -> Article (many-to-one)
  - user_id -> User (many-to-one)
- **Comment**: id: bigint, user_id: bigint, commentable_type: string, commentable_id: bigint, parent_id: bigint, ancestry: string, body_markdown: text, processed_html: text, deleted: bool, hidden_by_commentable_user: bool, score: int, markdown_character_count: int, favorited_by_user_id: bigint, receive_notifications: bool, positive_reactions_count: int, public_reactions_count: int, reactions_count: int
  - user_id -> User (many-to-one)
  - parent_id -> Comment (many-to-one)
  - commentable_id -> Article (many-to-one)
  - reactable_id -> Reaction (one-to-many)
  - notifiable_id -> Notification (one-to-many)
- **Listing**: id: bigint, user_id: bigint, organization_id: bigint, classified_listing_category_id: bigint, title: string, body_markdown: text, processed_html: text, location: string, published: bool, slug: string, expires_at: datetime, bumped_at: datetime, originally_published_at: datetime, cached_tag_list: list
  - user_id -> User (many-to-one)
  - classified_listing_category_id -> ClassifiedListingCategory (many-to-one)
- **ClassifiedListingCategory**: id: bigint, name: string, slug: string
  - classified_listing_category_id -> Listing (one-to-many)
- **Role**: id: bigint, name: string, resource_type: string, resource_id: bigint
  - role_id -> UserRole (one-to-many)
- **UserRole**: id: bigint, user_id: bigint, role_id: bigint
  - user_id -> User (many-to-one)
  - role_id -> Role (many-to-one)
- **AuditLog**: id: bigint, category: string, user_id: bigint, data: json
  - user_id -> User (many-to-one)
- **FlagAppeal**: id: bigint, user_id: bigint, appealable_type: string, appealable_id: bigint, status: string, ai_recommendation: string, resolved_by_id: bigint
  - user_id -> User (many-to-one)
- **ModeratorAction**: id: bigint, action_name: string, role: string, target_user_id: bigint, status: string
  - target_user_id -> User (many-to-one)
- **Notification**: id: bigint, user_id: bigint, organization_id: bigint, notifiable_type: string, notifiable_id: bigint, action: string, read: bool, subforem_id: bigint, created_at: datetime
  - user_id -> User (many-to-one)
- **NotificationSubscription**: id: bigint, user_id: bigint, notifiable_type: string, notifiable_id: bigint
  - user_id -> User (many-to-one)
- **Reaction**: id: bigint, user_id: bigint, reactable_type: string, reactable_id: bigint, category: string, status: string, points: int, created_at: datetime
  - user_id -> User (many-to-one)
  - category -> ReactionCategory (many-to-one)
- **ReactionCategory**: slug: string, name: string, position: int, icon: string, score: int, privileged: bool, published: bool
  - category -> Reaction (one-to-many)
- **User**: id: bigint, username: string, email: string, name: string, score: int, type_of: string, confirmed_at: datetime, registered_at: datetime, current_subscriber_status: string, cached_role_names: list
  - user_id -> Profile (one-to-one)
  - user_id -> UsersNotificationSetting (one-to-one)
  - user_id -> Article (one-to-many)
  - user_id -> Comment (one-to-many)
  - user_id -> Listing (one-to-many)
  - user_id -> Reaction (one-to-many)
  - user_id -> Notification (one-to-many)
  - follower_id -> Follow (one-to-many)
  - blocker_id -> UserBlock (one-to-many)
  - user_id -> UserRole (one-to-many)
  - user_id -> AuditLog (one-to-many)
- **Profile**: user_id: bigint, summary: text, website_url: string, location: string
  - user_id -> User (many-to-one)
- **UsersNotificationSetting**: user_id: bigint, email_newsletter: bool, email_digest_periodic: bool, email_comment_notifications: bool, email_mention_notifications: bool, email_badge_notifications: bool, email_follower_notifications: bool, email_unread_notifications: bool, reaction_notifications: bool
  - user_id -> User (many-to-one)
- **Follow**: id: bigint, follower_type: string, follower_id: bigint, followable_type: string, followable_id: bigint
  - follower_id -> User (many-to-one)
- **UserBlock**: id: bigint, blocker_id: bigint, blocked_id: bigint
  - blocker_id -> User (many-to-one)

## Contracts
- Contract `algolia_search_indexing` [job] articles -> Algolia (ART-R05, ART-R02)
  - idempotency: Index records are keyed by article id; reindexing the same article overwrites the record
  - on_failure: Sidekiq retries failed index jobs; spam-marked articles are excluded from indexing per ART-R05
- Contract `email_notification_delivery` [job] notifications -> SMTP mail server (NTF-R03, NTF-R04, NTF-R05, NTF-R06)
  - idempotency: Each notification row is created once per event; delayed jobs carry the notification id
  - on_failure: Sidekiq retries mail jobs; users control per-channel opt-outs via UsersNotificationSetting
- Contract `moderation_audit_trail` [job] moderation -> users (MOD-R01, MOD-R02, MOD-R13)
  - idempotency: Audit entries are append-only rows keyed by category and actor
  - on_failure: Audit write failures surface in logs; moderation action is not rolled back

---
Gate status: OK
