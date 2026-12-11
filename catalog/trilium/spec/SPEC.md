# Spec (generated; do not edit)

**Local-first hierarchical note-taking app with a typed note tree, label/relation metadata, protected notes, automatic revisions, document sync and public sharing.**  (size M)

**Users:** user: Knowledge-base owner using the web, desktop or standalone client against a local SQLite document; api_client: External integration authenticating with an ETAPI token against the REST API; anonymous_visitor: Web visitor reading notes published through share routes

**Scope:** note type catalog, MIME defaults, protected-session encryption, archive and soft-delete flags; note content blobs and attachment entities; revision snapshots with interval/count limits and protected re-encryption; tree structure via branch entities - multi-parent cloning, cycle prevention, ordering, undelete; label/relation attributes with inheritance, promoted definitions and customizable task states; expression-based search over content, attributes and tree scopes; document sync protocol with HMAC login, entity_changes, sector content hashes and divergence guards; share routes with a dedicated cache and ETAPI token management

**Out of scope:** client UI widgets, editors (CKEditor/CodeMirror) and rendering details; scriptable backend automation API surface beyond token semantics; backup/restore file formats and import/export converters; launcher, mind map, canvas, spreadsheet and LLM-chat note type internals; reminder scheduling internals and notification delivery channels

## notes (NOT) - Note entity - fixed type catalog with per-type MIME defaults, protected-session encryption, archive/delete flags, blob content and revision snapshots.
- **Note**: noteId, title, type, mime, isProtected, isArchived, isDeleted, deleteId, blobId, dateCreated, dateModified, utcDateCreated, utcDateModified, isVirtual
- **Attachment**: attachmentId, noteId, title, mime, blobId, position
- **Blob**: blobId, content, dateModified
- **Revision**: revisionId, noteId, title, description, source, isProtected, dateLastEdited, dateCreated, utcDateLastEdited, utcDateCreated, blobId
- States Note: active -> archived -> active | deleted -> restored
- `NOT-R01` The allowed note types are a fixed catalog - file, image, search, noteMap, launcher, doc, contentWidget, text, relationMap, render, canvas, mermaid, book, webView, code, mindMap, spreadsheet, llmChat and plugin - and unknown types are rejected.
- `NOT-R02` Each note type has a default MIME (text maps to text/html, code to text/plain, file to application/octet-stream, mermaid to text/vnd.mermaid); the mime is stored per note.
- `NOT-R03` Note content is stored in a blob referenced by blobId; the note row keeps title, type, mime and flags.
- `NOT-R04` A note with isProtected = 1 keeps its content encrypted; without an active protected session its title displays as "[protected]" and content is unavailable.
- `NOT-R05` The protected-session data key lives in memory only; encrypt and decrypt return null when no protected session is active.
- `NOT-R06` A note is archived when it carries the 'archived' label attribute; archiving hides it from default views without deleting it.
- `NOT-R07` Deleting a note is soft - isDeleted = 1 plus a deleteId shared by the whole deleted subtree.
- `NOT-R08` Undeleting restores the note and every descendant sharing the same deleteId, optionally under a fallback parent when the original parent is gone.
- `NOT-R09` Notes keep both user-facing dates (dateCreated/dateModified) and UTC timestamps (utcDateCreated/utcDateModified).
- `NOT-R10` Binary notes (file, image) and attachments reference content through blobId; attachments are separate entities linked to a noteId with a position.
- `NOT-R11` Revisions are snapshots of a note's title and content created automatically on a configurable interval and capped by a configurable number limit (-1 = unlimited).
- `NOT-R12` Protecting or unprotecting a note re-encrypts its revisions and fails without an active protected session.
- `NOT-R13` Revision rows store title, description, source and isProtected flags plus their own blobId content and both local and UTC dates.
- `NOT-R14` Named snapshots can be excluded from automatic revision cleanup when the ignore-named-snapshots option is enabled.
- `NOT-R15` Revision changes are journaled as entity changes, so revision creation and deletion propagate through sync.

