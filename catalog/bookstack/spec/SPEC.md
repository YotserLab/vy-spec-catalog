# Spec (generated; do not edit)

**Self-hosted documentation wiki where users organize content into shelves, books, chapters and pages with fine-grained role and item-level permissions.**  (size M)

**Users:** admin: User holding the system admin role who bypasses every permission check; editor: Authenticated user whose effective rights come from assigned roles, item restrictions and ownership; guest: Unauthenticated visitor who can view content when public access is enabled; system: Application internals that index content, rebuild permission caches and purge old deletions

**Scope:** shelves, books, chapters and pages hierarchy with slugs, ordering, moving and shelf membership; page content editing in markdown or WYSIWYG html, drafts, publishing, revisions and restore; roles with all/own content permissions, per-item role restrictions and the joint-permission cache; soft deletion into the recycle bin, restore rules and automatic purging; full-text search indexing, scoring and permission-filtered search syntax; image uploads and page attachments with their validation and lifecycle

**Out of scope:** authentication methods (LDAP, SAML, OIDC, MFA), registration and password management; comments, favourites, watches, notifications and activity feed beyond deletion side effects; zip export/import formats and their detailed schema; tags taxonomy management beyond their role in search indexing; audit log and settings screens beyond the recycle bin; theme system, visual customization and API token mechanics

## structure (STR) - Content hierarchy of shelves, books, chapters and pages with slug-based URLs, ordering, moving and default templates.
- **Bookshelf**: id, name, slug, image_id, owned_by, created_by, updated_by, deleted_at
- **Book**: id, name, slug, image_id, default_template_id, sort_rule_id, owned_by, deleted_at
- **Chapter**: id, book_id, name, slug, priority, default_template_id, owned_by, deleted_at
- **Page**: id, book_id, chapter_id, name, slug, priority, draft, editor, template, revision_count, owned_by, deleted_at
- **SlugHistory**: sluggable_type, sluggable_id, slug, parent_slug, created_at
- `STR-R01` A bookshelf holds an ordered many-to-many set of books; a book holds chapters and pages; a chapter belongs to exactly one book and holds pages; a page belongs to one book and optionally one chapter.
- `STR-R02` A page without a chapter is a direct child of its book, while a page in a chapter still belongs to the chapter's book.
- `STR-R03` Entity slugs are generated from the name and only need to be unique within the parent scope; a collision appends a random suffix and a name that slugs to empty gets a random fallback slug.
- `STR-R04` Renaming an entity regenerates its slug, records the previous slug and parent slug in the slug history and rewrites stored references to the old URL.
- `STR-R05` Requests using a historical slug resolve through slug history to the current entity instead of 404ing.
- `STR-R06` Children are ordered by a priority integer and a newly published page gets the highest sibling priority plus one.
- `STR-R07` Moving a page requires create permission on the target book or chapter, clears the chapter when moving to a book and rebuilds permissions inside a transaction.
- `STR-R08` A book can live on several shelves and each shelf orders its books by a pivot order value; appending a book assigns max order plus one.
- `STR-R09` Books and chapters can define a default template page; a new draft page under a chapter inherits the chapter template first and the book template otherwise.
- `STR-R10` A book can carry a sort rule that automatically reorders its chapters and pages on content changes.
- `STR-R11` Every entity records created_by, updated_by and owned_by, all set to the acting user at creation.
- `STR-R12` Page URLs are nested under their book slug while a stable id-based permalink always exists; draft pages are reached through a draft url carrying the id instead of the slug.

**Stories:**
- `STR-UC01` [P1] Editor organizes content in the shelf-book-chapter-page hierarchy (STR-R01, STR-R02, STR-R08, STR-R11)
  - Given a book, when the editor appends it to two shelves, then it appears on both with independent ordering
  - Given a chapter inside a book, when the editor adds a page to it, then the page stores both the book id and the chapter id
- `STR-UC02` [P1] Editor renames a book and its URL keeps working (STR-R03, STR-R04, STR-R05)
  - Given a book named "Internal Handbook", when the editor renames it, then a new unique slug is generated and the old slug is recorded in history
  - Given a renamed book, when a visitor opens the old book URL, then slug history resolves it to the book
  - Given two books under the same parent naming the same slug, when the second is created, then its slug gets a random suffix
