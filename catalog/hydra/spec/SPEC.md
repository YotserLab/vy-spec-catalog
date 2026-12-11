# Spec (generated; do not edit)

**OAuth2 and OpenID Connect authorization server that validates client requests, orchestrates login/consent via external apps and issues access, refresh and ID tokens.**  (size L)

**Users:** resource_owner: Administrator who registers and manages OAuth2/OIDC clients through the admin API or dynamic registration; end_user: Subject who authenticates at the external login app and approves scopes at the external consent app; client_app: Relying party (web, native, SPA) that runs authorization code, implicit, hybrid, device or client-credentials flows; login_app: External application Hydra redirects to for authentication, returning a login verifier; consent_app: External application Hydra redirects to for consent, returning a consent verifier; api_consumer: API that introspects or revokes tokens and reads userinfo

**Scope:** OAuth2/OIDC client model, credentials, grant/response types, redirect URIs and audience rules; authorize endpoint validation including PKCE, response modes, PAR and prompt handling; login and consent orchestration via challenges, verifiers, skip and remember logic; token endpoint grants (authorization_code, refresh_token, client_credentials, password, JWT bearer, device, token exchange); refresh token rotation and reuse detection, token introspection, revocation and userinfo

**Out of scope:** the login/consent application UIs themselves (they are external apps); SQL storage engine internals beyond the transactional token-store contract; Ory Network / Kratos / Oathkeeper ecosystem integrations; SAML and other non-OIDC protocols

## clients (CLI) - OAuth2/OIDC client registration model, credentials, allowed grant/response types, redirect URIs, audience and subject identifier rules.
- **Client**: id, secret, rotated_secrets, redirect_uris, grant_types, response_types, scopes, audience, public, token_endpoint_auth_method, jwks_uri, jwks, request_uris, request_object_signing_alg, response_modes
- **OIDCClient**: subject_type, sector_identifier_uri
- `CLI-R01` A client declares the grant types, response types, scopes and redirect URIs it is allowed to use; requests outside the declaration are rejected.
- `CLI-R02` Redirect URIs must be absolute URIs without fragments; a request redirect_uri must exactly match a registered URI.
- `CLI-R03` If the client has exactly one registered redirect URI and the request omits redirect_uri, that URI is used.
- `CLI-R04` For loopback redirect URIs (RFC 8252) any port is accepted when scheme, host, path and query match the registration.
- `CLI-R05` Confidential clients authenticate at the token endpoint per token_endpoint_auth_method - client_secret_basic, client_secret_post, private_key_jwt or none; mismatched methods are rejected.
- `CLI-R06` Public clients skip secret authentication; confidential-only grants like client_credentials are denied to them.
- `CLI-R07` Client secrets may be rotated via rotated_secrets, allowing old secrets to keep working during overlap.
- `CLI-R08` An OIDC client may restrict request objects to a single request_object_signing_alg and pre-register request_uris.
- `CLI-R09` subject_type pairwise derives sub as a salted hash of sector identifier and subject; pairwise requires either a sector_identifier_uri or exactly one redirect URI host.
- `CLI-R10` Audience restrictions limit which resource servers a client may obtain tokens for via the audience parameter.
- `CLI-R11` Dynamic client registration (RFC 7591) creates clients through a registration endpoint subject to server policy.

**Stories:**
- `CLI-UC01` [P1] Admin registers a confidential web client (CLI-R01, CLI-R02, CLI-R05)
  - Given a client with redirect URI https://app/callback and grant authorization_code, when it requests a token, then code exchange succeeds
  - Given a redirect_uri not registered, when authorize is called, then invalid_request is returned without redirecting
  - Given client_secret_basic registered, when the client posts client_secret_post credentials, then authentication fails
- `CLI-UC02` [P1] Native app uses loopback redirect (CLI-R04, CLI-R06)
  - Given a public client with http://127.0.0.1:3000/cb registered, when it requests http://127.0.0.1:54321/cb, then the redirect is accepted
- `CLI-UC03` [P2] Pairwise subject protects user privacy (CLI-R09)
  - Given a pairwise client with one redirect URI, when tokens are issued, then sub is a per-client salted hash different across clients
  - Given a pairwise client with multiple redirect URIs and no sector_identifier_uri, when used, then the request errors

