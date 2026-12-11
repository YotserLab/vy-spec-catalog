# Spec (generated; do not edit)

**Self-hosted GPS tracking server ingesting positions from many device protocols, deriving events and notifications, and exposing a REST API.**  (size L)

**Users:** admin: Full-access administrator who manages users, devices, permissions and server settings; manager: User with userLimit > 0 who can manage a restricted set of users, devices and permissions; user: Regular user who can see only objects shared with them via permission pairs; service: Machine account authenticating with a bearer token for API or device-forwarding integrations

**Scope:** User accounts, authentication (password, LDAP, OIDC) and permission model; Device registry, groups, statuses and online/offline tracking; Position ingestion via protocol decoders, normalization, storage and API; Geofences and derived events (motion, ignition, overspeed, fuel, alarms, maintenance); Notifications to external channels and device commands (direct and queued); Reports (summary, route, stops, trips, events, geofences), calendars, drivers, orders, points

**Out of scope:** The web client UI itself (shipped as a separate frontend); Protocol-specific command encoders for every vendor (only the abstraction is specced); OSM map rendering and tile serving; Mobile apps that consume the API

## accounts (ACC) - User accounts, authentication methods, sessions, permissions and restriction flags that control who can see and change what.
- **User**: id, name, login, email, phone, administrator, manager, readonly, disabled, deviceLimit, userLimit, deviceReadonly, limitCommands, disableReports, fixedEmail, temporary, expirationTime, totpKey, map
- **Server**: id, registration, readonly, deviceReadonly, limitCommands, disableReports, fixedEmail, forceSettings
- **Session**: userId, token, expiration
- States User: active -> disabled | expired
- States Session: issued -> revoked | expired
- `ACC-R01` Login and email are normalized to lowercase and trimmed before storage and lookup.
- `ACC-R02` Password login succeeds only when the stored password hash matches; LDAP and OpenID Connect act as alternative identity providers configured per server.
- `ACC-R03` When a user has a TOTP key configured, login requires a valid one-time code or a CodeRequiredException is raised.
- `ACC-R04` Disabled users and users whose expirationTime has passed cannot log in.
- `ACC-R05` Server registration setting allows unauthenticated self-registration only as a regular non-administrator user.
- `ACC-R06` Administrators bypass all permission and restriction checks; non-administrators see only objects reachable through permission pairs.
- `ACC-R07` A permission is a pair (owner class+id -> property class+id); object access requires a matching pair for the requesting user.
- `ACC-R08` A manager is a non-admin user with userLimit greater than zero and can only touch users and objects covered by granted permissions.
- `ACC-R09` Only administrators can change administrator, temporary, deviceLimit, userLimit or login fields on a user.
- `ACC-R10` Changing readonly, disabled, deviceReadonly, limitCommands, disableReports or fixedEmail on another user requires admin or manager rights over that user.
- `ACC-R11` A non-admin cannot edit users when the server or their own readonly flag is set, cannot add devices when deviceLimit is zero, and cannot exceed their deviceLimit.
- `ACC-R12` Sending a command is denied for non-admins when the server or user limitCommands flag is set.
- `ACC-R13` Reports are denied for non-admins when the server or user disableReports flag is set.
- `ACC-R14` Sessions are bearer tokens with configurable lifetime; tokens can be listed and revoked individually or all at once.
- `ACC-R15` OpenID Connect can auto-provision users on first login; only members of the configured admin group receive administrator rights, and unknown users are rejected unless registration is enabled.

**Stories:**
- `ACC-UC01` [P1] Administrator creates a regular user and shares selected devices with them (ACC-R01, ACC-R06, ACC-R07)
  - Given an admin session, when a user is created with login and shared devices via permission pairs, then the user logs in and sees only the shared devices.
- `ACC-UC02` [P1] User logs in with password and TOTP second factor (ACC-R03, ACC-R04)
  - Given a user with totpKey configured, when login is attempted without a valid code, then a CodeRequiredException is returned.
- `ACC-UC03` [P2] Manager creates a limited user within granted permissions (ACC-R08, ACC-R09, ACC-R10)
  - Given a manager with userLimit, when creating a user, then admin-only fields cannot be set and only permitted objects are assignable.
