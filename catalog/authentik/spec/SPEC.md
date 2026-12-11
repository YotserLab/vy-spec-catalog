# Spec (generated; do not edit)

**Self-hosted identity provider where administrators compose policy-gated flows, applications use OAuth/SAML providers, and users authenticate through configurable stages.**  (size M)

**Users:** end_user: Person authenticating, enrolling, recovering access or consenting to application access; administrator: Operator who configures flows, stages, applications, providers, roles and permissions; application_client: External OAuth/OIDC or SAML client integrating with authentik; internal_service_account: Machine identity used by authentik outposts and service integrations

**Scope:** flow planning, execution, tokens, stage binding policies and invalid-response handling; identification, password, user-write, login, email and consent stage behavior; application/provider relationships and OAuth2/OIDC plus SAML provider validation and token behavior; role-based global and object permissions, permission filtering and custom endpoint permission checks

**Out of scope:** blueprint reconciliation and managed-object lifecycle; external identity source synchronization and enrollment mapping; LDAP, RADIUS, RAC, SCIM and proxy outpost protocol implementations; event retention, audit querying and notification routing; Web UI rendering, branding and localization; enterprise licensing and deployment topology

## flows (FLW) - Policy-gated flow planning, ordered stage execution, restoration tokens, invalid responses and completion redirects.
- **Flow**: flowUuid, name, slug, title, layout, designation, background, compatibilityMode, deniedAction, authentication, stages
- **FlowStageBinding**: fsbUuid, target, stage, evaluateOnPlan, reEvaluatePolicies, invalidResponseAction, order, policies
- **FlowPlan**: flowPk, bindings, context, markers
- **FlowToken**: key, identifier, user, flow, plan, expires, revokeOnExecution
- **FlowExecution**: flow, plan, currentBinding, currentStage, sessionKeys
- States FlowExecution: planned -> executing -> completed | invalid | restarted | cancelled
- `FLW-R01` A flow slug must be a unique valid slug, and its designation is one of authentication, authorization, invalidation, enrollment, unenrollment, recovery or stage_configuration.
- `FLW-R02` A flow's authentication requirement supports none, require_authenticated, require_unauthenticated, require_superuser, require_redirect, require_outpost and require_token; mismatches make the flow non-applicable.
- `FLW-R03` Direct flow policy bindings are evaluated before a plan is built, and a failing result makes the flow non-applicable for that user and request.
- `FLW-R04` Stage bindings are planned in ascending order, and the tuple of flow, stage and order is unique.
- `FLW-R05` A binding with evaluate_on_plan enabled is policy-checked while planning and omitted when its policies fail; a binding without it is included unconditionally at planning time.
- `FLW-R06` A binding with re_evaluate_policies enabled receives a re-evaluation marker so its policies are checked again when the executor reaches the stage.
- `FLW-R07` Completed flow plans are cached per flow and effective user except for stage-configuration flows; a cached plan's context is replaced by the current request context before use.
- `FLW-R08` If planning produces no stage bindings and empty flows are not explicitly allowed, the executor treats the flow as finished instead of rendering a stage.
- `FLW-R09` invalid_response_action retry is the default and shows access denied after canceling; restart rebuilds the flow without context, while restart_with_context rebuilds it preserving the current context.
- `FLW-R10` A successful stage cleans up its stage view, pops exactly one binding, persists the updated plan and either advances to the next stage or finishes the flow.
- `FLW-R11` At normal completion, a context redirect is used when present; otherwise only a non-absolute next URL is accepted and an absolute or missing unsafe next URL produces an invalid-stage response.
- `FLW-R12` A flow token restores its serialized plan into the session, records that the plan was restored and is deleted during restoration when revoke_on_execution is true; malformed or non-plan payloads do not restore.
- `FLW-R13` A session plan whose flow ID differs from the flow currently being executed is discarded and the existing execution is canceled before planning anew.
- `FLW-R14` denied_action controls denial handling: message shows the denial, continue redirects onward, and message_continue can redirect to a relative next URL or show the denial.
- `FLW-R15` Flow inspector history is recorded only when the request is in debug mode or the authenticated user has object-scoped or global inspect_flow permission.

**Stories:**
- `FLW-UC01` [P1] User executes an ordered multi-stage flow (FLW-R03, FLW-R04, FLW-R10, FLW-R11)
  - Given applicable flow policies and two ordered bindings, when the first stage succeeds, then exactly that binding is popped and the second stage is presented
  - Given all stages pass and a relative next URL exists, when the flow completes, then the user is redirected to that next URL
