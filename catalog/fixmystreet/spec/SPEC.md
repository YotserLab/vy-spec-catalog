# Spec (generated; do not edit)

**Open-source platform for reporting street problems such as potholes and broken lights, routing each report to the responsible authority and letting residents track updates.**  (size M)

**Users:** public_visitor: Anonymous visitor who browses problems, creates reports and comments, and subscribes to alerts with email or SMS confirmation; registered_user: Account holder who signs in with email, phone, password, social or token credentials and manages their reports, comments and alerts; council_user: Staff member linked to a reporting body who contributes as the body, moderates content and works within per-body permissions; admin: Site administrator or superuser who configures bodies, contacts, categories, roles, templates and reviews flagged content

**Scope:** report creation with category, location, photo, title, detail and per-report anonymity; routing of reports to bodies and category contacts with bodies_str and bodies_missing tracking; report confirmation through email or SMS tokens and the unconfirmed/confirmed lifecycle; problem state machine from open states through fixed and closed states to hidden states; updates (comments) on problems with mark-fixed, reopen and explicit state changes; outgoing delivery to authorities via pluggable Open311, email and noop senders with retry backoff; inbound council updates via Open311 endpoints and scheduled fetch jobs; alert subscriptions for problem updates and area-based local problems with deduplicated email/SMS delivery; user accounts with password, token, social and OIDC sign-in, 2FA, per-body roles and permissions; moderation of reports and updates with original-data snapshots and admin logging; admin backend for bodies, contacts, categories, defect types, roles, templates, priorities, config and stats; Open311 v2 read API for external consumers

**Out of scope:** cobrand-specific extensions (waste collection payments, DVLA, parish tools, Zurich flows) beyond noting they exist as hooks; map rendering, tile providers and geocoding provider internals (MapIt is an external service); email and SMS transport providers (SMTP, GOV.UK Notify) beyond the send abstraction; front-end JavaScript application details and template rendering internals; legacy migration scripts and deployment automation

## reports (REP) - Street problem reports: creation with location and category, contact routing, email or SMS confirmation, problem state machine, public visibility, updates and user marking fixed or reopened.
- **Problem**: id, postcode, latitude, longitude, uprn, bodies_str, bodies_missing, areas, category, subcategory, title, detail, photo, user_id, name, anonymous, non_public, state, confirmed, created, lastupdate, send_state, send_fail_count, send_fail_reason, flagged, cobrand, lang, service, extra
- **Update**: id, problem_id, user_id, text, state, confirmed, problem_state, mark_fixed, mark_open, anonymous, send_state, external_id
- **Token**: scope, token, data, created
- States Problem: unconfirmed -> confirmed -> investigating | planned | in progress | action scheduled -> fixed | fixed - user | fixed - council | closed -> hidden | partial | duplicate | unable to fix | not responsible | internal referral
- States Update: unconfirmed -> confirmed | hidden
- `REP-R01` A report requires a category that matches at least one contact for the location; reports submitted where no contact matches are rejected with a category error.
- `REP-R02` The report is routed to bodies by storing the matching contact bodies as a comma-separated bodies_str; a single-body override or prefer-if-multiple contact can narrow the list, and bodies with no contact details are recorded in bodies_missing.
- `REP-R03` Categories flagged as non-public force the report to be non_public, and non-public reports are excluded from public listings and alerts.
- `REP-R04` New reports start in state unconfirmed; they become confirmed when the owner confirms via token, when created by a logged-in user on a cobrand that never confirms, or when contributed on behalf of another user, a body or anonymously.
- `REP-R05` Unconfirmed reports can only be confirmed through a token sent by email or SMS; the token payload carries the report data and is consumed on use.
- `REP-R06` States hidden, unconfirmed and partial are never publicly visible; all other states are listed and searchable.
- `REP-R07` A user may mark their own problem fixed, which sets state fixed - user, or reopen it, which sets state confirmed; only the problem owner can reopen.
- `REP-R08` Updates (comments) on a problem are created unconfirmed for the public and confirmed for privileged senders; they carry the problem state at time of writing for external sync.
- `REP-R09` An update may carry mark_fixed or mark_open flags that change the problem state to fixed - user or confirmed respectively, and may carry an explicit problem_state that sets any valid state.
- `REP-R10` Hiding the latest update that marked a problem fixed reverts the problem state back to confirmed.
- `REP-R11` Report title and detail text are cleaned of markup before storage, and report photos are stored as binary data attached to the problem.
- `REP-R12` Report anonymity is controlled per report and per update through may_show_name and contribute-as options; non-public reports always store the reporter anonymously.
- `REP-R13` Every state change by an authorized editor generates a templated update comment on the problem and is recorded in the admin log.
- `REP-R14` Problems store the MapIt area ids covering the location plus an optional UPRN and a JSON geocode payload for later spatial queries.
- `REP-R15` Council updates received through the Open311 servicerequestupdates endpoint or scheduled fetch jobs are stored as confirmed comments carrying the council's external id, deduplicated against updates already on the problem.

