# Spec (generated; do not edit)

**Open-source EMR platform API for registering patients, recording visits, observations and orders, and managing care programs.**  (size L)

**Users:** clinician: Physician or nurse recording encounters, observations and clinical orders; registrar: Staff registering patients, identifiers, addresses and demographics; admin: Administrator managing locations, visit types, programs, users, roles and privileges; service: Internal service invocations running with elevated privileges for automated flows

**Scope:** patient and person registration with typed identifiers, names, addresses and custom attributes; visits as containers of encounters with providers, encounter types, locations and healthcare facilities; observations capturing coded, numeric, text and complex values for persons with grouping and revision history; clinical orders (test, drug, referral, service) with lifecycle actions, urgency and fulfiller status; programs and workflows with state machines driving patient enrollment and state transitions; locations hierarchy, visit/encounter types and care settings metadata; role-based privilege authorization over users and service contexts

**Out of scope:** REST API transport, FHIR serialization and module-provided web UIs; appointment scheduling module, forms module screens and encounter form rendering; billing, claims, payments and insurance integration; optional modules such as immunizations, tasks, flags and cohort management internals

## patients (PTY) - Patient and person registration with typed identifiers, names, addresses, attributes, deduplication and void/purge lifecycle.
- **Person**: personId, uuid, gender, birthdate, deathDate, causeOfDeath
- **Patient**: patientId, uuid, voided, voidReason, patientIdentifier
- **PatientIdentifier**: patientIdentifierId, identifier, identifierType, location, preferred, voided
- **PersonName**: personNameId, givenName, familyName, prefix, suffix, preferred
- **Address**: personAddressId, address1, address2, city, state, country, preferred
- **PersonAttribute**: personAttributeId, attributeType, value, voided
- States Patient: REGISTERED -> VOIDED
- `PTY-R01` Saving a patient requires at least one identifier of a type flagged as required; a patient without required identifiers fails validation.
- `PTY-R02` Patient identifiers are unique per identifier type and value; duplicates raise IdentifierNotUniqueException.
- `PTY-R03` Each patient identifier references a PatientIdentifierType that may define format, validator regex, locality behavior and whether it is required.
- `PTY-R04` Person names, addresses and identifiers each carry a preferred flag; on save the service marks one preferred if none is set and never selects a voided record.
- `PTY-R05` Person attributes are typed by PersonAttributeType controlling cardinality, exclusivity, datatype and whether the attribute is required.
- `PTY-R06` Voiding a person or patient requires a non-empty void reason and sets voided fields; voided records are excluded from default searches.
- `PTY-R07` Purge physically deletes a person only when cascade is not requested or no dependent records exist; otherwise APIException is raised.
- `PTY-R08` Patient search matches on name fragments and identifier values, optionally restricted to identifier types and exact identifier match; voided patients are excluded by default.
- `PTY-R09` Gender is stored as a coded value on Person and birthdate as a date; persons can be patients, providers or users sharing the same base record.
- `PTY-R10` Patient identifiers may optionally be tied to the Location that issued them for locality-aware identifier management.
- `PTY-R11` The system assigns a public UUID to every persisted object in addition to internal numeric identifiers.

**Stories:**
- `PTY-UC01` [P1] Registrar registers a new patient with name, birthdate and a national identifier (PTY-R01, PTY-R02, PTY-R04, PTY-R11)
  - Given a new patient with one required-type identifier, when saved, then the patient, preferred name and identifier persist with a generated UUID
  - Given a duplicate identifier of the same type, when saved, then validation fails with IdentifierNotUniqueException
- `PTY-UC02` [P1] Registrar updates demographics and marks a second phone address as preferred (PTY-R04, PTY-R05)
  - Given an existing patient with addresses, when a new preferred address is saved, then the previous preferred flag is cleared and the new one marked
  - Given an attribute type allowing only one value, when a second value is added, then the earlier attribute is voided