- `FLW-UC02` [P1] Planner excludes or re-checks stages according to binding policy settings (FLW-R05, FLW-R06)
  - Given evaluate_on_plan true and a failing binding policy, when the plan is built, then the stage is absent
  - Given re_evaluate_policies true, when execution reaches the stage, then the policy is evaluated again
- `FLW-UC03` [P1] Invalid stage input follows the configured recovery action (FLW-R09)
  - Given invalid_response_action restart, when the stage is invalid, then the flow is planned again without the old context
  - Given invalid_response_action restart_with_context, when the stage is invalid, then the flow is planned again with the old context
- `FLW-UC04` [P2] User resumes a flow from a tokenized email link (FLW-R02, FLW-R12)
  - Given a valid flow token and require_token authentication, when the link is opened, then the serialized plan is restored
  - Given revoke_on_execution true, when the token is read, then the token row is deleted even if its payload cannot be restored
- `FLW-UC05` [P2] A user cannot continue a plan in the wrong flow URL (FLW-R13)
  - Given a session plan for flow A, when the executor for flow B is opened, then the plan for flow A is removed and flow B is planned independently

## stages (STG) - Concrete identification, password, user-write, login, email and consent stage behavior within flows.
- **Stage**: stageUuid, name, view, component
- **IdentificationStage**: userFields, passwordStage, captchaStage, webauthnStage, caseInsensitiveMatching, showMatchedUser, pretendUserExists, enableRememberMe, enrollmentFlow, recoveryFlow, passwordlessFlow, sources
- **PasswordStage**: backends, failedAttemptsBeforeCancel, failedAttemptsBeforeLockout, lastAttemptWarningMessage, lockoutMessage, allowShowPassword
- **PasswordDevice**: user, password, passwordChangeDate, failedAttempts, lockedAt
- **User**: username, email, attributes, path, type, isActive
- **EmailStage**: useGlobalSettings, tokenExpiry, activateUserOnSuccess, recoveryMaxAttempts, recoveryCacheTimeout, template
- **ConsentChallenge**: token, permissions, additionalPermissions
- States PasswordDevice: unlocked -> locked | password_replaced
- States User: inactive -> active | inactive
- `STG-R01` Stage names are globally unique, and each concrete stage type supplies the view and UI component used to execute and edit it.
- `STG-R02` Identification searches configured user fields among email, username and the upn attribute, using case-insensitive exact matching by default or case-sensitive exact matching when disabled.
- `STG-R03` An unknown identifier triggers password-hash-like work, logs an invalid identifier without creating an audit event and stores an unsaved pending user for policy context.
- `STG-R04` pretend_user_exists defaults to true, but an unknown identifier only continues automatically when no password stage is embedded; otherwise identification fails with a generic authentication error.
- `STG-R05` An identification stage can embed one password stage, one captcha stage and one WebAuthn validation stage; passkey success stores auth_webauthn_pwl method data and updates the device's last_used time.
- `STG-R06` Password validation requires a pending user, tries the configured authentication backends in order, returns the first successful user and records the successful backend path in the plan.
- `STG-R07` A locked password device refuses authentication before any backend runs, while still performing dummy hashing work; service-account lock rows do not trigger this refusal.
- `STG-R08` Password-stage defaults allow 5 failed attempts before flow cancellation and use 0 failed attempts before lockout, meaning password lockout is disabled by default.
- `STG-R09` User-write requires prompt data in the flow context, discards unknown or disallowed keys such as groups, id and pk, rejects replacing the entire attributes object with a non-dictionary and refuses a blank username.
- `STG-R10` User-write creates a pending user when creation mode permits it, normalizes an internal-service-account type to service_account, applies create_users_as_inactive and skips the database save when nothing changed and no password is written.
- `STG-R11` User login requires a saved active pending user and otherwise invalidates the stage; it also refuses adding non-internal users to account switching.
- `STG-R12` When remember-me is enabled, the session duration is extended by remember_me_offset; when the effective session duration is zero the session expires at browser close.
- `STG-R13` Email-stage flow tokens default to a 30-minute configured lifetime plus one minute for display rounding, and token restore succeeds only for the same pending user.
- `STG-R14` Email-stage sending does not create a token or send mail for an unsaved pending user or a user without an email address, while still showing the generic sent-email challenge.
- `STG-R15` Email recovery attempts are rate-limited per lowercase SHA-256-hashed email to 5 attempts in a 5-minute window by default, and retry resubmission sends another email without completing the stage.

