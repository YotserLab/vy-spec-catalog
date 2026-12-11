# Spec (generated; do not edit)

**ILIAS is an open-source LMS where admins build container trees, users register, members subscribe via rules, and one access evaluator decides every read and write.**  (size L)

**Users:** global_admin: System administrator who manages users, authentication settings, role templates and object activation; repository_admin: Administrator of a container who manages its members, roles, settings and content items; course_tutor: Person holding a tutor or administrator role inside a course who manages participants and grading; group_tutor: Person holding the tutor role inside a group who manages members; member: Authenticated user who subscribes to courses or groups and accesses content permitted by local roles; anonymous: Visitor without an account who may browse the login and public information screens only; service: Internal components (cron tasks, auth plugins, plugins) that run privileged operations on behalf of the system

**Scope:** user accounts, local password credentials with pluggable encoders, auth modes and inactivity lifecycle; self-registration types, activation links, admin approval and registration access codes with local roles and access limits; repository object model: containers, titles, owners, references, offline status and parent-propagated role permissions; course subscription rules: registration type, period, activation window, member limit, password, confirmation and waiting list; group containers with member and tutor roles and subscription limits; participant administration: add, remove, bulk role assignment, agreements, mailings and unsubscribe; centralized access check pipeline combining RBAC roles, activation conditions, tree path and object-type status checks

**Out of scope:** learning module player internals, SCORM/AICC runtimes and test engines beyond course pass/fail status sync; didactic templates, embedding tools, portfolios, blogs, news, calendar and other content types beyond the container model; file storage backends, WebDAV, upload pipelines and virus scanning; external authentication provider implementations (LDAP, CAS, SAML, Shibboleth, OpenID Connect) beyond auth mode selection; LDAP/External user sync, org unit position permission engine and service-level API details; UI themes, layouts, JavaScript components and template rendering; plugins system internals beyond plugin hook invocations named in rules

## users (USR) - User accounts with local password credentials and pluggable encoders, multiple auth modes, active/inactive lifecycle and inactivity automation.
- **User**: id, login, title, firstname, lastname, email, passwd, passwd_encoding_type, passwd_salt, auth_mode, active, inactivation_date, passwd_policy_reset, last_password_change, is_self_registered, time_limit_unlimited, time_limit_until
- **PasswordEncoder**: name, requires_salt, legacy
- States User: active -> inactive -> active
- `USR-R01` login is the unique account identifier required at creation; the object title stores the full name and the description stores the email.
- `USR-R02` Passwords are never stored in plaintext; they are written through a PasswordEncoder chosen by the configured encoding type (argon2id default, bcrypt, md5 for legacy accounts) and salted when the encoder requires it.
- `USR-R03` Verifying a password succeeds with any still-supported legacy encoder and transparently re-encodes the password to the current encoder; when the encoder needs re-encoding it is also re-encoded.
- `USR-R04` A user with active = 0 cannot authenticate; reactivating sets active = 1 and clears the inactivation date, deactivating sets active = 0 and stamps the inactivation date.
- `USR-R05` A periodic task deactivates accounts that stayed inactive beyond the configured threshold by setting active = 0 and inactivation_date, and later purges accounts whose deactivation exceeded the retention period after sending reminder mails.
- `USR-R06` Each user carries an auth_mode selecting the authentication provider (local, LDAP, CAS, SAML, Shibboleth, OpenID Connect, SOAP); externally authenticated users cannot change their password through the local flow.
- `USR-R07` Password change is allowed only when the auth mode permits modification; a password flagged as expired or demanded can still be changed even when modification is otherwise hidden.
- `USR-R08` passwd_policy_reset marks users whose password predates a policy change and forces a password reset at next login.
- `USR-R09` Users may carry an access time limit with an absolute end timestamp or an unlimited flag; a self-registered user is flagged is_self_registered for later admin review.
- `USR-R10` Deleting a user is a hard delete that destroys the session, removes RBAC and org unit assignments, and explicitly cleans up dependent per-user records such as course memberships, tracking, notifications, portfolios, badges and profile data.

**Stories:**
- `USR-UC01` [P1] Admin creates a local user account (USR-R01, USR-R02, USR-R10)
  - Given a global admin, when they create a user with a unique login, full name and email, then the account is stored inactive-or-active per creation context with an encoded password and the user object links to its user data
  - Given a duplicate login, when creation is attempted, then the account is rejected
