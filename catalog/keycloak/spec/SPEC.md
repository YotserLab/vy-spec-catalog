# Spec (generated; do not edit)

**Identity and access management server where realm administrators configure clients, roles and login policies while users authenticate through OIDC or SAML.**  (size L)

**Users:** realm_admin: Administrator who configures a realm, its clients, roles, authentication policies and sessions; end_user: Person who authenticates through a browser and holds SSO sessions; client_application: OIDC or SAML application requesting authentication, tokens or logout on behalf of a user; service_client: Confidential machine client using OAuth token endpoints without a browser user

**Scope:** realm creation, security defaults, isolation and removal; client registration validation, protocol selection and session timeout overrides; OIDC authorization, authorization-code, refresh-token and logout validation rules; SAML browser login, logout, artifact and signature validation rules; realm and client roles, composite mappings and administrative permission checks; user session and client session expiration, refresh, logout and offline lifecycle

**Out of scope:** user federation, LDAP and Kerberos providers; organizations, SCIM and verifiable credentials; authentication flow execution internals, MFA authenticators and required actions; authorization services, resource servers and fine-grained permissions; admin console user-interface behavior and visual states; deployment, clustering, database migration and operator configuration

## realms (RLM) - Realm identity boundary, creation defaults, security policy and teardown.
- **Realm**: id, name, displayName, enabled, sslRequired, registrationAllowed, loginWithEmailAllowed, rememberMe, bruteForceProtected, bruteForceStrategy, browserFlow, registrationFlow, defaultRole, masterAdminClient, browserSecurityHeaders, smtpConfig
- **BruteForcePolicy**: permanentLockout, maxTemporaryLockouts, maxFailureWaitSeconds, waitIncrementSeconds, minimumQuickLoginWaitSeconds, quickLoginCheckMilliSeconds, maxDeltaTimeSeconds, failureFactor, maxSecondaryAuthFailures
- **AuthenticationFlowBinding**: browserFlowId, registrationFlowId, directGrantFlowId, resetCredentialsFlowId, clientAuthenticationFlowId, firstBrokerLoginFlowId
- States Realm: enabled -> disabled | removed (removed is terminal)
- `RLM-R01` A realm name cannot be blank, and creating or importing a realm whose name already exists is rejected as a duplicate.
- `RLM-R02` A disabled realm rejects protocol login requests with a realm-disabled error before client authentication starts.
- `RLM-R03` New realms default to SSL required for external clients, and a protocol request over non-HTTPS is rejected whenever that requirement applies to the connection.
- `RLM-R04` New realms have brute-force protection disabled, permanent lockout disabled, zero maximum temporary lockouts, MULTIPLE strategy, failure factor 30 and maximum secondary-auth failures 0.
- `RLM-R05` With MULTIPLE brute-force strategy, wait time is waitIncrementSeconds multiplied by integer division of failures by failureFactor, capped at maxFailureWaitSeconds for temporary lockouts.
- `RLM-R06` If consecutive failures are separated by more than maxDeltaTimeSeconds, previous failures are cleared unless permanent lockout with zero temporary lockouts is configured.
- `RLM-R07` A permanent lockout disables the user account and records the permanent-lockout disabled reason when temporary lockouts exceed the configured maximum, or when failures reach failureFactor while that maximum is zero.
- `RLM-R08` Removing a realm also removes its master admin client and invokes cleanup of user sessions and authentication sessions for that realm.
- `RLM-R09` Realm import creates the default role and any missing built-in administration, account, broker, admin-console, offline-access and client-scope infrastructure before importing realm content.
- `RLM-R10` The authentication-session lifespan is the maximum of accessCodeLifespanLogin, accessCodeLifespanUserAction and accessCodeLifespan.

