# Spec (generated; do not edit)

**Serverless multi-tenant CMS platform composing a headless content API, a website builder, review workflows, a file manager and tenant-scoped identity and permissions.**  (size L)

**Users:** root_admin: Identity in the root tenant that creates, installs, enables and deletes child tenants; admin_user: Tenant identity holding full-access permissions that can manage models, pages, files and settings; editor: Tenant identity whose content access is scoped by group, model and entry-level permission sets; reviewer: Team member assigned to workflow review steps who approves, rejects or is reassigned reviews; api_key: Non-human identity authenticating with a wat_-prefixed token carrying an explicit permission set; public: Unauthenticated visitor consuming published content, layouts and public assets

**Scope:** headless CMS content model groups, models, fields and generated content APIs; content entries with revisions, publish/unpublish lifecycle, trash/restore, locking and singleton models; entry access control cascading group, model and entry permissions on rwd and publish axes; website builder pages, layouts, global components, variants, experiments and redirects on private CMS models; review workflows with steps, routing rules, assignments, publish rules and scheduled publishing; tenants, admin users, roles, teams, API keys and permission schemas; file manager with folders, multipart uploads, MIME validation, metadata and asset delivery; entry webhooks with signed deliveries, scheduled tasks, audit logs and notifications

**Out of scope:** React/Angular admin applications and website-builder frontends beyond their API behavior; AWS/Azure/GCP deployment internals and Pulumi infrastructure code; enterprise-only packages under enterprise/ directories that ship under separate licenses; AI features, MCP tooling and Okta/Auth0 IdP configuration details beyond identity resolution; import/export packaging and the tenant sync system internals; GraphQL schema generation details and storage-backend (DynamoDB/SQL/Elasticsearch) implementations

## cms (CMS) - Headless CMS that defines content model groups, models and fields, then serves generated content APIs over versioned entries with a publish lifecycle and layered access control.
- **ContentModelGroup**: id, name, slug, description, createdBy, createdOn
- **ContentModel**: modelId, singularApiName, pluralApiName, group, fields, layout, tags, titleFieldId, descriptionFieldId, imageFieldId, settings
- **ModelField**: id, fieldId, type, label, tags, validation, predefinedValues, settings
- **Entry**: id, entryId, modelId, version, status, locked, values, location, createdBy, savedBy, live
- **EntryRevision**: id, entryId, version, status, values, revisionDescription
- States Entry: draft -> published | unpublished -> trashed -> restored | deleted
- `CMS-R01` Entry access is checked at three levels — content model group, content model and entry — and an entry-level check fails if any of the three denies it.
- `CMS-R02` rwd letters gate read, write and delete while pw letters gate publish and unpublish as a separate permission axis.
- `CMS-R03` Permissions scoped to "own" limit access to model groups, models or entries created by the requesting identity.
- `CMS-R04` Entry access derives from permission triples (group, model, entry) sharing one role source; a role missing any level contributes no access for that entry.
- `CMS-R05` Full-access entry permission grants rwd plus publish and unpublish; otherwise access is the union of per-role access entries.
- `CMS-R06` Private models and their entries are excluded from public content API responses; only published revisions of public models are exposed anonymously.
- `CMS-R07` Reserved model ids contentModel, contentModels, contentModelGroup and contentModelGroups cannot be used for user-defined models.
- `CMS-R08` Singular and plural api names may not end with the reserved GraphQL suffixes Response, List, Meta, Input, Sorter or RefType.
- `CMS-R09` Regular models publish unless tagged $publishing:false; singleton models publish only when tagged $publishing:true.
- `CMS-R10` Publishing copies the chosen revision's values to the entry's live pointer and marks it published; unpublishing clears live state without deleting revisions.
- `CMS-R11` A locked revision rejects updates with a locked error; the exception is an untagged singleton's version 1 which stays editable.
- `CMS-R12` Creating an entry with a caller-supplied id that already exists fails even for deleted entries, unless authorization is disabled or the model is private without failIfExists.
- `CMS-R13` The unique field validator compares the value against other entries' latest revisions excluding the current entryId; empty values always pass.
- `CMS-R14` Entry update permission is evaluated against the pre-update entry so ownership meta fields like createdBy cannot be forged through input values.
- `CMS-R15` Deleting an entry moves it to the bin preserving the original folder id; restore returns it with its values intact.

