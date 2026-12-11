# Spec (generated; do not edit)

**Open-source LMS where organizations run courses and sessions, enroll learners, publish resources and evaluate them through a weighted gradebook with certificates.**  (size L)

**Users:** learner: Registered user who subscribes to courses and sessions and consumes course content; teacher: User holding the teacher role inside one course (course manager or course coach); session_admin: User administering one session, able to manage its courses and subscriptions; platform_admin: User with platform-level or access-url admin rights able to manage users, courses and portals; visitor: Anonymous visitor who may see public courses and resources

**Scope:** course visibility and subscriptions; sessions with per-user access computation; user accounts and access-url portals; course content resource tree; activity tracking; weighted gradebook and certificates

**Out of scope:** legacy public/ PHP pages and procedural controllers; plugin-provided tools; quiz and test attempt internals; payment and purchase flows; video conferencing integrations; marketplace and catalogue commerce; mobile app APIs beyond shared entities

## courses (CRS) - Course catalog entity, visibility levels (closed, registered-only, open-platform, open-world, hidden), learner subscriptions with teacher and student roles, and soft deletion.
- **Course**: id, title, code, visibility, subscribe, unsubscribe, registration_code, duration, deleted_at, creation_date, course_category_id
- **CourseRelUser**: id, user_id, course_id, status, relation_type, visibility, tutor, subscription_date
- States Course: closed -> registered | open_platform | open_world | hidden -> deleted
- States CourseRelUser: subscribed -> unsubscribed
- `CRS-R01` A course visibility is one of closed, registered-only, open-platform, open-world or hidden; the default for a new course is open-platform.
- `CRS-R02` Only the registered-only, open-platform and open-world visibilities count as active courses; closed and hidden courses are excluded from active listings.
- `CRS-R03` Open-world courses are visible to everybody including anonymous visitors, while open-platform courses are visible to all registered platform users.
- `CRS-R04` Registered-only courses are visible only to users already subscribed to the course.
- `CRS-R05` The subscribe and unsubscribe flags on a course control whether learners may self-subscribe and self-unsubscribe through the catalog.
- `CRS-R06` A user subscribes to a course through a CourseRelUser row whose status is teacher or student and whose subscription_date records when the membership began.
- `CRS-R07` A user may hold at most one subscription per course; the pair user-course is the membership key.
- `CRS-R08` Teachers are identified by status teacher or by the tutor flag; students by status student.
- `CRS-R09` Deleting a course is a soft delete: the row is kept, its code is replaced by a placeholder and a deleted-course filter hides it from queries while the id is never reused.
- `CRS-R10` A registration_code can restrict who may join a course when self-subscription is enabled.
- `CRS-R11` Courses belong to course categories that organize the catalog independently of sessions.
- `CRS-R12` Course duration limits how long a learner may access the course when configured.

**Stories:**
- `CRS-UC01` [P1] Visitor browses public courses (CRS-R01, CRS-R02, CRS-R03)
  - Given an open-world course, when a visitor lists courses, then the course appears
  - Given a closed course, when any user lists active courses, then the course is absent
- `CRS-UC02` [P1] Learner self-subscribes to an open course (CRS-R05, CRS-R06, CRS-R07)
  - Given an open-platform course with subscribe enabled, when a registered user subscribes, then a CourseRelUser with student status is created
  - Given the same user already subscribed, when they subscribe again, then no duplicate membership is created
- `CRS-UC03` [P1] Admin hides a course from the catalog (CRS-R01, CRS-R09)
  - Given an active course, when an admin sets visibility to hidden, then the course disappears from listings
  - Given a deleted course, when queries run, then the course is filtered out and its code is reusable
- `CRS-UC04` [P2] Teacher manages course roster (CRS-R06, CRS-R08)
  - Given a course, when a teacher is added as subscription, then the row carries teacher status
  - Given a student subscription, when the roster is listed, then only student-status rows appear as learners

