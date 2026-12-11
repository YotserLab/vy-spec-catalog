# Spec (generated; do not edit)

**Open-source LMS where educators build courses from categories, sections and activities, enrol learners via plugins, and track grades, groups and access through roles.**  (size L)

**Users:** site_admin: Runs the whole site: creates categories and courses, manages users, roles, plugins and site settings; manager: Delegated administrator who manages courses and users inside assigned categories without full site control; teacher: Course staff who builds course content, enrols learners, manages groups and grades; student: Enrolled learner who views courses, completes activities and sees own grades; guest: Visitor who can browse courses that allow guest access without an account

**Scope:** course categories, course lifecycle, visibility and deletion; enrolment plugin instances and methods (manual, self, guest, cohort, meta); course modules, sections, availability conditions and completion; user accounts, authentication plugins, roles and capabilities; grade items, categories, aggregation methods and overrides; groups, groupings, group modes and members

**Out of scope:** internals of individual activity modules (quiz, assign, forum engines); external auth provider details (LDAP/OAuth/Shibboleth) beyond the plugin contract; payment gateway plugins (paypal, enrol/fee internals); analytics, AI features, mobile app and theme rendering; backup/restore file format details

## courses (CRS) - Courses are the unit of teaching; they live inside a category tree, are organized into sections by a course format, can be hidden and are deleted asynchronously.
- **CourseCategory**: id, parent, depth, path, sortorder, visible
- **Course**: id, categoryid, fullname, shortname, format, visible, groupmode, startdate, enddate, enablecompletion
- **CourseSection**: courseid, sectionnum, name, visible
- **CourseRequest**: fullname, shortname, summary, categoryid, requesterid, reason, status
- States Course: draft -> published_visible -> hidden -> deleted
- States CourseCategory: visible -> hidden -> deleted
- `CRS-R01` Courses are organized in a tree of categories; each category stores a parent, a depth and a path that grow by one per level.
- `CRS-R02` A course is reachable only when both its category and the course itself are visible; hiding a category hides every course inside it.
- `CRS-R03` Course visibility is toggled through the course setting and requires a management capability; hidden courses are not listed to learners.
- `CRS-R04` Course layout is defined by a course format plugin (topics, weeks, single activity, social) that renders and edits sections.
- `CRS-R05` Sections and individual modules can be hidden independently; hidden content stays visible to staff but not to learners.
- `CRS-R06` Modules whose type is not visible on the course must always live in section zero.
- `CRS-R07` A course can enable completion tracking so learner progress is measured against defined criteria.
- `CRS-R08` Courses may carry optional start and end dates that frame the period during which learners are expected to participate.
- `CRS-R09` Deleting a course is asynchronous: the first request only confirms the intent and the real deletion runs as a background task.
- `CRS-R10` A pending asynchronous backup blocks course deletion until the backup finishes.
- `CRS-R11` When course requests are enabled site-wide, users with the request capability can submit a course request that an admin approves to create the course.
- `CRS-R12` Course deletion removes enrolments, grade items, calendar events and module instances through plugin hooks before the record is dropped.
- `CRS-R13` A single-activity course format exists for courses that expose exactly one activity as the whole course experience.

**Stories:**
- `CRS-UC01` [P1] Admin creates a course inside a category (CRS-R01, CRS-R02)
  - Given an admin and a category, when the admin creates a course, then the course appears under that category and is visible to enrolled learners
- `CRS-UC02` [P1] Teacher hides a section while keeping the course public (CRS-R05, CRS-R03)
  - Given a course with sections, when a teacher hides a section, then learners no longer see it while staff still can
- `CRS-UC03` [P1] Admin deletes a course (CRS-R09, CRS-R10, CRS-R12)
  - Given a course without pending backups, when an admin confirms deletion, then a background task removes the course with all its content
  - Given a course with a pending backup, when an admin tries to delete it, then deletion is refused with a notification
