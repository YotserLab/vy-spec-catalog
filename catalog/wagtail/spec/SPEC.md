# Spec (generated; do not edit)

**Open-source Django CMS where editors build a page tree, moderate content through ordered workflows and publish versioned revisions to a live multi-site installation.**  (size M)

**Users:** super_admin: Django superuser bypassing every permission check except structural page rules; editor: Staff member whose group holds GroupPagePermission grants on sections of the tree; reviewer: Staff member assigned workflow tasks who approves or rejects content in moderation; anonymous: Public visitor reading live pages, subject to view restrictions

**Scope:** hierarchical page tree with typed subpages, slugs, ownership and live state; full-content revisions with revert, scheduled go-live and live pointers; moderation workflows of ordered tasks with approve, reject, skip and cancel; media library of images and documents in collections with renditions; snippet models registered in admin with optional drafts, revisions, workflows and locking; per-group page permissions cascading by tree path and multi-site hostname resolution

**Out of scope:** admin panel UI details, page editor forms and preview modes; contrib apps (forms, redirects, search, sitemaps, styleguide, modeladmin); internationalization, locales and translated page trees beyond alias updates; image storage backends, external CDNs and search engine integrations; comments, reporting, locks internals beyond the edit-lock contract; REST/GraphQL API surface details of contrib wagtail.api

## pages (PAG) - Hierarchical page tree with typed subpages, slugs, live state, ownership, group permissions that cascade by path, and multi-site resolution.
- **Page**: path, depth, numchild, slug, title, live, expired, go_live_at, has_unpublished_changes, live_revision, owner, first_published_at, last_published_at
- **Site**: hostname, port, root_page, is_default_site
- **GroupPagePermission**: group, page, permission
- States Page: unpublished -> live -> unpublished; live -> expired -> live
- `PAG-R01` Pages form a materialized-path tree with depth and child counts; the root node at depth 1 is never editable, deletable or publishable, even by superusers.
- `PAG-R02` Each page type declares allowed subpage types and parent page types; creation and moves must satisfy can_create_at, and these structural rules bind superusers too.
- `PAG-R03` A slug must be unique among siblings and public URLs derive from the joined slug path of ancestors.
- `PAG-R04` Creating a subpage requires add permission on the parent and a creatable page type at that parent.
- `PAG-R05` Edit permission requires an active user with change permission on the page or an ancestor, or add permission plus ownership, or access granted by the current workflow task; the root page is excluded.
- `PAG-R06` Publish and unpublish permission requires the publish permission on the page; publishing a brand-new subpage in one step uses the publish-subpage check which also requires a creatable type.
- `PAG-R07` Delete permission without bulk_delete only allows leaf pages; without publish permission no live descendant may be deleted; add-only users may delete only descendants they own, and only non-live ones unless they also hold publish.
- `PAG-R08` Move requires delete-equivalent permission on the source plus add permission at the destination, and publish permission at the destination whenever the moved tree contains live pages; moving into own descendants is rejected.
- `PAG-R09` Copy requires edit permission on the page, add permission at the destination and a creatable type there; recursive copy additionally requires edit permission on every descendant.
- `PAG-R10` Reordering children and setting view restrictions both require publish permission because they immediately affect the live tree.
- `PAG-R11` GroupPagePermission grants per-group actions on a page and cascades to all descendants by path prefix; inactive users receive no permissions.
- `PAG-R12` Publishing clears the expired flag, sets last_published_at, sets first_published_at only on first publish, and unpublish may instead mark the page expired.
- `PAG-R13` A Site binds hostname and port to a root page; requests resolve the site by host and fall back to the default site.
- `PAG-R14` The page owner recorded at creation grants limited edit and delete rights to users holding only add permission.
- `PAG-R15` Publishing a page pushes the new revision content into its aliases such as translated copies.

**Stories:**
- `PAG-UC01` [P1] Editor creates a subpage of an allowed type (PAG-R02, PAG-R03, PAG-R04)
  - Given a parent allowing Article children, when an editor with add permission creates an Article, then the page is added under it
  - Given a parent whose subpage_types excludes the type, when creation is attempted, then it is rejected even for a superuser
  - Given a sibling already using the slug, when another page reuses it, then validation rejects the duplicate
- `PAG-UC02` [P1] Publisher publishes and schedules page changes (PAG-R06, PAG-R12)
  - Given publish permission, when a page is published, then live becomes true, expired clears and timestamps update
  - Given an editor without publish permission, when publish is attempted, then it is denied
