# Spec (generated; do not edit)

**Self-hosted ODK data collection server: projects group form definitions, field staff submit XML data, managers review submissions and manage dataset entities.**  (size L)

**Users:** project_manager: Actor holding the manager role on a project; full lifecycle control over forms, submissions, datasets and assignments; data_collector: Actor holding the formfill (data collector) role; can list/open forms and create submissions only; project_viewer: Actor holding the viewer role; read-only access to forms, submissions and datasets; public_form_user: Anonymous actor reaching a form through a public link or draft test token; system_admin: Server-level operator using CLI and OIDC configuration outside project roles

**Scope:** project lifecycle including managed form encryption keys; form definitions with draft/published versioning, publish notes and form states; submission intake via OpenRosa and REST with versioned edit history, review states and attachments; datasets and entities with typed properties, optimistic conflicts, bulk operations and approval workflow; role-based access control via roles, assignments on actees and public links; data outputs: CSV/Briefcase export, OData API and form attachments

**Out of scope:** user account provisioning, passwords, sessions and OIDC provider configuration details; the central-frontend web UI and Enketo webform rendering internals; XLSForm to XML conversion (pyxform-http external service); email transport internals and analytics aggregation details; geo extraction pipeline internals and backup/restore CLI tooling

## projects (PRJ) - Top-level container that groups forms, datasets, assignments and an optional managed encryption key for a data collection campaign.
- **Project**: id, name, description, archived, acteeId, keyId, createdAt, updatedAt, deletedAt
- **ProjectKey**: id, projectId, publicKey, passphraseProtected, hint
- States Project: active -> archived | active -> soft-deleted
- `PRJ-R01` Creating a project requires the project.create verb evaluated against the global project species, not against an existing project.
- `PRJ-R02` Reading, updating or deleting a project requires the corresponding verb (project.read/update/delete) granted on that project's actee.
- `PRJ-R03` Deleting a project is a soft delete that sets deletedAt; the project disappears from listings but data remains restorable at the storage level.
- `PRJ-R04` A project may be flagged archived; archived is a writable boolean that does not by itself block form or submission operations.
- `PRJ-R05` Setting a managed encryption key on a project stores a passphrase-protected key with an optional hint and clears all draft submissions of the project plus obsolete unencrypted draft form defs.
- `PRJ-R06` A project may hold at most one managed key; forms without their own embedded public key get the project key injected at intake.
- `PRJ-R07` The bulk project update (PUT) may update the project and per-form flags plus assignments, but cannot add or remove forms and rejects duplicate xmlFormId values.
- `PRJ-R08` Listing projects returns only projects where the actor holds at least one verb; extended listings can embed counts of forms, app users, datasets and last activity.
- `PRJ-R09` Every mutating project action is recorded in the audit log against the project actee.
- `PRJ-R10` Project updates only write fields declared writable on the frame (name, description, archived); other attributes in the payload are ignored.

**Stories:**
- `PRJ-UC01` [P1] Manager creates a project to host a data collection campaign (PRJ-R01, PRJ-R02)
  - Given an actor with project.create on the project species, when they POST a project with a name, then the project is created
  - Given an actor without project.create, when they POST a project, then the request is rejected with insufficient rights
- `PRJ-UC02` [P1] Manager enables managed encryption for a project (PRJ-R05, PRJ-R06)
  - Given a project with forms and draft submissions, when the manager sets a managed key, then draft submissions are cleared and new form uploads get the key injected
- `PRJ-UC03` [P2] Manager bulk-updates project forms and assignments in one call (PRJ-R07)
  - Given a project with two forms, when PUT lists a different number of forms or a duplicate xmlFormId, then the request is rejected
- `PRJ-UC04` [P2] Manager deletes a project (PRJ-R03, PRJ-R09)
  - Given a project with submissions, when the manager deletes it, then the project is soft-deleted and hidden from listings with an audit entry

