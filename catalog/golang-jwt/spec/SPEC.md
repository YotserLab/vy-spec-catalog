# Spec (generated; do not edit)

**Go library (golang-jwt/jwt v5) for creating, signing, parsing and validating JSON Web Tokens with pluggable claims and signing methods.**  (size M)

**Users:** developer: Go developer embedding the library in a service that issues or verifies JWTs

**Scope:** JWS token structure, base64url encoding, signing and serialization; Parsing, signature verification via keyfunc, verification key sets and parse options; Claims model: registered claims, MapClaims, NumericDate and claim validation rules; Signing method registry and built-in algorithms (HMAC, RSA, RSA-PSS, ECDSA, EdDSA, ML-DSA, none); HTTP token extractors and ParseFromRequest in the request package

**Out of scope:** JWK/JWKS key-set handling and key storage or rotation infrastructure; Token revocation, blacklists, introspection and session management; OAuth2/OIDC flows beyond the access_token extraction helper; Key generation, certificate management and secret storage; cmd, test and example utilities shipped in the repository

## tokens (TOK) - JWS token structure, signing, parsing and serialization handled by the Parser and Token types.
- **Token**: raw, header, claims, signature, method, valid
- **VerificationKeySet**: keys
- States Token: new -> signed -> serialized | parsed -> verified -> valid | invalid
- `TOK-R01` A JWT string has exactly three dot-separated segments (header, claims, signature); any other count is rejected as malformed.
- `TOK-R02` Each segment is base64url-decoded (padding stripped) and must decode to valid JSON for header and claims; a segment containing CR or LF is rejected.
- `TOK-R03` A newly created token defaults its header to typ "JWT" and alg equal to the signing method's Alg() identifier.
- `TOK-R04` SignedString signs the string 'base64url(header).base64url(claims)' with the token's method and key, then appends the base64url signature as the third segment.
- `TOK-R05` Parsing verifies the signature using the key returned by keyfunc; a VerificationKeySet is tried key by key until one verifies.
- `TOK-R06` A parsed token is marked valid only after signature verification and claims validation both succeed; any failure returns an error and leaves Valid false.
- `TOK-R07` When WithValidMethods is configured, a token whose alg is not in the allow-list is rejected before key lookup with a signature-invalid error.
- `TOK-R08` Parsing without a keyfunc fails with an unverifiable error; no verification is attempted.
- `TOK-R09` ParseUnverified decodes header, claims and signature without verifying the signature and must only be used when the signature is checked elsewhere.
- `TOK-R10` WithJSONNumber decodes claim numbers as json.Number instead of float64; WithPaddingAllowed accepts padded base64url; WithStrictDecoding enforces zero trailing pad bits.
- `TOK-R11` The token header supports reserved JOSE parameters alg, typ, cty, kid and crit as string keys.
- `TOK-R12` An empty VerificationKeySet returned by keyfunc fails parsing with an unverifiable error.

**Stories:**
- `TOK-UC01` [P1] Developer signs claims into a compact JWT string (TOK-R03, TOK-R04)
  - Given claims and a signing method, when SignedString is called with a key, then the result has three segments and a header with typ JWT and the method alg
- `TOK-UC02` [P1] Service parses and verifies an inbound JWT (TOK-R01, TOK-R05, TOK-R06)
  - Given a well-formed signed token and a keyfunc returning the right key, when Parse is called, then token.Valid is true and claims are populated
  - Given a token signed with a different key, when Parse is called, then an error is returned and Valid stays false
- `TOK-UC03` [P2] Developer inspects claims of a token whose signature is verified elsewhere (TOK-R09)
  - Given a signed token string, when ParseUnverified is called, then header and claims are decoded without signature verification
- `TOK-UC04` [P3] Developer restricts accepted algorithms and tunes decoding (TOK-R07, TOK-R10)
  - Given a token with alg HS256, when parsing with WithValidMethods [RS256], then parsing fails before key lookup

