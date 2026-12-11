# Spec (generated; do not edit)

**Open-source laboratory information system for public health labs managing orders, specimens, results, quality control and analyzer integration.**  (size L)

**Users:** admin: Administrator who manages users, roles, system configuration and module permissions; technician: Bench technician who registers samples, enters results and performs quality control; technologist: Senior bench staff who validates, reviews and signs off results and QC; supervisor: Lab supervisor who releases batches, authorizes overrides and reviews referrals; clinician: External requester or clinician who consults patient results (read path only); analyzer: Connected laboratory analyzer that exchanges worklists and results with the LIS; external_lab: Reference laboratory receiving referred-out orders and returning results

**Scope:** patient and sample accessioning, accession number validation and sample status lifecycle; test catalog (tests, analytes, methods, units, dictionaries) and order composition; result entry, result validation rules, signatures, validation flow and referrals to external labs; quality control: control lots, Westgard rule evaluation, QC statistics and QC holds; analyzer configuration, status lifecycle, result import and batch workplans; batch workplan lifecycle with QC-gated release; system users, roles, module permissions and user-role assignment

**Out of scope:** analyzer-specific instrument drivers and wire protocols beyond the bridge and import contracts; FHIR/HL7v2 messaging internals and external order exchange payloads; printing templates, barcode label layout and report visual design; inventory/reagent lot tracking, cold storage devices and billing; module/plugin extension behavior beyond the contracts exercised by core flows; i18n catalogs and UI screen presentation details; audit trail report internals and dashboard widgets

## samples (SMP) - Patient and sample accessioning, accession number validation, sample statuses, priorities and shipment/storage lifecycle.
- **Patient**: id, patient_id, first_name, last_name, birth_date, gender, person_id
- **Sample**: id, fhir_uuid, accession_number, patient_id, requester_id, status, order_priority, collection_date, received_timestamp, entered_date, released_date, referring_id, bar_code
- **SampleItem**: id, sample_id, test_id, status_id, sequence_number, completed_date
- **Referral**: id, sample_item_id, referral_reason_id, status
- States Sample: Entered -> Started -> Finished | SampleRejected | Canceled | Disposed
- States SampleItem: NotStarted -> TechnicalAcceptance | TechnicalRejected -> BiologistRejected -> Finalized | Canceled | SampleRejected
- `SMP-R01` Every sample receives a unique accession number that must pass the configured accession format validator; when accession validation is disabled only blacklist characters are rejected.
- `SMP-R02` An accession search value with a dot suffix (NNN.SEQ) is truncated at the dot and the numeric suffix is validated separately from the accession itself.
- `SMP-R03` A sample has an order priority of ROUTINE, ASAP, STAT, TIMED or FUTURE_STAT; priority orders are surfaced to bench staff for expedited handling.
- `SMP-R04` Sample status follows the lab status dictionary with order-level states Entered, Started, Finished and terminal states SampleRejected, Canceled and Disposed; NonConforming is deprecated.
- `SMP-R05` Results can only be loaded for samples in order status Entered or Started (or legacy NonConforming); samples in Finished or terminal states are excluded from result entry worklists.
- `SMP-R06` A sample is linked to a patient record and a requester (requesting facility/user); clinical order and client reference fields carry external identifiers.
- `SMP-R07` The sample stores collection date and received timestamp; collection date may be corrected at accessioning while received timestamp marks lab receipt.
- `SMP-R08` A sample can be resampled, producing a link between the original and the resampled sample ids.
- `SMP-R09` A sample may carry an amendment chain (amends_lhu_number, amendment_number, amendment_reason) recording corrections to a previously registered order.
- `SMP-R10` Each sample item (ordered test) is assigned a per-analysis status from the lab status dictionary starting at NotStarted; starting analyses additionally require order status Entered or Started.
- `SMP-R11` A sample stores a barcode value used to link physical specimens to the accession record.
- `SMP-R12` Samples may record GPS coordinates and capture method for field collection sites.

