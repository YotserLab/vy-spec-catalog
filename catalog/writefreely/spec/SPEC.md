# Spec (generated; do not edit)

**Minimalist federated blogging platform where each user gets one or more blogs, publishes Markdown posts and reaches readers on the web and the fediverse.**  (size S)

**Users:** admin: The first registered user (ID 1) and only administrator, who silences, deletes and resets users and runs bulk moderation; user: Registered author who owns blogs and publishes, edits, pins and deletes posts; visitor: Unauthenticated reader who can view public blogs, unlock protected blogs with a password and write anonymous posts; remote_user: ActivityPub actor from another instance who follows blogs and receives posts in their inbox

**Scope:** blog (collection) creation with alias, visibility modes (unlisted, public, private, protected), formats and per-user limits; post lifecycle: anonymous drafts with modify tokens, claiming, publishing, scheduling, pinning, editing and deletion; protected blogs gated by a password session and private blogs restricted to the owner; local accounts: invite-gated registration, password and one-time-token login, throttling and access tokens; single-admin moderation: silence toggle, confirmed user deletion, password reset and a bulk moderation CLI; ActivityPub blog followers: follow acceptance, remote likes and create/update/delete delivery to inboxes

**Out of scope:** web templates, theming and rendering details beyond stored post content; OAuth provider configuration specifics (generic, gitea, gitlab, slack, writeas); email subscription and notification pipeline internals; import and export formats (txt, zip, json) and the pad/draft editor API surface; SMTP, database engine and other deployment configuration; ActivityPub wire protocol details, HTTP signatures and object JSON schemas

## publishing (PUB) - Blogs (collections) and posts — alias and visibility rules, anonymous drafts with modify tokens, claiming, scheduling, pinning, protected blogs and deletion.
- **Collection**: id, alias, title, description, style_sheet, script, format, privacy, owner_id, view_count
- **Post**: id, slug, modify_token, text_appearance, language, rtl, privacy, owner_id, collection_id, pinned_position, created, updated, view_count, title, content
- **CollectionPassword**: collection_id, password_hash
- States Post: anonymous -> owned ; owned -> published | deleted ; published -> deleted
- States Collection: unlisted -> public | private | protected
- `PUB-R01` A blog alias is unique across all collections and limited to 100 characters; creating a blog whose alias equals an existing post ID or an existing alias is rejected with conflict.
- `PUB-R02` Blog visibility is a bitmask where unlisted is 0, public is 1, private is 2 and protected is 4, defaulting to the configured default_visibility or unlisted when unset.
- `PUB-R03` A blog format must be blog, novel or notebook; an invalid format value submitted on update is silently ignored.
- `PUB-R04` Each user can own at most max_blogs blogs (default 1); a configured value of zero or less means unlimited blogs.
- `PUB-R05` A post receives a randomly generated friendly ID and a slug of at most 100 characters that must be unique within its collection, derived from explicit slug, then title, then content, falling back to a generated friendly ID.
- `PUB-R06` On a duplicate-slug insert the write is retried exactly once with a generated unique slug instead of failing.
- `PUB-R07` Creating a post requires a title or content; a request with neither is rejected as having no publishable content.
- `PUB-R08` The post text appearance must be one of the known fonts (norm, sans, serif, wrap, mono, code); any other value is stored as norm.
- `PUB-R09` An explicit created timestamp is parsed in UTC format 2006-01-02T15:04:05Z; an unparseable value is silently replaced with the current time, and a future date schedules the post so it stays out of listings and unfederated until it arrives.
- `PUB-R10` A post created without an owner receives a 32-character modify token that authorizes edits and deletion only while the post still has no owner.
- `PUB-R11` Anonymous posts are claimed into an account by submitting id and token pairs; once a post has an owner only that owner may update or delete it and token-based access is refused.
- `PUB-R12` Pinning assigns a numeric pinned_position to a post inside a collection; standard post listings exclude pinned rows, which are fetched and rendered separately.
- `PUB-R13` Posts in a private blog return not found to everyone but the owner; posts in a protected blog redirect non-owners to a password gate until their session is authorized.
- `PUB-R14` Deleting a post is a hard delete with no recovery row; deleting a blog removes all of its posts inside a single transaction before dispatching any federated deletion.
- `PUB-R15` A silenced user cannot create, update or claim posts, and their blog pages and posts are hidden or shown as silenced to everyone but the owner.