## forms (FRM) - Form definitions as XML/XLSForm uploads with draft and published versions, lifecycle states, attachments and publish notes.
- **Form**: id, xmlFormId, state, projectId, currentDefId, draftDefId, enketoId, enketoOnceId, acteeId, webformsEnabled, autosaveEnabled, createdAt, updatedAt, deletedAt
- **FormDef**: id, formId, keyId, version, hash, sha, sha256, draftToken, enketoId, createdAt, publishedAt, xlsBlobId, name, schemaId
- **FormField**: id, formId, schemaId, path, name, type, binary, order, selectMultiple
- **FormAttachment**: id, formDefId, name, blobId, datasetId, type
- States Form: open -> closing -> closed ; any -> soft-deleted (deletedAt)
- States FormDef: draft (publishedAt null) -> published
- `FRM-R01` A form is uniquely identified per project by (projectId, xmlFormId) and each published version additionally by the form def version string.
- `FRM-R02` Uploading a form parses the XML to extract xmlFormId from the model instance id, version, title and optional base64RsaPublicKey; a missing or blank xmlFormId is rejected.
- `FRM-R03` An xmlFormId ending in .xls, .xlsx or .xml is rejected at intake.
- `FRM-R04` A new form upload creates a draft def unless publish=true is passed, in which case it is published immediately.
- `FRM-R05` Creating a new draft copies the published def when the request has no body, or parses a new upload; creating a draft also deletes existing draft submissions of the form.
- `FRM-R06` Publishing a draft promotes it to the current published def and deletes draft submissions; an optional version query parameter rewrites the form version inside the XML before publishing.
- `FRM-R07` Deleting the draft is only allowed when a published version exists; it clears the draft def and its draft submissions.
- `FRM-R08` Form state is one of open, closing or closed and is only writable through the generic form update; closed forms stop accepting new submissions and are hidden from open-form listings.
- `FRM-R09` Reading a form checks verbs by state: unpublished drafts require form.update, closed forms require form.read, and open forms accept open_form.read or form.read.
- `FRM-R10` Deleting a form is a soft delete requiring form.delete; restore requires form.restore and fails if datasets linked at delete time lost properties or were removed.
- `FRM-R11` Form attachments belong to a specific form def version; clients can upload content to draft attachments but cannot create, delete or rename them through the API.
- `FRM-R12` Dataset-type attachments on a draft may only be linked to file-type attachments; linking a dataset to a non-file attachment is rejected.
- `FRM-R13` Each form def stores md5, sha1 and sha256 hashes of the XML plus parsed field metadata (path, name, type, binary flag, selectMultiple) used by submissions and exports.
- `FRM-R14` Managed encryption: if the project has a key and the form XML lacks its own public key, the server injects the project public key and a version suffix into the XML before storing the def.
- `FRM-R15` Anonymous draft testing is possible via a per-def draftToken in /test/:key URLs, which grants read of the draft XML, manifest, formList and draft submission upload without a session.

**Stories:**
- `FRM-UC01` [P1] Manager uploads an XLSForm as a new draft (FRM-R02, FRM-R03, FRM-R04, FRM-R13)
  - Given a project, when a manager uploads valid form XML without publish flag, then a draft def is created and the form is not yet published
  - Given an xmlFormId ending in .xml, when upload is attempted, then it is rejected
- `FRM-UC02` [P1] Manager publishes the draft to make it collectable (FRM-R06)
  - Given a form with a draft def and draft submissions, when the manager publishes, then the draft becomes current and draft submissions are deleted
- `FRM-UC03` [P1] Manager edits the form by creating a new draft from the published version (FRM-R05, FRM-R07)
  - Given a published form, when the manager POSTs an empty draft request, then a draft def copies the published XML and old draft submissions are removed
  - Given a form with no published version, when the manager deletes the draft, then it is rejected
- `FRM-UC04` [P2] Manager closes a form to stop new submissions (FRM-R08)
  - Given an open form, when its state is set to closed, then new submissions are rejected and it disappears from open-form listings
- `FRM-UC05` [P2] Collector fills a draft form anonymously via test token (FRM-R15)
  - Given a draft def with a draftToken, when an anonymous client uses /test/:key endpoints, then draft XML and submission upload work without login

