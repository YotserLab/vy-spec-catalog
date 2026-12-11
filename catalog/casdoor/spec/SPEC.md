# Spec (generated; do not edit)

**Identity and access management platform where organizations own users and applications, identity providers federate sign-in, and Casbin-backed permissions authorize access.**  (size M)

**Users:** global_admin: Administrator of the built-in organization who can manage every organization and shared resources; org_admin: Administrator scoped to one organization managing its users, applications and providers; end_user: Person signing in to applications through passwords, providers or verification codes; oauth_client: Application requesting authorization codes and tokens on behalf of users

**Scope:** organization lifecycle, password and security policy fields, rename cascading and privilege constraints; application configuration, redirect URI matching, sign-in methods, grant types, token defaults and sharing rules; provider lifecycle for OAuth, email, SMS, captcha, storage and other categories, including masking and rename cascading; Casbin-backed permission model, policy generation, role and group resolution, expiration and enforcement

**Out of scope:** user registration and authentication flow internals; Casbin model definition language details beyond what permissions require; payment, subscription and billing internals; LDAP, RADIUS, Kerberos and syncer protocol internals; frontend rendering and web UI behavior; enterprise-edition features in the ee directory

## organizations (ORG) - Organization lifecycle, security policy fields, privilege constraints on non-global admins, reserved names and transactional rename cascading.
- **Organization**: owner, name, displayName, passwordType, passwordOptions, passwordExpireDays, passwordHistoryCount, tokenRetentionDays, defaultApplication, masterPassword, defaultPassword, mfaItems, mfaRememberInHours, accountItems, ipWhitelist, enableSoftDeletion, disableSignin, enableExclusiveSignin, maxSessions
- **AccountItem**: name, visible, viewRule, modifyRule, regex
- **MfaItem**: name, rule
- States Organization: created -> configured -> deleted
- `ORG-R01` Organization names admin and app are reserved; creating or renaming an organization to either name is rejected.
- `ORG-R02` The built-in organization cannot be deleted and cannot be renamed.
- `ORG-R03` Every organization is created with owner admin, and its owner is forced back to the persisted owner on update regardless of the submitted value.
- `ORG-R04` A new organization defaults passwordType to bcrypt when none is given, and a master password is hashed with the organization credential manager before being stored.
- `ORG-R05` On update, secret fields sent as the three-asterisk mask are omitted from the update so the stored secrets are preserved; on creation the mask means empty.
- `ORG-R06` Non-global admins cannot modify TrustedDbHosts, IsTrusted, NavItems, UserNavItems, WidgetItems, balance fields, LDAP/RADIUS enablement, DcrPolicy or IdJagIssuers; those values are restored from the stored organization before writing.
- `ORG-R07` A non-global admin can only set defaultApplication to an application that belongs to the organization or is shared; other values are rejected as unauthorized.
- `ORG-R08` Renaming an organization rewrites the owner field of its users, password histories and groups, the organization field of its applications, and every owner/name group membership reference inside a transaction.
- `ORG-R09` An organization admin cannot add users to the built-in organization unless the organization has HasPrivilegeConsent enabled, because built-in users are global administrators.
- `ORG-R10` When an organization is soft-deletion enabled, deleting a user marks it deleted rather than removing the row, and deleted users cannot sign in.
- `ORG-R11` A user's effective MFA item list is their own list when non-empty, otherwise the organization's list; an empty effective list allows all MFA types.
- `ORG-R12` A user with NeedUpdatePassword set, or one for whom the organization requires an MFA prompt, is treated as sign-in pending and must complete the step before finishing authentication.

**Stories:**
- `ORG-UC01` [P1] Global admin creates an organization with secure defaults (ORG-R01, ORG-R03, ORG-R04, ORG-R05)
  - Given no passwordType, when the organization is created, then bcrypt is stored
  - Given name admin, when creation is attempted, then it is rejected as reserved
- `ORG-UC02` [P1] Organization admin privileges are constrained (ORG-R06, ORG-R07, ORG-R09)
  - Given an org admin submitting IsTrusted true, when the update persists, then IsTrusted remains unchanged
  - Given a default application owned by another organization and not shared, when set by an org admin, then the update is rejected
