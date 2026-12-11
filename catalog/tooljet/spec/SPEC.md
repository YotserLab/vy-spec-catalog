# Spec (generated; do not edit)

**Self-hostable low-code platform where builders assemble multi-page apps from components and data-source queries, then release a version that end users consume through a public or private link.**  (size L)

**Users:** super_admin: Instance operator who manages workspaces, instance settings and the super-admin login; workspace_admin: Administers one workspace: members, roles, groups, apps, data sources and settings; builder: Creates and edits apps, versions, pages, components, data sources and queries within granted permissions; end_user: Views and interacts with released apps; can only be granted view-app permissions; app_client: Anonymous or authenticated visitor of a public or embedded released app, or API caller

**Scope:** workspace (organization) membership, roles and granular permission groups; app aggregate with types front-end, workflow and module, release lifecycle and slug rules; app versions with DRAFT to PUBLISHED to RELEASED lifecycle, environments and promotion; pages, components, layouts and events scoped to a version; workspace data sources with encrypted per-environment credentials and plugin execution; version-scoped queries with server-side secret resolution and run throttling; ToolJet Database internal tables with per-environment relations and migration promotion

**Out of scope:** EE-only features: granular app permissions detail, git sync, marketplace plugins, SSO providers beyond Google/GitHub, AI builder, workflows execution detail; frontend rendering, component property catalogs and expression evaluation; deployment, Helm and infrastructure concerns; billing, licensing terms enforcement internals

## workspaces (WS) - The Organization entity is the workspace tenant boundary; each workspace has default admin, builder and end-user groups plus optional custom groups with granular permissions.
- **Workspace**: name, slug, status, settings, ssoConfigs
- **WorkspaceUser**: userId, status, role
- **PermissionGroup**: name, type, permissions, resourcePermissions
- States Workspace: active -> archived
- States WorkspaceUser: invited -> active -> archived
- `WS-R01` The Organization entity is the workspace; organizationId scopes every app, user, data source, constant and ToolJet Database table.
- `WS-R02` Every workspace is created with three default permission groups named admin, builder and end-user.
- `WS-R03` The admin default group holds every permission; granular permissions cannot be added to it.
- `WS-R04` The builder group can create and edit apps, data sources and queries but cannot administer members or instance settings.
- `WS-R05` The end-user group can only be granted view-app permissions; builder-level permissions require changing the user role first.
- `WS-R06` The last remaining admin of a workspace cannot be demoted or removed.
- `WS-R07` Custom groups can be created with granular per-resource permissions, and group admins can be assigned to manage them.
- `WS-R08` A user holding several default groups resolves to the highest-precedence role, admin over builder over end-user.
- `WS-R09` Workspace status moves from active to archived; archived workspaces are excluded from login resolution.
- `WS-R10` Workspace membership status moves invited to active to archived; invited members authenticate through the invitation flow.

**Stories:**
- `WS-UC01` [P1] Admin onboards a teammate as builder (WS-R02, WS-R10)
  - Given a workspace, when a user accepts an invite, then a workspace-user row becomes active under the builder group
- `WS-UC02` [P1] Admin tries to demote the only admin (WS-R06)
  - Given a single admin, when their role is changed, then the request is rejected until another admin exists
- `WS-UC03` [P1] Builder attempts to grant themselves admin rights (WS-R03, WS-R05)
  - Given a builder, when they try to modify the admin group or assign builder permissions to an end-user, then the server denies it
- `WS-UC04` [P2] User belongs to multiple groups (WS-R08)
  - Given a user in both end-user and builder groups, when permissions resolve, then builder rights apply