**Stories:**
- `SMP-UC01` [P1] Technician registers a patient order and the system assigns a valid accession number (SMP-R01, SMP-R06)
  - Given a patient and requester, when a sample is registered with a valid accession number, then the sample is stored with status Entered and the accession is searchable
- `SMP-UC02` [P1] Bench staff pull a worklist of samples ready for analysis (SMP-R05, SMP-R10)
  - Given samples in Entered status with NotStarted analyses, when the bench loads the result entry worklist, then those analyses appear and finished samples are excluded
- `SMP-UC03` [P2] Lab resamples or amends an order and keeps the lineage (SMP-R08, SMP-R09)
  - Given a registered sample, when staff resamples it, then the new sample references the original accession and the amendment chain is recorded

## tests (TST) - Test catalog, analytes, methods, units of measure, dictionaries, test types, sample-type compatibility and calculated/reflex tests.
- **Test**: id, name, description, status, method_id, test_unit_id, is_active
- **Analyte**: id, name, description, is_calculated, is_reflex, is_replicable
- **TestAnalyte**: id, test_id, analyte_id, sort_order
- **TestMethod**: id, name, is_active
- **UnitOfMeasure**: id, name
- **TypeOfTestResult**: id, name, is_system
- **Dictionary**: id, category, value, name, is_system
- States Test: active -> inactive
- `TST-R01` A test groups one or more analytes; each test-analyte link has a sort order controlling result entry layout.
- `TST-R02` A test references a method and a unit of measure; units come from a controlled unit catalog.
- `TST-R03` Result value types are dictionary-driven (numeric, alpha, dictionary, multi-select); the type determines which result entry and validation path applies.
- `TST-R04` Dictionary entries supply coded result values per category and distinguish system-managed entries that cannot be edited by users.
- `TST-R05` A test is compatible with one or more sample types; a sample of the wrong type cannot be ordered against the test.
- `TST-R06` Calculated analytes derive their value from other analytes of the same test instead of manual entry.
- `TST-R07` Reflex tests trigger follow-up tests automatically based on a result value; reflex tests are marked on the analyte so they do not require manual ordering.
- `TST-R08` Replicable analytes allow multiple result rows per test (e.g. repeats or replicates) instead of a single value.
- `TST-R09` Tests and analytes carry an active flag; inactive catalog items are hidden from order entry.
- `TST-R10` Critical ranges and abnormal flags are defined per analyte and drive result flagging at entry time.
- `TST-R11` Test alerts rules can notify when entered results fall outside configured thresholds.
- `TST-R12` Test catalog edits are restricted to configured staff; technicians get read-only access.

**Stories:**
- `TST-UC01` [P1] Admin configures a test with analytes, method and units so it can be ordered (TST-R01, TST-R02, TST-R09)
  - Given an active test with at least one analyte and a method, when a user orders it, then the sample item is created with one analysis per analyte
- `TST-UC02` [P2] Technician enters a coded result using dictionary values (TST-R03, TST-R04)
  - Given a test whose analyte uses a dictionary result type, when the technician picks a value, then only valid dictionary entries for that category are offered
- `TST-UC03` [P3] System auto-triggers a reflex test from a result value (TST-R07)
  - Given a reflex test configured on an analyte value, when that value is entered, then the reflex test is ordered on the same sample

