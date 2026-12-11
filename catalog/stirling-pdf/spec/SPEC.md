# Spec (generated; do not edit)

**Self-hosted PDF toolbox that exposes ~100 stateless PDF tools over REST and a web UI: merge, split, convert, OCR, sign, redact and run multi-step pipelines on uploaded files.**  (size L)

**Users:** user: Person using the web UI or desktop app to run PDF tools on their files; api_client: External system calling the REST endpoints, including pipelines and watched folders; admin: Operator who configures the Stirling-PDF instance (limits, security flags, integrations)

**Scope:** Stateless PDF tool endpoints under /api/v1 organized by tool family (general, security, converters, misc, form, filters); Async job execution with progress polling via ?async=true and /api/v1/general/job/{id}; Page-level operations: merge, split variants, rotate, crop, scale, rearrange, stamp, compress; Conversions between PDF and office documents, images, ebooks, HTML, Markdown, SVG and websites; Security operations: passwords and permissions, digital signatures, timestamping, redaction, sanitize, watermark, verification; Multi-step batch pipelines over file sets, including directory (watched folder) processing; Instance configuration via settings.yml / environment variables and UI data endpoints

**Out of scope:** SaaS billing, wallet, plans and account provisioning (proprietary/saas layers); User accounts, login UI flows and SSO details beyond the security flags that gate endpoints; Frontend screen design, editor canvas and desktop (Tauri) shell behavior; The Python AI engine's reasoning internals (it only orchestrates calls back to these endpoints); MCP server protocol details beyond noting it exists in proprietary layers

## api (API) - HTTP surface for PDF tools — multipart upload, sync/async execution, file and zip responses, ProblemDetail errors, upload limits and temp file lifecycle.
- **Job**: id, tool, owner, status, progress, result, error, createdAt
- **InputFile**: filename, size, contentType, storagePath
- States Job: queued -> running -> completed | failed
- `API-R01` Tool endpoints accept multipart/form-data uploads carrying one or more files plus operation parameters as form fields; endpoints are grouped under /api/v1 by tool family.
- `API-R02` A request with ?async=true is handed to the job executor which may queue, retry with exponential back-off and enforce a timeout; without async the call runs synchronously.
- `API-R03` Async job progress is tracked in the task manager and polled via GET /api/v1/general/job/{id}.
- `API-R04` An operation producing a single output file responds with that file directly; multiple outputs are packaged into a zip archive.
- `API-R05` All errors are returned as RFC 7807 ProblemDetail JSON with type, localized title and HTTP status; each failure category maps to a fixed status.
- `API-R06` Wrong or missing password on a protected input maps to HTTP 400; compliance failures and unrepairable PDFs map to 422; missing external binaries map to 503.
- `API-R07` Upload size is bounded by one limit applied to both multipart max-file-size and max-request-size, default 2000MB, configured by settings.yml, SYSTEM_MAXFILESIZE/SYSTEMFILEUPLOADLIMIT or SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE with the Spring property taking precedence.
- `API-R08` Inputs and intermediates are managed temp files tracked by a temp file manager, deleted once the response is built and periodically swept by age.
- `API-R09` Client-supplied filenames are sanitized (path components removed) before being used to name outputs.
- `API-R10` Every tool declares its arity (single/multi input and output) and accepted file extensions as metadata consumed by the UI, pipelines and OpenAPI docs.

**Stories:**
- `API-UC01` [P1] User runs a PDF tool synchronously and downloads the result (API-R01, API-R04, API-R08)
  - Given a valid PDF upload to a merge endpoint, when the call succeeds, then the response body is the merged PDF file
  - Given a tool producing three outputs, when the call succeeds, then the response is a zip containing the three files
- `API-UC02` [P1] Client submits a long-running tool as an async job and polls progress (API-R02, API-R03)
  - Given ?async=true on a heavy operation, when the job is accepted, then a job id is returned and progress is available at /api/v1/general/job/{id}
  - Given an async job that fails, when polled, then the job reports a failed status with the error
