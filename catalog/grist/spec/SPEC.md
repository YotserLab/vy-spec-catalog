# Spec (generated; do not edit)

**Collaborative spreadsheet-database platform where documents hold relational tables with typed columns, formulas and per-row access rules.**  (size L)

**Users:** owner: User with full rights on an organization or document, can manage sharing, ACL rules and schema; editor: User or share-link visitor with edit rights on a document; can change records and, by default, schema; viewer: User or share-link visitor with read-only rights on a document; api_client: Integration calling the REST API with an API key or session token; form_visitor: Unauthenticated visitor submitting through a published form share; guest: Unverified role that only sees guest-visible pages of a shared document

**Scope:** document lifecycle, workspaces, access levels and share links; tables and columns metadata, column types and manual sort; record create, update, delete and upsert through the REST API and action bundles; formula columns, dependency-driven recalculation and trigger columns; granular access rules for tables, columns and schema edits

**Out of scope:** frontend UI rendering, widgets and layout editing details; billing, licensing, hosted edition features and cloud packaging; authentication providers detail (OAuth, SAML, SCIM, OIDC flows); external database sync and data-engineering connectors; assistant, AI features, and custom widget/plugin authoring; Grist Builder edition-only features not present in grist-core

## documents (DOC) - Document lifecycle inside a workspace with role-based access, share links and fork semantics.
- **Document**: id, workspace_id, url_id, access, removed_at, disabled_at, grace_period_start, trunk_id, options, usage
- **Workspace**: id, org_id, removed_at
- **Organization**: id, owner_id, name, host, permissions
- **Share**: id, key, link_id, doc_id, options
- States Document: active -> removed -> disabled
- States Workspace: active -> removed
- States Organization: active -> disabled
- `DOC-R01` Document access is resolved per user into one of owners, editors, viewers, guests or members; members behave as viewers for access purposes.
- `DOC-R02` Owners can delete (remove) a document; editors and viewers cannot remove it through the standard endpoints.
- `DOC-R03` A removed document sets removed_at and is excluded from normal listings; disabled documents set disabled_at and refuse access.
- `DOC-R04` Documents can be forked from a trunk document; the fork records the creator's access on the trunk as trunk access.
- `DOC-R05` Fork creation filters the copied document in place so the forking user only receives data they are allowed to see.
- `DOC-R06` A share is only usable when its options publish flag is true; unpublished shares are blocked.
- `DOC-R07` A published share linked to pages lets form visitors submit published form sections and read referenced columns, nothing more.
- `DOC-R08` Guest access exposes only pages marked for guests; the rest of the document remains hidden.
- `DOC-R09` Downloading a full document requires view rights, except that an owner may always download even a broken document.
- `DOC-R10` Comparing document versions or copying everything requires broad read rights because change calculation cannot factor granular ACL rules.
- `DOC-R11` Proposal endpoints let editors propose changes to documents they cannot directly edit; owners apply or reject proposals.
- `DOC-R12` Expensive document operations such as download, fork and force-reload are throttled per user to protect the server.
- `DOC-R13` Documents can be exported as CSV, TSV, DSV or XLSX by users with view access on the document.
- `DOC-R14` Every document belongs to a workspace inside an organization, and access is always evaluated within that scope.
- `DOC-R15` API access is authenticated per user through API keys or access tokens rather than anonymous calls.

**Stories:**
- `DOC-UC01` [P1] Editor opens a shared document and edits records (DOC-R01, DOC-R09)
  - Given a user with editors access, when they open the document, then they can read and edit records
  - Given a user with viewers access, when they try to apply a write action, then it is denied
- `DOC-UC02` [P1] Owner removes a document (DOC-R02, DOC-R03)
  - Given an owner, when they remove the document, then removed_at is set and it disappears from listings
  - Given a viewer, when they try to remove the document, then the request is denied
