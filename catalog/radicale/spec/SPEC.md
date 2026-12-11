# Spec (generated; do not edit)

**Self-hosted CalDAV/CardDAV server storing calendars and address books as files on disk, with pluggable authentication, per-path rights and shareable collections.**  (size M)

**Users:** dav_client: CalDAV/CardDAV client or the bundled web UI acting on behalf of an authenticated principal; anonymous: Unauthenticated client that may only attempt login and read permitted public views; operator: Server administrator who configures plugins, storage folder and sharing backends

**Scope:** DAV protocol handling: PROPFIND, PROPPATCH, REPORT, PUT, GET, HEAD, DELETE, MKCOL, MKCALENDAR, MOVE, OPTIONS and POST, plus well-known discovery redirects; collection storage on the filesystem: principals, collection tags (VCALENDAR, VADDRESSBOOK, VSUBSCRIBED), member items, metadata props, etags and sync tokens; authentication, group and rights plugin model with per-path permission letters; collection sharing by map and by token, including the management API and property overlays; change-notification hooks (email, RabbitMQ) fired on item and collection deletes and member uploads; free/busy views and the optional bundled web UI

**Out of scope:** payment, billing and subscription features (none exist); multi-tenant organizations; principals are flat user names, not tenants; implementation details of each auth backend (LDAP schema, IMAP folders, OAuth2 provider flows); the internal web UI screens and their JavaScript behavior beyond served responses; custom third-party plugins; only the built-in plugin types are specified

## dav-protocol (DAV) - HTTP request handling for the DAV server - path sanitization, authentication handshake, method dispatch, discovery redirects, free/busy views and response encoding.
- **DavRequest**: method, path, headers, body
- **DavResponse**: status, headers, body
- `DAV-R01` Every request path is sanitized before dispatch; paths failing the configured validation mode are rejected before any method handler runs.
- `DAV-R02` /.well-known/caldav and /.well-known/carddav redirect with 301 to the base prefix; any other /.well-known path returns 404, and both happen before authentication.
- `DAV-R03` HEAD executes the GET handler and returns no body; OPTIONS advertises the supported DAV methods.
- `DAV-R04` An HTTP method without a handler returns 405.
- `DAV-R05` An authenticated request whose principal does not yet exist is authorized for its path before dispatch; rights containing W trigger principal creation.
- `DAV-R06` Requests without credentials run handlers as anonymous, except free/busy views which only allow GET and HEAD for anonymous callers.
- `DAV-R07` A denied anonymous request returns 401 with a Basic WWW-Authenticate realm, except paths under /.token and externally-authenticated requests which stay 403.
- `DAV-R08` A failed login sleeps a randomized delay between 0.5x and 1.5x the configured auth delay.
- `DAV-R09` A request body longer than the configured max content length returns 413 on the built-in and cheroot servers, or 400 from the hypercorn wrapper.
- `DAV-R10` Response bodies are gzip or zstd compressed only when Accept-Encoding contains the exact token; partial matches like 'gzip;q=1.0' do not trigger compression.
- `DAV-R11` MKCOL creates a plain collection and MKCALENDAR creates a calendar collection; both fail when the path already exists as a share token or mapped path.
- `DAV-R12` REPORT supports calendar-query, free-busy-query and sync-collection; sync-collection is rejected on collections that are not VCALENDAR or VADDRESSBOOK.
- `DAV-R13` GET and HEAD with view=freebusy return busy-only VEVENT summaries without event details; the vfreebusy format returns a single VFREEBUSY component.
- `DAV-R14` GET of the root redirects to the web UI path; with web type none, /.web answers a plain 'Radicale works!' text.

**Stories:**
- `DAV-UC01` [P1] DAV client discovers and reads a calendar collection (DAV-R02, DAV-R03, DAV-R06, DAV-R12)
  - Given an unauthenticated client, when it requests /.well-known/caldav, then it receives a 301 redirect to the DAV root
  - Given a client authenticated as a user, when it PROPFINDs a calendar collection, then it receives the collection and member properties
- `DAV-UC02` [P1] DAV client synchronizes a collection with a sync token (DAV-R12, DAV-R13)
  - Given a client holding a sync token, when it sends a sync-collection REPORT, then only changed hrefs are returned
  - Given a sync-collection REPORT on a calendar or address book, when it runs, then it is processed; on any other collection type it is rejected
