# Spec (generated; do not edit)

**OpenMRS-derived electronic health record API where clinical staff manage patients, visits, encounters, observations, orders and forms under a privilege/role authorization model.**  (size L)

**Users:** clinician: Healthcare worker who registers patients, documents encounters, observations and orders within granted privileges; records_admin: Administrator who manages users, roles, privileges, identifier types, forms and metadata; system: Internal services and scheduled tasks acting through service-layer authorization

**Scope:** patient registration with typed identifiers, attributes, names and addresses; void/unvoid/purge lifecycle and duplicate detection; patient identifier types with required flag, uniqueness behavior, location requirement, regex format and check-digit validators; visits and encounters with encounter types, roles, visit-assignment strategies and per-type view/edit restrictions; observations linked to concepts, persons, encounters and visits, including complex (composite) observations; orders with order types, frequencies, care settings, order numbers, discontinue/revision and void lifecycle; form metadata: forms with versions, publish state, encounter-type binding, ordered fields and field types; authorization via named privileges granted through roles, enforced by @Authorized on service methods

**Out of scope:** the web controllers, UI screens and JSP views (only one static-content controller exists in this repo); HL7 message processing details, scheduler tasks and reporting modules beyond their service surface; concept dictionary management beyond what orders and observations reference; REST API layer (lh-rest subproject) and module packaging

## patients (PAT) - Patient registry built on Person with typed identifiers, names, addresses, attributes, void lifecycle, duplicate detection and merge support.
- **Patient**: id, uuid, personId, identifiers, names, addresses, attributes, dead, person, created, changed
- **PatientIdentifier**: id, uuid, identifier, identifierType, preferred, location, voided, voidReason
- **PatientIdentifierType**: id, uuid, name, format, formatDescription, required, uniquenessBehavior, locationBehavior, checkDigit, validator, retired
- **PersonAttribute**: id, attributeType, value, voided
- States Patient: active -> voided ; voided -> active (unvoid)
- States PatientIdentifier: active -> voided ; voided -> active (unvoid)
- States PatientIdentifierType: active -> retired ; retired -> active
- `PAT-R01` A non-voided patient must have at least one non-voided identifier; saving a patient with zero active identifiers throws InsufficientIdentifiersException.
- `PAT-R02` Every non-voided patient must satisfy all identifier types flagged required; each required type must appear among the patient's active identifiers.
- `PAT-R03` An identifier value must be non-blank and, when the type defines a regex format, must fully match that format or the save is rejected.
- `PAT-R04` When an identifier type names a validator (e.g. a check-digit algorithm), the identifier must pass it or InvalidCheckDigitException is thrown.
- `PAT-R05` An identifier whose type has uniquenessBehavior UNIQUE may not be reused by another patient while active; NON_UNIQUE types allow reuse.
- `PAT-R06` Identifier types may require a location (LocationBehavior REQUIRED); voided identifiers are skipped during patient identifier validation.
- `PAT-R07` Voiding a patient also voids all of the patient's identifiers and the underlying person record; unvoiding restores both.
- `PAT-R08` Purging a patient is a separate privileged hard delete distinct from voiding and requires the purge privilege.
- `PAT-R09` Patients can be merged: the non-preferred patient is voided with a merge reason and its data consolidated onto the preferred patient.
- `PAT-R10` Patient search supports fuzzy name/identifier queries with pagination and an includeVoided flag; voided patients are excluded by default.
- `PAT-R11` Duplicate patient detection compares selected person attributes and returns candidate patients for review.
- `PAT-R12` Patient identifier types support retirement and unretirement with a reason; retired types are hidden unless includeRetired is requested.
- `PAT-R13` Identifier type management (create, retire, purge) is restricted to holders of the Manage Identifier Types privilege.
- `PAT-R14` Saving a patient enforces exactly one non-voided preferred identifier, name and address; additional preferred flags are unset automatically.
- `PAT-R15` Patients expose person-level data such as names, addresses, gender and attributes through the Person aggregate.

