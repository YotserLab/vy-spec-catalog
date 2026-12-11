# Spec (generated; do not edit)

**Open-source web platform for biomedical data analysis where users manage accounts, run bioinformatics tools as jobs inside histories, and compose reusable workflows.**  (size L)

**Users:** admin: Instance administrator who manages users, roles, tools, quotas and system settings; user: Registered account holder who creates histories, uploads datasets, runs tools and builds workflows; anonymous: Unauthenticated visitor who can only see explicitly public content; shared_user: Registered user granted access to another user's items through sharing or roles

**Scope:** user accounts: registration, activation, credentials, external identity providers, groups and RBAC roles; history lifecycle: create, rename, switch current, share, publish/import, archive, delete and purge; datasets: upload, datatype detection and metadata, states, deferred materialization, hashes, permissions; dataset collections: typed collections, elements, subcollections, population states and job outputs; tools and jobs: declarative tool definitions, job state machine, runners, parameters, post-job actions; workflows: DAG of tool/subworkflow steps, stored workflows, invocation scheduling, cancellation; quotas and object stores: per-user/group byte quotas, usage accounting, storage operations

**Out of scope:** visualization framework internals, page editor details and tours engine; job runner implementations (DRM, Kubernetes, cloud batch) beyond the state contract; tool dependency resolution (conda/mulled/container resolvers) internals; specific bioinformatics tool definitions and their parameter schemas; deployment topology, Celery/Redis infrastructure and frontend screens

## accounts (ACC) - User accounts, groups, RBAC roles, sharing and external authentication.
- **User**: id, email, username, display_name, active, deleted, purged, disk_usage, external
- **Group**: id, name, deleted
- **Role**: id, name, description, type
- **UserGroupAssociation**: user_id, group_id
- **UserRoleAssociation**: user_id, role_id
- **GroupRoleAssociation**: group_id, role_id
- States User: registered -> active -> deleted -> purged
- `ACC-R01` Registration requires email, username, password and a matching confirmation; email format and username format are validated server-side.
- `ACC-R02` An account is active immediately unless email activation is enabled; when enabled, an inactive account activates only by following the emailed activation token.
- `ACC-R03` Email and username are unique across users; email is stored canonicalized using configured case, dot and sub-addressing rules.
- `ACC-R04` Creating a user automatically creates a private role named after the user's email that holds that user's private permissions.
- `ACC-R05` Access to a protected object is granted when one of the user's roles (assigned directly or via a group) is permitted for the requested action on that object.
- `ACC-R06` Private roles can never be assigned to other users or groups.
- `ACC-R07` Sharing grants access only to explicitly selected users; the owner relationship is separate from sharing and cannot be shared away.
- `ACC-R08` Publishing or marking an item importable exposes it to anonymous browsing; otherwise anonymous users see nothing.
- `ACC-R09` Users can configure default sharing permissions applied automatically to newly created items.
- `ACC-R10` Password reset tokens are random, single-use credentials that expire 24 hours after creation.
- `ACC-R11` Passwords are stored hashed with PBKDF2; clearing or resetting sets a new hash.
- `ACC-R12` External identity providers (OIDC and friends) can authenticate users; a trusted provider email activates the account regardless of activation settings.
- `ACC-R13` User deletion is a soft delete (deleted flag); purging removes the account and its personal data permanently.
- `ACC-R14` Group membership is many-to-many; removing a user from a group removes the access derived through that group's roles.

**Stories:**
- `ACC-UC01` [P1] A visitor registers an account and activates it (ACC-R01, ACC-R02, ACC-R03, ACC-R04)
  - Given the registration form, when the user submits valid unique credentials, then an account is created with a private role
  - Given activation is enabled, when the account is created, then it stays inactive until the emailed token is used
  - Given an already taken email, when the user registers, then an error is shown and no account is created
- `ACC-UC02` [P1] An owner shares a history with another registered user (ACC-R05, ACC-R07, ACC-R14)
  - Given a history owned by user A, when A shares it with user B, then B can view it with the granted role
  - Given the share, when B is removed or the share is revoked, then B loses access