**Stories:**
- `PUB-UC01` [P1] Author publishes a post to their blog (PUB-R05, PUB-R06, PUB-R07, PUB-R08, PUB-R09)
  - Given a blog owner, when they publish a post with a title or content, then the post gets a friendly ID and a slug unique in that collection and appears in the blog listing
  - Given neither title nor content, when a post is submitted, then it is rejected
  - Given a slug already used in that collection, when the post is inserted, then it is retried once with a generated unique slug
  - Given a created date in the future, when the post is published, then it stays out of listings and is not federated
- `PUB-UC02` [P1] Visitor writes an anonymous post and keeps the modify token (PUB-R10)
  - Given no account, when a visitor creates a post, then it is stored without an owner together with a modify token
  - Given the modify token of a still-ownerless post, when the visitor edits or deletes it, then the action succeeds
- `PUB-UC03` [P2] Registered user claims anonymous posts into an account (PUB-R11)
  - Given id and token pairs, when a logged-in user claims them, then the posts gain that owner and can be moved into a blog
  - Given a post that already has an owner, when its old token is used to delete it, then the request is refused
- `PUB-UC04` [P2] Reader opens a protected blog post (PUB-R13)
  - Given a protected blog, when a non-owner requests a post without prior authorization, then they are redirected to the blog password gate
  - Given the correct blog password, when it is submitted, then the session records the blog alias and the post is shown on retry
  - Given a private blog, when a non-owner requests a post, then the response is not found
- `PUB-UC05` [P2] Owner deletes a blog (PUB-R14)
  - Given a blog with posts, when the owner deletes it, then the blog and all of its posts are removed inside one transaction

## accounts (ACC) - User accounts, invites, authentication and tokens, the single implicit admin, silencing and bulk moderation, plus ActivityPub remote followers.
- **User**: id, username, password_hash, email, created, status
- **AccessToken**: token, user_id, one_time, sudo, expires, created
- **UserInvite**: id, owner_id, max_uses, created, expires, inactive
- **RemoteUser**: id, actor_id, inbox, shared_inbox, url, created
- **RemoteFollow**: collection_id, remote_user_id, created
- States User: registered -> active ; active -> silenced | deleted ; silenced -> active
- States UserInvite: active -> exhausted | expired | inactive
- `ACC-R01` A username must be at least min_username_len characters (default 3), contain only letters, digits and hyphens starting with a letter or digit, and must not collide with a reserved page name.
- `ACC-R02` Successful signup automatically creates a personal blog whose alias equals the new username.
- `ACC-R03` The instance has exactly one implicit admin, the user whose ID is 1; no flag or role can make another user an admin.
- `ACC-R04` User status is a bitmask where silenced equals 1; a silenced user cannot post, claim posts or create invites, and their public content is hidden from non-owners.
- `ACC-R05` Registration is possible without an invite only when open_registration is set; otherwise an unknown invite code is rejected with forbidden and an inactive invite with an expired error.
- `ACC-R06` An invite is a 6-character code drawn from an unambiguous alphabet, with optional max_uses and an expiry expressed in minutes; it stops working once expired or once recorded uses reach max_uses.
- `ACC-R07` Invite creation depends on the user_invites setting: empty allows nobody, admin allows only the admin, and any other value allows all users; silenced users can never create invites.
- `ACC-R08` Login accepts a username with a password or a one-time token passed as the with parameter; accounts that have no password or no email get dedicated errors, and when disable_password_auth is set password signup and login are blocked instance-wide.
- `ACC-R09` Password login attempts are throttled to one attempt per 3 seconds per username through an in-memory map, which is skipped in development mode.
- `ACC-R10` Access tokens are 16-byte binary values with one_time and sudo flags and an optional expiry; expired tokens are rejected, and an API login without a User-Agent header returns the most recent valid token instead of issuing a new one.
- `ACC-R11` User email addresses are stored encrypted at rest using the instance email key.
- `ACC-R12` Deleting a user through the admin panel requires typing the exact username as confirmation and clears the timeline cache; the admin can instead reset the password to a generated pronounceable password shown once in a flash message.
- `ACC-R13` The bulk moderation CLI can list, silence or delete users filtered by signup window, missing invite, missing OAuth or post count; admins are listed but never silenced or deleted, and the action requires interactive confirmation.
- `ACC-R14` Federation runs only when it is enabled and the instance is not private; an inbound Follow is automatically answered with Accept and stored as a remote follow linking the remote user to the collection.
- `ACC-R15` Remote users are keyed by actor ID with inbox and shared inbox endpoints and each blog holds a generated actor keypair; post create, update and delete activities go to the collection followers only when the post is in a collection and not scheduled in the future.

