# Spec (generated; do not edit)

**Git-backed headless CMS that turns schema-defined collections into a GraphQL API and an editing UI where every save commits content files to the repository.**  (size M)

**Users:** editor: Content author who creates, edits and publishes documents through the CMS admin UI; site_developer: Developer who authors the Tina schema, collections, fields and backend wiring; auth_admin: Signed-in user listed in the auth collection admins who may edit the user store; git_host: External git provider (for example GitHub) that receives forwarded file commits; cms_backend: The CMS server resolving GraphQL requests and enforcing auth-collection rules

**Scope:** collection and field schema definition, validation and matching; document create, read, update, rename and delete lifecycle over git-backed files; reference fields and automatic reference rewriting on rename and delete; media path resolution between git-relative storage and cloud asset URLs; auth collection user store, password hashing and admin-only writes; git commit persistence via filesystem or isomorphic-git bridges plus provider forwarding

**Out of scope:** TinaCloud hosted service internals, billing and identity provider details; framework-specific integrations (Next.js, Astro, SvelteKit, Hugo) and the admin SPA rendering; contextual editing overlay mechanics and preview iframe behavior; search indexing pipeline internals and telemetry; media store third-party providers (Cloudinary, S3, Uploadcare) implementation details

## collections (COL) - Schema definition of content collections and fields that drive document storage, forms and GraphQL types.
- **Collection**: name, label, path, format, match_include, match_exclude, fields, templates, is_detached, is_auth_collection, ui
- **Field**: name, type, required, list, fields, templates, ui_component
- **Template**: name, label, fields, default_item
- `COL-R01` A collection name must match alphanumerics and underscores only, and its path has leading and trailing slashes stripped.
- `COL-R02` A collection declares either a fields list or a templates list; supplying fields as a string is rejected because global templates are unsupported.
- `COL-R03` Every field requires a name matching alphanumerics and underscores and a type from a fixed set including string, number, boolean, datetime, image, reference, object, rich-text, password and displayOnly.
- `COL-R04` Two collections without a match glob cannot share the same path and format, and identical path plus match plus format combinations are also rejected.
- `COL-R05` When several collections share a path and format, each must declare a distinct match include/exclude glob so files resolve unambiguously.
- `COL-R06` A field using the checkbox-group UI component must set list to true, enforced recursively inside object and rich-text fields.
- `COL-R07` A collection may be flagged isDetached to store content outside the git-backed content tree, or isAuthCollection to mark the user store.
- `COL-R08` A collection may restrict membership with match include/exclude globs and declare a content format such as md, mdx or json plus frontmatter format and delimiters.
- `COL-R09` Files inside a collection path that do not satisfy the collection match globs are rejected on write.
- `COL-R10` displayOnly fields are accepted in the schema but are never persisted when documents are written.
- `COL-R11` A collection may declare indexes that precompute sortable and filterable fields so queries avoid scanning every document.

**Stories:**
- `COL-UC01` [P1] Site developer defines collections and fields that shape the CMS and generated GraphQL schema (COL-R01, COL-R03, COL-R04, COL-R05)
  - Given two collections with the same path and no match, when the schema is validated, then an error is raised
  - Given a collection with a field of an unknown type, when the schema is validated, then validation fails
- `COL-UC02` [P2] Site developer distinguishes content variants of the same folder with templates or match globs (COL-R02, COL-R05, COL-R08)
  - Given a page collection with marketing and content templates, when a document is saved, then its template determines the field set
  - Given two collections sharing a path with different match globs, when a file is written, then only the matching collection accepts it