- `STR-UC03` [P2] Editor moves a page to another book (STR-R07)
  - Given a page and a target book the editor may create in, when the page is moved, then its chapter is cleared and its permissions are rebuilt
  - Given a target book the editor cannot create in, when the move is attempted, then it is rejected with a permission error
- `STR-UC04` [P2] Editor relies on automatic child ordering (STR-R06, STR-R10)
  - Given a chapter whose last page has priority 4, when a new page is published, then it gets priority 5
  - Given a book with an active sort rule, when a child is added or renamed, then the book contents are re-sorted
- `STR-UC05` [P3] Editor seeds new pages from a book template (STR-R09)
  - Given a book with a default template, when a new draft page is created in it, then the draft starts with the template content

## revisions (REV) - Page content lifecycle covering drafts, markdown and WYSIWYG html storage, auto-saved update drafts, numbered revisions, restore and pruning.
- **PageContent**: page_id, name, html, markdown, text, editor
- **PageRevision**: page_id, revision_number, name, html, markdown, slug, book_slug, changelog, type, created_by, created_at
- **PageUpdateDraft**: page_id, user_id, name, html, markdown
- States PageContent: draft -> published
- States PageRevision: update_draft -> version | deleted
- `REV-R01` A new page starts as a draft and becomes published on first save, when its sort priority is assigned.
- `REV-R02` Only the owner of a draft page can see or update it; draft pages are excluded from other users' listing, search and activity queries.
- `REV-R03` A page stores markdown alongside html when edited in the markdown editor; markdown is converted to html on save.
- `REV-R04` Base64-embedded images in page html are decoded, stored as uploads and replaced with their served URL on save.
- `REV-R05` Publishing a page runs in a transaction that stores a numbered revision, updates revision_count, re-indexes search terms and rebuilds the book sort.
- `REV-R06` A revision number equals max of the page revision count and the highest stored draft revision number plus one.
- `REV-R07` Restoring an old revision copies its name, html and markdown onto the page and stores that restore as a new numbered revision.
- `REV-R08` A revision cannot be deleted when it is the page's latest revision.
- `REV-R09` While a published page is open for editing, the editor's changes are auto-saved into a per-user update draft keyed to the page, which is deleted when the save finishes.
- `REV-R10` An update draft snapshot is created only when incoming content differs from the previous draft for the same editing user.
- `REV-R11` A page marked as a template can be picked as a default template for books and chapters and its content is copied into new drafts.
- `REV-R12` The revision history keeps at most a configurable limit of revisions per page, default 100, pruning the oldest in batches.

**Stories:**
- `REV-UC01` [P1] Editor drafts then publishes a page (REV-R01, REV-R02, REV-R05)
  - Given a new page, when the editor creates it, then it stays a draft visible only to that editor
  - Given a draft page, when the editor saves it with content, then it becomes published and gains its first numbered revision
  - Given a draft page, when another user lists the book, then the draft does not appear
- `REV-UC02` [P1] Editor recovers a page by restoring an old revision (REV-R06, REV-R07)
  - Given a page at revision 8, when the editor restores revision 5, then the page content becomes revision 5 content and a new revision 9 is recorded
  - Given a restored page, when the editor inspects history, then revision numbers are never reused
- `REV-UC03` [P2] Editor never loses work thanks to auto-saved drafts (REV-R09, REV-R10)
  - Given a published page being edited, when the editor types and the autosave runs, then a draft snapshot is stored for that user and page
  - Given the same content sent twice, when the autosave runs again, then no extra snapshot is stored
  - Given the save succeeds, when the request finishes, then the update draft is removed
- `REV-UC04` [P2] Editor writes pages in markdown (REV-R03, REV-R04)
  - Given a page using the markdown editor, when the editor saves markdown, then html is generated and both are stored
  - Given markdown containing a base64 image, when the page is saved, then the image is stored as an upload and its html points at the upload URL
- `REV-UC05` [P3] Admin prunes page history without deleting the latest revision (REV-R08, REV-R12)
  - Given a page with 150 revisions and a limit of 100, when a new revision is stored, then the oldest revisions are deleted down to the limit
  - Given the latest revision of a page, when a delete is attempted, then it is rejected

