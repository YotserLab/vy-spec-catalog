# Spec (generated; do not edit)

**Open-source learning management system where organizations publish course runs, learners enroll in them, consume sequenced content, accumulate grades and earn verifiable certificates.**  (size L)

**Users:** learner: Person who registers an account, enrolls in course runs and consumes course content; course_staff: Instructor or course team member holding a staff role scoped to one course run; staff: Platform-level staff or superuser whose permissions apply to every course; api_client: External service authenticated with an API key that manages enrollments on behalf of users; visitor: Anonymous visitor who may view public course catalog and about pages

**Scope:** course catalog and discovery metadata; enrollment lifecycle; modes; attributes and refunds; courseware access checks; block progress and completion; grading policy and course grades; certificate generation; statuses and verification

**Out of scope:** CMS course authoring and content publishing; content libraries and libraries runtime; discussion forums; ecommerce order and payment processing; identity verification provider internals; teams and cohorts; proctored exam delivery; analytics and reporting dashboards; third-party authentication and SSO

## course-catalog (CRS) - Course run metadata and discovery, including visibility levels, enrollment window, invitation-only flag, enrollment cap and displayed dates.
- **CourseOverview**: id, org, display_name, display_number_with_default, display_org_with_default, start, end, advertised_start, enrollment_start, enrollment_end, invitation_only, max_student_enrollments_allowed, self_paced, pacing, catalog_visibility, course_visibility, visible_to_staff_only, certificate_available_date, days_early_for_beta, version
- `CRS-R01` Every course run is identified by a unique course key composed of organization, course number and run; the CourseOverview is a read-optimized copy of the published course keyed by that course key.
- `CRS-R02` catalog_visibility accepts the values none, about and both; only the both value lists the course in the public catalog and the about value exposes only its about page.
- `CRS-R03` Seeing a course in the catalog requires catalog_visibility set to both, or staff access to the course.
- `CRS-R04` Seeing the course about page requires catalog_visibility set to about or both, staff access, or course authoring permission when authoring checks are enabled.
- `CRS-R05` When advertised_start is set it replaces start for display purposes; sorting uses start, then advertised_start, then announcement.
- `CRS-R06` Enrollment is open between enrollment_start and enrollment_end when those bounds are set; absent bounds leave enrollment open.
- `CRS-R07` A course flagged invitation_only denies enrollment to everyone except course staff or holders of a valid enrollment invitation.
- `CRS-R08` When max_student_enrollments_allowed is set, enrollment is refused once active non-admin enrollments reach that count.
- `CRS-R09` A course is either instructor-paced, following the course calendar, or self-paced, following the learner's own schedule; self_paced is the persisted flag and pacing exposes it.
- `CRS-R10` When certificate_available_date is unset it defaults to the course end date plus two days.
- `CRS-R11` days_early_for_beta shifts the effective start date earlier for users holding the beta tester role.
- `CRS-R12` Course keys of the deprecated storage format cannot be loaded as courseware; access returns an old storage error.
- `CRS-R13` CourseEnrollmentAllowed grants enrollment permission to a specific email for a specific course and is consumed once a user claims it.
- `CRS-R14` course_visibility accepts private, public and public-outline; public-outline exposes only the outline to unenrolled visitors.
- `CRS-R15` visible_to_staff_only hides the course from non-staff users at every access check; staff still see it.

**Stories:**
- `CRS-UC01` [P1] Visitor browses the public course catalog (CRS-R02, CRS-R03)
  - Given a course with catalog_visibility both, when a visitor lists the catalog, then the course appears
  - Given a course with catalog_visibility none, when a visitor lists the catalog, then the course is absent
- `CRS-UC02` [P1] Learner opens a course about page (CRS-R04, CRS-R14)
  - Given a course with catalog_visibility about, when an anonymous visitor opens the about page, then it loads
  - Given a private course, when a learner without staff role opens the about page, then access is denied