- `DAV-UC03` [P2] Client uploads or modifies calendar items (DAV-R04, DAV-R09, DAV-R10)
  - Given a PUT body within the size limit, when the client uploads an .ics item, then it is stored and an ETag is returned
  - Given a body exceeding max content length, when it is sent to the builtin server, then 413 is returned

## collections (COL) - Filesystem-backed storage of principals, collections and items - tags, props, etags, sync tokens, atomic writes, locks and collection operations.
- **Principal**: path, collections
- **Collection**: path, tag, props, etag
- **Item**: href, etag, uid, component
- `COL-R01` A collection path is 'user/name' where the owner is the first segment; a single-segment path is a principal and the empty path is the root.
- `COL-R02` A collection's tag property in .Radicale.props is VCALENDAR, VADDRESSBOOK or VSUBSCRIBED; any other value is rejected.
- `COL-R03` Member files live inside the collection directory; a whole-collection PUT names files from item UIDs with .ics or .vcf suffix while a member PUT uses the URL basename.
- `COL-R04` An item's etag is a quoted SHA-256 of its serialized content and a collection's etag is a quoted SHA-256 over member hrefs, member etags and sorted metadata.
- `COL-R05` Collection writes hold an exclusive lock file while reads hold a shared lock; member uploads write through a temporary directory and rename atomically.
- `COL-R06` A whole-collection PUT copies X-WR-CALNAME and X-WR-CALDESC into displayname and calendar-description props only for VCALENDAR collections with a non-empty value.
- `COL-R07` A sync-collection REPORT with an empty token returns all member hrefs, a matching stored token returns changed hrefs and an unknown or malformed token fails.
- `COL-R08` With strict preconditions enabled, a PUT on an existing collection or item without an If-Match header is rejected.
- `COL-R09` Appending a member whose UID already exists returns 409; a member PUT body must contain exactly one component.
- `COL-R10` MOVE renames an item or collection within storage; collection moves through a share mapping are rejected (see sharing rules).
- `COL-R11` DELETE removes a single member file or a whole collection directory recursively.
- `COL-R12` When skip_broken_item is enabled, members that fail to parse are omitted from listings instead of failing the whole discovery.
- `COL-R13` A newly created principal automatically receives the configured predefined collections.
- `COL-R14` PROPPATCH updates collection props subject to the 'l' (locked properties) permission letter.

**Stories:**
- `COL-UC01` [P1] Client creates a calendar collection and uploads events (COL-R02, COL-R03, COL-R05, COL-R09)
  - Given a user without a calendar collection, when the client sends MKCALENDAR, then a VCALENDAR-tagged collection is created
  - Given a collection PUT containing several VEVENTs, when it succeeds, then each item is stored under a UID-derived filename
- `COL-UC02` [P1] Client synchronizes collection changes incrementally (COL-R04, COL-R07)
  - Given a client with no sync token, when it runs sync-collection REPORT, then every current member href is returned
  - Given a stored token matching current state, when sync runs again, then no changes are returned
- `COL-UC03` [P2] Client edits collection metadata and properties (COL-R06, COL-R14)
  - Given a VCALENDAR collection, when a whole-collection PUT carries X-WR-CALNAME, then the displayname prop is updated
  - Given a collection whose props are locked by rights, when PROPPATCH arrives, then the write is denied

## access (ACC) - Authentication backends, group resolution, principal auto-creation and the rights-letter model that authorizes each DAV path.
- **Principal**: username, groups, auth_type
- **RightsGrant**: path, letters
- `ACC-R01` Built-in auth types are none, denyall, remote_user, http_remote_user, http_x_remote_user, htpasswd, imap, dovecot, ldap, oauth2 and pam.
- `ACC-R02` denyall rejects every login and none returns the supplied username unchanged; both are logged as warnings at startup.
- `ACC-R03` An empty username is rejected before reaching the backend; ldap, pam, imap, oauth2 and dovecot additionally reject empty passwords.
- `ACC-R04` A successful login returns the username, a group set and the auth type as info; the login cache applies only to dovecot, ldap, htpasswd, imap, oauth2 and pam and is off by default.
- `ACC-R05` The first authenticated request for a user whose rights include W auto-creates the principal and then its configured predefined collections.
- `ACC-R06` Built-in rights backends are authenticated, owner_only, owner_write and from_file; a custom rights file assigns letter strings per path.
- `ACC-R07` Permission letters cover read (R, r, i, f), write (W, w), delete (D, d), overwrite (O, o), sharing (T, t, M, m, S, G, g), properties (P, p, E, e, l) plus the u/U group flags.
- `ACC-R08` owner_only grants full rights only to the collection owner while owner_write gives other authenticated users read-only access.
- `ACC-R09` With auth type none the user check is disabled and every caller is treated as the owner; built-in backends then grant owner letters on root, principal and collection paths.
- `ACC-R10` Group resolution types are none, from_auth (requires ldap or pam) and htgroup, which reads an Apache-style group file and replaces the auth-provided groups.
- `ACC-R11` Item-level access inherits the parent collection's permission letters; a path deeper than one slash returns no letters from the built-in root/principal/collection checks.
- `ACC-R12` remote_user, http_remote_user and http_x_remote_user trust the configured header or REMOTE_USER and never read HTTP Basic credentials.
- `ACC-R13` A username failing safety validation produces 403 and skips the method handler; paths under /.token stay 403 even for anonymous users.

