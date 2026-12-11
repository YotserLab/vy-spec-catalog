# Spec (generated; do not edit)

**Browser-based Git CMS where editors manage structured content collections whose every change is committed to the repository, optionally through per-entry pull requests.**  (size M)

**Users:** editor: Content author who creates, edits, reviews and publishes entries through the CMS UI; reviewer: Editor with repository write access who reviews and publishes workflow entries; site_maintainer: Repository owner or collaborator who configures collections and merges workflow pull requests; open_author: External contributor without repository write access who edits through a personal fork; cms_backend: Git provider implementation (GitHub, GitLab, proxies) executing commits and pull requests; local_backend: Local proxy server enabling the CMS to work with a local git repository

**Scope:** collection configuration: file and folder collections, fields, widgets, i18n, filters, limits and path templates; entry lifecycle: draft editing, validation, slug generation, serialization to frontmatter formats and commit on save; editorial workflow: per-entry branches, pull requests, review statuses, publish by merge and open authoring forks; git data operations: blob upload, tree update, commit, branch and pull request management per backend; media library: media folder templating, uploads committed with entries and image handling; authentication and per-collection access filtering driven by backend permissions

**Out of scope:** admin SPA rendering, widget UI internals and localization catalogs; third-party media libraries (Cloudinary, S3, Uploadcare) implementation details; search indexing, deploy notification channels and notes UI presentation; backend-specific OAuth app registration and provider dashboard configuration

## collections (COL) - Site configuration declaring collections of structured content with fields, widgets, i18n, filters, limits and path templates.
- **Collection**: name, label, type, label_singular, folder, files, fields, path, slug, extension, format, filter, limit, i18n, sortable_fields, create, delete, publish
- **Field**: name, label, widget, required, i18n, pattern, fields, field, types, hint, media_processing
- **CmsConfig**: backend, publish_mode, media_folder, media_library, collections, slug, commit_messages
- `COL-R01` A valid config requires a backend section, a non-empty collections list and either a media folder or a media library configuration.
- `COL-R02` A collection is either file_based with a files list or folder_based with a folder path and fields; name, label and folder or files are required.
- `COL-R03` Fields are uniquely named within a collection, require a name, and may nest object fields, list fields and named types.
- `COL-R04` Each field declares a widget that determines its editor and validation behavior, and required fields block persistence when empty.
- `COL-R05` A field may carry a regex pattern constraint and a custom validation producing presence, pattern, range or custom errors.
- `COL-R06` Collections support i18n in three structures, multiple folders, multiple files and single file, with per-field translate, duplicate or none behavior.
- `COL-R07` A folder collection may set a numeric limit on the number of entries it can hold.
- `COL-R08` A collection may declare a filter rule evaluated against entry data to hide non-matching entries from listings.
- `COL-R09` Collection and file path and slug properties accept string templates with date variables and entry fields, processed segment by segment.
- `COL-R10` A file collection entry may declare meta.path.index_file so the slug maps to a directory index file instead of a flat file.
- `COL-R11` publish_mode selects simple direct publishing or editorial_workflow, and workflow mode enables per-entry review branches.
- `COL-R12` Commit messages are generated from configurable templates per operation with variables for slug, path, collection and author.
- `COL-R13` The slug configuration controls sanitization, encoding and the replacement character used when generating entry slugs.

**Stories:**
- `COL-UC01` [P1] Site maintainer defines collections and fields that shape the CMS editor and stored content (COL-R01, COL-R02, COL-R03, COL-R04)
  - Given a config without backend or collections, when it loads, then validation fails
  - Given a folder collection with fields, when an editor opens it, then only declared fields are editable
- `COL-UC02` [P1] Site maintainer enables editorial workflow for review before publishing (COL-R11, COL-R12)
  - Given publish_mode editorial_workflow, when an editor saves, then the change goes to a review branch instead of the default branch
- `COL-UC03` [P2] Site maintainer configures localized content across locales (COL-R06)
  - Given a collection with i18n locales, when an entry is saved, then one file per locale or a single nested file is written according to the structure