**Stories:**
- `RLM-UC01` [P1] Realm administrator creates an isolated realm with secure defaults (RLM-R01, RLM-R03, RLM-R04, RLM-R09)
  - Given a unique nonblank realm name, when the administrator imports the realm, then it is created with external SSL required and brute-force protection disabled
  - Given an existing realm name, when the administrator imports another realm with that name, then the import is rejected as duplicate
- `RLM-UC02` [P1] Realm administrator disables a compromised realm (RLM-R02)
  - Given a disabled realm, when a browser starts a login request, then the request fails with realm disabled before client authentication
- `RLM-UC03` [P2] Repeated login failures trigger temporary and then permanent lockout (RLM-R05, RLM-R06, RLM-R07)
  - Given failures beyond the failure factor, when another failure occurs inside maxDeltaTimeSeconds, then a temporary not-before time is set
  - Given permanent lockout and temporary lockouts above the maximum, when another failure is recorded, then the user account is disabled
- `RLM-UC04` [P2] Realm administrator removes an obsolete realm (RLM-R08)
  - Given a realm with active sessions, when the administrator removes the realm, then its master client and session state are cleaned up

## clients (CLN) - Client registration model, protocol validation, URL constraints and client-specific session policy.
- **Client**: id, clientId, name, description, enabled, protocol, publicClient, bearerOnly, secret, redirectUris, webOrigins, rootUrl, baseUrl, adminUrl, managementUrl, standardFlowEnabled, implicitFlowEnabled, directAccessGrantsEnabled, serviceAccountsEnabled, consentRequired, frontchannelLogout, fullScopeAllowed
- **ClientAuthenticationConfig**: clientAuthenticatorType, registrationToken, authenticationFlowBindingOverrides, attributes
- **ClientSessionPolicy**: clientSessionIdleTimeout, clientSessionMaxLifespan, clientOfflineSessionIdleTimeout, clientOfflineSessionMaxLifespan
- States Client: enabled -> disabled | removed (disabled can return to enabled; removed is terminal)
- `CLN-R01` A clientId cannot be blank and is unique within its realm; the same clientId may exist in different realms.
- `CLN-R02` A disabled client cannot initiate protocol login or token flows until it is enabled again.
- `CLN-R03` Client URLs using the data or javascript scheme are rejected, and root, redirect or post-logout redirect URLs containing a fragment are rejected.
- `CLN-R04` A null client protocol is accepted by model validation, but a non-null protocol must resolve to an installed login protocol factory that allows use as a client protocol.
- `CLN-R05` Relative client redirect URIs are resolved against the client root URL before validation and matching.
- `CLN-R06` A backchannel logout URL may contain balanced curly-brace path parameters; unbalanced braces make the URL invalid.
- `CLN-R07` A positive client session idle timeout or max lifespan cannot exceed the realm limit; when remember-me is enabled the limit is the larger of normal and remember-me values.
- `CLN-R08` An OIDC client cannot enable both a remote JWKS URL and an inline JWKS string at the same time.
- `CLN-R09` For an OIDC client with pairwise subject type or a sector identifier URI, the sector identifier is validated together with the root URL and registered redirect URIs.
- `CLN-R10` Every default ACR value of an OIDC client must be present in its ACR-to-LoA mapping or match a numeric level configured in the realm browser flow.
- `CLN-R11` A SAML client minimum ACR value must be a URI present in the client ACR-to-LoA mapping.

**Stories:**
- `CLN-UC01` [P1] Realm administrator registers an OIDC client with safe redirect URIs (CLN-R01, CLN-R03, CLN-R05)
  - Given a unique clientId and an https redirect URI without fragment, when the client is saved, then validation succeeds
  - Given a redirect URI containing a fragment, when the client is saved, then validation rejects the redirect URI
- `CLN-UC02` [P1] Realm administrator disables a client without deleting it (CLN-R02)
  - Given a disabled client, when a browser login uses its clientId, then the login is rejected as client disabled
