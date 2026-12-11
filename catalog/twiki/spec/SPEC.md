# Spec (generated; do not edit)

**Open-source Perl wiki platform where webs contain topics with embedded metadata, per-web/topic ACLs, forms, attachments and revision-controlled history.**  (size M)

**Users:** user: Registered wiki user who reads, edits, renames and attaches content according to ACLs; admin: Member of the super admin group or web admin who bypasses access checks and can rewrite history; anonymous: Unauthenticated visitor whose access is governed by ALLOW/DENY lists like any other identity

**Scope:** topic lifecycle, embedded TOPICINFO metadata, revision control and leases; three-way merge on save when a topic changed since the edit started; access control lists at root, web and topic level with dynamic expansion and admin bypass; web creation, hierarchy and per-web preferences topics; user registration, login managers, groups and canonical user ids; file attachments with revisions and hidden flag; preference stack resolution across topic, web, user and global levels

**Out of scope:** skin/template rendering and browser UI behavior; individual contrib plugins and the plugin API surface detail; REST endpoint specifics beyond noting its existence; search backend algorithms beyond query semantics; mail notification delivery internals

## topics (TOP) - Topics - the unit of wiki content - with embedded metadata, RCS revisions, edit leases, moves and merge-on-save.
- **Topic**: web, name, text, meta, revision
- **TopicMeta**: TOPICINFO, TOPICPARENT, FORM, FIELD, FILEATTACHMENT, TOPICMOVED, PREFERENCE
- **Lease**: web, topic, user, expires
- `TOP-R01` Every save requires CHANGE permission on the topic unless the caller explicitly ignores permissions; viewing requires VIEW permission.
- `TOP-R02` Each save appends a new revision recording rev number, timestamp, user and comment via TOPICINFO metadata.
- `TOP-R03` If the same user saves again within the configured replace window, the top revision is replaced in place instead of appending a new one.
- `TOP-R04` An edit lease marks a topic as being edited; only the lease owner may save, and saving or canceling clears a lease owned by the saver.
- `TOP-R05` Saving a topic that changed since the edit started performs a merge - 2-way when the intermediate revision was saved by someone else without a common ancestor, 3-way otherwise.
- `TOP-R06` If the last revision before save was authored by the same user, merge is skipped because the original text is unavailable.
- `TOP-R07` Topic moves require CHANGE on both source and destination; the move records a change in both webs' .changes and notifies plugins.
- `TOP-R08` delRev and repRev rewrite history and are restricted to admins; delRev refuses to delete the initial revision.
- `TOP-R09` New topics may be created from a template topic whose metadata (except TOPICMOVED and structural keys) is copied to the new topic.
- `TOP-R10` Mandatory form fields missing from both the query and existing metadata abort the save with an error naming the missing fields.
- `TOP-R11` Hidden save actions checkpoint, quietsave and preview behave as save variants; checkpoint keeps the edit lease alive.
- `TOP-R12` Dynamic topic names with ten or more X characters or an AUTOINC marker are resolved to the next available numbered title on save.
- `TOP-R13` Search matches topic text and metadata within a caller-defined scope and filters out topics the user cannot view.
- `TOP-R14` Plugin handlers intercept lifecycle events - beforeSaveHandler and afterSaveHandler around saves, afterRenameHandler around moves.
- `TOP-R15` Every save, rename and admin revision command writes an entry to the web's .changes log and the configured application log.

**Stories:**
- `TOP-UC01` [P1] User edits and saves an existing topic (TOP-R01, TOP-R02, TOP-R04)
  - Given a topic the user can change, when they save text, then a new revision is appended with TOPICINFO recording user and time
  - Given an edit lease held by the user, when the save completes, then the lease is cleared
- `TOP-UC02` [P1] Two users edit the same topic concurrently (TOP-R05, TOP-R06)
  - Given a topic modified by another user since my edit began, when I save, then the texts are merged and a merge notice is shown
  - Given the previous revision was authored by me, when I save, then merge is skipped
- `TOP-UC03` [P2] Admin rewrites a spammed topic's history (TOP-R08)
  - Given an admin, when delRev runs on a topic with revisions, then the top revision is removed and the previous one restored
  - Given a non-admin, when cmd=delRev is submitted, then access is denied
