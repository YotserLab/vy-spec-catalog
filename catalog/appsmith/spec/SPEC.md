# Spec (generated; do not edit)

**Open-source low-code platform where teams build internal tools by wiring datasources, queries and actions to drag-and-drop widgets on pages, then publish an app snapshot that end users run read-only.**  (size L)

**Users:** workspace_admin: Manages the workspace, members, roles, datasources and every application inside it; workspace_developer: Builds and edits applications, manages datasources and publishes apps, but cannot delete the workspace; workspace_viewer: Reads applications and executes published datasources, without edit rights; organization_admin: Administers the tenant organization that groups workspaces; anonymous_viewer: Visitor of a publicly shared application who runs only the published version

**Scope:** workspace and organization lifecycle with role-based membership; application create, edit, publish and delete with edit/published dual state; pages with slug routing, hidden flag and publish lifecycle; actions and queries bound to datasources with run behaviour and execution on page load; datasource registration, validation, connection test and plugin gating

**Out of scope:** widget rendering engine and DSL evaluation details (client-side React); git-based application versioning and CI/CD workflows; enterprise features (SSO/SCIM details, audit log viewer, billing); AI assistant, MCP server and template marketplace internals; multi-environment datasource routing beyond the CE single-environment default

## workspaces (WS) - Workspaces group applications, datasources and members under an organization, with three default roles (Administrator, Developer, Viewer) implemented as permission groups.
- **Workspace**: name, organizationId, defaultPermissionGroups, hasEnvironments, deletedAt
- **PermissionGroup**: name, defaultDomainId, defaultDomainType, permissions, organizationId
- **Membership**: userId, permissionGroupId, workspaceId
- States Workspace: active -> archived
- `WS-R01` Creating a workspace automatically creates three default permission groups named after the workspace for Administrator, Developer and Viewer roles.
- `WS-R02` The workspace creator is assigned to the Administrator permission group and can then invite other members.
- `WS-R03` Administrator holds every workspace permission including deleting the workspace and its datasources.
- `WS-R04` Developer can create, edit, publish, export and delete applications and datasources but cannot delete the workspace itself.
- `WS-R05` Viewer can read applications and execute datasource-bound queries but cannot edit applications or manage datasources.
- `WS-R06` Viewers may invite users to the workspace; invitations grant the invited member a chosen default role.
- `WS-R07` The last remaining Administrator of a workspace cannot leave the workspace or have their admin role removed.
- `WS-R08` Workspaces are scoped to an organization; users only see workspaces belonging to their current organization.
- `WS-R09` Deleting a workspace archives it (soft delete) rather than removing the document.
- `WS-R10` Custom permission groups can be created inside a workspace and assigned to users to grant fine-grained permission sets.

**Stories:**
- `WS-UC01` [P1] New user creates their first workspace (WS-R01, WS-R02, WS-R08)
  - Given a signed-up user, when they create a workspace, then three role groups exist and the creator is an Administrator
  - Given two organizations, when a user lists workspaces, then only workspaces of their organization appear
- `WS-UC02` [P1] Admin invites a teammate as Developer (WS-R06, WS-R04)
  - Given a workspace admin, when they invite a user with the Developer role, then the invitee can edit and publish apps but not delete the workspace
- `WS-UC03` [P1] Last admin tries to leave the workspace (WS-R07)
  - Given a workspace with a single Administrator, when that admin leaves, then the operation is rejected
- `WS-UC04` [P2] Org admin manages several workspaces (WS-R08, WS-R10)
  - Given an organization admin, when they open the workspace list, then all workspaces of the organization are manageable