## authorize (AUT) - Authorization endpoint request validation - redirect URI, scope, response type/mode, PKCE, PAR and prompt.
- **AuthorizeRequest**: client_id, redirect_uri, response_type, response_mode, scope, audience, state, nonce, code_challenge, code_challenge_method, prompt, max_age, login_hint, id_token_hint, acr_values, request_uri, request_object
- `AUT-R01` redirect_uri is required for OIDC requests (scope contains openid) and must match a client-registered URI; mismatches are never redirected.
- `AUT-R02` Every requested scope must be allowed by the client's registered scopes or the request fails with invalid_scope.
- `AUT-R03` response_type must be a combination the client registered; the set is order-insensitive and unknown types yield unsupported_response_type.
- `AUT-R04` response_mode defaults per flow; explicit modes (query, fragment, form_post) must be registered on the client or rejected.
- `AUT-R05` code_challenge_method accepts S256 always and plain only when the server enables it; other methods are rejected.
- `AUT-R06` When PKCE is enforced server-wide or for public clients, a missing code_challenge yields invalid_request.
- `AUT-R07` PAR (pushed authorization request) lets a client POST parameters and reference them later by request_uri; the stored request is single-use.
- `AUT-R08` Request objects (JWT) are verified against the client's registered signing algorithm and jwks.
- `AUT-R09` prompt accepts none, login, consent, select_account; prompt=none never renders login or consent - it either completes silently or errors.
- `AUT-R10` nonce is required for implicit and hybrid flows that return tokens from the authorization endpoint.
- `AUT-R11` max_age forces re-authentication when the existing session is older than the requested age.
- `AUT-R12` id_token_hint is parsed for claims (subject, auth time) to pre-fill the login/consent apps.

**Stories:**
- `AUT-UC01` [P1] Client runs authorization code flow with PKCE (AUT-R01, AUT-R02, AUT-R03, AUT-R05, AUT-R06)
  - Given a registered client, when /oauth2/auth arrives with valid params and code_challenge S256, then the flow proceeds to login/consent
  - Given a scope outside the client's list, when the request arrives, then invalid_scope is returned
  - Given PKCE enforced and no code_challenge, when the request arrives, then invalid_request is returned
- `AUT-UC02` [P2] SPA uses PAR to keep params out of the URL (AUT-R07)
  - Given a client allowed PAR, when it pushes authorize params, then a request_uri is returned usable once at /oauth2/auth
- `AUT-UC03` [P2] Silent SSO check with prompt=none (AUT-R09, AUT-R11)
  - Given an active login session, when prompt=none is requested, then tokens or code are returned without UI
  - Given no session, when prompt=none is requested, then login_required is returned instead of a login page

## consent (CON) - Login and consent orchestration - challenges, verifiers, skip and remember logic, and the persisted flow state machine.
- **Flow**: id, request_url, client_id, requested_scope, requested_audience, subject, session_id, state, login_challenge, login_csrf, consent_challenge, consent_csrf, consent_skip, consent_remember, consent_remember_for, login_remember, device_challenge_id
- **LoginSession**: id, subject, authenticated_at, expires_at
- States Flow: login_initialized -> login_unused -> login_used -> consent_initialized -> consent_unused -> consent_used | login_error | consent_error
- `CON-R01` Hydra never authenticates users itself; it redirects the browser to the configured login URL with a login_challenge.
- `CON-R02` The login app accepts or rejects via the challenge; accept returns a login_verifier bound to the subject and auth time.
- `CON-R03` After login, Hydra redirects to the consent URL with a consent_challenge unless consent can be skipped.
- `CON-R04` Login is skipped when a remembered login session cookie exists and is still valid; subject and auth time carry over.
- `CON-R05` prompt=login or select_account forces the login app even with a valid session; prompt=none errors with login_required when no session exists.
- `CON-R06` Consent is skipped when prompt=consent is absent, the client identity is assured (https or localhost redirect for public clients), and a remembered consent covers the requested scopes.
- `CON-R07` Device-authorization flows never skip consent; the user must explicitly authorize the device.
- `CON-R08` Consent remember stores granted scopes with an expiry (consent_remember_for capped by server lifespan); skip requires all requested scopes be covered.
- `CON-R09` Accepting consent returns a consent_verifier; submitting it completes the authorize request and issues the redirect.
- `CON-R10` Verifiers are single-use; reuse or use of a non-granted verifier yields access_denied.
- `CON-R11` Rejecting login or consent aborts the flow and redirects back to the client with an OAuth2 error.
- `CON-R12` Flow state is persisted (login/consent/device states) so challenges survive restarts and cannot be replayed across states.

