# Spec (generated; do not edit)

**Lowcoder is a low-code platform for building internal and customer-facing web apps with queries, JS objects, sharing and versioned publishing.**  (size L)

**Users:** org_member: Regular member of an organization; sees and uses resources shared with them; org_admin: Organization administrator managing members, settings and organization-wide resources; resource_owner: Holds OWNER role on a specific app, datasource, folder or bundle; resource_editor: Holds EDITOR role; can edit and publish but not manage permissions; resource_viewer: Holds VIEWER role; can read/use the resource; anonymous_visitor: Unauthenticated visitor reaching apps marked public; platform_admin: Installation-level super admin managing organizations and auth configs

**Scope:** applications with DSL editing, versioned publishing, slugs and public flags; folders organizing apps; datasources with plugin types and encrypted configs; queries per app including JS code objects and library queries; per-resource sharing roles and permissions; users, organizations, memberships, invitations and auth; bundles of reusable elements

**Out of scope:** enterprise edition features (audit, SSO specifics beyond auth configs); marketplace billing; the Java api-service internals beyond domain rules; mobile SDKs and embed SDK details

## application (APP) - Lowcoder applications: creation, DSL editing, versioned publishing, slugs, public visibility and lifecycle.
- **Application**: id, gid, slug, name, organizationId, applicationType, applicationStatus, editingApplicationDSL, publicToAll, publicToMarketplace, agencyProfile, editingUserId, lastEditedAt
- **ApplicationVersion**: id, applicationId, tag, commitMessage, applicationDSL, createTime
- States Application: NORMAL -> RECYCLED -> DELETED
- `APP-R01` Every application belongs to exactly one organization and one folder tree position.
- `APP-R02` Creating an application stores a draft DSL (editingApplicationDSL) and grants the creator the OWNER resource role.
- `APP-R03` The live DSL served to viewers is the latest published ApplicationVersion snapshot, falling back to the editing DSL when nothing was published.
- `APP-R04` Publishing snapshots the current editing DSL into an ApplicationVersion with an optional tag and commit message.
- `APP-R05` Application types distinguish apps, modules, navigation layouts, folder placeholders, mobile tab layouts and bundles.
- `APP-R06` Slugs build friendly reader URLs; they must match alphanumeric, underscore and dash characters only.
- `APP-R07` A slug must be unique within the organization; duplicates and invalid characters are rejected.
- `APP-R08` Only applications in NORMAL status can be edited, published or have permissions changed.
- `APP-R09` Deleting moves the app to RECYCLED first; permanent deletion is only allowed from RECYCLED.
- `APP-R10` Apps can be flagged publicToAll (anyone), publicToMarketplace or agencyProfile; public flags require EDITOR-level permission.
- `APP-R11` Published DSL responses are sanitized: query test variables and internal fields are stripped for viewers.
- `APP-R12` Modules referenced by an app DSL are resolved as dependent modules and included in the published view.
- `APP-R13` An editing lock records which user is currently editing; finishing an edit clears the lock.
- `APP-R14` Restoring a RECYCLED app returns it to NORMAL without losing its versions or permissions.

**Stories:**
- `APP-UC01` [P1] Editor builds an app and publishes a version (APP-R02, APP-R03, APP-R04)
  - Given a new app, when the editor publishes with tag 'v1', then viewers get the published DSL snapshot
  - Given unpublished changes, when a viewer opens the app, then they see the last published version, not the draft
- `APP-UC02` [P1] Owner shares an app publicly via slug (APP-R06, APP-R07, APP-R10)
  - Given an app, when the owner sets slug 'sales-crm' and publicToAll, then anonymous visitors can open it by slug
  - Given slug 'sales-crm' taken in the org, when another app tries it, then the update is rejected
- `APP-UC03` [P2] Owner recycles then permanently deletes an app (APP-R08, APP-R09)
  - Given a NORMAL app, when the owner recycles it, then it leaves listings but can be restored
  - Given a RECYCLED app, when the owner deletes it, then it is permanently removed

