# Spec (generated; do not edit)

**Supabase platform dashboard (Studio) for managing organizations, Postgres projects and their auth, database, edge functions, billing and observability surfaces through a Management API.**  (size L)

**Users:** org_owner: Organization owner with full control over members, projects, billing and deletion; org_administrator: Organization administrator who manages members, projects and settings but cannot delete the org or change ownership; org_developer: Organization developer who can manage projects and developer surfaces within role limits; org_read_only: Organization member with read-only visibility into projects and settings; platform_admin: Supabase staff operator who can perform support and maintenance actions across organizations; api_consumer: External script or CI pipeline authenticating to the Management API with an access token or API key; end_user: End user of a hosted project managed through the project's own auth (GoTrue), not a Studio user

**Scope:** Organizations: creation, members, roles, invitations and org-level settings; Projects: creation, status lifecycle, pause/restore/restart, transfer, upgrade and compute add-ons; Access control: org roles, project API keys, JWT signing keys, auth user administration, access tokens and OAuth apps; Database surfaces: table editor, SQL editor, migrations, backups, extensions, roles and advisors; Edge functions: deployment, secrets, logs and JWT verification settings; Billing: plans, subscriptions, usage metrics, spend caps, credits, invoices and payment methods; Observability: logs explorer, analytics, reports and service status

**Out of scope:** The backend services themselves (GoTrue auth, PostgREST, Realtime, Storage, postgres-meta) which live in separate repos; The www marketing site, docs content and design-system component library; Self-hosted CLI and local development Docker stack internals; The lite-studio experimental app

## organizations (ORG) - Organizations as the top-level tenancy boundary: creation, members with fixed and custom roles, invitations, org settings, MFA enforcement and audit logs.
- **Organization**: name, slug, billing_email, tax_id, allowed_release_channels
- **OrganizationMember**: organization_id, user_id, role
- **OrganizationInvitation**: email, role, token, expires_at
- **OrganizationRole**: name, permissions
- States Organization: absent -> active -> deleted
- States OrganizationInvitation: sent -> accepted | expired | revoked
- `ORG-R01` An organization is identified by a unique slug and groups projects, members, roles and billing under one tenant.
- `ORG-R02` Fixed member roles are ordered Owner, Administrator, Developer, Read-only and None; custom org-scoped roles can be created with granular permissions.
- `ORG-R03` Exactly one owner exists per organization; ownership transfer is an explicit privileged operation.
- `ORG-R04` Members join by accepting an email invitation carrying a role and an expiring token.
- `ORG-R05` Removing a member revokes their access to all organization projects immediately.
- `ORG-R06` Deleting an organization requires billing settlement and cascades to member access; projects may be transferred out first.
- `ORG-R07` Organizations can enforce MFA for all members; members without MFA are restricted until enrolled.
- `ORG-R08` Organization audit logs record member, role, project and billing changes with actor and timestamp.
- `ORG-R09` Available regions for new projects are constrained by the organization's plan and provider agreements.
- `ORG-R10` Free-tier organizations are limited in the number of active free projects.
- `ORG-R11` Organization settings include name, billing email, tax id, release channels and credit/discount codes.
- `ORG-R12` Role assignment is validated against the assigner's own permissions; nobody can grant a role above their level.
- `ORG-R13` Organization-level API restrictions can ban IPs or restrict network access for project endpoints.
- `ORG-R14` Orgs linked to cloud marketplaces (AWS) inherit billing through the marketplace instead of direct payment methods.
- `ORG-R15` Custom roles are scoped to the organization and cannot exceed the permission ceiling of the built-in roles they derive from.

**Stories:**
- `ORG-UC01` [P1] User creates an organization and invites a teammate as developer (ORG-R01, ORG-R02, ORG-R04)
  - Given a signed-in user, when they create an org and invite a member as Developer, then the invitee accepts and gains project access
- `ORG-UC02` [P1] Owner transfers a project out before deleting the organization (ORG-R03, ORG-R06)
  - Given an org with projects, when the owner transfers projects to another org and deletes it, then member access ends and projects survive elsewhere
- `ORG-UC03` [P2] Admin enforces MFA across the organization (ORG-R07)
  - Given MFA enforcement enabled, when a member without MFA signs in, then they must enroll before accessing org resources