- `CRS-UC04` [P2] User requests a new course (CRS-R11)
  - Given course requests enabled and a permitted user, when the user submits a request, then an admin can approve it to create the course
- `CRS-UC05` [P2] Teacher picks a weekly format for a time-boxed course (CRS-R04, CRS-R08)
  - Given a new course, when the teacher chooses the weekly format with start and end dates, then sections map to weeks within that window

## enrolments (ENR) - Learners join courses through enrolment plugin instances; each method (manual, self, guest, cohort, meta) has its own rules for passwords, limits and roles.
- **EnrolmentInstance**: id, courseid, enrol, status, roleid, password, timemodified
- **Enrolment**: userid, enrolid, status, timestart, timeend
- **SelfEnrolmentOptions**: maxenrolled, cohortid, notifyall, groupkeys
- **GuestAccess**: instanceid, password, temporary
- States EnrolmentInstance: disabled -> enabled -> deleted
- States Enrolment: active -> expired -> removed
- States GuestAccess: none -> active -> expired
- `ENR-R01` Courses gain participants through enrolment plugin instances; the built-in types are manual, self, guest, cohort, database, ldap, fee, flatfile, imsenterprise, lti, meta and paypal.
- `ENR-R02` Enrolling a user through an instance creates a role assignment in the course context, typically the student role.
- `ENR-R03` Manual enrolment lets staff enrol individual users or groups into a course and optionally assign a different role.
- `ENR-R04` Self-enrolment lets logged-in users enrol themselves into a course; an instance can require an enrolment password.
- `ENR-R05` Self-enrolment can cap the number of enrolled users; once the cap is reached, further self-enrolments are rejected with a limit message.
- `ENR-R06` Self-enrolment can be restricted to members of a specific cohort.
- `ENR-R07` When the instance password is configured, users may alternatively supply a group enrolment key to join the instance and land in a specific group.
- `ENR-R08` Self-enrolment instances can be configured to notify teachers when a user enrols.
- `ENR-R09` Guest access through the guest plugin lets visitors view a course without an account; the instance may require a password.
- `ENR-R10` A correct guest password is remembered per visitor session so subsequent course access does not ask again.
- `ENR-R11` An enrolment instance can be disabled without deleting it, keeping existing enrolments intact while blocking new ones.
- `ENR-R12` Enrolments may carry start and end timestamps; expired manual enrolments are removed by scheduled tasks when the instance policy allows.
- `ENR-R13` Meta enrolment synchronizes enrolments from child courses into a parent meta course automatically.

**Stories:**
- `ENR-UC01` [P1] Admin configures self-enrolment with a key (ENR-R04, ENR-R05)
  - Given a self-enrolment instance with a password and a cap, when students enrol with the key, then each gets a student role until the cap blocks the rest
- `ENR-UC02` [P1] Student self-enrols into an open course (ENR-R04, ENR-R02)
  - Given a self-enrolment instance without a password, when a logged-in student clicks enrol, then a role assignment appears in the course
- `ENR-UC03` [P1] Teacher manually enrols a new student (ENR-R03, ENR-R02)
  - Given a manual instance, when a teacher enrols a user, then the user gains course access with the assigned role
- `ENR-UC04` [P2] Visitor browses a course as guest (ENR-R09, ENR-R10)
  - Given a guest instance without password, when a visitor opens the course, then guest access is granted and remembered for the session
  - Given a guest instance with password, when the visitor supplies the wrong password, then access is denied with an error
- `ENR-UC05` [P2] Student joins a group via enrolment key (ENR-R07, ENR-R04)
  - Given a self-enrolment instance and a group key, when the student enrols with that key, then the student lands in the matching group