## apps (APP) - The App aggregate groups versions, pages, components and queries; non-workflow apps carry name, slug, icon and public flag on their version rows.
- **App**: name, slug, type, organizationId, currentVersionId, coRelationId, isPublic
- **AppVersion**: appId, name, slug, icon, isPublic, status, currentEnvironmentId, branchId
- **Environment**: name, priority
- `APP-R01` Apps have a type of front-end, workflow or module; modules are reusable app building blocks embeddable in other apps.
- `APP-R02` For non-workflow apps the name, slug, icon and isPublic flags live on app_versions rows, not on the apps table.
- `APP-R03` Workflow apps keep name, slug, icon and isPublic on the apps row; workflow_enabled is a version column.
- `APP-R04` Slug uniqueness is enforced per app type within a workspace branch by partial unique indexes on app_versions.
- `APP-R05` A new non-workflow app gets slug equal to its app id as a placeholder until the user renames it.
- `APP-R06` isPublic defaults to false at creation; making an app public is a separate explicit action.
- `APP-R07` Release sets apps.currentVersionId to the chosen version; reading release info before release fails with 'App is not released yet'.
- `APP-R08` End users consume only the released version; editors work on draft versions.
- `APP-R09` Deleting a module-type app is blocked while other apps on the same branch consume it.
- `APP-R10` co_relation_id is unique only per organization because git clones share it; lookups must always be org-scoped.
- `APP-R11` Opening an app never pulls from git; only stub versions trigger hydration.

**Stories:**
- `APP-UC01` [P1] Builder creates a front-end app (APP-R01, APP-R05, APP-R06)
  - Given a workspace, when a builder creates an app, then it gets a placeholder slug, isPublic false and an initial version
- `APP-UC02` [P1] Builder releases version 3 to end users (APP-R07, APP-R08)
  - Given a saved version, when released, then currentVersionId points to it and viewers see that version's content
  - Given an unreleased app, when a client requests release info, then it fails with 'App is not released yet'
- `APP-UC03` [P1] Two apps share a slug across types (APP-R04)
  - Given an app and a module, when both use slug 'reports', then both are allowed because uniqueness is per type
- `APP-UC04` [P2] Admin deletes a module still embedded elsewhere (APP-R09)
  - Given a module consumed by another app on the branch, when deleted, then the request is blocked

## versions (VER) - AppVersion is a named snapshot of an app's definition; versions move DRAFT to PUBLISHED to RELEASED, are promoted across priority-ordered environments and deep-clone their content on creation.
- **AppVersion**: appId, name, description, status, versionType, currentEnvironmentId, promotedFrom, branchId
- **Environment**: name, priority
- **WorkspaceBranch**: name, appVersionId
- States AppVersion: DRAFT -> PUBLISHED -> RELEASED
- `VER-R01` Version status only moves forward through update routes; DRAFT to PUBLISHED is accepted and any other change is rejected with 400.
- `VER-R02` Non-DRAFT versions are immutable in name and description; content edits are frozen when environment priority is above 1, status is PUBLISHED, or git freeze applies.
- `VER-R03` Saving a version flips DRAFT to PUBLISHED; clients needing further edits create a new draft.
- `VER-R04` Release is separate from version status: apps.currentVersionId selects which version end users consume.
- `VER-R05` Creating a version deep-clones settings, data sources, queries, pages, components, layouts, events and workflow bundles with old-to-new id remapping.
- `VER-R06` Version name is limited to 25 characters and git-unsafe characters are rejected.
- `VER-R07` Environments are priority-ordered, development first; promote advances a saved version's currentEnvironmentId to the next higher priority.
- `VER-R08` A DRAFT version cannot be promoted; the request's currentEnvironmentId must match the version's or the call fails with 406.
- `VER-R09` Multi-environment promotion is license-gated; without it the version stays pinned to the development environment.
- `VER-R10` Publishing or releasing a version is blocked when it references draft module pins or draft workflow pins.
- `VER-R11` The released version and the branch-head version cannot be deleted; module versions in use by apps also block deletion.
- `VER-R12` With git branching enabled only one synced DRAFT of type VERSION exists per branch; publishing a default-branch draft seeds a fresh draft.

**Stories:**
- `VER-UC01` [P1] Builder saves a draft as a named version (VER-R03, VER-R06)
  - Given a DRAFT version named 'v1.2', when saved, then status becomes PUBLISHED and name/description freeze
  - Given a 30-character name, when creating, then the request is rejected