## sessions (SES) - Training sessions that group course runs, per-user session visibility computed from status, access dates and durations, session roles and subscriptions.
- **Session**: id, name, status, visibility, display_start_date, display_end_date, access_start_date, access_end_date, coach_access_end_date, duration, session_category_id
- **SessionRelCourse**: id, session_id, course_id
- **SessionRelUser**: id, session_id, user_id, status, duration
- States Session: planned -> progress -> finished | cancelled
- States SessionRelUser: subscribed -> unsubscribed (role stored as status value)
- `SES-R01` A session has a status of planned, in-progress, finished or cancelled; unknown is the unset value.
- `SES-R02` Session visibility is one of read-only, visible, invisible, available or list-only and is combined at read time with access dates and duration to produce the effective access level per user.
- `SES-R03` Session access dates (access_start_date, access_end_date) bound when learners may enter; before the start date a non-coach sees the session in list-only mode.
- `SES-R04` Coaches use coach_access_start_date and coach_access_end_date when configured, giving them access beyond the learner window.
- `SES-R05` When a session has a duration, learner access ends duration days after their first access, extended by any per-user subscription duration; without prior access the session stays available.
- `SES-R06` Platform admins and super admins always get available access to sessions regardless of visibility or dates.
- `SES-R07` A session groups course runs through SessionRelCourse links; a session subscription grants the user access to every linked course.
- `SES-R08` Session roles are student, course coach, general coach, session admin and HR manager, stored as status values on SessionRelUser and SessionRelCourseRelUser.
- `SES-R09` Sessions belong to session categories and to an access url portal.
- `SES-R10` Sessions can be nested through a parent reference forming a session tree.
- `SES-R11` A finished or cancelled session keeps its data but stops granting new access according to its visibility rules.

**Stories:**
- `SES-UC01` [P1] Learner enrolls in a session and reaches its courses (SES-R01, SES-R07, SES-R08)
  - Given an available session with linked courses, when a learner subscribes, then a SessionRelUser with student status is created and all linked courses become reachable
  - Given the learner has no session subscription, when they open a linked course, then access is refused
- `SES-UC02` [P1] Session visibility adapts to dates and user role (SES-R02, SES-R03, SES-R04, SES-R06)
  - Given a session before its access_start_date, when a learner opens it, then it appears list-only
  - Given the same session, when a coach opens it, then coach access dates apply instead
  - Given a platform admin, when they open any session, then access is always available
- `SES-UC03` [P2] Session admin manages session members (SES-R08, SES-R09)
  - Given a session, when the session admin adds a course coach, then the user gets coach rights on the session courses
  - Given a session in a category, when listed, then it appears under that category in the portal

## users-access (USR) - User accounts with status lifecycle, platform and contextual roles, and AccessUrl portals that scope users, courses, sessions and resource limits.
- **User**: id, username, email, status, roles, access_url_id, firstname, lastname, registration_date, last_login
- **AccessUrl**: id, url, description, active, parent_id, limit_courses, limit_active_courses, limit_sessions, limit_users, limit_teachers, limit_disk_space
- States User: active -> inactive | automatically_deactivated -> active; any -> soft_deleted
- States AccessUrl: active -> inactive
- `USR-R01` A user status is one of active, inactive, automatically deactivated, soft-deleted or anonymous; authentication requires active and not anonymous.
- `USR-R02` Automatically deactivated users are disabled by the platform (for example when their session subscription ends) and can be reactivated by an admin.
- `USR-R03` Every user belongs to an access url portal; users of one portal do not see resources of another.
- `USR-R04` Platform admin role grants cross-course management inside the portal; super admin extends that to every portal in a multi-portal install.
- `USR-R05` Contextual roles (teacher, student, session manager, HR, student boss, invitee) are assigned per course or session, not globally.
- `USR-R06` An access url can be nested under a parent portal and inherits its scope; each portal has its own url, settings and limits.
- `USR-R07` Portal limits cap the number of courses, active courses, sessions, users, teachers and disk space; exceeding them blocks creation.
- `USR-R08` Usernames are unique per portal and capped at 100 characters; email identifies the user for communications.
- `USR-R09` Deleting a user is a soft delete preserving referential integrity of historical records such as tracking and grades.
- `USR-R10` Admins manage roles through an explicit roles list; only admins can write roles on a user.
- `USR-R11` The default role for every registered user is the plain user role; elevated roles are added on top.