- `ACC-UC03` [P2] An admin creates a group, assigns roles and adds members (ACC-R05, ACC-R06, ACC-R14)
  - Given an admin, when a group is created with a role granting dataset access, then every member inherits that access
  - Given a private role, when the admin tries to assign it to the group, then the assignment is refused
- `ACC-UC04` [P2] A user resets a forgotten password (ACC-R10, ACC-R11)
  - Given a valid user, when a reset is requested, then a token is emailed that expires after 24 hours
  - Given an expired or used token, when the user submits it, then the reset is rejected

## histories (HIS) - History lifecycle - the container that groups datasets, collections, jobs and workflow runs for a user.
- **History**: id, user_id, name, slug, deleted, purged, archived, published, importable
- **HistoryAudit**: id, history_id, update_time
- **HistoryUserShareAssociation**: history_id, user_id
- States History: active -> archived -> active | active -> deleted -> purged
- `HIS-R01` A user can own multiple histories; each session has a current history used as the default target for new content.
- `HIS-R02` Switching the current history only changes the session context; it does not move or copy any data.
- `HIS-R03` Deleting a history soft-deletes it together with its datasets and collections; unfinished jobs are marked for deletion.
- `HIS-R04` Purging a history is irreversible and removes all its HDAs, collections and datasets including stored files.
- `HIS-R05` Archiving hides a history from default listings; restoring unarchives it, but an archived history that is also purged cannot be restored.
- `HIS-R06` Only the owner or a role with manage permission can delete, purge, rename or change sharing of a history.
- `HIS-R07` A history can be shared with selected users, published to a shareable slug, or marked importable for others to copy.
- `HIS-R08` Importing a history creates a brand-new history owned by the importer with its own datasets.
- `HIS-R09` Published histories get a unique slug that forms the public share URL.
- `HIS-R10` Users can rate histories; the average rating is exposed on the history.
- `HIS-R11` Every modification to a history is recorded in the history audit trail.
- `HIS-R12` An anonymous user has a single current history that cannot be deleted permanently.

**Stories:**
- `HIS-UC01` [P1] A user creates a history and runs their first analysis inside it (HIS-R01, HIS-R02, HIS-R03)
  - Given a logged-in user, when they create a history, then it becomes available as the current history
  - Given two histories, when the user switches current, then new datasets land in the newly current one
- `HIS-UC02` [P1] An owner shares a published history with a colleague (HIS-R06, HIS-R07, HIS-R09)
  - Given an owned history, when the owner publishes it, then it gets a unique slug visible to permitted viewers
  - Given a non-owner without a role, when they try to delete the history, then the action is refused
- `HIS-UC03` [P2] Another user imports a shared history (HIS-R07, HIS-R08)
  - Given an importable history, when a permitted user imports it, then a new history owned by them is created with copied datasets
- `HIS-UC04` [P2] An owner archives and later purges a history (HIS-R04, HIS-R05)
  - Given an archived history, when the owner restores it, then it reappears in the default listing
  - Given a purged history, when the owner tries to restore it, then the restore is refused

## datasets (DAT) - Datasets (HDA/LDDA) - uploaded or job-produced files with datatype, metadata, state and permissions.
- **Dataset**: id, uuid, state, external_filename, file_size, purged, deleted, datatype, hashes
- **HistoryDatasetAssociation**: id, history_id, dataset_id, hid, visible, deleted, purged
- **DatasetSource**: id, dataset_id, source_uri
- **DatasetHash**: id, dataset_id, hash_function, hash_value
- States Dataset: new -> upload -> queued -> running -> ok | empty | error | paused -> ok | setting_metadata -> ok | failed_metadata | deferred | discarded
- `DAT-R01` A newly created dataset starts in state new; uploads progress through upload, queued and running to a terminal state.
- `DAT-R02` Valid job inputs exclude datasets in error, discarded and failed_metadata states.
- `DAT-R03` A deferred dataset has no physical files until materialized for a job; a discarded dataset can never be materialized.
- `DAT-R04` Outputs of jobs that have not finished are not charged to user disk usage; they are charged when the job finishes.
- `DAT-R05` Deleting a dataset association is a soft delete; purging removes files from the object store permanently.
- `DAT-R06` After upload, the datatype is auto-detected from content; users may override the datatype and edit metadata.
- `DAT-R07` Datasets store hashes under multiple hash functions for identification and deduplication.
- `DAT-R08` A dataset's effective permissions come from dataset permissions when private, or from its containing library's permissions when in a library.
- `DAT-R09` Datatype and metadata changes are refused while a job is still producing the dataset.
- `DAT-R10` Deferred datasets can be used as job inputs; their data is fetched/materialized on demand at job runtime.
- `DAT-R11` Datasets support tags and free-form annotations visible to permitted viewers.
- `DAT-R12` Each dataset gets a UUID exposed in APIs and share links in addition to its numeric id.