## claims-validation (CLM) - Claims model (Claims interface, RegisteredClaims, MapClaims) and the Validator that checks registered claims.
- **Claims**: exp, iat, nbf, iss, sub, aud
- **NumericDate**: time
- **ClaimStrings**: values
- `CLM-R01` The Claims interface requires getters for expiration time, issued-at, not-before, issuer, subject and audience; any claims type must implement all six.
- `CLM-R02` A token fails validation when the current time is not before exp plus the configured leeway; a missing exp is accepted unless WithExpirationRequired is set.
- `CLM-R03` A token fails validation when the current time is before nbf minus the configured leeway; a missing nbf is accepted unless WithNotBeforeRequired is set.
- `CLM-R04` Issued-at is only checked when WithIssuedAt is enabled, and fails when iat is in the future beyond the leeway.
- `CLM-R05` When expected audiences are configured, the aud claim must be present and non-empty and at least one token audience must match; WithAllAudiences requires every expected audience to be present.
- `CLM-R06` When an expected issuer or subject is configured, the corresponding claim must be present and exactly equal; otherwise validation fails.
- `CLM-R07` The configured leeway applies symmetrically to the exp, nbf and iat time comparisons.
- `CLM-R08` A claims type implementing ClaimsValidator has its Validate() error appended to the validation result after the built-in checks.
- `CLM-R09` NumericDate serializes as a JSON number of UNIX epoch seconds (fractional when TimePrecision is below one second) and unmarshals from a JSON number.
- `CLM-R10` ClaimStrings accepts a single string or an array of strings for aud; serializing a single-element slice produces an array unless MarshalSingleStringAsArray is disabled.
- `CLM-R11` MapClaims returns ErrInvalidType when a registered claim has the wrong JSON type, and treats absent or null claims as empty.
- `CLM-R12` Multiple claim validation failures are joined into one error listing every failure.
- `CLM-R13` WithoutClaimsValidation disables all claim checks after signature verification; WithTimeFunc overrides the clock used for time comparisons.

**Stories:**
- `CLM-UC01` [P1] Service validates expiry and required claims of a verified token (CLM-R02, CLM-R03, CLM-R05)
  - Given a token with exp in the past and an expected audience configured, when parsing, then validation fails with expired and audience errors joined
  - Given a token with exp in the future and matching aud, when parsing, then claims validation passes
- `CLM-UC02` [P2] Developer uses custom claims with additional validation (CLM-R01, CLM-R08)
  - Given a custom claims struct embedding RegisteredClaims and implementing Validate, when Validate returns an error, then parsing fails with that error included
- `CLM-UC03` [P2] Developer handles tokens with string or array audience claims (CLM-R10, CLM-R11)
  - Given a token whose aud is a single string, when parsed into MapClaims, then GetAudience returns a one-element list
  - Given a token whose exp is a JSON string instead of a number, when GetExpirationTime is called on MapClaims, then ErrInvalidType is returned

## signing-methods (ALG) - SigningMethod interface, the alg registry, and the built-in algorithm families for signing and verifying tokens.
- **SigningMethod**: alg, sign, verify
- `ALG-R01` Each signing method registers itself under an alg identifier; the parser resolves the header alg through the registry and rejects unknown identifiers as unverifiable.
- `ALG-R02` HS256, HS384 and HS512 use HMAC with SHA-256, SHA-384 and SHA-512 respectively; both sign and verify require a []byte key.
- `ALG-R03` RS256, RS384 and RS512 use RSA PKCS#1 v1.5 with the matching hash; verify expects *rsa.PublicKey and sign expects *rsa.PrivateKey.
- `ALG-R04` PS256, PS384 and PS512 use RSA-PSS with the matching hash; verify expects *rsa.PublicKey and sign expects *rsa.PrivateKey.
- `ALG-R05` ES256, ES384 and ES512 use ECDSA over P-256, P-384 and P-521 curves with the matching hash, producing ASN.1 DER signatures.
- `ALG-R06` EdDSA uses Ed25519; sign expects an ed25519 private key and verify expects an ed25519 public key.
- `ALG-R07` MLDSA44, MLDSA65 and MLDSA87 implement the post-quantum ML-DSA signature schemes with the corresponding parameter sets.
- `ALG-R08` The none algorithm produces an empty signature and only verifies when the key is the UnsafeAllowNoneSignatureType sentinel and the signature is empty.
- `ALG-R09` RegisterSigningMethod adds a custom alg implementation to the global registry, enabling new algorithms without library changes.
- `ALG-R10` A key of the wrong Go type for a signing method fails with an invalid-key-type error before any signature computation.
- `ALG-R11` Verification recomputes the signature over 'base64url(header).base64url(claims)' and compares it to the token signature using the method's verify logic.