- `VER-UC02` [P1] Builder promotes a version to staging (VER-R07, VER-R08, VER-R09)
  - Given a PUBLISHED version in development, when promoted, then currentEnvironmentId moves to the next priority environment
  - Given a DRAFT version, when promote is called, then it is rejected
- `VER-UC03` [P1] Builder clones a version to keep iterating (VER-R01, VER-R05)
  - Given a PUBLISHED version, when a new version is created from it, then a DRAFT copy exists with all content remapped to new ids
- `VER-UC04` [P2] Release blocked by draft module pin (VER-R10)
  - Given a version whose ModuleViewer pins a draft module, when release runs, then it fails naming the blocking modules

## pages-components (PGC) - Pages, components, layouts and events are the editable content of an app version; components carry a stable co_relation_id identity and values bind through mustache expressions.
- **Page**: appVersionId, name, handle, isDefault, variables, layouts
- **Component**: pageId, type, name, position, properties, styles, coRelationId
- **Layout**: pageId, dsl, order
- **Event**: componentId, trigger, action, queryId
- `PGC-R01` Pages, components, layouts and events are scoped to an app version; edits apply to the version being edited.
- `PGC-R02` Each component gets a co_relation_id at creation; it is the stable identity used to match components across versions.
- `PGC-R03` Version comparison and git sync match components by co_relation_id, falling back to name aliases within a page.
- `PGC-R04` Component properties and styles accept mustache bindings that resolve queries, components, globals, variables, constants and secrets at runtime.
- `PGC-R05` Build modes are exclusive: a visual app holds only visual components and a code-mode app holds only code-page roots; mixing is rejected with 400.
- `PGC-R06` Duplicating a page clones its components with fresh ids and remaps references inside the copied Page.variables.
- `PGC-R07` Events connect component triggers to actions such as run-query; a run-query event can request a cache refresh.
- `PGC-R08` Page.variables is a name-keyed map of {value, fxActive}; names are case-sensitive and must survive serialization untouched.
- `PGC-R09` App and page variable maps reject reserved names, module page declarations and statically detected cycles at import time.
- `PGC-R10` The component configuration catalog is shared between server and frontend via the widget-definitions package; defaults must change in both together.
- `PGC-R11` A ModuleViewer component pins a module version through moduleReferenceId, a stable UUID per version row.

**Stories:**
- `PGC-UC01` [P1] Builder adds a table component bound to a query (PGC-R01, PGC-R04, PGC-R07)
  - Given a version, when a table component is added with a run-query event, then it renders query results through mustache bindings
- `PGC-UC02` [P1] Builder duplicates a page (PGC-R06)
  - Given a page with components, when duplicated, then the copy has fresh component ids and its variables still resolve
- `PGC-UC03` [P1] Builder switches an app to code mode (PGC-R05)
  - Given a visual app, when a code-page root component is added, then the request fails with CODE_PAGE_IN_VISUAL_APP
- `PGC-UC04` [P2] Two versions are compared (PGC-R02, PGC-R03)
  - Given a renamed component present in both versions, when diffed, then it shows as one changed component, not delete plus add

## data-sources (DS) - Data sources are workspace-level connections to external systems; credentials are encrypted per environment and resolved only when a query or test runs.
- **DataSource**: name, kind, type, scope, organizationId, coRelationId
- **DataSourceVersion**: dataSourceId, isDefault, branchId, isActive
- **DataSourceVersionOptions**: dataSourceVersionId, environmentId, options
- **Credential**: value, encrypted
- States DataSourceVersion: active -> inactive (branch soft delete)
- `DS-R01` Global data sources are workspace-level and shared across apps; app-level local sources are legacy and only migrated to global.
- `DS-R02` Options are stored per environment as DataSourceVersionOptions rows; creating a source writes options to every environment of the workspace.
- `DS-R03` Option values marked encrypted are stored in a credentials table; the options JSON keeps only a credential reference.
- `DS-R04` Decrypted credentials are resolved only at query run or test-connection time on the server and are never returned by list APIs.
- `DS-R05` A sample data source auto-created per workspace cannot be deleted and hides its options from listings.
- `DS-R06` Static default sources exist one per kind (restapi, runjs, runpy, tooljetdb, workflows) with no user-editable options.
- `DS-R07` Test connection validates options through the plugin and applies SSRF checks to URL and host options.
- `DS-R08` Deleting a data source is blocked while queries still depend on it.
- `DS-R09` Options may embed workspace constant references resolved per environment at runtime, so the value follows the environment.
- `DS-R10` On a branch, deleting a data source soft-deletes its version row; released apps keep reading the default version.
- `DS-R11` OAuth2 connectors expose an authorize flow and refresh tokens on invoke when expired.
- `DS-R12` Marketplace plugin code executes inside a vm sandbox when selected by kind.

