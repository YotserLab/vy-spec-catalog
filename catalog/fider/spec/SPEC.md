# Spec (generated; do not edit)

**Multi-tenant product feedback platform where each site collects posts, gathers votes and comments, and staff respond with statuses like planned or declined.**  (size M)

**Users:** anonymous: Visitor browsing a public site without an account; visitor: Authenticated user with the default role who posts, votes and comments; collaborator: Staff member who can moderate content, change post status and manage tags; administrator: Staff member with full control including members, settings, webhooks and deletion

**Scope:** posts with votes, comments, reactions, subscriptions and staff responses; post status lifecycle including planned, started, completed, declined and duplicate; tenant sites resolved by subdomain or custom domain with privacy and moderation settings; member roles visitor, collaborator and administrator with email-code and OAuth sign-in; tags, webhooks, notification preferences, moderation queue and data export

**Out of scope:** billing provider internals beyond plan gating of pro features; frontend rendering and localization details; OAuth provider implementations themselves; single-host mode specifics beyond disabled tenant management routes

## posts (PST) - Feedback posts with per-tenant numbering, staff responses, duplicate merging, full-text search and moderation approval.
- **Post**: id, number, title, slug, description, created_at, user_id, status, response, response_date, response_user_id, original_id, is_approved, language, tenant_id
- **PostResponse**: text, responded_at, user_id, original_post_id
- States Post: open -> started | planned | completed | declined | duplicate | deleted ; any non-deleted -> deleted (admin only)
- `PST-R01` Post title is required after whitespace normalization, must be 10 to 100 characters and its slug must be unique within the tenant; duplicate titles are rejected.
- `PST-R02` Creating a post requires an authenticated user; status starts as open and the number is assigned sequentially per tenant.
- `PST-R03` Post authors can edit title and description only within 1 hour of creation; collaborators and administrators can edit at any time.
- `PST-R04` Only collaborators and administrators can change post status to open, started, planned, completed or declined; each change stores response text, responder and timestamp.
- `PST-R05` Marking a post as duplicate requires an existing original post different from itself; all votes on the duplicate are transferred to the original.
- `PST-R06` A post referenced as the original of a duplicate cannot be deleted; deletion sets status to deleted and removes the post's notifications.
- `PST-R07` Votes are only counted on posts whose status allows voting; completed, declined and duplicate posts silently ignore vote add and remove.
- `PST-R08` Vote and comment counts aggregate approved, non-deleted comments and all votes respectively, with separate 30-day recent counters used for trending.
- `PST-R09` Post search uses full-text matching with prefix terms, filters by status set, tags and my-votes flag, defaults to open/started/planned statuses and defaults limit to 30.
- `PST-R10` The trending view ranks posts by a weighted score of recent votes and comments decayed by post age; other views sort by id, votes, comments or response date.
- `PST-R11` When tenant moderation is enabled, posts by untrusted visitors are created unapproved and hidden from everyone except their author and staff.
- `PST-R12` Post language is auto-detected from title and description to select the full-text search configuration, falling back to simple when detection fails.
- `PST-R13` A post accepts up to 3 image attachments of at most 5 MB each; attachments can be added or removed on update within the same limits.
- `PST-R14` When tag creation at post time is enabled, visitors may only attach public tags; collaborators may attach any tag.
- `PST-R15` Posts with status deleted never appear in listings, search results, feeds or single-post views.

**Stories:**
- `PST-UC01` [P1] Visitor submits a feature request (PST-R01, PST-R02, PST-R11)
  - Given an authenticated visitor on a moderated site, when submitting a post titled with enough descriptive text, then it is created with status open and is_approved false
  - Given a title shorter than 10 characters after normalization, when submitting, then validation fails on title
  - Given a title whose slug already exists, when submitting, then validation fails as duplicate
- `PST-UC02` [P1] Staff responds to a post marking it planned (PST-R04)
  - Given a collaborator, when setting status planned with response text, then status, response, responder and timestamp are stored
  - Given a visitor, when calling the status endpoint, then it is forbidden