- `USR-UC02` [P1] User logs in with local credentials (USR-R03, USR-R04, USR-R06)
  - Given an active local user, when they submit login and password, then the stored hash is verified and legacy encodings are re-encoded transparently
  - Given an inactive user or an external auth mode, when they attempt local login, then authentication is denied or redirected to the external provider
- `USR-UC03` [P1] User changes their own password (USR-R07, USR-R08, USR-R09)
  - Given a logged-in local user, when they submit a new password satisfying the policy, then the password is re-encoded and last_password_change is updated
  - Given an externally authenticated user, when they request a password change, then the action is denied
  - Given a user with passwd_policy_reset, when they log in, then they are forced through the password change flow
- `USR-UC04` [P2] Cron deactivates long-inactive accounts (USR-R04, USR-R05)
  - Given users inactive beyond the configured threshold, when the periodic task runs, then their accounts are set inactive with an inactivation date and reminder mails are scheduled

## registration (REG) - Self-registration of user accounts through five modes (disabled, direct, approval, activation link, codes) with role selection, access codes carrying local roles and access limitations.
- **RegistrationSettings**: registration_type, role_mode, fixed_role, approved_roles_by_domain, access_limitation, password_generation, hash_lifetime_minutes
- **RegistrationCode**: code, role_local, alimit, alimitdt, used, valid_until
- **RegistrationRequest**: user_id, status, requested_roles, approved_roles
- States RegistrationRequest: submitted -> pending_approval -> approved | rejected
- States RegistrationCode: unused -> used
- `REG-R01` Self-registration is disabled when registration_type is disabled; the form is not shown.
- `REG-R02` registration_type direct activates the account immediately; codes activates immediately only when a valid unused code is presented; approval and activation leave the account inactive.
- `REG-R03` approval mode leaves the account inactive until an admin approves the request; the admin may restrict the granted roles to a subset of those requested or allowed by domain.
- `REG-R04` activation mode (dual opt-in) creates an inactive account and sends an activation link whose embedded code expires after the configured hash lifetime (minimum 60 minutes); activating sets the account active.
- `REG-R05` Role assignment mode may be fixed (single preconfigured role), email-based (admin maps email domains to roles), or user-selectable among admin-approved roles.
- `REG-R06` When password generation is enabled the system generates the password and mails it; otherwise the user supplies it.
- `REG-R07` Registration access codes are single-use: presenting a code marks it used, may attach local role grants, and may carry an access limitation (absolute date or relative duration) that overrides the role-based limitation.
- `REG-R08` A code-supplied access limitation overrides any configured per-role access limitation; without either, the account has unlimited access time.
- `REG-R09` Anonymous users cannot submit registration; a logged-in user is redirected away from the registration form.
- `REG-R10` Registration mails differ by outcome: direct/codes log the user in, approval informs admins of a pending request, activation sends the opt-in link.

**Stories:**
- `REG-UC01` [P1] Anonymous visitor registers under direct mode (REG-R02, REG-R05, REG-R09)
  - Given registration_type direct and anonymous visitor, when they submit valid form data, then the account is created active and marked self-registered and they are logged in
  - Given a logged-in member, when they open the registration form, then they are redirected
- `REG-UC02` [P1] Registration under approval mode (REG-R02, REG-R03, REG-R10)
  - Given registration_type approval, when a visitor submits the form, then the account is created inactive and admins receive a notification
  - Given a pending request, when an admin approves with a subset of roles, then the account becomes active with exactly those roles
- `REG-UC03` [P1] Dual opt-in activation registration (REG-R04, REG-R10)
  - Given registration_type activation, when a visitor submits the form, then the account stays inactive and an activation mail with a time-limited code is sent
  - Given the visitor clicks the activation link within the hash lifetime, when the link is validated, then the account becomes active
  - Given the activation link is used after the hash lifetime expired, when it is validated, then activation is refused
- `REG-UC04` [P2] Registration with an access code carrying roles and limit (REG-R07, REG-R08)
  - Given codes enabled and a valid unused code with local roles and an absolute access limit, when the user registers, then the code is consumed, the local roles are granted, and the account time limit ends at that date
  - Given the same code presented twice, when the second registration occurs, then it is rejected as already used

