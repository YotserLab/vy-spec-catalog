# Spec (generated; do not edit)

**Local-first markdown note-taking app that synchronizes notebooks, to-dos, tags and attachments across devices through pluggable targets with optional end-to-end encryption.**  (size M)

**Users:** user: Notebook owner using desktop, mobile or CLI clients against a local SQLite database; collaborator: User invited into a shared folder or note on Joplin Server with read or write permissions; published_viewer: Anonymous web visitor reading a folder published through a public share link

**Scope:** note and to-do lifecycle, trash and conflict copies; notebook (folder) hierarchy, nesting rules and share-id propagation; tags, note-tag links and aggregated tag listings; file attachments (resources) with fetch lifecycle, OCR metadata and share duplication; sync engine core: change tracking, per-target state, deletions, conflicts and E2EE upload; Joplin Server share invitations, permissions, publish and PPK re-encryption from the client side

**Out of scope:** desktop, mobile and CLI application shells, screens and editor UI behavior; plugin system, AI services, OCR driver implementations and whisper voice typing; Joplin Server backend internals, its database schema and REST API implementation; web clipper, OneNote converter and other import/export frontends; alarms and todo reminder scheduling; third-party sync target client protocol details beyond the driver abstraction

## notes (NOT) - Note lifecycle in a local-first markdown notebook app - creation, to-dos, encryption flags, trash and conflict copies.
- **Note**: id, title, body, parent_id, is_todo, todo_due, todo_completed, markup_language, is_conflict, conflict_original_id, is_locked, is_shared, share_id, deleted_time, encryption_applied, encryption_cipher_text, master_key_id, latitude, longitude, altitude, source, source_application, source_url, order, user_created_time, user_updated_time, created_time, updated_time
- **Revision**: id, item_id, item_type, item_updated_time, title_diff, body_diff, metadata_diff, encryption_applied, is_locked
- **SmartFilter**: id, title, conditions
- States Note: active -> trashed -> permanently_deleted
- `NOT-R01` A note's parent_id references a notebook (folder) or is empty for the root level of the notebook tree.
- `NOT-R02` markup_language identifies the editor format of the body; Markdown and HTML are the supported markup languages.
- `NOT-R03` A to-do is a note with is_todo = 1; switching a note between note and to-do resets todo_due and todo_completed to 0.
- `NOT-R04` Toggling a to-do's completion sets todo_completed to the current timestamp, or back to 0 when already completed.
- `NOT-R05` Notes, folders, tags and resources are indexed for full-text search in a dedicated FTS table keyed by item id and item type.
- `NOT-R06` A sync-conflict duplicate is stored as a separate note with is_conflict = 1 and conflict_original_id pointing to the original note.
- `NOT-R07` A conflict copy preserves every field of the current local version except id, is_conflict and conflict_original_id.
- `NOT-R08` Deleting a note sets deleted_time (soft delete to trash); revisions and attached resources are kept while the note is in trash.
- `NOT-R09` Permanently deleting a note also deletes all of its revisions.
- `NOT-R10` Items inside a read-only share (can_write = 0) reject modifications, moves and deletions.
- `NOT-R11` A note may be locked (is_locked = 1), storing title and body encrypted with a per-note key distinct from the profile E2EE key.
- `NOT-R12` Saving a locked note requires content loaded through a gated unlocked load; plaintext saves of locked notes are rejected while the feature is enabled.
- `NOT-R13` When the note-lock feature is disabled, locked notes behave as normal notes but a decrypted locked note cannot be saved.
- `NOT-R14` is_shared marks notes and folders published or shared; for encrypted items the flag must be read from the decrypted ciphertext, never from plaintext fields.
- `NOT-R15` Revisions are created automatically for note edits at most once per configured minimum interval between revisions.

