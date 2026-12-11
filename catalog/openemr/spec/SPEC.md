# Spec (generated; do not edit)

**OpenEMR is an open-source web-based electronic health record for medical practices covering patient demographics, encounters, clinical forms, billing, scheduling and role-based access control.**  (size L)

**Users:** physician: Clinician documenting encounters, orders and notes in the patient chart; staff: Front-desk and billing staff registering patients, scheduling appointments and posting payments; billing: Billing specialist managing charges, invoices, claims and payment posting; admin: Practice administrator configuring users, groups, ACLs, fee schedules and facility settings; portal_patient: Patient portal account viewing own demographics, appointments and statements

**Scope:** patient demographics with chart number, insurance policies and provider assignment; encounters and visit forms (vitals, SOAP notes, clinical notes) attached to a patient and date; billing charges on encounters with fee schedules, invoice generation and payment posting sessions; calendar appointments with configurable status codes, recurring events and categories; users, groups and ACL-based access control over categories and modules; patient tracker board states derived from appointment and encounter events

**Out of scope:** full claim lifecycle (X12 837/835 generation and ERA posting internals); patient portal UI and portal-specific message workflows; modules (oe-module-*) internals and custom form builders; external integrations such as eRx, lab interfaces and payment gateways beyond the contract; reporting engine and document storage backends

## patients (PAT) - Patient demographics, chart identifiers, insurance policies, provider assignment and duplicate detection.
- **Patient**: id, uuid, pid, pubpid, fname, mname, lname, DOB, sex, status, providerID, ref_providerID
- **InsurancePolicy**: insurance_data_id, pid, type, payer_id, subscriber_id, copay
- **Provider**: id, fname, lname, npi, taxonomy
- **Employer**: id, name
- **PatientAddress**: street, city, state, postal_code, country_code
- States Patient: ACTIVE -> INACTIVE
- `PAT-R01` Every patient gets a numeric pid plus a human-readable pubpid chart id that defaults to the pid when not explicitly provided.
- `PAT-R02` Patient records carry uuid binary(16) unique keys for interoperability alongside internal ids.
- `PAT-R03` Demographics include title, names, DOB, sex at birth, address, phones, email and occupation stored in patient_data columns.
- `PAT-R04` Each patient links a primary care provider via providerID and optionally a referral provider via ref_providerID.
- `PAT-R05` Insurance policies attach to a patient as primary or secondary via insurance_data with payer, subscriber and copay fields.
- `PAT-R06` Patient status uses a configurable list of statuses; deceased patients are detected from status or date of death fields.
- `PAT-R07` Duplicate detection scores name, DOB and contact similarity so staff can review possible duplicates before merge.
- `PAT-R08` Patient merge consolidates duplicate records into a single chart while preserving audit trails.
- `PAT-R09` Employer data links a patient to an employer record used for billing and employer forms.
- `PAT-R10` Sensitive identifiers such as SSN, drivers license and federal tax id are stored on the patient record and drive access-category restrictions.
- `PAT-R11` Patient-level custom fields genericname1..genericval2 and dynamic layout fields extend demographics without schema changes.

**Stories:**
- `PAT-UC01` [P1] Staff registers a new patient with demographics and insurance (PAT-R01, PAT-R02, PAT-R03, PAT-R05)
  - Given new patient demographics, when saved, then a pid, pubpid defaulting to pid, and uuid are assigned
  - Given a primary insurance policy, when attached, then insurance_data links the payer and subscriber to the patient
- `PAT-UC02` [P1] Staff searches for a patient by name, DOB or chart id (PAT-R01, PAT-R07)
  - Given multiple patients, when searched by name fragment, then matching non-deleted records return ordered by name
  - Given a possible duplicate, when the dup score is computed, then similar name and DOB raise the score for review
- `PAT-UC03` [P2] Admin merges two duplicate patient charts (PAT-R07, PAT-R08)
  - Given two records flagged as duplicates, when merged, then one chart retains the combined data and references
