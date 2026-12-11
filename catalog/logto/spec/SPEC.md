# Spec (generated; do not edit)

**Identity platform where tenant administrators configure sign-in experience, connectors, API-resource RBAC and organization membership for end users and machine clients.**  (size M)

**Users:** end_user: Person signing in, registering, verifying identifiers or joining organizations; tenant_admin: Administrator who configures sign-in experience, connectors, roles and organizations; machine_client: Machine-to-machine application that receives roles and organization membership; management_api_client: Scoped API client managing tenant identity configuration

**Scope:** sign-in and sign-up method validation, MFA policy constraints, username policy and password expiration configuration; social, email and SMS connector lifecycle, uniqueness, validation, token storage and connector-target cleanup; tenant-level roles, resource scopes and user or machine-to-machine role assignment; organizations, organization template roles and scopes, membership, JIT provisioning and organization MFA requirements

**Out of scope:** OIDC interaction implementation details, token claims and consent screens; enterprise SSO connector protocol internals; organization invitations and one-time-token edge cases; custom JWT claims, hooks, audit logs and analytics; console and end-user frontend rendering; cloud billing, licensing and quota enforcement internals

## signin (SIE) - Tenant sign-in experience configuration, sign-up and sign-in validation, MFA policy constraints and account-security policy wiring.
- **SignInExperience**: tenantId, id, color, branding, languageInfo, signUp, signIn, socialSignIn, socialSignInConnectorTargets, signInMode, mfa, adaptiveMfa, sentinelPolicy, verificationCodePolicy, passwordExpiration, usernamePolicy
- **SignUpConfig**: identifiers, password, verify, secondaryIdentifiers
- **SignInMethod**: identifier, password, verificationCode, isPasswordPrimary
- **MfaConfig**: factors, policy, organizationRequiredMfaPolicy, verificationCodeEnrollment
- **PasswordExpirationPolicy**: enabled, validPeriodDays, enabledAt
- States PasswordExpirationPolicy: disabled -> enabled -> disabled
- `SIE-R01` Each tenant has a default sign-in experience, and the management API reads and patches that single default record rather than choosing an arbitrary ID.
- `SIE-R02` sign_in_mode is limited to SignIn, Register or SignInAndRegister, with SignInAndRegister as the normal default.
- `SIE-R03` The self-hosted default sign-up requires username and password without verification, while the cloud default requires email and password with verification.
- `SIE-R04` If secondary sign-up identifiers exist, at least one primary identifier is required; primary identifiers and secondary identifiers must each contain no duplicates.
- `SIE-R05` The secondary emailOrPhone identifier cannot be combined with primary email or phone, and a concrete secondary identifier cannot duplicate a primary identifier.
- `SIE-R06` Any email, phone or emailOrPhone sign-up identifier requires verification, and each non-username secondary identifier must have verify enabled.
- `SIE-R07` Sign-up configuration using email requires an enabled email connector, and configuration using phone or emailOrPhone requires an enabled SMS connector.
- `SIE-R08` Every sign-in method must enable password, verification code or both; methods with neither factor are rejected.
- `SIE-R09` Email verification-code sign-in requires an enabled email connector, and phone verification-code sign-in requires an enabled SMS connector.
- `SIE-R10` When sign-up verifies a passwordless identifier and does not set a password, every sign-in method must either use a verification code or be username-based.
- `SIE-R11` An email verification code cannot simultaneously be a sign-in factor and an MFA factor; the same prohibition applies to phone verification codes.
- `SIE-R12` MFA factors must be unique, and BackupCode cannot be the only enabled MFA factor.
- `SIE-R13` Enabling adaptive MFA requires at least one enabled MFA factor and a non-skippable mandatory prompt policy; disabling adaptive MFA is rejected while the effective MFA policy is one of those non-skippable policies.
- `SIE-R14` Switching usernamePolicy.caseSensitive from true to false is rejected with conflict details when existing usernames differ only by case.
- `SIE-R15` Verification-code policy expiration is configurable only from 60 to 3600 seconds with a 600-second default, and maximum retries are configurable only from 1 to 100 with a 10-attempt default.