**Stories:**
- `NOT-UC01` [P1] User creates a markdown note inside a notebook (NOT-R01, NOT-R02)
  - Given a notebook folder, when the user saves a note with a title and markdown body, then the note is stored with parent_id of that folder
  - Given a note saved from the rich-text editor, when markup_language is set, then the body is interpreted as HTML
- `NOT-UC02` [P1] User converts a note into a to-do and completes it (NOT-R03, NOT-R04)
  - Given a plain note, when the user marks it as a to-do, then is_todo becomes 1 and todo fields reset to 0
  - Given an incomplete to-do, when the user toggles completion, then todo_completed becomes a timestamp and the to-do counts as completed
  - Given a completed to-do, when the user toggles completion again, then todo_completed returns to 0
- `NOT-UC03` [P1] User deletes a note and later restores or permanently deletes it (NOT-R08, NOT-R09)
  - Given a note with revisions, when the user deletes it, then deleted_time is set and revisions are kept
  - Given a note in trash, when the user permanently deletes it, then its revisions are deleted too
- `NOT-UC04` [P2] Sync engine records a content conflict as a duplicate note (NOT-R06, NOT-R07)
  - Given a note modified both locally and remotely since last sync, when sync runs, then a copy flagged is_conflict with conflict_original_id is created
  - Given a conflict copy, when fields are compared to the local version, then only id, is_conflict and conflict_original_id differ
- `NOT-UC05` [P2] User locks a sensitive note behind a second password (NOT-R11, NOT-R12, NOT-R13)
  - Given an unlocked note-lock session, when the user locks a note, then title and body are stored encrypted under the note key and plaintext revision data is cleared
  - Given note lock disabled, when a locked note is loaded, then it behaves as a normal note but cannot be saved decrypted

## notebooks (NBF) - Notebook (folder) hierarchy, trash handling, share-id and publish propagation across the tree.
- **Folder**: id, title, parent_id, icon, is_shared, share_id, deleted_time, encryption_applied, encryption_cipher_text, master_key_id, user_created_time, user_updated_time, created_time, updated_time
- States Folder: active -> trashed -> permanently_deleted
- `NBF-R01` A folder cannot be set as its own parent, and moving a folder under one of its descendants is rejected to prevent hierarchy cycles.
- `NBF-R02` Deleting a folder recursively deletes the notes, sub-folders and resources it contains.
- `NBF-R03` Deleting a folder sets deleted_time; the trash folder and deleted folders are excluded from normal folder listings.
- `NBF-R04` Sharing a folder propagates share_id to all descendant folders, notes and resources; moving an item out of a shared folder clears share_id immediately.
- `NBF-R05` Publishing a folder sets is_shared = 1 on all descendants; unpublishing clears it.
- `NBF-R06` For encrypted folders, is_shared must be derived from decrypted content and is not applied to children while still encrypted.
- `NBF-R07` Folder title and icon participate in E2EE; when encryption_applied = 1 the readable fields live in encryption_cipher_text.
- `NBF-R08` Items inside a read-only share reject creating children, moving items into them, modifications and deletions.
- `NBF-R09` Clearing share_id from items that are no longer part of a share does not change their updated_time.
- `NBF-R10` Recursive tree operations such as node counting are guarded against cycles so a corrupted hierarchy cannot loop forever.
- `NBF-R11` Conflict-note copies are excluded from share_id propagation.
- `NBF-R12` Folder ordering and sorting tolerate deleted folders and folders appearing in cycles without error.

**Stories:**
- `NBF-UC01` [P1] User organizes notes into nested notebooks (NBF-R01, NBF-R03)
  - Given a folder tree, when the user moves a folder under its own descendant, then the move is rejected
  - Given a folder with notes and sub-folders, when the user deletes it, then all descendants are deleted and the folder enters trash
- `NBF-UC02` [P1] User shares a notebook with a collaborator (NBF-R04, NBF-R08)
  - Given a folder with nested folders and notes, when it is shared, then share_id is applied to every descendant
  - Given a read-only shared folder, when a recipient tries to add a child note, then the operation is rejected
  - Given a shared folder, when an item is moved out of it, then its share_id is cleared
