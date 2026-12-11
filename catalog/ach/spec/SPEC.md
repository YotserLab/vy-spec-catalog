# Spec (generated; do not edit)

**Go library and REST service that parse, build, validate, merge and transform Nacha-compliant ACH files for US electronic funds movement.**  (size M)

**Users:** developer: Go developer embedding the ach package to read, write or validate ACH files; api_client: HTTP client of the moov-io/ach REST service that stores and transforms files

**Scope:** fixed-width Nacha file parsing and generation (94-char records, file/batch/entry/addenda/control records); all supported SEC batch types and domestic, IAT and ADV entry layouts; Nacha validation with per-file, per-batch and per-entry override options; file lifecycle operations: build, segment into credit/debit files, reversal, merge, flatten, offset balance; JSON import/export of file structures and an in-memory HTTP API for file and batch management

**Out of scope:** actual transmission to banks, ODFI/RDFI connectivity and return-file retrieval (achgateway territory); ACH return/NOC decisioning logic; the library only encodes the records; authentication, authorization and multi-tenancy of the HTTP service; payment gateways, settlement and ledger accounting beyond ADV accounting entries; frontend UIs, CLI tool details and OpenAPI SDK generation specifics

## files (FIL) - ACH file envelope - header, control totals, build, validation and JSON transport.
- **File**: id, header, batches, iat_batches, control, adv_control, notification_of_change, return_entries
- **FileHeader**: priority_code, immediate_destination, immediate_origin, file_creation_date, file_creation_time, file_id_modifier, record_size, blocking_factor, format_code, destination_name, origin_name, reference_code
- **FileControl**: batch_count, block_count, entry_addenda_count, entry_hash, total_debit_entry_dollar_amount, total_credit_entry_dollar_amount
- `FIL-R01` Every ACH record is exactly 94 characters; the file header fixes record size to "094", blocking factor to "10" and format code to "1".
- `FIL-R02` The file header requires non-zero immediate destination and origin routing fields; the destination must pass the 9-digit ABA checksum unless bypassed, and origin is checksum-checked only when RequireABAOrigin is set.
- `FIL-R03` Creating a file requires a valid header and at least one batch or IAT batch, unless the validation options allow zero batches or a missing header.
- `FIL-R04` On Create, batch numbers are reassigned sequentially from 1 in write order unless PreserveBatchNumbers is enabled.
- `FIL-R05` File control block count rounds the total record count (header, batch headers and controls, entry and addenda records, file control) up to a multiple of 10.
- `FIL-R06` File control entry hash sums the least significant 8 digits of each entry's RDFI routing number and is truncated to the 10-digit field.
- `FIL-R07` File validation rejects a file whose declared batch count, entry/addenda count, entry hash or debit/credit totals differ from the recomputed values, returning the first error.
- `FIL-R08` Batch numbers must appear in strictly ascending order within a file unless AllowUnorderedBatchNumbers is set.
- `FIL-R09` An ADV file uses the ADV file control layout whose batch count equals the number of batch header records, and its totals use ADV entry semantics.
- `FIL-R10` File creation and validation run automatically after JSON import; parsing never modifies the file beyond rewriting date/time fields to Nacha formats.
- `FIL-R11` Fixed-width parsing pads short lines to 94 characters, strips excess whitespace on over-long lines and supports a configurable maximum line count.
- `FIL-R12` Per-file ValidateOpts can bypass or relax individual Nacha checks and are merged with options embedded in JSON input before parsing.
- `FIL-R13` A file cannot be validated or written when its header, control or batch records are inconsistent; Write refuses invalid files unless BypassValidation is enabled.
- `FIL-R14` JSON import rejects empty or malformed JSON and accepts RFC 3339 and ISO 8601 dates and times, rewriting them to YYMMDD and HHMM.

**Stories:**
- `FIL-UC01` [P1] Developer builds a compliant ACH file from structured data or JSON (FIL-R03, FIL-R04, FIL-R05, FIL-R06, FIL-R10, FIL-R14)
  - Given a file with batches, when Create runs, then batch numbers are renumbered 1..N and file control totals are recomputed
  - Given JSON with ISO dates, when the file is imported, then dates are rewritten to YYMMDD before validation
  - Given an empty file, when Create runs, then it fails with ErrFileNoBatches unless zero batches are allowed