- `DOC-UC03` [P2] Viewer forks a document they can only partially see (DOC-R04, DOC-R05, DOC-R10)
  - Given a viewer with granular ACL restrictions, when they fork, then the fork contains only data the user may read
  - Given a user without broad read rights, when they request a version comparison, then a 403 is returned
- `DOC-UC04` [P2] Form visitor submits a published form (DOC-R06, DOC-R07)
  - Given a published share with a form page, when a visitor submits, then records are created in the target table
  - Given an unpublished share, when a visitor opens its link, then access is denied
- `DOC-UC05` [P3] Viewer exports a document (DOC-R13)
  - Given view access, when the user requests a CSV download, then the export is generated
  - Given no access, when the user requests a download, then it is denied

## tables (TBL) - Table and column schema metadata inside a document, including column types, positions and locks.
- **Table**: id, table_id, primary_view_id, on_demand, locked, summary_source_table
- **Column**: id, parent_id, col_id, type, is_formula, formula, label, widget_options, parent_pos
- **View**: id, name, type, layout_spec
- **ViewSection**: id, table_ref, title, filter_spec, share_options
- States Table: created -> renamed -> removed
- States Column: created -> renamed -> retyped -> removed
- States View: created -> removed
- `TBL-R01` Every table has a unique tableId within the document; new table identifiers are sanitized and suffixed to stay unique.
- `TBL-R02` Every user table gets an auto-added manualSort column at position zero that holds row ordering positions.
- `TBL-R03` Tables created via AddTable also receive a primary raw_data view and view sections for record display.
- `TBL-R04` New columns default to empty formula columns with type Any unless the table is on-demand, which defaults to data columns.
- `TBL-R05` Summary tables reject creation of non-formula columns because their columns are computed from a source table.
- `TBL-R06` Column identifiers within a table are sanitized and de-duplicated against the reserved id column.
- `TBL-R07` A locked table refuses direct user actions that modify it or its rows, unless the session bypasses locks or the action is an engine-created consequence.
- `TBL-R08` Only system sessions may change a table's locked flag; user actions setting locked are rejected.
- `TBL-R09` Structural metadata lives in hidden _grist_ tables (_grist_Tables, _grist_Tables_column, _grist_Views and sections) that users cannot modify directly without schema rights.
- `TBL-R10` Column types are drawn from a fixed set (Any, Text, Numeric, Int, Bool, Date, DateTime, Choice, ChoiceList, Ref, RefList, Attachments, and others) and conversions update dependent formulas.
- `TBL-R11` Table and column display labels default to their identifiers until a custom label is set.
- `TBL-R12` Hidden tables such as _grist_ metadata are excluded from normal table listings unless explicitly requested.

**Stories:**
- `TBL-UC01` [P1] Editor creates a table with columns via the API (TBL-R01, TBL-R02, TBL-R03, TBL-R04)
  - Given a new table, when it is created, then a manualSort column exists and a primary view is generated
  - Given a table on-demand, when a column is added, then it defaults to a data column not a formula column
- `TBL-UC02` [P1] Editor converts a column type (TBL-R10, TBL-R11)
  - Given a Text column, when it is converted to Numeric, then stored values are parsed to the new type
  - Given a column with a custom label, when its type changes, then the label is preserved
- `TBL-UC03` [P2] System locks a table against edits (TBL-R07, TBL-R08)
  - Given a locked table, when a user tries to update a record, then the action is rejected
  - Given a locked table, when a user tries to set the locked flag, then only system sessions may do so
- `TBL-UC04` [P2] Editor adds a column to a summary table (TBL-R05)
  - Given a summary table, when a non-formula column is added, then it is rejected
  - Given a summary table, when a formula column is added, then it is accepted