- `NBF-UC03` [P2] User publishes a notebook to the web (NBF-R05, NBF-R06)
  - Given a published folder, when descendants are listed, then is_shared = 1 on all of them
  - Given an encrypted folder being published, when children are still encrypted, then is_shared is not applied to them
  - Given an unpublished folder, when the publish is removed, then is_shared is cleared from descendants
- `NBF-UC04` [P3] Maintenance pass cleans share ids after a share is removed (NBF-R09, NBF-R11)
  - Given items whose share no longer exists, when consistency runs, then share_id is cleared without bumping updated_time

## tags (TAG) - Tag entities, note-tag links and tag listings with aggregated note counts.
- **Tag**: id, title, parent_id, is_shared, share_id, deleted_time, encryption_applied, encryption_cipher_text, user_created_time, user_updated_time, created_time, updated_time
- **NoteTag**: id, note_id, tag_id, type_
- `TAG-R01` Tag titles are unique per profile; renaming a tag to an existing title is rejected.
- `TAG-R02` Tag title matching is case-insensitive for standard ASCII characters when detecting duplicates.
- `TAG-R03` Adding a tag by an already-used title returns or reuses the existing tag instead of creating a duplicate.
- `TAG-R04` A note's tags are derived from the NoteTag join rows linking note_id to tag_id.
- `TAG-R05` Tag listings exclude tags that have no associated non-deleted notes.
- `TAG-R06` Per-tag note counts exclude notes in trash (deleted_time set).
- `TAG-R07` Tag listing can aggregate note_count and todo_completed_count per tag.
- `TAG-R08` Tags participate in E2EE: when encryption_applied = 1 the title is stored in encryption_cipher_text.
- `TAG-R09` Tags inside a read-only share reject modifications and deletions.
- `TAG-R10` Tags can be nested via parent_id, allowing tag hierarchies.

**Stories:**
- `TAG-UC01` [P1] User tags a note and finds it later through the tag list (TAG-R03, TAG-R04, TAG-R05)
  - Given an existing tag 'work', when the user tags another note with 'work', then the same tag is reused and both notes are linked
  - Given a tag whose notes are all deleted, when the tag list loads, then the tag is not shown
- `TAG-UC02` [P2] User browses tags with note and completed-to-do counts (TAG-R06, TAG-R07)
  - Given tags with mixed notes, when the tag list loads, then each tag shows a note_count excluding trashed notes and a todo_completed_count
- `TAG-UC03` [P3] User renames a tag without colliding with an existing one (TAG-R01, TAG-R02)
  - Given tags 'Work' and 'work', when a rename targets a case-variant of an existing title, then the rename is rejected as duplicate

## resources (RES) - File attachments (resources): blob metadata, local fetch lifecycle, OCR and share duplication.
- **Resource**: id, title, filename, mime, size, file_extension, blob_updated_time, is_shared, share_id, is_locked, encryption_applied, encryption_blob_encrypted, encryption_cipher_text, ocr_status, ocr_text, ocr_error, ocr_driver_id, user_created_time, user_updated_time, created_time, updated_time
- **NoteResource**: id, note_id, resource_id
- **ResourceLocalState**: id, resource_id, fetch_status, fetch_error
- States ResourceLocalState: idle -> started -> done | error
- `RES-R01` A resource stores blob metadata (mime, size, filename, file_extension, title); the binary blob itself is stored separately from the row.
- `RES-R02` A locally created resource starts with fetch_status DONE; a resource awaiting remote fetch starts IDLE.
- `RES-R03` fetch_status transitions IDLE -> STARTED -> DONE or ERROR; a fetch interrupted while STARTED is reset to IDLE by maintenance.
- `RES-R04` Images below the required dimensions are resized when the resource is saved.
- `RES-R05` blob_updated_time changes only when the underlying blob content changes, not on metadata-only edits.
- `RES-R06` Resources are attached to notes through NoteResource rows; a resource not referenced by any note is orphaned.
- `RES-R07` Resources participate in E2EE with separate flags for metadata encryption and blob encryption (encryption_applied, encryption_blob_encrypted).
- `RES-R08` OCR progress is tracked per resource via ocr_status, ocr_text, ocr_error and ocr_driver_id.
- `RES-R09` Resources inside a read-only share reject modifications and deletions.
- `RES-R10` Sharing a note automatically duplicates its resources into the share so recipients get their own copies.
- `RES-R11` When the download mode is on-demand, a resource whose fetch_status is not DONE reports as not downloaded until fetched.
- `RES-R12` A failed fetch records the error in fetch_error and leaves fetch_status ERROR until retried.