- `CLN-UC03` [P2] Realm administrator tightens session duration for one high-risk client (CLN-R07)
  - Given a client idle timeout larger than the realm maximum, when the client is saved, then validation rejects the timeout
  - Given a client idle timeout within the realm maximum, when the client is saved, then the override is accepted
- `CLN-UC04` [P2] Administrator configures pairwise subject identifiers (CLN-R09)
  - Given pairwise subject type and no valid sector identifier coverage, when the client is validated, then the pairwise configuration is rejected
- `CLN-UC05` [P3] Administrator configures step-up authentication names for a SAML client (CLN-R10, CLN-R11)
  - Given a minimum ACR value absent from the ACR-to-LoA map, when the SAML client is validated, then validation fails

## protocols (PRT) - OIDC and SAML browser authentication, authorization-code exchange, refresh-token validation and protocol logout.
- **AuthorizationRequest**: clientId, redirectUri, responseType, responseMode, scope, state, nonce, codeChallenge, codeChallengeMethod, requestUri, prompt
- **AuthorizationCode**: code, clientSessionId, redirectUri, scope, nonce, codeChallenge, codeChallengeMethod, expiration, used
- **TokenResponse**: accessToken, refreshToken, idToken, tokenType, expiresIn, scope, sessionState
- **SAMLRequest**: samlRequest, samlResponse, artifact, relayState, issuer, destination, assertionConsumerServiceURL, protocolBinding, nameIdPolicy, forceAuthn, isPassive
- States AuthorizationRequest: received -> validated -> authentication_started -> completed | rejected
- States AuthorizationCode: issued -> exchanged | expired | invalid_reused
- States SAMLRequest: received -> signature_validated -> authentication_started -> response_sent | rejected
- `PRT-R01` An OIDC authorization request requires client_id and the referenced client must exist, be enabled, not be bearer-only and use the openid-connect protocol.
- `PRT-R02` For an OIDC request, redirect_uri is required and must match a configured valid redirect URI; a missing, malformed or nonmatching value is rejected before authentication.
- `PRT-R03` A redirect URI containing a forbidden OIDC response parameter such as code, state, access_token, id_token, error or session_state in its query or fragment is rejected unless the compatibility override is enabled.
- `PRT-R04` response_type is required and must parse; implicit or hybrid response types cannot use query response mode, and nonce is mandatory when id_token is requested for an OIDC flow.
- `PRT-R05` A response type containing code or none is rejected when the client standard flow is disabled, and an implicit or hybrid response type is rejected when the client implicit flow is disabled.
- `PRT-R06` PKCE validation applies to authorization-code and hybrid flows but is skipped for a pure implicit flow.
- `PRT-R07` When pushed authorization requests are required for the client, the authorization endpoint accepts only a request_uri of PAR type.
- `PRT-R08` An authorization code can be exchanged only once; presenting an illegal or already-used code detaches the affected client session when the requesting client owns that session.
- `PRT-R09` Code exchange rejects expired codes, missing user sessions, disabled users, inactive sessions, redirect_uri values differing from the original authorization request, or a client_id different from the session client.
- `PRT-R10` A refresh token must have type refresh or offline, the current realm issuer, valid not-before constraints and an issued-for client equal to the authenticated client.
- `PRT-R11` When a scope parameter is supplied during refresh, every original scope not present in the parameter is removed; no scope outside the original grant can be added.
- `PRT-R12` When refresh-token rotation reuse checking is enabled, a refresh token whose use count is greater than the realm maximum reuse count is rejected, and an older token already superseded is rejected as stale.
- `PRT-R13` A SAML endpoint request must contain a SAMLRequest, SAMLResponse or artifact; HTTPS and realm-enabled checks apply, and its issuer must resolve to an enabled non-bearer SAML client with standard flow enabled.
- `PRT-R15` When client signature validation is required, unsigned or invalidly signed SAML requests and logout responses are rejected; signed requests without the required Destination are also rejected.
- `PRT-R16` A SAML assertion consumer URL supplied in the request must pass client redirect validation; when absent, the artifact, POST or redirect consumer URL attribute is used according to binding, falling back to the client management URL.