**Stories:**
- `REP-UC01` [P1] Visitor reports a street problem and confirms it (REP-R01, REP-R02, REP-R04, REP-R05, REP-R11)
  - Given a location with contacts for the chosen category, when the visitor submits the report, then the problem is created unconfirmed with bodies_str set to the matching bodies
  - Given an unconfirmed report, when the reporter clicks the emailed token link, then the problem becomes confirmed with a confirmed timestamp
  - Given a category with no matching contact, when the report is submitted, then it is rejected asking for a valid category
- `REP-UC02` [P1] Reporter tracks the problem and adds updates (REP-R06, REP-R07, REP-R08, REP-R09)
  - Given a confirmed problem, when the public lists problems, then it appears with its current state and updates
  - Given the problem owner, when they post an update marking it fixed, then the problem state becomes fixed - user
  - Given the problem owner, when they later reopen, then the state returns to confirmed
- `REP-UC03` [P2] Council user sends and receives updates on a report (REP-R08, REP-R09, REP-R13)
  - Given a council-linked user, when they post an update with a state, then the update is confirmed and the problem state changes accordingly
  - Given any state change, when it is saved, then a templated update comment is added to the problem timeline
- `REP-UC04` [P2] Non-public and hidden problems stay out of public view (REP-R03, REP-R06, REP-R10)
  - Given a report in a non-public category, when it is created, then it is flagged non_public and excluded from listings and alerts
  - Given a hidden or partial problem, when the public browses reports, then it does not appear
  - Given a problem fixed via an update later hidden, when the update is hidden, then the problem reverts to confirmed

## contacts (CON) - Reporting bodies and category contacts: the routing directory that decides which authority receives each report, per-body Open311 or email send configuration, contact lifecycle states and change history.
- **Body**: id, name, parent, endpoint, jurisdiction, api_key, send_method, cobrand, send_comments, comment_user_id, suppress_alerts, can_be_devolved, send_extended_statuses, fetch_problems, convert_latlong, deleted, extra
- **Contact**: id, body_id, category, email, state, editor, whenedited, note, extra, non_public, endpoint, jurisdiction, api_key, send_method
- **ContactHistory**: contact_id, body_id, category, email, state, editor, whenedited, note
- States Contact: unconfirmed -> confirmed -> inactive | staff | deleted
- `CON-R01` Each contact binds one reporting body to one category and stores the destination email plus per-contact Open311 endpoint, jurisdiction and API key overrides.
- `CON-R02` A contact's state moves through unconfirmed, confirmed, inactive, staff and deleted; only confirmed contacts are used for report routing.
- `CON-R03` Every insert or update of a contact automatically writes a row into contacts_history with editor, timestamp, note and state, giving a full audit trail of routing changes.
- `CON-R04` A body declares how reports reach it through send_method, choosing between Open311 API, email senders and noop-style handling, with per-contact overrides.
- `CON-R05` Bodies can be nested through a parent reference, can suppress alerts for their problems, can be marked non-deletable devolved recipients and can opt into fetching problems or converting coordinates.
- `CON-R06` A contact flagged prefer_if_multiple wins routing when several bodies match the same category and location, narrowing delivery to that single contact.
- `CON-R07` The front end can exclude specific bodies from delivery for a report, and if filtering would leave no bodies the report is stored without routing.
- `CON-R08` Contacts marked non_public make matching categories produce non-public reports that never appear in public listings or alerts.
- `CON-R09` Bodies assigned the Noop send method, or devolved bodies whose contact uses Noop, are skipped by the report-sending job entirely.
- `CON-R10` A contact can require extra Open311 fields per category, stored as JSON metadata consulted when building the outgoing service request.
- `CON-R11` Outgoing reports and updates carry a send_state lifecycle of unprocessed, processing, then sent or acknowledged, or skipped, with failures recorded as send_fail_count, send_fail_reason and send_fail_timestamp.
- `CON-R12` The send job retries failures with backoff, waiting 5 minutes after the first failure and 30 minutes after subsequent ones, and resets rows stuck in processing back to unprocessed.
- `CON-R13` Delivery uses pluggable senders per body chosen by send_method, including Open311 API and email variants, and failures are tracked per body id so partial delivery is visible.

