# Spec (generated; do not edit)

**Multi-tenant identity and access management platform that organizes users, organizations, projects and policies and issues OIDC/OAuth2 tokens to applications.**  (size L)

**Users:** system_user: Installation-level administrator who manages instances over the system API; instance_admin: Administrator of an instance who manages instance-wide policies, identity providers and organizations; org_admin: Administrator of an organization who manages users, projects, apps and role assignments inside it; end_user: Human user who authenticates through the login UI and authorizes applications; machine_user: Non-interactive service account that authenticates with JSON keys or personal access tokens; oidc_client: Application registered as a project app (OIDC, SAML or API) that runs authorization flows

**Scope:** instance and organization hierarchy, domains and tenant isolation; human and machine user lifecycle, states, credentials (password, keys, tokens, MFA); instance and organization policies (login, password complexity/lockout/age, domain, privacy, label); projects, applications, roles and project grants; authorization memberships, role-to-permission mapping and resource-scoped checks; login sessions and OIDC sessions with access/refresh token lifecycle

**Out of scope:** SAML provider protocol details and the login/console UI rendering; the action/flow automation engine (custom code execution); notification channel delivery internals (SMTP/SMS providers); SCIM provisioning and bulk import file formats; full V1/V2 API surface; only domain rules common to both are described

## tenancy (TEN) - Instance and organization hierarchy, org domains and tenant isolation rules.
- **Instance**: id, state, domains
- **Organization**: id, name, state, primary_domain, domains
- **OrgDomain**: domain, verified, primary
- States Organization: active -> inactive | removed
- `TEN-R01` An organization name must be non-empty after trimming whitespace.
- `TEN-R02` Creating an organization auto-generates a verified primary domain of the form {organization-name}.{instance-domain}.
- `TEN-R03` An organization may hold several domains; exactly one domain is flagged primary and used as the default org domain.
- `TEN-R04` A username suffix matching a domain verified by a different organization is rejected as a username.
- `TEN-R05` All data is scoped by resource owner - instance or organization id - so queries and commands never cross tenant boundaries.
- `TEN-R06` Organizations move between active, inactive and removed states; removal is terminal for normal operations.
- `TEN-R07` Custom organization domains must be verified (DNS challenge) before they are treated as verified domains.
- `TEN-R08` Instance domains define the base domain used to build default organization domains and login names.

**Stories:**
- `TEN-UC01` [P1] Instance admin creates an organization for a new tenant (TEN-R01, TEN-R02, TEN-R05)
  - Given an active instance, when an admin creates an organization named "acme", then the org is active with verified primary domain acme.{instance-domain}
  - Given a whitespace-only name, when creation is attempted, then it is rejected as invalid
  - Given two organizations, when users log in, then each resolves only within its own org domain
- `TEN-UC02` [P2] Org admin registers and verifies a custom domain (TEN-R03, TEN-R07)
  - Given an organization, when a custom domain is added and DNS-verified, then it becomes usable for login names
  - Given an unverified domain, when a user tries to register a username under it, then the domain is not treated as verified
- `TEN-UC03` [P3] Tenant is decommissioned (TEN-R06)
  - Given an active organization, when it is deactivated then removed, then its state reflects inactive then removed

## users (USR) - Human and machine user lifecycle, states, credentials and authentication factors.
- **User**: id, type, state, username, login_name, resource_owner
- **HumanProfile**: first_name, last_name, display_name, gender
- **Password**: hash, change_required
- **MachineKey**: key_id, type, expiration_date
- **PersonalAccessToken**: id, state, expiration
- States User: initial -> active -> inactive -> active | locked | suspended -> deleted
- `USR-R01` A user is either human or machine; machine users have no interactive password or MFA factors.
- `USR-R02` A username is unique within its organization and combines with the org domain to form the login name.
- `USR-R03` Passwords must satisfy the effective password complexity policy: configurable minimum length up to 72 chars plus optional lower/upper/number/symbol requirements.
- `USR-R04` Passwords are stored only as passwap hashes (argon2 family); plaintext is never persisted.
- `USR-R05` A newly added human without verified email and without any auth method receives an init code to complete setup.
- `USR-R06` Deactivating a user blocks authentication; an initial (not yet set up) user cannot be deactivated.
- `USR-R07` Reactivation is only allowed from the inactive state.
- `USR-R08` Machine users authenticate with JSON private keys (RSA or EC) or personal access tokens.
- `USR-R09` Personal access tokens move between active and removed states and carry an expiration.
- `USR-R10` Each failed password check increments a counter; reaching the lockout policy max locks the user.
- `USR-R11` Failed OTP checks (TOTP/SMS/email/recovery codes) count toward the OTP lockout limit independently of passwords.
- `USR-R12` Only users in active or initial state count as enabled for authentication.
- `USR-R13` MFA is considered used when a passwordless factor is present or at least two distinct factors were used.
- `USR-R14` Display name defaults to "first last", then email address, then username when not provided.