**Stories:**
- `SIE-UC01` [P1] Tenant admin configures passwordless email registration and sign-in (SIE-R06, SIE-R07, SIE-R09, SIE-R10)
  - Given email as a sign-up identifier and no email connector, when the configuration is patched, then enabled_connector_not_found is returned
  - Given passwordless verified sign-up without password, when a username password-only sign-in method remains, then it is accepted because username is exempt
- `SIE-UC02` [P1] Tenant admin cannot create contradictory verification-code usage (SIE-R11, SIE-R12)
  - Given email verification-code sign-in, when EmailVerificationCode is added as MFA, then validation fails
  - Given BackupCode as the only MFA factor, when MFA is patched, then validation fails
- `SIE-UC03` [P1] Tenant admin enables adaptive MFA only with enforceable MFA (SIE-R13)
  - Given no enabled MFA factors, when adaptive MFA is enabled, then the update is rejected
  - Given a skippable MFA prompt policy, when adaptive MFA is enabled, then the update is rejected
- `SIE-UC04` [P2] Tenant admin relaxes username case sensitivity safely (SIE-R14)
  - Given existing users Alice and alice, when case sensitivity is disabled, then a 409 response reports conflicts
  - Given no case-only conflicts, when case sensitivity is disabled, then the policy update can persist
- `SIE-UC05` [P2] Tenant admin configures verification-code security limits (SIE-R15)
  - Given expirationDuration 30, when patched, then validation rejects it
  - Given expirationDuration 600 and maxRetryAttempts 10, when omitted, then those defaults apply

## connectors (CON) - Lifecycle and validation of social, email and SMS connectors, including uniqueness, config validation, sync-profile and token-storage rules.
- **Connector**: tenantId, id, connectorId, type, config, metadata, syncProfile, enableTokenStorage
- **ConnectorFactory**: connectorId, type, isStandard, isDemo, configGuard
- States Connector: created -> configured -> deleted
- `CON-R01` Creating a connector requires a connector factory that exists; demo connectors cannot be created through the management API.
- `CON-R02` Creating a standard social connector requires a target, and target uniqueness is enforced per tenant across social connectors.
- `CON-R03` A non-standard social connector can have at most one instance per connector factory in a tenant.
- `CON-R04` Connector config is validated against the factory config guard before it is written; invalid config is rejected with validation errors.
- `CON-R05` At most one working email connector and at most one working SMS connector can exist per tenant; inserting a new passwordless connector replaces existing connectors of the same type.
- `CON-R06` syncProfile can only be true for social connectors; setting it on email or SMS connectors is rejected.
- `CON-R07` Enabling token storage requires the secret vault key-encryption key to be configured and the connector to support token storage; unsupported combinations are rejected.
- `CON-R08` Disabling token storage on a connector deletes the stored token secrets associated with that connector.
- `CON-R09` The target of a standard connector cannot be modified after creation; updates attempting to change it are rejected.
- `CON-R10` The metadata of a non-standard connector cannot be overwritten by updates.
- `CON-R11` Deleting a passwordless connector that is the last usable forgot-password method while password expiration is enabled is rejected.
- `CON-R12` Deleting a social connector removes its target from the sign-in experience's available social connector targets.

**Stories:**
- `CON-UC01` [P1] Tenant admin adds a social sign-in connector (CON-R01, CON-R02, CON-R04)
  - Given a valid standard social factory and target, when a connector is created with valid config, then it is persisted
  - Given an unknown factory id, when creation is attempted, then it is rejected
- `CON-UC02` [P1] Replacing an email connector keeps only one working email connector (CON-R05)
  - Given an existing email connector, when a new email connector is created, then the old one is removed
- `CON-UC03` [P1] Token storage requires proper prerequisites and cleans up on disable (CON-R07, CON-R08)
  - Given no secret vault key, when token storage is enabled, then the update is rejected
  - Given token storage enabled with stored secrets, when token storage is disabled, then the stored secrets are deleted