- `API-UC03` [P1] Client sends an invalid or oversized upload and receives a structured error (API-R05, API-R06, API-R07)
  - Given a non-PDF file to a PDF-only endpoint, when processed, then a ProblemDetail error with a 4xx status is returned
  - Given an upload above the configured limit, when the request arrives, then it is rejected with MaxUploadSizeExceeded mapped to a ProblemDetail response
- `API-UC04` [P2] Pipeline caller chains operations through the same endpoint surface (API-R01, API-R10)
  - Given a pipeline step naming an operation with invalid parameters, when validated, then the step is rejected as an invalid operation

## operations (OPS) - Stateless page-level PDF manipulation tools — merge, split variants, rotate, crop, scale, rearrange, stamp, compress and metadata.
- **PdfDocument**: pageCount, metadata, outlines, acroForm, signatures, permissions
- **PageRange**: start, end
- **OutputFile**: filename, pageCount, size
- `OPS-R01` Merge accepts two or more PDF inputs and produces a single document, carrying over outlines/bookmarks, document metadata and form fields where possible.
- `OPS-R02` Split variants (by ranges, size, chapters, sections, every page) accept a single PDF and emit one output file per resulting part.
- `OPS-R03` Single-document manipulation tools (rotate, crop, scale pages, rearrange, blank pages, to-single-page, multi-page layout, booklet imposition, poster) require exactly one PDF input.
- `OPS-R04` When security.blockSignedPdfEdits is enabled, operations that would modify a signed PDF are refused.
- `OPS-R05` Tools that receive password-protected inputs prepare them for processing (credentials supplied per request or owner-password bypass per security.honorOwnerPasswords) and restore protection on the output when requested.
- `OPS-R06` Compress/optimize delegates to Ghostscript; a Ghostscript failure surfaces as HTTP 500 with a ghostscript error type.
- `OPS-R07` Flatten merges annotations and form fields into the page content stream so they are no longer editable or removable as objects.
- `OPS-R08` The metadata tool reads and writes document info and XMP metadata fields such as title, author, subject and keywords.
- `OPS-R09` Output filenames derive from the first input filename with an operation-specific suffix, sanitized of path components.
- `OPS-R10` Inputs that are not valid PDFs for a PDF-only tool are rejected with a client error before processing.
- `OPS-R11` Tools backed by external binaries (ffmpeg for video output, OCR engines) return HTTP 503 when the binary is not installed.
- `OPS-R12` Rearrangement tools accept an explicit page order or range expression and produce the pages in that order.

**Stories:**
- `OPS-UC01` [P1] User merges several PDFs into one ordered document (OPS-R01, OPS-R09)
  - Given three PDF uploads, when merge runs, then one PDF is returned containing pages of all three in upload order
  - Given merged inputs with outlines, when merge runs, then the output preserves the outline tree
- `OPS-UC02` [P1] User splits a PDF into per-chapter or per-range parts (OPS-R02, OPS-R10)
  - Given a 100-page PDF and a range expression, when split runs, then each part is returned (single file or zip)
  - Given a non-PDF upload, when split is called, then a client error is returned
- `OPS-UC03` [P1] User rotates, crops or reorders pages of a single PDF (OPS-R03, OPS-R12)
  - Given a single PDF and a rotation angle, when rotate runs, then every page is rotated in the output
  - Given two input files to a rotate endpoint, when called, then the request is rejected for wrong arity
- `OPS-UC04` [P2] User compresses a PDF via Ghostscript (OPS-R06, OPS-R11)
  - Given a PDF and Ghostscript installed, when compress runs, then a smaller optimized PDF is returned
  - Given Ghostscript missing, when compress runs, then HTTP 503 is returned
- `OPS-UC05` [P2] User flattens a form PDF before distribution (OPS-R07)
  - Given a PDF with fillable form fields, when flatten runs, then field values are baked into page content