- `ORG-UC03` [P1] Organization rename cascades atomically (ORG-R02, ORG-R08)
  - Given users in the organization, when it is renamed, then their owner and group references are rewritten in the same transaction
  - Given the built-in organization, when a rename is attempted, then the name is forced back to built-in
- `ORG-UC04` [P2] Secret fields survive round-trip masking (ORG-R05)
  - Given a stored master password, when an update submits the masked value, then the stored hash is preserved

## applications (APP) - OAuth application configuration, client credentials, redirect URI matching, sign-in methods, grant types, provider attachment and sharing rules.
- **Application**: owner, name, organization, clientId, clientSecret, redirectUris, tokenFormat, tokenFields, expireInHours, refreshExpireInHours, grantTypes, signinMethods, providers, enablePassword, isShared, enableCustomScript, customScopes
- **SigninMethod**: name, displayName, rule, skipMfa
- **ProviderItem**: name, canSignUp, canSignIn, canUnlink, prompted, rule
- States Application: created -> configured -> deleted
- `APP-R01` A new application is created with owner admin, defaults organization to built-in when empty, generates a client ID and client secret when empty, and copies token format, token fields and expiration defaults from its organization.
- `APP-R02` When no expiration is configured, access tokens default to 168 hours and refresh tokens to 720 hours.
- `APP-R03` Client IDs are globally unique across all applications; creating or renaming to a client ID used by another application is rejected.
- `APP-R04` Only applications belonging to the built-in organization can be shared; setting IsShared on any other application is rejected.
- `APP-R05` The app-built-in application cannot be deleted and cannot be renamed.
- `APP-R06` A non-global admin cannot move an application to another organization and cannot enable custom scripts or modify custom sign-in page HTML beyond the stored values.
- `APP-R07` At most one captcha provider can be attached to the same application; attaching more is rejected with the provider names in the error.
- `APP-R08` A redirect URI is valid only when it matches a configured pattern exactly, by scheme-host-port-path comparison allowing subdomain suffixes, or by regex; javascript and other script scheme URIs are never valid.
- `APP-R09` Loopback redirect targets are port-agnostic, so a redirect URI on the same loopback host with a different port still matches the configured pattern.
- `APP-R10` Authorization requests are rejected when the redirect URI is not in the allowed list, when the scope is invalid, when the response type maps to a grant type the application does not allow, or when a nonce is missing for response types that require it.
- `APP-R11` When signinMethods is empty, password sign-in falls back to the legacy EnablePassword flag; otherwise the presence of a Password sign-in method controls it.
- `APP-R12` A sign-in method whose rule is Hide password or the legacy Hide-Password value disables the method entirely rather than merely hiding it on the login page.
- `APP-R13` Renaming an application rewrites defaultApplication of organizations, signupApplication of users, application of resources and matching permission resource entries inside a transaction.
- `APP-R14` Users of other organizations can only sign in when listed in the application's external users or members of one of its external groups; soft-deleted users can never sign in.
- `APP-R15` Custom scopes must each have a non-empty scope name; blank entries are rejected as missing parameters.

**Stories:**
- `APP-UC01` [P1] Organization admin creates an OAuth application with inherited defaults (APP-R01, APP-R02)
  - Given no client credentials, when the application is created, then a client ID and secret are generated
  - Given no token lifetimes, when created, then access expiration is 168 hours and refresh is 720 hours
- `APP-UC02` [P1] Redirect URI validation protects the authorization endpoint (APP-R08, APP-R09, APP-R10)
  - Given a javascript scheme URI, when matched, then it is always invalid
  - Given a configured loopback URI on port 3000, when a redirect arrives on port 4000, then it still matches
  - Given a response type requiring nonce and no nonce, when authorization is requested, then it is rejected
- `APP-UC03` [P1] Captcha uniqueness and sharing constraints (APP-R04, APP-R07)
  - Given two captcha providers attached, when the application is saved, then the update is rejected naming both
  - Given IsShared true on a non-built-in application, when saved, then it is rejected
- `APP-UC04` [P2] Sign-in method rules control password availability (APP-R11, APP-R12)
  - Given empty signinMethods and EnablePassword true, when password availability is checked, then it is enabled
  - Given a Password method with rule Hide password, when evaluated, then the method is disabled entirely