- `CON-UC04` [P2] Standard connector target is immutable (CON-R09)
  - Given a standard connector with target github, when target is changed to gitlab, then the update is rejected

## rbac (RBAC) - Tenant-level roles, API-resource scopes and their assignment to users or machine-to-machine applications, with database-enforced type constraints.
- **Role**: tenantId, id, name, type, isDefault, description
- **Resource**: tenantId, id, name, indicator
- **Scope**: tenantId, id, resourceId, name, description
- **UserRoleRelation**: tenantId, userId, roleId
- **ApplicationRoleRelation**: tenantId, applicationId, roleId
- **RoleScopeRelation**: tenantId, roleId, scopeId
- States Role: created -> assigned -> deleted
- `RBAC-R01` Role names are unique per tenant; creating or renaming a role to an existing name in the same tenant is rejected.
- `RBAC-R02` Role type is either User or MachineToMachine and cannot be changed after creation.
- `RBAC-R03` Scope names are unique per tenant and resource; two scopes with the same name cannot exist on one API resource.
- `RBAC-R04` Users can only be assigned roles of type User; the database check constraint rejects User role assignment of type MachineToMachine.
- `RBAC-R05` Machine-to-machine applications can only be assigned roles of type MachineToMachine; the database check constraint rejects other types.
- `RBAC-R06` Scopes belonging to the Logto Management API resource cannot be assigned to User-type roles.
- `RBAC-R07` Assigning the same role to the same user twice is rejected; the user-role relation is unique per tenant, user and role.
- `RBAC-R08` A role's scopes are unique per tenant and role; duplicate role-scope assignment is rejected.
- `RBAC-R09` Scopes belong to exactly one API resource; deleting a resource cascades deletion of its scopes and dependent role-scope relations.
- `RBAC-R10` At most one role per type can be the tenant default role; a role flagged isDefault becomes the default assigned automatically to newly provisioned entities of matching type.
- `RBAC-R11` Deleting a role removes its user, application and scope relations through cascade, but does not delete the users, applications or scopes themselves.
- `RBAC-R12` Machine-to-machine applications authenticating with client credentials receive access tokens carrying the scopes of their assigned MachineToMachine roles.

**Stories:**
- `RBAC-UC01` [P1] Tenant admin models an API with roles and scopes (RBAC-R01, RBAC-R03, RBAC-R08)
  - Given a resource orders-api, when two scopes named read are created on it, then the second is rejected
  - Given role names must be unique per tenant, when a duplicate name is created, then it is rejected
- `RBAC-UC02` [P1] Type constraints separate user and machine authorization (RBAC-R04, RBAC-R05, RBAC-R06)
  - Given a MachineToMachine role, when assigned to a user, then the database constraint rejects it
  - Given a Management API scope, when assigned to a User role, then it is rejected
- `RBAC-UC03` [P2] Machine client receives role-derived scopes in access tokens (RBAC-R12)
  - Given an application with a role bearing read scope, when it requests a client-credentials token, then read appears in the token scope claim
- `RBAC-UC04` [P2] Default role auto-assignment (RBAC-R10)
  - Given a default User role, when a new user is provisioned, then the role is assigned automatically

