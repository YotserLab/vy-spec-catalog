# Spec (generated; do not edit)

**Offline-first clinic app where staff manage patients, visits, labs, medications, imaging and incidents synced to CouchDB.**  (size L)

**Users:** clinician: Authenticated healthcare worker who registers patients and manages every clinical record (visits, diagnoses, labs, medications, imaging, incidents); system: Offline-first sync engine that replicates the local PouchDB database to the remote CouchDB server in the background

**Scope:** patient registration with demographics, contact information, allergies, related persons, notes, diagnoses, care plans, care goals and embedded visits; appointment scheduling linked to patients; lab, medication and imaging request lifecycles with status transitions; safety incident reporting, resolution and visualization; username/password login against CouchDB session auth and permission-gated UI actions

**Out of scope:** billing, invoicing and inventory (no such modules exist in this frontend codebase); server-side authorization enforcement beyond CouchDB session auth (the v2 server is an empty GraphQL skeleton); user administration, role assignment and permission configuration endpoints; FHIR interoperability and external lab/pharmacy integrations; the v1 Ember frontend and the v1 beta server (different codebase)

## patients (PAT) - Patient registry holding demographics, contact info, allergies, related persons, notes, diagnoses, care plans, care goals and embedded visits.
- **Patient**: id, code, givenName, familyName, prefix, suffix, fullName, sex, dateOfBirth, isApproximateDateOfBirth, preferredLanguage, occupation, type, bloodType, emails, phoneNumbers, addresses, relatedPersons, allergies, diagnoses, notes, carePlans, careGoals, visits, index, createdAt, updatedAt
- **Allergy**: id, name
- **RelatedPerson**: id, patientId, type
- **Note**: id, date, text, deleted
- **Diagnosis**: id, name, diagnosisDate, onsetDate, abatementDate, status, note, visit
- **CarePlan**: id, status, intent, title, description, startDate, endDate, createdOn, diagnosisId, note
- **CareGoal**: id, status, achievementStatus, priority, description, startDate, dueDate, createdOn, note
- **Visit**: id, startDateTime, endDateTime, type, status, reason, location, createdAt
- States CarePlan: draft -> active | on hold | revoked | completed ; active -> on hold | revoked | completed
- States CareGoal: proposed -> planned | accepted | rejected ; planned -> active | on hold | cancelled | completed
- States Visit: planned -> arrived -> triaged -> in progress | on leave -> finished ; planned -> cancelled
- `PAT-R01` A new patient requires a givenName; missing familyName, dateOfBirth or contact info does not block creation.
- `PAT-R02` Patient familyName, givenName, prefix, suffix and preferredLanguage must not contain digits; violations are rejected per field.
- `PAT-R03` Patient dateOfBirth must not be in the future; a date of birth equal to today is accepted.
- `PAT-R04` Patient email contact values must be valid email format and phone contact values must be valid mobile phone format; invalid values are rejected per field.
- `PAT-R05` When registering a patient whose givenName, familyName, sex and dateOfBirth match an existing patient, a duplicate warning modal is shown and the clinician may continue or cancel.
- `PAT-R06` Each saved patient receives a UUID id plus createdAt and updatedAt ISO-8601 timestamps; every save refreshes updatedAt.
- `PAT-R07` Patient allergies are stored as a list of named allergies on the patient record; adding an allergy only requires a name.
- `PAT-R08` A patient note requires text and date; notes support a soft-deleted flag instead of physical removal.
- `PAT-R09` A diagnosis requires name, diagnosisDate, onsetDate, abatementDate and status, where status is one of active, recurrence, relapse, inactive, remission or resolved.
- `PAT-R10` A care plan requires title, description, status and intent, where intent is one of proposal, plan, order or option, and status is one of draft, active, on hold, revoked, completed or unknown.
- `PAT-R11` A care goal requires description, status, achievementStatus, priority, startDate and dueDate; priority is high, medium or low.
- `PAT-R12` A visit added to a patient requires startDateTime, endDateTime, type, status, reason and location, and endDateTime must not be before startDateTime.
- `PAT-R13` Visits are embedded inside the patient document and share the patient lifecycle; adding a visit re-saves the whole patient record.
- `PAT-R14` Patients support a bloodType, occupation, preferredLanguage, approximate-date-of-birth flag and a patient code for identification.
- `PAT-R15` Related persons link to a patient by patientId with a type; removing a related person deletes the embedded entry.