## submissions (SUB) - Submission intake as versioned XML documents with upsert semantics, review states, soft delete/restore, attachments and draft-test support.
- **Submission**: id, formId, instanceId, submitterId, deviceId, draft, reviewState, userAgent, createdAt, updatedAt, deletedAt
- **SubmissionDef**: id, submissionId, formDefId, instanceId, instanceName, submitterId, localKey, encDataAttachmentName, signature, createdAt, root, current, xml, deviceId, userAgent
- **SubmissionAttachment**: id, submissionDefId, name, blobId, index, isClientAudit
- States Submission: active -> soft-deleted (deletedAt) -> restored ; reviewState null/received -> hasIssues | edited | approved | rejected
- States SubmissionDef: current -> superseded by newer version (current=false)
- `SUB-R01` Every submission XML must carry a model instance id attribute; if absent the server generates a UUID v4, and encrypted submissions without an instanceId are rejected because decryption requires it.
- `SUB-R02` A submission whose (form, instanceId) already exists and is current is treated as an attachment upsert only when the uploaded XML is byte-identical; different XML with the same instanceId is rejected as an XML conflict.
- `SUB-R03` Editing a submission uses the deprecatedId mechanism: the client uploads XML referencing the deprecated instance id, and the server creates a new current def while marking the old one non-current and setting reviewState to edited.
- `SUB-R04` PUT /submissions/:instanceId performs the same edit flow but requires the deprecatedId inside the XML to match the current instanceId, otherwise it is rejected as deprecating an old submission.
- `SUB-R05` New submissions are rejected on forms whose state is closed, but drafts always accept submissions regardless of form state.
- `SUB-R06` Draft submissions are flagged draft=true when created against a draft form def; publishing a form or creating a new draft deletes them via soft delete.
- `SUB-R07` Deleting a submission is a soft delete (deletedAt); restore brings back a soft-deleted submission by instanceId and requires the submission.restore verb.
- `SUB-R08` Review state is a writable field on the submission with observed values null (received), hasIssues, edited, approved and rejected; creating a new version automatically sets it to edited.
- `SUB-R09` Submissions to a form version that is not the current published def require the exact version in the request; a missing version resolves to formVersionNotFound.
- `SUB-R10` Multipart uploads must contain a field named xml_submission_file; missing or unparseable multipart bodies are rejected with a multipart parsing error.
- `SUB-R11` Submission attachments declared as binary fields in the form schema are stored as blobs; attachment upsert on an existing submission reuses the deprecated attachments as the baseline.
- `SUB-R12` A collector with only submission.create may upload a missing attachment only for their own root submission def that was not edited by someone else; otherwise submission.update is required.
- `SUB-R13` Submission metadata records deviceId (ODK client header allowed, truncated to 255 chars) and userAgent prefixed with the ODK client identifier.
- `SUB-R14` Briefcase/CSV exports include system columns for review state, submission date, updatedAt, submitterId, deletedAt and instanceId alongside form fields.

**Stories:**
- `SUB-UC01` [P1] Collector submits a filled form for the first time (SUB-R01, SUB-R05, SUB-R10, SUB-R13)
  - Given an open published form, when a collector uploads XML with a new instanceId, then a submission and current def are created
  - Given a closed form, when a submission upload is attempted, then it is rejected as not accepting submissions
- `SUB-UC02` [P1] Collector edits a previously submitted instance (SUB-R03, SUB-R04, SUB-R08)
  - Given a current submission, when the client uploads XML whose deprecatedId matches, then a new current def is created, the old def is superseded and reviewState becomes edited
- `SUB-UC03` [P1] Manager reviews and deletes a bad submission (SUB-R07, SUB-R08)
  - Given a submission, when the manager sets reviewState to hasIssues or deletes it, then the state is stored or the submission is soft-deleted and restorable
- `SUB-UC04` [P2] Offline client retries the same submission upload (SUB-R02)
  - Given an existing current submission, when the same XML is uploaded again, then it is treated as an attachment upsert rather than a duplicate
  - Given an existing current submission, when different XML arrives with the same instanceId, then it is rejected as an XML conflict
- `SUB-UC05` [P2] Collector fills a draft form during testing (SUB-R05, SUB-R06)
  - Given a form in draft, when a submission is uploaded to the draft endpoint, then it is stored flagged as draft and later removed on publish

