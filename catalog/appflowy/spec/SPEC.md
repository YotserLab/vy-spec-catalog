# Spec (generated; do not edit)

**Open-source Notion/Confluence alternative: a collaborative workspace where users organize pages, rich documents and databases (grid, board, calendar) with local-first sync.**  (size L)

**Users:** owner: Workspace owner with full control over members, pages and billing; member: Workspace member who can create, edit and organize pages and databases; guest: Limited user who only sees pages explicitly shared with them at a chosen access level; visitor: Anonymous reader of a published page with no account

**Scope:** workspace lifecycle, member roles and page sharing access levels; hierarchical pages/views with document, grid, board, calendar and chat layouts; rich document editing with block actions, undo/redo and export; database rows, typed fields, filters, sorts and board groups; trash with restore and permanent deletion, page publishing

**Out of scope:** user authentication, OAuth, sign-up and onboarding flows; AI assistant (flowy-ai), search indexing internals and notifications; payments, subscriptions and usage limits enforced by the cloud billing service; real-time collaboration protocol internals (CRDT/Yjs transport); file upload storage backends and OAuth credential storage

## workspaces (WS) - Workspace containers that hold pages and members, with three-valued roles and per-page sharing grants.
- **Workspace**: id, name, desc, create_time, type, role
- **WorkspaceMember**: email, name, role, avatar_url, joined_at
- **WorkspaceInvitation**: invite_id, workspace_id, workspace_name, inviter_email, invitee_email, role, status
- **SharedPageUser**: email, name, role, access_level, avatar_url
- States WorkspaceInvitation: pending -> accepted | declined | expired
- States WorkspaceMember: invited -> active | removed
- `WS-R01` A workspace has a name and optional description; a workspace name cannot be empty when created.
- `WS-R02` Workspace role is one of owner, member or guest; the role of the first user is always owner.
- `WS-R03` Guest users cannot browse the workspace folder; they only see pages explicitly shared with them.
- `WS-R04` A guest opening a view they were not shared is rejected with record-not-found, and views inside the trash or private sections are likewise unreachable.
- `WS-R05` A page can be shared with users by email together with an access level of read-only, read-and-comment, read-and-write or full-access.
- `WS-R06` Shared page users carry both a role (owner, member or guest) and a per-page access level; revoking removes the grant entirely.
- `WS-R07` Invitations are sent by email with an optional role; invitee email must be a valid, non-empty address.
- `WS-R08` Members can leave the workspace; owners cannot leave while other owners exist unless ownership is transferred first.
- `WS-R09` Member removal deletes the member record; a removed member loses access to all workspace pages.
- `WS-R10` Workspace settings (name, icon, billing status) are stored per user locally and only cloud workspaces sync them.
- `WS-R11` Sharing a page requires the sharer to have a workspace role that permits managing shared users (member or owner).
- `WS-R12` Workspace type is local or server; only server workspaces support invitations, sharing and cloud sync.

**Stories:**
- `WS-UC01` [P1] Owner creates a workspace and becomes its owner (WS-R01, WS-R02, WS-R12)
  - Given a new user, when they create a workspace, then they hold the owner role
  - Given an empty name, when creating, then the request is rejected
- `WS-UC02` [P1] Owner invites members by email with a role (WS-R07)
  - Given a valid email list, when the owner invites, then each invitee gets a pending invitation with the chosen role
- `WS-UC03` [P1] Owner shares a page with a guest at read-and-write level (WS-R05, WS-R06)
  - Given a page id and email, when shared with read-and-write, then the guest sees the page with edit access
- `WS-UC04` [P2] Guest opens the workspace and sees only shared pages (WS-R03, WS-R04)
  - Given a guest account, when listing views, then only shared pages appear
  - Given a guest opening an unshared view, when fetching, then record-not-found is returned
- `WS-UC05` [P2] Member leaves or is removed from the workspace (WS-R08, WS-R09)
  - Given an active member, when they leave, then their member record is deleted