## entries (ENT) - Entry editing lifecycle from draft through validation, slug resolution, serialization and commit, including i18n file fan-out.
- **Entry**: collection, slug, path, data, raw, author, updated_on, new_record, media_files
- **EntryDraft**: entry, fields_errors, fields_metadata, has_changed, notes
- **DataFile**: path, slug, raw, new_path
- States Entry: draft -> persisted -> persisted; draft -> discarded
- `ENT-R01` Saving is blocked while the draft holds any field validation errors, and presence errors additionally surface a missing-required-field notification.
- `ENT-R02` Creating an entry is rejected when the collection disables creation or when a folder collection already holds its configured entry limit, counting unpublished workflow entries.
- `ENT-R03` New entry slugs are generated from a configurable template using the identifier field, date and entry data, sanitized segment by segment.
- `ENT-R04` Generated slugs are capped in UTF-8 bytes so slug plus extension fits filesystem name limits and the workflow branch prefix fits git ref limits, truncating on code point boundaries.
- `ENT-R05` On slug collision the default behavior appends a numeric suffix inserted after each slug variable in the path template; collections may instead reject collisions, as index_file entries always do.
- `ENT-R06` Slug uniqueness is checked against published entries and, in workflow mode, also against entries pending in review branches.
- `ENT-R07` A custom path typed by the editor is used verbatim for the entry path and must itself be collision-free when the collection rejects slug collisions.
- `ENT-R08` Entries serialize through the collection format into frontmatter-based files, supporting yaml, json and toml formats, with field ordering and comments preserved.
- `ENT-R09` i18n collections fan out one data file per locale for multiple_files and multiple_folders structures, or a single file nesting locales for single_file.
- `ENT-R10` Only locale files that exist are deleted, because deleting a missing path would fail the commit; non-404 read errors count as existing.
- `ENT-R11` Draft media files selected during editing are uploaded as part of the same commit as the entry data files.
- `ENT-R12` preSave may reshape entry data before serialization and postSave runs after the commit; prePublish and postPublish only run when not in workflow mode.
- `ENT-R13` After a successful save the editor reloads entries for nested or reload-flagged collections and navigates to the entry when the slug changed.

**Stories:**
- `ENT-UC01` [P1] Editor drafts an entry, fixes validation errors and publishes it to the repository (ENT-R01, ENT-R03, ENT-R08, ENT-R12)
  - Given a draft with a missing required field, when the editor saves, then persistence is blocked with a notification
  - Given a valid draft, when saved, then one commit contains the serialized data file and any selected media
- `ENT-UC02` [P1] Editor creates an entry whose slug collides with an existing one (ENT-R04, ENT-R05, ENT-R06)
  - Given an existing post slug, when a new entry generates the same slug, then a suffixed slug is produced
  - Given a slug exceeding the byte budget, when generated, then it is truncated on a code point boundary
- `ENT-UC03` [P2] Editor deletes an entry in a localized collection (ENT-R09, ENT-R10)
  - Given an entry with three locale files where one locale was never created, when deleted, then only the existing files are removed

## editorial-workflow (EW) - Per-entry review workflow implemented as git branches and pull requests with draft, pending review and pending publish statuses.
- **WorkflowEntry**: collection, slug, content_key, branch, pull_request, status
- **PullRequest**: number, head, base, labels, state, head_sha
- **EntryNote**: id, author, author_id, body, resolved, timestamp
- States WorkflowEntry: draft -> pending_review -> pending_publish -> published; pending_review -> draft; any -> discarded
- `EW-R01` In workflow mode the first save commits the entry to the default branch head, then creates a cms-prefixed branch and an open pull request targeting the configured base branch.
- `EW-R02` Subsequent saves rebase the entry branch commits onto the latest default branch head, preserving author and committer data, then force-update the branch.
- `EW-R03` On re-save, binary files present in the branch diff but absent from the current media selection are deleted from the new tree.
- `EW-R04` Entry status is stored as pull request labels under a configurable prefix; changing status removes all CMS labels and adds the label for the new status.
- `EW-R05` Statuses are draft, pending_review and pending_publish; a PR without a CMS label defaults to pending_review when read.
- `EW-R06` Setting an open-authoring entry to pending_publish is rejected because external authors cannot mark entries ready to merge.
- `EW-R07` In open authoring, moving to draft closes the pull request and moving back to pending_review reopens it or creates one when none exists.
- `EW-R08` Publishing merges the pull request using the configured merge or squash method, deletes the workflow branch and closes the entry notes issue.
- `EW-R09` When the provider merge API fails, the backend force-merges by replaying the branch diff as a single commit directly on the default branch.
- `EW-R10` Deleting an unpublished workflow entry closes its pull request and deletes its branch; branch deletion is idempotent when the branch is already gone.
- `EW-R11` Creating a workflow branch fails when a conflicting shorter cms branch exists, and an existing leftover cms branch is backed up and force-reused.
- `EW-R12` Entry notes are stored as comments on the entry pull request or issue, polled periodically, and each note records ownership so only its author can edit or resolve it.
- `EW-R13` Deploy preview links come from commit statuses on the pull request head commit filtered by a configurable preview context.