**Stories:**
- `DAT-UC01` [P1] A user uploads a file and it becomes a usable dataset (DAT-R01, DAT-R06, DAT-R07)
  - Given the upload form, when the user submits a file, then a dataset is created, its datatype detected and hashes computed
  - Given a finished upload in state ok, when the user opens it, then content and metadata are viewable
- `DAT-UC02` [P1] A user runs a tool on a dataset and gets an output dataset (DAT-R02, DAT-R04, DAT-R10)
  - Given a dataset in state ok, when it is used as tool input, then the job runs and produces a new dataset
  - Given a job still running, when usage is calculated, then its unfinished outputs are not yet charged
- `DAT-UC03` [P2] A user edits metadata and datatype of a dataset (DAT-R06, DAT-R09)
  - Given a finished dataset, when the user changes the datatype, then subsequent tools see the new type
  - Given a dataset still being written by a job, when the user edits metadata, then the change is refused
- `DAT-UC04` [P2] An owner deletes and purges a dataset (DAT-R05, DAT-R08)
  - Given a dataset, when the owner deletes it, then it is hidden but recoverable until purge
  - Given a purged dataset, when a viewer opens it, then it is gone permanently

## collections (COL) - Dataset collections - typed groupings of datasets (lists, pairs, records, sample sheets) with population lifecycle.
- **DatasetCollection**: id, name, type, populated_state, populated_state_message, deleted, purged
- **DatasetCollectionElement**: id, dataset_collection_id, element_identifier, model
- **HistoryDatasetCollectionAssociation**: id, history_id, dataset_collection_id, hid, visible, deleted
- **Subcollection**: id, element_id, dataset_collection_id
- States DatasetCollection: new -> ok | failed
- `COL-R01` Every collection has a type (list, paired, paired_or_unpaired, record, sample_sheet) whose structure validates its elements.
- `COL-R02` A collection starts in populated_state new; population ends in ok or failed with a message.
- `COL-R03` Each element maps to one dataset and carries attributes validated against the collection type description.
- `COL-R04` Elements may contain nested subcollections whose structure is validated recursively.
- `COL-R05` A collection used as a job input is expanded so the tool runs once per element (or per declared mapping).
- `COL-R06` Job outputs can be directed into an existing collection or create a new collection automatically.
- `COL-R07` Implicit collections group the outputs of map-over jobs and are managed internally, not user-editable.
- `COL-R08` Deleting a collection soft-deletes it; purging removes member datasets according to dataset rules.
- `COL-R09` Collections support tags and annotations like other shareable items.
- `COL-R10` Collection contents can be streamed or downloaded as an archive respecting element order.

**Stories:**
- `COL-UC01` [P1] A user creates a list collection from existing datasets (COL-R01, COL-R03, COL-R02)
  - Given several datasets in a history, when the user creates a list collection, then elements reference them in order
  - Given an invalid element for the collection type, when added, then it is rejected
- `COL-UC02` [P1] A tool consumes a collection and produces outputs per element (COL-R02, COL-R05, COL-R06)
  - Given a populated collection, when used as tool input, then one job is created per element mapping
  - Given a collection output, when the job finishes, then elements land in the target collection
- `COL-UC03` [P2] A user builds a paired-end collection with subcollections (COL-R01, COL-R04, COL-R03)
  - Given forward and reverse datasets, when paired into a collection, then each element holds both via validated structure