## repositories (REP) - Repository object model — containers (crs, grp, cat, file, fpg...) organized in a tree, with references, owner, titles and parent-propagated role permissions.
- **RepositoryObject**: obj_id, ref_id, type, title, description, owner, parent_ref_id, import_id, offline_status
- **ObjectReference**: obj_id, ref_id, tree_id
- **RoleAssignment**: ref_id, role_id, user_id
- States RepositoryObject: online -> offline
- States ObjectReference: active -> deleted
- `REP-R01` Every repository object is a typed row in object_data with a unique obj_id and a ref_id used in the tree and permission model; the type string (crs, grp, cat, fle, ...) determines which GUI and business rules apply.
- `REP-R02` Titles are limited to 255 characters, short descriptions to 128 and long descriptions to 4000; titles are required.
- `REP-R03` Objects are placed in a tree under a parent reference id; containers can hold other objects and non-containers are leaves.
- `REP-R04` The same object data may be referenced multiple times in the tree through object_reference rows; deleting an object removes its reference entry and is refused while references remain.
- `REP-R05` On creation the object inherits role permissions from its parent: every role effective on the parent is granted the operations the new object's type allows for that role.
- `REP-R06` Each object has an owner user id and an optional import id used by import/export and cloning tooling.
- `REP-R07` Selected object types support an offline status flag that marks the object as renderable without database access.
- `REP-R08` Cloning an object copies it with its settings and optionally its sub-objects into a target container, generating a new obj_id and ref_id.
- `REP-R09` Creating a reference inserts a new node in the tree pointing at existing object data without duplicating settings.
- `REP-R10` Deleting a container cascades through its tree children; each child type performs its own cleanup of registrations, progress and attached data.

**Stories:**
- `REP-UC01` [P1] Admin creates a course inside a category (REP-R01, REP-R03, REP-R05)
  - Given an admin with create permission on the parent category, when they create a course, then a typed object row is stored, inserted under the parent ref_id, and parent role permissions are propagated to the new ref_id
- `REP-UC02` [P2] Admin references an existing object in another tree location (REP-R04, REP-R09)
  - Given an existing file object, when an admin adds a reference to it under another parent, then a new tree node shares the same obj_id with a distinct ref_id
  - Given the object still has references, when delete is attempted, then the reference deletion is refused until references are removed
- `REP-UC03` [P2] Admin clones a course with contents (REP-R08, REP-R06)
  - Given a source course, when it is cloned into a target container with contents enabled, then a new object and ref are created carrying copied settings and a new owner/import identity

## courses (CRS) - Course container with subscription configuration (direct, password, confirmation), registration period, activation window, member limits, waiting list and learning-progress status sync.
- **Course**: obj_id, ref_id, title, registration_access_code, subscription_type, subscription_limitation_type, subscription_start, subscription_end, activation_start, activation_end, subscription_unlimited, subscription_max_members, subscription_min_members, subscription_password, subscription_membership_limitation, waiting_list_mode, status_determination
- **CourseSubscriber**: course_ref_id, user_id, status, subscription_time
- **CourseWaitingEntry**: course_ref_id, user_id, position
- States Course: live -> deleted
- States CourseSubscriber: subscriber -> member | subscriber -> removed
- `CRS-R01` A course is a repository container of type crs whose content is a tree of learning modules and sections managed through the repository model.
- `CRS-R02` subscription_type selects direct enrollment, password-protected enrollment or confirmation request; password mode compares the submitted password to the stored subscription password with strict string comparison.
- `CRS-R03` subscription_limitation_type controls self-enrollment: enabled allows anyone meeting conditions to subscribe, disabled restricts enrollment to admin assignment.
- `CRS-R04` Registration is only possible during the subscription period unless unlimited; subscription_max_members must be greater than or equal to subscription_min_members when both are set.
- `CRS-R05` When subscription_membership_limitation is set, subscribing assigns the member role with a per-role user limit equal to subscription_max_members and fails if the limit cannot be granted.
- `CRS-R06` If the course is full and the waiting list is enabled, a new registrant is appended to the waiting list instead of becoming a member and receives its position; autofill mode notifies admins when a slot frees.
- `CRS-R07` Confirmation subscription type creates a subscriber (pending) record instead of a member; an admin or tutor must promote the subscriber to member.
- `CRS-R08` Courses support an optional registration access code that, when enabled, must match for self-enrollment.
- `CRS-R09` An activation period (activation start/end) may restrict when members may access the course content independently of the subscription period.
- `CRS-R10` Course pass/fail status for a member is determined either automatically from learning progress (LP) or manually by tutors, per the configured status_determination mode.
- `CRS-R11` Leaving a course removes the member role; when the agreement is enabled the member must accept terms before subscribing and unsubscribing is blocked while restrictions apply.
- `CRS-R12` Upon membership changes the course notifies admins and the affected user by mail; forum participation is auto-provisioned for new members when forums exist.