**Stories:**
- `DS-UC01` [P1] Builder registers a Postgres data source (DS-R01, DS-R02, DS-R03)
  - Given a workspace with two environments, when a Postgres source is created, then options rows exist for both environments and the password is stored encrypted
- `DS-UC02` [P1] Builder tests the connection (DS-R07)
  - Given a configured source, when test-connection runs, then the plugin validates credentials and SSRF checks guard URL options
- `DS-UC03` [P1] Admin deletes a source still in use (DS-R08)
  - Given queries referencing the source, when delete is called, then it is blocked until dependencies are removed
- `DS-UC04` [P2] Query uses a workspace secret (DS-R09, DS-R04)
  - Given options referencing {{secrets.dbPassword}}, when a query runs in staging, then the staging secret value is decrypted and used

## queries (QRY) - Queries are named, parameterized operations bound to an app version and a data source; the server resolves environment credentials and templates before invoking the connector plugin.
- **DataQuery**: appVersionId, dataSourceId, name, kind, options, transformation
- **QueryResultCache**: queryId, token, ttlSeconds, keyByUser
- `QRY-R01` A query belongs to an app version, not an app; every CRUD route is version-scoped.
- `QRY-R02` Query names are unique per app version, enforced by a transaction-scoped advisory lock rather than a DB constraint.
- `QRY-R03` Query create, update and delete are blocked on promoted versions; only the priority-1 development environment version is editable.
- `QRY-R04` Running a query resolves the environment-specific data source options, decrypts credentials and resolves mustache templates server-side.
- `QRY-R05` Plugin selection routes tooljetdb to the internal database service, marketplace plugins to a vm-sandboxed service and others to built-in connector packages.
- `QRY-R06` Plugin connections are cached per dataSourceId-environmentId pair so environments never share connections.
- `QRY-R07` Query runs are throttled per user and per app with a configurable requests-per-second budget.
- `QRY-R08` Viewer runs on public apps may be unauthenticated but still pass through the app-scoped throttler.
- `QRY-R09` A failed query returns a result object with status failed instead of an HTTP error, except permission refusals which return HTTP 201 with a tj-401 marker.
- `QRY-R10` RunJS and RunPy queries execute in the browser for apps and server-side only for workflows; they are never response-cached.
- `QRY-R11` Deleting a query removes its associated events inside the same transaction.
- `QRY-R12` Response caching is opt-in per query with ttlSeconds capped at one day and license-gated; refresh is disallowed on public apps.

**Stories:**
- `QRY-UC01` [P1] Builder creates a query on a version (QRY-R01, QRY-R02, QRY-R03)
  - Given a development version, when a query named 'get_users' is created, then a second query with the same name in that version is rejected
  - Given a promoted version, when a query is edited, then the request is blocked
- `QRY-UC02` [P1] End user triggers a query in a released app (QRY-R04, QRY-R08, QRY-R09)
  - Given a public released app, when an anonymous visitor runs a query, then credentials resolve server-side and the result or failure status returns
- `QRY-UC03` [P1] Two environments run the same query (QRY-R04, QRY-R06)
  - Given the same query in dev and staging, when run in each, then each uses its own decrypted credentials and connection pool