- `ORG-UC04` [P3] Admin creates a custom read-mostly role (ORG-R02, ORG-R12, ORG-R15)
  - Given an administrator, when they define a custom role with selected permissions, then members can be assigned it within the permission ceiling

## projects (PRJ) - Postgres projects as the deployable unit: creation, status lifecycle, pause/restore/restart, transfer between orgs, plan upgrades and compute add-ons.
- **Project**: ref, name, organization_id, region, status, database, infra_compute_size
- **ProjectAddon**: project_ref, type, variant
- **ProjectMember**: project_ref, user_id, role
- States Project: absent -> coming_up -> active_healthy | active_unhealthy -> pausing -> paused -> restoring -> active_healthy | going_down -> removed | init_failed
- `PRJ-R01` Every project belongs to exactly one organization and is identified by a unique ref used in all API paths.
- `PRJ-R02` Project creation is asynchronous: the project enters coming_up while infrastructure provisions, then becomes active.
- `PRJ-R03` Project status is one of coming up, active healthy, active unhealthy, pausing, paused, restoring, going down, init failed or removed, and is polled via a status endpoint.
- `PRJ-R04` Pausing a project stops compute billing while preserving data; restore returns it to active.
- `PRJ-R05` Restart and restart-services operations recycle project processes without changing status semantics.
- `PRJ-R06` Projects can be transferred between organizations after validation; billing and member access follow the new org.
- `PRJ-R07` Plan upgrades change entitlements and limits; downgrades may be blocked while usage exceeds the target plan.
- `PRJ-R08` Compute add-ons adjust instance size and are billed as usage on top of the plan.
- `PRJ-R09` Deleting a project is destructive and irreversible; it enters going_down then removed.
- `PRJ-R10` Project members can be granted per-project roles that scope access below the organization role.
- `PRJ-R11` Each project exposes per-service connection details (database, API URLs) derived from its ref and region.
- `PRJ-R12` Init-failed projects can be inspected and retried or deleted by admins.
- `PRJ-R13` Read replicas can be provisioned for a project as a separate billed resource.
- `PRJ-R14` Project settings include database password reset, network restrictions, SSL enforcement and PITR configuration.
- `PRJ-R15` Project list queries are paginated and filterable by organization, status and region.

**Stories:**
- `PRJ-UC01` [P1] Org member creates a project and waits for it to become active (PRJ-R01, PRJ-R02, PRJ-R03)
  - Given an organization, when a member creates a project in an allowed region, then it provisions and reaches active_healthy
- `PRJ-UC02` [P1] Owner pauses an inactive project to stop compute charges (PRJ-R04)
  - Given an active project, when the owner pauses it, then status moves through pausing to paused and data is preserved
- `PRJ-UC03` [P2] Owner transfers a project to another organization (PRJ-R06)
  - Given a project, when transferred to a target org with capacity, then ownership, billing and access move atomically
- `PRJ-UC04` [P2] Member upgrades the project plan when usage grows (PRJ-R07, PRJ-R08)
  - Given a project near its limits, when upgraded, then new entitlements apply and compute add-ons can be adjusted

## access-control (ACC) - Layered access control: org member roles, project API keys, JWT signing keys, auth user administration, personal/scoped access tokens for the Management API and OAuth apps.
- **ApiKey**: project_ref, type, name, prefix, disabled
- **JwtSigningKey**: project_ref, algorithm, status
- **AuthUser**: project_ref, email, role, banned_until, mfa_factors
- **AccessToken**: user_id, name, scopes, expires_at
- **OAuthApp**: project_ref, client_id, redirect_uris
- States ApiKey: active -> disabled -> revoked
- States AccessToken: active -> expired | revoked
- States AuthUser: invited -> active -> banned | deleted
- `ACC-R01` Project API keys come in legacy anon/service-role types and newer publishable/secret types; secret keys must never be exposed client-side.
- `ACC-R02` API keys can be disabled without deletion; disabled keys reject all requests.
- `ACC-R03` Legacy API keys can be toggled off globally per project during migration to the new key system.
- `ACC-R04` JWT signing keys per project sign project-issued tokens; keys can be created, updated and deleted with status tracking.
- `ACC-R05` Auth user administration (create, invite, update, delete, ban, reset password, send magic link/OTP) runs against the project's auth service with admin privileges.
- `ACC-R06` Banning an auth user sets banned_until and blocks their sessions without deleting the account.
- `ACC-R07` Deleting an auth user removes the account and can optionally delete associated MFA factors first.
- `ACC-R08` Personal access tokens authenticate Management API calls with user identity and optional scoped permissions.
- `ACC-R09` Scoped access tokens restrict the Management API surface to explicitly granted permissions per organization.
- `ACC-R10` OAuth apps registered on a project define client ids and redirect URIs for third-party sign-in.
- `ACC-R11` Auth configuration per project covers providers, hooks, JWT expiry, password rules and spam protection.
- `ACC-R12` Role-based access on auth users distinguishes anonymous, authenticated, service_role and custom roles for RLS.
- `ACC-R13` Key and token secrets are shown once at creation and stored hashed; the UI never re-displays them.
- `ACC-R14` Access token expiration is enforced server-side; expired tokens are rejected even if not yet revoked.
- `ACC-R15` Privilege inspection surfaces which database roles and grants a user or API key effectively holds.

