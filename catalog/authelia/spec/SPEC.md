# Spec (generated; do not edit)

**Self-hosted authentication and authorization server with portal login (password, TOTP, WebAuthn, Duo), sessions, ACL access control and an OIDC provider.**  (size M)

**Users:** end_user: Person who authenticates through the portal or OIDC clients and accesses protected apps; admin: Operator who configures users, groups, ACL rules, OIDC clients, session and regulation settings; upstream_proxy: Reverse proxy calling authz endpoints (ForwardAuth, Authentik-style auth-request, Envoy ext-authz, legacy); oidc_client: Relying party application using the OIDC provider endpoints; identity_provider: External IdP (GitHub, Discord, OpenID Connect, Plex) used for first-factor federation; notifier_recipient: User receiving security emails (password reset, recovery codes, verification)

**Scope:** first-factor sign-in via password, passkey, external identity; second-factor via TOTP, WebAuthn, Duo Push, recovery codes; session model, cookie strategies (session/CSRF/authz/user-agent binding), expiry, inactivity and regeneration; access control rule evaluation (domains, resources, query, methods, networks, subjects) and authz endpoint implementations; OIDC provider surface: clients, consent modes, authorization code/refresh/device/client-credentials grants, PAR, token, userinfo, introspection, revocation, JWKS; brute-force regulation with per-IP and per-user bans; user providers (file, LDAP), password policies and hashes, user/group management, password reset, notifications

**Out of scope:** the web frontend SPA implementation details beyond the API contract; per-integration minutiae of LDAP servers, SMTP relays and Duo beyond the shared contract; metrics exposition format and OpenTelemetry internals; OIDC conformance suite specifics beyond protocol behavior

## authentication (AUT) - Sign-in flows - first factor (password, passkey, external identity), second factor (TOTP, WebAuthn, Duo, recovery code), authentication levels and session elevation.
- **UserSession**: username, authentication_method_refs, first_factor_authn_timestamp, second_factor_authn_timestamp, second_factor_possession_authn_timestamp, keep_me_logged_in, last_activity
- **FactorCredential**: factor_type, secret_or_credential, configured_at
- States UserSession: anonymous -> one_factor -> two_factor -> elevated | anonymous
- `AUT-R01` First-factor authentication accepts password, passkey (WebAuthn) or an external identity provider; success sets the first-factor timestamp and authentication method references on the session.
- `AUT-R02` Passwords are verified against provider-specific hashes supporting argon2, sha2crypt, pbkdf2, scrypt and bcrypt.
- `AUT-R03` A session reaches two-factor level only when possession and knowledge factors are both present; passkey with user verification or federated identity plus possession can also reach it.
- `AUT-R04` Second-factor methods are TOTP, WebAuthn security key, Duo Push and one-time recovery codes, chosen by configuration and enrollment.
- `AUT-R05` TOTP validation honors the user's configured period, digits, algorithm and skew within the allowed sets.
- `AUT-R06` WebAuthn assertions require user presence; user verification and AAGUID allow-lists depend on configuration.
- `AUT-R07` Duo Push runs a preauth that returns allowed factors, then polls the push result until success, failure or timeout.
- `AUT-R08` A recovery code authenticates the second factor exactly once; successful use consumes the code.
- `AUT-R09` Reaching a higher authentication level regenerates the session identifier to mitigate fixation.
- `AUT-R10` A session held pending a required password change permits only the password change flow until completed.
- `AUT-R11` Banned users or IPs are refused before credential verification by the regulator.
- `AUT-R12` Successful sign-in at any factor records the attempt for regulation; failures increment ban counters.
- `AUT-R13` External identity sign-in asserts only the federated-identity method reference; linking requires the user to already be authenticated.
- `AUT-R14` Session elevation re-asks a factor and grants elevated access for a limited time on sensitive operations.
- `AUT-R15` Sign-out destroys the persisted session server-side and expires the session, CSRF and authz cookies.

**Stories:**
- `AUT-UC01` [P1] User signs in with password then TOTP (AUT-R01, AUT-R02, AUT-R04, AUT-R05, AUT-R09)
  - Given valid credentials, when the password is submitted, then the session becomes one-factor and the second-factor step is offered
  - Given a valid TOTP code, when submitted, then the session reaches two-factor and the session id is regenerated
  - Given a wrong TOTP code, when submitted, then the attempt fails and the failure is recorded