**Stories:**
- `NOT-UC01` [P1] User creates different kinds of notes in the tree (NOT-R01, NOT-R02, NOT-R03)
  - Given the type catalog, when a note is created as type 'render', then it is accepted and stores its default mime
  - Given a code note, when created, then mime defaults to text/plain while a text note defaults to text/html
  - Given note content, when saved, then the body lives in a blob referenced by blobId
- `NOT-UC02` [P1] User protects a sensitive note with the protected-session password (NOT-R04, NOT-R05, NOT-R12)
  - Given an active protected session, when a note is protected, then its content and revisions are encrypted under the session key
  - Given no protected session, when a protected note is opened, then the title shows as '[protected]' and content stays unavailable
  - Given no protected session, when protect/unprotect revisions runs, then it fails
- `NOT-UC03` [P1] User deletes a subtree and restores it later (NOT-R07, NOT-R08)
  - Given a note with children, when deleted, then isDeleted and a shared deleteId mark the whole subtree
  - Given a deleted note whose parent still exists, when undeleted, then the note and same-deleteId descendants are restored
  - Given the original parent was also deleted, when undeleted with a fallback parent, then the subtree is restored under the fallback
- `NOT-UC04` [P2] System snapshots note history automatically (NOT-R11, NOT-R13, NOT-R14, NOT-R15)
  - Given a note edited repeatedly, when the snapshot interval elapses, then a revision row captures title and content
  - Given the revision count exceeds the configured limit, when cleanup runs, then oldest automatic revisions are dropped while named snapshots survive
  - Given a new revision, when sync runs, then it propagates through entity_changes
- `NOT-UC05` [P3] User attaches a file to a note (NOT-R10)
  - Given an uploaded file, when attached, then an attachment entity links noteId, mime, blobId and position

## tree (TRE) - Hierarchical note tree via branch entities - multi-parent cloning, cycle prevention, sibling ordering and special roots.
- **Branch**: branchId, noteId, parentNoteId, notePosition, isDeleted
- **Note**: noteId, title, type, isDeleted, deleteId
- States Branch: active -> moved -> deleted
- `TRE-R01` Parent-child placement is a branch row; a note can appear under multiple parents because each placement is a separate branch (cloning).
- `TRE-R02` A note cannot have two live branches pointing to the same parent - duplicate placement is rejected.
- `TRE-R03` Moving or cloning that would create a cycle in the tree is detected by subtree validation and rejected.
- `TRE-R04` Special roots (root, _hidden, _share and launcher roots) cannot change location, and 'none' is never a valid parent.
- `TRE-R05` Virtual notes exist only in the in-memory cache; they cannot be moved, cloned or receive persisted children.
- `TRE-R06` Launcher-type notes cannot have children, except under the designated bookmark-launchers root.
- `TRE-R07` Sibling order is stored as notePosition on each branch; repositioning shifts sibling positions by steps of 10.
- `TRE-R08` Moving a branch creates a new branch row for the target parent and marks the old branch deleted rather than updating it in place.
- `TRE-R09` A branch is restored on undelete only when its note shares the same deleteId; branches deleted under a different deleteId stay deleted.
- `TRE-R10` Notes carrying the 'archived' label are treated as archived and hidden from default tree navigation.
- `TRE-R11` Every move or clone is validated before persisting, returning success or a human-readable rejection message.

**Stories:**
- `TRE-UC01` [P1] User clones a note into a second notebook location (TRE-R01, TRE-R02, TRE-R03)
  - Given a note under parent A, when cloned under parent B, then a second branch row links the same noteId to B
  - Given the note already exists under B, when cloned there again, then the duplicate placement is rejected
  - Given a descendant of the note as target parent, when cloned, then the cycle check rejects the operation
- `TRE-UC02` [P1] User reorders siblings in a notebook (TRE-R07)
  - Given siblings with notePosition values, when a note is moved between two others, then affected siblings shift by 10 and the moved branch gets a position between them
- `TRE-UC03` [P2] User moves a subtree without corrupting history (TRE-R08, TRE-R09)
  - Given a note with one branch, when moved to a new parent, then a new branch is created and the old branch is marked deleted
  - Given a note deleted then undeleted, when its old branch shares the deleteId, then the branch is restored
- `TRE-UC04` [P3] System protects special and virtual notes from relocation (TRE-R04, TRE-R05, TRE-R06)
  - Given the _hidden root, when a move is attempted, then it is rejected
  - Given a virtual help note, when cloned, then the operation is rejected because virtual notes cannot persist branches