- `PTY-UC03` [P2] Admin merges or voids a duplicate patient record (PTY-R06, PTY-R07, PTY-R08)
  - Given a duplicate patient, when voided with a reason, then it disappears from default patient searches but remains retrievable with includeVoided
  - Given a person with dependent encounters, when purge is requested without cascade, then the operation fails
- `PTY-UC04` [P2] Clinician finds a patient by partial name or identifier during a visit (PTY-R08, PTY-R03)
  - Given several patients, when searching by identifier fragment with exact match off, then all partially matching non-voided patients return ordered by name

## visits (VST) - Visits as date-ranged containers of encounters, with encounter types, providers, locations, healthcare facilities and visit attributes.
- **Visit**: visitId, uuid, patient, visitType, startDatetime, stopDatetime, voided, voidReason
- **VisitType**: visitTypeId, name, description, retired
- **Encounter**: encounterId, uuid, visit, patient, encounterType, encounterDatetime, location, formData
- **EncounterProvider**: encounterProviderId, encounter, provider, encounterRole
- **HealthcareFacility**: locationId, name, facilityType
- **Location**: locationId, uuid, name, parentLocation, retired
- **VisitAttribute**: visitAttributeId, attributeType, value, voided
- States Visit: OPEN -> CLOSED | VOIDED
- States Encounter: ACTIVE -> VOIDED
- `VST-R01` A visit groups encounters for a patient between startDatetime and stopDatetime; a null stopDatetime means the visit is still open.
- `VST-R02` Visit types require a non-empty name and support retire and unretire instead of deletion so historical visits stay valid.
- `VST-R03` Each encounter belongs to a visit and optionally a patient, has an encounter type, encounterDatetime and location.
- `VST-R04` Encounter providers attach through EncounterProvider rows carrying an EncounterRole; roles describe how the provider participated.
- `VST-R05` Locations form a parent-child hierarchy; healthcare facilities are locations with a facility type such as hospital, clinic or pharmacy.
- `VST-R06` Voiding a visit also voids every encounter inside it with the same reason; unvoiding restores both.
- `VST-R07` Deleting a visit fails while it has encounters; purge with cascade removes the encounters first.
- `VST-R08` Visit attributes are typed by VisitAttributeType; when maxOccurs is 1 a newly added attribute of the same type voids the previous one.
- `VST-R09` Stopping a visit sets stopDatetime to the provided value or to the current date when null is passed.
- `VST-R10` Visit queries filter by visit type, patient, location, indications and start/stop date windows; open visits match regardless of a minimum start date.
- `VST-R11` Encounter types are metadata objects that can be retired so existing encounters keep their historical type reference.

**Stories:**
- `VST-UC01` [P1] Clinician opens a visit and records an encounter for the patient (VST-R01, VST-R03, VST-R04, VST-R05)
  - Given a registered patient and an outpatient visit type, when a visit is created, then it persists with startDatetime and open stopDatetime
  - Given the visit, when an encounter is saved with type, datetime and location, then the encounter links to the visit and patient
- `VST-UC02` [P1] Clinician adds a supervising provider and closes the visit at end of day (VST-R04, VST-R09)
  - Given an encounter, when providers with different encounter roles are added, then each EncounterProvider row keeps its role
  - Given an open visit, when stop is requested without a date, then stopDatetime is set to now
- `VST-UC03` [P1] Admin voids a mistakenly created visit (VST-R06, VST-R07)
  - Given a visit containing three encounters, when voided with reason, then the visit and all three encounters are voided
  - Given the voided visit, when unvoided, then the visit and encounters return to active
- `VST-UC04` [P2] Admin retires a visit type no longer used (VST-R02, VST-R11)
  - Given a visit type with historical visits, when retired, then new encounters cannot use it while existing visits keep the reference