**Stories:**
- `PAT-UC01` [P1] Clinician registers a patient with a required identifier (PAT-R01, PAT-R02, PAT-R03, PAT-R04, PAT-R05)
  - Given a patient with one active identifier of a required type, when saved, then the patient is persisted
  - Given a patient with no active identifiers, when saved, then InsufficientIdentifiersException is thrown
  - Given an identifier already used by another patient under a UNIQUE type, when saved, then IdentifierNotUniqueException is thrown
- `PAT-UC02` [P1] Records admin retires a patient identifier type no longer issued (PAT-R12, PAT-R13)
  - Given an active identifier type, when retired with a reason by an authorized admin, then it disappears from default type listings
  - Given a user without Manage Identifier Types, when saving a type, then authorization fails
- `PAT-UC03` [P1] Clinician voids a mistakenly created patient (PAT-R07, PAT-R08)
  - Given an active patient, when voided with a reason, then the patient, its identifiers and its person are all voided
  - Given a voided patient, when unvoided, then patient and person are restored
- `PAT-UC04` [P2] Records admin merges a duplicate patient into the preferred record (PAT-R09, PAT-R11)
  - Given two duplicate patients, when merged, then the non-preferred is voided with a merge reason and its identifiers move to the preferred patient
- `PAT-UC05` [P2] Clinician finds a patient by name or identifier (PAT-R10)
  - Given patients in the system, when searching with a partial name, then matching non-voided patients are returned
  - Given includeVoided true, when searching, then voided patients are also returned

## encounters (ENC) - Visits and encounters grouping clinical activity per patient, with encounter types, roles, visit-assignment strategies and per-type authorization.
- **Visit**: id, uuid, patient, visitType, startDatetime, stopDatetime, voided, voidReason, attributes
- **VisitType**: id, uuid, name, retired, description, attributes
- **Encounter**: id, uuid, patient, encounterType, encounterDatetime, location, provider, visit, orders, observations, voided, voidReason
- **EncounterType**: id, uuid, name, retired, description, attributes
- **EncounterRole**: id, uuid, name, retired, description
- States Visit: active -> ended (stopDatetime set) ; active -> voided ; voided -> active (unvoid)
- States Encounter: active -> voided ; voided -> active (unvoid)
- States VisitType: active -> retired ; retired -> active
- States EncounterType: active -> retired ; retired -> active
- `ENC-R01` A visit groups a patient's care between startDatetime and stopDatetime; ending a visit sets stopDatetime, and stopVisits closes visits starting before a maximum date.
- `ENC-R02` Visit types are metadata that can be retired and unretired with a reason; retired types are hidden unless includeRetired is requested.
- `ENC-R03` An encounter links a patient to an encounter type, location, provider and encounter datetime, and can reference a visit.
- `ENC-R04` Encounter types and roles are manageable metadata restricted to the Manage Encounter Types privilege and can be locked against edits.
- `ENC-R05` Encounters support void with reason, unvoid and purge (optionally cascading to contained orders and observations).
- `ENC-R06` Voiding an encounter also voids its visit when the visit becomes empty, following the active encounter-visit handler.
- `ENC-R07` Three encounter-visit assignment strategies exist: assign to an existing visit, create a new visit, or leave the encounter unassigned.
- `ENC-R08` An encounter can be transferred to a different patient, re-linking its clinical data.
- `ENC-R09` View and edit rights on encounters can be restricted per encounter type; users with view-all privileges bypass the restriction.
- `ENC-R10` filterEncountersByViewPermissions removes encounters the given user may not view before returning lists.
- `ENC-R11` Encounters can be searched by patient, identifier, location, date range, visit and voided flag with pagination and count queries.
- `ENC-R12` Encounter roles identify participants (e.g. clinician, assistant) within an encounter and are manageable metadata.
- `ENC-R13` Saving an encounter triggers the registered SaveHandlers, including visit assignment and required-data handlers.
- `ENC-R14` Active visits for a patient are retrievable separately from ended or voided visits.