## documents (DOC) - Lifecycle of content documents addressed by collection and relative path, serialized to markdown, MDX or JSON files.
- **Document**: collection, relative_path, data, raw_data, template, format
- **FolderPlaceholder**: collection, relative_path, format
- States Document: absent -> stored -> absent
- `DOC-R01` Documents are addressed by collection name and relativePath, which must be non-empty, trimmed, and contain only letters, digits, hyphens, underscores, dots and slashes.
- `DOC-R02` The relativePath file extension must equal the collection format, defaulting to md.
- `DOC-R03` Creating a document that already exists fails with an already-exists error, and updating or deleting a missing document fails.
- `DOC-R04` Renaming writes the document to the new path and deletes the old one, is rejected when the target exists, and is a no-op when source and target are identical.
- `DOC-R05` Document updates merge only fields declared by the collection or active template; undeclared top-level fields are preserved as legacy values except reserved keys.
- `DOC-R06` Reserved document keys (_body, _collection, _template, _keepTemplateKey, _relativePath, _id) are never treated as legacy values.
- `DOC-R07` displayOnly fields are skipped on write and empty field arrays persist as empty arrays.
- `DOC-R08` On save the document is serialized to the collection format and stored through the persistence bridge before indexes are updated.
- `DOC-R09` Creating a folder writes a .gitkeep placeholder file with the collection format extension, and placeholders are excluded from search and reference indexes.
- `DOC-R10` A mutation payload naming a field absent from the collection or template is rejected.
- `DOC-R11` Collections with templates store the chosen template name in the document _template key, and an unknown template name is rejected.
- `DOC-R12` Datetime field values must parse as valid dates or the mutation fails.
- `DOC-R13` Collection queries paginate with first, last, after and before parameters and default to 50 items per page.
- `DOC-R14` Queries filter documents through a filter chain that resolves field conditions, including reference fields, into path-based predicates.

**Stories:**
- `DOC-UC01` [P1] Editor creates a new document in a collection and it is committed to the content repository (DOC-R01, DOC-R02, DOC-R03, DOC-R08)
  - Given a new relativePath in a posts collection, when the editor creates the document, then the file is written and becomes readable
  - Given an existing relativePath, when create is called again, then the request fails with already-exists
- `DOC-UC02` [P1] Editor edits an existing document and undeclared frontmatter fields survive the save (DOC-R05, DOC-R06, DOC-R07, DOC-R10)
  - Given a document with an extra frontmatter key not in the schema, when it is updated, then the extra key is preserved
  - Given a payload with an unknown field name, when the mutation runs, then it is rejected
- `DOC-UC03` [P1] Editor renames a document without overwriting an existing file (DOC-R04)
  - Given a document and a free target path, when renamed, then content moves and the old path is deleted
  - Given a target path that already exists, when renamed, then the request fails
- `DOC-UC04` [P2] Editor organizes content into folders using placeholder documents (DOC-R09)
  - Given a new folder name, when the editor creates it, then a .gitkeep placeholder is stored and indexed collections ignore it

## references (REF) - Reference fields linking documents across collections and the automatic rewrite of inbound references on rename and delete.
- **ReferenceIndex**: referencing_path, target_path, collection
- **ReferenceField**: name, collection, type
- `REF-R01` A reference field stores the target document path and queries resolve it to the referenced document data.
- `REF-R02` Renaming a document rewrites every stored reference value equal to the old path to the new path in all referencing documents.
- `REF-R03` Deleting a document rewrites inbound references to null, and the reference scan is skipped entirely when a cheap existence check finds no inbound references.
- `REF-R04` Reference rewrites that would modify documents inside the auth collection require the acting user to be an auth admin.
- `REF-R05` Filters on reference fields resolve to document path equality or membership lists, and filters matching nothing collapse to an impossible sentinel value.
- `REF-R06` Reference rewriting traverses references nested inside object fields, template unions and lists.
- `REF-R07` Reference index entries are rebuilt on every document write so renames and deletes see the current link graph.

**Stories:**
- `REF-UC01` [P1] Editor links a document to another collection through a reference field (REF-R01, REF-R07)
  - Given a post with an author reference field, when saved with a path, then queries return the referenced author document
- `REF-UC02` [P1] Editor renames a document and inbound references follow automatically (REF-R02, REF-R06)
  - Given posts referencing authors/jane.md, when the author is renamed to authors/jane-doe.md, then each referencing document stores the new path
- `REF-UC03` [P2] Editor deletes a referenced document and links degrade to null (REF-R03, REF-R04)
  - Given documents referencing the deleted path, when deletion completes, then their reference values become null
  - Given no inbound references, when the document is deleted, then no reference rewrite pass runs

## media (MED) - Media asset handling for image fields, translating between repository-relative paths and cloud asset URLs.
- **MediaConfig**: public_folder, media_root, static, accept, custom_store
- **MediaValue**: path, url, is_array
- `MED-R01` Image field values are stored as paths relative to the configured media root and are rewritten to cloud asset URLs on read and back to relative paths on write.
- `MED-R02` Absolute URLs in image fields, including protocol-relative URLs, are never rewritten with the cloud media prefix.
- `MED-R03` Omitting a non-required scalar image field value clears it because documents are rewritten in full on save.
- `MED-R04` The built-in git media store requires a public folder and a media root, and the static flag marks media as read-only for editors.
- `MED-R05` A custom media store can be supplied instead of the built-in one, and accept patterns constrain selectable file types.
- `MED-R06` Image field values may be a single path or an array of paths, and arrays are translated element-wise.
- `MED-R07` Media root path segments are normalized by cleaning duplicate slashes before URLs are composed.