- `PAG-UC03` [P1] Editor moves a page within the tree (PAG-R08)
  - Given a live page and add but no publish permission at the destination, when moved, then the move is rejected
  - Given a move into the page's own descendant, when attempted, then it is rejected as logically impossible
- `PAG-UC04` [P2] Group permissions cascade down a section (PAG-R05, PAG-R11)
  - Given a group granted edit on a section root, when a member edits a descendant, then permission resolves through the path prefix
  - Given a deactivated user, when any permission is checked, then all checks return false
- `PAG-UC05` [P2] Request resolves the correct site (PAG-R13)
  - Given two sites on different hostnames, when a request arrives, then the matching site's root page serves it
  - Given an unknown hostname, when a request arrives, then the default site is used

## revisions (REV) - Full-content revision history shared by pages and snippets, covering edit snapshots, revert, scheduled go-live and live pointer semantics.
- **Revision**: id, content_type, base_content_type, object_id, content, object_str, user, created_at, approved_go_live_at
- States Revision: created -> latest -> superseded; created -> scheduled -> published_live
- `REV-R01` Every content save creates a Revision storing the complete serialized content as JSON, a string snapshot, the acting user and a created_at timestamp.
- `REV-R02` The object's live_revision points to the last published revision; has_unpublished_changes is true when newer revisions exist or scheduled content diverges.
- `REV-R03` Reverting to a revision creates a brand-new revision containing the old content and records the source as previous_revision, preserving history instead of mutating it.
- `REV-R04` save_revision may overwrite the latest revision only when it exists, is still the latest, and was created by the same user; otherwise PermissionDenied is raised.
- `REV-R05` At most one revision per object may carry approved_go_live_at; scheduling a new one clears the flag from all other revisions of that object.
- `REV-R06` Publishing a revision whose object has a future go_live_at keeps the object not-live (or leaves the current live version untouched), marks has_unpublished_changes and moves approved_go_live_at onto that revision.
- `REV-R07` Publishing immediately sets live true, expired false, last_published_at to now, first_published_at only when unset, live_revision to the published revision, and has_unpublished_changes to whether an even newer revision exists.
- `REV-R08` A periodic task publishes revisions whose approved_go_live_at has passed, so scheduled content goes live without manual action.
- `REV-R09` Clearing approved_go_live_at unschedules the revision and logs a schedule-cancel audit action.
- `REV-R10` The revision mixin is shared by pages and opt-in snippet models, giving both identical snapshot, revert and scheduling semantics.
- `REV-R11` is_latest_revision compares revision ids, and an unsaved in-memory revision always counts as the latest.
- `REV-R12` Content JSON round-trips through with_content_json so a revision can rebuild the full object without touching the database row.

**Stories:**
- `REV-UC01` [P1] Editor edits a page and each save snapshots a revision (REV-R01, REV-R02)
  - Given a live page, when the editor saves changes, then a new Revision stores the full content JSON and has_unpublished_changes becomes true
  - Given no newer revisions, when the live revision is inspected, then it matches live_revision
- `REV-UC02` [P1] Editor schedules a revision for future go-live (REV-R05, REV-R06, REV-R08)
  - Given a future go_live_at, when publish runs, then the object stays unpublished, the revision carries approved_go_live_at and other revisions lose it
  - Given the scheduled time has passed, when the periodic task runs, then the revision is published and live_revision updates
- `REV-UC03` [P1] Editor reverts to an older revision (REV-R03, REV-R04)
  - Given three revisions, when the first is reverted, then a new latest revision holds its content and history is preserved
  - Given a revision not created by the current user, when overwrite is attempted, then PermissionDenied is raised
- `REV-UC04` [P2] Editor unschedules a pending publish (REV-R09)
  - Given a revision with approved_go_live_at, when it is cleared, then a schedule-cancel action is logged and the revision no longer auto-publishes

