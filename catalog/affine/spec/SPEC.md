# Spec (generated; do not edit)

**Open-source, local-first workspace for docs, whiteboards and databases with real-time collaboration and self-hostable backend.**  (size L)

**Users:** owner: Workspace owner with full control including ownership transfer; admin: Workspace administrator who manages members, settings and docs; member: Workspace collaborator who creates and edits docs within granted permissions; guest: External user with access only to docs explicitly shared via grants or public links; visitor: Anonymous reader of a published public doc

**Scope:** workspace membership, roles, invitations by email and link; workspace docs in page and edgeless modes with blob/update/snapshot storage; doc lifecycle (trash, restore, delete) and publishing with access policies; per-doc permission resolution via access policies and explicit grants; comments and replies on docs with resolve and moderation

**Out of scope:** user authentication, OAuth, sign-up, email verification and sessions; payments, plans, quotas and entitlement enforcement details; AI copilot features, BYOK and LLM integrations; calendar, mail and other workspace integrations; real-time collaboration protocol internals (Yjs/updates transport)

## workspaces (WS) - Workspace tenancy with member roles, email and link invitations, role transitions and ownership transfer.
- **Workspace**: id, sid, name, avatar_key, enable_ai, created_at
- **WorkspaceMember**: id, workspace_id, user_id, role, state, source, created_at
- **WorkspaceInvitation**: id, workspace_id, invitee_email, requested_role, status, source
- **MemberState**: pending, under_review, allocating_seat, need_more_seat, accepted
- States WorkspaceMember: pending -> under_review -> allocating_seat -> accepted | need_more_seat
- `WS-R01` A workspace has an optional name and avatar; a default name is assigned when none is given.
- `WS-R02` Workspace roles are owner, admin, collaborator and external; only owner and admin can manage members.
- `WS-R03` Member state moves from pending through review and seat allocation to accepted; insufficient seats produce need_more_seat.
- `WS-R04` Invitations can be sent by email (max 512 per call) or by a shareable link cached with an expiry.
- `WS-R05` Invite emails are normalized (trim, lowercase), validated and deduplicated; duplicates or existing members produce per-email errors.
- `WS-R06` Inviting by link requires the workspace to allow link invitations; the link maps to a cached invite id.
- `WS-R07` Changing a member role targets either an active member row or a pending invitation; external is not a valid target role.
- `WS-R08` Promoting a member to owner demotes the previous owner to a fallback role chosen by the permission constraint.
- `WS-R09` A member can leave the workspace; the last owner cannot be removed without a prior ownership transfer.
- `WS-R10` Revoking a member deletes both the member row and any pending invitation for that user in the workspace.
- `WS-R11` Workspace names containing links or domains cannot be used for member invitations.
- `WS-R12` Role changes re-check the target after locking; if the target changed between locate and lock the command fails.

**Stories:**
- `WS-UC01` [P1] Owner creates a workspace and becomes its owner (WS-R01, WS-R02)
  - Given a new user, when creating a workspace, then they hold the owner role
- `WS-UC02` [P1] Admin invites members by email (WS-R04, WS-R05)
  - Given a list of emails, when inviting, then each gets an invitation or a per-email error for duplicates/existing members
- `WS-UC03` [P1] Owner transfers ownership to another member (WS-R07, WS-R08)
  - Given an active member, when promoted to owner, then the previous owner is demoted to the fallback role
- `WS-UC04` [P2] Member joins via invite link (WS-R06)
  - Given a valid invite link, when the user accepts, then a member record is created with the requested role
- `WS-UC05` [P2] Admin revokes a member (WS-R10, WS-R12)
  - Given an active member, when revoked, then their member and invitation rows are deleted

## docs (DOC) - Workspace documents in page and edgeless modes stored as snapshot plus ordered updates, with trash/restore lifecycle, publishing and history recovery.
- **WorkspaceDoc**: workspace_id, doc_id, mode, blocked, title, summary, published_at, lifecycle_state, lifecycle_changed_at
- **DocSnapshot**: workspace_id, guid, blob, timestamp
- **DocUpdate**: workspace_id, guid, blob, created_at
- **DocHistory**: workspace_id, guid, timestamp, blob, state, expired_at
- **DocMode**: page, edgeless
- States WorkspaceDoc: active -> trashed -> deleted (restore returns to active)
- `DOC-R01` Every workspace doc has a mode of page or edgeless and optional title, summary, published_at and blocked flag.
- `DOC-R02` Doc content is stored as a base snapshot blob plus ordered update blobs; readers apply updates in creation order.
- `DOC-R03` A doc that was never changed has no workspace_pages row and uses default values in business logic.
- `DOC-R04` Publishing requires the doc to have a snapshot or at least one update; publishing an empty doc is rejected.
- `DOC-R05` Unpublishing is only meaningful for docs whose access policy is public with external role.
- `DOC-R06` Trashing sets lifecycle_state to trashed with a changed timestamp; deleting sets it to deleted.
- `DOC-R07` Restore is only valid from trashed state and re-checks workspace quota before applying.
- `DOC-R08` Permanent deletion of an already-deleted doc requires workspace sync permission.
- `DOC-R09` History recovery archives the current blob into snapshot_histories before restoring a past timestamp, preserving the pre-recovery state.
- `DOC-R10` A workspace id used as doc id is rejected; docs cannot shadow the workspace root.
- `DOC-R11` Doc updates are validated for size and format before being appended; invalid updates are rejected.
- `DOC-R12` Recovery timestamps must match an existing snapshot_histories entry or the command fails with doc_history_not_found.