**Stories:**
- `MED-UC01` [P1] Editor uploads an image and the document stores a repository-relative media path (MED-R01, MED-R04, MED-R06)
  - Given an image uploaded under the media root, when the document is saved, then the stored value is a relative path
  - Given a document read back, when the CMS resolves image fields, then values point at the configured asset host
- `MED-UC02` [P2] Editor references an externally hosted image without path rewriting (MED-R02)
  - Given an absolute https image URL, when the document is read or written, then the URL is preserved unchanged
- `MED-UC03` [P2] Site configures media as read-only for editors (MED-R04, MED-R05)
  - Given media.tina.static set, when an editor opens the media library, then upload and removal are disabled

## auth (AUT) - Auth collection user store with salted password hashing and admin-gated writes to the user directory.
- **AuthCollection**: path, user_field, index_document
- **UserRecord**: uid, password_hash, password_change_required, roles
- `AUT-R01` A schema may declare at most one auth collection, which keeps all users inside a single index.json document reached through one user field.
- `AUT-R02` The authenticate mutation only verifies passwords when the caller explicitly signals a sign-in attempt; unflagged calls return null.
- `AUT-R03` Sign-in compares the submitted password against the stored salted hash, and a missing stored hash still runs one dummy hash check to equalize timing.
- `AUT-R04` Password field values are never returned to clients; only the passwordChangeRequired flag is exposed.
- `AUT-R05` Saving a password field hashes the new plaintext, and an empty submitted value keeps the previously stored hash.
- `AUT-R06` Creating or renaming a user without supplying a password is rejected because the new uid could never authenticate.
- `AUT-R07` Writes touching the auth collection are refused for signed-in non-admin users; anonymous writes are allowed only when allowUnauthenticatedWrites is enabled and no user context is present.
- `AUT-R08` The auth user store document may be updated only by a signed-in user whose id is listed as an admin and exists in the store.
- `AUT-R09` Writes to the auth collection are serialized through a per-database promise chain so concurrent saves cannot lose updates.
- `AUT-R10` Changing a password requires a signed-in user that exists in the store and a non-empty new password, and clears the passwordChangeRequired flag.

**Stories:**
- `AUT-UC01` [P1] Editor signs in with uid and password against the auth collection (AUT-R02, AUT-R03, AUT-R04)
  - Given a stored user with a password hash, when the correct password is submitted through the sign-in path, then the user record without the hash is returned
  - Given a call without the sign-in flag, when authenticate runs, then it returns null
- `AUT-UC02` [P1] Auth admin edits the user store while regular editors are blocked (AUT-R07, AUT-R08, AUT-R09)
  - Given a signed-in admin listed in the admins config, when the user store is updated, then the write is allowed
  - Given a signed-in non-admin, when any auth collection document is written, then the request fails with not authorized
- `AUT-UC03` [P2] Signed-in user changes their own password (AUT-R05, AUT-R10)
  - Given a signed-in existing user, when a new password is submitted, then the stored hash is replaced and passwordChangeRequired clears

## git-persistence (GIT) - How document writes become git commits on a configured ref through filesystem or isomorphic-git bridges, then forward to a remote provider.
- **GitCommit**: sha, tree, message, author, committer, ref
- **BridgeConfig**: git_root, ref, commit_message, author, committer
- `GIT-R01` Every document write through the isomorphic bridge produces exactly one new commit on the configured ref, resolving HEAD when no explicit ref is set.
- `GIT-R02` A write whose blob hash equals the existing blob is a no-op that skips the commit but still fires the post-write hook.
- `GIT-R03` Writes update the git tree hierarchy and index so subsequent reads observe the committed content.
- `GIT-R04` Deleting a file also removes ancestor directories that become empty after the deletion.
- `GIT-R05` Commit author and committer come from bridge configuration, the committer falls back to the author, and the commit message is configurable.
- `GIT-R06` All bridge file paths are validated to stay inside the git root and reject null bytes before any git operation.
- `GIT-R07` After the local commit, the post-write hook forwards the same file change to a git provider that commits it to the remote branch through the provider API.
- `GIT-R08` The filesystem bridge writes files directly under its root path with equivalent traversal guards for local development.
- `GIT-R09` Reads resolve file content at the configured ref rather than the working tree.
- `GIT-R10` Detached collections bypass both the bridge and the provider hook so their data never reaches git.
- `GIT-R11` The provider delete path throws when the remote file cannot be found, unlike writes which create or update.

