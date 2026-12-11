# Spec (generated; do not edit)

**Event-sourced headless CMS where apps contain schemas, localized content items with custom status workflows, assets, automation rules and fine-grained per-app roles for users and API clients.**  (size L)

**Users:** admin: System administrator managing users, teams and restoring backups across all teams; team_owner: Team member holding the Owner app role with full permissions on the team's apps; editor: Contributor with Editor or custom role permissions scoped to specific apps; api_client: Machine identity authenticating with OAuth2 client credentials and an assigned app role; public: Anonymous or frontend client reading only published content and assets

**Scope:** apps with languages, settings, preview URLs, scripts and usage plans; app roles with wildcard permission sets assigned to contributors (users and API clients); OAuth2 clients with secrets, role assignment, rate/traffic limits and anonymous access flag; schemas with typed fields, field rules, localization partitioning, publish/unpublish lifecycle; content items with draft/published dual versions, custom status workflows, scheduling and validation; asset library with folders, tags, file versions, metadata extraction and referrer checks; rules engine with event, cron, manual and usage triggers executing flow action steps; event history, bulk jobs, backups, comments and notifications

**Out of scope:** the Angular admin frontend and content editor UI; database provider internals (MongoDB vs EF Core projections); extension action implementations (webhook, email, Kafka, Slack, script sandbox details); deployment, Kubernetes and hosting configuration; billing plan internals beyond the visible usage gates; GraphQL/OData query language details beyond access scoping

## access (ACC) - Identity, teams, app-scoped roles and OAuth2 clients that produce the wildcard permission sets enforced on every app command.
- **User**: id, email, displayName, isLocked, externalProvider
- **Team**: id, name, owners, contributors
- **App**: id, name, roles, clients, contributors
- **Role**: name, permissions, isDefault
- **Contributor**: id, role, isFrontend
- **AppClient**: name, secret, role, apiCallsLimit, apiTrafficLimit, allowAnonymous
- States Team: active -> deleted
- States User: active -> locked -> deleted
- `ACC-R01` Permissions are wildcard strings scoped per app such as squidex.apps.{app}.contents.read; a command guard requires the matching permission before executing.
- `ACC-R02` Every app ships default roles Owner, Reader, Editor and Developer with fixed permission sets; custom roles can be added, updated and deleted.
- `ACC-R03` Contributors map a user or client id to an app role; frontend contributors resolve roles through a separate frontend role set.
- `ACC-R04` App clients authenticate with OAuth2 client credentials using a name/secret pair; the secret can be regenerated and the client revoked.
- `ACC-R05` A client carries an assigned role plus optional API call and traffic limits and an allowAnonymous flag controlling public read access.
- `ACC-R06` Assigning a contributor is gated by the app plan's contributor limits.
- `ACC-R07` Teams own apps and members; team owners manage team settings, auth domains and plans.
- `ACC-R08` User login uses ASP.NET Identity password sign-in with lockout on failure and supports external OpenID Connect providers.
- `ACC-R09` Users can be invited into a team; invitations flow through the team contributor commands.
- `ACC-R10` Deleting a team or app cascades through event deleters that clean up dependent entities.

**Stories:**
- `ACC-UC01` [P1] Admin creates an app client for an integration (ACC-R04, ACC-R05)
  - Given app management permission, when a client is attached, then a name/secret pair with a role is created
  - Given a revoked client, when it authenticates, then access is denied
  - Given traffic limits configured, when the client exceeds them, then calls are rejected
- `ACC-UC02` [P1] Team owner assigns contributor roles (ACC-R02, ACC-R03, ACC-R06)
  - Given a contributor id, when it is assigned the Editor role, then its commands resolve Editor permissions
  - Given the plan's contributor limit is reached, when another is assigned, then the assignment is refused
- `ACC-UC03` [P1] User signs in with password or external provider (ACC-R08)
  - Given valid credentials, when the user signs in, then a session is issued
  - Given repeated failed logins, when lockout triggers, then further password attempts are refused until unlocked