## applications (APP) - Applications are the deployable unit of the builder; every app keeps an unpublished (edit) copy and a published (view) copy of its detail, layout, pages and actions.
- **Application**: name, workspaceId, unpublishedApplicationDetail, publishedApplicationDetail, unpublishedAppLayout, publishedAppLayout, publishedPages, unpublishedCustomJSLibs, publishedCustomJSLibs, lastDeployedAt, deletedAt
- **ApplicationPage**: id, name, isHidden
- **ApplicationDetail**: navigationSetting, themeSetting, appPositioning, htmlLang
- **Theme**: name, colors, typography, isSystemTheme
- States Application: active -> archived (soft delete)
- `APP-R01` Every application stores two parallel copies of its detail and layout, unpublished for editing and published for the deployed app.
- `APP-R02` Creating an application also creates a default page and immediately publishes the app so it is viewable right away.
- `APP-R03` Publishing copies the unpublished app detail, layout, JS libraries and page list into the published copies, and sets lastDeployedAt when triggered manually.
- `APP-R04` Pages deleted in edit mode but still present in published mode are archived during publish.
- `APP-R05` Publishing an application requires the publish permission; editing requires the manage permission.
- `APP-R06` Applications support EDIT and PUBLISHED modes; view mode serves only the published copies.
- `APP-R07` Deleting an application archives it instead of hard-deleting.
- `APP-R08` An application can be forked or branched into a new application that copies its pages, actions and datasources.
- `APP-R09` Application detail carries navigation settings, theme, app positioning and html language for both edit and published states.
- `APP-R10` An application can be made publicly accessible through a dedicated public permission group so anonymous viewers can run the published version.
- `APP-R11` View mode requests for content that was never published return not-found instead of leaking unpublished data.

**Stories:**
- `APP-UC01` [P1] Developer builds a new internal tool app (APP-R02, APP-R01)
  - Given a workspace, when a developer creates an app, then a default page exists and the app is already published and viewable
- `APP-UC02` [P1] Developer publishes edits to the live app (APP-R03, APP-R04, APP-R05)
  - Given unpublished edits including a deleted page, when the app is published, then published copies match edit state, the deleted page is archived and lastDeployedAt updates
- `APP-UC03` [P1] End user opens the published app (APP-R06, APP-R11)
  - Given an app with unpublished changes, when a viewer opens it, then only the last published snapshot is shown
- `APP-UC04` [P2] Team forks an app as a starting point (APP-R08)
  - Given an existing app, when it is forked, then a new application exists with copied pages and actions
- `APP-UC05` [P2] Admin shares an app publicly (APP-R10)
  - Given an admin, when the app is made public, then anonymous visitors can run the published version

## pages (PAGE) - Pages are the routable screens inside an application; each page keeps unpublished and published DTOs with layouts (widget trees), slug and visibility.
- **Page**: applicationId, unpublishedPage, publishedPage
- **PageDTO**: name, slug, customSlug, uniqueSlug, isHidden, layouts, deletedAt, dependencyMap, icon
- States Page: active -> archived (soft delete via deletedAt or archive)
- `PAGE-R01` A page stores separate unpublishedPage and publishedPage DTOs; view mode serves publishedPage, edit mode serves unpublishedPage.
- `PAGE-R02` A page name generates a slug; a custom slug can override it and the unique slug is resolved per application.
- `PAGE-R03` Creating a page auto-generates its slug from the page name.
- `PAGE-R04` A page can be flagged isHidden to exclude it from navigation while remaining routable.
- `PAGE-R05` Deleting a page sets deletedAt on the unpublished DTO; if the page was never published the whole document is archived.
- `PAGE-R06` Deleting a page also archives its unpublished actions so no orphaned queries remain.
- `PAGE-R07` Unpublished page saves use optimistic concurrency: the write only succeeds when the stored updatedAt matches the client's expected value.
- `PAGE-R08` Publishing selected pages copies each unpublishedPage DTO into publishedPage.
- `PAGE-R09` Requesting a page in view mode that has no published copy returns not-found.
- `PAGE-R10` The application defines a home page used as the default route when no page slug matches.

**Stories:**
- `PAGE-UC01` [P1] Developer adds a page to an app (PAGE-R02, PAGE-R03)
  - Given an application, when a page named Orders is created, then its slug becomes orders and it is reachable in edit mode
- `PAGE-UC02` [P1] Developer deletes a page with queries (PAGE-R05, PAGE-R06)
  - Given a page with actions, when it is deleted, then the page is marked deleted and its unpublished actions are archived
- `PAGE-UC03` [P1] Two editors save the same page concurrently (PAGE-R07)
  - Given editor A saved the page, when editor B saves with a stale updatedAt, then B's save is rejected as a conflict
- `PAGE-UC04` [P2] Published app hides a utility page from nav (PAGE-R04, PAGE-R01)
  - Given a page flagged hidden, when the app is published, then the page works by URL but does not appear in navigation