## permissions (PER) - Role-based permissions with all/own variants, per-item role restrictions cascading up the parent chain and a materialized joint-permission cache used by every content query.
- **Role**: id, display_name, system_name, external_auth_id, mfa_enforced
- **RolePermission**: id, name
- **User**: id, email, system_name, external_auth_id, last_activity_at
- **EntityPermission**: restrictable_type, restrictable_id, role_id, action
- **JointPermission**: role_id, entity_type, entity_id, action, status, owner_id, has_permission, has_permission_own
- `PER-R01` Content permissions exist per entity type and action pair in all and own variants, such as book-view-all and book-view-own, covering view, create, update and delete.
- `PER-R02` The own variant grants access only when the user's id equals the entity owner id.
- `PER-R03` A user with the admin system role passes every permission check unconditionally.
- `PER-R04` An item-level restriction stores for each role whether that role may view or update the item, plus an everyone-else fallback choice of inherit, allow or deny.
- `PER-R05` Evaluating item restrictions walks the parent chain page to chapter to book; the first configured everyone-else fallback met decides, while a role grant anywhere in the chain still overrides that fallback.
- `PER-R06` A role whose permission variant is own is never granted access by an item restriction unless the user owns the entity.
- `PER-R07` Effective access is materialized into joint-permission rows carrying role, entity, action, status, owner and grant flags, rebuilt per entity whenever the entity or its restrictions change.
- `PER-R08` Rebuilding joint permissions walks parent entities, loads all roles, combines role permissions with item restrictions and deletes stale rows for the entity.
- `PER-R09` Every entity listing, count and search result is filtered through joint permissions joined to the acting user's roles.
- `PER-R10` The guest user gains access through the public role only when the app-public setting enables public access.
- `PER-R11` Creating a role copies the entity-item restrictions of an existing role when cloning is requested.
- `PER-R12` Deleting an entity cascades to its item restrictions and its joint-permission rows, and changing the public role or entity rebuilds the affected rows.

**Stories:**
- `PER-UC01` [P1] Editor sees only what roles and restrictions allow (PER-R01, PER-R02, PER-R07, PER-R09)
  - Given an editor with book-view-all, when they list books, then every non-draft book appears
  - Given an editor with only book-view-own, when they list books, then just books they own appear
  - Given a book with a deny restriction for their role, when they list books, then it is hidden
- `PER-UC02` [P1] Item restrictions cascade through the parent chain (PER-R04, PER-R05)
  - Given a page under a book restricted to role X, when a member of role X opens it, then access is granted
  - Given the same page, when a member of another role opens it, then access is denied
  - Given a page whose own item sets allow-all, when the book denies role Y but the page grants role Y, then role Y can access the page
- `PER-UC03` [P1] Admin is never blocked (PER-R03)
  - Given any restriction combination, when the admin checks a permission, then it always returns allowed
- `PER-UC04` [P2] Guest browses a public wiki (PER-R10)
  - Given public access enabled, when a guest requests a published book, then it loads like any authorized user
  - Given public access disabled, when a guest requests a book, then they are asked to authenticate
- `PER-UC05` [P2] Admin clones a role to seed restrictions (PER-R11, PER-R12)
  - Given an existing role used in item restrictions, when the admin clones it, then a new role is created and the item restrictions referencing the source role are copied
  - Given an entity is deleted, when cleanup runs, then its restrictions and joint-permission rows disappear

## lifecycle (LIF) - Soft deletion of shelves, books, chapters and pages into the recycle bin with a single Deletion record per top-level delete, restore constraints and time-based auto purging.
- **Deletion**: id, deleted_by, deletable_type, deletable_id, created_at
- **ContentEntity**: id, deleted_at
- States ContentEntity: active -> trashed -> purged | trashed -> active
- `LIF-R01` Deleting a shelf, book, chapter or page soft-deletes it by stamping deleted_at and records one Deletion entry with the acting user.
- `LIF-R02` Deleting a book cascades soft deletion to all its chapters and pages, and deleting a chapter cascades to its pages, each without separate Deletion records.
- `LIF-R03` A trashed entity is excluded from normal listings, search and permission-scoped queries.
- `LIF-R04` Restoring a trashed entity clears deleted_at; restoring a book or chapter also restores all its trashed descendants.
- `LIF-R05` A restore is skipped for a trashed entity whose parent is still trashed; the parent must be restored first.
- `LIF-R06` Restoring removes the entity's Deletion record and rebuilds its joint-permission rows.
- `LIF-R07` Permanently deleting a trashed entity removes its revisions, drafts, joint permissions, comments and Deletion record; for a book or chapter it destroys descendants first.
- `LIF-R08` After each delete, deletions older than the configured recycle-bin lifetime, default 30 days, are permanently destroyed; a lifetime below zero disables auto purge.
- `LIF-R09` Deleting an entity sets deleted_by so the recycle bin can show who discarded it.
- `LIF-R10` A page configured as the custom homepage cannot be deleted while that setting still references it.
- `LIF-R11` The recycle bin is reachable only by users holding both settings-manage and restrictions-manage-all permissions.
- `LIF-R12` Permanent deletion of a page nullifies uploaded_to on its images and clears default_template_id references pointing at it.