**Stories:**
- `EW-UC01` [P1] Editor submits an entry for review and a reviewer publishes it (EW-R01, EW-R04, EW-R08)
  - Given workflow mode, when an editor first saves, then a cms branch and labeled pull request exist
  - Given a pending_publish entry, when a reviewer publishes, then the PR merges and the branch is deleted
- `EW-UC02` [P1] Editor updates an entry already in review and the branch stays current with main (EW-R02, EW-R03, EW-R11)
  - Given the default branch advanced, when the entry is re-saved, then its commits are rebased onto the new head before force-updating
  - Given a removed image, when re-saved, then the stale binary file is dropped from the branch tree
- `EW-UC03` [P2] Open author submits changes from a fork without repository write access (EW-R06, EW-R07)
  - Given an open authoring entry, when set to pending_publish, then the request is rejected
  - Given a draft-status open authoring entry, when moved back to review, then its pull request reopens

## git-operations (GIT) - Low-level git data operations per backend: blob upload, tree construction, commit creation, ref updates and file listing.
- **GitBlob**: sha, content_base64
- **GitTree**: sha, entries
- **GitCommit**: sha, message, tree, parents
- **GitRef**: name, sha, force
- States GitRef: absent -> created -> updated -> deleted
- `GIT-R01` Persisting files first uploads every blob to the object store, then builds one tree on the target base commit and creates a single commit for all changed files.
- `GIT-R02` Without workflow, the commit is applied directly to the configured base branch; with workflow it goes through the editorial branch flow.
- `GIT-R03` File deletion commits a tree where each path is marked with a null sha so the provider removes it.
- `GIT-R04` Force-updating a branch ref is only permitted for cms-prefixed branches; updating any other branch non-force is allowed but force is rejected.
- `GIT-R05` Deleting a branch ref is idempotent: a missing reference counts as success while other errors propagate.
- `GIT-R06` Commit messages follow per-operation templates with author sign-off trailers when signoff_commits is enabled and author name and email are known.
- `GIT-R07` Entry, status-change, publish and delete mutations are serialized through a per-backend async lock so concurrent writes cannot interleave.
- `GIT-R08` The default branch name is read from the repository when the backend config omits it.
- `GIT-R09` File reads support blob shas and branch refs, and listing supports folder depth and extension filtering with cursor pagination.
- `GIT-R10` Open authoring writes target the contributor fork while reads of published content still resolve against the origin repository.

**Stories:**
- `GIT-UC01` [P1] CMS persists an entry as one atomic commit on the content branch (GIT-R01, GIT-R02, GIT-R07)
  - Given an entry with three files, when persisted, then exactly one commit updates all three paths
  - Given two concurrent saves, when they run, then the second waits for the first lock
- `GIT-UC02` [P1] Backend protects non-CMS branches from force updates (GIT-R04, GIT-R05)
  - Given a force patch on the main branch, when attempted, then it is rejected
  - Given deletion of an already-deleted cms branch, when retried, then it succeeds

