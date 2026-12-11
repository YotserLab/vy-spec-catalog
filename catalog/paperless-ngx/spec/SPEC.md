# Spec (generated; do not edit)

**Self-hosted document management system that ingests scanned files and email attachments, OCRs them into searchable archives and auto-organizes them with matching rules and workflows.**  (size M)

**Users:** admin: Staff or superuser who configures mail accounts, workflows and settings and bypasses object restrictions; member: Authenticated regular user who owns documents and taxonomies and is granted object permissions; anonymous: Unauthenticated visitor who can only fetch document files through public share-link URLs; system: Background worker that consumes files and runs scheduled jobs without an interactive user

**Scope:** document ingestion from consume folder, web/API upload and email attachments, including OCR and archive generation; content-based matching and classifier assignment of correspondents, document types, tags and storage paths; document metadata, versions, custom fields, notes, filenames, archive serial numbers and trash lifecycle; mail accounts, mail rules, post-consumption mail actions and processed-mail deduplication; workflows: consumption/added/updated/scheduled triggers, assignment and notification actions, workflow runs; ownership, object-level view/change permissions, saved views and public share links and bundles; background task tracking and scheduled maintenance jobs

**Out of scope:** user sign-up, login, SSO, MFA, tokens and password management; Angular frontend screens, bulk-edit UI flows and dashboard widgets; AI/LLM classification suggestions and LLM indexing from the paperless_ai app; document content operations beyond ingestion such as rotation, merging and redaction; exporter/importer CLI commands, deployment, upgrade and migration tooling; full-text search index internals, query syntax and ranking

## documents (DOC) - Document record and metadata lifecycle, versions, custom fields, notes, storage paths, filenames and trash.
- **Document**: id, title, content, mime_type, checksum, archive_checksum, correspondent_id, document_type_id, storage_path_id, owner_id, created, added, modified, filename, archive_filename, original_filename, archive_serial_number, page_count, root_document_id, version_index, version_label, deleted_at
- **Note**: id, document_id, user_id, note, format, created, deleted_at
- **CustomField**: id, name, data_type, extra_data
- **CustomFieldInstance**: id, document_id, field_id, value_text, value_bool, value_url, value_date, value_int, value_float, value_monetary, value_document_ids, value_select, value_long_text, deleted_at
- States Document: active -> trashed -> restored | purged
- `DOC-R01` A document stores the SHA-256 checksum of the original file and a separate checksum of the generated archive file, and duplicate detection compares the incoming checksum against both.
- `DOC-R02` The document title is limited to 128 characters and defaults to the uploaded filename stem when no title override is given.
- `DOC-R03` The created date is resolved in order from an explicit override, then the date parsed from the document, then the source file modification time.
- `DOC-R04` The archive serial number is unique across all documents including trashed ones and must stay within 0 to 4294967295.
- `DOC-R05` Stored filename and archive filename are unique per storage root; name collisions are resolved by appending _01, _02 and so on before the extension.
- `DOC-R06` The stored filename is rendered from the document storage path template, else the global filename format, else the zero-padded document id; an unsafe or overlong rendered path falls back to the id-based default.
- `DOC-R07` filename and archive_filename are only written by the dedicated file-placement code; a normal document save on an existing row never touches them.
- `DOC-R08` Moving a document to trash soft-deletes it together with all its versions under one transaction id so the whole version family is restored or purged together.
- `DOC-R09` A trashed document is permanently deleted when the trash is emptied, and the scheduled empty-trash job only purges documents whose deleted_at is older than the configured delay (default 30 days, minimum 1).
- `DOC-R10` Restoring works on root documents only; attempting to restore a single version is rejected and the caller must restore the root.
- `DOC-R11` A document version belongs to a root document, has a version_index unique within that root, and the root's effective content, barcodes and filename context are read from the newest version.
- `DOC-R12` A custom field has a globally unique name and an immutable data type that selects which typed value column stores its data; a document can hold each custom field at most once.
- `DOC-R13` A monetary custom field stores a currency-prefixed string and derives a numeric amount by stripping the 3-character prefix, using the raw value when it already starts with a digit.
- `DOC-R14` Changing a document's storage path or a metadata field referenced by its filename template regenerates the filename and moves the stored file after the database commit.
- `DOC-R15` Notes belong to one document, are written by a user, support plain or markdown format and are soft-deleted independently of the document.

**Stories:**
- `DOC-UC01` [P1] Member edits metadata on a stored document (DOC-R02, DOC-R06, DOC-R14)
  - Given a document with a storage path template, when the member changes the correspondent used by the template, then the stored file is moved to the newly rendered location after commit
  - Given a title override longer than 128 characters, when the document is saved, then the title is truncated to the limit
