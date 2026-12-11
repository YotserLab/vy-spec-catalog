# Spec (generated; do not edit)

**Public REST API for procurement records (tenders, plans, bids, contracts) with token accreditation, revisioned documents and signed file downloads.**  (size L)

**Users:** anonymous: Unauthenticated reader browsing public listings and published documents; accredited_user: Editor authenticated by Bearer token with optional access token and numeric accreditation levels gating restricted operations; administrator: Privileged principal (g:admins) granted all permissions on the API; bot: Machine principal (g:bots) permitted only to upload tender documents; system: Migrations, event subscribers and scheduled jobs that version schema and transform stored data

**Scope:** token authentication, accreditation levels and ACL resolution; shared procurement schematics models (value, period, classification, item, organization, document, contract) and field validation; CouchDB document persistence, revision history, JSON-patch updates and conflict handling; collection listings with pagination, change feeds, field projection and encrypted offsets; document file upload/download through docservice or CouchDB attachments with signed URLs; plugin loading, schema migrations, sandbox mode and request logging context; documented procurement lifecycle statuses for tenders, lots, bids, awards, contracts, complaints and questions

**Out of scope:** content-type plugin internals (openprocurement.tenders, plans, bids, contracts packages are separate distributions); CouchDB cluster administration, replication and view internals beyond listing mechanics; the document service implementation itself (only its signed-URL contract is described); public portals, auction UI and broker dashboards; codelist content (CPV/ATC/INN codes) beyond validation membership

## access-control (AUT) - Bearer-token authentication mapped to groups and numeric accreditation levels, with per-resource local roles and serialization-role gating.
- **ApiUser**: name, group, level, token
- **Principal**: user, group, level, access_token, token_hash
- States Principal: anonymous -> group_member -> accredited -> token_restricted
- `AUT-R01` Credentials are read from an auth file mapping bearer/basic tokens to users with a name, group and numeric accreditation level.
- `AUT-R02` Each request derives principals g:<group> and a:<level> for every digit of the user's level, plus an anonymous principal when unauthenticated.
- `AUT-R03` Supplying an access token via JSON body 'access.token', X-Access-Token header or acc_token parameter appends <user>_<token> and <user>_<sha512(token)> principals.
- `AUT-R04` The effective role resolves __local_roles__ walking the resource lineage first, then the g: group principal, defaulting to anonymous.
- `AUT-R05` check_accreditation(level) succeeds only when principal a:<level> is among effective principals, gating level-restricted operations.
- `AUT-R06` The root ACL grants g:admins all permissions and g:bots only upload_tender_documents; finer permissions come from content plugins.
- `AUT-R07` Serialization role for writes is Administrator for admin principals and 'edit' otherwise; 'create' role applies to full-object creation.
- `AUT-R08` Access tokens are compared through their SHA-512 hex digest principal so the raw token is never stored in the principal set.

**Stories:**
- `AUT-UC01` [P1] Anonymous reader lists published records (AUT-R02, AUT-R04)
  - Given no credentials, when a collection GET is issued, then principals resolve to anonymous and public views are returned
- `AUT-UC02` [P1] Accredited editor patches a document with an access token (AUT-R01, AUT-R03, AUT-R05, AUT-R08)
  - Given a valid bearer token and access.token in the body, when PATCH runs, then the request carries token-bound principals and level checks
- `AUT-UC03` [P2] Bot uploads tender documents (AUT-R06)
  - Given a g:bots principal, when a document upload is attempted on a tender, then the upload permission is granted while other writes remain denied

