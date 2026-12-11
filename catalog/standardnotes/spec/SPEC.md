# Spec (generated; do not edit)

**End-to-end encrypted note-taking platform where every item (note, file, tag, view, component) is encrypted client-side and synced through a dumb server that cannot read it.**  (size L)

**Users:** user: Authenticated account holder who creates, edits and syncs their encrypted items across devices; vault_member: Member of a shared vault who can read and write items inside that vault under its own key system; visitor: Anonymous reader of a published page (Listed) or a shared note link

**Scope:** encrypted item model: notes, tags, smart views, files, components and key items with common flags (trash, star, pin, archive, lock, protect); sync protocol: push dirty payloads, paginated pull with sync tokens, deleted items, read-only sessions, offline queue and conflict copies; cryptography: root key derivation, items keys, payload encryption, protocol versions, key recovery and local storage encryption; authentication: sign-up/sign-in, sessions, MFA, strict sign-in and expired-session recovery; file attachments: encrypted chunked upload/download through short-lived tokens; extensions: components, themes and editors with declared permissions and note types; vaults: multiple key systems per account and shared vaults with members; plans: feature gating by subscription and server-driven feature repositories

**Out of scope:** web, desktop and mobile application shells, screens and editor UI behavior; server-side implementation of the sync API, payments processing and Listed publishing backend; sncrypto primitive internals and platform keychain implementations; clipper, toast, icons and other auxiliary packages; shared vault invitation and member-management flows beyond the listing model; i18n, analytics and release tooling; key recovery by trusted contacts (asymmetric message flows are modeled only as data)

## notes (NOT) - Encrypted items that make up user content - notes with types and editors, hierarchical tags, predicate-based smart views, and common item flags including trash, star, pin, archive and lock.
- **Note**: uuid, content_type, title, text, noteType, editorIdentifier, references, trashed, starred, pinned, archived, locked, protected, conflict_of, appData, created_at, updated_at, user_modified_at
- **Tag**: uuid, title, parent, expanded, preferences
- **SmartView**: uuid, name, predicate, icon
- States Note: active -> trashed -> restored -> permanently_deleted
- `NOT-R01` Every item is an encrypted payload identified by a UUID and a content type; notes, tags, views, files and key items share the same item envelope.
- `NOT-R02` Common flags on any item are trashed, starred, pinned, archived, locked and protected; trashing an item keeps its content and removes it from default listings.
- `NOT-R03` Emptying the trash permanently deletes every trashed note; the deletion propagates to the server as deleted items on next sync.
- `NOT-R04` A note carries a note type (plain, markdown, rich text, code, task, spreadsheet, authentication, super or unknown) chosen from its editor identifier.
- `NOT-R05` A note remembers which editor last edited it and the caret position; caret-only differences never create a conflict copy.
- `NOT-R06` Tags form a hierarchy through references to parent tags; a tag cannot be its own parent or a descendant of itself.
- `NOT-R07` Notes link to tags and files through content references; a file cannot be linked to a note that lives in a different vault.
- `NOT-R08` Smart views filter notes by a predicate over item content; system views cover all notes, files, archived, trashed, untagged, starred and conflicts.
- `NOT-R09` A conflict copy is a duplicated item whose content records the uuid of the item it conflicts with, and it is excluded from normal listings until resolved.
- `NOT-R10` Pinning, archiving and protecting an item are internal mutations that do not update the user-modified timestamp.
- `NOT-R11` Deleting an item removes it locally and queues a deleted payload; other items referencing it keep their references until cleaned.
- `NOT-R12` Notes support protected mode that hides content behind an additional local passcode challenge before display.

**Stories:**
- `NOT-UC01` [P1] User writes and organizes notes with tags and views (NOT-R01, NOT-R04, NOT-R06, NOT-R08)
  - Given a user, when they create a note with the markdown editor, then the note stores noteType markdown and the editor identifier
  - Given a tag hierarchy, when a user creates a child tag under a parent, then the parent reference is recorded
  - Given starred notes, when the user opens the starred system view, then only starred notes are listed
- `NOT-UC02` [P1] User trashes and restores notes (NOT-R02, NOT-R03)
  - Given a note, when the user trashes it, then it disappears from normal listings and appears in the trash view
  - Given trashed notes, when the user empties the trash, then all of them are permanently deleted and queued for sync
  - Given a trashed note, when the user restores it, then it returns to active listings
- `NOT-UC03` [P2] User links files and tags to notes across vaults (NOT-R07, NOT-R11)
  - Given a file and a note in the same vault, when the user links them, then the file records the note reference
  - Given a file and a note in different vaults, when the user tries to link them, then the operation is rejected
- `NOT-UC04` [P2] User resolves a sync conflict copy (NOT-R05, NOT-R09)
  - Given a note edited on two devices, when sync detects divergence, then a conflict copy linked by conflict_of is created
  - Given a conflict copy differing only in caret position, when compared, then no conflict is created