**Stories:**
- `CMS-UC01` [P1] Admin creates a content model with fields and generates its API (CMS-R07, CMS-R08, CMS-R09)
  - Given a model id contentModel, when the admin saves it, then validation rejects the reserved id
  - Given an api name ending in List, when the admin saves, then validation rejects the suffix
  - Given a valid model, when it is created, then entries and revisions become available through the generated API
- `CMS-UC02` [P1] Editor creates and publishes an entry (CMS-R01, CMS-R02, CMS-R10, CMS-R13)
  - Given an editor without write permission on the model, when it creates an entry, then the request is rejected
  - Given write but no publish permission, when it publishes, then the request is rejected
  - Given a unique field value already used by another entry, when saving, then validation fails
  - Given publish permission, when publishing a revision, then it becomes the live published revision
- `CMS-UC03` [P1] Editor updates a locked revision (CMS-R11, CMS-R14)
  - Given a locked revision, when an update is attempted, then it fails with a locked error
  - Given write access only on own entries, when updating another user's entry, then access is denied
- `CMS-UC04` [P2] Admin deletes and restores an entry (CMS-R15)
  - Given an entry in a folder, when it is deleted, then it moves to the bin keeping its original folder id
  - Given a binned entry, when it is restored, then it returns with its values intact
- `CMS-UC05` [P2] Public visitor reads published content (CMS-R06)
  - Given a public model with a published entry, when an anonymous client queries it, then only the published revision is returned
  - Given a private model, when an anonymous client queries it, then nothing is returned

## website-builder (WB) - Website builder that stores pages, layouts, global components, variants, experiments and redirects as private headless CMS models, reusing the CMS entry revision and publish machinery.
- **WbPage**: id, entryId, location, status, version, locked, properties, metadata, bindings, elements, tenant
- **PageRevision**: id, entryId, version, status, title, values
- **Layout**: id, slug, properties, elements, bindings
- **GlobalComponent**: id, name, elements, language
- **Variant**: id, experimentId, name, status, properties, elements
- **Experiment**: id, name, status, variants
- **Redirect**: id, redirectFrom, redirectTo, redirectType, isEnabled
- States WbPage: draft -> published | unpublished -> trashed -> restored
- States Variant: draft -> ready
- States Experiment: draft -> running -> stopped | graduated
- `WB-R01` Pages, layouts, global components, variants, experiments and redirects are persisted as private CMS models so they inherit entry revisions, versioning and publish semantics.
- `WB-R02` A page carries a location path, status, version and locked flag plus content buckets properties, metadata, bindings, elements and extensions.
- `WB-R03` Creating a page revision copies a baseline revision and keeps its location while replacing the content snapshot.
- `WB-R04` Page publish and unpublish follow CMS publish rules; only the live revision is served by path.
- `WB-R05` Pages can be moved to a new path and translated; trashed pages are listed separately and can be restored.
- `WB-R06` Page reads require the page read permission and then an entry-level access check before data is returned.
- `WB-R07` Experiments move through draft, running, stopped and graduated; only a running experiment serves variants to visitors.
- `WB-R08` A variant is a complete content snapshot (properties, metadata, bindings, elements) with status draft or ready and is never itself a page revision.
- `WB-R09` Graduating a variant creates a new page revision from the baseline revision with the variant snapshot applied as the page content.
- `WB-R10` Layouts wrap page content and can be queried for usage before deletion.
- `WB-R11` Global components store reusable element documents per tenant and language and can be listed for a specific page.
- `WB-R12` Redirects map a from-path to a to-target with a redirect type and enabled flag; a folder must be empty before it can be deleted.
- `WB-R13` Scheduled publish guards apply to pages exactly as they do to CMS entries.