## procurement-models (PRC) - Shared schematics models describing procurement payloads — values, periods, classifications, items, organizations, documents and embedded contracts — with field-level validation.
- **Value**: amount, currency, valueAddedTaxIncluded
- **Period**: startDate, endDate
- **Classification**: scheme, id, description, uri
- **Item**: id, description, classification, additionalClassifications, unit, quantity, deliveryDate, deliveryAddress, deliveryLocation, relatedLot
- **Organization**: name, identifier, additionalIdentifiers, address, contactPoint
- **DocumentMeta**: id, hash, documentType, title, format, url, datePublished, dateModified, language, relatedItem
- **Contract**: id, awardID, contractID, contractNumber, title, description, status, period, value, dateSigned, documents, items, suppliers
- States Contract: pending -> active | terminated | cancelled
- `PRC-R01` Value requires a non-negative amount, a 3-letter currency code (default UAH) and a VAT-included flag; Guarantee is the same shape without the VAT flag.
- `PRC-R02` Period rejects payloads where endDate precedes startDate.
- `PRC-R03` CPV classification requires scheme CPV or ДК021 with a code present in the shipped code lists; after the block date only ДК021 is accepted.
- `PRC-R04` Additional classifications validate codes against ATC and INN lists only for records created after the classification cutover date.
- `PRC-R05` Items require unique ids within a document and all items must share the same CPV group prefix (first 3 digits).
- `PRC-R06` Organization requires name, a scheme-based identifier chosen from the ORA registry, an address with countryName, and a contactPoint.
- `PRC-R07` ContactPoint requires at least one of email or telephone.
- `PRC-R08` Document metadata requires a documentType from the fixed procurement enum, a MIME type/subtype format, title and url; id defaults to a uuid hex.
- `PRC-R09` Document hash must follow the 'algorithm:hex' format with hex length equal to the algorithm digest size.
- `PRC-R10` Embedded contract requires exactly one supplier organization and allows status pending, terminated, active or cancelled, defaulting to pending.
- `PRC-R11` Identifier scheme values must come from the OrganisationRegistrationAgency code list.
- `PRC-R12` Multilingual fields (title, description, name, legalName) accept *_en and *_ru companions serialized per request locale.

**Stories:**
- `PRC-UC01` [P1] Editor submits a tender with classified items (PRC-R03, PRC-R05, PRC-R08)
  - Given items with the same CPV prefix and valid ДК021 codes, when the tender is validated, then classification checks pass
  - Given two items sharing the same id, when validation runs, then a uniqueness error is raised
- `PRC-UC02` [P1] Editor registers a supplier organization on a contract (PRC-R06, PRC-R07, PRC-R10, PRC-R11)
  - Given an organization missing contactPoint email and telephone, when validated, then the record is rejected
  - Given a contract with two suppliers, when validated, then it is rejected for supplier count
- `PRC-UC03` [P2] System validates monetary and period values (PRC-R01, PRC-R02)
  - Given a value with negative amount, when converted, then a conversion error is raised
  - Given a period ending before it starts, when validated, then validation fails

## record-lifecycle (LFC) - CouchDB-backed record persistence with schematics serialization roles, JSON-patch updates, revision history and schema migrations.
- **OPDocument**: id, status, revisions, dateModified, owner, owner_token, documents, items, _attachments
- **Revision**: author, date, changes, rev
- **SchemaDoc**: version
- States OPDocument: draft -> active | cancelled | complete | unsuccessful
- `LFC-R01` Records are stored as CouchDB schematics documents keyed by uuid-hex ids, supporting _attachments and soft-delete via _deleted.
- `LFC-R02` PATCH requests compute a JSON Patch diff between stored and submitted data; nested dicts and lists are merged recursively before diffing.
- `LFC-R03` Partial updates re-serialize the merged document under the caller's role (Administrator or edit) and validate before persisting; failures return 422 with per-field errors.
- `LFC-R04` Serialization roles (create, edit, view, plain, embedded, revisions, draft) control which fields are exposed or writable per context; unknown roles are rejected with 403.
- `LFC-R05` Each persisted change appends a Revision capturing author, date, rev and the JSON-patch change list for audit.
- `LFC-R06` Document download urls are rewritten on save to route-based paths containing ?download=<key> so links remain valid across deployments.
- `LFC-R07` The CouchDB validate_doc_update hook forbids deleting documents carrying tenderID and rejects writes from users other than the API user.
- `LFC-R08` Schema migrations are versioned functions fromNtoN+1 recorded in the openprocurement_schema document; startup skips migration when MIGRATION_SKIP is set or versions match.
- `LFC-R09` Document update conflicts surface as 409 responses telling clients to retry, since CouchDB revisions may have moved.
- `LFC-R10` Draft-status documents expose only whitelisted fields (status) in plain listings until published.

**Stories:**
- `LFC-UC01` [P1] Editor patches a tender status to publish it (LFC-R02, LFC-R03, LFC-R04)
  - Given a tender in planning, when PATCH sets status active.enquiries, then the merged document validates and persists with a new revision