## conversion (CONV) - Conversion endpoints between PDF and office documents, images, ebooks, HTML, Markdown, SVG, EML and websites.
- **ConversionRequest**: inputFile, sourceFormat, targetFormat, options
- **ConversionOutput**: filename, format, size
- `CONV-R01` Office-to-PDF accepts common office extensions and rejects anything else with HTTP 400 naming the unsupported format.
- `CONV-R02` Office documents are sanitized (embedded active content removed) before conversion when the format is sanitizable; legacy OLE2 binaries bypass the ZIP-based sanitizer.
- `CONV-R03` Office conversion is delegated to LibreOffice; when it is unavailable the endpoint returns HTTP 503 tool required.
- `CONV-R04` PDF-to-office, PDF-to-image, PDF-to-epub, PDF-to-html, PDF-to-excel and PDF-to-video each produce the corresponding format via dedicated engines.
- `CONV-R05` HTML-to-PDF, Markdown-to-PDF, SVG-to-PDF and website-to-PDF convert markup to PDF through dedicated renderers.
- `CONV-R06` EML-to-PDF parses email files including attachments through a dedicated mail parser.
- `CONV-R07` Ebook-to-PDF and PDF-to-epub go through ebook conversion; PDF-to-video requires ffmpeg and returns 503 without it.
- `CONV-R08` Table/CSV extraction reads tabular regions out of PDF documents into CSV.
- `CONV-R09` A source extension not supported for the requested direction is rejected with HTTP 400 listing the offending extension.
- `CONV-R10` Conversion outputs keep the source basename with the target extension, sanitized of path components.

**Stories:**
- `CONV-UC01` [P1] User converts a DOCX to PDF (CONV-R01, CONV-R02, CONV-R03, CONV-R10)
  - Given a .docx upload, when office-to-PDF runs, then a PDF with the same basename is returned
  - Given a .xyz upload, when office-to-PDF runs, then HTTP 400 unsupportedOfficeFormat is returned
- `CONV-UC02` [P1] User converts a PDF to images or EPUB (CONV-R04)
  - Given a multi-page PDF and image format PNG, when PDF-to-image runs, then one image per page is produced
  - Given a PDF and target epub, when PDF-to-epub runs, then an epub file is returned
- `CONV-UC03` [P2] User converts a website or Markdown file to PDF (CONV-R05)
  - Given a URL, when website-to-PDF runs, then a PDF rendering of the page is returned
  - Given a .md file, when markdown-to-PDF runs, then a formatted PDF is returned
- `CONV-UC04` [P2] User extracts tables from a PDF as CSV (CONV-R08)
  - Given a PDF containing tables, when extract-CSV runs, then CSV text of the tables is returned

## security (SEC) - PDF protection and trust operations — passwords and permissions, digital signatures, timestamping, redaction, sanitize, watermark, compliance and verification.
- **PdfSignature**: signerName, signingTime, isValid, reason, coverage, digestAlgorithm
- **RedactionArea**: page, coordinates, matchedText
- **PermissionSet**: canPrint, canCopy, canModify, canAnnotate
- States PdfSignature: valid -> invalid | unknown ; trusted -> untrusted (revocation or trust-store change)
- `SEC-R01` Adding a password creates a standard protection policy with separate user (open) and owner (full control) passwords plus explicit permission bits for print, copy, modify and annotate.
- `SEC-R02` The owner password grants full permissions; the user password only opens the document, per standard PDF encryption semantics.
- `SEC-R03` Removing or changing a password requires the current password; a wrong password fails with HTTP 400 pdf password error.
- `SEC-R04` Digital signing uses an uploaded certificate (P12/PFX) or a hardware token via PKCS#11; optional RFC 3161 timestamping embeds a trusted timestamp.
- `SEC-R05` Signature validation reports per-signature results including signer identity, signing time, validity, reason and byte-range coverage.
- `SEC-R06` Removing a signature deletes its signature field and byte range; doing so invalidates coverage of any remaining signatures per PDF rules.
- `SEC-R07` Manual redaction removes content permanently — redaction areas are applied by actually deleting underlying text/images, not by painting over them; automatic redaction matches text patterns across the document.
- `SEC-R08` Sanitize strips JavaScript, embedded files, hidden layers and other active or hidden content so the PDF carries no executable payload.
- `SEC-R09` Watermark stamps text or image content at a configured position, rotation, opacity and optional page range onto the output.
- `SEC-R10` PDF verification checks document structure and reports problems such as damaged xref tables, required password or JavaScript presence.
- `SEC-R11` Compliance validation checks conformance (e.g. PDF/A, PDF/UA) and returns HTTP 422 when requirements are not met.
- `SEC-R12` Hardware-signing endpoints enumerate PKCS#11 tokens, list their certificates and report signing capabilities before signing.