**Stories:**
- `STG-UC01` [P1] Existing user identifies and authenticates with a password (STG-R02, STG-R06, STG-R11)
  - Given username as a configured user field, when the exact username is submitted, then the matching user becomes pending
  - Given valid credentials for the first backend that accepts them, when password validation succeeds, then the backend path is stored and login can complete
- `STG-UC02` [P1] Unknown account identification does not enumerate users (STG-R03, STG-R04, STG-R14)
  - Given no matching user and no embedded password stage, when pretend_user_exists is true, then the stage continues with an unsaved pending user
  - Given that unsaved pending user reaches email sending, when the email stage runs, then no token is created and no email is sent
- `STG-UC03` [P1] Locked or repeatedly failing password access is stopped (STG-R07, STG-R08)
  - Given a password device with locked_at set, when credentials are submitted, then no configured backend is tried
  - Given default configuration, when failed attempts reach the cancellation threshold, then the flow is invalidated
- `STG-UC04` [P2] Enrollment data is safely written to a user (STG-R09, STG-R10)
  - Given prompt data containing id and attributes.foo, when user-write runs, then id is discarded and attributes.foo is written nested under attributes
  - Given no effective field changes and no password, when user-write runs, then no user save or downstream update is triggered
- `STG-UC05` [P2] User verifies email through a flow token (STG-R13, STG-R15)
  - Given a token created for the same pending user, when the link restores the flow, then the email stage succeeds
  - Given six recovery attempts within five minutes using default settings, when the sixth is attempted, then a rate-limit message is shown

## providers (PRV) - Application/provider composition and OAuth2/OIDC plus SAML validation, token issuance and refresh-token rotation.
- **Provider**: name, authenticationFlow, authorizationFlow, invalidationFlow, propertyMappings, backchannelApplication, isBackchannel
- **Application**: name, slug, group, provider, metaLaunchUrl, metaHide, openInNewTab
- **OAuth2Provider**: clientType, grantTypes, clientId, clientSecret, redirectUris, accessCodeValidity, accessTokenValidity, refreshTokenValidity, refreshTokenThreshold, issuerMode, signingKey, encryptionKey
- **SAMLProvider**: acsUrl, spBinding, audience, issuerOverride, slsUrl, verificationKeypair, signingKeypair, encryptionKeypair, assertionValidNotBefore, assertionValidNotOnOrAfter
- **RefreshToken**: tokenHash, user, provider, scope, expires, revoked, rotatedAt, family
- **AccessToken**: token, user, provider, scope, expires, revoked, family
- States RefreshToken: active -> rotated | revoked | expired
- States AccessToken: active -> revoked | expired | deleted
- `PRV-R01` Provider names, application slugs and OAuth2 client IDs are unique; application slugs authorize, token, device, userinfo, introspect and revoke are reserved.
- `PRV-R02` An application has at most one provider through a one-to-one relation, while a provider selects authentication, authorization and invalidation flows independently.
- `PRV-R03` Backchannel providers augment an application through backchannel_application, are marked is_backchannel and do not use the application slug in URLs.
- `PRV-R04` When a SAML provider has a verification keypair, incoming AuthnRequest signatures are verified in enveloped form for POST or detached form for redirect; without a verification keypair the unsigned request is parsed directly.
- `PRV-R05` OAuth redirect URI entries are typed as authorization or logout and matched either by strict string equality or full regular-expression match; missing, non-matching or forbidden-scheme redirect URIs are rejected.
- `PRV-R06` When no OAuth scope is requested, all scope mappings configured for the provider are used; unknown requested scopes are silently reduced to the intersection with configured scopes.
- `PRV-R07` Hybrid flows and implicit ID-token response types require the openid scope, and offline_access is removed when the response type cannot produce an authorization code.
- `PRV-R08` A nonce is required when an ID token is returned from the authorization endpoint for openid implicit or hybrid response types; PKCE challenge methods are limited to plain and S256.
- `PRV-R09` max_age must parse as a non-negative integer, request objects are rejected as request_not_supported, and unsupported response types or grant types not enabled on the provider are rejected.
- `PRV-R10` OAuth defaults are access-code validity of 1 minute, access-token validity of 1 hour, refresh-token validity of 30 days and refresh rotation threshold of 0 seconds.
- `PRV-R11` A refresh grant requires offline_access in the requested effective scopes and rejects scopes not present on the original refresh token as invalid_scope.
- `PRV-R12` With the default zero-second threshold every refresh rotates the token; otherwise rotation happens only when remaining refresh-token lifetime is below the configured threshold.
- `PRV-R13` Refresh rotation consumes the old token and issues successor tokens in one family-locked transaction, so concurrent requests presenting the same active token cannot both consume it.
- `PRV-R14` Reuse of the most recently rotated refresh token is allowed within the configured 30-second default grace period only when family revocation is enabled; repeated reuse does not extend that grace period.
- `PRV-R15` Rotated-token reuse outside grace raises invalid_grant, records a suspicious-request event and, with the default family-revocation setting, revokes all family refresh tokens and deletes family access tokens.