## query (QRY) - Queries inside an application DSL: datasource-bound operations, trigger modes and JavaScript code objects.
- **ApplicationQuery**: id, gid, name, datasourceId, compType, queryConfig, triggerType, timeout
- **LibraryQuery**: id, name, queryConfig, datasourceId
- **LibraryQueryRecord**: id, libraryQueryId, name, environment
- `QRY-R01` Each query binds to exactly one datasourceId and declares a compType matching that datasource's plugin type.
- `QRY-R02` Trigger types control execution: manual, automatic (page load or interval), onInputChange, onQueryExecution and onTimeout.
- `QRY-R03` Write queries (insert/update/delete) force manual trigger mode so they never auto-run.
- `QRY-R04` Queries declare a configurable timeout; exceeding it fails the query with a timeout error.
- `QRY-R05` JavaScript queries (JS objects) execute user code in a sandboxed eval service with access to bound context and a runQueryLibrary helper.
- `QRY-R06` JS query code cannot access the filesystem or network directly; external calls go through bound query helpers.
- `QRY-R07` Library queries are reusable named queries stored at organization level and referenced from app queries by ID.
- `QRY-R08` Library query records hold environment-specific saved parameter sets for the same library query.
- `QRY-R09` Query results flow into app components through named outputs; errors surface as query error states in the UI.
- `QRY-R10` Running a query re-checks the caller's permission on the underlying datasource and application.
- `QRY-R11` Query test variables are stripped from the DSL served to published viewers.
- `QRY-R12` A query referencing a deleted datasource fails at run time with a clear error rather than silently passing.

**Stories:**
- `QRY-UC01` [P1] Editor writes a SQL query against a datasource (QRY-R01, QRY-R02, QRY-R04)
  - Given a postgres datasource, when the editor saves a SELECT query with trigger automatic, then it runs on page load and feeds components
- `QRY-UC02` [P1] Editor creates a JS object transforming query results (QRY-R05, QRY-R06)
  - Given a JS query, when it runs, then its code executes in the sandbox with context bindings and returns a result or error
- `QRY-UC03` [P2] Team shares a library query across apps (QRY-R07, QRY-R08)
  - Given a library query, when two apps reference it, then both execute the same definition with their own parameters

## datasource (DSC) - Organization datasources backed by plugins (SQL, NoSQL, REST, GraphQL, JS) with encrypted configs and testable connections.
- **Datasource**: id, gid, name, type, organizationId, datasourceStatus, detailConfig, creationSource
- **DatasourceConnectionConfig**: type-specific connection fields, credentials
- States Datasource: NORMAL -> DELETED
- `DSC-R01` Every datasource belongs to one organization and declares a plugin type (mysql, postgres, mongodb, redis, restApi, graphql, js, smtp, etc.).
- `DSC-R02` Datasource configs hold connection details and credentials that are encrypted at rest and masked in API responses.
- `DSC-R03` A datasource must pass a connection test before being used reliably; test results report success or the remote error.
- `DSC-R04` System static datasources (quick REST API, quick GraphQL, JS code) are built-in singletons not stored as regular documents.
- `DSC-R05` Datasource status moves NORMAL to DELETED; deleted datasources cannot back new queries.
- `DSC-R06` Queries reference datasources by ID; deleting a datasource leaves dependent queries failing at run time.
- `DSC-R07` REST API and GraphQL datasources support quick ad-hoc endpoints without persisted connection config.
- `DSC-R08` Plugin-provided datasources validate their config schema server-side before saving.
- `DSC-R09` Datasource sharing uses the same resource role model as applications (VIEWER/EDITOR/OWNER).
- `DSC-R10` Sensitive config fields (passwords, tokens, keys) are write-only or masked when read back.
- `DSC-R11` The node plugin service executes datasource calls outside the API process, isolating credentials from query evaluation.

**Stories:**
- `DSC-UC01` [P1] Editor connects a postgres database as a datasource (DSC-R01, DSC-R02, DSC-R03)
  - Given connection details, when the editor tests the datasource, then a success result allows saving it for queries
- `DSC-UC02` [P1] App query uses a shared datasource (DSC-R09)
  - Given a datasource shared as VIEWER, when a member's app query runs, then permission on both app and datasource is checked
- `DSC-UC03` [P2] Owner deletes an unused datasource (DSC-R05, DSC-R06)
  - Given a datasource with dependent queries, when it is deleted, then those queries fail clearly at run time