**Stories:**
- `CON-UC01` [P1] Report is routed to the right authority contacts (CON-R01, CON-R02, CON-R06, CON-R07)
  - Given a report category and location, when contacts are matched, then bodies_str contains the ids of the matching confirmed contacts' bodies
  - Given two bodies match but one contact prefers_if_multiple, when routing runs, then only that body's contact is used
  - Given the reporter excludes a body, when routing runs, then that body is dropped from delivery
- `CON-UC02` [P1] Admin maintains the contact directory with full history (CON-R02, CON-R03, CON-R04, CON-R10)
  - Given an admin edits a contact email or state, when saved, then a history row records the change with editor and note
  - Given a contact in state inactive, when reports are routed, then it is not used
  - Given a body with Open311 send method, when a report is sent, then the per-body endpoint, jurisdiction and API key are used
- `CON-UC03` [P2] Noop and devolved bodies never receive reports (CON-R05, CON-R09)
  - Given a body with send_method Noop, when the send job queries unsent reports, then reports routed only to it are excluded
  - Given a devolved body contact using Noop, when reports are routed to that category, then they are skipped

## users (USR) - User accounts and access: email, phone, password, social and OIDC sign-in, token links, two-factor, per-body roles and permissions, contribution on behalf, account anonymization and merging.
- **User**: id, email, email_verified, phone, phone_verified, password, name, title, from_body, flagged, is_superuser, twitter_id, facebook_id, oidc_ids, area_ids, extra, created, last_active
- **Role**: id, body_id, name, permissions
- **UserRole**: role_id, user_id
- **UserBodyPermission**: user_id, body_id, permission_type
- States User: active -> flagged -> anonymized
- `USR-R01` Accounts authenticate by verified email or verified phone plus password, by social providers storing twitter_id, facebook_id or oidc_ids, or by single-use token links sent over email or SMS.
- `USR-R02` Verified emails and verified phones are unique across users; unverified duplicates may coexist until verification completes.
- `USR-R03` Passwords are checked against a minimum length and common-password lists, optionally against Have I Been Pwned when configured, and stored with bcrypt whose cost is upgraded on sign-in.
- `USR-R04` Repeated sign-in attempts for the same username are throttled through a shared counter when the cobrand enables it.
- `USR-R05` Users with two-factor enabled cannot sign in through emailed or SMS token links and must complete the second factor.
- `USR-R06` Permissions are granted per body through roles carrying permission name arrays and through direct user_body_permissions rows; a permission only applies when the permission type is available to the cobrand.
- `USR-R07` Superusers bypass per-body permission checks but still cannot use permission types the cobrand does not offer.
- `USR-R08` Staff users linked to a body via from_body can contribute reports and updates on behalf of that body or anonymously when they hold the matching contribute_as permission for the target bodies.
- `USR-R09` Moderation rights require the moderate permission on the bodies the problem or update belongs to, evaluated per object.
- `USR-R10` Anonymizing an account marks all their problems and comments anonymous, disables their alerts, clears credentials and contact details and removes staff roles and permissions.
- `USR-R11` Merging duplicate accounts moves problems, comments, alerts and admin log entries to the surviving user, attempts to move body permissions and deletes the emptied account.
- `USR-R12` Users can be flagged for abuse; flagged users see an abuse notice instead of completing report creation.
- `USR-R13` New accounts created implicitly during report or update submission keep only verified contact details and never store a usable password.
- `USR-R14` Sign-in regenerates the CSRF token because authentication changes the session, and logout is explicit with a confirmation page.

