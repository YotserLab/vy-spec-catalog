# Spec (generated; do not edit)

**Client-side form engine (@formio/js) that renders JSON form schemas as webforms or wizards, validates input, manages drafts and submits submissions to a Form.io-compatible API.**  (size M)

**Users:** form_end_user: Person filling a rendered form or wizard in the browser; form_builder: Developer or admin assembling and editing form JSON schemas with the builder UI; integrator: Developer embedding the SDK in an app and wiring providers, hooks and custom logic

**Scope:** form schema model: components tree, keys, types, validation and display settings; webform rendering lifecycle: data binding, conditions, calculations and clear-on-hide; validation engine and submit pipeline with server error mapping; draft autosave and restore for authenticated users; wizard page navigation with per-page validation gating; form builder editing of the JSON schema

**Out of scope:** the formio-server API implementation, authentication and project management; premium components, PDF server rendering and e-signature packages; theme/template packages (@formio/bootstrap and friends); server-side custom validation and action execution

## forms (FRM) - JSON form schema model rendered by the SDK — component tree with keys, types, validation rules, conditions, calculations and display settings.
- **FormSchema**: id, title, name, display, components, settings, action, properties
- **Component**: key, type, input, label, hidden, clearOnHide, calculateValue, defaultValue, persistent, validate, validateOn, customConditional, logic, allowMultipleMasks, tableView
- `FRM-R01` A form schema is a JSON document with a components tree; every component must have a unique key within the form, used to derive its data path.
- `FRM-R02` Component types are registered in a static Components registry (~40 built-ins covering textfield, select, checkbox, file, datagrid, editgrid, form, panel, table and layout components); unknown types render as unknown placeholders.
- `FRM-R03` Each input component carries a validate block supporting required, pattern, minLength, maxLength, min, max, step, mask, multiple and custom rules, plus validateOn controlling when checks run (change, blur or submit).
- `FRM-R04` Components can be conditionally hidden via customConditional JavaScript or the logic engine; hidden components are skipped during validation unless validateWhenHidden is set.
- `FRM-R05` clearOnHide defaults to true for components authored before the flag existed; when a component becomes hidden its value is cleared from the data model.
- `FRM-R06` calculateValue and defaultValue run on data changes; calculated values are suppressed when the component is read-only or allowCalculateOverride semantics apply per component settings.
- `FRM-R07` The logic engine evaluates trigger/actions (such as setValue and hidden) against changed data rows; actions are applied through the same value pipeline as user input.
- `FRM-R08` Components flagged persistent client-only have their values stripped from the submission payload on submit.
- `FRM-R09` Nested data structures (datagrid rows, editgrid tables, nested forms, data maps) address child components by row context; each row validates independently.
- `FRM-R10` A component configured read-only renders without input and is forced valid during validation; a form-level readOnly option makes the whole webform non-editable.
- `FRM-R11` File components support storage backends url, indexeddb, s3, azure, googledrive and base64, plus uploadOnly mode and multiple-file mode.
- `FRM-R12` A file upload is rejected when another file with the same original name is already uploaded or in progress for that component.
- `FRM-R13` Display settings control how values render (table, list, labels) independently of the input widget; PDF display is a separate render path reusing component classes.

**Stories:**
- `FRM-UC01` [P1] End user fills a simple webform (FRM-R01, FRM-R02, FRM-R03)
  - Given a form schema with textfield and select components, when the user types values, then data is bound by component key paths
  - Given a required field left empty, when submit is attempted, then validation errors are shown and submission is blocked
- `FRM-UC02` [P1] Builder toggles a conditional section (FRM-R04, FRM-R05, FRM-R07)
  - Given a panel hidden by a condition on another field, when the condition turns false, then the panel hides and its values are cleared
  - Given validateWhenHidden set on a hidden required field, when submit runs, then the field still validates
- `FRM-UC03` [P2] User uploads files to a file component (FRM-R11, FRM-R12)
  - Given a file component with storage s3, when the user picks two files with different names, then both upload through the configured provider
  - Given a file named report.pdf already uploaded, when the user adds another report.pdf, then it is rejected as a duplicate name