- `LFC-UC02` [P1] Reader inspects revision history (LFC-R05)
  - Given a document with several edits, when revisions are fetched, then each entry lists author, date and the applied change list
- `LFC-UC03` [P2] System migrates stored schema on startup (LFC-R08)
  - Given a database at schema version N below SCHEMA_VERSION, when the app boots, then each migration step runs once and the version doc is updated

## listings-feeds (LST) - Collection listing endpoints with view-based pagination, field projection, change feeds and encrypted offsets.
- **ListingResult**: data, next_page, prev_page
- **PageLink**: offset, path, uri
- **FeedOffset**: encrypted_offset
- `LST-R01` Collection GET requires the view_listing permission and returns data plus next_page/prev_page links with offset, path and uri.
- `LST-R02` limit defaults to 100; values above the cap (100 with opt_fields, 1000 without) or non-positive/non-numeric values fall back to 100.
- `LST-R03` descending=1 reverses sort order; prev_page links are emitted when descending or an offset is supplied.
- `LST-R04` opt_fields projects whitelisted fields plus dateModified and id; requesting fields outside the whitelist falls back to full per-document serialization.
- `LST-R05` feed and mode parameters select CouchDB view maps registered by content plugins; unknown feeds fall back to the default view map.
- `LST-R06` Change feeds return lightweight id/dateModified summaries while regular listings return full serialized documents.
- `LST-R07` Change-feed offsets are AES-CBC encrypted with server uuid and database name; tampered or expired offsets return 404.
- `LST-R08` When update_after is enabled, views read with stale=update_after to serve faster possibly-stale results.
- `LST-R09` Default listing rows expose only id and dateModified unless fields are requested.

**Stories:**
- `LST-UC01` [P1] Reader pages through published tenders (LST-R01, LST-R02, LST-R03, LST-R09)
  - Given more records than the page size, when page 1 is fetched, then next_page.offset continues the listing
- `LST-UC02` [P1] Integrator consumes the changes feed (LST-R05, LST-R06, LST-R07)
  - Given a changes feed with encrypted offset, when the next page is requested, then only changed document ids and modified fields return
  - Given a forged offset, when requested, then the API returns 404
- `LST-UC03` [P2] Reader requests a field subset (LST-R04)
  - Given opt_fields=title,status, when listing runs, then rows contain only those fields plus id and dateModified

## file-documents (FIL) - Procurement document file upload and download via an external document service with signed URLs, or fallback CouchDB attachments.
- **StoredDocument**: id, hash, documentType, title, format, url, datePublished, relatedItem
- **FileUpload**: filename, content_type, data
- States StoredDocument: uploaded -> referenced -> downloadable
- `FIL-R01` File upload accepts multipart file parts or a raw request body; document title defaults to the filename and format to the content type.
- `FIL-R02` With docservice configured, uploads POST to the upload endpoint with up to 10 retries; persistent failure returns HTTP 422.
- `FIL-R03` Uploaded documents get a url pointing at the API download route with ?download=<key>, where key is the docservice key or a generated uuid.
- `FIL-R04` check_document requires the url to be a docservice URL containing Signature and KeyID params, a valid libsodium signature over key+hash, and a known KeyID.
- `FIL-R05` Without docservice, file bytes are stored base64-encoded in CouchDB _attachments named <document_id>_<key>.
- `FIL-R06` Download serves the CouchDB attachment inline, or 302-redirects to a signed docservice URL valid for 300 seconds with an 8-char KeyID.
- `FIL-R07` New document metadata inherits fields from the previous last document except blacklisted fields (title, format, url, datePublished, author, hash, download_url).
- `FIL-R08` Docservice-attached documents must carry a hash; missing hash returns 422, expired or invalid signatures return 422/403.

**Stories:**
- `FIL-UC01` [P1] Editor uploads bidding documents to a tender (FIL-R01, FIL-R02, FIL-R03, FIL-R07)
  - Given a multipart upload, when stored, then a document row references the download route and inherits prior metadata fields
- `FIL-UC02` [P1] Reader downloads a published document (FIL-R04, FIL-R06)
  - Given a document url with valid signature, when download is requested, then the file content or a signed redirect is returned
  - Given an expired KeyID, when validated, then the request fails with 422