- `NOT-UC05` [P3] User protects sensitive notes with a passcode (NOT-R12)
  - Given a protected note, when it is displayed without unlocking, then its content stays hidden

## sync (SYN) - Encrypted item synchronization - pushing dirty payloads, paginated pulls with sync and pagination tokens, deleted items, read-only sessions, offline queueing and server conflict handling.
- **Payload**: uuid, content_type, items_key_id, enc_item_key, content, created_at, updated_at, required_version
- **DeletedPayload**: uuid, content_type, deleted
- **SyncState**: last_sync_token, pagination_token
- States SyncState: idle -> syncing -> idle | out_of_sync
- States Payload: local_dirty -> synced -> remote_updated -> local_dirty
- `SYN-R01` Sync pushes only dirty items and deleted items; clean items are never re-uploaded.
- `SYN-R02` Downloads are paginated by a download limit per request and continue until the server reports no more pages.
- `SYN-R03` Each sync request carries the last sync token and a pagination token; responses return a new last sync token and pagination token.
- `SYN-R04` A first online sync always downloads before uploading to avoid overwriting remote state with an empty local database.
- `SYN-R05` A read-only session never uploads payloads; it only downloads.
- `SYN-R06` Offline, changes are persisted locally and marked for sync; when connectivity returns they upload on the next sync without user action.
- `SYN-R07` Deletions propagate as deleted payloads that remove the item server-side; undecryptable or errored payloads are kept locally and reported, never silently dropped.
- `SYN-R08` Server-rejected payloads come back as typed conflicts (data conflict, uuid conflict, content type error, content error, read-only error, uuid error, invalid server item) and are resolved per type.
- `SYN-R09` A data conflict duplicates the local version linked by conflict_of while keeping the server version, following per-item conflict strategies.
- `SYN-R10` When local and remote copies diverge irreconcilably, the client enters an out-of-sync state and emits a delta until integrity is restored.
- `SYN-R11` An integrity check endpoint lets the client verify which item UUIDs the server actually holds.
- `SYN-R12` Concurrent sync calls are locked so only one request is in flight; additional triggers queue or defer.
- `SYN-R13` Responses may carry user events, asymmetric messages, shared vault listings and vault invites that are dispatched to their respective services.
- `SYN-R14` Shared vault syncs can request a full re-download from scratch by omitting the sync token.
- `SYN-R15` Items key payloads receive special handling on conflict so key material is never duplicated like content items.

**Stories:**
- `SYN-UC01` [P1] User edits a note and it syncs to other devices (SYN-R01, SYN-R03, SYN-R04)
  - Given a dirty note, when sync runs, then only that payload is uploaded and new tokens are stored
  - Given a fresh install, when the first sync runs, then the client downloads everything before uploading
- `SYN-UC02` [P1] User deletes items and the deletion propagates (SYN-R07, SYN-R11)
  - Given a deleted item, when sync runs, then a deleted payload is pushed and the item is removed server-side
  - Given server-rejected payloads, when conflicts arrive, then each is classified by conflict type
- `SYN-UC03` [P2] User edits while offline (SYN-R06, SYN-R10)
  - Given no connectivity, when the user edits a note, then the change persists locally and is queued
  - Given connectivity restored, when sync runs, then queued payloads upload automatically
- `SYN-UC04` [P2] Two devices edit the same note (SYN-R08, SYN-R09)
  - Given divergent edits, when sync detects a data conflict, then a conflict copy linked by conflict_of is created
  - Given a read-only session, when sync runs, then no payloads are uploaded
- `SYN-UC05` [P3] Client recovers from server inconsistencies (SYN-R10, SYN-R12, SYN-R15)
  - Given an integrity mismatch, when the check runs, then missing or extra items are reconciled and out-of-sync state clears
  - Given a second sync trigger while one is in flight, when it fires, then the duplicate request is deferred