## pages (PG) - Views (pages) forming a tree inside a workspace, with document/grid/board/calendar layouts, favorites, recents and publishing.
- **View**: id, name, desc, icon, layout, parent_view_id, is_favorite, is_published, publish_name, create_time, workspace_id
- **ViewLayout**: Document, Grid, Board, Calendar, Chat
- **PublishedView**: view_id, publish_name, selected_child_view_ids
- States View: active -> trashed -> restored -> trashed (repeatable) | deleted-permanently
- `PG-R01` Every page is a view with a layout of Document, Grid, Board, Calendar or Chat; Grid, Board and Calendar are database layouts.
- `PG-R02` Views form a tree: each view optionally has a parent view and children are listed only one level deep per fetch.
- `PG-R03` A view cannot be its own ancestor; moving a view under one of its descendants is rejected to avoid cycles.
- `PG-R04` View names are validated as non-empty when created or renamed.
- `PG-R05` Favorite and recent lists are per user; trashing a view unfavorites it and all its descendants first.
- `PG-R06` Duplicating a view copies its metadata and children; the copy gets a fresh id.
- `PG-R07` Views can be locked; a locked view cannot be moved, renamed or trashed until unlocked.
- `PG-R08` Publishing makes selected views publicly readable under a publish name; publishing the same view twice updates the existing publication.
- `PG-R09` Unpublishing removes the public access of the given views; unpublished views return 404 to anonymous visitors.
- `PG-R10` Views inside the trash or private sections are filtered out of normal reads and cannot be opened by id.
- `PG-R11` Each view has a per-layout handler (document, database grid/board/calendar) that owns its content.
- `PG-R12` A workspace can have multiple databases; each database view references the same underlying rows.

**Stories:**
- `PG-UC01` [P1] Member creates a document page nested under another page (PG-R02, PG-R04)
  - Given a parent page, when creating a child page, then the child appears under the parent
  - Given an empty name, when creating, then it is rejected
- `PG-UC02` [P1] Member creates a database and adds grid, board and calendar views over the same rows (PG-R01, PG-R12)
  - Given a new database, when adding a board view, then it shares rows with the grid view
- `PG-UC03` [P2] Member publishes a page and later unpublishes it (PG-R08, PG-R09)
  - Given a published page, when an anonymous visitor opens the publish URL, then the page renders
  - Given an unpublished page, when the visitor opens the URL, then it is not found
- `PG-UC04` [P2] Member moves a page to a new parent (PG-R03, PG-R07)
  - Given a page, when moving it under its own descendant, then the move is rejected
  - Given a locked page, when moving, then it is rejected
- `PG-UC05` [P2] Member duplicates a page with children (PG-R06)
  - Given a page with children, when duplicated, then the copy has fresh ids for every descendant

## documents (DOC) - Rich text documents made of blocks with collaborative editing, undo/redo stacks and file attachments.
- **Document**: id, workspace_id, blocks, meta
- **Block**: id, ty, parent_id, children_ids, data
- **DocumentSnapshot**: id, document_id, state_vector, doc_state
- States Document: closed -> open -> closed (repeatable); edits accumulate as block actions
- `DOC-R01` A document is a set of blocks; each block has an id, a type, an optional parent and ordered children.
- `DOC-R02` Block edits are applied as typed actions (insert, update, delete, move) that are merged into the collaborative document state.
- `DOC-R03` Document content syncs via encoded updates plus a state vector so concurrent edits from multiple clients merge deterministically.
- `DOC-R04` Every open document tracks an undo and a redo stack; undo and redo operations are document-scoped.
- `DOC-R05` Block actions can nest; a single apply action may carry multiple block operations in one transaction.
- `DOC-R06` File attachments in a document are uploaded per document and referenced by blocks; deleting a file removes the stored object.
- `DOC-R07` Documents can be exported to Markdown, HTML or plain text; export reflects the current block tree.
- `DOC-R08` A document opened by id returns its full block tree plus meta; opening a nonexistent or trashed document fails.
- `DOC-R09` Document awareness state (cursors, selections, user presence) is exchanged per workspace and does not persist as content.
- `DOC-R10` Text in blocks is stored as delta operations so partial edits do not rewrite the whole block.

**Stories:**
- `DOC-UC01` [P1] Member opens a document and edits blocks (DOC-R01, DOC-R02, DOC-R08)
  - Given a document id, when opening, then the block tree is returned
  - Given a block action, when applied, then the document state updates and an event is emitted
- `DOC-UC02` [P1] Member undoes and redoes edits (DOC-R04)
  - Given edits applied, when undo is invoked, then can_undo is true and content reverts; redo restores it
- `DOC-UC03` [P2] Two members edit the same document offline and merge (DOC-R03, DOC-R10)
  - Given two clients with diverged state vectors, when updates sync, then both converge to the same document