**Stories:**
- `LIF-UC01` [P1] Editor sends a book to the recycle bin (LIF-R01, LIF-R02, LIF-R03, LIF-R09)
  - Given a book with chapters and pages, when the editor deletes it, then the book and all descendants are soft-deleted and one Deletion is recorded
  - Given a trashed book, when the editor lists books or searches, then it does not appear
  - Given a trashed book, when the recycle bin opens, then the entry shows who deleted it
- `LIF-UC02` [P1] Admin restores a trashed chapter with its pages (LIF-R04, LIF-R05, LIF-R06)
  - Given a trashed chapter under an active book, when restored, then the chapter and its trashed pages are active again
  - Given a trashed page under a still-trashed chapter, when a restore is attempted on the page alone, then it is skipped until the chapter is restored
  - Given a restored entity, when it becomes active, then its Deletion record is removed and its permissions are rebuilt
- `LIF-UC03` [P2] Recycle bin purges old deletions automatically (LIF-R07, LIF-R08, LIF-R12)
  - Given a deletion older than 30 days, when any new delete runs, then the old entity is permanently destroyed with its revisions and permissions
  - Given a lifetime set below zero, when new deletes run, then old deletions are kept
  - Given a page used as a template is destroyed, when cleanup runs, then default template references to it are cleared
- `LIF-UC04` [P2] Homepage page is protected from deletion (LIF-R10)
  - Given a page set as the custom homepage, when deletion is attempted, then it is rejected while the setting refers to it
  - Given the setting is changed, when deletion is attempted again, then it proceeds
- `LIF-UC05` [P3] Recycle bin access is restricted to managers (LIF-R11)
  - Given a user lacking settings-manage or restrictions-manage-all, when they open the recycle bin, then access is denied
  - Given a user holding both permissions, when they open the recycle bin, then trashed items are listed

## search (SEA) - Full-text search over entities backed by a scored search-term index that is rebuilt on every save and always filtered through the user's joint permissions.
- **SearchTerm**: entity_type, entity_id, term, score
- **SearchOptions**: search, exacts, types, tags, filters
- `SEA-R01` Every entity save deletes the entity's existing search terms and re-indexes it into per-term scored rows.
- `SEA-R02` Name terms score each occurrence times forty multiplied by the entity type factor, which is 1.2 for books, chapters and shelves and 1.0 for pages.
- `SEA-R03` Html heading terms are weighted by tag from h1 times ten down to h6 times one and a half; other text counts once.
- `SEA-R04` Tag names score times three and tag values score times five.
- `SEA-R05` A search query parses into plain terms, exact quoted phrases, entity type selectors, tag filters and option filters.
- `SEA-R06` Exact phrases and tag filters match entity terms exactly, while plain terms match the index including extended-token variants built across soft delimiters.
- `SEA-R07` Results are scored by summing matched term scores and ordered by total score.
- `SEA-R08` Only entity types the user holds the view-all or view-own permission for are searchable, and own-variant results are limited to entities the user owns.
- `SEA-R09` Draft pages never appear in other users' search results.
- `SEA-R10` Exact match and filter options are capped per request, higher for authenticated users than for guests, and excess options are discarded.
- `SEA-R11` A full re-index command walks every entity type and rebuilds the whole term index.
- `SEA-R12` Deleting an entity removes its search terms so trashed content disappears from results.

**Stories:**
- `SEA-UC01` [P1] Editor finds a page by title words (SEA-R01, SEA-R02, SEA-R06, SEA-R07)
  - Given a page titled "Deployment Guide", when the editor searches deployment, then the page appears ranked by its name score
  - Given a title term and a body term match on two pages, when results sort, then the title match ranks higher
- `SEA-UC02` [P1] Editor narrows results with exact and type filters (SEA-R05, SEA-R10)
  - Given the query '"exact phrase" {type:page}', when the editor searches, then only pages containing the exact phrase return
  - Given more filter options than the per-user cap, when the query is parsed, then extra options are discarded