## actions (ACT) - Actions (queries and API calls) bind a page to a datasource; each action keeps unpublished and published versions plus a run behaviour controlling automatic execution.
- **Action**: applicationId, workspaceId, pluginType, pluginId, unpublishedAction, publishedAction
- **ActionDTO**: name, pageId, datasource, actionConfiguration, collectionId, runBehaviour, executeOnLoad, userSetOnLoad, deletedAt, fullyQualifiedName
- **ActionCollection**: name, unpublishedCollection, publishedCollection, actions
- **ExecutableDependencyEdge**: fromId, toId, type
- States Action: active -> archived (soft delete via deletedAt)
- `ACT-R01` An action stores unpublishedAction and publishedAction; edit mode uses the former, view mode the latter.
- `ACT-R02` applicationId, workspaceId, pluginType and pluginId are fixed for an action and cannot differ between published and unpublished versions.
- `ACT-R03` Each action has a runBehaviour of MANUAL, ON_PAGE_LOAD, AUTOMATIC or ON_PAGE_UNLOAD controlling when it executes.
- `ACT-R04` executeOnLoad and userSetOnLoad flags on the action DTO decide whether the action runs automatically when its page loads.
- `ACT-R05` Non-JS actions require a datasource; creating one without a datasource is rejected.
- `ACT-R06` JS actions are validated at save time and malformed JavaScript is rejected.
- `ACT-R07` Action names must be valid identifiers because they form the binding namespace referenced by widgets.
- `ACT-R08` JS functions can be grouped into action collections that publish and delete as a unit.
- `ACT-R09` Dependency edges between pages and actions drive automatic re-execution when a dependency changes.
- `ACT-R10` Deleting an action sets deletedAt on the unpublished DTO; actions never published are archived outright.
- `ACT-R11` Moving an action to another page updates the layout dependency maps of both the source and target pages.
- `ACT-R12` Executing an action in view mode is allowed for viewers through the execute-datasources workspace permission.

**Stories:**
- `ACT-UC01` [P1] Developer creates a query on a page (ACT-R05, ACT-R02, ACT-R07)
  - Given a datasource and a page, when a REST query action is created, then it binds the datasource and gets a valid unique name
  - Given no datasource, when a non-JS action is saved, then the save is rejected
- `ACT-UC02` [P1] Query auto-runs when the page opens (ACT-R03, ACT-R04)
  - Given an action with runBehaviour ON_PAGE_LOAD, when a user opens the published page, then the action executes and its result binds to widgets
- `ACT-UC03` [P1] Developer writes a JS function (ACT-R06, ACT-R08)
  - Given a JS action with invalid syntax, when saved, then the save fails with an invalid-JS error
- `ACT-UC04` [P2] Action moves between pages (ACT-R11)
  - Given an action on page A, when moved to page B, then both pages' dependency maps are refreshed
- `ACT-UC05` [P2] Viewer runs queries in the deployed app (ACT-R01, ACT-R12)
  - Given a published app, when a viewer triggers an action, then the publishedAction definition executes against its datasource

## datasources (DS) - Datasources connect an application to an external database or API through a plugin; each datasource stores its configuration per environment and exposes schema introspection and connection tests.
- **Datasource**: name, workspaceId, pluginId, pluginName, deletedAt
- **DatasourceStorage**: datasourceId, environmentId, datasourceConfiguration, isValid, invalids, messages
- **Plugin**: id, name, type, installed, deprecated, documentation
- **DatasourceStructure**: datasourceId, environmentId, structure
- States Datasource: active -> archived (soft delete)
- `DS-R01` Creating a datasource requires a name, a pluginId and a workspaceId; any missing field is rejected.
- `DS-R02` The referenced plugin must exist and be installed for the workspace; unknown or uninstallable plugins are rejected.
- `DS-R03` Saving a datasource validates the plugin-specific configuration and stores validity flags and error messages on the storage record.
- `DS-R04` Datasources created against a deprecated plugin are blocked for new query creation but existing bindings are preserved.
- `DS-R05` A datasource can be deleted only when no action references it; the check counts referencing actions and rejects with the count.
- `DS-R06` Deleting a datasource archives the storage record, removes its cached connection context and runs the plugin's pre-delete hook.
- `DS-R07` Sensitive configuration fields are stripped from datasources on export, fork and public views.
- `DS-R08` A test-connection endpoint validates the stored configuration against the real plugin executor and reports success or the plugin error.
- `DS-R09` Repeated failed connection tests are rate-limited to protect external databases from credential brute-force attempts.
- `DS-R10` Datasource schema introspection results are cached per datasource and environment as a structure document.
- `DS-R11` CE exposes a single default environment per workspace; datasource storage is keyed by environmentId.