**Stories:**
- `USR-UC01` [P1] Visitor registers and logs in (USR-R01, USR-R08, USR-R11)
  - Given a new registration on a portal, when the account is created, then the user is active with the default role
  - Given an inactive user, when they try to log in, then authentication is refused
- `USR-UC02` [P1] Portal admin manages users and roles (USR-R03, USR-R04, USR-R10)
  - Given a portal, when an admin grants the admin role to a user, then that user can manage portal resources
  - Given a user of another portal, when queried, then they are invisible to this portal's admins
- `USR-UC03` [P2] Session ends and user is auto-deactivated (USR-R02)
  - Given a user whose session subscription expired, when the deactivation job runs, then the user status becomes automatically deactivated
  - Given an automatically deactivated user, when an admin reactivates them, then they can log in again
- `USR-UC04` [P2] Portal reaches its user limit (USR-R07)
  - Given a portal at its limit_users, when an admin tries to create another user, then creation is blocked
  - Given the same portal below the limit, when a user is created, then it succeeds

## content-resources (RES) - Course content organized as a ResourceNode tree with typed resources (links, files, tools), public flags and access rights per role.
- **ResourceNode**: id, title, slug, resource_type_id, parent_id, level, path, public, creator_id, uuid, created_at, updated_at
- **ResourceLink**: id, url, resource_node_id
- **ResourceFile**: id, file_path, size, resource_node_id
- States ResourceNode: draft -> published -> archived
- `RES-R01` Course content is a tree of ResourceNode entries; each node has a title, slug, parent and materialized path enabling hierarchical listing.
- `RES-R02` Each node points to a resource type that determines its kind (link, file, tool, forum and others).
- `RES-R03` The public flag on a node controls whether anonymous visitors may see it.
- `RES-R04` Links store an external or internal URL; files store an uploaded file path and size on the node.
- `RES-R05` Every node records its creator and creation/update timestamps for audit purposes.
- `RES-R06` Nodes carry a uuid for stable external references independent of the numeric id.
- `RES-R07` Access to tools and resources is granted through resource rights evaluated per user role inside the course.
- `RES-R08` A course may be configured to show its resources inside sessions, extending visibility to session subscribers.
- `RES-R09` Resource comments attach discussion threads to individual nodes.
- `RES-R10` Sequence resources order children explicitly for guided learning paths.

**Stories:**
- `RES-UC01` [P1] Teacher builds course content tree (RES-R01, RES-R02, RES-R05)
  - Given a course, when a teacher adds a link under a chapter, then a ResourceNode with parent and path is created
  - Given the node, when listed, then it appears nested under its parent
- `RES-UC02` [P1] Learner accesses allowed resources (RES-R03, RES-R07)
  - Given a node not public, when an anonymous visitor requests it, then access is denied
  - Given a subscribed learner with rights, when they open the node, then the resource loads
- `RES-UC03` [P2] Visitor views public resources (RES-R03, RES-R04)
  - Given a public link node, when a visitor opens it, then the link is reachable without login
  - Given a public file node, when a visitor downloads it, then the file is served

## tracking (TRK) - Append-only activity tracking: logins with IP and portal, course access, last-access timestamps, online presence, exercise attempts, downloads and uploads per user.
- **TrackELogin**: id, login_id, login_user_id, login_date, user_ip, logout_date, access_url_id
- **TrackEAccess**: id, user_id, course_id, access_date, access_url_id
- **TrackECourseAccess**: id, user_id, course_id, login_course_date, access_url_id
- **TrackELastaccess**: id, user_id, course_id, last_access_date, access_url_id
- **TrackEOnline**: id, user_id, course_id, access_url_id
- States TrackELogin: open -> closed (logout_date set)
- States TrackEOnline: online -> offline
- `TRK-R01` Every login is recorded with user, login date, client IP, access url and an optional logout date closing the session.
- `TRK-R02` Course access events record user, course and timestamp per access url portal.
- `TRK-R03` The first course access per user per course (login_course_date) anchors duration-based access windows.
- `TRK-R04` Last-access tracking keeps the most recent activity timestamp per user per course.
- `TRK-R05` Online tracking records users currently active so teachers can see presence.
- `TRK-R06` Exercise, hotpotatoes, downloads and uploads each have dedicated tracking tables recording attempts and file transfers.
- `TRK-R07` Tracking rows are append-only; new events insert rows rather than mutating history.
- `TRK-R08` Events are scoped by access url so multi-portal installs keep per-portal statistics.
- `TRK-R09` Login records store the client IP address (IPv6-capable field) for audit and analytics.

