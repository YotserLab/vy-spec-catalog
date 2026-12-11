# Spec (generated; do not edit)

**remark42 is a self-hosted, embeddable comment engine where site visitors comment on posts via social or anonymous login, with threaded replies, voting and admin moderation.**  (size M)

**Users:** admin: Site administrator configured by email or admin store who moderates comments and manages the site; member: Authenticated commenter identified through a configured provider (OAuth, email, Telegram or anonymous); guest: Unauthenticated visitor who can read public comments but cannot post or vote unless anonymous login or anonymous votes are enabled; subscriber: Member whose provider account satisfies the subscribers-only restriction (for example Patreon)

**Scope:** comment creation, editing and deletion with threading, sorting, read-only posts and post titles; voting with per-user and same-IP restrictions, score and controversy metrics; premoderation strategies, comment approval flow, verified users and blocked users; authentication providers, JWT sessions, anonymous login and user data export; site-scoped administration, migration export/import/remap and backups

**Out of scope:** frontend widget rendering, embed snippets and browser behavior; notification delivery details (Telegram, Slack, webhook, email) beyond event triggers; image storage backends and avatar providers beyond comment image staging; payment flows; subscribers-only is a boolean gate, not billing; RPC engine internals (BoltDB schema) and caching implementation

## comments (COM) - Comment entities on posts with threading, edit windows, soft and hard delete, pinning, titles and image staging.
- **Comment**: id, parent_id, text, orig, user, locator, score, votes, timestamp, edit, pin, deleted, pending_approval, post_title
- **Locator**: site_id, url
- States Comment: active -> edited | deleted -> restored
- `COM-R01` A comment belongs to a locator pairing a site ID with a post URL; site-wide comments use an empty URL.
- `COM-R02` Client-supplied comment IDs, timestamps, votes, score, pin and delete flags are discarded on creation; the server generates the ID and timestamp.
- `COM-R03` Comment text and user fields are sanitized before storage and the untrusted original is kept separately only for comparison, never rendered.
- `COM-R04` A reply must point to a parent on the same post and the chain may be at most 500 replies deep below a top-level comment.
- `COM-R05` Authors may edit or delete their own comment only inside the configured edit window, which defaults to five minutes and zero disables both; a comment that already has replies cannot be edited.
- `COM-R06` Deleting a comment is a soft delete that clears text, votes and score while keeping the node so threads stay intact; a hard delete additionally anonymizes the author fields.
- `COM-R07` Admins can edit and delete any comment regardless of the edit window when admin-edit is enabled, but a soft-deleted comment can never be edited back to life.
- `COM-R08` Admins can pin a comment so it is surfaced as special and can set the displayed post title on a comment.
- `COM-R09` When a post's last activity exceeds the read-only age, new comments and edits on it are rejected while reading continues.
- `COM-R10` A comment's post title is fetched from the remote page and cached; a blank or failed fetch stores no title rather than failing the comment.
- `COM-R11` Comment size is bounded by a configurable maximum, 2048 characters by default, and a minimum-size setting can reject trivially short comments.
- `COM-R12` Images embedded in comments are staged and committed only after the edit window closes, so removed pictures are cleaned up; imported comments commit images immediately.
- `COM-R13` Restricted words configured per site reject comment creation and edits whose rendered text matches.

**Stories:**
- `COM-UC01` [P1] Member posts a comment on a page (COM-R01, COM-R02, COM-R03, COM-R11)
  - Given a visitor on a post, when they submit a comment, then the server assigns ID and timestamp, sanitizes the text and stores it under the site and URL
  - Given text over the maximum size or matching a restricted word, when submitted, then creation is rejected with a validation error
- `COM-UC02` [P1] Member replies inside an existing thread (COM-R04)
  - Given a visible parent comment on the same post, when the member replies, then the reply attaches to it
  - Given a parent hidden by premoderation or a chain at the depth limit, when replying, then the reply is rejected
- `COM-UC03` [P2] Member edits then deletes their own comment (COM-R05, COM-R06)
  - Given a fresh comment inside the edit window, when the author edits it, then the edit summary and timestamp are recorded
  - Given the window has passed or the comment has replies, when the author tries to edit, then it is rejected
  - Given a delete request, when processed, then the comment is soft-deleted with cleared content but stays in the tree