## attributes (ATT) - Key-value metadata (labels and relations) with inheritance, promoted attribute definitions and customizable task states.
- **Attribute**: attributeId, noteId, type, name, value, isInheritable, position, utcDateModified
- **TaskStateDefinition**: noteId, title, stateId, isCompleted, color, iconClass, isHidden, markdownSymbol
- `ATT-R01` Attribute types are label, relation, label-definition and relation-definition.
- `ATT-R02` Labels are multi-valued key-value metadata on a note; relations link a note to another note by name and value.
- `ATT-R03` An attribute marked isInheritable propagates its value to descendant notes in the tree.
- `ATT-R04` Definition attributes on label-definition/relation-definition notes declare promoted attributes (alias, cardinality such as single, value type) that instances inherit.
- `ATT-R05` Multiple values of the same attribute name are ordered by position.
- `ATT-R06` Task states are defined as notes under the _taskStates container; 'none' and 'done' are fixed anchor states and custom states are read from promoted labels.
- `ATT-R07` Custom task states carry stateId, title, markdownSymbol, isCompleted, color, iconClass and isHidden labels.
- `ATT-R08` Archived task-state definition notes are ignored when enumerating available states.
- `ATT-R09` A state definition with isCompleted = true counts as a finished task state; invalid custom states are dropped during validation.
- `ATT-R10` Attributes are first-class synced entities - every change is journaled like note changes.
- `ATT-R11` Attribute lookups support case-insensitive matching for names and values.

**Stories:**
- `ATT-UC01` [P1] User tags a note with labels and relates it to another note (ATT-R01, ATT-R02, ATT-R05)
  - Given a note, when the user adds label '#project' twice with different values, then two ordered attribute rows exist
  - Given a relation '~author', when set to another note, then the relation attribute links them by name and value
- `ATT-UC02` [P1] Inherited metadata flows down the tree (ATT-R03)
  - Given a folder with an inheritable label, when a child note is created, then the child resolves the inherited value
- `ATT-UC03` [P2] User customizes board task states (ATT-R06, ATT-R07, ATT-R08, ATT-R09)
  - Given the _taskStates container, when custom state notes exist, then each contributes id, title, color, icon and isCompleted to the state list
  - Given an archived state definition, when states are enumerated, then it is skipped
  - Given a malformed custom state, when validation runs, then it is dropped from the list
- `ATT-UC04` [P2] Promoted attributes give notes structured fields (ATT-R04)
  - Given a relation-definition declaring a promoted single text attribute, when a note uses the relation, then the promoted field is available on the note