**Stories:**
- `DOC-UC01` [P1] Member creates and edits a page doc (DOC-R01, DOC-R02)
  - Given a new doc id, when updates are appended, then readers see snapshot plus ordered updates
- `DOC-UC02` [P1] Member trashes and restores a doc (DOC-R06, DOC-R07)
  - Given an active doc, when trashed then restored, then lifecycle returns to active
- `DOC-UC03` [P1] Editor publishes a doc publicly (DOC-R04, DOC-R05)
  - Given a doc with content, when published, then anonymous visitors can read it per the access policy
  - Given an empty doc, when publishing, then it is rejected
- `DOC-UC04` [P2] Manager recovers a doc to a previous timestamp (DOC-R09, DOC-R12)
  - Given a history entry, when recovering, then the current blob is archived and the doc reverts
- `DOC-UC05` [P2] Member deletes a doc permanently (DOC-R06, DOC-R08)
  - Given a deleted doc, when deletion is reapplied, then it requires sync permission

## permissions (PER) - Per-doc access control: visibility policies, public and member-default roles, explicit doc grants and role resolution.
- **DocAccessPolicy**: workspace_id, doc_id, visibility, public_role, member_default_role, url_preview_enabled, published_at
- **DocGrant**: workspace_id, doc_id, principal_type, principal_id, role, granted_by
- **Visibility**: private, public
- States DocAccessPolicy: private -> public -> private (repeatable)
- `PER-R01` Every doc has an access policy with visibility private or public; public docs expose a public_role to external users.
- `PER-R02` member_default_role defines the minimum doc role granted to workspace members who have no explicit grant.
- `PER-R03` url_preview_enabled controls whether unauthenticated visitors can preview the doc before opening it.
- `PER-R04` Explicit doc grants assign a role per principal (user or group) and override the default resolution.
- `PER-R05` Doc roles rank external(0) < reader(10) < commenter(15) < editor(20) < manager(30) < owner(99); higher rank implies lower permissions.
- `PER-R06` A workspace external role maps to no doc access unless an explicit grant or public policy applies.
- `PER-R07` Only users with doc Users.Manage permission (manager/owner or workspace admin) can change the access policy or grants.
- `PER-R08` Grant changes are keyed by (workspace, doc, principal_type, principal_id) so re-granting updates the role in place.
- `PER-R09` Publishing a doc and making it public are linked: public visibility with external role is the publishable state.
- `PER-R10` Permission checks happen per domain command inside the transaction after locking permission facts, preventing TOCTOU races.
- `PER-R11` Workspace role alone does not grant doc edit; the effective doc role is the max of workspace-implied, member-default and explicit grants.

**Stories:**
- `PER-UC01` [P1] Owner makes a doc public for external readers (PER-R01, PER-R05, PER-R09)
  - Given a private doc, when the policy becomes public with external reader role, then anonymous visitors can read it
- `PER-UC02` [P1] Manager grants a guest editor access to one doc (PER-R04, PER-R08)
  - Given a guest principal, when granted editor on a doc, then they can edit only that doc
- `PER-UC03` [P1] Member relies on member_default_role (PER-R02, PER-R11)
  - Given member_default_role editor, when a member opens the doc, then they can edit without an explicit grant
- `PER-UC04` [P2] Concurrent grant change and command execution (PER-R10)
  - Given a grant being revoked, when a command runs concurrently, then permission facts are locked so the decision is consistent
- `PER-UC05` [P2] External user without grant is denied (PER-R06)
  - Given an external user with no grant on a private doc, when reading, then access is denied