## activities (ACT) - Activities are course modules placed in sections by a course format; availability conditions, completion criteria and asynchronous deletion govern their lifecycle.
- **CourseModule**: id, courseid, section, modname, instance, visible, visibleoncoursepage, deletioninprogress
- **ActivityInstance**: id, courseid, modname, instance, name
- **AvailabilityRule**: coursemoduleid, type, status, show, before, after
- **CompletionCriterion**: course, criteriatype, module, gradeitem, role, duration
- States CourseModule: visible -> hidden -> deleting -> deleted
- States AvailabilityRule: none -> configured -> active
- `ACT-R01` Every activity in a course is a course module bound to a section and a plugin instance (assign, quiz, forum, resource and others).
- `ACT-R02` Course formats own the layout: they add, edit, move and delete modules inside sections.
- `ACT-R03` Modules and sections can be hidden independently; hidden content remains visible to staff with management rights.
- `ACT-R04` Modules whose type is disabled on the course must always sit in section zero.
- `ACT-R05` Availability conditions (date, grade, group, grouping, profile, completion) can restrict when a module is visible or usable.
- `ACT-R06` A module hidden only by availability conditions stays listed for staff and shows a locked state to learners.
- `ACT-R07` Completion criteria let learners satisfy conditions such as manual tick, activity view or grade threshold per module.
- `ACT-R08` Course completion requires satisfying criteria of each tracked type: activity, course prerequisite, role, date, duration, grade, self and unenrol.
- `ACT-R09` Deleting a module is asynchronous: the request marks the module for deletion and a background task removes files, events, grades and conditional data.
- `ACT-R10` Gradable activities expose a grade item that follows the module lifecycle.
- `ACT-R11` Moving or reordering modules happens through course format actions, not direct record manipulation.
- `ACT-R12` Deleting a section deletes or relocates its modules according to the forcedelete flag.

**Stories:**
- `ACT-UC01` [P1] Teacher adds a quiz to a section (ACT-R01, ACT-R02)
  - Given a course, when a teacher adds a quiz to section two, then a course module links the quiz instance to that section
- `ACT-UC02` [P1] Teacher restricts an activity to a date window (ACT-R05, ACT-R06)
  - Given a module with a date availability rule, when a learner opens the course before the window, then the module shows as locked while staff still see it
- `ACT-UC03` [P1] Learner completes required activities to finish the course (ACT-R07, ACT-R08)
  - Given completion enabled, when the learner satisfies every criterion, then the course completion state flips to complete
- `ACT-UC04` [P2] Teacher deletes an activity (ACT-R09)
  - Given a module, when a teacher deletes it, then it is marked and a background task performs the real cleanup
- `ACT-UC05` [P3] Teacher reorders modules by drag and drop (ACT-R11)
  - Given modules in a section, when the teacher drags one, then the format updates positions without touching other courses

## users (USR) - User accounts authenticate through pluggable auth providers, are authorized by capability checks inside hierarchical contexts, and are grouped into roles, cohorts and profiles.
- **User**: id, username, email, auth, confirmed, suspended, deleted, mnethostid
- **Role**: id, name, shortname, archetype, contextlevel
- **RoleAssignment**: userid, roleid, contextid, component, itemid
- **AuthPlugin**: name, auth
- **Cohort**: id, name, contextid, visible, component
- **ProfileField**: datatype, shortname, name, required, lockfield
- States User: unconfirmed -> confirmed -> suspended -> deleted
- States RoleAssignment: assigned -> unassigned
- `USR-R01` Every account authenticates through an auth plugin; built-in types include manual, ldap, oauth2, shibboleth, lti, email, webservice, nologin and none.
- `USR-R02` New accounts start unconfirmed; the user must confirm (for example by email) before full participation is allowed.
- `USR-R03` Users can be suspended or soft-deleted via a deleted flag; deleted users are anonymized rather than removed from history.
- `USR-R04` Authorization is capability-based: each protected action requires a capability check inside a context.
- `USR-R05` Contexts form a hierarchy (system, user, course category, course, module, block) and capabilities assigned at a parent apply to children.
- `USR-R06` Roles bundle capabilities and are assigned per context; Moodle ships default roles (manager, course creator, editing and non-editing teacher, student, guest) and admins can define custom roles.
- `USR-R07` Staff with the login-as capability can act as another user for support purposes.
- `USR-R08` User profiles carry custom profile fields whose types and validation come from profile field plugins.
- `USR-R09` Cohorts group users for bulk enrolment into courses and appear as restrictions in enrolment methods.
- `USR-R10` Forgotten passwords are reset through the auth plugin's email flow; manual auth enforces the site password policy.
- `USR-R11` Web service tokens authenticate API calls on behalf of a user with the capabilities that user holds.
- `USR-R12` Usernames and emails are unique across the site and cannot be duplicated by normal signup flows.
- `USR-R13` Multi-factor authentication is provided by the MFA administration tool for supported second factors.
- `USR-R14` State-changing requests must carry a session key matching the logged-in session, blocking cross-site request forgery.