- `ACC-UC04` [P2] Admin deletes a team (ACC-R10)
  - Given a team with apps, when it is deleted, then dependent entities are removed by deleters

## schemas (SCH) - Content schemas defining typed, optionally localized fields with validation rules, scripts and a publish/unpublish lifecycle that gates content editing.
- **Schema**: id, name, type, category, fields, isPublished, previewUrls, scripts, fieldRules
- **SchemaField**: id, name, type, properties, isHidden, isLocked, isDisabled, partitioning, nestedFields
- **FieldRule**: field, condition, action
- States Schema: draft -> published -> unpublished
- States SchemaField: active -> disabled | hidden | locked
- `SCH-R01` A schema owns an ordered field collection; fields can be added, updated, reordered, hidden, shown, locked, disabled, enabled and deleted.
- `SCH-R02` Fields carry typed properties including required, required-on-publish, create-only, search mode, editor hints and UI metadata.
- `SCH-R03` Field partitioning selects invariant or language storage so a field can hold per-language values.
- `SCH-R04` Field rules attach conditions and actions to fields for declarative behavior.
- `SCH-R05` Schema scripts and preview URLs are configurable per schema and run inside the scripting sandbox.
- `SCH-R06` A schema must be published before its contents can be managed through the public content APIs; unpublished schemas restrict content operations.
- `SCH-R07` Synchronizing a schema emits field add/update/delete events computed by diffing old and new definitions, optionally preserving fields and skipping recreation.
- `SCH-R08` Schema field names are validated and migrated by middleware when definitions change.
- `SCH-R09` Deleting a schema is guarded and cascades to its contents through deleters.
- `SCH-R10` Schema changes emit history events recording the actor and resulting schema state.

**Stories:**
- `SCH-UC01` [P1] Developer creates and publishes a schema (SCH-R01, SCH-R02, SCH-R06)
  - Given schema management permission, when a schema with fields is created, then it exists as draft
  - Given a published schema, when contents are created, then they validate against its fields
  - Given an unpublished schema, when public content APIs are called, then schema operations are restricted
- `SCH-UC02` [P1] Developer localizes a field per language (SCH-R03)
  - Given a language-partitioned field, when content is saved, then values are stored per language
  - Given an invariant field, when content is saved, then a single value is stored
- `SCH-UC03` [P2] Developer synchronizes an updated schema definition (SCH-R07, SCH-R08)
  - Given an existing schema, when a new definition is synchronized, then only diffed field events are raised
  - Given noFieldDeletion, when fields would be removed, then they are preserved

## contents (CNT) - Content items stored per schema with a current published version and an optional draft version, custom status workflows, scheduled status changes and schema-driven validation.
- **Content**: id, appId, schemaId, status, currentVersion, newVersion, scheduleJob, version
- **ContentVersion**: status, data
- **ContentData**: fields, fieldValues
- **Workflow**: name, initial, steps, schemaIds, validateOnPublish
- **WorkflowStep**: transitions, color, noUpdate, validate
- States Content: draft -> published -> archived | draft -> archived
- States ContentVersion: none -> draft -> published
- `CNT-R01` Each content item keeps a current published version and optionally a draft version; creating a draft copies current data into the new version.
- `CNT-R02` Status changes require the AppContentsChangeStatus permission unless scheduled or flagged to skip workflow checks.
- `CNT-R03` Status transitions are validated against the app's workflow definition; default workflow allows Draft to Published or Archived and Published to Draft or Archived.
- `CNT-R04` A content scheduled for a future status change stores a schedule job; the scheduled run reuses the recorded job id and skips re-validation of permission and workflow.
- `CNT-R05` Cancelling a pending schedule or editing content implicitly cancels the scheduled status change.
- `CNT-R06` Changing status to Published validates the editing data against schema rules including required-on-publish fields unless validation is disabled.
- `CNT-R07` Unpublishing or archiving a published content can check referrers so referenced content is not silently broken.
- `CNT-R08` Status change scripts may transform content data; resulting data cannot grant more permissions than the actor holds.
- `CNT-R09` Singleton schemas reject status changes that would violate single-instance semantics.
- `CNT-R10` Unique field values are validated across contents of the same app excluding the content being saved.
- `CNT-R11` Reference fields validate that targets exist and optionally require published status via mustBePublished.
- `CNT-R12` Bulk update commands run as jobs that iterate contents applying patch operations.
- `CNT-R13` Content queries default to published scope for frontend and anonymous clients; unpublished contents require explicit permission or headers.