## records (REC) - Record-level data operations on document tables through the REST API and user-action bundles.
- **Table**: id, table_id, locked, on_demand
- **Record**: id, table_id, column_values
- **Attachment**: id, file_ident, file_name, file_size, time_deleted, time_uploaded
- States Record: created -> updated -> deleted
- States Attachment: uploaded -> used -> removed_unused -> deleted
- `REC-R01` Creating, updating and deleting records requires edit access on the document; read endpoints require at least view access.
- `REC-R02` Records are identified by an auto-increment id column that is reserved and cannot be used as a normal column id.
- `REC-R03` The records list endpoint returns records in record-oriented format and can include hidden columns only when requested.
- `REC-R04` The records list endpoint accepts filters and parameters via POST body so complex queries are not limited by URL length.
- `REC-R05` Upsert via PUT matches records by id; the onmany parameter controls duplicate matches with values first, none or all.
- `REC-R06` Upsert can be disabled per direction with noadd and noupdate query flags.
- `REC-R07` Bulk columnar data writes use parallel arrays of values keyed by column id; each column array must have the same length.
- `REC-R08` Values written to formula columns are rejected unless the column is a convertible empty formula column.
- `REC-R09` Cell values are type-checked against the column type; invalid values are rejected or converted per column rules.
- `REC-R10` Attachments are stored as files referenced by the _grist_Attachments metadata table; uploads return row ids of created attachment rows.
- `REC-R11` Deleting records removes their rows; dependent formulas and references are recalculated or nulled by the engine.
- `REC-R12` Record writes emit doc actions that are broadcast to connected clients for live collaboration.
- `REC-R13` Attachments may be stored inside the document or delegated to an external attachment store chosen by owners, with a configurable size threshold.
- `REC-R14` Unused attachment files can be purged by owners; attachment metadata rows track upload and deletion timestamps.
- `REC-R15` API failures are returned as structured errors carrying an HTTP status code and optional machine-readable detail codes.

**Stories:**
- `REC-UC01` [P1] Editor adds records via the records endpoint (REC-R01, REC-R02, REC-R07, REC-R12)
  - Given edit access, when records are posted, then new row ids are returned
  - Given a viewer, when records are posted, then the request is denied
- `REC-UC02` [P1] Editor upserts records by id (REC-R05, REC-R06)
  - Given an existing record id, when upsert runs with onmany=first, then the first match is updated
  - Given noadd=true, when upsert runs, then new records are not created
- `REC-UC03` [P2] Editor deletes records (REC-R01, REC-R11)
  - Given edit access, when record ids are deleted, then the rows are removed and formulas recompute
  - Given a locked table, when records are deleted, then the action is rejected
- `REC-UC04` [P2] Editor uploads an attachment (REC-R10)
  - Given edit access, when a file is uploaded, then _grist_Attachments rows are created and their ids returned
- `REC-UC05` [P3] Owner manages stored attachments (REC-R13, REC-R14)
  - Given attachments above the configured threshold, when stored, then they go to the external attachment store
  - Given unused attachment files, when the owner purges them, then the files are removed

## formulas (FRM) - Formula columns evaluated by the document engine, with dependency tracking, recalculation and trigger columns.
- **Column**: id, col_id, type, is_formula, formula, recalc_deps
- **Trigger**: id, table_ref, event_types, is_ready_col_ref, actions, condition, enabled
- **Validation**: id, formula, name, table_ref
- States Column: data -> formula -> data
- States Trigger: disabled -> enabled -> fired
- `FRM-R01` A formula column stores Python-expression source in its formula field and recomputes automatically when any referenced cell changes.
- `FRM-R02` Formula evaluation happens in a sandboxed Python engine; formulas cannot perform arbitrary host operations beyond the provided functions.
- `FRM-R03` Circular dependencies between formula cells are detected via the dependency graph and reported as errors instead of looping forever.
- `FRM-R04` The engine tracks a dependency graph of columns; clearing or changing a formula rebuilds its dependencies before recomputation.
- `FRM-R05` Formula evaluation errors are captured as cell-level error values so one bad formula does not corrupt the document.
- `FRM-R06` The REQUEST function lets formulas call external HTTP endpoints and the result is cached until inputs change.
- `FRM-R07` Values cannot be written directly into a column that has a non-empty formula; attempting to do so is rejected.
- `FRM-R08` Converting an empty formula column to a data column preserves values; converting a real formula column requires clearing the formula first.
- `FRM-R09` Summary tables compute columns by aggregating a source table; their formula columns inherit column identity from the source.
- `FRM-R10` Trigger columns and _grist_Triggers rows run configured actions when watched columns change and a condition is met.
- `FRM-R11` Recursion depth and iteration in formulas are bounded so a runaway formula cannot hang the document engine.
- `FRM-R12` Formula columns of type Any default sensibly but a declared type constrains the result and drives parsing.
- `FRM-R13` The ad-hoc SQL endpoint accepts only SELECT statements; statements that modify data are not supported.

