# Spec (generated; do not edit)

**Self-hosted push notification server where applications push messages to users and authenticated clients receive them instantly over a websocket stream.**  (size M)

**Users:** user: Account holder who owns applications and clients and reads all messages of their applications; admin: User flagged admin who can manage every user, gated by elevated authentication; application: Token identity of a registered application allowed to create messages; client: Token identity of a registered device that reads messages and opens the stream; plugin: Token identity of an enabled plugin instance allowed to create messages and serve custom routes; anonymous: Unauthenticated visitor who may self-register when registration is enabled and calls the public info endpoint

**Scope:** user accounts with local password auth and optional OIDC login; sessions via cookie login, client tokens, elevation for sensitive endpoints; application and client management with random public/private tokens; message creation, paging, retrieval and deletion; websocket streaming of new messages per user; plugin lifecycle with per-user plugin tokens and internal applications

**Out of scope:** web UI, Android/iOS client behavior and Matrix bridge details; plugin binary internals and the Go plugin ABI beyond lifecycle hooks; reverse proxy, TLS certificate automation and deployment topology details; MCP tool surface beyond it exposing message creation to application tokens

## access (ACC) - User accounts, password rules, authentication methods (basic, client token, application token), elevation for sensitive endpoints, sessions and OIDC login.
- **User**: id, name, pass, admin, createdAt, oidc_id
- **Client**: id, name, token, user_id, elevated_until, expires_at
- States User: registered -> active -> deleted
- States Client: created -> elevated -> expired | deleted
- `ACC-R01` A username is required and unique; a new password must be non-empty and at most 72 bytes and is stored as a bcrypt hash at the configured strength (10 by default).
- `ACC-R02` Self-registration is only allowed when registration is enabled and never permits creating an admin user; creating an admin account requires an already elevated admin session.
- `ACC-R03` Listing, reading, updating and deleting users requires an elevated admin; deleting the last remaining admin user or demoting the last admin is rejected.
- `ACC-R04` Changing the current user's password requires elevated authentication and validates the new password before rehashing.
- `ACC-R05` Tokens are accepted via the token query parameter, the X-Gotify-Key header, a Bearer Authorization header or the session cookie; requests authenticated by cookie from a foreign origin are rejected.
- `ACC-R06` Basic auth authenticates the user directly and is rejected when local authentication is disabled; a client token authenticates as its owning user; an application token authenticates only as the application itself.
- `ACC-R07` Sensitive endpoints (user management, application deletion and token rotation, client deletion, password change, elevation) require an elevated client or basic auth, returning 403 when the session is not elevated.
- `ACC-R08` Local login via basic auth creates a client named by the caller with elevation set to the default duration (1 h) and a private-form token stored in a cookie valid for 7 days.
- `ACC-R09` Logout clears the cookie and deletes the client record, closing its websocket connections.
- `ACC-R10` OIDC login resolves the user by the issuer-subject pair; auto-registration creates a non-admin user unless disabled, and configured admin groups map the admin flag on login and link.
- `ACC-R11` OIDC linking to an existing local user by username only happens when explicitly enabled, otherwise a conflicting username rejects the login.
- `ACC-R12` At least one of local authentication or OIDC must be enabled, and self-registration requires local authentication to be enabled.
- `ACC-R13` Enhanced tokens prefixed gtfy carry an ed25519 key and optional timestamp plus signature; a signed token older or newer than 15 minutes is rejected.
- `ACC-R14` The private form of generated tokens is returned exactly once at creation; subsequent reads expose only the public form or sanitize the token field.
- `ACC-R15` Deleting a user deletes all their applications (with messages), clients and plugin configurations, and closes their websocket connections.

**Stories:**
- `ACC-UC01` [P1] User logs in locally and receives an elevated session cookie (ACC-R01, ACC-R08, ACC-R12)
  - Given valid basic auth credentials and local auth enabled, when the user posts to local login, then a client is created elevated for the default duration and the private token is set as a cookie
  - Given local auth disabled and OIDC enabled, when a basic-auth login is attempted, then it is rejected with 403
  - Given neither local auth nor OIDC enabled, when the server starts, then startup fails
- `ACC-UC02` [P1] Anonymous visitor registers a normal account (ACC-R01, ACC-R02)
  - Given registration enabled, when an anonymous request creates a user without admin flag, then the user is created
  - Given registration enabled, when an anonymous request creates a user with admin true, then it is rejected
  - Given registration disabled, when an unauthenticated create-user request arrives, then it is rejected with 401
