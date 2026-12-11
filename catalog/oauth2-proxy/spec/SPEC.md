# Spec (generated; do not edit)

**Reverse-proxy and middleware that authenticates users against OAuth2/OIDC providers (or basic auth/JWT bearer) and forwards identity to upstream applications.**  (size M)

**Users:** end_user: Person who signs in through an upstream identity provider and browses protected apps; upstream_application: Backend service that receives proxied requests with injected identity headers; operator: Deployer who configures providers, cookie/session store, routes, headers and upstreams; api_client: Machine client authenticating with a bearer JWT or htpasswd basic credentials; identity_provider: External OAuth2/OIDC provider that issues tokens and user claims

**Scope:** OAuth2/OIDC authorization-code flow with state, nonce, CSRF cookie and PKCE; session state model and storage backends (client-side cookie, Redis with per-session ticket); session refresh, locking, expiry and logout including provider backend logout; authorization layers (email domain/user allowlist, provider groups, trusted IPs, skip-auth and API routes); request/response header injection and stripping for upstream identity propagation; upstream proxying (http/https/unix/file/static), path rewrite and HMAC request signing; provider abstraction incl. OIDC verification, session enrichment, validation and refresh

**Out of scope:** per-provider claim-mapping internals beyond the shared provider contract; the sign-in/error page visual design and i18n of templates; metrics exposition format details beyond endpoint exposure; websocket protocol internals beyond upgrade proxying; deployment manifests, Helm charts and contrib examples

## flows (FLW) - OAuth2/OIDC authorization-code login flow - start, callback, state/nonce/CSRF binding, PKCE, code redemption, session enrichment and post-login redirect.
- **LoginTransaction**: oauth_state_nonce, oidc_nonce, code_verifier, app_redirect, csrf_cookie_name, expires_at
- **SessionState**: access_token, id_token, refresh_token, nonce, email, user, groups, preferred_username, additional_claims, created_at, expires_on
- States LoginTransaction: started -> callback_received -> redeemed -> session_saved | rejected
- `FLW-R01` Starting login builds the provider login URL with client id, redirect URI, scopes, a hashed OAuth state nonce and a hashed OIDC nonce; configured login URL parameters may be overridden by request query params.
- `FLW-R02` When the provider declares a PKCE method, a 96-character random code verifier is generated and its challenge plus method are added to the login URL; the verifier is stored inside the CSRF cookie.
- `FLW-R03` The OAuth state parameter encodes the hashed state nonce and the intended application redirect, optionally base64url-encoded.
- `FLW-R04` Before redirecting to the provider, a signed CSRF cookie holding the state nonce, OIDC nonce and code verifier is set; with CSRF-per-request its name embeds a substring of the state and stale CSRF cookies are cleared.
- `FLW-R05` On callback the state is decoded, the CSRF cookie matching the nonce-derived name is loaded, and the authorization code is redeemed at the provider token endpoint using the stored PKCE verifier and redirect URI.
- `FLW-R06` The OIDC nonce recorded on the session must match the nonce verified in the ID token during redemption or session validation.
- `FLW-R07` After redemption the session is enriched through provider hooks that fill user, email, groups, preferred username and additional claims; an empty email falls back to the legacy email lookup.
- `FLW-R08` The session cookie is only written when the email validator and the provider authorization both pass; otherwise the callback returns 403 and no session is stored.
- `FLW-R09` The post-login redirect is checked against the configured redirect validator; invalid targets fall back to the root path.
- `FLW-R10` A provider error parameter, missing or mismatched CSRF cookie, or state/nonce mismatch on callback produces a 403 login-failed response.
- `FLW-R11` Providers that report the email as unverified abort login with a forbidden error.
- `FLW-R12` A POST to the sign-in path with htpasswd credentials creates a session for that user with the configured static groups and redirects to the app.

**Stories:**
- `FLW-UC01` [P1] User completes an OAuth2/OIDC login (FLW-R01, FLW-R03, FLW-R04, FLW-R05, FLW-R07, FLW-R08, FLW-R09)
  - Given no session, when the user hits a protected route, then they are redirected to the provider login URL carrying state and nonce
  - Given a valid callback with code and state, when the CSRF cookie matches, then the code is redeemed, the session enriched and the session cookie set before redirecting to the app
  - Given a callback whose redirect target is not allowlisted, when login succeeds, then the user lands on the root path instead