## entities (ENT) - Datasets declare typed properties; entities are versioned records keyed by UUID v4 with optimistic concurrency, offline-branch conflicts and an approval workflow fed by submission review states.
- **Dataset**: id, name, projectId, acteeId, approvalRequired, publishedAt, createdAt, updatedAt, deletedAt
- **DatasetProperty**: id, datasetId, name, propertyType, required, allowedValues
- **Entity**: id, uuid, datasetId, creatorId, conflict, createdAt, updatedAt, deletedAt
- **EntityDef**: id, entityId, data, label, version, baseVersion, trunkVersion, branchId, branchBaseVersion, conflictingProperties, sourceId, current
- States Dataset: published -> soft-deleted
- States Entity: active -> soft-deleted (deletedAt) -> restored ; conflict none -> soft -> hard (hard never downgraded)
- States EntityDef: current -> superseded by newer version
- `ENT-R01` Dataset names must match a restricted naming pattern and are unique per project case-insensitively among published datasets; a case-variant conflict is rejected.
- `ENT-R02` Dataset property names must match a restricted pattern and are unique per dataset; property types include text, integer, decimal, boolean, date, datetime, geopoint, geoshape, geotrace and select types.
- `ENT-R03` Deleting a dataset property is rejected while any published form still writes to it or while any entity holds a non-empty value for it.
- `ENT-R04` Entity uuid must be a version-4 UUID (optionally prefixed with 'uuid:'); invalid formats are rejected and uuids are generated server-side when omitted.
- `ENT-R05` Entity label is required and must be non-blank on create and update; updates may alternatively supply only data when merged rules apply.
- `ENT-R06` Entity data keys must correspond to existing dataset properties; unknown property names are rejected as invalid entity data.
- `ENT-R07` Creating an entity with a uuid that already exists in the dataset is rejected as a uniqueness violation.
- `ENT-R08` Updating an entity requires baseVersion matching the current version for online edits; a mismatch creates conflict tracking instead of silent overwrite.
- `ENT-R09` When a submission-derived entity update conflicts with concurrent changes, conflicting properties are computed by diffing versions; any property changed on both sides yields a hard conflict, otherwise a soft conflict may be recorded.
- `ENT-R10` Offline entity updates carry branchId, trunkVersion and baseVersion local to the branch; a client trunkVersion newer than the server version is rejected as entityVersionNotFound.
- `ENT-R11` Entities created or updated from form submissions are only processed when the dataset does not require approval, or when the submission reviewState is approved; otherwise the event is skipped.
- `ENT-R12` Entity delete and restore are soft operations; bulk delete and bulk restore accept uuid lists per dataset.
- `ENT-R13` Actors without entity.list on a dataset get results filtered to entities they created or can see via dataset access filters; the viewAs query parameter lets privileged users preview another actor's filtered view.
- `ENT-R14` Every entity create/update/delete is written to the audit log linked to the dataset actee and entity id.
- `ENT-R15` Datasets can declare access filters mapping dataset properties to actor properties so entity listings are restricted per actor.

**Stories:**
- `ENT-UC01` [P1] Manager creates a dataset and adds typed properties (ENT-R01, ENT-R02)
  - Given a project, when the manager creates a dataset 'villages' and adds an integer property 'population', then both are stored
  - Given an existing published dataset 'Villages', when creating 'villages', then a name conflict is rejected
- `ENT-UC02` [P1] Collector submits a form that creates an entity in a dataset (ENT-R04, ENT-R06, ENT-R11)
  - Given a form bound to a dataset without approval, when a submission arrives with entity data, then the entity is created or updated
  - Given a dataset with approvalRequired, when the submission reviewState is not approved, then no entity is created
- `ENT-UC03` [P1] Two devices update the same entity offline and conflict on sync (ENT-R08, ENT-R09, ENT-R10)
  - Given entity version 3 and a client baseVersion 3, when the client changed property A while the server changed property B, then the update records a soft conflict
  - Given both sides changed property A, when the offline update is applied, then the entity is marked with a hard conflict listing conflicting properties
- `ENT-UC04` [P2] Manager deletes a property still referenced by a form (ENT-R03)
  - Given a property written by a published form, when delete is attempted, then it is rejected listing dependent forms
- `ENT-UC05` [P2] Manager bulk-restores accidentally deleted entities (ENT-R12)
  - Given soft-deleted entities, when bulk-restore is called with their uuids, then they return to active state