## crypto (CRY) - Client-side encryption - root key derivation from password, per-protocol items keys, payload encryption format, key recovery flows, local storage encryption and root key wrapping.
- **RootKey**: masterKey, serverPassword, keyParams, version
- **ItemsKey**: uuid, itemsKey, version, keyParams, created_at
- **EncryptedPayload**: items_key_id, enc_item_key, content
- **WrappedRootKey**: encryptedPayload, wrappingKeyParams
- States ItemsKey: active -> superseded -> undecryptable_pending_recovery
- `CRY-R01` The root key is derived from the account identifier and password via Argon2id; the first half is the master key kept locally and never sent, the second half is the server password.
- `CRY-R02` The salt is computed from the account identifier plus a random seed retrieved from the server, so a malicious server cannot precompute salts.
- `CRY-R03` Each protocol version has a default items key; items keys are random, encrypted with the root key master key, and synced as items themselves.
- `CRY-R04` Every item payload stores an items_key_id, an encrypted item key and encrypted content; the item key itself is encrypted under the referenced items key.
- `CRY-R05` Encrypted protocol strings join protocol version, nonce, ciphertext and authenticated data; authenticated data binds the item uuid and, for key items, the root key params.
- `CRY-R06` When the root key changes, all items keys must be re-encrypted with the new master key and re-uploaded, while their inner keys stay immutable.
- `CRY-R07` Changing the password without a protocol upgrade still generates a new items key so previous data is progressively re-encrypted, preserving backward secrecy.
- `CRY-R08` An items key that cannot be decrypted with the current root key triggers a recovery flow that fetches current key params and prompts for the password.
- `CRY-R09` An items key undecryptable under current params but matching older params triggers a key recovery wizard that derives a temporary root key from the password of that era.
- `CRY-R10` Sign-in with strict mode refuses accounts whose protocol version is older than the client's latest supported version.
- `CRY-R11` Expired protocol versions require explicit user confirmation and enforce a minimum password cost before proceeding.
- `CRY-R12` Local value and payload storage is encrypted with the root key whenever an account exists; without an account and without a passcode, storage stays plaintext.
- `CRY-R13` A local passcode wraps the root key into an encrypted payload stored in plain storage, bypassing the keychain, and is verified only by successful decryption.
- `CRY-R14` Sessions that return an invalid-session response trigger re-authentication that re-derives the root key from the password after validating key params version.
- `CRY-R15` Trusted-contact asymmetric messages allow key recovery by contacts holding the user's public keys; trust status distinguishes current, previous and untrusted keys.

**Stories:**
- `CRY-UC01` [P1] User registers and their data is encrypted end to end (CRY-R01, CRY-R02, CRY-R03, CRY-R04)
  - Given a new account, when the user registers, then the server receives only the server password half and key params
  - Given a note, when it is encrypted, then the payload contains items_key_id, enc_item_key and content - never plaintext
  - Given two accounts, when salts are derived, then each uses its own random seed from the server
- `CRY-UC02` [P1] User changes their account password (CRY-R06, CRY-R07)
  - Given an account, when the password changes, then all items keys are re-encrypted with the new master key and a new items key becomes default
  - Given old items, when they are next modified, then they are progressively re-encrypted under the new items key
- `CRY-UC03` [P2] Client recovers from a root key mismatch after password change on another device (CRY-R08, CRY-R09, CRY-R14)
  - Given an items key encrypted with a newer root key, when encountered, then the client fetches current key params and prompts for the new password
  - Given an items key from an older era, when encountered, then the recovery wizard derives a temporary root key from the historical password
  - Given an expired session, when a 498 response arrives, then the user is asked for their password to restore access
- `CRY-UC04` [P2] User enables a local passcode on a browser without keychain (CRY-R12, CRY-R13)
  - Given an account on web, when the user sets a passcode, then the root key is stored wrapped and local storage stays encrypted
  - Given a wrapped root key, when the user enters the wrong passcode, then decryption fails and access is denied
- `CRY-UC05` [P3] User recovers keys via trusted contacts (CRY-R15)
  - Given asymmetric messages from trusted contacts, when processed, then key material can be recovered without the server
  - Given a contact key that is no longer current, when evaluated, then it is marked as previous trust, not trusted

## auth (AUT) - Account authentication and session management - registration, sign-in with protocol and MFA checks, session listing and revocation, expired-session recovery and demo share tokens.
- **Session**: accessToken, refreshToken, readOnly, updated_at, device
- **User**: uuid, email, keyParams, mfaEnabled
- States Session: active -> expired -> refreshed | revoked
- `AUT-R01` Registration generates the root key locally and uploads only the server password half plus key params (identifier, seed, protocol version) to the server.
- `AUT-R02` Sign-in first fetches key params for the email, derives the root key locally, then authenticates with the server password.
- `AUT-R03` If sign-in fails and the email had whitespace or case differences, the client retries once with the cleaned (trimmed, lowercased) email.
- `AUT-R04` Protocol versions newer than the client supports are rejected; expired versions require explicit confirmation and enforce minimum password cost.
- `AUT-R05` Strict sign-in mode forces the client's latest protocol version regardless of what the server reports.
- `AUT-R06` Accounts with MFA enabled prompt for a second factor during sign-in; the key params request itself may require MFA.
- `AUT-R07` A session carries access and refresh tokens with expirations plus a read-only flag; sessions can be listed and individual or all-other sessions revoked.
- `AUT-R08` A read-only session downloads but never uploads items.
- `AUT-R09` An invalid-session response (status 498) triggers re-authentication by re-deriving the root key from the password after checking key params.
- `AUT-R10` Changing credentials updates the server password and key params and re-encrypts key material; it can also change the account email.
- `AUT-R11` Password change requires the current server password for verification before accepting the new root key.
- `AUT-R12` Demo share tokens let a visitor populate a temporary session to preview shared content without an account.