- `ACC-UC04` [P2] Administrator revokes an active session token (ACC-R14)
  - Given an issued token, when it is revoked, then subsequent requests with it are rejected.

## devices (DEV) - Device registry: unique identifiers, online/offline/unknown status lifecycle, groups, linked devices, attributes and images.
- **Device**: id, uniqueId, name, status, groupId, calendarId, positionId, disabled, expirationTime, attributes
- **Group**: id, name
- **LinkedDevice**: id, deviceId, uniqueId, linkedDeviceId, attributes
- States Device: online -> unknown -> offline
- `DEV-R01` A device uniqueId is trimmed on assignment and rejected when it contains a slash or backslash or equals dot or dot-dot.
- `DEV-R02` Devices have three statuses - online, unknown and offline - defaulting to offline when never reported.
- `DEV-R03` When a device session disconnects its status becomes offline; when no data arrives within the configured status timeout (default 600 seconds) a silent device moves to unknown.
- `DEV-R04` A device belongs to at most one group; assigning or changing a group requires permission on that group.
- `DEV-R05` A device can carry a calendarId which schedules when the device is active; changing it requires permission on the calendar.
- `DEV-R06` A device can be disabled, which blocks its use the same way a disabled user is blocked.
- `DEV-R07` Each device stores a key-value attribute map; device attributes are merged into every position it reports.
- `DEV-R08` A device can have a linked device relationship so that one physical unit exposes multiple logical identifiers sharing the parent's data.
- `DEV-R09` Device icons and images can be uploaded and are served back through the API as image resources.
- `DEV-R10` Non-admin users can only add devices while their deviceLimit is greater than zero and they have not reached it.
- `DEV-R11` Deleting a device removes it together with its positions, events, notifications and commands cascade-wise.
- `DEV-R12` Device accumulators (odometer, engine hours) are computed server-side and exposed per device.

**Stories:**
- `DEV-UC01` [P1] Admin registers a GPS tracker and sees it come online (DEV-R01, DEV-R02, DEV-R03)
  - Given a valid uniqueId, when the device sends its first position, then its status becomes online and subsequent silence moves it to unknown then offline.
- `DEV-UC02` [P1] User lists only the devices shared with them (DEV-R04, DEV-R10)
  - Given permission pairs linking a user to two devices, when the user queries devices, then only those two are returned.
- `DEV-UC03` [P2] Admin assigns devices to a group for bulk commands (DEV-R04)
  - Given a group and permitted devices, when a command is sent to the group, then every accessible device in it receives the command.

## positions (POS) - Position ingestion pipeline: protocol decoding, attribute normalization, filtering, storage, history queries and exports.
- **Position**: id, deviceId, protocol, deviceTime, fixTime, serverTime, latitude, longitude, altitude, speed, course, accuracy, attributes, address, archived, business
- States Position: received -> processed -> stored | filtered | archived
- `POS-R01` Positions arrive through protocol-specific decoders on TCP/UDP/HTTP ports and are matched to devices by uniqueId.
- `POS-R02` Every decoded position passes a fixed handler chain covering time fixing, attribute copying, distance computation, outdated filtering, optional geocoding and geolocation, geofence checks, event generation and persistence.
- `POS-R03` Each stored position keeps deviceTime, fixTime and serverTime; fixTime falls back to server time when the device timestamp is missing or invalid.
- `POS-R04` Position attributes are a flat key-value map covering dozens of standard keys (odometer, fuel, ignition, alarm, battery, operator, driver id and prefixed ADC/IO/temp values).
- `POS-R05` Positions flagged with the business attribute are stored with the business flag set for separate accounting and reporting.
- `POS-R06` Positions older than the configured outdated threshold are filtered out instead of being stored.
- `POS-R07` The latest position per device is cached and served to the map client; full history is queried paginated by device and time range.
- `POS-R08` Positions can be exported per device or group as KML/KMZ, GPX or CSV within a date range.
- `POS-R09` When forward configuration is enabled, each processed position or event is sent to an external URL, MQTT topic or exchange.
- `POS-R10` Optional geocoder and geolocation providers enrich positions with addresses and cell-tower/Wi-Fi location only when enabled on the server.
- `POS-R11` Positions carrying the archive attribute denote records backfilled from device memory rather than the live stream.