**Stories:**
- `ALG-UC01` [P1] Service issues an RS256-signed JWT (ALG-R01, ALG-R03)
  - Given an RSA private key and claims, when the token is signed with SigningMethodRS256, then the header alg is RS256 and verification with the public key succeeds
- `ALG-UC02` [P1] Service rejects tokens signed with a disallowed algorithm (ALG-R01, ALG-R08)
  - Given a token with alg none and an ordinary key, when parsed, then verification fails because the sentinel key is required
- `ALG-UC03` [P2] Developer registers a custom signing method (ALG-R09)
  - Given a SigningMethod implementation and an alg name, when RegisterSigningMethod is called, then tokens using that alg resolve to the new method

## http-extraction (HTTP) - Extractors that pull a JWT string out of an HTTP request before parsing.
- **Extractor**: extract
- **HTTPRequest**: headers, form, url arguments
- `HTTP-R01` An Extractor returns a token string or ErrNoTokenInRequest when the request carries no token.
- `HTTP-R02` HeaderExtractor checks the configured header names in order and returns the first non-empty value.
- `HTTP-R03` ArgumentExtractor parses the request form (multipart supported, 10 MB memory limit) and checks the configured argument names in order.
- `HTTP-R04` MultiExtractor tries child extractors in order, returning the first token found; an error other than ErrNoTokenInRequest aborts the chain.
- `HTTP-R05` AuthorizationHeaderExtractor reads the Authorization header and strips a leading 'Bearer ' prefix case-insensitively; headers without the prefix yield no token.
- `HTTP-R06` BearerExtractor requires the Authorization header to start with 'bearer ' (case-insensitive) and returns the remainder as the token.
- `HTTP-R07` PostExtractionFilter wraps an Extractor and applies a filter function to the extracted token before returning it.
- `HTTP-R08` ParseFromRequest extracts a token via the Extractor and then parses it with the configured claims type and parser options.
- `HTTP-R09` OAuth2Extractor tries the Authorization header first and then the access_token form argument.

**Stories:**
- `HTTP-UC01` [P1] Service authenticates a request carrying a bearer JWT (HTTP-R05, HTTP-R08)
  - Given a request with header 'Authorization: Bearer <jwt>', when ParseFromRequest is called with AuthorizationHeaderExtractor, then the token is parsed and verified
  - Given a request without an Authorization header, when ParseFromRequest is called, then ErrNoTokenInRequest is returned
- `HTTP-UC02` [P2] Developer accepts tokens from multiple locations (HTTP-R04, HTTP-R09)
  - Given a request with no Authorization header but an access_token argument, when OAuth2Extractor is used, then the argument token is extracted

## Non-functional
- `NF01` HMAC signature verification uses constant-time comparison (crypto/hmac.Equal).
- `NF02` NumericDate serialization truncates to TimePrecision, which defaults to one second.
- `NF03` The library performs no network or disk I/O; all inputs arrive via function arguments.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit fbcecfe98dc2c57aade2cf21eea0ff1e757ae201 on main; coverage is partial and focused on the four extracted domains.
- `A02` TimePrecision and MarshalSingleStringAsArray are package-level mutable globals; concurrent mutation safety is not guaranteed by the library.
- `A03` ML-DSA signing methods depend on a recent Go standard library; availability is assumed, not enforced by the library.