**Stories:**
- `TRK-UC01` [P1] Learner logs in and activity is recorded (TRK-R01, TRK-R09)
  - Given a successful login, when the session starts, then a TrackELogin row stores user, date, IP and portal
  - Given the user logs out, when the logout is processed, then logout_date is set on the login record
- `TRK-UC02` [P1] Teacher reviews course activity (TRK-R02, TRK-R05)
  - Given learners accessing a course, when the teacher opens tracking, then access events and online users are listed
  - Given a user in another portal, when tracking is queried, then their events do not appear
- `TRK-UC03` [P2] Duration-based session access uses first access (TRK-R03)
  - Given a learner first entering a duration-limited session, when the first access is recorded, then the access window starts from that timestamp

## gradebook (GRB) - Weighted gradebook where links to course tools feed categories and evaluations, results are stored per user, and certificates are issued when score thresholds are met.
- **GradebookLink**: id, type, resource_node_id, course_id, weight, best_score, average_score, score_weight, user_score_list
- **GradebookCategory**: id, title, course_id, weight, certif_min_score, certificate_validity_period, minimum_to_validate, gradebooks_to_validate_in_dependence, calculation_mode
- **GradebookResult**: id, gradebook_evaluation_id, user_id, score, created_at
- **GradebookCertificate**: id, gradebook_category_id, user_id, score_certificate, path_certificate, publish, expiry_date, downloaded_at
- States GradebookResult: scored -> updated (new attempt)
- States GradebookCertificate: issued -> published -> downloaded -> expired
- `GRB-R01` Gradebook links connect a course tool resource to the gradebook with a weight contributing to the final score.
- `GRB-R02` Gradebook categories group links and evaluations with their own weight and a calculation mode defaulting to weighted average.
- `GRB-R03` A gradebook evaluation records aggregated scores (best, average, minimum) across its links.
- `GRB-R04` Each learner result stores a numeric score per evaluation with its creation timestamp.
- `GRB-R05` When a category defines certif_min_score, learners reaching it become eligible for a gradebook certificate.
- `GRB-R06` A certificate stores the achieved score, a file path, publish flag, optional expiry date and download timestamp.
- `GRB-R07` Certificates may require minimum_to_validate links completed and can depend on other gradebooks through gradebooks_to_validate_in_dependence.
- `GRB-R08` certificate_validity_period bounds how long an issued certificate remains valid.
- `GRB-R09` Links and evaluations track best_score, average_score and per-user score lists for reporting.
- `GRB-R10` Only teachers or admins may modify gradebook configuration and enter scores; learners only read their own results.

**Stories:**
- `GRB-UC01` [P1] Teacher configures weighted gradebook (GRB-R01, GRB-R02, GRB-R03)
  - Given a course with tests and assignments, when the teacher links them with weights, then the gradebook computes a weighted average per learner
  - Given a category without explicit mode, when scores are aggregated, then weighted average applies
- `GRB-UC02` [P1] Learner views grade and earns certificate (GRB-R04, GRB-R05, GRB-R06)
  - Given a learner with results, when they open the gradebook, then their per-evaluation scores are shown
  - Given the learner reaches certif_min_score, when the certificate is generated, then a GradebookCertificate records score and file path
- `GRB-UC03` [P2] Certificate validity and download tracked (GRB-R06, GRB-R08)
  - Given an issued certificate, when the learner downloads it, then downloaded_at is recorded
  - Given the validity period elapsed, when the certificate is checked, then it reports as expired