**Stories:**
- `GIT-UC01` [P1] Editor saves a document and the change lands as a git commit on the content branch (GIT-R01, GIT-R03, GIT-R05)
  - Given a saved document, when the bridge commits, then a new commit exists on the configured ref containing the file
  - Given an identical rewrite, when the same content is saved again, then no new commit is created
- `GIT-UC02` [P1] Saved content is pushed to the remote git host through the provider hook (GIT-R07, GIT-R11)
  - Given a GitHub provider configured, when a document is written, then the remote branch receives a commit for that file
  - Given a provider delete for a missing remote file, when it runs, then an error is raised
- `GIT-UC03` [P2] Site developer stores a collection outside version control (GIT-R10)
  - Given a detached collection, when a document is saved, then no git commit or provider call occurs

## Non-functional
- `NF01` Content reads resolve against the configured git ref so saved content is visible without a separate publish step.
- `NF02` Path inputs are validated against traversal and null bytes before any filesystem or git operation.
- `NF03` Auth-collection writes are serialized per database instance so concurrent saves cannot overwrite each other.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f926898 on main; coverage is partial and limited to the stated focus.
- `A02` Editor-facing UI details (contextual editing, preview) are abstracted; only persisted and API-visible behavior is specified.

## Constraints
- **team**: na: upstream open-source project (tinacms/tinacms) maintained by the TinaCMS team; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on main
- **budget_monthly**: na: no budget; self-hosted Node.js backend with git storage chosen by the site owner
- **infra_allowed**: ['node.js backend', 'git repository as content store', 'isomorphic-git bridge', 'github/gitlab git providers', 'vercel/next.js hosting', 'cloudinary/s3/uploadcare media stores']
- **infra_forbidden**: []

