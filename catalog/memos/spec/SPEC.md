# Spec (generated; do not edit)

**Self-hosted memo app where users post short markdown notes with tags, visibility audiences, spaces, comments, reactions and per-user usage limits.**  (size M)

**Users:** anonymous: Unauthenticated visitor who can read public memos when allowed and use auth endpoints; user: Authenticated active user who creates and manages their own memos; space_admin: Active user holding the ADMIN role inside a space who manages membership; admin: Instance administrator, the superuser for named memo operations; system: Background processes such as payload rebuilds and scheduled jobs

**Scope:** memo CRUD with UID, markdown content, visibility audiences and pin/archive lifecycle; fail-closed read authorization across PUBLIC, PROTECTED, PRIVATE and SPACE audiences plus share tokens; spaces with invited/active membership, admin/user roles and last-admin protection; comments as memo rows with immutable COMMENT relations, reactions and reference relations; chunked attachment uploads with usage-limit quotas, image processing and storage cleanup; per-user usage limits for memo count, content bytes, storage and upload size

**Out of scope:** authentication flows detail (password, OAuth, OIDC, SAML) beyond token and role semantics; AI features, semantic search, embeddings and MCP server surface; webhook delivery mechanics, email notifications and SSE transport details; frontend offline outbox, service worker and UI component behavior; memo import/export file formats and transfer tooling; instance configuration files, declarative setup and deployment concerns

## memo (MEM) - Memos are short markdown notes with a unique UID, a visibility audience, pin and archive state, and a payload derived from content such as tags, properties and task markers.
- **Memo**: id, uid, content, visibility, pinned, row_status, space_id, creator_id, created_ts, updated_ts
- **MemoPayload**: tags, property_title, has_link, has_code, has_task_list, has_incomplete_tasks, location
- States Memo: NORMAL -> ARCHIVED
- `MEM-R01` Every memo has a unique UID matching the identifier pattern; a missing or empty UID is generated.
- `MEM-R02` Memo visibility is one of PUBLIC, PROTECTED, PRIVATE or SPACE.
- `MEM-R03` SPACE visibility requires the memo to be assigned to a space.
- `MEM-R04` Memo content is markdown text; tags and the derived property are recomputed from it whenever content changes.
- `MEM-R05` Payload extraction derives tags from tag syntax, a title from the first heading, and flags for links, code, task lists and incomplete tasks.
- `MEM-R06` A memo can be pinned; listings order pinned memos first and then by most recently updated.
- `MEM-R07` Memo row status is NORMAL or ARCHIVED; archived memos are readable only by their author.
- `MEM-R08` Creating a memo counts against the creator's usage limits for memo count and content size.
- `MEM-R09` A comment is a memo row linked to a context memo by an immutable COMMENT relation.
- `MEM-R10` Updating a memo only applies the fields present in the update mask.
- `MEM-R11` Deleting a memo deletes its comment subtree; other relation types do not confer lifecycle authority.
- `MEM-R12` Moving a memo between spaces requires active membership in the target space and, for a SPACE-audience memo, an explicit visibility update in the same mutation.
- `MEM-R13` Memo content is bounded by the creator's memo-content-bytes usage limit.
- `MEM-R14` Listing memos supports filters, pinned-first or updated ordering, and ascending or descending time.

**Stories:**
- `MEM-UC01` [P1] User creates a quick note (MEM-R01, MEM-R02, MEM-R04, MEM-R05)
  - Given empty input, when the user saves a memo, then a UID is generated and visibility defaults sensibly
  - Given markdown with a #tag and a task list, when the memo is saved, then payload tags and task flags are derived
- `MEM-UC02` [P1] User pins and archives memos (MEM-R06, MEM-R07)
  - Given several memos, when one is pinned, then it lists before unpinned ones
  - Given an archived memo, when another user requests it, then it is not found
- `MEM-UC03` [P2] User exceeds a usage limit (MEM-R08, MEM-R13)
  - Given a memo-count limit reached, when the user creates a memo, then creation is refused with a limit error