## observations (OBS) - Observations recording coded, numeric, text, date and complex values for persons, with grouping, value datatypes, revisions and void history.
- **Obs**: obsId, uuid, person, concept, obsGroup, obsDatetime, valueNumeric, valueText, valueCoded, valueComplex, valueDate, voided, voidReason, order
- **Concept**: conceptId, uuid, conceptClass, datatype, retired
- **ConceptAnswer**: conceptAnswerId, concept, answerConcept, sortWeight
- **ObsReferenceRange**: obsReferenceRangeId, concept, minValueNumeric, maxValueNumeric, unit
- States Obs: ACTIVE -> VOIDED -> ACTIVE
- `OBS-R01` An observation links a person (patient, provider or user) to an answer concept with obsDatetime and optional encounter, order, location and careSetting references.
- `OBS-R02` The value stored depends on the concept datatype: numeric values as BigDecimal, coded values as a concept, text, date, boolean or complex serialized values.
- `OBS-R03` Grouped observations such as blood pressure are stored as child obs sharing the same obsGroupId under a parent obs with no direct value.
- `OBS-R04` Updating an observation voids the previous record and creates a revision linked to it; the revision keeps originalOrder linkage for order-backed obs.
- `OBS-R05` Voiding an observation requires a reason; unvoiding restores it and cascades to grouped child observations.
- `OBS-R06` Saving an unchanged observation does not create a void; a void is only recorded when the content actually changed.
- `OBS-R07` Complex observations store their payload as a serialized file created lazily and are never overwritten when the obs is updated.
- `OBS-R08` Observation queries filter by person type (patient only, user only, person only), location, date range with lte/gte semantics, question and answer concepts.
- `OBS-R09` Void obs are excluded from search results unless includeVoidedObs is set; results default-sort by obsDatetime and can be limited by mostReturnN.
- `OBS-R10` Observation orders satisfy order-backed obs through the order reference so results post back against the originating order.
- `OBS-R11` Concept answers define allowed coded answers per question concept with sort weight; retired concepts stay usable for historical obs.
- `OBS-R12` Numeric reference ranges per concept provide min/max bounds and units used to interpret vitals and lab results.

**Stories:**
- `OBS-UC01` [P1] Clinician records a blood pressure observation during an encounter (OBS-R01, OBS-R03, OBS-R08)
  - Given a patient encounter, when systolic and diastolic child obs are saved under a shared obsGroupId, then the group represents one blood pressure reading
  - Given the reading, when searched by encounter and date range, then the obs return sorted by obsDatetime
- `OBS-UC02` [P1] Clinician corrects a wrongly entered weight (OBS-R04, OBS-R06, OBS-R05)
  - Given an existing weight obs, when updated with a new value, then the old obs is voided with the change message and a revision is created
  - Given the same obs saved again unchanged, when persisted, then no additional void or revision is produced
- `OBS-UC03` [P2] Lab result posts against a test order (OBS-R02, OBS-R10, OBS-R11)
  - Given an active test order, when a coded result obs is saved referencing the order, then the result is linked for fulfiller status updates
  - Given a concept with defined answers, when a result uses an allowed answer concept, then it validates against the question-answers mapping
- `OBS-UC04` [P2] Admin purges an erroneous complex observation file (OBS-R07)
  - Given a complex obs with a stored file, when the obs is updated, then the original file is not overwritten