- `APP-UC05` [P2] Application rename propagates references (APP-R13)
  - Given organizations referencing the application as default, when renamed, then their defaultApplication is updated in the same transaction

## providers (PRV) - Provider lifecycle across categories such as OAuth, email, SMS, captcha and storage, including globally unique names, secret masking, validation and transactional rename cascading.
- **Provider**: owner, name, category, type, subType, method, clientId, clientSecret, clientId2, clientSecret2, cert, host, port, sslMode, content, metadata, emailRegex, pathPrefix, providerUrl, enablePkce, enableVault
- States Provider: created -> configured -> deleted
- `PRV-R01` Provider names must be unique across all organizations, not only within the owning organization; creating or renaming to an existing name is rejected with a cross-organization uniqueness error.
- `PRV-R02` Provider client secrets, secondary client secrets for non-email providers, type-specific secret content such as WeChat content, and secret metadata such as Google Chat metadata are masked as three asterisks in API responses.
- `PRV-R03` Secret fields submitted with the masked three-asterisk value are omitted from updates so stored secrets are preserved; masked HTTP headers are restored from the stored headers before writing.
- `PRV-R04` A non-empty emailRegex must compile as a regular expression; invalid patterns are rejected on both creation and update.
- `PRV-R05` Local-file-system providers may not contain a double-dot path component in pathPrefix; any such value is rejected on creation and update.
- `PRV-R06` Tencent Cloud COS endpoints are normalized through endpoint derivation on both creation and update before being stored.
- `PRV-R07` Renaming a provider rewrites the provider item names of every application that references it inside a transaction; global admin-owned providers cascade across all applications while organization providers cascade only within their organization.
- `PRV-R08` Updating a provider stops and refreshes its log and audit provider runtimes; deleting one stops them.
- `PRV-R09` A provider of type Plugin has its behavior supplied by a Marketplace action named by its subType rather than by built-in code.
- `PRV-R10` Payment providers resolve their certificate by reference through the provider cert field, and a missing certificate is an error at payment-provider construction time.
- `PRV-R11` Global admin-owned providers are visible to every organization's applications, while organization providers are visible only within their own organization.
- `PRV-R12` Empty or whitespace-only provider names are rejected before uniqueness checks.

**Stories:**
- `PRV-UC01` [P1] Global admin adds an OAuth provider (PRV-R01, PRV-R02, PRV-R03, PRV-R12)
  - Given an existing provider name in another organization, when creation is attempted, then it is rejected as globally duplicated
  - Given a provider read through the API, when serialized, then client secrets are masked
- `PRV-UC02` [P1] Secret round-trips preserve stored credentials (PRV-R03)
  - Given a stored client secret, when an update submits the masked value, then the stored secret is preserved
  - Given stored masked HTTP headers, when an update round-trips them, then the original headers are restored
- `PRV-UC03` [P1] Provider rename propagates into applications atomically (PRV-R07)
  - Given applications referencing the provider, when renamed, then their provider items are rewritten in the same transaction
  - Given an organization provider, when renamed, then only applications of that organization are rewritten
- `PRV-UC04` [P2] Validation rejects dangerous or unusable configuration (PRV-R04, PRV-R05)
  - Given an invalid emailRegex, when saved, then compilation failure rejects the write
  - Given pathPrefix containing a double-dot segment, when saved, then it is rejected