**Stories:**
- `SEC-UC01` [P1] User password-protects a PDF restricting printing and editing (SEC-R01, SEC-R02, SEC-R03)
  - Given a PDF and a user password with print disabled, when add-password runs, then the output requires the password to open and blocks printing
  - Given the owner password, when supplied, then all permissions are granted
  - Given a wrong current password on remove, when called, then HTTP 400 is returned
- `SEC-UC02` [P1] User signs a PDF with a certificate and timestamps it (SEC-R04, SEC-R05)
  - Given a P12 certificate and a PDF, when cert-sign runs, then the output carries a signature field covering the document bytes
  - Given timestamping enabled, when signing completes, then an RFC 3161 timestamp token is embedded
- `SEC-UC03` [P1] User validates signatures on a received PDF (SEC-R05, SEC-R06)
  - Given a signed PDF, when validate-signature runs, then each signature reports valid/invalid with signer details
  - Given a signature whose digest was altered, when validated, then it reports invalid
- `SEC-UC04` [P1] User permanently redacts sensitive text from a PDF (SEC-R07)
  - Given a PDF and a pattern matching personal data, when auto-redact runs, then matching text is removed from content and cannot be recovered by text selection
  - Given manual redaction areas, when redact runs, then the covered content is deleted, not overlaid
- `SEC-UC05` [P2] User sanitizes a PDF received from an untrusted source (SEC-R08, SEC-R10)
  - Given a PDF containing JavaScript and embedded files, when sanitize runs, then the output has no active content
  - Given a damaged PDF, when verify runs, then structural problems are reported

## pipeline (PIPE) - Batch processing pipelines — an ordered list of PDF operations applied to file sets, plus watched-folder directory processing.
- **PipelineConfig**: operations
- **PipelineOperation**: operation, parameters
- **PipelineResult**: outputFiles, tempFiles, errors, filtersApplied
- `PIPE-R01` A pipeline is an ordered list of operations executed sequentially; the outputs of each step become the inputs of the next.
- `PIPE-R02` Each step is dispatched through the same internal API as tool endpoints and is validated against tool metadata — an unknown operation or invalid parameters reject the run.
- `PIPE-R03` Non-multi-input operations run once per input file; files whose extension is not in the operation's accepted input types are skipped and recorded as errors.
- `PIPE-R04` Multi-input operations (merge, filters and similar) consume every file matching their accepted extensions in a single call.
- `PIPE-R05` Filter operations that yield empty output drop that file from the pipeline and mark the run as having applied filters.
- `PIPE-R06` A pipeline may have at most policies.maxSteps operations and each step at most policies.maxFilesPerStep files; exceeding either returns HTTP 400 naming the setting to raise; zero or negative is unlimited.
- `PIPE-R07` One pipeline execution maps to a single automation run id so downstream usage accounting groups all steps of the run together.
- `PIPE-R08` A single output file is returned raw; multiple outputs are zipped with collision-free entry names of the form "name (n).ext".
- `PIPE-R09` Directory processing watches a configured folder and runs pipelines on new files, honoring allowed extension filters, a quiet-period settle time and file-readiness checks before processing.
- `PIPE-R10` Pipeline endpoints are disabled in desktop/Tauri mode (conditional on STIRLING_PDF_TAURI_MODE).