- `DOC-UC04` [P2] Member exports the document to Markdown (DOC-R07)
  - Given a document with headings and lists, when exporting to Markdown, then the output mirrors the block tree
- `DOC-UC05` [P3] Member uploads and deletes a file attachment (DOC-R06)
  - Given an uploaded file, when deleted, then the stored object is removed

## databases (DB) - Notion-like databases: typed fields, rows, per-view filters, sorts and board groups shared across grid/board/calendar layouts.
- **DatabaseView**: id, view_id, layout, filters, sorts, groups, field_orders, row_orders
- **Field**: id, name, field_type, type_option
- **Row**: id, cells, meta, cover
- **FieldType**: RichText, Number, DateTime, SingleSelect, MultiSelect, Checkbox, URL, Checklist, LastEditedTime, CreatedTime, Relation, Summary, Translate, Time, Media
- States DatabaseView: grid -> board -> calendar (layout switch keeps rows, filters and sorts)
- `DB-R01` A database consists of fields (columns) and rows; each field has one of the fixed field types.
- `DB-R02` Row cells store values keyed by field id; cell values are validated against the field type before writing.
- `DB-R03` Each database view has its own layout (Grid, Board or Calendar) plus independent filters, sorts and group configuration.
- `DB-R04` Filters combine conditions per field type (text, number, date, select, checkbox, relation, media); all conditions must match for a row to appear.
- `DB-R05` Sorts are ordered multi-key sorts; each sort references a field and an ascending or descending condition.
- `DB-R06` Board views group rows by a select field; each group has its own ordering and collapsed state.
- `DB-R07` Calendar views require a date field to place rows on dates; rows without a date value are hidden or placed in an undated group.
- `DB-R08` Rows have meta data (position for manual ordering, cover, height); manual row order is stored per view.
- `DB-R09` Fields can be reordered, hidden per view, and have per-type options such as select choices with colors.
- `DB-R10` Relation fields link rows across databases; deleting a linked row removes the dangling reference.
- `DB-R11` Rows support comments scoped to a single row.
- `DB-R12` Field and row ordering use fractional positions so inserting between items does not renumber siblings.

**Stories:**
- `DB-UC01` [P1] Member creates a database with fields and rows (DB-R01, DB-R02)
  - Given a grid view, when adding a select field and a row, then the cell stores the selected option id
- `DB-UC02` [P1] Member filters and sorts a database view (DB-R04, DB-R05)
  - Given rows with mixed status, when filtering status equals done and sorting by date descending, then only matching rows appear in order
- `DB-UC03` [P1] Member switches a database to board layout grouped by status (DB-R03, DB-R06)
  - Given a select field, when configuring a board view grouped by it, then rows appear in per-group columns
- `DB-UC04` [P2] Member creates a calendar view over a date field (DB-R07)
  - Given a date field, when switching to calendar, then rows render on their dates
- `DB-UC05` [P2] Member links two databases with a relation field (DB-R10)
  - Given a relation field, when a linked row is deleted, then references are cleaned up

## trash (TR) - Soft-delete lifecycle for views: trash, restore and permanent deletion with descendant handling.
- **TrashItem**: id, name, create_time, modified_time
- States TrashItem: trashed -> restored -> permanently-deleted
- `TR-R01` Moving a view to trash is idempotent-guarded: trashing an already-trashed view is rejected.
- `TR-R02` Trashing a view trashes all its descendant views; the whole subtree becomes unreachable.
- `TR-R03` Trashed views that are favorites are unfavorited first, including all descendants.
- `TR-R04` A locked view cannot be moved to trash.
- `TR-R05` If the trashed view is the currently open view, the current view is reset to empty.
- `TR-R06` Trashed views keep their content; restoring returns the subtree to its original parent position.
- `TR-R07` Trash listing is per user and shows id, name and timestamps of trashed items.
- `TR-R08` Permanent deletion removes the view and its data irreversibly; it cannot be undone.
- `TR-R09` Restoring all trash items restores every trashed view in one operation.
- `TR-R10` Trashed or private-section views are filtered out of folder reads, favorites and recents.

**Stories:**
- `TR-UC01` [P1] Member moves a page to trash and restores it (TR-R01, TR-R02, TR-R06)
  - Given a page with children, when trashed, then children are also trashed
  - Given the page in trash, when restored, then the subtree returns to its parent
- `TR-UC02` [P1] Member permanently deletes a trashed page (TR-R08)
  - Given a trashed page, when permanently deleted, then it no longer appears in trash or reads