**Stories:**
- `USR-UC01` [P1] Visitor registers and signs in with email and password (USR-R01, USR-R02, USR-R03, USR-R14)
  - Given a new email, when the visitor registers and verifies, then the account can sign in with email and password
  - Given a password shorter than the minimum or found in breach lists, when registering, then validation rejects it with a specific message
  - Given repeated failed sign-ins over the threshold, when the limit is hit, then further attempts are denied until the window passes
- `USR-UC02` [P1] User signs in without a password via token link or social login (USR-R01, USR-R05)
  - Given a registered email, when the user requests a sign-in link, then a token email is sent and following it signs them in
  - Given a user with 2FA enabled, when they try a token link, then they are denied and must use the second factor
  - Given a social account, when they authenticate through the provider, then the user is matched by stored provider id
- `USR-UC03` [P2] Council staff contributes and moderates within their body (USR-R06, USR-R08, USR-R09)
  - Given a staff user with contribute_as_body permission, when they file a report choosing to contribute as their body, then the report is confirmed immediately and attributed to the body
  - Given a user with moderate permission on a body, when they open the moderate form for a problem of that body, then they can edit or hide it
  - Given a permission type not offered by the cobrand, when checked, then it is always denied even for superusers
- `USR-UC04` [P3] Admin maintains accounts and roles (USR-R10, USR-R11, USR-R12)
  - Given duplicate accounts, when an admin adopts one into the other, then all content moves to the survivor and the duplicate is deleted
  - Given an abusive account, when anonymized, then personal data is scrubbed and content becomes anonymous
  - Given a flagged user, when they try to submit a report, then they see the abuse notice instead

## alerts (ALT) - User alert subscriptions: per-problem update alerts and area, council, ward or radius-based local problem alerts, email or SMS confirmation, deduplicated sending and disabling.
- **Alert**: id, alert_type, parameter, parameter2, parameter3, user_id, confirmed, lang, cobrand, whensubscribed, whendisabled
- **AlertSent**: alert_id, parameter, whenqueued
- States Alert: subscribed -> confirmed -> disabled
- `ALT-R01` Update alerts subscribe a user to future confirmed updates on a single problem, keyed by alert type new_updates and the problem id.
- `ALT-R02` Local alerts subscribe by area id, council id, ward id pair or a lon/lat point with optional distance, stored as typed parameters.
- `ALT-R03` A new subscription is auto-confirmed when the subscriber is logged in as that user or when staff subscribes them; otherwise it stays unconfirmed until the emailed token is used.
- `ALT-R04` Alert subscriptions are deduplicated by user, alert type and parameters; resubscribing finds the existing alert instead of creating a duplicate.
- `ALT-R05` Every alert email records an alert_sent row per delivered item so the same update is never sent twice for the same alert.
- `ALT-R06` Disabling an alert sets whendisabled and removes it from all future send runs; re-subscribing creates or revives the subscription.
- `ALT-R07` Alert matching only considers public problems in visible states; non-public problems and hidden, unconfirmed or partial states never trigger alerts.
- `ALT-R08` Fixed-problem alerts fire only for states fixed, fixed - user and fixed - council.
- `ALT-R09` Alert content is rendered from alert_type templates per language and cobrand, and delivery goes through the configured email or SMS channel.
- `ALT-R10` Staff can subscribe another user to alerts, which triggers a notification email telling that user they were subscribed.

**Stories:**
- `ALT-UC01` [P1] User subscribes to updates on a problem they reported (ALT-R01, ALT-R03, ALT-R04)
  - Given a logged-in user on a problem page, when they subscribe to updates, then a confirmed new_updates alert exists for that problem
  - Given an anonymous visitor subscribing, when they confirm via email token, then the alert becomes confirmed
  - Given an existing subscription, when they subscribe again, then no duplicate alert is created