## results (RES) - Result entry and validation, result types, signatures, rejection/referral handling and the validation status flow.
- **Result**: id, analysis_id, test_result_id, result_type, entered_value, normalized_value, is_validated, is_abnormal, entered_date, complete_date
- **Analysis**: id, sample_item_id, test_id, status_id, completed_date, entered_date
- **ResultSignature**: id, result_id, signature_type, is_revised, reviewer_name
- **Referral**: id, sample_item_id, referral_set_id, referral_reason_id, status
- **ReferralResult**: id, referral_id, result_value, referred_report_date
- States Analysis: NotStarted -> TechnicalAcceptance | TechnicalRejected -> BiologistRejected | Finalized
- `RES-R01` Each result belongs to one analysis and stores entered value, normalized value, result type and abnormal flag; completed timestamp is set when the analysis finishes.
- `RES-R02` A result must have a parseable test date that is not in the future; a missing or future date blocks the save.
- `RES-R03` For numeric result types the entered value must be numeric unless it equals the reserved XXXX placeholder used for waived results.
- `RES-R04` When an analyte has a qualified result requirement, entering a qualified result requires the corresponding qualified value text; otherwise the save fails.
- `RES-R05` Rejecting a result or analysis requires a non-zero rejection reason when rejection is enabled in configuration.
- `RES-R06` When notes-on-modify is enabled, changing an existing result value requires a note describing the modification.
- `RES-R07` When a tester signature is required, results whose value changed must carry the technician signature before save; unchanged values keep their prior signature.
- `RES-R08` Referred-out items require a non-zero referral reason when referral reasons are enabled.
- `RES-R09` Results marked as referred must carry a parseable referral report date when the reference lab reports back; unparseable dates block save instead of being silently dropped.
- `RES-R10` Analysis status transitions follow the status dictionary: NotStarted, TechnicalAcceptance, TechnicalRejected, BiologistRejected, Finalized, SampleRejected, Canceled and RejectedByReferenceLab.
- `RES-R11` Validation worklists include analyses in NotStarted, TechnicalAcceptance, TechnicalRejected and BiologistRejected statuses plus order statuses Entered and Started.
- `RES-R12` Result signatures record who reviewed or revised a result; a revised result keeps history through signature records rather than overwriting.
- `RES-R13` Multiple-select analytes accept a JSON map of dictionary ids per group; validation checks that every selected id exists in the dictionary.
- `RES-R14` Only configured analytes with a conclusion role may skip the tester signature requirement.

**Stories:**
- `RES-UC01` [P1] Technician enters and saves a numeric result for an analysis (RES-R01, RES-R02, RES-R03)
  - Given a NotStarted analysis, when the technician enters a numeric value with a valid past test date and saves, then the result is stored and the analysis can move to TechnicalAcceptance
- `RES-UC02` [P1] Biologist reviews and validates a batch of results (RES-R10, RES-R11, RES-R12)
  - Given analyses in TechnicalAcceptance, when the biologist validates them, then their status moves to Finalized and signatures record the reviewer
- `RES-UC03` [P2] Sample is referred to an external reference laboratory (RES-R08, RES-R09)
  - Given a sample item flagged for referral, when staff selects a referral reason and later records the lab report date, then the referral is tracked with a parseable report date
- `RES-UC04` [P3] Modified result requires justification under compliance policy (RES-R06, RES-R07)
  - Given notes-required mode enabled, when a technologist changes an existing result without a note or signature, then the save is rejected with field errors

## quality-control (QCL) - Quality control for laboratory runs - control lots, Westgard rule evaluation, cached statistics, QC holds and EQA participation.
- **QCControlLot**: id, analyte_id, reagent_lot_id, expiration_date, mean, std_dev
- **QCResult**: id, control_lot_id, test_id, value, run_date, verdict
- **QCStatistics**: id, control_lot_id, calculation_date, mean, standard_deviation, num_values, calculation_method, validity_start, validity_end
- **WestgardRuleConfig**: id, rule_name, enabled
- **QCRuleViolation**: id, run_id, rule_id, details
- **QcHold**: id, scope, reason, created_by
- States QCResult: pending -> pass | fail
- `QCL-R01` A control lot is bound to an analyte and optionally a reagent lot; lots past their expiration date block release of dependent batches.
- `QCL-R02` QC statistics (mean, standard deviation, sample count, validity window) are computed per control lot and cached; multiple statistics calculators exist (initial runs, rolling, manufacturer fixed) selected by configuration.
- `QCL-R03` Each QC result records a value for a control lot and is evaluated to PASS or FAIL against the lot's expected range derived from cached statistics.
- `QCL-R04` Westgard rules (1-2s, 1-3s, 2-2s, R-4s, 4-1s, 7-t, 10-x) are configurable per lab; each enabled rule that triggers records a rule violation linked to the run.
- `QCL-R05` A batch run's QC status is one of NO_CONTROL_LOT, LOT_EXPIRED, ESTABLISHMENT, VIOLATION, FAILED, OVERDUE, NOT_RUN or PASS; PASS is the only releasable state.
- `QCL-R06` Blocking QC states cannot be released by override; only non-blocking states may be released with authorization.
- `QCL-R07` When QC fails, a QC hold may be placed on affected results; holds are fail-closed, meaning an unresolvable hold blocks validation until cleared.
- `QCL-R08` QC alerts notify configured contact groups and users when rule violations or status alerts fire.
- `QCL-R09` QC chart data exposes control measurements and rule markers for trend review.
- `QCL-R10` EQA (external quality assessment) cycles, panels and distributions track participant submissions and performance status separately from internal QC.
- `QCL-R11` Control lot validators enforce data integrity (expiry, statistics presence) before a lot can be used in a run.
- `QCL-R12` Sigma metrics are computed from QC statistics to grade assay performance.