**Stories:**
- `RES-UC01` [P1] User attaches an image to a note (RES-R01, RES-R02, RES-R04)
  - Given a local image file, when it is attached to a note, then a resource row stores mime/size/filename and fetch_status is DONE
  - Given a small image below required dimensions, when saved, then it is resized
- `RES-UC02` [P1] Client fetches a resource blob from the sync target (RES-R03, RES-R11, RES-R12)
  - Given an on-demand resource with fetch_status IDLE, when displayed, then it is reported as not downloaded until fetched
  - Given a fetch that fails, when the error is recorded, then fetch_status is ERROR and fetch_error holds the message
  - Given a fetch interrupted mid-download, when maintenance runs, then the stale STARTED status resets to IDLE
- `RES-UC03` [P2] User shares a note that has attachments (RES-R10, RES-R09)
  - Given a note with resources being shared, when the share is created, then the resources are duplicated into the share scope
  - Given a read-only shared resource, when a recipient tries to modify it, then the operation is rejected
- `RES-UC04` [P3] OCR extracts text from an attached document (RES-R08)
  - Given a resource eligible for OCR, when processing runs, then ocr_status/ocr_text/ocr_error reflect the outcome

## sync (SYN) - Sync engine core - change tracking, per-target sync state, deletions propagation, conflicts and E2EE upload.
- **SyncItem**: id, item_type, item_id, item_location, sync_target, sync_time, remote_item_updated_time, sync_disabled, sync_disabled_reason, sync_warning_ignored, force_sync, base_body, base_title, base_conflict_note_id
- **ItemChange**: id, item_type, item_id, type, source, created_time, before_change_item
- **DeletedItem**: id, item_type, item_id, sync_target, deleted_time
- `SYN-R01` Every local change to a syncable item is recorded in item_changes with type CREATE (1), UPDATE (2) or DELETE (3) plus a change source.
- `SYN-R02` Each synced item has a sync_items row per sync target storing item_location, sync_time, remote_item_updated_time, sync_disabled and reason.
- `SYN-R03` Deleting an item creates a deleted_items entry per sync target; the entry is removed once the deletion has been processed by that target.
- `SYN-R04` When both local and remote versions changed since the last sync, the divergence is detected via sync_items base fields and sync_time.
- `SYN-R05` A content conflict is resolved by keeping the local version and creating an is_conflict duplicate of the incoming remote version.
- `SYN-R06` Note conflicts can be auto-merged when auto-merge is enabled; otherwise a manual conflict resolution flow is offered.
- `SYN-R07` Conflict state for a conflict note stores base title/body, remote title/body and remote_updated_time keyed by the conflict note id.
- `SYN-R08` The sync target is selected by a numeric setting; target ids are stable (none, memory, filesystem, OneDrive, Nextcloud, WebDAV, Dropbox, Joplin Server, Joplin Cloud).
- `SYN-R09` With E2EE enabled, item title/body are encrypted before upload and the encryption state travels with the item.
- `SYN-R10` Items can be excluded from sync via sync_disabled = 1 with a reason; a sync warning can be acknowledged via sync_warning_ignored.
- `SYN-R11` force_sync on a sync_items row forces re-upload of that item on the next sync.
- `SYN-R12` Revisions are syncable items and carry title_diff, body_diff and metadata_diff plus their own encryption state.
- `SYN-R13` Syncable item types include notes, folders, tags, resources and revisions; master keys and settings sync through dedicated channels.
- `SYN-R14` Sync targets are pluggable through a file-api driver interface supporting local filesystem and remote protocols.