**Stories:**
- `DS-UC01` [P1] Developer registers a Postgres datasource (DS-R01, DS-R02, DS-R03)
  - Given an installed Postgres plugin, when a datasource with valid config is saved, then it is stored with a validity flag
  - Given a missing name or pluginId, when saving, then the request is rejected
- `DS-UC02` [P1] Developer tests the connection before building queries (DS-R08, DS-R09)
  - Given a saved datasource, when the test endpoint runs, then it reports success or the underlying connection error
- `DS-UC03` [P1] Admin removes an unused datasource (DS-R05, DS-R06)
  - Given a datasource referenced by 3 actions, when deleted, then the request fails reporting 3 queries
  - Given an unreferenced datasource, when deleted, then it and its storage are archived
- `DS-UC04` [P2] App is exported or forked (DS-R07)
  - Given a datasource with a password field, when the app is exported, then the secret value is not included

## users-access (USR) - User accounts, signup gating, invitations, password reset and email verification; membership in workspaces is granted through permission groups.
- **User**: email, username, name, state, organizationId, source, deletedAt
- **PasswordResetToken**: userId, token, expiresAt
- **EmailVerificationToken**: userId, token
- **PermissionGroupAssignment**: userId, permissionGroupId
- States User: NEW -> INVITED -> ACTIVATED
- `USR-R01` Signup is rejected when the organization disables signup or the email domain is not whitelisted, unless the email is a configured admin.
- `USR-R02` Admin-configured email addresses bypass signup restrictions and are created as admin users.
- `USR-R03` Users move through NEW, INVITED and ACTIVATED states; invited users activate after accepting.
- `USR-R04` Passwords must be between 8 and 48 characters and satisfy the strong-password pattern.
- `USR-R05` Password reset issues a time-limited token by email; presenting the token allows setting a new password.
- `USR-R06` Email verification issues a token that must be confirmed before the account is fully usable.
- `USR-R07` Workspace invitations create or attach a user and assign a permission group matching the chosen role.
- `USR-R08` Users belong to an organization; email lookups are scoped to the current organization.
- `USR-R09` The first user to register claims the super-user creation slot and becomes the instance administrator.
- `USR-R10` Login source (form vs OAuth) selects which allowed-domain whitelist applies during signup.

**Stories:**
- `USR-UC01` [P1] Visitor signs up on a self-hosted instance (USR-R01, USR-R10)
  - Given signup enabled and domain whitelisted, when a user registers, then the account is created in the current organization
  - Given signup disabled, when a non-admin registers, then the request is rejected
- `USR-UC02` [P1] First user bootstraps the instance (USR-R09)
  - Given no users exist, when the first signup happens, then that user becomes the administrator
- `USR-UC03` [P1] User resets a forgotten password (USR-R05)
  - Given a registered email, when forgot-password runs, then a token is emailed and only its holder can set a new password
- `USR-UC04` [P2] Admin invites a teammate (USR-R07, USR-R03)
  - Given an invite with Developer role, when accepted, then the user activates and receives the workspace developer permission group

## Non-functional
- `NF01` Every entity supports soft delete: deletions set a deletedAt timestamp or archive the document instead of hard-removing it.
- `NF02` Every mutating read is gated by an ACL permission checked against the caller's permission groups before touching data.
- `NF03` Datasource configuration secrets are never returned in API responses; sensitive fields are stripped on export, fork and view serialization.
- `NF04` Optimistic concurrency on page saves: an unpublished page is only overwritten when the stored updatedAt matches the client expectation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 2a86b3e on release branch; coverage is partial (core builder domains only).
- `A02` Multi-environment datasource storage exists in EE; CE exposes a single default environment and the spec notes only the CE behavior.
- `A03` Published applications can be shared publicly through a public permission group; full public-app token mechanics are treated at a high level.

## Constraints
- **team**: appsmithorg upstream community (Apache-2.0)
- **deadline**: na: continuously developed upstream project on the release branch
- **budget_monthly**: na: open-source self-hosted platform without an infrastructure budget
- **infra_allowed**: ['mongodb', 'redis', 'postgres_via_apide_url', 'plugin_executor_jvm', 'object_storage']
- **infra_forbidden**: ['mysql_primary_store', 'client_side_only_persistence']