## comments (CMT) - Doc comments and replies with soft delete, resolve flag, mentions and per-recipient notifications.
- **Comment**: id, workspace_id, doc_id, user_id, content, resolved, created_at, updated_at, deleted_at
- **Reply**: id, comment_id, workspace_id, doc_id, user_id, content, created_at, updated_at, deleted_at
- **CommentNotification**: id, user_id, level, type, body
- States Comment: active -> resolved -> active (repeatable) ; active -> deleted
- `CMT-R01` A comment belongs to a doc and stores JSON content plus resolved flag and soft-delete timestamp.
- `CMT-R02` Replies belong to a comment and share the same workspace and doc as their parent.
- `CMT-R03` Creating a comment requires doc Comments.Create permission; content is stored as JSON.
- `CMT-R04` Updating or deleting a comment is allowed for its author or for users with comment moderation permission.
- `CMT-R05` Resolving sets the resolved flag; unresolved and resolved comments remain listed.
- `CMT-R06` Deletion is soft (deleted_at); already-deleted comments cannot be mutated again.
- `CMT-R07` Mutations re-check that the target did not change between locate and lock, failing with comment_target_changed.
- `CMT-R08` Mentions in comment content generate CommentMention notifications in addition to plain Comment notifications.
- `CMT-R09` Comment notifications go to doc grant owners, previous repliers and mentioned users, excluding the sender.
- `CMT-R10` Recipients without doc CommentsRead permission are skipped when dispatching notifications.
- `CMT-R11` A reply notification also notifies the parent comment author.

**Stories:**
- `CMT-UC01` [P1] Member comments on a doc and mentions a colleague (CMT-R03, CMT-R08, CMT-R09)
  - Given a doc the member can comment on, when posting with a mention, then the comment is stored and the mentioned user is notified
- `CMT-UC02` [P1] Author resolves a comment thread (CMT-R05)
  - Given an active comment, when the author resolves it, then resolved becomes true
- `CMT-UC03` [P1] Moderator deletes someone else's comment (CMT-R04, CMT-R06)
  - Given a comment by another user, when a moderator deletes it, then deleted_at is set
- `CMT-UC04` [P2] Member replies to a comment (CMT-R02, CMT-R11)
  - Given a comment, when a member replies, then the reply is stored and the comment author is notified
- `CMT-UC05` [P2] Concurrent mutation of the same comment (CMT-R07)
  - Given a comment being edited concurrently, when ownership changes mid-command, then it fails with comment_target_changed

## Non-functional
- `NF01` Doc content is stored as snapshots plus ordered updates; readers merge updates on top of the latest snapshot, and history archives keep timestamped blobs.
- `NF02` Every domain command runs inside a Postgres transaction that locks workspace storage, doc update rows and permission facts before authorizing, so concurrent commands serialize safely.
- `NF03` Doc updates are validated (size and format) before append; invalid payloads are rejected without touching stored state.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 753aae7 on canary; coverage is partial and focuses on the backend server plus the Rust backend-runtime domain commands.
- `A02` Workspace roles are owner(99), admin(10), collaborator(1) and external(-99); doc roles are external(0), reader(10), commenter(15), editor(20), manager(30), owner(99).
- `A03` Permission decisions for domain commands are owned by the Rust backend runtime; the TypeScript layer forwards actor, workspace and doc context.

## Constraints
- **team**: AFFiNE upstream team (toeverything) and community
- **deadline**: na: open-source workspace released on canary cadence
- **budget_monthly**: na: self-hostable open-source deployment
- **requires_postgres**: True
- **requires_redis**: True
- **infra_allowed**: ['PostgreSQL via Prisma', 'Redis for realtime adapter and caching', 'S3-compatible blob storage', 'Docker Compose self-hosting', 'Kubernetes via upstream Helm chart']
- **infra_forbidden**: ['MongoDB as primary store', 'SQLite-only server persistence', 'serverless-only deployment']

## Technical plan
- **server**: NestJS 11 + GraphQL (Apollo) + Prisma API server (packages/backend/server) with Socket.IO realtime
- **runtime**: Rust backend-runtime exposed to TypeScript as an N-API native module owning domain commands and permission decisions
- **database**: PostgreSQL via Prisma for workspaces, docs metadata, permissions and comments
- **realtime**: Socket.IO with Redis adapter for collaborative doc updates
- **storage**: S3-compatible blob storage for doc snapshots, updates and history blobs
- **frontend**: React web/desktop apps with the BlockSuite editor (packages/frontend)
- `D01` Store doc content as timestamped snapshots plus ordered update blobs that readers merge on top of the latest snapshot
  - because: NF01 makes reads cheap while preserving full update history for sync and undo
  - rejected: single mutable document row rewritten on every keystroke
  - accepted_loss: read path must merge updates and compact snapshots periodically
  - revisit_when: update chains grow long enough to hurt read latency