- `COL-UC04` [P2] An owner deletes a collection (COL-R08)
  - Given a collection, when deleted, then it is hidden but member datasets remain governed by dataset rules

## tools-jobs (JOB) - Bioinformatics tools and the job execution engine - declarative tool definitions turned into stateful jobs.
- **Job**: id, tool_id, history_id, state, tool_state, user_id, dependencies
- **JobParameter**: id, job_id, name, value
- **Task**: id, job_id, state, exit_code
- **DynamicTool**: id, uuid, tool_id, active, user_id
- **ToolRequest**: id, tool_id, state, message
- States Job: new -> resubmitted | upload -> waiting -> queued -> running -> finishing -> ok | error | failed | paused -> ok | deleting -> deleted | stop -> stopped | skipped
- States ToolRequest: new -> submitted | failed
- `JOB-R01` Tools are defined declaratively (XML/YAML, CWL, bio.tools) declaring inputs, outputs, requirements and filters; they are loaded from configured sources.
- `JOB-R02` Running a tool creates a Job bound to a history with resolved parameters and input datasets; invalid parameters are rejected before submission.
- `JOB-R03` A job progresses through the persisted state machine; every transition is appended to job_state_history.
- `JOB-R04` A user can pause a running job and later resume it; outputs stay hidden until the job settles.
- `JOB-R05` A user can stop or delete a job; deletion marks the job deleted and its output datasets discarded or deleted.
- `JOB-R06` Job outputs are materialized as datasets or collection elements according to the tool's output definitions; output names must be unique per job.
- `JOB-R07` A job may declare dependencies on other jobs; it is not scheduled until dependencies reach a settled state.
- `JOB-R08` Post-job actions (metadata setting, failure injection) execute automatically when a job finishes.
- `JOB-R09` Dynamic tools can be created through the API by admins, or by permitted users as private unprivileged tools when enabled.
- `JOB-R10` Submitting a new tool to the tool shed creates a ToolRequest that moves from new to submitted or failed.
- `JOB-R11` Rerunning a job creates a new job with the same tool and parameters in the current history.
- `JOB-R12` Jobs can execute on pluggable destinations (local, cluster DRM, Kubernetes, cloud batch) behind a common runner contract.
- `JOB-R13` Numeric and text metrics are recorded per job and per task for observability.
- `JOB-R14` Map-over jobs expand a collection input into one task per element inside a single job.

**Stories:**
- `JOB-UC01` [P1] A user runs a tool on a dataset and watches the job (JOB-R01, JOB-R02, JOB-R03, JOB-R06)
  - Given a permitted tool and an ok dataset, when the user submits, then a job is created and queued
  - Given a finished job in state ok, when outputs are listed, then datasets appear in the history
- `JOB-UC02` [P1] A user pauses and resumes a running job (JOB-R03, JOB-R04)
  - Given a running job, when the user pauses it, then state becomes paused
  - Given a paused job, when the user resumes it, then it continues toward a settled state
- `JOB-UC03` [P2] A user stops a job and its outputs are discarded (JOB-R05, JOB-R07)
  - Given a running job, when the user deletes it, then state becomes deleting then deleted and outputs are discarded
  - Given a job with unfinished dependencies, when scheduled, then it waits until they settle
- `JOB-UC04` [P2] A permitted user creates a private dynamic tool (JOB-R09)
  - Given unprivileged tool creation is enabled, when the user creates a tool, then only they can see and run it

