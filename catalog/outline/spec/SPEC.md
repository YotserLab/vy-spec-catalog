# Spec (generated; do not edit)

**Team knowledge base where members write nested documents inside collections and control access through permissions and public share links.**  (size M)

**Users:** admin: Team administrator with full access to all collections and workspace settings; member: Regular team member who creates and edits documents in permitted collections; viewer: Read-only team member who cannot create or edit content; guest: External user with access only to collections they were explicitly invited to; visitor: Anonymous person opening a public share link without an account

**Scope:** document lifecycle: drafts, publishing, nesting, revisions, archive and deletion; collections as permission boundaries with private and personal spaces; membership-based permissions read, read_write and admin; public share links with revocation, expiration and child documents

**Out of scope:** authentication providers, SSO and user provisioning; real-time collaborative editing internals (Y.js); comments, reactions and notifications; integrations, embeds and the plugin system; import/export pipelines and file operations

## documents (DOC) - Collaborative documents with draft and published states, tree nesting inside collections, revisions and archival.
- **Document**: id, urlId, title, content, text, revisionCount, publishedAt, archivedAt, deletedAt, parentDocumentId, collectionId, template, templateId, fullWidth, collaboratorIds, previousTitles, lastModifiedById, createdById, teamId, createdAt, updatedAt
- **Revision**: id, documentId, title, text, createdAt, userId
- States Document: draft -> published -> archived | deleted (draft means publishedAt is null; restoring from archive or trash returns to published)
- `DOC-R01` A document is a draft exactly when publishedAt is null; drafts are visible only to their creator and are not shared through the collection.
- `DOC-R02` Only users who are neither guests nor viewers may create documents; viewers are read-only across the whole team.
- `DOC-R03` A document cannot be nested inside itself or inside any of its own descendants; violations are rejected as infinite loop validation errors.
- `DOC-R04` Every update increments revisionCount by one and adds the last modifying user to collaboratorIds without duplicates.
- `DOC-R05` Previous titles are accumulated in a previousTitles list so old links and searches keep resolving after renames.
- `DOC-R06` Documents without a collection or in archived state never appear in the collection navigation structure; templates, drafts and archived documents are excluded from it.
- `DOC-R07` Updating requires read access plus write-level permission - either document membership with read_write or admin, collection write permission, or being the creator of a draft.
- `DOC-R08` Reading a non-draft document is allowed when the user can read the parent collection or has explicit document membership; reading a draft requires being its creator.
- `DOC-R09` Guests may list revisions and views of a document only when they have update permission on it, while non-guests only need read access.
- `DOC-R10` Downloading or exporting a document requires read access and is forbidden for guests and viewers unless the team enables the viewers-can-export preference.
- `DOC-R11` Documents are soft deleted with deletedAt and archived with archivedAt; active means neither archived nor deleted.
- `DOC-R12` The untitled document display title falls back to the literal string Untitled when title is empty.

**Stories:**
- `DOC-UC01` [P1] Member drafts a document and publishes it into a collection (DOC-R01, DOC-R02, DOC-R08)
  - Given a new document never published, when listed in the collection, then only the creator sees it
  - Given the member publishes, when others read the collection, then the document appears to anyone with collection read access
- `DOC-UC02` [P1] Member nests documents in a hierarchy (DOC-R03, DOC-R06)
  - Given documents A and child B, when the member tries to move A under B, then it is rejected as an infinite loop
  - Given a published nested document, when the collection structure loads, then it appears under its parent
- `DOC-UC03` [P1] Collaborators edit and revisions accumulate (DOC-R04, DOC-R07)
  - Given two sequential edits, when saved, then revisionCount increases by two and both editors are collaborators
  - Given a user with only read membership, when updating, then the write is denied
- `DOC-UC04` [P2] Member renames a document and old links still work (DOC-R05)
  - Given a renamed document, when resolving the old title, then previousTitles contains it