**Stories:**
- `PAT-UC01` [P1] Clinician registers a new patient with demographics and contact info (PAT-R01, PAT-R02, PAT-R03, PAT-R04, PAT-R06)
  - Given valid patient data, when the clinician saves, then a patient with UUID id and timestamps is created
  - Given a familyName containing digits, when saving, then a per-field validation error is shown and nothing is saved
  - Given a dateOfBirth in the future, when saving, then the patient is rejected with a dateOfBirth error
- `PAT-UC02` [P1] Clinician is warned about a possible duplicate patient before creating it (PAT-R05)
  - Given an existing patient with same givenName, familyName, sex and dateOfBirth, when a new patient matches, then a duplicate warning modal is shown
  - Given the clinician confirms the warning, when continuing, then the new patient is created anyway
- `PAT-UC03` [P1] Clinician records a visit for a patient during a consultation (PAT-R12, PAT-R13)
  - Given a patient, when a visit with start before end and required fields is added, then the visit is appended to the patient's visits
  - Given endDateTime earlier than startDateTime, when saving the visit, then validation rejects it
- `PAT-UC04` [P2] Clinician documents diagnoses, care plans and care goals for a patient (PAT-R09, PAT-R10, PAT-R11)
  - Given a diagnosis missing abatementDate, when saving, then a required-field error is shown
  - Given a care plan with intent order and status active, when saved, then it appears in the patient's care plan list
- `PAT-UC05` [P2] Clinician adds allergies, notes and related persons to a patient chart (PAT-R07, PAT-R08, PAT-R15)
  - Given a patient, when an allergy named 'Penicillin' is added, then it is stored on the patient record
  - Given a note with empty text, when saving, then validation rejects it

## scheduling (SCH) - Appointment scheduling that links patients to booked time slots with location, reason and type.
- **Appointment**: id, startDateTime, endDateTime, patient, location, reason, type, createdAt, updatedAt
- `SCH-R01` An appointment requires a patient reference; location, reason and type are captured but not validated as required.
- `SCH-R02` Appointment endDateTime must not be before startDateTime; equal start and end times are accepted.
- `SCH-R03` Appointments are stored as relational documents linked to a patient via belongsTo relation.
- `SCH-R04` Creating an appointment stamps createdAt and updatedAt with the current ISO-8601 time and assigns a UUID id.
- `SCH-R05` Updating an appointment preserves its id and rev and refreshes updatedAt.
- `SCH-R06` Deleting an appointment removes the document from the local database and propagates via sync.
- `SCH-R07` Appointments are listed sorted by a caller-provided field and direction; default listing is unsorted.
- `SCH-R08` A patient's appointment list is resolved through the relational inverse query on the patient relation.

**Stories:**
- `SCH-UC01` [P1] Clinician books an appointment for a patient (SCH-R01, SCH-R02, SCH-R04)
  - Given a patient and valid slot data, when the clinician saves the appointment, then it is persisted linked to that patient
  - Given endDateTime before startDateTime, when saving, then validation rejects the appointment
- `SCH-UC02` [P1] Clinician views and edits an existing appointment (SCH-R03, SCH-R05, SCH-R08)
  - Given an existing appointment, when the clinician edits the reason, then updatedAt refreshes and the patient link is preserved
  - Given a patient, when listing appointments, then only appointments linked to that patient are returned
- `SCH-UC03` [P2] Clinician cancels an appointment by deleting it (SCH-R06)
  - Given an existing appointment, when the clinician deletes it, then the document is removed and the change syncs to the server

## labs (LAB) - Laboratory test requests for patients with a request-complete-cancel lifecycle.
- **Lab**: id, code, patient, type, requestedBy, requestedOn, completedOn, canceledOn, result, status, notes, visitId, createdAt, updatedAt
- States Lab: requested -> completed ; requested -> canceled
- `LAB-R01` Requesting a lab requires a patient reference and a test type; missing either rejects the request with a per-field error.
- `LAB-R02` A new lab request is saved with status requested and requestedOn set to the current ISO-8601 timestamp by the client.
- `LAB-R03` Completing a lab requires a non-empty result; missing result rejects the completion with an error.
- `LAB-R04` Completing a lab sets status completed and stamps completedOn; canceling sets status canceled and stamps canceledOn.
- `LAB-R05` Canceling a lab does not require a reason and does not validate the current status before transitioning.
- `LAB-R06` Lab requests carry a code, an optional visitId link and optional notes attached to the record.
- `LAB-R07` Labs are listed and searched per patient through the relational inverse query on the patient relation.
- `LAB-R08` Only the currently logged-in user id is recorded as requestedBy on a new lab request.