**Stories:**
- `CNT-UC01` [P1] Editor creates and publishes content (CNT-R01, CNT-R03, CNT-R06, CNT-R10)
  - Given write permission, when an editor creates content, then a draft version is stored
  - Given a valid draft, when status changes to Published, then it becomes the current version
  - Given a duplicate unique value, when publishing, then validation fails
- `CNT-UC02` [P1] Editor schedules a future publish (CNT-R04, CNT-R05)
  - Given a future due time, when status change is requested, then a schedule job is stored
  - Given a schedule exists, when the content is edited, then the schedule is cancelled
  - Given the due time arrives, when the job runs, then the status change applies without re-checking workflow
- `CNT-UC03` [P1] Editor unpublishes referenced content (CNT-R07, CNT-R11)
  - Given published content referenced by others, when unpublish is requested with referrer check, then blockers are reported
  - Given a reference requiring published target, when the target is unpublished, then validation fails
- `CNT-UC04` [P2] Anonymous client reads published content (CNT-R13)
  - Given published content, when an anonymous client queries, then only published data is returned
  - Given unpublished content, when an anonymous client queries with default scope, then it is not returned

## assets (AST) - Asset library storing uploaded files with folders, tags, metadata extraction, file versioning, image processing and referrer-aware deletion.
- **Asset**: id, fileName, mimeType, fileSize, fileVersion, fileHash, slug, parentId, tags, metadata, isDeleted
- **AssetFolder**: id, name, parentId, isDeleted
- **AssetFile**: name, mimeType, size, hash
- States Asset: active -> deleted -> purged
- States AssetFolder: active -> deleted
- `AST-R01` Uploading an asset requires the AppAssetsUpload permission; replacing an existing asset's file via upsert still requires upload permission, not just update.
- `AST-R02` Each file replacement increments the asset's file version and updates mime type and size; identical file hash keeps the version stable.
- `AST-R03` Asset slug is derived from the file name and used for friendly URLs.
- `AST-R04` Assets live in a folder hierarchy; moving an asset validates the target folder exists.
- `AST-R05` Deleting an asset supports soft delete and permanent delete; referrer checks can block deletion when contents reference the asset.
- `AST-R06` Asset metadata is extracted by pluggable sources (image, SVG, file type, tags, FFmpeg) and stored on the asset.
- `AST-R07` Asset annotations update tags and metadata without replacing the file.
- `AST-R08` Asset folders support create, rename, move and delete with the same deleted-state semantics.
- `AST-R09` Bulk update commands process asset collections through jobs.
- `AST-R10` Asset queries resolve references and tags into enriched results for API consumers.

**Stories:**
- `AST-UC01` [P1] Editor uploads and organizes assets (AST-R01, AST-R03, AST-R04, AST-R06)
  - Given upload permission, when a file is uploaded, then an asset with slug, mime type and metadata is created
  - Given a folder target, when the asset is moved, then the folder must exist
  - Given a new file version, when it replaces the old, then fileVersion increments
- `AST-UC02` [P1] Editor deletes a referenced asset (AST-R05, AST-R07)
  - Given content referencing the asset, when delete runs with referrer check, then deletion reports the references
  - Given no references, when the asset is deleted, then it enters deleted state and can be purged