## access (ACC) - Fail-closed authorization for memo reads and writes covering visibility audiences, share tokens, space membership, instance admins and per-transaction write policies.
- **Memo**: id, visibility, creator_id, row_status, space_id
- **MemoShare**: id, uid, memo_id, creator_id, expires_ts
- **MemoAccessScope**: user_id, allow_public, allow_protected
- **MemoWritePolicy**: actor_user_id, lifecycle_only, creating_share
- `ACC-R01` Read authorization fails closed: a missing memo, unknown visibility, missing creator or invalid row status resolves to not found.
- `ACC-R02` A PUBLIC memo is anonymously readable only when anonymous access is enabled; otherwise it requires an active user.
- `ACC-R03` A PROTECTED memo requires any active signed-in user.
- `ACC-R04` A PRIVATE memo is readable only by its author among regular users.
- `ACC-R05` A SPACE memo is readable only by active members of its assigned space.
- `ACC-R06` An active instance admin bypasses audience checks for named memo reads.
- `ACC-R07` Collection listings keep the audience predicate so feeds never surface other users' private memos.
- `ACC-R08` An archived memo is readable only by its author.
- `ACC-R09` A share grant gives read-only access to exactly one memo through its bearer token.
- `ACC-R10` A share never extends to either endpoint of a memo relation.
- `ACC-R11` Shares cannot be created for SPACE-audience memos, and setting SPACE visibility on a memo with an active share is rejected.
- `ACC-R12` Memo writes require the actor to be the creator or an instance admin, revalidated inside the write transaction.
- `ACC-R13` Mutating a space-assigned memo requires active membership in the source space unless the actor is an admin or the update is lifecycle-only move or withdraw.
- `ACC-R14` Relation endpoints are authorized independently; relations never grant access to either endpoint.
- `ACC-R15` Comment participation on a space memo requires active space membership even for PUBLIC or PROTECTED audiences.

**Stories:**
- `ACC-UC01` [P1] Anonymous visitor reads a public memo (ACC-R02, ACC-R01)
  - Given anonymous access enabled and a PUBLIC memo, when read without credentials, then it is served as public-class
  - Given anonymous access disabled, when the same memo is requested, then authentication is required
- `ACC-UC02` [P1] User shares a memo via link (ACC-R09, ACC-R10, ACC-R11)
  - Given a PRIVATE memo, when the author creates a share, then the token reads only that memo
  - Given a SPACE memo, when a share is attempted, then it is rejected
- `ACC-UC03` [P2] Author loses space membership and withdraws a memo (ACC-R13)
  - Given a memo in a space the author left, when they move it out, then the lifecycle-only update succeeds
  - Given the same memo, when they try to edit content, then membership is required

## space (SPC) - Spaces group memos and members; membership moves through invited to active, roles are admin or user, and the last active admin is protected.
- **Space**: id, uid, title, description, icon
- **SpaceMember**: space_id, user_id, status, role
- **SpaceInvitation**: space_id, user_id, status
- States SpaceMember: INVITED -> ACTIVE
- `SPC-R01` A space has a unique UID and a required non-blank title with optional description and icon.
- `SPC-R02` Membership status is INVITED or ACTIVE; only ACTIVE membership grants member access.
- `SPC-R03` Space roles are ADMIN, which manages the space and membership, and USER, a regular member.
- `SPC-R04` Membership or role mutations that would leave a space without an active admin are rejected.
- `SPC-R05` Adding a member requires the target user to be active, and duplicate memberships or pending invitations are rejected.
- `SPC-R06` Creating a SPACE-visibility memo requires the creator to be an active member of the assigned space.
- `SPC-R07` Assigning a memo to a space requires the actor to be an active member of the target space.
- `SPC-R08` Deleting a space atomically deletes the space, its directly assigned memos and their owned resources; memo relations are not followed.
- `SPC-R09` Only active members can be invited or added; invitations are pending until accepted.

**Stories:**
- `SPC-UC01` [P1] Admin invites a member who accepts (SPC-R02, SPC-R03, SPC-R05, SPC-R09)
  - Given a pending invitation, when the user accepts, then membership becomes ACTIVE
  - Given an archived user, when invited, then the invitation is rejected
- `SPC-UC02` [P1] Member posts a space-only memo (SPC-R06, SPC-R07)
  - Given an active member, when they create a memo with SPACE visibility, then it is stored in the space
  - Given a non-member, when they try the same, then membership is required
- `SPC-UC03` [P2] Admin deletes a space (SPC-R08)
  - Given a space with memos, when deleted, then the space and assigned memos are removed atomically