## media (MED) - Media library for uploads stored in the repository, with templated folders, per-field targeting and commit-on-save semantics.
- **MediaFile**: path, id, name, size, display_url, file
- **AssetProxy**: path, sha, raw, file_obj
- **MediaFolderConfig**: template, public_folder, media_library
- `MED-R01` Media files live under a configurable media folder that may be a template evaluated with entry data, date and slug variables.
- `MED-R02` The media library may be configured separately from the media folder, and per-field media folder templates can redirect uploads for specific fields.
- `MED-R03` Uploaded media is committed to the repository through the same git pipeline as entries, either alongside an entry save or as its own media commit.
- `MED-R04` Image fields collect draft media files during editing and pass them as asset proxies so they are persisted atomically with the entry.
- `MED-R05` Media display URLs resolve through the backend read path with bounded concurrency for downloads.
- `MED-R06` Media files under the transformations folder are treated as derived assets when filtering library listings to a media folder.
- `MED-R07` Field-level media processing options control format, quality, metadata stripping, dimensions and aspect ratio for supported backends.

**Stories:**
- `MED-UC01` [P1] Editor uploads an image while editing an entry and it is committed with the entry (MED-R03, MED-R04, MED-R01)
  - Given a selected image in the draft, when the entry is saved, then the media blob and data files land in the same commit
- `MED-UC02` [P2] Site maintainer routes uploads into per-entry folders via templates (MED-R01, MED-R02)
  - Given a media folder template with date variables, when an editor uploads, then the file lands under the rendered folder

## access-control (ACC) - Authentication against git providers and per-collection access filtering, including the open-authoring fork model.
- **User**: login, name, email, token, avatar_url, use_open_authoring, permissions
- **BackendPermissions**: collections_access
- **ForkState**: origin_repo, fork_repo, always_fork
- States User: anonymous -> authenticated -> fork_ready
- `ACC-R01` Authentication uses the provider OAuth flow and stores the resulting token; the backend resolves the current user and their profile.
- `ACC-R02` After authentication the backend verifies the user has write access to the target repository; users without it are rejected unless the bypass flag for app tokens applies.
- `ACC-R03` When the configured branch is omitted, the backend reads the repository default branch during authentication.
- `ACC-R04` A backend may attach per-collection permissions to the user; collections marked none are hidden and view strips create, delete and publish capabilities.
- `ACC-R05` Permission filtering is a UX convenience only; the actual write boundary remains the repository or proxy enforcing access.
- `ACC-R06` Open authoring requires editorial workflow mode; enabling it without workflow mode is a configuration error.
- `ACC-R07` Repository maintainers and admins bypass forking and edit the origin repository directly; always_fork forces every user through a fork.
- `ACC-R08` Non-maintainer open authors get a personal fork of the origin repository, merging upstream when a fork already exists and polling until GitHub finishes creating it.
- `ACC-R09` Local backend mode is only probed on allowed hosts and requires an http or https proxy URL, defaulting to a localhost development server.
- `ACC-R10` Status checks combine provider API health with authentication state so the UI can distinguish a down provider from a signed-out user.

**Stories:**
- `ACC-UC01` [P1] Editor authenticates and gains write access to the repository (ACC-R01, ACC-R02, ACC-R03)
  - Given valid provider credentials, when authentication completes, then the user profile and token are stored
  - Given a user without repository write access, when authenticating, then access is denied
- `ACC-UC02` [P1] Backend restricts collections per user permissions (ACC-R04, ACC-R05)
  - Given a user with view-only permission on a collection, when the CMS loads, then create, delete and publish are unavailable for it
  - Given a collection marked none, when the CMS loads, then it does not appear
- `ACC-UC03` [P2] External contributor edits through open authoring (ACC-R06, ACC-R07, ACC-R08)
  - Given open_authoring enabled, when a non-maintainer authenticates, then a fork is created or merged upstream
  - Given an origin maintainer, when authenticating with open authoring, then they edit the origin repo directly

## Non-functional
- `NF01` Git mutations that must not interleave (persist, status change, publish, delete) are serialized through a per-backend lock.
- `NF02` Only branches under the cms prefix may be force-updated, protecting the default branch from accidental rewrites.
- `NF03` Slugs are capped in UTF-8 bytes so generated paths and workflow branch names stay within git ref limits.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit a5a7624 on main; coverage is partial and centered on decap-cms-core plus the GitHub backend.
- `A02` Non-GitHub git backends are assumed to follow the same Implementation contract; provider-specific divergences are outside the extraction focus.