**Stories:**
- `WB-UC01` [P1] Editor creates, edits and publishes a page (WB-R02, WB-R03, WB-R04, WB-R06)
  - Given write permission on pages, when an editor saves a new revision, then a revision is created from the baseline
  - Given a caller without page read permission, when it fetches a page by path, then access is denied
  - Given publish permission, when the latest revision is published, then it becomes the live page served by path
- `WB-UC02` [P1] Admin runs an A/B experiment and graduates the winner (WB-R07, WB-R08, WB-R09)
  - Given a draft experiment, when it is started, then it becomes running and serves variants
  - Given a ready variant, when it is graduated, then a new page revision is created from the baseline with the variant content
  - Given a stopped experiment, when a visitor requests the path, then no variant is served
- `WB-UC03` [P2] Editor moves, translates and trashes pages (WB-R05)
  - Given a page, when it is moved, then its location path changes
  - Given a trashed page, when it is restored, then it returns to the page list
- `WB-UC04` [P2] Admin configures layouts, globals and redirects (WB-R10, WB-R11, WB-R12)
  - Given a layout in use, when usage is queried, then the referencing pages are reported
  - Given an enabled redirect, when the from-path is requested, then the visitor is sent to the target

## workflows (WF) - Review workflow engine that binds ordered steps to content namespaces, routes review assignments through conditional rules and gates publishing behind publish rules.
- **Workflow**: id, name, models, steps, createdBy, savedBy
- **WorkflowStep**: id, title, type, config, notifications
- **ReviewStepConfig**: teams, strategy, allowManualPick, rules
- **RoutingRule**: id, conditions, target
- **ReviewAssignment**: id, step, assignee, status, decidedBy
- States ReviewAssignment: pending -> approved | rejected -> reassigned
- `WF-R01` A workflow binds to exactly one namespace (content model) in v1 and is composed of ordered steps.
- `WF-R02` Step types are registered extensions; review and automation are the built-in step kinds.
- `WF-R03` A review step requires at least one team and an assignment config with strategy none, roundRobin or leastLoaded plus optional manual pick.
- `WF-R04` Routing rules are evaluated in order and the first match wins; conditions may target the requester user or team, a folder including descendants, or a model id.
- `WF-R05` A routing rule's team target must be one of the teams configured on its review step.
- `WF-R06` Publishing may be gated by publish rules: an approved-review rule requires an approved review and a scheduled-publish rule only runs when publishing immediately would be allowed.
- `WF-R07` Force-publish markers let immediate publish paths bypass the approved-review rule but never scheduled runs or workflow step runners.
- `WF-R08` Review assignments move through pending to approved or rejected and can be reassigned to another eligible reviewer.
- `WF-R09` Deleting an entry cancels its pending reviews so stale assignments cannot block or approve later.
- `WF-R10` Steps can declare notification transports such as e-mail that are notified on step events.
- `WF-R11` A workflow bypass service lets authorized flows skip workflow enforcement; per-user publishing overrides are resolved from workflow settings.

**Stories:**
- `WF-UC01` [P1] Editor submits an entry for review (WF-R01, WF-R03)
  - Given a workflow bound to the entry's model, when the editor submits, then the first review step creates assignments
  - Given a workflow bound to a different model, when the editor submits, then no workflow applies
- `WF-UC02` [P1] Reviewer approves a review step (WF-R04, WF-R05, WF-R08)
  - Given a pending assignment, when the assigned reviewer approves, then the step completes and routing advances
  - Given a rule targeting a team outside the step config, when the workflow is validated, then it is rejected
- `WF-UC03` [P1] Admin publishes under an approved-review publish rule (WF-R06, WF-R07)
  - Given an entry without an approved review, when publish is attempted, then the publish rule blocks it
  - Given a force-publish marker on an immediate publish path, when publishing, then the approved-review rule is bypassed
  - Given a scheduled publish run, when the marker is absent, then the scheduled run is still guarded