- `PAT-UC04` [P2] Staff marks a patient inactive or deceased (PAT-R06)
  - Given an active patient, when status is set to a deceased option, then is_patient_deceased reflects it for reminders

## encounters (ENC) - Encounters and visit documentation attached to patients, with providers, encounter class, billing linkage and clinical forms.
- **Encounter**: id, uuid, encounter, pid, date, reason, facility, facility_id, provider_id, supervisor_id, referring_provider_id, ordering_provider_id, class_code, pos_code, date_end, invoice_refno, parent_encounter_id
- **EncounterNote**: form_id, pid, encounter, date, note
- **VitalSigns**: form_vitals_id, pid, encounter, weight, height, bp
- **SoapNote**: form_soap_id, pid, encounter, subjective, objective, assessment, plan
- States Encounter: OPEN -> CLOSED | VOIDED
- `ENC-R01` An encounter belongs to a patient and is keyed by a numeric encounter id plus form_encounter row id, with date, reason and optional facility.
- `ENC-R02` Encounter class_code defaults to AMB (ambulatory) and pos_code captures the place-of-service for billing.
- `ENC-R03` Each encounter records provider_id as the rendering provider plus optional supervisor, referring and ordering provider ids.
- `ENC-R04` Encounters can nest through parent_encounter_id for multi-visit or transferred care contexts.
- `ENC-R05` Clinical documentation attaches to an encounter via form tables such as form_vitals, form_soap and form_clinical_notes keyed by pid and encounter.
- `ENC-R06` Encounter date_end marks the visit end; last_level_billed and last_level_closed track which insurance level was billed and closed.
- `ENC-R07` Encounter categories link to openemr_postcalendar_categories so calendar events and encounters share categorization.
- `ENC-R08` Billing linkage fields invoice_refno, referral_source, voucher_number and billing_facility connect the encounter to claims and payments.
- `ENC-R09` Encounter sensitivity flags restrict access for sensitive visit types.
- `ENC-R10` Void dialogs remove or mask encounter content while preserving the audit trail.

**Stories:**
- `ENC-UC01` [P1] Physician opens a visit encounter for a patient and documents the reason (ENC-R01, ENC-R02, ENC-R03)
  - Given a patient and appointment, when the encounter is created, then form_encounter stores pid, encounter id, date, provider and class AMB by default
  - Given the encounter, when SOAP and vitals forms are saved, then they attach via pid and encounter keys
- `ENC-UC02` [P1] Physician closes the encounter and links billing levels (ENC-R06, ENC-R08)
  - Given an open encounter, when date_end is set, then the visit is marked closed for reporting
  - Given charges posted, when billing processes insurance levels, then last_level_billed/closed reflect progress
- `ENC-UC03` [P2] Staff voids an erroneously created encounter (ENC-R10)
  - Given an encounter with forms, when voided through the void dialog, then content is removed or masked with audit preserved

## billing (BIL) - Charges on encounters, fee schedules per payer, invoice generation, payment posting sessions and adjustments.
- **Charge**: id, pid, encounter, code_type, code, modifier, units, fee, billed, bill_process, payer_id, provider_id
- **PaymentSession**: session_id, payer_id, user_id, patient_id, pay_total, global_amount, payment_type, payment_method, check_date, deposit_date, closed, reference
- **ActivityLine**: pid, encounter, sequence_no, code, payer_type, pay_amount, adj_amount, account_code, memo, deleted
- **FeeSchedule**: insurance_company_id, plan, code, modifier, type, fee, effective_date
- **Payment**: id, pid, dtime, encounter, method, amount1, amount2, posted1, posted2
- States Charge: UNBILLED -> BILLED -> CLOSED
- States PaymentSession: OPEN -> CLOSED
- `BIL-R01` Charges live in the billing table keyed by pid and encounter with code_type (CPT4, HCPCS, ICD10 etc), code, modifier, units and decimal fee.
- `BIL-R02` A charge is marked billed when invoiced and bill_process tracks claim generation state per payer.
- `BIL-R03` Fee schedule entries resolve a fee by insurance company, plan, code, modifier, type and effective_date so the latest applicable date wins.
- `BIL-R04` Payment posting creates an ar_session per payer batch with pay_total, global_amount, payment_type, payment_method, check and deposit dates.
- `BIL-R05` ar_activity lines distribute the session across patient and insurance payers using payer_type 0 for patient, 1 for insurance1, 2 for insurance2.
- `BIL-R06` Each activity line carries either pay_amount or adj_amount, never both, plus account_code for revenue accounting.
- `BIL-R07` Voiding an activity line sets its deleted timestamp instead of removing the row, preserving the audit trail.
- `BIL-R08` Patient balance is derived from charges minus posted payments and adjustments per encounter and payer level.
- `BIL-R09` Front payments record amount1 (patient portion) and amount2 (insurance portion) with posted1/posted2 tracking applied amounts.
- `BIL-R10` Encounter billing levels last_level_billed and last_level_closed track how far each insurance level progressed.
- `BIL-R11` Invoice lists group charges per encounter and patient to produce statements and receipts.
- `BIL-R12` Billing facility and billing location on charges route revenue to the correct facility for multi-site practices.