**Stories:**
- `CRS-UC01` [P1] Visitor subscribes to an open course (CRS-R02, CRS-R03, CRS-R05)
  - Given a course with direct subscription inside its period, when an authenticated non-member subscribes, then they receive the member role and are redirected to pending content
  - Given password mode, when the wrong password is submitted, then the subscription fails with a password error
- `CRS-UC02` [P1] Member joins a full course via waiting list (CRS-R06)
  - Given a course at max members with waiting list enabled, when a user subscribes, then they are added to the waiting list with a position and admins are notified
  - Given a vacancy opens and autofill is configured, when the system fills it, then the waiting-list entry is promoted to member
- `CRS-UC03` [P2] Tutor manages course participants (CRS-R05, CRS-R07, CRS-R10)
  - Given a tutor, when they remove a participant, then the member role is revoked and the user is notified
  - Given confirmation mode, when a subscriber requests enrollment, then a pending subscriber entry exists until approved
- `CRS-UC04` [P2] Member completes course content (CRS-R10)
  - Given status_determination LP, when a member completes all required learning modules, then their passed status and timestamp are updated automatically

## groups (GRP) - Group container — a course-independent user group with registration modes (deactivated, direct, request, password), group types (closed, open, public), member/tutor roles, limits and waiting list.
- **Group**: obj_id, ref_id, title, group_type, registration, registration_password, access_code, max_members, min_members, waiting_list
- **GroupMember**: group_ref_id, user_id, role, registration_time
- States Group: live -> deleted
- States GroupMember: member -> removed
- `GRP-R01` A group is a repository container of type grp whose members do not require a course context; member records carry a role (member or tutor) distinct from RBAC object roles.
- `GRP-R02` group_type is one of closed (invite/admin-managed only), open (self-enrollment allowed) or public (visible and joinable by any registered user).
- `GRP-R03` registration mode is one of deactivated, direct, request (join requires admin approval) or password (requires the group registration password).
- `GRP-R04` An optional access code must match when enabled for self-enrollment.
- `GRP-R05` max_members caps membership; when full, the optional waiting list queues join requests and notifies the group tutors.
- `GRP-R06` The creator of a group automatically receives the tutor role so the group is never left unmanaged.
- `GRP-R07` Members may leave the group unless restricted by agreement or admin settings; leaving removes their member record.
- `GRP-R08` Group membership changes notify the tutors and the affected user; tutors can bulk-add users from the user pool.
- `GRP-R09` Group member lists can be exported and printed through the same participant table used by courses.
- `GRP-R10` Deleting a group removes the container and its member and waiting-list records.

**Stories:**
- `GRP-UC01` [P1] User joins an open group (GRP-R02, GRP-R03, GRP-R06)
  - Given a group of type open with direct registration, when a registered user joins, then a member record is created immediately
  - Given a group of type closed, when a non-member tries to join, then the join is refused
- `GRP-UC02` [P1] Join request requiring approval (GRP-R03, GRP-R05)
  - Given registration mode request, when a user requests to join, then the request is queued for tutor approval instead of granting membership
  - Given the group is full and waiting list enabled, when a user requests to join, then they enter the waiting list with a position
- `GRP-UC03` [P2] Tutor manages group members (GRP-R05, GRP-R08)
  - Given a group tutor, when they bulk-add users, then each gains member status and notifications are sent
  - Given a member leaves, when confirmed, then their member record is removed