**Stories:**
- `USR-UC01` [P1] New user registers and confirms the account (USR-R02, USR-R01)
  - Given a signup form, when the user submits valid data, then an unconfirmed account exists until confirmation completes
- `USR-UC02` [P1] Admin assigns a teacher role in a course (USR-R06, USR-R05)
  - Given a course context, when an admin assigns the teacher role, then the user gains teacher capabilities only inside that course
- `USR-UC03` [P1] Teacher edits a grade for an enrolled student (USR-R04, USR-R05)
  - Given a student without grade capability in the course, when the teacher edits the grade, then the capability check passes and the change is saved
- `USR-UC04` [P2] Admin suspends a misbehaving user (USR-R03)
  - Given an active user, when an admin suspends it, then the user can no longer log in while history is preserved
- `USR-UC05` [P3] Staff impersonates a user for support (USR-R07)
  - Given a permitted staff member, when they use login-as, then the session acts with that user's capabilities inside the site

## grades (GRD) - Grades live in grade items inside categories that aggregate child items; students can be graded by value, scale or text, and results can be overridden, locked or hidden.
- **GradeItem**: id, courseid, itemname, itemtype, itemnumber, gradepass, aggregationcoef, hidden
- **GradeGrade**: userid, itemid, rawgrade, finalgrade, overridden, locked
- **GradeCategory**: courseid, fullname, aggregation, aggregateonlygraded, keephigh, drop_lowest
- **GradeScale**: courseid, name, scale
- States GradeItem: active -> hidden -> deleted
- States GradeGrade: calculated -> overridden -> locked
- `GRD-R01` Every gradable activity creates a grade item in its course; the item is bound to the activity's module.
- `GRD-R02` Grade items are typed as numeric value, scale value or text; type none marks the item ungraded.
- `GRD-R03` Grade categories nest items and subcategories and combine children through an aggregation method.
- `GRD-R04` Aggregation methods include mean, median, min, max, mode, weighted mean, simple weighted mean, extra-credit mean and sum.
- `GRD-R05` A grade item can define a pass threshold (grade pass) used by completion and reporting.
- `GRD-R06` A grade can be manually overridden or locked; locked grades cannot be changed by recalculation.
- `GRD-R07` Scales define ordered grade values an activity can use; letter grades map numeric results to labels.
- `GRD-R08` The course total is itself a grade item that aggregates all course categories and items.
- `GRD-R09` Grade items can be hidden from students without deleting the underlying grades.
- `GRD-R10` Categories support flags that count only graded items, keep only the highest grades or drop the lowest when aggregating.
- `GRD-R11` Changing aggregation settings triggers a regrade of the affected items so stored grades match the new rules.
- `GRD-R12` Grade import and export plugins move grade data between Moodle and external formats such as CSV and XML.

**Stories:**
- `GRD-UC01` [P1] Teacher grades a quiz attempt (GRD-R01, GRD-R06)
  - Given a graded quiz, when the teacher enters a score, then the grade grade stores the value and the item total updates