**Stories:**
- `ACC-UC01` [P1] Developer creates a publishable and secret API key pair for a project (ACC-R01, ACC-R02, ACC-R13)
  - Given a project, when the developer creates keys, then the secret is shown once and both keys can be disabled later
- `ACC-UC02` [P1] Admin invites and manages end users of a project's auth (ACC-R05, ACC-R06, ACC-R07)
  - Given a project auth admin, when they invite a user by email, then the user can authenticate; banning blocks sessions without deletion
- `ACC-UC03` [P2] User creates a scoped access token for CI automation (ACC-R08, ACC-R09, ACC-R14)
  - Given an org member, when they mint a token with project-read scopes, then API calls outside those scopes are denied
- `ACC-UC04` [P3] Admin rotates JWT signing keys (ACC-R04)
  - Given a project, when a new signing key is created and activated, then tokens signed by the old key follow the rollover policy

## database-studio (DBS) - Database management surfaces: table editor, SQL editor with safety checks, migrations, backups and PITR, extensions, roles, privileges and advisors.
- **TableDefinition**: project_ref, schema, name, columns, constraints
- **Migration**: project_ref, name, statements, applied_at
- **Backup**: project_ref, type, status, created_at
- **Extension**: project_ref, name, version, schema
- States Migration: draft -> applied | failed
- States Backup: requested -> running -> completed | failed
- `DBS-R01` Schema changes are expressed as SQL executed through a guarded path that blocks or warns on destructive statements depending on context.
- `DBS-R02` Migrations are versioned named SQL bundles applied in order; applied migrations are immutable.
- `DBS-R03` The table editor generates DDL for create/alter/drop and row-level operations while respecting foreign keys and constraints.
- `DBS-R04` The SQL editor supports ad-hoc queries with result pagination and query performance hints.
- `DBS-R05` Physical backups can be enabled per project; on-demand backups are requested and tracked to completion.
- `DBS-R06` Point-in-time recovery restores the database to a chosen timestamp within the retention window.
- `DBS-R07` Extensions are installed per database from an allowlist with schema placement options.
- `DBS-R08` Database roles and privileges are inspected and modified through generated GRANT/REVOKE statements.
- `DBS-R09` Advisors surface index, security and performance recommendations computed from catalog statistics.
- `DBS-R10` Publications, replication slots and foreign tables are manageable for read-replica and ETL setups.
- `DBS-R11` Database webhooks and event triggers can invoke edge functions on table changes.
- `DBS-R12` Vault secrets store encrypted key-value pairs usable by database functions without exposing plaintext.
- `DBS-R13` Schema diffing compares remote database state against local migration files to detect drift.
- `DBS-R14` Connection strings and pooler configuration (Supavisor/PgBouncer) are exposed per project with max-connection settings.
- `DBS-R15` Database size, table sizes and slow-query statistics are queryable for capacity planning.

**Stories:**
- `DBS-UC01` [P1] Developer creates a table through the visual editor (DBS-R03, DBS-R01)
  - Given a project, when the developer defines columns and constraints, then DDL is generated and applied to the database