- `SEA-UC03` [P1] Search never leaks restricted content (SEA-R08, SEA-R09)
  - Given a book denied to the editor's role, when they search its title, then no result is returned
  - Given another user's draft page, when the editor searches its text, then it does not appear
  - Given an editor with only page-view-own, when they search, then just pages they own match
- `SEA-UC04` [P2] Tag values boost findability (SEA-R04)
  - Given a page tagged name=env value=prod, when the editor searches prod, then the tag value term contributes five times its count
- `SEA-UC05` [P3] Admin rebuilds the index after bulk changes (SEA-R11, SEA-R12)
  - Given stale or missing index rows, when the re-index command runs, then every entity's terms are rebuilt
  - Given a deleted page, when the index is queried, then no terms remain for it

## uploads (UPL) - Image uploads in gallery, drawio and cover types plus page attachments that are either stored files or external links.
- **Image**: id, name, url, path, type, uploaded_to, created_by, updated_by
- **Attachment**: id, name, path, external, order, uploaded_to, created_by, updated_by
- `UPL-R01` Image uploads accept only jpeg, png, apng, gif, webp and avif, with an optional BMP allowance, and are stored under a path keyed by image type and upload month.
- `UPL-R02` Image types are gallery, drawio, book cover, shelf cover and user/avatar types; each type stores under its own path prefix.
- `UPL-R03` A gallery or drawio image uploaded within a page records the page id in uploaded_to so page deletion can locate its images.
- `UPL-R04` Uploads are bounded by the configured upload size limit, 50 MB by default, applied per request and per file.
- `UPL-R05` Updating a user or drawio image replaces the stored file while keeping the same image record.
- `UPL-R06` An attachment is either a stored file or an external link, never both; external attachments validate a safe http or https URL.
- `UPL-R07` Attachments belong to a page via uploaded_to and new attachments take the highest existing order plus one.
- `UPL-R08` Creating an attachment requires the attachment-create-all permission plus update permission on the target page.
- `UPL-R09` Attachment names are unique per page; a duplicate name is rejected with a validation error.
- `UPL-R10` Files are stored under an uploads/files path grouped by upload year and month, and deleting an attachment removes its stored file.
- `UPL-R11` Gallery images render as thumbnails and video-extension attachments embed as video elements when displayed.
- `UPL-R12` Deleting an image removes the stored file and its thumbnails, and page destroy flows clear uploaded_to on related images rather than deleting them.

**Stories:**
- `UPL-UC01` [P1] Editor adds images to a page (UPL-R01, UPL-R02, UPL-R03, UPL-R04)
  - Given a jpeg under the size limit, when the editor uploads it to a page gallery, then it stores under the gallery path for that month and records the page id
  - Given an executable file, when the upload is attempted, then it is rejected by mime validation
  - Given a file over 50 MB, when the upload is attempted, then it is rejected by the size limit
- `UPL-UC02` [P1] Editor attaches files and links to a page (UPL-R06, UPL-R07, UPL-R08, UPL-R09)
  - Given a page the editor may update, when they attach a file, then it is stored, ordered after existing attachments and bound to the page
  - Given an external link attachment with a javascript URL, when it is created, then it is rejected by safe-url validation
  - Given an existing attachment name on the page, when a new attachment reuses it, then it is rejected
  - Given a user lacking attachment-create-all, when they attach to the page, then it is denied
- `UPL-UC03` [P2] Editor updates a drawio diagram image (UPL-R05)
  - Given an existing drawio image, when the editor saves a new export, then the file content is replaced under the same image record
- `UPL-UC04` [P2] Attachments render by type (UPL-R11)
  - Given an attachment with a video extension, when the page displays it, then it embeds as a video element
  - Given an image attachment, when the page displays it, then a thumbnail is served
- `UPL-UC05` [P3] Cleanup keeps uploaded files consistent (UPL-R10, UPL-R12)
  - Given an attachment is deleted, when cleanup runs, then its stored file is removed
  - Given a page is permanently destroyed, when its images are processed, then uploaded_to is cleared instead of deleting the files