## Constraints
- **team**: Small volunteer maintainer group; review capacity is the bottleneck (upstream AGENTS.md)
- **deadline**: na: long-lived v5 maintenance line, no delivery deadline
- **budget_monthly**: na: zero-dependency library with no paid infrastructure
- **infra_allowed**: []
- **infra_forbidden**: ['runtime network or disk I/O inside the library', 'database, cache or message-broker dependencies']

## Technical plan
- **language**: Go module (github.com/golang-jwt/jwt/v5), zero runtime dependencies
- **crypto**: Go standard library crypto/*: hmac, rsa, ecdsa, ed25519 and the ML-DSA post-quantum schemes
- **encoding**: encoding/base64 (base64url, padding stripped) and encoding/json for JWS compact serialization
- **http**: net/http request extraction in the request package only; no server or client framework
- `D01` Resolve the signing algorithm through a global SigningMethod registry keyed by the JWT alg header
  - because: ALG-R01 and ALG-R09 let new algorithms (HMAC, RSA, ECDSA, EdDSA, ML-DSA, none, custom) ship without parser changes; NF01 keeps HMAC verification constant-time inside each method
  - rejected: a hard-coded if/else dispatch on alg inside Parse
  - accepted_loss: algorithm-confusion risk if the caller skips WithValidMethods (TOK-R07); the registry is process-global
  - revisit_when: JOSE/JWK-based key resolution replaces alg-only dispatch
- `D02` Supply verification keys through a keyfunc callback evaluated at parse time
  - because: TOK-R05 and TOK-R08 let the host pick the key source (single key, VerificationKeySet tried key by key) while NF03 keeps the library free of storage or network I/O
  - rejected: accepting one static key or an embedded key store
  - accepted_loss: hosts must implement correct key selection and rotation themselves; the library ships no JWKS handling
  - revisit_when: upstream adopts a key-source abstraction or JWK support
- `D03` Keep TimePrecision, MarshalSingleStringAsArray and the signing registry as package-level mutable globals
  - because: matches the v4 heritage and keeps the API surface minimal for a zero-dependency library
  - rejected: threading an options struct through every sign/parse call
  - accepted_loss: A02: concurrent mutation of the globals is not synchronized; callers must configure once at init
  - revisit_when: a v6 API redesign or race reports force per-parser options
- `D04` Let the request package only extract token strings from HTTP requests and never verify them
  - because: HTTP-R01 to HTTP-R09 separate transport extraction from cryptographic verification, which stays in the tokens domain (TOK-R05, TOK-R06)
  - rejected: a ParseFromRequest variant that auto-verifies inside the extractor
  - accepted_loss: callers must compose extractor, keyfunc and parser options explicitly
  - revisit_when: never expected; the boundary is intentional, revisit only if a dominant misuse pattern emerges

## Data model
- **Token**: raw, header, claims, signature, method, valid
  - claims -> Claims (one-to-one)
  - method -> SigningMethod (many-to-one)
- **VerificationKeySet**: keys
- **Claims**: exp, iat, nbf, iss, sub, aud
  - exp -> NumericDate (many-to-one)
- **NumericDate**: time
- **ClaimStrings**: values
- **SigningMethod**: alg, sign, verify
- **Extractor**: extract
- **HTTPRequest**: headers, form, url arguments

## Contracts
- Contract `inbound_http_token_extraction` [http] embedding_go_service -> http-extraction (HTTP-R01, HTTP-R02, HTTP-R05, HTTP-R08, HTTP-R09)
  - idempotency: na: pure extraction from the request; no side effects
- Contract `token_sign_verify_cycle` [http] tokens -> signing-methods -> claims-validation (TOK-R04, TOK-R05, TOK-R06, ALG-R11, CLM-R02)
  - idempotency: na: pure functions; re-parsing the same token yields the same result

---
Gate status: OK