- `PST-UC03` [P1] Staff marks a post as duplicate of another (PST-R05, PST-R06)
  - Given post A with 5 votes and original post B, when A is marked duplicate of B, then A shows status duplicate linked to B and B gains the 5 votes
  - Given post B is referenced as original, when admin tries to delete B, then it is rejected
- `PST-UC04` [P2] Author edits own post within the hour (PST-R03)
  - Given a post created 30 minutes ago by the author, when edited, then title and description update
  - Given a post created 2 hours ago by a non-staff author, when edited, then it is forbidden
- `PST-UC05` [P2] Visitor searches posts by keyword and status (PST-R09, PST-R10)
  - Given the query dark mode, when searching, then only approved posts matching the full-text terms are returned ranked by relevance
  - Given no status filter, when listing, then only open, started and planned posts appear sorted by trending score
- `PST-UC06` [P3] Admin deletes an unwanted post (PST-R06, PST-R15)
  - Given an administrator, when deleting a post not referenced as original, then its status becomes deleted and it disappears from all listings

## interactions (INT) - Votes, threaded comments, emoji reactions and post subscriptions that notify participants of activity.
- **Vote**: id, post_id, user_id, created_at, tenant_id
- **Comment**: id, post_id, parent_id, content, user_id, created_at, edited_at, edited_by_id, deleted_at, deleted_by_id, is_approved, tenant_id
- **Reaction**: comment_id, user_id, emoji
- **Subscription**: post_id, user_id, tenant_id
- States Comment: visible -> edited (edited_at set) -> deleted (soft, deleted_at set)
- `INT-R01` A user has at most one vote per post; adding an existing vote is a no-op and removing a missing vote is a no-op.
- `INT-R02` Vote add and remove are silently ignored when the post status does not allow voting.
- `INT-R03` Toggle vote flips the current state, adding the vote when absent and removing it when present.
- `INT-R04` Comment content is required and limited to 4000 characters; a comment accepts up to 2 image attachments of at most 5 MB each.
- `INT-R05` A reply parent must be an approved, top-level comment on the same post; replies to replies or unapproved comments are rejected.
- `INT-R06` Comment authors can edit their own comment at any time and collaborators can edit any comment; edits set edited_at and edited_by.
- `INT-R07` Comment authors and collaborators can delete comments; deletion is soft and sets deleted_at and deleted_by, hiding it from listings.
- `INT-R08` When tenant moderation is enabled, comments by untrusted visitors are created unapproved and visible only to their author and staff.
- `INT-R09` Reactions are limited to a fixed allowlist of 8 emojis; toggling adds the reaction when absent and removes it when present, with per-emoji counts.
- `INT-R10` The post author is automatically subscribed to their own post at creation without receiving the subscription notification.
- `INT-R11` Users can subscribe and unsubscribe from a post; subscribers receive notifications for new comments, mentions and status changes according to their preferences.
- `INT-R12` @-mentions in comments generate mention notifications to the mentioned users.

**Stories:**
- `INT-UC01` [P1] Visitor votes on a post (INT-R01, INT-R02, INT-R03)
  - Given an open post the visitor has not voted on, when toggling vote, then a vote row is created and hasVoted becomes true
  - Given the visitor already voted, when toggling vote again, then the vote is removed
  - Given a completed post, when adding a vote, then nothing changes
- `INT-UC02` [P1] Visitor comments on a post (INT-R04, INT-R05, INT-R08)
  - Given an approved top-level comment on the post, when replying with valid content, then the reply is created with parent_id set
  - Given a reply target that is itself a reply, when commenting, then validation fails on parentId
  - Given an untrusted visitor on a moderated site, when commenting, then the comment is created unapproved
- `INT-UC03` [P2] Author edits own comment (INT-R06)
  - Given a comment authored by the user, when editing content, then edited_at and edited_by are recorded
  - Given a comment authored by someone else and the user is a visitor, when editing, then it is forbidden
- `INT-UC04` [P2] Visitor reacts to a comment (INT-R09)
  - Given an allowed emoji, when toggling reaction, then the reaction is added with count incremented
  - Given an emoji outside the allowlist, when reacting, then validation fails