## orders (ORD) - Clinical orders (test, drug, referral, service) with lifecycle actions NEW/REVISE/DISCONTINUE/RENEW, urgency, fulfiller status and order sets.
- **Order**: orderId, uuid, orderNumber, patient, orderType, concept, encounter, orderer, action, urgency, dateActivated, autoExpireDate, dateStopped, scheduledDate, fulfillerStatus, previousOrder, voided
- **OrderType**: orderTypeId, name, javaClass
- **OrderGroup**: orderGroupId, encounter, patient, orderGroupAttributes
- **OrderSet**: orderSetId, name, encounterType, retired
- **OrderSetMember**: orderSetMemberId, orderSet, concept, orderType
- **CareSetting**: careSettingId, name, description
- States Order: NEW -> ACTIVE -> STOPPED | COMPLETED | VOIDED
- `ORD-R01` Every order links a patient, an order type, an order concept, an encounter and the ordering provider; drug orders additionally carry dosing instructions.
- `ORD-R02` Order action is one of NEW, REVISE, DISCONTINUE or RENEW and governs how the order relates to a previousOrder.
- `ORD-R03` Saving a DISCONTINUE order stops the previous order and records the discontinue date; it passes validation without a previous order.
- `ORD-R04` A REVISE order replaces an existing order and carries its own details; only one unvoided revision chain is allowed per original order.
- `ORD-R05` A RENEW order references a previous order of the same type to continue therapy after completion.
- `ORD-R06` An order is active on a check date only when it is not voided, action is not DISCONTINUE, it was activated on or before the date, not discontinued and not expired by autoExpireDate.
- `ORD-R07` Voiding an order requires a reason; unvoiding reverses it and stops the previous order when the unvoided record was a discontinue order.
- `ORD-R08` Unvoiding a discontinue order fails when the previous order is no longer active.
- `ORD-R09` Urgency is ROUTINE, STAT or ON_SCHEDULED_DATE; scheduled orders carry a scheduledDate distinct from dateActivated.
- `ORD-R10` FulfillerStatus moves RECEIVED -> IN_PROGRESS -> COMPLETED with EXCEPTION, ON_HOLD and DECLINED as terminal or hold states for fillable orders.
- `ORD-R11` Order numbers are generated by OrderNumberGenerator and displayed with a DC prefix for discontinue orders.
- `ORD-R12` Order sets bundle reusable members per encounter type so clinicians apply standard order bundles to an encounter.
- `ORD-R13` Order attributes are typed like other customizable data and order groups collect related orders under one encounter-level group.
- `ORD-R14` Care settings mark orders as outpatient, inpatient or other contexts and can carry expiry rules.

**Stories:**
- `ORD-UC01` [P1] Clinician places a stat laboratory test order during an encounter (ORD-R01, ORD-R02, ORD-R09, ORD-R11)
  - Given an encounter and a test concept, when a NEW TestOrder is saved with STAT urgency, then it persists with generated order number and activated date
  - Given the order, when fulfiller updates status, then fulfillerStatus moves through RECEIVED to COMPLETED
- `ORD-UC02` [P1] Clinician discontinues a medication order (ORD-R03, ORD-R06, ORD-R07)
  - Given an active drug order, when a DISCONTINUE order references it, then the previous order gets dateStopped and the discontinue order is linked
  - Given the discontinued order, when isActive is evaluated, then it returns false
- `ORD-UC03` [P1] Clinician revises a test order before results return (ORD-R04, ORD-R05)
  - Given an active order, when a REVISE order is saved against it, then the revision links to the previous order and voided revisions are excluded
- `ORD-UC04` [P2] Admin defines an order set for a follow-up encounter type (ORD-R12, ORD-R13)
  - Given an encounter type, when an order set with members is saved, then members reference concepts and order types for bulk ordering