**Stories:**
- `FRM-UC01` [P1] Editor sets a formula column that sums another column (FRM-R01, FRM-R02, FRM-R04, FRM-R05)
  - Given a Numeric column, when a formula references it, then editing the source cell recomputes the formula cell
  - Given a formula that raises an error, when it is evaluated, then the cell shows an error value and other cells still compute
- `FRM-UC02` [P1] Editor creates a circular reference accidentally (FRM-R03, FRM-R05)
  - Given column A referencing column B and B referencing A, when recalculation runs, then a circular dependency error is reported
- `FRM-UC03` [P2] Editor configures a trigger on record changes (FRM-R10)
  - Given a trigger watching a column, when the column changes and the condition holds, then the configured actions run
  - Given a disabled trigger, when the watched column changes, then nothing runs
- `FRM-UC04` [P2] Editor converts a formula column to a data column (FRM-R07, FRM-R08)
  - Given a column with a real formula, when a value is written to it, then the write is rejected
  - Given an empty formula column, when converted to data, then manual values can be stored

## acl (ACL) - Granular access rules that restrict table, column and schema access per user inside a document.
- **ACLResource**: id, table_id, col_ids
- **ACLRule**: id, resource, permissions, principals, acl_formula, acl_column, rule_pos, memo
- **ACLPrincipal**: id, type, user_email, user_name, group_name
- **ACLMembership**: id, parent, child
- States ACLRule: created -> evaluated -> removed
- `ACL-R01` Access rules live in _grist_ACLResources and _grist_ACLRules metadata tables scoped to tables and column sets.
- `ACL-R02` Each rule has a predicate formula evaluated per user and optionally per row; the last matching empty-formula rule is the default.
- `ACL-R03` Permissions are expressed as read, create, update, delete and schemaEdit bits with allow, deny or mixed outcomes.
- `ACL-R04` A default rule set grants full access to owners and editors, read-only to viewers, and nothing to everyone else.
- `ACL-R05` Column-level rules can restrict read or update on individual columns even when table access is granted.
- `ACL-R06` Schema edit is itself a permission bit, so editors can be denied structural changes while keeping data access.
- `ACL-R07` Denied access can carry a reason or remedy memo explaining which rule blocked the action.
- `ACL-R08` Rules referencing special tables such as ACL metadata, shares and syncs get structural protection so users cannot weaken their own restrictions.
- `ACL-R09` Share-link and form access is translated into generated ACL rules limiting visitors to published form columns and record creation.
- `ACL-R10` Guest and member roles are mapped to viewer-equivalent effective access before rules are evaluated.
- `ACL-R11` Permission evaluation without a specific row can return mixed or mixedColumns, letting the system hide columns while still filtering rows.
- `ACL-R12` Users with granular access cannot use special actions such as init-new-doc or raw doc replace that would bypass rule evaluation.