- `WF-UC04` [P2] Admin deletes an entry with pending reviews (WF-R09)
  - Given an entry with pending reviews, when it is deleted, then its reviews are cancelled

## access (ACC) - Tenant-scoped identity and authorization covering tenants, admin users, roles, teams, API keys and the permission model consumed by every feature.
- **Tenant**: id, name, parent, status, createdOn
- **AdminUser**: id, email, displayName, tenant, roles, teams, external
- **Role**: id, name, permissions, tenant
- **Team**: id, name, roles, tenant
- **ApiKey**: id, name, slug, token, permissions, createdBy, tenant
- States Tenant: active -> disabled -> deleted
- `ACC-R01` Every request resolves a tenant context and all tenant-owned data is stored and queried under that tenant's scope.
- `ACC-R02` The root tenant has no parent; a child tenant's parent is the tenant that creates it and each tenant gets its own installed data.
- `ACC-R03` Tenants can be enabled and disabled; deleting a tenant removes its entries through the standard entry lifecycle.
- `ACC-R04` Admin users belong to a tenant and carry id, email, displayName, roles and teams; users from external IdPs are flagged external.
- `ACC-R05` Roles hold permission sets and teams group users with roles that feed folder-level permissions.
- `ACC-R06` API keys authenticate with wat_-prefixed tokens resolved to an identity of type api-key carrying the key's stored permissions.
- `ACC-R07` Only identities with full access, or code running without authorization, may create or update API keys because a key can carry any permission.
- `ACC-R08` API key tokens are random server-generated secrets; reads return the token only to full-access identities and null it for everyone else.
- `ACC-R09` Self-hosted authentication issues JWT sessions on login and password reset delivers a code by email governed by password-reset policy.
- `ACC-R10` Permission checks cascade: a feature permission is required before entity-level checks, and denial returns a not-authorized error rather than partial data.

**Stories:**
- `ACC-UC01` [P1] Root admin creates and installs a child tenant (ACC-R02, ACC-R03)
  - Given the root tenant, when a child tenant is created, then it is parented to the creator and installed
  - Given a disabled tenant, when its context is used, then tenant operations are refused
- `ACC-UC02` [P1] Admin creates an API key for an integration (ACC-R06, ACC-R07, ACC-R08)
  - Given a non-full-access admin, when it creates an API key, then the request is rejected
  - Given full access, when a key is created, then a wat_-prefixed token is returned once
  - Given a reader without full access, when it lists keys, then tokens come back null
- `ACC-UC03` [P1] User logs in and resets password (ACC-R09)
  - Given valid credentials, when the user logs in, then a session identity is issued
  - Given a reset request, when the code is confirmed, then the password is updated per policy
- `ACC-UC04` [P2] Admin manages roles and teams for folder permissions (ACC-R05, ACC-R10)
  - Given a team with roles, when folder permissions are evaluated, then the team's role permissions apply
  - Given a caller lacking the feature permission, when it calls the endpoint, then access is denied before data loads

## files (FIL) - File manager and advanced content organization providing hierarchical folders shared by CMS entries, pages and files, plus uploads, MIME validation, metadata and asset delivery.
- **File**: id, key, name, type, size, tags, alt, title, meta, location
- **Folder**: id, title, slug, parentId, type, permissions
- **FileSettings**: srcPrefix, tenant
- **UploadSession**: id, key, parts
- States UploadSession: created -> uploading -> completed | aborted
- States Folder: active -> deleted
- `FIL-R01` Files are persisted through pluggable storage operations (object storage or disk) and served through asset delivery URLs built from the configured src prefix.
- `FIL-R02` Uploads support single-shot payload generation and multipart sessions created, written per part and completed.
- `FIL-R03` File metadata such as tags, alt text, title and extracted meta is stored with the record; tenant file settings define the public src prefix.
- `FIL-R04` Folders form a typed hierarchy with a parent; deleting a folder is refused while it still contains entries.
- `FIL-R05` Folder level permissions bind folders to users or teams with scoped access, restricting which identities can list and use folder contents.
- `FIL-R06` File records validate the MIME type against an allow list and reject unsupported types on write.
- `FIL-R07` Deleting a file removes both the storage object and the record; batch creation exists for importing multiple files.
- `FIL-R08` ACO folders are a shared model used to organize CMS entries, website builder pages and files under one hierarchy.
- `FIL-R09` Folder types scope which record kinds a folder may contain, enforced when entries are assigned.