- `ALT-UC02` [P1] User subscribes to local problems in their area (ALT-R02, ALT-R07, ALT-R08)
  - Given a user picks a radius around their location, when subscribing, then a local_problems alert stores lon, lat and distance
  - Given a new confirmed public problem appears in the area, when the send job runs, then matching subscribers are emailed once
  - Given a problem in state hidden or non_public, when alerts are matched, then no alert is sent for it
- `ALT-UC03` [P2] User disables an alert subscription (ALT-R05, ALT-R06)
  - Given an active alert, when the user disables it, then whendisabled is set and no further emails are sent
  - Given an alert already sent an update, when the send job reruns, then alert_sent prevents a duplicate email

## moderation (MOD) - Content moderation: council users with per-body moderate permission edit or hide reports and updates, original content is preserved for review, every moderation event is logged, and abuse flags gate report creation.
- **ModerationOriginalData**: problem_id, comment_id, title, detail, photo, anonymous, category, latitude, longitude, extra, created
- **AdminLog**: id, admin_user, object_type, object_id, action, whenedited, user_id, reason, time_spent
- States ModerationOriginalData: captured -> reviewed
- `MOD-R01` Moderating a report requires a logged-in user whose moderate permission covers every body the problem is routed to.
- `MOD-R02` Moderating an update requires the moderate permission on the bodies of the parent problem, evaluated as an update-type check.
- `MOD-R03` Before a report's title, detail, photo, anonymity, location or category is changed through moderation or admin edit, the previous values are snapshotted into moderation_original_data.
- `MOD-R04` Hiding a report or update sets its state to hidden without deleting content, and hiding the latest fix-marking update reverts the problem to confirmed.
- `MOD-R05` Every moderation and admin edit writes an admin_log row with admin identity, object type and id, action, reason and time spent.
- `MOD-R06` Moderators can edit text, photo, anonymity, location, category and extra fields, but title editing can be separately restricted by permission and cobrand hook.
- `MOD-R07` Reports flagged for abuse are stored but the creator sees an abuse notice instead of the normal confirmation, and flagged users are tracked for admin review.
- `MOD-R08` A concurrent-edit check compares the submitted form state against the current record so moderators are warned when someone else changed the content first.
- `MOD-R09` Removing a photo through moderation or admin edit deletes the stored binary and is logged like any other content change.
- `MOD-R10` The moderation snapshot preserves the original anonymous flag and extra metadata so the pre-edit presentation can be reviewed or restored.

**Stories:**
- `MOD-UC01` [P1] Council moderator hides an abusive report (MOD-R01, MOD-R04, MOD-R05)
  - Given a moderator with rights on the problem's bodies, when they hide the report, then state becomes hidden and an admin_log entry records the action
  - Given a user without moderate rights on those bodies, when they try, then access is denied
  - Given a hidden report, when the public browses, then it no longer appears
- `MOD-UC02` [P1] Moderator edits report content with rollback data preserved (MOD-R03, MOD-R06, MOD-R08, MOD-R10)
  - Given a moderator edits the detail text, when saved, then the previous title, detail, photo, anonymity, location and category are stored in moderation_original_data
  - Given the report changed since the form loaded, when the moderator submits, then they are warned about the concurrent edit
  - Given title-edit permission is restricted, when the moderator lacks it, then the title field cannot be changed
- `MOD-UC03` [P2] Admin reviews flagged and abusive content (MOD-R05, MOD-R07)
  - Given a flagged user, when an admin reviews, then the flag and related reports are visible for action
  - Given abusive report creation, when submitted, then the abuse notice is shown and the event is available for review