- `AST-UC03` [P2] Public client fetches an asset (AST-R06, AST-R10)
  - Given a stored asset, when its URL is requested, then metadata and tags are resolved in the response

## rules (RUL) - Automation rules engine where a trigger (content/asset/schema change, cron, manual, usage) enqueues a flow of action steps executed asynchronously per app.
- **Rule**: id, name, trigger, flow, isEnabled, appId
- **RuleTrigger**: type, schemaIds, schedule, condition
- **FlowDefinition**: steps, next
- **FlowStep**: type, action, next
- **RuleExecution**: id, ruleId, event, status, attempts
- States Rule: enabled -> disabled
- States RuleExecution: queued -> running -> succeeded | failed
- `RUL-R01` A rule combines a trigger with a flow definition; rules can be created, updated, enabled, disabled, triggered manually and deleted per app.
- `RUL-R02` Triggers cover content changed, asset changed, schema changed, comment, cron schedule, manual invocation and usage exceeded events.
- `RUL-R03` Cron triggers register scheduled jobs that emit trigger events on their timetable.
- `RUL-R04` Content changed triggers can be narrowed to specific schemas and event types such as created, updated, published or unpublished.
- `RUL-R05` When a trigger fires, matching enabled rules are enriched with the event context and enqueued for asynchronous execution.
- `RUL-R06` A flow definition chains action steps; each step type is provided by an extension such as webhook, email, script, create content, Slack or Kafka.
- `RUL-R07` Rule actions execute with the rule's configured parameters and can read the enriched event payload.
- `RUL-R08` Manual triggers let authorized users simulate a rule run against a chosen event.
- `RUL-R09` Rule executions are tracked with status and attempts so failures are visible and retryable.
- `RUL-R10` Usage triggers fire when app usage thresholds are exceeded, enabling quota reactions.

**Stories:**
- `RUL-UC01` [P1] Developer creates a webhook rule on content publish (RUL-R01, RUL-R04, RUL-R05, RUL-R06)
  - Given rule management permission, when a rule with content-changed trigger and webhook action is saved, then it is enabled
  - Given an entry is published, when the trigger fires, then the rule is enqueued with the enriched event
  - Given the rule is disabled, when the same event occurs, then no execution is enqueued
- `RUL-UC02` [P2] Developer schedules a cron rule (RUL-R03, RUL-R05)
  - Given a cron expression, when the rule is saved, then a scheduled job emits the trigger on timetable
  - Given the schedule fires, when execution runs, then the flow steps execute in order
- `RUL-UC03` [P2] Developer tests a rule manually (RUL-R08, RUL-R09)
  - Given a saved rule, when it is triggered manually with a simulated event, then an execution record is created
  - Given a failing action, when execution completes, then status and attempts reflect the failure

## operations (OPS) - Cross-cutting operational machinery: event history and audit, background jobs for bulk operations, backups and collaboration features like comments.
- **HistoryEvent**: id, appId, actor, action, resource, created, payload
- **Job**: id, type, status, progress, result
- **BackupJob**: id, appId, status, archiveUrl
- **Comment**: id, resource, text, author, resolved
- States Job: queued -> running -> completed | failed
- States BackupJob: pending -> running -> completed | failed
- `OPS-R01` Every domain mutation raises events that are stored in the event store and projected into read models for queries.
- `OPS-R02` App history records actor, action, resource and payload for auditing changes over time.
- `OPS-R03` Bulk operations such as bulk content update and bulk asset update run as background jobs with progress tracking instead of blocking the request.
- `OPS-R04` Job workers process queued jobs and expose status, progress and results to the client.
- `OPS-R05` Backups can be created per app and restored by administrators through the restore permission.
- `OPS-R06` Comments attach to app resources with text, author and resolved state for collaboration.
- `OPS-R07` Usage metrics per app feed plans and usage-exceeded rule triggers.
- `OPS-R08` Scheduled processes such as content scheduling and asset cleanup run periodically.