**Stories:**
- `AUT-UC01` [P1] User registers a new account (AUT-R01, AUT-R04)
  - Given a new email and password, when the user registers, then the server stores key params and server password - never the master key
  - Given an account on an unsupported protocol version, when sign-in is attempted, then it is rejected with a version error
- `AUT-UC02` [P1] User signs in on a new device (AUT-R02, AUT-R03, AUT-R06)
  - Given valid credentials, when the user signs in, then key params are fetched, the root key derived and the session established
  - Given an MFA-enabled account, when the user signs in, then an MFA challenge is required
  - Given an email typed with uppercase and spaces, when sign-in fails, then a cleaned retry is attempted
- `AUT-UC03` [P2] User manages their sessions (AUT-R07, AUT-R08)
  - Given multiple sessions, when the user lists them, then they see each with its update time
  - Given a read-only session, when sync runs, then only downloads happen
  - Given a suspicious session, when the user revokes it, then that session can no longer authenticate
- `AUT-UC04` [P2] User recovers an expired session (AUT-R09, AUT-R11)
  - Given an expired session, when a sync returns 498, then the user is prompted for their password to restore access
  - Given a credential change attempt, when the current server password is wrong, then the change is rejected
- `AUT-UC05` [P3] Visitor previews a shared note via demo token (AUT-R12)
  - Given a demo share token, when a visitor opens the link, then a temporary session is populated to view the content

## files (FIL) - Encrypted file attachments - files are encrypted client-side, uploaded in numbered chunks through short-lived valet tokens to a dedicated files host, and downloaded chunk by chunk.
- **FileItem**: uuid, remoteIdentifier, name, mimeType, key, encryptionHeader, decryptedSize, encryptedChunkSizes, noteUuids
- **UploadSession**: valetToken, chunkCount
- States UploadSession: created -> uploading -> closed | aborted
- States FileItem: uploading -> available -> deleted
- `FIL-R01` File content is encrypted client-side before upload; the server only ever stores ciphertext chunks and an encryption header.
- `FIL-R02` Upload starts by creating an upload session that returns a valet token authorizing the chunk requests.
- `FIL-R03` Chunks are uploaded sequentially with 1-based chunk ids; chunk id 0 is invalid and each chunk carries its encrypted bytes as octet-stream.
- `FIL-R04` Closing the upload session finalizes the file; the resulting file item records remote identifier, chunk sizes, key and encryption header.
- `FIL-R05` Deleting a file uses its valet token against the files host and removes the remote object.
- `FIL-R06` Downloads fetch chunks by index with a range header and the declared encrypted chunk size, following content-range until complete.
- `FIL-R07` A file item can be associated with notes through note references; association across different vaults is rejected.
- `FIL-R08` Files inside a shared vault use the shared-vault file endpoints and tokens, separate from personal files.
- `FIL-R09` Upload and download requests refresh the session token transparently when it expires mid-operation.
- `FIL-R10` A file records both decrypted size and per-chunk encrypted sizes so downloads request exactly the stored bytes.

**Stories:**
- `FIL-UC01` [P1] User uploads an encrypted file to their account (FIL-R01, FIL-R02, FIL-R03, FIL-R04)
  - Given a file, when the user uploads it, then an upload session issues a valet token and chunks upload in order
  - Given all chunks uploaded, when the session closes, then a file item exists with its chunk metadata
  - Given uploaded chunks, when the server inspects stored bytes, then it sees only ciphertext and the encryption header
- `FIL-UC02` [P1] User downloads a file on another device (FIL-R06, FIL-R09, FIL-R10)
  - Given a synced file item, when the user opens it, then chunks download by index until content-range completes
  - Given an expired session during download, when a 401 occurs, then the token refreshes and the chunk retries
- `FIL-UC03` [P2] User attaches a file to a note (FIL-R07, FIL-R08)
  - Given a file and note in the same vault, when linked, then the file lists the note reference
  - Given a shared vault file, when uploaded, then it uses the shared-vault endpoints and token scope
- `FIL-UC04` [P3] User deletes a remote file (FIL-R05)
  - Given an uploaded file, when the user deletes it, then the remote object is removed via its valet token