**Stories:**
- `PRT-UC01` [P1] End user starts OIDC single sign-on through a registered client application (PRT-R01, PRT-R02, PRT-R04, PRT-R05)
  - Given an enabled openid-connect client and a registered redirect URI, when authorization starts with response_type code, then an authentication session is created
  - Given the same client with standard flow disabled, when response_type code is used, then the request is rejected as unauthorized_client
- `PRT-UC02` [P1] Client application exchanges an authorization code for tokens (PRT-R08, PRT-R09)
  - Given a valid unexpired code and matching redirect URI, when the client exchanges it, then access and refresh tokens are returned
  - Given the same code is presented again by the owning client, when exchange is retried, then it is rejected and the client session is detached
- `PRT-UC03` [P1] Client application refreshes an access token with a narrowed scope (PRT-R10, PRT-R11, PRT-R12)
  - Given a valid refresh token and a subset of the original scope, when the client refreshes, then a new access token contains only the narrowed scope
  - Given a refresh token issued for another client, when refresh is attempted, then it is rejected as invalid grant
- `PRT-UC04` [P1] End user starts SAML single sign-on from a service provider (PRT-R13, PRT-R15, PRT-R16)
  - Given a signed SAML AuthnRequest from an enabled SAML client, when issuer, destination and signature validate, then browser authentication starts
  - Given an AuthnRequest whose assertion consumer URL is not registered, when it is processed, then the request is rejected
- `PRT-UC05` [P2] Client uses pushed authorization request when policy requires it (PRT-R07)
  - Given PAR is required and no PAR request_uri is supplied, when authorization starts, then the request is rejected as invalid_request
- `PRT-UC06` [P2] Public client uses PKCE during authorization-code flow (PRT-R06)
  - Given a code challenge in the authorization request, when the token exchange lacks the required verifier, then the exchange is rejected

## roles (ROL) - Realm and client roles, composite expansion, attributes and administrative permission checks.
- **Role**: id, name, description, clientRole, containerId, realmId, clientId, attributes
- **CompositeRole**: parentRoleId, childRoleId
- **RoleAttribute**: name, value
- **RoleMapping**: userId, roleId, clientId, inheritedFromComposites
- `ROL-R01` A role name cannot be null, empty or blank.
- `ROL-R02` Role names are unique within their container: a realm role name is unique in the realm and a client role name is unique within that client.
- `ROL-R03` Role attribute names and values cannot be null and each cannot exceed 255 characters.
- `ROL-R04` Adding or removing a composite role requires manage permission on the parent role and map-composite permission on every child role being changed.
- `ROL-R05` The realm default role cannot be removed while it is configured as the realm default.
- `ROL-R06` Effective role mapping recursively expands composite roles, so a user receives permissions granted by nested child roles.
- `ROL-R07` A role is either realm-level or client-level; client roles carry the owning client identity in addition to the realm identity.
- `ROL-R08` Adding a composite child whose role id does not exist fails with a not-found error and does not change the parent role.

**Stories:**
- `ROL-UC01` [P1] Realm administrator creates a realm role and maps it to users (ROL-R01, ROL-R02, ROL-R06)
  - Given a unique nonblank role name, when the administrator creates the realm role, then it can be mapped to a user
  - Given a duplicate role name in the same realm, when creation is attempted, then it is rejected as duplicate
- `ROL-UC02` [P1] Realm administrator composes a broad role from granular child roles (ROL-R04, ROL-R06, ROL-R08)
  - Given manage permission on the parent and map-composite permission on the child, when the composite is added, then effective mappings include the child
  - Given a nonexistent child role id, when the composite is added, then a not-found error is returned