**Stories:**
- `POS-UC01` [P1] GPS device streams positions that are stored and visible on the map (POS-R01, POS-R02, POS-R03, POS-R07)
  - Given a registered device sending valid frames, when positions are decoded, then each is enriched, stored and the latest position endpoint returns it.
- `POS-UC02` [P1] User reviews a device position history for a date range (POS-R07, POS-R08)
  - Given positions stored for a device, when the user queries a time range, then only positions inside the range are returned.
- `POS-UC03` [P2] Admin exports a trip as GPX file (POS-R08)
  - Given a device and date range, when GPX export is requested, then a downloadable file with the track points is produced.

## geofences (GEO) - Named geographic areas (circles or polygons) with attributes, linked calendars and enter/exit/crossed event detection.
- **Geofence**: id, name, description, area, geometry, calendarId, attributes
- `GEO-R01` A geofence is defined by a human-readable area text plus a structured geometry of either a circle (center point and radius in meters) or a polygon of coordinates.
- `GEO-R02` Geofences store a key-value attribute map, including calculatedAttributes that drive speed limits and event attributes.
- `GEO-R03` When a position enters a geofence an geofenceEnter event is generated; leaving generates geofenceExit; crossing a boundary between two geofences generates geofenceCrossed.
- `GEO-R04` A geofence can be linked to a calendar so it only evaluates events during scheduled periods.
- `GEO-R05` The geofence report computes per-geofence time-inside and visit counts from enter and exit events within a date range.
- `GEO-R06` Geofence evaluation runs inside the position processing pipeline, so events and notifications fire in near real time.
- `GEO-R07` Non-admin users can only create or edit geofences while not subject to the server or user readonly flags.

**Stories:**
- `GEO-UC01` [P1] Admin draws a circular geofence around a depot (GEO-R01, GEO-R02)
  - Given center coordinates and radius, when the geofence is saved, then it is stored with its geometry and attributes.
- `GEO-UC02` [P1] Device crossing the geofence boundary produces enter and exit events (GEO-R03, GEO-R06)
  - Given a device approaching the geofence, when its position crosses the boundary inward, then a geofenceEnter event is generated and stored.
- `GEO-UC03` [P2] Manager reviews time spent inside a geofence over a week (GEO-R05)
  - Given enter and exit events, when the geofence report runs for the week, then per-geofence durations are returned.

## events (EVT) - Derived events generated from positions and device state changes, stored and queryable for notifications and reports.
- **Event**: id, type, deviceId, positionId, geofenceId, eventTime, attributes
- `EVT-R01` Every event carries a type, deviceId, optional positionId, optional geofenceId, eventTime and a key-value attribute map.
- `EVT-R02` Device connection status changes generate deviceOnline, deviceUnknown, deviceOffline and deviceInactive events when status events are enabled.
- `EVT-R03` Motion detection generates deviceMoving and deviceStopped events using a configurable speed threshold.
- `EVT-R04` Speed above the configured limit generates deviceOverspeed events, using position speed-limit attributes or calculated geofence attributes when available.
- `EVT-R05` Significant fuel attribute decreases and increases generate deviceFuelDrop and deviceFuelIncrease events.
- `EVT-R06` Ignition attribute transitions generate ignitionOn and ignitionOff events.
- `EVT-R07` A position alarm attribute generates an alarm event whose alarm subtype is preserved in attributes.
- `EVT-R08` Reaching a maintenance interval generates a maintenance event tied to the maintenance record.
- `EVT-R09` A change in the driver identifier attribute generates a driverChanged event.
- `EVT-R10` Commands that cannot be delivered immediately generate a queuedCommandSent event when eventually sent.
- `EVT-R11` Events are queryable through the API filtered by device, group, type list, alarms flag and date range, and are the input for event reports.
- `EVT-R12` Duplicate alert suppression can be enabled so repeated identical alarms within a window do not create new events.