## membership (MBR) - Participant administration shared by courses, groups and sessions — role assignment (admin, tutor, member), subscribers, waiting list, agreements, pass/block flags, notifications and mailings.
- **Participant**: obj_id, usr_id, role, passed, blocked, notification
- **Subscriber**: obj_id, usr_id, subject, sub_time
- **WaitingListEntry**: obj_id, usr_id, position
- **MemberAgreement**: obj_id, usr_id, accepted
- States Participant: member -> removed
- States Subscriber: subscribed -> approved -> member | subscriber -> removed
- States WaitingListEntry: queued -> promoted | queued -> removed
- `MBR-R01` Participant roles are a fixed set per container type: course admin, course tutor, course member, group admin, group member and session/learning-sequence variants; the anonymous user can never be added.
- `MBR-R02` Adding a participant assigns the corresponding RBAC role on the container ref_id, removes any pending subscriber record and deletes the user's waiting-list entry for that container.
- `MBR-R03` Adding an already-assigned user is a no-op returning false; only users not already participants can be added.
- `MBR-R04` Subscribers are users who requested enrollment under confirmation mode and are stored with subject and subscription time until promoted or removed.
- `MBR-R05` The waiting list is a per-container ordered queue; entries are removed automatically when the user becomes a participant.
- `MBR-R06` Each participant row in obj_members stores passed, blocked and notification flags controlling pass/fail display, access blocking and mail notifications.
- `MBR-R07` Passing or failing is recorded per user per container with a timestamp; tutors can update it manually and course LP mode can update it from learning progress.
- `MBR-R08` When a member agreement is enabled, subscribing requires accepting the agreement; tutors can view and revoke acceptances.
- `MBR-R09` Tutors can send mails to selected participants with configurable context (all members, tutors, admins) and optional attachments.
- `MBR-R10` Participant changes raise addParticipant/removeParticipant events consumed by forum provisioning, LP sync, notifications and badges.
- `MBR-R11` Participant and subscriber lists support filtering, sorting and export for tutors and admins.

**Stories:**
- `MBR-UC01` [P1] Tutor adds members directly to a course (MBR-R01, MBR-R02, MBR-R03)
  - Given a tutor, when they add a user as member, then the member RBAC role is assigned on the course, any subscriber record and waiting-list entry are cleared, and events fire
  - Given the user is already a participant, when add is attempted, then nothing changes
- `MBR-UC02` [P1] Tutor promotes subscribers and manages waiting list (MBR-R04, MBR-R05, MBR-R07)
  - Given pending subscribers, when a tutor approves one, then the subscriber becomes a member participant with the member role
  - Given waiting-list entries, when capacity frees, then entries are promoted in order or removed
- `MBR-UC03` [P2] Tutor mails selected participants (MBR-R09, MBR-R11)
  - Given a filtered participant selection, when the tutor sends a mail with a chosen context, then the mail is dispatched to the selected users

## access-control (ACC) - Centralized access evaluation — RBAC role assignments per object combined with activation conditions, tree path checks, object-type status checks and position-based permissions.
- **Role**: obj_id, parent_ref_id, title, type
- **RoleTemplate**: obj_id, operations
- **ObjectPermission**: ref_id, role_id, operations
- **AccessLogEntry**: user_id, ref_id, operation, result
- `ACC-R01` Every access question is answered by a single evaluator checking, in order: in-request cache, tree validity, RBAC permission on the target object, object activation, read permission on all ancestors (path check) and object-type status checks.
- `ACC-R02` RBAC grants are stored as (ref_id, role, operations); a user gets an operation when any of their roles on the object or its ancestors grants it, with parent grants propagating downward at object creation.
- `ACC-R03` The system folder is always readable by any user for the read operation regardless of roles.
- `ACC-R04` Object activation is controlled per user per object: an object may be inactive for a user even when roles would grant access, and activation changes bypass result caching.
- `ACC-R05` Condition checks (currently applied to read) can deny access based on dynamic state such as subscription period or membership and their results are never cached.
- `ACC-R06` Each object type implements its own status check that can veto otherwise granted access (for example restricted member lists or viewing conditions).
- `ACC-R07` Role templates define reusable operation sets per object type; admins can adopt a template onto an object to replace or extend its role permissions.
- `ACC-R08` OrgUnit positions provide an alternative authorization path: position-based permissions can grant or deny operations independent of RBAC roles and can filter lists of users.
- `ACC-R09` Access decisions are cached in memory per request and granted results may be persisted; condition and status-check denials are deliberately excluded from persistent caching.
- `ACC-R10` Every role and permission change is written to the RBAC log and object log for audit.