- `ACC-UC03` [P1] Admin manages users without locking out the last admin (ACC-R03, ACC-R04)
  - Given a single admin user, when an admin tries to delete or demote that user, then the request is rejected
  - Given two admins, when one is deleted, then the remaining admin count is preserved
  - Given a non-elevated client session, when it calls the user list endpoint, then it receives 403
- `ACC-UC04` [P2] User elevates a client session for sensitive operations (ACC-R07, ACC-R13)
  - Given an authenticated non-elevated client, when it calls application deletion, then it receives 403 with an elevation hint
  - Given an elevated client, when it posts an elevate request with a duration for its own client id, then elevated_until is extended and the operation returns 204
  - Given a signed enhanced token with a stale timestamp, when it is presented, then authentication fails
- `ACC-UC05` [P2] User signs in through OIDC (ACC-R10, ACC-R11, ACC-R12)
  - Given OIDC auto-register enabled and no matching user, when the callback succeeds, then a new non-admin user is created and bound to the issuer-subject pair
  - Given the username claim belongs to an existing local user and link-by-username disabled, when login completes, then it is rejected
  - Given the user belongs to a configured admin group, when the token is validated, then the admin flag is set on the user

## applications (APP) - Application registration, tokens, ordering, default message priority, images and security rotation for push senders.
- **Application**: id, name, description, token, user_id, internal, image, defaultPriority, sortKey, createdAt, lastUsed
- States Application: created -> active -> deleted
- `APP-R01` Creating an application requires a name; description, default priority and sort key are optional and the record is owned by the authenticated user.
- `APP-R02` Each application gets a random token pair; the private form is returned only in the creation response while reads expose the sanitized public view.
- `APP-R03` Applications are listed per user ordered by sort key then id; a supplied sort key must be a valid order key and unique within the user's applications.
- `APP-R04` The application's default priority is the fallback used when a message omits an explicit priority.
- `APP-R05` Internal applications created by plugins are marked internal and cannot be deleted through the application API.
- `APP-R06` Deleting an application requires elevated authentication and also deletes all messages it produced.
- `APP-R07` Updating an application (name, description, default priority, sort key) requires ownership; a duplicate sort key is rejected.
- `APP-R08` Uploading an application image requires a multipart file whose content is detected as an image and whose extension is one of gif, png, jpg or jpeg; the stored name is generated and the previous image file is removed only after a successful update.
- `APP-R09` Removing the image is rejected when the application has no custom image.
- `APP-R10` Rotating application security issues a new token pair and requires elevated authentication.
- `APP-R11` Accessing another user's application by id returns 404 rather than 403 to avoid leaking existence.

**Stories:**
- `APP-UC01` [P1] User registers an application and gets its token once (APP-R01, APP-R02, APP-R03)
  - Given an authenticated client, when it creates an application with a name, then the response contains a private token usable for posting messages
  - Given two applications created back to back, when the list is fetched, then they appear ordered by their fractional sort keys
  - Given a sort key already used by another application of the same user, when a create or update supplies it, then it is rejected
- `APP-UC02` [P1] User publishes messages through the application token (APP-R02, APP-R04)
  - Given an application with default priority 5, when a message is posted via its application token without priority, then the stored priority is 5
  - Given the application token, when it is used in later requests, then only the public form is visible in API reads
- `APP-UC03` [P2] User manages the application image (APP-R08, APP-R09)
  - Given a PNG file under the upload limit, when it is posted as multipart file, then the application image is replaced and the old file removed
  - Given a text file renamed to .png, when uploaded, then it is rejected because the content is not an image
  - Given an application without an image, when image removal is requested, then it is rejected
- `APP-UC04` [P2] Elevated user rotates credentials and deletes an application (APP-R05, APP-R06, APP-R10, APP-R11)
  - Given an internal plugin application, when delete is attempted, then it is rejected
  - Given an elevated session, when security rotation is called, then a new token pair is issued and the old token stops working
  - Given another user's application id, when delete or update is attempted, then the response is 404