- `FIL-UC02` [P1] Developer validates a fixed-width Nacha file and inspects the first error (FIL-R01, FIL-R02, FIL-R07, FIL-R08, FIL-R11, FIL-R13)
  - Given a 94-char Nacha file, when Read parses it, then short lines are padded and the file is validated
  - Given a file whose control totals do not match, when Validate runs, then the first mismatch is returned
  - Given unordered batch numbers, when Validate runs, then it fails unless AllowUnorderedBatchNumbers is set
- `FIL-UC03` [P2] Developer relaxes specific Nacha checks via ValidateOpts for non-conforming counterparties (FIL-R02, FIL-R12, FIL-R13)
  - Given a custom trace number scheme, when CustomTraceNumbers is set, then ODFI prefix and ordering checks are skipped
  - Given a file needing relaxed checks, when validation opts are merged from JSON, then the relaxed file validates

## batches (BAT) - ACH batches - SEC types, service class codes, headers/controls, totals and entry grouping.
- **Batch**: header, control, entries, adv_entries
- **BatchHeader**: service_class_code, company_name, company_discretionary_data, company_identification, standard_entry_class_code, company_entry_description, company_descriptive_date, effective_entry_date, settlement_date, originator_status_code, odfi_identification, batch_number
- **BatchControl**: service_class_code, company_identification, odfi_identification, batch_number, entry_addenda_count, entry_hash, total_credit_entry_dollar_amount, total_debit_entry_dollar_amount
- **IATBatch**: header, entries, control
- `BAT-R01` A batch requires a valid batch header and at least one entry detail; its control record is generated from the header and computed entry totals.
- `BAT-R02` Batch header and control must agree on service class code, company identification, ODFI identification and batch number unless the matching bypass option is enabled.
- `BAT-R03` Service class code is 200 mixed debits and credits, 220 credits only or 225 debits only; credits-only and debits-only batches reject entries in the opposite direction.
- `BAT-R04` Every batch declares a 3-letter standard entry class code; NewBatch maps the SEC code to a concrete batch type and rejects unsupported codes, with IAT and ADV using dedicated layouts.
- `BAT-R05` All entries in a batch share one category except NOC entries, which may coexist with return entries; forward and return categories never mix in the same batch.
- `BAT-R06` On build, forward entries without a matching ODFI-prefixed trace number receive a sequential trace number, while return and NOC entries keep their original trace number.
- `BAT-R07` Trace numbers must be strictly ascending within a batch and begin with the batch ODFI routing number unless CustomTraceNumbers is enabled.
- `BAT-R08` Addenda05 records receive sequential sequence numbers that reference the entry detail sequence number; addenda inclusion is governed by SEC code and entry category.
- `BAT-R09` Batch control stores the entry/addenda count, the entry hash (sum of the low 8 digits of each RDFI routing number) and separate credit and debit entry totals.
- `BAT-R10` Zero-amount entries are rejected except for prenotes, NOC entries and returns, and NOC entries must carry exactly zero amount.
- `BAT-R11` An offset record appended to a batch copies the category of the first entry, sets the individual name to "OFFSET" and is exempt from the return addenda requirement.
- `BAT-R12` A batch counts as a reversal when its company entry description equals "REVERSAL" case-insensitively; reversal batches relax certain credit restrictions for debit-return SEC codes.
- `BAT-R13` For CTX, ATX and TRX return replies the number-of-addenda-records field is only checked for numeric content because ACH operators do not recompute it.

**Stories:**
- `BAT-UC01` [P1] Developer creates a PPD credits batch and builds valid control totals (BAT-R01, BAT-R03, BAT-R04, BAT-R09)
  - Given a PPD batch header and entries, when Create runs, then batch control totals, hash and counts are computed
  - Given a credits-only batch with a debit entry, when validated, then the entry is rejected
  - Given an unsupported SEC code, when NewBatch runs, then it returns an error
- `BAT-UC02` [P1] Developer adds return and NOC entries referencing original trace numbers (BAT-R05, BAT-R06, BAT-R07, BAT-R10)
  - Given a return batch, when entries are added, then original trace numbers are preserved
  - Given mixed forward and return entries, when validated, then the batch fails the category check
  - Given a NOC entry with non-zero amount, when validated, then it fails BAT-R10