**Stories:**
- `PRV-UC01` [P1] OAuth client completes a specification-compliant authorization request (PRV-R05, PRV-R06, PRV-R07, PRV-R08, PRV-R09)
  - Given a strict redirect URI exactly configured for authorization, when the client uses it, then redirect validation passes
  - Given a hybrid response type without openid scope, when authorization starts, then invalid_scope is returned
  - Given a PKCE method other than plain or S256, when authorization starts, then invalid_request is returned
- `PRV-UC02` [P1] Confidential client refreshes tokens without replaying them (PRV-R10, PRV-R11, PRV-R12, PRV-R13)
  - Given default rotation settings and a valid offline_access refresh token, when refresh succeeds, then the old token is revoked and a successor is issued
  - Given two concurrent refresh requests for the same token, when both compete for rotation, then at most one consumes the active token
- `PRV-UC03` [P1] Stolen rotated refresh token revokes the token family (PRV-R14, PRV-R15)
  - Given reuse of the latest rotated token within 30 seconds, when family revocation is enabled, then the retry is allowed
  - Given reuse outside the grace period, when detected, then the family refresh tokens are revoked and family access tokens are deleted
- `PRV-UC04` [P2] Administrator links an application to protocol configuration (PRV-R01, PRV-R02, PRV-R04)
  - Given a provider and application, when linked, then one application cannot point to a second provider without replacing the first relation
  - Given a SAML verification keypair and an unsigned AuthnRequest, when the request is parsed, then signature verification fails rather than silently accepting it
- `PRV-UC05` [P2] Backchannel provider is attached without becoming a launchable application provider (PRV-R03)
  - Given an LDAP or SCIM backchannel provider, when attached to an application, then it is marked backchannel and accessed through that application relationship

## rbac (RBC) - Roles, hierarchical group-derived permissions, object filtering, initial permissions and custom endpoint permission checks.
- **Role**: uuid, name, managed, users, groups
- **User**: username, type, groups, roles, isActive
- **Group**: groupUuid, name, isSuperuser, users, roles, parents
- **InitialPermissions**: name, role, permissions
- **PermissionCheck**: checkUuid, name, expression, endpoints
- **ObjectPermissionDecision**: user, permission, object, allowed
- States ObjectPermissionDecision: undecided -> allowed | denied
- `RBC-R01` Role names are globally unique, and assigning or removing multiple permissions for a role is performed atomically.
- `RBC-R02` A user's direct roles plus the roles of all groups in the recursive ancestor closure form the user's distinct role set.
- `RBC-R03` Group membership is recursive through ancestors, and a user is a superuser exactly when any recursive group membership has is_superuser true.
- `RBC-R04` Users no longer carry direct user_permissions; role assignments are the authorization path for both global model permissions and per-object permissions.
- `RBC-R05` Unauthenticated API requests are denied when authentication is required; global model permissions are checked before object permissions and take precedence over them.
- `RBC-R06` For an object detail route, access is decided against that object; owner_field configuration grants access when the configured object attribute equals the requesting user.
- `RBC-R07` List responses return every object for a user with global view permission, owner-filtered objects when owner_field is configured, or objects visible through object-level view permission otherwise.
- `RBC-R08` When a normal user has neither global nor object view permission for any listed object, the list raises permission denied; an internal service account instead receives an empty list.
- `RBC-R09` Initial permissions are assigned to a newly created object only when the object's content type matches the configured permission and the creating user has the configured role through direct or group-derived roles.
- `RBC-R10` System permissions include access_admin_interface, view_system_info, view_system_settings, edit_system_settings, view_media_files and manage_media_files even though they are not rows in the managed permission model.
- `RBC-R11` A custom permission check is skipped for superusers, disabled custom permissions or unbound endpoints; otherwise its matching function has the final say for the endpoint.
- `RBC-R12` In a custom has_permission or has_object_permission function, true preserves authentik's decision, false denies, PermissionCheckSkipException grants access, a non-boolean result denies, and an unexpected exception denies.
- `RBC-R13` narrow_list may only remove objects from authentik's visible queryset, while widen_list may add objects from the endpoint's full queryset; a list hook returning anything other than a queryset of the same model causes permission denied.
- `RBC-R14` Authentication with the instance secret key as a token bypasses object filtering and returns the unfiltered queryset.
- `RBC-R15` A role can hold both global model permissions and object permissions through guardian-backed role permission rows.

