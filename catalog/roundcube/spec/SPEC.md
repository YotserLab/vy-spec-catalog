# Spec (generated; do not edit)

**Browser-based multilingual IMAP webmail client that lets users read, search and compose mail, manage folders and contacts, and configure identities through a pluggable PHP framework.**  (size M)

**Users:** mailbox_user: Authenticated user who reads, organizes, composes and deletes their own email messages and manages their contacts and identities; plugin_developer: Developer who extends Roundcube with plugins that hook into actions, tasks, storage and address book sources

**Scope:** IMAP mailbox folder lifecycle, subscription, special-use folders and namespace handling; message listing, flags, move/copy/delete, search, threading, expunge and attachments; message composition, drafts, autosave, sending, sent-folder storage and delivery notifications; address books, contacts, groups, import/export and contact photos; send identities, signatures and per-user preferences; plugin API surface: hooks, actions, tasks and extension points

**Out of scope:** IMAP/SMTP protocol implementation details, MIME parsing internals and charset conversion algorithms; user authentication backends (login, LDAP auth, OAuth flows, http auth); session storage mechanics and CSRF token generation internals; skin/template rendering engine and JavaScript client internals; bundled plugin implementations (enigma, managesieve, markasjunk) beyond the generic extension mechanism; database schema migrations and cache backend internals

## mailboxes (MBX) - IMAP folder lifecycle, subscription model, special-use folders, namespaces, folder purge and quotas.
- **Folder**: name, namespace, delimiter, subscribed, special_use, rights, message_count, unread_count
- **Namespace**: prefix, delimiter, personal, other_users, shared
- States Folder: created -> subscribed -> renamed -> deleted
- `MBX-R01` Folder listings may be restricted to subscribed folders, filtered by type (mail, contacts) or by ACL rights; hidden folders starting with a dot can be excluded.
- `MBX-R02` Creating a folder with a special-use type (junk, trash, drafts, sent, archive) retries without the flag when the server rejects it.
- `MBX-R03` Renaming a subscribed folder unsubscribes the old name and subscribes the new one, including subscribed children whose names start with the old name plus delimiter.
- `MBX-R04` Deleting a folder removes subscribed subfolders first (deepest first) and unsubscribes every affected folder.
- `MBX-R05` Moving messages to the configured trash folder creates it on demand with the trash special-use flag when the server reports the folder does not exist.
- `MBX-R06` Folders inside shared namespaces are excluded from listings when configured, and the hierarchy delimiter is used to detect child folders.
- `MBX-R07` Unsubscribing a folder hides it from default listings without deleting its messages on the server.
- `MBX-R08` Purging a non-trash folder moves all its messages to the configured trash folder; purging the trash folder itself or folders under its hierarchy is refused.
- `MBX-R09` Special folders (drafts, junk, sent, trash, archive) resolve from server-reported special-use flags, falling back to configured mailbox names.
- `MBX-R10` Folder sizes are reported in bytes from the server and cached per folder for quota display.

**Stories:**
- `MBX-UC01` [P1] User creates and subscribes a new mail folder (MBX-R01, MBX-R02, MBX-R07)
  - Given the user enters a new folder name, when it is created, then the folder exists on the server and is subscribed
  - Given the server rejects the special-use flag, when a typed folder is created, then creation is retried without the flag
- `MBX-UC02` [P1] User renames a folder and keeps subscriptions consistent (MBX-R03, MBX-R06)
  - Given a subscribed folder Parent with subscribed child Parent/Child, when Parent is renamed to Work, then Work and Work/Child are subscribed and Parent entries are gone
- `MBX-UC03` [P2] User deletes a folder tree safely (MBX-R04)
  - Given a folder with two subscribed subfolders, when it is deleted, then subfolders are deleted first and every affected folder is unsubscribed
- `MBX-UC04` [P2] Deleting messages lands them in an auto-created trash folder (MBX-R05, MBX-R09)
  - Given no trash folder exists on the server, when messages are moved to trash, then the folder is created with the trash special-use flag and subscribed
- `MBX-UC05` [P3] User purges a folder safely (MBX-R08)
  - Given a regular folder and a configured trash, when the user purges it, then all messages are moved to trash; given the target is the trash folder, then the operation is refused