**Stories:**
- `PIPE-UC01` [P1] User chains compress then merge across a set of PDFs (PIPE-R01, PIPE-R03, PIPE-R08)
  - Given a config [compress, merge], when handleData runs on three PDFs, then each file is compressed then all compressed outputs are merged into one result
  - Given a file with an extension no step accepts, when the pipeline runs, then that file is skipped and an error is logged
- `PIPE-UC02` [P1] User runs a pipeline that exceeds configured limits (PIPE-R06)
  - Given maxSteps 50 and a config with 51 operations, when submitted, then HTTP 400 explains the limit and the setting to raise
  - Given maxFilesPerStep 0, when a step receives any number of files, then no file-count limit applies
- `PIPE-UC03` [P2] Admin watches a folder and pipelines whatever lands there (PIPE-R09)
  - Given a watched folder with allowed extensions [pdf], when a new PDF finishes writing, then the configured pipeline runs on it
  - Given a file still being written, when the quiet period has not elapsed, then processing waits
- `PIPE-UC04` [P2] Pipeline applies a filter step that removes unwanted files (PIPE-R04, PIPE-R05)
  - Given a filter step and inputs where one produces empty output, when the step runs, then that file is excluded from later steps

## config (CFG) - Instance configuration — settings.yml and environment variables, security flags, endpoint toggles, temp file management and UI data endpoints.
- **AppSettings**: fileUploadLimit, tempFileManagement, security, endpoints, policies, ui
- **UiData**: footerInfo, homeData, licenses, toolForms, pipelineConfig
- `CFG-R01` Configuration is layered — defaults are overridden by settings.yml and STIRLING_*/SYSTEM_* environment variables; SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE takes precedence for upload limits.
- `CFG-R02` Security flags gate access - security.enableLogin turns on authentication, loginMethod selects all/normal/oauth2/saml2, and initialLogin provides first-boot credentials.
- `CFG-R03` security.honorOwnerPasswords (default true) controls whether owner-password-protected PDFs can be processed without supplying the owner password.
- `CFG-R04` security.blockSignedPdfEdits (default false) blocks operations that would modify signed PDFs when enabled.
- `CFG-R05` Temporary files live under a configurable directory and prefix and are deleted once older than a configurable max age; a periodic sweep removes stale files.
- `CFG-R06` UI data endpoints serve footer info, home page data, third-party licenses, per-tool form configuration (OCR, sign, pipeline) to the frontend.
- `CFG-R07` Individual tool endpoints can be enabled or disabled through endpoint configuration without code changes.
- `CFG-R08` autoPipeline and policies settings allow unattended folder/policy runs with a configurable run expiry in minutes.
- `CFG-R09` Metrics collection and WAU tracking are optional features controlled by their own settings blocks.
- `CFG-R10` Cluster and second-level cache settings exist to support multi-instance deployments.

**Stories:**
- `CFG-UC01` [P1] Admin raises the upload limit via environment variable (CFG-R01)
  - Given SYSTEM_MAXFILESIZE=5GB, when the app starts, then multipart limits accept files up to 5GB
  - Given SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE set, when both are present, then the Spring property wins
- `CFG-UC02` [P1] Admin enables login and restricts sign-in method (CFG-R02)
  - Given security.enableLogin true and loginMethod oauth2, when a user tries password login, then only the OAuth2 flow is offered
- `CFG-UC03` [P2] Admin disables a tool endpoint instance-wide (CFG-R07)
  - Given an endpoint disabled in configuration, when its path is called, then it is not served
- `CFG-UC04` [P2] Frontend loads tool forms and footer data (CFG-R06)
  - Given the UI loads, when it requests /api/v1/ui-data endpoints, then tool forms, licenses and footer info are returned