## access-control (ACC) - Role-based access control where roles carry verb sets, assignments bind actors to roles on actees (project, form, dataset), and public links mint anonymous actors with limited verbs.
- **Actor**: id, type, displayName, deletedAt
- **Role**: id, name, system, verbs
- **Assignment**: id, actorId, roleId, acteeId
- **Actee**: id, species
- **PublicLink**: id, actorId, formId, once, createdBy
- **Comment**: id, submissionId, body, createdBy, createdAt
- States Actor: active -> soft-deleted (deletedAt)
- States Assignment: granted -> revoked (row deleted)
- States PublicLink: active -> deleted (actor soft-deleted)
- `ACC-R01` Authorization resolves verbs by joining the actor's assignments to roles whose verb JSONB array contains the required verb, scoped to the target actee and its ancestors.
- `ACC-R02` Built-in system roles include manager (full project verbs), viewer (read-only), formfill/data-collector (form.read plus submission.create), formview (form.read) and pub-link (form.read plus submission.create).
- `ACC-R03` Assignments bind an actor to a role on a specific actee such as a project or a form; deleting an assignment revokes the verbs immediately.
- `ACC-R04` The bulk project PUT can grant and revoke form-level assignments but cannot touch the exempt system roles formview and pub-link.
- `ACC-R05` Granting an assignment requires the actor to hold assignment.create on the actee and, for role grants, the canAssignRole check on the target.
- `ACC-R06` A public link creates an anonymous actor of type public_link bound to a form, granting the pub-link role verbs; the record carries a writable 'once' flag for single-use semantics.
- `ACC-R07` Deleting a public link soft-deletes its backing actor, revoking anonymous access.
- `ACC-R08` Anonymous draft-test access uses a per-form-def draftToken compared in constant path segments; a wrong or blank token yields notFound rather than an auth error.
- `ACC-R09` Session-authenticated actors may end their own session; user.read and user.update verbs are required to manage other users.
- `ACC-R10` Every authorization failure on a resource returns insufficientRights; failures on authentication itself return authenticationFailed, and OpenRosa endpoints translate auth failures into a generic failure.
- `ACC-R11` Comments on submissions require the comment verb resolved against the submission's form actee; comment bodies are stored per submission.
- `ACC-R12` Actors are soft-deleted; deleted actors no longer resolve in permission checks or listings.

**Stories:**
- `ACC-UC01` [P1] Manager grants a collector role on one form only (ACC-R02, ACC-R03, ACC-R05)
  - Given a form in a project, when the manager assigns the formfill role to a collector on that form actee, then the collector can open and submit only that form
- `ACC-UC02` [P1] Manager shares a form publicly via a public link (ACC-R06, ACC-R07)
  - Given a published form, when the manager creates a public link, then anonymous users can read the form and create submissions through it
  - Given a public link, when the manager deletes it, then anonymous access stops because the backing actor is soft-deleted
- `ACC-UC03` [P2] Manager bulk-syncs assignments through project PUT (ACC-R04)
  - Given form-level assignments, when PUT lists new assignments, then grants and revokes are applied except for the exempt formview and pub-link roles
- `ACC-UC04` [P2] Collector tries to update a submission they did not create (ACC-R01, ACC-R10)
  - Given only submission.create on the form, when the collector attempts submission.update on another's submission, then the request is rejected with insufficient rights

## Non-functional
- `NF01` Every mutating action on a protected resource is authorized by checking actor verbs resolved from role assignments on the target actee; anonymous actors only hold verbs granted by public links or draft tokens.
- `NF02` Submission versions and entity updates are append-only history; edits create new defs with current flag moves, never mutate past versions.
- `NF03` Soft-deleted rows (forms, submissions, entities, datasets, projects, actors) are filtered out of normal queries via deletedAt and can be restored only through dedicated restore verbs.
- `NF04` Public API surfaces include REST v1, OpenRosa formList/manifest/submission endpoints and an OData read API for entities and submissions.
- `NF05` API errors are Problem objects whose code embeds the HTTP status (4xx user errors, 5xx internal) with a message and structured details such as the offending field.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit daa482b of getodk/central-backend master, which is a Node.js/Postgres rewrite; the original getodk/central repo is only the Docker umbrella and its server/ path is this submodule.
- `A02` XLSForm conversion, Enketo web forms and the frontend SPA are external collaborators; only server-side contracts are specified.
- `A03` Managed form encryption exists as a project key plus per-form injection; cryptographic details are out of scope, only the injection and draft-clearing side effects are specified.