**Stories:**
- `ACL-UC01` [P1] Owner restricts a table to a subset of rows per user (ACL-R01, ACL-R02, ACL-R03, ACL-R10)
  - Given a rule predicate on user attributes, when a viewer lists records, then only matching rows are visible
  - Given a viewer outside the predicate, when they request the table, then access is denied or filtered
- `ACL-UC02` [P1] Owner hides a sensitive column from editors (ACL-R05, ACL-R11)
  - Given a column rule denying read, when an editor fetches records, then the column is omitted or masked
  - Given a column rule denying update, when an editor writes the column, then the write is rejected
- `ACL-UC03` [P2] Visitor submits through a published form share (ACL-R09, ACL-R12)
  - Given a published form share, when a visitor submits, then only the form's target table accepts the create
  - Given a visitor, when they try a privileged doc action, then it is rejected
- `ACL-UC04` [P2] Denied user sees why access failed (ACL-R07)
  - Given a denying rule with a memo, when access is refused, then the response carries the reason or remedy text

## Non-functional
- `NF01` User actions applied to a document are serialized through a per-document mutex so bundles never interleave.
- `NF02` Document API usage is rate-limited by per-day, per-hour and per-minute buckets that refill progressively after a burst.
- `NF03` Formula recalculation is bounded; the engine raises an error instead of looping when it stops making progress.
- `NF04` Formula evaluation errors are stored as cell-level error results rather than aborting the document.
- `NF05` Document downloads, forks and expensive operations are throttled per user to protect server resources.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f0f6347 on main; coverage is partial and centered on documents, tables, columns, formulas, records and ACL rules.
- `A02` gen-server (TypeORM home database) entities are treated as the source for users, organizations, workspaces and shares.
- `A03` The Python sandbox (sandbox/grist) is the source for formula evaluation and user-action semantics.

## Constraints
- **team**: gristlabs/grist-core maintainers plus community contributors
- **deadline**: na: upstream follows a rolling release cadence with no fixed deadline
- **budget_monthly**: na: open-source project without a hosting budget
- **infra_allowed**: ['Node.js/TypeScript server monorepo (app/server, app/common, app/gen-server)', 'SQLite files for documents and the home database', 'Python sandbox process for formula evaluation', 'optional Redis and optional PostgreSQL or MySQL home database']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **backend**: Node.js/TypeScript monorepo: app/server document engine, app/common, app/gen-server home database
- **database**: SQLite files per document plus a TypeORM home database (SQLite default, PostgreSQL/MySQL optional)
- **formula_engine**: Python sandbox process evaluating user formulas
- **realtime**: websocket doc actions broadcast to connected clients
- **api**: Express REST API plus action-bundle endpoints
- **caching**: optional Redis for caching and pub/sub
- `D01` Store each document as a self-contained SQLite file (.grist)
  - because: documents stay portable, forkable and downloadable as single files, and per-document storage isolates collaborative edits
  - rejected: one shared relational store for all document data
  - accepted_loss: cross-document queries are not possible and large docs stress single-file storage
  - revisit_when: when deployments need document sharding or cross-doc relational queries
- `D02` Evaluate formulas in a sandboxed Python engine instead of the Node server
  - because: FRM-R02 requires user formulas to run without arbitrary host operations; the Python sandbox provides the function library and isolation
  - rejected: evaluating formulas inside the Node/TypeScript server
  - accepted_loss: an extra process per sandboxed evaluation and Python dependency in the image
  - revisit_when: na: sandbox isolation is the shipped security boundary
- `D03` Serialize user actions per document through a mutex so action bundles never interleave
  - because: NF01 guarantees deterministic doc state under concurrent edits; REC-R12 then broadcasts resulting doc actions to clients
  - rejected: applying concurrent bundles without ordering
  - accepted_loss: throughput per document is bounded by serialized application
  - revisit_when: when a document workload needs finer-grained concurrency than per-document serialization