- `FLW-UC02` [P1] Login attempt is rejected on CSRF or provider failure (FLW-R05, FLW-R10, FLW-R11)
  - Given a callback without the matching CSRF cookie, when it arrives, then a 403 login-failed page is returned and no session is created
  - Given the provider returns an error parameter, when the callback is processed, then a 403 is returned
  - Given an unverified email, when the callback is processed, then login is forbidden
- `FLW-UC03` [P2] User signs in with htpasswd credentials on the sign-in form (FLW-R12)
  - Given valid htpasswd credentials posted to the sign-in path, when validated, then a session cookie is set and the user is redirected
  - Given invalid credentials, when posted, then a 401 sign-in page is shown
- `FLW-UC04` [P2] Provider requiring PKCE completes login (FLW-R02, FLW-R05)
  - Given a provider with a code challenge method, when login starts, then the login URL carries code_challenge and the verifier is kept in the CSRF cookie
  - Given the callback, when the code is redeemed, then the stored verifier is sent to the token endpoint

## sessions (SES) - Session state model and storage - client-side cookie store, Redis store with per-session tickets, refresh locking, expiry and logout.
- **SessionState**: access_token, id_token, refresh_token, nonce, email, user, groups, preferred_username, additional_claims, created_at, expires_on
- **SessionTicket**: ticket_id, ticket_secret, store_key, expires_at
- States SessionState: created -> active -> refreshed -> expired | cleared
- `SES-R01` A session holds access, ID and refresh tokens plus email, user, groups, preferred username, additional claims, the OIDC nonce and creation/expiry timestamps.
- `SES-R02` The cookie store serializes the whole session as msgpack, optionally lz4-compressed, AES-GCM-encrypted and signed with the cookie secret inside a ~4000-byte cookie.
- `SES-R03` Minimal cookie mode strips access, ID and refresh tokens from the stored payload while keeping identity fields.
- `SES-R04` The Redis store keeps a signed ticket cookie carrying a per-session id and secret; session data is stored encrypted under the ticket id with the configured TTL.
- `SES-R05` Both stores honor cookie name, domains, path, expire, secure, httponly and samesite; clearing expires every cookie matching the name or name_N pattern.
- `SES-R06` A session is unauthenticated once ExpiresOn is in the past; missing or undecodable session data is treated as no session.
- `SES-R07` When the configured refresh period is non-zero and the session age exceeds it, refresh runs under a per-session lock with a 5-second obtain timeout, 2-second lock duration and 10ms retry.
- `SES-R08` Refresh reloads the session under the lock, calls the provider refresh, resets the creation time and persists the result; providers without refresh support are treated as refreshed to avoid per-request validation.
- `SES-R09` Fatal refresh errors (invalid_grant, invalid_client) clear the stored session and force re-authentication; other errors keep the session and fall through to validation.
- `SES-R10` After any refresh attempt the session is re-validated for expiry and provider validity; failures drop the session.
- `SES-R11` Sign-out calls the provider backend logout URL with the ID token substituted before clearing the session cookie.
- `SES-R12` Session load errors (bad signature, decode failure, missing store entry) clear the session cookie rather than failing the request.

**Stories:**
- `SES-UC01` [P1] Authenticated request loads and authorizes a stored session (SES-R01, SES-R02, SES-R06, SES-R12)
  - Given a valid session cookie, when a protected request arrives, then the session is decrypted, loaded and attached to the request scope
  - Given a tampered or expired cookie, when loaded, then it is treated as unauthenticated and cleared
- `SES-UC02` [P1] Session refreshes tokens before they go stale (SES-R07, SES-R08, SES-R09, SES-R10)
  - Given a session older than the refresh period, when a request arrives, then refresh runs under lock and the updated session is saved
  - Given a concurrent refresh, when two requests race, then the second waits on the lock and reloads the refreshed session
  - Given an invalid_grant refresh error, when refresh fails, then the session is cleared and the user must re-authenticate
- `SES-UC03` [P2] Server-side sessions via Redis ticket (SES-R04, SES-R05)
  - Given the Redis store, when a session is saved, then only a ticket cookie is set and the encrypted payload lives in Redis under the ticket id
  - Given the ticket cookie is cleared, when sign-out runs, then the Redis entry is deleted too