- `ROL-UC03` [P2] Realm administrator removes an obsolete role (ROL-R05)
  - Given the role is the realm default role, when deletion is attempted, then deletion is forbidden
  - Given a non-default role, when an administrator with manage permission deletes it, then the role is removed
- `ROL-UC04` [P3] Realm administrator stores small metadata attributes on a role (ROL-R03)
  - Given an attribute value longer than 255 characters, when the role is saved, then validation rejects the attribute

## sessions (SES) - User-session expiration, per-client sessions, refresh monotonicity, offline sessions and coordinated logout.
- **UserSession**: id, realmId, userId, loginUsername, ipAddress, authMethod, rememberMe, started, lastSessionRefresh, offline, state, notes, brokerSessionId, brokerUserId
- **AuthenticatedClientSession**: id, userSessionId, clientId, protocol, action, started, lastSessionRefresh, notes, refreshTokenIds, refreshTokenUseCounts
- **RefreshTiming**: created, lastRefreshed, idleExpiresAt, maxLifespanExpiresAt, offline
- States UserSession: LOGGED_IN -> LOGGING_OUT -> LOGGED_OUT_UNCONFIRMED -> LOGGED_OUT | removed
- States AuthenticatedClientSession: active -> LOGGING_OUT -> LOGGED_OUT | detached
- `SES-R01` A user session has one of the states LOGGED_IN, LOGGING_OUT, LOGGED_OUT or LOGGED_OUT_UNCONFIRMED.
- `SES-R02` Updating lastSessionRefresh with a timestamp smaller than or equal to the current value is ignored.
- `SES-R03` Authenticated client sessions are keyed by the client UUID inside the user session, and direct mutation of that exposed map is unsupported.
- `SES-R04` When realm values are not positive, online sessions default to 1800 seconds idle timeout and 36000 seconds maximum lifespan.
- `SES-R05` When realm values are not positive, offline sessions default to 2592000 seconds idle timeout and 5184000 seconds maximum lifespan.
- `SES-R06` For remember-me sessions, client-session idle timeout and maximum lifespan use the larger of the normal and remember-me realm values before client overrides are considered.
- `SES-R07` A positive per-client idle or lifespan attribute overrides the realm client default for that client session, and a client session cannot outlive its containing user session.
- `SES-R08` Browser logout first marks the user session LOGGING_OUT, expires identity and remember-me cookies at completion, then marks it LOGGED_OUT_UNCONFIRMED if at least one client session remains LOGGING_OUT or LOGGED_OUT otherwise.
- `SES-R09` The user session is physically removed at the end of browser logout only when no client session remains in LOGGING_OUT action.
- `SES-R10` Backchannel logout iterates authenticated client sessions of the user session, while frontchannel clients are redirected through logout one at a time.
- `SES-R11` A transient user session is valid only for a single request and is not persisted; client-credentials-style protocol use can create such a session only for protocol mapping.
- `SES-R12` When a browser presents an identity-cookie session whose user is disabled, a fresh authentication session is created and the existing user session is backchannel-logged out.

**Stories:**
- `SES-UC01` [P1] End user keeps an online SSO session active by refreshing before idle expiration (SES-R02, SES-R04, SES-R07)
  - Given default realm timeouts, when a session is idle for more than 1800 seconds, then it is expired by idle timeout
  - Given a refresh timestamp older than the stored timestamp, when a refresh update is attempted, then the stored timestamp is unchanged
- `SES-UC02` [P1] End user logs out from all client applications (SES-R08, SES-R09, SES-R10)
  - Given a user session with several client sessions, when browser logout starts, then the user session becomes LOGGING_OUT
  - Given no unconfirmed client sessions remain, when logout completes, then the user session becomes LOGGED_OUT and is removed
  - Given one client session remains LOGGING_OUT, when logout completes, then the user session becomes LOGGED_OUT_UNCONFIRMED and is retained