**Stories:**
- `OPS-UC01` [P1] Editor reviews app change history (OPS-R01, OPS-R02)
  - Given app history permission, when history is queried, then events with actor and payload are listed
  - Given a content update, when it executes, then a domain event is stored before projections update
- `OPS-UC02` [P1] Editor runs a bulk content update (OPS-R03, OPS-R04)
  - Given a bulk update command, when it is submitted, then a job is created and processed asynchronously
  - Given the job runs, when it completes, then progress and result are available
- `OPS-UC03` [P2] Admin restores an app backup (OPS-R05)
  - Given restore permission, when a backup is restored, then app data returns to the backed-up state
- `OPS-UC04` [P3] Editor comments on content (OPS-R06)
  - Given comment permission, when a comment is added, then it is stored with author and resource

## Non-functional
- `NF01` All domain state is event-sourced; every mutation raises domain events that are projected into read models.
- `NF02` Authorization uses wildcard permission strings checked server-side per command via operation guards.
- `NF03` Public and frontend API clients are restricted to published content and assets unless granted wider scope.
- `NF04` Content validation runs against schema rules, unique constraints and reference integrity before status changes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream Squidex/squidex at commit 0ac69639645b4cb4ead6969bf39bec40d988c497 on branch master, licensed MIT.
- `A02` Extension flow-step implementations under backend/extensions are treated as pluggable actions; only the rule trigger/flow contract is specified.
- `A03` Identity provider internals (OpenID Connect dynamic registration, external logins) are summarized by their observable auth outcomes.

## Constraints
- **team**: Squidex GmbH maintainers plus open-source contributors (MIT license)
- **deadline**: na: continuous open-source releases, no fixed deadline
- **budget_monthly**: na: self-hosted open-source; infrastructure budget belongs to each adopter
- **infra_allowed**: ['.NET runtime (ASP.NET Core)', 'MongoDB', 'PostgreSQL', 'MySQL', 'SQL Server', 'Elasticsearch or Meilisearch for full-text search', 'Redis for caching', 'S3-compatible or Azure Blob asset storage', 'Docker container image or Helm chart on Kubernetes']

## Technical plan
- **backend**: .NET / ASP.NET Core modular monolith (Squidex backend)
- **data**: MongoDB or EF Core relational provider (PostgreSQL, MySQL, SQL Server)
- **search**: Elasticsearch or Meilisearch for full-text search
- **cache**: Redis for caching and pub/sub
- **assets**: Pluggable IAssetManager: filesystem, Azure Blob or S3-compatible storage
- **scripting**: Jint JavaScript sandbox for schema scripts and rule flows
- **frontend**: Angular admin and content editor consuming the Management API
- `D01` Event-sourced core where every domain mutation raises events projected into read models
  - because: Gives full history, reliable projections and a single trigger source for rules and jobs (NF01, OPS-R01).
  - rejected: Direct CRUD persistence without an event log
  - accepted_loss: Read models are eventually consistent and projection failures need replay tooling
  - revisit_when: Projection lag or replay cost exceeds acceptable bounds at scale
- `D02` Support two persistence providers behind one domain model: MongoDB and EF Core relational stores
  - because: Self-hosters choose their database; document-style storage fits localized content while relational suits existing estates (A02).
  - rejected: Committing to a single database engine
  - accepted_loss: Every query must be expressed twice and provider-specific behavior is tested in CI
  - revisit_when: One provider is dropped upstream or a third becomes dominant
- `D03` Authorize with wildcard permission strings scoped per app, assigned to users and OAuth2 API clients via roles
  - because: Headless CMS clients need fine-grained, machine-checkable access without per-endpoint ACL tables (NF02, ACC-R01, ACC-R04).
  - rejected: Fixed user roles or resource-level ACL lists
  - accepted_loss: Permission strings are contractual; renaming them breaks integrations
  - revisit_when: Permission model needs resource-instance granularity