- `AUT-UC02` [P1] Second factor via WebAuthn, Duo or recovery code (AUT-R04, AUT-R06, AUT-R07, AUT-R08)
  - Given an enrolled security key, when the assertion verifies, then the session reaches two-factor
  - Given a pending Duo push, when the user approves on the device, then polling completes the second factor
  - Given a valid recovery code, when submitted, then it is consumed and cannot be reused
- `AUT-UC03` [P2] Sign-in via passkey or external identity (AUT-R01, AUT-R03, AUT-R13)
  - Given an enrolled passkey with user verification, when the ceremony completes, then the session may reach two-factor directly
  - Given an unlinked external identity, when sign-in is attempted, then the user is asked to link it while authenticated
- `AUT-UC04` [P2] User elevates an existing session for sensitive operations (AUT-R14, AUT-R09)
  - Given an authenticated session, when elevation is requested, then a factor is re-asked and elevated access is granted temporarily

## sessions (SES) - User sessions - encrypted session records, cookie strategies (session, CSRF, authz, user-agent binding), expiry/inactivity, regeneration and multi-domain support.
- **UserSession**: username, authentication_method_refs, first_factor_authn_timestamp, second_factor_authn_timestamp, second_factor_possession_authn_timestamp, keep_me_logged_in, last_activity, webauthn_state, totp_state, password_reset_state, elevations
- **SessionRecord**: session_id, domain, username, data, expires_at, last_activity
- States UserSession: anonymous -> one_factor -> two_factor -> elevated | anonymous
- `SES-R01` The session cookie carries only an opaque session identifier; the session payload is stored server-side encrypted and authenticated, scoped to the configured cookie domain.
- `SES-R02` A CSRF cookie carries a token derived from a per-session secret and is verified on state-changing requests; the authz cookie is domain-scoped and honored only on authorization endpoints.
- `SES-R03` Sessions expire after the configured absolute duration; inactivity timeout applies only to non-anonymous sessions without keep-me-logged-in.
- `SES-R04` Activity touches are rate-limited by a configured interval so requests do not rewrite the session on every hit.
- `SES-R05` Keep-me-logged-in sessions disable the inactivity timeout unless explicitly configured otherwise.
- `SES-R06` Saving an anonymous session that holds no state is discarded rather than persisted; sessions with pending flows (WebAuthn ceremony, password reset) are persisted anonymously.
- `SES-R07` Authentication-level changes regenerate the session identifier, moving the persisted record and preserving data.
- `SES-R08` Destroying a session removes the persisted record and expires the session, CSRF and authz cookies.
- `SES-R09` User-agent binding optionally ties the session to a digest of the user agent and is verified when enabled.
- `SES-R10` Multiple session cookie domains each get an independent strategy; authz endpoints resolve through the authz cookie while other endpoints use the session cookie.
- `SES-R11` A session save that races a destroy/regenerate is dropped and reported as superseded rather than overwriting newer state.
- `SES-R12` Remote-IP anchoring can bind sessions to the client IP when configured.

**Stories:**
- `SES-UC01` [P1] Authenticated browser keeps a session across requests (SES-R01, SES-R02, SES-R03, SES-R04)
  - Given a logged-in session, when requests arrive, then the identifier resolves the encrypted record and activity is touched at the configured interval
  - Given the inactivity timeout elapsed, when the next request arrives, then the session is treated as anonymous
- `SES-UC02` [P1] Session lifecycle on login level change and logout (SES-R07, SES-R08, SES-R11)
  - Given a one-factor session, when the user completes the second factor, then the session id is regenerated preserving data
  - Given an active session, when the user signs out, then the record is destroyed and all session cookies expired
- `SES-UC03` [P2] Authorization endpoint uses the domain-scoped authz cookie (SES-R02, SES-R10, SES-R12)
  - Given an authz request on a protected domain, when the authz cookie resolves, then authorization is evaluated without touching the portal session cookie
  - Given remote-IP binding enabled, when the IP changes, then the session is rejected