## workflows (WFL) - Ordered moderation workflows of tasks applied to pages and snippets, with per-task approve/reject states and group approval.
- **Workflow**: name, states
- **WorkflowState**: workflow, content_object, status, current_task_state
- **TaskState**: task, workflow_state, status, user
- **Task**: name, actions, group
- States WorkflowState: in_progress -> approved | needs_changes | cancelled; needs_changes -> in_progress
- States TaskState: in_progress -> approved | rejected | skipped | cancelled
- `WFL-R01` A workflow is an ordered set of tasks bound to a content type; starting one on an object creates a WorkflowState in_progress whose first task state is in_progress.
- `WFL-R02` Approving the current task advances the workflow to the next task; when every task state is approved or skipped the WorkflowState becomes approved.
- `WFL-R03` Rejecting a task moves the WorkflowState to needs_changes; a needs_changes state may be restarted back to in_progress.
- `WFL-R04` Cancelling a WorkflowState cancels every in-progress task state belonging to it.
- `WFL-R05` Each task type defines its own actions such as approve and reject; group approval tasks require every member of the assigned group to approve before the task completes.
- `WFL-R06` Task state transitions are only valid from in_progress; approve or reject on any other status is rejected.
- `WFL-R07` Every task action writes an audit log entry identifying the workflow, object, user and action.
- `WFL-R08` Publishing an object cancels its in-progress workflow state when the cancel-on-publish setting is enabled, which is the default.
- `WFL-R09` WorkflowMixin exposes has_workflow, current_workflow_state and current_workflow_task on pages and opt-in snippet models.
- `WFL-R10` Submission for moderation requires the object to have a workflow, not be locked, and have no workflow already in progress.
- `WFL-R11` Users holding the current workflow task may access the editor and lock or unlock the object even without the underlying page permissions.

**Stories:**
- `WFL-UC01` [P1] Editor submits a page for moderation (WFL-R01, WFL-R10)
  - Given a page with an assigned workflow and no lock, when the editor submits, then a WorkflowState starts with the first task in_progress
  - Given a workflow already in progress, when submit is attempted again, then it is rejected
- `WFL-UC02` [P1] Reviewer approves tasks through the chain (WFL-R02, WFL-R06)
  - Given the current task in_progress, when the reviewer approves, then the next task becomes in_progress
  - Given all tasks approved, when the last approval lands, then the WorkflowState becomes approved
  - Given a task already approved, when approve is repeated, then the transition is rejected
- `WFL-UC03` [P1] Reviewer rejects and the editor resubmits (WFL-R03, WFL-R04)
  - Given an in-progress task, when the reviewer rejects, then the WorkflowState becomes needs_changes
  - Given a needs_changes state, when the editor resubmits, then it returns to in_progress
  - Given an in-progress WorkflowState, when it is cancelled, then all in-progress task states are cancelled
- `WFL-UC04` [P2] Publisher publishes while moderation is open (WFL-R08)
  - Given an in-progress workflow on the object, when it is published with the default setting, then the workflow state is cancelled

## media (MED) - Media library of images and documents organized in a collection tree, with focal-point crops, on-demand renditions and per-group permissions.
- **MediaCollection**: name, path, depth, numchild
- **Image**: title, file, width, height, focal_x, focal_y, collection
- **MediaDocument**: title, file, collection
- **Rendition**: image, spec, file
- States MediaCollection: root -> child -> descendant
- States Rendition: requested -> generated -> cached
- `MED-R01` Images and documents are organized in a collection tree; every file belongs to exactly one collection.
- `MED-R02` Collections may carry view restrictions that control which visitors may see the files they contain.
- `MED-R03` Image uploads are verified as decodable images during form validation, while documents accept arbitrary files with title and collection metadata.
- `MED-R04` Images store a focal point (focal_x, focal_y) that centers generated crops.
- `MED-R05` Renditions are generated on demand from filter specifications such as width, height and crop operations, cached by spec, and identical specs reuse the stored rendition.
- `MED-R06` Deleting a file removes its record along with rendition records derived from it.
- `MED-R07` Media permissions are granted per group for add, edit and delete of images and documents, scoped independently per model.
- `MED-R08` The focal point applies only to images; documents have no crop or rendition pipeline.
- `MED-R09` Collection membership is many-to-one, so moving a file between collections reassigns it without copying.

**Stories:**
- `MED-UC01` [P1] Editor uploads an image into a collection (MED-R01, MED-R03)
  - Given a valid image file, when the editor uploads it to a collection, then an Image record stores title, file, dimensions and collection
  - Given a file that is not a decodable image, when uploaded as an image, then form validation rejects it
- `MED-UC02` [P1] Template requests a cropped rendition (MED-R04, MED-R05)
  - Given an image with a focal point, when a crop rendition is requested, then the crop centers on the focal point
  - Given the same rendition spec requested twice, when the second request runs, then the cached rendition is reused