## Constraints
- **team**: Open-source community project (decaporg/decap-cms); no dedicated product team.
- **deadline**: na: evergreen open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hosted static app with no mandatory paid infrastructure
- **infra_allowed**: ['static-site hosting for the admin SPA (Netlify, GitHub Pages, Cloudflare Pages, plain web server)', 'git provider APIs (GitHub, GitLab, Gitea, Azure DevOps, Bitbucket) or a local git repository via the local proxy', 'optional third-party media libraries (Cloudinary, S3, Uploadcare)']
- **infra_forbidden**: ["server-side database for content storage (content must live in the user's git repository)", 'proprietary hosted CMS backend']

## Technical plan
- **frontend**: React SPA bundled to static assets served from any static host
- **backend**: TypeScript core library with per-provider git backend implementations
- **storage**: the user's git repository via provider APIs or the local git proxy; no database
- **build**: Babel + webpack bundler; monorepo of core plus provider packages
- `D01` Abstract git operations behind a per-backend Implementation contract (GitHub, GitLab, Gitea, proxies)
  - because: Content must live in the user's own repository, which constraints.infra_forbidden rules out storing in a server-side database
  - rejected: A single-server CMS database with git as an export format
  - accepted_loss: Provider API quirks must be handled inside each backend implementation
  - revisit_when: a git provider drops the data API the backend contract relies on
- `D02` Editorial workflow implemented as cms-prefixed branches plus pull requests on the provider
  - because: Review and publish reuse the repository's own PR machinery; NF01 serializes mutations through a per-backend lock
  - rejected: An internal draft/publish state machine stored outside git
  - accepted_loss: Review UX depends on provider PR features (labels, merge API)
  - revisit_when: a supported provider cannot express branches, labels and merges
- `D03` Admin UI ships as a static SPA that can be dropped into any site or hosted alone
  - because: constraints.infra_allowed permits plain static hosting; a server-rendered admin would require a backend the project does not have
  - rejected: A server-side rendered admin requiring a dedicated application server
  - accepted_loss: Larger initial bundle and no server-side rendering
  - revisit_when: editor startup time becomes a measured problem

## Data model
- **Collection**: name, label, type, label_singular, folder, files, fields, path, slug, extension, format, filter, limit, i18n, sortable_fields, create, delete, publish
  - fields -> Field (one-to-many)
  - collections -> CmsConfig (many-to-one)
- **Field**: name, label, widget, required, i18n, pattern, fields, field, types, hint, media_processing
- **CmsConfig**: backend, publish_mode, media_folder, media_library, collections, slug, commit_messages
  - collections -> Collection (one-to-many)
- **User**: login, name, email, token, avatar_url, use_open_authoring, permissions
  - login -> BackendPermissions (one-to-one)
  - origin_repo -> ForkState (one-to-one)
- **BackendPermissions**: collections_access
- **ForkState**: origin_repo, fork_repo, always_fork
- **WorkflowEntry**: collection, slug, content_key, branch, pull_request, status
  - slug -> Entry (one-to-one)
  - pull_request -> PullRequest (many-to-one)
- **PullRequest**: number, head, base, labels, state, head_sha
  - pull_request -> EntryNote (one-to-many)
- **EntryNote**: id, author, author_id, body, resolved, timestamp
- **Entry**: collection, slug, path, data, raw, author, updated_on, new_record, media_files
  - collection -> Collection (many-to-one)
  - entry -> EntryDraft (one-to-one)
  - slug -> WorkflowEntry (one-to-one)
  - path -> DataFile (one-to-many)
- **EntryDraft**: entry, fields_errors, fields_metadata, has_changed, notes
  - entry -> Entry (many-to-one)
- **DataFile**: path, slug, raw, new_path
- **GitBlob**: sha, content_base64
  - entries -> GitTree (many-to-one)
  - sha -> AssetProxy (one-to-many)
- **GitTree**: sha, entries
  - entries -> GitBlob (one-to-many)
  - tree -> GitCommit (many-to-one)
- **GitCommit**: sha, message, tree, parents
  - tree -> GitTree (many-to-one)
  - parents -> GitCommit (many-to-one)
- **GitRef**: name, sha, force
  - sha -> GitCommit (many-to-one)
- **MediaFile**: path, id, name, size, display_url, file
  - path -> MediaFolderConfig (many-to-one)
- **AssetProxy**: path, sha, raw, file_obj
  - sha -> GitBlob (many-to-one)