## authorization (ACL) - Access control - ordered ACL rules matched on domain/resource/query/method/network/subject with none/one_factor/two_factor policies, evaluated by authz endpoint implementations.
- **AccessControlRule**: position, domains, domains_regex, resources, query, methods, networks, subjects, policy
- **AuthorizationObject**: scheme, host, path, method, query
- `ACL-R01` Rules are evaluated in configuration order and the first matching rule decides the required policy; when none match the default policy applies.
- `ACL-R02` A rule matches on domains (exact or regex), resources, query parameters, HTTP methods, client networks and subjects simultaneously.
- `ACL-R03` Policies are none (allow without authentication), one_factor and two_factor.
- `ACL-R04` Subject matchers cover user, group and network identity; rules without subjects match any authenticated user at the required level.
- `ACL-R05` Authz endpoints support implementations for auth-request, ForwardAuth, Envoy ext-authz and legacy header-based checks.
- `ACL-R06` ForwardAuth-style endpoints build the authorization object from X-Forwarded-Method/Proto/Host/URI headers and require them to be present and trusted.
- `ACL-R07` An allowed request returns success with identity headers for the upstream; a denied or unauthenticated request returns 401/302 toward the login portal.
- `ACL-R08` A user authenticated below the required level is redirected into the missing factor flow rather than granted access.
- `ACL-R09` The /api/authz endpoint returns JSON authorization details for XHR-driven checks.
- `ACL-R10` Post-login redirection targets are validated as safe to prevent open redirects.
- `ACL-R11` Identity claims (username, groups, display name, email) are exposed to upstreams via response headers configured per endpoint.

**Stories:**
- `ACL-UC01` [P1] Proxy asks Authelia whether a request may proceed (ACL-R01, ACL-R02, ACL-R05, ACL-R06, ACL-R07)
  - Given a request to a two_factor domain, when the user has only one factor, then the response directs to the second-factor flow
  - Given a request matching a none-policy rule, when evaluated, then it is allowed without authentication
- `ACL-UC02` [P1] First-match-wins rule ordering with default fallback (ACL-R01, ACL-R03, ACL-R04)
  - Given an earlier broad rule and a later specific rule, when both could match, then the earlier rule's policy applies
  - Given no matching rule, when evaluated, then the configured default policy applies
- `ACL-UC03` [P2] Safe post-login redirect (ACL-R10)
  - Given a redirect parameter pointing outside allowed domains, when checked, then it is rejected as unsafe

## oidc (OID) - OIDC provider - registered clients with consent policies, authorization code/refresh/device/client-credentials grants, PAR, token lifecycle with refresh rotation, userinfo, introspection, revocation and JWKS.
- **RegisteredClient**: client_id, redirect_uris, grant_types, response_types, scopes, token_endpoint_auth_method, consent_policy, authorization_policy, pkce_required, lifespan_overrides
- **OidcGrant**: client_id, subject, scopes, claims, refresh_chain, expires_at
- States OidcGrant: issued -> active -> refreshed -> revoked | expired
- `OID-R01` Registered clients declare redirect URIs, grant types, response types, scopes, token endpoint auth method, consent policy, authorization policy and optional lifespan overrides.
- `OID-R02` Consent modes are explicit (ask every time), pre-configured (remember for a duration) or implicit (no consent screen).
- `OID-R03` The authorization endpoint requires an authenticated session meeting the client's authorization policy, then issues a code honoring response mode, nonce and PKCE requirements.
- `OID-R04` PKCE can be required per client, optionally restricted to a specific challenge method.
- `OID-R05` The token endpoint supports authorization_code, refresh_token, client_credentials and device_code grants; client authentication uses none, client_secret_basic/post or private_key_jwt.
- `OID-R06` Refresh tokens rotate on use; reuse of a rotated token revokes the whole grant chain.
- `OID-R07` Client-credentials grants issue tokens without a user subject and are bound to the client's policy.
- `OID-R08` The device authorization flow issues a user code and device code; the user approves via a verification URI and the client polls the token endpoint.
- `OID-R09` Pushed authorization requests (PAR) let clients POST authorization parameters and receive a request_uri used at the authorization endpoint.
- `OID-R10` Userinfo returns claims for the access token subject subject to granted scopes and claims strategy.
- `OID-R11` Introspection and revocation endpoints validate client authentication and operate per RFC 7662/7009 semantics.
- `OID-R12` ID tokens carry sid, auth_time, amr and nonce consistent with the authentication session; subject identifiers may be public or pairwise per client sector.
- `OID-R13` Token lifespans are per-client overridable per grant type and token type with global defaults.
- `OID-R14` Authorization policy on a client may require a minimum authentication level; grants issued below it are refused at the token endpoint.