- `CRS-UC03` [P1] Learner checks whether enrollment is open (CRS-R06, CRS-R07, CRS-R08)
  - Given a course inside its enrollment window, when a learner enrolls, then the enrollment is created
  - Given a course past enrollment_end, when a learner enrolls, then enrollment is refused
  - Given an invitation_only course, when a learner without an invitation enrolls, then enrollment is refused
- `CRS-UC04` [P2] Course staff edits course metadata (CRS-R03, CRS-R04, CRS-R15)
  - Given a staff-only course, when course staff opens it, then all access checks pass
  - Given a staff-only course, when a learner opens the catalog, then the course is absent

## enrollments (ENR) - Enrollment records per user and course run, course modes with pricing and expiration, enrollment attributes, activation toggling, refunds and enrollment API authorization.
- **CourseEnrollment**: id, user_id, course_id, mode, is_active, created, enterprise_uuid
- **CourseMode**: id, course_id, mode_slug, min_price, expiration_datetime
- **CourseEnrollmentAllowed**: id, email, course_id, user_id, source
- **EnrollmentAttribute**: id, username, course_id, namespace, name, value
- States CourseEnrollment: enrolled(active) -> unenrolled(is_active=false) -> re-enrolled
- States CourseMode: available -> expired (expiration_datetime reached) | renewed
- `ENR-R01` A learner has at most one CourseEnrollment per course run, identified by the pair user and course key.
- `ENR-R02` is_active false means the learner is not enrolled; deactivation keeps the row so history and mode are preserved.
- `ENR-R03` An enrollment carries a mode string; when none is given the course default mode applies, which is normally the audit mode.
- `ENR-R04` Enrolling with access checks raises EnrollmentClosedError when the enrollment window is closed, CourseFullError when the cap is reached and AlreadyEnrolledError when an active enrollment exists.
- `ENR-R05` Unenrolling sets is_active to false and emits a signal that may trigger a payment refund unless skip_refund is requested.
- `ENR-R06` An enrollment is refundable only when no non-refundable certificate exists, the refund cutoff has not passed and a verified course mode exists; a manual can_refund flag overrides the checks.
- `ENR-R07` The refund cutoff is the later of the order placement date and the course start, plus the configured refund window; without an order there is no cutoff and no refund.
- `ENR-R08` Through the enrollment API, non-privileged callers may only enroll with audit, honor or the default mode; other modes require an API key or global staff.
- `ENR-R09` Enrolling or updating another user, looked up by username or email, requires an API key or global staff privileges.
- `ENR-R10` Changing the enrollment mode and deactivating it in the same API call is rejected with a validation error for non-privileged callers.
- `ENR-R11` force_enrollment is honored only for staff or API-key callers and bypasses the enrollment end date.
- `ENR-R12` A credit-mode enrollment requires the enrollment attribute credit:provider_id; missing attributes are rejected on mode change by privileged callers.
- `ENR-R13` Course modes expire at expiration_datetime; expired modes are unavailable unless the caller explicitly includes expired modes.
- `ENR-R14` Mode changes and activations emit enrollment lifecycle events, and every API-key-driven change is written to the audit log.
- `ENR-R15` Email opt-in for course communications is stored per user per organization and updated through the same enrollment request.

**Stories:**
- `ENR-UC01` [P1] Learner enrolls in a course run (ENR-R01, ENR-R03, ENR-R04)
  - Given an open course and a learner without an enrollment, when the learner enrolls, then an active enrollment with the default mode is created
  - Given an already enrolled learner, when the learner enrolls again, then an AlreadyEnrolledError is raised
- `ENR-UC02` [P1] Learner unenrolls and may get a refund (ENR-R02, ENR-R05, ENR-R06, ENR-R07)
  - Given an active enrollment, when the learner unenrolls, then is_active becomes false and the refund signal fires
  - Given a downloadable certificate on the enrollment, when the learner unenrolls past the refund window, then no refund is issued