## engagement (ENG) - Social interactions on memos — comments as memo rows with immutable COMMENT relations, reactions and reference relations — each with its own authorization.
- **MemoComment**: memo_id, context_memo_id, visibility, creator_id
- **Reaction**: id, memo_id, creator_id, reaction_type, created_ts
- **MemoRelation**: memo_id, related_memo_id, type
- `ENG-R01` Creating a comment atomically creates an independent memo plus an immutable COMMENT relation to the context memo.
- `ENG-R02` The context memo must be in NORMAL status with a valid visibility for comments to be allowed.
- `ENG-R03` Commenting on a PRIVATE context memo requires the actor to be its author.
- `ENG-R04` Commenting on a space memo requires active membership in the context space regardless of the memo audience.
- `ENG-R05` The replying memo is authorized independently; it never inherits placement or audience from the context memo.
- `ENG-R06` Reactions are unique per user per memo and reaction type; adding an existing reaction is an upsert.
- `ENG-R07` Withdrawing a reaction requires only that the actor is active and owns the reaction, not continued access to the memo.
- `ENG-R08` Reactions reuse the same participation authorization as comments for creation.
- `ENG-R09` Reference relations link two memos and are the only relation type that can be created or deleted directly.
- `ENG-R10` COMMENT relations are immutable context and are removed only through the lifecycle of the incident memo.
- `ENG-R11` Comment counts and nested replies are derived from COMMENT relations.

**Stories:**
- `ENG-UC01` [P1] User comments on a memo (ENG-R01, ENG-R02, ENG-R03, ENG-R04)
  - Given a PUBLIC memo, when a user comments, then a PRIVATE memo row plus COMMENT relation is created
  - Given a PRIVATE memo of another user, when a user tries to comment, then permission is denied
- `ENG-UC02` [P2] User reacts and withdraws (ENG-R06, ENG-R07)
  - Given a memo the user can see, when they add a reaction twice, then a single reaction remains
  - Given lost access to the memo, when they withdraw their reaction, then it is still removed
- `ENG-UC03` [P2] User links two memos by reference (ENG-R09)
  - Given two memos the actor can read, when a reference is created, then the relation is stored
  - Given a COMMENT relation, when a direct delete is attempted, then it is rejected

## attachments (ATT) - File attachments upload in bounded chunks, are validated by content type and size, processed for images with metadata stripping and thumbnails, and cleaned up with their memo.
- **Attachment**: id, uid, memo_id, filename, content_type, size, creator_id, storage_path
- **AttachmentThumbnail**: attachment_id, size
- `ATT-R01` Uploads are accepted in bounded chunks with a small metadata limit separate from file bytes.
- `ATT-R02` Per-file upload size is limited by the uploader's usage-limit entry, 32 MiB by default.
- `ATT-R03` Total stored bytes per user are limited by the storage-bytes usage limit.
- `ATT-R04` Replacing an attachment's content checks the upload quota net of the replaced file's size.
- `ATT-R05` Image uploads are processed for thumbnails and metadata handling before being served.
- `ATT-R06` Attachments are owned by their creator; mutations require the owner or an instance admin.
- `ATT-R07` Deleting a memo cleans up the storage snapshots of its attachments.
- `ATT-R08` Attachment filenames and content types are stored with the row; storage keys are internal.
- `ATT-R09` A committed replacement is never overwritten by a retried finalize of an older upload.

**Stories:**
- `ATT-UC01` [P1] User uploads a file to a memo (ATT-R01, ATT-R02, ATT-R06)
  - Given a file under the size limit, when uploaded in chunks, then the attachment is created for the memo
  - Given a file over the limit, when uploaded, then the upload is refused
- `ATT-UC02` [P2] User replaces an attachment (ATT-R04, ATT-R09)
  - Given an existing attachment, when new content replaces it, then quota is checked net of the old size
  - Given a retried finalize after a newer replacement, when it completes, then the stale upload does not overwrite the newer content
- `ATT-UC03` [P2] User deletes a memo with attachments (ATT-R07)
  - Given a memo with attachments, when deleted, then attachment storage is cleaned up

## account (USR) - User accounts carry an instance role and lifecycle status; usage limits are resolved per user from an ordered setting and enforced live on memo and upload operations.
- **User**: id, username, role, row_status, email
- **UsageLimitEntry**: all_users, user_ids, memo_count, memo_content_bytes, storage_bytes, upload_bytes
- **AccessToken**: id, user_id, token, expires_ts
- States User: NORMAL -> ARCHIVED
- `USR-R01` A user has role ADMIN or USER and row status NORMAL or ARCHIVED; only active NORMAL users pass authorization.
- `USR-R02` An instance admin is an active user with the ADMIN role and bypasses authorship and membership checks for named operations.
- `USR-R03` Usage limits are an ordered list of entries; the first entry naming a user wins, and the last entry applies to all users.
- `USR-R04` Each entry can limit memo count, memo content bytes, storage bytes and upload bytes; unset or zero means unlimited.
- `USR-R05` Usage is counted live at check time, so concurrent requests can overshoot a limit.
- `USR-R06` The usage-limits setting is capped at 100 entries naming at most 1000 users total, with positive unique user ids and non-negative limits.
- `USR-R07` Only the last usage-limit entry may apply to all users, and it cannot also name specific users.
- `USR-R08` Personal access tokens authenticate API calls on behalf of their user and can be revoked.
- `USR-R09` User settings, including notification and webhook preferences, are stored per user.

