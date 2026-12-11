# Spec (generated; do not edit)

**Collaborative wiki where workspace members organize nested pages inside permissioned spaces and share them internally or publicly.**  (size M)

**Users:** owner: Workspace owner with full control including workspace deletion; admin: Workspace admin with owner-like powers except deleting the workspace; member: Workspace member who joins spaces and writes pages according to space roles; visitor: Anonymous person opening a public share link

**Scope:** spaces as permissioned containers with open and private visibility; space membership roles admin, writer and reader including group memberships; nested pages with fractional ordering, soft deletion, locking and history; page-level access restrictions cascading to descendants; public share links with optional subpages

**Out of scope:** authentication, SSO, MFA and workspace invitations; real-time collaboration protocol internals (Y.js synchronization); comments, notifications and watchers mechanics; AI chat, embeddings and search indexing internals; attachments, imports and exports

## spaces (SPC) - Spaces group pages under a shared permission boundary with open or private visibility and role-based membership.
- **Space**: id, name, description, slug, logo, visibility, defaultRole, creatorId, workspaceId, createdAt, updatedAt, deletedAt
- **SpaceMember**: id, userId, groupId, spaceId, role, addedById, createdAt
- States Space: active -> deleted (soft deleted with deletedAt; no archival state)
- `SPC-R01` Space membership role is exactly one of admin, writer or reader; space admins manage settings, members, pages and shares, writers manage pages and shares but only read settings and members, readers can only read.
- `SPC-R02` When a user has multiple memberships in a space (direct plus groups), the highest role wins.
- `SPC-R03` A user with no membership in a space gets no abilities at all; permission checks throw not found for the space.
- `SPC-R04` Space visibility is open or private; open spaces are visible and joinable by any workspace member while private spaces are visible only to added members.
- `SPC-R05` The space slug is unique per workspace.
- `SPC-R06` New members join an open space with the space default role, which defaults to writer.
- `SPC-R07` Workspace user roles are owner, admin and member; admins have owner-like powers except deleting the workspace.
- `SPC-R08` Space membership can be granted to individual users or to groups, with group members inheriting the group role.

**Stories:**
- `SPC-UC01` [P1] Member creates a private space for a team (SPC-R04, SPC-R05, SPC-R06)
  - Given a private space, when a non-member workspace user lists spaces, then the space is invisible
  - Given a duplicate slug in the workspace, when creating, then uniqueness rejects it
- `SPC-UC02` [P1] User permissions derive from their highest role (SPC-R01, SPC-R02, SPC-R03)
  - Given a user who is reader directly but writer through a group, when abilities are computed, then they can manage pages
  - Given a user with no membership, when accessing the space, then the permission lookup fails as not found
- `SPC-UC03` [P1] Reader cannot edit pages in the space (SPC-R01)
  - Given a reader member, when editing a page, then the ability check denies it
  - Given a writer member, when editing a page, then it is allowed
- `SPC-UC04` [P2] Members self-join an open space (SPC-R04, SPC-R06)
  - Given an open space with default role writer, when a workspace member joins, then they become a writer
- `SPC-UC05` [P2] Group membership grants space access at scale (SPC-R08)
  - Given a group added as reader, when a group member opens the space, then they inherit reader abilities

## pages (PAG) - Nested wiki pages with fractional ordering, collaborative content, soft deletion, locking and per-page restrictions.
- **Page**: id, slugId, title, icon, coverPhoto, position, content, ydoc, textContent, parentPageId, spaceId, creatorId, lastUpdatedById, deletedById, isLocked, createdAt, updatedAt, deletedAt
- **PageHistory**: id, pageId, content, title, version, lastUpdatedById, createdAt
- **PagePermission**: id, pageId, userId, groupId, role, addedById
- States Page: active -> locked | trashed (locked blocks editing while active; trashed is soft deleted and restorable)
- `PAG-R01` Page position is a fractional-index string generated with jitter; the first page in a scope gets position a0 and each new page is appended after the current maximum using collation-C ordering.
- `PAG-R02` Positions are scoped per parent page - siblings under the same parent or root pages share one ordering sequence.
- `PAG-R03` The parent page of a new page must exist, not be deleted and belong to the same space, otherwise creation fails as not found.
- `PAG-R04` Every page has a slugId unique across the whole workspace-independent installation, used in public URLs instead of the uuid.
- `PAG-R05` Pages store three forms of content - the ProseMirror JSON document, a binary Yjs document for collaboration and extracted plain text feeding the full-text search vector.
- `PAG-R06` Deleting a page soft deletes it with deletedAt and records the deleting user; child pages cascade with it.
- `PAG-R07` Moving a page carries along its trashed descendants, which keep their own parents inside the moved subtree.
- `PAG-R08` The page creator is automatically added as a watcher of the new page.
- `PAG-R09` A page can be access-restricted to specific users and groups with reader or writer roles; writers of a restricted page can add new users to its permission list.
- `PAG-R10` Restrictions cascade - accessing a page requires permission on every restricted ancestor, and restricting a page copies the restriction to descendants without their own.
- `PAG-R11` Page permission roles are reader (view content and descendants) and writer (edit content, descendants and manage permission membership).
- `PAG-R12` Every content edit is versioned into the page history table.