## extensions (EXT) - Extensible components - iframe-based editors, themes and actions that declare permissions and note types, gated by feature flags, subscriptions and per-item enablement.
- **Component**: uuid, name, hosted_url, local_url, area, permissions, noteType, valid_until, offlineOnly, autoupdateDisabled, associatedItemIds, disassociatedItemIds
- **FeatureRepo**: features, updated_at
- States Component: active -> expired -> renewed | removed
- `EXT-R01` A component is an encrypted item describing an extension: name, hosted or local URL, area, permissions, note type and validity window.
- `EXT-R02` Components live in areas such as editor, editor stack and themes; each declares the actions it may perform via a permission list.
- `EXT-R03` A component permission can be scoped to specific content types, limiting which items the component may touch.
- `EXT-R04` A component past its valid_until date is treated as expired and must be renewed to keep working.
- `EXT-R05` Components can be enabled or disabled per item through associated and disassociated item id lists on the component.
- `EXT-R06` An editor component declares a note type; notes remember which editor identifier last edited them.
- `EXT-R07` Themes are components activated purely by URL without an iframe runtime.
- `EXT-R08` Components can opt out of autoupdate or run offline-only when they carry a local URL.
- `EXT-R09` The feature repository item carries the server-driven feature catalog; native and third-party features are resolved through feature descriptions.
- `EXT-R10` Experimental features are toggled per installation and persisted locally; third-party features are any identifiers not matching native features.
- `EXT-R11` Paid or gated features check subscription status before activation; without an online subscription only free features are enabled.
- `EXT-R12` Deprecated features are filtered from the active feature list so old components do not resurrect removed capabilities.

**Stories:**
- `EXT-UC01` [P1] User installs an editor component for a note type (EXT-R01, EXT-R02, EXT-R06)
  - Given a component item, when installed, then it declares its area, permissions and note type
  - Given a note edited by that component, when reopened, then the same editor is restored from the note's editor identifier
- `EXT-UC02` [P2] User enables a component only on selected notes (EXT-R05, EXT-R03)
  - Given a component, when the user associates it with specific items, then it activates only on those items
  - Given a permission scoped to content types, when the component runs on another type, then the action is not permitted
- `EXT-UC03` [P2] Expired component requires renewal (EXT-R04, EXT-R08)
  - Given a component past valid_until, when it is loaded, then it is treated as expired until renewed
  - Given an offline-only component with a local URL, when used without connectivity, then it still runs
- `EXT-UC04` [P3] Server pushes a new feature catalog (EXT-R09, EXT-R11, EXT-R12)
  - Given a feature repo update, when synced, then new and changed features become available
  - Given a gated feature without subscription, when activation is attempted, then it stays disabled
  - Given a deprecated feature, when the catalog refreshes, then it no longer appears

## vaults (VLT) - Multiple key systems (vaults) per account - personal and shared vault listings that carry their own root key params, plus shared vault membership, file storage and sync scoping.
- **KeySystemRootKey**: uuid, systemIdentifier, encryptedKey, storageMode
- **VaultListing**: uuid, name, description, icon, systemIdentifier, rootKeyParams, keyStorageMode, sharing, designatedSurvivor
- **SharedVault**: uuid, ownerUserUuid, members, fileBytesUsed
- States VaultListing: active -> locked -> unlocked
- States SharedVault: active -> member_removed -> dissolved
- `VLT-R01` Each vault is identified by a key system identifier; items carry the key system they belong to and cannot be linked across vaults.
- `VLT-R02` A vault listing stores the vault's root key params and storage mode so the client can derive its keys independently of the account root key.
- `VLT-R03` Vault listings conflict-resolve by keeping the listing with the newest root key creation timestamp.
- `VLT-R04` Key system root keys can be stored in different modes (for example wrapped by a passcode or held by the device keychain).
- `VLT-R05` A shared vault listing carries sharing info: shared vault uuid, owner uuid, file bytes used and an optional designated survivor.
- `VLT-R06` Members of a shared vault sync its items by passing the vault uuids to sync, optionally forcing a full re-download.
- `VLT-R07` Shared vault files use dedicated upload, download, move and delete endpoints separate from personal files.
- `VLT-R08` Server responses can include vault listings, vault invites and asymmetric messages that feed the vault membership state.
- `VLT-R09` An item referencing another item in a different vault is rejected for file-note association and similar links.
- `VLT-R10` Locking a vault wraps or removes its key material locally; unlocking requires the vault passcode or keychain entry.

**Stories:**
- `VLT-UC01` [P1] User creates and unlocks a secondary vault (VLT-R01, VLT-R02, VLT-R04, VLT-R10)
  - Given a user, when they create a vault, then a key system root key and vault listing are created with its own key params
  - Given a locked vault, when the user unlocks it with the passcode, then its items become decryptable
- `VLT-UC02` [P1] Member joins a shared vault and syncs its content (VLT-R05, VLT-R06, VLT-R08)
  - Given a shared vault invite, when accepted, then a vault listing with sharing info appears and its items sync
  - Given vault uuids passed to sync, when the response returns, then shared vault items and invites are dispatched to their services
- `VLT-UC03` [P2] Member uploads files inside a shared vault (VLT-R07, VLT-R09)
  - Given a shared vault file, when uploaded, then it uses the shared-vault file endpoints and token scope
  - Given items in different vaults, when linking is attempted, then it is rejected
- `VLT-UC04` [P3] Vault listing conflict resolves to newest key (VLT-R03)
  - Given two divergent vault listings, when synced, then the one with the newest root key creation timestamp wins