- `DOC-UC02` [P1] Member deletes and later restores a document through the trash (DOC-R08, DOC-R09, DOC-R10)
  - Given a document with two versions, when the member sends it to trash, then the root and both versions are trashed under one transaction id
  - Given a trashed version, when the member tries to restore it directly, then the request is rejected and the root must be restored instead
  - Given a document trashed 40 days ago with the default delay, when the scheduled empty-trash runs, then the document and its audit entries are permanently deleted
- `DOC-UC03` [P2] Member adds a new version to an existing document (DOC-R11)
  - Given a root document, when a new version file is consumed, then the version gets the next version_index and the root serves the newest version content and barcodes
  - Given two versions on one root, when the member searches the document, then the newest version content is used as the effective content
- `DOC-UC04` [P2] Member attaches typed custom fields to a document (DOC-R12, DOC-R13)
  - Given a select custom field, when the member sets a value, then the stored option id resolves to its label for search and display
  - Given a monetary field value of "EUR1234.56", when the amount is indexed, then the numeric part 1234.56 is derived by stripping the currency prefix
  - Given a document that already has a field, when the member assigns the same field again, then the uniqueness constraint prevents a second instance
- `DOC-UC05` [P3] Member annotates a document with notes (DOC-R15)
  - Given a document, when a member adds a markdown note, then the note is stored with its author and format

## ingestion (ING) - Consume pipeline that turns incoming files into stored documents through preflights, parsing, OCR, archive generation and overrides.
- **ConsumableDocument**: source, original_file, original_path, mailrule_id, root_document_id
- **DocumentMetadataOverrides**: title, filename, correspondent_id, document_type_id, tag_ids, storage_path_id, created, asn, owner_id, view_users, view_groups, change_users, change_groups, custom_fields, remote_ocr, version_label
- **DocumentBarcode**: document_id, page, value, format
- **ConsumeJob**: task_id, filename, progress, status_message, result
- States ConsumeJob: queued -> preflight -> parsing -> storing -> finished | failed | stopped | duplicate_rejected
- `ING-R01` A file enters consumption from exactly one of four sources - consume folder, API upload, web UI upload or mail fetch - and the source is recorded on the task and offered to consumption workflows.
- `ING-R02` The folder watcher only queues files whose extension has a registered parser, and always skips hidden files, macOS AppleDouble files, configured ignore patterns and well-known sync/NAS system directories.
- `ING-R03` A file is queued only after it stays unchanged for the configured stability delay; when recursive subdirectory tagging is enabled, each intermediate directory name becomes an assigned tag created case-insensitively.
- `ING-R04` Before parsing, consumption fails if the input file no longer exists, and it fails as a duplicate when delete-duplicates is enabled and another document shares the checksum or archive checksum, including trashed ones.
- `ING-R05` When delete-duplicates is disabled a checksum collision is logged but the file is consumed normally, so the same content can exist as several documents.
- `ING-R06` An explicit archive serial number override aborts consumption when it is outside the allowed range or already used by any document, including a trashed one.
- `ING-R07` The mime type is detected from file content; a .pdf file detected as a recoverable type is repaired with qpdf first, and the unmodified original is kept for checksum and final storage.
- `ING-R08` A mime type without a registered parser fails the task with the unsupported_type status.
- `ING-R09` A PDF/A archive file is produced when the parser requires a PDF rendition for display; otherwise it follows the archive generation policy - always, never, or auto for image inputs and PDFs without a born-digital text layer.
- `ING-R10` Barcodes can split a PDF at separator pages into multiple documents, assign an archive serial number from an ASN-prefixed barcode and map barcode values to tags when enabled.
- `ING-R11` Metadata overrides supplied with the input are applied at store time and take precedence over classifier and rule-based matching results.
- `ING-R12` Storage runs in one transaction that creates the record, generates a unique filename and writes the original, thumbnail and archive files, so any failure rolls back the document entirely.
- `ING-R13` A successful consume deletes the input file and its AppleDouble shadow file; a failed consume leaves the input untouched so it can be retried.
- `ING-R14` A missing or failing pre-consume script aborts before parsing; a missing or failing post-consume script fails the task even though the document is already committed.
- `ING-R15` Consuming with a root_document_id creates a new version of that document under a row lock instead of a new document, and bumps the root modified timestamp.

**Stories:**
- `ING-UC01` [P1] System consumes a file dropped into the consumption folder (ING-R02, ING-R03, ING-R07, ING-R12, ING-R13)
  - Given a supported pdf copied into the consume folder, when it stays unchanged for the stability delay, then it is queued and consumed into a stored document
  - Given a file removed before consumption starts, when preflight runs, then the task fails with file_not_found
  - Given a Thumbs.db file, when the watcher scans the folder, then the file is ignored and never queued