- `MED-UC03` [P2] Editor deletes a file (MED-R06)
  - Given an image with renditions, when it is deleted, then its rendition records are removed with it

## snippets (SNP) - Admin-managed Django models registered as snippets, optionally gaining page-like drafts, revisions, workflows and locking.
- **Snippet**: model, live, has_unpublished_changes, live_revision, locked_by
- **SnippetRevision**: revision, snippet
- States Snippet: unpublished -> live -> unpublished
- States SnippetRevision: created -> latest -> superseded
- `SNP-R01` Any Django model registered as a snippet appears in the admin with list, create, edit and delete views.
- `SNP-R02` A snippet model mixing in the draft-state behavior gains live, has_unpublished_changes and live_revision fields with the same revision semantics as pages.
- `SNP-R03` A snippet model mixing in the workflow behavior gains moderation identical to pages, including task assignment and approve/reject actions.
- `SNP-R04` A snippet model mixing in the lockable behavior allows one user to hold the edit lock, blocking other editors until release or expiry.
- `SNP-R05` Snippet permissions follow standard Django model permissions granted per group for add, change and delete.
- `SNP-R06` Snippet revisions reuse the shared Revision model, so snippet history, revert and scheduled go-live behave exactly like pages.
- `SNP-R07` Bulk actions on snippet listings operate on the selected records and still enforce per-model permissions.
- `SNP-R08` Snippets without draft-state opt-in apply edits directly to the stored record with no revision snapshot.

**Stories:**
- `SNP-UC01` [P1] Editor edits a snippet model in the admin (SNP-R01, SNP-R05)
  - Given a registered snippet model, when an editor with change permission opens it, then list and edit views are available
  - Given a user without change permission, when edit is attempted, then it is denied
- `SNP-UC02` [P1] Editor drafts and publishes a versioned snippet (SNP-R02, SNP-R06)
  - Given a draft-state snippet, when changes are saved, then a revision is created and has_unpublished_changes becomes true
  - Given publish permission, when the snippet is published, then live_revision updates and the live record reflects the revision
- `SNP-UC03` [P2] Two editors collide on the same snippet (SNP-R04)
  - Given an editor holding the lock, when another editor opens the snippet, then editing is blocked until the lock is released

## Non-functional
- `NF01` Every revision stores the complete serialized content as JSON, so any past state can be rebuilt without database archaeology.
- `NF02` Page permissions are evaluated by walking the materialized path so grants on ancestors automatically cover descendants.
- `NF03` Workflow state and task transitions run inside database transactions so a chain of approvals cannot half-apply.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream wagtail/wagtail at commit b88adbc6d0dd294f9a94d86556a959ea29f30573 on the main branch.
- `A02` Coverage is partial and limited to the stated focus; contrib apps and admin UI are excluded.
- `A03` Editor and reviewer actors abstract Django users holding group permissions or workflow task assignments; Wagtail has no built-in editor/reviewer roles.

## Constraints
- **team**: Wagtail open-source community (Torchbox)
- **deadline**: na: CMS released on maintainer schedule
- **budget_monthly**: na: self-hosted open-source application without hosted billing
- **infra_allowed**: ['Django app server (WSGI or ASGI)', 'relational database via Django ORM', 'filesystem or S3-compatible media storage', 'cron or Celery beat for scheduled publishing']
- **infra_forbidden**: ['mandatory container orchestration', 'mandatory external message broker', 'hosted multi-tenant SaaS requirement']

## Technical plan
- **framework**: Django (Python) CMS with the Wagtail admin and explorer
- **db**: relational database through the Django ORM (SQLite, PostgreSQL or MySQL)
- **tree**: materialized path columns (path, depth, numchild) for page and collection trees
- **media**: Pillow-based image processing with on-demand renditions and pluggable storage backends
- **jobs**: scheduled task runner (admin-triggered or Celery beat) for go-live publishing
- `D01` Store the page tree as a materialized path with depth and child counts
  - because: PAG-R01..R03 need subtree queries, slug uniqueness among siblings and fast ancestor walks for permission checks (NF02)
  - rejected: adjacency-list parent pointers or nested-set intervals
  - accepted_loss: every tree move rewrites paths of the whole subtree
  - revisit_when: tree depth or fan-out makes path rewrites a measured bottleneck