**Stories:**
- `BIL-UC01` [P1] Physician adds CPT charges to an encounter via fee sheet (BIL-R01, BIL-R02, BIL-R03)
  - Given an encounter and selected fee-sheet codes, when saved, then billing rows store code, units and fee resolved from fee_schedule
  - Given the charges, when invoice is generated, then billed flags mark them as invoiced
- `BIL-UC02` [P1] Billing posts a patient payment across encounters (BIL-R04, BIL-R05, BIL-R09)
  - Given an open ar_session for the patient payer, when a payment is posted, then ar_activity lines distribute pay_amount per encounter
  - Given front payment amounts, when posted, then amount1/amount2 split patient and insurance portions
- `BIL-UC03` [P1] Billing voids an incorrect payment line (BIL-R07, BIL-R08)
  - Given a posted activity line, when voided, then deleted is set and patient balance recomputes
- `BIL-UC04` [P2] Billing closes an ar_session after reconciliation (BIL-R04, BIL-R10)
  - Given an open session with all lines posted, when closed, then closed flag prevents further posting

## calendar (CAL) - Appointments and calendar events with configurable status codes, recurring rules, categories, providers and visit lists.
- **Appointment**: pc_eid, uuid, pc_pid, pc_aid, pc_catid, pc_title, pc_time, pc_eventDate, pc_endDate, pc_startTime, pc_endTime, pc_duration, pc_apptstatus, pc_recurrtype, pc_recurrspec, pc_recurrfreq, pc_fee, pc_facility
- **AppointmentCategory**: pc_catid, name, color, provider
- **PatientTracker**: apptdate, appttime, eid, pid, status, tracker_status
- States Appointment: SCHEDULED -> ARRIVED -> IN_EXAM -> CHECKED_OUT | CANCELED | NO_SHOW
- `CAL-R01` Appointments are rows in openemr_postcalendar_events with pc_pid linking to a patient (or pc_gid for groups) plus category, title, date, times and duration.
- `CAL-R02` Appointment status is a single configurable code stored in pc_apptstatus resolved through the apptstat list_options entries.
- `CAL-R03` Default status codes cover the visit flow: arrived, in exam room, checked out, canceled, no show, coding done and confirmation states.
- `CAL-R04` Recurring appointments carry pc_recurrtype, pc_recurrspec and pc_recurrfreq generating repeated events from one template.
- `CAL-R05` Appointment categories (openemr_postcalendar_categories) carry color, provider scope and fee defaults used by the calendar UI.
- `CAL-R06` Events support allday flag, end date, location, contact fields, fee and facility for resource and room scheduling.
- `CAL-R07` Visit-list appointments mark pc_visit_list so multiple untimed patients share a provider, date and time window with sequence ordering.
- `CAL-R08` Appointment-to-encounter flow updates status automatically when the gbl_auto_update_appt_status setting is enabled.
- `CAL-R09` Patient tracker rows mirror appointment and encounter events so the front desk board reflects real-time status.
- `CAL-R10` Appointment status transitions follow seq ordering in the status list; certain backward transitions are rejected as illogical.
- `CAL-R11` Calendar events expose uuid binary(16) keys and external calendar sync via calendar_external table.
- `CAL-R12` Appointment filtering supports provider, category, status, date range and patient search for schedule views.