**Stories:**
- `PAG-UC01` [P1] Member creates a nested page in a space (PAG-R01, PAG-R02, PAG-R03, PAG-R08)
  - Given an empty space, when the first page is created, then its position is a0
  - Given a parent in another space, when creating a child, then creation fails as not found
- `PAG-UC02` [P1] Members reorder pages without renumbering (PAG-R01, PAG-R02)
  - Given pages a0 and a1, when a page is inserted between them, then it receives a fractional key sorting between the two
- `PAG-UC03` [P1] Member trashes a page tree and restores it (PAG-R06, PAG-R07)
  - Given a page with children, when trashed, then the children are soft deleted with it
- `PAG-UC04` [P1] Confidential page is restricted to two users (PAG-R09, PAG-R10, PAG-R11)
  - Given a restricted page, when an unlisted member opens it, then access is denied
  - Given a restricted parent, when a child is created, then the child inherits the restriction
- `PAG-UC05` [P2] Editors keep full history of page edits (PAG-R12, PAG-R05)
  - Given three sequential edits, when history is listed, then three versions exist
- `PAG-UC06` [P3] Writer of restricted page delegates access (PAG-R11)
  - Given a writer on a restricted page, when adding a reader, then the new user can view the page and its descendants

## sharing (SHR) - Public share links exposing pages and optionally their subpages to anonymous visitors.
- **Share**: id, pageId, spaceId, workspaceId, includeSubPages, createdById, createdAt
- States Share: active -> deleted (no expiration or revocation states; deletion is the only terminal transition)
- `SHR-R01` Creating or managing shares requires the share ability of the space, held by writers and admins but not readers.
- `SHR-R02` A share optionally includes subpages; when enabled the public tree exposes the page plus its descendants.
- `SHR-R03` Descendants under a restricted ancestor are excluded from the shared tree even when includeSubPages is enabled.
- `SHR-R04` Resolving a share whose page has any restricted ancestor returns not found, as if the share did not exist.
- `SHR-R05` The share listing of a user only shows shares for pages the user can currently access; losing page access hides the share from their list.
- `SHR-R06` Shares are addressed by their public id and do not expire automatically; deleting the share is the only way to disable it.
- `SHR-R07` Shared pages resolve through the workspace of the share; a share id from another workspace returns not found.

**Stories:**
- `SHR-UC01` [P1] Writer publishes a public link to a page tree (SHR-R01, SHR-R02)
  - Given includeSubPages enabled, when a visitor opens the share, then the page and descendants render
  - Given a reader member, when creating a share, then it is denied
- `SHR-UC02` [P1] Restriction protects shared content retroactively (SHR-R04)
  - Given a shared page later placed under a restricted parent, when a visitor opens the share, then it returns not found
- `SHR-UC03` [P2] Restricted children never leak through public trees (SHR-R03)
  - Given a tree with one restricted child, when the public tree is fetched, then the restricted subtree is absent
- `SHR-UC04` [P2] Member loses access and their share list shrinks (SHR-R05)
  - Given a user removed from a restricted page, when listing shares, then shares of that page no longer appear
- `SHR-UC05` [P3] Cross-workspace share probing fails (SHR-R07)
  - Given a share id from workspace A, when resolved in workspace B, then it returns not found

## Non-functional
- `NF01` All ids are UUID v7 generated by the database, making them time-ordered without coordination.
- `NF02` Pages and spaces are soft deleted with deleted_at timestamps; hard deletion is reserved for trash cleanup jobs.
- `NF03` Page permissions are evaluated with CASL abilities derived from the highest space role held by the user through any membership.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 9974682 on main; coverage is partial (spaces, pages, collaboration permissions).
- `A02` Collaboration awareness and conflict resolution are out of scope; only the persistence effects of collaborative editing are described.

## Constraints
- **team**: na: upstream open-source project (docmost/docmost); no single delivery team
- **deadline**: na: upstream open-source project; no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infra
- **infra_allowed**: ['node.js runtime (nestjs server, react client)', 'postgresql database', 'redis for cache, throttling and socket.io pub/sub', 'docker / docker-compose deployment']
- **infra_forbidden**: []