## Constraints
- **team**: GetODK community (getodk/central-backend)
- **deadline**: na: open-source self-hosted server without a delivery deadline
- **budget_monthly**: na: self-hosted open-source deployment without hosting budget
- **infra_allowed**: ['Node.js with Express', 'PostgreSQL database', 'S3-compatible or MinIO blob store', 'Docker Compose deployment', 'Enketo webform and pyxform-http sidecars', 'SMTP email relay']
- **infra_forbidden**: ['MySQL as primary datastore', 'managed multi-tenant SaaS control plane', 'kubernetes as a required runtime']

## Technical plan
- **api**: Node.js + Express REST API (server/lib/http) serving REST v1, OpenRosa and OData endpoints (NF04)
- **data**: PostgreSQL accessed through Slonik SQL with knex migrations; append-only version tables for defs (NF02)
- **authz**: verb-based RBAC: roles carry verb arrays, assignments bind actors to roles on actees, public links mint anonymous actors (NF01)
- **blobs**: S3-compatible object store (MinIO in dev) for submission XML, attachments and export files
- **tasks**: server-side task runners (purge, process-backlog, session reaping) for retention and async work
- **sidecars**: Enketo server for web forms and pyxform-http for XLSForm-to-XML conversion, both external to the backend
- `D01` Model forms, submissions and entities as append-only version rows (FormDef, SubmissionDef, EntityDef) with a current flag rather than mutable documents
  - because: NF02 requires edits to create new versions while history stays intact, which the deprecatedId/edit flow depends on
  - rejected: single mutable row per submission or form updated in place
  - accepted_loss: every read must join or filter on the current flag and storage grows with versions
  - revisit_when: version row volume makes current-row lookups a performance problem
- `D02` Authorize every action by resolving verbs from role assignments on the target actee, with public links minting anonymous actors
  - because: NF01 and ACC rules require per-actee verb checks and anonymous access limited to link-granted verbs
  - rejected: coarse project-level roles checked once per request
  - accepted_loss: each request performs assignment/role resolution against the actee hierarchy
  - revisit_when: verb resolution latency shows up on hot submission paths
- `D03` Use optimistic concurrency (baseVersion/trunkVersion) with computed soft/hard conflicts for entity updates
  - because: ENT-R08/R09/R10 require offline-capable devices to sync without silent overwrites
  - rejected: last-write-wins updates
  - accepted_loss: clients must handle conflict states and retry with merged data
  - revisit_when: conflict rates make manual resolution impractical
- `D04` Soft-delete all domain rows via deletedAt and expose explicit restore verbs
  - because: NF03 requires deleted data to stay recoverable while hidden from normal queries
  - rejected: hard deletes with database-level cascades
  - accepted_loss: every query must filter deletedAt and restore logic adds surface area
  - revisit_when: retention requirements force physical deletion

## Data model
- **Project**: id, name, description, archived, acteeId, keyId, createdAt, updatedAt, deletedAt
  - keyId -> ProjectKey (many-to-one)
  - acteeId -> Actee (one-to-one)
- **ProjectKey**: id, projectId, publicKey, passphraseProtected, hint
  - projectId -> Project (many-to-one)
- **Form**: id, xmlFormId, state, projectId, currentDefId, draftDefId, enketoId, enketoOnceId, acteeId, webformsEnabled, autosaveEnabled, createdAt, updatedAt, deletedAt
  - projectId -> Project (many-to-one)
  - acteeId -> Actee (one-to-one)
  - currentDefId -> FormDef (many-to-one)
  - draftDefId -> FormDef (many-to-one)
- **FormDef**: id, formId, keyId, version, hash, sha, sha256, draftToken, enketoId, createdAt, publishedAt, xlsBlobId, name, schemaId
  - formId -> Form (many-to-one)
  - keyId -> ProjectKey (many-to-one)
- **FormField**: id, formId, schemaId, path, name, type, binary, order, selectMultiple
  - formId -> Form (many-to-one)
- **FormAttachment**: id, formDefId, name, blobId, datasetId, type
  - formDefId -> FormDef (many-to-one)
  - datasetId -> Dataset (many-to-one)
- **Submission**: id, formId, instanceId, submitterId, deviceId, draft, reviewState, userAgent, createdAt, updatedAt, deletedAt
  - formId -> Form (many-to-one)
  - submitterId -> Actor (many-to-one)