**Stories:**
- `USR-UC01` [P1] Org admin creates a human user (USR-R02, USR-R03, USR-R05, USR-R14)
  - Given an org and a valid email, when a human is added with a compliant password, then the user is created and receives an init code if email is unverified and no auth method exists
  - Given a password below the complexity minimum, when creation is attempted, then it is rejected
  - Given no display name, when first and last name are set, then display name becomes "first last"
- `USR-UC02` [P1] Machine user authenticates API calls (USR-R08, USR-R09)
  - Given a machine user with a JSON key, when a JWT signed by the private key is presented, then it authenticates
  - Given a removed personal access token, when it is used, then authentication fails
- `USR-UC03` [P1] Brute-force protection locks the account (USR-R10, USR-R11, USR-R12)
  - Given a lockout policy of N password attempts, when N failures accumulate, then the user is locked
  - Given a locked user, when correct credentials are presented, then authentication still fails until unlocked
- `USR-UC04` [P2] User lifecycle transitions (USR-R06, USR-R07, USR-R12)
  - Given an active user, when deactivated then reactivated, then state moves active -> inactive -> active
  - Given an initial user, when deactivation is attempted, then it is rejected

## policies (POL) - Instance and organization policies governing login, passwords, domains, privacy and labeling.
- **LoginPolicy**: allow_username_password, allow_register, allow_external_idp, force_mfa, force_mfa_local_only, second_factors, multi_factors, passwordless_type, hide_password_reset, ignore_unknown_usernames, allow_domain_discovery, default_redirect_uri
- **PasswordComplexityPolicy**: min_length, has_lowercase, has_uppercase, has_number, has_symbol
- **LockoutPolicy**: max_password_attempts, max_otp_attempts, show_lockout_failures
- **PasswordAgePolicy**: max_age_days, expire_warn_days
- **DomainPolicy**: user_login_must_be_domain, validate_org_domains, smtp_sender_matches_instance_domain
- **PrivacyPolicy**: state, tos_link, privacy_link, help_link, support_email, docs_link, custom_link, custom_link_text
- **LabelPolicy**: state, primary_color, background_color, warn_color, font_color, theme_mode
- States PrivacyPolicy: active -> removed
- States LabelPolicy: active -> removed
- `POL-R01` The login policy selects allowed authentication methods: username+password, self-registration, external IdPs and passwordless.
- `POL-R02` force_mfa requires multi-factor for all logins; force_mfa_local_only applies only to internal (non-IdP) logins.
- `POL-R03` Second factors are limited to TOTP, U2F/WebAuthn, OTP SMS and OTP email; multi-factors follow the same set.
- `POL-R04` Password complexity min length must be between 1 and 72; each character-class flag independently requires that class.
- `POL-R05` A lockout max of 0 disables lockout for that factor; otherwise reaching max failed attempts locks the user.
- `POL-R06` Password age policy forces a change after max_age_days and warns during the expire_warn_days window.
- `POL-R07` user_login_must_be_domain requires login names to use the org domain; validate_org_domains enforces verified org domains.
- `POL-R08` The login policy default redirect URI must be empty or a valid absolute URL; http and https require a host.
- `POL-R09` ignore_unknown_usernames makes login behave identically for unknown users to prevent enumeration.
- `POL-R10` hide_password_reset removes the self-service password reset option from the login UI.
- `POL-R11` Privacy policy stores optional links and a support email shown during login and registration.
- `POL-R12` Policies exist at instance level and can be overridden per organization; the default flag marks the fallback policy.

