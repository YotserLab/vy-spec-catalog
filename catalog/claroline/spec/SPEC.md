# Spec (generated; do not edit)

**Claroline Connect is an open-source LMS where admins create workspaces and courses and learners register and learn via role-based permissions.**  (size L)

**Users:** admin: Platform administrator with ROLE_ADMIN who manages users, workspaces and global settings.; workspace-manager: User holding the manager role inside a workspace who administers its content and registrations.; learner: User registered to a course, session or event as a learner.; anonymous: Unauthenticated visitor browsing public catalog content.

**Scope:** User accounts, roles and group-based permissions; Workspaces with self-registration and approval queues; Courses, sessions and events with registrations; Privacy: terms acceptance, policy content and account deletion

**Out of scope:** Learning tools internals (lesson, forum, SCORM player, agenda details); Resource tree/file storage internals; Community/social features and messaging; Frontend rendering and theme system

## users (USR) - User accounts in Claroline Connect: identity, credentials, roles, activity status, expiration and preferences managed by the core user manager.
- **User**: id, uuid, username, email, firstName, lastName, status, roles, groups, personalWorkspace, expirationDate, lastActivity, technical
- **UserPreferences**: userId, locale, viewPreferences
- **ResetPasswordHash**: userId, hash
- States User: registered -> active -> expired | disabled
- `USR-R01` Each user has a unique username used as login identifier plus first and last name and email.
- `USR-R02` Users carry platform roles (ROLE_USER, ROLE_ADMIN, ROLE_ANONYMOUS) and workspace-scoped roles resolved via groups.
- `USR-R03` Online presence is computed from lastActivity: online within 15 minutes, absent within 45 minutes, else offline.
- `USR-R04` Accounts can carry an expiration date set from a configurable account duration at creation.
- `USR-R05` A scheduled job disables users whose last activity is older than a configured threshold.
- `USR-R06` Technical users are flagged and used for system/background operations.
- `USR-R07` Users hold typed preferences (locale, view options) via abstract user preferences.
- `USR-R08` Password reset is done through a per-user reset hash rather than stored plaintext.
- `USR-R09` Users can be marked mail-validated and must accept terms before full use.
- `USR-R10` Each user can own a personal workspace created automatically.
- `USR-R11` Users belong to groups and organizations that scope their effective permissions.
- `USR-R12` Users track a creation date and initialization date for lifecycle reporting.
- `USR-R13` User status can be overridden by an explicit status field; otherwise computed from activity.
- `USR-R14` Email is required for notifications and can carry an administrative code.
- `USR-R15` User removal is performed by admin and cascades to memberships and registrations.

**Stories:**
- `USR-UC01` [P1] Admin creates a learner account (USR-R01, USR-R04)
  - Given an admin, when a user is created with username and email, then an account with expiration date exists
- `USR-UC02` [P1] User logs in and presence updates (USR-R02, USR-R03)
  - Given an authenticated user, when they are active, then status shows online and decays to absent/offline
- `USR-UC03` [P2] Inactive accounts are disabled automatically (USR-R05)
  - Given users inactive beyond the threshold, when the scheduled job runs, then they are disabled
- `USR-UC04` [P2] User resets password via email link (USR-R08)
  - Given a reset request, when the user follows the hash link, then a new password can be set
- `USR-UC05` [P3] New user gets a personal workspace (USR-R10)
  - Given user creation enabled, when a user registers, then a personal workspace is provisioned