**Stories:**
- `QCL-UC01` [P1] Technician records control measurements and the system evaluates Westgard rules (QCL-R02, QCL-R03, QCL-R04)
  - Given an active control lot with cached statistics, when QC results are entered, then each gets a PASS/FAIL verdict and triggered Westgard rules are recorded as violations
- `QCL-UC02` [P1] Supervisor releases a batch only when QC passes (QCL-R05, QCL-R06)
  - Given a batch with QC status VIOLATION, when release is attempted, then release is refused; only PASS batches can be released
- `QCL-UC03` [P2] Lab investigates a QC failure through chart data and holds (QCL-R07, QCL-R09)
  - Given a failed QC run, when a hold is placed, then affected results cannot be validated until the hold is resolved

## analyzers (ANZ) - Analyzer instances, activation lifecycle, result/worklist mappings, imports and deliveries.
- **Analyzer**: id, name, active, status, bridge_connection_id, test_unit_ids, last_activated_date
- **AnalyzerMapping**: id, analyzer_id, test_id, external_code
- **AnalyzerActivationRecord**: id, analyzer_id, activated_at, activated_by
- **AnalyzerResults**: id, analyzer_id, accession_number, result_payload, imported_at
- **AnalyzerDeliveryBundle**: id, analyzer_id, status, delivered_at
- States Analyzer: INACTIVE -> SETUP -> VALIDATION -> ACTIVE | ERROR_PENDING | OFFLINE -> RETIRED
- `ANZ-R01` An analyzer instance has a lifecycle status INACTIVE, SETUP, VALIDATION, ACTIVE, ERROR_PENDING, OFFLINE or RETIRED; RETIRED instances keep history but are hidden from default lists.
- `ANZ-R02` An analyzer is bound to one or more test units (lab sections); only tests mapped to those units are eligible for worklist export.
- `ANZ-R03` Each analyzer has a mapping between internal tests and external instrument codes; unmapped results cannot be attributed to tests.
- `ANZ-R04` Activation records capture when and by whom an analyzer was activated; the latest activation record is referenced by the analyzer.
- `ANZ-R05` Analyzer results arrive as import payloads keyed by accession number; imported results are matched to open analyses before entry.
- `ANZ-R06` Analyzer-to-LIS communication uses a bridge connection identified per analyzer; certificate and credential material is stored encrypted.
- `ANZ-R07` Worklist deliveries export queued tests to the analyzer in bundles; delivery records track what was sent and when.
- `ANZ-R08` Delivery issues and failed runs are surfaced so staff can reconcile missing results.
- `ANZ-R09` Analyzer probes verify connectivity before activation; a failed probe keeps the analyzer out of ACTIVE status.
- `ANZ-R10` Deactivation records the reason and timestamp; the analyzer transitions back to a non-active status and stops receiving work.
- `ANZ-R11` Mapping confirmations require explicit review before a new external code mapping is accepted for result import.
- `ANZ-R12` Inactive analyzers do not receive worklist deliveries or accept result imports.

**Stories:**
- `ANZ-UC01` [P1] Admin onboards a new analyzer and brings it online (ANZ-R01, ANZ-R03, ANZ-R09)
  - Given a configured analyzer with test mappings and a passing connectivity probe, when activated, then its status becomes ACTIVE and it receives worklist deliveries
