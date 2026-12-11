# Spec (generated; do not edit)

**Collaborative rich-text document platform where folders of documents are shared through role-based accesses and public links, edited in real time by a Yjs collaboration server.**  (size M)

**Users:** owner: Document owner or administrator with privileged rights (delete, share, manage links) on a document tree; collaborator: Authenticated user holding a reader, commenter, editor or administrator role on a document through a direct or team access; anonymous: Unauthenticated visitor reaching a document through its link configuration

**Scope:** document tree hierarchy, creation (empty or from uploaded file), soft delete, restore and duplication; access control: per-user and per-team roles, link reach/role, invitations, ask-for-access and leave; discussions: threads, comments, reactions and user mentions with email notification; attachments upload to object storage with malware scanning and permission-checked delivery; full-text search through an optional indexer with a database fallback; collaboration server integration: Yjs document rooms, access re-checks, connection resets and history bounds

**Out of scope:** frontend editor UI, BlockNote blocks, offline service worker and i18n screens; authentication provider (OIDC/Keycloak) and user profile administration; external REST API for third parties and API key management; AI proxy/transform/translate features and CORS proxy; y-provider conversion service internals and block-note export internals (PDF/DOCX/ODT); metrics, Sentry, load-test tooling and Helm/operations configuration; yhub persistence internals, Redis streams compaction and S3 blob storage

## documents (DOC) - Document tree nodes (folders and documents) - creation, soft delete/restore with retention cutoff, moves that change permission scope, duplication and favorites.
- **Document**: id, title, excerpt, path, depth, numchild, link_reach, link_role, creator, deleted_at, ancestors_deleted_at, has_deleted_children, duplicated_from, attachments, created_at, updated_at
- States Document: active -> trashed -> restored | unrecoverable
- `DOC-R01` Every document creation is a root node and its creator is granted an owner access in the same transaction.
- `DOC-R02` Deleting a document is a soft delete that stamps deleted_at on it and ancestors_deleted_at on all descendants without their own deletion.
- `DOC-R03` A document under a deleted ancestor shows ancestors_deleted_at while keeping deleted_at null; it stays individually restorable.
- `DOC-R04` A non-privileged user may only delete a document when they can create children on it and it has no live children.
- `DOC-R05` A document deleted longer than the trashbin cutoff (default 30 days) cannot be restored and is only removable by the operations clean command.
- `DOC-R06` Restoring a document clears its deletion, restores ancestors_deleted_at from the oldest deleted ancestor and revives only descendants deleted with it.
- `DOC-R07` Moving a document to its own descendant is rejected.
- `DOC-R08` Moving a document that changes its permission scope (it is a root, leaves its tree or is promoted to root) requires owner role and wipes its direct accesses and pending invitations.
- `DOC-R09` When a scope-changing move would leave the moved tree without an owner, the owners of the former root are re-granted owner on it.
- `DOC-R10` Duplicating a document optionally replicates descendants and, for privileged users, copies direct accesses excluding the duplicator; the copy never inherits the source tree scope.
- `DOC-R11` The title of a duplicated root ends with a copy marker, truncated with an ellipsis to stay within the title length limit; descendants keep their titles.
- `DOC-R12` Duplicated documents are created without attachments; attachments are re-linked only from the content copied by the collaboration server.
- `DOC-R13` A document can be marked favorite once per user; favorites list only returns documents the user can read.
- `DOC-R14` The tree path uses fixed-width alphanumeric segments and sibling creation retries on path collisions so concurrent creations never fail.
- `DOC-R15` Hard deletion of a document purges its collaboration room, access rows, threads, invitations and stored objects through the operations command.

**Stories:**
- `DOC-UC01` [P1] User creates a document and organizes it in the tree (DOC-R01, DOC-R14)
  - Given an authenticated user, when they create a document, then it becomes a root node and they hold the owner role on it
  - Given two users creating siblings concurrently, when both submit, then both documents are created with distinct paths
- `DOC-UC02` [P1] User deletes a document with children and restores it from the trashbin (DOC-R02, DOC-R03, DOC-R05, DOC-R06)
  - Given a document with descendants, when an owner deletes it, then the document and all descendants are marked deleted
  - Given a document deleted 10 days ago, when an owner restores it, then it and its co-deleted descendants become active again
  - Given a document deleted longer than the cutoff, when an owner tries to restore it, then the restore is rejected