- `DBS-UC02` [P1] Developer applies a migration to production (DBS-R02, DBS-R01)
  - Given pending migration files, when applied, then statements run in order and failures mark the migration failed without partial state claims
- `DBS-UC03` [P2] Owner enables backups and performs a PITR restore (DBS-R05, DBS-R06)
  - Given physical backups enabled, when restoring to a timestamp, then the database returns to that point within retention
- `DBS-UC04` [P3] Developer reviews advisor recommendations (DBS-R09)
  - Given a project, when advisors run, then index and security findings are listed with suggested fixes

## edge-functions (EFN) - Edge functions per project: deployment versions, environment secrets, JWT verification toggle, invocation logs and function management.
- **EdgeFunction**: project_ref, slug, name, status, verify_jwt, version
- **EdgeFunctionSecret**: project_ref, function_slug, name
- **EdgeFunctionLog**: project_ref, function_slug, level, timestamp
- States EdgeFunction: absent -> deployed -> active | failed
- States EdgeFunctionSecret: set -> rotated | deleted
- `EFN-R01` Each edge function has a unique slug per project and a deployed version; deployments are immutable versions.
- `EFN-R02` verify_jwt toggles whether the gateway requires a valid JWT before invoking the function.
- `EFN-R03` Function secrets are encrypted environment variables scoped per function, write-only after creation.
- `EFN-R04` Secrets can be bulk-set and individually deleted; deleting a secret affects subsequent invocations only.
- `EFN-R05` Invocation logs capture level, message and timestamp per function for debugging and auditing.
- `EFN-R06` Functions are invoked through project gateway URLs; public functions bypass JWT when verify_jwt is off.
- `EFN-R07` Database webhooks and triggers can target edge functions as handlers for data-change events.
- `EFN-R08` Function status reflects the latest deployment health; failed deploys do not replace the active version.
- `EFN-R09` Functions share project-level resource limits; heavy functions can hit execution timeouts.
- `EFN-R10` Deleting a function removes its secrets and stops invocations but preserves historical logs per retention.
- `EFN-R11` Function code is deployed as bundles; source maps and dependencies are handled by the build pipeline.
- `EFN-R12` Only organization members with developer-or-above roles may deploy or modify functions.
- `EFN-R13` Log queries are filterable by function, level and time range with pagination.
- `EFN-R14` Function invocations propagate request context (auth header, request id) to the runtime.
- `EFN-R15` Edge function management is unavailable on plans or self-hosted deployments without the functions service.

**Stories:**
- `EFN-UC01` [P1] Developer deploys a function and sets its secrets (EFN-R01, EFN-R03, EFN-R08)
  - Given a project, when a developer deploys a function bundle, then it becomes active and secrets can be configured
- `EFN-UC02` [P1] External client invokes a public function (EFN-R02, EFN-R06)
  - Given verify_jwt disabled, when an unauthenticated request hits the function URL, then it executes
- `EFN-UC03` [P2] Developer debugs failures via invocation logs (EFN-R05, EFN-R13)
  - Given a failing function, when logs are queried by level and time, then error entries with timestamps are returned

## billing (BIL) - Billing and monetization: plans and entitlements, subscriptions, usage-based metrics, spend caps, credits, invoices and payment methods.
- **Subscription**: organization_id, plan, status, billing_cycle
- **UsageMetric**: organization_id, metric, quantity, period
- **Invoice**: organization_id, amount, status, period
- **CreditBalance**: organization_id, amount, source
- **PaymentMethod**: organization_id, brand, last4, is_default
- States Subscription: trialing -> active -> past_due -> canceled
- States Invoice: draft -> open -> paid | void
- `BIL-R01` Each organization has at most one active subscription tied to a plan that defines entitlements and limits.
- `BIL-R02` Usage metrics (database size, egress, edge function invocations, auth MAU) are metered per billing period and drive overage charges.
- `BIL-R03` A spend cap limits usage-based charges; when reached, overage services are throttled or paused until the cap is raised.
- `BIL-R04` Credits can be granted or purchased and are consumed before monetary charges apply.
- `BIL-R05` Invoices are generated per billing cycle, can be paid or voided, and list line items per metric.
- `BIL-R06` Payment methods are stored via the payment provider; only brand, last4 and default status are visible in Studio.
- `BIL-R07` Plan changes take effect immediately or at cycle end depending on direction; downgrades respect current usage.
- `BIL-R08` Trial subscriptions convert to paid or lapse to free-tier limits when the trial ends.
- `BIL-R09` Marketplace-linked organizations bill through the marketplace and cannot use direct payment methods.
- `BIL-R10` Free projects are limited per organization; exceeding requires a paid plan.
- `BIL-R11` Usage dashboards expose current-period consumption per metric with forecast indicators.
- `BIL-R12` Billing roles restrict who can change payment methods, plans or spend caps.
- `BIL-R13` Tax IDs on the organization affect invoice tax calculation.
- `BIL-R14` Paused projects stop accruing compute charges but storage and other metrics may still meter.
- `BIL-R15` Invoice and payment history is retained and exportable for accounting.