**Stories:**
- `SYN-UC01` [P1] Two devices converge on the same notebook state (SYN-R01, SYN-R02, SYN-R03, SYN-R04)
  - Given a note created on device A, when A syncs and device B syncs, then B creates the same note locally
  - Given a note deleted on device A, when deletion syncs, then B's copy is deleted via the deleted_items tracking
  - Given a note edited on both devices since last sync, when sync runs, then the divergence is detected
- `SYN-UC02` [P1] Sync engine handles a write-write conflict (SYN-R05, SYN-R06, SYN-R07)
  - Given both sides modified a note, when auto-merge is enabled, then a merged result is attempted
  - Given auto-merge disabled or failing, when sync detects the conflict, then a conflict note copy is created linked to the original
  - Given a conflict note, when the user resolves it, then base/remote state stored in conflict_note_states guides the resolution
- `SYN-UC03` [P2] User switches or configures the sync target (SYN-R08, SYN-R14)
  - Given target id 0 (none), when set, then no synchronization occurs
  - Given a WebDAV/Dropbox/OneDrive/Nextcloud/Joplin Server target, when configured, then items upload through the file-api driver for that target
- `SYN-UC04` [P2] Profile with E2EE uploads encrypted items (SYN-R09, SYN-R12)
  - Given E2EE enabled, when a note syncs, then title and body are stored as encryption_cipher_text on the remote
  - Given a locked note, when its revisions sync, then revision diffs carry their own encryption state
- `SYN-UC05` [P3] Item excluded from sync after a warning (SYN-R10, SYN-R11)
  - Given an item that triggers a sync warning, when the user ignores it, then sync_warning_ignored marks it and sync continues
  - Given an item with sync_disabled = 1, when sync runs, then the item is skipped with its recorded reason
  - Given force_sync = 1 on a sync item, when sync runs, then the item is re-uploaded

## share (SHR) - Joplin Server sharing and publishing - shared folders/notes, invitations, per-recipient permissions and PPK re-encryption.
- **StateShare**: id, type, folder_id, note_id, master_key_id, user
- **ShareUser**: id, share_id, user_id, status, can_read, can_write
- **ShareInvitation**: id, master_key, share, status, can_read, can_write
- States ShareInvitation: waiting -> accepted | rejected
- `SHR-R01` Share types are note (1), folder (3) and published folder (4); each share references exactly one folder_id or note_id.
- `SHR-R02` Sharing a folder applies share_id to all descendant folders, notes and resources; unsharing clears it.
- `SHR-R03` Each share recipient has a share_user row with status and can_read/can_write permissions.
- `SHR-R04` Sharing encrypted items re-encrypts the content to the recipient's public-private key so the owner master key is never exposed.
- `SHR-R05` Share invitations are answered by the recipient: accepting imports the shared tree locally, rejecting discards it.
- `SHR-R06` Publishing a folder creates a public share link; unpublishing removes it.
- `SHR-R07` A recipient can leave a shared folder, which removes the local copy associated with that share.
- `SHR-R08` The owner can update a recipient's can_read/can_write permissions or remove the recipient entirely.
- `SHR-R09` Sharing a note recursively includes its resources, duplicating them into the share.
- `SHR-R10` A recipient joining a read-only share gets read-only local copies that reject modifications.
- `SHR-R11` The client tracks recipient public keys by fingerprint, remembering the last shared key and the last confirmed key for change detection.
- `SHR-R12` Share and share_user state is cached locally and refreshed from the server; invitations are polled/refreshed periodically.