- `ANZ-UC02` [P1] Analyzer results are imported and matched to analyses (ANZ-R05, ANZ-R11)
  - Given results arriving from an ACTIVE analyzer, when an accession and mapped test code match an open analysis, then the result is recorded against that analysis
- `ANZ-UC03` [P2] Staff reconciles a failed analyzer run (ANZ-R08)
  - Given a failed run, when staff opens delivery issues, then the missing accession and error are listed for follow-up

## batches (BAT) - Batch workplans that group pending analyses for an analyzer run, gated by QC checks before release.
- **BatchWorkplan**: id, name, analyzer_id, status, created_by, created_date
- **BatchWorkplanItem**: id, workplan_id, sample_item_id, analysis_id
- **BatchQcStatus**: id, workplan_id, status
- **BatchQcRelease**: id, workplan_id, released_by, released_at
- **BatchWorkplanQcRelease**: id, workplan_id, qc_run_id
- States BatchWorkplan: DRAFT -> ACTIVE -> COMPLETED -> ARCHIVED | ACTIVE -> DRAFT
- `BAT-R01` A batch workplan groups pending analyses destined for one analyzer; it has status DRAFT, ACTIVE, COMPLETED or ARCHIVED.
- `BAT-R02` Allowed transitions are DRAFT -> ACTIVE or ARCHIVED, ACTIVE -> DRAFT (edit/re-release), ACTIVE -> COMPLETED or ARCHIVED, and COMPLETED -> ARCHIVED; ARCHIVED is terminal.
- `BAT-R03` While a batch is DRAFT, items can be added, removed and reordered before QC evaluation.
- `BAT-R04` Releasing a batch to the analyzer requires a QC evaluation for the batch's test set; release is refused when QC is in a blocking state.
- `BAT-R05` Batch QC status is computed from control lots, expirations, overdue schedules, violations and pass state; PASS is required for release.
- `BAT-R06` A batch moved back to DRAFT loses its release and must pass QC evaluation again before re-release.
- `BAT-R07` Completing a batch marks all its items as sent/processed; the workplan cannot receive new items afterwards.
- `BAT-R08` Archived workplans are read-only history and cannot transition further.
- `BAT-R09` Batch setup options expose eligible analyzers, reagent lots and control lots for the selected test set.
- `BAT-R10` Pending tests eligible for batching are those analyses waiting on analyzer-capable tests in Entered/Started orders.

**Stories:**
- `BAT-UC01` [P1] Technician builds a batch for an analyzer and releases it after QC passes (BAT-R01, BAT-R03, BAT-R04, BAT-R05)
  - Given pending analyses for one analyzer, when staff creates a DRAFT batch, adds items and QC evaluates PASS, then release transitions the batch to ACTIVE and delivers the worklist
- `BAT-UC02` [P2] Supervisor edits a released batch back to draft (BAT-R02, BAT-R06)
  - Given an ACTIVE batch, when it is moved to DRAFT, then it must pass QC evaluation again before re-release
- `BAT-UC03` [P3] Staff reviews completed batch history (BAT-R07, BAT-R08)
  - Given a COMPLETED batch, when staff archives it, then it becomes read-only history