**Stories:**
- `POL-UC01` [P1] Admin enforces password and MFA rules (POL-R02, POL-R04, POL-R05)
  - Given force_mfa enabled, when a user logs in with only a password, then an MFA step is required
  - Given min_length 12 with has_number, when a user sets "short1", then it is rejected
  - Given max_password_attempts 5, when 5 failures occur, then the account locks
- `POL-UC02` [P2] Org overrides login behavior (POL-R01, POL-R09, POL-R12)
  - Given an org policy disabling registration, when a visitor hits register, then registration is unavailable
  - Given ignore_unknown_usernames, when an unknown user logs in, then the error does not reveal the account does not exist
- `POL-UC03` [P3] Privacy and label policies shape the login page (POL-R08, POL-R11)
  - Given a privacy policy with a TOS link, when the login page renders, then the link is shown
  - Given an invalid default redirect URI, when the policy is saved, then it is rejected

## projects (PRJ) - Projects, applications (OIDC, SAML, API), roles and cross-organization project grants.
- **Project**: id, name, state, project_role_assertion, project_role_check, has_project_check, private_labeling_setting
- **App**: id, project_id, type, state, redirect_uris, response_types, grant_types, auth_method, access_token_type, pkce_method
- **Role**: project_id, name
- **ProjectGrant**: project_id, granted_org_id, roles
- States Project: active -> inactive | removed
- States App: active -> inactive | removed
- `PRJ-R01` A project name must be non-empty; a project groups applications that share roles, grants and role assignments.
- `PRJ-R02` Applications have a type - API, OIDC or SAML - and their own state lifecycle.
- `PRJ-R03` OIDC apps register redirect URIs, response types, grant types, an auth method (none, client_secret_basic, client_secret_post, private_key_jwt) and token settings such as PKCE.
- `PRJ-R04` project_role_assertion controls whether app tokens carry project roles; project_role_check controls whether Zitadel verifies them.
- `PRJ-R05` Roles are defined per project; membership roles for project and project-grant members must carry the PROJECT prefix.
- `PRJ-R06` A project grant delegates management of selected roles in the project to another organization so it can assign them to its own users.
- `PRJ-R07` A project grant member holds the PROJECT_GRANT_OWNER role over the granted roles.
- `PRJ-R08` External user role assignments let a user from another organization receive roles on a project without moving accounts.
- `PRJ-R09` private_labeling_setting decides whether login uses the project resource owner's policy or allows the login user's own.
- `PRJ-R10` OIDC apps may require PKCE (S256 or plain) and select JWT or opaque bearer access tokens.
- `PRJ-R11` API-type apps authenticate machine-to-machine calls using keys and define audiences for token validation.

**Stories:**
- `PRJ-UC01` [P1] Org admin sets up a web app with OIDC (PRJ-R01, PRJ-R03, PRJ-R05)
  - Given a project, when an OIDC app is added with redirect URIs and response types, then the app can run authorization flows
  - Given a role named "editor" without the PROJECT prefix, when assigned via project membership, then it is rejected as invalid
- `PRJ-UC02` [P1] Service provider grants roles to a customer org (PRJ-R06, PRJ-R07)
  - Given project P in org A, when A grants roles "sales" and "accounting" to org B, then B admins can assign them to B users
  - Given grant member with PROJECT_GRANT_OWNER, when they list granted roles, then only the granted subset is visible
- `PRJ-UC03` [P2] External collaborator gets project access (PRJ-R08)
  - Given a user in org B, when an external role assignment is created on a project in org A, then the user can access it without an account in A
- `PRJ-UC04` [P3] Token carries project roles for the app (PRJ-R04, PRJ-R10)
  - Given project_role_assertion enabled, when a user with role assignments gets tokens, then project roles appear in token claims
  - Given PKCE enforced, when an authorize request lacks code_challenge, then it is rejected