**Stories:**
- `ENC-UC01` [P1] Clinician opens a visit for a patient and documents an encounter (ENC-R01, ENC-R03, ENC-R07)
  - Given a patient, when a visit is started and an encounter saved under the existing-visit strategy, then the encounter is linked to that visit
  - Given the no-visit strategy, when an encounter is saved, then it remains unassigned to any visit
- `ENC-UC02` [P1] Clinician voids an erroneous encounter (ENC-R05, ENC-R06)
  - Given an active encounter, when voided with a reason, then it is excluded from default queries and its visit may be voided if emptied
  - Given a voided encounter, when purged with cascade, then contained orders and observations are also removed
- `ENC-UC03` [P1] Privileged user reviews encounters of a restricted encounter type (ENC-R09, ENC-R10)
  - Given an encounter type restricted to certain users, when a user without view-all rights lists encounters, then restricted encounters are filtered out
  - Given a user with the view-all privilege, when listing, then all encounters are returned
- `ENC-UC04` [P2] Records admin configures visit and encounter types (ENC-R02, ENC-R04, ENC-R12)
  - Given an active visit type, when retired with a reason, then it no longer appears in default type listings
  - Given a user without Manage Encounter Types, when saving an encounter type, then authorization fails
- `ENC-UC05` [P2] Clinician transfers an encounter to the correct patient (ENC-R08)
  - Given an encounter linked to the wrong patient, when transferred, then the encounter and its data reference the new patient

## observations (OBS) - Clinical observations capturing coded concept values against a person, encounter and visit, including composite observations and void lifecycle.
- **Obs**: id, uuid, obsDatetime, person, concept, encounter, visit, value, valueCoded, valueNumeric, valueText, valueDatetime, group, voided, voidReason, comment
- **ComplexObsHandler**: key, handlerClass
- **FormField**: id, uuid, concept, type, required, repeat, answers, order
- States Obs: active -> voided ; voided -> active (unvoid)
- `OBS-R01` An observation records a coded concept value (numeric, coded, text, datetime or structured) against a person at an obsDatetime.
- `OBS-R02` An observation may link to an encounter and a visit to place it in the clinical timeline.
- `OBS-R03` Observations support void with reason, unvoid and purge (optionally cascading).
- `OBS-R04` Voided observations are excluded from default queries; searches accept includeVoided.
- `OBS-R05` Composite observations are handled by registered ComplexObsHandlers keyed by handler name; getComplexObs resolves the full structured value.
- `OBS-R06` Observations can be queried by person, encounter set, concept questions, value sets, date range and obs status with counts for pagination.
- `OBS-R07` Grouped observations link child obs to a parent obs for panel-style results.
- `OBS-R08` Observations carry an optional comment field for free-text annotation.
- `OBS-R09` Saving an observation requires the Add Observations privilege; editing and deleting require Edit/Delete Observations privileges respectively.
- `OBS-R10` Observation queries by person and concept return the patient's history for a specific question.
- `OBS-R11` Form fields bind a concept to a field type with required, repeat and ordered-answer metadata used when documenting encounters.
- `OBS-R12` Encounter-level observation listings respect the same encounter view permissions as the encounter itself.

**Stories:**
- `OBS-UC01` [P1] Clinician records a vital-sign observation during an encounter (OBS-R01, OBS-R02, OBS-R09)
  - Given a patient in an encounter, when a weight observation with numeric value is saved, then it is linked to the person, encounter and visit
  - Given a user without Add Observations, when saving an obs, then authorization fails
- `OBS-UC02` [P1] Clinician voids an incorrectly entered observation (OBS-R03, OBS-R04)
  - Given an active observation, when voided with a reason, then it disappears from default queries and can be unvoided later
- `OBS-UC03` [P1] Clinician reviews a patient's observation history for a concept (OBS-R06, OBS-R10)
  - Given a patient with observations, when querying by person and concept, then matching non-voided observations are returned
- `OBS-UC04` [P2] System resolves a composite observation into structured answers (OBS-R05, OBS-R07)
  - Given an observation whose concept maps to a registered handler, when getComplexObs is called, then the handler returns the expanded value