- `ENR-UC03` [P1] API client manages enrollments with an API key (ENR-R08, ENR-R09, ENR-R13, ENR-R14)
  - Given a valid API key, when the client enrolls a user in a verified mode, then the enrollment is created
  - Given a session-authenticated learner, when they request a verified mode, then permission is denied
- `ENR-UC04` [P2] Staff upgrades a learner to a paid mode (ENR-R10, ENR-R12, ENR-R14)
  - Given an audit enrollment, when staff changes the mode to credit without the required attribute, then a validation error is returned
  - Given a mode change plus deactivation in one call, when a non-privileged caller submits it, then the request is rejected
- `ENR-UC05` [P2] Invited learner uses an enrollment invitation (ENR-R04)
  - Given a course that is invitation_only, when an invited learner enrolls, then the enrollment is created
  - Given the same invitation claimed by another user, when they enroll, then enrollment is refused

## courseware-progress (CWP) - Courseware access checks (visibility, start date, prerequisites, enrollment, audit expiry) and per-user block progress and completion.
- **StudentModule**: id, user_id, course_id, module_state_key, state, module_type, created, modified
- **BlockCompletion**: id, user_id, course_id, block_key, complete, completion, version
- States StudentModule: empty -> initialized -> in_progress -> done
- States BlockCompletion: incomplete -> complete
- `CWP-R01` Loading courseware requires, in order, that the course is visible to non-staff users, that the course is open for the learner, that prerequisite courses are fulfilled and that the learner's access has not expired; each failed check returns a typed error.
- `CWP-R02` Course staff bypass every learner-facing check in the load chain; masquerading staff count as staff.
- `CWP-R03` Content before the course start date is denied unless the global setting disables start dates; masquerading as a student still enforces start dates.
- `CWP-R04` Beta testers access content days_early_for_beta days before the effective start date.
- `CWP-R05` An audit-mode enrollment in a course with a configured access duration expires at the later of the enrollment creation date and the course start, plus that duration; masquerading users are exempt.
- `CWP-R06` Course blocks require an active enrollment unless the course visibility is public and the unenrolled access flag is enabled for the course.
- `CWP-R07` Anonymous visitors may load only courses whose visibility allows public access; authenticated visitors still need enrollment for private courses.
- `CWP-R08` Content guarded by milestone requirements stays inaccessible until all required prerequisite content is completed by the learner.
- `CWP-R09` Block completion is stored per user per block; blocks marked excluded never count toward completion while aggregator blocks complete when every non-excluded child is complete.
- `CWP-R10` Completing a graded block updates the learner's scores and may recompute subsection and course grades.
- `CWP-R11` The completion summary reports counts of complete and incomplete units and identifies the latest completed block as the resume point.
- `CWP-R12` A learner keeps the ability to see the course exists after the enrollment window closes, because see_exists passes when either load or enroll access is granted.
- `CWP-R13` Learners see grades computed over visible grades only; staff see the full grade breakdown.
- `CWP-R14` An expired audit enrollment receives an expired-access response that includes the expiration date and any upgrade deadline.

**Stories:**
- `CWP-UC01` [P1] Enrolled learner opens course content (CWP-R01, CWP-R02, CWP-R06)
  - Given an active enrollment and an open course, when the learner opens a unit, then the content renders
  - Given a learner without enrollment in a private course, when they open a unit, then enrollment is required
- `CWP-UC02` [P1] Learner is blocked before the course start (CWP-R03, CWP-R04)
  - Given a course starting tomorrow, when a learner opens content today, then a start-date error is returned
  - Given a beta tester, when they open content within days_early_for_beta of start, then access is granted
- `CWP-UC03` [P1] Learner completes blocks and tracks progress (CWP-R09, CWP-R10, CWP-R11)
  - Given a sequence of completable blocks, when the learner completes each one, then the completion summary counts them and the resume point advances
  - Given an aggregator unit whose children are all complete, when progress is computed, then the unit shows complete