## workflows (WF) - Reusable workflows - DAGs of tool and subworkflow steps that run as tracked invocations.
- **StoredWorkflow**: id, name, user_id, deleted, published, importable
- **Workflow**: id, steps
- **WorkflowStep**: id, workflow_id, type, tool_id, when_expression, subworkflow_id
- **WorkflowStepInput**: id, workflow_step_id, name, merge_type, scatter_type
- **WorkflowStepConnection**: id, output_step_id, input_step_id
- **WorkflowInvocation**: id, workflow_id, history_id, state
- **WorkflowInvocationStep**: id, workflow_invocation_id, workflow_step_id, state
- States WorkflowInvocation: new -> requires_materialization -> ready -> scheduled -> completed | failed | cancelling -> cancelled
- States WorkflowInvocationStep: new -> ready -> scheduled
- `WF-R01` A workflow is a DAG of steps; each step is a tool or a subworkflow with typed inputs and outputs connected by explicit connections.
- `WF-R02` A step may carry a when expression that gates its execution on upstream results.
- `WF-R03` Stored workflows are owned, shareable, publishable and importable like histories; they get unique slugs when published.
- `WF-R04` Invoking a workflow creates a WorkflowInvocation bound to a history with resolved inputs and becomes ready for scheduling.
- `WF-R05` The scheduler iterates invocations; a step becomes ready when its input dependencies are satisfied.
- `WF-R06` Scatter and merge input types implement map-over, fanning a collection input out into parallel tasks.
- `WF-R07` An invocation completes when every step's jobs reach settled states; a step failure fails the invocation per configuration.
- `WF-R08` Workflow outputs (datasets, collections, parameter values) are collected and exposed per invocation.
- `WF-R09` A user can request cancellation; the invocation moves to cancelling then cancelled and unfinished jobs and subworkflows are cancelled.
- `WF-R10` Invocation state transitions never revert cancelling, cancelled or completed states.
- `WF-R11` Workflows can be imported/exported in multiple formats (GA, TRS, IWC manifest) with normalized step representations.
- `WF-R12` Subworkflow invocations are tracked; a parent invocation waits for its child invocation to complete.
- `WF-R13` Only the owner or permitted role can edit, delete or re-share a stored workflow.

**Stories:**
- `WF-UC01` [P1] A user builds a two-step workflow and runs it (WF-R01, WF-R03, WF-R04, WF-R05)
  - Given two tools, when the user connects output of step A to input of step B and saves, then a stored workflow exists
  - Given inputs provided, when the user invokes it, then an invocation is created and steps schedule in dependency order
- `WF-UC02` [P1] A user runs a map-over workflow over a collection (WF-R06, WF-R08)
  - Given a collection input with scatter, when invoked, then one branch runs per element
  - Given completion, when outputs are viewed, then merged results are collected as workflow outputs
- `WF-UC03` [P2] A user cancels a running invocation (WF-R09, WF-R10)
  - Given a running invocation, when the user cancels, then state becomes cancelling then cancelled and jobs are deleted
  - Given a completed invocation, when a late state update arrives, then it is not reverted
- `WF-UC04` [P2] A user shares an importable workflow with a colleague (WF-R03, WF-R11, WF-R13)
  - Given an owned workflow, when published, then others can import a copy they own
  - Given a non-owner without role, when editing, then the change is refused

## quotas (QUA) - Storage quotas - per-user and per-group byte limits enforced across quota sources backed by object stores.
- **Quota**: id, name, description, bytes, operation, quota_source_label, default, deleted
- **UserQuotaAssociation**: id, user_id, quota_id
- **GroupQuotaAssociation**: id, group_id, quota_id
- **DefaultQuotaAssociation**: id, type, quota_id
- **UserObjectstoreUsage**: id, user_id, object_store_id, disk_usage
- States Quota: active -> deleted -> purged
- `QUA-R01` A quota defines a byte amount; amount None or -1 means unlimited, and operations +, - and = adjust the stored bytes.
- `QUA-R02` Quotas are assigned to users and groups directly, and default quotas apply to registered or unregistered users.
- `QUA-R03` Every object store maps to a quota source label; usage is tracked per user per quota source.
- `QUA-R04` Disk usage counts non-purged datasets referenced by non-purged histories and not held in libraries.
- `QUA-R05` A storage operation that would push projected usage over the target quota is rejected with an error.
- `QUA-R06` Quotas are soft-deleted first and only purged afterwards; usage rows keep quota source labels for accounting.
- `QUA-R07` Moving a dataset between object stores with different quota sources relabels the quota usage accordingly.