- `ING-UC02` [P1] Member uploads a document through the API with metadata overrides (ING-R01, ING-R06, ING-R11)
  - Given an upload with correspondent, tags and a created date, when consumption stores the document, then the overrides win over matching results
  - Given an ASN override that already exists on another document, when the upload is consumed, then the task fails with asn_already_exists
- `ING-UC03` [P2] System produces a searchable archive from a scan (ING-R07, ING-R08, ING-R09)
  - Given a born-digital PDF under the auto archive policy, when it is parsed, then no PDF/A archive is generated
  - Given an image upload, when it is parsed, then an archive file is produced for display and OCR
  - Given an executable file, when mime detection runs, then the task fails with unsupported_type
- `ING-UC04` [P2] Scan with separator barcodes becomes multiple documents (ING-R10)
  - Given a PDF with separator barcodes between pages, when barcode processing runs with splitting enabled, then one consume task is queued per split part
  - Given a barcode starting with the ASN prefix, when splitting finishes, then the numeric part is assigned as the document archive serial number
- `ING-UC05` [P3] Member uploads a new version of an existing document (ING-R15)
  - Given an existing document, when a file is consumed with its id as root, then a new version row is created and no new root document appears

## matching (MTC) - Content matching and classifier-driven assignment of correspondents, document types, tags and storage paths, plus the tag hierarchy and inbox tags.
- **Correspondent**: name, match, matching_algorithm, is_insensitive, owner_id
- **Tag**: name, match, matching_algorithm, is_insensitive, color, is_inbox_tag, tn_parent_id, owner_id
- **DocumentType**: name, match, matching_algorithm, is_insensitive, owner_id
- **StoragePath**: name, match, matching_algorithm, is_insensitive, path, owner_id
- `MTC-R01` A correspondent, tag, document type or storage path name is unique per owner, and ownerless names are unique globally through a conditional constraint.
- `MTC-R02` The matching algorithm is one of none, any, all, literal, regex, fuzzy or auto; algorithm none and an empty match string never match a document.
- `MTC-R03` Any matches when at least one whitespace or quoted term appears as a whole word, all requires every term, and literal matches the complete match string as a word-boundary phrase.
- `MTC-R04` Matching is case-insensitive by default and only becomes case-sensitive when is_insensitive is disabled.
- `MTC-R05` A regex match runs through a timeout-guarded search, and an invalid pattern is rejected when the matching object is saved.
- `MTC-R06` Fuzzy matching strips punctuation and compares a partial ratio requiring a score of at least 90.
- `MTC-R07` Algorithm auto never matches text rules directly; the object is selected only when the trained classifier predicts it for the document content.
- `MTC-R08` Matching candidates are limited to objects the document owner is allowed to view; all objects participate when the document has no owner.
- `MTC-R09` When several correspondents, document types or storage paths match, the first by name ordering wins; on ambiguous re-match the assignment is skipped instead.
- `MTC-R10` An existing correspondent, document type or storage path is kept unless the assignment explicitly runs with replace.
- `MTC-R11` Tag replacement removes only rule- or classifier-matched tags; inbox tags and manually assigned tags without a match rule are always preserved.
- `MTC-R12` Every consumed document receives all inbox tags its owner may view.
- `MTC-R13` Assigning a tag also assigns all of its ancestors, and the tag tree rejects a self-parent, a parent that is a descendant and a depth beyond 5 levels.
- `MTC-R14` The classifier is a learned model retrained on a schedule and when it detects document updates; a saved model with an incompatible version is discarded and retrained.

**Stories:**
- `MTC-UC01` [P1] System auto-classifies a freshly consumed document (MTC-R03, MTC-R07, MTC-R08, MTC-R09, MTC-R12)
  - Given a correspondent whose match term appears in the content, when consumption finishes, then the document gets that correspondent
  - Given two matching document types, when consumption finishes, then the alphabetically first type is assigned
  - Given an inbox tag, when a document is consumed, then the tag is added along with its ancestors
  - Given a tag the document owner cannot view, when matching runs, then the tag is excluded from candidates
- `MTC-UC02` [P1] Member defines match rules on taxonomy entries (MTC-R01, MTC-R02, MTC-R05)
  - Given a second correspondent with the same name and owner, when the member saves it, then validation rejects the duplicate
  - Given an invalid regular expression as match, when the algorithm is regex, then saving the object is rejected
- `MTC-UC03` [P2] Member organizes tags into a hierarchy (MTC-R13)
  - Given a parent tag, when a document gets the child tag, then all ancestors are attached too
  - Given a tag, when the member sets itself or a descendant as parent, then validation rejects the change
  - Given a chain already 5 levels deep, when the member nests one more level, then validation rejects it