**Stories:**
- `LAB-UC01` [P1] Clinician requests a lab test for a patient (LAB-R01, LAB-R02, LAB-R08)
  - Given a patient and a test type, when the clinician requests the lab, then it is saved as requested with requestedOn timestamp
  - Given no patient selected, when requesting, then a patientRequired error is shown
- `LAB-UC02` [P1] Lab technician completes a requested lab with a result (LAB-R03, LAB-R04)
  - Given a requested lab, when the result is entered and completed, then status becomes completed with completedOn
  - Given an empty result, when completing, then completion is rejected with resultRequiredToComplete
- `LAB-UC03` [P1] Clinician cancels a lab request that is no longer needed (LAB-R04, LAB-R05)
  - Given a requested lab, when the clinician cancels it, then status becomes canceled with canceledOn
  - Given a completed lab, when cancel is attempted, then the code still applies the canceled transition (no guard exists)
- `LAB-UC04` [P2] Clinician reviews lab history for a patient (LAB-R06, LAB-R07)
  - Given a patient with labs, when opening the patient labs tab, then only that patient's labs are listed

## medications (MED) - Medication order requests for patients following a FHIR-inspired status and intent model with priority levels.
- **Medication**: id, patient, medication, status, intent, priority, requestedBy, requestedOn, completedOn, canceledOn, quantity, notes, createdAt, updatedAt
- States Medication: draft -> active | on hold | canceled | completed | entered in error | stopped ; active -> on hold | canceled | completed | stopped ; on hold -> active | canceled | completed
- `MED-R01` A medication request requires a patient reference and a quantity (value plus unit); missing either rejects the request with a per-field error.
- `MED-R02` Submitting a new medication request forces status draft and stamps requestedOn with the current time, regardless of the status chosen in the form.
- `MED-R03` Medication intent is one of proposal, plan, order, original order, reflex order, filler order, instance order or option; intent is required by the new-request form.
- `MED-R04` Medication priority is one of routine, urgent, asap or stat and is required by the form.
- `MED-R05` Quantity is captured as a numeric value plus a unit string.
- `MED-R06` The requester identity (requestedBy) from the logged-in user and requestedOn are recorded at creation; canceledOn is stamped on cancel and a completed medication becomes read-only (not editable).
- `MED-R07` Canceling a medication sets status canceled and stamps canceledOn; status completed is set via update and locks the record from further editing.
- `MED-R08` Medications are searched and listed per patient through the relational inverse query, default-sorted by requestedOn descending.
- `MED-R09` Medication requests support free-text notes attached to the order.

**Stories:**
- `MED-UC01` [P1] Clinician creates a medication request for a patient (MED-R01, MED-R02, MED-R03, MED-R04, MED-R06)
  - Given a patient and medication details, when the clinician submits with status draft or active, then the request is persisted with requester and timestamp
  - Given a stat priority order, when saved, then priority stat is stored on the record
- `MED-UC02` [P1] Clinician cancels or completes a medication request (MED-R06, MED-R07)
  - Given an active medication request, when canceled, then status becomes canceled with canceledOn
  - Given a request ready for fulfillment, when completed, then status becomes completed with completedOn
- `MED-UC03` [P2] Clinician reviews a patient's medication history (MED-R08, MED-R09)
  - Given a patient, when opening the medications list, then requests are sorted by requestedOn descending
  - Given search text, when filtering, then matching medication requests for the patient are returned

## imagings (IMG) - Imaging exam requests for patients with requested-completed-canceled lifecycle and requester attribution.
- **Imaging**: id, code, patient, fullName, type, status, visitId, requestedBy, requestedByFullName, requestedOn, completedOn, canceledOn, notes, createdAt, updatedAt
- States Imaging: requested -> completed ; requested -> canceled
- `IMG-R01` An imaging request requires a patient, an exam type and a status; missing or invalid status rejects the request with per-field errors.
- `IMG-R02` Valid imaging statuses are requested, completed and canceled.
- `IMG-R03` A new imaging request is stamped with requestedOn (current time), requestedBy (logged-in user id) and requestedByFullName.
- `IMG-R04` Completing an imaging sets completedOn and canceling sets canceledOn alongside the status change.
- `IMG-R05` Imaging requests optionally link to a visit via visitId and carry free-text notes.
- `IMG-R06` Imagings are listed per patient through the relational inverse query on the patient relation.
- `IMG-R07` Imaging records carry a code and the requesting clinician's display name for accountability.