## plans (BIL) - Subscription-gated features - the client resolves feature availability from subscription state, feature repositories and per-item permissions, while payment processing stays server-side.
- **Subscription**: uuid, planName, expiresAt, features
- **Feature**: identifier, name, description, roleFields, isServerFeature, isThirdParty
- `BIL-R01` Feature availability is resolved from feature descriptions that declare client, server, component, editor, theme and UI feature kinds.
- `BIL-R02` A feature is usable only when the subscription grants it and the current plan includes it.
- `BIL-R03` Without an online subscription, gated features remain disabled even if the feature catalog lists them.
- `BIL-R04` Subscription settings are namespaced per user and synced through dedicated subscription-settings endpoints.
- `BIL-R05` Listed publishing requires the note to be authorized for Listed plus an active relevant plan feature.
- `BIL-R06` Role fields on feature descriptions define which subscription roles may use the feature.
- `BIL-R07` Third-party features are any identifiers not matching native features and are always treated as external components.
- `BIL-R08` The client never processes payments; it only reads subscription state and feature entitlements from the server.

**Stories:**
- `BIL-UC01` [P1] Free user hits a gated feature (BIL-R02, BIL-R03)
  - Given a free account, when a gated feature is invoked, then it stays disabled and the upgrade path is shown
  - Given an active subscription, when the same feature is invoked, then it activates
- `BIL-UC02` [P2] User publishes a note to Listed (BIL-R05, BIL-R06)
  - Given a note authorized for Listed and an eligible plan, when published, then the public page is generated
  - Given a note not authorized or an ineligible plan, when publish is attempted, then it is rejected
- `BIL-UC03` [P3] User customizes subscription settings (BIL-R04)
  - Given a signed-in user, when subscription settings are read or written, then they are scoped to that user

## Non-functional
- `NF01` The server is a dumb store: it only ever receives encrypted payloads, key parameters and session tokens; plaintext never leaves the client.
- `NF02` Root key derivation uses Argon2id with 64 MiB memory, 5 iterations and 512-bit output; item encryption uses XChaCha20-Poly1305 with a 192-bit nonce.
- `NF03` Each protocol version has at most one default items key; older items keys stay valid so old data remains decryptable after upgrades.
- `NF04` Local persistence is encrypted whenever an account root key exists; a local passcode wraps the root key for environments without a secure keychain.
- `NF05` Sync is pull-based with a last sync token and pagination token; downloads are capped per request and repeated until caught up.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream standardnotes/app at commit 9cd8ddcf6aca08cca504310ad3b3aa144dc93079 on branch main, focused on packages/snjs, packages/models, packages/features and packages/responses.
- `A02` The repository is a monorepo of client libraries and apps under AGPL-3.0; server-side code is not in this repository, so API behavior is described from the client contract.
- `A03` Plans and billing are gated server-side; this spec covers the client-side feature/permission model and subscription settings, not payment processing.
- `A04` Shared vault cryptography and member management are partially modeled through VaultListing and key-system items; deep asymmetric flows are out of scope.

## Constraints
- **team**: Standard Notes open-source maintainers (standardnotes/app monorepo)
- **deadline**: na: continuous open-source releases, no fixed deadline
- **budget_monthly**: na: client libraries run on user devices; server budget belongs to the hosted service
- **infra_allowed**: ['TypeScript/JavaScript on Node.js and browser runtimes', 'Yarn workspaces monorepo (packages/*)', 'Web, desktop (Electron) and mobile app shells', 'External sync API, files host and payment provider over HTTPS']