## folder (FLD) - Folder hierarchy organizing applications within an organization.
- **Folder**: id, gid, organizationId, parentFolderId, name, title, description, category, type, image
- `FLD-R01` Every folder belongs to one organization; a null parentFolderId means the folder sits at the root.
- `FLD-R02` Folders nest arbitrarily deep through parentFolderId references.
- `FLD-R03` Folder names are display metadata; uniqueness is not enforced by the model.
- `FLD-R04` Applications reference their containing folder; moving an app updates that reference.
- `FLD-R05` Deleting a folder must not orphan its applications; apps are moved or deleted explicitly.
- `FLD-R06` Folder permissions use the resource role model like applications.
- `FLD-R07` Folder listing for a user only shows folders and apps they are authorized to see.

**Stories:**
- `FLD-UC01` [P1] Member organizes apps into folders (FLD-R01, FLD-R04)
  - Given an org, when a member creates folder 'Sales' and moves an app into it, then the app lists under that folder
- `FLD-UC02` [P2] Member browses nested folders (FLD-R02, FLD-R07)
  - Given nested folders, when a viewer opens the parent, then only authorized contents render

## permission (PER) - Per-resource sharing model: VIEWER/EDITOR/OWNER roles granted to users or groups on apps, datasources, folders and bundles.
- **ResourcePermission**: id, resourceId, resourceType, userId, groupId, role
- **ResourceRole**: VIEWER, EDITOR, OWNER
- **ResourceAction**: MANAGE, READ, PUBLISH, EXPORT, EDIT, USE, SET_PUBLIC
- `PER-R01` Roles are ordered OWNER > EDITOR > VIEWER; a higher role implies all actions of lower roles.
- `PER-R02` Grants target a resource type (application, datasource, folder, bundle) plus a user or group.
- `PER-R03` Application actions map to roles: VIEWER reads, EDITOR edits/publishes/exports/sets public, OWNER manages permissions.
- `PER-R04` Datasource actions map MANAGE_DATASOURCES to OWNER and USE_DATASOURCES to VIEWER and above.
- `PER-R05` Group grants expand to all current group members when checking permissions.
- `PER-R06` A user's effective role on a resource is the maximum across their direct and group grants.
- `PER-R07` Only OWNER-level permission (MANAGE_*) can grant or revoke roles on a resource.
- `PER-R08` Revoking a grant removes access on the next request; there is no permission cache beyond the request.
- `PER-R09` Creating a resource auto-grants its creator OWNER role.
- `PER-R10` Public flags on apps are separate from role grants; anonymous access is governed by the app's public flags, not by PER roles.
- `PER-R11` Permission checks happen server-side on every protected endpoint; UI hiding is cosmetic only.

**Stories:**
- `PER-UC01` [P1] Owner shares an app with a group as EDITOR (PER-R02, PER-R03, PER-R05)
  - Given an app, when the owner grants EDITOR to group 'Team', then every member can edit and publish it
- `PER-UC02` [P1] Viewer tries to publish and is denied (PER-R01, PER-R03, PER-R11)
  - Given a VIEWER grant, when the user calls publish, then the server rejects with a permission error
- `PER-UC03` [P2] Owner transfers ownership by granting OWNER (PER-R07)
  - Given an OWNER, when they grant OWNER to another user, then that user can manage permissions

## user (USR) - User accounts, authentication methods, organization memberships, invitations and API keys.
- **User**: id, name, email, state, isEnabled, connections, apiKeys, superAdmin, password, passwordResetToken
- **OrgMember**: orgId, userId, role, state, joinTime
- **Invitation**: id, createUserId, invitedOrganizationId, invitedUserIds
- **Connection**: source, authId, credentials
- States User: INVITING -> NORMAL -> (disabled | deleted)
- States OrgMember: INVITING -> NORMAL -> removed
- `USR-R01` Users authenticate via named auth sources (email/password form login, OAuth/SSO connections); each connection maps a source+authId to the user.
- `USR-R02` Email registration is only allowed when the org's email auth config enables register; duplicate login IDs are rejected.
- `USR-R03` A brand-new registrant without invitation or org context gets an auto-generated personal organization when workspace creation is enabled.
- `USR-R04` Login creates or links a user, issues a session cookie token, and processes any pending invitation.
- `USR-R05` Passwords are stored hashed; reset uses a token with expiry (passwordResetTokenExpiry).
- `USR-R06` Users can link multiple auth connections to one account (linkExistingUser flow).
- `USR-R07` Org membership roles are member, admin and super_admin; super_admin has elevated org powers.
- `USR-R08` Membership state moves INVITING to NORMAL on acceptance; removed members lose org access.
- `USR-R09` Disabled users (isEnabled false) cannot authenticate.
- `USR-R10` API keys are issued per user for programmatic access and can be revoked.
- `USR-R11` Anonymous visitor sessions exist for public apps and are distinguished from registered users.
- `USR-R12` User PII fields follow org-level anonymization settings where configured.