- `DOC-UC03` [P2] Owner moves a document to another location (DOC-R07, DOC-R08, DOC-R09)
  - Given a document, when a user tries to move it under its own descendant, then the move is rejected
  - Given a document with direct accesses, when an owner moves it to another tree, then its accesses and invitations are wiped
  - Given a moved tree that would lose all owners, when the move completes, then the former root owners keep owner on it
- `DOC-UC04` [P2] User duplicates a shared document (DOC-R10, DOC-R11, DOC-R12)
  - Given a document with descendants, when a privileged user duplicates it with descendants and accesses, then a copy tree is created with the same direct accesses minus the duplicator
  - Given a long titled document, when it is duplicated, then the copy title ends with the copy marker within the length limit
- `DOC-UC05` [P3] User favorites documents for quick access (DOC-R13)
  - Given a readable document, when the user favorites it, then it appears in their favorites list
  - Given a document the user cannot read, when they request favorites, then it is not listed

## sharing (SHR) - Access control for documents - per-user and per-team roles inherited through the tree, link reach/role configuration, invitations, ask-for-access requests and leaving.
- **DocumentAccess**: id, document, user, team, role, created_at, updated_at
- **Invitation**: id, document, email, role, issuer, created_at
- **DocumentAskForAccess**: id, document, user, role, created_at
- **LinkTrace**: id, document, user
- States Invitation: pending -> accepted_or_deleted | expired
- States DocumentAskForAccess: pending -> accepted_or_deleted
- `SHR-R01` A document access targets exactly one of a user or a team, never both and never neither.
- `SHR-R02` A user cannot hold two accesses on the same document and a team cannot hold two accesses on the same document.
- `SHR-R03` The effective role of a user on a document is the highest role among their direct and team accesses on the document and on all its ancestors.
- `SHR-R04` Roles are ordered reader < commenter < editor < administrator < owner; only an owner may grant or change the owner role.
- `SHR-R05` Link reach is restricted, authenticated or public; the effective link definition of a document is the highest reach among its ancestors combined with the highest role at that reach.
- `SHR-R06` A document's own link configuration can only be changed by owners and administrators and only within the options its ancestors allow.
- `SHR-R07` Public reach grants the link role to anonymous visitors; authenticated reach grants it only to logged-in users; restricted reach grants nothing by link.
- `SHR-R08` A user reaching a document only through a link has no access row; when they open it authenticated, a link trace records the visit so the document appears in their list and they can leave it.
- `SHR-R09` Creating a child document requires a real access with at least editor role on the tree; a link-granted role alone is not enough.
- `SHR-R10` An invitation targets a unique email per document, is valid for 7 days and is rejected when the email already belongs to a registered user.
- `SHR-R11` Only owners and administrators manage accesses and invitations; owner invitations can only be managed by owners.
- `SHR-R12` An ask-for-access request is unique per user and document; accepting it grants a role strictly above the requester's current role and never lowers an existing role.
- `SHR-R13` When an access covering a pending request is granted, the request is deleted automatically.
- `SHR-R14` Leaving a document deletes the user's accesses and link traces on the document and all its descendants.
- `SHR-R15` Granting or changing an access sends an invitation email to the target user in their language.

**Stories:**
- `SHR-UC01` [P1] Owner shares a document with a collaborator (SHR-R01, SHR-R02, SHR-R04, SHR-R11, SHR-R15)
  - Given a document, when an owner grants editor role to a user, then an access row is created and the user is emailed
  - Given a non-owner collaborator, when they try to grant access, then the request is denied
  - Given a document, when an owner tries to create two accesses for the same user, then the second is rejected
- `SHR-UC02` [P1] Owner configures a public link on a document (SHR-R05, SHR-R06, SHR-R07)
  - Given a restricted document, when an owner sets public reach with editor role, then anonymous visitors can read and edit it
  - Given an ancestor with restricted reach, when a child tries to set public reach, then the option is not offered
- `SHR-UC03` [P2] User without access requests access to a document (SHR-R12, SHR-R13)
  - Given a user without access, when they ask for access, then a pending request is created
  - Given a pending request, when an admin accepts it with editor role, then the user gets editor access and the request is consumed
  - Given a user who already has editor access and an old reader request, when it is accepted, then their role is not lowered