**Stories:**
- `QUA-UC01` [P1] An admin creates a quota and assigns it to a user (QUA-R01, QUA-R02, QUA-R03)
  - Given an admin, when a quota of 10GB is created and assigned to a user, then that user's usage is capped at 10GB on the source
  - Given a quota with unlimited amount, when usage grows, then no limit is enforced
- `QUA-UC02` [P1] A user's upload would exceed the quota (QUA-R05, QUA-R04)
  - Given usage near the limit, when an upload would exceed it, then the operation fails with a quota error
  - Given datasets already in a library, when usage is computed, then they are not double counted
- `QUA-UC03` [P2] An admin deletes and purges a quota (QUA-R06)
  - Given a quota, when deleted, then it is hidden but restorable until purged

## Non-functional
- `NF01` All business state is persisted in a single relational database via SQLAlchemy ORM models with alembic migrations.
- `NF02` Deletion is uniformly soft via deleted/purged flags; listings and uniqueness filter on NOT deleted.
- `NF03` Authorization is role-based: every protected action checks the user's roles (direct or via groups) against the item's permitted actions.
- `NF04` Job and dataset lifecycle states are persisted enums; every state transition is recorded in job_state_history.
- `NF05` User disk usage counts only non-purged datasets referenced by non-purged histories and not held in libraries.
- `NF06` Quota checks compare projected usage (current + incoming) against the effective byte limit per quota source.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream galaxyproject/galaxy at commit 92da2033e01fdbd6934de4c269a07fac47551aeb on branch dev.
- `A02` Only core platform behavior is extracted; external integrations (tool shed registries, auth providers, remote file systems) are described at the contract level.
- `A03` The extraction covers the core platform scope; visualization authoring, the page editor and agent/chat features are excluded.

## Constraints
- **team**: Galaxy Project open-source community
- **deadline**: na: rolling community releases on the maintainer schedule
- **budget_monthly**: na: self-hosted Python application; compute cost depends on chosen job runners and object stores
- **infra_allowed**: ['single Linux host running the Galaxy Python web app', 'PostgreSQL or SQLite database via SQLAlchemy', 'Celery broker such as RabbitMQ or Redis', 'object store (local filesystem, S3-compatible or cloud storage) for datasets']
- **infra_forbidden**: ['mandatory shared multi-tenant clusters', 'mandatory Kubernetes-only job runners', 'proprietary database requirement']

## Technical plan
- **web**: Python web application (Galaxy) served by a WSGI server behind nginx
- **orm**: SQLAlchemy 2.0 models with alembic migrations on PostgreSQL or SQLite (NF01)
- **jobs**: Celery workers on an AMQP or Redis broker driving job state machine and workflow invocations
- **storage**: dataset bytes in a configured object store (local filesystem, S3-compatible or cloud) with per-user quota accounting
- **auth**: session or OIDC login with role/group-based authorization checked on every protected action (NF03)
- **frontend**: JavaScript SPA client served by the same application
- `D01` Persist all business state in a single relational database through SQLAlchemy ORM models with alembic migrations
  - because: NF01 mandates one relational store; JOB and HIS rules require transactional state transitions and history audit rows
  - rejected: document store or per-domain databases
  - accepted_loss: dataset bytes live outside the database, so integrity spans object store and DB
  - revisit_when: object counts or query patterns exceed what one relational schema serves well
- `D02` Use uniform soft-delete flags (deleted, purged) on histories, datasets and collections
  - because: NF02 and HIS/DAT rules filter on NOT deleted everywhere, enabling recovery and consistent listings
  - rejected: hard deletes with cascade
  - accepted_loss: storage grows until purge tasks reclaim space
  - revisit_when: purge workloads become a scaling problem
- `D03` Authorize every protected action through role and group associations evaluated per object
  - because: NF03 and ACC rules grant access only when a user's direct or group-derived role permits the action on that item
  - rejected: coarse per-history ACL lists only
  - accepted_loss: permission checks add a join-heavy query path on every request
  - revisit_when: authorization latency becomes measurable in production