## Non-functional
- `NF01` Every portal-scoped entity is attached to an AccessUrl, so the same database can host multiple isolated learning portals with their own courses, sessions, users and limits.
- `NF02` User status is one of active, inactive, automatically deactivated, soft-deleted or anonymous; only active non-anonymous users may authenticate.
- `NF03` All user activity is recorded in append-only tracking tables (logins, course access, exercise attempts, downloads and uploads) keyed by user, course and access url.
- `NF04` Course and session visibility are computed per user at read time, combining stored visibility flags with dates and durations, never stored as a single static value.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream chamilo/chamilo-lms at commit 27bcf59d31414e83b25c431f4ee5306311a2279f on branch master; coverage is partial by design.
- `A02` Only the Symfony CoreBundle and CourseBundle domain model is extracted; legacy public/ PHP pages and plugins are excluded.
- `A03` Payment and subscription billing (course purchase) are out of scope; only subscription membership is specified.
- `A04` Quiz/test attempt internals are out of scope; the gradebook records only their resulting scores.

## Constraints
- **team**: chamilo/chamilo-lms open-source community with regional Chamilo associations
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source LMS, no subscription budget
- **infra_allowed**: ['PHP 8.3 runtime', 'MySQL or MariaDB database', 'Apache or Nginx web server', 'single-server Docker deployment']
- **infra_forbidden**: ['proprietary SaaS service required for core LMS functions']