## organizations (ORG) - Organizations, organization-template roles and scopes, membership management, just-in-time provisioning and per-organization MFA requirements.
- **Organization**: tenantId, id, name, description, customData, isMfaRequired, isTrustedDeviceAllowed, branding
- **OrganizationRole**: tenantId, id, name, type, description
- **OrganizationScope**: tenantId, id, name, description
- **OrganizationUserRelation**: tenantId, organizationId, userId
- **OrganizationRoleUserRelation**: tenantId, organizationId, organizationRoleId, userId
- **OrganizationJitEmailDomain**: tenantId, organizationId, emailDomain
- **OrganizationJitRole**: tenantId, organizationId, organizationRoleId
- **OrganizationJitSsoConnector**: tenantId, organizationId, ssoConnectorId
- States OrganizationUserRelation: added -> role_assigned -> removed
- `ORG-R01` Organization role names are unique per tenant; organization scope names are unique per tenant.
- `ORG-R02` Organization roles have type User or MachineToMachine; user membership roles must be type User and application membership roles must be type MachineToMachine, enforced by database checks.
- `ORG-R03` Organization membership is unique per tenant, organization and user; duplicate membership inserts are idempotently ignored rather than duplicated.
- `ORG-R04` An organization role can only be assigned to a user who is already a member of the organization; deleting the membership cascades deletion of the role relations.
- `ORG-R05` Only machine-to-machine applications can be members of organizations; the database check constraint rejects other application types.
- `ORG-R06` Organization roles can carry organization scopes and API-resource scopes, but Management API scopes cannot be assigned to organization roles.
- `ORG-R07` A user's effective organization scopes are the distinct union of organization scopes across all organization roles assigned to the user in that organization.
- `ORG-R08` Adding members in bulk deduplicates the input user IDs, counts only genuinely new users against quota and inserts with conflict-ignore semantics; the response echoes the originally submitted IDs.
- `ORG-R09` Replacing the membership set computes the delta between old and new members and applies inserts and deletes accordingly.
- `ORG-R10` Replacing a user's organization roles happens in a transaction that locks the user row, deletes existing role relations and inserts the new set.
- `ORG-R11` JIT email-domain provisioning automatically adds a user to an organization when their primary email matches a configured JIT domain, applying the organization's configured default JIT roles.
- `ORG-R12` JIT SSO-connector provisioning automatically adds a user to organizations mapped to the enterprise SSO connector used for their first authentication.
- `ORG-R13` When both one-time-token roles and email-domain JIT apply, the one-time-token roles replace the default JIT roles for the same organization rather than being merged.
- `ORG-R14` An organization flagged isMfaRequired forces MFA enrollment and verification for its members only when the sign-in experience has at least one MFA factor enabled and organizationRequiredMfaPolicy is Mandatory.
- `ORG-R15` Organizations can override sign-in experience branding for organization-context sign-in, and application-specific branding overrides apply only to first-party applications.

**Stories:**
- `ORG-UC01` [P1] Tenant admin builds an organization template and assigns members (ORG-R01, ORG-R02, ORG-R03, ORG-R04)
  - Given a user who is not a member, when an organization role is assigned, then the foreign-key constraint rejects it
  - Given duplicate user IDs in a bulk add request, when processed, then they are deduplicated for quota and insert
- `ORG-UC02` [P1] Bulk membership replacement uses deltas (ORG-R08, ORG-R09)
  - Given existing members A and B, when the set is replaced with B and C, then only A is deleted and only C is inserted
- `ORG-UC03` [P1] User joins organization automatically through email-domain JIT (ORG-R11, ORG-R13)
  - Given a JIT domain example.com, when a user signs up with alice@example.com, then membership and default JIT roles are provisioned
  - Given one-time-token roles for the same organization, when email-domain JIT also matches, then the token roles replace the default roles
- `ORG-UC04` [P2] Organization-required MFA is enforced for members (ORG-R14)
  - Given organizationRequiredMfaPolicy Mandatory and a member organization with isMfaRequired, when a member without MFA signs in, then MFA binding cannot be skipped
  - Given no enabled MFA factors, when a member signs in, then organization MFA is not enforced
- `ORG-UC05` [P2] Enterprise SSO first authentication provisions organization membership (ORG-R12)
  - Given an SSO connector mapped to an organization, when a user first authenticates through it, then membership is created

## Non-functional
- `NF01` Tenant-owned sign-in experience, connector, role and organization-template records are tenant-scoped while key identity relations enforce database uniqueness and foreign-key integrity.
- `NF02` Role and organization membership mutations preserve type constraints in the database rather than relying only on API validation.
- `NF03` Connector configuration secrets and token-storage secrets are sensitive data; API responses expose connector configuration according to the connector response model rather than arbitrary raw factory internals.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 066bceea6524626f34c3fdf00ed8a8275767eb49 on master; coverage is partial and focused on sign-in experience, connectors, RBAC and organizations.
- `A02` Cloud quota values are plan-dependent, so the spec covers where quota checks occur but not plan-specific numeric limits.