- `TOP-UC04` [P2] User moves a topic to another web (TOP-R07)
  - Given CHANGE permission on both webs, when a topic is moved, then changes are recorded in both and plugins are notified

## access (ACC) - Access control - ALLOW/DENY lists at root, web and topic level, dynamic expansion, group membership and admin bypass.
- **AccessRule**: level, mode, allow, deny
- **AccessCache**: user, isadmin, allowview, failure
- `ACC-R01` Permissions are checked per action mode - VIEW, CHANGE, CREATE, RENAME, DELETE, UPLOAD - against DENY then ALLOW lists at topic, web and root level.
- `ACC-R02` Topic-level ALLOWTOPIC or DENYTOPIC settings override web-level ALLOWWEB/DENYWEB, which override root-level settings.
- `ACC-R03` When ALLOWTOPIC is defined and non-empty, the user must be in it; membership is tested against the expanded variable value.
- `ACC-R04` When DYNAMIC_ACCESS_CONTROL is enabled at web level, access control values containing % are expanded as wiki variables before membership is tested.
- `ACC-R05` Dynamic expansion only happens for topics in the session's own web; foreign-web dynamic values are treated as literal non-matching strings.
- `ACC-R06` Admins bypass every deny and allow check; admin status comes from the user mapping and is cached per session.
- `ACC-R07` Only view permission and admin membership are cached per session; change and rename checks always re-evaluate.
- `ACC-R08` Access lists accept comma/space separated wiki names, logins and group ids; group membership expands through the user mapping.
- `ACC-R09` Configuration-level rules under {Access}{Topic}{name} take precedence over topic text settings for the same mode.
- `ACC-R10` DENYROOT and ALLOWROOT apply only when no web is specified in the check.
- `ACC-R11` A recursive access check returns allow immediately to prevent infinite recursion during variable expansion.
- `ACC-R12` Web-level view results are cached only for static (non-dynamic) DENYWEB/ALLOWWEB combinations.

**Stories:**
- `ACC-UC01` [P1] Admin restricts a web to a group (ACC-R02, ACC-R08, ACC-R06)
  - Given ALLOWWEBCHANGE set to a group name, when a non-member tries to edit, then access is denied
  - Given an admin, when any check runs, then it returns allow regardless of lists
- `ACC-UC02` [P1] Topic owner hides a topic from anonymous users (ACC-R01, ACC-R03)
  - Given ALLOWTOPICVIEW set to a user list, when anonymous views, then access is denied unless listed
- `ACC-UC03` [P2] Web uses dynamic access control with variables (ACC-R04, ACC-R05)
  - Given DYNAMIC_ACCESS_CONTROL on, when ALLOWTOPICCHANGE contains %VAR%, then the expanded value decides membership

## webs (WEB) - Webs - top-level content namespaces that group topics, hold WebPreferences and can be nested, created and removed.
- **Web**: name, parent, topic_count
- **WebPreferences**: web, values
- `WEB-R01` A web is a directory of topics addressed as Web.Topic; nested webs use dot-separated names mapped to path separators.
- `WEB-R02` Each web has a WebPreferences topic (WebPreferences) holding web-level settings including access control defaults.
- `WEB-R03` Web-level preference lookup walks up containing webs so a subweb inherits parent web settings.
- `WEB-R04` createWeb provisions a new web with its WebPreferences topic; removeWeb deletes the web and its topics.
- `WEB-R05` moveWeb relocates an entire web including subwebs and records the move in change logs.
- `WEB-R06` getListOfWebs distinguishes public and private webs; private webs are hidden from listings for unauthorized users.
- `WEB-R07` Topic parentage is tracked via TOPICPARENT metadata and forms an arbitrary hierarchy independent of web nesting.

**Stories:**
- `WEB-UC01` [P1] Admin creates a project web (WEB-R04, WEB-R02)
  - Given admin rights, when createWeb runs, then the web directory and WebPreferences topic exist