**Stories:**
- `ACC-UC01` [P1] Authenticated user accesses own collections (ACC-R04, ACC-R05, ACC-R08)
  - Given valid credentials, when the user first requests their principal, then the principal and predefined collections are created and access is granted
  - Given another authenticated user, when they request the first user's collection under owner_write rights, then they get read-only access
- `ACC-UC02` [P1] Anonymous client is rejected or limited (ACC-R02, ACC-R07, ACC-R13)
  - Given denyall auth, when any login is attempted, then it fails
  - Given an anonymous request to a protected collection, when rights return no letters, then the response is 401 with a Basic challenge
- `ACC-UC03` [P2] Reverse proxy supplies identity (ACC-R12)
  - Given http_remote_user auth behind a proxy, when the header names a user, then that user is authenticated without a password

## sharing (SHR) - Collection sharing by map and by token - share rows, enable and visibility flags, property overlays, group/realm placeholders, the management API and token free/busy views.
- **Share**: share_type, path_or_token, path_mapped, owner, user, permissions, enabled_by_owner, enabled_by_user, hidden_by_owner, hidden_by_user, properties, actions
- **ShareStore**: backend, location
- `SHR-R01` Two share types exist - map shares bind a collection path to another authenticated user and token shares expose a collection at /.token/<token> without login.
- `SHR-R02` Share configuration is stored by a pluggable backend - a single CSV file or one pickled file per share - selected by the sharing type option.
- `SHR-R03` A share is usable only when both EnabledByOwner and EnabledByUser are true; owner and user must each enable it.
- `SHR-R04` A share appears in PROPFIND listings only when neither HiddenByOwner nor HiddenByUser is set.
- `SHR-R05` A map share request replaces the path with PathMapped and the user with Owner, then filters returned permissions by the share's Permissions letters.
- `SHR-R06` A token share request looks up /.token/<token>; a missing, disabled or unknown token returns 401.
- `SHR-R07` Share-by-group and share-by-realm rows use placeholder users (colon-prefixed groups, at-prefixed realm) resolved per request, and a dedicated user share wins over them for the same path.
- `SHR-R08` The bday conversion exposes a VADDRESSBOOK as a read-only VCALENDAR containing one event per entry with a BDAY property.
- `SHR-R09` When permitted, whitelisted overlay properties from the share row are merged into PROPFIND responses and adjustable via PROPPATCH.
- `SHR-R10` DELETE of a collection that still has map or token shares pointing at it is rejected, and MOVE with a share-resolved source or destination is rejected.
- `SHR-R11` A token share can serve a free/busy view at plain GET/HEAD when its Actions config forces view=freebusy, returning busy-only events when permissions include r or f.
- `SHR-R12` The management API accepts POST /.sharing/v1/<ShareType>/<Hook> calls to create and update shares; rights letters M, m, S, G, g control map creation and T, t control token creation.
- `SHR-R13` MKCOL and MKCALENDAR verify the requested path is not already a PathOrToken in the share store before creating the collection.
- `SHR-R14` Share-by-group and share-by-realm rows do not support hidden flags or property overlays.

**Stories:**
- `SHR-UC01` [P1] Owner shares a calendar read-only with another user by map (SHR-R01, SHR-R03, SHR-R05, SHR-R12)
  - Given an owner creates a map share, when both sides enable it, then the target user sees the collection with filtered permissions
  - Given a map share still pending user enable, when the target user lists collections, then it does not appear