**Stories:**
- `OID-UC01` [P1] Standard authorization-code login for an OIDC client (OID-R01, OID-R02, OID-R03, OID-R04, OID-R05)
  - Given a registered client and authenticated user, when authorization is requested, then consent is handled per policy and a code is issued
  - Given the code, when exchanged with valid client auth and PKCE verifier, then tokens are returned
- `OID-UC02` [P1] Refresh token rotation and reuse detection (OID-R05, OID-R06, OID-R13)
  - Given a valid refresh token, when used, then new tokens are issued and the old token rotated
  - Given a previously rotated refresh token replayed, when used, then the entire grant is revoked
- `OID-UC03` [P2] Device authorization flow (OID-R08)
  - Given a device authorization request, when approved by the user at the verification URI, then polling the token endpoint returns tokens
- `OID-UC04` [P2] Client credentials and PAR (OID-R07, OID-R09)
  - Given a confidential client with client_credentials grant, when it authenticates, then a token is issued without user consent
  - Given a PAR request, when posted, then a request_uri is returned for the authorization endpoint

## regulation (REG) - Brute-force regulation - per-IP and per-user ban checks, authentication attempt logging and ban expiry computation.
- **AuthenticationAttempt**: username, successful, banned, ip, timestamp, auth_type
- **BanRecord**: ban_type, value, expires_at
- `REG-R01` Before credential verification, the regulator checks whether the request IP or the target username is currently banned.
- `REG-R02` Every authentication attempt (success or failure) is appended to a persistent log with username, IP, outcome, ban state and auth type.
- `REG-R03` Ban evaluation counts only consecutive failures since the last success within the ban window; a success resets the counter.
- `REG-R04` When failures reach the configured max retries within the ban time, a ban is recorded for the user or IP with an expiry computed from the ban time.
- `REG-R05` Bans are checked independently for IP and username; either can block the attempt.
- `REG-R06` Ban records expire after the configured ban time and stop applying.
- `REG-R07` Regulation can be disabled per type (IP or user) via configuration.

**Stories:**
- `REG-UC01` [P1] Repeated failed logins trigger a temporary ban (REG-R01, REG-R03, REG-R04, REG-R06)
  - Given max retries failed attempts in the window, when another attempt arrives, then the user or IP is banned until expiry
  - Given a successful login, when attempts are evaluated, then the failure counter resets
- `REG-UC02` [P1] Banned actor is refused early (REG-R01, REG-R02, REG-R05)
  - Given an active user ban, when login is attempted, then it is refused before password verification and the attempt is logged
  - Given an active IP ban, when any user logs in from that IP, then it is refused

## accounts (ACC) - Accounts and provisioning - file/LDAP user providers, password policies and hashes, user/group management, password reset, notifications and factor credential storage.
- **UserDetails**: username, password_hash, display_name, email, groups, attributes, disabled
- **PasswordResetToken**: username, token_digest, expires_at, used
- **FactorCredential**: factor_type, credential_data, last_used
- States PasswordResetToken: issued -> used | expired
- `ACC-R01` The file user provider stores users in YAML/TOML/JSON with password hashes and attributes including groups and display name.
- `ACC-R02` The LDAP provider resolves users, groups and attributes via configurable LDAP attribute mappings.
- `ACC-R03` Passwords must satisfy the configured policy (length and complexity rules) when set or changed.
- `ACC-R04` Password reset issues a single-use token delivered by notification; the token expires after the configured duration.
- `ACC-R05` Notifications are delivered via SMTP or a file notifier using templates for password reset, recovery codes and verification messages.
- `ACC-R06` Administrators can create, update and delete users and manage group membership where the provider supports writes.
- `ACC-R07` TOTP secrets, WebAuthn credentials, Duo devices and recovery codes are stored per user and replace-on-regenerate semantics apply.
- `ACC-R08` Sessions, regulation records, OIDC data and recovery codes persist in SQLite, MySQL or PostgreSQL storage backends.
- `ACC-R09` Sensitive stored fields are encrypted at rest with configured keys and authenticated data.
- `ACC-R10` Password change requires the current password and applies the password policy to the new one.
- `ACC-R11` User and group listings support admin management views filtered by provider data.
- `ACC-R12` Disabled users cannot authenticate and their sessions are invalidated.