- `BAT-UC03` [P2] Developer balances a file by appending an offset record to each batch (BAT-R11, BAT-R01)
  - Given an offset with routing and account, when applied, then each batch gains an OFFSET entry and rebuilds

## entries (ENT) - ACH entry detail records - transaction codes, amounts, check digits and addenda variants.
- **EntryDetail**: transaction_code, rdfi_identification, check_digit, dfi_account_number, amount, identification_number, individual_name, discretionary_data, receiving_company, trace_number, category, addenda02, addenda05, addenda98, addenda99
- **IATEntryDetail**: transaction_code, amount, foreign_amount, exchange_rate, foreign_trace_number
- **Addenda02**: payment_related_information, addenda_type_code
- **Addenda05**: payment_related_information, sequence_number, entry_detail_sequence_number
- **Addenda10**: transaction_type_code, receiving_company_id
- **Addenda11**: check_truncation_fields
- **Addenda98**: notification_of_change_fields
- **Addenda99**: return_reason_code, original_trace_number
- `ENT-R01` An entry requires a transaction code, RDFI identification, DFI account number, individual name and trace number; any missing mandatory field fails validation.
- `ENT-R02` Transaction code must be one of the defined Nacha codes covering checking, savings, general ledger and loan credit, debit, prenote, return-NOC, zero-dollar remittance and ADV accounting entries.
- `ENT-R03` Amount must be non-negative and fit the Nacha 10-digit field, i.e. at most 99,999,999.99.
- `ENT-R04` The check digit must equal the checksum computed from the 8-digit RDFI routing number unless AllowInvalidCheckDigit is enabled.
- `ENT-R05` Credit or debit direction derives from the transaction code family; credits-only and debits-only batches reject entries whose direction mismatches.
- `ENT-R06` Alphanumeric fields accept only upper ASCII characters unless AllowSpecialCharacters is enabled, which permits a wider UTF-8 range.
- `ENT-R07` Addenda05 is mandatory for forward entries of ACK, ATX, CCD, CIE, CTX, DNE, ENR, WEB, PPD and TRX and forbidden on forward entries of other SEC codes.
- `ENT-R08` Addenda02 is mandatory for forward entries of MTE, POS and SHR and forbidden on all other forward SEC codes.
- `ENT-R09` ARC, BOC, POP, RCK, TEL, TRC and XCK forward entries cannot carry Addenda02 or Addenda05.
- `ENT-R10` NOC entries must have exactly zero amount and carry Addenda98 only inside COR batches.
- `ENT-R11` A return entry requires exactly one of Addenda99, Addenda99Dishonored or Addenda99Contested whose return reason code exists in the Nacha return code table unless CustomReturnCodes is set.
- `ENT-R12` Zero-dollar remittance transaction codes (24, 29, 34, 39, 44, 49, 54) require a zero amount and are only valid on CCD, CTX, ACK and ATX batches.
- `ENT-R13` SEC codes ARC, BOC, CIE, DNE, ENR, MTE, POP, POS, PPD, RCK, SHR, TEL and WEB require a non-blank, non-zero individual name unless AllowEmptyIndividualName is set.
- `ENT-R14` IAT entries use dedicated international layouts with foreign amount and exchange rate, and their addenda records are selected as mandatory or optional by the receiving bank.

**Stories:**
- `ENT-UC01` [P1] Developer creates a checking credit entry with RDFI routing and account (ENT-R01, ENT-R02, ENT-R03, ENT-R04, ENT-R05)
  - Given a 9-digit RDFI number, when SetRDFI runs, then it splits into 8-digit identification plus check digit
  - Given an entry with amount 100.50, when validated, then it serializes to the 10-digit amount field
  - Given an entry missing individual name, when validated, then it fails field inclusion
- `ENT-UC02` [P1] Developer returns a dishonored entry with the correct addenda (ENT-R10, ENT-R11)
  - Given a return entry with Addenda99 code R01, when validated, then it passes
  - Given a return entry without any Addenda99 variant, when validated, then it fails
  - Given a return code not in the Nacha table, when validated, then it fails unless CustomReturnCodes