**Stories:**
- `EVT-UC01` [P1] System records a geofence entry as a queryable event (EVT-R01, EVT-R11)
  - Given a device crossing a geofence, when the event is generated, then it appears in the events API with type geofenceEnter and the geofenceId.
- `EVT-UC02` [P1] User filters events by type and date range (EVT-R11)
  - Given stored events, when the user queries deviceOverspeed events for a period, then only matching events are returned.
- `EVT-UC03` [P2] Notification fires on ignitionOn events (EVT-R06)
  - Given a notification bound to ignitionOn, when a position reports ignition true after false, then the event triggers notification delivery.

## notifications (NTF) - Notification rules binding event types and devices to delivery channels (mail, SMS, push, messengers) with schedules and optional commands.
- **Notification**: id, type, notificators, attributes, always, calendarId, commandId
- `NTF-R01` A notification binds an event type to one or more delivery channels listed as a comma-separated set of notificator names.
- `NTF-R02` Supported channels include mail, sms, web push, firebase, telegram, pushover, whatsapp, traccar and command-based notification.
- `NTF-R03` A notification applies only to the devices it is permitted on, unless its always flag makes it apply to every device visible to the recipient users.
- `NTF-R04` Alarm-type events additionally filter notifications by an alarms attribute listing the accepted alarm subtypes.
- `NTF-R05` A notification can restrict itself to specific geofences via a geofenceIds attribute matched against the event geofence.
- `NTF-R06` A notification linked to a calendar only fires while the event time falls inside a scheduled period of that calendar.
- `NTF-R07` A notification can reference a commandId so a device command is issued together with or instead of the alert.
- `NTF-R08` Notification attributes customize message content, template variables and channel-specific options such as phone numbers or chat ids.
- `NTF-R09` Events older than the configured time threshold skip notification delivery entirely.
- `NTF-R10` Recipients are the users permitted on both the notification and the event device; disabled or explicitly blocked users receive nothing.
- `NTF-R11` A test notification endpoint lets an administrator verify a channel configuration before enabling real rules.

**Stories:**
- `NTF-UC01` [P1] Admin configures email alert on deviceOffline for a device group (NTF-R01, NTF-R03, NTF-R10)
  - Given a notification of type deviceOffline with mail channel on permitted devices, when the event fires, then permitted non-disabled users receive an email.
- `NTF-UC02` [P2] Alarm notification only for SOS subtype (NTF-R04)
  - Given a notification with alarms attribute sos, when a vibration alarm event fires, then no notification is sent; an sos alarm triggers it.
- `NTF-UC03` [P2] Scheduled notification only during working hours (NTF-R06)
  - Given a notification linked to a calendar covering business hours, when an event fires at night, then no notification is delivered.

## commands (CMD) - Device commands: typed command catalog, direct and queued delivery, group fan-out, results and restrictions.
- **Command**: id, type, deviceId, description, attributes, textChannel
- **QueuedCommand**: id, commandId, deviceId, sendAfter
- States QueuedCommand: queued -> sent
- `CMD-R01` Commands have a fixed catalog of types (position request, engine stop/resume, alarm arm/disarm, reboot, factory reset, output control, custom, SMS/USSD, photo request and more).
- `CMD-R02` Each command type declares whether it travels over the text channel or the data channel, and the server filters the catalog by what the device protocol supports.
- `CMD-R03` Sending a command requires permission on the target device and is denied for non-admins when server or user limitCommands is set.
- `CMD-R04` When the device is reachable the command is encoded by its protocol and sent immediately; when offline it is stored as a queued command.
- `CMD-R05` Queued commands are delivered when the device reconnects and produce a queuedCommandSent event; commands can also be scheduled for a future time.
- `CMD-R06` Sending a command to a group fans out to every accessible device in that group.
- `CMD-R07` The device reports execution through a result attribute on a position, which the server turns into a commandResult event.
- `CMD-R08` Command attributes are a free-form key-value map interpreted by the protocol encoder (e.g. data, phone number, duration).
- `CMD-R09` Custom commands accept arbitrary type and attributes for protocols that support raw command text.
- `CMD-R10` Commands are stored entities so templates can be listed, reused and filtered per device by the API.