## permissions (PER) - Role-based access control: platform/workspace/user roles, groups (including an everyone group), Symfony voters per resource type and workspace manager/collaborator roles.
- **Role**: id, name, type, translationKey, users, groups
- **Group**: id, name, everyone, roles, organization, users
- **WorkspaceRole**: name, type, workspaceUuid
- **VoterDecision**: user, subject, attribute, decision
- `PER-R01` Roles are typed platform, workspace or user and carry a translation key for display.
- `PER-R02` A user gets roles directly and through group membership; group roles are additive.
- `PER-R03` One special group flagged everyone contains all users and is used for public permissions.
- `PER-R04` Groups may be scoped to an organization, restricting membership visibility.
- `PER-R05` Each workspace defines a manager role and a collaborator role used to authorize content actions.
- `PER-R06` Course/session trainings define learner and tutor roles materialized as workspace roles per workspace.
- `PER-R07` Training roles are cloned per workspace as ROLE_WS_<key>_<uuid> to avoid cross-workspace leakage.
- `PER-R08` Authorization decisions are made by Symfony voters evaluating attributes per resource subject.
- `PER-R09` Resource-level permissions live on resource nodes and rights are checked per node.
- `PER-R10` Workspace options can require registration validation before a user gains access.
- `PER-R11` Default workspace role is assigned to self-registered users when no specific role is chosen.
- `PER-R12` Platform admins bypass workspace-level checks for administration actions.
- `PER-R13` Registration type (tutor/learner) determines which workspace role a registrant receives.
- `PER-R14` Group membership and organization references are many-to-many, so users can hold several contexts.
- `PER-R15` Tool-level permissions gate access to individual learning tools inside a workspace.

**Stories:**
- `PER-UC01` [P1] Learner sees only permitted workspace tools (PER-R05, PER-R08, PER-R09)
  - Given a learner role in a workspace, when opening a tool, then the voter checks node rights before access
- `PER-UC02` [P1] Session generates workspace-scoped roles (PER-R06, PER-R07)
  - Given a session with learner/tutor roles, when roles are generated, then workspace-specific ROLE_WS_* roles exist
- `PER-UC03` [P2] Admin creates custom group with roles (PER-R02, PER-R03, PER-R04)
  - Given an admin, when a group is created with selected roles, then members inherit those permissions
- `PER-UC04` [P2] Self-registration requires manager validation (PER-R10, PER-R11)
  - Given registrationValidation enabled, when a user self-registers, then access waits in the queue until approved
- `PER-UC05` [P3] Everyone group grants catalog visibility (PER-R03)
  - Given the everyone group holds a role, when permissions are evaluated, then all users match

## workspaces (WRK) - Workspaces are top-level learning containers (like courses in the LMS sense): they hold roles, options, organizations, registration policy and can be models or personal workspaces.
- **Workspace**: id, uuid, slug, name, model, personal, selfRegistration, registrationValidation, selfUnregistration, maxTeams, defaultRole, managerRole, collaboratorRole, organizations, estimatedDuration, scoreTotal
- **WorkspaceRegistrationQueue**: user, role, workspace
- **WorkspaceOptions**: workspaceId, options
- **WorkspaceView**: workspaceId, userId, lastView
- `WRK-R01` Every workspace has a unique slug used in URLs and a uuid exposed via API.
- `WRK-R02` Workspaces can be flagged as model (template) or personal (user-owned).
- `WRK-R03` A model workspace can be copied to create new workspaces inheriting structure.
- `WRK-R04` Self-registration flag allows users to join the workspace themselves.
- `WRK-R05` Registration-validation flag routes self-registrations into a pending queue for manager approval.
- `WRK-R06` Self-unregistration flag lets members leave the workspace on their own.
- `WRK-R07` Max teams limits the number of teams/groups that can be created inside the workspace.
- `WRK-R08` Workspaces can be linked to organizations, scoping membership and catalog visibility.
- `WRK-R09` A default role is assigned to users who self-register without choosing a role.
- `WRK-R10` Workspace options store tool-level configuration flags per workspace.
- `WRK-R11` Success condition and score total define completion criteria for workspace learners.
- `WRK-R12` Estimated duration advertises expected workload in catalog listings.
- `WRK-R13` Contact email is shown to learners for workspace-related questions.
- `WRK-R14` Workspace views track per-user last access for activity reporting.
- `WRK-R15` Favorites let users pin workspaces for quick access.

**Stories:**
- `WRK-UC01` [P1] Admin creates a course workspace (WRK-R01, WRK-R02)
  - Given an admin, when a workspace is created with slug and name, then it exists with manager and collaborator roles