**Stories:**
- `ACC-UC01` [P1] User resets a forgotten password (ACC-R04, ACC-R05, ACC-R10)
  - Given a reset request, when submitted, then a token is generated, stored hashed and emailed; using it allows setting a new policy-compliant password
- `ACC-UC02` [P1] Admin manages users and groups (ACC-R01, ACC-R02, ACC-R06, ACC-R11)
  - Given the file provider, when an admin edits users, then changes persist to the users database file
  - Given the LDAP provider, when groups are managed, then membership follows the LDAP mappings
- `ACC-UC03` [P2] User enrolls second-factor credentials (ACC-R07, ACC-R03)
  - Given an authenticated user, when registering TOTP or a security key, then the credential is stored and usable for second factor
  - Given regenerating recovery codes, when completed, then the previous batch is revoked

## Non-functional
- `NF01` Session identifiers, CSRF secrets and encryption keys are random and secrets come from configuration, never hard-coded.
- `NF02` Session payloads are encrypted and authenticated; cookies are scoped per configured domain.
- `NF03` Authentication attempts and bans are persisted so regulation survives restarts.
- `NF04` Passwords are stored only as salted password hashes (argon2, sha2crypt, pbkdf2, scrypt, bcrypt); plaintext is never persisted or logged.
- `NF05` OIDC tokens are signed with configured keys; sensitive token material is not written to logs.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream authelia/authelia at commit 255a8c5967878ef130a16c0e9afd790a2f615679 on the master branch.
- `A02` Rules describe default configurations; optional features (Duo, external identities, OIDC) apply when enabled.
- `A03` Multiple session cookie domains are supported; rules describe the per-domain strategy model.
- `A04` The session/authz cookie split means authz endpoints use a separate domain-scoped cookie honoring only authorization requests.

## Constraints
- **team**: upstream community (authelia/authelia), Linux Foundation project
- **deadline**: na: community project with no delivery deadline
- **budget_monthly**: na: free self-hosted software; no commercial budget
- **infra_allowed**: ['single-node binary deployment', 'sqlite, mysql or postgresql storage backend', 'optional redis cache backend', 'reverse proxy (nginx, traefik, caddy)']
- **infra_forbidden**: ['kafka', 'service-mesh']

## Technical plan
- **backend**: Go single binary, fasthttp-based HTTP server (internal/server, internal/handlers)
- **storage**: pluggable providers: SQLite (modernc), MySQL, PostgreSQL; optional Redis cache (internal/storage)
- **config**: YAML/TOML/JSON/env layered config via koanf; secrets from files or env
- **crypto**: argon2/bcrypt/sha2crypt/pbkdf2/scrypt password hashes; TOTP, WebAuthn and Duo second factors
- **oidc**: authelia.com/provider/oauth2 + jose for OAuth2/OIDC endpoints, JWT and JWKS
- **sessions**: server-side session records, encrypted and authenticated; opaque session/CSRF/authz cookies
- **ldap**: go-ldap/ldap/v3 user and group provider
- **notifications**: SMTP email via notifier plus file notifier
- **frontend**: bundled static portal assets served by the same binary
- `D01` Pluggable storage backends (SQLite, MySQL, PostgreSQL) with optional Redis cache
  - because: self-hosters pick their database per constraints.infra_allowed; NF03 requires regulation state to persist
  - rejected: a single hardcoded database engine
  - accepted_loss: every storage feature must be implemented per backend
  - revisit_when: a storage backend is deprecated upstream
- `D02` Session payload stored server-side encrypted and authenticated; cookies carry only an opaque session id
  - because: NF02 confidentiality/integrity and fast authz checks for ForwardAuth consumers without decrypting payloads per request
  - rejected: stateless encrypted session cookies as the sole session state
  - accepted_loss: a storage lookup per request and a hard dependency on the session store
  - revisit_when: authz endpoint latency becomes measurable in production
- `D03` OIDC provider implemented in-process on authelia.com/provider/oauth2 and jose
  - because: a single binary keeps deployment simple per constraints.infra_allowed; NF05 requires signed tokens
  - rejected: delegating the OIDC provider role to an external service
  - accepted_loss: the project must track OAuth2/OIDC specification revisions itself
  - revisit_when: spec compliance gaps are reported against the provider