- `D02` Run every domain command inside a Postgres transaction that locks workspace storage, doc update rows and permission facts before authorizing
  - because: NF02 serializes concurrent commands so permission checks and writes cannot interleave
  - rejected: optimistic locking or check-then-act outside a transaction
  - accepted_loss: lock contention on hot docs; requires careful transaction scoping
  - revisit_when: hot-workspace contention shows up in production metrics
- `D03` Delegate doc and permission domain logic to a Rust backend-runtime behind an N-API boundary
  - because: upstream keeps the command/permission engine in Rust for correctness and shares it across server and tooling
  - rejected: reimplementing domain commands in TypeScript inside the NestJS layer
  - accepted_loss: two languages in the backend and an FFI boundary to maintain
  - revisit_when: the FFI boundary becomes a development bottleneck
- `D04` Validate doc updates for size and format before appending them to the update log
  - because: NF03 rejects malformed payloads before they touch stored state
  - rejected: append-first validation during compaction
  - accepted_loss: validation rules must stay in sync between server and runtime
  - revisit_when: new doc block types need richer validation

## Data model
- **Workspace**: id, sid, name, avatar_key, enable_ai, created_at
- **WorkspaceMember**: id, workspace_id, user_id, role, state, source, created_at
  - workspace_id -> Workspace (many-to-one)
- **WorkspaceInvitation**: id, workspace_id, invitee_email, requested_role, status, source
  - workspace_id -> Workspace (many-to-one)
- **MemberState**: pending, under_review, allocating_seat, need_more_seat, accepted
- **WorkspaceDoc**: workspace_id, doc_id, mode, blocked, title, summary, published_at, lifecycle_state, lifecycle_changed_at
  - workspace_id -> Workspace (many-to-one)
- **DocSnapshot**: workspace_id, guid, blob, timestamp
  - guid -> WorkspaceDoc (many-to-one)
- **DocUpdate**: workspace_id, guid, blob, created_at
  - guid -> WorkspaceDoc (many-to-one)
- **DocHistory**: workspace_id, guid, timestamp, blob, state, expired_at
  - guid -> WorkspaceDoc (many-to-one)
- **DocMode**: page, edgeless
- **DocAccessPolicy**: workspace_id, doc_id, visibility, public_role, member_default_role, url_preview_enabled, published_at
  - workspace_id -> Workspace (many-to-one)
  - doc_id -> WorkspaceDoc (many-to-one)
- **DocGrant**: workspace_id, doc_id, principal_type, principal_id, role, granted_by
  - workspace_id -> Workspace (many-to-one)
  - doc_id -> WorkspaceDoc (many-to-one)
- **Visibility**: private, public
- **Comment**: id, workspace_id, doc_id, user_id, content, resolved, created_at, updated_at, deleted_at
  - workspace_id -> Workspace (many-to-one)
  - doc_id -> WorkspaceDoc (many-to-one)
- **Reply**: id, comment_id, workspace_id, doc_id, user_id, content, created_at, updated_at, deleted_at
  - comment_id -> Comment (many-to-one)
  - doc_id -> WorkspaceDoc (many-to-one)
- **CommentNotification**: id, user_id, level, type, body

## Contracts
- Contract `doc_commands` [http] docs -> permissions -> workspaces (DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R05, DOC-R06, DOC-R07, DOC-R08, DOC-R09, DOC-R10, DOC-R11, DOC-R12, PER-R01, PER-R02)
- Contract `realtime_doc_sync` [event] docs -> permissions -> comments (DOC-R03, DOC-R04, DOC-R05, DOC-R09, DOC-R10, DOC-R11)
  - idempotency: updates carry timestamps; clients dedupe by update id and resync from snapshot on gap
  - on_failure: invalid updates are rejected before append per NF03; clients fall back to snapshot plus replay
- Contract `workspace_membership` [http] workspaces -> permissions -> docs (WS-R01, WS-R02, WS-R03, WS-R04, WS-R05, WS-R06, WS-R07, WS-R08, WS-R09, WS-R10, WS-R11, WS-R12, PER-R03, PER-R04)
- Contract `comment_threads` [http] comments -> docs -> permissions (CMT-R01, CMT-R02, CMT-R03, CMT-R04, CMT-R05, CMT-R06, CMT-R07, CMT-R08, CMT-R09, CMT-R10, CMT-R11, PER-R05, PER-R06)
- Contract `permission_evaluation` [http] permissions -> docs -> workspaces -> comments (PER-R01, PER-R02, PER-R03, PER-R04, PER-R05, PER-R06, PER-R07, PER-R08, PER-R09, PER-R10, PER-R11, DOC-R12)

---
Gate status: OK