**Stories:**
- `FIL-UC01` [P1] Editor uploads and manages files (FIL-R02, FIL-R03, FIL-R06)
  - Given a supported file type, when it is uploaded, then a file record with metadata is created
  - Given an unsupported MIME type, when the upload is attempted, then it is rejected
  - Given a large file, when multipart upload runs, then parts are written and the session is completed
- `FIL-UC02` [P1] Editor organizes content in folders with permissions (FIL-R04, FIL-R05, FIL-R08, FIL-R09)
  - Given a folder containing entries, when it is deleted, then the deletion is refused
  - Given folder permissions for a team, when a member outside the team lists it, then access is denied
  - Given a folder of one type, when an incompatible record is assigned, then it is rejected
- `FIL-UC03` [P2] Public visitor fetches an asset (FIL-R01, FIL-R03)
  - Given a stored file, when its delivery URL is requested, then the asset is served via the configured prefix

## operations (OPS) - Cross-cutting operational concerns: outgoing webhooks with signed retried deliveries, scheduled tasks, audit logs and notification transports.
- **Webhook**: id, name, url, topics, signingSecret, enabled
- **WebhookDelivery**: id, webhookId, topic, payload, status, attempts, responseTime
- **ScheduledTask**: id, type, payload, executeOn, status
- **AuditLogEntry**: id, action, actor, resource, before, after, createdOn
- States WebhookDelivery: pending -> delivered | failed
- States ScheduledTask: scheduled -> running -> completed | failed
- `OPS-R01` CMS and website-builder lifecycle events dispatch webhook topics such as cms.entry.<modelId>.published to subscribed endpoints.
- `OPS-R02` Webhook deliveries are POSTed with a signature computed from the webhook or global signing secret and the raw payload.
- `OPS-R03` Deliveries retry with exponential backoff honoring the Retry-After header on 429 and treat network errors, 429 and 5xx as retryable.
- `OPS-R04` Webhook delivery never follows redirects and records the final status, body excerpt, attempt count and response time as a delivery log.
- `OPS-R05` Scheduled tasks support delayed execution through a scheduler abstraction with cloud or standalone backends and are used for scheduled publishes.
- `OPS-R06` Scheduled publish runs are guarded by the same publish rules as immediate publishes.
- `OPS-R07` Audit log packages record administrative actions with actor, resource and before/after payloads for later query.
- `OPS-R08` Notification transports such as SMTP mailer deliver templated messages triggered by workflow steps and system events.

**Stories:**
- `OPS-UC01` [P1] Integration receives signed entry events (OPS-R01, OPS-R02, OPS-R03, OPS-R04)
  - Given a webhook subscribed to published topics, when an entry is published, then a signed POST is attempted
  - Given the endpoint returns 500, when delivery runs, then it retries with backoff and logs attempts
  - Given the endpoint responds with a redirect, when delivery runs, then the redirect is not followed
- `OPS-UC02` [P2] Editor schedules an entry publish (OPS-R05, OPS-R06)
  - Given a future publish time, when it is saved, then a scheduled task is created
  - Given a publish rule requiring approval, when the scheduled run executes without approval, then the publish is refused
- `OPS-UC03` [P3] Admin reviews audit trail (OPS-R07)
  - Given administrative actions, when the audit log is queried, then actor, resource and before/after are recorded