- `INT-UC05` [P3] Visitor subscribes to post updates (INT-R10, INT-R11)
  - Given a newly created post, when listing subscriptions, then the author is subscribed
  - Given a subscribed user, when unsubscribing, then future comment notifications stop

## members (MEM) - Tenant members with visitor/collaborator/administrator roles, email-code and OAuth sign-in, invitations, trust and blocking.
- **User**: id, name, email, role, status, is_trusted, avatar_type, avatar_bkey, api_key, api_key_date, security_stamp, tenant_id
- **UserProvider**: user_id, provider, provider_uid, tenant_id
- **EmailVerification**: id, email, name, key, code, kind, user_id, attempts, created_at, expires_at, verified_at, tenant_id
- **Invitation**: id, email, tenant_id, invited_by_id
- States User: active -> blocked (staff) -> active ; active -> deleted (self, personal data erased)
- `MEM-R01` Every authenticated account has exactly one role per tenant; visitor is the default and collaborator and administrator are staff levels.
- `MEM-R02` Sign-in by email sends a 6-digit code plus a link key valid for 15 minutes; each verification allows at most 5 attempts counted atomically.
- `MEM-R03` On the 5th failed attempt the verification code is invalidated and the user must request a new one.
- `MEM-R04` At most 10 sign-in codes may be sent to the same email per hour; requesting a new code invalidates all previous active codes of that kind.
- `MEM-R05` The plain sign-in endpoint only sends codes to existing users; new accounts require the named sign-up flow or an invitation.
- `MEM-R06` Email account creation requires tenant email auth allowed plus sign-ups not disabled and the site not private; invitations bypass these restrictions.
- `MEM-R07` OAuth sign-in links accounts by provider and UID; accounts from trusted provider configs may be created even when sign-ups are disabled.
- `MEM-R08` Staff (collaborator and administrator) can send invitations by email; verifying an invitation creates or signs in the invited account.
- `MEM-R09` Administrators can change member roles, block and unblock users, and mark users as trusted; blocking sets status blocked and rotates the security stamp to invalidate sessions.
- `MEM-R10` Trusted users and staff never require moderation; only visitors who are not trusted produce unapproved content on moderated sites.
- `MEM-R11` Users can delete their own account, which erases name, email and API key, resets role to visitor and removes votes, subscriptions, notifications, providers and settings.
- `MEM-R12` Users can regenerate their personal API key used to authenticate public API calls; changing email requires a verification flow.
- `MEM-R13` User settings store per-user notification channel preferences as a bitmask of web and email per event, with role-based defaults applied when unset.
- `MEM-R14` User avatars are letter, gravatar or custom uploaded image; the default for new accounts is gravatar.

**Stories:**
- `MEM-UC01` [P1] Visitor signs in with email code (MEM-R02, MEM-R03, MEM-R04)
  - Given an existing user email, when requesting sign-in, then a 6-digit code and link are emailed valid for 15 minutes
  - Given a wrong code submitted 5 times, when verifying, then the code is invalidated and further attempts fail
  - Given 10 codes already sent in the last hour, when requesting another, then it is rejected
- `MEM-UC02` [P1] New user creates account via named sign-up on open site (MEM-R05, MEM-R06)
  - Given a public site with email auth and sign-ups enabled, when a new email verifies with a name, then a visitor account is created
  - Given a private site, when verifying sign-up, then account creation is forbidden
- `MEM-UC03` [P1] Administrator invites a collaborator (MEM-R08, MEM-R09)
  - Given a collaborator, when sending invitations by email, then invite emails are queued
  - Given an administrator, when changing a member role to collaborator, then the role and security stamp update
- `MEM-UC04` [P2] Administrator blocks a spammer (MEM-R09, MEM-R10)
  - Given an administrator, when blocking a user, then status becomes blocked and existing sessions are invalidated
  - Given a trusted user, when moderation is enabled, then their posts are auto-approved
- `MEM-UC05` [P2] User deletes own account (MEM-R11)
  - Given an authenticated user, when deleting the account, then personal data is erased, role resets to visitor and the session cookie is removed