- `WEB-UC02` [P2] User browses nested webs (WEB-R01, WEB-R03, WEB-R06)
  - Given nested webs, when listing webs, then only public webs visible to the user appear

## users (USR) - Users and authentication - registration, login managers, password policy, groups and canonical user id mapping.
- **User**: cUID, login, wikiname, emails, must_change_password, data
- **Group**: name, members
- **LoginSession**: sid, user, created
- `USR-R01` User identities are canonical user ids (cUID) resolved through a pluggable user mapping; login names and wiki names map to the same cUID.
- `USR-R02` Registration is only possible when EnableNewUserRegistration is on; new users may require admin approval before activation.
- `USR-R03` Login managers are pluggable - ApacheLogin trusts the web server, TemplateLogin authenticates against the user database, Session manages CGI sessions.
- `USR-R04` Sessions are tracked by a TWIKISID cookie or session id parameter; IP-to-SID mapping is an optional fallback.
- `USR-R05` A user flagged must_change_password is redirected to the ChangePassword topic on every request until the password is changed.
- `USR-R06` Groups are named lists of members resolvable through the user mapping and used inside access control lists.
- `USR-R07` Passwords are stored hashed by the password handler; random passwords can be generated for new accounts.
- `USR-R08` Admin status is determined by membership in the configured super admin group or web admin group, depending on AdminDomain.
- `USR-R09` Bulk registration reads user rows from a designated topic and registers each valid row, logging failures per row.

**Stories:**
- `USR-UC01` [P1] New user registers and logs in (USR-R02, USR-R03, USR-R04)
  - Given registration enabled, when a user submits the register form, then an account is created pending approval if required
  - Given valid credentials, when login succeeds, then a session cookie establishes the user for subsequent requests
- `USR-UC02` [P2] Admin approves pending registrations (USR-R02, USR-R09)
  - Given pending registrations, when the admin approves, then the users become active

## attachments (ATT) - Attachments - versioned binary files bound to a topic, with upload permission checks, hidden flag and move support.
- **Attachment**: web, topic, name, revisions, hidden, size, uploaded_by
- **AttachmentMeta**: comment, date, user
- `ATT-R01` Uploading or updating an attachment requires CHANGE permission on the host topic.
- `ATT-R02` Each attachment upload appends a revision storing comment, date and uploading user, like topic revisions.
- `ATT-R03` Attachments can be flagged hidden so they do not appear in the normal topic attachment listing.
- `ATT-R04` Attachment metadata is recorded in topic meta under FILEATTACHMENT entries and rendered by formatVersions.
- `ATT-R05` moveAttachment relocates an attachment between topics or webs preserving its revision history.
- `ATT-R06` Attachment names follow topic-name validation; illegal characters are rejected or normalized on upload.
- `ATT-R07` Property-only saves update attachment attributes without replacing the file content.

**Stories:**
- `ATT-UC01` [P1] User uploads a file to a topic (ATT-R01, ATT-R02)
  - Given CHANGE permission, when a file is uploaded, then a new attachment revision is stored with user and comment
  - Given no CHANGE permission, when upload is attempted, then access is denied
- `ATT-UC02` [P2] User hides an attachment from the topic view (ATT-R03, ATT-R04)
  - Given an attachment, when hidden is set, then it is excluded from the default attachment list

## prefs (PRF) - Preferences - hierarchical settings resolution across local, topic, web, user, global and site levels with Set/Local finalization.
- **Preference**: name, value, level, final
- **PrefsStack**: levels
- `PRF-R01` Preferences resolve through a stack - local, topic, web (including containing webs), user and global levels - with the most specific level winning.
- `PRF-R02` A preference marked final at a level stops resolution; isFinalised reports whether any stack level finalizes the key.
- `PRF-R03` Set and Local preference types in topic text control whether the value applies only locally or is pushed to the named level.
- `PRF-R04` Web-level access control values are read from the web's WebPreferences topic, merging containing-web settings.
- `PRF-R05` Topic-level security settings (DENYTOPIC*, ALLOWTOPIC*) are read from the topic text or its meta without using the cached prefs stack.
- `PRF-R06` The Meta object embeds preference entries as PREFERENCE records inside topic metadata.