- `SES-UC04` [P2] User signs out (SES-R05, SES-R11)
  - Given an active session, when sign-out is called, then the provider backend logout is invoked, the session cleared and the browser redirected

## authorization (AUT) - Authorization layers - email allowlists, provider group checks, trusted-IP bypass, skip-auth/API routes, per-request constraints and machine credentials (basic auth, bearer JWT).
- **EmailAllowlist**: allowed_domains, allowed_emails_file, allow_all
- **TrustedProxySet**: networks, real_ip_parser
- **AllowedRoute**: method, path_regex, negate
- `AUT-R01` Requests matching a configured skip-auth route (method plus path regex, optionally negated) bypass authentication entirely.
- `AUT-R02` OPTIONS preflight requests bypass authentication when skip-auth-preflight is enabled.
- `AUT-R03` Requests from trusted IPs bypass authentication; forwarded headers are only honored when the immediate peer is a trusted proxy.
- `AUT-R04` Email validation accepts addresses ending in an allowed domain suffix, addresses listed in the authenticated-emails CSV file (lowercased, watched for updates), or any non-empty email when "*" is configured; empty emails always fail.
- `AUT-R05` Provider authorization requires the session to hold at least one configured allowed group when the list is non-empty.
- `AUT-R06` Every authenticated request re-checks the email validator and provider authorization; failure clears the session and returns 403.
- `AUT-R07` The auth-only endpoint enforces per-request allowed_emails, allowed_email_domains and allowed_groups query parameters; an absent or empty list allows everyone.
- `AUT-R08` Paths configured as API routes and AJAX requests (Accept application/json) or forced JSON errors receive a 401 JSON body instead of a login redirect.
- `AUT-R09` Basic credentials in the Authorization header are validated against the htpasswd file (bcrypt or SHA1 entries) and yield an in-memory session without cookies.
- `AUT-R10` Bearer JWTs are verified by configured token-to-session loaders; invalid JWTs get 403 unless bearer-token-login-fallback is enabled, in which case the request proceeds unauthenticated.
- `AUT-R11` Health, readiness and metrics endpoints are served outside the authentication chain.

**Stories:**
- `AUT-UC01` [P1] Authenticated user is re-authorized on each request (AUT-R04, AUT-R05, AUT-R06)
  - Given a session whose email no longer matches the allowlist, when a request arrives, then the session is cleared and 403 returned
  - Given allowed-groups configured and a session without them, when a request arrives, then access is denied and the session cleared
- `AUT-UC02` [P1] Public paths and trusted clients skip authentication (AUT-R01, AUT-R02, AUT-R03)
  - Given a skip-auth route for GET /health, when that path is requested, then it proxies without a session
  - Given a request from a trusted IP, when it arrives, then authentication is bypassed regardless of path
  - Given a spoofed X-Forwarded-For from an untrusted peer, when evaluated, then the real peer IP is used
- `AUT-UC03` [P2] Nginx subrequest auth check via auth-only endpoint (AUT-R07, AUT-R08)
  - Given allowed_groups=g1,g2 on the auth-only path, when the session lacks both, then 403 is returned
  - Given allowed_email_domains=example.com, when the session email is at another domain, then 403 is returned
- `AUT-UC04` [P2] Machine client authenticates with basic or bearer credentials (AUT-R09, AUT-R10)
  - Given valid htpasswd basic credentials, when a request arrives, then a session is built in memory and the request authorized
  - Given a valid bearer JWT from a trusted issuer, when verified, then a session is built from token claims
  - Given an invalid JWT with fallback enabled, when presented, then the request continues without a session