- `SHR-UC02` [P1] Owner publishes a calendar via token link (SHR-R01, SHR-R06, SHR-R11)
  - Given a token share with read permission, when an unauthenticated client GETs /.token/<token>, then the collection is served
  - Given the token's Actions force a freebusy view, when GET is called without a query, then busy-only events are returned
- `SHR-UC03` [P2] Group-wide share resolved per member (SHR-R07, SHR-R14)
  - Given a share-by-group row, when each group member requests the path, then it resolves to the owner's collection with the share permissions
  - Given a dedicated user share for the same path, when that user requests it, then the user share takes precedence

## hooks (HK) - Change-notification hooks fired on storage mutations - email and RabbitMQ backends, their enable conditions and the fallback to the none hook.
- **HookConfig**: type, smtp_server, rabbitmq_endpoint, dry_run
- `HK-R01` Built-in hook types are none, email and rabbitmq; a hook that fails to import or construct at startup falls back to none with a logged warning while the server continues.
- `HK-R02` Deleting a collection notifies once per member item inside the storage write lock, after the storage change; deleting an empty collection sends no notification.
- `HK-R03` Deleting a single member notifies for that member; a member PUT notifies only after a successful upload while a whole-collection PUT never notifies.
- `HK-R04` A PROPPATCH notifies only when the request body parsed as XML.
- `HK-R05` The email hook is enabled whenever the SMTP server option is set and sends notifications only for calendar items.
- `HK-R06` The RabbitMQ hook publishes the notification item as JSON to the configured queue; dry-run mode logs the payload without publishing, and channel errors trigger one reconnect attempt.
- `HK-R07` The hook runs inside the storage write lock after the storage mutation succeeds and does not run when the locked block raises.

**Stories:**
- `HK-UC01` [P1] Deletion of calendar events triggers notifications (HK-R02, HK-R03, HK-R07)
  - Given a collection with three events, when the collection is deleted, then three item notifications are sent inside the write lock
  - Given a single-event DELETE fails mid-write, when the error propagates, then no notification is sent
- `HK-UC02` [P2] Operator configures RabbitMQ notifications (HK-R01, HK-R06)
  - Given a rabbitmq endpoint configured, when an item is deleted, then a JSON notification is published to the queue
  - Given a hook module that fails to load, when the server starts, then it runs with the none hook

## Non-functional
- `NF01` All persistent data lives on the filesystem under the configured storage folder; there is no database server.
- `NF02` Item and collection etags are quoted SHA-256 digests; sync tokens are SHA-256 hashes of member href plus history etag.
- `NF03` Collection writes take an exclusive .Radicale.lock file lock; reads take a shared lock.
- `NF04` Failed authentications sleep a randomized delay of 0.5x to 1.5x the configured auth delay.
- `NF05` Request paths are sanitized before dispatch and unsafe segments are rejected.
- `NF06` Member and metadata writes are atomic via a temporary directory and rename.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream Kozea/Radicale at commit 644aa3db3080febd390cba75bb64fc0ea9d3b4f1 on branch master.
- `A02` Only built-in plugin types are specified; custom plugin modules are out of scope.
- `A03` HTTP status codes and DAV semantics follow RFC 4918/6638/4791 as implemented upstream.

## Constraints
- **team**: na: upstream open-source project (Kozea/Radicale); no delivery team
- **deadline**: na: upstream open-source project; no delivery deadline
- **budget_monthly**: na: upstream open-source project; no hosting budget
- **infra_allowed**: ['any WSGI server (cheroot, hypercorn, waitress) or the built-in server', 'a writable filesystem folder as the only persistent store (NF01)', 'optional LDAP, IMAP/Dovecot, htpasswd, PAM or OAuth2 auth backends', 'optional SMTP server for the email hook and RabbitMQ for the queue hook']
- **infra_forbidden**: ['external database servers; all persistent data must stay on the filesystem', 'object storage or network filesystems as the collection store']