## programs (PRG) - Care programs and workflows with state machines, patient enrollment, state transitions driven by observation triggers, and retire/unretire lifecycle.
- **Program**: programId, uuid, name, description, retired
- **ProgramWorkflow**: programWorkflowId, program, name, retired
- **ProgramWorkflowState**: programWorkflowStateId, programWorkflow, concept, initial, terminal, retired
- **PatientProgram**: patientProgramId, uuid, patient, program, dateEnrolled, dateCompleted, voided, voidReason
- **PatientState**: patientStateId, patientProgram, programWorkflowState, startDate, endDate, voided
- **ConceptStateConversion**: conceptStateConversionId, programWorkflow, triggerConcept, sourceState, targetState
- States PatientProgram: ENROLLED -> ACTIVE -> COMPLETED | VOIDED
- `PRG-R01` A program groups one or more workflows; each workflow contains states flagged initial and terminal and linked to a state concept.
- `PRG-R02` Enrolling a patient in a program creates a PatientProgram with dateEnrolled and places the patient in the workflow initial state.
- `PRG-R03` Current patient position is recorded in PatientState rows carrying startDate and endDate per workflow state.
- `PRG-R04` State transitions are driven by ConceptStateConversion rules mapping a trigger concept and source state to a target state within the same workflow.
- `PRG-R05` Completing a patient program sets dateCompleted; voiding requires a reason and voids the enrollment.
- `PRG-R06` Retiring a program cascades retirement to its workflows and states; unretiring reverses the cascade.
- `PRG-R07` Patient program queries filter by patient, program, enrollment and completion date windows and can include voided or not-yet-completed enrollments.
- `PRG-R08` Patient program attributes are typed and can store program-specific metadata on the enrollment.
- `PRG-R09` Program names must be unique; lookups by name fail when more than one program matches.
- `PRG-R10` Deleting a program without cascade keeps patient enrollments and associations intact; purge removes programs even with enrollments.

**Stories:**
- `PRG-UC01` [P1] Admin defines an ART program with enrollment and outcome workflows (PRG-R01, PRG-R06, PRG-R09)
  - Given a new program, when workflows and states are saved, then initial and terminal flags mark entry and exit states
  - Given the program is retired, when workflows are listed, then they are retired as well
- `PRG-UC02` [P1] Clinician enrolls a patient and tracks state transitions (PRG-R02, PRG-R03, PRG-R04)
  - Given a defined program, when a patient is enrolled, then a PatientProgram is created with dateEnrolled and initial PatientState
  - Given a conversion rule and a matching trigger obs, when the transition evaluates, then the patient moves to the target state
- `PRG-UC03` [P2] Clinician marks a patient program completed (PRG-R05, PRG-R07)
  - Given an active enrollment, when completed, then dateCompleted is set and the enrollment leaves the not-completed query set

## access (ACL) - Users, roles and privileges authorization model with role inheritance, service contexts and authenticated schemes.
- **User**: userId, uuid, username, person, active, privileges, roles
- **Role**: roleId, uuid, name, description, inheritsRoles, privileges
- **Privilege**: privilegeId, uuid, name, description
- **AuthenticationScheme**: name, className
- **UserSecurityState**: userSecurityStateId, salt, hashedPassword
- States User: ACTIVE -> RETIRED
- `ACL-R01` Authorization is privilege based; Context.hasPrivilege resolves privileges across the authenticated user, anonymous and authenticated pseudo-users.
- `ACL-R02` Roles own privileges and can inherit other roles; a user has no direct privileges, only roles.
- `ACL-R03` The empty-string privilege is implicitly granted to every authenticated user.
- `ACL-R04` Privilege names are unique strings; core privileges cannot be deleted.
- `ACL-R05` Core roles cannot be deleted; deleting a role requires it to have no child inheriting roles.
- `ACL-R06` A role cannot inherit from itself; inheritance cycles are rejected on save.
- `ACL-R07` Usernames are unique; saving a user requires an associated person and unique username within the system.
- `ACL-R08` Retiring a user marks them inactive and clears session-related attributes; unretire restores the user.
- `ACL-R09` Password changes require the old password unless the changing user is an administrator; new passwords must meet length and character rules.
- `ACL-R10` Authentication schemes such as basic and session map credentials to a security state holding salted hashed passwords.
- `ACL-R11` Service contexts execute operations without an interactive user and bypass user privilege checks for system automation.

**Stories:**
- `ACL-UC01` [P1] Admin creates a clinician role with encounter and order privileges (ACL-R02, ACL-R04, ACL-R06)
  - Given new privileges, when a role inheriting a base role is saved, then the role exposes the union of its own and inherited privileges
  - Given a role set to inherit itself, when saved, then validation rejects it