## permissions (PER) - Casbin-backed permission model translating users, groups, roles, resources, actions and effects into persisted policies with runtime grouping, wildcards and automatic expiration.
- **Permission**: owner, name, users, groups, roles, domains, model, adapter, resourceType, resources, actions, effect, isEnabled, expireTime, state, submitter, approver
- **Role**: owner, name, roles, isEnabled
- **CasbinPolicy**: ptype, subject, domain, resource, action, effect, permissionId
- States Permission: created -> enabled -> disabled -> expired
- `PER-R01` Every subject, resource, action and optionally domain combination of a permission materializes into one Casbin policy row carrying the lowercased effect and the permission ID in the sixth field.
- `PER-R02` Group subjects are stored in policies with a group prefix; the wildcard group subject resolves to the owner-scoped asterisk form.
- `PER-R03` Persisted enforcer state contains only p rules; g grouping rows are rebuilt in memory from roles at enforcement time rather than being stored.
- `PER-R04` Enforcement loads only enabled permissions, and policies referencing disabled roles are removed in memory during enforcement without deleting them from storage.
- `PER-R05` Role resolution is recursive: a role inherits the roles nested in its own roles list, and cycle detection through a visited set prevents infinite recursion.
- `PER-R06` A role or group wildcard asterisk entry matches when the user has any role or group respectively; a users entry of asterisk matches everyone.
- `PER-R07` A permission whose model has no role definition cannot carry roles, and one whose model has no domain definition cannot carry domains; validation strips the unsupported fields.
- `PER-R08` Application-typed permissions require a model that exists and whose policy definition has exactly three elements; otherwise the write is rejected.
- `PER-R09` Adding, updating or deleting a permission synchronizes the Casbin adapter policies for the affected model and adapter pairs; batch updates build each distinct enforcer only once.
- `PER-R10` Permission validation adds candidate policies to an auto-save-disabled enforcer before writing, so policies the model rejects never reach the database.
- `PER-R11` A permission with a non-empty expireTime in RFC3339 format is automatically revoked once the time passes: its policies are removed and isEnabled is set to false by a job that runs at startup and every minute.
- `PER-R12` Permissions with empty or null expireTime are never candidates for expiration, including rows created before expiration support existed.
- `PER-R13` A user's effective permissions include permissions granted directly to the user plus those granted through their groups and roles, with source groups and roles recorded on the resolved permission.
- `PER-R14` The permission expiration job parses expireTime strictly; unparseable values log an error and are treated as non-expiring rather than revoked.
- `PER-R15` User entries match either exact owner/name identity or an organization-scoped asterisk matching every user of that organization.

**Stories:**
- `PER-UC01` [P1] Admin grants time-limited resource access to users and roles (PER-R01, PER-R11, PER-R12)
  - Given two users, two resources and two actions, when the permission is saved, then eight policy rows carry the permission ID
  - Given expireTime in the past, when the expiration job runs, then policies are removed and the permission is disabled
- `PER-UC02` [P1] Enforcement respects runtime role and group resolution (PER-R03, PER-R04, PER-R05, PER-R06)
  - Given a role hierarchy, when enforcement runs, then nested roles contribute grouping rows computed in memory
  - Given a disabled role in a policy, when enforcement runs, then its policies are ignored without being deleted
- `PER-UC03` [P1] Model constraints are validated before persistence (PER-R07, PER-R08, PER-R10)
  - Given a model without role definition, when roles are submitted, then they are stripped
  - Given an application permission with a nonexistent model, when saved, then it is rejected
- `PER-UC04` [P2] Resolved permissions expose assignment provenance (PER-R13, PER-R15)
  - Given a permission granted through a group, when resolved for the user, then sourceGroups records the group
  - Given a direct user assignment, when resolved, then both source lists are empty

## Non-functional
- `NF01` Entities are keyed by the composite primary key of owner and name, where owner is the owning organization or admin, and most identity references use the owner/name string form.
- `NF02` Secret fields such as passwords, client secrets, salts and keytabs are masked as three asterisks in API responses and omitted from updates when the masked value is sent back.
- `NF03` Rename operations propagate through dependent rows inside a database transaction, updating owner/name references in users, applications, resources and permissions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit bdabc4de36bedb69c728e65a57ce4845aa438f62 on master; coverage is partial and focused on organizations, applications, providers and permissions.
- `A02` Enterprise-edition behavior in the ee directory is excluded except where open-source hooks reference it.

## Constraints
- **team**: casdoor/casdoor open-source community maintainers; no single-vendor team
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget
- **infra_allowed**: ['single Go binary or Docker container', 'MySQL or PostgreSQL compatible database', 'embedded SQLite for local development']
- **infra_forbidden**: ['proprietary hosted identity service as a runtime dependency']