**Stories:**
- `SHR-UC01` [P1] Owner shares an encrypted notebook with a collaborator (SHR-R02, SHR-R03, SHR-R04)
  - Given an E2EE folder, when it is shared with a recipient, then content is re-encrypted to the recipient's public key and share_id propagates to descendants
  - Given a recipient with can_read = 1 and can_write = 0, when they open the folder, then items are read-only locally
- `SHR-UC02` [P1] Recipient accepts or rejects a share invitation (SHR-R05)
  - Given a pending invitation, when the recipient accepts, then the shared tree is imported locally
  - Given a pending invitation, when the recipient rejects, then nothing is imported and the invitation is discarded
- `SHR-UC03` [P2] Owner publishes a folder to the web (SHR-R01, SHR-R06)
  - Given a folder, when the owner publishes it, then a published-folder share (type 4) is created and descendants get is_shared = 1
  - Given a published folder, when unpublished, then the public share is removed and is_shared cleared
- `SHR-UC04` [P2] Owner adjusts collaborator permissions (SHR-R08, SHR-R10)
  - Given a share recipient, when the owner sets can_write = 1, then the recipient's local copies become editable
  - Given a recipient removed from the share, when state refreshes, then their access is revoked
- `SHR-UC05` [P3] Recipient leaves a shared folder (SHR-R07)
  - Given a joined shared folder, when the recipient leaves, then the local share copy is removed

## Non-functional
- `NF01` All timestamps are stored as Unix epoch milliseconds; user_created_time and user_updated_time preserve the original device time while created_time and updated_time track local change time.
- `NF02` Storage is a local SQLite database; sync targets are pluggable through a file-api driver abstraction covering filesystem and remote protocols.
- `NF03` E2EE is opt-in per profile; encrypted fields store encryption_cipher_text plus master_key_id so items stay opaque until decrypted locally.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream laurent22/joplin at commit 406522898c2d1ef082bda29cd970deeefa81d12d on branch dev, focused on the packages/lib core.
- `A02` Mobile, desktop and CLI shells, plugins, Joplin Server backend, OCR drivers and AI features are out of scope; share behavior is described from the client side.
- `A03` The repository is AGPL-3.0-or-later except packages/server which ships under the Joplin Server Personal Use License; extraction covers the client core only.

## Constraints
- **team**: laurent22/joplin upstream community (Joplin core maintainer plus contributors)
- **deadline**: na: continuously developed upstream project on the dev branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['local_sqlite_database', 'desktop_mobile_cli_clients', 'pluggable_sync_targets', 'optional_joplin_server']
- **infra_forbidden**: ['mandatory_cloud_backend', 'multi_tenant_server', 'always_online_requirement']

## Technical plan
- **language**: TypeScript core (packages/lib) shared by desktop, mobile and CLI clients
- **storage**: Local SQLite database per profile; all timestamps are Unix epoch milliseconds (NF01)
- **sync**: Pluggable file-api drivers (filesystem, WebDAV, S3, Dropbox, OneDrive, Nextcloud, Joplin Server/Cloud)
- **crypto**: Opt-in end-to-end encryption with per-item cipher text, master keys and recipient public-private keys (NF03)
- **search**: Dedicated FTS index table keyed by item id for notes, folders, tags and resources
- **sharing**: Client-side share model: share_id propagation, per-recipient permissions and PPK re-encryption
- **clients**: Electron desktop, React Native mobile and terminal CLI shells over the same lib core
- `D01` Local-first storage: every mutation is journaled in item_changes and applied to the local SQLite database before any sync.
  - because: The app must work fully offline per constraints.infra_forbidden (always_online_requirement); item_changes doubles as sync queue and audit trail (SYN-R01).
  - rejected: A server-authoritative model where the backend owns the data.
  - accepted_loss: Conflict resolution and deletion tracking add per-item bookkeeping tables.
  - revisit_when: A real-time collaborative editing mode is introduced.