**Stories:**
- `PRF-UC01` [P1] Web admin sets a web-wide preference (PRF-R02, PRF-R04)
  - Given a Set preference in WebPreferences, when any topic in the web reads it, then the web value applies unless overridden
- `PRF-UC02` [P2] Access check reads topic security settings bypassing cache (PRF-R05)
  - Given DENYTOPICCHANGE in topic text, when access is checked, then the value is read fresh from the topic

## Non-functional
- `NF01` Revision history is stored through the RCS store layer; every save appends a revision unless it replaces the top revision within the configured window.
- `NF02` Topic metadata is embedded in the topic text as typed META blocks (TOPICINFO, TOPICPARENT, FORM, FIELD, FILEATTACHMENT, TOPICMOVED) parsed on read.
- `NF03` Access decisions are cached per session for view permission and admin membership only; change and rename checks are never cached.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes TWiki 6.1.0 (Kampala release, SVN r30610) extracted from the SourceForge release tarball; TWiki has no canonical GitHub repository.
- `A02` The commit field records the SHA-1 of the TWiki-6.1.0.tgz release artifact since no VCS commit is published for the tarball.
- `A03` Contrib plugins, skins and the REST API detail are out of scope; core lib/TWiki behavior is the extraction focus.

## Constraints
- **team**: na: upstream is the open-source TWiki project (SourceForge release tarball), no fixed delivery team
- **deadline**: na: community-driven release cadence, no fixed deadline
- **budget_monthly**: na: self-hosted Perl application; hosting cost belongs to the operator
- **infra_allowed**: ['apache httpd with CGI or mod_perl', 'posix filesystem for data/', 'RCS revision binaries']
- **infra_forbidden**: ['dedicated database server']

## Technical plan
- **runtime**: Perl CGI scripts executed by Apache httpd (mod_perl or plain CGI)
- **storage**: Plain-text topic files under data/ with embedded typed META blocks (TOPICINFO, TOPICPARENT, FORM, FIELD)
- **revisions**: RCS store (ci/co) holding topic and attachment revision history
- **access**: Per-session cached evaluation of ALLOW/DENY lists at root, web and topic level
- **hosting**: Source tarball deployed on any POSIX host with a web server and writable data directory
- `D01` A topic is a single text file whose metadata lives inside the text as typed META blocks instead of separate database rows
  - because: Revision control, diff-friendly storage and zero-DB deployment all come from one file per topic (NF02, TOP-R02)
  - rejected: Relational database schema for topics and metadata
  - accepted_loss: Metadata is parsed on every read and topic writes are whole-file rewrites
  - revisit_when: Topic count or concurrent-edit volume makes file locking the bottleneck
- `D02` All persistent state lives on the filesystem under data/ with no database dependency
  - because: TWiki targets simple shared hosting where only CGI and a writable directory are guaranteed
  - rejected: Introducing a required RDBMS for users, sessions and ACLs
  - accepted_loss: No transactions; consistency relies on the .changes log and file-level locking
  - revisit_when: A deployment needs transactional multi-record updates
- `D03` Preferences resolve through a level stack (topic, web, user, global) with final-level short-circuiting
  - because: Web and topic overrides must work without copying global configuration (PRF-R01, WEB-R03)
  - rejected: Single global configuration with per-web copies
  - accepted_loss: Every preference lookup walks the stack and parses WebPreferences topics
  - revisit_when: Preference resolution shows up in profiling as a hot path

## Data model
- **Topic**: web, name, text, meta, revision
  - web -> Web (many-to-one)
  - meta -> TopicMeta (one-to-one)
- **TopicMeta**: TOPICINFO, TOPICPARENT, FORM, FIELD, FILEATTACHMENT, TOPICMOVED, PREFERENCE
- **Lease**: web, topic, user, expires
  - topic -> Topic (many-to-one)
  - user -> User (many-to-one)
- **Attachment**: web, topic, name, revisions, hidden, size, uploaded_by
  - topic -> Topic (many-to-one)
  - uploaded_by -> User (many-to-one)
- **AttachmentMeta**: comment, date, user
  - user -> User (many-to-one)