- `MTC-UC04` [P2] System re-matches a document during reprocessing (MTC-R10, MTC-R11)
  - Given a document with a manually assigned tag and a rule-matched tag, when reprocessing runs in replace mode, then only the rule-matched tag is re-evaluated and the manual tag survives
  - Given a document with an existing correspondent, when matching runs without replace, then the correspondent is unchanged
- `MTC-UC05` [P3] System keeps the classifier current (MTC-R14)
  - Given documents changed since the last training, when the scheduled training runs, then the classifier retrains
  - Given a classifier saved by an incompatible version, when it is loaded, then it is discarded and retrained

## mail (MAIL) - Scheduled fetching of email attachments and whole mails through per-account rules with post-processing actions and processed-mail deduplication.
- **MailAccount**: name, imap_server, imap_port, imap_security, username, password, is_token, account_type, refresh_token, expiration, character_set, owner_id
- **MailRule**: name, order, account_id, enabled, folder, filter_from, filter_to, filter_subject, filter_body, filter_attachment_filename_include, filter_attachment_filename_exclude, maximum_age, attachment_type, consumption_scope, pdf_layout, action, action_parameter, assign_title_from, assign_correspondent_from, assign_correspondent_id, assign_document_type_id, assign_owner_from_rule, stop_processing, owner_id
- **ProcessedMail**: rule_id, folder, uid, uid_validity, subject, received, processed, status, error
- States ProcessedMail: fetched -> queued -> action_applied | failed
- `MAIL-R01` A mail account connects through IMAP with no encryption, SSL or STARTTLS, or through Gmail or Outlook OAuth; an expired OAuth token is refreshed before the run and the account is skipped when refresh fails.
- `MAIL-R02` Rules of one account run in ascending order; disabled rules are skipped, and a rule with stop_processing ends the account run as soon as it queued at least one document.
- `MAIL-R03` Rule filters combine folder, from, to, subject and body with a maximum age in days, and a maximum age of 0 disables the date restriction.
- `MAIL-R04` The post-processing action is one of delete, move to folder, mark read, flag or tag, and each action only fetches mails that do not already carry its resulting state.
- `MAIL-R05` The mail action runs only after every queued consumption of that mail finishes; a consumption failure still records a ProcessedMail with status FAILED and the traceback.
- `MAIL-R06` A processed mail is deduplicated on rule, folder and message UID constrained by the folder UIDVALIDITY; records with a null UIDVALIDITY count for any validity value and a UIDVALIDITY change reprocesses the folder.
- `MAIL-R07` A message already queued by an earlier rule in the same run is never consumed a second time.
- `MAIL-R08` The consumption scope selects attachments only, the whole mail as an .eml file, or both, and the attachment type decides whether inline attachments are included.
- `MAIL-R09` Attachment filename include and exclude filters are case-insensitive glob patterns evaluated per file.
- `MAIL-R10` The document title is taken from the mail subject, the attachment filename or left unset, per the rule's title source.
- `MAIL-R11` A mail-derived correspondent comes from the sender address, sender name or a fixed correspondent; a missing one is created with a literal self-match so its name also matches future document content.
- `MAIL-R12` Rule-assigned tags, document type, correspondent and owner are passed to consumption as metadata overrides, and the rule owner becomes document owner unless assign_owner_from_rule is off.
- `MAIL-R13` The mail fetch schedule defaults to every ten minutes with the minute offsets spread per installation by hashing the secret key, so fleets do not poll in lockstep.

**Stories:**
- `MAIL-UC01` [P1] System fetches and consumes attachments for a rule (MAIL-R03, MAIL-R08, MAIL-R09, MAIL-R12)
  - Given a rule filtering sender and pdf attachments, when the fetch runs, then only matching attachments are queued for consumption
  - Given a rule with maximum age 30, when the fetch runs, then mails older than 30 days are never fetched
  - Given a rule assigning tags and a document type, when an attachment is consumed, then the assignments are applied as overrides
- `MAIL-UC02` [P1] System applies the mail action after consumption and never reprocesses (MAIL-R04, MAIL-R05, MAIL-R06, MAIL-R07)
  - Given a mark-read rule, when all attachments were consumed, then the mail is marked read and recorded as ProcessedMail SUCCESS
  - Given a mail recorded for a rule already, when the next fetch runs, then the mail is skipped even if it still matches the filters
  - Given a consumption failure on one attachment, when the chord settles, then a FAILED ProcessedMail entry is recorded and the mail action is not applied
- `MAIL-UC03` [P2] Multiple rules on one account interact deterministically (MAIL-R02, MAIL-R07)
  - Given two rules in order where the first queues documents and has stop_processing, when the account runs, then the second rule is not evaluated
  - Given two rules matching the same mail, when the first rule already queued it, then the second rule does not consume it again