- `D04` Run schema scripts and rule flow steps inside a JavaScript sandbox (Jint) instead of compiled plugins
  - because: Tenants customize validation and automation without redeploying; sandboxing limits blast radius (SCH-R05, RUL-R06).
  - rejected: Compiled .NET extension assemblies for tenant scripts
  - accepted_loss: Sandboxed JS is slower than native code and cannot use full .NET APIs
  - revisit_when: Script workloads need native performance or richer APIs

## Data model
- **User**: id, email, displayName, isLocked, externalProvider
- **Team**: id, name, owners, contributors
  - contributors -> Contributor (one-to-many)
- **App**: id, name, roles, clients, contributors
  - contributors -> Contributor (one-to-many)
  - clients -> AppClient (one-to-many)
  - appId -> Content (one-to-many)
  - appId -> Rule (one-to-many)
  - appId -> HistoryEvent (one-to-many)
  - appId -> BackupJob (one-to-many)
- **Role**: name, permissions, isDefault
  - role -> Contributor (one-to-many)
  - role -> AppClient (one-to-many)
- **Contributor**: id, role, isFrontend
  - role -> Role (many-to-one)
- **AppClient**: name, secret, role, apiCallsLimit, apiTrafficLimit, allowAnonymous
  - role -> Role (many-to-one)
- **Asset**: id, fileName, mimeType, fileSize, fileVersion, fileHash, slug, parentId, tags, metadata, isDeleted
  - parentId -> AssetFolder (many-to-one)
- **AssetFolder**: id, name, parentId, isDeleted
  - parentId -> AssetFolder (many-to-one)
  - parentId -> Asset (one-to-many)
- **AssetFile**: name, mimeType, size, hash
- **Content**: id, appId, schemaId, status, currentVersion, newVersion, scheduleJob, version
  - appId -> App (many-to-one)
  - schemaId -> Schema (many-to-one)
- **ContentVersion**: status, data
  - data -> ContentData (one-to-one)
- **ContentData**: fields, fieldValues
- **Workflow**: name, initial, steps, schemaIds, validateOnPublish
  - steps -> WorkflowStep (one-to-many)
- **WorkflowStep**: transitions, color, noUpdate, validate
- **HistoryEvent**: id, appId, actor, action, resource, created, payload
  - appId -> App (many-to-one)
- **Job**: id, type, status, progress, result
- **BackupJob**: id, appId, status, archiveUrl
  - appId -> App (many-to-one)
- **Comment**: id, resource, text, author, resolved
- **Rule**: id, name, trigger, flow, isEnabled, appId
  - appId -> App (many-to-one)
  - trigger -> RuleTrigger (many-to-one)
  - flow -> FlowDefinition (many-to-one)
  - ruleId -> RuleExecution (one-to-many)
- **RuleTrigger**: type, schemaIds, schedule, condition
  - trigger -> Rule (one-to-many)
- **FlowDefinition**: steps, next
  - steps -> FlowStep (one-to-many)
- **FlowStep**: type, action, next
- **RuleExecution**: id, ruleId, event, status, attempts
  - ruleId -> Rule (many-to-one)
- **Schema**: id, name, type, category, fields, isPublished, previewUrls, scripts, fieldRules
  - fields -> SchemaField (one-to-many)
  - fieldRules -> FieldRule (one-to-many)
  - schemaId -> Content (one-to-many)
- **SchemaField**: id, name, type, properties, isHidden, isLocked, isDisabled, partitioning, nestedFields
- **FieldRule**: field, condition, action
  - fieldRules -> Schema (many-to-one)