- `D04` Execute tools and workflows asynchronously on Celery workers with a persisted job state machine
  - because: JOB rules require pause/resume, retries and state history; long bioinformatics jobs cannot run in-request
  - rejected: synchronous in-request execution or a custom scheduler
  - accepted_loss: job runner choice (local, DRM, cloud batch) is pluggable but each adds ops surface
  - revisit_when: a runner backend cannot honor the JOB state contract
- `D05` Define tools declaratively (XML/YAML, CWL, bio.tools) resolved through pluggable dependency resolvers
  - because: JOB-R01 keeps tool metadata versioned in the database so admins install and pin tools without code changes
  - rejected: hard-coded per-tool handlers
  - accepted_loss: tool resolution and conda/container dependency fetching is delegated to external resolvers
  - revisit_when: dependency resolution needs deeper platform integration

## Data model
- **User**: id, email, username, display_name, active, deleted, purged, disk_usage, external
  - user_id -> UserGroupAssociation (one-to-many)
  - user_id -> UserRoleAssociation (one-to-many)
  - user_id -> History (one-to-many)
- **Group**: id, name, deleted
  - group_id -> UserGroupAssociation (one-to-many)
  - group_id -> GroupRoleAssociation (one-to-many)
  - group_id -> GroupQuotaAssociation (one-to-many)
- **Role**: id, name, description, type
  - role_id -> UserRoleAssociation (one-to-many)
  - role_id -> GroupRoleAssociation (one-to-many)
- **UserGroupAssociation**: user_id, group_id
  - user_id -> User (many-to-one)
  - group_id -> Group (many-to-one)
- **UserRoleAssociation**: user_id, role_id
  - user_id -> User (many-to-one)
  - role_id -> Role (many-to-one)
- **GroupRoleAssociation**: group_id, role_id
  - group_id -> Group (many-to-one)
  - role_id -> Role (many-to-one)
- **History**: id, user_id, name, slug, deleted, purged, archived, published, importable
  - user_id -> User (many-to-one)
  - history_id -> HistoryDatasetAssociation (one-to-many)
  - history_id -> HistoryUserShareAssociation (one-to-many)
  - history_id -> HistoryDatasetCollectionAssociation (one-to-many)
  - history_id -> HistoryAudit (one-to-many)
  - history_id -> Job (one-to-many)
  - history_id -> WorkflowInvocation (one-to-many)
- **HistoryAudit**: id, history_id, update_time
  - history_id -> History (many-to-one)
- **HistoryUserShareAssociation**: history_id, user_id
  - history_id -> History (many-to-one)
  - user_id -> User (many-to-one)
- **Dataset**: id, uuid, state, external_filename, file_size, purged, deleted, datatype, hashes
  - dataset_id -> HistoryDatasetAssociation (one-to-many)
  - dataset_id -> DatasetSource (one-to-many)
  - dataset_id -> DatasetHash (one-to-many)
- **HistoryDatasetAssociation**: id, history_id, dataset_id, hid, visible, deleted, purged
  - history_id -> History (many-to-one)
  - dataset_id -> Dataset (many-to-one)
- **DatasetSource**: id, dataset_id, source_uri
  - dataset_id -> Dataset (many-to-one)
- **DatasetHash**: id, dataset_id, hash_function, hash_value
  - dataset_id -> Dataset (many-to-one)
- **DatasetCollection**: id, name, type, populated_state, populated_state_message, deleted, purged
  - dataset_collection_id -> DatasetCollectionElement (one-to-many)
  - dataset_collection_id -> HistoryDatasetCollectionAssociation (one-to-many)
  - dataset_collection_id -> Subcollection (one-to-many)
- **DatasetCollectionElement**: id, dataset_collection_id, element_identifier, model
  - dataset_collection_id -> DatasetCollection (many-to-one)
  - element_id -> Subcollection (one-to-many)
- **HistoryDatasetCollectionAssociation**: id, history_id, dataset_collection_id, hid, visible, deleted
  - history_id -> History (many-to-one)
  - dataset_collection_id -> DatasetCollection (many-to-one)
- **Subcollection**: id, element_id, dataset_collection_id
  - element_id -> DatasetCollectionElement (many-to-one)
  - dataset_collection_id -> DatasetCollection (many-to-one)