- `COM-UC04` [P2] Admin pins a comment and sets the post title (COM-R08, COM-R10)
  - Given any comment on a post, when the admin pins it, then it is marked special for display
  - Given a comment carrying a manually set title, when rendered, then that title is used instead of the fetched page title

## votes (VOT) - Up/down voting on comments with per-user uniqueness, same-IP restrictions, controversy metric and configurable vote caps.
- **Vote**: comment_id, user_id, direction, timestamp
- **VotedIP**: comment_id, ip_hash, timestamp, user_id, direction
- `VOT-R01` A user may vote up or down once per comment; repeating the same vote is rejected while switching direction is allowed and replaces the previous vote.
- `VOT-R02` A user cannot vote on their own comment.
- `VOT-R03` When same-IP vote restriction is enabled, a second vote on the same comment from the same client network is rejected for a configurable window; IPv6 clients count by their /64 network.
- `VOT-R04` Anonymous votes are only possible when both anonymous voting and same-IP restriction are enabled.
- `VOT-R05` A configurable maximum vote count per comment rejects votes beyond the limit; negative values mean unlimited and zero disables voting.
- `VOT-R06` Each vote updates the comment score from the tally of up and down votes and recomputes a controversy metric that grows with vote magnitude and imbalance.
- `VOT-R07` Voting on a comment hidden from the voter, such as one held for premoderation, is answered as if the comment did not exist.
- `VOT-R08` Taking back or changing a vote frees the recorded IP address so it can vote again, while other users' address records are untouched.

**Stories:**
- `VOT-UC01` [P1] Member upvotes a comment and later switches to a downvote (VOT-R01, VOT-R06)
  - Given a comment the member has not voted on, when they vote up, then the score increases and their vote is recorded
  - Given the same member has upvoted, when they vote down afterwards, then the previous vote is replaced and the score updates
- `VOT-UC02` [P1] Second account on the same network tries to vote (VOT-R03, VOT-R04)
  - Given same-IP restriction enabled, when another user from the same IPv4 address votes within the window, then the vote is rejected
  - Given the window has expired or the vote was withdrawn, when voting again, then it is accepted
- `VOT-UC03` [P2] Member attempts to vote on their own comment (VOT-R02)
  - Given a comment authored by the member, when they try to vote on it, then the request is rejected

## moderation (MOD) - Premoderation strategies deciding which comments wait for admin approval, plus verified users, blocked users and read-only enforcement.
- **PremoderationStrategy**: value
- **CommentApproval**: comment_id, status
- **BlockedUser**: user_id, name, until
- **VerifiedUser**: site_id, user_id
- States CommentApproval: pending -> approved | rejected
- `MOD-R01` Four premoderation strategies exist - none approves everything, first approves a user's comments after their first approved one, all holds every comment, and links holds comments containing links from non-admin non-verified users.
- `MOD-R02` Comments from admins or verified users bypass premoderation under every strategy.
- `MOD-R03` A held comment is visible only to its author and site admins; readers see approved comments only.
- `MOD-R04` Approving the first pending comment under the first strategy also approves all earlier pending comments from the same user.
- `MOD-R05` Editing a comment can hold it again for approval when the strategy requires it, but an edit never releases a held comment - only admin approval does; a rejected comment stays held regardless of new text.
- `MOD-R06` Rejecting a comment when premoderation is disabled is refused; approving a previously held comment is still allowed.
- `MOD-R07` Admins can block a user for a bounded time; blocked users cannot create, edit, vote or otherwise act until the block expires.
- `MOD-R08` Admins can verify a user per site; verified status bypasses premoderation and is stored per site.
- `MOD-R09` Admins can toggle read-only mode per site, rejecting new comments and edits while preserving reads.
- `MOD-R10` Moderation actions emit events to the admin store so external moderators can be notified.

**Stories:**
- `MOD-UC01` [P1] Member posts a comment containing a link under the links strategy (MOD-R01, MOD-R02, MOD-R03)
  - Given the links premoderation strategy, when a non-verified member posts a comment with a link, then it is stored with pending approval and hidden from other readers
  - Given an admin or verified member, when they post a comment with a link, then it is published immediately
- `MOD-UC02` [P1] Admin approves a held comment (MOD-R04, MOD-R06)
  - Given a pending comment under the first strategy, when the admin approves it, then all earlier pending comments from the same user are also approved and announced
  - Given premoderation is set to none, when the admin tries to reject a held comment, then the rejection is refused