## Non-functional
- `NF01` The system stores no document state between requests; every tool call uploads its inputs and returns output files, intermediates live only in managed temp files deleted after the response.
- `NF02` All API errors are returned as RFC 7807 ProblemDetail JSON bodies with a machine-readable type, localized title and HTTP status.
- `NF03` Upload size is bounded by a single limit applied to both per-file and per-request multipart limits, defaulting to 2000MB.
- `NF04` Pipeline runs are bounded by configurable policies (maxSteps default 50, maxFilesPerStep default 10000); zero or negative means unlimited.
- `NF05` Tool endpoints declare their input/output arity and accepted file extensions as metadata so the UI, pipelines and API docs share one source of truth.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d685593 on main; coverage focuses on the core (app/core + app/common) REST API surface, not proprietary/saas modules.
- `A02` Single-user/self-hosted semantics are assumed for the OSS build; multi-user tenancy lives in proprietary layers outside this spec.
- `A03` Password-protected inputs are assumed to be handled via per-request credentials or owner-password bypass per security.honorOwnerPasswords, not stored sessions.

## Constraints
- **team**: Community-driven OSS project maintained by Stirling-Tools volunteers; no paid delivery team
- **deadline**: na: continuous-release self-hosted product, not deadline-bound
- **budget_monthly**: na: no recurring budget; deployment is a single container plus optional binaries
- **infra_allowed**: ['Single JVM Spring Boot process served as a Docker container', 'Embedded H2 file database in PostgreSQL mode by default', 'Optional custom JDBC database (PostgreSQL/MySQL) for multi-instance deployments', 'External CLI binaries: LibreOffice, Ghostscript, qpdf, ffmpeg, Tesseract OCR', 'S3-compatible object storage for the file-storage backend']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service mesh', 'mandatory external message broker']

## Technical plan
- **backend**: Spring Boot 4 REST API in Java (app/core + app/common), stateless request handling
- **frontend**: Vite + React + TypeScript SPA with Mantine UI, served as static assets
- **ai_engine**: Python FastAPI reasoning service (engine/) that plans and calls back into the REST API
- **persistence**: Embedded H2 file database in PostgreSQL mode; optional custom JDBC database
- **pdf_tooling**: External CLI binaries invoked per request: LibreOffice, Ghostscript, qpdf, ffmpeg, OCR engines
- **async_jobs**: In-process job executor with task-manager progress tracking and exponential back-off retry
- **deployment**: Single Docker container (fat/ultra-lite/embedded images) or docker compose stack
- `D01` Keep tool execution stateless: every call uploads its inputs and intermediates live only in managed temp files (NF01)
  - because: Self-hosted single-instance deployment under constraints.infra_forbidden forbids extra stateful infrastructure; statelessness makes retries and multi-instance scaling trivial
  - rejected: Persistent per-request document store; broker-backed pipeline engine
  - accepted_loss: No resume of interrupted tool calls; inputs re-uploaded per step
  - revisit_when: Cluster mode (CFG-R10) demands shared job state across instances
- `D02` Single JVM Spring Boot monolith exposing one REST surface instead of per-family services
  - because: constraints.team is a volunteer community; one deployable artifact minimizes operations burden
  - rejected: Microservices per tool family; service mesh
  - accepted_loss: All tool families share one process and one failure domain
  - revisit_when: A tool family needs isolated scaling or a different runtime
- `D03` Delegate heavy document work to external CLI binaries (LibreOffice, Ghostscript, qpdf, ffmpeg, OCR engines) instead of pure-Java libraries
  - because: Conversion fidelity and OCR quality of the reference tools; allowed by constraints.infra_allowed which lists these binaries
  - rejected: Pure-Java PDF and office engines; in-process converter rewrites
  - accepted_loss: Larger container image and per-request process spawn cost
  - revisit_when: Ultra-lite image size constraints make the bundled binaries prohibitive
- `D04` Run async jobs in an in-process executor polled over REST instead of a queue broker
  - because: Progress is polled, not pushed, and constraints.infra_forbidden rules out a mandatory broker for the default deployment
  - rejected: Kafka or RabbitMQ backed job queues
  - accepted_loss: Jobs do not survive a process restart
  - revisit_when: Multi-instance cluster deployments need durable job hand-off