**Stories:**
- `CON-UC01` [P1] End user logs in via external app (CON-R01, CON-R02, CON-R05)
  - Given a new authorize request, when Hydra processes it, then the browser is redirected to the login URL with a login_challenge
  - Given the login app accepts with subject "alice", when the verifier is submitted, then the flow moves to consent
  - Given prompt=none and no session, when the request arrives, then login_required is returned without redirect
- `CON-UC02` [P1] Returning user is silently authorized (CON-R04, CON-R06, CON-R08)
  - Given a remembered login session and remembered consent covering the scopes, when authorize runs, then no UI is shown and the code is issued
  - Given remembered consent missing a requested scope, when authorize runs, then consent is requested again
- `CON-UC03` [P2] User rejects consent (CON-R10, CON-R11)
  - Given an active consent challenge, when the consent app rejects, then the client receives an access_denied redirect
  - Given a used consent verifier, when submitted again, then access_denied is returned
- `CON-UC04` [P2] Device flow requires explicit consent (CON-R07)
  - Given a device authorization request, when the user completes login, then consent is always shown even with remembered consent

## tokens (TOK) - Token endpoint grants, client authentication, refresh token rotation and reuse detection, introspection and revocation.
- **AccessToken**: id, client_id, subject, scopes, audience, expires_at
- **RefreshToken**: id, signature, client_id, scopes, audience, issued_at, expires_at
- **AuthorizationCode**: signature, client_id, redirect_uri, scopes, code_challenge, nonce
- `TOK-R01` The token endpoint requires grant_type; supported grants are authorization_code, refresh_token, client_credentials, password, urn:ietf:params:oauth:grant-type:jwt-bearer, device_code and token exchange where enabled.
- `TOK-R02` The client must be registered for the requested grant type or unauthorized_client is returned.
- `TOK-R03` Confidential clients must authenticate per their token_endpoint_auth_method before any grant is processed.
- `TOK-R04` authorization_code exchange requires the code, redirect_uri matching issuance, client authentication and PKCE code_verifier when a challenge was stored.
- `TOK-R05` PKCE verification hashes the verifier per the stored method (S256 or plain) and compares to the stored challenge.
- `TOK-R06` A code can be redeemed once; storage-level transaction guarantees prevent double issuance.
- `TOK-R07` refresh_token grant requires the client to hold the refresh_token grant and the original token's client id must match.
- `TOK-R08` Refresh rotation issues a new refresh token each exchange; reuse of an inactive token revokes the whole token family and returns invalid_grant.
- `TOK-R09` Refresh may only narrow or keep scopes; the server can require specific scopes (refresh_token_scopes) to allow refresh at all.
- `TOK-R10` Audience granted at issuance is preserved on refresh and re-validated against client audience restrictions.
- `TOK-R11` Token lifespans (access, refresh, per-grant overrides) come from server config with optional per-client customization.
- `TOK-R12` Introspection requires client authentication and returns active=false for unknown, expired or revoked tokens.
- `TOK-R13` Revocation is client-scoped: a client can revoke its own tokens; malformed tokens are ignored silently.
- `TOK-R14` client_credentials and password grants issue tokens without a user session; audience and scope rules still apply.

**Stories:**
- `TOK-UC01` [P1] Client exchanges code for tokens (TOK-R02, TOK-R03, TOK-R04, TOK-R05)
  - Given a valid code and matching redirect_uri, when the token endpoint is called with PKCE verifier, then access and refresh tokens are issued
  - Given a wrong redirect_uri or verifier, when exchange is attempted, then invalid_grant is returned
  - Given a code already redeemed, when presented again, then invalid_grant is returned
- `TOK-UC02` [P1] Refresh token rotation detects reuse (TOK-R07, TOK-R08, TOK-R09)
  - Given a valid refresh token, when exchanged, then new tokens are issued and the old refresh token becomes inactive
  - Given the old refresh token reused, when presented, then all related tokens are revoked and invalid_grant returned
- `TOK-UC03` [P2] Resource server introspects a token (TOK-R12, TOK-R13)
  - Given an active access token, when introspected by an authorized client, then active=true with scope and audience claims
  - Given an expired token, when introspected, then active=false