- **Quota**: id, name, description, bytes, operation, quota_source_label, default, deleted
  - quota_id -> UserQuotaAssociation (one-to-many)
  - quota_id -> GroupQuotaAssociation (one-to-many)
  - quota_id -> DefaultQuotaAssociation (one-to-many)
- **UserQuotaAssociation**: id, user_id, quota_id
  - user_id -> User (many-to-one)
  - quota_id -> Quota (many-to-one)
- **GroupQuotaAssociation**: id, group_id, quota_id
  - group_id -> Group (many-to-one)
  - quota_id -> Quota (many-to-one)
- **DefaultQuotaAssociation**: id, type, quota_id
  - quota_id -> Quota (many-to-one)
- **UserObjectstoreUsage**: id, user_id, object_store_id, disk_usage
  - user_id -> User (many-to-one)
- **Job**: id, tool_id, history_id, state, tool_state, user_id, dependencies
  - history_id -> History (many-to-one)
  - user_id -> User (many-to-one)
  - job_id -> JobParameter (one-to-many)
  - job_id -> Task (one-to-many)
- **JobParameter**: id, job_id, name, value
  - job_id -> Job (many-to-one)
- **Task**: id, job_id, state, exit_code
  - job_id -> Job (many-to-one)
- **DynamicTool**: id, uuid, tool_id, active, user_id
  - user_id -> User (many-to-one)
- **ToolRequest**: id, tool_id, state, message
  - tool_id -> DynamicTool (many-to-one)
- **StoredWorkflow**: id, name, user_id, deleted, published, importable
  - user_id -> User (many-to-one)
  - workflow_id -> Workflow (one-to-many)
- **Workflow**: id, steps
  - workflow_id -> WorkflowStep (one-to-many)
- **WorkflowStep**: id, workflow_id, type, tool_id, when_expression, subworkflow_id
  - workflow_id -> Workflow (many-to-one)
  - workflow_step_id -> WorkflowStepInput (one-to-many)
  - output_step_id -> WorkflowStepConnection (one-to-many)
- **WorkflowStepInput**: id, workflow_step_id, name, merge_type, scatter_type
  - workflow_step_id -> WorkflowStep (many-to-one)
- **WorkflowStepConnection**: id, output_step_id, input_step_id
  - output_step_id -> WorkflowStep (many-to-one)
  - input_step_id -> WorkflowStep (many-to-one)
- **WorkflowInvocation**: id, workflow_id, history_id, state
  - workflow_id -> Workflow (many-to-one)
  - history_id -> History (many-to-one)
  - workflow_invocation_id -> WorkflowInvocationStep (one-to-many)
- **WorkflowInvocationStep**: id, workflow_invocation_id, workflow_step_id, state
  - workflow_invocation_id -> WorkflowInvocation (many-to-one)
  - workflow_step_id -> WorkflowStep (many-to-one)

## Contracts
- Contract `analysis_ui` [screen] histories -> datasets -> tools-jobs -> workflows -> collections (HIS-R01, HIS-R02, DAT-R01, JOB-R02, WF-R04, COL-R01)
- Contract `job_execution` [job] tools-jobs -> datasets -> histories -> quotas (JOB-R01, JOB-R02, JOB-R03, JOB-R04, DAT-R01, DAT-R04, QUA-R04)
  - on_failure: failed jobs land in error state with job_state_history entries; outputs are not charged to disk usage until the job settles
- Contract `workflow_invocation` [job] workflows -> tools-jobs -> histories (WF-R01, WF-R02, WF-R03, WF-R04, HIS-R03)
  - on_failure: a failed or cancelled invocation marks its steps and the invocation failed; rerun creates a new invocation bound to the same history
- Contract `dataset_upload` [http] datasets -> histories -> quotas (DAT-R01, DAT-R03, DAT-R06, QUA-R03, QUA-R04)
- Contract `account_authz` [http] accounts -> histories -> datasets -> collections -> tools-jobs -> workflows -> quotas (ACC-R01, ACC-R02, ACC-R05, ACC-R07, ACC-R08, ACC-R14)

---
Gate status: OK