- `GRD-UC02` [P1] Student checks own grades (GRD-R09)
  - Given hidden grade items, when the student opens the grade report, then hidden items are not shown
- `GRD-UC03` [P2] Admin configures weighted categories (GRD-R03, GRD-R04, GRD-R11)
  - Given a category set to weighted mean, when weights change, then regrade recalculates all affected final grades
- `GRD-UC04` [P2] Teacher overrides a calculated grade (GRD-R06)
  - Given a calculated grade, when the teacher overrides it, then the override is kept and marked as overridden
- `GRD-UC05` [P3] Admin imports grades from CSV (GRD-R12)
  - Given a CSV file, when the admin runs the import plugin, then matching users get their grade grades updated

## groups (GRP) - Groups organize students inside a course; groupings combine groups, group modes control visibility between groups, and keys and auto-grouping automate membership.
- **Group**: id, courseid, name, enrolmentkey, picture
- **Grouping**: id, courseid, name
- **GroupMember**: groupid, userid
- **GroupingGroup**: groupingid, groupid
- States Group: active -> deleted
- States Grouping: active -> deleted
- `GRP-R01` Groups belong to a course and contain members; groupings combine groups into higher-level sets used by availability and reports.
- `GRP-R02` Each course chooses a group mode: none, separate (members only see their own groups) or visible (all groups visible to members).
- `GRP-R03` Groups can carry an enrolment key that self-enrolment instances accept to place the enrolling user in that group.
- `GRP-R04` Groups and groupings can be populated manually or by automatic grouping rules based on name, count or random assignment.
- `GRP-R05` Individual activities can restrict access to members of chosen groups or groupings.
- `GRP-R06` Availability conditions can gate modules on group or grouping membership.
- `GRP-R07` Deleting a group removes its members, its grouping usages, its calendar events and references to its enrolment key.
- `GRP-R08` Group icons are stored as files scoped to the course group context.
- `GRP-R09` Only staff with group management capability can add or remove members; students cannot self-join a group.
- `GRP-R10` In separate group mode, grade reports and activity views are partitioned so each group only sees its own members.

**Stories:**
- `GRP-UC01` [P1] Teacher splits the class into project groups (GRP-R01, GRP-R04)
  - Given a course, when the teacher runs auto-grouping, then students are distributed into named groups
- `GRP-UC02` [P1] Teacher sets separate group mode (GRP-R02)
  - Given a course switched to separate mode, when a student opens a group-aware activity, then only their own group's content is visible
- `GRP-UC03` [P1] Student self-enrols into a group via key (GRP-R03, GRP-R09)
  - Given a group enrolment key, when the student enrols, then the student becomes a member of that group automatically
- `GRP-UC04` [P2] Teacher restricts a forum to one grouping (GRP-R05, GRP-R06)
  - Given a forum restricted to a grouping, when a student outside it opens the course, then the module stays locked or hidden
- `GRP-UC05` [P3] Teacher deletes an obsolete group (GRP-R07)
  - Given a group with members and grouping links, when the teacher deletes it, then members and usages are cleaned up

## Non-functional
- `NF01` Every mutating action is gated by a capability check in the proper context (system, category, course, module, block, user); the UI only hides what the backend would reject.
- `NF02` Destructive operations such as course and module deletion run asynchronously through scheduled tasks, never inline in the request.
- `NF03` Secrets such as enrolment passwords, guest access passwords and config.php settings are never exposed to users who lack the managing capability.
- `NF04` Major actions emit events consumed by logging plugins, giving an audit trail of who did what and when.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes Moodle main branch 6.0dev at commit f9d73c4; coverage is partial and focuses on the core platform domains, not activity module internals.
- `A02` The web service API (externallib) is summarized at contract level; per-function parameter details are out of scope.
- `A03` Course categories act as organizational containers only; multi-tenancy is not provided by the extracted domains.