- `MEM-UC06` [P3] User customizes notification channels (MEM-R13)
  - Given a user disabling email for status changes, when saving settings, then the bitmask stores web-only for that event

## tenancy (TEN) - Tenant sites resolved by subdomain or custom domain, with lifecycle statuses, privacy flags, pro plan gating and scheduled deletion.
- **Tenant**: id, name, subdomain, cname, status, is_private, is_feed_enabled, is_moderation_enabled, is_signup_disabled, prevent_indexing, is_email_auth_allowed, is_pro, locale, scheduled_deletion_at, deletion_cancel_key, tenant_id
- **TenantBilling**: tenant_id, stripe_subscription_id, paddle_subscription_id
- States Tenant: pending -> active ; active -> locked | disabled ; active -> scheduled_deletion (1h grace) -> deleted
- `TEN-R01` A tenant is resolved from the request domain by matching subdomain or CNAME, preferring CNAME matches.
- `TEN-R02` Subdomain must be unique across tenants; availability is checked before signup completes.
- `TEN-R03` Tenant status gates access: pending tenants are blocked from all routes until activated, locked tenants block member write APIs, disabled tenants block everything.
- `TEN-R04` Private tenants require authentication for all content; feed can be disabled and search-engine indexing prevented independently.
- `TEN-R05` Moderation, feed, sign-up disable and email-auth flags are tenant-level booleans controlling content visibility and account creation.
- `TEN-R06` Account creation by email additionally requires email auth allowed and sign-ups permitted unless the verification kind is an invitation.
- `TEN-R07` Account creation by OAuth is always allowed for trusted provider configs and otherwise follows the same sign-up rules as email.
- `TEN-R08` Pro features such as the moderation queue require the tenant pro flag or an active billing subscription; billing integrates Stripe checkout and customer portal.
- `TEN-R09` Tenant settings cover name, invitation text, welcome message and header, description template, CNAME, logo, locale, custom CSS and allowed link schemes.
- `TEN-R10` Only the account owner can request deletion of the whole site; deletion is scheduled 1 hour ahead and cancellable by owner or via the emailed cancel key.
- `TEN-R11` After the grace period a background job permanently deletes the tenant and all its data; administrative deletions have no cancel key.
- `TEN-R12` Tenant data can be exported as posts CSV, a backup ZIP and tags JSON, and tags can be re-imported from JSON by an administrator.
- `TEN-R13` In single-host mode tenant creation, tenant deletion routes and billing endpoints are not registered.

**Stories:**
- `TEN-UC01` [P1] Visitor opens a feedback site by subdomain (TEN-R01, TEN-R02, TEN-R03)
  - Given a request to acme.fider.io, when the tenant acme exists, then its content is served
  - Given a tenant with status pending, when any route is requested, then access is blocked until activation
- `TEN-UC02` [P1] Administrator makes the site private (TEN-R04, TEN-R05)
  - Given an administrator, when enabling private mode, then anonymous visitors must sign in to see any content
  - Given feed disabled, when requesting the atom feed, then it is not served
- `TEN-UC03` [P1] Owner requests site deletion then cancels (TEN-R10, TEN-R11)
  - Given the owner, when requesting deletion, then scheduled_deletion_at is set 1 hour ahead and a cancel key is generated
  - Given the cancel link or owner cancel before the deadline, when invoked, then the tenant stays active
  - Given the deadline passes, when the job runs, then the tenant and its data are permanently removed
- `TEN-UC04` [P2] Administrator exports site data (TEN-R12)
  - Given an administrator, when exporting posts CSV, then all non-deleted posts are downloadable
  - Given an administrator, when importing tags JSON, then tags are recreated
- `TEN-UC05` [P3] Tenant upgrades to pro for moderation (TEN-R08)
  - Given a free tenant, when calling moderation endpoints, then access is denied
  - Given an active Stripe subscription, when calling moderation endpoints, then they are available