- `MAIL-UC04` [P3] System keeps OAuth accounts working (MAIL-R01)
  - Given a Gmail account with an expired refresh-token session, when the fetch starts, then the token is renewed before the mailbox is opened
  - Given a token refresh that fails, when the fetch starts, then the account is skipped without processing rules

## automation (AUT) - Workflows with typed triggers and ordered actions, workflow run history, background task tracking and the scheduled maintenance jobs.
- **Workflow**: name, order, enabled
- **WorkflowTrigger**: type, sources, filter_path, filter_filename, filter_mailrule_id, match, matching_algorithm, is_insensitive, schedule_offset_days, schedule_is_recurring, schedule_recurring_interval_days, schedule_date_field, schedule_date_custom_field_id
- **WorkflowAction**: type, order, assign_title, assign_owner_id, remove_all_permissions
- **WorkflowRun**: workflow_id, type, document_id, run_at, deleted_at
- **PaperlessTask**: task_id, task_type, trigger_source, status, date_created, date_started, date_done, duration_seconds, wait_time_seconds, input_data, result_data, acknowledged, owner_id
- States PaperlessTask: pending -> started -> success | failure | revoked
- `AUT-R01` A workflow links named triggers to ordered actions, requires a unique name and does nothing while disabled.
- `AUT-R02` Trigger types are consumption, document added, document updated, scheduled and manual; a consumption trigger additionally filters on document source, filename glob, path glob and originating mail rule.
- `AUT-R03` A consumption trigger runs before storage and merges its assignment actions into the ingest metadata overrides instead of touching a document row.
- `AUT-R04` Added and updated triggers evaluate content matching plus tag, correspondent, document type, storage path and custom-field filters; has-tags means any-of, has-all-tags means all, and has-not-tags means none.
- `AUT-R05` Action types are assignment, removal, email, webhook, password removal, move to trash, remote OCR and apply AI suggestions, executed in ascending order.
- `AUT-R06` A remote OCR action only affects consumption triggers and an apply-AI-suggestions action is ignored on consumption triggers, so each is skipped with a debug log elsewhere.
- `AUT-R07` A scheduled trigger fires when today equals its date field (added, created, modified or a date custom field) plus the signed offset days; non-recurring triggers run at most once per document and recurring ones wait the configured interval.
- `AUT-R08` Every matching execution records a WorkflowRun with trigger type, document and timestamp, and the run loop stops early if the document was deleted or trashed by a previous action.
- `AUT-R09` A move-to-trash action is only executed after all other actions of that run finished.
- `AUT-R10` Assignment actions can set title via template, tags, document type, correspondent, storage path, owner, custom fields and view or change grants for users and groups; removal actions clear the same dimensions.
- `AUT-R11` Email and webhook actions render subject, body and parameters from document context placeholders and can attach the document file itself.
- `AUT-R12` Every background job records a PaperlessTask with celery id, task type, trigger source, status, timestamps, structured input and result data; users can acknowledge completed tasks.
- `AUT-R13` The trigger source distinguishes scheduled, web UI, API upload, folder consume, email consume, system and manual origins.
- `AUT-R14` Scheduled jobs cover mail fetch, classifier training, index optimization, sanity check, trash purge, workflow checking, index rebuild, share-bundle cleanup and session cleanup on environment-configured crons.
- `AUT-R15` The sanity check verifies each document's stored files exist, match their recorded checksums and decode with the recorded mime type, flagging orphaned media files as warnings and raising on errors.

**Stories:**
- `AUT-UC01` [P1] Workflow assigns metadata while a document is consumed (AUT-R01, AUT-R02, AUT-R03, AUT-R10)
  - Given a consumption workflow filtered to pdf filenames from the consume folder, when a matching file is consumed, then its assignment overrides are applied to the new document
  - Given a consumption workflow filtered to api uploads, when a folder-consumed file arrives, then the workflow does not match and no overrides change
- `AUT-UC02` [P1] Scheduled workflow acts on aged documents (AUT-R07, AUT-R08)
  - Given a trigger on created plus 30 days, when the scheduled check runs on that day, then the workflow applies its actions to matching documents
  - Given a non-recurring trigger already run for a document, when the check runs again, then the document is not processed twice
  - Given a recurring trigger with interval 7, when the last run was 3 days ago, then the document is skipped
- `AUT-UC03` [P2] System tracks background task lifecycle for users (AUT-R12, AUT-R13)
  - Given an api upload, when the consume task is queued, then a PaperlessTask pending record exists with trigger_source api_upload
  - Given a completed task, when the member acknowledges it, then it is marked acknowledged and dismissed from their list
- `AUT-UC04` [P2] Scheduled maintenance keeps the archive consistent (AUT-R14, AUT-R15)
  - Given a document whose stored file was removed externally, when the sanity check runs, then an error is reported for that document
  - Given a file inside the media root with no document row, when the sanity check runs, then it is reported as an orphaned file warning