- `D02` Keep one generic Revision model storing complete serialized JSON content for pages and opt-in snippets
  - because: NF01 requires any past state to be rebuilt; REV-R01/R10/R12 show pages and snippets share the same revision machinery
  - rejected: per-model version tables or diffs
  - accepted_loss: revision rows duplicate full content and grow with edit frequency
  - revisit_when: storage cost of full snapshots outweighs rebuild simplicity
- `D03` Model moderation as ordered workflow tasks bound to a content object, with per-task state machines and an audit log
  - because: WFL-R01..R07 require ordered approvals, group tasks, reject-to-needs-changes and a complete audit trail inside transactions (NF03)
  - rejected: a single draft/published flag or external ticketing for approvals
  - accepted_loss: workflows only cover content moderation, not arbitrary business processes
  - revisit_when: non-content objects need the same moderation engine
- `D04` Generate image renditions on demand from filter specs and cache the results
  - because: MED-R05 shows renditions are produced lazily per request and cached, avoiding storage of every crop upfront
  - rejected: eager generation of all rendition variants at upload
  - accepted_loss: first request per rendition pays generation latency
  - revisit_when: latency or storage backends require pre-warming

## Data model
- **MediaCollection**: name, path, depth, numchild
  - parent -> MediaCollection (many-to-one)
  - images -> Image (one-to-many)
  - documents -> MediaDocument (one-to-many)
- **Image**: title, file, width, height, focal_x, focal_y, collection
  - collection -> MediaCollection (many-to-one)
  - renditions -> Rendition (one-to-many)
- **MediaDocument**: title, file, collection
  - collection -> MediaCollection (many-to-one)
- **Rendition**: image, spec, file
  - image -> Image (many-to-one)
- **Page**: path, depth, numchild, slug, title, live, expired, go_live_at, has_unpublished_changes, live_revision, owner, first_published_at, last_published_at
  - parent -> Page (many-to-one)
  - live_revision -> Revision (many-to-one)
  - workflow_states -> WorkflowState (one-to-many)
  - permissions -> GroupPagePermission (one-to-many)
- **Site**: hostname, port, root_page, is_default_site
  - root_page -> Page (many-to-one)
- **GroupPagePermission**: group, page, permission
  - page -> Page (many-to-one)
- **Revision**: id, content_type, base_content_type, object_id, content, object_str, user, created_at, approved_go_live_at
- **Snippet**: model, live, has_unpublished_changes, live_revision, locked_by
  - live_revision -> Revision (many-to-one)
  - revisions -> SnippetRevision (one-to-many)
- **SnippetRevision**: revision, snippet
  - revision -> Revision (many-to-one)
  - snippet -> Snippet (many-to-one)
- **Workflow**: name, states
  - states -> WorkflowState (one-to-many)
- **WorkflowState**: workflow, content_object, status, current_task_state
  - workflow -> Workflow (many-to-one)
  - task_states -> TaskState (one-to-many)
- **TaskState**: task, workflow_state, status, user
  - task -> Task (many-to-one)
  - workflow_state -> WorkflowState (many-to-one)
- **Task**: name, actions, group

## Contracts
- Contract `admin_http` [http] ['pages', 'revisions', 'workflows', 'media', 'snippets'] -> content editors and reviewers (Wagtail admin) (PAG-R04, PAG-R05, PAG-R06, PAG-R08, PAG-R09, PAG-R10, PAG-R11, WFL-R02, WFL-R03, WFL-R06, WFL-R10, MED-R01, MED-R02, MED-R07, SNP-R01, SNP-R05, SNP-R07)
  - idempotency: admin actions are guarded by permission checks and state machines; repeated approve calls on a non-in-progress task are rejected
- Contract `public_page_serving` [http] pages -> public site visitors (PAG-R03, PAG-R12, PAG-R13, PAG-R14, MED-R02)
  - idempotency: GET requests are read-only; site resolution by hostname is deterministic per request
- Contract `scheduled_publish_job` [job] revisions -> pages (REV-R05, REV-R06, REV-R07, REV-R08, REV-R09)
  - idempotency: publishing a revision whose go-live time passed is idempotent: live pointer and timestamps are rewritten to the same values
  - on_failure: a failed scheduled publish retries on the next run; approved_go_live_at remains set until cleared
- Contract `rendition_generation` [http] media -> public site visitors -> content editors and reviewers (Wagtail admin) (MED-R04, MED-R05, MED-R08)
  - idempotency: renditions are cached by image plus spec, so repeated requests serve the same generated file

---
Gate status: OK