## Technical plan
- **backend**: Java Spring Boot server (appsmith-server) with MongoDB or PostgreSQL via APPSMITH_DB_URL
- **client**: React frontend (app/client) with generated API bindings
- **cache_queue**: Redis for caching and background work
- **plugins**: isolated plugin-executor JVM processes per plugin type
- **storage**: MongoDB document store; optional object storage for assets
- `D01` Every entity is soft-deleted via deletedAt or archived documents (NF01).
  - because: Internal tools need auditability and accidental-delete recovery without backup restores.
  - rejected: Hard deletes with periodic backups only.
  - accepted_loss: Storage grows with archived data; queries must filter deletedAt everywhere.
  - revisit_when: Storage cost of archived entities becomes material.
- `D02` Unpublished/published dual copies per application, page and action; view mode serves only published state (APP-R01, APP-R06).
  - because: Editing must never break running apps; publish is an atomic snapshot copy.
  - rejected: Single live state with versioned rollback.
  - accepted_loss: Storage doubles for app definitions and publish must copy consistently.
  - revisit_when: Publish latency or storage overhead becomes a bottleneck.
- `D03` Datasource plugins run in isolated executor processes, not in the server JVM (DS-R02, DS-R08).
  - because: Untrusted connector code (JDBC drivers, scripts) must not compromise the platform.
  - rejected: In-process plugin execution for lower latency.
  - accepted_loss: Extra process lifecycle management and IPC serialization cost.
  - revisit_when: Plugin startup latency dominates user-perceived test-connection time.
- `D04` Optimistic concurrency on page saves via stored updatedAt (NF04).
  - because: Concurrent editors get a conflict instead of silent overwrite.
  - rejected: Last-write-wins or distributed locking per page.
  - accepted_loss: Users must retry on conflict; merge UX is manual.
  - revisit_when: Real-time collaborative editing is added to the roadmap.

## Data model
- **Workspace**: name, organizationId, defaultPermissionGroups, hasEnvironments, deletedAt
  - defaultPermissionGroups -> PermissionGroup (one-to-many)
  - id -> Membership (one-to-many)
  - id -> Application (one-to-many)
  - id -> Datasource (one-to-many)
- **PermissionGroup**: name, defaultDomainId, defaultDomainType, permissions, organizationId
  - defaultDomainId -> Workspace (many-to-one)
  - id -> Membership (one-to-many)
  - id -> PermissionGroupAssignment (one-to-many)
- **Membership**: userId, permissionGroupId, workspaceId
  - workspaceId -> Workspace (many-to-one)
  - permissionGroupId -> PermissionGroup (many-to-one)
  - userId -> User (many-to-one)
- **Application**: name, workspaceId, unpublishedApplicationDetail, publishedApplicationDetail, unpublishedAppLayout, publishedAppLayout, publishedPages, unpublishedCustomJSLibs, publishedCustomJSLibs, lastDeployedAt, deletedAt
  - workspaceId -> Workspace (many-to-one)
  - publishedPages -> ApplicationPage (one-to-many)
  - unpublishedApplicationDetail -> ApplicationDetail (one-to-one)
  - unpublishedApplicationDetail -> Theme (one-to-one)
  - id -> Action (one-to-many)
- **ApplicationPage**: id, name, isHidden
  - publishedPages -> Application (many-to-one)
- **ApplicationDetail**: navigationSetting, themeSetting, appPositioning, htmlLang
  - unpublishedApplicationDetail -> Application (one-to-one)
  - themeSetting -> Theme (one-to-one)
- **Theme**: name, colors, typography, isSystemTheme
  - themeSetting -> ApplicationDetail (many-to-one)
- **Page**: applicationId, unpublishedPage, publishedPage
  - applicationId -> Application (many-to-one)
  - unpublishedPage -> PageDTO (one-to-one)
  - applicationId -> Action (one-to-many)
- **PageDTO**: name, slug, customSlug, uniqueSlug, isHidden, layouts, deletedAt, dependencyMap, icon
  - dependencyMap -> ExecutableDependencyEdge (one-to-many)
  - layouts -> ActionDTO (one-to-many)