## users-access (USR) - System users, roles, module-level permissions and user-role assignment for lab staff.
- **SystemUser**: id, first_name, last_name, login_name, is_active, is_employee, external_id, initials
- **Role**: id, name, description, grouping_role, grouping_parent, active, editable
- **UserRole**: system_user_id, role_id
- **SystemUserModule**: system_user_id, system_module_id, has_select, has_add, has_update, has_delete
- **RoleModule**: role_id, system_module_id, has_select, has_add, has_update, has_delete
- States SystemUser: active -> inactive
- States Role: active -> inactive
- `USR-R01` A system user has a unique login name, first/last name and an is_active flag controlling login; inactive users cannot authenticate.
- `USR-R02` A user-role assignment links a system user to a role; the same user can hold multiple roles.
- `USR-R03` Roles may be grouping roles with a parent, letting permission bundles inherit from a hierarchy.
- `USR-R04` Permissions are granted per system module at four levels: select, add, update and delete; each grant is stored as a flag on the user-module or role-module record.
- `USR-R05` Effective permission for a user is the union of direct user-module grants and grants inherited through assigned roles.
- `USR-R06` Module access is checked server-side on every request; hiding a menu entry is not the authorization mechanism.
- `USR-R07` Roles flagged non-editable cannot be modified by administrators through the UI.
- `USR-R08` A user may carry an external id linking the LIS account to an external identity provider.
- `USR-R09` User initials are stored for compact display on signatures and labels.
- `USR-R10` Authentication uses password credentials managed by the security layer; passwords are stored hashed, never plaintext.
- `USR-R11` Deactivating a user removes their access without deleting their historical signature and audit records.
- `USR-R12` Role and permission changes take effect on next request; no session-level permission cache is relied upon for authorization decisions.

**Stories:**
- `USR-UC01` [P1] Admin creates a user and assigns a role with module permissions (USR-R01, USR-R02, USR-R05)
  - Given a new system user with login name and a role granting result-entry select/add/update, when the user logs in, then they can perform exactly those module actions
- `USR-UC02` [P1] Admin grants direct module permissions overriding role defaults (USR-R04, USR-R05)
  - Given a user with role-based permissions, when an admin adds a direct user-module grant, then the union of both applies on the next request
- `USR-UC03` [P2] Admin deactivates a departing staff member (USR-R01, USR-R11)
  - Given an active user, when is_active is cleared, then login is denied while their past signatures remain intact

## Non-functional
- `NF01` All persistence is relational (PostgreSQL via Hibernate/JPA) with database sequence-backed IDs; business statuses are stored as enum-name strings resolved through a status dictionary.
- `NF02` Result entry is fail-closed per analysis; each test on a sample is validated independently before save, and errors block the per-analysis save.
- `NF03` Quality control uses cached statistics per control lot (mean, standard deviation, sample count, validity window) computed by selectable statistics calculators.
- `NF04` Sensitive values (analyzer credentials, passwords) are stored encrypted via a dedicated encryptor, never in plaintext columns.
- `NF05` Every mutation carries audit fields (entered date, sys_user_id) and the audit trail captures before/after changes for review.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream I-TECH-UW/OpenELIS-Global-2 at commit e9a05b3d146aadeb42f428a63bd3d1cc4c74879c on branch develop; the default branch is develop, not main.
- `A02` Extraction covers the Spring/JPA backend core (entities, services, controllers); JSP screens, FHIR/HL7 payloads and analyzer wire protocols are out of scope.
- `A03` Status values come from a configurable status dictionary seeded by Liquibase; the enum names recorded in the spec are the built-in defaults.

## Constraints
- **team**: DIGI-UW / University of Washington open-source LIMS community contributors
- **deadline**: na: ongoing open-source project released on maintainer schedule
- **budget_monthly**: na: community-maintained open source without commercial hosting budget
- **infra_allowed**: ['postgresql 14+', 'tomcat war deployment', 'docker compose', 'nginx reverse proxy', 'hapi fhir r4 server', 'analyzer bridge service']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service mesh']

## Technical plan
- **backend**: Java 21 + Spring MVC 6.2 (WAR on Tomcat), Hibernate/JPA, Maven build
- **database**: PostgreSQL 14+ via JPA/Hibernate; Liquibase changelogs for schema
- **frontend**: React 17 + Carbon Design System, Vite build, React Intl i18n
- **interoperability**: HAPI FHIR R4 server (separate container) plus hapi-fhir-client sync
- **analyzers**: Analyzer Bridge service as separate process (docker-compose.analyzers.yml)
- **deployment**: Docker Compose: app WAR + PostgreSQL + HAPI FHIR + Nginx reverse proxy
- **notifications**: SMTP email and JSMPP SMPP gateway for SMS alerts
- **extensibility**: openelis-spi module API for plugins
- `D01` Strict five-layer backend (valueholder, DAO, service, controller, form) with transactions opened in services
  - because: upstream constitution mandates the layering so controllers never traverse lazy entity graphs and every write is transactional
  - rejected: anemic CRUD with business logic in controllers or DAOs
  - accepted_loss: more boilerplate per feature and no controller-level shortcuts
  - revisit_when: a framework migration such as Spring Boot is adopted upstream