## clients (CLI) - Registered devices that receive notifications, their tokens, inactivity expiry, elevation state and lifecycle.
- **Client**: id, name, token, user_id, elevated_until, expires_after_inactivity_seconds, expires_at, last_used, created_at
- States Client: created -> active -> elevated -> expired | deleted
- `CLI-R01` Creating a client requires a name and optional inactivity expiry; the record is owned by the authenticated user and gets a random token pair returned once.
- `CLI-R02` Clients are listed per user; updating a client allows changing its name and inactivity expiry, and deleting requires elevated authentication.
- `CLI-R03` An inactivity expiry of zero means the client never expires; otherwise expires_at is computed from the later of creation and last use plus the configured seconds.
- `CLI-R04` A periodic cleanup deletes clients whose expires_at has passed.
- `CLI-R05` Deleting a client closes its active websocket connections so the token stops receiving pushes immediately.
- `CLI-R06` Elevating a client sets elevated_until to now plus the requested duration clamped between -1 second and about 100 years, and requires an already elevated session on an owned client.
- `CLI-R07` Operating on a client of another user returns 404 to avoid leaking existence.
- `CLI-R08` Clients created by local login start elevated for the default duration and carry the cookie lifetime as their inactivity expiry.
- `CLI-R09` last_used is refreshed on authenticated use at most once per 5 minutes and drives the expires_at computation.

**Stories:**
- `CLI-UC01` [P1] User registers a device client (CLI-R01, CLI-R02)
  - Given an authenticated client, when it creates a client named Android Phone, then the response contains the private token once
  - Given the created client, when it authenticates with the private token, then requests resolve to the owning user
- `CLI-UC02` [P1] Client expires after inactivity (CLI-R03, CLI-R04, CLI-R09)
  - Given a client with inactivity expiry of 30 days and no activity for 31 days, when cleanup runs, then the client is deleted
  - Given a client with inactivity expiry of zero, when cleanup runs, then it is kept regardless of age
  - Given repeated requests within 5 minutes, when last_used is checked, then it is not rewritten each time
- `CLI-UC03` [P2] User elevates a client session temporarily (CLI-R06, CLI-R07)
  - Given an elevated session, when it elevates its own client for 2 hours, then elevated_until is extended accordingly
  - Given a client of another user, when elevation is attempted, then it returns 404
  - Given a non-elevated session, when it tries to delete a client, then it receives 403
- `CLI-UC04` [P2] User logs out and the device token dies (CLI-R05, CLI-R08)
  - Given a session client with an open websocket, when logout is called, then the connection is closed and the client record deleted
  - Given a login-created client, when inspected, then it is elevated for the default duration and expires after the cookie lifetime of inactivity

## messaging (MES) - Push message creation by applications, paged retrieval and deletion by users, and realtime delivery over websocket.
- **Message**: id, application_id, message, title, priority, extras, date
- States Message: created -> stored -> delivered -> deleted
- `MES-R01` Creating a message requires a non-empty message body; title, priority and extras are optional.
- `MES-R02` When authenticating with an application token the sending application is derived from the token and any appid in the body is ignored; otherwise appid is required and must reference an application owned by the authenticated user.
- `MES-R03` A blank or whitespace title falls back to the application name, and a missing priority falls back to the application's default priority.
- `MES-R04` The extras field is accepted only with an application/json content type and is stored as a JSON object using namespace::action keys.
- `MES-R05` A stored message carries the server-side creation timestamp and a monotonically increasing id.
- `MES-R06` Message listings return newest first and accept a limit between 1 and 200 defaulting to 100 plus a since cursor returning only ids below it; a next link is provided when more messages exist.
- `MES-R07` Users can list all messages across their applications or restrict to one owned application; foreign application ids return 404.
- `MES-R08` Single messages, all messages of an application, or all messages of the user can be deleted, always with ownership checks that return 404 for foreign resources.
- `MES-R09` The websocket stream endpoint requires client or user authentication and upgrades the connection; the server pings on the configured interval (45 s default) and drops connections that miss the pong deadline.
- `MES-R10` Every new message is pushed to all open stream connections of the owning user; each connection has a write buffer of 1 and a 2 s write deadline.
- `MES-R11` Websocket upgrades reject origins that are neither same-host nor in the configured allowed-origins list.
- `MES-R12` Deleting a user or a client closes their stream connections so pushes stop immediately.

**Stories:**
- `MES-UC01` [P1] Application pushes a notification (MES-R01, MES-R02, MES-R03, MES-R05)
  - Given a valid application token, when a message with body and title is posted, then it is stored with the application id and server timestamp and returned
  - Given a message without title or priority, when posted via the application token, then the title defaults to the application name and priority to its default
  - Given a client token instead of an application token, when posting without appid, then it is rejected; with an owned appid it succeeds