**Stories:**
- `CMD-UC01` [P1] User requests a single position from an online tracker (CMD-R01, CMD-R02, CMD-R04)
  - Given an online device whose protocol supports positionSingle, when the command is sent, then the protocol encoder transmits it and the device answers with a position.
- `CMD-UC02` [P1] Command issued while device is offline is queued and delivered later (CMD-R04, CMD-R05)
  - Given an offline device, when a command is sent, then a QueuedCommand is stored and delivered on reconnect with a queuedCommandSent event.
- `CMD-UC03` [P2] Admin restarts a whole vehicle group (CMD-R06)
  - Given a group of accessible devices, when rebootDevice is sent to the group, then each device receives its own queued or direct command.

## reports (RPT) - On-demand reports over position history and events: summary, route, stops, trips, events, geofences, devices and combined, with XLSX/CSV/GPX/KML export and mail delivery.
- **Report**: id, type, calendarId, description, attributes
- `RPT-R01` Reports are generated for a set of device or group ids within a from/to date range and respect the caller's object permissions.
- `RPT-R02` The summary report aggregates per device distance, duration, average and maximum speed, and available fuel or engine-hours figures.
- `RPT-R03` The route report returns the ordered position track; stops and trips reports segment it by ignition state or configurable minimum stop duration.
- `RPT-R04` The events report lists stored events filtered by type list, alarms flag, devices and date range; empty type list means all types.
- `RPT-R05` The geofences report computes time inside each geofence from enter/exit events for the selected devices.
- `RPT-R06` The combined report merges route, events, geofences and summary data into one document.
- `RPT-R07` Reports can be exported as XLSX workbooks, CSV, GPX or KML, and route/events reports can be delivered by email instead of download.
- `RPT-R08` Non-admin users are denied report generation when the server or their disableReports flag is set.
- `RPT-R09` A report record can be stored with a calendar so it only covers scheduled periods.
- `RPT-R10` The devices report lists registry data (status, last update, attributes) for permitted devices.

**Stories:**
- `RPT-UC01` [P1] Fleet manager downloads a weekly summary report (RPT-R01, RPT-R02, RPT-R07)
  - Given permitted devices and a date range, when summary XLSX is requested, then a workbook with per-device distance and duration is produced.
- `RPT-UC02` [P1] User exports a trip as GPX (RPT-R03, RPT-R07)
  - Given a device and range, when route GPX export runs, then the ordered track is downloadable.
- `RPT-UC03` [P2] Admin emails a monthly events report (RPT-R04, RPT-R07)
  - Given events in the period, when events report with mail type is requested, then recipients get the report by email.

## maintenance (MNT) - Preventive maintenance records bound to devices: name, type, start value and period that generate maintenance events when usage thresholds are crossed.
- **Maintenance**: id, name, type, start, period
- `MNT-R01` A maintenance record defines a name, a type naming a position attribute or time field, a start threshold and a period interval.
- `MNT-R02` Computed device attributes expose the current usage value and remaining value for each linked maintenance record.
- `MNT-R03` When a device's tracked attribute crosses the next maintenance threshold, a maintenance event is generated and stored.
- `MNT-R04` Maintenance records follow the same permission model as other grouped entities: non-admins need permission on the object and are subject to readonly flags.
- `MNT-R05` Maintenance data feeds the maintenance event type which notifications and reports can consume like any other event.

**Stories:**
- `MNT-UC01` [P2] Admin schedules oil change every 10000 km starting at 5000 km (MNT-R01, MNT-R02)
  - Given odometer-based maintenance with start 5000 and period 10000, when the device accumulates distance, then remaining usage is computed and shown.
- `MNT-UC02` [P2] System alerts when service is due (MNT-R03, MNT-R05)
  - Given the odometer crosses the threshold, when the next position is processed, then a maintenance event is generated and can trigger notifications.