## Non-functional
- `NF01` Every request resolves a tenant context and all tenant data is read and written under that tenant scope.
- `NF02` Authorization is enforced server-side per resource and action; UI hiding is never the only control.
- `NF03` API key tokens are opaque server-generated wat_-prefixed secrets; reads of keys hide the token for non-full-access identities.
- `NF04` Webhook deliveries are signed with a per-webhook or global signing secret and retried with exponential backoff honoring Retry-After.
- `NF05` CMS and website-builder mutations emit before/after domain events so extensions, webhooks and audit can react or veto.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream webiny/webiny-js at commit 691775dd7039a043b2a937aad12d06e714fcc8e0 on branch next; packages under enterprise/ are excluded because they carry separate licenses.
- `A02` The older page-builder and form-builder products were superseded by api-website-builder and headless CMS in this version, so form submissions are treated as out of scope.
- `A03` Deployment-specific scheduler, storage and object-storage backends are abstracted; only their contracts are specified.

## Constraints
- **team**: na: upstream open-source project maintained by the Webiny team and community
- **deadline**: na: rolling upstream releases on branch next; no project deadline
- **budget_monthly**: na: open-source project without a project budget
- **infra_allowed**: ['AWS Lambda, DynamoDB, S3, OpenSearch or Elasticsearch, SQS/SNS', 'standalone Node.js runtime with PostgreSQL and local scheduler', 'Docker or Pulumi-provisioned AWS environments']
- **infra_forbidden**: ['relational-only persistence for the default AWS deployment']

## Technical plan
- **language**: TypeScript/Node.js packages under packages/ (api-*, app-*) composed at deploy time
- **api**: GraphQL API built on graphql-tools schema composition per feature package
- **compute**: AWS Lambda via api-composition-aws-* handlers or standalone Node.js via api-composition-standalone-*
- **data**: DynamoDB (api-*-ddb packages) or PostgreSQL (api-*-pg/sql packages) per deployment flavor
- **search**: OpenSearch/Elasticsearch indexers with dedicated sync task packages (api-sync-ddb-to-opensearch, api-headless-cms-ddb-es)
- **storage**: S3 object storage (api-file-manager-s3, api-object-storage-s3) or local disk in standalone
- **tasks**: background-tasks via SNS/SQS on AWS or the in-process scheduler in standalone (api-scheduler-aws/standalone)
- **tenancy**: tenant context resolved per request; all tenant data stored and queried under that scope (NF01)
- `D01` Package-per-feature architecture (api-headless-cms, api-website-builder, api-file-manager, api-aco) composed by webiny.config.* at deploy time
  - because: Features stay optional and independently versioned; upstream ships aws, ddb, pg, os and standalone composition variants
  - rejected: A single monolithic API package
  - accepted_loss: Cross-package contracts must be versioned and composition is non-trivial
  - revisit_when: The package count makes composition unmanageable
- `D02` Pluggable storage backends: DynamoDB or PostgreSQL selected per deployment
  - because: constraints.infra_allowed permits both; the AWS flavor defaults to DynamoDB while standalone/self-host uses SQL
  - rejected: A single mandated database engine for all deployments
  - accepted_loss: Query patterns must be expressed twice across ddb and sql packages
  - revisit_when: One backend clearly dominates usage
- `D03` Domain events are emitted before and after lifecycle mutations so extensions, webhooks and audit can react or veto
  - because: NF05: subscribers need both hooks to enforce workflow publish rules and audit trails
  - rejected: Direct webhook/audit calls inside each mutation
  - accepted_loss: Event consumers add coupling and can veto legitimate mutations
  - revisit_when: Event bus reliability becomes a bottleneck
- `D04` Webhook deliveries are signed POSTs retried with exponential backoff honoring Retry-After
  - because: NF04 and OPS-R03: receivers need verifiable, replay-safe deliveries without tight coupling
  - rejected: Fire-and-forget webhook calls
  - accepted_loss: Delivery log storage and retry scheduling cost
  - revisit_when: Receiver ecosystems standardize on a different delivery protocol