**Stories:**
- `IMG-UC01` [P1] Clinician requests an imaging exam for a patient (IMG-R01, IMG-R02, IMG-R03)
  - Given a patient and exam type, when the clinician submits status requested, then the record is saved with requester id, full name and timestamp
  - Given an invalid status value, when submitting, then a status error is shown and nothing is saved
- `IMG-UC02` [P1] Imaging is marked completed or canceled after the exam (IMG-R02, IMG-R04)
  - Given a requested imaging, when marked completed, then status becomes completed with completedOn
  - Given a requested imaging, when canceled, then status becomes canceled with canceledOn
- `IMG-UC03` [P2] Clinician reviews imaging history of a patient (IMG-R05, IMG-R06, IMG-R07)
  - Given a patient, when opening the imagings list, then only that patient's requests are shown with requester names

## incidents (INC) - Safety incident reporting with category classification, past-date validation, resolution workflow and dashboard visualization.
- **Incident**: id, code, date, department, category, categoryItem, description, status, reportedBy, reportedOn, resolvedOn, patient, createdAt, updatedAt
- States Incident: reported -> resolved
- `INC-R01` Reporting an incident requires date, department, category, categoryItem and description; missing fields reject the report.
- `INC-R02` The incident date must not be in the future; a date equal to today is accepted.
- `INC-R03` A reported incident receives a generated code in the form I-<shortid>, status reported and reportedOn timestamp.
- `INC-R04` reportedBy is hard-coded to a placeholder user string 'some user' rather than the logged-in clinician.
- `INC-R05` Resolving an incident sets status resolved and stamps resolvedOn with the current time.
- `INC-R06` An incident optionally links to a patient record.
- `INC-R07` Incidents are searchable by department, category, categoryItem, date range and status through dedicated search criteria.
- `INC-R08` Reported incidents can be visualized on a dashboard widget aggregating counts by category and department.
- `INC-R09` Incident records support listing all incidents and viewing a single incident detail.

**Stories:**
- `INC-UC01` [P1] Clinician reports a safety incident (INC-R01, INC-R02, INC-R03, INC-R04)
  - Given valid incident data with a past date, when reported, then it is saved as reported with an I- code and timestamp
  - Given a future incident date, when reporting, then a dateMustBeInThePast error is shown
  - Given an incident missing department, when reporting, then a departmentRequired error is shown
- `INC-UC02` [P1] Clinician resolves a reported incident after follow-up (INC-R05)
  - Given a reported incident, when resolved, then status becomes resolved with resolvedOn
- `INC-UC03` [P2] Safety officer reviews and visualizes incident trends (INC-R07, INC-R08, INC-R09)
  - Given several incidents, when filtering by department, then only matching incidents are listed
  - Given reported incidents, when opening the dashboard, then counts by category and department are displayed

## Non-functional
- `NF01` All records carry createdAt and updatedAt ISO-8601 timestamps set by the client at save time; the app works fully offline against a local PouchDB database that live-syncs to the remote server.
- `NF02` Records are identified by UUID v4 generated client-side; each repository save stamps createdAt/updatedAt and relational-pouch assigns document ids.
- `NF03` Patient text fields familyName, givenName, prefix, suffix and preferredLanguage must not contain digits.
- `NF04` Patient dateOfBirth must not be a future date; email and phone contact values are format-validated.
- `NF05` Every persisted entity carries rev from CouchDB/PouchDB enabling optimistic concurrency on update.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at frontend commit c45aa10 on master and server skeleton at 5f92ec6; the assigned repo hospitalrun/hospitalrun is an archived empty monorepo shell whose master contains no code.
- `A02` All clinical actors share the same effective permissions because loginSuccess always grants the full permission set; the Permissions enum only gates UI visibility.
- `A03` No billing or inventory module was found in the React frontend; the task description mentions them but they are recorded as out of scope.
- `A04` Whether the v1 beta server branch role model is relevant for a future v2 backend is undecided upstream.

## Constraints
- **team**: HospitalRun open-source community; monorepo archived, active development split across hospitalrun-frontend and hospitalrun-server repos
- **deadline**: na: volunteer-driven project, no fixed deadline
- **budget_monthly**: na: MIT-licensed community project
- **infra_allowed**: ['CouchDB document database', 'PouchDB client-side offline database', 'React/TypeScript SPA', 'Fastify + GraphQL v2 server skeleton', 'Docker Compose for development']