- `MOD-UC03` [P2] Member edits an approved comment to add a link (MOD-R05)
  - Given an approved comment under the links strategy, when the author edits it to add a new link, then it is held for approval again
  - Given the author removes links instead, when the edit is saved, then the approval status is preserved
- `MOD-UC04` [P2] Admin blocks an abusive user (MOD-R07)
  - Given an active member, when the admin blocks them until a future time, then their create, edit and vote requests are rejected until expiry

## auth (AUT) - Commenter authentication across configured providers - social OAuth2, Telegram, email confirmation, anonymous and dev - issuing JWT sessions with cookie or header transport.
- **UserIdentity**: site_id, user_id, provider, name, email, picture
- **SessionToken**: user_id, jwt, expiry
- `AUT-R01` Users authenticate through configured providers - Google, GitHub, Facebook, Microsoft, Apple, Yandex, Twitter/X, Patreon, Discord, a custom OAuth2 provider, Telegram, email confirmation, anonymous and dev login.
- `AUT-R02` Only providers enabled in configuration are registered; email and anonymous login need no OAuth2 provider.
- `AUT-R03` Anonymous login requires a name passing the same 3-to-64 character rule as regular users and derives the user ID from the name and client address.
- `AUT-R04` A successful login issues a JWT with a short TTL (five minutes by default) carried in a long-lived auth cookie (about 200 hours) that the server refreshes.
- `AUT-R05` When send-JWT-header is enabled the token is also returned in a response header so cross-host embeds can keep sessions, at the cost of greater XSS exposure.
- `AUT-R06` The subscribers-only option restricts commenting to members whose provider account satisfies the subscription check.
- `AUT-R07` User identity is scoped per site; the same provider account maps to site-local user records.
- `AUT-R08` Usernames must be 3 to 64 characters of letters, digits, underscores, dots, hyphens and spaces, without leading or trailing spaces; restricted names are rejected globally.
- `AUT-R09` Members can export all their data for a site as a gzipped download through the authenticated endpoint.
- `AUT-R10` Provider pictures are used when available with a configurable Gravatar fallback.

**Stories:**
- `AUT-UC01` [P1] Visitor signs in with a social provider and comments (AUT-R01, AUT-R02, AUT-R04)
  - Given Google auth enabled, when the visitor completes the OAuth flow, then a JWT session is issued and the member can comment
  - Given a provider not configured, when its login URL is requested, then it is unavailable
- `AUT-UC02` [P1] Visitor logs in anonymously with a chosen name (AUT-R03, AUT-R08)
  - Given anonymous login enabled, when the visitor picks a valid name, then a site-local anonymous identity is created from name and address
  - Given a name violating the username rules or on the restricted list, when submitting, then login is refused
- `AUT-UC03` [P2] Member exports their data (AUT-R09)
  - Given an authenticated member, when they request their data, then a gzipped export of their comments and details for the site is streamed

## administration (ADM) - Site-scoped administration - admin identification, site configuration, migration export/import/remap and backup lifecycle.
- **Site**: site_id, admin_ids, admin_email, read_only
- **MigrationJob**: id, site_id, status, progress
- **Backup**: file, timestamp
- States MigrationJob: queued -> running -> done | failed
- `ADM-R01` Admin rights are resolved per site from configured admin identifiers and the admin store; admin status never applies across site boundaries.
- `ADM-R02` The public config endpoint exposes only non-secret site settings needed by the widget.
- `ADM-R03` A full-site export streams all comments of a site as a backup document; import accepts uploaded backups and remap rewrites locators when moving data between deployments.
- `ADM-R04` Migration operations are asynchronous jobs whose progress can be polled with a wait endpoint that long-polls for completion.
- `ADM-R05` Backups are written to a configurable location with a maximum number of retained files; restore loads a chosen backup.
- `ADM-R06` The migrator deliberately bypasses request timeouts because exports, imports and remaps handle large payloads.
- `ADM-R07` Admin-only endpoints reject anonymous users even when anonymous commenting is enabled.
- `ADM-R08` Deleting all data of a site removes its comments, votes and related records while leaving other sites untouched.