## messages (MSG) - Message listing, flags, move/copy/delete, search, threading, expunge and attachment handling on IMAP storage.
- **Message**: uid, folder, subject, from, to, date, size, flags, has_attachments, thread_id
- **Attachment**: id, filename, mimetype, size, disposition, content
- **SearchSet**: criteria, folder, incomplete
- States Message: unseen -> seen | flagged -> unflagged | in_trash -> expunged
- `MSG-R01` Message flags are IMAP flags SEEN, UNSEEN (unset SEEN), DELETED, RECENT, ANSWERED, DRAFT, MDNSENT and FLAGGED; marking applies per folder.
- `MSG-R02` With a trash mailbox configured, deleting a message outside trash moves it to trash; inside trash or without trash it sets DELETED and expunges permanently.
- `MSG-R03` When flag_for_deletion is enabled, delete only marks messages DELETED without moving them; purge then removes them.
- `MSG-R04` A move or copy targeting the same folder as source is rejected.
- `MSG-R05` Messages in the junk folder are permanently deleted instead of moved to trash when delete_junk is enabled.
- `MSG-R06` Moving a message to the trash folder optionally marks it SEEN first when the read_when_deleted preference is enabled.
- `MSG-R07` Message listings support threaded or flat modes, paginated by configurable page size, with per-folder unread counts kept current after operations.
- `MSG-R08` Expunging all messages uses CLOSE; selective expunge requires UIDPLUS capability and targets only the given UIDs.
- `MSG-R09` Searches run against IMAP and the resulting set is stored per user; marking or deleting messages refreshes or filters the saved search set.
- `MSG-R10` Attachments of a message can be listed, downloaded and previewed inline when their mimetype is in the browser-supported preview list.
- `MSG-R11` Flagging can be applied across all subscribed folders, a folder subtree or the current folder only.
- `MSG-R12` Messages flagged DELETED can be hidden from listings when skip_deleted is enabled, with pagination adjusted when the last page empties.

**Stories:**
- `MSG-UC01` [P1] User reads and flags messages in a folder (MSG-R01, MSG-R07)
  - Given an unseen message in INBOX, when the user opens it, then it is marked SEEN and unread counts update
  - Given selected messages, when the user flags them, then FLAGGED is set on each and confirmed
- `MSG-UC02` [P1] User deletes messages which land in trash, then purges (MSG-R02, MSG-R03, MSG-R06)
  - Given trash is configured and the user is in INBOX, when deleting a message, then it is moved to trash and expunged from INBOX
  - Given the user deletes inside the trash folder, when confirmed, then the message is flagged DELETED and expunged permanently
  - Given read_when_deleted enabled, when the message moves to trash, then it is marked SEEN first
- `MSG-UC03` [P1] User searches and finds messages across the mailbox (MSG-R09, MSG-R07)
  - Given a search for a sender, when executed, then matching messages are listed and the search set is saved for the session
  - Given messages are deleted during a saved search, when the list refreshes, then deleted UIDs are filtered out
- `MSG-UC04` [P2] User downloads an attachment (MSG-R10)
  - Given a message with a PDF attachment, when the user downloads it, then the file is served with its filename and mimetype
- `MSG-UC05` [P2] User expunges deleted messages from a folder (MSG-R08)
  - Given a folder with DELETED-flagged messages, when the user expunges, then all flagged messages are permanently removed using CLOSE when expunging everything