## Technical plan
- **backend**: NestJS server (apps/server) with Kysely query builder over postgres.js
- **database**: PostgreSQL with UUID v7 keys generated by the database (NF01)
- **realtime**: socket.io with Redis adapter plus Y.js CRDT documents stored in page.ydoc
- **cache_queue**: Redis (ioredis) for throttling, sessions and pub/sub fan-out
- **frontend**: React SPA (apps/client, out of spec scope)
- `D01` Store page content as Y.js binary updates in page.ydoc plus relational metadata columns
  - because: Real-time collaborative editing needs CRDT merge semantics; relational columns keep listing, ordering and permissions queryable
  - rejected: Plain-text/markdown content column as the source of truth
  - accepted_loss: Page history is snapshot-based, not per-keystroke; conflicts resolve via CRDT not UI
  - revisit_when: Offline-first or granular per-operation history becomes a requirement
- `D02` UUID v7 primary keys generated by the database
  - because: Time-ordered ids remove coordination and make pagination/index locality natural (NF01)
  - rejected: UUID v4 or integer autoincrement keys
  - accepted_loss: Ids are not gapless; exposing them reveals creation order
  - revisit_when: never expected; id format is already public API surface
- `D03` Kysely query builder with kysely-codegen generated types instead of a full ORM
  - because: Explicit SQL keeps complex page-tree and permission queries readable while generated types keep them safe
  - rejected: TypeORM/Prisma-style active-record ORM
  - accepted_loss: No lazy relations or identity map; joins must be written explicitly
  - revisit_when: Query complexity outgrows hand-written Kysely across the codebase
- `D04` CASL abilities derived from the highest space role held via any membership (user or group)
  - because: Permission checks must be cheap and consistent; resolving the max role once per request avoids per-page re-evaluation (NF03)
  - rejected: Per-page permission rows as the only source of truth
  - accepted_loss: PagePermission rows only matter for exceptions below the space role
  - revisit_when: Fine-grained per-page grants need first-class UX

## Data model
- **Space**: id, name, description, slug, logo, visibility, defaultRole, creatorId, workspaceId, createdAt, updatedAt, deletedAt
  - spaceId -> SpaceMember (one-to-many)
  - spaceId -> Page (one-to-many)
  - spaceId -> Share (one-to-many)
- **SpaceMember**: id, userId, groupId, spaceId, role, addedById, createdAt
  - spaceId -> Space (many-to-one)
- **Page**: id, slugId, title, icon, coverPhoto, position, content, ydoc, textContent, parentPageId, spaceId, creatorId, lastUpdatedById, deletedById, isLocked, createdAt, updatedAt, deletedAt
  - spaceId -> Space (many-to-one)
  - parentPageId -> Page (many-to-one)
  - parentPageId -> Page (one-to-many)
  - pageId -> PageHistory (one-to-many)
  - pageId -> PagePermission (one-to-many)
  - pageId -> Share (one-to-many)
- **PageHistory**: id, pageId, content, title, version, lastUpdatedById, createdAt
  - pageId -> Page (many-to-one)
- **PagePermission**: id, pageId, userId, groupId, role, addedById
  - pageId -> Page (many-to-one)
- **Share**: id, pageId, spaceId, workspaceId, includeSubPages, createdById, createdAt
  - pageId -> Page (many-to-one)
  - spaceId -> Space (many-to-one)

## Contracts
- Contract `wiki_http_api` [http] pages -> spaces (PAG-R01, PAG-R02, PAG-R04, SPC-R01)
  - idempotency: GET reads are side-effect free; page mutations are upserts by id; deletes are soft deletes
  - on_failure: na: synchronous request/response
- Contract `public_share_links` [http] sharing -> anonymous visitors (SHR-R01, SHR-R02, SHR-R05)
  - idempotency: share links are read-only tokens; includeSubPages widens the visible subtree
  - on_failure: na: synchronous request/response
- Contract `realtime_collaboration` [event] pages -> yjs clients (PAG-R05, PAG-R06)
  - idempotency: CRDT updates merge idempotently by client id; persisted ydoc snapshots are versioned
  - on_failure: na: ephemeral realtime state; durability comes from debounced ydoc persistence
- Contract `trash_cleanup` [job] pages -> background worker (PAG-R10, PAG-R11)
  - idempotency: hard delete only after soft-deleted retention window; reruns skip already-purged rows
  - on_failure: failed purge retries next run; soft-deleted rows are retained until success

---
Gate status: OK