## headers (HDR) - Identity header propagation - claim/secret injection into upstream requests and responses, inbound header stripping and legacy X-Forwarded-* defaults.
- **HeaderRule**: name, claim_source, secret_source, prefix, preserve_request_value, insecure_skip_header_normalization
- `HDR-R01` Each configured header value takes exactly one source - a session claim or a secret source; mixing both is rejected at startup.
- `HDR-R02` Claim injection adds one header value per non-empty claim value, optionally prefixed, or a single Basic-auth value of claim:password when a basic-auth password source is set.
- `HDR-R03` Secret-source injection adds a static secret value to every upstream request or response.
- `HDR-R04` Headers targeted for injection are stripped from the inbound client request unless preserve-request-value is enabled, preventing clients from spoofing identity headers.
- `HDR-R05` Multi-value injected headers are flattened into a single comma-joined value before proxying, except Set-Cookie.
- `HDR-R06` The legacy pass-user-headers mode injects X-Forwarded-User (email when prefer-email-to-user), X-Forwarded-Email and X-Forwarded-Groups from session claims.
- `HDR-R07` Response header injection applies the same claim/secret rules to headers returned by the upstream.
- `HDR-R08` The proxy sets a GAP-Auth response header carrying the session email, or the user when no email exists.

**Stories:**
- `HDR-UC01` [P1] Upstream receives verified identity headers (HDR-R02, HDR-R04, HDR-R06)
  - Given a session with email and groups, when a request is proxied, then X-Forwarded-User/Email/Groups carry the session values and any client-sent copies were stripped
  - Given a client sending a forged X-Forwarded-Email, when the request is proxied, then only the session-derived value reaches the upstream
- `HDR-UC02` [P2] Operator injects custom claims and secrets (HDR-R01, HDR-R03, HDR-R07)
  - Given a header rule with a claim source, when the upstream responds, then the response header carries the claim value
  - Given a header rule with both claim and secret sources, when configuration loads, then startup fails

## upstreams (UPS) - Upstream proxying - path-matched routing to http/https/unix/file/static upstreams, path rewrite, websocket handling, forwarded headers and optional HMAC signing.
- **Upstream**: id, path, uri, scheme, rewrite_target, static_response, pass_host_header, insecure_skip_tls_verify, timeout
- `UPS-R01` Upstreams are matched by path prefix, longest path first; supported schemes are http, https, unix socket, file server and static responses.
- `UPS-R02` A configured rewrite regex rewrites the request path before proxying; query parameters inside the rewrite target are merged into the original query.
- `UPS-R03` WebSocket upgrade requests are proxied through a dedicated handler preserving the upgrade.
- `UPS-R04` Unless pass-host-header is enabled, the upstream Host header is rewritten to the target; X-Forwarded-For, X-Forwarded-Host, X-Forwarded-Proto and Forwarded headers propagate client information.
- `UPS-R05` When signature data is configured, proxied requests carry an HMAC GAP-Signature header computed over the identity headers.
- `UPS-R06` Failures connecting to an upstream render an error page instead of exposing backend internals.

**Stories:**
- `UPS-UC01` [P1] Authenticated request is proxied to the matching upstream (UPS-R01, UPS-R04)
  - Given two upstreams on different path prefixes, when a request arrives, then the longest matching prefix wins
  - Given pass-host-header disabled, when proxied, then the upstream sees its own host, not the proxy's
- `UPS-UC02` [P2] Path rewrite maps public paths to backend paths (UPS-R02)
  - Given a rewrite rule, when /app/foo?x=1 arrives, then the upstream receives the rewritten path with merged query parameters
- `UPS-UC03` [P2] Signed upstream verifies request integrity (UPS-R05)
  - Given signature data configured, when a request is proxied, then a GAP-Signature header is added covering the forwarded identity headers

## providers (PRV) - Identity provider abstraction - login URL, code redemption, session enrichment, authorization, validation, refresh, token-to-session conversion and OIDC verification.
- **Provider**: type, login_url, redeem_url, profile_url, client_id, scope, allowed_groups, code_challenge_methods
- **OidcVerifier**: issuer, jwks_url, audiences, signing_algs
- `PRV-R01` Every provider implements login URL construction, code redemption, session enrichment, authorization, session validation, refresh and token-to-session conversion behind one interface.
- `PRV-R02` OIDC providers verify ID tokens against issuer discovery or configured JWKS, checking audience, expiry and allowed signing algorithms; the nonce is stored on the session for later validation.
- `PRV-R03` Redeem exchanges the authorization code at the token endpoint with the redirect URI, client credentials and optional PKCE verifier, returning a populated SessionState.
- `PRV-R04` EnrichSession fills user, email, groups, preferred username and additional claims through provider APIs or the userinfo endpoint.
- `PRV-R05` ValidateSession checks the access token against the provider, typically via introspection or userinfo, depending on the provider implementation.
- `PRV-R06` RefreshSession redeems the refresh token for new tokens; providers without support return a not-implemented error treated as refreshed for timer purposes.
- `PRV-R07` CreateSessionFromToken converts a bearer JWT into a session through the OIDC verifier for JWT-bearer authentication.
- `PRV-R08` Providers that report an unverified email surface a dedicated error that aborts login with 403.
- `PRV-R09` Basic-auth validation accepts htpasswd entries hashed with bcrypt or SHA1 and rejects other formats at load time.