## administration (ADM) - Staff administration of tags, webhooks, the moderation queue, OAuth provider configuration and tenant settings.
- **Tag**: id, name, slug, color, is_public, tenant_id
- **PostTag**: post_id, tag_id, tenant_id
- **Webhook**: id, name, type, status, url, content, http_method, http_headers, tenant_id
- **ModerationItem**: type, id, post_id, post_number, title, content, created_at, user_id
- States Webhook: enabled -> disabled -> enabled ; enabled -> failed (delivery error) -> enabled (manual re-enable)
- `ADM-R01` Tags are managed only by administrators; name is required up to 30 characters, color must be a 6-digit hex value and slug is derived from the name and must be unique.
- `ADM-R02` Non-public tags are hidden from visitors in tag listings and post tag filters; collaborators and administrators see all tags.
- `ADM-R03` Collaborators and administrators can assign and unassign tags on posts; assignment is idempotent and unassignment removes the link.
- `ADM-R04` Deleting a tag removes all post-tag links before deleting the tag itself.
- `ADM-R05` Webhooks are managed only by administrators with types new_post, new_comment, change_status and delete_post and statuses enabled, disabled or failed.
- `ADM-R06` An enabled webhook requires a compilable URL template and content template; templates render with event props and are limited to 1000 and 100000 characters respectively.
- `ADM-R07` Webhook URLs targeting private or internal networks are rejected at validation and again blocked at dial time to prevent SSRF.
- `ADM-R08` Webhook delivery failures mark the webhook as failed so it stops being triggered until re-enabled.
- `ADM-R09` The moderation queue lists unapproved posts and comments from non-deleted posts; staff can approve or decline each item.
- `ADM-R10` Administrators can approve-and-verify or decline-and-block moderation items, which also verifies or blocks the author.
- `ADM-R11` Bulk moderation declines selected posts to deleted status and deletes selected comments in one operation.
- `ADM-R12` OAuth provider configuration per tenant includes client id, secret, redirect and trusted flag; system providers can be enabled or disabled by administrators.
- `ADM-R13` Tenant settings updates cover general, advanced (custom CSS and allowed schemes), privacy and email-auth flags, each restricted to administrators.

**Stories:**
- `ADM-UC01` [P1] Administrator creates a tag (ADM-R01, ADM-R02)
  - Given an administrator, when creating a tag named Beta with color FF8800 and isPublic false, then the tag exists with slug beta hidden from visitors
  - Given a color that is not 6 hex digits, when saving, then validation fails on color
  - Given a visitor, when calling tag management endpoints, then it is forbidden
- `ADM-UC02` [P1] Staff assigns a tag to a post (ADM-R03, ADM-R04)
  - Given a collaborator, when assigning tag beta to post 12 twice, then the post has the tag once
  - Given an administrator deleting the tag, when completed, then it is removed from all posts
- `ADM-UC03` [P1] Administrator configures a webhook for new posts (ADM-R05, ADM-R06, ADM-R07)
  - Given an administrator, when creating an enabled webhook of type new_post with a valid URL template, then it is stored and triggered on new posts
  - Given a URL template pointing to an internal address, when enabling, then validation fails
  - Given a failing endpoint, when delivery errors, then the webhook status becomes failed
- `ADM-UC04` [P2] Staff reviews the moderation queue (ADM-R09, ADM-R10)
  - Given unapproved posts and comments, when staff opens moderation, then both appear ordered by creation date
  - Given an administrator, when declining-and-blocking a post, then the post is declined and its author is blocked
- `ADM-UC05` [P3] Administrator bulk-declines spam (ADM-R11)
  - Given selected posts and comments, when bulk declining, then posts get status deleted and comments are deleted

## Non-functional
- `NF01` Post numbers are sequential per tenant, assigned as max plus one at creation time.
- `NF02` Post titles are normalized by collapsing whitespace before length and uniqueness checks.
- `NF03` Post search uses PostgreSQL full-text search with per-language tsvector config auto-detected from title and description, falling back to the simple config.
- `NF04` Sign-in verification codes expire after 15 minutes and allow at most 5 attempts; at most 10 codes per email per hour.
- `NF05` Image uploads are limited to 5 MB per file; posts accept up to 3 attachments and comments up to 2.
- `NF06` A scheduled site deletion has a 1 hour grace period cancellable via an emailed key or by the owner.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit b1f43c9 on main; coverage is partial (posts, interactions, members, tenancy, administration).
- `A02` Visitor is the default role for every authenticated account; there is no separate 'member' role.
- `A03` Pro-gated features (moderation queue, certain moderation actions) apply to self-hosted and paid hosted tenants via the pro flag or billing subscription.