## authz (ATH) - Memberships, role-to-permission mapping and resource-scoped authorization checks.
- **Membership**: id, user_id, member_type, roles, object_id
- **RoleMapping**: role, permissions
- `ATH-R01` Effective permissions are computed per request by mapping each membership role through the configured role-to-permission mapping.
- `ATH-R02` System memberships (instance-level) take precedence: when present, organization memberships are not consulted.
- `ATH-R03` A permission check passes when the user holds the required permission globally or scoped to the requested resource id.
- `ATH-R04` Permissions scoped to a resource are expressed as permission:contextId; a scoped grant only authorizes that resource.
- `ATH-R05` Project and project-grant memberships only honor roles carrying the PROJECT prefix; other persisted roles are ignored.
- `ATH-R06` For project memberships the permission context is the project id, scoping grants to that project.
- `ATH-R07` Missing membership yields permission denied; there is no implicit access without a membership.
- `ATH-R08` Built-in role prefixes are IAM_, ORG_, PROJECT_ and PROJECT_GRANT_ with owners IAM_OWNER, ORG_OWNER, PROJECT_OWNER and PROJECT_GRANT_OWNER.
- `ATH-R09` Custom roles may be defined per project and mapped to permissions by the instance configuration.
- `ATH-R10` Granting or revoking a membership requires the corresponding admin permission on the target object.

**Stories:**
- `ATH-UC01` [P1] User calls a permission-protected API (ATH-R01, ATH-R03, ATH-R07)
  - Given a user with ORG_OWNER membership, when they call an org-scoped endpoint, then the mapped permissions allow it
  - Given a user without any membership, when they call a protected endpoint, then permission denied is returned
- `ATH-UC02` [P1] Project-scoped access (ATH-R05, ATH-R06, ATH-R04)
  - Given a project membership with role PROJECT_OWNER on project P, when the user acts on P, then project.*:P permissions apply
  - Given the same user acts on another project Q, when the permission check runs, then no permission matches and access is denied
- `ATH-UC03` [P2] Instance admin bypasses org membership lookup (ATH-R02)
  - Given a system membership on the token, when permissions are resolved, then org memberships are skipped entirely
- `ATH-UC04` [P2] Invalid role rejected at grant time (ATH-R08, ATH-R09)
  - Given an org membership request with a role not matching IAM_/ORG_ prefixes, when validated, then invalid roles are reported

## sessions (SES) - Login sessions and OIDC sessions with access and refresh token lifecycle.
- **Session**: id, user_id, state, factors, creation_date, change_date, expiration
- **OIDCSession**: id, user_id, client_id, scopes, access_token_id, refresh_token_id, access_token_expiry, refresh_token_expiry, refresh_token_idle_expiry
- States Session: active -> terminated
- States OIDCSession: active -> revoked | expired
- `SES-R01` A successful login creates a session recording the user and the authentication factors used.
- `SES-R02` Sessions are active or terminated; termination requires the session token or an admin permission.
- `SES-R03` Completing an OIDC authorization creates an OIDC session binding user, client, scopes and audience.
- `SES-R04` Refresh token exchange issues a new access token and rotates the refresh token after a compliance check on client and scopes.
- `SES-R05` An inactive, expired or already-used refresh token yields an invalid refresh token error.
- `SES-R06` If the user's organization was deactivated after token issuance, refresh is rejected.
- `SES-R07` A client may revoke its own access or refresh tokens; invalid or foreign tokens are silently ignored, but revoking a token outside the client audience errors.
- `SES-R08` Access and refresh tokens are opaque encrypted values of the form sessionId:tokenId:secret verified against stored state.
- `SES-R09` Access token, refresh token and refresh idle lifetimes are configurable per instance and app.
- `SES-R10` MFA is recorded on the session when passwordless auth is used or two or more factors were presented.
- `SES-R11` Terminating all of a user's sessions signs them out across devices.

**Stories:**
- `SES-UC01` [P1] User completes login and gets tokens (SES-R01, SES-R03, SES-R08)
  - Given valid credentials and consent, when the OIDC flow completes, then an OIDC session with access and refresh tokens is created
  - Given a valid access token, when it is presented to the userinfo endpoint, then the session state validates it
- `SES-UC02` [P1] Client refreshes an access token (SES-R04, SES-R05, SES-R06)
  - Given a valid refresh token, when the token endpoint exchanges it, then a new access token is issued and the refresh token rotates
  - Given a reused refresh token, when exchanged again, then invalid_grant is returned
  - Given the org was deactivated after issuance, when refresh is attempted, then it is rejected
- `SES-UC03` [P2] User signs out everywhere (SES-R02, SES-R11)
  - Given multiple active sessions, when the user signs out all, then every session is terminated
- `SES-UC04` [P2] Client revokes a token (SES-R07)
  - Given a client revoking its own refresh token, when the call succeeds, then the token can no longer be exchanged
  - Given a token belonging to another client, when revocation is attempted, then an audience error is returned