**Stories:**
- `RBC-UC01` [P1] Member inherits permissions through nested groups (RBC-R02, RBC-R03, RBC-R15)
  - Given a user in a child group whose parent has a role, when roles are resolved, then the parent's role is included
  - Given any recursive group is marked is_superuser, when superuser status is evaluated, then the user is treated as superuser
- `RBC-UC02` [P1] API list visibility follows global, owner and object permission precedence (RBC-R05, RBC-R07, RBC-R08)
  - Given global view permission, when the user lists objects, then the unfiltered queryset is returned
  - Given no global permission but one object grant, when the user lists objects, then only granted objects are returned
  - Given no grants for an internal service account, when it lists objects, then an empty list rather than permission denied is returned
- `RBC-UC03` [P1] Object owner accesses a detail object without a global permission (RBC-R06)
  - Given an owner_field pointing to the requesting user, when the detail object is accessed, then access is allowed
- `RBC-UC04` [P2] Creator receives initial object permissions through a role (RBC-R09)
  - Given a matching permission content type and role membership, when the object is created, then the configured object permission is assigned to the role
  - Given a permission for another content type, when the object is created, then no initial permission is assigned
- `RBC-UC05` [P2] Administrator customizes endpoint authorization with a permission check (RBC-R11, RBC-R12, RBC-R13)
  - Given has_permission returns false, when authentik would otherwise allow access, then the request is denied
  - Given has_permission raises PermissionCheckSkipException, when authentik would otherwise deny access, then the request is granted
  - Given widen_list returns a queryset of another model, when a list is requested, then permission denied is raised

## Non-functional
- `NF01` Flow plans are cached per flow and effective user for the configured flow-cache timeout, except stage-configuration flows, whose plans are never cached.
- `NF02` Usernames, flow slugs, application slugs, provider names, stage names, role names and OAuth client IDs have database-level uniqueness constraints where modeled as unique.
- `NF03` Security-sensitive token rotation and refresh reuse handling are serialized through refresh-token-family locking inside database transactions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit e57aa95c127ec08b1e0b37875dee181d322e7762 on main; coverage is partial and focused on flows, stages, providers and RBAC.
- `A02` Policy expression syntax and individual policy subclasses are outside scope; only policy-binding and evaluation semantics needed by flows and access control are represented.

## Constraints
- **team**: upstream community (goauthentik/authentik), enterprise-backed open-source project
- **deadline**: na: community project with no delivery deadline
- **budget_monthly**: na: free self-hosted software; no commercial budget
- **infra_allowed**: ['postgresql database', 'redis cache and channel layer', 'single-node docker compose deployment', 'optional kubernetes manifests']
- **infra_forbidden**: ['kafka', 'service-mesh']

## Technical plan
- **backend**: Django (Python) core under authentik/ with flows, stages, providers and rbac apps
- **database**: PostgreSQL with django-pglock, django-pgtrigger and postgres-cache/extra
- **queue**: django-dramatiq-postgres workers for background tasks on the Postgres broker
- **realtime**: django-channels with postgres channel layer for websocket events
- **proxy**: Go components (cmd/, internal/) serving outposts and proxy protocols
- **crypto**: Rust crypto crate (Cargo.toml) plus Django crypto helpers
- **frontend**: React SPA in web/ plus Flow-UI components
- **config**: blueprints YAML for managed objects and environment-based settings
- `D01` Django + PostgreSQL as the core platform, exploiting postgres-specific extensions
  - because: the upstream codebase is Django-based and relies on pglock/pgtrigger per constraints.infra_allowed
  - rejected: a database-agnostic ORM-only design
  - accepted_loss: tight coupling to PostgreSQL features
  - revisit_when: PostgreSQL support is dropped upstream