- `AUT-UC05` [P3] Workflow notifies through email or webhook (AUT-R05, AUT-R11)
  - Given an email action with a document placeholder subject, when the workflow runs on a document, then the mail is sent with the rendered subject
  - Given a webhook action with include_document, when the workflow runs, then the document file is posted with the request

## sharing (SHR) - Ownership model, object-level view and change permissions, saved views and public share links and bundles.
- **OwnedObject**: id, owner_id
- **ShareLink**: id, slug, document_id, file_version, expiration, created, owner_id, deleted_at
- **ShareLinkBundle**: id, slug, document_ids, file_version, expiration, status, file_path, size_bytes, built_at, owner_id
- **SavedView**: id, name, icon, sort_field, sort_reverse, page_size, display_mode, display_fields, owner_id
- **SavedViewFilterRule**: saved_view_id, rule_type, value
- States ShareLinkBundle: pending -> processing -> ready | failed
- `SHR-R01` Every ownable object has an optional owner; an ownerless object is visible and changeable by every authenticated user.
- `SHR-R02` A user sees an object when they own it, it is unowned, or they hold the object permission directly or through a group; inactive users see nothing and active superusers see everything.
- `SHR-R03` Object permissions come in exactly two actions, view and change, granted to users or groups; change implies the right to edit, share and delete.
- `SHR-R04` Granting permissions on an object requires being its owner, an active superuser or holding the change permission on it.
- `SHR-R05` A document version is authorized by its root document, so its own owner and grants are ignored entirely.
- `SHR-R06` A share link serves one document publicly without authentication through a random 50-character slug, until its optional expiration.
- `SHR-R07` A share link serves the archive rendition when the document has one and the link asks for archive, otherwise the original file.
- `SHR-R08` Creating a share link requires the change permission on the document; an expired link redirects to the login page with sharelink_expired and an unknown slug with sharelink_notfound.
- `SHR-R09` Deleting a user or group removes their object-level grants and leaves the objects they owned ownerless.
- `SHR-R10` A share link bundle packages several documents into one zip asynchronously, requires view permission on every selected document and deduplicates nothing the caller must not see.
- `SHR-R11` A share link bundle expires like a single link, answers 202 while still building, 503 when failed or missing its file, and deletes the zip file when the bundle is deleted.
- `SHR-R12` A saved view stores filter rules, sort field, page size and display options per owner, and is shared through the same view or change grants as other objects.
- `SHR-R13` A saved view filter rule uses a fixed vocabulary of rule types such as title contains, fulltext query, ASN comparisons, tag and metadata selections, owner and sharing filters and duplicates.
- `SHR-R14` Listing a document's share links only returns unexpired links, and creating a bundle rejects duplicate or missing document ids.

**Stories:**
- `SHR-UC01` [P1] Member shares an object with other users and groups (SHR-R02, SHR-R03, SHR-R04)
  - Given a document the member owns, when they grant view to a group, then members of that group see the document
  - Given a member without change permission on a document, when they try to grant view to another user, then the request is forbidden
  - Given a document with no owner, when any authenticated member opens it, then it is visible without explicit grants
- `SHR-UC02` [P1] Member publishes a document through a public share link (SHR-R06, SHR-R07, SHR-R08, SHR-R14)
  - Given a document with an archive version, when an anonymous visitor opens the link slug, then the archive pdf is served inline without login
  - Given a link past its expiration, when a visitor opens it, then they are redirected to login with sharelink_expired
  - Given a member without change permission, when they create a share link on the document, then the request is forbidden
- `SHR-UC03` [P2] Member shares a document selection as a zip bundle (SHR-R10, SHR-R11, SHR-R14)
  - Given three documents the member can view, when the bundle is built, then the slug serves one zip download
  - Given a bundle still processing, when a visitor opens the slug, then the response is 202 asking to retry later
  - Given a bundle request with a document id repeated twice, when it is created, then validation rejects the duplicate ids
- `SHR-UC04` [P2] Member saves a filtered document view (SHR-R12, SHR-R13)
  - Given filter rules for a correspondent and a created range, when the member saves the view, then reopening it applies the same rules and sort
- `SHR-UC05` [P3] System cleans up after a deleted account (SHR-R09)
  - Given a user who owned documents and held grants on others, when the user is deleted, then their grants vanish and their owned objects become ownerless