## orders (ORD) - Clinical orders (lab, drug, procedure) with order types, frequencies, care settings, numbering, discontinue/revision lifecycle and void support.
- **Order**: id, uuid, orderNumber, action, patient, orderType, concept, careSetting, orderer, dateActivated, dateStopped, autoExpireDate, urgency, frequency, quantity, duration, dosageInstructions, voided, voidReason, orderGroup
- **OrderType**: id, uuid, name, conceptClass, retired, description
- **OrderFrequency**: id, uuid, name, concept, retired
- **CareSetting**: id, uuid, name, retired, description
- **OrderGroup**: id, uuid, name, orders
- States Order: active -> stopped (discontinued or completed) ; active -> voided ; voided -> active (unvoid)
- States OrderType: active -> retired ; retired -> active
- States OrderFrequency: active -> retired ; retired -> active
- States CareSetting: active -> retired ; retired -> active
- `ORD-R01` An order links a patient to an order type, concept, care setting, orderer and activation date; order types map to concept classes.
- `ORD-R02` Every order receives an order number from a seed sequence, unique and traceable across revisions and discontinuations.
- `ORD-R03` Orders support discontinuation with a coded or non-coded reason, discontinue date, orderer and optional instructions, producing a discontinuation order.
- `ORD-R04` Orders support revision producing a new order that references the original via revision order linkage.
- `ORD-R05` Orders support void with reason, unvoid and purge (optionally cascading); voided orders are excluded by default.
- `ORD-R06` Active orders for a patient can be filtered by care setting, order type and as-of date.
- `ORD-R07` Order types, frequencies and care settings are manageable metadata supporting retire/unretire with reason.
- `ORD-R08` Order frequencies bind a concept to a structured frequency definition; drug routes, dosing units and duration units resolve to concept lists.
- `ORD-R09` Order groups bundle multiple orders under a named group.
- `ORD-R10` Retrospective orders can be saved with a past activation context distinct from real-time ordering.
- `ORD-R11` Order history is retrievable per patient by concept or by order number across revisions.
- `ORD-R12` Saving or discontinuing an order requires the Add/Edit Orders privilege respectively; purging requires the Purge Orders privilege.
- `ORD-R13` Orders carry urgency, quantity, duration, dosage instructions and auto-expire date for medication management.
- `ORD-R14` Discontinuing an order that is not active throws CannotDiscontinueAlreadyDiscontinuedOrderException, and orders whose action is already discontinue/revise cannot be discontinued again.
- `ORD-R15` A discontinue date cannot be in the future; omitting it defaults to a moment before now.

**Stories:**
- `ORD-UC01` [P1] Clinician places a lab order for a patient (ORD-R01, ORD-R02, ORD-R12)
  - Given a patient and a lab order type, when the clinician saves an order, then it is activated with a generated order number
  - Given a user without Add Orders, when saving, then authorization fails
- `ORD-UC02` [P1] Clinician discontinues a medication order with a reason (ORD-R03, ORD-R04, ORD-R14)
  - Given an active order, when discontinued with a reason and date, then a discontinuation order is created and the original is stopped
  - Given an already discontinued order, when discontinuing again, then CannotDiscontinueAlreadyDiscontinuedOrderException is thrown
- `ORD-UC03` [P1] Clinician reviews active orders for a patient (ORD-R06, ORD-R11, ORD-R05)
  - Given a patient with orders, when listing active orders for a care setting and type, then only matching non-voided active orders return
  - Given an order history query by order number, when executed, then all revisions and discontinuations of that order are returned
- `ORD-UC04` [P2] Records admin manages order types and frequencies (ORD-R07, ORD-R08)
  - Given an active order type, when retired with a reason, then it no longer appears in default type listings
  - Given a frequency bound to a concept, when queried, then the structured frequency definition is returned