- `FIL-UC03` [P2] Deployment without docservice stores attachments in CouchDB (FIL-R05, FIL-R06)
  - Given no docservice_url configured, when a file is uploaded, then bytes are stored as a base64 CouchDB attachment and served directly

## platform-lifecycle (PLC) - Documented procurement lifecycle — tender status progression, lots, bids, awards, contracts, complaints, questions and plans — plus plugin architecture and sandbox mode.
- **Tender**: id, status, tenderingPeriod, lots, documents, bids, awards, contracts
- **Plan**: id, status, tender, documents
- **Lot**: id, status, value, documents
- **Bid**: id, status, value, documents, tenderers
- **Award**: id, status, value, suppliers, documents
- **ContractRecord**: id, status, awardID, contractID, value, documents
- **Complaint**: id, status, author, documents
- **Question**: id, status, author, answer, date
- States Tender: planning -> active.enquiries -> active.tendering -> active.auction -> active.qualification -> active.contracting -> complete | cancelled | unsuccessful
- States Lot: active -> complete | cancelled | unsuccessful
- States Bid: submitted -> active | disqualified | withdrawn
- States Award: pending -> active | unsuccessful | cancelled
- States ContractRecord: pending -> active | terminated | cancelled
- States Complaint: draft -> claim -> answered | cancelled
- States Question: posted -> answered | withdrawn
- `PLC-R01` Content types are Pyramid plugins loaded through the openprocurement.api.plugins entry point group; plugins listed in settings.plugins restrict which load.
- `PLC-R02` API routes are mounted under /api/<major.minor> derived from the package version, overridable via the api_version setting.
- `PLC-R03` A tender progresses planning -> active.enquiries (published) -> active.tendering (bids accepted) -> active.auction -> active.qualification -> active.contracting, ending complete, cancelled or unsuccessful.
- `PLC-R04` Publishing is a separate PATCH that switches status to active.enquiries; two-phase commit flows create drafts first and publish afterwards.
- `PLC-R05` Each lot runs an independent lifecycle and can be cancelled without affecting sibling lots; the tender completes only when all lots resolve.
- `PLC-R06` Bids are registered during active.tendering; the auction stage can be skipped via no-auction (no auction URL) or fast-forward (auction viewable but auto-completed) options.
- `PLC-R07` Awards move pending -> active when accepted or unsuccessful when rejected; cancelling an active award generates a new pending award for re-qualification.
- `PLC-R08` Contracts progress pending -> active | terminated | cancelled and carry signed contract documents plus supplier organizations.
- `PLC-R09` Complaints follow draft -> claim -> answered and may be cancelled by the complainant at any pre-answer stage.
- `PLC-R10` Questions are posted while a tender is in active.enquiries and answered by the procuring entity; plans clone tender structures for future procurement.
- `PLC-R11` In SANDBOX_MODE, saved titles are prefixed with [TESTING]/[ТЕСТУВАННЯ]/[ТЕСТИРОВАНИЕ] markers in all three locales to flag test records.
- `PLC-R12` Every request enriches a logging context with role, matched ids, params and request id, emitted through journal message subscribers.

**Stories:**
- `PLC-UC01` [P1] Procurer publishes a tender for bidding (PLC-R03, PLC-R04)
  - Given a tender in planning, when status is patched to active.enquiries, then it appears in public listings and enquiries open
- `PLC-UC02` [P1] Bidder submits a bid during tendering (PLC-R03, PLC-R06)
  - Given a tender in active.tendering, when a bid is posted, then it is registered; once auction completes the tender moves toward qualification
- `PLC-UC03` [P1] Procurer awards and signs a contract (PLC-R07, PLC-R08)
  - Given a pending award, when it is accepted, then it becomes active and the resulting contract moves pending to active with signed documents
- `PLC-UC04` [P2] Bidder questions and complains (PLC-R09, PLC-R10)
  - Given a tender in active.enquiries, when a question is posted, then the procurer can answer it; complaints follow draft -> claim -> answered