## Non-functional
- `NF01` Every entity save keeps the search index and the joint-permission cache consistent by re-indexing the item and rebuilding its permission rows.
- `NF02` All content listing and search queries are filtered through joint permissions so invisible items are excluded at the database level, not post-fetch.
- `NF03` Destructive multi-step operations such as publishing, moving and permanent deletion run inside database transactions.
- `NF04` Uploaded files and images are bounded by a configurable upload size limit, 50 MB by default.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream BookStackApp/BookStack at commit 6c0f7ed71f950612bd84869f6bfbcc256613bb44 on the development branch.
- `A02` The wiki is a single installation; there is no tenant concept, so ownership and roles are the only isolation.
- `A03` Permission semantics are described from the joint-permission evaluator, which is the authoritative read path.

## Constraints
- **team**: upstream community (BookStackApp maintainers)
- **deadline**: na: continuous open-source development, no fixed delivery deadline
- **budget_monthly**: na: MIT open-source project; hosting costs borne by self-hosters
- **infra_allowed**: ['mysql/mariadb', 'postgresql', 'sqlite', 'sql server', 'local filesystem storage', 'single-node php-fpm/apache deployment']
- **infra_forbidden**: ['mongodb', 'kafka', 'rabbitmq', 'elasticsearch']

## Technical plan
- **language**: PHP on Laravel
- **frontend**: server-rendered Blade plus Vue/TypeScript components for the WYSIWYG editor
- **persistence**: relational database via Laravel (MySQL/MariaDB default; PostgreSQL, SQL Server, SQLite supported)
- **storage**: local filesystem disk for images and attachments, S3-compatible optional
- **cache_queue**: file cache and sync queue by default; redis/memcached optional
- `D01` Effective permissions are denormalized into joint_permissions rows rebuilt on each entity save
  - because: reads become a flat lookup filtered at the database level instead of walking role and restriction graphs per request (PER-R07, PER-R09, NF02)
  - rejected: evaluating role permissions and item restrictions on every request
  - accepted_loss: every write pays a permission-cache rebuild
  - revisit_when: write volume makes rebuild cost dominate
- `D02` Content hierarchy is shelves -> books -> chapters -> pages with slugs unique per parent scope and a slug-history table
  - because: nested URLs stay readable while renames keep old links resolving (STR-R03, STR-R04, STR-R05)
  - rejected: globally unique flat slugs or id-only URLs
  - accepted_loss: slug collisions need suffix handling within each parent
  - revisit_when: URL structure requirements change
- `D03` Deletion is a soft-delete into a recycle bin with a configurable purge lifetime (default 30 days)
  - because: users can restore accidental deletes while storage is still bounded (LIF-R01, LIF-R08)
  - rejected: immediate hard delete or permanent trash
  - accepted_loss: trashed content still occupies storage until purged
  - revisit_when: compliance requires immediate erasure
- `D04` Search is a per-term scored index table rebuilt on each entity save, not a full-text engine
  - because: scoring weights (name, headings, tags) and permission filtering stay in SQL with no external service (SEA-R01..SEA-R08)
  - rejected: external search engine dependency
  - accepted_loss: large wikis pay re-index cost per save
  - revisit_when: catalog size outgrows the term table

## Data model
- **Bookshelf**: id: int, name: string, slug: string, image_id: ref, owned_by: ref, created_by: ref, updated_by: ref, deleted_at: timestamp
  - image_id -> Image (many-to-one)
  - owned_by -> User (many-to-one)
- **Book**: id: int, name: string, slug: string, image_id: ref, default_template_id: ref, sort_rule_id: ref, owned_by: ref, deleted_at: timestamp
  - image_id -> Image (many-to-one)
  - default_template_id -> Page (many-to-one)
  - owned_by -> User (many-to-one)
  - book_id -> Chapter (one-to-many)
  - book_id -> Page (one-to-many)
- **Chapter**: id: int, book_id: ref, name: string, slug: string, priority: int, default_template_id: ref, owned_by: ref, deleted_at: timestamp
  - book_id -> Book (many-to-one)
  - default_template_id -> Page (many-to-one)
  - owned_by -> User (many-to-one)
  - book_id -> Page (one-to-many)
- **Page**: id: int, book_id: ref, chapter_id: ref, name: string, slug: string, priority: int, draft: bool, editor: string, template: bool, revision_count: int, owned_by: ref, deleted_at: timestamp
  - book_id -> Book (many-to-one)
  - chapter_id -> Chapter (many-to-one)
  - owned_by -> User (many-to-one)
  - page_id -> PageContent (one-to-many)
  - page_id -> PageRevision (one-to-many)
  - page_id -> PageUpdateDraft (one-to-many)