**Stories:**
- `USR-UC01` [P1] Admin configures per-user usage limits (USR-R03, USR-R06, USR-R07)
  - Given entries for specific users plus a final all-users entry, when a limit is resolved, then the first matching entry applies
  - Given an all-users entry that is not last, when saved, then validation rejects it
- `USR-UC02` [P1] User hits the memo count limit (USR-R04, USR-R05)
  - Given a memo-count limit reached, when the user creates a memo, then creation is refused
- `USR-UC03` [P2] User creates an access token (USR-R08)
  - Given an active user, when they issue a token, then API calls authenticate as that user until revoked

## Non-functional
- `NF01` Memo mutations revalidate actor, space membership and share state inside the write transaction.
- `NF02` Read authorization is applied as a typed access scope in SQL before pagination.
- `NF03` Usage is counted live on every check; there are no stored counters that can drift.
- `NF04` Multi-driver storage supports SQLite, MySQL and PostgreSQL with equivalent migrations.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream usememos/memos at commit a8689b759acd4518bc74044b66a682223a49d539 on the main branch.
- `A02` Visibility semantics are described from the access package and store write-policy validation, which are the authoritative paths.
- `A03` The spec covers the Go backend and store layer; React frontend behavior is out of scope.

## Constraints
- **team**: na: open-source project maintained by usememos contributors
- **deadline**: na: rolling open-source maintenance
- **budget_monthly**: na: single-binary self-hosted app with no mandated spend
- **infra_allowed**: ['sqlite', 'mysql', 'postgresql', 's3-compatible object storage for attachments']
- **infra_forbidden**: []

## Technical plan
- **backend**: Go modular backend (Echo HTTP) with a proto-defined store layer
- **database**: SQLite, MySQL or PostgreSQL via driver-agnostic store migrations (NF04)
- **api**: ConnectRPC/protobuf API generated from proto definitions
- **attachments**: Chunked uploads stored on local disk or S3-compatible object storage
- **frontend**: React single-page app served by the Go binary
- `D01` Read authorization is a typed access scope evaluated in SQL before pagination
  - because: NF02 and ACC-R01 require fail-closed reads; filtering in the application layer would leak private memos into feeds.
  - rejected: Post-fetch filtering cannot guarantee private memos never appear in collections.
  - accepted_loss: The access predicate is embedded in every listing query.
  - revisit_when: Query complexity grows enough to need a dedicated authorization service.
- `D02` Comments are independent memo rows linked by an immutable COMMENT relation
  - because: ENG-R01 and MEM-R09 reuse the memo pipeline so comments inherit visibility, reactions and payload handling for free.
  - rejected: A dedicated comment table would duplicate memo semantics and access rules.
  - accepted_loss: Comment queries must join through memo relations.
  - revisit_when: Comment volume or threading depth demands a dedicated model.
- `D03` Usage limits are resolved live at check time with no stored counters
  - because: USR-R03 to USR-R05 define an ordered per-user setting evaluated on every check.
  - rejected: Stored counters drift and cannot express the ordered first-match rule.
  - accepted_loss: Concurrent requests can overshoot a limit (USR-R05).
  - revisit_when: Strict quota enforcement becomes a requirement.
- `D04` SPACE visibility reuses space membership for both reads and writes, enforced inside the write transaction via MemoWritePolicy (NF01, SPC-R06, SPC-R07)

## Data model
- **Memo**: id: int pk, uid: string unique, content: text markdown, visibility: enum PUBLIC|PROTECTED|PRIVATE|SPACE, pinned: boolean, row_status: enum NORMAL|ARCHIVED, space_id: uuid fk nullable, creator_id: int fk, created_ts: timestamp, updated_ts: timestamp
  - creator_id -> User (many-to-one)
  - space_id -> Space (many-to-one)
  - memo_id -> MemoPayload (one-to-one)
  - memo_id -> MemoShare (one-to-many)
  - memo_id -> Attachment (one-to-many)
  - memo_id -> Reaction (one-to-many)
  - memo_id -> MemoRelation (one-to-many)
  - context_memo_id -> MemoComment (one-to-many)
- **MemoPayload**: tags: json, property_title: string, has_link: boolean, has_code: boolean, has_task_list: boolean, has_incomplete_tasks: boolean, location: json
  - memo_id -> Memo (one-to-one)