- `ENT-UC03` [P2] Developer builds an IAT batch for an international credit transfer (ENT-R12, ENT-R14)
  - Given an IAT entry, when validated, then foreign amount and exchange rate fields are checked
  - Given a zero-dollar remittance code on a PPD batch, when validated, then it fails ENT-R12

## operations (OPS) - File-level transformations - reversal, credit/debit segmentation, merge, flatten and offset balance.
- **File**: id, header, batches, iat_batches, control
- **Offset**: routing_number, account_number, account_type, description
- **Conditions**: max_lines, max_dollar_amount
- `OPS-R01` Reversal rewrites each batch description to "REVERSAL", flips every entry transaction code between credit and debit, swaps batch debit/credit totals, recomputes the service class code and rebuilds and revalidates the whole file for the given effective entry date.
- `OPS-R02` Reversal is unsupported for files containing IAT or ADV batches; it returns an error and leaves the file unchanged.
- `OPS-R03` Segmentation first validates the file, then splits it into a credit file and a debit file by entry direction; each output is created and validated and empty outputs are omitted.
- `OPS-R04` Merge only combines files whose immediate origin and destination routing fields match; batches merge when their header signature (header minus batch number) matches and no trace number collides.
- `OPS-R05` Entries with duplicate trace numbers are allowed in the same merged file only in separate batches; ADV batches and entries are never merged and cause an error.
- `OPS-R06` Merged output respects MaxLines (default 10,000 lines) and MaxDollarAmount tracked independently per debit and credit side; exceeding either limit starts a new file and batch and batch numbers restart at 1.
- `OPS-R07` MergeDir scans a directory (optionally recursive), accepts .ach, .txt and .json files by default, reads optional per-file ValidateOpts sidecars and parses files with bounded concurrency.
- `OPS-R08` Flattening consolidates batches that share the same header into minimal batch objects and fails if entry count or debit/credit totals change.
- `OPS-R09` Balancing clones the stored file, appends an offset entry to every batch, assigns a new unique file ID and stores the rebuilt result without mutating the original.
- `OPS-R10` All file-level transformations (build, balance, segment, reverse) operate on a clone of the stored file so repository contents are never mutated in place.

**Stories:**
- `OPS-UC01` [P1] Developer reverses an erroneous file for a given effective entry date (OPS-R01, OPS-R02)
  - Given a domestic file, when Reversal runs with a date, then descriptions become REVERSAL and transaction codes flip
  - Given a file with IAT batches, when Reversal runs, then it returns ErrReversingIATBatches
- `OPS-UC02` [P1] Operator merges a directory of daily ACH files into minimal compliant files (OPS-R04, OPS-R05, OPS-R06, OPS-R07)
  - Given files with the same origin/destination, when merged, then batches combine and output is revalidated
  - Given a file exceeding MaxLines, when merged, then a new file is started and batch numbers restart
  - Given a file containing ADV entries, when merged, then it fails
- `OPS-UC03` [P2] Developer balances debits and credits by appending an offset record per batch (OPS-R09, OPS-R10)
  - Given a stored file, when balanced, then a new file ID is stored and the original is untouched

## api (API) - HTTP REST service exposing file and batch management over an in-memory repository.
- **StoredFile**: id, file, created_at
- **StoredBatch**: id, file_id, batcher
- `API-R01` The service exposes REST endpoints for file create/read/delete, build, contents, validate, batch add/get/delete, balance, segment, flatten, reverse and merge.
- `API-R02` Files are created by POST to /files/{fileID} or /files/{fileID}/new accepting JSON or fixed-width plaintext; GET /files/{id}/contents returns the Nacha text rendering.
- `API-R03` Errors map to HTTP statuses - 400 for malformed bodies and validation failures, 404 for unknown resources, 413 for oversized bodies and 500 otherwise - with a JSON error body.
- `API-R04` Files are stored in an in-memory repository keyed by ID; a missing ID is generated, a duplicate ID is rejected, and a background job deletes files older than ACH_FILE_TTL.
- `API-R05` Build, balance, segment, flatten and reverse operate on a clone of the stored file and store or return the result, leaving the original untouched.
- `API-R06` POST /merge accepts file IDs or inline files plus merge conditions and returns the consolidated files; POST /segment splits a file into credit and debit outputs.
- `API-R07` Batch creation stores the batch inside its parent file and rejects duplicate batch IDs; deleting a batch removes it from the file.
- `API-R08` The server binds HTTP and admin addresses via flags or environment variables, supports HTTPS when cert and key files are set, and answers CORS preflight requests.
- `API-R09` Request bodies are capped by ACH_MAX_BODY_SIZE (default 10 MB); exceeding it returns 413.
- `API-R10` GET /files/{id}/validate reports validation results without mutating the stored file.