## Contracts
- Contract `management-api` [http] access -> admin-console -> headless-frontend (O, A, u, t, h, 2,  , c, l, i, e, n, t,  , c, r, e, d, e, n, t, i, a, l, s,  , w, i, t, h,  , r, o, l, e,  , a, n, d,  , l, i, m, i, t, s,  , -, >,  , A, C, C, -, R, 0, 4, ,,  , A, C, C, -, R, 0, 5, ;,  , p, e, r, m, i, s, s, i, o, n,  , c, h, e, c, k, s,  , p, e, r,  , c, o, m, m, a, n, d,  , -, >,  , N, F, 0, 2, ,,  , A, C, C, -, R, 0, 1)
  - idempotency: Set-style commands are upsert by id; retries are safe (ACC-R03)
- Contract `published-content-api` [http] contents -> headless-frontend (p, u, b, l, i, s, h, e, d, -, s, c, o, p, e,  , d, e, f, a, u, l, t,  , f, o, r,  , p, u, b, l, i, c,  , c, l, i, e, n, t, s,  , -, >,  , C, N, T, -, R, 1, 3, ;,  , w, o, r, k, f, l, o, w, -, v, a, l, i, d, a, t, e, d,  , s, t, a, t, u, s,  , c, h, a, n, g, e, s,  , -, >,  , C, N, T, -, R, 0, 3, ,,  , C, N, T, -, R, 0, 6)
  - idempotency: GET reads are side-effect free; anonymous clients see only published content (CNT-R13, NF03)
- Contract `asset-delivery-api` [http] assets -> headless-frontend (u, p, l, o, a, d,  , p, e, r, m, i, s, s, i, o, n,  , a, n, d,  , v, e, r, s, i, o, n,  , i, n, c, r, e, m, e, n, t,  , -, >,  , A, S, T, -, R, 0, 1, ,,  , A, S, T, -, R, 0, 2, ;,  , r, e, f, e, r, r, e, r, -, c, h, e, c, k, e, d,  , d, e, l, e, t, e,  , -, >,  , A, S, T, -, R, 0, 5)
  - idempotency: Reads resolve slugs and tags into enriched results; writes are versioned by fileVersion (AST-R02, AST-R10)
- Contract `event-store-projections` [event] operations -> access -> schemas -> contents -> assets -> rules (e, v, e, n, t,  , s, t, o, r, e,  , p, l, u, s,  , r, e, a, d, -, m, o, d, e, l,  , p, r, o, j, e, c, t, i, o, n, s,  , -, >,  , O, P, S, -, R, 0, 1, ;,  , h, i, s, t, o, r, y,  , r, e, c, o, r, d, i, n, g,  , -, >,  , O, P, S, -, R, 0, 2)
  - idempotency: Each mutation raises one event with a unique id; projections are idempotent on replay (OPS-R01)
  - on_failure: Events are persisted before projection; failed projections are retried by projection workers
- Contract `background-jobs` [job] operations -> contents -> assets (j, o, b,  , l, i, f, e, c, y, c, l, e,  , a, n, d,  , v, i, s, i, b, i, l, i, t, y,  , -, >,  , O, P, S, -, R, 0, 4, ;,  , s, c, h, e, d, u, l, e, d,  , s, t, a, t, u, s,  , c, h, a, n, g, e, s,  , -, >,  , C, N, T, -, R, 0, 4)
  - idempotency: Bulk update jobs iterate items with patch operations and can be re-run safely (CNT-R12, AST-R09)
  - on_failure: Job ends in failed status with progress and result exposed; client can retry (OPS-R04)
- Contract `rule-flow-actions` [http] rules -> webhook-endpoints (t, r, i, g, g, e, r,  , e, n, r, i, c, h, m, e, n, t,  , a, n, d,  , f, l, o, w,  , s, t, e, p, s,  , -, >,  , R, U, L, -, R, 0, 5, ,,  , R, U, L, -, R, 0, 7, ;,  , m, a, n, u, a, l,  , s, i, m, u, l, a, t, i, o, n,  , -, >,  , R, U, L, -, R, 0, 8)
  - idempotency: Each rule execution is tracked with status and attempts so retries are observable (RUL-R09)

---
Gate status: OK