- `DOC-UC05` [P2] Viewer tries to export a document (DOC-R10)
  - Given a viewer without the export preference, when downloading, then it is forbidden
  - Given the team enables viewer export, when the viewer downloads, then it succeeds
- `DOC-UC06` [P3] Member archives and restores a document (DOC-R06, DOC-R11)
  - Given an archived document, when the collection structure loads, then the document is absent

## collections (COL) - Collections group documents into permissioned spaces with membership-based access levels.
- **Collection**: id, urlId, name, content, description, icon, color, index, permission, sharing, commenting, templateManagement, sort, documentStructure, ownerId, archivedAt, deletedAt, teamId
- **CollectionMembership**: id, collectionId, userId, permission
- **CollectionGroupMembership**: id, collectionId, groupId, permission
- States Collection: active -> archived | deleted (active means neither archivedAt nor deletedAt is set)
- `COL-R01` Collection membership permission is exactly one of read, read_write or admin; a null collection permission means the collection is open to the whole team.
- `COL-R02` A private collection or any collection for a guest requires an explicit membership to be readable; open collections are readable by all non-guest team members.
- `COL-R03` Team admins can read every collection regardless of privacy or membership.
- `COL-R04` Personal collections are readable only by their owner, cannot be renamed and must stay private forever.
- `COL-R05` Creating collections requires being neither guest nor viewer, and either being a team admin or the team allowing member collection creation.
- `COL-R06` Moving a collection between workspaces sections requires team admin and an active non-personal collection.
- `COL-R07` Changing collection permission or the sharing flag emits a permission_changed event used to cascade access updates.
- `COL-R08` Collection index values are kept unique per team by resolving collisions on update or unarchiving.
- `COL-R09` The collection sort order is validated to be exactly a field of title or index with direction asc or desc.
- `COL-R10` Template management inside a collection requires at least read_write permission, defaulting to admin.
- `COL-R11` Commenting can be disabled per collection, which overrides team-level commenting permissions for its documents.
- `COL-R12` Importing collections is restricted to team admins.

**Stories:**
- `COL-UC01` [P1] Member creates a private collection for a project (COL-R01, COL-R02, COL-R05)
  - Given member creation allowed, when the member creates a private collection, then non-invited members cannot read it
  - Given a team admin, when they open the collection, then they can read it despite no membership
- `COL-UC02` [P1] Guests access only explicitly shared collections (COL-R02)
  - Given an open collection, when a guest reads it without membership, then access is denied
  - Given a guest with read membership, when reading, then access is granted
- `COL-UC03` [P1] Personal documents space stays private (COL-R04)
  - Given a personal collection, when renaming is attempted, then it is rejected
  - Given a personal collection, when making it non-private is attempted, then it is rejected
- `COL-UC04` [P2] Admin tightens a collection from open to private (COL-R01, COL-R07)
  - Given an open collection, when permission becomes read_write, then a permission_changed event is emitted and non-members lose access
- `COL-UC05` [P2] Collection indexes stay unique after unarchiving (COL-R08)
  - Given two collections with colliding indexes after restore, when unarchived, then the collision is resolved
- `COL-UC06` [P3] Collection ordering is configured (COL-R09)
  - Given a sort object with an invalid field, when saving, then validation rejects it