## Data model
- **Job**: id: uuid, tool: string, owner: string, status: enum(queued,running,completed,failed), progress: int 0-100, result: file ref, error: string, createdAt: timestamp
- **InputFile**: filename: string, size: bytes, contentType: mime, storagePath: managed temp path
- **AppSettings**: fileUploadLimit: bytes, tempFileManagement: object, security: object, endpoints: map, policies: object, ui: object
- **UiData**: footerInfo: object, homeData: object, licenses: list, toolForms: map, pipelineConfig: object
- **ConversionRequest**: inputFile: InputFile ref, sourceFormat: string, targetFormat: string, options: map
  - inputFile -> InputFile (one-to-one)
- **ConversionOutput**: filename: string, format: string, size: bytes
- **PdfDocument**: pageCount: int, metadata: map, outlines: list, acroForm: object, signatures: list, permissions: PermissionSet ref
  - permissions -> PermissionSet (one-to-one)
- **PageRange**: start: int, end: int
- **OutputFile**: filename: string, pageCount: int, size: bytes
- **PipelineConfig**: operations: ordered list of PipelineOperation
  - operations -> PipelineOperation (one-to-many)
- **PipelineOperation**: operation: string tool id, parameters: map
- **PipelineResult**: outputFiles: list of OutputFile, tempFiles: list, errors: list, filtersApplied: bool
  - outputFiles -> OutputFile (one-to-many)
- **PdfSignature**: signerName: string, signingTime: timestamp, isValid: bool, reason: string, coverage: string, digestAlgorithm: string
- **RedactionArea**: page: int, coordinates: rect, matchedText: string
- **PermissionSet**: canPrint: bool, canCopy: bool, canModify: bool, canAnnotate: bool

## Contracts
- Contract `pdf_tool_api` [http] api -> Stirling-PDF API clients (A, P, I, -, R, 0, 1,  , A, P, I, -, R, 0, 4,  , A, P, I, -, R, 0, 5,  , A, P, I, -, R, 0, 9,  , A, P, I, -, R, 1, 0)
  - idempotency: na: stateless file transforms; the same upload yields the same output
- Contract `async_job_polling` [http] api -> Stirling-PDF API clients (A, P, I, -, R, 0, 2,  , A, P, I, -, R, 0, 3)
  - idempotency: Job status polling via GET /api/v1/general/job/{id} is read-only
- Contract `watched_folder_pipeline` [job] pipeline -> api (P, I, P, E, -, R, 0, 1,  , P, I, P, E, -, R, 0, 2,  , P, I, P, E, -, R, 0, 7,  , P, I, P, E, -, R, 0, 9)
  - idempotency: Each detected file maps to one automation run id so steps group under a single run (PIPE-R07)
  - on_failure: Step failures are recorded in PipelineResult.errors; filter-empty outputs drop the file and mark filtersApplied (PIPE-R03, PIPE-R05)
- Contract `document_toolchain` [job] conversion -> LibreOffice -> Ghostscript -> qpdf -> ffmpeg -> Tesseract OCR (A, P, I, -, R, 0, 6,  , C, O, N, V, -, R, 0, 3,  , C, O, N, V, -, R, 0, 7,  , O, P, S, -, R, 0, 6,  , O, P, S, -, R, 1, 1)
  - idempotency: Each invocation converts one uploaded input into output files; reruns produce equivalent output
  - on_failure: Missing binary returns HTTP 503 ProblemDetail; conversion failure returns a ProblemDetail error (API-R06, CONV-R03, OPS-R11)
- Contract `hardware_signing` [http] security -> PKCS#11 hardware token (S, E, C, -, R, 0, 4,  , S, E, C, -, R, 1, 2)
  - idempotency: na: signing produces a new signature each call; validation is read-only

---
Gate status: OK