## Technical plan
- **language**: Python 3
- **server**: WSGI server (cheroot, hypercorn or waitress) or the built-in server via radicale.wsgi
- **storage**: filesystem under a configured folder; .Radicale.props metadata, lock files, atomic rename writes
- **auth**: pluggable backends: none, denyall, htpasswd, ldap, imap, dovecot, pam, oauth2, remote_user variants
- **rights**: pluggable rights backends (authenticated, owner_only, owner_write, from_file) with per-path letters
- **hooks**: email hook over SMTP and RabbitMQ hook publishing JSON notifications
- **sharing**: CSV file or one pickled file per share as share-store backends
- `D01` Store all persistent data as files under a single configured storage folder with no database server.
  - because: NF01 fixes filesystem-only persistence and constraints.infra_forbidden bans external databases.
  - rejected: A SQL or NoSQL database backend for principals, collections and shares
  - accepted_loss: No ad-hoc queries; collection listings scan directories and lock files serialize writers (NF03).
  - revisit_when: If a deployment ever needs multi-node shared storage or SQL reporting.
- `D02` Implement auth, rights, groups, hooks and sharing as pluggable backends selected by configuration.
  - because: ACC-R01 and ACC-R06 enumerate the built-in backends; the operator picks per deployment within constraints.infra_allowed.
  - rejected: A single hardcoded authentication and rights mechanism
  - accepted_loss: Every backend combination must be exercised by the test matrix.
  - revisit_when: If one backend becomes dominant enough to inline.
- `D03` Serve CalDAV/CardDAV semantics directly over HTTP with a thin WSGI app instead of a third-party DAV framework.
  - because: DAV-R01 through DAV-R14 implement RFC 4918/6638/4791 behavior including locks, sync tokens and free/busy; a thin stack matches NF05/NF06.
  - rejected: Adopting a full-featured CalDAV framework
  - accepted_loss: Protocol edge cases are maintained in-house.
  - revisit_when: If RFC coverage requirements grow beyond the current method set.

## Data model
- **Principal**: username, groups, auth_type, path, collections
  - path -> Collection (one-to-many)
- **RightsGrant**: path, letters
  - path -> Collection (many-to-one)
- **Collection**: path, tag, props, etag
  - path -> Principal (many-to-one)
  - href -> Item (one-to-many)
  - path_mapped -> Share (one-to-many)
- **Item**: href, etag, uid, component
  - href -> Collection (many-to-one)
- **DavRequest**: method, path, headers, body
- **DavResponse**: status, headers, body
- **HookConfig**: type, smtp_server, rabbitmq_endpoint, dry_run
- **Share**: share_type, path_or_token, path_mapped, owner, user, permissions, enabled_by_owner, enabled_by_user, hidden_by_owner, hidden_by_user, properties, actions
  - owner -> Principal (many-to-one)
  - user -> Principal (many-to-one)
  - path_mapped -> Collection (many-to-one)
- **ShareStore**: backend, location
  - location -> Share (one-to-many)

## Contracts
- Contract `dav-endpoint` [http] dav-protocol -> CalDAV/CardDAV clients (DAV-R01, DAV-R02, DAV-R03, DAV-R05, DAV-R11, DAV-R12)
  - idempotency: DAV methods are safe per RFC semantics; PUT/DELETE are idempotent by href (DAV-R03, COL-R09)
- Contract `request-dispatch` [http] dav-protocol -> collections -> access -> sharing (DAV-R05, DAV-R06, ACC-R11, SHR-R05, SHR-R06)
  - idempotency: Dispatch is read-only until the handler mutates storage under lock (COL-R05)
- Contract `auth-backends` [http] access -> LDAP server -> IMAP server -> OAuth2 provider (ACC-R01, ACC-R03, ACC-R04, ACC-R12)
  - idempotency: Login checks are cached per backend; failed logins add randomized delay (ACC-R04, DAV-R08)
- Contract `change-notifications` [event] collections -> RabbitMQ broker -> SMTP server (HK-R01, HK-R02, HK-R03, HK-R05, HK-R06, HK-R07)
  - idempotency: One notification per deleted member/collection; dry-run mode logs without publishing (HK-R02, HK-R06)
  - on_failure: Hook failures fall back to the none hook with a logged warning; storage writes are not rolled back (HK-R01, HK-R07)
- Contract `sharing-management` [http] sharing -> CalDAV/CardDAV clients (SHR-R01, SHR-R03, SHR-R12, SHR-R13)
  - idempotency: Share create/update via /.sharing/v1 is gated by rights letters M/m/S/G/g and T/t (SHR-R12)
- Contract `web-ui` [screen] dav-protocol -> Web UI (DAV-R14)

---
Gate status: OK