**Stories:**
- `USR-UC01` [P1] New user registers by email and gets a workspace (USR-R02, USR-R03, USR-R04)
  - Given register enabled, when a user signs up with a new email, then an account, session and personal org are created
  - Given an existing email, when registering again, then USER_LOGIN_ID_EXIST is returned
- `USR-UC02` [P1] Admin invites a member to the organization (USR-R07, USR-R08)
  - Given an invitation, when the invitee accepts, then membership becomes NORMAL with the assigned role
- `USR-UC03` [P2] User links a Google account to existing login (USR-R06)
  - Given a logged-in user, when they complete an OAuth flow with linkExistingUser, then a new connection is added

## organization (ORG) - Organizations (workspaces/tenants) with slug, state, domains, auth configs and common settings.
- **Organization**: id, gid, slug, name, state, organizationDomain, commonSettings, isAutoGeneratedOrganization, contactEmail
- **OrganizationDomain**: domain, configs
- **OrgMember**: orgId, userId, role, state
- States Organization: ACTIVE -> DELETED
- `ORG-R01` Every application, datasource, folder and user membership is scoped to exactly one organization.
- `ORG-R02` An organization has a unique slug used in URLs and email links.
- `ORG-R03` Organization state is ACTIVE or DELETED; deleted orgs hide all their resources.
- `ORG-R04` Auth configs (email, OAuth providers, SMS) live under the org domain and control which login methods are enabled.
- `ORG-R05` Email registration can be toggled per org via the email auth config.
- `ORG-R06` Common settings store org-level options such as custom password-reset email templates; sensitive template keys are excluded from sanitized export.
- `ORG-R07` Auto-generated organizations are created for self-registered users and flagged isAutoGeneratedOrganization.
- `ORG-R08` Org membership roles (member, admin, super_admin) gate administrative actions inside the org.
- `ORG-R09` Deleting an organization cascades to its resources and memberships.
- `ORG-R10` Third-party signups can attach the org to an external company ID for SSO mapping.

**Stories:**
- `ORG-UC01` [P1] Self-registered user gets a personal organization (ORG-R07, ORG-R01)
  - Given workspace creation enabled, when a user registers without invite, then an auto-generated org owns their apps
- `ORG-UC02` [P1] Admin configures allowed login methods (ORG-R04, ORG-R05)
  - Given an org, when the admin disables email register, then new email signups are rejected for that org
- `ORG-UC03` [P2] Platform admin deletes an organization (ORG-R03, ORG-R09)
  - Given an org, when it is deleted, then its apps, datasources and memberships become inaccessible

## bundle (BND) - Bundles packaging reusable app elements with the same lifecycle and permission model as applications.
- **Bundle**: id, name, organizationId, bundleStatus, elements
- **BundleElement**: id, type, applicationId or component ref
- States Bundle: NORMAL -> RECYCLED -> DELETED
- `BND-R01` A bundle belongs to one organization and groups reusable elements (components, queries, pages).
- `BND-R02` Bundle lifecycle mirrors applications: NORMAL to RECYCLED to DELETED, with permanent delete only from RECYCLED.
- `BND-R03` Bundle permissions reuse the resource role model with MANAGE/READ/PUBLISH/EXPORT/EDIT actions.
- `BND-R04` Bundles can be flagged public for marketplace or agency-profile distribution like apps.
- `BND-R05` Elements inside a bundle reference source applications or standalone components.
- `BND-R06` Publishing a bundle versions its elements similarly to application versions.

**Stories:**
- `BND-UC01` [P2] Editor packages reusable components into a bundle (BND-R01, BND-R03)
  - Given selected elements, when the editor creates a bundle, then members with VIEWER can read it
- `BND-UC02` [P3] Owner recycles an obsolete bundle (BND-R02)
  - Given a NORMAL bundle, when recycled, then it can be restored or permanently deleted