- `WRK-UC02` [P1] Learner self-registers into open workspace (WRK-R04, WRK-R09)
  - Given selfRegistration enabled, when a user joins, then they get the default role
- `WRK-UC03` [P2] Manager approves pending registrations (WRK-R05)
  - Given registrationValidation enabled, when a user self-registers, then they wait in the queue until approved
- `WRK-UC04` [P2] Workspace cloned from model (WRK-R03)
  - Given a model workspace, when copied, then tools and structure are duplicated into a new workspace
- `WRK-UC05` [P3] Member leaves workspace voluntarily (WRK-R06)
  - Given selfUnregistration enabled, when a member leaves, then their roles are removed

## courses (CRS) - Training catalog: courses group sessions, sessions group dated events; each level supports tutor/learner registrations with confirm/validate workflow, capacity limits and public/auto/manual registration modes.
- **Course**: id, slug, description, certification, objectives, sessions, organizations, hideSessions
- **Session**: id, course, startDate, endDate, maxUsers, location, eventRegistrationType, canceled, cancelReason, defaultSession
- **Event**: id, session, startDate, endDate, maxUsers, registrationType, canceled
- **Registration**: id, user, type, confirmed, validated, date, course, session, event
- **EventPresence**: event, user, status
- States Registration: pending -> confirmed -> validated -> removed
- `CRS-R01` Trainings (course, session, event) are resources inside a workspace with learner and tutor roles.
- `CRS-R02` Each training supports publicRegistration, autoRegistration, publicUnregistration, registrationMail and pendingRegistrations flags.
- `CRS-R03` Registration type per event/session is auto, manual or public and controls who may register.
- `CRS-R04` Registrations are typed tutor or learner and record a creation date.
- `CRS-R05` A registration becomes confirmed when the user confirms and validated when a manager approves.
- `CRS-R06` Capacity checks count only confirmed+validated learners against maxUsers before accepting registrations.
- `CRS-R07` Courses contain ordered sessions; sessions contain dated events with optional location.
- `CRS-R08` A session can be marked default so learners land on it automatically.
- `CRS-R09` Session opening policy decides which session is shown first (first_available etc.).
- `CRS-R10` Sessions can be canceled with a reason and an optional cancellation template for notifications.
- `CRS-R11` Trainings may carry a price and price description for paid offerings.
- `CRS-R12` Invitations are sent to learners by email using configurable templates.
- `CRS-R13` Event presence tracks attendance status per registered user.
- `CRS-R14` Session roles are materialized as workspace roles so learners/tutors get proper permissions.
- `CRS-R15` Catalog listing exposes course metadata: description, objectives, requirements, audience, duration.

**Stories:**
- `CRS-UC01` [P1] Learner registers to a public session (CRS-R03, CRS-R05, CRS-R06)
  - Given a public-registration session with free capacity, when a learner registers, then a pending registration is created
- `CRS-UC02` [P1] Manager validates pending registrations (CRS-R05)
  - Given pending registrations, when a manager validates them, then learners gain session access
- `CRS-UC03` [P2] Session reaches max capacity (CRS-R06)
  - Given maxUsers reached, when another learner registers, then registration is rejected
- `CRS-UC04` [P2] Tutor invites all session learners (CRS-R12, CRS-R13)
  - Given confirmed learners, when invite is sent, then each receives an invitation email
- `CRS-UC05` [P3] Session canceled notifies learners (CRS-R10)
  - Given a session is canceled with reason, when learners are notified, then the cancellation template is used