- **MediaFolderConfig**: template, public_folder, media_library
  - path -> MediaFile (one-to-many)

## Contracts
- Contract `entry-commit` [http] entries -> git-operations (E, n, t, r, y,  , s, a, v, e,  , s, e, r, i, a, l, i, z, e, s,  , c, o, l, l, e, c, t, i, o, n,  , f, o, r, m, a, t,  , i, n, t, o,  , c, o, m, m, i, t, t, e, d,  , f, i, l, e, s,  , -, >,  , E, N, T, -, R, 0, 8, ,,  , E, N, T, -, R, 1, 1, ,,  , G, I, T, -, R, 0, 1, ,,  , G, I, T, -, R, 0, 2)
  - idempotency: mutations serialized per backend; re-save rebases the workflow branch (GIT-R07, EW-R02)
- Contract `editorial-pr` [http] editorial-workflow -> git-operations (W, o, r, k, f, l, o, w,  , m, o, d, e,  , c, r, e, a, t, e, s,  , c, m, s, -, p, r, e, f, i, x, e, d,  , b, r, a, n, c, h, e, s,  , a, n, d,  , p, u, l, l,  , r, e, q, u, e, s, t, s,  , -, >,  , E, W, -, R, 0, 1, ,,  , E, W, -, R, 0, 4, ,,  , E, W, -, R, 0, 8, ,,  , E, W, -, R, 0, 9, ,,  , G, I, T, -, R, 0, 4)
  - idempotency: branch force-update and branch deletion are idempotent (EW-R10, GIT-R05)
- Contract `media-commit` [http] media -> git-operations (M, e, d, i, a,  , u, p, l, o, a, d, s,  , a, r, e,  , c, o, m, m, i, t, t, e, d,  , t, h, r, o, u, g, h,  , t, h, e,  , g, i, t,  , p, i, p, e, l, i, n, e,  , -, >,  , M, E, D, -, R, 0, 1, ,,  , M, E, D, -, R, 0, 3, ,,  , M, E, D, -, R, 0, 4, ,,  , E, N, T, -, R, 1, 1)
  - idempotency: media files ride the same single-commit pipeline as entries (MED-R03, GIT-R01)
- Contract `provider-api` [http] git-operations -> GitHub -> GitLab -> Gitea -> Azure DevOps -> Bitbucket -> local git repository (B, l, o, b, /, t, r, e, e, /, c, o, m, m, i, t, /, r, e, f,  , o, p, e, r, a, t, i, o, n, s,  , a, g, a, i, n, s, t,  , t, h, e,  , p, r, o, v, i, d, e, r,  , -, >,  , G, I, T, -, R, 0, 1, ,,  , G, I, T, -, R, 0, 3, ,,  , G, I, T, -, R, 0, 4, ,,  , G, I, T, -, R, 0, 9)
  - idempotency: single-commit persists and idempotent branch deletion absorb provider retries (GIT-R01, GIT-R05)
- Contract `deploy-preview` [http] GitHub -> editorial-workflow (C, o, m, m, i, t,  , s, t, a, t, u, s, e, s,  , s, u, r, f, a, c, e,  , d, e, p, l, o, y,  , p, r, e, v, i, e, w,  , l, i, n, k, s,  , o, n,  , p, u, l, l,  , r, e, q, u, e, s, t, s,  , -, >,  , E, W, -, R, 1, 3)
  - idempotency: preview links derive from commit statuses filtered by context, so repeats are harmless (EW-R13)
- Contract `auth-resolve` [http] access-control -> entries -> editorial-workflow -> media (O, A, u, t, h,  , t, o, k, e, n,  , r, e, s, o, l, v, e, s,  , u, s, e, r,  , a, n, d,  , w, r, i, t, e,  , a, c, c, e, s, s,  , -, >,  , A, C, C, -, R, 0, 1, ,,  , A, C, C, -, R, 0, 2, ,,  , A, C, C, -, R, 0, 4, ,,  , A, C, C, -, R, 0, 5, ,,  , A, C, C, -, R, 1, 0)
  - idempotency: read-only resolution of user, repository access and per-collection permissions (ACC-R01, ACC-R04)

---
Gate status: OK