## forms (FRM) - Form metadata defining versioned, publishable clinical forms bound to encounter types with ordered typed fields.
- **Form**: id, uuid, name, formId, version, build, published, encounterType, formFields, retired, retireReason
- **FormField**: id, uuid, form, parent, concept, type, required, repeat, defaultValue, display, answers, order, precise
- **FieldType**: id, uuid, name, retired, description, concept
- **FormResource**: id, uuid, form, name, dataType, value
- States Form: draft -> published ; published -> retired ; retired -> active
- States FieldType: active -> retired ; retired -> active
- `FRM-R01` A form requires a name and a version matching the expected version format; the pair identifies a specific form revision.
- `FRM-R02` Forms carry a published flag; only published forms are exposed through getPublishedForms for clinical use.
- `FRM-R03` A form binds to an encounter type, scoping which encounters it documents.
- `FRM-R04` Form fields are ordered and may nest via parent field; each field binds a concept and a field type.
- `FRM-R05` Form fields support required, repeat, precise and default-value metadata controlling data entry.
- `FRM-R06` Field types are manageable metadata supporting retire and unretire with reason.
- `FRM-R07` Forms can be retired with a reason and unretired; retired forms are hidden unless includeRetired is requested.
- `FRM-R08` Forms can be duplicated to create a new editable copy.
- `FRM-R09` Form resources attach named typed values (e.g. JavaScript, CSS, report definitions) to a form.
- `FRM-R10` Managing, publishing, retiring and purging forms requires the Manage Forms privilege.
- `FRM-R11` Form search supports fuzzy name matching, published filter, encounter-type filter, retired flag and field-content matching with pagination.
- `FRM-R12` When multiple forms share a name, the highest version is considered the latest.
- `FRM-R13` A merge utility deduplicates form fields sharing the same concept within a form.
- `FRM-R14` Purging a form optionally cascades to its fields, resources and related data.

**Stories:**
- `FRM-UC01` [P1] Records admin creates and publishes a consultation form (FRM-R01, FRM-R02, FRM-R03, FRM-R10)
  - Given a form with name, version and encounter type, when published by an authorized admin, then it appears in published form listings
  - Given a user without Manage Forms, when saving a form, then authorization fails
- `FRM-UC02` [P1] Records admin builds ordered fields on a form (FRM-R04, FRM-R05, FRM-R06)
  - Given a form, when fields with concepts, types, required flags and ordering are added, then getOrderedFormFields returns them in order
  - Given a retired field type, when queried with includeRetired false, then it is excluded
- `FRM-UC03` [P2] Records admin versions a form by duplicating it (FRM-R08, FRM-R12, FRM-R07)
  - Given an existing form, when duplicated, then a new form copy is created for editing
  - Given several forms with the same name, when fetching by name, then the highest version is returned

## access-control (ACL) - Authorization model based on named privileges granted to users through roles, enforced server-side via @Authorized on service methods.
- **User**: id, uuid, username, person, roles, privileges, retired, enabled
- **Role**: id, uuid, name, description, inherits, childRoles
- **Privilege**: id, uuid, name, description
- States User: active -> retired ; retired -> active
- States Role: active -> deleted
- States Privilege: active -> deleted
- `ACL-R01` Every protected service method declares the privileges it requires via @Authorized annotations checked against the current user's roles.
- `ACL-R02` Privileges are named capabilities such as Add Patients, Edit Encounters, Add Observations, Add Orders, Manage Forms, Manage Roles.
- `ACL-R03` Users acquire privileges through assigned roles; roles may inherit privileges and child roles.
- `ACL-R04` User management operations are gated by dedicated privileges: Add/Edit/Delete/Purge Users and Edit User Passwords.
- `ACL-R05` Role management requires Manage Roles; privilege management requires Manage Privileges; deleting roles or privileges requires the corresponding Purge privilege.
- `ACL-R06` Encounter-level authorization goes beyond privileges: encounter types can restrict which users may view or edit encounters of that type.
- `ACL-R07` canViewAllEncounterTypes and canEditAllEncounterTypes determine whether a user bypasses per-type encounter restrictions.
- `ACL-R08` APIAuthenticationException is thrown when a caller lacks the required privilege for a service operation.
- `ACL-R09` Users can be retired and unretired; retired users are excluded from normal listings.
- `ACL-R10` Users are looked up by username, role membership or UUID depending on the query.
- `ACL-R11` Privilege and role names are unique strings stored as metadata manageable through UserService.
- `ACL-R12` Password changes require the Edit User Passwords privilege, separating credential management from profile edits.