**Stories:**
- `ACC-UC01` [P1] Visitor registers on a closed instance with an invite (ACC-R01, ACC-R02, ACC-R05, ACC-R06)
  - Given closed registration and a valid active invite, when the visitor submits an allowed unique username and password, then the user and a blog with the same alias are created and the invite use is recorded
  - Given an unknown invite code, when registration is attempted on a closed instance, then it is rejected as closed
  - Given an expired or exhausted invite, when registration is attempted, then it is rejected as an expired invite link
- `ACC-UC02` [P1] User logs in with a password (ACC-R08, ACC-R09, ACC-R10)
  - Given valid credentials, when the user logs in, then a session or access token is issued
  - Given a second login attempt within 3 seconds for the same username, when it arrives, then it is throttled
  - Given an API login request without a User-Agent, when credentials are valid, then the most recent valid token is returned instead of a new one
- `ACC-UC03` [P2] Admin silences a spammer (ACC-R03, ACC-R04)
  - Given the admin user ID 1, when they toggle a user status, then the user becomes silenced and can no longer post or create invites
  - Given a silenced user, when a non-owner opens their blog or posts, then the content is hidden or shown as silenced
- `ACC-UC04` [P2] Remote actor follows a blog over ActivityPub (ACC-R14, ACC-R15)
  - Given federation enabled on a non-private instance, when a Follow reaches the collection inbox, then an Accept is sent and a remote follow is recorded
  - Given a recorded remote follower, when a post in that collection is published, then a Create activity is delivered to the follower inbox
  - Given a private instance, when federation events occur, then nothing is delivered

## Non-functional
- `NF01` User email addresses are stored encrypted at rest with an instance key, while user passwords and blog passwords are stored as bcrypt hashes.
- `NF02` Password login attempts are limited to one per 3 seconds per username using an in-memory map that is bypassed entirely in development mode.
- `NF03` Authorization to read a protected blog is stored in the visitor session cookie, so the blog password is checked once per session instead of per post.
- `NF04` Federation deliveries are POSTed synchronously to each remote follower inbox, and an instance marked private never federates.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes writefreely/writefreely at commit a03a275b294fe8250f6043566a9318a943bbeea8 on branch develop.
- `A02` The single user with ID 1 being the only admin is taken as intended design, not a bug.

## Constraints
- **team**: na: upstream is maintained by the WriteFreely community; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: single Go binary; only hosting plus an optional SMTP server and database apply
- **infra_allowed**: ['single Go binary serving HTTP(S) for the web UI and API', 'SQLite file by default; PostgreSQL or MySQL as configured alternatives', 'outbound HTTPS to remote ActivityPub inboxes and inbound federation requests', 'optional SMTP server for transactional email', 'filesystem storage for uploaded images and static assets']
- **infra_forbidden**: ['mandatory external message broker, cache or search service', 'Kubernetes or container orchestration as a requirement', 'centralized multi-instance control plane', 'built-in billing, subscriptions or advertising']

## Technical plan
- **language**: Go (single binary: web server, API, federation and CLI moderation)
- **orm**: GORM over SQLite (default), PostgreSQL or MySQL configured at startup
- **web**: server-rendered templates plus JSON API for the pad/draft editor
- **federation**: ActivityPub: each collection is an actor with a keypair; follows, likes and post activities go to follower inboxes
- **auth**: session cookies for browsers, one-time and sudo access tokens for API clients, invite-gated registration
- `D01` Single Go binary with a pluggable SQL dialect instead of per-engine code paths or a microservice split
  - because: ACC/PUB rules describe one schema and request flow; constraints.infra_allowed lists only the binary plus an optional database, and size S keeps the surface minimal
  - rejected: Separate federation worker service or per-dialect forks of business logic
  - accepted_loss: Federation deliveries run synchronously in the request path (NF04), so slow remote inboxes add latency
  - revisit_when: Delivery volume makes synchronous federation a measurable bottleneck