## admin (ADM) - Administration backend: bodies, categories and defect types, roles and user permissions, response templates and priorities, site configuration, stats dashboards, site messages and the Open311 API surface.
- **ResponseTemplate**: id, state, text, email_text, external_status_code, inactive
- **ResponsePriority**: id, label, default
- **DefectType**: id, name
- **ContactDefectType**: contact_id, defect_type_id
- **Config**: key, value
- **SiteMessage**: text
- States ResponseTemplate: active -> inactive
- `ADM-R01` Admin pages are gated per cobrand-configured permission types; superusers pass all checks while other users need the matching permission on the relevant body.
- `ADM-R02` Roles belong to a body, carry a name and a list of permission strings, and are unique per body; user_roles link users to roles.
- `ADM-R03` Direct user_body_permissions rows grant individual permission types per body and are the mechanism for exceptional permissions like trusted or moderate.
- `ADM-R04` Editing a problem through admin requires the report_edit permission on the problem's bodies, except on cobrands that exempt themselves.
- `ADM-R05` Admin edits to problems can resend the report to councils, mark it sent manually, change state, title, detail, anonymity, external id, photo, non-public flag and send_state.
- `ADM-R06` Only superusers can flag or unflag a report, and only superusers can change the routed body of an unsent, previously failed single-body report.
- `ADM-R07` Response templates map problem states to council-facing text and optional email text per body, with inactive templates excluded from use.
- `ADM-R08` Response priorities classify problems and can be set as default, feeding reporting statistics.
- `ADM-R09` Defect types and contact defect types let admins constrain which categories a contact accepts, with translations stored separately.
- `ADM-R10` Site-wide configuration lives in a config table editable by admins, alongside a single site message banner.
- `ADM-R11` Stats dashboards aggregate reports, updates, bodies and user activity over configurable periods for administrators.
- `ADM-R12` The Open311 v2 API exposes discovery, services, requests and request detail in XML, JSON, HTML or RSS, restricted to configured jurisdictions.
- `ADM-R13` Admin actions on problems, updates, users, moderations, templates, bodies, categories, roles, manifest themes and properties are written to admin_log.

**Stories:**
- `ADM-UC01` [P1] Admin configures bodies, contacts and categories for routing (ADM-R01, ADM-R02, ADM-R03, ADM-R09)
  - Given an admin, when they create a role with permissions for a body, then users assigned the role gain those permissions
  - Given a contact, when defect types are linked, then only matching categories route to it
  - Given a non-admin user, when they open an admin page, then access is denied unless their permission covers it
- `ADM-UC02` [P1] Admin edits and resends a stuck report (ADM-R04, ADM-R05, ADM-R06, ADM-R13)
  - Given a report_edit permission on the bodies, when the admin edits state or detail, then changes save and are logged
  - Given a failed unsent report, when a superuser changes its body, then bodies_str updates and the old body is removed from send_fail_body_ids
  - Given a non-superuser, when they try to flag a report, then the flag cannot be changed
- `ADM-UC03` [P2] External systems read reports through the Open311 API (ADM-R12)
  - Given the Open311 endpoint, when a client requests services or requests in a configured jurisdiction, then results are returned in the requested format
  - Given a jurisdiction id not configured, when requests are queried, then the request is rejected
- `ADM-UC04` [P2] Admin maintains templates, priorities and site settings (ADM-R07, ADM-R08, ADM-R10, ADM-R11)
  - Given an admin edits a response template, when a problem changes state, then the matching active template generates the council update text
  - Given the stats dashboard, when an admin opens it, then aggregated report and user activity is shown

## Non-functional
- `NF01` All timestamps are stored in the database server's time and displayed per cobrand language settings.
- `NF02` Report and update delivery to authorities runs through scheduled CLI jobs and a send daemon with transactional send_state transitions, not inside web requests.
- `NF03` Personal data minimization is supported by per-report and per-update anonymity flags and account anonymization that scrubs credentials and contact details.
- `NF04` Spatial lookups use PostGIS functions and precomputed area id lists so nearby and council matching stay indexed.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mysociety/fixmystreet at commit 51f43c2af5ab035d39aa04e670543a25b443d630 on branch master; the task brief described Ruby on Rails, but the canonical repository is this Perl Catalyst application.
- `A02` Cobrand-specific behavior is treated through the cobrand hook mechanism; only core platform behavior is specified.
- `A03` The Open311 API surface is described at the endpoint and jurisdiction level; per-provider field mapping details are cobrand configuration.