## drivers (DRV) - Driver registry: named drivers identified by uniqueId, linked to devices through position attributes and producing driverChanged events.
- **Driver**: id, name, uniqueId
- `DRV-R01` A driver is identified by a uniqueId and display name stored as a reference entity.
- `DRV-R02` Positions carry a driver identifier attribute; when it changes between consecutive positions a driverChanged event is generated.
- `DRV-R03` Driver attribution participates in reports so trips and events can be segmented by driver.
- `DRV-R04` Driver records follow the standard object permission model for non-admin users.

**Stories:**
- `DRV-UC01` [P2] Fleet registers drivers and tracks who drove each trip (DRV-R01, DRV-R02, DRV-R03)
  - Given positions reporting different driverUniqueId values, when processed, then driverChanged events mark the transitions and reports attribute segments to drivers.

## groups-calendars (GRP) - Organizational entities: device groups for bulk operations, iCalendar-based schedules, orders, points of interest, custom attributes and object sharing.
- **Group**: id, name
- **Calendar**: id, name, data
- **Order**: id, uniqueId, description, fromAddress, toAddress
- **Point**: id, name, description, latitude, longitude
- **Attribute**: id, attribute, type
- `GRP-R01` A group is a named container that devices can belong to and that permissions, commands and reports can target as a whole.
- `GRP-R02` A calendar stores iCalendar data whose events and recurrences define the periods when a moment is considered inside the schedule.
- `GRP-R03` Devices, geofences, notifications, reports and maintenance records can reference a calendarId to be active only during scheduled periods.
- `GRP-R04` Assigning an object to a calendar requires permission on that calendar for non-admin users.
- `GRP-R05` An order is a delivery reference with uniqueId, description and from/to addresses attached to device workflows.
- `GRP-R06` A point is a named geographic coordinate exportable as KML for map display.
- `GRP-R07` Custom attributes define extra computed or constant values that can be attached to devices and merged into positions and events.
- `GRP-R08` Sharing grants permission pairs between users and devices or groups so non-admin users gain access to specific objects.
- `GRP-R09` Bulk permission operations allow creating or removing many permission pairs in one request, restricted to administrators.

**Stories:**
- `GRP-UC01` [P1] Admin groups vehicles and shares the group with a dispatcher (GRP-R01, GRP-R08)
  - Given a group of devices and a permission pair user->group, when the dispatcher lists devices, then all group devices are visible.
- `GRP-UC02` [P2] Notification limited to night shifts via calendar (GRP-R02, GRP-R03)
  - Given a calendar covering night hours linked to a notification, when an event fires at noon, then it is not delivered.
- `GRP-UC03` [P3] Admin exports points of interest as KML (GRP-R06)
  - Given stored points, when KML export is requested, then a file with named placemarks is produced.

## audit-log (AUD) - Administrative audit trail recording who performed which API action on which object, queryable by administrators only.
- **Action**: id, actionTime, userId, userEmail, address, actionType, objectType, objectId
- `AUD-R01` Mutating API calls (create, update, delete on devices, users, permissions, reports and server settings) append an Action record with user, timestamp, action type and target object.
- `AUD-R02` Each audit record stores actionTime, userId, client address, actionType, objectType and objectId.
- `AUD-R03` The audit endpoint resolves and returns the acting user's email alongside each record.
- `AUD-R04` Only administrators can query the audit log, filtered by action time range.
- `AUD-R05` Audit records are stored in the same database as the rest of the system and grow with API usage.

**Stories:**
- `AUD-UC01` [P2] Admin reviews who changed device permissions last week (AUD-R01, AUD-R04)
  - Given permission changes made via the API, when the admin queries audit for the period, then each change appears with user email and target object.

## Non-functional
- `NF01` Positions are processed through a Netty pipeline and persisted asynchronously so ingestion throughput is not blocked by storage latency.
- `NF02` Position history queries are paginated and indexed by device and time to serve large retention periods.
- `NF03` Reports and exports are generated on demand in memory and streamed or mailed without blocking the ingestion pipeline.
- `NF04` Server supports H2 embedded database for small deployments and MySQL/PostgreSQL/SQL Server for production.
- `NF05` The REST API surface is described by an OpenAPI document kept in the repository alongside the code.