- `D02` Federation is optional per instance: a private instance never federates
  - because: ACC-R14 and NF04 restrict outbound deliveries to enabled, non-private instances, letting self-hosters run a closed blog without ActivityPub
  - rejected: Mandatory federation for every deployment
  - accepted_loss: Private instances lose fediverse reachability entirely
  - revisit_when: Operators need federation without public discoverability
- `D03` Anonymous posts are first-class drafts authorized by a 32-char modify token until claimed
  - because: PUB-R10/R11 let visitors write without accounts and claim later by id+token pairs, keeping registration friction low
  - rejected: Requiring an account before any post can be created
  - accepted_loss: Token theft before claiming allows hijacking the draft
  - revisit_when: Abuse reports show token-guessing or claim races in practice

## Data model
- **User**: id, username, password_hash, email, created, status
  - owner_id -> Collection (one-to-many)
  - user_id -> AccessToken (one-to-many)
  - owner_id -> UserInvite (one-to-many)
  - owner_id -> Post (one-to-many)
- **AccessToken**: token, user_id, one_time, sudo, expires, created
  - user_id -> User (many-to-one)
- **UserInvite**: id, owner_id, max_uses, created, expires, inactive
  - owner_id -> User (many-to-one)
- **RemoteUser**: id, actor_id, inbox, shared_inbox, url, created
  - remote_user_id -> RemoteFollow (one-to-many)
- **RemoteFollow**: collection_id, remote_user_id, created
  - collection_id -> Collection (many-to-one)
  - remote_user_id -> RemoteUser (many-to-one)
- **Collection**: id, alias, title, description, style_sheet, script, format, privacy, owner_id, view_count
  - owner_id -> User (many-to-one)
  - collection_id -> Post (one-to-many)
  - collection_id -> CollectionPassword (one-to-one)
  - collection_id -> RemoteFollow (one-to-many)
- **Post**: id, slug, modify_token, text_appearance, language, rtl, privacy, owner_id, collection_id, pinned_position, created, updated, view_count, title, content
  - collection_id -> Collection (many-to-one)
  - owner_id -> User (many-to-one)
- **CollectionPassword**: collection_id, password_hash
  - collection_id -> Collection (many-to-one)

## Contracts
- Contract `publishing_api` [http] registered_users -> publishing (PUB-R01, PUB-R02, PUB-R04, PUB-R05, PUB-R06, PUB-R07, PUB-R09, PUB-R12, PUB-R13, PUB-R14)
  - idempotency: duplicate slugs retry once with a generated unique slug; scheduled future posts stay out of listings until their date (PUB-R06, PUB-R09)
- Contract `anonymous_post_claim` [http] site_visitors -> publishing (PUB-R10, PUB-R11, PUB-R15)
  - idempotency: claiming submits id+modify_token pairs; once owned, token access is refused and only the owner may update or delete (PUB-R10, PUB-R11)
- Contract `auth_session` [http] site_visitors -> accounts (ACC-R08, ACC-R09, ACC-R10, ACC-R11)
  - idempotency: password login throttled to one attempt per 3s per username; expired or one-time tokens are rejected (ACC-R09, ACC-R10)
- Contract `federation_delivery` [event] publishing -> remote_instances (ACC-R14, ACC-R15, PUB-R09, PUB-R14)
  - idempotency: create/update/delete activities are POSTed once per follower inbox; scheduled future posts are excluded until published (ACC-R15)
  - on_failure: delivery is synchronous (NF04): a failed POST returns an error and the activity is not queued for later retry
- Contract `federation_inbox` [http] remote_instances -> accounts (ACC-R14, ACC-R15)
  - idempotency: inbound Follow is answered with Accept and stored as a RemoteFollow linking remote user to collection; repeats are idempotent per actor (ACC-R14)
  - on_failure: invalid or unsigned activities are rejected; federation only runs when enabled and the instance is not private (ACC-R14)

---
Gate status: OK