## Constraints
- **team**: na: upstream open-source community project (mysociety); no fixed delivery team
- **deadline**: na: continuous upstream development on master
- **budget_monthly**: na: self-hosted council reporting platform; SMS costs borne per cobrand
- **infra_allowed**: ['Perl runtime with Plack/PSGI', 'PostgreSQL with PostGIS', 'Memcached', 'SMTP email', 'SMS gateway such as GOV.UK Notify']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **backend**: Perl Catalyst application (Plack/PSGI) with Template Toolkit views
- **database**: PostgreSQL 13 with PostGIS for spatial queries; Memcached for caching
- **jobs**: CLI scripts plus a send daemon for outbound delivery; scheduled fetch jobs for inbound council updates
- **api**: Open311 v2 read API (XML/JSON/HTML/RSS) plus the HTML frontend
- **integrations**: Pluggable senders per body: Open311 API, email via SMTP, SMS via GOV.UK Notify, noop
- **auth**: Email/phone + bcrypt password, social providers, OIDC, single-use token links, TOTP two-factor
- `D01` PostgreSQL with PostGIS and precomputed area id lists for spatial matching
  - because: Nearby and council matching must stay indexed; NF04 requires spatial lookups without per-request geocoding
  - rejected: Calling an external geocoder on every report lookup
  - accepted_loss: Area id lists need maintenance when boundaries change
  - revisit_when: The MapIt area model changes
- `D02` Asynchronous send_state machine driven by a daemon and scheduled jobs
  - because: Authority delivery must retry with backoff outside web requests (NF02, CON-R11, CON-R12)
  - rejected: Synchronous send inside the report request
  - accepted_loss: Delivery latency of minutes between retries
  - revisit_when: Authorities require synchronous acknowledgement
- `D03` Pluggable per-body send_method choosing Open311, email or noop
  - because: Each council integrates differently; contacts override per category (CON-R04, CON-R13)
  - rejected: A single delivery protocol for all bodies
  - accepted_loss: Per-sender quirks live in cobrand configuration
  - revisit_when: Open311 adoption standardizes across councils
- `D04` Per-report anonymity flags plus account anonymization that scrubs credentials
  - because: Privacy minimization is required: non-public reports never list publicly and accounts can be anonymized (NF03)
  - rejected: Hard delete as the only erasure mechanism
  - accepted_loss: Anonymized content loses reporter attribution permanently
  - revisit_when: Formal erasure audits require reversible anonymization

## Data model
- **ResponseTemplate**: id: int, state: text, text: text, email_text: text, external_status_code: text, inactive: bool
- **ResponsePriority**: id: int, label: text, default: text
- **DefectType**: id: int, name: text
- **ContactDefectType**: contact_id: int, defect_type_id: int
  - contact_id -> Contact (many-to-one)
  - defect_type_id -> DefectType (many-to-one)
- **Config**: key: text, value: text
- **SiteMessage**: text: text
- **Alert**: id: int, alert_type: text, parameter: text, parameter2: text, parameter3: text, user_id: int, confirmed: bool, lang: text, cobrand: text, whensubscribed: timestamp, whendisabled: timestamp
  - user_id -> User (many-to-one)
- **AlertSent**: alert_id: int, parameter: text, whenqueued: text
  - alert_id -> Alert (many-to-one)
- **Body**: id: int, name: text, parent: text, endpoint: text, jurisdiction: text, api_key: text, send_method: bool, cobrand: text, send_comments: bool, comment_user_id: int, suppress_alerts: bool, can_be_devolved: bool, send_extended_statuses: bool, fetch_problems: bool, convert_latlong: bool, deleted: bool, extra: text
  - parent -> Body (many-to-one)
  - comment_user_id -> User (many-to-one)
- **Contact**: id: int, body_id: int, category: text, email: text, state: text, editor: text, whenedited: timestamp, note: text, extra: text, non_public: bool, endpoint: text, jurisdiction: text, api_key: text, send_method: bool
  - body_id -> Body (many-to-one)
- **ContactHistory**: contact_id: int, body_id: int, category: text, email: text, state: text, editor: text, whenedited: timestamp, note: text
  - contact_id -> Contact (many-to-one)
  - body_id -> Body (many-to-one)