- `ACL-UC02` [P1] Clinician logs in and performs privilege-checked operations (ACL-R01, ACL-R03, ACL-R09)
  - Given an authenticated user with a role holding a privilege, when a service requiring it runs, then the call succeeds
  - Given a user without the privilege, when the same call runs, then it is denied
- `ACL-UC03` [P2] Admin retires a departing staff user (ACL-R08, ACL-R07)
  - Given an active user, when retired, then the user becomes inactive and can be unretired later

## Non-functional
- `NF01` Numeric observation values are stored as BigDecimal and complex values as serialized blobs with lazy file creation.
- `NF02` Most records use a voided bit plus voidReason as soft delete; purge operations physically delete only when no dependents exist.
- `NF03` Services run inside database transactions via the DAO layer and business rules live in service classes, not entities.
- `NF04` Authorization is privilege based; every service call evaluates Context.hasPrivilege against user roles or service contexts.
- `NF05` Metadata objects (concepts, locations, programs, types) support retiring instead of deleting so historical references stay valid.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openmrs/openmrs-core on branch master at commit 0b3dc7dcc2c05ba965e1324636a455f0abad350a.
- `A02` Coverage is partial and focuses on the api module services; omod web layer, appointment scheduling module and billing extensions are out of scope.
- `A03` Order states derive from Action, dateActivated, dateStopped and autoExpireDate fields rather than a dedicated status column.

## Constraints
- **team**: OpenMRS community contributors and OpenMRS Inc.
- **deadline**: na: community-driven release cadence with rolling versions
- **budget_monthly**: na: open-source EMR; deployments are self-hosted by healthcare organizations
- **infra_allowed**: ['PostgreSQL', 'MySQL/MariaDB', 'H2 for development/testing', 'Memcached session cache', 'Java 21 runtime']
- **infra_forbidden**: ['MongoDB-only persistence', 'proprietary hosted control plane']

## Technical plan
- **language**: Java 21 with Spring Boot modular services
- **persistence**: Hibernate/JPA-style DAO layer over relational DB; Liquibase migrations
- **api**: Spring MVC REST endpoints under /openmrs/ws with OAuth2 and basic auth schemes
- **modules**: optional OSGi-style modules (appointments, billing) loaded at runtime
- **build**: Maven multi-module build; webapps packaged as WAR/JAR
- `D01` Keep business rules in service classes over a thin entity layer rather than rich domain entities
  - because: OBS/ORD/PTY rules need transaction-scoped validation and privilege checks (NF03, NF04); services centralize that logic
  - rejected: anemic entities with logic pushed into controllers
  - accepted_loss: service classes grow large and must be kept transaction-aware
  - revisit_when: a bounded-context split or module extraction is needed for scale
- `D02` Use soft-delete voided/voidReason columns instead of physical deletes for clinical records
  - because: NF02 and PTY/OBS rules require history preservation for patients, observations and orders
  - rejected: hard deletes with separate archive tables
  - accepted_loss: every query must filter voided rows and purge jobs exist for cleanup
  - revisit_when: storage or query cost of voided rows becomes material
- `D03` Model orders as a generic Order entity with order types instead of per-type tables
  - because: ORD rules cover test/drug/referral/service orders sharing lifecycle actions, urgency and fulfiller status
  - rejected: separate tables per order type
  - accepted_loss: type-specific fields live in concept answers and order attributes
  - revisit_when: a type needs first-class relational fields that attributes cannot express
- `D04` Retire metadata (concepts, locations, programs) instead of deleting it
  - because: NF05 requires historical references to stay valid after metadata is retired
  - rejected: physical deletion of unused concepts and locations
  - accepted_loss: retired rows accumulate and pickers must filter them
  - revisit_when: retired-row volume degrades metadata browsing