**Stories:**
- `BIL-UC01` [P1] Org hits its spend cap and overage services pause (BIL-R02, BIL-R03)
  - Given a spend cap configured, when usage charges reach it, then billable overages stop until the cap is raised
- `BIL-UC02` [P1] Owner upgrades the organization plan mid-cycle (BIL-R01, BIL-R07)
  - Given an active subscription, when upgraded, then new entitlements apply and proration is invoiced
- `BIL-UC03` [P2] Owner adds credits to cover usage (BIL-R04)
  - Given a credit balance, when usage accrues, then credits are consumed before card charges
- `BIL-UC04` [P3] Finance downloads invoices for the year (BIL-R05, BIL-R15)
  - Given paid invoices, when the owner requests history, then invoice list with amounts and statuses is returned

## observability (OBS) - Operational visibility: logs explorer over project services, usage analytics and reports, advisor findings and platform service status.
- **LogEntry**: project_ref, service, level, timestamp, message
- **Report**: organization_id, type, period, data
- **ServiceStatus**: service, status, incident
- States ServiceStatus: operational -> degraded | outage -> operational
- `OBS-R01` The logs explorer queries per-project service logs (postgres, auth, storage, edge functions, realtime) with filters on level, time range and text.
- `OBS-R02` Log queries are powered by a columnar analytics store and support SQL for advanced filtering.
- `OBS-R03` Log retention depends on the plan; older logs may be unavailable beyond the retention window.
- `OBS-R04` Usage reports aggregate metrics per organization and project for capacity and cost review.
- `OBS-R05` Advisor findings (security, performance) are surfaced alongside logs for remediation.
- `OBS-R06` Platform service status reports operational, degraded or outage states per service with incident history.
- `OBS-R07` Project health status (active healthy vs unhealthy) derives from service checks and feeds the project status machine.
- `OBS-R08` Report data is generated periodically and cached; real-time queries hit live sources only for current periods.
- `OBS-R09` Log access requires organization membership with at least developer role.
- `OBS-R10` Sensitive values in logs are redacted by the logging pipeline before storage.
- `OBS-R11` Edge function and auth logs share the same explorer with service-specific field schemas.
- `OBS-R12` Status page data is public for platform services but project-level health requires authentication.
- `OBS-R13` Report exports produce downloadable artifacts for accounting and compliance.
- `OBS-R14` Log volume is itself metered and counts toward plan limits.
- `OBS-R15` Incident history on the status page links degraded periods to affected services and resolution times.

**Stories:**
- `OBS-UC01` [P1] Developer investigates a failing edge function via logs (OBS-R01, OBS-R02, OBS-R11)
  - Given a project, when the developer filters edge-function logs by error level and time, then matching entries are returned
- `OBS-UC02` [P2] Owner reviews monthly usage report (OBS-R04, OBS-R08)
  - Given a billing period, when the report is requested, then per-project usage aggregates are returned
- `OBS-UC03` [P3] User checks platform status during an outage (OBS-R06, OBS-R12, OBS-R15)
  - Given a service incident, when the status page is viewed, then degraded state and incident timeline are shown