**Stories:**
- `CAL-UC01` [P1] Staff books a patient appointment on the calendar (CAL-R01, CAL-R02, CAL-R05)
  - Given a patient and provider category, when an appointment is created, then pc_pid, pc_eventDate, pc_startTime and default '-' status persist
  - Given a recurring rule, when saved, then recurrtype/spec/freq generate repeated instances
- `CAL-UC02` [P1] Front desk updates appointment status as the patient moves through the visit (CAL-R03, CAL-R08, CAL-R09, CAL-R10)
  - Given a scheduled appointment, when marked arrived then in exam, then checked out, then tracker and calendar reflect each transition
  - Given a '$' coding-done status, when arrival is attempted, then the illogical transition is rejected
- `CAL-UC03` [P2] Staff cancels or marks a no-show appointment (CAL-R03, CAL-R02)
  - Given an upcoming appointment, when canceled with code x or %, then status reflects cancellation reason
- `CAL-UC04` [P2] Provider uses a visit list for walk-in patients (CAL-R07, CAL-R09)
  - Given a visit-list block, when patients are added, then pc_visit_seq orders them on the tracker

## access (ACL) - Staff users, groups and Generic ACL rules controlling access to categories, modules and sensitive patient data.
- **User**: id, uuid, username, fname, lname, authorized, active, facility_id, main_menu_role, patient_menu_role, npi, taxonomy, calendar
- **Group**: id, name, user
- **AclSection**: value, order_value, name
- **AclObject**: value, name, section_value
- **Acl**: user_id, group_id, access_aro_value, access_aco_section_value, access_aco_value, access_mask
- **AccessCategory**: id, name, value, aco_spec
- **ModuleAclSetting**: user_id, module, setting
- States User: ACTIVE -> DISABLED
- `ACL-R01` Users authenticate with username and password; authorized flag and active flag control whether login is permitted.
- `ACL-R02` Users belong to groups through gacl_aro_groups_map and groups map to ACL rules in gacl_acl.
- `ACL-R03` ACL entries grant an access mask on an object within a section for a user or group, following Generic ACL semantics.
- `ACL-R04` Access categories such as patients|docs restrict visibility of categories; sensitive categories like ssn or disclosures need explicit ACL grants.
- `ACL-R05` Category aco_spec declares which ACL section protects the category so document and encounter access checks resolve per category.
- `ACL-R06` Module-level access is controlled by module_acl_user_settings plus ACL rules for module sections.
- `ACL-R07` Menu roles main_menu_role and patient_menu_role pick the navigation layout per user without changing ACL grants.
- `ACL-R08` Provider-type users carry NPI, taxonomy and supervisor_id so orders and encounters can reference supervising providers.
- `ACL-R09` Facility scoping via facility_id and users_facility restricts which facility data a user can access in multi-site setups.
- `ACL-R10` Passwords are stored hashed in users_secure; session checks enforce timeout-based logout.

**Stories:**
- `ACL-UC01` [P1] Admin creates a billing group with invoice and payment access (ACL-R02, ACL-R03, ACL-R06)
  - Given a new group, when ACL rules grant billing sections, then member users inherit access to invoices and payments
- `ACL-UC02` [P1] Physician accesses only authorized patient categories (ACL-R04, ACL-R05)
  - Given a user without ssn category grant, when opening a patient chart, then restricted categories are hidden
  - Given a granted category, when the same check runs, then content renders
- `ACL-UC03` [P2] Admin disables a departing staff account (ACL-R01, ACL-R10)
  - Given an active user, when authorized or active is cleared, then login is denied and sessions expire