## Non-functional
- `NF01` API responses are JSON envelopes with explicit success flags and machine-readable error codes.
- `NF02` Every resource access is authorized server-side per resource role; hiding in the UI is never the only control.
- `NF03` Datasource credentials and secrets are encrypted at rest and masked in API responses.
- `NF04` Dependencies are pinned via lockfiles and container images are built reproducibly.

## Assumptions (assumed, not confirmed)
- `A01` Spec covers the 2.7.x branch where the backend is a Java Spring api-service over MongoDB plus a Node plugin/eval service and a React client.
- `A02` Permission checks are described per resource type and action, not per HTTP endpoint.

## Constraints
- **team**: Lowcoder open-source community
- **deadline**: na: open-source low-code platform with continuous releases
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['Java Spring Boot api-service (Maven modules)', 'MongoDB document store', 'Node.js plugin/eval service', 'React client', 'Docker Compose deployment']
- **infra_forbidden**: ['relational database as primary resource store', 'mandatory hosted cloud as sole deployment']

## Technical plan
- **backend**: Java Spring Boot api-service split into Maven modules (domain, infra, plugins, sdk, server)
- **database**: MongoDB document store for applications, datasources, folders, users and organizations
- **query-runtime**: Node.js plugin/eval service executing datasource queries and JS objects
- **frontend**: React client that edits and renders the application DSL
- **auth**: session and OAuth connection model with per-resource VIEWER/EDITOR/OWNER roles
- `D01` Applications are stored as JSON DSL with separate editing and published versions
  - because: draft edits must never leak into live apps; versioned publish gives rollback and audit (APP-R05, APP-R09)
  - rejected: compiling each app into a deployable artifact
  - accepted_loss: the DSL is interpreted at runtime, adding evaluation cost
  - revisit_when: DSL evaluation latency becomes user-visible on complex apps
- `D02` Access control is per-resource with VIEWER, EDITOR and OWNER roles
  - because: sharing granularity is the product: apps, datasources, folders and bundles each carry their own grants (NF02, PER-R01)
  - rejected: organization-wide access control only
  - accepted_loss: every resource access pays a permission lookup
  - revisit_when: permission evaluation becomes the hot path
- `D03` Datasource credentials are encrypted at rest and masked in API responses
  - because: connection configs hold third-party secrets that must not leak through reads (NF03, DSC-R07)
  - rejected: storing or returning plaintext connection config
  - accepted_loss: credential rotation requires re-entering secrets
  - revisit_when: a centralized secrets manager is adopted
- `D04` CRUD lives in the Java api-service while query and JS-object execution lives in a Node eval service
  - because: datasource plugins and JS transforms are JavaScript-centric while resource management is not (DSC-R01, QRY-R05)
  - rejected: rewriting the whole backend in a single language
  - accepted_loss: two runtimes must be deployed and versioned together
  - revisit_when: plugin sandboxing requirements outgrow the Node service

## Data model
- **Application**: id, gid, slug, name, organizationId, applicationType, applicationStatus, editingApplicationDSL, publicToAll, publicToMarketplace, agencyProfile, editingUserId, lastEditedAt
  - organizationId -> Organization (many-to-one)
  - editingUserId -> User (many-to-one)
  - applicationId -> ApplicationVersion (one-to-many)
  - resourceId -> ResourcePermission (one-to-many)
- **ApplicationVersion**: id, applicationId, tag, commitMessage, applicationDSL, createTime
  - applicationId -> Application (many-to-one)
- **Folder**: id, gid, organizationId, parentFolderId, name, title, description, category, type, image
  - organizationId -> Organization (many-to-one)
  - parentFolderId -> Folder (many-to-one)
  - resourceId -> ResourcePermission (one-to-many)
- **Datasource**: id, gid, name, type, organizationId, datasourceStatus, detailConfig, creationSource
  - organizationId -> Organization (many-to-one)
  - id -> DatasourceConnectionConfig (one-to-one)
  - datasourceId -> ApplicationQuery (one-to-many)
  - datasourceId -> LibraryQuery (one-to-many)
  - resourceId -> ResourcePermission (one-to-many)
- **DatasourceConnectionConfig**: type-specific connection fields, credentials
  - id -> Datasource (one-to-one)