**Stories:**
- `ACC-UC01` [P1] Member reads a course they are enrolled in (ACC-R01, ACC-R02, ACC-R06)
  - Given a member role granting read on the course ref_id and an active parent chain, when they open the course, then all pipeline checks pass and access is granted
  - Given a user without any granting role, when they open the course, then the RBAC check denies before later stages
- `ACC-UC02` [P1] Admin restricts an object to selected users via activation (ACC-R04, ACC-R09)
  - Given an object where an admin deactivated access for a user, when that user requests it, then activation check denies even though RBAC would grant
  - Given the activation state changes, when the user retries, then the decision is recomputed because such denials are not persistently cached
- `ACC-UC03` [P2] Admin adopts a role template on a new container (ACC-R02, ACC-R07)
  - Given a role template for the object type, when the admin adopts it, then the object's roles receive the template's operations and parent-propagation rules still apply

## Non-functional
- `NF01` Passwords are stored only through password encoders (argon2id default, bcrypt, md5 legacy) and verification re-encodes outdated hashes on successful login.
- `NF02` User login is unique across the user table and required; usernames are case-insensitive per configured policy.
- `NF03` Every permission check runs through a single access evaluator that caches results per request and may cache granted decisions in the database.
- `NF04` Objects support an offline status flag allowing selected types to render without database access.
- `NF05` Audit events for object and role changes are written to dedicated log tables (RBAC log, object log).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream ilias-elearning/ilias (now ILIAS-eLearning/ILIAS) at commit 0b5afb90a8a189ce261341968cf0ebb6557e2579 on branch release_11, under components/ILIAS.
- `A02` Coverage is partial: learning-content types, tests, communication tools and administrative screens are summarized only where they intersect the extracted domains.
- `A03` OrgUnit position-based access is treated as an alternative authorization source inside the access pipeline; its hierarchy management is not specified.
- `A04` Mail delivery is described only as notification side effects of registration and membership actions; SMTP configuration is out of scope.

## Constraints
- **team**: na: catalog spec; upstream maintained by the ILIAS e.V. open-source community
- **deadline**: na: catalog spec extracted from upstream, not a delivery project
- **budget_monthly**: na: open-source GPL; only hosting costs apply
- **infra_allowed**: ['single-host LAMP-style deployment (web server + PHP-FPM + MySQL/MariaDB)', 'LDAP, CAS and SAML2 identity providers for authentication']
- **infra_forbidden**: ['microservice split (upstream ships one PHP monolith under components/ILIAS)']

## Technical plan
- **backend**: PHP 8.3/8.4 monolith under components/ILIAS with server-rendered templates
- **database**: MySQL 8 or MariaDB 10.5+ single relational database
- **auth**: pluggable auth plugins: local passwords, LDAP, CAS, SAML2/Shibboleth via SimpleSAMLphp
- **async**: cron-triggered background tasks and direct mail sending; no message broker
- **frontend**: server-rendered UI with jQuery-based client components
- `D01` Keep the whole platform as one PHP monolith with component libraries
  - because: upstream ships a single deployable under components/ILIAS; a modular monolith keeps repository objects, roles and the access pipeline consistent
  - rejected: splitting domains into separate services
  - accepted_loss: scaling is vertical and upgrades touch the whole codebase
  - revisit_when: constraints require horizontal scaling beyond one application server
- `D02` Answer every access question through a single evaluator pipeline (cache, RBAC grants, activation, tree path, type status)
  - because: ACC-R01 requires one ordered decision path so permission logic cannot diverge per module
  - rejected: per-module ad-hoc permission checks
  - accepted_loss: every request pays the full pipeline cost unless cached
  - revisit_when: a new object type cannot express its veto inside the status-check hook
- `D03` Model permissions as (ref_id, role, operations) grants inherited from parent objects
  - because: REP-R05 propagates role permissions down the repository tree without duplicating rows
  - rejected: per-user ACL rows copied to every child object
  - accepted_loss: permission resolution must walk the ancestor chain
  - revisit_when: deep trees make ancestor resolution measurably slow