## Data model
- **User**: userId, uuid, username, person, active, privileges, roles
  - person -> Person (many-to-one)
  - privileges -> Role (many-to-many)
- **Role**: roleId, uuid, name, description, inheritsRoles, privileges
  - privileges -> Privilege (many-to-many)
  - inheritsRoles -> Role (many-to-many)
- **Privilege**: privilegeId, uuid, name, description
- **AuthenticationScheme**: name, className
- **UserSecurityState**: userSecurityStateId, salt, hashedPassword
- **Obs**: obsId, uuid, person, concept, obsGroup, obsDatetime, valueNumeric, valueText, valueCoded, valueComplex, valueDate, voided, voidReason, order
  - person -> Person (many-to-one)
  - concept -> Concept (many-to-one)
  - obsGroup -> Obs (many-to-one)
  - order -> Order (many-to-one)
- **Concept**: conceptId, uuid, conceptClass, datatype, retired
- **ConceptAnswer**: conceptAnswerId, concept, answerConcept, sortWeight
  - concept -> Concept (many-to-one)
  - answerConcept -> Concept (many-to-one)
- **ObsReferenceRange**: obsReferenceRangeId, concept, minValueNumeric, maxValueNumeric, unit
  - concept -> Concept (many-to-one)
- **Order**: orderId, uuid, orderNumber, patient, orderType, concept, encounter, orderer, action, urgency, dateActivated, autoExpireDate, dateStopped, scheduledDate, fulfillerStatus, previousOrder, voided
  - patient -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
  - orderType -> OrderType (many-to-one)
  - concept -> Concept (many-to-one)
  - orderer -> User (many-to-one)
  - previousOrder -> Order (many-to-one)
- **OrderType**: orderTypeId, name, javaClass
- **OrderGroup**: orderGroupId, encounter, patient, orderGroupAttributes
  - encounter -> Encounter (many-to-one)
  - patient -> Patient (many-to-one)
- **OrderSet**: orderSetId, name, encounterType, retired
  - encounterType -> Concept (many-to-one)
- **OrderSetMember**: orderSetMemberId, orderSet, concept, orderType
  - orderSet -> OrderSet (many-to-one)
  - concept -> Concept (many-to-one)
  - orderType -> OrderType (many-to-one)
- **CareSetting**: careSettingId, name, description
- **Person**: personId, uuid, gender, birthdate, deathDate, causeOfDeath
- **Patient**: patientId, uuid, voided, voidReason, patientIdentifier
  - patientId -> Person (one-to-one)
- **PatientIdentifier**: patientIdentifierId, identifier, identifierType, location, preferred, voided
  - location -> Location (many-to-one)
- **PersonName**: personNameId, givenName, familyName, prefix, suffix, preferred
- **Address**: personAddressId, address1, address2, city, state, country, preferred
- **PersonAttribute**: personAttributeId, attributeType, value, voided
- **Program**: programId, uuid, name, description, retired
- **ProgramWorkflow**: programWorkflowId, program, name, retired
  - program -> Program (many-to-one)
- **ProgramWorkflowState**: programWorkflowStateId, programWorkflow, concept, initial, terminal, retired
  - programWorkflow -> ProgramWorkflow (many-to-one)
  - concept -> Concept (many-to-one)
- **PatientProgram**: patientProgramId, uuid, patient, program, dateEnrolled, dateCompleted, voided, voidReason
  - patient -> Patient (many-to-one)
  - program -> Program (many-to-one)
- **PatientState**: patientStateId, patientProgram, programWorkflowState, startDate, endDate, voided
  - patientProgram -> PatientProgram (many-to-one)
  - programWorkflowState -> ProgramWorkflowState (many-to-one)
- **ConceptStateConversion**: conceptStateConversionId, programWorkflow, triggerConcept, sourceState, targetState
  - programWorkflow -> ProgramWorkflow (many-to-one)
  - triggerConcept -> Concept (many-to-one)
  - sourceState -> ProgramWorkflowState (many-to-one)
  - targetState -> ProgramWorkflowState (many-to-one)