## Assumptions (assumed, not confirmed)
- `A01` LDAP and OIDC providers are treated as equivalent alternative authentication methods even though they are configured differently.
- `A02` The single Server object (singleton configuration entity) is assumed to be managed only by administrators.

## Constraints
- **team**: na: community open-source project; no fixed delivery team
- **deadline**: na: rolling upstream releases; no fixed deadline
- **budget_monthly**: na: free open-source software; no monthly infrastructure budget
- **infra_allowed**: ['single JVM process serving TCP/UDP device protocols and the HTTP REST API', 'embedded H2 database for small deployments', 'MySQL, PostgreSQL, Microsoft SQL Server or MariaDB for production', 'SMTP server for mail notifications', 'LDAP directory or OIDC identity provider for authentication', 'MQTT broker, HTTP endpoint or exchange for position/event forwarding']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service mesh', 'microservices']

## Technical plan
- **runtime**: Java 21 single-process server built on Netty; TCP/UDP protocol decoders plus an HTTP REST API in one JVM
- **api**: JAX-RS REST resources documented by openapi.yaml in the repository
- **database**: JDBC with embedded H2 default; MySQL, PostgreSQL, SQL Server or MariaDB for production
- **cache**: in-memory device, session and latest-position caches persisted through the database
- **notifications**: pluggable notificator channels (mail, SMS, push, telegram, webhook, command)
- **frontend**: separate web client consuming the REST API (out of scope)
- `D01` A single JVM process hosts protocol decoders, the REST API, the position pipeline and scheduled jobs
  - because: Self-hosted GPS tracking needs simple deployment and ingestion throughput must not be blocked by storage (NF01)
  - rejected: splitting ingestion, API and jobs into separately deployed services
  - accepted_loss: vertical scaling only; one node serves all protocols
  - revisit_when: ingestion volume or protocol count exceeds single-node capacity
- `D02` Positions flow through a fixed Netty handler chain and are persisted asynchronously
  - because: NF01 requires the I/O pipeline to stay unblocked by storage latency
  - rejected: synchronous database write per decoded position
  - accepted_loss: a small window where positions can be lost on a hard crash
  - revisit_when: durability requirements exceed what the async buffer provides
- `D03` Non-admin object access is granted through explicit owner-to-property permission pairs
  - because: Self-hosted multi-user tracking needs fine-grained sharing without an external authorization service
  - rejected: role-only access control lists
  - accepted_loss: permission management is a first-class API surface
  - revisit_when: the pair model outgrows its storage and query patterns
- `D04` Notification delivery fans out to channel plugins configured per rule
  - because: Operators need mail, SMS, push, telegram and webhook channels without core changes (NTF-R02)
  - rejected: a single hard-coded email channel
  - accepted_loss: per-channel configuration surface to maintain
  - revisit_when: channel count grows beyond plugin manageability

## Data model
- **User**: id, name, login, email, phone, administrator, manager, readonly, disabled, deviceLimit, userLimit, deviceReadonly, limitCommands, disableReports, fixedEmail, temporary, expirationTime, totpKey, map
- **Server**: id, registration, readonly, deviceReadonly, limitCommands, disableReports, fixedEmail, forceSettings
- **Session**: userId, token, expiration
  - userId -> User (many-to-one)
- **Action**: id, actionTime, userId, userEmail, address, actionType, objectType, objectId
  - userId -> User (many-to-one)
- **Command**: id, type, deviceId, description, attributes, textChannel
  - deviceId -> Device (many-to-one)
- **QueuedCommand**: id, commandId, deviceId, sendAfter
  - commandId -> Command (many-to-one)
  - deviceId -> Device (many-to-one)
- **Device**: id, uniqueId, name, status, groupId, calendarId, positionId, disabled, expirationTime, attributes
  - groupId -> Group (many-to-one)
  - calendarId -> Calendar (many-to-one)
  - positionId -> Position (one-to-one)
- **Group**: id, name
- **LinkedDevice**: id, deviceId, uniqueId, linkedDeviceId, attributes
  - deviceId -> Device (many-to-one)
  - linkedDeviceId -> Device (many-to-one)