- `QRY-UC04` [P2] Builder enables response cache (QRY-R12)
  - Given a licensed workspace, when a query sets responseCache with ttl 3600, then repeat runs within the TTL return cached results

## tooljet-database (TDB) - ToolJet Database is a built-in Postgres store where builders create named tables that resolve to per-environment relations and are exposed to apps through a scoped PostgREST proxy.
- **InternalTable**: name, organizationId, coRelationId, deleted
- **InternalTableRelation**: internalTableId, environmentId, branchId, relationId, configurations
- **MigrationRecord**: relationId, migrationId, status
- States InternalTableRelation: active -> deleted
- `TDB-R01` An internal table is the logical table a builder names; its UUID outlives any environment or branch.
- `TDB-R02` Each internal table resolves to a physical relation per environment and branch holding column metadata.
- `TDB-R03` All workspace tables live in a schema named workspace_<organizationId>, making the workspace the tenant boundary.
- `TDB-R04` Apps query tables through a PostgREST proxy that rewrites table references through the relation resolver and issues a scoped JWT.
- `TDB-R05` DDL actions include create_table, join_tables and view_table; DML actions include list, create, update and delete rows.
- `TDB-R06` Schema changes are recorded as migrations per relation and can be replayed into another environment on promote.
- `TDB-R07` Promoting a table replays only the missing migration set into the next-priority environment.
- `TDB-R08` A table the app queries but that has no relation in the target environment hard-blocks promotion.
- `TDB-R09` Tables that resolve but are behind on migrations produce warnings, not blocks; cyclic references are reported together.
- `TDB-R10` Foreign keys in migrations are paired to parent relations by matching keys and fail closed when ambiguous.

**Stories:**
- `TDB-UC01` [P1] Builder creates a table in ToolJet Database (TDB-R01, TDB-R02, TDB-R03)
  - Given a workspace, when a table 'orders' is created, then an internal table row and per-environment relations exist under the workspace schema
- `TDB-UC02` [P1] Released app reads table rows (TDB-R04)
  - Given an app query on a ToolJet DB table, when run by an end user, then the proxy resolves the table id to the environment relation and forwards with a scoped token
- `TDB-UC03` [P1] Builder promotes schema to production (TDB-R06, TDB-R07, TDB-R08)
  - Given new columns added in development, when the table is promoted, then only the missing migrations replay into production
  - Given an app querying a table absent in production, when promote runs, then it is blocked naming the missing tables

## users-access (USR) - Authentication covers password login per workspace or globally, Google and GitHub SSO in CE, sessions via signed JWT cookie, invites and password reset; user status tracks invited, verified, active and archived.
- **User**: email, password, source, status, mfa
- **Session**: userId, token, expiry
- **PasswordResetToken**: token, expiry
- **SsoConfig**: organizationId, type, enabled
- States User: invited -> verified -> active -> archived
- `USR-R01` CE login supports password, Google and GitHub; OIDC, SAML and LDAP exist only as EE implementations with CE stubs.
- `USR-R02` Global login without a workspace resolves the default or first form-enabled workspace and may auto-create a personal workspace for super admins or when the instance allows it.
- `USR-R03` Workspace login requires that workspace's form SSO config to be enabled.
- `USR-R04` Password-domain allow and restrict lists are enforced on every form login, with workspace settings overriding instance settings.
- `USR-R05` Forgot password issues a uuid token with an expiry; reset accepts the token once and clears it, rejecting expired or unknown tokens.
- `USR-R06` Sessions are JWTs signed by the session module and stored in the tj_auth_token cookie.
- `USR-R07` User.source records origin as signup, invite, google, git, openid, ldap, saml or workspace_signup.
- `USR-R08` Login through an invitation link authenticates against an invited workspace and downgrades to global login resolution.
- `USR-R09` AI onboarding uses OTP MFA; MFA rows older than 48 hours are purged daily.
- `USR-R10` Super admins have a dedicated login path separate from workspace login.
- `USR-R11` Switching workspaces re-authorizes the user against the target workspace before issuing the session.