## Non-functional
- `NF01` Monetary amounts are decimal(12,2) columns and fee schedule entries are date-effective per payer plan, code, modifier and type.
- `NF02` Configuration lists such as appointment statuses, encounter classes and order statuses live in list_options and are data-driven rather than hard-coded.
- `NF03` Most patient-facing tables carry uuid binary(16) unique keys alongside internal numeric ids for interoperability.
- `NF04` Legacy procedural code coexists with modern PSR-4 src code; business rules are enforced at both layers.
- `NF05` ACL authorization uses Generic ACL (gacl) sections and access categories; category visibility can be restricted per user.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openemr/openemr on branch master at commit 196db0e3e1b98f334538de94f4b14241a2b66b04.
- `A02` Coverage is partial and focuses on patient_data, form_encounter, billing/ar tables, calendar events and ACL; X12/EDI and portal flows are out of scope.
- `A03` Invoice state is derived from billing rows and ar_activity posting rather than a single invoice status column.

## Constraints
- **team**: OpenEMR open-source community (OEMR) contributors
- **deadline**: na: ongoing open-source project released on maintainer schedule
- **budget_monthly**: na: community-maintained open source without commercial hosting budget
- **infra_allowed**: ['mariadb/mysql', 'apache web server', 'docker', 'ldap directory', 'smtp email', 'rest and fhir r4 endpoints']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service mesh']

## Technical plan
- **backend**: PHP >= 8.4 application managed by Composer, served by Apache/mod_php or php-fpm
- **database**: MariaDB/MySQL via PDO/mysqli; Doctrine DBAL and migrations for schema
- **api**: REST endpoints under apis/ plus FHIR R4 routes and dispatch
- **frontend**: PHP server-rendered templates with jQuery/Bootstrap; optional portal UIs
- **auth**: OpenEMR ARO/ACO ACL engine plus optional LDAP/OIDC modules
- **billing**: OmniPay payment abstraction with gateway drivers (Authorize.Net, Stripe, others)
- **integrations**: HL7 v2 library (aranyasen/hl7), SOAP ext-soap, ext-ldap for directories
- `D01` Single PHP codebase serving UI, REST API and FHIR endpoints
  - because: upstream is a mature PHP application deployed as one Apache site; constraints.infra_allowed lists apache web server and mariadb/mysql
  - rejected: splitting UI, API and billing into separately deployed services
  - accepted_loss: tight coupling between presentation and API code paths
  - revisit_when: a staged framework migration or service split is adopted upstream
- `D02` Authorization via ARO/ACO access control lists evaluated per section and object
  - because: practice workflows need per-section and per-object grants beyond simple role flags
  - rejected: role-only boolean permission flags
  - accepted_loss: ACL evaluation cost on every request and a complex admin matrix UI
  - revisit_when: fine-grained ACL evaluation becomes a measurable performance bottleneck
- `D03` HL7 v2 and FHIR R4 interfaces for labs, registries and health information exchanges
  - because: US healthcare interoperability requires HL7/FHIR exchange with external systems rather than proprietary APIs
  - rejected: proprietary-only integration contracts
  - accepted_loss: dual-format maintenance for every exchanged message type
  - revisit_when: a national API mandate displaces HL7/FHIR usage
- `D04` Payment gateways abstracted behind the OmniPay driver layer
  - because: practices use different processors and cardholder data must not transit the application
  - rejected: hard-coded per-gateway payment integrations
  - accepted_loss: only gateways with an OmniPay driver are supported
  - revisit_when: a required gateway lacks an OmniPay driver
- `D05` Enumerations such as statuses, classes and lists stored in list_options-style tables
  - because: each practice customizes workflows without code changes, matching NF02 data-driven configuration
  - rejected: hard-coded enum lists in application code
  - accepted_loss: weaker referential integrity for configurable list values
  - revisit_when: custom lists require strict referential validation

## Data model
- **Patient**: id, uuid, pid, pubpid, fname, mname, lname, DOB, sex, status, providerID, ref_providerID
  - providerID -> Provider (many-to-one)
  - ref_providerID -> Provider (many-to-one)