## search (SEA) - Expression-based search combining full-text content matching, attribute/property filters, tree scopes and match ranking.
- **SearchExpression**: tokens, fulltextQuery, attributeFilters, scopes
- **SearchResult**: noteId, score, title, contentMatches
- `SEA-R01` Search queries are parsed into an expression tree combining full-text content matching with attribute and property expressions.
- `SEA-R02` Full-text matching covers note titles and content, including OCR-extracted text of searchable attachments.
- `SEA-R03` Attribute expressions filter by labels (for example
- `SEA-R04` Expressions support boolean combinators (and, or, not) and tree scopes such as parent_of, child_of, ancestor and descendant_of.
- `SEA-R05` Results are ranked by a match-quality score, with an optional fuzzy-matching mode.
- `SEA-R06` Hidden notes are excluded from results unless the query explicitly includes them via the is_hidden expression.
- `SEA-R07` A note of type 'search' can persist a saved search expression and re-run it like a virtual folder.
- `SEA-R08` Result ordering and limiting are controlled by order_by_and_limit expressions appended to the query.

**Stories:**
- `SEA-UC01` [P1] User searches notes by content and labels (SEA-R01, SEA-R02, SEA-R03)
  - Given notes containing a term, when the user searches it, then matching titles and content are returned ranked
  - Given a label filter in the query, when executed, then only notes carrying that label match
- `SEA-UC02` [P2] User combines filters and tree scopes (SEA-R04, SEA-R08)
  - Given a query with descendant_of and a label filter, when executed, then only matching notes inside that subtree are returned
  - Given an order_by_and_limit clause, when results render, then they follow the requested order and cap
- `SEA-UC03` [P3] User saves a search as a note (SEA-R07)
  - Given a composed query, when saved as a 'search' note, then opening it re-evaluates the stored expression

## sync (SYN) - Document sync protocol - HMAC login, entity_changes push/pull, sector content-hash verification and divergence guards.
- **EntityChange**: entityName, entityId, isDeleted, utcDateModified, isErased
- **SyncContext**: instanceId, cookieJar, serverMaxEntityChangeId, blobUploads
- States EntityChange: pending -> pushed -> acknowledged
- `SYN-R01` Sync login posts timestamp and an HMAC of the document secret over that timestamp to the sync server; the response issues a session cookie.
- `SYN-R02` If the sync server's instanceId equals the local instance id, sync aborts because the client appears configured to sync with itself.
- `SYN-R03` Local entity modifications are journaled as entity_changes rows that drive what gets pushed to the sync server.
- `SYN-R04` Each sync round pushes local changes then pulls remote changes, repeating until both sides converge.
- `SYN-R05` Changes are grouped into sectors keyed by the first character of the entity id for content-hash comparison.
- `SYN-R06` After push/pull, a per-entity content hash is computed over each sector on both sides; a mismatch re-queues that sector on both ends.
- `SYN-R07` A sector may fail the hash check at most 3 times per sync run before the divergence is treated as unresolvable and reported as a sync error.
- `SYN-R08` A single sync run is capped at 50 push/pull/check rounds; exceeding it aborts with a sync error instead of looping forever.
- `SYN-R09` The login request carries a pullCursor so the sync server can detect that its data directory was rolled back.
- `SYN-R10` On first login, if the sync server lacks the document schema, the client seeds it before authenticating.
- `SYN-R11` Options marked isSynced participate in sync; instance-local options do not.
- `SYN-R12` Erased entities still contribute to content hashes via an isErased marker so both sides agree on deletion.

**Stories:**
- `SYN-UC01` [P1] Two instances converge a shared document (SYN-R01, SYN-R03, SYN-R04)
  - Given a configured sync target, when sync runs, then login authenticates with HMAC and pending entity_changes are pushed
  - Given remote changes, when the pull phase runs, then they are applied locally until no outstanding changes remain
- `SYN-UC02` [P1] Sync detects and heals diverged sectors (SYN-R05, SYN-R06, SYN-R07, SYN-R08)
  - Given both sides edited the same entity kind, when content hashes are compared per sector, then diverged sectors are re-queued
  - Given a sector still mismatched after 3 attempts, when the run continues, then it is reported as a sync error rather than retried forever
  - Given 50 rounds without convergence, when the cap is hit, then sync aborts with an error
- `SYN-UC03` [P2] Client refuses to sync with itself (SYN-R02)
  - Given the sync URL points back to the same instance, when login returns the local instanceId, then sync aborts with a configuration error
- `SYN-UC04` [P2] Server rollback is detected via pull cursor (SYN-R09)
  - Given the sync server data was restored from an older backup, when the client logs in with its pullCursor, then the server can detect the rollback

## share (SHA) - Sharing and API access - published notes served by a dedicated share cache, ETAPI tokens for external clients and share routes.
- **ShareNote**: noteId, title, isDeleted
- **EtapiToken**: etapiTokenId, name, tokenHash, utcDateCreated, utcDateModified, isDeleted
- **ShacaEntry**: noteId, sharedNote
- States EtapiToken: active -> deleted
- `SHA-R01` Published/shared notes are served through dedicated share routes backed by a separate optimized cache (Shaca) rather than the full becca cache.
- `SHA-R02` Only notes explicitly shared are reachable through share routes; the rest of the document stays private.
- `SHA-R03` ETAPI tokens authenticate external API clients; the user-facing format is "<etapiTokenId>_<tokenHash>".
- `SHA-R04` Only the token hash is stored; the raw token is shown once at creation and never persisted.
- `SHA-R05` ETAPI tokens are named, soft-deleted entities so revocation keeps the audit row.
- `SHA-R06` Share and ETAPI entities sync like other document entities through entity_changes.
- `SHA-R07` Unpublishing removes the note from the share cache so it is no longer publicly reachable.

**Stories:**
- `SHA-UC01` [P1] User publishes a note subtree for public reading (SHA-R01, SHA-R02, SHA-R07)
  - Given a note marked for sharing, when a visitor opens the share route, then it is served from the share cache
  - Given an unshared note, when its share URL is requested, then it is not reachable
  - Given a published note, when unpublished, then it disappears from the share cache
- `SHA-UC02` [P1] User creates an ETAPI token for an external client (SHA-R03, SHA-R04, SHA-R05)
  - Given the token creation dialog, when confirmed, then a token in etapiTokenId_tokenHash format is shown once
  - Given the stored entity, when inspected, then only tokenHash is persisted, not the raw token
  - Given a revoked token, when it is used, then authentication fails and the row remains as deleted
- `SHA-UC03` [P2] External client calls the REST API with an ETAPI token (SHA-R03, SHA-R06)
  - Given a valid ETAPI token, when the client calls the API, then requests are authenticated as that token's owner scope
  - Given token changes, when sync runs, then they propagate through entity_changes

## Non-functional
- `NF01` Every entity keeps both user-facing dates (dateCreated/dateModified) and UTC timestamps (utcDateCreated/utcDateModified) so sync and display stay consistent across time zones.
- `NF02` All data access goes through layered in-memory caches (becca-style) so every mutation is journaled as an entity change before persistence.
- `NF03` Protected-note encryption keys live only in memory for the session; nothing key-related is persisted unencrypted.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream zadam/trilium at commit 3d1899204415485987d4e85c549325aad7402e09 on branch main (TriliumNext lineage), focused on packages/trilium-core.
- `A02` Client widgets, editor integrations, import/export formats, launcher backends and the ETAPI route surface beyond token semantics are out of scope.
- `A03` The repository is AGPL-3.0; extraction covers the shared core used by server, desktop and standalone apps.

## Constraints
- **team**: na: open-source project maintained by the TriliumNext community
- **deadline**: na: rolling upstream releases; no fixed deadline
- **budget_monthly**: na: local-first free software; no monthly infrastructure budget
- **infra_allowed**: ['single Node.js process (server, desktop or standalone app)', 'SQLite database file inside the document directory via better-sqlite3', 'local filesystem for documents, attachments, backups and sync state', 'optional self-hosted sync server reachable over HTTPS', 'HTTP/HTTPS access for web, desktop and ETAPI clients']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices', 'service mesh']

## Technical plan
- **runtime**: Node.js/TypeScript monorepo; server, desktop and standalone apps share trilium-core
- **database**: SQLite via better-sqlite3 inside a single document directory
- **cache**: in-memory becca-style layered caches that journal every mutation as entity_changes
- **api**: built-in HTTP server with REST routes and ETAPI token endpoints
- **sync**: document sync protocol over HTTPS with HMAC login and per-sector content hashes
- **encryption**: protected notes encrypted with a session-only in-memory data key
- `D01` All notes, tree, attributes and sync state live in one SQLite document per user
  - because: Local-first single-user app needs zero-ops storage and transactional consistency (NF02)
  - rejected: a client-server database
  - accepted_loss: single-file size limits and no concurrent multi-user editing
  - revisit_when: documents outgrow what a single SQLite file handles practically
- `D02` Every mutation goes through layered in-memory caches that journal entity_changes before persistence
  - because: NF02 requires every change journaled for sync while reads stay fast
  - rejected: write-through persistence without a document cache
  - accepted_loss: memory footprint of caching the whole document
  - revisit_when: large documents cause memory pressure
- `D03` Protected-note encryption keys live only in memory for the session
  - because: NF03: nothing key-related is persisted unencrypted
  - rejected: storing the data key beside the document
  - accepted_loss: protected notes require the passphrase each session
  - revisit_when: never
- `D04` Public share routes use a dedicated lightweight cache (Shaca) instead of the full document cache
  - because: SHA-R01: anonymous traffic must not load the whole document
  - rejected: serving share routes from the main becca cache
  - accepted_loss: a second cache to keep consistent on unpublish
  - revisit_when: share traffic measurably impacts the main cache

## Data model
- **Attribute**: attributeId, noteId, type, name, value, isInheritable, position, utcDateModified
  - noteId -> Note (many-to-one)
- **TaskStateDefinition**: noteId, title, stateId, isCompleted, color, iconClass, isHidden, markdownSymbol
  - noteId -> Note (many-to-one)
- **Note**: noteId, title, type, mime, isProtected, isArchived, isDeleted, deleteId, blobId, dateCreated, dateModified, utcDateCreated, utcDateModified, isVirtual
  - blobId -> Blob (many-to-one)
- **Attachment**: attachmentId, noteId, title, mime, blobId, position
  - noteId -> Note (many-to-one)
  - blobId -> Blob (many-to-one)
- **Blob**: blobId, content, dateModified
- **Revision**: revisionId, noteId, title, description, source, isProtected, dateLastEdited, dateCreated, utcDateLastEdited, utcDateCreated, blobId
  - noteId -> Note (many-to-one)
  - blobId -> Blob (many-to-one)
- **SearchExpression**: tokens, fulltextQuery, attributeFilters, scopes
- **SearchResult**: noteId, score, title, contentMatches
  - noteId -> Note (many-to-one)
- **ShareNote**: noteId, title, isDeleted
  - noteId -> Note (many-to-one)
- **EtapiToken**: etapiTokenId, name, tokenHash, utcDateCreated, utcDateModified, isDeleted
- **ShacaEntry**: noteId, sharedNote
  - noteId -> Note (many-to-one)
- **EntityChange**: entityName, entityId, isDeleted, utcDateModified, isErased
- **SyncContext**: instanceId, cookieJar, serverMaxEntityChangeId, blobUploads
- **Branch**: branchId, noteId, parentNoteId, notePosition, isDeleted
  - noteId -> Note (many-to-one)
  - parentNoteId -> Note (many-to-one)

## Contracts
- Contract `etapi_http` [http] etapi-clients -> notes -> attributes -> tree -> search (S, H, A, -, R, 0, 3, ,,  , S, H, A, -, R, 0, 4, ,,  , S, H, A, -, R, 0, 5, ,,  , S, H, A, -, R, 0, 6)
  - idempotency: token hash lookup per request; tokens are named soft-deleted entities (SHA-R04, SHA-R05)
- Contract `sync_exchange` [http] sync-server -> sync (S, Y, N, -, R, 0, 1, ,,  , S, Y, N, -, R, 0, 3, ,,  , S, Y, N, -, R, 0, 4, ,,  , S, Y, N, -, R, 0, 5, ,,  , S, Y, N, -, R, 0, 6, ,,  , S, Y, N, -, R, 0, 9)
  - idempotency: sector content hashes plus pullCursor make each push/pull round safely repeatable (SYN-R05, SYN-R09)
- Contract `share_routes` [http] share -> anonymous-visitors (S, H, A, -, R, 0, 1, ,,  , S, H, A, -, R, 0, 2, ,,  , S, H, A, -, R, 0, 7)
  - idempotency: share cache lookups are read-only; unpublish evicts the entry (SHA-R07)
- Contract `revision_snapshot` [job] notes -> notes (N, O, T, -, R, 1, 1, ,,  , N, O, T, -, R, 1, 2, ,,  , N, O, T, -, R, 1, 3, ,,  , N, O, T, -, R, 1, 4, ,,  , N, O, T, -, R, 1, 5)
  - idempotency: interval and count caps plus named-snapshot exclusion prevent duplicate revisions (NOT-R11, NOT-R14)
  - on_failure: a failed snapshot retries on the next interval; protected notes need an active session (NOT-R12)
- Contract `entity_change_journal` [event] ['notes', 'tree', 'attributes', 'sync'] -> sync (S, Y, N, -, R, 0, 3, ,,  , S, Y, N, -, R, 0, 4, ,,  , A, T, T, -, R, 1, 0, ,,  , N, O, T, -, R, 1, 5)
  - idempotency: each mutation appends exactly one entity_changes row before persistence (SYN-R03, ATT-R10)
  - on_failure: a journal write failure aborts the mutation so sync never silently misses a change

---
Gate status: OK