**Stories:**
- `ACL-UC01` [P1] Clinician performs a clinical action within granted privileges (ACL-R01, ACL-R02, ACL-R08)
  - Given a user whose roles grant Add Patients, when saving a patient, then the call succeeds
  - Given a user without Add Patients, when saving a patient, then APIAuthenticationException is thrown
- `ACL-UC02` [P1] Records admin assigns roles to a user (ACL-R03, ACL-R04)
  - Given a user and a role granting clinical privileges, when the role is assigned, then the user gains those privileges
  - Given a user without Edit Users, when modifying roles, then authorization fails
- `ACL-UC03` [P1] Admin configures encounter-type-level view restrictions (ACL-R06, ACL-R07)
  - Given an encounter type restricted to specific users, when a restricted user views encounters, then only permitted encounter types are returned
  - Given a user with view-all encounter types privilege, when listing, then all encounter types are visible
- `ACL-UC04` [P2] Records admin manages privileges and roles metadata (ACL-R05, ACL-R11)
  - Given a user with Manage Privileges, when saving a new privilege, then it becomes assignable to roles
  - Given a user without Manage Roles, when saving a role, then authorization fails

## Non-functional
- `NF01` Every domain object carries a UUID alongside the numeric id; lookups by UUID are supported on all major entities.
- `NF02` All mutable clinical data supports soft delete via void with a mandatory reason; purge is a separate privileged hard delete.
- `NF03` Service methods declare required privileges via @Authorized annotations; authorization is enforced server-side at the service layer.
- `NF04` Voided records are excluded from default queries; searches accept an includeVoided flag to surface them.
- `NF05` Patient identifiers are validated against per-type regex format, optional check-digit validator and uniqueness rules before save.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes the lh-toolkit Java API at commit 3a8ac05 on master (LibreHealth fork of OpenMRS core); the assigned repo is Java, not PHP as originally described.
- `A02` Coverage is partial: service interfaces, validators, handlers and privilege constants were studied; DAO/SQL details and web layer are out of scope.
- `A03` Privilege names are the ACL vocabulary; concrete role-to-privilege mappings are deployment configuration and are not specified.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint verified
- **deadline**: na: no deadline; continuous upstream development on master
- **budget_monthly**: na: self-hosted Java + MySQL stack with no mandated cloud spend
- **infra_allowed**: ['single JVM host or VM running the lh-toolkit API against MySQL/MariaDB (docker-compose ships mysql:5.7)', 'Liquibase-managed schema creation and upgrade at startup', 'webapp module serving static content on the same JVM']
- **infra_forbidden**: ['multi-tenant database-per-tenant or schema-per-tenant deployments; the model is single-tenant', 'environments that cannot run Liquibase changelog locks or the Hibernate schema validation']

## Technical plan
- **language**: Java service-layer API (lh-toolkit), Spring-free core with service interfaces and implementations
- **orm**: Hibernate via .hbm.xml mappings; domain objects carry id + uuid (NF01)
- **migrations**: Liquibase changelogs (liquibase-*.xml) applied at startup
- **db**: MySQL/MariaDB (docker-compose ships mysql:5.7); schema portable via Hibernate dialects
- **authz**: named privileges granted through roles, enforced by @Authorized on service methods (NF03)
- `D01` Authorization lives in the service layer via @Authorized privilege checks, not in controllers or the database
  - because: NF03 requires server-side enforcement for every caller including internal services and scheduled tasks; a single service-layer gate covers web, REST and module callers uniformly
  - rejected: controller-level or DB-row-level security (rejected: ACL-R01 needs one enforceable point; row-level security would duplicate privilege logic per query)
  - accepted_loss: privilege checks are coarse-grained per method; fine-grained record rules live in encounter-type restrictions (ACL-R06..R07) instead
  - revisit_when: a requirement emerges for attribute/record-level authorization beyond encounter types