- `SHR-UC04` [P2] User opens a document through a public link and later leaves it (SHR-R07, SHR-R08, SHR-R14)
  - Given a public document, when an anonymous visitor opens it, then they can read it without any account
  - Given an authenticated user who opened a link-only document, when they open their document list, then the document appears via its link trace
  - Given a user with link access only, when they leave the document, then their link trace and any direct access are removed
- `SHR-UC05` [P3] Owner invites a user by email before they register (SHR-R10, SHR-R11)
  - Given a document, when an owner invites an email with commenter role, then a pending invitation is created
  - Given an invitation older than 7 days, when the user tries to use it, then it is treated as expired
  - Given an email already registered, when an owner tries to invite it, then the invitation is rejected

## comments (COM) - Discussions on documents - threads grouping comments, emoji reactions, thread resolution and user mentions with rate-limited email notifications.
- **Thread**: id, document, creator, resolved, resolved_at, resolved_by, metadata, created_at
- **Comment**: id, thread, user, body, metadata, created_at
- **Reaction**: id, comment, emoji, users
- **Mention**: id, document, user, mentioned_by_user, thread, created_at
- States Thread: open -> resolved -> open
- `COM-R01` Reading threads and comments requires the comment ability on the document, which link-only visitors without a role do not have.
- `COM-R02` Any user with comment ability on the document can create threads and comments.
- `COM-R03` A comment can only be edited by its author and can be deleted by its author or by an owner/administrator of the document.
- `COM-R04` A thread can only be resolved, unresolved, edited or deleted by its creator or by an owner/administrator of the document.
- `COM-R05` Reactions aggregate per comment and emoji; the same user cannot react twice with the same emoji on the same comment.
- `COM-R06` Only authenticated users with comment ability can react to comments.
- `COM-R07` A mention is recorded for each mentioned user in the document body or in a thread, and requires comment ability plus document access.
- `COM-R08` A mention email is sent asynchronously and suppressed when the same user was already notified in the same context (document or thread) within the cooldown period.
- `COM-R09` The thread list exposes a flattened view whose content is the first comment body, ordered by creation.
- `COM-R10` Deleting a document cascades to its threads, comments, reactions and mentions.

**Stories:**
- `COM-UC01` [P1] Collaborator discusses a document in threads (COM-R01, COM-R02, COM-R03, COM-R04)
  - Given a user with commenter role, when they create a thread with a comment, then the thread is attached to the document
  - Given a comment by another user, when a commenter tries to edit it, then the edit is rejected
  - Given a thread created by a collaborator, when an owner resolves it, then the thread is marked resolved
- `COM-UC02` [P2] Users react to comments and mention colleagues (COM-R05, COM-R06, COM-R07, COM-R08)
  - Given a comment, when two users react with the same emoji, then one reaction row lists both users
  - Given a user already notified in the same thread within the cooldown, when they are mentioned again, then no second email is sent
  - Given a user without comment ability, when they try to react, then the request is denied
- `COM-UC03` [P3] Owner moderates discussions on a document (COM-R03, COM-R04, COM-R10)
  - Given an abusive comment, when an owner deletes it, then the comment and its reactions are removed
  - Given a deleted document, when its data is purged, then its threads and comments are deleted with it

## attachments (ATT) - File attachments of documents - upload to object storage with metadata, asynchronous malware scanning and permission-checked media delivery.
- **Attachment**: key, document, owner, content_type, status, is_unsafe
- States Attachment: processing -> ready | unsafe
- `ATT-R01` Uploading an attachment requires the update ability on the document, which excludes anonymous link-only readers.
- `ATT-R02` Each uploaded file is stored under a generated unique key inside the document's storage prefix in the attachments folder.
- `ATT-R03` The stored object metadata records the uploading user as owner and starts with status processing.
- `ATT-R04` After upload, an asynchronous malware scan runs; a safe file transitions to ready and an infected file is removed from the document's attachment list.
- `ATT-R05` Files flagged unsafe by the uploader are stored with a distinct key suffix, served as downloads and kept out of inline rendering.
- `ATT-R06` Non-image attachments and unsafe files are served with a download content disposition; inline images keep their filename.
- `ATT-R07` Reading an attachment requires read access to a document that lists its key; the lookup uses an index on the attachments array.
- `ATT-R08` A media check endpoint reports the processing status of an attachment and only exposes the media URL once it is ready.
- `ATT-R09` Attachments of a document deleted within the trashbin retention remain readable only to users who could read them before deletion.
- `ATT-R10` Duplicating a document does not copy attachments; they are re-linked from the copied collaboration content.