- **ModerationOriginalData**: problem_id: int, comment_id: int, title: text, detail: text, photo: text, anonymous: bool, category: text, latitude: decimal, longitude: decimal, extra: text, created: timestamp
  - problem_id -> Problem (many-to-one)
  - comment_id -> Update (many-to-one)
- **AdminLog**: id: int, admin_user: text, object_type: text, object_id: int, action: text, whenedited: timestamp, user_id: int, reason: text, time_spent: decimal
  - user_id -> User (many-to-one)
- **Problem**: id: int, postcode: int, latitude: decimal, longitude: decimal, uprn: decimal, bodies_str: text, bodies_missing: text, areas: text, category: text, subcategory: text, title: text, detail: text, photo: text, user_id: int, name: text, anonymous: bool, non_public: bool, state: text, confirmed: bool, created: timestamp, lastupdate: timestamp, send_state: bool, send_fail_count: bool, send_fail_reason: bool, flagged: bool, cobrand: text, lang: text, service: text, extra: text
  - user_id -> User (many-to-one)
- **Update**: id: int, problem_id: int, user_id: int, text: text, state: text, confirmed: bool, problem_state: text, mark_fixed: text, mark_open: text, anonymous: bool, send_state: bool, external_id: int
  - problem_id -> Problem (many-to-one)
  - user_id -> User (many-to-one)
- **Token**: scope: text, token: text, data: text, created: timestamp
- **User**: id: int, email: text, email_verified: text, phone: text, phone_verified: text, password: text, name: text, title: text, from_body: text, flagged: bool, is_superuser: bool, twitter_id: int, facebook_id: int, oidc_ids: text, area_ids: text, extra: text, created: timestamp, last_active: text
  - from_body -> Body (many-to-one)
- **Role**: id: int, body_id: int, name: text, permissions: text
  - body_id -> Body (many-to-one)
- **UserRole**: role_id: int, user_id: int
  - role_id -> Role (many-to-one)
  - user_id -> User (many-to-one)
- **UserBodyPermission**: user_id: int, body_id: int, permission_type: text
  - user_id -> User (many-to-one)
  - body_id -> Body (many-to-one)

## Contracts
- Contract `open311_outbound` [http] contacts -> Council Open311 endpoints (C, O, N, -, R, 0, 4, ,,  , C, O, N, -, R, 1, 1, ,,  , C, O, N, -, R, 1, 2, ,,  , C, O, N, -, R, 1, 3)
  - idempotency: send_state moves unprocessed -> processing -> sent/acknowledged/skipped; failures record count, reason and timestamp
  - on_failure: Retries with backoff: 5 minutes after first failure, 30 minutes after subsequent; stuck processing rows reset to unprocessed
- Contract `open311_inbound` [http] ['Council Open311 systems'] -> reports (R, E, P, -, R, 1, 5)
  - idempotency: Council updates are stored as confirmed comments deduplicated by external id
- Contract `alert_delivery` [job] alerts -> Email provider (SMTP) -> SMS provider (GOV.UK Notify) (A, L, T, -, R, 0, 5, ,,  , A, L, T, -, R, 0, 7, ,,  , A, L, T, -, R, 0, 9)
  - idempotency: Every delivered alert email records an alert_sent row so the same update is never sent twice
  - on_failure: Failed sends are retried by the send run; alert_sent is only written on successful delivery
- Contract `open311_read_api` [http] Open311 consumers -> admin (A, D, M, -, R, 1, 2, ,,  , R, E, P, -, R, 0, 6)
  - idempotency: Read API restricted to configured jurisdictions; states hidden, unconfirmed and partial are never exposed
- Contract `report_send_job` [job] reports -> contacts (R, E, P, -, R, 0, 2, ,,  , C, O, N, -, R, 0, 9, ,,  , C, O, N, -, R, 1, 2)
  - idempotency: Routing is computed once at creation into bodies_str; the send job only processes send_state rows and skips noop bodies
  - on_failure: Failures increment send_fail_count with reason; bodies_missing tracks unroutable bodies

---
Gate status: OK