- `TR-UC03` [P2] Member empties the whole trash (TR-R09)
  - Given several trashed views, when restore-all is invoked, then all return to the folder
- `TR-UC04` [P2] Locked page cannot be trashed (TR-R04)
  - Given a locked view, when moving to trash, then it is rejected with view-is-locked

## Non-functional
- `NF01` Documents and views are stored as collaborative CRDT state and exchanged as encoded updates with a state vector, so offline edits merge without conflicts.
- `NF02` Most state lives client-side in a per-user SQLite store synced from workspace collab data; the server only persists shared collab snapshots and updates.
- `NF03` Views, rows and documents referenced inside a trashed subtree become unreachable through normal reads until restored.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 8fcee27 on main (tag 0.15.2); coverage is partial and focuses on folder, document and database2 crates plus user workspace entities.
- `A02` Workspace roles are three-valued (owner 0, member 1, guest 2); access levels are four-valued (read-only, read-and-comment, read-and-write, full-access).
- `A03` Local (non-cloud) workspaces exist for self-hosted/offline use and behave like server workspaces minus cloud sharing.

## Constraints
- **team**: AppFlowy-IO upstream community (AGPL-3.0)
- **deadline**: na: continuously developed upstream project on main
- **budget_monthly**: na: open-source project without an infrastructure budget
- **infra_allowed**: ['local_sqlite', 'collab_kv_store', 'appflowy_cloud', 's3_compatible_storage']
- **infra_forbidden**: ['mandatory_central_database', 'managed_only_deployment', 'server_side_only_state']

## Technical plan
- **client**: Flutter/Dart app (appflowy_flutter) with Rust FFI bindings
- **local_store**: per-user SQLite database via flowy-sqlite (local-first)
- **collab_store**: CollabKVDB holding CRDT document state and workspace snapshots
- **backend**: Rust flowy-server exposing local_server and af_cloud implementations
- **sync**: encoded CRDT updates plus state vectors over the wire
- **cloud**: optional AppFlowy Cloud (af_cloud) for hosted workspaces and invitations
- **storage**: optional S3-compatible object storage for attachments
- `D01` Local-first persistence: most state lives in a per-user SQLite store synced from workspace collab data (NF02, constraints.infra_allowed).
  - because: Offline editing and fast reads require client-side state; the server only persists shared collab snapshots.
  - rejected: A mandatory central relational database for all user state (constraints.infra_forbidden).
  - accepted_loss: Two storage layers to keep consistent: local SQLite and collab KV.
  - revisit_when: Sync conflicts or storage divergence become a dominant support cost.
- `D02` Collaborative documents sync as encoded CRDT updates with a state vector (NF01).
  - because: Concurrent edits from multiple clients merge without a central lock or last-write-wins loss.
  - rejected: Operational-transform or whole-document overwrite sync.
  - accepted_loss: CRDT metadata overhead and the need for compaction/garbage collection.
  - revisit_when: Document sizes or edit rates make CRDT overhead unacceptable.
- `D03` Workspace features split by type: local workspaces are offline-only while server workspaces enable invitations, sharing and cloud sync (WS-R12).
  - because: Not every user wants or can reach a cloud backend; local mode must stay fully functional.
  - rejected: Requiring an account and cloud sync for every workspace.
  - accepted_loss: Feature parity diverges between local and server workspaces.
  - revisit_when: Most users adopt server workspaces and local-only edge cases fade.
- `D04` Each view delegates content to a per-layout handler (document, grid, board, calendar) (PG-R11).
  - because: Layouts share tree/favorite/publish semantics but differ in storage and interaction.
  - rejected: A single generic view content model for all layouts.
  - accepted_loss: Layout-specific code paths that must stay consistent on shared operations.
  - revisit_when: A new layout type makes the handler abstraction leak.

## Data model
- **Workspace**: id, name, desc, create_time, type, role
  - role -> WorkspaceMember (one-to-many)
  - id -> WorkspaceInvitation (one-to-many)
  - workspace_id -> View (one-to-many)
  - workspace_id -> Document (one-to-many)
- **WorkspaceMember**: email, name, role, avatar_url, joined_at
  - email -> Workspace (many-to-one)
- **WorkspaceInvitation**: invite_id, workspace_id, workspace_name, inviter_email, invitee_email, role, status
  - workspace_id -> Workspace (many-to-one)