**Stories:**
- `API-UC01` [P1] Client uploads a Nacha file, validates it and downloads the normalized contents (API-R02, API-R03, API-R05, API-R10)
  - Given a plaintext upload, when POST /files/{id}/new runs, then the file is stored and can be fetched
  - Given an invalid file, when POST /files/{id}/validate runs, then a 400 with the field error is returned
  - Given a stored file, when GET /files/{id}/contents runs, then Nacha text is returned
- `API-UC02` [P1] Client merges several stored files into consolidated outputs (API-R06, API-R05)
  - Given stored file IDs, when POST /merge runs, then consolidated validated files are returned
- `API-UC03` [P2] Client reverses or segments a stored file without mutating it (API-R05, API-R06, API-R03)
  - Given a stored domestic file, when POST /files/{id}/reverse runs, then a reversal file is stored under a new ID
  - Given a file with IAT batches, when reverse is called, then 400 is returned

## Non-functional
- `NF01` Every written record is exactly 94 characters; short lines are padded and file record size is fixed to "094" with blocking factor "10" and format code "1".
- `NF02` Money amounts are integer cents in the model and serialize to Nacha 10-digit (entry) or 12-digit (control) fields with at most two decimal places.
- `NF03` File control hash and totals are computed from batch controls; validation compares declared versus recomputed values and returns the first error found.
- `NF04` Dates are stored as YYMMDD and times as HHMM in fixed-width fields; JSON accepts RFC 3339 and ISO 8601 and rewrites them to the Nacha format on import.
- `NF05` The HTTP repository is in-memory with a configurable TTL (ACH_FILE_TTL) and file bodies are capped by ACH_MAX_BODY_SIZE.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream moov-io/ach at commit a8c3f26105d3af93566d4a6e206785c7a5756bd7 on branch master.
- `A02` Only the Go package (file, batch, entry, addenda, validation, merge, server) is extracted; achcli, readACH/writeACH CLIs and achgateway orchestration are excluded.
- `A03` The spec covers the default Nacha rules plus documented ValidateOpts overrides; operators that relax rules via overrides are assumed to accept the compliance risk.

## Constraints
- **team**: moov-io open-source community
- **deadline**: na: library project released on maintainer schedule
- **budget_monthly**: na: open-source library without hosted infrastructure
- **infra_allowed**: ['single Go binary', 'in-memory HTTP API repository', 'static binary on any host']
- **infra_forbidden**: ['persistent database requirement', 'external message broker', 'multi-node coordination']

## Technical plan
- **library**: Go package github.com/moov-io/ach with fixed-width record types for every Nacha record kind
- **api**: server/ package: gorilla/mux HTTP API over an in-memory repository of stored files and batches
- **serialization**: encoding.go fixed 94-char record writer/reader plus JSON converters for import/export
- **tooling**: cmd/ helpers, openapi.yaml contract and Docker image for the REST service
- `D01` Fix every written record at 94 characters with record size 094, blocking factor 10 and format code 1
  - because: NF01: Nacha files are fixed-width; padding and blocking rules are part of the format and validation
  - rejected: configurable record sizes or variable-width layouts
  - accepted_loss: the library cannot emit non-Nacha fixed-width variants without a new writer
  - revisit_when: a different fixed-width standard (e.g. a non-US format) is supported
- `D02` Store money as integer cents in the model and serialize to 10- or 12-digit Nacha fields on write
  - because: NF02 avoids float rounding in financial amounts and matches the fixed-width output format
  - rejected: float64 dollars end to end
  - accepted_loss: callers must convert decimal dollars at the JSON boundary
  - revisit_when: a currency with more than two decimals is supported