- **Driver**: id, name, uniqueId
- **Event**: id, type, deviceId, positionId, geofenceId, eventTime, attributes
  - deviceId -> Device (many-to-one)
  - positionId -> Position (many-to-one)
  - geofenceId -> Geofence (many-to-one)
- **Geofence**: id, name, description, area, geometry, calendarId, attributes
  - calendarId -> Calendar (many-to-one)
- **Calendar**: id, name, data
- **Order**: id, uniqueId, description, fromAddress, toAddress
- **Point**: id, name, description, latitude, longitude
- **Attribute**: id, attribute, type
- **Maintenance**: id, name, type, start, period
- **Notification**: id, type, notificators, attributes, always, calendarId, commandId
  - calendarId -> Calendar (many-to-one)
  - commandId -> Command (many-to-one)
- **Position**: id, deviceId, protocol, deviceTime, fixTime, serverTime, latitude, longitude, altitude, speed, course, accuracy, attributes, address, archived, business
  - deviceId -> Device (many-to-one)
- **Report**: id, type, calendarId, description, attributes
  - calendarId -> Calendar (many-to-one)

## Contracts
- Contract `device_position_ingest` [event] gps-devices -> positions (P, O, S, -, R, 0, 1, ,,  , P, O, S, -, R, 0, 2, ,,  , P, O, S, -, R, 0, 6)
  - idempotency: each frame is decoded and matched to a device by uniqueId; duplicates are harmless replays (POS-R01)
  - on_failure: undecodable frames are dropped and logged; outdated positions are filtered instead of stored (POS-R06)
- Contract `command_dispatch` [queue] commands -> devices (C, M, D, -, R, 0, 3, ,,  , C, M, D, -, R, 0, 4, ,,  , C, M, D, -, R, 0, 5, ,,  , C, M, D, -, R, 0, 6)
  - idempotency: commands are stored entities; re-sending the same command creates a new row only on explicit API call (CMD-R10)
  - on_failure: offline devices keep commands as QueuedCommand rows delivered on reconnect (CMD-R04, CMD-R05)
- Contract `event_notification` [event] events -> notifications (N, T, F, -, R, 0, 1, ,,  , N, T, F, -, R, 0, 3, ,,  , N, T, F, -, R, 0, 9, ,,  , N, T, F, -, R, 1, 0, ,,  , E, V, T, -, R, 1, 1)
  - idempotency: each stored event is evaluated once against notification rules; duplicate suppression window applies (EVT-R12)
  - on_failure: a failing channel is logged per notificator and does not abort event processing (NTF-R09)
- Contract `position_forwarding` [event] positions -> forwarding-endpoints (P, O, S, -, R, 0, 9)
  - idempotency: each processed position or event is forwarded once when forwarding is enabled (POS-R09)
  - on_failure: forwarding errors are logged and never affect the stored position
- Contract `rest_api` [http] api-clients -> accounts -> devices -> positions -> commands -> reports -> groups-calendars -> audit-log (A, C, C, -, R, 0, 6, ,,  , A, C, C, -, R, 1, 4, ,,  , A, U, D, -, R, 0, 1, ,,  , P, O, S, -, R, 0, 7)
  - idempotency: GET reads are idempotent; mutating calls append an audit Action (AUD-R01); bearer sessions are revocable (ACC-R14)
- Contract `report_generation` [job] reports -> report-recipients (R, P, T, -, R, 0, 1, ,,  , R, P, T, -, R, 0, 7, ,,  , R, P, T, -, R, 0, 8)
  - idempotency: reports are generated on demand per device/group and date range (RPT-R01)
  - on_failure: generation or email delivery errors surface to the caller; ingestion is unaffected (NF03)
- Contract `identity_providers` [http] ldap-oidc-providers -> accounts (A, C, C, -, R, 0, 2, ,,  , A, C, C, -, R, 0, 3, ,,  , A, C, C, -, R, 1, 5)
  - idempotency: each login re-validates credentials or the OIDC assertion; auto-provisioning happens once per identity (ACC-R15)

---
Gate status: OK