- `D02` All clinical entities support soft delete via void+reason, with purge as a separate privileged hard delete
  - because: NF02 and NF04 require audit-safe deletion: voided rows are excluded by default yet recoverable; medical records legally need reversible deletion
  - rejected: hard delete only or full audit-event sourcing (rejected: void is simpler and already the domain language; event sourcing would add a rebuildable-state burden no NF requires)
  - accepted_loss: voided rows accumulate; purge must be run explicitly and is easy to forget
  - revisit_when: storage growth from voided rows or a compliance requirement for immutable audit trails
- `D03` Patient identity is a Person aggregate with typed PatientIdentifier rows validated per identifier type (regex, check digit, uniqueness, location)
  - because: PAT-R01..R06 require configurable identifier semantics per deployment; types as data (PatientIdentifierType with validator/format/uniquenessBehavior) keeps validation declarative
  - rejected: single national-id field or hard-coded identifier rules (rejected: PAT-R03..R06 need per-type format, validator and uniqueness behavior)
  - accepted_loss: validation logic is split between type metadata and validator classes; new types need code for check digits
  - revisit_when: identifier types proliferate beyond what validator classes can cover
- `D04` Forms are versioned metadata (name+version identifies a revision) bound to encounter types, with ordered/nestable FormFields
  - because: FRM-R01..R04 require published immutable revisions scoped to encounters; versioning lets sites evolve forms without breaking historical encounters
  - rejected: single mutable form per name (rejected: FRM-R12 needs latest-version resolution and historical encounters must keep their form revision)
  - accepted_loss: form versioning adds bookkeeping; field merges and dedup are manual utilities (FRM-R13)
  - revisit_when: form authors need diff/merge tooling beyond the existing merge utility
- `D05` Orders are first-class clinical objects with order numbers, concept links, frequencies, care settings and discontinue/revise/void lifecycle
  - because: ORD-R01..R15 model medication and test ordering with audit-safe state changes; concept linkage reuses the dictionary instead of duplicating drug data
  - rejected: free-text order instructions only (rejected: ORD-R02/R11 need traceable order numbers and per-concept history)
  - accepted_loss: order correctness depends on concept dictionary quality, which is out of scope here
  - revisit_when: concept management moves into this repo or drug-specific ordering requirements appear

## Data model
- **User**: id, uuid, username, person, roles, privileges, retired, enabled
  - roles -> Role (many-to-many)
  - privileges -> Privilege (many-to-many)
- **Role**: id, uuid, name, description, inherits, childRoles
  - inherits -> Role (many-to-many)
  - childRoles -> Role (many-to-many)
- **Privilege**: id, uuid, name, description
- **Visit**: id, uuid, patient, visitType, startDatetime, stopDatetime, voided, voidReason, attributes
  - patient -> Patient (many-to-one)
  - visitType -> VisitType (many-to-one)
- **VisitType**: id, uuid, name, retired, description, attributes
- **Encounter**: id, uuid, patient, encounterType, encounterDatetime, location, provider, visit, orders, observations, voided, voidReason
  - patient -> Patient (many-to-one)
  - encounterType -> EncounterType (many-to-one)
  - provider -> User (many-to-one)
  - visit -> Visit (many-to-one)
  - orders -> Order (one-to-many)
  - observations -> Obs (one-to-many)
- **EncounterType**: id, uuid, name, retired, description, attributes
- **EncounterRole**: id, uuid, name, retired, description
- **Form**: id, uuid, name, formId, version, build, published, encounterType, formFields, retired, retireReason
  - encounterType -> EncounterType (many-to-one)
  - formFields -> FormField (one-to-many)
- **FormField**: id, uuid, form, parent, concept, type, required, repeat, defaultValue, display, answers, order, precise
  - form -> Form (many-to-one)
  - parent -> FormField (many-to-one)
  - type -> FieldType (many-to-one)