## Non-functional
- `NF01` Every file write and move is serialized by a media lock and the resolved path is validated to stay inside the originals or archive root, refusing traversal escapes.
- `NF02` Consumption reports progress as percent plus a stable short status code such as parsing_document, document_already_exists or unsupported_type, surfaced through websockets and the task record.
- `NF03` Each scheduled job cron is configurable per environment variable, task delivery expires shortly before the next scheduled run, and the literal value disable removes the job from the schedule.
- `NF04` Checksums are SHA-256 of the stored file, and database uniqueness is enforced for stored filenames, archive filenames and archive serial numbers rather than relying on application checks alone.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream paperless-ngx/paperless-ngx at commit 63357761ae70e4d600ad6bdee9fa88f03dd76b90 on the dev branch.
- `A02` The paperless_ai LLM features exist upstream but are excluded from this extraction.
- `A03` Permissions are described for authenticated API use; the public share-link endpoint is the only unauthenticated document access path.

## Constraints
- **team**: na: upstream open-source project (GPL-3.0), community-maintained
- **deadline**: na: no deadline; self-hosted appliance deployment
- **budget_monthly**: na: single host running Django, Celery workers, PostgreSQL and Redis; cost is operator infrastructure
- **infra_allowed**: ['Python/Django backend', 'PostgreSQL database', 'Redis as Celery broker and cache', 'Celery workers and beat scheduler', 'Tesseract OCR and document parser libraries', 'IMAP/SMTP plus Gmail/Outlook OAuth mail providers', 'Angular frontend served statically']
- **infra_forbidden**: ['Kubernetes orchestration', 'Kafka event streaming', 'microservices decomposition', 'service mesh']

## Technical plan
- **backend**: Python Django application (src/paperless)
- **database**: PostgreSQL via the Django ORM
- **queue**: Celery workers with Redis as broker
- **scheduler**: Celery beat for periodic maintenance jobs
- **ocr**: Tesseract OCR plus document parser libraries
- **ingestion**: consume folder watcher plus API and web upload
- **mail**: IMAP fetch with Gmail and Outlook OAuth support
- **frontend**: Angular SPA calling the REST API
- `D01` Ingest documents through a Celery consume pipeline that parses, OCRs, matches and stores in one transaction
  - because: NF04 checksum uniqueness and ING-R12 atomic store need a single serialized write path; Celery isolates long OCR work from web requests (constraints.infra_allowed)
  - rejected: synchronous parsing inside the HTTP request
  - accepted_loss: every ingest depends on Redis and Celery workers being up
  - revisit_when: upstream replaces Celery with another task runner
- `D02` Assign metadata by content matching plus a trained classifier instead of manual tagging only
  - because: MTC rules show deterministic matchers first and a learned model (MTC-R14) for the rest
  - rejected: manual-only classification
  - accepted_loss: classifier mispredictions require retraining cycles and inbox-tag cleanup
  - revisit_when: classifier accuracy targets are not met upstream
- `D03` Keep original and archive files under media-locked storage roots
  - because: NF01 requires every write serialized by a media lock and paths validated inside the originals or archive root (constraints.infra_allowed)
  - rejected: object storage without local path guarantees
  - accepted_loss: deployment must provide a filesystem with POSIX rename semantics
  - revisit_when: upstream adds object-storage backends

## Data model
- **Workflow**: name, order, enabled
  - Workflow -> WorkflowTrigger (one-to-many)
  - Workflow -> WorkflowAction (one-to-many)
  - Workflow -> WorkflowRun (one-to-many)
- **WorkflowTrigger**: type, sources, filter_path, filter_filename, filter_mailrule_id, match, matching_algorithm, is_insensitive, schedule_offset_days, schedule_is_recurring, schedule_recurring_interval_days, schedule_date_field, schedule_date_custom_field_id
  - WorkflowTrigger -> Workflow (many-to-one)
  - filter_mailrule_id -> MailRule (many-to-one)
  - schedule_date_custom_field_id -> CustomField (many-to-one)
- **WorkflowAction**: type, order, assign_title, assign_owner_id, remove_all_permissions
- **WorkflowRun**: workflow_id, type, document_id, run_at, deleted_at
  - workflow_id -> Workflow (many-to-one)
  - document_id -> Document (many-to-one)
- **PaperlessTask**: task_id, task_type, trigger_source, status, date_created, date_started, date_done, duration_seconds, wait_time_seconds, input_data, result_data, acknowledged, owner_id
- **Document**: id, title, content, mime_type, checksum, archive_checksum, correspondent_id, document_type_id, storage_path_id, owner_id, created, added, modified, filename, archive_filename, original_filename, archive_serial_number, page_count, root_document_id, version_index, version_label, deleted_at
  - correspondent_id -> Correspondent (many-to-one)
  - document_type_id -> DocumentType (many-to-one)
  - storage_path_id -> StoragePath (many-to-one)
  - root_document_id -> Document (many-to-one)
- **Note**: id, document_id, user_id, note, format, created, deleted_at
  - document_id -> Document (many-to-one)