## Non-functional
- `NF01` All platform mutations go through the Management API with typed contracts; the UI never calls backend services directly.
- `NF02` Project status is asynchronous and polled; long operations (pause, restore, upgrade) show intermediate states.
- `NF03` Platform-only features are gated by IS_PLATFORM and entitlements; self-hosted deployments degrade gracefully.
- `NF04` Secrets (database passwords, API keys, JWT secrets, edge function secrets) are write-only in the UI and never re-displayed.
- `NF05` Organization audit logs record sensitive administrative actions with actor and timestamp.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream supabase/supabase at commit 95dd618e9582b26c5abc7a5899826beb7260520b on branch master.
- `A02` Coverage focuses on the Studio dashboard and its Management API contracts; the separate backend service repos are out of scope.
- `A03` Project statuses follow the platform state machine observed in project-status endpoints: coming up, active healthy/unhealthy, pausing, paused, restoring, going down, init failed and removed.
- `A04` Organization fixed roles are Owner, Administrator, Developer, Read-only and None, plus custom org-scoped roles.

## Constraints
- **team**: Supabase Inc. engineering team plus open-source community contributors
- **deadline**: na: continuous-release hosted platform dashboard, not deadline-bound
- **budget_monthly**: na: internal platform tooling; no per-project infrastructure budget applies to the dashboard
- **infra_allowed**: ['Next.js Node.js runtime (Vercel or self-hosted Docker for Studio)', 'Supabase Management API as the only mutation path to platform services', 'Postgres-backed platform services reached exclusively through their APIs', 'Stripe payment provider for billing and payment methods']
- **infra_forbidden**: ['kubernetes as a runtime requirement for Studio', 'kafka', 'service mesh', 'direct database access from the dashboard to hosted projects']

## Technical plan
- **frontend**: Next.js + React + TypeScript monorepo app (apps/studio) with generated route tree
- **api_layer**: Typed Management API client; OpenAPI types generated into packages/api-types
- **state**: TanStack Query server state with zod-validated API contracts
- **backend_services**: External platform services (GoTrue, PostgREST, Realtime, Storage, Edge runtime, postgres-meta) reached only via APIs
- **billing**: Stripe payment provider abstracted behind billing roles and entitlements
- **observability**: Log/analytics backends queried through platform APIs with service-status surface
- **deployment**: Vercel for hosted Studio; self-hostable Docker image with IS_PLATFORM feature gating (NF03)
- `D01` Route every platform mutation through the Management API; the UI never calls backend services directly (NF01)
  - because: The platform owns provisioning, billing and infra invariants; constraints.infra_forbidden bans direct database access from the dashboard
  - rejected: Direct calls from Studio to GoTrue, PostgREST, Storage or project databases
  - accepted_loss: Every operation pays an extra API hop and inherits Management API latency
  - revisit_when: A backend service offers an official low-latency channel the Management API cannot proxy
- `D02` Generate Management API types from the platform OpenAPI spec into packages/api-types
  - because: constraints.team is a product engineering team; codegen keeps the dashboard contract in sync with the platform without hand-maintained DTOs
  - rejected: Hand-written request/response interfaces per endpoint
  - accepted_loss: A codegen step and CI drift check are required on every API change
  - revisit_when: OpenAPI coverage gaps force manual type overrides
- `D03` Gate platform-only features behind IS_PLATFORM and entitlements so self-hosted deployments degrade gracefully (NF03)
  - because: The same codebase serves hosted and self-hosted Studio; constraints.infra_allowed lists both runtimes
  - rejected: Maintaining a separate self-hosted fork or stripping platform code at build time
  - accepted_loss: Feature-flag branching scattered across billing, projects and edge-function surfaces
  - revisit_when: Self-hosted usage justifies a dedicated minimal build
- `D04` Treat all secrets (database passwords, JWT secrets, edge function secrets, API keys) as write-only (NF04)
  - because: Secrets must never be re-displayed; the platform stores them and the dashboard only writes or rotates
  - rejected: Retrievable secret display with audit logging
  - accepted_loss: Lost secrets require rotation instead of recovery
  - revisit_when: A compliance regime mandates retrievable secrets with strong audit
- `D05` Model project lifecycle as an asynchronous state machine polled through the status endpoint (NF02)
  - because: Provisioning, pause, restore and upgrades take minutes; synchronous calls would time out under real infra constraints
  - rejected: Synchronous provisioning calls that block until the project is active
  - accepted_loss: UI complexity for intermediate states and polling
  - revisit_when: Platform provisioning becomes fast enough for synchronous UX