- `MES-UC02` [P1] Client receives messages in realtime (MES-R09, MES-R10, MES-R11)
  - Given an authenticated client with an open stream, when a message is created for its user, then the message JSON is written to the connection
  - Given a websocket request from a foreign origin, when upgrading, then the handshake is rejected
  - Given a client that stops ponging, when the deadline passes, then the connection is closed
- `MES-UC03` [P1] User reads missed messages with paging (MES-R06, MES-R07)
  - Given more than 100 stored messages, when the user lists messages, then the first page returns 100 with a next link carrying the since cursor
  - Given a since value, when listing, then only messages with lower ids are returned
  - Given another user's application id, when listing its messages, then it returns 404
- `MES-UC04` [P2] User cleans up messages (MES-R08, MES-R12)
  - Given a stored message, when the owning user deletes it by id, then it is removed
  - Given an application with messages, when the application is deleted, then all its messages are removed
  - Given a client with an open stream, when the client is deleted, then its connection is closed
- `MES-UC05` [P2] Application attaches structured extras (MES-R04)
  - Given a JSON request body with extras keys in namespace::action form, when the message is created, then extras are stored and returned as an object
  - Given a form-encoded request, when extras are supplied, then they are not accepted

## plugins (PLU) - Go-plugin extensions discovered from a directory, instantiated per user with their own token, internal application, config and storage.
- **PluginConf**: id, user_id, module_path, token, application_id, enabled, config, storage, created_at
- States PluginConf: registered -> enabled -> disabled -> deleted
- `PLU-R01` Plugins are discovered from the configured plugins directory at startup and each user gets a PluginConf per plugin module with a generated P-prefixed token.
- `PLU-R02` Listing plugins returns only the configurations owned by the requesting user, enriched with plugin metadata and declared capabilities.
- `PLU-R03` Enable and disable operate on the user's own PluginConf; operating on another user's plugin returns 404 and unknown or unloaded instances are rejected.
- `PLU-R04` Each plugin instance receives a dedicated internal application marked internal so it cannot be deleted through the application API.
- `PLU-R05` Plugin configuration and storage are persisted as JSON blobs per PluginConf and can be updated through the plugin API.
- `PLU-R06` Plugin custom routes live under the plugin id prefix and are served only while the plugin instance is enabled.
- `PLU-R07` Disabling a plugin stops routing new custom requests and message handling for that instance until re-enabled.
- `PLU-R08` Deleting a user removes all their plugin configurations and shuts down their plugin instances.

**Stories:**
- `PLU-UC01` [P1] User enables a plugin and it gets an identity (PLU-R01, PLU-R04, PLU-R03)
  - Given a plugin module in the plugins directory, when a user lists plugins, then a PluginConf exists for that user with a P-prefixed token and an internal application
  - Given the plugin's internal application id, when delete is attempted via the application API, then it is rejected as internal
  - Given another user's plugin id, when enable is attempted, then it returns 404
- `PLU-UC02` [P2] User toggles and configures a plugin (PLU-R03, PLU-R05, PLU-R07)
  - Given an enabled plugin, when disable is called, then the instance stops serving custom routes until enabled again
  - Given a plugin conf, when config and storage JSON are updated, then they persist and are returned on subsequent reads
- `PLU-UC03` [P3] Plugin pushes messages through its internal application (PLU-R04, PLU-R06)
  - Given an enabled plugin, when it creates a message with its token, then the message is stored under its internal application and pushed to the user's streams
  - Given a disabled plugin, when a custom route is called, then it is not served

## Non-functional
- `NF01` Passwords are stored as bcrypt hashes with a configurable cost (10 by default) and validated to be non-empty and at most 72 bytes.
- `NF05` Token last-used timestamps are updated at most once per 5 minutes to avoid a write per request.
- `NF02` Websocket connections send a ping every configured interval (45 s default) and terminate when the client misses the pong deadline.
- `NF03` Per-connection websocket write buffer holds 1 message and writes have a 2 s deadline, so a stalled consumer disconnects rather than accumulating.
- `NF04` Error responses use a uniform JSON error model with HTTP status codes (400 validation, 401 missing auth, 403 forbidden, 404 not found).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream gotify/server at commit f9b1bc6572545ab1aaec99c5d928d7708711233b on branch master.
- `A02` Quoted numbers are stock defaults (7-day cookie, 1 h elevation, 45 s stream ping); self-hosted deployments can override them via environment variables.
- `A03` MCP endpoint behavior is noted only at the level verified (requires application token, exposes message creation).