- `D05` Tenant isolation is enforced at the storage layer under a resolved tenant context
  - because: NF01 and ACC-R01: every tenant-owned read and write must be scoped or data leaks across tenants
  - rejected: Tenant checks only at the GraphQL resolver layer
  - accepted_loss: Storage APIs carry tenant keys on every call
  - revisit_when: A database-level row-security feature covers all backends

## Data model
- **Tenant**: id: string, name: string, parent: string, status: enum, createdOn: timestamp
  - tenant -> AdminUser (one-to-many)
  - tenant -> Role (one-to-many)
  - tenant -> Team (one-to-many)
  - tenant -> ApiKey (one-to-many)
  - tenant -> WbPage (one-to-many)
- **AdminUser**: id: string, email: string, displayName: string, tenant: string, roles: list, teams: list, external: boolean
  - tenant -> Tenant (many-to-one)
  - roles -> Role (many-to-many)
  - teams -> Team (many-to-many)
- **Role**: id: string, name: string, permissions: json, tenant: string
  - tenant -> Tenant (many-to-one)
- **Team**: id: string, name: string, roles: list, tenant: string
  - tenant -> Tenant (many-to-one)
  - roles -> Role (many-to-many)
- **ApiKey**: id: string, name: string, slug: string, token: string, permissions: json, createdBy: string, tenant: string
  - tenant -> Tenant (many-to-one)
  - createdBy -> AdminUser (many-to-one)
- **ContentModelGroup**: id: string, name: string, slug: string, description: string, createdBy: string, createdOn: timestamp
  - group -> ContentModel (one-to-many)
- **ContentModel**: modelId: string, singularApiName: string, pluralApiName: string, group: string, fields: list, layout: json, tags: list, titleFieldId: string, descriptionFieldId: string, imageFieldId: string, settings: json
  - group -> ContentModelGroup (many-to-one)
  - fields -> ModelField (one-to-many)
  - modelId -> Entry (one-to-many)
- **ModelField**: id: string, fieldId: string, type: string, label: string, tags: list, validation: json, predefinedValues: list, settings: json
- **Entry**: id: string, entryId: string, modelId: string, version: integer, status: enum, locked: boolean, values: json, location: json, createdBy: string, savedBy: string, live: json
  - modelId -> ContentModel (many-to-one)
  - entryId -> EntryRevision (one-to-many)
- **EntryRevision**: id: string, entryId: string, version: integer, status: enum, values: json, revisionDescription: string
  - entryId -> Entry (many-to-one)
- **File**: id: string, key: string, name: string, type: string, size: integer, tags: list, alt: string, title: string, meta: json, location: string
  - key -> UploadSession (one-to-one)
- **Folder**: id: string, title: string, slug: string, parentId: string, type: string, permissions: json
  - parentId -> Folder (many-to-one)
- **FileSettings**: srcPrefix: string, tenant: string
- **UploadSession**: id: string, key: string, parts: list
  - key -> File (many-to-one)
- **Webhook**: id: string, name: string, url: string, topics: list, signingSecret: string, enabled: boolean
  - webhookId -> WebhookDelivery (one-to-many)
- **WebhookDelivery**: id: string, webhookId: string, topic: string, payload: json, status: enum, attempts: integer, responseTime: integer
  - webhookId -> Webhook (many-to-one)
- **ScheduledTask**: id: string, type: string, payload: json, executeOn: timestamp, status: enum
- **AuditLogEntry**: id: string, action: string, actor: string, resource: string, before: json, after: json, createdOn: timestamp
- **WbPage**: id: string, entryId: string, location: string, status: enum, version: integer, locked: boolean, properties: json, metadata: json, bindings: json, elements: json, tenant: string
  - entryId -> Entry (many-to-one)
  - tenant -> Tenant (many-to-one)
  - entryId -> PageRevision (one-to-many)
- **PageRevision**: id: string, entryId: string, version: integer, status: enum, title: string, values: json
  - entryId -> WbPage (many-to-one)