- `SES-UC03` [P1] Client session receives a shorter lifespan than the realm default (SES-R06, SES-R07)
  - Given a positive per-client max lifespan lower than the realm default, when expiration is calculated, then the per-client value wins
  - Given a user session expiring earlier than the client limit, when expiration is calculated, then the client session expires with the user session
- `SES-UC04` [P2] Offline token holder uses a long-lived offline session (SES-R05)
  - Given default offline settings, when an offline session is created, then it uses a 2592000 second idle timeout and 5184000 second maximum lifespan
- `SES-UC05` [P2] Disabled user returns with an old SSO cookie (SES-R12)
  - Given an identity cookie for a disabled user, when authorization starts, then a fresh authentication session is created and the old session is logged out
- `SES-UC06` [P3] Service client obtains a token without persisting a user session (SES-R11)
  - Given a transient protocol session, when the request ends, then no persistent user session remains in storage

## Non-functional
- `NF01` Every client, role, user session and authentication decision is scoped to exactly one realm; cross-realm lookup by clientId or role name is not valid.
- `NF02` Protocol endpoints reject non-HTTPS requests whenever the realm SSL requirement applies to the client connection.
- `NF03` Session expiration is deterministic and calculated in seconds from creation or last-refresh timestamps, with realm defaults used when configured values are zero or negative.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 72f8ad9 on main; coverage is partial and focused on core IAM behavior.
- `A02` Built-in authentication executors and MFA internals are treated as black boxes because only endpoint, session and policy behavior was extracted.

## Constraints
- **team**: na: open-source project maintained by the Keycloak community (Red Hat); no single delivery team
- **deadline**: na: rolling upstream releases; no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source distribution; no hosted-service budget
- **infra_allowed**: ['single-node container or traditional archive installation', 'any supported RDBMS via JPA datasource configuration (PostgreSQL, MySQL/MariaDB, Oracle, DB2, SQL Server)', 'embedded Infinispan cache for single-node deployments', 'clustered Infinispan for high-availability deployments', 'reverse proxy with TLS termination in front of the server']
- **infra_forbidden**: ['external cache as a hard requirement (embedded Infinispan works standalone)', 'Kubernetes as a runtime requirement (operator and charts are optional packaging)', 'schema-less document store as primary persistence']

## Technical plan
- **backend**: Java + Quarkus 3 server (keycloak-server) as a Maven multi-module build
- **persistence**: JPA/Hibernate relational store (model/jpa) supporting PostgreSQL, MySQL/MariaDB, Oracle, DB2 and SQL Server
- **cache**: Infinispan embedded for single-node or clustered for HA
- **protocols**: OIDC and SAML protocol engines with PKCE, PAR, token exchange and backchannel logout
- **frontend**: theme engine (JS/FreeMarker) serving admin console, account console and login pages
- **distribution**: container images and traditional archives
- `D01` Scope every client, role, user session and authentication decision to exactly one realm
  - because: the realm is the isolation and policy boundary for the whole server (NF01)
  - rejected: a flat global namespace for clients and roles
  - accepted_loss: cross-realm sharing requires explicit federation or brokering
  - revisit_when: multi-tenancy demands shared global roles or clients
- `D02` Build the server on Quarkus with fast-jar and native-image friendly modules
  - because: self-hosters get small container images and fast startup (constraints.infra_allowed)
  - rejected: a servlet-container-only distribution
  - accepted_loss: JVM ecosystem constraints on some extensions under native image
  - revisit_when: native-image coverage blocks a required extension
- `D03` Keep persistence on JPA with pluggable RDBMS and Infinispan as the cache layer
  - because: operators choose their database and run single-node or clustered without code changes (constraints.infra_allowed)
  - rejected: a single hard-coded datastore and cache
  - accepted_loss: cache-coherence complexity in clustered mode
  - revisit_when: a deployment mode exposes cache inconsistency bugs