## Technical plan
- **language**: TypeScript pnpm/turbo monorepo; CMS backend in packages/tinacms and @tinacms/* packages
- **api**: GraphQL 15 schema generated from the collection schema; documents addressed by collection plus relativePath (COL-R03, DOC-R01)
- **admin_ui**: React admin SPA inside packages/tinacms/src/admin plus framework integrations (next-tinacms, astro, sveltekit)
- **persistence**: git repository as the content store via isomorphic-git in-process bridge or filesystem bridge; one commit per document write (GIT-R01)
- **provider_forwarding**: post-write hook forwards each file change to git provider APIs such as GitHub, GitLab or Netlify (GIT-R07)
- **auth**: auth collection users stored in a single index.json document with salted password hashes; optional Clerk/Auth.js providers (AUT-R01, AUT-R08)
- **media**: git media store or pluggable custom store translating repo-relative paths to cloud asset URLs (MED-R01, MED-R04)
- `D01` Content lives in git: every document write becomes exactly one commit on the configured ref
  - because: git gives versioning, review and rollback for free and identical blob hashes short-circuit no-ops (GIT-R01, GIT-R02, NF01)
  - rejected: a separate database as the source of truth with git as export
  - accepted_loss: every save is a commit; high-frequency editing produces many small commits
  - revisit_when: commit volume makes git history unusable
- `D02` Reads resolve against the configured git ref, not the working tree, through the isomorphic-git bridge
  - because: the CMS backend may run serverless where there is no working tree, and ref-pinned reads are deterministic (GIT-R09, constraints.infra_allowed)
  - rejected: reading loose files from disk in production
  - accepted_loss: uncommitted local edits are invisible to the CMS
  - revisit_when: a deployment needs live working-tree reads
- `D03` Collections and fields are declared in a schema that generates both the GraphQL types and the admin forms
  - because: one schema source keeps API, validation and UI consistent (COL-R02, COL-R03, COL-R09)
  - rejected: hand-maintained API types and forms per collection
  - accepted_loss: schema expressiveness bounds what the UI can render
  - revisit_when: collections need UI behavior the schema cannot express
- `D04` Reference fields are stored as document paths and rewritten automatically on rename and delete via a rebuilt index
  - because: path-based links are portable across git and file moves, and the index is derived state so it cannot drift (REF-R01, REF-R02, REF-R03, REF-R07)
  - rejected: storing opaque document IDs that break on file moves
  - accepted_loss: reference rewrites scan and rewrite every referencing document on rename/delete
  - revisit_when: large wikis make rewrite scans too slow

## Data model
- **Collection**: name, label, path, format, match_include, match_exclude, fields, templates, is_detached, is_auth_collection, ui
  - fields -> Field (one-to-many)
  - templates -> Template (one-to-many)
  - path -> Document (one-to-many)
  - path -> FolderPlaceholder (one-to-many)
- **Field**: name, type, required, list, fields, templates, ui_component
  - fields -> Collection (many-to-one)
  - name -> ReferenceField (one-to-many)
- **Template**: name, label, fields, default_item
  - templates -> Collection (many-to-one)
  - template -> Document (one-to-many)
- **Document**: collection, relative_path, data, raw_data, template, format
  - collection -> Collection (many-to-one)
  - relative_path -> GitCommit (one-to-many)
  - relative_path -> ReferenceIndex (one-to-many)
  - data -> MediaValue (one-to-many)
- **FolderPlaceholder**: collection, relative_path, format
  - collection -> Collection (many-to-one)
- **GitCommit**: sha, tree, message, author, committer, ref
  - ref -> BridgeConfig (many-to-one)
  - tree -> Document (many-to-one)
- **BridgeConfig**: git_root, ref, commit_message, author, committer
  - ref -> GitCommit (one-to-many)
  - git_root -> Document (one-to-many)
- **MediaConfig**: public_folder, media_root, static, accept, custom_store
  - media_root -> MediaValue (one-to-many)
  - public_folder -> Collection (one-to-one)
- **MediaValue**: path, url, is_array
  - path -> MediaConfig (many-to-one)
  - url -> Document (many-to-one)
- **ReferenceIndex**: referencing_path, target_path, collection
  - target_path -> Document (many-to-one)
  - collection -> Collection (many-to-one)
- **ReferenceField**: name, collection, type
  - name -> Field (many-to-one)
  - collection -> Collection (many-to-one)
  - collection -> ReferenceIndex (one-to-many)
- **AuthCollection**: path, user_field, index_document
  - path -> Collection (one-to-one)
  - user_field -> UserRecord (one-to-many)
- **UserRecord**: uid, password_hash, password_change_required, roles
  - uid -> AuthCollection (many-to-one)
  - index_document -> Document (one-to-one)

## Contracts
- Contract `graphql_documents` [http] documents -> cms_admin_ui (DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R05, DOC-R08, COL-R09)
  - idempotency: document mutations are addressed by collection plus relativePath and identical blob hashes short-circuit into no-op commits (DOC-R03, GIT-R02)
- Contract `git_commit_pipeline` [event] git-persistence -> git_hosts (GIT-R01, GIT-R02, GIT-R03, GIT-R04, GIT-R06, GIT-R07, GIT-R09)
  - idempotency: one write produces one commit keyed by blob hash; identical content skips the commit (GIT-R01, GIT-R02)
  - on_failure: post-write provider forwarding failures are retried by the bridge; the local commit remains authoritative (GIT-R07)
- Contract `reference_rewrite` [job] documents -> references (REF-R01, REF-R02, REF-R03, REF-R04, REF-R06, REF-R07)
  - idempotency: rewrites only touch documents whose stored value equals the old path; the index is rebuilt on every write (REF-R02, REF-R03, REF-R07)
  - on_failure: a failed rewrite leaves documents untouched and is retried on the next write that rebuilds the index (REF-R07)
- Contract `media_resolution` [http] media -> media_stores (MED-R01, MED-R02, MED-R04, MED-R05, MED-R06, MED-R07)
  - idempotency: path-to-URL translation is deterministic per media root; absolute URLs pass through unrewritten (MED-R01, MED-R02)
- Contract `auth_store` [http] auth -> cms_admin_ui (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R07, AUT-R08, AUT-R09, AUT-R10)
  - idempotency: sign-in compares salted hashes with a dummy check for missing hashes; writes are serialized per database instance (AUT-R03, AUT-R09)

---
Gate status: OK
