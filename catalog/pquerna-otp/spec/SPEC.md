# Spec (generated; do not edit)

**Go library implementing HOTP (RFC 4226) and TOTP (RFC 6238) one-time passwords for multi-factor authentication.**  (size S)

**Users:** library_consumer: Application that embeds the library to enroll users and validate passcodes; mfa_user: Person whose authenticator app holds the shared secret and produces codes (interacts only via the provisioning URI/QR)

**Scope:** otpauth URI generation and parsing (otp.Key attributes); TOTP and HOTP passcode generation and validation with configurable period, skew, digits, algorithm and encoder; QR-code image rendering of the provisioning URI; Steam-style encoder for the HOTP alphabet

**Out of scope:** authenticator app client UX and TOTP/HOTP enrollment screens; secret storage, user accounts and recovery codes (owned by the embedding application); replay prevention and attempt throttling beyond the skew/counter window; SMS/email delivery of codes; interoperability harnesses and examples beyond the documented API contract

## keys (KYS) - Provisioning keys - generation of otpauth URIs for TOTP/HOTP enrollment and parsing of otpauth URIs back into key attributes.
- **ProvisioningKey**: type, issuer, account_name, secret, period, digits, algorithm, encoder, url
- `KYS-R01` A Key is created by parsing an otpauth URI; the URI host selects the type (hotp or totp) and surrounding whitespace is trimmed first.
- `KYS-R02` The Issuer prefers the issuer query parameter and falls back to the path label before the first colon when the parameter is absent.
- `KYS-R03` The AccountName is the path segment after the issuer colon, or the whole trimmed path when no colon is present.
- `KYS-R04` The Secret is returned verbatim from the secret query parameter.
- `KYS-R05` The Period defaults to 30 seconds (RFC 6238) when the period parameter is absent or unparsable.
- `KYS-R06` The Digits default to 6 when the digits parameter is absent or unparsable.
- `KYS-R07` The Algorithm defaults to SHA1; only md5, sha256 and sha512 select the other algorithms.
- `KYS-R08` The Encoder defaults to the standard decimal encoder; only the value steam selects the Steam alphabet.
- `KYS-R09` Key generation requires a non-empty Issuer and AccountName, returning a dedicated missing-issuer or missing-account error otherwise.
- `KYS-R10` TOTP generation defaults to period 30, secret size 20 bytes, 6 digits and SHA1; HOTP generation defaults to secret size 10 bytes and no period.
- `KYS-R11` When no secret is supplied, generation reads SecretSize bytes from the configured random reader (crypto/rand by default) and encodes them base32 without padding.
- `KYS-R12` Generated URIs use the otpauth scheme with path /Issuer:AccountName and query parameters secret, issuer, algorithm and digits, plus period for TOTP; query values are path-escaped.
- `KYS-R13` Rendering a Key as an image produces a QR code of the otpauth URI scaled to the requested width and height.
- `KYS-R14` Unparsable or unknown option values never fail parsing; they fall back to the documented defaults.

**Stories:**
- `KYS-UC01` [P1] Application generates a TOTP provisioning key for a new user (KYS-R09, KYS-R10, KYS-R11, KYS-R12)
  - Given issuer and account name, when Generate is called, then an otpauth://totp URI with a random base32 secret is returned
  - Given no issuer, when Generate is called, then a missing-issuer error is returned and no URI is produced
  - Given a custom secret and 8 digits, when Generate is called, then the URI carries the provided secret and digits parameter
- `KYS-UC02` [P1] Application parses an existing otpauth URI into key attributes (KYS-R01, KYS-R02, KYS-R03, KYS-R04, KYS-R05, KYS-R06, KYS-R07, KYS-R08)
  - Given otpauth://totp/Example:alice?secret=JBSW&issuer=Example, when parsed, then issuer Example, account alice and the secret are exposed
  - Given a URI without an issuer parameter, when parsed, then the issuer falls back to the path label before the colon
  - Given a URI without period or digits, when parsed, then period 30 and 6 digits are reported
- `KYS-UC03` [P2] Application renders the provisioning URI as a QR code for enrollment (KYS-R13)
  - Given a generated key, when Image is called with a width and height, then a QR image of the otpauth URI is returned
- `KYS-UC04` [P2] Application generates an HOTP provisioning key (KYS-R09, KYS-R10, KYS-R11, KYS-R12)
  - Given issuer and account name, when hotp.Generate is called, then an otpauth://hotp URI without a period parameter is returned

## codes (COD) - One-time passcode generation and validation for HOTP counters and TOTP time steps, with configurable digits, algorithm, skew and encoder.
- **OtpCode**: algorithm, digits, encoder, counter, value
- `COD-R01` An HOTP passcode is the dynamic truncation of the HMAC of the secret bytes and the 8-byte big-endian counter, reduced modulo 10^digits (RFC 4226).
- `COD-R02` A TOTP counter is floor(unix_time / period) in seconds, delegating code computation to the HOTP algorithm (RFC 6238).
- `COD-R03` TOTP validation accepts the passcode for the current period plus or minus the configured skew count of periods.
- `COD-R04` Validation trims surrounding whitespace from the submitted passcode before comparing.
- `COD-R05` Validation rejects a passcode whose length differs from the configured digit count with an invalid-length error.
- `COD-R06` The computed passcode is compared to the submitted one in constant time.
- `COD-R07` Secret decoding tolerates missing base32 padding and lowercase letters; undecodable secrets return an invalid-base32 error.
- `COD-R08` The Steam encoder emits passcodes over the 26-character Steam alphabet instead of decimal digits.
- `COD-R09` The Validate and GenerateCode shortcuts use Google-Authenticator-compatible defaults: 6 digits, SHA1, 30-second period and skew 1 for TOTP.
- `COD-R10` Secret decoding failures propagate as errors from generation and validation rather than being silently retried.
- `COD-R11` Skew values greater than 1 are allowed by the API but documented as likely sketchy.