## Technical plan
- **backend**: PHP 8.3 with Symfony 7.4, limited to CoreBundle and CourseBundle (A02)
- **orm**: Doctrine ORM 3 with doctrine-migrations and fixtures bundles
- **datastore**: MySQL/MariaDB shared by all access-url portals (NF01)
- **frontend**: server-rendered Twig templates plus webpack-built JS/CSS assets
- **scheduled**: Symfony console commands for cron and batch tasks
- `D01` Build the LMS on Symfony 7 bundles with Doctrine ORM
  - because: Upstream composer.json requires php ^8.3, symfony/* 7.4 and doctrine/orm ^3.3; legacy public/ pages are excluded per A02
  - rejected: Continuing on the legacy procedural PHP pages under public/
  - accepted_loss: Legacy pages bypass the bundle domain model until migrated
  - revisit_when: Upstream retires or rewrites the legacy public/ layer
- `D02` Scope multi-tenancy through AccessUrl portals on one shared database
  - because: NF01: every portal-scoped entity attaches to an AccessUrl so one database hosts isolated portals
  - rejected: A separate database or schema per portal
  - accepted_loss: All portals share one schema and one failure domain
  - revisit_when: Upstream introduces per-portal database schemas
- `D03` Record all user activity in append-only tracking tables
  - because: NF03: logins, course access, exercise attempts, downloads and uploads are written to tracking tables keyed by user, course and access url
  - rejected: A mutable last-activity record or external analytics pipeline
  - accepted_loss: Tracking tables grow without bound unless operators archive them
  - revisit_when: Upstream adds retention or archival for tracking tables
- `D04` Compute gradebook scores through weighted categories decoupled from raw evaluations
  - because: Upstream gradebook links evaluations to courses with weights and derives category scores and certificates
  - rejected: Storing a single final grade per user and course
  - accepted_loss: Score changes require recomputation across dependent categories
  - revisit_when: Upstream changes the gradebook category or weight model

## Data model
- **ResourceNode**: id, title, slug, resource_type_id, parent_id, level, path, public, creator_id, uuid, created_at, updated_at
  - parent_id -> ResourceNode (many-to-one)
  - creator_id -> User (many-to-one)
- **ResourceLink**: id, url, resource_node_id
  - resource_node_id -> ResourceNode (many-to-one)
- **ResourceFile**: id, file_path, size, resource_node_id
  - resource_node_id -> ResourceNode (many-to-one)
- **Course**: id, title, code, visibility, subscribe, unsubscribe, registration_code, duration, deleted_at, creation_date, course_category_id
- **CourseRelUser**: id, user_id, course_id, status, relation_type, visibility, tutor, subscription_date
  - course_id -> Course (many-to-one)
  - user_id -> User (many-to-one)
- **GradebookLink**: id, type, resource_node_id, course_id, weight, best_score, average_score, score_weight, user_score_list
  - resource_node_id -> ResourceNode (many-to-one)
  - course_id -> Course (many-to-one)
- **GradebookCategory**: id, title, course_id, weight, certif_min_score, certificate_validity_period, minimum_to_validate, gradebooks_to_validate_in_dependence, calculation_mode
  - course_id -> Course (many-to-one)
- **GradebookResult**: id, gradebook_evaluation_id, user_id, score, created_at
  - user_id -> User (many-to-one)
- **GradebookCertificate**: id, gradebook_category_id, user_id, score_certificate, path_certificate, publish, expiry_date, downloaded_at
  - gradebook_category_id -> GradebookCategory (many-to-one)
  - user_id -> User (many-to-one)
- **Session**: id, name, status, visibility, display_start_date, display_end_date, access_start_date, access_end_date, coach_access_end_date, duration, session_category_id
- **SessionRelCourse**: id, session_id, course_id
  - session_id -> Session (many-to-one)
  - course_id -> Course (many-to-one)
- **SessionRelUser**: id, session_id, user_id, status, duration
  - session_id -> Session (many-to-one)
  - user_id -> User (many-to-one)
- **TrackELogin**: id, login_id, login_user_id, login_date, user_ip, logout_date, access_url_id
  - login_user_id -> User (many-to-one)
  - access_url_id -> AccessUrl (many-to-one)
- **TrackEAccess**: id, user_id, course_id, access_date, access_url_id
  - user_id -> User (many-to-one)
  - course_id -> Course (many-to-one)
  - access_url_id -> AccessUrl (many-to-one)
- **TrackECourseAccess**: id, user_id, course_id, login_course_date, access_url_id
  - user_id -> User (many-to-one)
  - course_id -> Course (many-to-one)
  - access_url_id -> AccessUrl (many-to-one)
- **TrackELastaccess**: id, user_id, course_id, last_access_date, access_url_id
  - user_id -> User (many-to-one)
  - course_id -> Course (many-to-one)
  - access_url_id -> AccessUrl (many-to-one)
- **TrackEOnline**: id, user_id, course_id, access_url_id
  - user_id -> User (many-to-one)
  - course_id -> Course (many-to-one)
  - access_url_id -> AccessUrl (many-to-one)
- **User**: id, username, email, status, roles, access_url_id, firstname, lastname, registration_date, last_login
  - access_url_id -> AccessUrl (many-to-one)
- **AccessUrl**: id, url, description, active, parent_id, limit_courses, limit_active_courses, limit_sessions, limit_users, limit_teachers, limit_disk_space
  - parent_id -> AccessUrl (many-to-one)

## Contracts
- Contract `course-catalog-access` [http] courses -> browser clients (CRS-R01, CRS-R02, CRS-R03, CRS-R04, CRS-R05)
  - idempotency: Catalog reads are read-only; subscription writes are guarded by the registration code rules
- Contract `session-enrollment` [http] sessions -> courses -> tracking (SES-R01, SES-R02, SES-R03, CRS-R06, CRS-R07)
  - idempotency: Enrollment is idempotent per user/session pair; duplicate subscriptions update the existing relation
- Contract `activity-tracking` [event] courses -> tracking (TRK-R01, TRK-R02, TRK-R03, TRK-R04, TRK-R05)
  - idempotency: Tracking rows are append-only inserts keyed by user, course and access url (NF03)
  - on_failure: Tracking writes are best-effort and logged; they never block the user-facing request
- Contract `certificate-issuance` [job] gradebook -> browser clients -> SMTP mail server (GRB-R01, GRB-R02, GRB-R03, GRB-R07, GRB-R08)
  - idempotency: Certificates publish once per user/category when the minimum score and validity rules pass
  - on_failure: Failed generation is retried by the scheduled task; published certificates stay valid
- Contract `resource-content` [http] content-resources -> browser clients (RES-R01, RES-R02, RES-R03, RES-R04, RES-R05)
  - idempotency: Resource reads and downloads are read-only; upload replaces the stored file for the node

---
Gate status: OK