## compose (CMP) - Message composition, drafts and autosave, sending via SMTP, sent-folder storage, recipients validation and delivery notifications.
- **ComposeSession**: id, mode, draft_uid, identity_id, attachments
- **OutgoingMessage**: to, cc, bcc, reply_to, subject, body_text, body_html, charset, in_reply_to, references
- **SentCopy**: folder, message_id
- States ComposeSession: composing -> draft_saved -> sent | aborted
- `CMP-R01` Saving a draft stores the composed message in the configured drafts mailbox and marks the compose session with the draft message uid.
- `CMP-R02` After a successful send the message is appended to the configured sent mailbox unless no_save_sent_messages is set or a custom store target is chosen.
- `CMP-R03` The sent or drafts target folder is created and subscribed on demand when missing or unsubscribed before storing the copy.
- `CMP-R04` Attaching content that pushes the message over max_message_size is rejected; upload checks use the limit divided by a base64 factor of 1.33.
- `CMP-R05` When max_recipients is configured above zero, messages with more total recipients (to, cc, bcc) are rejected before sending.
- `CMP-R06` More than max_disclosed_recipients visible recipients produces a warning shown to the user but does not block sending.
- `CMP-R07` Invalid recipient email addresses abort the operation unless it is a draft save.
- `CMP-R08` Draft autosave runs every draft_autosave seconds while the compose form is open.
- `CMP-R09` Replies set In-Reply-To and References headers from the original message-id, and Mail-Reply-To/Mail-Followup-To headers propagate reply targets.
- `CMP-R10` MDN read receipts and DSN delivery notifications are opt-in per message with configurable defaults that dont_override can lock.
- `CMP-R11` Sending a bounce resends the original message content back to its sender as a delivery failure notice.
- `CMP-R12` Forward-as-attachment mode attaches the original message as a message/rfc822 attachment instead of inlining its body.

**Stories:**
- `CMP-UC01` [P1] User composes and sends an email (CMP-R01, CMP-R02, CMP-R07)
  - Given a compose form with valid recipients, when the user sends, then the message goes through SMTP and a copy lands in the sent mailbox
  - Given an invalid recipient address, when the user sends, then an email format error is shown and nothing is sent
- `CMP-UC02` [P1] User saves and resumes a draft (CMP-R01, CMP-R08, CMP-R03)
  - Given an open compose form, when draft_autosave seconds elapse with changes, then the message is stored in the drafts mailbox
  - Given a saved draft, when the user reopens it, then recipients, body and attachments are restored for editing
- `CMP-UC03` [P2] User attaches files within size limits (CMP-R04)
  - Given a 100M message limit, when the user attaches files whose base64 size exceeds it, then the upload or send is rejected with a size error
- `CMP-UC04` [P2] User replies keeping threading headers (CMP-R09)
  - Given a received message, when the user replies, then In-Reply-To and References headers reference the original message-id
- `CMP-UC05` [P3] User requests a read receipt (CMP-R10)
  - Given MDN is enabled for the message, when sent, then a Disposition-Notification-To header is added so the recipient client can return a receipt

## contacts (CTC) - Address books and sources, contacts and groups, import/export formats, photos and autocomplete.
- **Contact**: contact_id, user_id, name, firstname, surname, email, vcard, photo, del
- **ContactGroup**: contactgroup_id, user_id, name, del
- **GroupMember**: contactgroup_id, contact_id
- **AddressBook**: id, name, writeable, groups, autocomplete
- States Contact: active -> soft_deleted
- States ContactGroup: active -> soft_deleted
- `CTC-R01` Contacts store denormalized name/email columns plus the full vCard; deleting sets the del flag as a soft delete scoped to the owning user.
- `CTC-R02` Address books are pluggable sources (SQL personal book, LDAP, plugin-provided) exposed through list and resolve hooks with a writeable flag.
- `CTC-R03` Groups belong to one user and hold contact members; deleting a group removes its membership rows.
- `CTC-R04` Uploaded contact photos are validated as images and resized so neither dimension exceeds contact_photo_size (default 160).
- `CTC-R05` Contacts export as folded vCard text with group membership mapped to CATEGORIES; import accepts vCard entries and CSV-converted records.
- `CTC-R06` Autocomplete searches names and emails across sources and may run searches in background threads.
- `CTC-R07` Searching contacts matches against indexed words derived from the vCard fields.
- `CTC-R08` Saved contact searches can be created, listed and deleted per user.
- `CTC-R09` Expanding a group yields its member contacts for recipient fields.

**Stories:**
- `CTC-UC01` [P1] User creates and edits a contact (CTC-R01, CTC-R02)
  - Given the personal address book is writeable, when the user saves a contact, then name, email and vCard are stored under their user id
  - Given a read-only LDAP source, when the user tries to edit, then the source is not writeable and edits are rejected
- `CTC-UC02` [P1] User organizes contacts into groups (CTC-R03, CTC-R09)
  - Given contacts in the address book, when the user creates a group and adds members, then the group lists those contacts
  - Given a group selected as recipient, when expanded, then all member addresses are added