- `D04` Implement OIDC and SAML as separate first-class protocol engines over shared session and role infrastructure
  - because: each protocol validates requests differently while reusing realms, clients, roles and sessions (PRT-R01 through PRT-R16)
  - rejected: one generic token protocol for all bindings
  - accepted_loss: duplicated validation logic across protocol engines
  - revisit_when: a third protocol converges the engines

## Data model
- **Client**: id: uuid, clientId: string, name: string, description: string, enabled: boolean, protocol: string, publicClient: boolean, bearerOnly: boolean, secret: string, redirectUris: list, webOrigins: list, rootUrl: string, baseUrl: string, adminUrl: string, managementUrl: string, standardFlowEnabled: boolean, implicitFlowEnabled: boolean, directAccessGrantsEnabled: boolean, serviceAccountsEnabled: boolean, consentRequired: boolean, frontchannelLogout: boolean, fullScopeAllowed: boolean
  - Client -> ClientAuthenticationConfig (one-to-one)
  - Client -> ClientSessionPolicy (one-to-one)
  - realm -> Realm (many-to-one)
  - clientId -> AuthorizationRequest (one-to-many)
  - clientId -> Role (one-to-many)
  - clientId -> AuthenticatedClientSession (one-to-many)
- **ClientAuthenticationConfig**: clientAuthenticatorType: string, registrationToken: string, authenticationFlowBindingOverrides: json, attributes: json
  - ClientAuthenticationConfig -> Client (one-to-one)
- **ClientSessionPolicy**: clientSessionIdleTimeout: int, clientSessionMaxLifespan: int, clientOfflineSessionIdleTimeout: int, clientOfflineSessionMaxLifespan: int
  - ClientSessionPolicy -> Client (one-to-one)
- **AuthorizationRequest**: clientId: string, redirectUri: string, responseType: string, responseMode: string, scope: string, state: string, nonce: string, codeChallenge: string, codeChallengeMethod: string, requestUri: string, prompt: string
  - clientId -> Client (many-to-one)
- **AuthorizationCode**: code: string, clientSessionId: string, redirectUri: string, scope: string, nonce: string, codeChallenge: string, codeChallengeMethod: string, expiration: int, used: boolean
  - clientSessionId -> AuthenticatedClientSession (many-to-one)
- **TokenResponse**: accessToken: string, refreshToken: string, idToken: string, tokenType: string, expiresIn: int, scope: string, sessionState: string
  - TokenResponse -> AuthenticatedClientSession (many-to-one)
- **SAMLRequest**: samlRequest: string, samlResponse: string, artifact: string, relayState: string, issuer: string, destination: string, assertionConsumerServiceURL: string, protocolBinding: string, nameIdPolicy: string, forceAuthn: boolean, isPassive: boolean
- **Realm**: id: string, name: string, displayName: string, enabled: boolean, sslRequired: string, registrationAllowed: boolean, loginWithEmailAllowed: boolean, rememberMe: boolean, bruteForceProtected: boolean, bruteForceStrategy: string, browserFlow: string, registrationFlow: string, defaultRole: string, masterAdminClient: string, browserSecurityHeaders: json, smtpConfig: json
  - masterAdminClient -> Client (one-to-one)
  - Realm -> BruteForcePolicy (one-to-one)
  - Realm -> AuthenticationFlowBinding (one-to-one)
  - realmId -> Role (one-to-many)
  - realmId -> UserSession (one-to-many)
- **BruteForcePolicy**: permanentLockout: boolean, maxTemporaryLockouts: int, maxFailureWaitSeconds: int, waitIncrementSeconds: int, minimumQuickLoginWaitSeconds: int, quickLoginCheckMilliSeconds: int, maxDeltaTimeSeconds: int, failureFactor: int, maxSecondaryAuthFailures: int
  - BruteForcePolicy -> Realm (one-to-one)