## Constraints
- **team**: na: upstream open-source project (moodle/moodle); community-maintained, no product team
- **deadline**: na: spec documents existing upstream behavior, no delivery deadline
- **budget_monthly**: na: open-source LMS, self-hosted, no recurring budget
- **infra_allowed**: ['Apache or nginx with PHP-FPM', 'MySQL, MariaDB, PostgreSQL, Oracle or MSSQL database', 'cron for scheduled tasks', 'shared hosting compatible deployment']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **language**: PHP >=8.3, no framework; custom Moodle core under public/
- **api**: per-component externallib web service functions over REST, token-authenticated
- **database**: MySQL/MariaDB, PostgreSQL, Oracle or MSSQL behind the moodle_database abstraction
- **frontend**: server-rendered Mustache templates plus ES modules; admin web services via externallib
- **async**: cron scheduled tasks (admin/cli/cron.php) for long-running work
- **extensibility**: plugin APIs for auth, enrolment, activity modules, blocks and local plugins
- **security**: capability checks in hierarchical contexts (system, category, course, module, user)
- `D01` Gate every mutating action with capability checks inside contexts
  - because: the UI only hides what the backend would reject; contexts make permissions hierarchical (NF01)
  - rejected: UI-only hiding or global role booleans
  - accepted_loss: capability matrix complexity and per-request context resolution
  - revisit_when: context resolution cost dominates request time at scale
- `D02` Run destructive operations such as course and module deletion as scheduled tasks
  - because: deletion cascades through enrolments, grades and plugin data and must not block the request (NF02, ACT-R09, CRS-R12)
  - rejected: inline deletion inside the web request
  - accepted_loss: deletion is eventually consistent and needs a deletioninprogress flag
  - revisit_when: queue infrastructure replaces cron for background work
- `D03` Extend behavior through plugin APIs instead of core changes
  - because: auth, enrolment and activity types differ per institution; plugins keep core stable (USR-R01, ENR-R01)
  - rejected: hardcoding providers and activity types in core
  - accepted_loss: plugin compatibility contract to maintain across upgrades
  - revisit_when: plugin API limitations block a required integration
- `D04` Emit events from major actions for observing plugins
  - because: logging and analytics plugins need an audit trail of who did what and when (NF04)
  - rejected: point-to-point logging calls inside each feature
  - accepted_loss: event payload contract must stay backward compatible
  - revisit_when: event volume needs a dedicated message infrastructure

## Data model
- **CourseCategory**: id, parent, depth, path, sortorder, visible
  - parent -> CourseCategory (many-to-one)
  - categoryid -> Course (one-to-many)
- **Course**: id, categoryid, fullname, shortname, format, visible, groupmode, startdate, enddate, enablecompletion
  - categoryid -> CourseCategory (many-to-one)
  - courseid -> CourseSection (one-to-many)
  - courseid -> EnrolmentInstance (one-to-many)
  - courseid -> Group (one-to-many)
  - courseid -> GradeItem (one-to-many)
- **CourseSection**: courseid, sectionnum, name, visible
  - courseid -> Course (many-to-one)
- **CourseRequest**: fullname, shortname, summary, categoryid, requesterid, reason, status
  - categoryid -> CourseCategory (many-to-one)
  - requesterid -> User (many-to-one)
- **CourseModule**: id, courseid, section, modname, instance, visible, visibleoncoursepage, deletioninprogress
  - courseid -> Course (many-to-one)
  - section -> CourseSection (many-to-one)
  - modname+instance -> ActivityInstance (one-to-one)
  - coursemoduleid -> AvailabilityRule (one-to-many)
- **ActivityInstance**: id, courseid, modname, instance, name
  - courseid -> Course (many-to-one)
- **AvailabilityRule**: coursemoduleid, type, status, show, before, after
  - coursemoduleid -> CourseModule (many-to-one)