## Data model
- **Organization**: id: uuid, name: string, slug: string, billing_email: string, tax_id: string, allowed_release_channels: list
  - members -> OrganizationMember (one-to-many)
  - invitations -> OrganizationInvitation (one-to-many)
  - roles -> OrganizationRole (one-to-many)
  - subscription -> Subscription (one-to-one)
  - usage_metrics -> UsageMetric (one-to-many)
  - invoices -> Invoice (one-to-many)
  - credit_balance -> CreditBalance (one-to-one)
  - payment_methods -> PaymentMethod (one-to-many)
  - reports -> Report (one-to-many)
  - projects -> Project (one-to-many)
- **OrganizationMember**: id: uuid, organization_id: uuid FK, user_id: uuid, role: string
  - organization_id -> Organization (many-to-one)
- **OrganizationInvitation**: id: uuid, email: string, role: string, token: string, expires_at: timestamp
  - organization_id -> Organization (many-to-one)
- **OrganizationRole**: id: uuid, name: string, permissions: list
- **Project**: ref: string unique, name: string, organization_id: uuid FK, region: string, status: enum(coming_up,active_healthy,active_unhealthy,pausing,paused,restoring,going_down,init_failed,removed), database: object, infra_compute_size: string
  - organization_id -> Organization (many-to-one)
  - addons -> ProjectAddon (one-to-many)
  - members -> ProjectMember (one-to-many)
  - api_keys -> ApiKey (one-to-many)
  - jwt_keys -> JwtSigningKey (one-to-many)
  - auth_users -> AuthUser (one-to-many)
  - oauth_apps -> OAuthApp (one-to-many)
  - tables -> TableDefinition (one-to-many)
  - migrations -> Migration (one-to-many)
  - backups -> Backup (one-to-many)
  - extensions -> Extension (one-to-many)
  - edge_functions -> EdgeFunction (one-to-many)
  - function_logs -> EdgeFunctionLog (one-to-many)
  - log_entries -> LogEntry (one-to-many)
- **ProjectAddon**: id: uuid, project_ref: string FK, type: string, variant: string
  - project_ref -> Project (many-to-one)
- **ProjectMember**: id: uuid, project_ref: string FK, user_id: uuid, role: string
  - project_ref -> Project (many-to-one)
- **ApiKey**: id: uuid, project_ref: string FK, type: string, name: string, prefix: string, disabled: bool
  - project_ref -> Project (many-to-one)
- **JwtSigningKey**: id: uuid, project_ref: string FK, algorithm: string, status: string
  - project_ref -> Project (many-to-one)
- **AuthUser**: id: uuid, project_ref: string FK, email: string, role: string, banned_until: timestamp, mfa_factors: list
  - project_ref -> Project (many-to-one)
- **AccessToken**: id: uuid, user_id: uuid FK, name: string, scopes: list, expires_at: timestamp
  - user_id -> AuthUser (many-to-one)
- **OAuthApp**: id: uuid, project_ref: string FK, client_id: string, redirect_uris: list
  - project_ref -> Project (many-to-one)
- **Subscription**: id: uuid, organization_id: uuid FK, plan: string, status: string, billing_cycle: string
  - organization_id -> Organization (many-to-one)
- **UsageMetric**: id: uuid, organization_id: uuid FK, metric: string, quantity: number, period: string
  - organization_id -> Organization (many-to-one)
- **Invoice**: id: uuid, organization_id: uuid FK, amount: decimal, status: string, period: string
  - organization_id -> Organization (many-to-one)
- **CreditBalance**: id: uuid, organization_id: uuid FK, amount: decimal, source: string
  - organization_id -> Organization (many-to-one)
- **PaymentMethod**: id: uuid, organization_id: uuid FK, brand: string, last4: string, is_default: bool
  - organization_id -> Organization (many-to-one)
- **TableDefinition**: id: uuid, project_ref: string FK, schema: string, name: string, columns: list, constraints: list
  - project_ref -> Project (many-to-one)
- **Migration**: id: uuid, project_ref: string FK, name: string, statements: list, applied_at: timestamp
  - project_ref -> Project (many-to-one)
- **Backup**: id: uuid, project_ref: string FK, type: string, status: string, created_at: timestamp
  - project_ref -> Project (many-to-one)
- **Extension**: id: uuid, project_ref: string FK, name: string, version: string, schema: string
  - project_ref -> Project (many-to-one)