## Technical plan
- **frontend**: React + TypeScript SPA with local PouchDB database
- **sync**: PouchDB live-sync replication to remote CouchDB (offline-first, NF01)
- **backend_current**: CouchDB document store with session auth; v2 server is a Fastify + fastify-gql GraphQL skeleton
- **future_backend**: Fastify (Node) GraphQL API backed by MongoDB per server/docker-compose
- **packaging**: Docker Compose dev stacks for frontend+couchdb and server+mongo
- `D01` Keep the clinical app offline-first: all reads/writes hit a local PouchDB database that live-syncs to CouchDB.
  - because: Clinics have unreliable connectivity; the app must work fully offline (NF01, NF05).
  - rejected: Online-only REST/GraphQL client with server-side state.
  - accepted_loss: Conflict resolution and sync lag are delegated to CouchDB rev semantics; no server-side authorization beyond session auth.
  - revisit_when: The v2 GraphQL server matures enough to own business rules server-side.
- `D02` Embed visits, diagnoses, care plans, care goals, allergies, notes and related persons inside the patient document.
  - because: The patient aggregate is the unit of clinical context; embedding avoids joins in an offline document store (PAT-R13).
  - rejected: Normalizing every clinical sub-record into separate synced collections.
  - accepted_loss: Patient documents grow large and every visit save rewrites the whole patient (PAT-R13).
  - revisit_when: Document size or write contention becomes a problem.
- `D03` Keep labs, medications, imagings and appointments as separate relational documents linked by patient id.
  - because: These records have independent lifecycles and are queried per patient via relational-pouch inverse queries (LAB-R07, MED-R08, IMG-R06, SCH-R08).
  - rejected: Embedding request records inside the patient document like visits.
  - accepted_loss: Cross-record consistency relies on sync rather than transactions.
  - revisit_when: Multi-record atomic updates become required.
- `D04` Generate UUID v4 ids and createdAt/updatedAt client-side on every save.
  - because: Offline clients cannot coordinate id/timestamp assignment; client stamps keep records deterministic (NF02).
  - rejected: Server-assigned ids and timestamps.
  - accepted_loss: Client clocks can skew timestamps; no server-side correction in the frontend scope.
  - revisit_when: The v2 server takes over persistence and can stamp authoritatively.

## Data model
- **Patient**: id: uuid, code: string, givenName: string, familyName: string, prefix: string, suffix: string, fullName: string, sex: enum, dateOfBirth: date, isApproximateDateOfBirth: bool, preferredLanguage: string, occupation: string, type: enum, bloodType: string, emails: list, phoneNumbers: list, addresses: list, relatedPersons: list, allergies: list, diagnoses: list, notes: list, carePlans: list, careGoals: list, visits: list, index: string, createdAt: datetime, updatedAt: datetime
  - allergies -> Allergy (one-to-many)
  - relatedPersons -> RelatedPerson (one-to-many)
  - notes -> Note (one-to-many)
  - diagnoses -> Diagnosis (one-to-many)
  - carePlans -> CarePlan (one-to-many)
  - careGoals -> CareGoal (one-to-many)
  - visits -> Visit (one-to-many)
  - patient -> Appointment (one-to-many)
  - patient -> Lab (one-to-many)
  - patient -> Medication (one-to-many)
  - patient -> Imaging (one-to-many)
  - patient -> Incident (one-to-many)
- **Allergy**: id: uuid, name: string
- **RelatedPerson**: id: uuid, patientId: ref Patient, type: enum
  - patientId -> Patient (many-to-one)
- **Note**: id: uuid, date: datetime, text: string, deleted: bool
- **Diagnosis**: id: uuid, name: string, diagnosisDate: date, onsetDate: date, abatementDate: date, status: enum, note: string, visit: ref Visit
  - visit -> Visit (many-to-one)
- **CarePlan**: id: uuid, status: enum, intent: enum, title: string, description: string, startDate: date, endDate: date, createdOn: datetime, diagnosisId: ref Diagnosis, note: string
  - diagnosisId -> Diagnosis (many-to-one)