- `CWP-UC04` [P2] Audit learner hits the access expiration (CWP-R05, CWP-R14)
  - Given an audit enrollment older than the course access duration, when the learner opens content, then an expired-access error with the expiration date is returned
  - Given the same learner masquerading check, when staff masquerades as the student, then access is granted
- `CWP-UC05` [P2] Learner with unmet prerequisite cannot enter course (CWP-R01, CWP-R08)
  - Given a course listing an unpassed prerequisite, when the learner tries to load it, then access is denied
  - Given all prerequisites passed, when the learner loads the course, then access is granted

## grades (GRD) - Grading policy (grader configuration and letter-grade cutoffs), weighted subsection aggregation, per-assignment scoring and pass/fail determination.
- **CourseGrade**: id, user_id, course_id, percent, letter_grade, passed, passed_timestamp, grading_policy_hash, last_updated
- **SubsectionGrade**: id, user_id, course_id, usage_key, percent, attempts
- States CourseGrade: not_attempted -> attempted -> passed | failed
- States SubsectionGrade: not_attempted -> attempted -> passed | failed
- `GRD-R01` The grading policy has a GRADER configuration and a GRADE_CUTOFFS map; missing keys fall back to platform defaults.
- `GRD-R02` The course percent equals the weighted sum of subsection percents, rounded to two decimals after scaling by one hundred.
- `GRD-R03` The letter grade is the highest cutoff grade whose threshold is less than or equal to the percent; it is empty when the percent is below every cutoff.
- `GRD-R04` A course grade counts as passed when the percent reaches the smallest nonzero cutoff value.
- `GRD-R05` The weighted-subsections grader multiplies each subsection percent by its configured weight; weights may sum above one to model extra credit.
- `GRD-R06` The assignment-format grader drops the lowest configured number of marks per subsection before computing its percent.
- `GRD-R07` The first time a learner reaches a passing grade, passed_timestamp is recorded and kept on later recomputations.
- `GRD-R08` Every stored grade records the grading_policy_hash so later policy edits can be detected.
- `GRD-R09` Subsection grades aggregate the scores of their blocks; learners see only visible grades while staff see the full breakdown.
- `GRD-R10` A course grade counts as attempted when at least one of its subsections was attempted; a subsection counts as attempted when any of its graded problems was attempted.
- `GRD-R11` Problem scores track raw earned and possible points plus weighted contributions, and the first attempt timestamp is preserved per score.
- `GRD-R12` Grades are recomputed on demand and persisted; changes emit grade-updated events for downstream consumers.

**Stories:**
- `GRD-UC01` [P1] Learner views their course grade (GRD-R02, GRD-R03, GRD-R04)
  - Given completed assignments, when the learner views grades, then percent, letter grade and pass status are shown
  - Given a percent below every cutoff, when the learner views grades, then no letter grade is shown
- `GRD-UC02` [P1] Course applies weighted sections with dropped lowest scores (GRD-R05, GRD-R06)
  - Given homework and exam subsections with weights, when grades are computed, then each contributes its percent times weight
  - Given an assignment-format subsection configured to drop one mark, when the lowest mark is excluded, then the subsection percent rises
- `GRD-UC03` [P2] Learner passes the course and earns timestamp (GRD-R04, GRD-R07)
  - Given a percent crossing the passing cutoff, when grades are recomputed, then passed becomes true and passed_timestamp is set once
  - Given a later grade drop below the cutoff, when recomputed, then the original passed_timestamp is kept
- `GRD-UC04` [P2] Instructor reviews full grade breakdown (GRD-R09, GRD-R12)
  - Given a learner's grade, when the instructor opens the report, then all subsection grades are visible
  - Given a learner viewing their own grades, when a subsection is hidden, then it is excluded from the visible computation