- **FieldType**: id, uuid, name, retired, description, concept
- **FormResource**: id, uuid, form, name, dataType, value
  - form -> Form (many-to-one)
- **Obs**: id, uuid, obsDatetime, person, concept, encounter, visit, value, valueCoded, valueNumeric, valueText, valueDatetime, group, voided, voidReason, comment
  - person -> Patient (many-to-one)
  - encounter -> Encounter (many-to-one)
  - visit -> Visit (many-to-one)
  - group -> Obs (many-to-one)
- **ComplexObsHandler**: key, handlerClass
- **Order**: id, uuid, orderNumber, action, patient, orderType, concept, careSetting, orderer, dateActivated, dateStopped, autoExpireDate, urgency, frequency, quantity, duration, dosageInstructions, voided, voidReason, orderGroup
  - patient -> Patient (many-to-one)
  - orderType -> OrderType (many-to-one)
  - careSetting -> CareSetting (many-to-one)
  - orderer -> User (many-to-one)
  - frequency -> OrderFrequency (many-to-one)
  - orderGroup -> OrderGroup (many-to-one)
- **OrderType**: id, uuid, name, conceptClass, retired, description
- **OrderFrequency**: id, uuid, name, concept, retired
- **CareSetting**: id, uuid, name, retired, description
- **OrderGroup**: id, uuid, name, orders
  - orders -> Order (one-to-many)
- **Patient**: id, uuid, personId, identifiers, names, addresses, attributes, dead, person, created, changed
  - identifiers -> PatientIdentifier (one-to-many)
  - attributes -> PersonAttribute (one-to-many)
- **PatientIdentifier**: id, uuid, identifier, identifierType, preferred, location, voided, voidReason
  - identifierType -> PatientIdentifierType (many-to-one)
- **PatientIdentifierType**: id, uuid, name, format, formatDescription, required, uniquenessBehavior, locationBehavior, checkDigit, validator, retired
- **PersonAttribute**: id, attributeType, value, voided

## Contracts
- Contract `patients_service` [http] patients -> lh-rest REST API (PAT-R01, PAT-R03, PAT-R04, PAT-R05, PAT-R07, PAT-R08, PAT-R09)
  - idempotency: patient save revalidates all identifier rules; void/unvoid are state transitions, purge is one-way (PAT-R01..R08)
- Contract `encounters_service` [http] encounters -> lh-rest REST API -> observations -> orders (ENC-R03, ENC-R05, ENC-R06, ENC-R07, ENC-R09, ENC-R13)
  - idempotency: encounter save triggers SaveHandlers including visit assignment; void cascades per ENC-R05/R06
- Contract `observations_service` [http] observations -> lh-rest REST API -> encounters (OBS-R01, OBS-R02, OBS-R03, OBS-R05, OBS-R07, OBS-R09)
  - idempotency: obs void/unvoid/purge mirror clinical record lifecycle; includeVoided controls visibility (OBS-R03/R04)
- Contract `orders_service` [http] orders -> lh-rest REST API -> encounters (ORD-R01, ORD-R02, ORD-R03, ORD-R04, ORD-R05, ORD-R12, ORD-R14)
  - idempotency: orderNumber is unique per order lineage; discontinue/revise create linked orders instead of mutating (ORD-R02..R04)
- Contract `forms_service` [http] forms -> lh-rest REST API -> encounters (FRM-R01, FRM-R02, FRM-R03, FRM-R04, FRM-R10, FRM-R12)
  - idempotency: form name+version identifies an immutable revision; publish is a flag flip (FRM-R01, FRM-R02)
- Contract `authorization_enforcement` [http] access-control -> patients -> encounters -> observations -> orders -> forms (ACL-R01, ACL-R03, ACL-R06, ACL-R07, ACL-R08, ACL-R12)
  - idempotency: privilege checks are read-only per call; denied calls throw APIAuthenticationException (ACL-R08)

---
Gate status: OK