- `D04` Brute-force regulation persisted in the storage backend, not in memory
  - because: NF03 requires bans to survive restarts; REG-R02 appends every attempt
  - rejected: in-memory counters reset on restart
  - accepted_loss: a storage write on every authentication attempt
  - revisit_when: attempt volume makes those writes a bottleneck

## Data model
- **UserDetails**: username, password_hash, display_name, email, groups, attributes, disabled
  - username -> FactorCredential (one-to-many)
  - username -> PasswordResetToken (one-to-many)
  - username -> UserSession (one-to-many)
  - subject -> OidcGrant (one-to-many)
  - username -> SessionRecord (one-to-many)
- **PasswordResetToken**: username, token_digest, expires_at, used
  - username -> UserDetails (many-to-one)
- **FactorCredential**: factor_type, secret_or_credential, credential_data, configured_at, last_used
  - username -> UserDetails (many-to-one)
- **UserSession**: username, authentication_method_refs, first_factor_authn_timestamp, second_factor_authn_timestamp, second_factor_possession_authn_timestamp, keep_me_logged_in, last_activity, webauthn_state, totp_state, password_reset_state, elevations
  - username -> UserDetails (many-to-one)
  - session_id -> SessionRecord (one-to-one)
- **SessionRecord**: session_id, domain, username, data, expires_at, last_activity
  - username -> UserDetails (many-to-one)
- **AccessControlRule**: position, domains, domains_regex, resources, query, methods, networks, subjects, policy
- **AuthorizationObject**: scheme, host, path, method, query
- **RegisteredClient**: client_id, redirect_uris, grant_types, response_types, scopes, token_endpoint_auth_method, consent_policy, authorization_policy, pkce_required, lifespan_overrides
  - client_id -> OidcGrant (one-to-many)
- **OidcGrant**: client_id, subject, scopes, claims, refresh_chain, expires_at
  - client_id -> RegisteredClient (many-to-one)
  - subject -> UserDetails (many-to-one)
- **AuthenticationAttempt**: username, successful, banned, ip, timestamp, auth_type
- **BanRecord**: ban_type, value, expires_at

## Contracts
- Contract `portal-sign-in` [http] authentication -> web browsers (AUT-R01, AUT-R03, AUT-R04, AUT-R12)
  - idempotency: factor endpoints are session-bound; replayed requests re-verify state (AUT-R09)
- Contract `forwardauth-authz` [http] authorization -> reverse proxies (ACL-R05, ACL-R06, ACL-R09, ACL-R11)
  - idempotency: authz checks are read-only evaluations of AccessControlRule per request (ACL-R05)
- Contract `session-cookies` [http] sessions -> reverse proxies -> web browsers (SES-R01, SES-R02, SES-R10)
  - idempotency: cookie issuance is per login; regeneration on elevation prevents fixation (SES-R09)
- Contract `oidc-provider` [http] oidc -> OIDC clients (OID-R03, OID-R05, OID-R09, OID-R10, OID-R11)
  - idempotency: authorization codes and PAR request_uris are single-use; refresh tokens rotate (OID-R06, OID-R09)
- Contract `oidc-device-flow` [http] oidc -> OIDC clients (OID-R08)
  - idempotency: device codes are single-approval; polling the token endpoint is safe to repeat (OID-R08)
- Contract `brute-force-regulation` [http] authentication -> regulation (REG-R01, REG-R02, REG-R04, AUT-R11, AUT-R12)
  - idempotency: attempts are appended once per request; ban checks precede credential verification (REG-R01)
  - on_failure: regulation storage errors fail closed for banned checks and log the attempt failure
- Contract `password-reset-notify` [http] accounts -> SMTP servers (ACC-R04, ACC-R05)
  - idempotency: reset tokens are single-use digests; resending invalidates or expires prior tokens (ACC-R04)
  - on_failure: notification failure leaves the token unused; the user can request a new reset
- Contract `ldap-user-provider` [http] accounts -> LDAP servers (ACC-R02)
  - idempotency: user/group lookups are read-only directory queries with attribute mapping (ACC-R02)
  - on_failure: LDAP unavailability fails authentication for LDAP-backed users; file provider unaffected
- Contract `external-identity-sign-in` [http] authentication -> external identity providers (AUT-R01, AUT-R13)
  - idempotency: federated sign-in links authOpenIDSub-style identities once per user (AUT-R13)
  - on_failure: provider outage blocks only external-identity sign-in; password path unaffected

---
Gate status: OK