- `D02` Expose and sync clinical data through HL7 FHIR R4 and IHE profiles
  - because: national health information exchanges in 30+ countries require standards-based interoperability, not proprietary APIs
  - rejected: custom JSON APIs as the external integration contract
  - accepted_loss: every externally exposed entity needs a fhir_uuid column and transform mapping
  - revisit_when: FHIR version or national profile requirements change
- `D03` Country and laboratory variation implemented via database-driven configuration
  - because: the product serves 30+ countries with different accession formats, validation patterns and languages; config avoids code forks
  - rejected: per-country code branches or separate forks
  - accepted_loss: the configuration matrix grows with each new country requirement
  - revisit_when: configuration combinations become unmanageable or contradictory
- `D04` Instrument integration through a separate Analyzer Bridge process instead of in-process drivers
  - because: analyzer protocols (ASTM, HL7, serial/TCP) are heterogeneous and unstable; isolation protects the LIS core
  - rejected: per-analyzer drivers embedded in the web application
  - accepted_loss: an extra deployment component and a network hop for every analyzer exchange
  - revisit_when: bridge latency or protocol coverage stalls instrument onboarding
- `D05` Single PostgreSQL database with Hibernate/JPA and Liquibase migrations inside one WAR
  - because: constraints.infra_allowed lists postgresql and tomcat war deployment; labs need one transactional store of record
  - rejected: per-module databases or non-relational stores for clinical data
  - accepted_loss: vertical scaling ceiling of a single database server
  - revisit_when: multi-site or federated deployment requirements emerge

## Data model
- **Patient**: id, patient_id, first_name, last_name, birth_date, gender, person_id
- **Sample**: id, fhir_uuid, accession_number, patient_id, requester_id, status, order_priority, collection_date, received_timestamp, entered_date, released_date, referring_id, bar_code
  - patient_id -> Patient (many-to-one)
- **SampleItem**: id, sample_id, test_id, status_id, sequence_number, completed_date
  - sample_id -> Sample (many-to-one)
  - test_id -> Test (many-to-one)
- **Test**: id, name, description, status, method_id, test_unit_id, is_active
  - method_id -> TestMethod (many-to-one)
  - test_unit_id -> UnitOfMeasure (many-to-one)
- **Analyte**: id, name, description, is_calculated, is_reflex, is_replicable
- **TestAnalyte**: id, test_id, analyte_id, sort_order
  - test_id -> Test (many-to-one)
  - analyte_id -> Analyte (many-to-one)
- **TestMethod**: id, name, is_active
- **UnitOfMeasure**: id, name
- **TypeOfTestResult**: id, name, is_system
- **Dictionary**: id, category, value, name, is_system
- **Analysis**: id, sample_item_id, test_id, status_id, completed_date, entered_date
  - sample_item_id -> SampleItem (many-to-one)
  - test_id -> Test (many-to-one)
- **Result**: id, analysis_id, test_result_id, result_type, entered_value, normalized_value, is_validated, is_abnormal, entered_date, complete_date
  - analysis_id -> Analysis (many-to-one)
  - test_result_id -> TypeOfTestResult (many-to-one)
- **ResultSignature**: id, result_id, signature_type, is_revised, reviewer_name
  - result_id -> Result (many-to-one)
- **Referral**: id, sample_item_id, referral_set_id, referral_reason_id, status
  - sample_item_id -> SampleItem (many-to-one)
- **ReferralResult**: id, referral_id, result_value, referred_report_date
  - referral_id -> Referral (many-to-one)
- **QCControlLot**: id, analyte_id, reagent_lot_id, expiration_date, mean, std_dev
  - analyte_id -> Analyte (many-to-one)