## Non-functional
- `NF01` JSON request bodies must be objects containing a dict 'data' member; malformed or non-dict bodies are rejected with HTTP 422.
- `NF02` PATCH updates compute a JSON Patch diff against the stored document and validate the merged result under the caller's serialization role before persisting.
- `NF03` Change-feed pagination offsets are AES-CBC encrypted with the CouchDB server uuid and database name so clients cannot forge them.
- `NF04` Monetary amounts are non-negative and quantized with ROUND_HALF_UP at 3 decimal places (precision -3) as Decimal values.
- `NF05` Temporary document download URLs expire after 300 seconds and carry a libsodium signature plus an 8-char KeyID.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f92849a on the master branch of openprocurement.api 2.4.18.
- `A02` Tender, plan, bid, award and contract lifecycle rules are taken from the documentation shipped in this repository; their implementations live in separate plugin packages not included here.
- `A03` CouchDB schematics provides document persistence, serialization roles and revision tracking; the spec describes the contract this API relies on.

## Constraints
- **team**: Open Procurement community (Transparency Elevation Group) contributors
- **deadline**: na: community-driven API with rolling releases
- **budget_monthly**: na: open-source public procurement API
- **infra_allowed**: ['CouchDB 3.x document store', 'Python 3.12 runtime', 'docservice (Flask) for file storage', 'nginx reverse proxy', 'content-type plugins via setuptools entry points']
- **infra_forbidden**: ['PostgreSQL-only persistence', 'mandatory external message broker', 'proprietary hosted control plane']

## Technical plan
- **language**: Python 3.12 Pyramid web framework
- **persistence**: CouchDB via schematics: revisioned JSON documents, JSON-patch updates, change feeds
- **files**: docservice (Flask) returning signed URLs, or CouchDB _attachments fallback
- **plugins**: content-type plugins (tenders, plans, bids, contracts) loaded via setuptools entry points
- **api**: REST + JSON:API-style endpoints with Bearer token accreditation and AES-encrypted feed offsets
- **ops**: Alembic-style schema migrations, sandbox mode and request logging context
- `D01` Persist procurement records as revisioned CouchDB documents instead of normalized SQL tables
  - because: LFC/PRC rules need per-document revision history, JSON-patch updates and conflict handling that schematics already provides
  - rejected: relational schema with explicit revision tables
  - accepted_loss: queries are view/feed based and cross-document joins happen in plugins
  - revisit_when: reporting queries outgrow CouchDB views and need a dedicated analytics store
- `D02` Load lifecycle behavior from content-type plugins rather than core conditionals
  - because: PLC rules differ per procurement type (tenders, plans, bids, contracts) and ship as separate distributions
  - rejected: hard-coded status machines for every record type in core
  - accepted_loss: core must expose stable plugin hooks and schema extension points
  - revisit_when: plugin ABI churn or a new record type cannot be expressed via entry points
- `D03` Serve file downloads through short-lived signed URLs from docservice
  - because: FIL rules require expiring URLs (300s) with libsodium signatures so clients never hold storage credentials
  - rejected: streaming files through the API process
  - accepted_loss: docservice becomes a required deployment component for file flows
  - revisit_when: signed-URL latency or storage backends change
- `D04` Encrypt change-feed offsets so clients cannot forge pagination state
  - because: LST rules require tamper-proof cursors over CouchDB change feeds
  - rejected: opaque but forgeable offset tokens
  - accepted_loss: offsets are bound to the CouchDB server uuid and database name
  - revisit_when: feed pagination moves to a different store

## Data model
- **ApiUser**: name, group, level, token
- **Principal**: user, group, level, access_token, token_hash
  - user -> ApiUser (many-to-one)
- **StoredDocument**: id, hash, documentType, title, format, url, datePublished, relatedItem
- **FileUpload**: filename, content_type, data
- **ListingResult**: data, next_page, prev_page
- **PageLink**: offset, path, uri
- **FeedOffset**: encrypted_offset
- **Tender**: id, status, tenderingPeriod, lots, documents, bids, awards, contracts
  - lots -> Lot (one-to-many)
  - documents -> DocumentMeta (many-to-many)
  - bids -> Bid (one-to-many)
  - awards -> Award (one-to-many)
  - contracts -> ContractRecord (one-to-many)
- **Plan**: id, status, tender, documents
  - tender -> Tender (many-to-one)
  - documents -> DocumentMeta (many-to-many)