- `CTC-UC03` [P2] User imports and exports contacts (CTC-R05)
  - Given a vCard file, when imported, then each card becomes a contact with its fields mapped
  - Given selected contacts, when exported, then a folded vCard document is downloaded with groups as categories
- `CTC-UC04` [P2] User uploads a contact photo (CTC-R04)
  - Given an oversized image, when uploaded as a contact photo, then it is resized to at most 160px per side
- `CTC-UC05` [P3] User relies on autocomplete while composing (CTC-R06, CTC-R07)
  - Given contacts matching a typed fragment, when the user types in a recipient field, then matching names and emails are suggested

## settings (SET) - Send identities and signature permissions, per-user preferences and response templates.
- **Identity**: identity_id, user_id, name, email, organization, reply-to, bcc, signature, html_signature, standard, del
- **UserPreference**: user_id, name, value
- **ResponseTemplate**: response_id, user_id, name, data
- States Identity: custom -> standard
- `SET-R01` Each user can have multiple send identities; the standard flag selects the default From address for new messages.
- `SET-R02` identities_level 1 or 3 forbids changing the identity email address on save; level 4 allows editing only signature fields.
- `SET-R03` identities_level above 1 forces every saved identity to be marked standard.
- `SET-R04` Saving an identity requires a valid email address when the level permits email editing, and invalid emails are rejected.
- `SET-R05` HTML signatures may embed images stored as data URIs limited by identity_image_size (default 64KB).
- `SET-R06` Per-user preferences are stored in the database and override global configuration defaults for that user.
- `SET-R07` Response templates store named HTML/text reply bodies per user that can be inserted into compose.
- `SET-R08` Deleting an identity is a soft delete via the del flag; the standard identity cannot be removed while others depend on it.

**Stories:**
- `SET-UC01` [P1] User configures send identities and signature (SET-R01, SET-R04, SET-R05)
  - Given a user with identities_level 0, when they create a second identity with a signature, then it appears as a selectable From address
  - Given an invalid email, when saving, then validation rejects it
- `SET-UC02` [P1] Admin restricts identity editing via identities_level (SET-R02, SET-R03)
  - Given identities_level 1, when the user edits an identity, then the email field cannot be changed but name and signature can
  - Given identities_level 4, when saving, then only signature fields are persisted
- `SET-UC03` [P2] User personalizes mail behavior via preferences (SET-R06)
  - Given a global default page size, when the user changes their preference, then only their sessions use the new value
- `SET-UC04` [P3] User creates a canned response (SET-R07)
  - Given a named response template, when composing a reply, then the template body can be inserted into the message

## plugins (PLG) - Plugin API surface - hook registration and execution, custom actions and tasks, extension points for storage, address books and compose.
- **Plugin**: name, vendor, version, require, enabled
- **Hook**: name, owner, callback
- **PluginAction**: name, owner, task
- States Plugin: disabled -> enabled -> failed
- `PLG-R01` Plugins are classes extending the plugin base that register hooks, actions and tasks during startup.
- `PLG-R02` Core invokes named hooks passing an args array that plugins may read and modify before the result is used.
- `PLG-R03` A plugin can abort an operation by setting the abort flag in hook args.
- `PLG-R04` Plugins can register new actions bound to a task and new tasks with their own controllers.
- `PLG-R05` Plugins can provide address book sources and storage backends through dedicated hooks.
- `PLG-R06` Deprecated hook names are transparently remapped to their replacements with a deprecation notice.
- `PLG-R07` Plugins can declare dependencies on other plugins and load their own configuration files.
- `PLG-R08` Some plugins may be disabled in AJAX-only or iframe modes via plugin flags.

**Stories:**
- `PLG-UC01` [P1] Developer extends compose with a custom field (PLG-R01, PLG-R02, PLG-R04)
  - Given a plugin registering a compose hook and action, when a user opens compose, then the plugin field renders and its action is reachable
- `PLG-UC02` [P1] Plugin intercepts and aborts an operation (PLG-R03)
  - Given a plugin hooking message delete, when it sets abort, then the deletion does not reach the server
- `PLG-UC03` [P2] Plugin contributes an address book source (PLG-R05)
  - Given a plugin providing an address book, when the user lists sources, then the plugin source appears alongside built-in books