- **SharedPageUser**: email, name, role, access_level, avatar_url
  - email -> View (many-to-many)
- **View**: id, name, desc, icon, layout, parent_view_id, is_favorite, is_published, publish_name, create_time, workspace_id
  - workspace_id -> Workspace (many-to-one)
  - parent_view_id -> View (many-to-one)
  - layout -> ViewLayout (one-to-one)
  - publish_name -> PublishedView (one-to-one)
  - id -> Document (one-to-one)
  - id -> DatabaseView (one-to-one)
  - id -> TrashItem (one-to-one)
- **ViewLayout**: Document, Grid, Board, Calendar, Chat
  - layout -> View (one-to-one)
- **PublishedView**: view_id, publish_name, selected_child_view_ids
  - view_id -> View (many-to-one)
- **Document**: id, workspace_id, blocks, meta
  - workspace_id -> Workspace (many-to-one)
  - blocks -> Block (one-to-many)
  - id -> DocumentSnapshot (one-to-many)
- **Block**: id, ty, parent_id, children_ids, data
  - parent_id -> Block (many-to-one)
  - children_ids -> Block (many-to-many)
  - parent_id -> Document (many-to-one)
- **DocumentSnapshot**: id, document_id, state_vector, doc_state
  - document_id -> Document (many-to-one)
- **DatabaseView**: id, view_id, layout, filters, sorts, groups, field_orders, row_orders
  - view_id -> View (many-to-one)
  - field_orders -> Field (one-to-many)
  - row_orders -> Row (one-to-many)
- **Field**: id, name, field_type, type_option
  - field_orders -> DatabaseView (many-to-many)
  - field_type -> FieldType (many-to-one)
  - id -> Row (many-to-many)
- **Row**: id, cells, meta, cover
  - row_orders -> DatabaseView (many-to-many)
  - cells -> Field (many-to-many)
- **FieldType**: RichText, Number, DateTime, SingleSelect, MultiSelect, Checkbox, URL, Checklist, LastEditedTime, CreatedTime, Relation, Summary, Translate, Time, Media
  - field_type -> Field (one-to-many)
- **TrashItem**: id, name, create_time, modified_time
  - id -> View (one-to-one)

## Contracts
- Contract `collab_sync` [event] documents -> databases -> workspaces (DOC-R02, DOC-R03, DOC-R05, DOC-R10, NF01)
  - idempotency: Encoded updates plus a state vector make re-delivery safe; identical updates merge idempotently (DOC-R03).
  - on_failure: Missed updates are recovered by re-syncing from the last state vector; offline edits merge on reconnect (DOC-R03, DOC-R02).
- Contract `view_tree_ops` [http] pages -> workspaces -> trash (PG-R02, PG-R03, PG-R06, PG-R07, PG-R10, TR-R02)
  - idempotency: View moves reject self-ancestor cycles; duplicate assigns fresh ids; favorite state resets on trash (PG-R03, PG-R06, TR-R03).
- Contract `publish_view` [http] pages -> AppFlowy Cloud (af_cloud) hosted backend (PG-R08, PG-R09, WS-R05)
  - idempotency: Publishing the same view twice is rejected; unpublish removes public access and anonymous reads return 404 (PG-R08, PG-R09).
- Contract `workspace_invite` [http] workspaces -> SMTP email provider for invitations (WS-R07, WS-R08, WS-R09, WS-R12)
  - idempotency: Invitations carry invitee email plus role; only server workspaces support them (WS-R07, WS-R12).
- Contract `trash_lifecycle` [job] trash -> pages (TR-R01, TR-R02, TR-R04, TR-R06, TR-R08, TR-R09)
  - idempotency: Trashing an already-trashed view is rejected; restore returns the subtree to its original parent (TR-R01, TR-R06).
  - on_failure: Permanent deletion is irreversible; restore-all is a single operation (TR-R08, TR-R09).
- Contract `attachment_upload` [job] documents -> S3-compatible object storage for attachments (DOC-R06)
  - idempotency: Files are uploaded per document and referenced by blocks; deleting a file removes the reference (DOC-R06).
  - on_failure: Failed uploads leave the block without a resolvable attachment reference (DOC-R06).
- Contract `database_view_sync` [http] databases -> pages (DB-R01, DB-R03, DB-R04, DB-R05, DB-R08, PG-R12)
  - idempotency: Each database view references the same underlying rows with independent filters, sorts and orders (PG-R12, DB-R03).

---
Gate status: OK