**Stories:**
- `ATT-UC01` [P1] Collaborator uploads an image to a document (ATT-R01, ATT-R02, ATT-R03, ATT-R04)
  - Given a user with editor role, when they upload a file, then it is stored under the document prefix with status processing
  - Given a scanned file, when the malware scan reports safe, then its status becomes ready and readers can fetch it
  - Given a file flagged unsafe, when it is uploaded, then it is stored with the unsafe suffix and served as a download
- `ATT-UC02` [P1] Reader views an attachment embedded in a document (ATT-R07, ATT-R08)
  - Given a ready attachment, when a user with read access requests it, then the media is served
  - Given a user without access to any document holding the key, when they request the media, then access is denied
  - Given a processing attachment, when a client polls media check, then it receives the processing status until ready
- `ATT-UC03` [P2] Owner reviews attachments after the document is deleted (ATT-R09)
  - Given a document in the trashbin, when its former reader requests an attachment, then access follows the pre-deletion rights
  - Given a document past the retention cutoff, when anyone requests its attachment, then it is not served

## search (SRC) - Full-text search over documents - optional external indexer with structured queries and a PostgreSQL trigram fallback over title and excerpt.
- **SearchIndex**: document, title, content, accesses
- `SRC-R01` Searching requires the search ability on documents, which follows the same read rules as retrieval.
- `SRC-R02` When an external indexer is configured, search queries are sent to it with the caller identity and results are filtered by the user's accessible document paths.
- `SRC-R03` When the indexer is absent or unreachable, search falls back to a database query over title and excerpt.
- `SRC-R04` The database fallback matches unaccented title and excerpt with trigram similarity ordered by relevance.
- `SRC-R05` Search results only include documents readable by the caller, including access inherited from ancestors.
- `SRC-R06` Results can be filtered to a subtree by listing descendant paths and favorites can be combined with search.
- `SRC-R07` The search index is rebuilt or updated by an operations command and by content-updated callbacks from the collaboration server.
- `SRC-R08` Deleted documents and documents under deleted ancestors are excluded from search results.

**Stories:**
- `SRC-UC01` [P1] User searches documents by text (SRC-R01, SRC-R02, SRC-R05)
  - Given a user with access to two documents, when they search a term present in both, then only those documents are returned
  - Given a document the user cannot read containing the term, when they search, then it is not returned
- `SRC-UC02` [P2] Search keeps working when the indexer is down (SRC-R03, SRC-R04)
  - Given the indexer is not configured, when a user searches, then the database trigram fallback answers
  - Given the indexer errors, when a user searches, then results still come from the fallback path
- `SRC-UC03` [P3] Documents in trash are hidden from search (SRC-R08)
  - Given a deleted document matching the query, when the user searches, then it is excluded
  - Given a document under a deleted ancestor, when the user searches, then it is excluded

## collaboration (COL) - Real-time collaboration through the Yjs server (yhub) - the backend owns access rights while yhub enforces read/edit/history facets per connection.
- **YDoc**: docid, org, state, tombstoned
- States YDoc: active -> tombstoned -> restored
- `COL-R01` Document content is stored only in the collaboration server; the backend never reads or writes the content object directly.
- `COL-R02` On every connection and periodic re-check, yhub asks the backend for the caller identity and document abilities; the backend is the source of truth for access rights.
- `COL-R03` A user may open a collaboration session only when the backend grants the retrieve ability on the document.
- `COL-R04` Read access allows receiving document updates and presence awareness is received but never published by read-only connections.
- `COL-R05` Edit access requires the backend update ability; read-only connections have their document updates dropped and cannot write awareness.
- `COL-R06` Version history is bounded to changes made after the moment the user gained access to the document or an ancestor; link-only users get no history.
- `COL-R07` Creating a document with content uses a strict create endpoint that returns conflict when the room already has content and credits it to a named user.
- `COL-R08` Backend routes that manage rooms (create, restore, reset connections) authenticate with short-lived RS256 JWTs verified against the backend JWKS, never a shared secret.
- `COL-R09` When accesses change, the backend queues batched connection resets over the whole subtree so clients that lost rights are disconnected asynchronously.
- `COL-R10` A soft-deleted document keeps its room readable but access re-checks make it read-only; permanent deletion reports the removal to the collaboration server with retries.
- `COL-R11` After a content compaction, the collaboration server notifies the backend so it updates the document timestamp and search index.
- `COL-R12` The backend seeds or migrates legacy documents into rooms idempotently, resuming interrupted migrations.