- `TOK-UC04` [P2] Machine client uses client_credentials (TOK-R02, TOK-R03, TOK-R14)
  - Given a confidential client with client_credentials grant, when it authenticates and requests a token, then an access token is issued without user context
  - Given a public client attempting client_credentials, when it calls the token endpoint, then unauthorized_client is returned

## oidc (OIDC) - OpenID Connect layer - ID token issuance, userinfo, pairwise subjects, session and end-session behavior.
- **IDToken**: iss, sub, aud, exp, iat, auth_time, nonce, at_hash, acr, amr
- **UserInfo**: sub, name, email, email_verified, preferred_username
- `OIDC-R01` The openid scope switches the flow to OpenID Connect semantics, including mandatory redirect_uri and ID token issuance.
- `OIDC-R02` ID tokens are JWTs signed by the server containing iss, sub, aud, exp, iat and auth_time claims.
- `OIDC-R03` For pairwise clients, sub is the salted hash described in the clients domain; public clients get the plain subject.
- `OIDC-R04` at_hash binds the ID token to the access token so they cannot be mixed across flows.
- `OIDC-R05` nonce from the authorize request is echoed into the ID token for replay protection.
- `OIDC-R06` acr_values and amr reflect the authentication context and methods recorded during login.
- `OIDC-R07` userinfo requires a valid access token with openid scope and returns only claims the token's scopes allow.
- `OIDC-R08` Refreshing tokens can extend ID token lifetime; each refresh may issue a new ID token.
- `OIDC-R09` End-session/logout uses id_token_hint to identify the session to terminate.

**Stories:**
- `OIDC-UC01` [P1] Client receives an ID token (OIDC-R01, OIDC-R02, OIDC-R05)
  - Given an authorize request with openid scope and nonce, when the code is exchanged, then an ID token JWT contains the nonce and correct aud
  - Given no openid scope, when tokens are issued, then no ID token is produced
- `OIDC-UC02` [P1] Client fetches userinfo (OIDC-R07)
  - Given an access token with openid scope, when userinfo is called, then claims for the authenticated subject are returned
  - Given a token without openid scope, when userinfo is called, then access is denied
- `OIDC-UC03` [P2] Pairwise client sees stable opaque sub (OIDC-R03)
  - Given two pairwise clients for the same user, when ID tokens are issued, then each client sees a different sub

## Non-functional
- `NF01` Client secrets, refresh tokens, consent verifiers and login/consent challenges are handled as secrets and stored hashed or encrypted.
- `NF02` Token storage operations are transactional so authorize-code redemption and refresh rotation cannot double-issue.
- `NF03` Flow state (login/consent/device) is persisted with explicit states so challenges are single-use and auditable.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream ory/hydra at commit 4174065ffb052799890f7480f5360a877a67ffc1 on the master branch.
- `A02` Hydra v2 delegates authentication and consent to external apps through login_challenge/consent_challenge; rules describe Hydra's side of that contract.
- `A03` Coverage is partial - JWT strategy internals, HSM/key management and device-flow details are summarized, not exhaustively extracted.

## Constraints
- **team**: Ory open-source community plus Ory GmbH maintainers
- **deadline**: na: continuous upstream releases, no fixed deadline
- **budget_monthly**: na: Apache-2.0 self-hosted; Ory Network is the commercial offering
- **infra_allowed**: ['Go binary service', 'SQL database (PostgreSQL, MySQL, CockroachDB) or memory DSN for dev', 'HTTPS public/admin endpoints', 'external login and consent applications']
- **infra_forbidden**: ['built-in user credential store', 'embedded login/consent UI']

## Technical plan
- **backend**: Go service (Ory Hydra v2) built on the fosite OAuth2/OIDC framework
- **storage**: SQL persistence via pop/sqlxx (PostgreSQL, MySQL, CockroachDB) or memory DSN for dev
- **crypto**: AEAD for challenges/verifiers plus JWK key management for token signing
- **api**: HTTP/REST endpoints only: /oauth2/auth, /oauth2/token, /oauth2/introspect, /oauth2/revoke, /userinfo, admin client APIs
- **frontend**: none - login and consent UIs are external applications (constraints.infra_forbidden)
- `D01` Delegate authentication and consent to operator-configured external apps via login_challenge/consent_challenge redirects.
  - because: Hydra is an authorization server, not an identity provider; external apps own credentials and UX (CON-R01..R03).
  - rejected: Built-in login forms or a bundled user database.
  - accepted_loss: Operators must deploy and secure the login/consent apps; consent skip logic must be replicated carefully (CON-R06).
  - revisit_when: A managed identity offering removes the need for external apps.