**Stories:**
- `USR-UC01` [P1] User signs in with email and password (USR-R02, USR-R03, USR-R04, USR-R06)
  - Given a form-enabled workspace, when credentials are valid and the domain is allowed, then a JWT session cookie is issued
  - Given a disallowed email domain, when login is attempted, then it is rejected
- `USR-UC02` [P1] User resets a forgotten password (USR-R05)
  - Given a registered email, when forgot-password runs, then a tokenized link is sent and only its unexpired holder can set a new password
- `USR-UC03` [P1] Invited user accepts workspace invitation (USR-R08)
  - Given an invite link, when the user authenticates, then membership activates in the invited workspace
- `USR-UC04` [P2] User switches between workspaces (USR-R11)
  - Given membership in two workspaces, when switching, then a new session scoped to the target workspace is issued

## Non-functional
- `NF01` Every resource is scoped by organizationId (workspace); cross-workspace access is denied at the guard layer, not the UI.
- `NF02` Data source credentials marked encrypted are stored in a separate credentials table and decrypted only at query or test time on the server.
- `NF03` Query execution is throttled per user and per app, and public-app viewer runs are allowed unauthenticated but still throttled.
- `NF04` All mutating writes go through CASL ability guards declared per module; a boot-time validator rejects routes missing them.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit ac571cb on main; coverage is partial and focuses on CE code under server/src.
- `A02` EE submodules were not inspected; edition-gated behavior is noted only where the CE contract documents it.
- `A03` Workspace branches (git) are treated at a high level; branch-aware reads treat NULL branch_id as the default branch.

## Constraints
- **team**: na: upstream open-source project (ToolJet/ToolJet) maintained by the ToolJet team; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on main
- **budget_monthly**: na: no budget; self-hosted NestJS server with Postgres, Redis and PostgREST chosen by the operator
- **infra_allowed**: ['kubernetes via helm charts', 'docker-compose', 'postgresql', 'redis', 'postgrest', 'node.js/nestjs', 'react frontend', 'plugin connector packages', 'vm sandbox for marketplace plugins']
- **infra_forbidden**: []

## Technical plan
- **backend**: NestJS (TypeScript/Node) modules under server/src/modules extending SubModule, TypeORM repositories, CASL ability guards per module (NF04)
- **database**: PostgreSQL as the platform store; workspace tables additionally live in schema workspace_<organizationId> for ToolJet Database (WS-R01, TDB-R03)
- **cache**: Redis for session/cache and throttling state in docker-compose deployments
- **app_builder_db**: PostgREST proxy exposing ToolJet Database relations to released apps with scoped JWTs (TDB-R04)
- **plugins**: Lerna monorepo under plugins/packages with 40+ connector packages; marketplace plugins run in a vm sandbox (QRY-R05, DS-R12)
- **frontend**: React + Webpack builder and viewer; released apps render pages/components from app version definitions
- **auth**: JWT sessions in tj_auth_token cookie; password, Google and GitHub SSO in CE (USR-R01, USR-R06)
- **deployment**: docker-compose for dev; Helm charts and container manifests under deploy/
- `D01` Every resource is scoped by organizationId (the workspace tenant boundary) enforced at CASL guard layer, not the UI
  - because: multi-workspace isolation must hold for apps, users, data sources and ToolJet Database tables (WS-R01, NF01, NF04)
  - rejected: relying on route-level checks or frontend filtering
  - accepted_loss: every query must carry the workspace scope
  - revisit_when: row-level security replaces application scoping
- `D02` Data source credentials marked encrypted live in a separate credentials table and decrypt only at query/test time on the server
  - because: list APIs must never expose secrets while queries need plaintext to connect (DS-R03, DS-R04, NF02)
  - rejected: storing plaintext options or returning decrypted values to clients
  - accepted_loss: credential resolution happens per query run
  - revisit_when: a secrets manager replaces the credentials table