- **Layout**: id: string, slug: string, properties: json, elements: json, bindings: json
- **GlobalComponent**: id: string, name: string, elements: json, language: string
- **Variant**: id: string, experimentId: string, name: string, status: enum, properties: json, elements: json
  - experimentId -> Experiment (many-to-one)
- **Experiment**: id: string, name: string, status: enum, variants: list
  - variants -> Variant (one-to-many)
- **Redirect**: id: string, redirectFrom: string, redirectTo: string, redirectType: enum, isEnabled: boolean
- **Workflow**: id: string, name: string, models: list, steps: list, createdBy: string, savedBy: string
  - steps -> WorkflowStep (one-to-many)
- **WorkflowStep**: id: string, title: string, type: string, config: ReviewStepConfig, notifications: list
  - config -> ReviewStepConfig (one-to-one)
  - step -> ReviewAssignment (one-to-many)
- **ReviewStepConfig**: teams: list, strategy: enum, allowManualPick: boolean, rules: list
- **RoutingRule**: id: string, conditions: json, target: string
- **ReviewAssignment**: id: string, step: string, assignee: string, status: enum, decidedBy: string
  - step -> WorkflowStep (many-to-one)
  - assignee -> AdminUser (many-to-one)

## Contracts
- Contract `graphql-management-api` [http] access -> webiny-admin-ui -> api-client (ACC-R01, ACC-R06, ACC-R07, ACC-R10)
  - idempotency: Reads are idempotent; mutations enforce tenant scope and permission cascade per request (ACC-R01, ACC-R10)
- Contract `content-crud-api` [http] cms -> webiny-admin-ui -> api-client (CMS-R01, CMS-R06, CMS-R10, CMS-R12, CMS-R15)
  - idempotency: Entry create/update/delete follow revision and publish lifecycle; deleted entries restore from bin (CMS-R10, CMS-R15)
- Contract `entry-domain-events` [event] cms -> operations -> workflows -> website-builder (OPS-R01, CMS-R10, WF-R06)
  - idempotency: Before/after events let consumers react or veto; consumers must tolerate replayed events (NF05)
  - on_failure: Event dispatch failures surface as mutation errors; webhook deliveries spawned by events retry independently (OPS-R03)
- Contract `webhook-delivery` [http] operations -> webhook-endpoint (OPS-R02, OPS-R03, OPS-R04)
  - idempotency: Deliveries are signed per webhook secret; receivers dedupe by delivery id (OPS-R02)
- Contract `scheduled-tasks` [job] operations -> cms -> website-builder (OPS-R05, OPS-R06, WB-R13)
  - idempotency: Scheduled publish runs are guarded by the same publish rules as immediate publishes (OPS-R06)
  - on_failure: Failed runs retry on the next scheduler tick; cloud backend uses SQS redrive, standalone re-queues in-process
- Contract `file-upload-api` [http] files -> webiny-admin-ui -> api-client (FIL-R02, FIL-R03, FIL-R06, FIL-R07)
  - idempotency: Multipart sessions resume per part; single-shot uploads are atomic per file record (FIL-R02)
- Contract `search-index-sync` [job] cms -> opensearch-cluster (CMS-R06)
  - idempotency: Index tasks are keyed by entry revision; replays converge to the latest indexed state
  - on_failure: Dedicated es-tasks packages retry failed index operations; reads fall back until sync completes
- Contract `workflow-review-flow` [event] workflows -> cms -> operations (WF-R04, WF-R06, WF-R08, WF-R09)
  - idempotency: Review assignments move pending->approved/rejected once; stale assignments are cancelled on entry delete (WF-R09)
  - on_failure: Rejected or expired reviews leave the entry unpublished; force-publish markers bypass only immediate paths (WF-R07)
- Contract `audit-and-notifications` [job] operations -> smtp-server (OPS-R07, OPS-R08, WF-R10)
  - idempotency: Audit entries are append-only; notification transports dedupe by step event
  - on_failure: Mailer failures retry through the scheduler; audit writes are transactional with the triggering mutation

---
Gate status: OK