- `D03` Keep the REST service repository in memory instead of a database
  - because: upstream server/repository.go holds stored files and batches in process memory; the service is a thin transformation layer over the library
  - rejected: persistent SQL storage for files
  - accepted_loss: stored files are lost on restart; the service is not a system of record
  - revisit_when: users need durable file storage or multi-instance sharing
- `D04` Implement file operations (reversal, segment, merge, flatten, offset) as pure library functions over parsed File structures
  - because: OPS rules operate on in-memory file graphs and produce new files; no I/O keeps them testable and embeddable
  - rejected: operation endpoints that mutate stored files in place
  - accepted_loss: large files are processed fully in memory
  - revisit_when: file sizes exceed comfortable memory budgets

## Data model
- **File**: id, header, batches, iat_batches, control, adv_control, notification_of_change, return_entries
  - header -> FileHeader (one-to-one)
  - control -> FileControl (one-to-one)
  - batches -> Batch (one-to-many)
  - iat_batches -> IATBatch (one-to-many)
- **FileHeader**: priority_code, immediate_destination, immediate_origin, file_creation_date, file_creation_time, file_id_modifier, record_size, blocking_factor, format_code, destination_name, origin_name, reference_code
- **FileControl**: batch_count, block_count, entry_addenda_count, entry_hash, total_debit_entry_dollar_amount, total_credit_entry_dollar_amount
- **Batch**: header, control, entries, adv_entries
  - header -> BatchHeader (one-to-one)
  - control -> BatchControl (one-to-one)
  - entries -> EntryDetail (one-to-many)
- **BatchHeader**: service_class_code, company_name, company_discretionary_data, company_identification, standard_entry_class_code, company_entry_description, company_descriptive_date, effective_entry_date, settlement_date, originator_status_code, odfi_identification, batch_number
- **BatchControl**: service_class_code, company_identification, odfi_identification, batch_number, entry_addenda_count, entry_hash, total_credit_entry_dollar_amount, total_debit_entry_dollar_amount
- **IATBatch**: header, entries, control
  - entries -> IATEntryDetail (one-to-many)
- **EntryDetail**: transaction_code, rdfi_identification, check_digit, dfi_account_number, amount, identification_number, individual_name, discretionary_data, receiving_company, trace_number, category, addenda02, addenda05, addenda98, addenda99
  - addenda02 -> Addenda02 (one-to-one)
  - addenda05 -> Addenda05 (one-to-one)
  - addenda98 -> Addenda98 (one-to-one)
  - addenda99 -> Addenda99 (one-to-one)
- **IATEntryDetail**: transaction_code, amount, foreign_amount, exchange_rate, foreign_trace_number
- **Addenda02**: payment_related_information, addenda_type_code
- **Addenda05**: payment_related_information, sequence_number, entry_detail_sequence_number
- **Addenda10**: transaction_type_code, receiving_company_id
- **Addenda11**: check_truncation_fields
- **Addenda98**: notification_of_change_fields
- **Addenda99**: return_reason_code, original_trace_number
- **Offset**: routing_number, account_number, account_type, description
- **Conditions**: max_lines, max_dollar_amount
- **StoredFile**: id, file, created_at
  - file -> File (one-to-one)
- **StoredBatch**: id, file_id, batcher
  - file_id -> StoredFile (many-to-one)
  - batcher -> Batch (many-to-one)

## Contracts
- Contract `files_api` [http] api -> files -> batches -> entries -> operations (API-R01, API-R02, API-R03, API-R04, API-R05, FIL-R01, FIL-R05, BAT-R01, ENT-R01, OPS-R01)
- Contract `nacha_parse_and_validate` [http] api -> files -> entries -> batches (FIL-R02, FIL-R03, FIL-R06, FIL-R13, ENT-R02, ENT-R10, BAT-R05, BAT-R11)
- Contract `batch_transform` [http] api -> batches -> operations (BAT-R08, BAT-R12, OPS-R02, OPS-R03, OPS-R04, OPS-R05)
- Contract `json_import_export` [http] api -> files -> entries (FIL-R09, FIL-R10, FIL-R11, FIL-R12, ENT-R13, ENT-R14)

---
Gate status: OK