- `D03` Queries belong to app versions, not apps; only the priority-1 development environment version is editable
  - because: versions are the unit of release and promotion, so query edits must follow version immutability (QRY-R01, QRY-R03, VER-R02)
  - rejected: queries bound to the app with per-environment overrides
  - accepted_loss: promoting content requires cloning queries into the next version
  - revisit_when: shared query libraries across versions are needed
- `D04` ToolJet Database tables are logical names resolving to per-environment Postgres relations, promoted by replaying migrations
  - because: builders need stable table names while each environment keeps its own physical schema (TDB-R01, TDB-R02, TDB-R06, TDB-R07)
  - rejected: one physical table shared across environments
  - accepted_loss: promotion can be blocked or warned by missing migrations
  - revisit_when: environment drift makes migration replay unreliable

## Data model
- **Workspace**: name, slug, status, settings, ssoConfigs
  - organizationId -> WorkspaceUser (one-to-many)
  - organizationId -> PermissionGroup (one-to-many)
  - organizationId -> App (one-to-many)
  - organizationId -> DataSource (one-to-many)
  - organizationId -> User (many-to-many)
- **WorkspaceUser**: userId, status, role
  - organizationId -> Workspace (many-to-one)
  - userId -> User (many-to-one)
  - role -> PermissionGroup (many-to-many)
- **PermissionGroup**: name, type, permissions, resourcePermissions
  - organizationId -> Workspace (many-to-one)
  - role -> WorkspaceUser (many-to-many)
- **User**: email, password, source, status, mfa
  - userId -> Session (one-to-many)
  - userId -> PasswordResetToken (one-to-many)
  - userId -> WorkspaceUser (one-to-many)
  - organizationId -> SsoConfig (one-to-many)
- **Session**: userId, token, expiry
  - userId -> User (many-to-one)
- **PasswordResetToken**: token, expiry
  - userId -> User (many-to-one)
- **SsoConfig**: organizationId, type, enabled
  - organizationId -> Workspace (many-to-one)
  - organizationId -> User (one-to-many)
- **App**: name, slug, type, organizationId, currentVersionId, coRelationId, isPublic
  - organizationId -> Workspace (many-to-one)
  - appId -> AppVersion (one-to-many)
  - currentVersionId -> AppVersion (one-to-one)
- **AppVersion**: appId, name, slug, icon, isPublic, status, currentEnvironmentId, branchId
  - appId -> App (many-to-one)
  - currentEnvironmentId -> Environment (many-to-one)
  - branchId -> WorkspaceBranch (many-to-one)
  - appVersionId -> Page (one-to-many)
  - appVersionId -> DataQuery (one-to-many)
  - appVersionId -> DataSourceVersion (one-to-many)
- **Environment**: name, priority
  - currentEnvironmentId -> AppVersion (one-to-many)
  - environmentId -> DataSourceVersionOptions (one-to-many)
  - environmentId -> InternalTableRelation (one-to-many)
- **WorkspaceBranch**: name, appVersionId
  - appVersionId -> AppVersion (one-to-one)
  - appVersionId -> App (many-to-one)
- **Page**: appVersionId, name, handle, isDefault, variables, layouts
  - appVersionId -> AppVersion (many-to-one)
  - pageId -> Component (one-to-many)
  - pageId -> Layout (one-to-many)
- **Component**: pageId, type, name, position, properties, styles, coRelationId
  - pageId -> Page (many-to-one)
  - componentId -> Event (one-to-many)
- **Layout**: pageId, dsl, order
  - pageId -> Page (many-to-one)
- **Event**: componentId, trigger, action, queryId
  - componentId -> Component (many-to-one)
  - queryId -> DataQuery (many-to-one)
- **DataSource**: name, kind, type, scope, organizationId, coRelationId
  - organizationId -> Workspace (many-to-one)
  - dataSourceId -> DataSourceVersion (one-to-many)
  - dataSourceId -> DataQuery (one-to-many)
  - dataSourceId -> Credential (one-to-many)