## privacy (PRV) - Privacy and compliance surface: terms of service acceptance per locale, privacy policy content, and account deletion requests handled by email.
- **PrivacyParameters**: tosEnabled, tosContent, privacyContent, locales
- **TermsAcceptance**: userId, accepted
- **DeletionRequest**: userId, emailSent
- `PRV-R01` Terms of service can be enabled per locale with custom content; users must accept before full use.
- `PRV-R02` Privacy policy content is stored per locale and publicly viewable.
- `PRV-R03` Users carry hasAcceptedTerms flag set after accepting the current terms.
- `PRV-R04` Account deletion is requested by the user and handled through a dedicated email flow.
- `PRV-R05` Privacy parameters are managed by admins through a dedicated tool.
- `PRV-R06` Terms content changes can require re-acceptance by existing users.
- `PRV-R07` Locale resolution picks the matching ToS/privacy text, falling back to default.
- `PRV-R08` Deletion request email uses a template so the request is traceable.

**Stories:**
- `PRV-UC01` [P1] User accepts terms on first login (PRV-R01, PRV-R03)
  - Given ToS enabled, when a user logs in without acceptance, then they must accept before proceeding
- `PRV-UC02` [P2] Anonymous visitor reads privacy policy (PRV-R02, PRV-R07)
  - Given policy content per locale, when a visitor opens it, then text in their locale is shown
- `PRV-UC03` [P2] User requests account deletion (PRV-R04, PRV-R08)
  - Given a logged-in user, when they request deletion, then an email is sent to trigger the process
- `PRV-UC04` [P3] Admin updates ToS content per locale (PRV-R05, PRV-R06)
  - Given an admin, when ToS text is updated, then users see the new version and may need re-acceptance

## Non-functional
- `NF01` All entities carry uuid identifiers in addition to sequential ids for API exposure.
- `NF02` User activity status (online/absent/offline) is derived from lastActivity timestamps.
- `NF03` Mailer sends transactional notifications (registration mail, invitations) through templates.
- `NF04` Doctrine ORM with mapped superclasses; registrations share confirmed/validated flags.

## Assumptions (assumed, not confirmed)
- `A01` Adopted coverage is core + cursus + privacy bundles; tool plugins are out of scope.
- `A02` Session/event registration modes are modeled as auto, manual and public constants.

## Constraints
- **team**: claroline/Claroline open-source community maintaining Claroline Connect
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source LMS, no subscription budget
- **infra_allowed**: ['PHP 8.2 or higher runtime', 'MySQL or MariaDB 8.0 or higher', 'Apache or Nginx web server', 'single-server deployment']
- **infra_forbidden**: ['proprietary SaaS service required for core LMS functions']

## Technical plan
- **backend**: PHP >=8.2 Symfony application (src/ bundles covering core, cursus and privacy)
- **orm**: Doctrine ORM 3 with migrations; mapped superclasses per NF04
- **datastore**: MySQL/MariaDB 8.0 or higher
- **api**: REST API exposing uuid identifiers alongside sequential ids (NF01)
- **frontend**: webpack-built JS assets over server-rendered pages (out of scope)
- **mail**: templated transactional mailer for registration and invitations (NF03)
- `D01` Build on PHP >=8.2 with Symfony and Doctrine ORM
  - because: Upstream composer.json requires php >=8.2, doctrine/orm ^3.3 and doctrine-bundle ^2.13; docs require MySQL/MariaDB 8
  - rejected: A different backend stack or CMS plugin architecture
  - accepted_loss: Deployment requires a PHP runtime and database provisioning
  - revisit_when: Upstream changes its runtime or ORM requirements
- `D02` Expose uuid identifiers next to sequential ids on API-facing entities
  - because: NF01: all entities carry uuid identifiers in addition to sequential ids for API exposure
  - rejected: Sequential ids only or uuid-only identifiers
  - accepted_loss: Two identifiers must be kept consistent per entity
  - revisit_when: Upstream drops one of the identifier schemes
- `D03` Authorize through global roles and groups plus workspace-scoped roles
  - because: Permissions domain models Role, Group and WorkspaceRole entities; workspaces carry default/manager/collaborator roles
  - rejected: Per-resource ACL lists without role/group indirection
  - accepted_loss: Permission evaluation must resolve roles, groups and workspace scope per request
  - revisit_when: Upstream replaces the role/group permission model