**Stories:**
- `COL-UC01` [P1] Two editors collaborate on a document in real time (COL-R02, COL-R03, COL-R05)
  - Given two users with edit access, when both connect, then their updates synchronize through the collaboration server
  - Given a user whose access was revoked, when the connection is re-checked, then they are disconnected
- `COL-UC02` [P1] Reader follows a document without being able to edit (COL-R04, COL-R06)
  - Given a reader, when they open the document, then they receive updates and presence but their own edits and cursors are dropped
  - Given a reader who gained access last week, when they open history, then only changes after that date are served
- `COL-UC03` [P2] Owner deletes and restores a document (COL-R09, COL-R10)
  - Given a document with connected editors, when an owner deletes it, then access re-checks turn sessions read-only and connections are reset
  - Given a restored document, when clients reconnect, then they can edit again and history is preserved
- `COL-UC04` [P2] Backend creates a document from an uploaded file (COL-R01, COL-R07, COL-R12)
  - Given an uploaded convertible file, when the document is created, then its room is seeded with the converted content credited to the creator
  - Given a room that already has content, when a strict create is attempted, then a conflict is returned

## Non-functional
- `NF01` Document content is never stored by the backend database; it lives in the Yjs collaboration server (yhub), which the backend reads and writes through admin-JWT REST calls.
- `NF02` The document tree uses materialized paths of fixed-width segments; every subtree query is a prefix match on path, indexed uniquely.
- `NF03` Trash retention is configurable (default 30 days); a document deleted longer than the cutoff cannot be restored, and hard purge is an operations command, not automatic.
- `NF04` Access changes propagate to connected editors asynchronously through batched connection resets over the document subtree.
- `NF05` Role comparisons always use the priority ordering reader < commenter < editor < administrator < owner; the highest applicable role wins.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream suitenumerique/docs at commit 1503e53db484d94b59983e1a9004ef8af6f4d2b3 on branch main, focused on the Django backend core and the yhub-server access policy.
- `A02` The current upstream is a monorepo (Django backend, Next.js frontend, TypeScript yhub server), not the former NestJS stack; only backend business rules and the yhub permission policy are extracted.
- `A03` Frontend behavior, AI features, external API and deployment configuration are out of scope; collaboration rules are described from the yhub permission objects and the backend endpoints it calls.
- `A04` The repository is MIT licensed; extraction covers source reading only.

## Constraints
- **team**: DINUM (French government) and ZenDiS (German government) teams plus open-source community contributors
- **deadline**: na: continuous-release government open-source project, not deadline-bound
- **budget_monthly**: na: self-hosted open-source deployment; no product budget
- **infra_allowed**: ['Docker Compose deployment of backend, frontend, yhub and workers', 'PostgreSQL 16 for the backend and a separate PostgreSQL for yhub', 'Redis/Valkey as Celery broker and yhub inter-replica streams', 'S3-compatible object storage (MinIO in development) for attachments', 'OIDC identity provider such as Keycloak for authentication', 'SMTP relay for invitation, mention and notification emails']
- **infra_forbidden**: ['kubernetes as a runtime requirement', 'kafka', 'service mesh', 'mandatory managed cloud services']

## Technical plan
- **backend**: Python 3.14 Django + DRF under django-configurations; OIDC auth via mozilla-django-oidc
- **database**: PostgreSQL 16 with django-treebeard materialized-path document hierarchy
- **tasks**: Celery workers on Redis for scans, mail, migrations and connection resets
- **collaboration**: TypeScript yhub-server (@y/hub) over WebSocket with its own PostgreSQL store; Redis/Valkey streams between replicas
- **storage**: S3-compatible object storage for attachments; document content lives only in yhub (NF01)
- **frontend**: Next.js static-export SPA with BlockNote editor and Yjs y-websocket provider
- **search**: Optional external indexer with a trigram database fallback
- **mail**: MJML-compiled templates delivered over SMTP
- `D01` Document content lives only in the yhub collaboration server; the backend never stores or serves it (NF01)
  - because: Real-time co-editing needs a CRDT/Yjs server; constraints.infra_allowed already includes the separate yhub PostgreSQL
  - rejected: Storing content in the backend database or S3 object versions
  - accepted_loss: Every content read or write requires an authenticated yhub round-trip
  - revisit_when: yhub becomes unavailable or a non-collaborative read path is required at scale