## submissions (SUB) - Webform submission lifecycle — data assembly, validation gate, submit pipeline, draft autosave, server error mapping and submission metadata.
- **Submission**: data, state, _id, owner, metadata, _vnote
- **SubmissionMetadata**: timezone, offset, origin, referrer, browserName, userAgent, pathName, onLine, language
- States Submission: draft -> submitted ; submitted persists via API
- `SUB-R01` Submitting assembles submission.data from component values, stamps metadata (timezone, offset, origin, referrer, userAgent, language) and defaults state to 'submitted'.
- `SUB-R02` Before persisting, the webform runs full validation with dirty=true and process='submit'; any errors or rejected beforeSubmit hook results abort the submit.
- `SUB-R03` A customValidation hook may reject the submission with an error list; string errors are normalized to message objects before rejection.
- `SUB-R04` If the form JSON declares an action URL, submit posts the submission to that URL using PUT when the submission already has an _id contained in the action URL, otherwise POST.
- `SUB-R05` Without an action URL, the webform calls formio.saveSubmission (or saveAction when an actionUrl is configured); nosubmit forms resolve locally without persisting.
- `SUB-R06` A read-only form never submits: submitForm resolves immediately with saved=false.
- `SUB-R07` Components with persistent 'client-only' are removed from submission.data at submit time; _vnote is propagated into referenced nested forms.
- `SUB-R08` Draft autosave is enabled per form; changes are throttled by saveDraftThrottle, each save stores state 'draft' via saveSubmission, and the returned _id is kept so later saves update the same draft.
- `SUB-R09` Draft restore loads the latest draft submission for the authenticated user (sorted -created) and reapplies it unless skipDraftRestore is set; errors emit restoreDraftError.
- `SUB-R10` Server-side validation errors returned in error.details are mapped onto components by path and stored as serverErrors with fromServer=true; a string error becomes a single server error.
- `SUB-R11` Canceling a pristine form resets values and returns to the initial state; canceling a dirty form asks for confirmation unless noconfirm is passed.
- `SUB-R12` Submission events emitted are submit (with submission and saved flag) and submitDone on success, submitError on failure, plus saveDraft events for draft lifecycle.

**Stories:**
- `SUB-UC01` [P1] End user submits a valid form (SUB-R01, SUB-R02, SUB-R05, SUB-R12)
  - Given a valid filled form, when the user clicks submit, then submission.data plus metadata is sent via saveSubmission and submitDone fires
  - Given a form with a failing required field, when submit runs, then validation errors block the submit and submitError semantics apply
- `SUB-UC02` [P1] Authenticated user gets draft autosave and restore (SUB-R08, SUB-R09)
  - Given draftEnabled and an authenticated user, when the user edits fields, then throttled saves persist state 'draft' under the same _id
  - Given a previous draft exists, when the form loads, then the latest draft is restored into the form
- `SUB-UC03` [P2] Server rejects a submission with field errors (SUB-R10)
  - Given the API returns error.details with paths, when the submit fails, then each component shows its server error inline
- `SUB-UC04` [P2] Integrator wires custom validation and action URL (SUB-R03, SUB-R04)
  - Given a customValidation hook returning errors, when submit runs, then the submission is rejected with those errors
  - Given the form has an action URL and submission._id, when submit runs, then a PUT is issued to the action URL instead of saveSubmission

## wizard (WIZ) - Wizard display mode that splits a form into pages, validates the current page before advancing and tracks the furthest reachable page.
- **WizardForm**: pages, page, enabledIndex, submission, component
- States WizardForm: page 0 -> page n -> submitted ; cancel resets to page 0
- `WIZ-R01` A wizard form is a Webform subclass with display 'wizard'; its pages are derived from panel/form components in the schema, and nested wizards are supported.
- `WIZ-R02` Advancing via nextPage validates only the current page's components (dirty=true); navigation is allowed when the current page has zero errors even if other pages have errors.
- `WIZ-R03` Once the form has been submitted at least once, next-page validation switches to validating the whole form data instead of only the current page.
- `WIZ-R04` enabledIndex tracks the furthest page the user has legitimately reached; jumping to pages beyond enabledIndex is blocked unless readOnly or editMode is active.
- `WIZ-R05` In readOnly or editMode, page validation is skipped entirely and enabledIndex defaults to the last page so all pages are reachable.
- `WIZ-R06` Page navigation can be redirected by conditional logic: a component's nextPage action overrides the default sequential next page.
- `WIZ-R07` Each page is itself a Form instance whose submission data is namespaced; the wizard aggregates page data into the root submission.
- `WIZ-R08` prevPage navigates backward without validation; cancel on a pristine wizard resets to page 0 and clears dirty state.
- `WIZ-R09` The wizard exposes lifecycle events nextPage and prevPage carrying the current page index and submission.
- `WIZ-R10` The last page's next button becomes the submit action, which runs the standard Webform submit pipeline.

**Stories:**
- `WIZ-UC01` [P1] User progresses through a multi-page wizard (WIZ-R01, WIZ-R02, WIZ-R04)
  - Given page 1 has a required empty field, when the user clicks next, then validation errors show and the page does not advance
  - Given page 1 is valid, when the user clicks next, then page 2 shows and enabledIndex becomes 1