## Technical plan
- **backend**: Go 1.26 monolith (casdoor/casdoor) with controller/manager/service layering
- **orm**: xorm ORM with casdoor/xorm-adapter Casbin adapter over the same database
- **datastore**: MySQL or PostgreSQL compatible SQL database; SQLite for local development
- **authorization**: Casbin v2 policy engine (gpermission adapter)
- **api**: REST /api/* endpoints plus OAuth2/OIDC authorization, token and userinfo endpoints
- **frontend**: React single-page web UI served by the same binary
- `D01` Ship backend API and React web UI from a single Go binary
  - because: Upstream docker-compose runs one casdoor service plus a database sidecar; there is no separate frontend deployable
  - rejected: Separate frontend and backend services with independent releases
  - accepted_loss: UI and API changes ship in lockstep releases
  - revisit_when: Upstream splits the web UI into a standalone deployable
- `D02` Use Casbin v2 with the xorm-backed adapter as the authorization engine
  - because: Upstream stores Casbin ptype/subject/domain/resource/action/effect rows in the application database via casdoor/xorm-adapter
  - rejected: Hand-rolled RBAC tables and in-code permission checks
  - accepted_loss: Authorization expressiveness is bounded by the Casbin model
  - revisit_when: Upstream replaces the Casbin adapter or model
- `D03` Key tenant-scoped entities by the composite owner/name pair
  - because: NF01: owner is the owning organization or admin and most identity references use the owner/name string form
  - rejected: Globally unique surrogate ids for organizations, applications and providers
  - accepted_loss: Joins and renames propagate through composite string references in transactions (NF03)
  - revisit_when: Upstream migrates entity keys to surrogate or uuid identifiers
- `D04` Use xorm instead of GORM for database access
  - because: Upstream go.mod pins xorm-io/core and casdoor/xorm-adapter, and the Casbin adapter requires xorm sessions
  - rejected: GORM or sqlx with a separate Casbin storage adapter
  - accepted_loss: ORM choice is coupled to the Casbin adapter requirements
  - revisit_when: Upstream adopts a different ORM or Casbin storage backend

## Data model
- **Application**: owner, name, organization, clientId, clientSecret, redirectUris, tokenFormat, tokenFields, expireInHours, refreshExpireInHours, grantTypes, signinMethods, providers, enablePassword, isShared, enableCustomScript, customScopes
  - organization -> Organization (many-to-one)
  - providers -> Provider (many-to-many)
- **SigninMethod**: name, displayName, rule, skipMfa
- **ProviderItem**: name, canSignUp, canSignIn, canUnlink, prompted, rule
- **Organization**: owner, name, displayName, passwordType, passwordOptions, passwordExpireDays, passwordHistoryCount, tokenRetentionDays, defaultApplication, masterPassword, defaultPassword, mfaItems, mfaRememberInHours, accountItems, ipWhitelist, enableSoftDeletion, disableSignin, enableExclusiveSignin, maxSessions
  - defaultApplication -> Application (many-to-one)
  - mfaItems -> MfaItem (one-to-many)
  - accountItems -> AccountItem (one-to-many)
- **AccountItem**: name, visible, viewRule, modifyRule, regex
- **MfaItem**: name, rule
- **Permission**: owner, name, users, groups, roles, domains, model, adapter, resourceType, resources, actions, effect, isEnabled, expireTime, state, submitter, approver
  - roles -> Role (many-to-many)
  - owner -> Organization (many-to-one)
- **Role**: owner, name, roles, isEnabled
  - roles -> Role (many-to-many)
  - owner -> Organization (many-to-one)
- **CasbinPolicy**: ptype, subject, domain, resource, action, effect, permissionId
  - permissionId -> Permission (many-to-one)
- **Provider**: owner, name, category, type, subType, method, clientId, clientSecret, clientId2, clientSecret2, cert, host, port, sslMode, content, metadata, emailRegex, pathPrefix, providerUrl, enablePkce, enableVault
  - owner -> Organization (many-to-one)

## Contracts
- Contract `oidc-authorize-token` [http] applications -> OIDC relying parties -> OAuth clients (APP-R01, APP-R02, APP-R03, APP-R04)
  - idempotency: Authorization codes and access tokens are single-use; refresh rotates the refresh token
- Contract `provider-signin-callback` [http] upstream identity providers -> providers (PRV-R01, PRV-R02, PRV-R03, PRV-R04)
  - idempotency: Each provider callback links or creates the end user once per provider subject
- Contract `permission-enforcement` [http] permissions -> applications -> organizations (PER-R01, PER-R02, PER-R03, PER-R10)
  - idempotency: Enforcement evaluates stored policies read-only; identical requests give identical effects

---
Gate status: OK