- `PLG-UC04` [P3] Legacy plugin using a deprecated hook keeps working (PLG-R06)
  - Given a plugin registering a deprecated hook name, when executed, then the hook is remapped and a deprecation warning is logged

## Non-functional
- `NF01` Message size limit (max_message_size, default 100M) is verified in bytes and attachment uploads are checked against it divided by a base64 factor of 1.33.
- `NF02` Heavy data (message bodies, attachments metadata, folder lists, search results) is cached per user in database, APCu, memcache or Redis backends selected by config.
- `NF03` Recipients are parsed into structured addresses and invalid email formats are rejected before send unless the operation is a draft save.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream roundcube/roundcubemail master at commit 52a9f26a807ce5492bac6ad5e5c8df8b3bbaafa6.
- `A02` Coverage focuses on the six core domains; protocol-level IMAP/SMTP and auth backends are explicitly out of scope.
- `A03` Plugin examples cite the generic hook/action mechanism; individual bundled plugins are not specified.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint applies
- **deadline**: na: continuously released upstream software, no deadline
- **budget_monthly**: na: open-source GPL project, no budget constraint
- **infra_allowed**: ['PHP web server (Apache/Nginx with PHP-FPM or mod_php)', 'MySQL/MariaDB, PostgreSQL or SQLite database for prefs, cache and contacts', 'IMAP mailbox server holding user mail', 'SMTP server for outgoing mail and DSN/MDN notifications', 'APCu, memcache or Redis cache backend (optional)', 'LDAP directory as address book source']
- **infra_forbidden**: ['Kubernetes operators, CRDs or service mesh', 'Kafka or external message broker required', 'Node.js-only runtime (application is PHP)']

## Technical plan
- **language**: PHP on the Roundcube framework (rcube_ classes, hooks, tasks/actions)
- **api**: task/action HTTP endpoints with CSRF tokens; skins render HTML+JS
- **frontend**: server-rendered skins with jQuery client scripts
- **data**: IMAP server as the message store; SQL (MySQL/PostgreSQL/SQLite) for prefs, cache, contacts, identities
- **cache**: per-user heavy data cached in DB or APCu/memcache/Redis (NF02)
- **plugins**: PHP plugin classes registering hooks, actions and tasks
- `D01` Keep mail on the IMAP server and treat Roundcube as a stateless-ish PHP client over it
  - because: Users' mail already lives on IMAP; constraints require only an IMAP server plus an SQL database, and NF02 caches heavy reads locally.
  - rejected: Mirroring all mail into a local SQL store
  - accepted_loss: every listing/search round-trips to IMAP
  - revisit_when: IMAP latency makes interactive search unusable
- `D02` Expose extension points as PHP hooks, actions and tasks rather than a separate plugin runtime
  - because: PLG-R01..R08 define in-process registration; a separate runtime would break hook args mutation.
  - rejected: Sandboxed plugin processes or a JS-only plugin API
  - accepted_loss: plugins run with full PHP privileges
  - revisit_when: untrusted third-party plugins need isolation
- `D03` Store per-user preferences, identities, contacts and cache rows in SQL
  - because: SET-R06 requires DB-backed per-user overrides; contacts and groups are relational (CTC-R01..R03).
  - rejected: Flat-file or IMAP-metadata storage for preferences
  - accepted_loss: SQL schema must be migrated on upgrade
  - revisit_when: never: relational data fits the SQL backends already supported
- `D04` Validate recipients into structured addresses before send and size messages in bytes
  - because: NF03 rejects malformed recipients; NF01 enforces max_message_size with a 1.33 base64 factor.
  - rejected: Passing raw recipient strings to SMTP
  - accepted_loss: draft saves bypass strict recipient validation
  - revisit_when: never: header injection prevention is non-negotiable

## Data model
- **Folder**: name: string, namespace: string, delimiter: string, subscribed: bool, special_use: string, rights: string, message_count: int, unread_count: int
  - namespace -> Namespace (many-to-one)
  - folder -> Message (one-to-many)
- **Namespace**: prefix: string, delimiter: string, personal: bool, other_users: bool, shared: bool
  - prefix -> Folder (one-to-many)