- `D02` Pluggable sync targets behind a file-api driver abstraction with stable numeric target ids.
  - because: Users choose filesystem, WebDAV, S3 or Joplin Server without code changes (SYN-R08, SYN-R14, NF02).
  - rejected: A single built-in sync protocol tied to one backend.
  - accepted_loss: Each driver must implement the same upload/download/delete contract and its own error modes.
  - revisit_when: A driver interface cannot express a needed target capability.
- `D03` Per-recipient PPK re-encryption for shared encrypted items instead of sharing the owner master key.
  - because: Recipients must decrypt content without ever holding the owner's master key (SHR-R04, SHR-R11).
  - rejected: Sharing the owner master key or a group key.
  - accepted_loss: Re-sharing to new recipients requires re-encrypting content for each PPK.
  - revisit_when: A group-key or MLS-style encryption scheme is adopted.
- `D04` Sync conflicts keep the local version canonical and materialize the remote version as an is_conflict duplicate.
  - because: Losing either version is unacceptable; the conflict copy preserves the remote state for manual resolution (SYN-R05, NOT-R06).
  - rejected: Last-write-wins or automatic merge for all conflicts.
  - accepted_loss: Users must resolve conflicts manually unless note auto-merge applies (SYN-R06).
  - revisit_when: Auto-merge quality improves enough to make manual conflicts rare.

## Data model
- **Folder**: id, title, parent_id, icon, is_shared, share_id, deleted_time, encryption_applied, encryption_cipher_text, master_key_id, user_created_time, user_updated_time, created_time, updated_time
  - parent_id -> Folder (many-to-one)
  - share_id -> StateShare (many-to-one)
- **Note**: id, title, body, parent_id, is_todo, todo_due, todo_completed, markup_language, is_conflict, conflict_original_id, is_locked, is_shared, share_id, deleted_time, encryption_applied, encryption_cipher_text, master_key_id, latitude, longitude, altitude, source, source_application, source_url, order, user_created_time, user_updated_time, created_time, updated_time
  - parent_id -> Folder (many-to-one)
  - conflict_original_id -> Note (many-to-one)
  - NoteResource -> Resource (many-to-many)
  - share_id -> StateShare (many-to-one)
- **Revision**: id, item_id, item_type, item_updated_time, title_diff, body_diff, metadata_diff, encryption_applied, is_locked
  - item_id -> Note (many-to-one)
- **SmartFilter**: id, title, conditions
- **Resource**: id, title, filename, mime, size, file_extension, blob_updated_time, is_shared, share_id, is_locked, encryption_applied, encryption_blob_encrypted, encryption_cipher_text, ocr_status, ocr_text, ocr_error, ocr_driver_id, user_created_time, user_updated_time, created_time, updated_time
  - resource_id -> NoteResource (one-to-many)
  - resource_id -> ResourceLocalState (one-to-one)
  - share_id -> StateShare (many-to-one)
- **NoteResource**: id, note_id, resource_id
  - note_id -> Note (many-to-one)
  - resource_id -> Resource (many-to-one)
- **ResourceLocalState**: id, resource_id, fetch_status, fetch_error
  - resource_id -> Resource (many-to-one)
- **StateShare**: id, type, folder_id, note_id, master_key_id, user
  - folder_id -> Folder (many-to-one)
  - note_id -> Note (many-to-one)
  - share_id -> ShareUser (one-to-many)
- **ShareUser**: id, share_id, user_id, status, can_read, can_write
  - share_id -> StateShare (many-to-one)
- **ShareInvitation**: id, master_key, share, status, can_read, can_write
  - share -> StateShare (many-to-one)
- **SyncItem**: id, item_type, item_id, item_location, sync_target, sync_time, remote_item_updated_time, sync_disabled, sync_disabled_reason, sync_warning_ignored, force_sync, base_body, base_title, base_conflict_note_id
  - sync_target -> DeletedItem (one-to-many)
  - item_id -> ItemChange (one-to-many)