- **Lot**: id, status, value, documents
  - value -> Value (one-to-one)
  - documents -> DocumentMeta (many-to-many)
  - relatedLot -> Item (one-to-many)
- **Bid**: id, status, value, documents, tenderers
  - value -> Value (one-to-one)
  - tenderers -> Organization (many-to-many)
  - documents -> DocumentMeta (many-to-many)
- **Award**: id, status, value, suppliers, documents
  - value -> Value (one-to-one)
  - suppliers -> Organization (many-to-many)
  - documents -> DocumentMeta (many-to-many)
- **ContractRecord**: id, status, awardID, contractID, value, documents
  - awardID -> Award (many-to-one)
- **Complaint**: id, status, author, documents
  - author -> Organization (many-to-one)
  - documents -> DocumentMeta (many-to-many)
- **Question**: id, status, author, answer, date
  - author -> Organization (many-to-one)
- **Value**: amount, currency, valueAddedTaxIncluded
- **Period**: startDate, endDate
- **Classification**: scheme, id, description, uri
- **Item**: id, description, classification, additionalClassifications, unit, quantity, deliveryDate, deliveryAddress, deliveryLocation, relatedLot
  - classification -> Classification (many-to-one)
  - relatedLot -> Lot (many-to-one)
- **Organization**: name, identifier, additionalIdentifiers, address, contactPoint
- **DocumentMeta**: id, hash, documentType, title, format, url, datePublished, dateModified, language, relatedItem
- **Contract**: id, awardID, contractID, contractNumber, title, description, status, period, value, dateSigned, documents, items, suppliers
  - awardID -> Award (many-to-one)
  - period -> Period (one-to-one)
  - value -> Value (one-to-one)
  - documents -> DocumentMeta (many-to-many)
  - items -> Item (one-to-many)
  - suppliers -> Organization (many-to-many)
- **OPDocument**: id, status, revisions, dateModified, owner, owner_token, documents, items, _attachments
  - revisions -> Revision (one-to-many)
  - documents -> StoredDocument (many-to-many)
  - items -> Item (many-to-many)
- **Revision**: author, date, changes, rev
- **SchemaDoc**: version

## Contracts
- Contract `document_api` [http] record-lifecycle -> procurement-models -> file-documents -> platform-lifecycle -> listings-feeds (LFC-R01, LFC-R02, LFC-R03, LFC-R04, LFC-R05, LFC-R06, LFC-R07, LFC-R08, LFC-R09, LFC-R10, PRC-R01, PRC-R02, PRC-R03, PRC-R04, PRC-R05, PRC-R06, PRC-R07, PRC-R08, PRC-R09, PRC-R10, PRC-R11, PRC-R12, PLC-R01, PLC-R02, PLC-R03, PLC-R04, PLC-R05, PLC-R06, PLC-R07, PLC-R08, PLC-R09, PLC-R10, PLC-R11, PLC-R12)
- Contract `token_accreditation` [http] access-control -> record-lifecycle -> file-documents -> platform-lifecycle -> listings-feeds (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R06, AUT-R07, AUT-R08)
- Contract `file_upload_download` [http] file-documents -> record-lifecycle -> platform-lifecycle (FIL-R01, FIL-R02, FIL-R03, FIL-R04, FIL-R05, FIL-R06, FIL-R07, FIL-R08, LFC-R01, LFC-R02, PLC-R01)
- Contract `change_feed_pagination` [http] listings-feeds -> record-lifecycle -> platform-lifecycle (LST-R01, LST-R02, LST-R03, LST-R04, LST-R05, LST-R06, LST-R07, LST-R08, LST-R09, LFC-R01, LFC-R02, LFC-R03, PLC-R01, PLC-R02)
- Contract `plugin_schema_extension` [job] platform-lifecycle -> procurement-models -> record-lifecycle (PLC-R01, PLC-R02, PLC-R03, PLC-R04, PLC-R05, PLC-R06, PLC-R07, PLC-R08, PLC-R09, PLC-R10, PLC-R11, PLC-R12, PRC-R01, PRC-R02, LFC-R01, LFC-R02)
  - idempotency: plugin migrations run once per schema version recorded in SchemaDoc
  - on_failure: failed plugin migration aborts startup with a logged error; no partial schema is applied

---
Gate status: OK