- **DataSourceVersion**: dataSourceId, isDefault, branchId, isActive
  - dataSourceId -> DataSource (many-to-one)
  - dataSourceVersionId -> DataSourceVersionOptions (one-to-many)
  - branchId -> AppVersion (many-to-one)
- **DataSourceVersionOptions**: dataSourceVersionId, environmentId, options
  - dataSourceVersionId -> DataSourceVersion (many-to-one)
  - environmentId -> Environment (many-to-one)
  - options -> Credential (many-to-one)
- **Credential**: value, encrypted
  - options -> DataSourceVersionOptions (one-to-many)
- **DataQuery**: appVersionId, dataSourceId, name, kind, options, transformation
  - appVersionId -> AppVersion (many-to-one)
  - dataSourceId -> DataSource (many-to-one)
  - queryId -> Event (one-to-many)
  - queryId -> QueryResultCache (one-to-many)
- **QueryResultCache**: queryId, token, ttlSeconds, keyByUser
  - queryId -> DataQuery (many-to-one)
- **InternalTable**: name, organizationId, coRelationId, deleted
  - organizationId -> Workspace (many-to-one)
  - internalTableId -> InternalTableRelation (one-to-many)
  - relationId -> MigrationRecord (one-to-many)
- **InternalTableRelation**: internalTableId, environmentId, branchId, relationId, configurations
  - internalTableId -> InternalTable (many-to-one)
  - environmentId -> Environment (many-to-one)
  - relationId -> MigrationRecord (one-to-many)
- **MigrationRecord**: relationId, migrationId, status
  - relationId -> InternalTableRelation (many-to-one)

## Contracts
- Contract `builder_api` [http] builder_clients -> workspaces -> apps -> versions -> pages-components -> data-sources -> queries -> users-access (APP-R01, APP-R04, APP-R07, VER-R01, VER-R02, VER-R03, QRY-R01, QRY-R02, WS-R01, NF04)
  - idempotency: mutations are version-scoped and transactional; query names are unique per version via advisory lock (QRY-R02, QRY-R11)
- Contract `released_app_viewer` [http] app_visitors -> apps -> queries (APP-R07, APP-R08, APP-R10, QRY-R04, QRY-R07, QRY-R08, QRY-R09)
  - idempotency: viewers only consume apps.currentVersionId and public-app query runs are throttled but unauthenticated (APP-R07, APP-R08, QRY-R08)
- Contract `query_execution` [http] queries -> connector_plugins (QRY-R04, QRY-R05, QRY-R06, QRY-R07, QRY-R09, QRY-R10, DS-R07, DS-R11, DS-R12)
  - idempotency: plugin connections are cached per dataSourceId-environmentId and OAuth tokens refresh inside invoke with one retry (QRY-R05, QRY-R06, DS-R11)
  - on_failure: failed queries return a result object with status failed rather than HTTP errors; credential or permission refusals surface as tj-401 (QRY-R09)
- Contract `tooljet_database_proxy` [http] tooljet-database -> postgrest -> end_user_apps (TDB-R03, TDB-R04, TDB-R05)
  - idempotency: PostgREST proxy rewrites table refs through the relation resolver with a scoped JWT; DDL/DML map to fixed action sets (TDB-R04, TDB-R05)
- Contract `schema_migrations` [job] tooljet-database -> tooljet-database (TDB-R01, TDB-R02, TDB-R06, TDB-R07, TDB-R08, TDB-R09, TDB-R10)
  - idempotency: promote replays only the missing migration set per relation; foreign keys fail closed on ambiguity (TDB-R06, TDB-R07, TDB-R10)
  - on_failure: tables with no relation in the target environment hard-block promotion; behind-migration tables warn (TDB-R08, TDB-R09)
- Contract `auth_sessions` [http] users-access -> login_clients (USR-R01, USR-R02, USR-R03, USR-R04, USR-R05, USR-R06, USR-R10, USR-R11)
  - idempotency: password reset tokens are single-use with expiry; workspace switch re-authorizes before issuing a session (USR-R05, USR-R11)

---
Gate status: OK