## Non-functional
- `NF01` Passwords, OTP secrets, personal access tokens, refresh tokens and machine keys are stored only as hashes or ciphertext, never plaintext.
- `NF02` Access and refresh tokens are opaque encrypted values bound to user, client and scopes; verification happens server-side via session state.
- `NF03` Every query and command carries a resource owner (instance or organization id) so data stays isolated per tenant.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream zitadel/zitadel at commit b0d593b92d8958ef2094bb87637f2ce50545b4c6 on the main branch.
- `A02` V1 (gRPC) and V2 APIs coexist; rules describe domain behavior shared by both unless noted.
- `A03` Coverage is partial - the action engine, SAML specifics, notification channels and custom texts are not extracted.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository', 'local docker-compose deployment under deploy/compose']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source', 'deploying to shared Kubernetes clusters for extraction']

## Technical plan
- **backend**: Go monolith (internal/) with command/query layers, connectRPC primary transport plus gRPC and HTTP/JSON gateways
- **api**: Protocol Buffers definitions in proto/ compiled to connectRPC/gRPC/HTTP services (management, auth, SAML, OIDC, actions)
- **database**: PostgreSQL as the relational system of record; events persisted in a separate table for history and audit
- **frontend**: Angular console for administration; Next.js login app for end-user authentication
- **tenancy**: Hierarchical scoping: installation -> instance -> organization -> project, enforced by resource_owner on every query
- `D01` Relational tables as the system of record; domain events kept in a separate table for history and audit, not replayed to rebuild state
  - because: NF03 requires resource-owner-scoped relational queries; upstream is transitioning to relational design while keeping event writes for audit
  - rejected: Pure replay-from-events state reconstruction; read latency and query flexibility would suffer for IAM lookups
  - accepted_loss: Event log is not a rebuildable source of truth; projections must stay consistent with relational writes
  - revisit_when: Audit/history queries require replay capabilities the relational store cannot serve
- `D02` connectRPC as primary V2 transport with gRPC and HTTP/JSON kept for compatibility
  - because: Browser and mobile clients need HTTP-friendly transports; existing gRPC clients must keep working (A02)
  - rejected: gRPC-only API; browsers cannot call it without a proxy and older clients would break
  - accepted_loss: Three transports to secure and version consistently
  - revisit_when: All supported clients speak connectRPC natively
- `D03` Permissions computed per request by mapping membership roles through instance/project role mappings
  - because: ATH-R01..R07 require dynamic effective permissions including scoped permission:contextId grants; precomputed permission sets would go stale
  - rejected: Materialized permission tables per user; revocation and scoped grants would need expensive rebuilds
  - accepted_loss: Every authorized request pays a membership lookup and mapping evaluation
  - revisit_when: Permission check latency dominates API response times at scale

## Data model
- **Instance**: id, state, domains
  - id -> Organization (one-to-many)
  - id -> LoginPolicy (one-to-one)
- **Organization**: id, name, state, primary_domain, domains
  - id -> Instance (many-to-one)
  - id -> OrgDomain (one-to-many)
  - id -> User (one-to-many)
  - id -> Project (one-to-many)
- **OrgDomain**: domain, verified, primary
  - domain -> Organization (many-to-one)
- **User**: id, type, state, username, login_name, resource_owner
  - id -> HumanProfile (one-to-one)
  - id -> Password (one-to-one)
  - id -> MachineKey (one-to-many)
  - id -> PersonalAccessToken (one-to-many)
  - user_id -> Session (one-to-many)
  - user_id -> Membership (one-to-many)
- **HumanProfile**: first_name, last_name, display_name, gender
  - id -> User (one-to-one)
- **Password**: hash, change_required
  - id -> User (one-to-one)
- **MachineKey**: key_id, type, expiration_date
  - id -> User (many-to-one)
- **PersonalAccessToken**: id, state, expiration
  - id -> User (many-to-one)
- **LoginPolicy**: allow_username_password, allow_register, allow_external_idp, force_mfa, force_mfa_local_only, second_factors, multi_factors, passwordless_type, hide_password_reset, ignore_unknown_usernames, allow_domain_discovery, default_redirect_uri
  - id -> Instance (one-to-one)
  - id -> Organization (one-to-one)