- **SubmissionDef**: id, submissionId, formDefId, instanceId, instanceName, submitterId, localKey, encDataAttachmentName, signature, createdAt, root, current, xml, deviceId, userAgent
  - submissionId -> Submission (many-to-one)
  - formDefId -> FormDef (many-to-one)
- **SubmissionAttachment**: id, submissionDefId, name, blobId, index, isClientAudit
  - submissionDefId -> SubmissionDef (many-to-one)
- **Dataset**: id, name, projectId, acteeId, approvalRequired, publishedAt, createdAt, updatedAt, deletedAt
  - projectId -> Project (many-to-one)
  - acteeId -> Actee (one-to-one)
  - datasetId -> DatasetProperty (one-to-many)
  - datasetId -> Entity (one-to-many)
- **DatasetProperty**: id, datasetId, name, propertyType, required, allowedValues
  - datasetId -> Dataset (many-to-one)
- **Entity**: id, uuid, datasetId, creatorId, conflict, createdAt, updatedAt, deletedAt
  - datasetId -> Dataset (many-to-one)
  - creatorId -> Actor (many-to-one)
  - entityId -> EntityDef (one-to-many)
- **EntityDef**: id, entityId, data, label, version, baseVersion, trunkVersion, branchId, branchBaseVersion, conflictingProperties, sourceId, current
  - entityId -> Entity (many-to-one)
  - sourceId -> Submission (many-to-one)
- **Actor**: id, type, displayName, deletedAt
  - actorId -> Assignment (one-to-many)
  - actorId -> PublicLink (one-to-many)
- **Role**: id, name, system, verbs
  - roleId -> Assignment (one-to-many)
- **Assignment**: id, actorId, roleId, acteeId
  - actorId -> Actor (many-to-one)
  - roleId -> Role (many-to-one)
  - acteeId -> Actee (many-to-one)
- **Actee**: id, species
- **PublicLink**: id, actorId, formId, once, createdBy
  - actorId -> Actor (many-to-one)
  - formId -> Form (many-to-one)
- **Comment**: id, submissionId, body, createdBy, createdAt
  - submissionId -> Submission (many-to-one)

## Contracts
- Contract `rest_v1` [http] ODK API clients -> projects -> forms -> submissions -> entities -> access-control (PRJ-R02, FRM-R09, SUB-R07, SUB-R08, ENT-R12, ACC-R01, ACC-R10, NF04, NF05)
  - idempotency: mutations are keyed by natural ids (xmlFormId, instanceId, entity uuid); retries on already-applied operations are rejected or treated as upserts per SUB-R02
  - on_failure: errors return Problem objects with status-coded codes and field-level details (NF05); auth failures return authenticationFailed or insufficientRights
- Contract `openrosa` [http] ODK Collect clients -> forms -> submissions (FRM-R02, FRM-R08, SUB-R01, SUB-R02, SUB-R05, SUB-R10, SUB-R13)
  - idempotency: re-uploading identical XML for an existing instanceId is an attachment upsert, not a duplicate (SUB-R02)
  - on_failure: auth failures are translated into a generic OpenRosa failure; closed forms reject new submissions
- Contract `odata` [http] OData clients -> entities -> submissions (NF04, ENT-R13, SUB-R14)
- Contract `submission_review_sync` [event] submissions -> entities (ENT-R09, ENT-R11, SUB-R08)
  - idempotency: entity sync is driven by the submission review state; re-processing an approved submission updates the same entity versions rather than duplicating
  - on_failure: a sync failure leaves the submission review state unchanged so the event can be retried; approval-required datasets skip non-approved states
- Contract `blob_store` [http] submissions -> S3-compatible blob store (SUB-R11, FRM-R11, FRM-R12)
  - idempotency: blobs are content-addressed by blobId; re-uploading the same attachment reuses the existing blob
  - on_failure: a failed blob write rejects the submission or attachment operation before metadata is committed
- Contract `export_job` [job] submissions -> ODK export clients (SUB-R14)
  - idempotency: each export run produces a new file keyed by dataset/submission filters; reruns generate a fresh artifact rather than mutating prior ones
  - on_failure: a failed export is logged and can be retried by the requester; no partial state is exposed as complete

---
Gate status: OK