**Stories:**
- `ADM-UC01` [P1] Admin exports a site for migration (ADM-R01, ADM-R03, ADM-R06)
  - Given an admin of the site, when they request export, then a full backup of the site's comments streams out
  - Given a non-admin or anonymous user, when calling the export endpoint, then access is denied
- `ADM-UC02` [P1] Admin imports a backup into a new deployment (ADM-R03, ADM-R04)
  - Given an uploaded backup file, when import starts, then a job is queued and its progress can be polled until done
  - Given a remap request, when processed, then comment locators are rewritten to the new URLs
- `ADM-UC03` [P2] Admin restores from a retained backup (ADM-R05)
  - Given retained backup files, when the admin restores one, then site data is replaced from that snapshot while newer backups are pruned beyond the retention count

## Non-functional
- `NF01` Every mutation on a post takes a per-URL lock so concurrent votes, edits, pins and replies cannot lose updates.
- `NF02` Comment text and user fields are sanitized before storage and rendered output is sanitized again; the raw original is stored only for edit comparison and is never rendered.
- `NF03` Client IPs are stored only as HMAC hashes keyed by a per-site secret and are masked in logs.
- `NF04` Mutations return structured error codes so the widget can distinguish validation, permission and state failures.
- `NF05` All data is isolated per site ID; a comment, user or admin right never crosses site boundaries.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream umputun/remark42 at commit 2f7009d3fddd531dbd8e3ccd3c806abe52b19224 on the master branch, covering backend/app services.
- `A02` Admin rights are per site and resolved from configured admin identifiers plus the admin store; OAuth provider details are described only at the contract level.
- `A03` Vote IP restrictions count IPv6 clients by their /64 network because one subscriber controls many addresses inside it.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint applies
- **deadline**: na: continuously released upstream software, no deadline
- **budget_monthly**: na: open-source MIT project, no budget constraint
- **infra_allowed**: ['single Go binary or Docker container', 'BoltDB file storage on local disk', 'SMTP server for the email auth provider', 'OAuth2/OIDC identity providers', 'webhook, Telegram, Slack and email notification endpoints', 'backup directory on local disk or mounted volume']
- **infra_forbidden**: ['external SQL database required for core operation', 'Kafka or other message broker required', 'Kubernetes operators, CRDs or service mesh', 'multi-node cluster required for baseline deployment']

## Technical plan
- **backend**: Go (go-pkgz/rest, go-pkgz/auth, go-pkgz/notify)
- **api**: REST JSON API with structured error codes (NF04)
- **frontend**: plain TypeScript widget embedded via iframe; no framework
- **data**: BoltDB (bbolt) single-file store with RPC accessor
- **notify**: webhook, Telegram, Slack and SMTP via go-pkgz/notify
- `D01` Store all site data in a single embedded BoltDB file
  - because: remark42 targets single-container self-hosting; NF01 per-URL locks fit the single-writer model and constraints forbid requiring an external database.
  - rejected: PostgreSQL or MySQL as the primary store
  - accepted_loss: single-node scale ceiling and file-based backups
  - revisit_when: multi-node high availability becomes a requirement
- `D02` Issue short-lived JWTs carried in a long-lived refreshable auth cookie
  - because: AUT-R04 balances XSS exposure against session length; AUT-R05 offers a header mode for cross-host embeds.
  - rejected: Server-side session store with opaque IDs
  - accepted_loss: JWT revocation relies on expiry and cookie refresh
  - revisit_when: Immediate global logout becomes mandatory
- `D03` Store client IPs only as HMAC hashes keyed by a per-site secret
  - because: NF03 privacy requirement; A03 counts IPv6 clients by /64 network.
  - rejected: Plaintext IP storage for audit
  - accepted_loss: IP-based debugging requires re-hashing on demand
  - revisit_when: Regulatory audit demands reversible IPs
- `D04` Isolate every record by site_id as a first-class namespace
  - because: NF05 requires no data crossing site boundaries; sites share one instance.
  - rejected: Separate remark42 deployment per site
  - accepted_loss: All sites share one process and store file
  - revisit_when: Per-site resource quotas or isolation SLAs appear
- `D05` Keep the widget framework-free TypeScript inside an iframe
  - because: The embed contract is out of scope for backend changes and keeps host-page CSS conflicts out (out_of_scope).
  - rejected: Framework SPA widget (React/Vue)
  - accepted_loss: Manual DOM/state management in the widget
  - revisit_when: Widget complexity outgrows plain modules