## certificates (CERT) - Course certificate records, eligibility checks (mode, passing grade, allowlist, ID verification, invalidation), status transitions and public verification.
- **GeneratedCertificate**: id, user_id, course_id, status, mode, grade, verify_uuid, download_url, created, modified
- **CertificateAllowlist**: id, user_id, course_id, allowlist, notes
- **CertificateInvalidation**: id, user_id, course_id
- States GeneratedCertificate: requesting -> generating -> downloadable | notpassing | unverified | unavailable | error; downloadable -> deleted
- States CertificateAllowlist: not_allowlisted -> allowlisted
- States CertificateInvalidation: valid -> invalidated
- `CERT-R01` A GeneratedCertificate is unique per user and course run and stores status, enrollment mode, grade and a verify_uuid used for public verification.
- `CERT-R02` Certificate generation requires an active enrollment whose mode is eligible for certificates; audit track enrollments produce audit-specific statuses instead.
- `CERT-R03` A regular certificate requires either a passing course grade or membership in the course certificate allowlist, which exempts the learner from the grade requirement.
- `CERT-R04` A learner on the certificate invalidation list can never receive a certificate; generation is blocked and existing certificates are marked unavailable.
- `CERT-R05` When identity verification is enforced and missing, the certificate becomes unverified unless the enrollment mode is in the non-verified set (audit, honor, no-id-professional).
- `CERT-R06` The course must have HTML certificates enabled for certificate generation to proceed.
- `CERT-R07` When generation runs without a passing grade and the learner is not allowlisted, the certificate is marked notpassing with the current grade.
- `CERT-R08` A downloadable certificate is final; regeneration is refused unless the current enrollment mode is still eligible for that certificate mode.
- `CERT-R09` Custom non-downloadable statuses are not set for CCX courses or beta testers, keeping their certificates out of the batch status flow.
- `CERT-R10` Whether certificates are displayed and whether they appear before the course end is controlled by the course certificates_display_behavior and certificates_show_before_end settings.
- `CERT-R11` Certificates become available at certificate_available_date, which defaults to two days after the course end unless overridden.
- `CERT-R12` Anyone holding a certificate verify_uuid can verify the certificate publicly without an account.
- `CERT-R13` PDF generation runs asynchronously after the record is created; generation failures set an error status and certificate changes emit events.
- `CERT-R14` Certificate statuses downloadable, generating and unavailable are non-refundable; unenrolling in any other status may trigger a payment refund.
- `CERT-R15` Staff can revoke a certificate through invalidation, which prevents future generation and marks the certificate unavailable.

**Stories:**
- `CERT-UC01` [P1] Learner earns a downloadable certificate (CERT-R01, CERT-R02, CERT-R03, CERT-R06, CERT-R13)
  - Given a passing grade in a certificate-eligible mode, when certificate generation runs, then a GeneratedCertificate reaches downloadable status with a verify_uuid
  - Given a learner without enrollment, when generation runs, then no certificate is created
- `CERT-UC02` [P1] Learner without passing grade sees notpassing (CERT-R03, CERT-R07)
  - Given an enrolled learner below the passing cutoff, when generation runs, then the certificate status is notpassing with the recorded grade
  - Given an allowlisted learner below the cutoff, when generation runs, then the grade requirement is waived
- `CERT-UC03` [P1] Employer verifies a certificate by uuid (CERT-R12)
  - Given a downloadable certificate, when anyone queries its verify_uuid, then the certificate details are returned
  - Given an invalidated certificate, when queried by uuid, then it reports as not valid
- `CERT-UC04` [P2] Staff revokes a certificate (CERT-R04, CERT-R15)
  - Given a downloadable certificate, when staff adds the learner to the invalidation list, then the certificate is marked unavailable and cannot be regenerated
  - Given an invalidated learner, when generation runs again, then no new certificate is produced
- `CERT-UC05` [P2] Verified-mode learner completes ID verification (CERT-R05)
  - Given a verified-mode learner without approved ID verification, when generation runs, then the certificate status is unverified
  - Given the same learner in honor mode, when generation runs, then the ID check is skipped