- `D04` Abstract password storage behind PasswordEncoder plugins with transparent re-encoding of legacy hashes
  - because: USR-R02/USR-R03 keep old md5/bcrypt accounts working while new passwords use argon2id
  - rejected: a single hardcoded hashing algorithm
  - accepted_loss: encoder selection and salt handling complexity
  - revisit_when: all supported legacy encoders are retired

## Data model
- **User**: id, login, title, firstname, lastname, email, passwd, passwd_encoding_type, passwd_salt, auth_mode, active, inactivation_date, passwd_policy_reset, last_password_change, is_self_registered, time_limit_unlimited, time_limit_until
  - passwd_encoding_type -> PasswordEncoder (many-to-one)
- **PasswordEncoder**: name, requires_salt, legacy
- **RepositoryObject**: obj_id, ref_id, type, title, description, owner, parent_ref_id, import_id, offline_status
  - parent_ref_id -> RepositoryObject (many-to-one)
  - owner -> User (many-to-one)
- **ObjectReference**: obj_id, ref_id, tree_id
  - ref_id -> RepositoryObject (many-to-one)
- **Role**: obj_id, parent_ref_id, title, type
  - parent_ref_id -> RepositoryObject (many-to-one)
- **RoleTemplate**: obj_id, operations
- **ObjectPermission**: ref_id, role_id, operations
  - role_id -> Role (many-to-one)
  - ref_id -> RepositoryObject (many-to-one)
- **RoleAssignment**: ref_id, role_id, user_id
  - role_id -> Role (many-to-one)
  - ref_id -> RepositoryObject (many-to-one)
  - user_id -> User (many-to-one)
- **AccessLogEntry**: user_id, ref_id, operation, result
  - user_id -> User (many-to-one)
  - ref_id -> RepositoryObject (many-to-one)
- **Course**: obj_id, ref_id, title, registration_access_code, subscription_type, subscription_limitation_type, subscription_start, subscription_end, activation_start, activation_end, subscription_unlimited, subscription_max_members, subscription_min_members, subscription_password, subscription_membership_limitation, waiting_list_mode, status_determination
  - ref_id -> RepositoryObject (one-to-one)
- **CourseSubscriber**: course_ref_id, user_id, status, subscription_time
  - course_ref_id -> Course (many-to-one)
  - user_id -> User (many-to-one)
- **CourseWaitingEntry**: course_ref_id, user_id, position
  - course_ref_id -> Course (many-to-one)
  - user_id -> User (many-to-one)
- **Group**: obj_id, ref_id, title, group_type, registration, registration_password, access_code, max_members, min_members, waiting_list
  - ref_id -> RepositoryObject (one-to-one)
- **GroupMember**: group_ref_id, user_id, role, registration_time
  - group_ref_id -> Group (many-to-one)
  - user_id -> User (many-to-one)
- **Participant**: obj_id, usr_id, role, passed, blocked, notification
  - usr_id -> User (many-to-one)
- **Subscriber**: obj_id, usr_id, subject, sub_time
  - usr_id -> User (many-to-one)
- **WaitingListEntry**: obj_id, usr_id, position
  - usr_id -> User (many-to-one)
- **MemberAgreement**: obj_id, usr_id, accepted
  - usr_id -> User (many-to-one)
- **RegistrationSettings**: registration_type, role_mode, fixed_role, approved_roles_by_domain, access_limitation, password_generation, hash_lifetime_minutes
- **RegistrationCode**: code, role_local, alimit, alimitdt, used, valid_until
- **RegistrationRequest**: user_id, status, requested_roles, approved_roles
  - user_id -> User (many-to-one)

## Contracts
- Contract `external_auth_providers` [http] ldap_server -> users (USR-R06)
  - idempotency: stateless auth protocol exchanges per login attempt
- Contract `self_registration_flow` [screen] registration -> users (REG-R02, REG-R04, REG-R07)
  - idempotency: single-use activation links and registration codes prevent duplicate activation
- Contract `membership_notifications` [job] membership -> courses -> groups -> users (MBR-R10, CRS-R12, GRP-R08)
  - idempotency: notification mails are best-effort side effects of membership changes
  - on_failure: mail failures are logged; membership state changes are not rolled back
- Contract `participant_administration` [screen] membership -> courses -> groups (MBR-R01, MBR-R02, MBR-R05)
  - idempotency: adding an existing participant is a no-op returning false (MBR-R03)

---
Gate status: OK