**Stories:**
- `COD-UC01` [P1] Application validates a user's TOTP passcode (COD-R02, COD-R03, COD-R04, COD-R05, COD-R06, COD-R07)
  - Given a valid secret and current time, when Validate is called with the current passcode, then it returns true
  - Given a passcode from one period in the past, when Validate is called with skew 1, then it returns true
  - Given a passcode with wrong length, when ValidateCustom is called, then an invalid-length error is returned
  - Given a secret that is not valid base32, when Validate is called, then it returns false
- `COD-UC02` [P1] Application generates a passcode for a known counter or time (COD-R01, COD-R02, COD-R07, COD-R10)
  - Given a secret and counter, when hotp.GenerateCode is called, then a 6-digit passcode is returned
  - Given a secret and time, when totp.GenerateCode is called, then the passcode matches the current period counter
- `COD-UC03` [P2] Application validates with custom period, digits, algorithm, skew or encoder (COD-R03, COD-R08, COD-R09, COD-R11)
  - Given 8 digits and SHA256, when ValidateCustom is called, then only 8-digit codes generated with SHA256 pass
  - Given the Steam encoder, when a code is generated, then its characters come from the Steam alphabet
  - Given skew 2, when ValidateCustom is called, then codes two periods away are accepted

## Non-functional
- `NF01` Passcode comparison during validation uses a constant-time comparison.
- `NF02` Generated secrets come from crypto/rand and are base32-encoded without padding in provisioning URIs.
- `NF03` The library is stateless and performs no I/O beyond the caller-provided random reader.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream pquerna/otp at commit 617f8d5f3f518bae0f5c3ec14a17ca19f2a6f870 on the master branch.
- `A02` Validate/GenerateCode shortcuts intentionally use Google-Authenticator-compatible defaults (6 digits, SHA1, 30s period, skew 1 for TOTP).
- `A03` TOTP period is measured in seconds as floor(unix_time / period); counter values are unsigned 64-bit.

## Constraints
- **team**: pquerna/otp upstream maintainer; single-maintainer Go library
- **deadline**: na: stable RFC 4226/6238 library without a delivery deadline
- **budget_monthly**: na: open-source Apache-2.0 library with no hosting cost
- **infra_allowed**: ['embedding inside the host Go application as a library call', 'Go standard library only (crypto/hmac, crypto/sha*, crypto/rand, image/png)', 'otpauth:// provisioning URIs rendered as QR PNG images']
- **infra_forbidden**: ['external OTP validation service or hosted API', 'stateful secret store or database inside the library']

## Technical plan
- **language_runtime**: Go module github.com/pquerna/otp, standard library only
- **crypto**: crypto/hmac with crypto/sha1|sha256|sha512 and crypto/rand for secret generation
- **uri_encoding**: net/url otpauth:// provisioning URI build and parse, base32 secret encoding
- **qr_rendering**: image/png QR code rendering of the provisioning URI
- `D01` Validate passcodes with constant-time comparison inside the configured skew or counter window
  - because: NF01 prevents timing attacks on OTP guesses; the skew window bounds how many candidate codes are tried
  - rejected: plain string equality on the formatted passcode
  - accepted_loss: validation costs one HMAC per candidate code in the window
  - revisit_when: the embedding application moves validation to a hardware or rate-limited path
- `D02` Generate secrets from crypto/rand and encode them as unpadded base32 in otpauth URIs
  - because: NF02 matches the convention every mainstream authenticator app expects
  - rejected: caller-supplied static secrets or padded base32 output
  - accepted_loss: callers must pass their own io.Reader for deterministic tests
  - revisit_when: an authenticator requires a different secret alphabet
- `D03` Keep the package stateless with no I/O beyond the caller-provided random reader
  - because: NF03 keeps the library embeddable in any Go service without storage or network concerns
  - rejected: a stateful OTP service owning secret persistence and replay prevention
  - accepted_loss: the embedding application owns secret storage, replay prevention and throttling
  - revisit_when: upstream adds a server mode with its own state
- `D04` Ship Google-Authenticator-compatible defaults (6 digits, SHA1, 30s period, skew 1) on the Validate/GenerateCode shortcuts
  - because: A02: the shortcuts intentionally match the de-facto authenticator default so naive integrations work out of the box
  - rejected: requiring every caller to specify digits, algorithm, period and skew explicitly
  - accepted_loss: callers wanting non-default parameters must use the explicit Key methods
  - revisit_when: a security policy forbids SHA1 or short codes by default

## Data model
- **ProvisioningKey**: type, issuer, account_name, secret, period, digits, algorithm, encoder, url
  - algorithm -> OtpCode (one-to-many)
- **OtpCode**: algorithm, digits, encoder, counter, value

## Contracts
- Contract `provisioning_uri` [http] keys -> codes (KYS-R01, KYS-R02, KYS-R03, KYS-R08)
- Contract `passcode_validation` [http] codes -> keys (COD-R01, COD-R02, COD-R05, KYS-R10)

---
Gate status: OK