- **ItemChange**: id, item_type, item_id, type, source, created_time, before_change_item
  - item_id -> SyncItem (many-to-one)
- **DeletedItem**: id, item_type, item_id, sync_target, deleted_time
  - sync_target -> SyncItem (many-to-one)
- **Tag**: id, title, parent_id, is_shared, share_id, deleted_time, encryption_applied, encryption_cipher_text, user_created_time, user_updated_time, created_time, updated_time
  - parent_id -> Tag (many-to-one)
  - NoteTag -> Note (many-to-many)
  - share_id -> StateShare (many-to-one)
- **NoteTag**: id, note_id, tag_id, type_
  - note_id -> Note (many-to-one)
  - tag_id -> Tag (many-to-one)

## Contracts
- Contract `sync_cycle` [job] sync -> notebooks -> notes -> resources -> tags (SYN-R01, SYN-R02, SYN-R08, SYN-R10, SYN-R11, SYN-R13, SYN-R14)
  - idempotency: Each sync_items row per target records item_location, sync_time and remote_item_updated_time so already-synced items are skipped; force_sync overrides (SYN-R02, SYN-R11).
  - on_failure: Failed uploads mark the item via sync_warning_ignored/sync_disabled_reason and are retried on the next cycle (SYN-R10, SYN-R11).
- Contract `conflict_resolution` [job] sync -> notes (SYN-R04, SYN-R05, SYN-R06, SYN-R07, NOT-R06, NOT-R07)
  - idempotency: Divergence is detected from base/remote snapshots in sync_items; the local version stays canonical and the remote becomes an is_conflict duplicate (SYN-R04, SYN-R05, NOT-R06).
  - on_failure: When auto-merge is disabled a manual resolution flow is offered; the conflict note keeps both versions for the user (SYN-R06, SYN-R07).
- Contract `deletion_propagation` [event] sync -> sync (SYN-R03)
  - idempotency: A deleted_items entry per target is removed only after the target processes the deletion, so delivery is never assumed (SYN-R03).
  - on_failure: Unprocessed deletions stay in deleted_items and are retried on the next sync cycle (SYN-R03).
- Contract `resource_fetch` [job] resources -> notes (RES-R02, RES-R03, RES-R05, RES-R11, RES-R12)
  - idempotency: fetch_status transitions IDLE -> STARTED -> DONE or ERROR; an interrupted STARTED fetch resets to IDLE for retry (RES-R03).
  - on_failure: A failed fetch records fetch_error and leaves fetch_status ERROR until retried (RES-R12).
- Contract `share_invitation` [http] share -> Joplin Server (SHR-R03, SHR-R05, SHR-R11, SHR-R12)
  - idempotency: Invitations are answered once by the recipient; accepting imports the shared tree locally and rejecting discards it (SHR-R05).
  - on_failure: na: synchronous request/response; a rejected or expired invitation simply discards the pending share.
- Contract `share_publish` [http] share -> Joplin Server (SHR-R02, SHR-R06, SHR-R09, NBF-R05)
  - idempotency: Publishing sets is_shared on all descendants and creates one public link; unpublishing clears both (SHR-R02, SHR-R06, NBF-R05).
  - on_failure: na: synchronous call; failure leaves the folder unpublished locally.
- Contract `e2ee_upload` [job] sync -> notes -> notebooks -> tags -> resources (SYN-R09, NBF-R06, NBF-R07, NOT-R14, TAG-R08, RES-R07)
  - idempotency: With E2EE enabled, title/body are encrypted before upload and the encryption state travels with the item; re-upload of unchanged ciphertext is skipped by sync_items (SYN-R09).
  - on_failure: Ciphertext stays opaque until decrypted locally; an encryption failure aborts the upload for that item (SYN-R09, NBF-R07).

---
Gate status: OK