- `D02` Model the document tree with django-treebeard materialized paths of fixed-width segments (NF02)
  - because: Subtree queries (access inheritance, trash, search scoping) become indexed prefix matches; moves stay rare
  - rejected: Adjacency list or nested-set model for the tree
  - accepted_loss: Path rewrites on subtree moves and collision retries on concurrent creation (DOC-R14)
  - revisit_when: Deep or frequently restructured trees make path maintenance costly
- `D03` Propagate access changes to connected editors through batched Celery connection resets instead of synchronous disconnects (NF04)
  - because: constraints.infra_allowed provides Celery+Redis; synchronous resets would block permission writes on live sockets
  - rejected: Synchronous per-connection revocation inside the permission write path
  - accepted_loss: A short window where revoked users keep editing until the reset batch runs
  - revisit_when: Compliance requires immediate revocation on access change
- `D04` Keep yhub replicas stateless by exchanging updates over Redis/Valkey streams compacted into yhub PostgreSQL
  - because: constraints.infra_forbidden rules out mandatory brokers beyond the already-allowed Redis; streams give horizontal scaling without sticky sessions
  - rejected: Single yhub replica; sticky-session websocket routing
  - accepted_loss: Stream compaction lag before updates are durable
  - revisit_when: Compaction lag exceeds acceptable history/activity freshness
- `D05` Serve search through an optional external indexer with a trigram database fallback (SRC-R02, SRC-R03)
  - because: Operators may not run an indexer; the fallback keeps search functional on plain PostgreSQL under constraints.infra_allowed
  - rejected: Indexer-only search with hard dependency
  - accepted_loss: Fallback relevance is weaker than the external indexer
  - revisit_when: Fallback query cost grows unacceptable on large trees

## Data model
- **Document**: id: uuid, title: string, excerpt: string, path: materialized path, depth: int, numchild: int, link_reach: enum(restricted,authenticated,public), link_role: enum(reader,commenter,editor,administrator), creator: user ref, deleted_at: timestamp, ancestors_deleted_at: timestamp, has_deleted_children: bool, duplicated_from: Document ref, attachments: list, created_at: timestamp, updated_at: timestamp
  - duplicated_from -> Document (many-to-one)
  - attachments -> Attachment (one-to-many)
- **Attachment**: key: string, document: Document ref, owner: user ref, content_type: mime, status: enum(processing,ready), is_unsafe: bool
  - document -> Document (many-to-one)
- **DocumentAccess**: id: uuid, document: Document ref, user: user ref, team: team ref, role: enum(reader,commenter,editor,administrator,owner), created_at: timestamp, updated_at: timestamp
  - document -> Document (many-to-one)
- **Invitation**: id: uuid, document: Document ref, email: string, role: enum, issuer: user ref, created_at: timestamp
  - document -> Document (many-to-one)
- **DocumentAskForAccess**: id: uuid, document: Document ref, user: user ref, role: enum, created_at: timestamp
  - document -> Document (many-to-one)
- **LinkTrace**: id: uuid, document: Document ref, user: user ref
  - document -> Document (many-to-one)
- **Thread**: id: uuid, document: Document ref, creator: user ref, resolved: bool, resolved_at: timestamp, resolved_by: user ref, metadata: map, created_at: timestamp
  - document -> Document (many-to-one)
  - comments -> Comment (one-to-many)
- **Comment**: id: uuid, thread: Thread ref, user: user ref, body: string, metadata: map, created_at: timestamp
  - thread -> Thread (many-to-one)
  - reactions -> Reaction (one-to-many)
  - mentions -> Mention (one-to-many)
- **Reaction**: id: uuid, comment: Comment ref, emoji: string, users: list
  - comment -> Comment (many-to-one)
- **Mention**: id: uuid, document: Document ref, user: user ref, mentioned_by_user: user ref, thread: Thread ref, created_at: timestamp
  - document -> Document (many-to-one)
  - thread -> Thread (many-to-one)
- **YDoc**: docid: string, org: string, state: string, tombstoned: bool
- **SearchIndex**: document: Document ref, title: string, content: text, accesses: list
  - document -> Document (one-to-one)