## Constraints
- **team**: na: upstream open-source community project; no fixed delivery team
- **deadline**: na: continuous upstream development on main
- **budget_monthly**: na: self-hosted deployment; only optional SaaS billing infrastructure
- **infra_allowed**: ['single Go binary', 'PostgreSQL', 'SMTP email server', 'S3-compatible object storage', 'Stripe/Paddle billing']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **backend**: Go monolith: custom web package + CQRS bus dispatching commands/queries to SQL store services
- **frontend**: React + TypeScript SPA with SCSS, server-side rendered pages
- **database**: PostgreSQL via raw SQL (dbx), numbered SQL migrations, full-text tsvector search
- **storage**: Pluggable blob storage backends: filesystem, SQL or S3 for images and backups
- **jobs**: In-process background jobs for tenant deletion grace period and webhook delivery
- **auth**: Email verification codes, per-tenant OAuth providers, session cookies
- **integrations**: Outbound webhooks, Stripe/Paddle billing, SMTP email, Gravatar avatars
- `D01` Single Go binary serving API and SSR frontend behind PostgreSQL
  - because: Self-hosted multi-tenant deployment stays one process plus one database; matches constraints.infra_allowed and keeps operations minimal
  - rejected: Separate frontend/backend deployables and heavier orchestration stacks
  - accepted_loss: UI and API ship together; tiers cannot scale independently
  - revisit_when: constraints or NF require horizontal scaling of the web tier
- `D02` Raw SQL data access through a bus dispatcher instead of an ORM
  - because: Tenant-scoped queries and per-tenant sequential post numbering are explicit SQL; avoids ORM leakage across tenants (NF01)
  - rejected: GORM-style ORM with implicit global scopes
  - accepted_loss: Hand-written SQL must be kept in sync with migrations
  - revisit_when: Query complexity outgrows hand SQL maintenance
- `D03` Per-tenant resolution by subdomain/CNAME with tenant_id on every row
  - because: Multi-tenancy is core; scoping every table by tenant keeps isolation simple inside one database
  - rejected: Schema-per-tenant or database-per-tenant
  - accepted_loss: Every query must carry the tenant filter; cross-tenant analytics are harder
  - revisit_when: Tenant count or isolation requirements outgrow shared-schema filtering
- `D04` Webhook delivery with URL/content templates and SSRF guards; failures mark the webhook failed
  - because: Tenants need event push without polling; template validation plus SSRF checks keep it safe (ADM-R05 to ADM-R08)
  - rejected: Fixed-schema event payloads only
  - accepted_loss: Template errors surface only at delivery time
  - revisit_when: Delivery reliability or observability requirements increase

## Data model
- **Tag**: id: int, name: text, slug: text, color: text, is_public: bool, tenant_id: int
  - tenant_id -> Tenant (many-to-one)