## Non-functional
- `NF01` Every course-scoped record is keyed by an opaque course key of the form org+course+run and a user id; there is no numeric course id.
- `NF02` The enrollment REST API throttles learners to 40 requests per minute and staff callers to 120 per minute; API-key requests bypass the throttle.
- `NF03` Course grades, enrollment changes and certificate events are emitted asynchronously through an event bus, so analytics consumers never block the request path.
- `NF04` Certificate PDF generation runs as a background task after the certificate record reaches a generating state; failures land in an error status rather than blocking the learner.
- `NF05` Course grade percent is computed from a weighted subsection breakdown and rounded to two decimal places before letter grade and pass/fail evaluation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openedx/edx-platform at commit b9e0d170f7212266ffc5f5152460a39a26a34a82 on branch master; coverage is partial by design.
- `A02` Only the LMS runtime is extracted; the CMS authoring application, enterprise integrations and third-party plugins are excluded.
- `A03` Commerce order, checkout and payment provider details are out of scope; refunds are described only as enrollment side effects.
- `A04` Identity verification (verify_student) is captured only through its effect on certificate status.

## Constraints
- **team**: na: upstream open-source project (openedx/edx-platform) maintained by the Open edX community and 2U/edX engineers; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on master
- **budget_monthly**: na: no budget; self-hosted platform composed of Django services, databases and workers
- **infra_allowed**: ['python 3.12', 'django', 'mysql or mariadb', 'mongodb', 'redis', 'memcached', 'celery workers']
- **infra_forbidden**: []

## Technical plan
- **backend**: Python 3.12 + Django monolith split into lms/ and cms/ Django apps plus openedx/ shared packages
- **database**: MySQL/MariaDB for relational LMS state (Django ORM, mysqlclient/django-mysql) and MongoDB for the course content modulestore (pymongo)
- **cache**: Memcached for Django caches; Redis for caching and locking
- **queue**: Celery workers with Redis as broker; django-celery-results for task state
- **events**: edx-event-bus producing/consuming domain events over Redis (grade, enrollment, certificate changes, NF03)
- **api**: Django REST Framework endpoints with per-role throttles (NF02)
- `D01` Every course-scoped record is keyed by an opaque course key of org+course+run plus user id; there is no numeric course id
  - because: courses are authored in the CMS and imported into the LMS, so identity must survive environment boundaries (NF01)
  - rejected: surrogate numeric primary keys for courses
  - accepted_loss: every join and query carries composite string keys
  - revisit_when: key parsing or indexing becomes a measured bottleneck
- `D02` Course content lives in a MongoDB modulestore while enrollments, grades and certificates stay in MySQL
  - because: the course block tree and relational learner state have different access patterns and scale profiles
  - rejected: storing course content in the relational database
  - accepted_loss: two consistency domains; content publishes must sync read-optimized copies like CourseOverview (CRS-R01)
  - revisit_when: modulestore migrations to a single store complete upstream
- `D03` Grade, enrollment and certificate changes are emitted asynchronously on the event bus
  - because: analytics and downstream consumers must never block the learner request path (NF03)
  - rejected: synchronous in-request notification of consumers
  - accepted_loss: consumers observe changes with queue latency
  - revisit_when: stronger ordering guarantees are required between grade and certificate events
- `D04` Certificate PDF generation runs as a Celery task after the certificate record reaches a generating state
  - because: PDF rendering is slow and failure-prone; the learner must see a record immediately (NF04, CERT-R13)
  - rejected: generating the PDF synchronously inside the request
  - accepted_loss: certificate availability lags generation; failures need an error status
  - revisit_when: generation latency becomes unacceptable to learners

## Data model
- **GeneratedCertificate**: id, user_id, course_id, status, mode, grade, verify_uuid, download_url, created, modified
  - course_id -> CourseOverview (many-to-one)
  - user_id -> CourseEnrollment (one-to-one)
- **CertificateAllowlist**: id, user_id, course_id, allowlist, notes
  - course_id -> CourseOverview (many-to-one)
- **CertificateInvalidation**: id, user_id, course_id
  - course_id -> CourseOverview (many-to-one)
  - course_id -> GeneratedCertificate (one-to-many)