- **Action**: applicationId, workspaceId, pluginType, pluginId, unpublishedAction, publishedAction
  - applicationId -> Application (many-to-one)
  - workspaceId -> Workspace (many-to-one)
  - pluginId -> Plugin (many-to-one)
  - unpublishedAction -> ActionDTO (one-to-one)
  - unpublishedAction -> ActionCollection (one-to-many)
- **ActionDTO**: name, pageId, datasource, actionConfiguration, collectionId, runBehaviour, executeOnLoad, userSetOnLoad, deletedAt, fullyQualifiedName
  - unpublishedAction -> Action (many-to-one)
  - pageId -> Page (many-to-one)
  - datasource -> Datasource (many-to-one)
  - collectionId -> ActionCollection (many-to-one)
- **ActionCollection**: name, unpublishedCollection, publishedCollection, actions
  - actions -> ActionDTO (one-to-many)
- **ExecutableDependencyEdge**: fromId, toId, type
  - fromId -> PageDTO (many-to-many)
  - toId -> ActionDTO (many-to-many)
- **Datasource**: name, workspaceId, pluginId, pluginName, deletedAt
  - workspaceId -> Workspace (many-to-one)
  - pluginId -> Plugin (many-to-one)
  - id -> DatasourceStorage (one-to-many)
  - datasourceId -> DatasourceStructure (one-to-many)
  - datasource -> ActionDTO (one-to-many)
- **DatasourceStorage**: datasourceId, environmentId, datasourceConfiguration, isValid, invalids, messages
  - datasourceId -> Datasource (many-to-one)
- **Plugin**: id, name, type, installed, deprecated, documentation
  - pluginId -> Datasource (one-to-many)
  - pluginId -> Action (one-to-many)
- **DatasourceStructure**: datasourceId, environmentId, structure
  - datasourceId -> Datasource (many-to-one)
- **User**: email, username, name, state, organizationId, source, deletedAt
  - userId -> Membership (one-to-many)
  - userId -> PasswordResetToken (one-to-many)
  - userId -> EmailVerificationToken (one-to-many)
  - userId -> PermissionGroupAssignment (one-to-many)
- **PasswordResetToken**: userId, token, expiresAt
  - userId -> User (many-to-one)
- **EmailVerificationToken**: userId, token
  - userId -> User (many-to-one)
- **PermissionGroupAssignment**: userId, permissionGroupId
  - userId -> User (many-to-one)
  - permissionGroupId -> PermissionGroup (many-to-one)

## Contracts
- Contract `app_publish` [job] applications -> pages -> actions (APP-R03, APP-R04, APP-R05, APP-R06, PAGE-R08, ACT-R01)
  - idempotency: Publish copies unpublished detail/layout/pages into published copies atomically; archived pages stay out (APP-R03, APP-R04).
  - on_failure: Failed publish leaves the previous published snapshot intact; view mode keeps serving it (APP-R03, PAGE-R09).
- Contract `action_execute` [http] actions -> plugin-executor JVM processes (ACT-R03, ACT-R04, ACT-R09, ACT-R12, DS-R08)
  - idempotency: runBehaviour decides when actions run; view mode executes only publishedAction (ACT-R01, ACT-R03, ACT-R04).
- Contract `datasource_lifecycle` [http] datasources -> plugin-executor JVM processes -> actions (DS-R03, DS-R05, DS-R08, DS-R09, DS-R10, DS-R11)
  - idempotency: Delete is blocked while actions reference the datasource; test-connection results are cached per environment (DS-R05, DS-R10).
- Contract `acl_enforcement` [screen] users-access -> workspaces -> applications (WS-R03, WS-R04, WS-R05, WS-R07, USR-R07, USR-R08)
  - idempotency: Every mutating read checks the caller permission group before touching data (WS-R03, USR-R08, NF02).
- Contract `workspace_invite` [http] workspaces -> users-access -> SMTP email provider (WS-R06, WS-R07, USR-R07)
  - idempotency: Invitation assigns a permission group matching the chosen role; last admin cannot leave (WS-R06, WS-R07, USR-R07).
- Contract `optimistic_page_save` [http] pages -> applications (PAGE-R01, PAGE-R05, PAGE-R07, PAGE-R09)
  - idempotency: Unpublished save succeeds only when stored updatedAt matches the client expectation (PAGE-R07, NF04).

---
Gate status: OK