- `WIZ-UC02` [P1] User reviews the wizard read-only (WIZ-R05)
  - Given a wizard in readOnly mode, when the user navigates pages, then no validation runs and every page is reachable
- `WIZ-UC03` [P2] Conditional logic jumps the user to a specific page (WIZ-R06)
  - Given a nextPage action configured on a component, when its condition evaluates true, then nextPage jumps to the configured page instead of the sequential one

## builder (BLD) - Form builder that edits the JSON form schema visually — drag/drop components, per-component property forms and schema serialization.
- **BuilderState**: form, selectedComponent, components, webform
- **ComponentPropertyForm**: schema, key, type, validate, properties
- `BLD-R01` The builder edits a live Webform instance; setForm replaces the schema and rebuilds components while preserving builder-managed state.
- `BLD-R02` Components are added from a palette of registered component types; each type pairs a renderer class with a .form.js property schema that drives the edit dialog.
- `BLD-R03` Every component gets a generated key on creation; components that already carry a key (e.g. custom components) are not re-keyed.
- `BLD-R04` Components marked as not allowed as siblings or single-instance types are rejected when a duplicate would be created.
- `BLD-R05` The builder emits change events as components are added, removed, reordered or edited so integrators can persist the schema.
- `BLD-R06` Saving serializes the webform schema (form JSON minus runtime fields) which integrators send to the Form.io API via saveForm.
- `BLD-R07` Builder mode renders validation errors differently and allows editing normally-invalid configurations that the renderer would reject at runtime.
- `BLD-R08` Nested structures (datagrid, editgrid, nested forms, tables) are edited through their own builder contexts; columns in tabular components can themselves be reordered or edited.
- `BLD-R09` The builder supports both 'form' (single page) and 'wizard' displays, mapping display choice onto the schema.
- `BLD-R10` Custom components registered through the Components registry appear in the palette alongside built-ins.

**Stories:**
- `BLD-UC01` [P1] Builder assembles a form from the palette (BLD-R01, BLD-R02, BLD-R03)
  - Given an empty builder, when the user drags a textfield and a select into the canvas, then both components render with generated keys
  - Given a component selected, when the user edits its label in the property form, then the live webform updates
- `BLD-UC02` [P1] Builder saves the finished schema (BLD-R05, BLD-R06)
  - Given a built form, when the builder change events fire, then the serialized schema can be saved to the Form.io API
- `BLD-UC03` [P2] Builder prevents invalid component trees (BLD-R04)
  - Given a single-instance component already on the canvas, when the user tries to add another, then the addition is rejected

## Non-functional
- `NF01` The SDK runs entirely in the browser (or embed iframe) and persists nothing itself; all persistence goes through the configured Formio instance API or pluggable storage providers.
- `NF02` Component keys inside a form must be unique; the renderer addresses components by key-derived paths.
- `NF03` Submission state is one of draft or submitted; read-only forms resolve submit immediately without persisting.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 90732a2 of formio/formio.js main (package @formio/js 5.7.0); the repo is the client SDK, not the formio-server.
- `A02` Validation rules are executed by the @formio/core process engine; this spec describes their observable semantics, not processor internals.
- `A03` File storage providers (url, s3, azure, googledrive, indexeddb, base64) are described at contract level only.

## Constraints
- **team**: Form.io Inc. core team plus open-source community contributors
- **deadline**: na: continuously released client SDK, no fixed deadline
- **budget_monthly**: na: open-source SDK funded by Form.io Inc., no tracked budget
- **infra_allowed**: ['Browser JavaScript runtime (ES modules, CJS and UMD bundles via webpack/gulp)', 'TypeScript 5.3 typings for integrators', 'REST calls to a Form.io-compatible server API', 'Pluggable file storage: url, s3, azure, googledrive, indexeddb, base64', 'Node.js usage for server-side rendering/tests']
- **infra_forbidden**: ['direct database access from the SDK', 'server-side persistence of form state']

## Technical plan
- **language**: JavaScript with TypeScript 5.3 typings; source in src/, bundles via webpack + gulp
- **runtime**: Browser-first; also usable in Node for SSR/tests; no server component
- **core_engine**: @formio/core JSON processor engine for validation and logic evaluation
- **persistence**: None in the SDK; submissions go through the Form.io-compatible REST API or declared action URLs (see NF01)
- **storage**: Pluggable file providers: url, s3, azure, googledrive, indexeddb, base64
- **distribution**: @formio/js 5.7.0 published as CJS/ESM/UMD bundles
- `D01` One generic schema-driven renderer interprets the JSON components tree for both webform and wizard
  - because: Form definitions are data; a single renderer with a component registry covers ~40 built-in types without codegen (see FRM-R02)
  - rejected: Per-type generated form code - cannot support runtime schema editing by the builder
  - accepted_loss: Complexity concentrated in the component registry and path-addressing logic
  - revisit_when: Custom component types outgrow the registry extension points