## Data model
- **Comment**: id: string, parent_id: string, text: string, orig: string, user: string, locator: string, score: int, votes: int, timestamp: int, edit: timestamp, pin: bool, deleted: bool, pending_approval: bool, post_title: string
  - parent_id -> Comment (many-to-one)
  - locator -> Locator (many-to-one)
  - user -> UserIdentity (many-to-one)
  - votes -> Vote (one-to-many)
  - id -> CommentApproval (one-to-one)
  - comment_id -> VotedIP (one-to-many)
- **Locator**: site_id: string, url: string
  - locator -> Comment (one-to-many)
  - site_id -> Site (many-to-one)
- **Site**: site_id: string, admin_ids: list, admin_email: string, read_only: bool
  - site_id -> UserIdentity (one-to-many)
  - site_id -> VerifiedUser (one-to-many)
  - locator -> Comment (one-to-many)
  - site_id -> MigrationJob (one-to-many)
- **MigrationJob**: id: string, site_id: string, status: enum, progress: int
  - site_id -> Site (many-to-one)
- **Backup**: file: string, timestamp: int
  - file -> Site (many-to-one)
- **UserIdentity**: site_id: string, user_id: string, provider: string, name: string, email: string, picture: string
  - site_id -> Site (many-to-one)
  - user_id -> SessionToken (one-to-many)
  - user -> Comment (one-to-many)
  - user_id -> Vote (one-to-many)
  - user_id -> BlockedUser (one-to-one)
  - user_id -> VerifiedUser (one-to-one)
- **SessionToken**: user_id: string, jwt: string, expiry: int
  - user_id -> UserIdentity (many-to-one)
- **PremoderationStrategy**: value: enum
- **CommentApproval**: comment_id: string, status: enum
  - comment_id -> Comment (one-to-one)
- **BlockedUser**: user_id: string, name: string, until: timestamp
  - user_id -> UserIdentity (many-to-one)
- **VerifiedUser**: site_id: string, user_id: string
  - site_id -> Site (many-to-one)
  - user_id -> UserIdentity (many-to-one)
- **Vote**: comment_id: string, user_id: string, direction: enum, timestamp: int
  - comment_id -> Comment (many-to-one)
  - user_id -> UserIdentity (many-to-one)
  - comment_id -> VotedIP (one-to-many)
- **VotedIP**: comment_id: string, ip_hash: string, timestamp: int, user_id: string, direction: enum
  - comment_id -> Comment (many-to-one)
  - user_id -> UserIdentity (many-to-one)

## Contracts
- Contract `comment-api` [http] comments -> administration -> moderation (COM-R01, COM-R02, COM-R03, COM-R11)
  - idempotency: server-generated IDs and timestamps; client-supplied fields discarded (COM-R02)
- Contract `vote-update` [event] votes -> comments (VOT-R01, VOT-R06, VOT-R08)
  - idempotency: one vote per user per comment; direction switch replaces the previous vote (VOT-R01)
  - on_failure: the vote and score update are rejected together; no partial tally is stored
- Contract `moderation-events` [event] moderation -> admin store (MOD-R10, MOD-R04)
  - idempotency: approval status transitions are monotonic pending -> approved | rejected
  - on_failure: notification failure is logged; the moderation decision itself stands
- Contract `oauth-login` [http] OAuth2 identity providers -> auth (AUT-R01, AUT-R02, AUT-R07)
  - idempotency: JWT issuance is stateless; sessions refresh via the auth cookie (AUT-R04)
- Contract `email-auth` [http] SMTP server -> auth (AUT-R01, AUT-R02)
  - idempotency: email confirmation codes are single-use tokens issued per attempt
- Contract `backup-restore` [job] administration -> comments -> votes -> auth (ADM-R03, ADM-R05, ADM-R06)
  - idempotency: restore loads a chosen backup file; migration jobs report progress (ADM-R04)
  - on_failure: MigrationJob status becomes failed; progress can be polled until terminal state
- Contract `post-title-fetch` [http] hosted pages -> comments (COM-R10)
  - idempotency: title fetched once and cached; blank or failed fetch stores nothing (COM-R10)

---
Gate status: OK