## Constraints
- **team**: gotify/server volunteer maintainers; small team reviewing community PRs
- **deadline**: na: self-hosted community project without a delivery deadline
- **budget_monthly**: na: open-source project without paid hosting budget
- **infra_allowed**: ['single binary with embedded SQLite', 'MySQL or PostgreSQL via GORM', 'reverse proxy terminating TLS', 'local plugin directory']
- **infra_forbidden**: ['Kubernetes operator or multi-node orchestration requirement', 'external message broker dependency', 'managed cloud database requirement']

## Technical plan
- **backend**: Go single binary (net/http REST API + gorilla/websocket stream) built with GORM
- **database**: GORM drivers for SQLite (default), MySQL and PostgreSQL selected by config
- **realtime**: per-user websocket broadcast with ping/pong keepalive and write deadlines
- **plugins**: in-process Go plugins via gotify/plugin-api loaded from a configured directory
- `D01` Run user plugins in-process through the Go plugin ABI with per-user PluginConf instances
  - because: PLU-R01 to PLU-R08 give each user an isolated plugin configuration and internal application without shipping a separate plugin runtime; keeps deployment to one binary (constraints.infra_allowed)
  - rejected: external plugin processes or a WASM sandbox runtime
  - accepted_loss: a crashing or misbehaving plugin can destabilize the whole server; isolation is per-config, not per-process
  - revisit_when: plugin trust boundaries require sandboxing or multi-tenant plugin hosting
- `D02` Persist all state through GORM with SQLite as the zero-config default and MySQL/PostgreSQL as alternatives
  - because: self-hosted single-node installs (constraints.infra_allowed) need a working out-of-box database; GORM abstracts the three supported drivers
  - rejected: requiring PostgreSQL or an external datastore
  - accepted_loss: driver-specific SQL differences must be handled per dialect; SQLite limits concurrent writers
  - revisit_when: a deployment target demands a database GORM does not support
- `D03` Deliver messages to clients over one websocket stream per user with a write buffer of 1 and a 2 s write deadline
  - because: NF02 and NF03 require bounded memory and prompt disconnect of stalled consumers; MES-R09 to MES-R12 define the lifecycle
  - rejected: unbounded per-connection queues or HTTP polling for new messages
  - accepted_loss: a temporarily slow client loses messages instead of buffering them
  - revisit_when: delivery guarantees beyond at-most-fast-push are required
- `D04` Authenticate with separate token types (user session, application token, client token, plugin token) plus a timed elevation window for sensitive endpoints
  - because: ACC rules and MES-R02/PLU-R04 let each identity class carry exactly the capabilities it needs; elevation gates admin operations
  - rejected: a single shared API key or OAuth-only model
  - accepted_loss: token leakage grants the issuing identity's full scope until expiry
  - revisit_when: fine-grained scopes or short-lived delegated tokens are needed

## Data model
- **User**: id, name, pass, admin, createdAt, oidc_id
- **Client**: id, name, token, user_id, elevated_until, expires_after_inactivity_seconds, expires_at, last_used, created_at
  - user_id -> User (many-to-one)
- **Application**: id, name, description, token, user_id, internal, image, defaultPriority, sortKey, createdAt, lastUsed
  - user_id -> User (many-to-one)
- **Message**: id, application_id, message, title, priority, extras, date
  - application_id -> Application (many-to-one)
- **PluginConf**: id, user_id, module_path, token, application_id, enabled, config, storage, created_at
  - user_id -> User (many-to-one)
  - application_id -> Application (many-to-one)

## Contracts
- Contract `application_message_ingest` [http] applications -> messaging (MES-R01, MES-R02, MES-R03, MES-R04, MES-R05)
  - idempotency: na: each POST creates a new message; duplicates are the caller's responsibility
- Contract `websocket_message_delivery` [event] messaging -> clients (MES-R09, MES-R10, MES-R11, MES-R12)
  - idempotency: at-least-once per open connection; reconnecting clients re-page history via the since cursor (MES-R06)
  - on_failure: stalled consumers are disconnected by the 2 s write deadline (NF03); missed messages are recovered by paging
- Contract `plugin_message_ingest` [http] plugins -> messaging (PLU-R04, PLU-R06, PLU-R07, MES-R02)
  - idempotency: na: plugin posts behave like application posts; no dedup

---
Gate status: OK