- **PostTag**: post_id: int, tag_id: int, tenant_id: int
  - post_id -> Post (many-to-one)
  - tag_id -> Tag (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **Webhook**: id: int, name: text, type: text, status: text, url: text, content: text, http_method: text, http_headers: text, tenant_id: int
  - tenant_id -> Tenant (many-to-one)
- **ModerationItem**: type: text, id: int, post_id: int, post_number: int, title: text, content: text, created_at: timestamp, user_id: int
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
- **Vote**: id: int, post_id: int, user_id: int, created_at: timestamp, tenant_id: int
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **Comment**: id: int, post_id: int, parent_id: int, content: text, user_id: int, created_at: timestamp, edited_at: timestamp, edited_by_id: int, deleted_at: timestamp, deleted_by_id: int, is_approved: bool, tenant_id: int
  - post_id -> Post (many-to-one)
  - parent_id -> Comment (many-to-one)
  - user_id -> User (many-to-one)
  - tenant_id -> Tenant (many-to-one)
  - edited_by_id -> User (many-to-one)
  - deleted_by_id -> User (many-to-one)
- **Reaction**: comment_id: int, user_id: int, emoji: text
  - comment_id -> Comment (many-to-one)
  - user_id -> User (many-to-one)
- **Subscription**: post_id: int, user_id: int, tenant_id: int
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **User**: id: int, name: text, email: text, role: text, status: text, is_trusted: bool, avatar_type: text, avatar_bkey: text, api_key: text, api_key_date: timestamp, security_stamp: text, tenant_id: int
  - tenant_id -> Tenant (many-to-one)
- **UserProvider**: user_id: int, provider: text, provider_uid: int, tenant_id: int
  - user_id -> User (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **EmailVerification**: id: int, email: text, name: text, key: text, code: text, kind: text, user_id: int, attempts: int, created_at: timestamp, expires_at: timestamp, verified_at: timestamp, tenant_id: int
  - user_id -> User (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **Invitation**: id: int, email: text, tenant_id: int, invited_by_id: int
  - tenant_id -> Tenant (many-to-one)
  - invited_by_id -> User (many-to-one)
- **Post**: id: int, number: int, title: text, slug: text, description: text, created_at: timestamp, user_id: int, status: text, response: text, response_date: timestamp, response_user_id: int, original_id: int, is_approved: bool, language: text, tenant_id: int
  - user_id -> User (many-to-one)
  - response_user_id -> User (many-to-one)
  - original_id -> Post (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **PostResponse**: text: text, responded_at: timestamp, user_id: int, original_post_id: int
  - user_id -> User (many-to-one)
  - original_post_id -> Post (many-to-one)
- **Tenant**: id: int, name: text, subdomain: text, cname: text, status: text, is_private: bool, is_feed_enabled: decimal, is_moderation_enabled: decimal, is_signup_disabled: bool, prevent_indexing: bool, is_email_auth_allowed: bool, is_pro: bool, locale: text, scheduled_deletion_at: timestamp, deletion_cancel_key: text, tenant_id: int
- **TenantBilling**: tenant_id: int, stripe_subscription_id: int, paddle_subscription_id: int
  - tenant_id -> Tenant (many-to-one)

## Contracts
- Contract `rest_api` [http] Web client -> posts -> interactions -> members -> tenancy -> administration (P, S, T, -, R, 0, 2, ,,  , M, E, M, -, R, 0, 2, ,,  , I, N, T, -, R, 0, 1, ,,  , T, E, N, -, R, 0, 1)
  - idempotency: Reads are safe; vote add/remove are no-ops when repeated (INT-R01); sign-in codes are single-use with attempt limits
- Contract `webhook_delivery` [event] administration -> Webhook endpoints (A, D, M, -, R, 0, 5, ,,  , A, D, M, -, R, 0, 6, ,,  , A, D, M, -, R, 0, 7, ,,  , A, D, M, -, R, 0, 8)
  - idempotency: Each event renders templates and POSTs once per enabled webhook; delivery failures mark the webhook failed (ADM-R08)
  - on_failure: Webhook is marked failed and stops being triggered until re-enabled (ADM-R08)
- Contract `oauth_signin` [http] OAuth providers -> members (M, E, M, -, R, 0, 7)
  - idempotency: Callback links accounts by provider and UID; repeat sign-in resolves the same account
- Contract `email_delivery` [job] members -> SMTP server (M, E, M, -, R, 0, 2, ,,  , M, E, M, -, R, 0, 3, ,,  , M, E, M, -, R, 0, 4)
  - idempotency: Codes expire in 15 minutes with at most 5 attempts; requesting a new code invalidates previous ones
  - on_failure: na: SMTP failures surface as sign-in errors; codes stay valid until expiry
- Contract `billing` [http] ['Stripe', 'Paddle'] -> tenancy (T, E, N, -, R, 0, 8)
  - idempotency: Subscription id stored per tenant; checkout and portal redirects are repeatable

---
Gate status: OK