- **QCResult**: id, control_lot_id, test_id, value, run_date, verdict
  - control_lot_id -> QCControlLot (many-to-one)
  - test_id -> Test (many-to-one)
- **QCStatistics**: id, control_lot_id, calculation_date, mean, standard_deviation, num_values, calculation_method, validity_start, validity_end
  - control_lot_id -> QCControlLot (many-to-one)
- **WestgardRuleConfig**: id, rule_name, enabled
- **QCRuleViolation**: id, run_id, rule_id, details
  - run_id -> QCResult (many-to-one)
  - rule_id -> WestgardRuleConfig (many-to-one)
- **QcHold**: id, scope, reason, created_by
- **Analyzer**: id, name, active, status, bridge_connection_id, test_unit_ids, last_activated_date
- **AnalyzerMapping**: id, analyzer_id, test_id, external_code
  - analyzer_id -> Analyzer (many-to-one)
  - test_id -> Test (many-to-one)
- **AnalyzerActivationRecord**: id, analyzer_id, activated_at, activated_by
  - analyzer_id -> Analyzer (many-to-one)
- **AnalyzerResults**: id, analyzer_id, accession_number, result_payload, imported_at
  - analyzer_id -> Analyzer (many-to-one)
- **AnalyzerDeliveryBundle**: id, analyzer_id, status, delivered_at
  - analyzer_id -> Analyzer (many-to-one)
- **BatchWorkplan**: id, name, analyzer_id, status, created_by, created_date
  - analyzer_id -> Analyzer (many-to-one)
- **BatchWorkplanItem**: id, workplan_id, sample_item_id, analysis_id
  - workplan_id -> BatchWorkplan (many-to-one)
  - sample_item_id -> SampleItem (many-to-one)
  - analysis_id -> Analysis (many-to-one)
- **BatchQcStatus**: id, workplan_id, status
  - workplan_id -> BatchWorkplan (many-to-one)
- **BatchQcRelease**: id, workplan_id, released_by, released_at
  - workplan_id -> BatchWorkplan (many-to-one)
- **BatchWorkplanQcRelease**: id, workplan_id, qc_run_id
  - workplan_id -> BatchWorkplan (many-to-one)
  - qc_run_id -> QCResult (many-to-one)
- **SystemUser**: id, first_name, last_name, login_name, is_active, is_employee, external_id, initials
- **Role**: id, name, description, grouping_role, grouping_parent, active, editable
- **UserRole**: system_user_id, role_id
  - system_user_id -> SystemUser (many-to-one)
  - role_id -> Role (many-to-one)
- **SystemUserModule**: system_user_id, system_module_id, has_select, has_add, has_update, has_delete
  - system_user_id -> SystemUser (many-to-one)
- **RoleModule**: role_id, system_module_id, has_select, has_add, has_update, has_delete
  - role_id -> Role (many-to-one)

## Contracts
- Contract `fhir_sync` [http] results -> HAPI FHIR R4 server -> national health information exchanges (IHE/FHIR) (RES-R01, RES-R09, SMP-R05)
- Contract `analyzer_result_import` [http] Analyzer Bridge service -> analyzers -> results (ANZ-R05, ANZ-R06, RES-R01)
- Contract `worklist_delivery` [job] batches -> analyzers -> Analyzer Bridge service (BAT-R04, ANZ-R07, ANZ-R08)
  - idempotency: delivery bundles are keyed by workplan and re-deliverable without duplicating queued analyses
  - on_failure: failed deliveries are recorded on the bundle and surfaced for staff reconciliation per ANZ-R08
- Contract `qc_alerts` [event] quality-control -> users-access -> SMTP email gateway -> SMPP SMS gateway (QCL-R08, QCL-R10, BAT-R04)
  - idempotency: alert fan-out is per violation/run so repeated evaluations do not re-notify the same contacts
  - on_failure: notification failure is logged while the QC hold still blocks batch release
- Contract `order_entry_screens` [screen] samples -> tests -> results -> users-access (SMP-R05, TST-R09, RES-R01)

---
Gate status: OK