- **PasswordComplexityPolicy**: min_length, has_lowercase, has_uppercase, has_number, has_symbol
  - id -> Instance (one-to-one)
- **LockoutPolicy**: max_password_attempts, max_otp_attempts, show_lockout_failures
  - id -> Instance (one-to-one)
- **PasswordAgePolicy**: max_age_days, expire_warn_days
  - id -> Instance (one-to-one)
- **DomainPolicy**: user_login_must_be_domain, validate_org_domains, smtp_sender_matches_instance_domain
  - id -> Instance (one-to-one)
- **PrivacyPolicy**: state, tos_link, privacy_link, help_link, support_email, docs_link, custom_link, custom_link_text
  - id -> Instance (one-to-one)
- **LabelPolicy**: state, primary_color, background_color, warn_color, font_color, theme_mode
  - id -> Instance (one-to-one)
- **Project**: id, name, state, project_role_assertion, project_role_check, has_project_check, private_labeling_setting
  - id -> Organization (many-to-one)
  - id -> App (one-to-many)
  - id -> Role (one-to-many)
  - project_id -> ProjectGrant (one-to-many)
- **App**: id, project_id, type, state, redirect_uris, response_types, grant_types, auth_method, access_token_type, pkce_method
  - project_id -> Project (many-to-one)
  - id -> OIDCSession (one-to-many)
- **Role**: project_id, name
  - project_id -> Project (many-to-one)
  - name -> Membership (many-to-many)
  - name -> RoleMapping (one-to-many)
- **ProjectGrant**: project_id, granted_org_id, roles
  - project_id -> Project (many-to-one)
  - granted_org_id -> Organization (many-to-one)
- **Membership**: id, user_id, member_type, roles, object_id
  - user_id -> User (many-to-one)
  - object_id -> Organization (many-to-one)
  - roles -> Role (many-to-many)
- **RoleMapping**: role, permissions
  - role -> Role (many-to-one)
- **Session**: id, user_id, state, factors, creation_date, change_date, expiration
  - user_id -> User (many-to-one)
  - id -> OIDCSession (one-to-one)
- **OIDCSession**: id, user_id, client_id, scopes, access_token_id, refresh_token_id, access_token_expiry, refresh_token_expiry, refresh_token_idle_expiry
  - id -> Session (one-to-one)
  - user_id -> User (many-to-one)
  - client_id -> App (many-to-one)

## Contracts
- Contract `management_api` [http] API client -> tenancy -> users -> policies -> projects -> authz (TEN-R05, USR-R02, PRJ-R01, ATH-R10)
  - idempotency: Commands validate state transitions (USR-R06, USR-R07, TEN-R06); repeating an identical command is rejected or no-ops
  - on_failure: na: synchronous connectRPC/gRPC/HTTP response; errors return status codes to the caller
- Contract `oidc_protocol` [http] OIDC client -> sessions -> users -> projects (SES-R03, SES-R04, SES-R05, PRJ-R03, PRJ-R10)
  - idempotency: Refresh token rotation issues a new access token and invalidates the used refresh token (SES-R04, SES-R05)
  - on_failure: na: synchronous OAuth2/OIDC error responses; failed exchanges return standard error codes
- Contract `login_screen` [screen] Login app -> users -> sessions -> policies (POL-R01, POL-R02, USR-R05, USR-R13)
  - idempotency: Login attempts are state-checked per attempt; failed attempts count toward lockout without side effects (USR-R10, POL-R05)
  - on_failure: na: user-facing flow; failures render errors or lockout notices in the login UI
- Contract `authz_check` [http] authz -> tenancy -> users -> projects (ATH-R01, ATH-R02, ATH-R03, ATH-R04, ATH-R07)
  - idempotency: Permission evaluation is read-only and deterministic per request (ATH-R01)
  - on_failure: Missing membership yields permission denied with no implicit access (ATH-R07)
- Contract `credential_notification` [job] users -> SMTP server -> SMS gateway (USR-R05, USR-R11, POL-R03)
  - idempotency: Init codes and OTP messages are single-use secrets; resending issues a new code rather than repeating delivery (USR-R05)
  - on_failure: Delivery failure leaves the credential unset; the user can request a new code or OTP

---
Gate status: OK