- **EdgeFunction**: id: uuid, project_ref: string FK, slug: string, name: string, status: string, verify_jwt: bool, version: int
  - project_ref -> Project (many-to-one)
  - secrets -> EdgeFunctionSecret (one-to-many)
  - logs -> EdgeFunctionLog (one-to-many)
- **EdgeFunctionSecret**: id: uuid, project_ref: string FK, function_slug: string FK, name: string
  - function_slug -> EdgeFunction (many-to-one)
  - project_ref -> Project (many-to-one)
- **EdgeFunctionLog**: id: uuid, project_ref: string FK, function_slug: string FK, level: string, timestamp: timestamp
  - function_slug -> EdgeFunction (many-to-one)
  - project_ref -> Project (many-to-one)
- **LogEntry**: id: uuid, project_ref: string FK, service: string, level: string, timestamp: timestamp, message: string
  - project_ref -> Project (many-to-one)
- **Report**: id: uuid, organization_id: uuid FK, type: string, period: string, data: object
  - organization_id -> Organization (many-to-one)
- **ServiceStatus**: id: uuid, service: string, status: string, incident: string

## Contracts
- Contract `organization_management` [http] Studio dashboard -> Management API (O, R, G, -, R, 0, 1,  , O, R, G, -, R, 0, 3,  , O, R, G, -, R, 0, 6,  , O, R, G, -, R, 1, 0)
  - idempotency: Org create/update calls are idempotent per slug; invitations are single-use tokens
- Contract `project_lifecycle` [http] Studio dashboard -> Management API (P, R, J, -, R, 0, 2,  , P, R, J, -, R, 0, 3,  , P, R, J, -, R, 0, 4,  , P, R, J, -, R, 0, 5,  , P, R, J, -, R, 0, 9)
  - idempotency: Pause/restore/restart operations are idempotent per project ref and status
- Contract `access_control_admin` [http] Studio dashboard -> Management API -> GoTrue auth service (A, C, C, -, R, 0, 3,  , A, C, C, -, R, 0, 7,  , A, C, C, -, R, 1, 0,  , A, C, C, -, R, 1, 3)
  - idempotency: Token and key issuance is idempotent per name; secrets are write-only
- Contract `database_studio` [http] Studio dashboard -> Management API -> postgres-meta (D, B, S, -, R, 0, 1,  , D, B, S, -, R, 0, 5,  , D, B, S, -, R, 0, 8,  , D, B, S, -, R, 1, 2)
  - idempotency: Table reads and migration applies are idempotent per project ref and statement hash
- Contract `edge_function_deploy` [http] Studio dashboard -> Management API (E, F, N, -, R, 0, 1,  , E, F, N, -, R, 0, 3,  , E, F, N, -, R, 0, 8,  , E, F, N, -, R, 1, 1)
  - idempotency: Deployments are immutable versions keyed by slug; failed deploys keep the active version
- Contract `edge_function_invocation` [http] Hosted project clients -> Edge runtime gateway (E, F, N, -, R, 0, 2,  , E, F, N, -, R, 0, 6,  , E, F, N, -, R, 0, 7,  , E, F, N, -, R, 1, 4)
  - idempotency: Invocations propagate request id and auth context; verify_jwt gates execution
- Contract `billing_management` [http] Studio dashboard -> Management API -> Stripe payment provider (B, I, L, -, R, 0, 1,  , B, I, L, -, R, 0, 6,  , B, I, L, -, R, 0, 9,  , B, I, L, -, R, 1, 2)
  - idempotency: Plan changes and payment-method updates are idempotent per organization
- Contract `observability_queries` [http] Studio dashboard -> Log analytics backend (O, B, S, -, R, 0, 1,  , O, B, S, -, R, 0, 5,  , O, B, S, -, R, 0, 9,  , O, B, S, -, R, 1, 3)
  - idempotency: Log and report queries are read-only and paginated
- Contract `studio_ui` [screen] Studio dashboard -> Organization members -> CI/CD pipelines (O, R, G, -, R, 1, 0,  , P, R, J, -, R, 1, 5,  , A, C, C, -, R, 1, 1)
  - idempotency: Screens render server state; mutations always go through the Management API

---
Gate status: OK