- **ApplicationQuery**: id, gid, name, datasourceId, compType, queryConfig, triggerType, timeout
  - datasourceId -> Datasource (many-to-one)
- **LibraryQuery**: id, name, queryConfig, datasourceId
  - datasourceId -> Datasource (many-to-one)
  - id -> LibraryQueryRecord (one-to-many)
- **LibraryQueryRecord**: id, libraryQueryId, name, environment
  - libraryQueryId -> LibraryQuery (many-to-one)
- **Bundle**: id, name, organizationId, bundleStatus, elements
  - organizationId -> Organization (many-to-one)
  - id -> BundleElement (one-to-many)
  - resourceId -> ResourcePermission (one-to-many)
- **BundleElement**: id, type, applicationId or component ref
  - id -> Bundle (many-to-one)
  - applicationId -> Application (many-to-one)
- **Organization**: id, gid, slug, name, state, organizationDomain, commonSettings, isAutoGeneratedOrganization, contactEmail
  - orgId -> OrgMember (one-to-many)
  - id -> OrganizationDomain (one-to-many)
  - organizationId -> Application (one-to-many)
  - organizationId -> Datasource (one-to-many)
  - organizationId -> Folder (one-to-many)
  - organizationId -> Bundle (one-to-many)
- **OrganizationDomain**: domain, configs
  - id -> Organization (many-to-one)
- **OrgMember**: orgId, userId, role, state, joinTime
  - orgId -> Organization (many-to-one)
  - userId -> User (many-to-one)
- **User**: id, name, email, state, isEnabled, connections, apiKeys, superAdmin, password, passwordResetToken
  - userId -> OrgMember (one-to-many)
  - createUserId -> Invitation (one-to-many)
  - authId -> Connection (one-to-many)
  - editingUserId -> Application (one-to-many)
- **Invitation**: id, createUserId, invitedOrganizationId, invitedUserIds
  - createUserId -> User (many-to-one)
  - invitedOrganizationId -> Organization (many-to-one)
  - invitedUserIds -> User (many-to-many)
- **Connection**: source, authId, credentials
  - authId -> User (many-to-one)
- **ResourcePermission**: id, resourceId, resourceType, userId, groupId, role
  - userId -> User (many-to-one)
  - role -> ResourceRole (many-to-one)
- **ResourceRole**: VIEWER, EDITOR, OWNER
  - role -> ResourcePermission (one-to-many)
- **ResourceAction**: MANAGE, READ, PUBLISH, EXPORT, EDIT, USE, SET_PUBLIC

## Contracts
- Contract `app_dsl_rendering` [screen] application -> app_viewer (APP-R04, APP-R05, APP-R09, APP-R10, APP-R13)
  - idempotency: published versions are immutable snapshots; rendering the same version yields the same app (APP-R05, APP-R10)
- Contract `query_execution` [http] query -> datasource -> plugin_runtime (QRY-R01, QRY-R05, QRY-R09, QRY-R10, DSC-R09)
  - idempotency: query configs carry timeouts and deterministic parameters; retries return cached or recomputed results (QRY-R01, QRY-R09)
- Contract `js_object_evaluation` [job] query -> plugin_runtime (QRY-R06, QRY-R07, QRY-R08, QRY-R11, QRY-R12)
  - idempotency: JS objects evaluate against declared inputs only; the same inputs produce the same outputs (QRY-R07, QRY-R12)
  - on_failure: evaluation errors surface as component error states without corrupting the published version (QRY-R08, QRY-R11)
- Contract `resource_sharing` [http] permission -> application -> datasource -> folder -> bundle (PER-R01, PER-R02, PER-R03, PER-R05, PER-R08, PER-R11)
  - idempotency: permission checks are read-only and deterministic per resource role (PER-R02, PER-R05, NF02)
- Contract `org_lifecycle` [http] organization -> user -> permission (ORG-R01, ORG-R03, ORG-R05, ORG-R07, USR-R05, USR-R08)
  - idempotency: membership and invitation transitions are state-guarded so repeated calls are no-ops (ORG-R03, ORG-R07, USR-R05)
- Contract `public_app_access` [screen] application -> anonymous_visitor (APP-R11, APP-R14, PER-R07)
  - idempotency: public flags expose only the published DSL; anonymous access never reaches editing state (APP-R11, APP-R14, PER-R07)

---
Gate status: OK