- **CustomField**: id, name, data_type, extra_data
- **CustomFieldInstance**: id, document_id, field_id, value_text, value_bool, value_url, value_date, value_int, value_float, value_monetary, value_document_ids, value_select, value_long_text, deleted_at
  - document_id -> Document (many-to-one)
  - field_id -> CustomField (many-to-one)
- **ConsumableDocument**: source, original_file, original_path, mailrule_id, root_document_id
  - mailrule_id -> MailRule (many-to-one)
  - root_document_id -> Document (many-to-one)
- **DocumentMetadataOverrides**: title, filename, correspondent_id, document_type_id, tag_ids, storage_path_id, created, asn, owner_id, view_users, view_groups, change_users, change_groups, custom_fields, remote_ocr, version_label
  - correspondent_id -> Correspondent (many-to-one)
  - document_type_id -> DocumentType (many-to-one)
  - storage_path_id -> StoragePath (many-to-one)
  - tag_ids -> Tag (many-to-many)
- **DocumentBarcode**: document_id, page, value, format
  - document_id -> Document (many-to-one)
- **ConsumeJob**: task_id, filename, progress, status_message, result
- **MailAccount**: name, imap_server, imap_port, imap_security, username, password, is_token, account_type, refresh_token, expiration, character_set, owner_id
- **MailRule**: name, order, account_id, enabled, folder, filter_from, filter_to, filter_subject, filter_body, filter_attachment_filename_include, filter_attachment_filename_exclude, maximum_age, attachment_type, consumption_scope, pdf_layout, action, action_parameter, assign_title_from, assign_correspondent_from, assign_correspondent_id, assign_document_type_id, assign_owner_from_rule, stop_processing, owner_id
  - account_id -> MailAccount (many-to-one)
  - assign_correspondent_id -> Correspondent (many-to-one)
  - assign_document_type_id -> DocumentType (many-to-one)
- **ProcessedMail**: rule_id, folder, uid, uid_validity, subject, received, processed, status, error
  - rule_id -> MailRule (many-to-one)
- **Correspondent**: name, match, matching_algorithm, is_insensitive, owner_id
- **Tag**: name, match, matching_algorithm, is_insensitive, color, is_inbox_tag, tn_parent_id, owner_id
  - tn_parent_id -> Tag (many-to-one)
- **DocumentType**: name, match, matching_algorithm, is_insensitive, owner_id
- **StoragePath**: name, match, matching_algorithm, is_insensitive, path, owner_id
- **OwnedObject**: id, owner_id
- **ShareLink**: id, slug, document_id, file_version, expiration, created, owner_id, deleted_at
  - document_id -> Document (many-to-one)
- **ShareLinkBundle**: id, slug, document_ids, file_version, expiration, status, file_path, size_bytes, built_at, owner_id
  - document_ids -> Document (many-to-many)
- **SavedView**: id, name, icon, sort_field, sort_reverse, page_size, display_mode, display_fields, owner_id
- **SavedViewFilterRule**: saved_view_id, rule_type, value
  - saved_view_id -> SavedView (many-to-one)

## Contracts
- Contract `consume-task` [job] ingestion -> documents (ING-R01, ING-R04, ING-R05, ING-R12, ING-R13, ING-R15, DOC-R04)
  - idempotency: checksum dedupe and archive serial uniqueness make re-consumption converge
  - on_failure: a failed consume leaves the input file in place and records ConsumeJob status for retry
- Contract `mail-fetch-and-rules` [job] mail -> ingestion (MAIL-R01, MAIL-R02, MAIL-R05, MAIL-R06, MAIL-R07, MAIL-R08, MAIL-R12, MAIL-R13)
  - idempotency: ProcessedMail dedupes on rule, folder, message UID and UIDVALIDITY
  - on_failure: the mail action runs only after queued consumption finishes; failures are recorded per rule
- Contract `workflow-actions` [job] automation -> documents (AUT-R01, AUT-R02, AUT-R05, AUT-R08, AUT-R09, AUT-R11)
  - idempotency: each execution records a WorkflowRun; move-to-trash runs last so partial failures stay ordered
  - on_failure: a failed action aborts the remaining actions of that run; the run is logged for inspection
- Contract `scheduled-jobs` [job] automation -> mail -> ingestion (AUT-R12, AUT-R14, MAIL-R13)
  - idempotency: cron-configurable schedule; task delivery expires before the next run and 'disable' removes the job
  - on_failure: missed runs are skipped rather than replayed in bulk
- Contract `share-link-bundle-build` [job] sharing -> public share-link visitors (SHR-R06, SHR-R10, SHR-R11, SHR-R14)
  - idempotency: a bundle is built once per slug; creating it again returns the existing bundle
  - on_failure: a failed build marks the bundle failed and the endpoint answers 503 until rebuilt

---
Gate status: OK