**Stories:**
- `PRV-UC01` [P1] Generic OIDC provider completes the code flow (PRV-R02, PRV-R03, PRV-R04)
  - Given an OIDC provider with discovery, when login starts, then endpoints come from the discovered metadata
  - Given a callback code, when redeemed, then the ID token is verified (issuer, audience, expiry, nonce) and claims enrich the session
- `PRV-UC02` [P1] Session stays valid via refresh and validation (PRV-R05, PRV-R06)
  - Given a refresh token, when the session ages past the refresh period, then new tokens are stored and the session continues
  - Given a provider without refresh support, when refresh is attempted, then the session is treated as refreshed and re-validated
- `PRV-UC03` [P2] Bearer JWT is converted to a session (PRV-R07, PRV-R02)
  - Given a JWT from a trusted issuer, when presented as a bearer token, then a session is built from its verified claims

## Non-functional
- `NF01` Session cookies and CSRF cookies are signed/encrypted; secrets come from configuration or secret files, never hard-coded.
- `NF02` Nonce, state and PKCE verifier comparisons use constant-time checks.
- `NF03` Session refresh is serialized per session via a distributed lock to prevent token rotation races.
- `NF04` Sensitive values (tokens, secrets) are never written to logs; auth events log user, method and outcome only.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream oauth2-proxy/oauth2-proxy at commit b5f2ba9ef4e590d28caa256255647e1d438b49aa on the master branch.
- `A02` Legacy single-upstream options are normalized into the upstreams config; rules describe resulting behavior.
- `A03` The alpha options YAML config and legacy flags produce the same runtime behavior for the covered features.
- `A04` Session validation by providers is best-effort per implementation; generic rules cite the contract, not every provider quirk.

## Constraints
- **team**: oauth2-proxy open-source community (CNCF sandbox project)
- **deadline**: na: community project without a delivery deadline
- **budget_monthly**: na: self-hosted open-source proxy without hosting budget
- **infra_allowed**: ['single Go binary reverse proxy', 'static YAML/flags configuration', 'htpasswd and authenticated-emails files', 'optional Redis session store', 'upstream http/https/unix-socket/file/static targets']
- **infra_forbidden**: ['mandatory relational database', 'service-mesh sidecar requirement', 'multi-tenant organization layer']

## Technical plan
- **proxy**: Go reverse proxy (oauth2-proxy) terminating auth and forwarding to upstreams
- **providers**: provider abstraction covering OAuth2/OIDC, htpasswd basic auth and JWT bearer token-to-session conversion
- **session_store**: client-side AES-GCM encrypted msgpack cookie by default, or Redis ticket store holding encrypted session payloads (NF01)
- **refresh**: per-session distributed lock serializing token refresh across replicas (NF03)
- **upstreams**: http/https/unix/file/static upstream proxying with path-prefix routing, rewrite rules and optional HMAC signing
- **config**: static YAML/flags configuration plus runtime-watched htpasswd and authenticated-emails files
- `D01` Default to a client-side encrypted cookie session store and offer a Redis ticket store for larger sessions
  - because: SES-R02/R03 require a ~4000-byte signed cookie while SES-R04 supports server-side storage when claims are too big
  - rejected: a database-backed session store as the only option
  - accepted_loss: cookie mode duplicates session data on every request and minimal mode still carries identity fields
  - revisit_when: session payloads routinely exceed cookie limits even in minimal mode
- `D02` Serialize session refresh with a per-session lock (5s obtain timeout, 2s lock duration, 10ms retry)
  - because: NF03 and SES-R07 require token rotation to be race-free when multiple requests hit an aged session concurrently
  - rejected: unlocked refresh on every request
  - accepted_loss: refresh adds a lock round-trip on the request path for aged sessions
  - revisit_when: refresh latency becomes visible on hot paths