- **MemoShare**: id: int pk, uid: string, memo_id: int fk, creator_id: int fk, expires_ts: timestamp nullable
  - memo_id -> Memo (many-to-one)
  - creator_id -> User (many-to-one)
- **MemoAccessScope**: user_id: int fk, allow_public: boolean, allow_protected: boolean
  - user_id -> User (many-to-one)
- **MemoWritePolicy**: actor_user_id: int fk, lifecycle_only: boolean, creating_share: boolean
  - actor_user_id -> User (many-to-one)
- **User**: id: int pk, username: string, role: enum ADMIN|USER, row_status: enum NORMAL|ARCHIVED, email: string
  - creator_id -> Memo (one-to-many)
  - user_id -> SpaceMember (one-to-many)
  - user_id -> AccessToken (one-to-many)
  - user_ids -> UsageLimitEntry (many-to-many)
- **UsageLimitEntry**: all_users: boolean, user_ids: json list, memo_count: int, memo_content_bytes: int, storage_bytes: int, upload_bytes: int
  - user_ids -> User (many-to-many)
- **AccessToken**: id: int pk, user_id: int fk, token: string, expires_ts: timestamp nullable
  - user_id -> User (many-to-one)
- **Attachment**: id: int pk, uid: string, memo_id: int fk, filename: string, content_type: string, size: int, creator_id: int fk, storage_path: string
  - memo_id -> Memo (many-to-one)
  - creator_id -> User (many-to-one)
  - attachment_id -> AttachmentThumbnail (one-to-one)
- **AttachmentThumbnail**: attachment_id: int fk, size: int
  - attachment_id -> Attachment (one-to-one)
- **MemoComment**: memo_id: int fk, context_memo_id: int fk, visibility: string, creator_id: int fk
  - memo_id -> Memo (many-to-one)
  - context_memo_id -> Memo (many-to-one)
  - creator_id -> User (many-to-one)
- **Reaction**: id: int pk, memo_id: int fk, creator_id: int fk, reaction_type: string, created_ts: timestamp
  - memo_id -> Memo (many-to-one)
  - creator_id -> User (many-to-one)
- **MemoRelation**: memo_id: int fk, related_memo_id: int fk, type: enum COMMENT|REFERENCE
  - memo_id -> Memo (many-to-one)
  - related_memo_id -> Memo (many-to-one)
- **Space**: id: int pk, uid: string unique, title: string, description: text, icon: string
  - space_id -> SpaceMember (one-to-many)
  - space_id -> SpaceInvitation (one-to-many)
  - space_id -> Memo (one-to-many)
- **SpaceMember**: space_id: int fk, user_id: int fk, status: enum INVITED|ACTIVE, role: enum ADMIN|USER
  - space_id -> Space (many-to-one)
  - user_id -> User (many-to-one)
- **SpaceInvitation**: space_id: int fk, user_id: int fk, status: string
  - space_id -> Space (many-to-one)
  - user_id -> User (many-to-one)

## Contracts
- Contract `memo_api` [http] memo -> access -> space -> engagement -> attachments (MEM-R01, MEM-R10, MEM-R11, MEM-R14, ACC-R01)
  - idempotency: Writes apply only fields in the update mask; missing UIDs are generated; deletes cascade the comment subtree
- Contract `memo_write_transaction` [http] memo -> access -> space (ACC-R12, ACC-R13, SPC-R06, SPC-R07, MEM-R12)
  - idempotency: Actor, space membership and share state are revalidated inside the write transaction via MemoWritePolicy
- Contract `attachment_upload` [http] attachments -> account (ATT-R01, ATT-R02, ATT-R03, ATT-R04, ATT-R09, USR-R03, USR-R04)
  - idempotency: Uploads are bounded chunks; a committed replacement is never overwritten by a retried finalize of an older upload
- Contract `comment_create` [http] engagement -> memo -> space -> access (ENG-R01, ENG-R02, ENG-R03, ENG-R04, ENG-R06, MEM-R09)
  - idempotency: Comment creation atomically creates the memo row plus an immutable COMMENT relation; reactions upsert per user, memo and type
- Contract `user_webhooks` [job] account -> webhook-receivers (USR-R09)
  - idempotency: Webhook preferences are stored per user in settings; deliveries are best-effort notifications
  - on_failure: na: webhook delivery retry semantics are out of the extracted scope
- Contract `sso_login` [http] oidc-provider -> account (USR-R08, USR-R01)
  - idempotency: Personal access tokens authenticate API calls on behalf of their user and can be revoked

---
Gate status: OK