- `D04` Keep structural metadata in hidden _grist_ tables inside each document
  - because: TBL-R09 and ACL-R01 colocate schema and ACL metadata with the data they govern, keeping documents self-describing
  - rejected: storing table/column metadata only in the home database
  - accepted_loss: metadata tables consume document space and need protection rules
  - revisit_when: na: metadata colocation is core to the document format

## Data model
- **Document**: id, workspace_id, url_id, access, removed_at, disabled_at, grace_period_start, trunk_id, options, usage
  - workspace_id -> Workspace (many-to-one)
  - doc_id -> Share (one-to-many)
- **Workspace**: id, org_id, removed_at
  - org_id -> Organization (many-to-one)
- **Organization**: id, owner_id, name, host, permissions
- **Share**: id, key, link_id, doc_id, options
  - doc_id -> Document (many-to-one)
- **Table**: id, table_id, locked, on_demand
  - table_id -> Record (one-to-many)
  - table_ref -> ViewSection (one-to-many)
  - table_ref -> Trigger (one-to-many)
  - table_ref -> Validation (one-to-many)
  - table_id -> ACLResource (one-to-many)
- **Column**: id, col_id, type, is_formula, formula, recalc_deps
- **View**: id, name, type, layout_spec
- **ViewSection**: id, table_ref, title, filter_spec, share_options
  - table_ref -> Table (many-to-one)
- **Record**: id, table_id, column_values
  - table_id -> Table (many-to-one)
- **Attachment**: id, file_ident, file_name, file_size, time_deleted, time_uploaded
- **Trigger**: id, table_ref, event_types, is_ready_col_ref, actions, condition, enabled
  - table_ref -> Table (many-to-one)
- **Validation**: id, formula, name, table_ref
  - table_ref -> Table (many-to-one)
- **ACLResource**: id, table_id, col_ids
  - table_id -> Table (many-to-one)
  - col_ids -> Column (many-to-many)
  - resource -> ACLRule (one-to-many)
- **ACLRule**: id, resource, permissions, principals, acl_formula, acl_column, rule_pos, memo
  - resource -> ACLResource (many-to-one)
  - principals -> ACLPrincipal (many-to-many)
- **ACLPrincipal**: id, type, user_email, user_name, group_name
  - parent -> ACLMembership (one-to-many)
- **ACLMembership**: id, parent, child
  - parent -> ACLPrincipal (many-to-one)
  - child -> ACLPrincipal (many-to-one)

## Contracts
- Contract `document_api` [http] documents -> REST API client (DOC-R15, REC-R01, REC-R05, REC-R15)
  - idempotency: record writes support upsert matched by id; structured errors carry HTTP status and detail codes
- Contract `doc_action_broadcast` [event] records -> connected Grist clients (REC-R12, NF01)
  - idempotency: actions are persisted in the document, so replaying them reproduces the same state
  - on_failure: a disconnected client reloads document state on reconnect instead of receiving missed actions
- Contract `formula_evaluation` [job] formulas -> records (FRM-R01, FRM-R03, FRM-R04, FRM-R05, NF03, NF04)
  - idempotency: recalculation is dependency-driven; clearing or changing a formula rebuilds dependencies before recomputing
  - on_failure: evaluation errors are stored as cell-level error results and circular dependencies are reported, never looped
- Contract `formula_request` [http] formulas -> external HTTP endpoint (FRM-R06)
  - idempotency: REQUEST results are cached until the formula inputs change
- Contract `acl_evaluation` [job] acl -> records -> documents (ACL-R02, ACL-R03, ACL-R07, ACL-R11)
  - idempotency: rules evaluate deterministically per user and row; the last matching default rule wins
  - on_failure: denied access returns a reason or remedy memo identifying the blocking rule
- Contract `attachment_storage` [http] records -> external attachment store (REC-R10, REC-R13, REC-R14)
  - idempotency: uploads return row ids of created attachment rows; purge removes unused files tracked by metadata timestamps

---
Gate status: OK