- `D02` Persist every flow (login, consent, device) as an explicit state machine record in SQL storage.
  - because: Challenges must be single-use, survive restarts and be auditable (CON-R10, CON-R12, NF03).
  - rejected: Cookie-only or in-memory flow state.
  - accepted_loss: Every authorize request writes a flow row; storage grows with abandoned flows.
  - revisit_when: Flow volume makes storage cost dominate.
- `D03` Redeem authorization codes and rotate refresh tokens inside storage transactions.
  - because: Double redemption or racing refreshes must never double-issue tokens (TOK-R06, TOK-R08, NF02).
  - rejected: Check-then-act token validation outside a transaction.
  - accepted_loss: Token-store writes serialize per transaction scope.
  - revisit_when: Token throughput requires a different consistency model.
- `D04` Store client secrets, refresh tokens and verifiers hashed or encrypted at rest.
  - because: Token material is a bearer credential; DB exposure must not leak usable secrets (NF01).
  - rejected: Plaintext secret storage for operational simplicity.
  - accepted_loss: Secret rotation requires overlap windows (rotated_secrets, CLI-R07).
  - revisit_when: HSM-backed key management becomes mandatory.

## Data model
- **Client**: id: string, secret: encrypted, rotated_secrets: list, redirect_uris: list, grant_types: list, response_types: list, scopes: list, audience: list, public: bool, token_endpoint_auth_method: enum, jwks_uri: string, jwks: json, request_uris: list, request_object_signing_alg: string, response_modes: list
  - client_id -> AuthorizeRequest (one-to-many)
  - client_id -> Flow (one-to-many)
  - client_id -> AccessToken (one-to-many)
  - client_id -> RefreshToken (one-to-many)
  - client_id -> AuthorizationCode (one-to-many)
  - id -> OIDCClient (one-to-one)
- **OIDCClient**: subject_type: enum, sector_identifier_uri: string
- **AuthorizeRequest**: client_id: ref Client, redirect_uri: string, response_type: string, response_mode: string, scope: string, audience: string, state: string, nonce: string, code_challenge: string, code_challenge_method: string, prompt: string, max_age: int, login_hint: string, id_token_hint: string, acr_values: string, request_uri: string, request_object: string
  - client_id -> Client (many-to-one)
- **Flow**: id: string, request_url: string, client_id: ref Client, requested_scope: string, requested_audience: string, subject: string, session_id: ref LoginSession, state: enum, login_challenge: string, login_csrf: string, consent_challenge: string, consent_csrf: string, consent_skip: bool, consent_remember: bool, consent_remember_for: int, login_remember: bool, device_challenge_id: string
  - client_id -> Client (many-to-one)
  - session_id -> LoginSession (many-to-one)
- **LoginSession**: id: string, subject: string, authenticated_at: datetime, expires_at: datetime
  - session_id -> Flow (one-to-many)
- **IDToken**: iss: string, sub: string, aud: string, exp: datetime, iat: datetime, auth_time: datetime, nonce: string, at_hash: string, acr: string, amr: list
- **UserInfo**: sub: string, name: string, email: string, email_verified: bool, preferred_username: string
- **AccessToken**: id: string, client_id: ref Client, subject: string, scopes: list, audience: list, expires_at: datetime
  - client_id -> Client (many-to-one)
- **RefreshToken**: id: string, signature: string, client_id: ref Client, scopes: list, audience: list, issued_at: datetime, expires_at: datetime
  - client_id -> Client (many-to-one)
- **AuthorizationCode**: signature: string, client_id: ref Client, redirect_uri: string, scopes: list, code_challenge: string, nonce: string
  - client_id -> Client (many-to-one)

## Contracts
- Contract `authorize-endpoint` [http] client applications -> authorize (A, U, T, -, R, 0, 1, ,,  , A, U, T, -, R, 0, 2, ,,  , A, U, T, -, R, 0, 3, ,,  , A, U, T, -, R, 0, 4, ,,  , A, U, T, -, R, 0, 5, ,,  , A, U, T, -, R, 0, 6, ,,  , A, U, T, -, R, 0, 7, ,,  , A, U, T, -, R, 0, 8, ,,  , A, U, T, -, R, 0, 9, ,,  , A, U, T, -, R, 1, 0, ,,  , A, U, T, -, R, 1, 1, ,,  , A, U, T, -, R, 1, 2)
  - idempotency: authorize creates or resumes a persisted Flow; PAR request objects are single-use (AUT-R07)