## Contracts
- Contract `documents_api` [http] Suite Docs web clients -> documents (D, O, C, -, R, 0, 1,  , D, O, C, -, R, 0, 7,  , D, O, C, -, R, 0, 8,  , D, O, C, -, R, 1, 0,  , D, O, C, -, R, 1, 4)
  - idempotency: Create is strict against existing rooms; duplicate and move are explicit operations; tree paths retry on collision
- Contract `sharing_api` [http] Suite Docs web clients -> sharing (S, H, R, -, R, 0, 1,  , S, H, R, -, R, 0, 2,  , S, H, R, -, R, 0, 3,  , S, H, R, -, R, 0, 4,  , S, H, R, -, R, 1, 2)
  - idempotency: Access grants are upserts per user/team target; duplicate accesses are rejected
- Contract `comments_api` [http] Suite Docs web clients -> comments (C, O, M, -, R, 0, 2,  , C, O, M, -, R, 0, 3,  , C, O, M, -, R, 0, 5,  , C, O, M, -, R, 0, 9)
  - idempotency: Comment edits are author-only; reaction uniqueness per user+emoji enforced
- Contract `attachments_pipeline` [job] Suite Docs web clients -> attachments -> Malware scanning service (A, T, T, -, R, 0, 1,  , A, T, T, -, R, 0, 2,  , A, T, T, -, R, 0, 4,  , A, T, T, -, R, 0, 5,  , A, T, T, -, R, 0, 8)
  - idempotency: Each upload gets a unique key under the document prefix; media status polls until ready
  - on_failure: Infected files are removed from the attachment list; files never reach ready without a clean scan; unsafe uploads are download-only (ATT-R04, ATT-R05, ATT-R08)
- Contract `collaboration_socket` [event] Suite Docs web clients -> collaboration (C, O, L, -, R, 0, 3,  , C, O, L, -, R, 0, 4,  , C, O, L, -, R, 0, 5,  , C, O, L, -, R, 0, 9,  , C, O, L, -, R, 1, 0)
  - idempotency: Yjs updates are CRDT-merged so replays converge; connection resets are idempotent disconnects
  - on_failure: Lost ability on re-check drops the connection; HTTP polling fallback resumes reads while the socket is down
- Contract `yhub_permission_checks` [http] collaboration -> sharing -> documents (C, O, L, -, R, 0, 2,  , C, O, L, -, R, 0, 3,  , C, O, L, -, R, 0, 8)
  - idempotency: Ability lookups are read-only and repeatable per connection re-check
- Contract `backend_yhub_admin_api` [http] documents -> collaboration (C, O, L, -, R, 0, 1,  , C, O, L, -, R, 0, 7,  , C, O, L, -, R, 0, 8,  , C, O, L, -, R, 1, 0,  , C, O, L, -, R, 1, 2)
  - idempotency: Room create/restore/reset calls are idempotent; strict create returns conflict on existing content; deletes retry
- Contract `content_updated_callback` [http] collaboration -> documents -> search (C, O, L, -, R, 1, 1,  , S, R, C, -, R, 0, 7)
  - idempotency: Callback only bumps timestamps and re-indexes; repeated calls are harmless
- Contract `search_query` [http] Suite Docs web clients -> search (S, R, C, -, R, 0, 1,  , S, R, C, -, R, 0, 2,  , S, R, C, -, R, 0, 3,  , S, R, C, -, R, 0, 5,  , S, R, C, -, R, 0, 6)
  - idempotency: Search is read-only; results are always filtered to caller-readable paths
- Contract `mention_notification` [job] comments -> SMTP email server (C, O, M, -, R, 0, 7,  , C, O, M, -, R, 0, 8)
  - idempotency: Mention emails are suppressed for the same user within the cooldown window
  - on_failure: Celery retries failed sends; suppression state prevents duplicate notifications
- Contract `access_change_resets` [job] sharing -> collaboration (C, O, L, -, R, 0, 9,  , C, O, L, -, R, 1, 0,  , S, H, R, -, R, 1, 4,  , D, O, C, -, R, 1, 5)
  - idempotency: Batched resets are deduplicated per subtree; permanent deletion retries room removal
  - on_failure: Reset batches retry via Celery; clients losing rights are disconnected on the next batch

---
Gate status: OK