- `D04` Route workspace self-registration through an approval queue
  - because: WorkspaceRegistrationQueue stores pending user/role/workspace triples and workspaces expose selfRegistration and registrationValidation flags
  - rejected: Instant self-registration into any workspace
  - accepted_loss: Workspace growth depends on managers reviewing the queue
  - revisit_when: Upstream changes the registrationValidation semantics

## Data model
- **Course**: id, slug, description, certification, objectives, sessions, organizations, hideSessions
- **Session**: id, course, startDate, endDate, maxUsers, location, eventRegistrationType, canceled, cancelReason, defaultSession
  - course -> Course (many-to-one)
- **Event**: id, session, startDate, endDate, maxUsers, registrationType, canceled
  - session -> Session (many-to-one)
- **Registration**: id, user, type, confirmed, validated, date, course, session, event
  - user -> User (many-to-one)
  - course -> Course (many-to-one)
  - session -> Session (many-to-one)
  - event -> Event (many-to-one)
- **EventPresence**: event, user, status
  - event -> Event (many-to-one)
  - user -> User (many-to-one)
- **Role**: id, name, type, translationKey, users, groups
  - groups -> Group (many-to-many)
- **Group**: id, name, everyone, roles, organization, users
  - roles -> Role (many-to-many)
  - users -> User (many-to-many)
- **WorkspaceRole**: name, type, workspaceUuid
  - workspaceUuid -> Workspace (many-to-one)
- **VoterDecision**: user, subject, attribute, decision
  - user -> User (many-to-one)
- **PrivacyParameters**: tosEnabled, tosContent, privacyContent, locales
- **TermsAcceptance**: userId, accepted
  - userId -> User (many-to-one)
- **DeletionRequest**: userId, emailSent
  - userId -> User (many-to-one)
- **User**: id, uuid, username, email, firstName, lastName, status, roles, groups, personalWorkspace, expirationDate, lastActivity, technical
  - roles -> Role (many-to-many)
  - groups -> Group (many-to-many)
  - personalWorkspace -> Workspace (one-to-one)
- **UserPreferences**: userId, locale, viewPreferences
  - userId -> User (many-to-one)
- **ResetPasswordHash**: userId, hash
  - userId -> User (many-to-one)
- **Workspace**: id, uuid, slug, name, model, personal, selfRegistration, registrationValidation, selfUnregistration, maxTeams, defaultRole, managerRole, collaboratorRole, organizations, estimatedDuration, scoreTotal
- **WorkspaceRegistrationQueue**: user, role, workspace
  - user -> User (many-to-one)
  - workspace -> Workspace (many-to-one)
- **WorkspaceOptions**: workspaceId, options
  - workspaceId -> Workspace (many-to-one)
- **WorkspaceView**: workspaceId, userId
  - workspaceId -> Workspace (many-to-one)
  - userId -> User (many-to-one)

## Contracts
- Contract `claroline-api` [http] workspaces -> API clients (WRK-R01, WRK-R02, WRK-R03, WRK-R04, WRK-R05)
  - idempotency: API writes are validated per entity; uuid identifiers make retries addressable (NF01)
- Contract `registration-approval` [job] workspaces -> users -> SMTP mail server (WRK-R06, WRK-R07, WRK-R08, USR-R01, USR-R02)
  - idempotency: Queue entries are unique per user/workspace; confirmation mail sends once per approval
  - on_failure: Failed approval notifications retry on the next queue processing run
- Contract `course-registration` [http] courses -> users -> SMTP mail server (CRS-R01, CRS-R02, CRS-R03, CRS-R04, CRS-R05)
  - idempotency: Registrations carry confirmed/validated flags (NF04); duplicate submissions do not create a second row
- Contract `account-deletion` [job] privacy -> SMTP mail server (PRV-R01, PRV-R02, PRV-R03, PRV-R04)
  - idempotency: DeletionRequest is recorded once per user; the confirmation mail is sent once (NF03)
  - on_failure: Deletion request stays pending and the mail is retried; personal data is not removed before confirmation

---
Gate status: OK