- **CourseOverview**: id, org, display_name, display_number_with_default, display_org_with_default, start, end, advertised_start, enrollment_start, enrollment_end, invitation_only, max_student_enrollments_allowed, self_paced, pacing, catalog_visibility, course_visibility, visible_to_staff_only, certificate_available_date, days_early_for_beta, version
  - id -> CourseEnrollment (one-to-many)
  - id -> CourseMode (one-to-many)
  - id -> CourseGrade (one-to-many)
  - id -> StudentModule (one-to-many)
  - id -> BlockCompletion (one-to-many)
- **StudentModule**: id, user_id, course_id, module_state_key, state, module_type, created, modified
  - course_id -> CourseOverview (many-to-one)
- **BlockCompletion**: id, user_id, course_id, block_key, complete, completion, version
  - course_id -> CourseOverview (many-to-one)
- **CourseEnrollment**: id, user_id, course_id, mode, is_active, created, enterprise_uuid
  - course_id -> CourseOverview (many-to-one)
  - mode -> CourseMode (many-to-one)
  - user_id -> GeneratedCertificate (one-to-one)
  - course_id -> EnrollmentAttribute (one-to-many)
- **CourseMode**: id, course_id, mode_slug, min_price, expiration_datetime
  - course_id -> CourseOverview (many-to-one)
  - mode_slug -> CourseEnrollment (one-to-many)
- **CourseEnrollmentAllowed**: id, email, course_id, user_id, source
  - course_id -> CourseOverview (many-to-one)
  - user_id -> CourseEnrollment (many-to-one)
- **EnrollmentAttribute**: id, username, course_id, namespace, name, value
  - course_id -> CourseEnrollment (many-to-one)
- **CourseGrade**: id, user_id, course_id, percent, letter_grade, passed, passed_timestamp, grading_policy_hash, last_updated
  - course_id -> CourseOverview (many-to-one)
  - course_id -> SubsectionGrade (one-to-many)
- **SubsectionGrade**: id, user_id, course_id, usage_key, percent, attempts
  - course_id -> CourseOverview (many-to-one)
  - course_id -> CourseGrade (many-to-one)

## Contracts
- Contract `enrollment_rest_api` [http] enrollments -> course-catalog -> grades (ENR-R01, ENR-R04, ENR-R08, ENR-R11, CRS-R06, CRS-R08)
  - idempotency: one active CourseEnrollment per user+course (ENR-R01); API throttled per NF02 and API-key callers bypass it
- Contract `course_publish` [event] course-catalog -> courseware-progress -> enrollments -> grades (CRS-R01, CRS-R09, CWP-R01, ENR-R04)
  - idempotency: CourseOverview is a read-optimized copy keyed by course key; republishes converge (CRS-R01)
  - on_failure: publish failures retry through the modulestore signal pipeline; stale overviews are detectable by version
- Contract `progress_to_grades` [event] courseware-progress -> grades (CWP-R09, CWP-R10, CWP-R11, GRD-R02, GRD-R12)
  - idempotency: block completion is keyed per user+block+version, so re-emitted completions converge (CWP-R09)
  - on_failure: events are durable on the bus; grade recomputation is on-demand and persisted (GRD-R12)
- Contract `grade_to_certificates` [event] grades -> certificates (GRD-R07, GRD-R12, CERT-R02, CERT-R03, CERT-R07, CERT-R13)
  - idempotency: certificate generation is guarded by enrollment mode, allowlist and invalidation lists (CERT-R02..CERT-R07)
  - on_failure: generation failures land in an error status rather than blocking the learner (NF04, CERT-R13)
- Contract `certificate_pdf_render` [job] certificates -> pdf_renderer (CERT-R08, CERT-R11, CERT-R13)
  - idempotency: one GeneratedCertificate per user+course; regeneration is refused once downloadable (CERT-R01, CERT-R08)
  - on_failure: PDF generation failures set an error status and emit certificate events (CERT-R13)

---
Gate status: OK