- `D02` The SDK persists nothing itself; all state flows through the configured Form.io API or action URLs
  - because: Keeps the library embeddable anywhere and pushes tenancy, auth and audit to the server (see NF01)
  - rejected: Bundling a local storage/database - duplicates server concerns and breaks multi-tenant deployments
  - accepted_loss: Offline-first forms are impossible without an integrator-provided provider
  - revisit_when: Demand for offline-capable forms justifies a pluggable offline store
- `D03` Validation semantics are delegated to the @formio/core process engine
  - because: The same processor powers server-side validation, keeping client and server rules aligned (see A02)
  - rejected: A bespoke client-only validator - rule drift between client and server
  - accepted_loss: Processor internals are opaque to this spec; only observable semantics are contracted
  - revisit_when: The processor package is replaced or its license changes
- `D04` File uploads go through pluggable storage providers selected per deployment
  - because: Deployments differ in storage (S3, Azure, Drive, browser IndexedDB, inline base64) and the SDK cannot assume one (see FRM-R11)
  - rejected: Single hard-coded upload endpoint - breaks non-Form.io storage integrations
  - accepted_loss: Each provider needs its own auth and failure handling path
  - revisit_when: A dominant provider emerges that could replace the abstraction

## Data model
- **FormSchema**: id: string, title: string, name: string, display: string, components: json tree, settings: json, action: string, properties: json
  - components -> Component (one-to-many)
  - id -> WizardForm (one-to-one)
- **Component**: key: string unique, type: string, input: bool, label: string, hidden: bool, clearOnHide: bool, calculateValue: bool, defaultValue: variant, persistent: string, validate: json, validateOn: string, customConditional: string, logic: json, allowMultipleMasks: bool, tableView: bool
  - components -> Component (one-to-many)
- **Submission**: data: json, state: enum(draft|submitted), _id: string, owner: string, metadata: json, _vnote: string
  - metadata -> SubmissionMetadata (one-to-one)
- **SubmissionMetadata**: timezone: string, offset: int, origin: string, referrer: string, browserName: string, userAgent: string, pathName: string, onLine: bool, language: string
  - submission_id -> Submission (many-to-one)
- **WizardForm**: pages: list, page: int, enabledIndex: int, submission: object, component: object
  - form_id -> FormSchema (one-to-one)
  - pages -> Component (one-to-many)
  - submission -> Submission (one-to-one)
- **BuilderState**: form: object, selectedComponent: object, components: list, webform: object
  - form -> FormSchema (one-to-one)
  - selectedComponent -> Component (many-to-one)
- **ComponentPropertyForm**: schema: json, key: string, type: string, validate: json, properties: json
  - type -> Component (many-to-one)

## Contracts
- Contract `submission_save` [http] submissions -> Form.io server API (SUB-R05, SUB-R08, SUB-R10)
  - idempotency: Draft autosave reuses the returned _id; repeated saves update the same draft row (SUB-R08)
  - on_failure: Server validation errors map back onto components by path; submitError fires and data is retained client-side
- Contract `action_url_submit` [http] submissions -> integrator-defined endpoint (SUB-R03, SUB-R04, SUB-R12)
  - idempotency: PUT vs POST is chosen by whether the submission _id already appears in the action URL (SUB-R04)
  - on_failure: Submit failure emits submitError; integrator hooks can intercept beforeSubmit to abort
- Contract `draft_restore` [http] submissions -> Form.io server API (SUB-R09)
  - idempotency: Restore reads the latest draft sorted -created for the authenticated owner; read-only, no writes
  - on_failure: Restore errors emit restoreDraftError and the form starts empty
- Contract `file_upload_storage` [http] forms -> S3 storage -> Azure Blob storage -> Google Drive -> IndexedDB -> url storage (FRM-R11, FRM-R12)
  - idempotency: Duplicate original filenames within a component are rejected before upload (FRM-R12)
  - on_failure: Upload errors surface on the file component; in-flight duplicates are blocked
- Contract `schema_save_from_builder` [http] builder -> Form.io server API (BLD-R05, BLD-R06, BLD-R09)
  - idempotency: Builder serializes form JSON minus runtime fields; integrators persist via saveForm
  - on_failure: Change events let integrators retry or discard the edited schema

---
Gate status: OK