- Contract `login-consent-orchestration` [http] consent -> login application -> consent application (C, O, N, -, R, 0, 1, ,,  , C, O, N, -, R, 0, 2, ,,  , C, O, N, -, R, 0, 3, ,,  , C, O, N, -, R, 0, 4, ,,  , C, O, N, -, R, 0, 5, ,,  , C, O, N, -, R, 0, 6, ,,  , C, O, N, -, R, 0, 7, ,,  , C, O, N, -, R, 0, 8, ,,  , C, O, N, -, R, 0, 9, ,,  , C, O, N, -, R, 1, 0, ,,  , C, O, N, -, R, 1, 1, ,,  , C, O, N, -, R, 1, 2)
  - idempotency: challenges and verifiers are single-use; flow states survive restarts (CON-R10, CON-R12)
  - on_failure: rejecting login or consent aborts the flow with an OAuth2 error redirect (CON-R11)
- Contract `token-endpoint` [http] client applications -> tokens (T, O, K, -, R, 0, 1, ,,  , T, O, K, -, R, 0, 2, ,,  , T, O, K, -, R, 0, 3, ,,  , T, O, K, -, R, 0, 4, ,,  , T, O, K, -, R, 0, 5, ,,  , T, O, K, -, R, 0, 6, ,,  , T, O, K, -, R, 0, 7, ,,  , T, O, K, -, R, 0, 8, ,,  , T, O, K, -, R, 0, 9, ,,  , T, O, K, -, R, 1, 0, ,,  , T, O, K, -, R, 1, 1, ,,  , T, O, K, -, R, 1, 4)
  - idempotency: codes redeem once inside a transaction; refresh rotation detects reuse and revokes the family (TOK-R06, TOK-R08)
  - on_failure: reuse of an inactive refresh token returns invalid_grant and revokes the family (TOK-R08)
- Contract `token-introspection-revocation` [http] API consumers -> tokens (T, O, K, -, R, 1, 2, ,,  , T, O, K, -, R, 1, 3)
  - idempotency: introspection requires client authentication; revocation is client-scoped (TOK-R12, TOK-R13)
- Contract `userinfo-endpoint` [http] end users -> oidc (O, I, D, C, -, R, 0, 1, ,,  , O, I, D, C, -, R, 0, 2, ,,  , O, I, D, C, -, R, 0, 3, ,,  , O, I, D, C, -, R, 0, 4, ,,  , O, I, D, C, -, R, 0, 5, ,,  , O, I, D, C, -, R, 0, 6, ,,  , O, I, D, C, -, R, 0, 7, ,,  , O, I, D, C, -, R, 0, 8, ,,  , O, I, D, C, -, R, 0, 9)
  - idempotency: userinfo requires a valid access token with openid scope and returns only allowed claims (OIDC-R07)
- Contract `client-administration` [http] resource owners -> clients (C, L, I, -, R, 0, 1, ,,  , C, L, I, -, R, 0, 2, ,,  , C, L, I, -, R, 0, 3, ,,  , C, L, I, -, R, 0, 4, ,,  , C, L, I, -, R, 0, 5, ,,  , C, L, I, -, R, 0, 6, ,,  , C, L, I, -, R, 0, 7, ,,  , C, L, I, -, R, 0, 8, ,,  , C, L, I, -, R, 0, 9, ,,  , C, L, I, -, R, 1, 0, ,,  , C, L, I, -, R, 1, 1)
  - idempotency: client declarations bound every request; dynamic registration subject to server policy (CLI-R01, CLI-R11)
- Contract `device-authorization` [http] client applications -> consent -> tokens (C, O, N, -, R, 0, 7, ,,  , T, O, K, -, R, 0, 1, ,,  , T, O, K, -, R, 1, 4)
  - idempotency: device flows never skip consent; device_code grant issues tokens after explicit authorization (CON-R07, TOK-R01)
  - on_failure: device authorization expiry or denial returns OAuth2 errors to the client (CON-R11)

---
Gate status: OK