## Technical plan
- **language**: TypeScript monorepo (yarn workspaces + lerna) under packages/*
- **crypto**: sncrypto (libsodium): Argon2id KDF, XChaCha20-Poly1305 item encryption
- **sync**: HTTPS JSON sync protocol to an external dumb sync server
- **storage**: Encrypted local persistence plus OS keychain/passcode-wrapped root key
- **files**: Client-side encrypted chunked upload/download via short-lived valet tokens
- **apps**: Web, desktop (Electron) and mobile shells consuming packages/snjs and packages/models
- **extensions**: Component items describing hosted/local editors, themes and feature repos
- `D01` Encrypt every item client-side so the sync server only ever stores ciphertext, key parameters and session tokens
  - because: Zero-knowledge privacy: the server cannot read notes, files or keys (NF01, NOT-R01, FIL-R01).
  - rejected: Server-side encryption or plaintext sync with access control only
  - accepted_loss: Key recovery, search and server-side features are impossible by design
  - revisit_when: na: core privacy guarantee
- `D02` Derive the root key with Argon2id and encrypt items with per-protocol-version items keys (XChaCha20-Poly1305)
  - because: Strong KDF resists offline attacks and versioned items keys keep old data decryptable across upgrades (NF02, NF03, CRY-R01, CRY-R03).
  - rejected: A single master key encrypting all items directly
  - accepted_loss: Key rotation requires re-encrypting every items key (CRY-R06)
  - revisit_when: A new protocol version makes rotation mandatory
- `D03` Use a pull-based sync protocol: push only dirty items and deleted payloads, download paginated by sync token until caught up
  - because: Minimizes bandwidth on metered devices and makes offline-first queues trivial to reason about (NF05, SYN-R01, SYN-R02, SYN-R06).
  - rejected: WebSocket push sync or full-state replacement on each change
  - accepted_loss: Fresh devices pay a full initial download and conflicts resolve to duplicate copies
  - revisit_when: Real-time collaboration becomes a requirement
- `D04` Support multiple key systems per account: a personal system plus shared vaults, each described by a VaultListing carrying root key params
  - because: Shared vaults need independent key material and membership without exposing the personal vault (VLT-R01, VLT-R02, VLT-R05).
  - rejected: One key system per account with shared items inside it
  - accepted_loss: Vault listings add a sync entity and cross-vault references must be rejected (VLT-R09)
  - revisit_when: Trusted-contact or organizational key hierarchies are added
- `D05` Encrypt local persistence whenever an account root key exists, with a passcode-wrapped root key fallback
  - because: Devices without a secure keychain still get at-rest encryption (NF04, CRY-R12, CRY-R13).
  - rejected: Storing item keys in plain local storage
  - accepted_loss: Local passcode adds a user-managed secret that can be forgotten
  - revisit_when: Platform keychain coverage becomes universal

## Data model
- **Session**: accessToken, refreshToken, readOnly, updated_at, device
  - device -> User (many-to-one)
- **User**: uuid, email, keyParams, mfaEnabled
  - device -> Session (one-to-many)
  - uuid -> Subscription (one-to-one)
- **RootKey**: masterKey, serverPassword, keyParams, version
  - keyParams -> ItemsKey (one-to-many)
  - encryptedPayload -> WrappedRootKey (one-to-one)
- **ItemsKey**: uuid, itemsKey, version, keyParams, created_at
  - keyParams -> RootKey (many-to-one)
  - items_key_id -> Payload (one-to-many)
  - items_key_id -> EncryptedPayload (one-to-many)
- **EncryptedPayload**: items_key_id, enc_item_key, content
  - items_key_id -> ItemsKey (many-to-one)
- **WrappedRootKey**: encryptedPayload, wrappingKeyParams
  - encryptedPayload -> RootKey (one-to-one)
- **Payload**: uuid, content_type, items_key_id, enc_item_key, content, created_at, updated_at, required_version
  - items_key_id -> ItemsKey (many-to-one)
  - uuid -> DeletedPayload (one-to-one)
  - uuid -> Note (one-to-one)
- **DeletedPayload**: uuid, content_type, deleted
  - uuid -> Payload (many-to-one)
- **SyncState**: last_sync_token, pagination_token
- **Note**: uuid, content_type, title, text, noteType, editorIdentifier, references, trashed, starred, pinned, archived, locked, protected, conflict_of, appData, created_at, updated_at, user_modified_at
  - references -> Tag (many-to-many)
  - conflict_of -> Note (many-to-one)
  - uuid -> Payload (one-to-one)
- **Tag**: uuid, title, parent, expanded, preferences
  - parent -> Tag (many-to-one)
  - references -> Note (many-to-many)
- **SmartView**: uuid, name, predicate, icon
  - predicate -> Note (one-to-many)
- **FileItem**: uuid, remoteIdentifier, name, mimeType, key, encryptionHeader, decryptedSize, encryptedChunkSizes, noteUuids
  - noteUuids -> Note (many-to-many)
  - remoteIdentifier -> UploadSession (one-to-one)
- **UploadSession**: valetToken, chunkCount
  - valetToken -> FileItem (one-to-one)
- **Component**: uuid, name, hosted_url, local_url, area, permissions, noteType, valid_until, offlineOnly, autoupdateDisabled, associatedItemIds, disassociatedItemIds
  - associatedItemIds -> Note (many-to-many)
- **FeatureRepo**: features, updated_at
  - features -> Feature (one-to-many)
- **Subscription**: uuid, planName, expiresAt, features
  - features -> Feature (many-to-many)
  - uuid -> User (many-to-one)
- **Feature**: identifier, name, description, roleFields, isServerFeature, isThirdParty
- **KeySystemRootKey**: uuid, systemIdentifier, encryptedKey, storageMode
  - systemIdentifier -> VaultListing (one-to-one)
- **VaultListing**: uuid, name, description, icon, systemIdentifier, rootKeyParams, keyStorageMode, sharing, designatedSurvivor
  - systemIdentifier -> KeySystemRootKey (many-to-one)
  - sharing -> SharedVault (many-to-one)
- **SharedVault**: uuid, ownerUserUuid, members, fileBytesUsed
  - ownerUserUuid -> User (many-to-one)
  - sharing -> VaultListing (one-to-many)

## Contracts
- Contract `sync-api` [http] sync -> sync-server (r, e, a, d, -, o, n, l, y,  , s, e, s, s, i, o, n, s,  , n, e, v, e, r,  , u, p, l, o, a, d,  , -, >,  , S, Y, N, -, R, 0, 5, ;,  , o, f, f, l, i, n, e,  , q, u, e, u, e,  , -, >,  , S, Y, N, -, R, 0, 6, ;,  , d, e, l, e, t, i, o, n, s,  , p, r, o, p, a, g, a, t, e,  , a, s,  , d, e, l, e, t, e, d,  , p, a, y, l, o, a, d, s,  , -, >,  , S, Y, N, -, R, 0, 7)
  - idempotency: Push sends only dirty items; pull is paginated by sync token and repeated until caught up; first sync downloads before uploading (SYN-R01, SYN-R03, SYN-R04)
- Contract `auth-api` [http] auth -> sync-server (r, o, o, t,  , k, e, y,  , d, e, r, i, v, e, d,  , l, o, c, a, l, l, y,  , -, >,  , A, U, T, -, R, 0, 1, ,,  , A, U, T, -, R, 0, 2, ;,  , M, F, A,  , s, e, c, o, n, d,  , f, a, c, t, o, r,  , -, >,  , A, U, T, -, R, 0, 6, ;,  , s, e, s, s, i, o, n,  , t, o, k, e, n, s,  , w, i, t, h,  , r, e, a, d, -, o, n, l, y,  , f, l, a, g,  , -, >,  , A, U, T, -, R, 0, 7, ,,  , A, U, T, -, R, 0, 8)
  - idempotency: Key params are fetched before sign-in; protocol-version mismatches are rejected deterministically (AUT-R02, AUT-R04)
- Contract `file-transfer-api` [http] files -> files-host (c, l, i, e, n, t, -, s, i, d, e,  , e, n, c, r, y, p, t, i, o, n,  , b, e, f, o, r, e,  , u, p, l, o, a, d,  , -, >,  , F, I, L, -, R, 0, 1, ;,  , c, h, u, n, k, e, d,  , d, o, w, n, l, o, a, d,  , b, y,  , i, n, d, e, x,  , -, >,  , F, I, L, -, R, 0, 6, ;,  , v, a, l, e, t,  , t, o, k, e, n,  , r, e, f, r, e, s, h,  , -, >,  , F, I, L, -, R, 0, 9)
  - idempotency: Upload sessions authorize sequential 1-based chunk ids; closing finalizes the file item (FIL-R02, FIL-R03, FIL-R04)
- Contract `vault-sync-api` [http] vaults -> sync-server (k, e, y, -, s, y, s, t, e, m, -, s, c, o, p, e, d,  , i, t, e, m, s,  , -, >,  , V, L, T, -, R, 0, 1, ;,  , l, i, s, t, i, n, g,  , c, o, n, f, l, i, c, t,  , r, e, s, o, l, u, t, i, o, n,  , -, >,  , V, L, T, -, R, 0, 3, ;,  , c, r, o, s, s, -, v, a, u, l, t,  , f, i, l, e,  , l, i, n, k, s,  , r, e, j, e, c, t, e, d,  , -, >,  , V, L, T, -, R, 0, 9)
  - idempotency: Shared vault members sync by passing vault uuids; full re-download possible by omitting the sync token (VLT-R06, SYN-R14)
- Contract `component-delivery` [http] extensions -> component-cdn (p, e, r, m, i, s, s, i, o, n, s,  , s, c, o, p, e, d,  , p, e, r,  , c, o, n, t, e, n, t,  , t, y, p, e,  , -, >,  , E, X, T, -, R, 0, 2, ,,  , E, X, T, -, R, 0, 3, ;,  , e, x, p, i, r, y,  , v, i, a,  , v, a, l, i, d, _, u, n, t, i, l,  , -, >,  , E, X, T, -, R, 0, 4)
  - idempotency: Components are encrypted items fetched like any other item; hosted URLs and local URLs are both declarative (EXT-R01, EXT-R08)
- Contract `subscription-gating` [http] plans -> sync-server (f, e, a, t, u, r, e,  , u, s, a, b, l, e,  , o, n, l, y,  , w, h, e, n,  , s, u, b, s, c, r, i, p, t, i, o, n,  , g, r, a, n, t, s,  , i, t,  , -, >,  , B, I, L, -, R, 0, 2, ;,  , o, f, f, l, i, n, e,  , g, a, t, e, d,  , f, e, a, t, u, r, e, s,  , s, t, a, y,  , d, i, s, a, b, l, e, d,  , -, >,  , B, I, L, -, R, 0, 3)
  - idempotency: Feature availability is resolved client-side from feature descriptions and subscription state; the client never processes payments (BIL-R01, BIL-R08)

---
Gate status: OK