- `D03` Strip every header targeted for injection from the inbound request before proxying, unless explicitly preserved
  - because: HDR-R04 prevents clients from spoofing identity headers that the upstream trusts
  - rejected: trusting upstreams to ignore client-sent identity headers
  - accepted_loss: a client legitimately sending the same header loses it unless preserve-request-value is set
  - revisit_when: a deployment needs pass-through of client identity headers alongside injected ones
- `D04` Re-check email allowlists and provider groups on every authenticated request rather than only at login
  - because: AUT-R06 requires revocation of access when the allowlist or group membership changes mid-session
  - rejected: authorize once at login and trust the session
  - accepted_loss: every request pays an email/group evaluation
  - revisit_when: request volume makes per-request authorization the bottleneck

## Data model
- **LoginTransaction**: oauth_state_nonce, oidc_nonce, code_verifier, app_redirect, csrf_cookie_name, expires_at
  - csrf_cookie_name -> SessionState (one-to-one)
- **SessionState**: access_token, id_token, refresh_token, nonce, email, user, groups, preferred_username, additional_claims, created_at, expires_on
  - store_key -> SessionTicket (one-to-one)
- **SessionTicket**: ticket_id, ticket_secret, store_key, expires_at
  - store_key -> SessionState (one-to-one)
- **EmailAllowlist**: allowed_domains, allowed_emails_file, allow_all
- **TrustedProxySet**: networks, real_ip_parser
- **AllowedRoute**: method, path_regex, negate
- **HeaderRule**: name, claim_source, secret_source, prefix, preserve_request_value, insecure_skip_header_normalization
- **Provider**: type, login_url, redeem_url, profile_url, client_id, scope, allowed_groups, code_challenge_methods
  - issuer -> OidcVerifier (one-to-one)
- **OidcVerifier**: issuer, jwks_url, audiences, signing_algs
- **Upstream**: id, path, uri, scheme, rewrite_target, static_response, pass_host_header, insecure_skip_tls_verify, timeout
  - name -> HeaderRule (one-to-many)

## Contracts
- Contract `login_flow` [http] end users -> flows -> providers (FLW-R01, FLW-R02, FLW-R03, FLW-R04, FLW-R05, FLW-R10)
  - idempotency: state, nonce and CSRF cookie binding reject replayed or mismatched callbacks, so a duplicated callback cannot mint two sessions
  - on_failure: provider errors, missing CSRF cookies or state mismatches return 403 and no session is stored
- Contract `authorize_request` [http] end users -> authorization -> headers -> upstreams (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R06, AUT-R07, AUT-R08, AUT-R11, HDR-R04, HDR-R06)
  - idempotency: authorization is a pure per-request check; retries are safe because session state is only cleared on failure
  - on_failure: failed email/group re-validation clears the session and returns 403; unauthenticated API requests get 401 JSON
- Contract `provider_api` [http] providers -> identity providers (PRV-R02, PRV-R03, PRV-R04, PRV-R05, PRV-R06, PRV-R07, PRV-R08)
  - idempotency: code redemption and token refresh are keyed by the authorization code or refresh token; provider-side replay protection applies
  - on_failure: unreachable or erroring providers abort login or keep the session for validation depending on the error class (PRV-R06, SES-R09)
- Contract `session_lifecycle` [http] sessions -> sessions -> providers (SES-R02, SES-R04, SES-R06, SES-R07, SES-R08, SES-R09, SES-R10, SES-R11, SES-R12)
  - idempotency: load/save/clear are idempotent on the session cookie; refresh is serialized by the per-session lock
  - on_failure: bad signature, decode failure or missing store entry clears the cookie instead of failing the request; fatal refresh errors force re-authentication
- Contract `machine_auth` [http] api clients -> authorization -> flows (AUT-R09, AUT-R10, FLW-R12, PRV-R09)
  - idempotency: basic credentials and bearer JWTs are verified per request; no session state is mutated
  - on_failure: invalid JWTs get 403 unless bearer-token-login-fallback is enabled; bad htpasswd entries fail file load

---
Gate status: OK