- **PatientAddress**: street, city, state, postal_code, country_code
- **InsurancePolicy**: insurance_data_id, pid, type, payer_id, subscriber_id, copay
  - pid -> Patient (many-to-one)
- **Provider**: id, fname, lname, npi, taxonomy
- **Employer**: id, name
- **Encounter**: id, uuid, encounter, pid, date, reason, facility, facility_id, provider_id, supervisor_id, referring_provider_id, ordering_provider_id, class_code, pos_code, date_end, invoice_refno, parent_encounter_id
  - pid -> Patient (many-to-one)
  - provider_id -> Provider (many-to-one)
  - parent_encounter_id -> Encounter (many-to-one)
- **EncounterNote**: form_id, pid, encounter, date, note
  - pid -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
- **VitalSigns**: form_vitals_id, pid, encounter, weight, height, bp
  - pid -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
- **SoapNote**: form_soap_id, pid, encounter, subjective, objective, assessment, plan
  - pid -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
- **Charge**: id, pid, encounter, code_type, code, modifier, units, fee, billed, bill_process, payer_id, provider_id
  - pid -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
  - provider_id -> Provider (many-to-one)
- **Payment**: id, pid, dtime, encounter, method, amount1, amount2, posted1, posted2
  - pid -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
- **PaymentSession**: session_id, payer_id, user_id, patient_id, pay_total, global_amount, payment_type, payment_method, check_date, deposit_date, closed, reference
  - patient_id -> Patient (many-to-one)
  - user_id -> User (many-to-one)
- **ActivityLine**: pid, encounter, sequence_no, code, payer_type, pay_amount, adj_amount, account_code, memo, deleted
  - pid -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
- **FeeSchedule**: insurance_company_id, plan, code, modifier, type, fee, effective_date
- **Appointment**: pc_eid, uuid, pc_pid, pc_aid, pc_catid, pc_title, pc_time, pc_eventDate, pc_endDate, pc_startTime, pc_endTime, pc_duration, pc_apptstatus, pc_recurrtype, pc_recurrspec, pc_recurrfreq, pc_fee, pc_facility
  - pc_pid -> Patient (many-to-one)
  - pc_catid -> AppointmentCategory (many-to-one)
- **AppointmentCategory**: pc_catid, name, color, provider
- **PatientTracker**: apptdate, appttime, eid, pid, status, tracker_status
  - pid -> Patient (many-to-one)
  - eid -> Appointment (many-to-one)
- **User**: id, uuid, username, fname, lname, authorized, active, facility_id, main_menu_role, patient_menu_role, npi, taxonomy, calendar
- **Group**: id, name, user
  - user -> User (many-to-one)
- **AclSection**: value, order_value, name
- **AclObject**: value, name, section_value
  - section_value -> AclSection (many-to-one)
- **Acl**: user_id, group_id, access_aro_value, access_aco_section_value, access_aco_value, access_mask
  - user_id -> User (many-to-one)
  - group_id -> Group (many-to-one)
  - access_aco_section_value -> AclSection (many-to-one)
  - access_aco_value -> AclObject (many-to-one)
- **AccessCategory**: id, name, value, aco_spec
- **ModuleAclSetting**: user_id, module, setting
  - user_id -> User (many-to-one)

## Contracts
- Contract `patient_chart_api` [http] patients -> encounters -> billing -> calendar (PAT-R01, PAT-R03, ENC-R01)
- Contract `fhir_hl7_interop` [http] encounters -> FHIR R4 endpoints -> HL7 v2 interfaces -> external registries and labs (ENC-R03, ENC-R08)
- Contract `payment_processing` [http] billing -> payment gateways (Authorize.Net, Stripe, PayPal via OmniPay) (BIL-R02, BIL-R04, BIL-R09)
- Contract `calendar_external_sync` [http] calendar -> external calendar providers (CAL-R01, CAL-R11)
- Contract `acl_session` [http] access -> patients -> encounters -> billing -> calendar (ACL-R01, ACL-R04, ACL-R08)

---
Gate status: OK