- **Visit**: visitId, uuid, patient, visitType, startDatetime, stopDatetime, voided, voidReason
  - patient -> Patient (many-to-one)
  - visitType -> VisitType (many-to-one)
- **VisitType**: visitTypeId, name, description, retired
- **Encounter**: encounterId, uuid, visit, patient, encounterType, encounterDatetime, location, formData
  - visit -> Visit (many-to-one)
  - patient -> Patient (many-to-one)
  - encounterType -> Concept (many-to-one)
  - location -> Location (many-to-one)
- **EncounterProvider**: encounterProviderId, encounter, provider, encounterRole
  - encounter -> Encounter (many-to-one)
  - provider -> User (many-to-one)
- **HealthcareFacility**: locationId, name, facilityType
  - locationId -> Location (one-to-one)
- **Location**: locationId, uuid, name, parentLocation, retired
  - parentLocation -> Location (many-to-one)
- **VisitAttribute**: visitAttributeId, attributeType, value, voided

## Contracts
- Contract `rest_api` [http] patients -> visits -> observations -> orders -> programs -> access (PTY-R01, PTY-R02, PTY-R03, PTY-R04, PTY-R05, PTY-R06, PTY-R07, PTY-R08, PTY-R09, PTY-R10, PTY-R11, VST-R01, VST-R02, VST-R03, VST-R04, VST-R05, VST-R06, VST-R07, VST-R08, VST-R09, VST-R10, VST-R11, OBS-R01, OBS-R02, OBS-R03, OBS-R04, OBS-R05, OBS-R06, OBS-R07, OBS-R08, OBS-R09, OBS-R10, OBS-R11, OBS-R12, ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05, ORD-R06, ORD-R07, ORD-R08, ORD-R09, ORD-R10, ORD-R11, ORD-R12, ORD-R13, ORD-R14, PRG-R01, PRG-R02, PRG-R03, PRG-R04, PRG-R05, PRG-R06, PRG-R07, PRG-R08, PRG-R09, PRG-R10, ACL-R01, ACL-R02, ACL-R03, ACL-R04, ACL-R05, ACL-R06, ACL-R07, ACL-R08, ACL-R09, ACL-R10, ACL-R11)
- Contract `privilege_check` [http] access -> patients -> visits -> observations -> orders -> programs (ACL-R01, ACL-R02, ACL-R03, ACL-R04, ACL-R05, ACL-R06, ACL-R07, ACL-R08, ACL-R09, ACL-R10, ACL-R11)
- Contract `order_encounter_link` [http] orders -> visits -> observations (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05, ORD-R06, ORD-R07, ORD-R08, ORD-R09, ORD-R10, ORD-R11, ORD-R12, ORD-R13, ORD-R14, VST-R01, VST-R02, VST-R03, VST-R04, VST-R05, OBS-R01, OBS-R02, OBS-R03)
- Contract `program_state_machine` [event] programs -> patients (PRG-R01, PRG-R02, PRG-R03, PRG-R04, PRG-R05, PRG-R06, PRG-R07, PRG-R08, PRG-R09, PRG-R10, PTY-R01, PTY-R02)
  - idempotency: patient state transitions are idempotent per patientProgram+state+startDate tuple
  - on_failure: state conversion failure leaves the patient program in its prior state and is logged
- Contract `observation_value_storage` [job] observations -> patients -> orders (OBS-R01, OBS-R02, OBS-R03, OBS-R04, OBS-R05, OBS-R06, OBS-R07, OBS-R08, OBS-R09, OBS-R10, OBS-R11, OBS-R12)
  - idempotency: obs ids are unique; voided observations keep their original values
  - on_failure: failed observation save rolls back the DAO transaction; complex-value file creation is retried lazily on read (NF01)

---
Gate status: OK