- **SlugHistory**: sluggable_type: string, sluggable_id: ref, slug: string, parent_slug: string, created_at: timestamp
- **PageContent**: page_id: ref, name: string, html: text, markdown: text, text: text, editor: string
  - page_id -> Page (many-to-one)
- **PageRevision**: page_id: ref, revision_number: int, name: string, html: text, markdown: text, slug: string, book_slug: string, changelog: string, type: enum, created_by: ref, created_at: timestamp
  - page_id -> Page (many-to-one)
  - created_by -> User (many-to-one)
- **PageUpdateDraft**: page_id: ref, user_id: ref, name: string, html: text, markdown: text
  - page_id -> Page (many-to-one)
  - user_id -> User (many-to-one)
- **Role**: id: int, display_name: string, system_name: string, external_auth_id: string, mfa_enforced: bool
  - role_id -> EntityPermission (one-to-many)
  - role_id -> JointPermission (one-to-many)
- **RolePermission**: id: int, name: string
- **User**: id: int, email: string, system_name: string, external_auth_id: string, last_activity_at: timestamp
  - owner_id -> JointPermission (one-to-many)
  - deleted_by -> Deletion (one-to-many)
  - created_by -> PageRevision (one-to-many)
  - user_id -> PageUpdateDraft (one-to-many)
  - created_by -> Image (one-to-many)
  - created_by -> Attachment (one-to-many)
- **EntityPermission**: restrictable_type: string, restrictable_id: ref, role_id: ref, action: string
  - role_id -> Role (many-to-one)
- **JointPermission**: role_id: ref, entity_type: string, entity_id: ref, action: string, status: int, owner_id: ref, has_permission: bool, has_permission_own: bool
  - role_id -> Role (many-to-one)
  - owner_id -> User (many-to-one)
- **Deletion**: id: int, deleted_by: ref, deletable_type: string, deletable_id: ref, created_at: timestamp
  - deleted_by -> User (many-to-one)
- **ContentEntity**: id: int, deleted_at: timestamp
- **SearchTerm**: entity_type: string, entity_id: ref, term: string, score: float
- **SearchOptions**: search: string, exacts: list, types: list, tags: list, filters: map
- **Image**: id: int, name: string, url: string, path: string, type: enum, uploaded_to: ref, created_by: ref, updated_by: ref
  - created_by -> User (many-to-one)
  - updated_by -> User (many-to-one)
- **Attachment**: id: int, name: string, path: string, external: bool, order: int, uploaded_to: ref, created_by: ref, updated_by: ref
  - created_by -> User (many-to-one)
  - updated_by -> User (many-to-one)

## Contracts
- Contract `content_http_api` [http] structure -> bookstack api clients (STR-R01, STR-R03, STR-R06, STR-R07, STR-R08)
  - idempotency: Create/update endpoints are conventional REST; slugs and priorities are server-assigned (STR-R03, STR-R06)
- Contract `page_editor_saves` [http] revisions -> bookstack web ui (REV-R01, REV-R05, REV-R07, REV-R09, REV-R10)
  - idempotency: Publishing runs in a transaction storing a numbered revision; auto-saved update drafts only change when content differs (REV-R05, REV-R09, REV-R10)
- Contract `search_queries` [http] search -> bookstack web ui -> bookstack api clients (SEA-R05, SEA-R07, SEA-R08, SEA-R09)
  - idempotency: na: read-only queries; results permission-filtered at the database level (PER-R09)
- Contract `upload_handling` [http] uploads -> bookstack web ui (UPL-R04, UPL-R05, UPL-R06, UPL-R09, UPL-R10)
  - idempotency: Attachment names are unique per page; replacing a user/drawio image keeps the same record (UPL-R05, UPL-R09)
- Contract `recycle_bin_purge` [job] lifecycle -> bookstack scheduler (LIF-R05, LIF-R07, LIF-R08, LIF-R11)
  - idempotency: Purge only removes deletions older than the configured lifetime; restore skips entities whose parent is still trashed (LIF-R05, LIF-R08)
  - on_failure: na: scheduled purge is idempotent; failed purges retry on the next run
- Contract `permission_rebuild` [job] permissions -> bookstack scheduler (PER-R07, PER-R08, PER-R09, PER-R12)
  - idempotency: Joint-permission rebuild is deterministic per entity save; reruns reproduce the same rows (PER-R07, PER-R08)
  - on_failure: na: rebuild runs synchronously on save; failures surface as save errors

---
Gate status: OK