- **CareGoal**: id: uuid, status: enum, achievementStatus: enum, priority: enum, description: string, startDate: date, dueDate: date, createdOn: datetime, note: string
- **Visit**: id: uuid, startDateTime: datetime, endDateTime: datetime, type: enum, status: enum, reason: string, location: string, createdAt: datetime
- **Appointment**: id: uuid, startDateTime: datetime, endDateTime: datetime, patient: ref Patient, location: string, reason: string, type: string, createdAt: datetime, updatedAt: datetime
  - patient -> Patient (many-to-one)
- **Lab**: id: uuid, code: string, patient: ref Patient, type: string, requestedBy: string, requestedOn: datetime, completedOn: datetime, canceledOn: datetime, result: string, status: enum, notes: string, visitId: ref Visit, createdAt: datetime, updatedAt: datetime
  - patient -> Patient (many-to-one)
  - visitId -> Visit (many-to-one)
- **Medication**: id: uuid, patient: ref Patient, medication: string, status: enum, intent: enum, priority: enum, requestedBy: string, requestedOn: datetime, completedOn: datetime, canceledOn: datetime, quantity: json, notes: string, createdAt: datetime, updatedAt: datetime
  - patient -> Patient (many-to-one)
- **Imaging**: id: uuid, code: string, patient: ref Patient, fullName: string, type: string, status: enum, visitId: ref Visit, requestedBy: string, requestedByFullName: string, requestedOn: datetime, completedOn: datetime, canceledOn: datetime, notes: string, createdAt: datetime, updatedAt: datetime
  - patient -> Patient (many-to-one)
  - visitId -> Visit (many-to-one)
- **Incident**: id: uuid, code: string, date: date, department: string, category: string, categoryItem: string, description: string, status: enum, reportedBy: string, reportedOn: datetime, resolvedOn: datetime, patient: ref Patient, createdAt: datetime, updatedAt: datetime
  - patient -> Patient (many-to-one)

## Contracts
- Contract `couchdb-live-sync` [event] ['patients', 'scheduling', 'labs', 'medications', 'imagings', 'incidents'] -> CouchDB (P, A, T, -, R, 0, 6, ,,  , S, C, H, -, R, 0, 4, ,,  , S, C, H, -, R, 0, 5, ,,  , S, C, H, -, R, 0, 6)
  - idempotency: every save keeps client UUID and stamps createdAt/updatedAt; CouchDB rev gives optimistic concurrency (NF02, NF05)
  - on_failure: PouchDB live-sync retries replication; conflicts resolve via rev, deletes propagate (SCH-R06)
- Contract `patient-registration` [http] patients -> CouchDB (P, A, T, -, R, 0, 1, ,,  , P, A, T, -, R, 0, 2, ,,  , P, A, T, -, R, 0, 3, ,,  , P, A, T, -, R, 0, 4, ,,  , P, A, T, -, R, 0, 5, ,,  , P, A, T, -, R, 1, 4)
  - idempotency: new patient requires givenName and validates demographics before save (PAT-R01..PAT-R04)
- Contract `clinical-request-lifecycle` [http] ['labs', 'medications', 'imagings'] -> patients (L, A, B, -, R, 0, 1, ,,  , L, A, B, -, R, 0, 2, ,,  , L, A, B, -, R, 0, 3, ,,  , L, A, B, -, R, 0, 4, ,,  , M, E, D, -, R, 0, 1, ,,  , M, E, D, -, R, 0, 2, ,,  , M, E, D, -, R, 0, 6, ,,  , I, M, G, -, R, 0, 1, ,,  , I, M, G, -, R, 0, 3, ,,  , I, M, G, -, R, 0, 4)
  - idempotency: requests stamp requester and lifecycle timestamps; completed medication becomes read-only (MED-R06, MED-R07)
- Contract `incident-reporting` [http] incidents -> patients (I, N, C, -, R, 0, 1, ,,  , I, N, C, -, R, 0, 2, ,,  , I, N, C, -, R, 0, 3, ,,  , I, N, C, -, R, 0, 5, ,,  , I, N, C, -, R, 0, 6)
  - idempotency: incident date cannot be future; report gets generated I-<shortid> code (INC-R02, INC-R03)
- Contract `appointment-scheduling` [http] scheduling -> patients (S, C, H, -, R, 0, 1, ,,  , S, C, H, -, R, 0, 2, ,,  , S, C, H, -, R, 0, 3, ,,  , S, C, H, -, R, 0, 4, ,,  , S, C, H, -, R, 0, 8)
  - idempotency: endDateTime must not precede startDateTime; appointments are patient-linked documents (SCH-R01, SCH-R02, SCH-R03)

---
Gate status: OK