- **Message**: uid: int, folder: string, subject: string, from: string, to: string, date: timestamp, size: int, flags: list, has_attachments: bool, thread_id: string
  - folder -> Folder (many-to-one)
  - uid -> Attachment (one-to-many)
  - thread_id -> SearchSet (one-to-many)
- **Attachment**: id: string, filename: string, mimetype: string, size: int, disposition: string, content: blob
  - id -> Message (many-to-one)
- **SearchSet**: criteria: map, folder: string, incomplete: bool
  - folder -> Folder (many-to-one)
  - criteria -> Message (many-to-many)
- **ComposeSession**: id: string, mode: enum, draft_uid: int, identity_id: int, attachments: list
  - identity_id -> Identity (many-to-one)
  - id -> OutgoingMessage (one-to-one)
  - id -> SentCopy (one-to-one)
- **OutgoingMessage**: to: list, cc: list, bcc: list, reply_to: string, subject: string, body_text: string, body_html: string, charset: string, in_reply_to: string, references: list
  - id -> ComposeSession (one-to-one)
  - identity_id -> Identity (many-to-one)
- **SentCopy**: folder: string, message_id: string
  - folder -> Folder (many-to-one)
  - id -> ComposeSession (one-to-one)
- **Contact**: contact_id: int, user_id: int, name: string, firstname: string, surname: string, email: string, vcard: string, photo: blob, del: bool
  - contact_id -> AddressBook (many-to-one)
  - contact_id -> GroupMember (one-to-many)
- **ContactGroup**: contactgroup_id: int, user_id: int, name: string, del: bool
  - contactgroup_id -> AddressBook (many-to-one)
  - contactgroup_id -> GroupMember (one-to-many)
- **GroupMember**: contactgroup_id: int, contact_id: int
  - contactgroup_id -> ContactGroup (many-to-one)
  - contact_id -> Contact (many-to-one)
- **AddressBook**: id: string, name: string, writeable: bool, groups: bool, autocomplete: bool
  - contact_id -> Contact (one-to-many)
  - contactgroup_id -> ContactGroup (one-to-many)
- **Identity**: identity_id: int, user_id: int, name: string, email: string, organization: string, reply-to: string, bcc: string, signature: string, html_signature: string, standard: bool, del: bool
  - identity_id -> ComposeSession (one-to-many)
  - identity_id -> OutgoingMessage (one-to-many)
- **UserPreference**: user_id: int, name: string, value: string
- **ResponseTemplate**: response_id: int, user_id: int, name: string, data: string
- **Plugin**: name: string, vendor: string, version: string, require: string, enabled: bool
  - owner -> Hook (one-to-many)
  - owner -> PluginAction (one-to-many)
- **Hook**: name: string, owner: string, callback: callable
  - owner -> Plugin (many-to-one)
- **PluginAction**: name: string, owner: string, task: string
  - owner -> Plugin (many-to-one)

## Contracts
- Contract `imap-mailbox` [http] IMAP server -> mailboxes -> messages (MBX-R01, MBX-R09, MSG-R01, MSG-R08)
  - idempotency: UID-based operations; expunge uses UIDPLUS when available (MSG-R08)
- Contract `smtp-delivery` [http] compose -> SMTP server (CMP-R01, CMP-R02, CMP-R05, CMP-R07)
  - idempotency: send is validated before delivery; retries are user-initiated, not automatic
- Contract `draft-autosave` [job] compose -> IMAP server (CMP-R01, CMP-R08)
  - idempotency: autosave overwrites the same draft uid in the drafts folder (CMP-R01/R08)
  - on_failure: autosave failure leaves the compose session intact; manual save remains available
- Contract `ldap-addressbook` [http] LDAP directory -> contacts (CTC-R02)
  - idempotency: address book sources are read-only lookups resolved through list/resolve hooks
- Contract `cache-backend` [http] cache backend -> mailboxes -> messages -> compose (MBX-R10, MSG-R07)
  - idempotency: cache entries are keyed per user and rebuildable from IMAP/DB on miss (NF02)
- Contract `plugin-extension` [screen] plugins -> mailboxes -> messages -> compose -> contacts -> settings (PLG-R01, PLG-R02, PLG-R03, PLG-R05)
  - idempotency: hooks pass a mutable args array; abort flag short-circuits the operation (PLG-R03)

---
Gate status: OK