## Constraints
- **team**: Logto open-source team and contributors
- **deadline**: na: open-source CIAM platform with continuous releases
- **budget_monthly**: na: self-hostable open-source deployment; cloud quotas are plan-dependent
- **infra_allowed**: ['TypeScript/Node.js pnpm monorepo services', 'PostgreSQL with per-tenant row-level security', 'Docker Compose deployment', 'OIDC and SAML protocol endpoints']
- **infra_forbidden**: ['non-relational store as primary identity persistence', 'shared-database-role tenant isolation']

## Technical plan
- **backend**: TypeScript Node.js pnpm monorepo; packages/core serves the OIDC/CIAM API, packages/schemas owns the data layer, packages/connectors abstracts IdPs
- **database**: PostgreSQL reached through per-tenant database roles under row-level security (packages/schemas)
- **frontend**: React admin console (packages/console) plus account and experience end-user apps
- **protocols**: OIDC provider issuing tokens; SAML application support; connector framework for social and enterprise IdPs
- **jobs**: packages/job-queue for scheduled work such as token cleanup and quota resets
- `D01` Tenant isolation is enforced by per-tenant database roles with row-level security
  - because: tenant-owned configuration and identity relations must be isolated at the database level, not only in API filters (NF01)
  - rejected: a single shared database role with application-level tenant filters
  - accepted_loss: queries are planned under RLS, which constrains index choices
  - revisit_when: tenant count makes per-role connection overhead the bottleneck
- `D02` Sign-in methods are modeled as pluggable connectors with validated configs and optional token storage
  - because: social, email, SMS and enterprise providers differ only in protocol details behind one lifecycle (CON-R01, NF03)
  - rejected: bespoke per-provider sign-in flows in the core
  - accepted_loss: connector configuration surface is large and must stay masked in responses
  - revisit_when: provider quirks exceed what connector config can express
- `D03` Authorization is modeled as role-scope-resource relations in relational tables
  - because: tenant roles, machine-client grants and organization roles compose through the same grant graph (NF02, RBAC-R04)
  - rejected: flat permission strings evaluated in application code
  - accepted_loss: authorization checks need several joins per request
  - revisit_when: authorization latency becomes a hot path
- `D04` Connector secrets and token-storage secrets stay server-side and are masked in API responses
  - because: connector configs carry credentials that must never round-trip to clients (NF03)
  - rejected: returning raw factory config to the admin console
  - accepted_loss: secret rotation requires connector reconfiguration flows
  - revisit_when: a secrets-manager integration is adopted

## Data model
- **Connector**: tenantId, id, connectorId, type, config, metadata, syncProfile, enableTokenStorage
  - connectorId -> ConnectorFactory (many-to-one)
  - id -> OrganizationJitSsoConnector (one-to-many)
- **ConnectorFactory**: connectorId, type, isStandard, isDemo, configGuard
  - connectorId -> Connector (one-to-many)
- **Organization**: tenantId, id, name, description, customData, isMfaRequired, isTrustedDeviceAllowed, branding
  - organizationId -> OrganizationUserRelation (one-to-many)
  - organizationId -> OrganizationRoleUserRelation (one-to-many)
  - organizationId -> OrganizationJitEmailDomain (one-to-many)
  - organizationId -> OrganizationJitRole (one-to-many)
  - organizationId -> OrganizationJitSsoConnector (one-to-many)
- **OrganizationRole**: tenantId, id, name, type, description
  - organizationRoleId -> OrganizationRoleUserRelation (one-to-many)
  - organizationRoleId -> OrganizationJitRole (one-to-many)
- **OrganizationScope**: tenantId, id, name, description
- **OrganizationUserRelation**: tenantId, organizationId, userId
  - organizationId -> Organization (many-to-one)
- **OrganizationRoleUserRelation**: tenantId, organizationId, organizationRoleId, userId
  - organizationId -> Organization (many-to-one)
  - organizationRoleId -> OrganizationRole (many-to-one)
- **OrganizationJitEmailDomain**: tenantId, organizationId, emailDomain
  - organizationId -> Organization (many-to-one)