- `D02` dramatiq workers with the PostgreSQL broker for background tasks
  - because: keeps infrastructure minimal with no separate broker per constraints.infra_allowed
  - rejected: celery with a dedicated Redis or RabbitMQ broker
  - accepted_loss: throughput ceiling of a database-backed queue
  - revisit_when: task volume outgrows the Postgres broker
- `D03` Policy-gated flow engine where stages evaluate policies at plan time and at execution time
  - because: it is the core product differentiator of the spec; per-app hardcoded login flows cannot express designation, re-evaluation and invalid-response policies
  - rejected: fixed per-protocol login pipelines
  - accepted_loss: flow indirection complicates debugging and reasoning
  - revisit_when: flow debugging cost dominates development
- `D04` Go components for outposts and proxy protocol handling alongside the Python core
  - because: proxy-facing protocols need high-performance, low-latency handling
  - rejected: implementing outposts inside the Django process
  - accepted_loss: a two-language codebase with duplicated models
  - revisit_when: the outpost feature set stabilizes

## Data model
- **Flow**: flowUuid, name, slug, title, layout, designation, background, compatibilityMode, deniedAction, authentication, stages
  - stages -> FlowStageBinding (one-to-many)
  - flowPk -> FlowPlan (one-to-many)
  - flow -> FlowToken (one-to-many)
  - flow -> FlowExecution (one-to-many)
- **FlowStageBinding**: fsbUuid, target, stage, evaluateOnPlan, reEvaluatePolicies, invalidResponseAction, order, policies
  - flow -> Flow (many-to-one)
  - stage -> Stage (many-to-one)
- **FlowPlan**: flowPk, bindings, context, markers
  - flowPk -> Flow (many-to-one)
  - bindings -> FlowStageBinding (one-to-many)
  - plan -> FlowToken (one-to-many)
  - plan -> FlowExecution (one-to-many)
- **FlowToken**: key, identifier, user, flow, plan, expires, revokeOnExecution
  - plan -> FlowPlan (many-to-one)
  - user -> User (many-to-one)
  - flow -> Flow (many-to-one)
- **FlowExecution**: flow, plan, currentBinding, currentStage, sessionKeys
  - flow -> Flow (many-to-one)
  - plan -> FlowPlan (many-to-one)
  - currentBinding -> FlowStageBinding (many-to-one)
  - currentStage -> Stage (many-to-one)
- **Provider**: name, authenticationFlow, authorizationFlow, invalidationFlow, propertyMappings, backchannelApplication, isBackchannel
  - provider -> Application (one-to-many)
  - provider -> OAuth2Provider (one-to-one)
  - provider -> SAMLProvider (one-to-one)
  - authenticationFlow -> Flow (many-to-many)
- **Application**: name, slug, group, provider, metaLaunchUrl, metaHide, openInNewTab
  - provider -> Provider (many-to-one)
  - group -> Group (many-to-one)
- **OAuth2Provider**: clientType, grantTypes, clientId, clientSecret, redirectUris, accessCodeValidity, accessTokenValidity, refreshTokenValidity, refreshTokenThreshold, issuerMode, signingKey, encryptionKey
  - provider -> Provider (one-to-one)
- **SAMLProvider**: acsUrl, spBinding, audience, issuerOverride, slsUrl, verificationKeypair, signingKeypair, encryptionKeypair, assertionValidNotBefore, assertionValidNotOnOrAfter
  - provider -> Provider (one-to-one)
- **RefreshToken**: tokenHash, user, provider, scope, expires, revoked, rotatedAt, family
  - user -> User (many-to-one)
  - provider -> OAuth2Provider (many-to-one)
- **AccessToken**: token, user, provider, scope, expires, revoked, family
  - user -> User (many-to-one)
  - provider -> OAuth2Provider (many-to-one)
- **Role**: uuid, name, managed, users, groups
  - users -> User (many-to-many)
  - groups -> Group (many-to-many)
  - role -> InitialPermissions (one-to-many)