## shares (SHR) - Public share links exposing documents or collections to anonymous visitors with revocation and expiration.
- **Share**: id, urlId, published, includeChildDocuments, revokedAt, revokedById, expiresAt, lastAccessedAt, views, domain, allowIndexing, allowSubscriptions, showLastUpdated, showTOC, title, iconUrl, documentId, collectionId, teamId, userId
- States Share: active -> revoked | expired (revoked is terminal and manual; expired happens automatically when expiresAt passes)
- `SHR-R01` A public share is accessible only when it is published, not revoked and not expired; all three conditions are enforced when resolving share links.
- `SHR-R02` A share with expiresAt in the past is expired and stops resolving even if still published.
- `SHR-R03` Revocation records revokedAt and the revoking user; revoked shares never resolve again.
- `SHR-R04` When includeChildDocuments is enabled the share exposes the whole subtree of nested documents below the shared document.
- `SHR-R05` Each share access increments a total views counter and updates lastAccessedAt.
- `SHR-R06` Custom share domains must be valid fully qualified domain names, are lowercased and unique, and cannot collide with a team domain already in use.
- `SHR-R07` The share urlId must be alphanumeric with dashes only and serves as the public path segment, falling back to the share id when absent.
- `SHR-R08` Search engine indexing of shared content is opt-in through allowIndexing which defaults to false.
- `SHR-R09` Sharing a document requires the document to be active and the actor to have sharing permission inherited from its collection, or update permission when the document has no collection.
- `SHR-R10` Sharing is forbidden entirely for guests regardless of membership level.

**Stories:**
- `SHR-UC01` [P1] Member publishes a public link for a document (SHR-R01, SHR-R07, SHR-R09)
  - Given sharing permission, when the member publishes, then anonymous visitors can open the share url
  - Given an unpublished share, when a visitor opens it, then resolution fails
- `SHR-UC02` [P1] Member revokes a leaked share link (SHR-R03)
  - Given a revoked share, when a visitor opens the link, then access is denied and the revoker is recorded
- `SHR-UC03` [P1] Time-boxed share expires automatically (SHR-R02)
  - Given expiresAt yesterday, when a visitor opens the link, then access is denied without any manual revocation
- `SHR-UC04` [P2] Whole document tree is shared with child documents (SHR-R04)
  - Given includeChildDocuments enabled, when a visitor opens a child path, then the nested document resolves
  - Given includeChildDocuments disabled, when opening a child path, then access is denied
- `SHR-UC05` [P2] Team puts shared content on a custom domain (SHR-R06)
  - Given a domain already used by a team, when configuring the share domain, then validation rejects it as already in use
- `SHR-UC06` [P3] Visitor accesses increase the counter (SHR-R05)
  - Given two visitor accesses, when the share is inspected, then views incremented by two and lastAccessedAt is fresh

## Non-functional
- `NF01` All authorization is evaluated server-side with cancan-style policies per ability; hiding UI elements is never the only enforcement.
- `NF02` Documents and collections are soft deleted and archived through timestamps rather than hard deletion.
- `NF03` Every document edit increments a monotonic revision counter and unions the editor into the collaborator list.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 31ce117 on main; coverage is partial (documents, collections, sharing permissions).
- `A02` Team preference flags are treated as booleans gating behavior without modelling the preferences system itself.

## Constraints
- **team**: na: upstream open-source project with no fixed delivery team
- **deadline**: na: rolling upstream release cadence
- **budget_monthly**: na: self-hosted; infrastructure cost borne by the deployer
- **infra_allowed**: ['node.js API process plus separate React web/desktop clients', 'postgresql', 'redis for cache and Bull background queues', 's3-compatible object storage for attachments', 'smtp for transactional email', 'optional oidc/sso provider', 'docker compose deployment']
- **infra_forbidden**: ['mandatory kubernetes', 'mandatory elasticsearch or external search service', 'mandatory websocket collab server for core document CRUD']

## Technical plan
- **api**: Node.js Koa REST API with Sequelize ORM against PostgreSQL
- **frontend**: React SPA served as web app plus desktop/mobile clients consuming the same API
- **database**: PostgreSQL
- **cache_queue**: Redis for caching and Bull background job queues
- **storage**: S3-compatible object storage for attachments
- **realtime**: websocket/Yjs channel for collaborative editing (outside extraction scope)
- **mail**: SMTP for transactional email notifications
- `D01` Collections as the permission boundary with membership join tables
  - because: NF01 requires server-side cancan-style policy checks; collections and their memberships are the unit of access
  - rejected: per-document ACLs or folder-only permissions
  - accepted_loss: fine-grained sharing requires collection-level moves
  - revisit_when: per-document permissions become a product requirement