- **AccessRule**: level, mode, allow, deny
- **AccessCache**: user, isadmin, allowview, failure
  - user -> User (many-to-one)
- **Preference**: name, value, level, final
- **PrefsStack**: levels
- **User**: cUID, login, wikiname, emails, must_change_password, data
- **Group**: name, members
- **LoginSession**: sid, user, created
  - user -> User (many-to-one)
- **Web**: name, parent, topic_count
  - parent -> Web (many-to-one)
- **WebPreferences**: web, values
  - web -> Web (many-to-one)

## Contracts
- Contract `view_cgi` [http] TWiki Browser -> topics -> access -> webs -> users -> attachments -> prefs (E, v, e, r, y,  , s, a, v, e,  , a, n, d,  , v, i, e, w,  , r, e, q, u, i, r, e, s,  , C, H, A, N, G, E,  , o, r,  , V, I, E, W,  , p, e, r, m, i, s, s, i, o, n,  , -, >,  , T, O, P, -, R, 0, 1, ,,  , A, C, C, -, R, 0, 1, ;,  , a, c, c, e, s, s,  , d, e, c, i, s, i, o, n, s,  , a, r, e,  , c, a, c, h, e, d,  , o, n, l, y,  , f, o, r,  , v, i, e, w,  , a, n, d,  , a, d, m, i, n,  , c, h, e, c, k, s,  , -, >,  , A, C, C, -, R, 0, 7)
  - idempotency: GET-style views are read-only; saves are revision-appending operations keyed by topic web+name
  - on_failure: na: synchronous CGI request; failures render error topics or HTTP error pages
- Contract `attachment_upload_cgi` [http] TWiki Browser -> attachments (U, p, l, o, a, d,  , r, e, q, u, i, r, e, s,  , C, H, A, N, G, E,  , p, e, r, m, i, s, s, i, o, n,  , o, n,  , t, h, e,  , h, o, s, t,  , t, o, p, i, c,  , -, >,  , A, T, T, -, R, 0, 1, ;,  , a, t, t, a, c, h, m, e, n, t,  , m, e, t, a, d, a, t, a,  , i, s,  , r, e, c, o, r, d, e, d,  , u, n, d, e, r,  , F, I, L, E, A, T, T, A, C, H, M, E, N, T,  , m, e, t, a,  , -, >,  , A, T, T, -, R, 0, 4)
  - idempotency: Each upload appends a revision; property-only saves update attributes without replacing content (ATT-R07)
  - on_failure: na: synchronous CGI request; upload failures abort the save with an error
- Contract `rcs_revision_store` [job] topics -> RCS store (R, e, v, i, s, i, o, n, s,  , r, e, c, o, r, d,  , n, u, m, b, e, r, ,,  , t, i, m, e, s, t, a, m, p, ,,  , u, s, e, r,  , a, n, d,  , c, o, m, m, e, n, t,  , v, i, a,  , T, O, P, I, C, I, N, F, O,  , -, >,  , T, O, P, -, R, 0, 2, ;,  , a, d, m, i, n,  , h, i, s, t, o, r, y,  , r, e, w, r, i, t, e, s,  , a, r, e,  , r, e, s, t, r, i, c, t, e, d,  , -, >,  , T, O, P, -, R, 0, 8)
  - idempotency: Each save appends exactly one revision unless it replaces the top revision inside the configured window (TOP-R03)
  - on_failure: A failed ci/co leaves the previous revision intact; the save reports the RCS error to the caller
- Contract `change_notification_mail` [event] topics -> TWiki Mailer (E, v, e, r, y,  , s, a, v, e, ,,  , r, e, n, a, m, e,  , a, n, d,  , a, d, m, i, n,  , r, e, v, i, s, i, o, n,  , c, o, m, m, a, n, d,  , w, r, i, t, e, s,  , a,  , ., c, h, a, n, g, e, s,  , e, n, t, r, y,  , -, >,  , T, O, P, -, R, 1, 5)
  - idempotency: Notifications are driven by .changes log entries written once per save, rename or admin command (TOP-R15)
  - on_failure: Mail delivery failures are logged; the topic change itself is already committed

---
Gate status: OK