- **CompletionCriterion**: course, criteriatype, module, gradeitem, role, duration
  - course -> Course (many-to-one)
  - module -> CourseModule (many-to-one)
  - gradeitem -> GradeItem (many-to-one)
- **EnrolmentInstance**: id, courseid, enrol, status, roleid, password, timemodified
  - courseid -> Course (many-to-one)
  - roleid -> Role (many-to-one)
  - enrolid -> Enrolment (one-to-many)
  - instanceid -> GuestAccess (one-to-one)
- **Enrolment**: userid, enrolid, status, timestart, timeend
  - enrolid -> EnrolmentInstance (many-to-one)
  - userid -> User (many-to-one)
- **SelfEnrolmentOptions**: maxenrolled, cohortid, notifyall, groupkeys
- **GuestAccess**: instanceid, password, temporary
  - instanceid -> EnrolmentInstance (many-to-one)
- **GradeItem**: id, courseid, itemname, itemtype, itemnumber, gradepass, aggregationcoef, hidden
  - courseid -> Course (many-to-one)
  - itemtype -> GradeCategory (many-to-one)
  - itemid -> GradeGrade (one-to-many)
- **GradeGrade**: userid, itemid, rawgrade, finalgrade, overridden, locked
  - itemid -> GradeItem (many-to-one)
  - userid -> User (many-to-one)
- **GradeCategory**: courseid, fullname, aggregation, aggregateonlygraded, keephigh, drop_lowest
  - courseid -> Course (many-to-one)
- **GradeScale**: courseid, name, scale
  - courseid -> Course (many-to-one)
- **Group**: id, courseid, name, enrolmentkey, picture
  - courseid -> Course (many-to-one)
  - groupid -> GroupMember (one-to-many)
  - groupid -> GroupingGroup (many-to-many)
- **Grouping**: id, courseid, name
  - courseid -> Course (many-to-one)
  - groupingid -> GroupingGroup (one-to-many)
- **GroupMember**: groupid, userid
  - groupid -> Group (many-to-one)
  - userid -> User (many-to-one)
- **GroupingGroup**: groupingid, groupid
  - groupingid -> Grouping (many-to-one)
  - groupid -> Group (many-to-one)
- **User**: id, username, email, auth, confirmed, suspended, deleted, mnethostid
- **Role**: id, name, shortname, archetype, contextlevel
  - roleid -> RoleAssignment (one-to-many)
- **RoleAssignment**: userid, roleid, contextid, component, itemid
  - userid -> User (many-to-one)
  - roleid -> Role (many-to-one)
- **AuthPlugin**: name, auth
- **Cohort**: id, name, contextid, visible, component
- **ProfileField**: datatype, shortname, name, required, lockfield

## Contracts
- Contract `web_services_api` [http] ['courses', 'enrolments', 'activities', 'users', 'grades', 'groups'] -> Moodle client -> external integration (USR-R11, CRS-R01, ENR-R04, GRD-R01)
  - idempotency: token-authenticated calls act as the user; writes honor the same capability checks (USR-R11)
- Contract `event_dispatch` [event] ['courses', 'activities'] -> logstore plugin -> analytics plugin (CRS-R12, ACT-R09, GRP-R07)
  - idempotency: each action emits one event; observers must tolerate duplicate delivery on retry
  - on_failure: observer failures are logged and never roll back the originating action (NF04)
- Contract `scheduled_tasks` [job] courses -> cron task runner (ACT-R09, ENR-R12, CRS-R12)
  - idempotency: tasks are re-entrant; deletion uses the deletioninprogress flag to avoid double work (ACT-R09)
  - on_failure: failed tasks retry on the next cron run and keep their progress state
- Contract `enrolment_plugin_contract`: enrolment plugins implement enrol/unenrol/status hooks per course -> ENR-R01, ENR-R09
- Contract `auth_plugin_contract`: auth plugins implement login flows and password resets -> USR-R01, USR-R10

---
Gate status: OK