- `D02` Soft delete and archive via timestamp columns
  - because: NF02 requires recoverable deletion and archival semantics
  - rejected: hard deletes with separate recycle-bin service
  - accepted_loss: queries must always filter deletedAt/archivedAt
  - revisit_when: storage growth from soft-deleted rows becomes a problem
- `D03` Monotonic revision counter plus collaborator union on every edit
  - because: NF03 defines revisionCount increments and collaboratorIds union as the edit contract
  - rejected: revision-only history without a live counter
  - accepted_loss: every save writes a Revision row
  - revisit_when: edit frequency makes revision storage cost dominate
- `D04` Share links as first-class revocable tokens with expiry and scope flags
  - because: visitor access without accounts needs revocation, expiration and child-document control
  - rejected: unlisted public URLs or per-document ad-hoc tokens
  - accepted_loss: share state is another entity to keep consistent
  - revisit_when: share analytics or finer scopes are required
- `D05` PostgreSQL + Sequelize with Redis for cache and Bull queues
  - because: matches the upstream stack and keeps a single relational source of truth
  - rejected: document database or embedded queue
  - accepted_loss: operational footprint of Postgres plus Redis
  - revisit_when: constraints forbid running Redis alongside Postgres

## Data model
- **Collection**: id, urlId, name, content, description, icon, color, index, permission, sharing, commenting, templateManagement, sort, documentStructure, ownerId, archivedAt, deletedAt, teamId
  - collectionId -> CollectionMembership (one-to-many)
  - collectionId -> CollectionGroupMembership (one-to-many)
  - collectionId -> Document (one-to-many)
  - collectionId -> Share (one-to-many)
- **CollectionMembership**: id, collectionId, userId, permission
  - collectionId -> Collection (many-to-one)
- **CollectionGroupMembership**: id, collectionId, groupId, permission
  - collectionId -> Collection (many-to-one)
- **Document**: id, urlId, title, content, text, revisionCount, publishedAt, archivedAt, deletedAt, parentDocumentId, collectionId, template, templateId, fullWidth, collaboratorIds, previousTitles, lastModifiedById, createdById, teamId, createdAt, updatedAt
  - collectionId -> Collection (many-to-one)
  - parentDocumentId -> Document (many-to-one)
  - templateId -> Document (many-to-one)
  - documentId -> Revision (one-to-many)
  - documentId -> Share (one-to-many)
- **Revision**: id, documentId, title, text, createdAt, userId
  - documentId -> Document (many-to-one)
- **Share**: id, urlId, published, includeChildDocuments, revokedAt, revokedById, expiresAt, lastAccessedAt, views, domain, allowIndexing, allowSubscriptions, showLastUpdated, showTOC, title, iconUrl, documentId, collectionId, teamId, userId
  - documentId -> Document (many-to-one)
  - collectionId -> Collection (many-to-one)

## Contracts
- Contract `rest_api` [http] documents -> collections -> shares -> Web client -> Desktop app (DOC-R01, DOC-R04, COL-R03)
  - idempotency: document updates are optimistic-concurrency saves; retries return the same revision
- Contract `share_link_access` [http] shares -> documents -> Visitor browser (SHR-R02, SHR-R05, DOC-R08)
  - idempotency: read-only public resolution; revocation and expiry checked on every access
- Contract `collection_permission_check` [http] collections -> documents (COL-R05, COL-R08, DOC-R02)
  - idempotency: pure policy evaluation per request per NF01
- Contract `background_tasks` [job] collections -> Redis (Bull queue) (COL-R10, DOC-R06)
  - idempotency: jobs keyed by entity id; re-enqueue is deduplicated by queue state
  - on_failure: failed jobs retried by Bull with backoff; poison jobs land in failed set for inspection
- Contract `notification_email` [job] documents -> SMTP server (DOC-R07)
  - idempotency: one notification per event id; retries do not duplicate sends
  - on_failure: send failure retried by queue; persistent failure logged without blocking the edit

---
Gate status: OK