- **AuthenticationFlowBinding**: browserFlowId: string, registrationFlowId: string, directGrantFlowId: string, resetCredentialsFlowId: string, clientAuthenticationFlowId: string, firstBrokerLoginFlowId: string
  - AuthenticationFlowBinding -> Realm (one-to-one)
- **Role**: id: uuid, name: string, description: string, clientRole: boolean, containerId: uuid, realmId: string, clientId: string, attributes: json
  - realmId -> Realm (many-to-one)
  - clientId -> Client (many-to-one)
  - parentRoleId -> CompositeRole (one-to-many)
  - childRoleId -> CompositeRole (one-to-many)
  - roleId -> RoleMapping (one-to-many)
- **CompositeRole**: parentRoleId: uuid, childRoleId: uuid
  - parentRoleId -> Role (many-to-one)
  - childRoleId -> Role (many-to-one)
- **RoleAttribute**: name: string, value: string
- **RoleMapping**: userId: string, roleId: uuid, clientId: string, inheritedFromComposites: boolean
  - roleId -> Role (many-to-one)
  - clientId -> Client (many-to-one)
- **UserSession**: id: uuid, realmId: string, userId: string, loginUsername: string, ipAddress: string, authMethod: string, rememberMe: boolean, started: timestamp, lastSessionRefresh: timestamp, offline: boolean, state: string, notes: string, brokerSessionId: string, brokerUserId: string
  - realmId -> Realm (many-to-one)
  - UserSession -> AuthenticatedClientSession (one-to-many)
- **AuthenticatedClientSession**: id: uuid, userSessionId: uuid, clientId: uuid, protocol: string, action: string, started: timestamp, lastSessionRefresh: timestamp, notes: string, refreshTokenIds: list, refreshTokenUseCounts: map
  - userSessionId -> UserSession (many-to-one)
  - clientId -> Client (many-to-one)
  - AuthenticatedClientSession -> RefreshTiming (one-to-one)
  - clientSessionId -> AuthorizationCode (one-to-many)
- **RefreshTiming**: created: timestamp, lastRefreshed: timestamp, idleExpiresAt: timestamp, maxLifespanExpiresAt: timestamp, offline: boolean

## Contracts
- Contract `oidc-authorization-endpoint` [http] protocols -> OIDC client application (PRT-R01, PRT-R02, PRT-R03, PRT-R04, PRT-R05, PRT-R06, PRT-R07)
  - idempotency: authorization codes are exchanged only once; illegal or used codes detach the client session (PRT-R08, PRT-R09)
- Contract `oidc-token-endpoints` [http] protocols -> OIDC client application -> Service client (PRT-R08, PRT-R09, PRT-R10, PRT-R11, PRT-R12)
  - idempotency: refresh tokens rotate with reuse counting; scopes can only shrink on refresh (PRT-R10, PRT-R11, PRT-R12)
- Contract `saml-endpoints` [http] protocols -> SAML client application (PRT-R13, PRT-R15, PRT-R16)
  - idempotency: SAML requests must carry a request, response or artifact and pass signature validation when required (PRT-R13, PRT-R15, PRT-R16)
- Contract `logout-endpoints` [http] sessions -> OIDC client application -> End user browser (SES-R08, SES-R09, SES-R10, CLN-R06)
  - idempotency: browser logout walks LOGGING_OUT to LOGGED_OUT_UNCONFIRMED before physical removal (SES-R08, SES-R09)
- Contract `realm-admin-api` [http] realms -> Realm administrator (RLM-R01, RLM-R02, RLM-R08, RLM-R09, CLN-R01)
  - idempotency: realm names are unique; removing a realm removes its master admin client and session state (RLM-R01, RLM-R08)
- Contract `jwks-and-discovery` [http] protocols -> OIDC client application -> Service client (CLN-R08, PRT-R10)
  - idempotency: an OIDC client cannot enable both remote JWKS URL and inline JWKS (CLN-R08)

---
Gate status: OK