- **OrganizationJitRole**: tenantId, organizationId, organizationRoleId
  - organizationId -> Organization (many-to-one)
  - organizationRoleId -> OrganizationRole (many-to-one)
- **OrganizationJitSsoConnector**: tenantId, organizationId, ssoConnectorId
  - organizationId -> Organization (many-to-one)
  - ssoConnectorId -> Connector (many-to-one)
- **Role**: tenantId, id, name, type, isDefault, description
  - roleId -> UserRoleRelation (one-to-many)
  - roleId -> ApplicationRoleRelation (one-to-many)
  - roleId -> RoleScopeRelation (one-to-many)
- **Resource**: tenantId, id, name, indicator
  - resourceId -> Scope (one-to-many)
- **Scope**: tenantId, id, resourceId, name, description
  - resourceId -> Resource (many-to-one)
  - scopeId -> RoleScopeRelation (one-to-many)
- **UserRoleRelation**: tenantId, userId, roleId
  - roleId -> Role (many-to-one)
- **ApplicationRoleRelation**: tenantId, applicationId, roleId
  - roleId -> Role (many-to-one)
- **RoleScopeRelation**: tenantId, roleId, scopeId
  - roleId -> Role (many-to-one)
  - scopeId -> Scope (many-to-one)
- **SignInExperience**: tenantId, id, color, branding, languageInfo, signUp, signIn, socialSignIn, socialSignInConnectorTargets, signInMode, mfa, adaptiveMfa, sentinelPolicy, verificationCodePolicy, passwordExpiration, usernamePolicy
  - tenantId -> SignUpConfig (one-to-one)
  - tenantId -> SignInMethod (one-to-one)
  - tenantId -> MfaConfig (one-to-one)
  - tenantId -> PasswordExpirationPolicy (one-to-one)
- **SignUpConfig**: identifiers, password, verify, secondaryIdentifiers
  - tenantId -> SignInExperience (one-to-one)
- **SignInMethod**: identifier, password, verificationCode, isPasswordPrimary
  - tenantId -> SignInExperience (one-to-one)
- **MfaConfig**: factors, policy, organizationRequiredMfaPolicy, verificationCodeEnrollment
  - tenantId -> SignInExperience (one-to-one)
- **PasswordExpirationPolicy**: enabled, validPeriodDays, enabledAt
  - tenantId -> SignInExperience (one-to-one)

## Contracts
- Contract `oidc_token_issuance` [http] signin -> oidc_relying_party (SIE-R01, SIE-R03, SIE-R05, SIE-R06, SIE-R13)
  - idempotency: authorization-code and refresh-token exchanges are single-use; replayed codes are rejected (SIE-R01, SIE-R06)
- Contract `connector_token_exchange` [http] connectors -> social_idps -> enterprise_idps (CON-R01, CON-R04, CON-R07, CON-R10, CON-R12)
  - idempotency: connector callbacks carry state nonces so retried or replayed callbacks are rejected (CON-R04, CON-R07)
- Contract `management_api` [http] rbac -> management_api_clients (RBAC-R01, RBAC-R04, RBAC-R08, RBAC-R11, RBAC-R12)
  - idempotency: management calls are REST mutations scoped by API key permissions; retries apply the same validation (RBAC-R08, RBAC-R11)
- Contract `organization_jit_provisioning` [event] organizations -> rbac (ORG-R02, ORG-R05, ORG-R06, ORG-R08, ORG-R10, ORG-R14)
  - idempotency: JIT membership and role grants are keyed by organizationId+userId so repeat sign-ins do not duplicate relations (ORG-R05, ORG-R08)
  - on_failure: a failed JIT grant denies organization access for that session without partially creating membership (ORG-R06, ORG-R10)
- Contract `mfa_challenges` [http] signin -> mfa_providers (SIE-R08, SIE-R09, SIE-R10, SIE-R11, SIE-R15)
  - idempotency: verification codes are single-use with expiry; resubmission of a consumed code fails (SIE-R09, SIE-R11)

---
Gate status: OK