- **User**: username, type, groups, roles, isActive, email, attributes, path
  - groups -> Group (many-to-many)
  - roles -> Role (many-to-many)
  - user -> FlowToken (one-to-many)
  - user -> RefreshToken (one-to-many)
  - user -> AccessToken (one-to-many)
  - user -> PasswordDevice (one-to-one)
  - user -> ObjectPermissionDecision (one-to-many)
- **Group**: groupUuid, name, isSuperuser, users, roles, parents
  - users -> User (many-to-many)
  - roles -> Role (many-to-many)
  - parents -> Group (many-to-many)
  - group -> Application (one-to-many)
- **InitialPermissions**: name, role, permissions
  - role -> Role (many-to-one)
- **PermissionCheck**: checkUuid, name, expression, endpoints
- **ObjectPermissionDecision**: user, permission, object, allowed
  - user -> User (many-to-one)
- **Stage**: stageUuid, name, view, component
  - stage -> FlowStageBinding (one-to-many)
  - stageUuid -> IdentificationStage (one-to-one)
  - stageUuid -> PasswordStage (one-to-one)
  - stageUuid -> EmailStage (one-to-one)
- **IdentificationStage**: userFields, passwordStage, captchaStage, webauthnStage, caseInsensitiveMatching, showMatchedUser, pretendUserExists, enableRememberMe, enrollmentFlow, recoveryFlow, passwordlessFlow, sources
  - stageUuid -> Stage (one-to-one)
  - passwordStage -> PasswordStage (one-to-one)
- **PasswordStage**: backends, failedAttemptsBeforeCancel, failedAttemptsBeforeLockout, lastAttemptWarningMessage, lockoutMessage, allowShowPassword
  - stageUuid -> Stage (one-to-one)
  - backends -> PasswordDevice (one-to-many)
- **PasswordDevice**: user, password, passwordChangeDate, failedAttempts, lockedAt
  - user -> User (many-to-one)
- **EmailStage**: useGlobalSettings, tokenExpiry, activateUserOnSuccess, recoveryMaxAttempts, recoveryCacheTimeout, template
  - stageUuid -> Stage (one-to-one)
- **ConsentChallenge**: token, permissions, additionalPermissions

## Contracts
- Contract `flow-executor-api` [http] flows -> web browsers -> OIDC clients (FLW-R03, FLW-R08, FLW-R10, FLW-R12)
  - idempotency: flow tokens restore plans once and are deleted during execution (FLW-R12); stage answers re-enter the same binding
- Contract `oauth2-oidc-provider` [http] providers -> OIDC clients (PRV-R05, PRV-R06, PRV-R07, PRV-R11, PRV-R13, PRV-R15)
  - idempotency: authorization codes are single-use; refresh rotation consumes the old token in a family-locked transaction (PRV-R13)
- Contract `saml-provider` [http] providers -> SAML service providers (PRV-R04)
  - idempotency: AuthnRequest signatures are verified per request when a verification keypair exists (PRV-R04)
- Contract `stage-execution` [http] stages -> flows (STG-R01, STG-R05, STG-R06, STG-R10, FLW-R09)
  - idempotency: stage views are request-scoped; pending users and tokens carry idempotent stage state (STG-R09, STG-R13)
  - on_failure: invalid stage responses follow invalid_response_action retry/cancel/restart (FLW-R09)
- Contract `email-token-delivery` [http] stages -> SMTP servers (STG-R13, STG-R14, STG-R15)
  - idempotency: email tokens are single-use with expiry; resends create new tokens (STG-R13)
  - on_failure: send failure leaves no token consumed; the user retries within the rate limit (STG-R15)
- Contract `rbac-checks` [http] rbac -> flows -> providers (RBC-R02, RBC-R05, RBC-R06, RBC-R11, RBC-R15)
  - idempotency: permission checks are pure evaluations over roles and object permissions (RBC-R05, RBC-R11)
- Contract `outpost-proxy-protocols` [http] rbac -> outposts (RBC-R05, RBC-R06)
  - idempotency: proxy auth requests are per-request evaluations forwarded to the core API
- Contract `background-tasks` [job] providers -> PostgreSQL (PRV-R12, PRV-R13, PRV-R15)
  - idempotency: dramatiq tasks are at-least-once; handlers are idempotent per upstream task design
  - on_failure: failed tasks retry per dramatiq policy; token rotation is serialized by family locks (PRV-R13)

---
Gate status: OK
