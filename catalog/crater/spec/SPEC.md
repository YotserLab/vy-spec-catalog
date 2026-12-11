# Spec (generated; do not edit)

**Self-hosted invoicing where staff issue estimates and invoices under a chosen company, collect payments, track expenses and let customers review documents in a portal.**  (size M)

**Users:** admin: Company member holding the per-company super admin role with every scoped ability; member: Company member with a company-scoped role granting a subset of abilities such as create-invoice or delete-payment; customer: Customer with portal access who logs into the customer guard to view own documents and accept or reject estimates; api_client: External integration authenticated with a Sanctum token, subject to the same abilities and company header rules

**Scope:** multi-company tenancy resolved from the company request header, membership and per-company roles and abilities; company default data and settings: numbering templates, currencies, tax and discount per item, due and expiry days; customers with portal access, addresses and currency locking; estimates and their lifecycle including expiration and conversion into invoices; invoices with dual status and paid status, payments application, overdue flag and retrospective edit control; recurring invoices defined by a cron frequency with limits, generating and optionally sending invoices; payments recorded by mode and linked to invoices, expenses with categories and receipts; the catalog of items, units, tax types, currencies, exchange-rate providers and payment methods

**Out of scope:** user registration, password recovery, login screens and session handling; module store mechanics, update wizard and installation flow internals; dashboards, widgets, Vue screens, PDF templates, mail delivery and notification template editing; customer portal visual design, file serving internals and third-party driver implementations

## companies (CMP) - Multi-company tenancy resolved from the company request header, membership, company-scoped roles and abilities, seeded default settings and the serial-number formatting service.
- **Company**: id, name, slug, logo, owner_id
- **User**: id, name, email, password, phone
- **UserCompany**: user_id, company_id
- **Role**: id, name, company_id
- **Setting**: company_id, option, value
- `CMP-R01` The active company is resolved from the 'company' HTTP request header; a missing header or a company the user does not belong to silently falls back to the user's first company instead of failing the request.
- `CMP-R02` Every tenantable model filters rows by the resolved company id through the whereCompany scope reading the request header, so users in several companies see only the active company's rows.
- `CMP-R03` A user belongs to many companies through the user_companies pivot; company-scoped abilities are granted by Bouncer roles evaluated per company, and each company seeds a 'super admin' role holding every ability.
- `CMP-R04` Creating a company seeds default settings and reference data: payment methods, units, roles, item discount and tax flags, due-date and expiry-day settings, public-link expiry and numbering templates.
- `CMP-R05` Seeded defaults include invoice_set_due_date_automatically YES with invoice_due_date_days 7, estimate_expiry_date_days 7, automatically_expire_public_links YES with link_expiry_days 7, retrospective_edits allow, and tax_per_item and discount_per_item set to NO.
- `CMP-R06` Company settings are per-company option-value pairs read through CompanySetting::getSetting; settings like currency, tax_per_item and estimate_convert_action drive document payload building at request time.
- `CMP-R07` Document numbers are rendered from per-company templates using placeholders: SERIES:x literal prefix, DELIMITER:y separator, SEQUENCE:n zero-padded counter, CUSTOMER_SERIES customer prefix, CUSTOMER_SEQUENCE per-customer counter, DATE_FORMAT date and RANDOM_SEQUENCE random digits.
- `CMP-R08` Each company keeps a global sequence_number counter plus per-customer customer_sequence_number counters, so templates can number documents globally or per customer; defaults produce formats like INV-000001, EST-000001 and PAY-000001.
- `CMP-R09` The company slug routes the public customer portal under /{company:slug}/customer, and the company logo lives in a media collection used on documents and PDFs.
- `CMP-R10` Listing endpoints read the company header for scoping, so the same user can list different datasets simply by changing the header.

**Stories:**
- `CMP-UC01` [P1] Admin works in a second company via the company header (CMP-R01, CMP-R02, CMP-R03, CMP-R04)
  - Given an admin belonging to two companies, when they send a request with the second company's header, then only that company's rows are returned and abilities of their role in that company apply
  - Given a request without a company header or with a foreign company id, when it arrives, then the user's first company becomes active instead of an authorization error
- `CMP-UC02` [P1] Company seeds defaults and numbers its first documents (CMP-R04, CMP-R05, CMP-R07, CMP-R08)
  - Given a newly created company, when its owner lists settings, then the seeded defaults for due days, expiry days, link expiry, retrospective edits and item tax flags exist
  - Given a fresh company, when the next invoice number is requested, then the rendered template yields the first sequence such as INV-000001
- `CMP-UC03` [P2] Per-customer numbering uses the customer sequence (CMP-R07, CMP-R08)
  - Given a template using CUSTOMER_SERIES and CUSTOMER_SEQUENCE, when two invoices are issued to the same customer, then the customer-scoped counter increments independently of the global sequence

## customers (CUS) - Customer records with billing and shipping addresses, currency locking, per-customer numbering prefix and the customer portal where customers review their own documents and answer estimates.
- **Customer**: id, company_id, name, email, contact_name, phone, website, currency_id, prefix, enable_portal, password, creator_id
- **Address**: id, type, name, address_street_1, city, state, country_id, zip
- `CUS-R01` A customer belongs to exactly one company and carries contact fields plus a currency_id that drives the currency forced onto their estimates, invoices, payments and recurring invoices.
- `CUS-R02` Customers hold typed billing and shipping addresses that are replaced together when the customer is updated.
- `CUS-R03` A customer currency cannot be changed once financial records exist: when the customer already has estimates, invoices, payments or recurring invoices, an update with a different currency is rejected with you_cannot_edit_currency.
- `CUS-R04` The customer prefix feeds the CUSTOMER_SERIES numbering placeholder and each customer owns an independent sequence counter for CUSTOMER_SEQUENCE templates.
- `CUS-R05` Enabling portal access stores a bcrypt password on the customer; the customer then logs into the auth:customer guard used by the /{company:slug}/customer routes.
- `CUS-R06` Every customer-portal endpoint loads records through the company resolved in the route and filters by the authenticated customer id, so a customer only ever sees their own invoices, estimates, payments and expenses.
- `CUS-R07` In the portal a customer can accept or reject an estimate by submitting its new status; the lookup fails with estimate_not_found when the estimate belongs to another customer.
- `CUS-R08` Customers are deleted in bulk through a delete endpoint that receives a list of ids.
- `CUS-R09` Customer-facing totals on invoices, estimates and payments are stored in the customer currency plus company-currency base equivalents.

**Stories:**
- `CUS-UC01` [P1] Admin issues documents in the customer's own currency (CUS-R01, CUS-R03, CUS-R09)
  - Given a customer whose currency differs from the company currency, when an invoice is created, then the invoice stores the customer currency and an exchange rate is required
  - Given a customer who already has an invoice, when an update tries to change their currency, then it is rejected with you_cannot_edit_currency
- `CUS-UC02` [P1] Customer reviews and answers an estimate in the portal (CUS-R05, CUS-R06, CUS-R07)
  - Given a customer with portal access, when they log in and open their estimates, then only their own company's estimates addressed to them are listed
  - Given their own estimate, when they submit an accepted status, then the estimate status is updated
  - Given an estimate belonging to another customer, when they submit a status, then estimate_not_found is returned
- `CUS-UC03` [P2] Customer prefix drives per-customer document numbers (CUS-R04)
  - Given a template with CUSTOMER_SERIES and CUSTOMER_SEQUENCE, when a document is issued for a customer with prefix JD, then the number embeds JD and that customer's own counter

## catalog (CAT) - Reference data feeding documents and payments - items and units, tax types, currencies with exchange-rate providers and logs, payment methods, custom fields and reusable notes.
- **Item**: id, company_id, name, description, price, unit_id, creator_id
- **Unit**: id, company_id, name
- **TaxType**: id, company_id, name, percent, type, collective_tax
- **Currency**: id, name, code, symbol, precision
- **ExchangeRateProvider**: id, company_id, driver, driver_config, active
- **ExchangeRateLog**: id, company_id, base_currency_id, currency_id, exchange_rate
- **PaymentMethod**: id, company_id, name
- **CustomField**: id, company_id, model_type, label, type, options, is_required
- **Note**: id, company_id, name, notes, type
- `CAT-R01` Items are company-scoped sellable entries with a price in integer cents and an optional unit; an item can carry its own tax types that are applied to documents depending on company settings.
- `CAT-R02` Tax types hold a float percent and a type: GENERAL taxes are managed by the company while MODULE taxes are seeded by installed modules.
- `CAT-R03` The company settings tax_per_item and discount_per_item decide whether taxes and discounts are handled per line or per document; document payloads take both flags from settings, never from the request.
- `CAT-R04` Currencies are a global shared table; each company picks its currency in settings and each customer picks one on their record.
- `CAT-R05` Exchange-rate providers are configured per company with a driver name and a JSON driver_config; the active provider supplies rates used to fill exchange_rate on multi-currency documents.
- `CAT-R06` An ExchangeRateLog entry is recorded whenever an estimate, invoice or expense is saved in a currency different from the company currency, storing the base currency, foreign currency and applied rate.
- `CAT-R07` Payment methods are seeded per company (Cash, Check, Credit Card, Bank Transfer) and can be extended; they are referenced by payments and expenses.
- `CAT-R08` Custom fields are defined per company against a model type and their values are stored per record through a polymorphic fields relation; recurring invoices copy custom field values onto generated invoices.
- `CAT-R09` Notes are reusable company-scoped texts attached to estimates, invoices and payments by type.

**Stories:**
- `CAT-UC01` [P1] Admin configures per-item taxes before invoicing (CAT-R01, CAT-R02, CAT-R03)
  - Given tax_per_item set to YES in company settings, when an invoice is created, then item-level taxes are kept on the document lines
  - Given a discount flag sent in the request, when the invoice payload is built, then discount_per_item is read from settings and the request value is ignored
- `CAT-UC02` [P1] Foreign-currency document writes an exchange-rate log (CAT-R04, CAT-R05, CAT-R06)
  - Given a customer billed in a currency different from the company currency, when an invoice is saved, then an ExchangeRateLog entry records base currency, foreign currency and the applied rate
  - Given a document in the company currency, when it is saved, then the exchange rate is forced to 1 and no foreign-rate log is needed
- `CAT-UC03` [P2] Custom field values survive recurring generation (CAT-R08)
  - Given a recurring invoice holding custom field values, when it generates an invoice, then the values are copied onto the new invoice

## estimates (EST) - Estimate lifecycle from draft to viewed with expiration and customer decisions, plus conversion of an estimate into a draft invoice driven by a company setting.
- **Estimate**: id, company_id, customer_id, creator_id, estimate_date, expiry_date, estimate_number, status, template_name, discount, discount_type, discount_val, sub_total, tax, total, currency_id, exchange_rate, base_sub_total, base_discount_val, base_tax, base_total, unique_hash
- **EstimateItem**: id, estimate_id, item_id, name, description, quantity, price, discount_type, discount_val, total, tax
- **EstimateTax**: id, estimate_id, estimate_item_id, tax_type_id, percent, amount
- States Estimate: DRAFT -> SENT | SENT -> VIEWED | VIEWED -> ACCEPTED | VIEWED -> REJECTED | DRAFT -> EXPIRED | SENT -> EXPIRED | VIEWED -> EXPIRED
- `EST-R01` Creating an estimate requires estimate_date, customer_id, a non-empty items array and an estimate_number unique within the company; expiry_date is nullable and templates apply default expiry days.
- `EST-R02` Totals are trusted as sent (sub_total, tax, discount_val, total in integer cents); the server only derives base_* equivalents by multiplying each total by the exchange rate.
- `EST-R03` When the customer currency differs from the company currency the request must carry exchange_rate; when both match, exchange_rate is forced to 1 regardless of the submitted value.
- `EST-R04` Estimate status follows DRAFT -> SENT -> VIEWED and then ACCEPTED or REJECTED; the change-status endpoint writes the submitted status directly on the record.
- `EST-R05` A daily job marks estimates whose expiry_date has passed as EXPIRED unless they are already ACCEPTED, REJECTED or EXPIRED.
- `EST-R06` The default expiry comes from the estimate_expiry_date_days setting (seeded 7 days after the estimate date).
- `EST-R07` Converting an estimate creates a DRAFT invoice copying customer, dates, items, taxes, discounts, totals and exchange rate, and allocates a new invoice number from the invoice template.
- `EST-R08` The converted invoice template renames estimate* templates to invoice* and falls back to invoice1 when no matching template exists.
- `EST-R09` After conversion, the estimate_convert_action setting decides what happens to the source estimate: delete_estimate removes it, mark_estimate_as_accepted sets status ACCEPTED and no_action leaves it untouched.
- `EST-R10` Each estimate carries a unique_hash powering the public PDF route /estimates/pdf/{hash}; the automatically_expire_public_links and link_expiry_days settings control link expiry.
- `EST-R11` In the customer portal an estimate owner can submit ACCEPTED or REJECTED, which is stored directly as the estimate status.

**Stories:**
- `EST-UC01` [P1] Estimate expires through the daily check (EST-R04, EST-R05, EST-R06)
  - Given a SENT estimate whose expiry_date is in the past, when the daily check runs, then its status becomes EXPIRED
  - Given an ACCEPTED estimate past its expiry_date, when the daily check runs, then its status is unchanged
- `EST-UC02` [P1] Accepted estimate becomes a draft invoice (EST-R07, EST-R08, EST-R09)
  - Given an estimate with items, taxes and a foreign exchange rate, when it is converted, then a DRAFT invoice is created copying all lines, totals and the exchange rate with a fresh invoice number
  - Given estimate_convert_action set to mark_estimate_as_accepted, when conversion finishes, then the source estimate status becomes ACCEPTED
  - Given estimate_convert_action set to delete_estimate, when conversion finishes, then the source estimate is removed
- `EST-UC03` [P2] Multi-currency estimate keeps base equivalents (EST-R02, EST-R03)
  - Given a customer whose currency differs from the company currency, when an estimate is saved without exchange_rate, then validation fails
  - Given a customer in the company currency, when an estimate submits exchange_rate 3, then the stored rate is 1 and base totals equal the totals

## invoices (INV) - Invoice lifecycle with independent status and paid_status fields, due amount tracking, overdue flagging, retrospective edit control, public PDF links and recurring invoices that generate invoices on a cron schedule.
- **Invoice**: id, company_id, customer_id, creator_id, recurring_invoice_id, invoice_date, due_date, invoice_number, status, paid_status, overdue, sent, viewed, due_amount, template_name, discount, discount_type, discount_val, sub_total, tax, total, currency_id, exchange_rate, base_sub_total, base_discount_val, base_tax, base_total, base_due_amount, unique_hash
- **InvoicePaidStatus**: invoice_id, value
- **InvoiceItem**: id, invoice_id, item_id, name, description, quantity, price, discount_type, discount_val, total, tax
- **InvoiceTax**: id, invoice_id, invoice_item_id, tax_type_id, percent, amount
- **RecurringInvoice**: id, company_id, customer_id, creator_id, starts_at, frequency, next_invoice_at, limit_by, limit_count, limit_date, status, send_automatically, sub_total, tax, total, currency_id, exchange_rate, due_amount
- States Invoice: DRAFT -> SENT | SENT -> VIEWED | VIEWED -> COMPLETED | DRAFT -> COMPLETED | SENT -> COMPLETED
- States InvoicePaidStatus: UNPAID -> PARTIALLY_PAID | UNPAID -> PAID | PARTIALLY_PAID -> PAID | PARTIALLY_PAID -> UNPAID | PAID -> PARTIALLY_PAID | PAID -> UNPAID
- States RecurringInvoice: ACTIVE -> ON_HOLD | ACTIVE -> COMPLETED | ON_HOLD -> ACTIVE | ON_HOLD -> COMPLETED
- `INV-R01` Creating an invoice requires invoice_date, customer_id, a non-empty items array, a template_name and an invoice_number unique within the company; due_date is nullable and defaults to invoice_due_date_days after the invoice date when invoice_set_due_date_automatically is YES.
- `INV-R02` An invoice tracks two independent fields: status (DRAFT, SENT, VIEWED, COMPLETED) and paid_status (UNPAID, PARTIALLY_PAID, PAID); new invoices start DRAFT or SENT and always UNPAID.
- `INV-R03` due_amount starts equal to total; recomputation looks at the remainder after a payment - zero marks the invoice COMPLETED and PAID, a remainder equal to total marks it UNPAID and any other remainder marks it PARTIALLY_PAID while keeping the pre-payment status via the sent and viewed flags.
- `INV-R04` Marking an invoice SENT through the status endpoint sets the sent flag; marking it COMPLETED forces paid_status PAID and due_amount zero even without a payment.
- `INV-R05` Totals are trusted as sent in integer cents; the server derives base_sub_total, base_discount_val, base_tax, base_total and base_due_amount by multiplying each by the exchange rate.
- `INV-R06` When the customer currency differs from the company currency the request must carry exchange_rate; when both match, exchange_rate is forced to 1.
- `INV-R07` The retrospective_edits setting gates invoice editing: allow permits any change, disable_on_invoice_sent blocks edits after SENT, disable_on_invoice_partial_paid after PARTIALLY_PAID and disable_on_invoice_paid after PAID.
- `INV-R08` Deleting an invoice is rejected when payments are linked to it; allowed deletions are done in bulk through a delete endpoint and also remove the invoice transactions.
- `INV-R09` A daily job flags overdue on invoices whose due_date passed and whose status is not COMPLETED or DRAFT; overdue is a boolean flag, not a status value.
- `INV-R10` Each invoice carries a unique_hash powering the public PDF route /invoices/pdf/{hash} subject to the public-link expiry settings.
- `INV-R11` Invoice numbers come from the per-company invoice template and are validated unique per company on both create and update.
- `INV-R12` A recurring invoice stores a raw cron expression as frequency and a starts_at; next_invoice_at is computed from both whenever the recurring invoice is saved.
- `INV-R13` Recurring invoice status is ACTIVE, ON_HOLD or COMPLETED; limit_by is NONE, COUNT or DATE and limit_count is required only for COUNT while limit_date is required only for DATE.
- `INV-R14` The scheduler registers one cron job per ACTIVE recurring invoice in the company's timezone; generateInvoice creates a full DRAFT UNPAID invoice copying items, taxes, totals and custom fields, and when send_automatically is set the invoice is emailed to the customer.
- `INV-R15` Deleting a recurring invoice only detaches the children by nulling their recurring_invoice_id; the generated invoices survive.

**Stories:**
- `INV-UC01` [P1] Invoice goes from draft to paid through payments (INV-R01, INV-R02, INV-R03, INV-R04)
  - Given a new invoice of total 100, when it is created, then status is DRAFT, paid_status UNPAID and due_amount 100
  - Given a SENT invoice, when a payment of 40 is applied, then paid_status becomes PARTIALLY_PAID, due_amount 60 and status stays SENT
  - Given the same invoice, when a payment of 60 is applied, then status becomes COMPLETED and paid_status PAID
- `INV-UC02` [P1] Retrospective edits setting blocks editing a paid invoice (INV-R07, INV-R08)
  - Given retrospective_edits disable_on_invoice_paid, when an update targets a PAID invoice, then the update is rejected
  - Given an invoice with a recorded payment, when bulk delete includes it, then deletion is rejected for that invoice
- `INV-UC03` [P1] Recurring invoice generates and emails an invoice (INV-R12, INV-R13, INV-R14)
  - Given an ACTIVE recurring invoice with frequency '0 9 * * 1' and starts_at next Monday, when it is saved, then next_invoice_at equals the next Monday 09:00 in the company timezone
  - Given that recurring invoice with send_automatically true, when the scheduler fires, then a DRAFT UNPAID invoice copying items and totals is created and emailed to the customer
- `INV-UC04` [P2] Past-due invoice is flagged overdue (INV-R09)
  - Given a SENT invoice with due_date yesterday, when the daily check runs, then overdue becomes true while status stays SENT
  - Given a DRAFT invoice with due_date yesterday, when the daily check runs, then overdue stays false

## payments (PAY) - Customer payments recorded by mode and applied to invoice due amounts, and business expenses with categories and receipt uploads; both keep base-currency equivalents.
- **Payment**: id, company_id, customer_id, creator_id, invoice_id, payment_method_id, payment_date, payment_number, payment_mode, amount, currency_id, exchange_rate, base_amount, notes, unique_hash
- **Expense**: id, company_id, customer_id, creator_id, expense_category_id, payment_method_id, expense_date, amount, currency_id, exchange_rate, base_amount, notes
- **ExpenseCategory**: id, company_id, name, description
- **Transaction**: id, company_id, type, amount, transaction_uuid
- `PAY-R01` Creating a payment requires payment_date, customer_id, amount and a payment_number unique within the company; invoice_id and payment_method_id are optional.
- `PAY-R02` Payment mode is one of the fixed values: CHECK, OTHER, CASH, CREDIT_CARD or BANK_TRANSFER.
- `PAY-R03` The payment currency is forced to the customer currency; when that differs from the company currency an exchange_rate is required, and base_amount is amount multiplied by the stored rate.
- `PAY-R04` A payment linked to an invoice subtracts its amount from the invoice due_amount, which recomputes the invoice paid_status and status from the remainder.
- `PAY-R05` Updating a payment first restores the due_amount it previously subtracted, then applies the new amount to the (possibly different) invoice.
- `PAY-R06` Deleting a payment adds its amount back to the linked invoice due_amount; deletions are done in bulk through a delete endpoint.
- `PAY-R07` Every payment create or update dispatches a job that regenerates the payment PDF; each payment also carries a unique_hash powering the public route /payments/pdf/{hash}.
- `PAY-R08` A payment can be generated automatically from a transaction matching an invoice total, which builds the payment record and applies it to the invoice in one step.
- `PAY-R09` Creating an expense requires expense_date, expense_category_id, amount and currency_id; customer_id and payment_method_id are optional.
- `PAY-R10` An expense receipt is a single uploaded file restricted to jpg, png, pdf, doc, docx, xls, xlsx, ppt and pptx up to 20 MB, stored in the receipts media collection and replaced when a new file is uploaded.
- `PAY-R11` An expense in a currency different from the company currency requires exchange_rate and stores base_amount as amount times rate; same-currency expenses force the rate to 1.
- `PAY-R12` Expenses linked to a customer appear in that customer's portal expense list.

**Stories:**
- `PAY-UC01` [P1] Payment settles an invoice partially then fully (PAY-R01, PAY-R03, PAY-R04)
  - Given an invoice with due_amount 100, when a payment of 40 is recorded against it, then the invoice due_amount drops to 60 and its paid_status reflects the remainder
  - Given the same invoice, when a payment of 60 is recorded, then the invoice due_amount becomes 0 and the invoice is COMPLETED and PAID
- `PAY-UC02` [P1] Editing and deleting payments rebalances the invoice (PAY-R05, PAY-R06)
  - Given a payment of 40 on an invoice, when the payment amount is edited to 50, then the invoice due_amount is first restored and then reduced by 50
  - Given a payment on an invoice, when the payment is deleted, then the invoice due_amount is increased back by the payment amount
- `PAY-UC03` [P2] Foreign-currency expense keeps base amount (PAY-R09, PAY-R10, PAY-R11)
  - Given an expense in a currency different from the company currency, when it is saved without exchange_rate, then validation fails
  - Given a receipt larger than 20 MB or in an unlisted format, when the expense is saved, then validation fails

## Non-functional
- `NF01` Monetary values are stored as integer cents on document, payment and expense rows; client-supplied totals are persisted as sent and only base currency equivalents are derived server-side.
- `NF02` Every tenantable row carries company_id resolved from the company request header; document and payment numbers are unique per company, never globally.
- `NF03` The company header falls back to the user's first company when missing or inaccessible, so requests are never rejected for a bad tenant header.
- `NF04` Multi-currency documents and expenses keep the original amount plus base_amount computed by multiplying the record amount by the stored exchange rate at save time.
- `NF05` Public document access uses a unique hash per invoice, estimate and payment in the URL; scheduled flagging of overdue invoices and expired estimates runs daily.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream crater-invoice/crater at commit 05d5ce26fdd8d9466009163444e944259bc0cc2a on master.
- `A02` The license file is AGPL-3.0 even though composer.json mentions MIT; the LICENSE file wins.
- `A03` Coverage targets the core application; modules, the App Store and update tooling are out of scope.
- `A04` Totals sent by the admin SPA are trusted; the spec does not model client-side computation correctness.

## Constraints
- **team**: na: community-maintained open-source project, no single owning team
- **deadline**: na: no fixed deadline; self-hosted releases follow upstream maintainers
- **budget_monthly**: na: self-hosted app with no mandatory SaaS spend
- **infra_allowed**: ['php', 'laravel', 'mysql', 'mariadb', 'vue', 'nginx', 'docker']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: Laravel 10 / PHP 8 monolith exposing REST endpoints plus Inertia-driven admin screens
- **frontend_admin**: Vue 3 SPA served under /admin
- **frontend_portal**: Blade templates for the public customer portal under /{company:slug}/customer
- **database**: MySQL/MariaDB via Eloquent ORM
- **queue**: Laravel queue workers (database/redis driver) for PDF regeneration and scheduled jobs
- **auth**: Laravel Sanctum tokens for API clients; session guards for admin and customer portal
- `D01` Multi-tenancy is resolved per request from the 'company' header and enforced by a whereCompany global scope on every tenantable model
  - because: NF02 requires company_id on every tenantable row and per-company numbering; a header plus global scope gives isolation without separate databases
  - rejected: Row-level policies or per-company schemas
  - accepted_loss: A missing or foreign header silently falls back to the user's first company (NF03), so misconfigured clients see the wrong tenant's data
  - revisit_when: A customer requires hard tenant isolation guarantees or per-tenant database routing
- `D02` Money is stored as integer cents and totals sent by the admin client are persisted as sent; only base-currency equivalents are derived server-side
  - because: NF01 avoids float drift; trusting client totals keeps the API contract simple for the Vue admin
  - rejected: Server-side recomputation of every document total
  - accepted_loss: A buggy or malicious client can persist inconsistent sub_total/tax/total (A04)
  - revisit_when: Totals must be auditable or clients other than the bundled SPA are supported
- `D03` Recurring invoices and daily overdue/expiry flagging run as cron-scheduled Laravel jobs inside the same deployment
  - because: constraints allow only a single-node PHP/MySQL deployment; no external scheduler or queue infrastructure is required
  - rejected: External workflow engine or dedicated scheduler service
  - accepted_loss: Scheduling granularity is limited to cron and jobs share the web deployment's resources
  - revisit_when: Volume or scheduling precision outgrows a single node
- `D04` Public document access (PDFs, estimate accept/reject) uses per-document unique_hash in the URL instead of customer accounts for documents
  - because: NF05 lets customers review documents without portal login; hash acts as an unguessable capability token
  - rejected: Requiring portal authentication for every public document route
  - accepted_loss: Anyone holding the hash URL can view the document until it is rotated
  - revisit_when: Documents need revocation, expiry or audit of public access

## Data model
- **Item**: id, company_id, name, description, price, unit_id, creator_id
  - company_id -> Company (many-to-one)
  - unit_id -> Unit (many-to-one)
  - creator_id -> User (many-to-one)
- **Unit**: id, company_id, name
  - company_id -> Company (many-to-one)
- **TaxType**: id, company_id, name, percent, type, collective_tax
  - company_id -> Company (many-to-one)
- **Currency**: id, name, code, symbol, precision
- **ExchangeRateProvider**: id, company_id, driver, driver_config, active
  - company_id -> Company (many-to-one)
- **ExchangeRateLog**: id, company_id, base_currency_id, currency_id, exchange_rate
  - company_id -> Company (many-to-one)
  - base_currency_id -> Currency (many-to-one)
  - currency_id -> Currency (many-to-one)
- **PaymentMethod**: id, company_id, name
  - company_id -> Company (many-to-one)
- **CustomField**: id, company_id, model_type, label, type, options, is_required
  - company_id -> Company (many-to-one)
- **Note**: id, company_id, name, notes, type
  - company_id -> Company (many-to-one)
- **Company**: id, name, slug, logo, owner_id
  - owner_id -> User (many-to-one)
- **User**: id, name, email, password, phone
- **UserCompany**: user_id, company_id
  - user_id -> User (many-to-one)
  - company_id -> Company (many-to-one)
- **Role**: id, name, company_id
  - company_id -> Company (many-to-one)
- **Setting**: company_id, option, value
  - company_id -> Company (many-to-one)
- **Customer**: id, company_id, name, email, contact_name, phone, website, currency_id, prefix, enable_portal, password, creator_id
  - company_id -> Company (many-to-one)
  - currency_id -> Currency (many-to-one)
  - creator_id -> User (many-to-one)
- **Address**: id, type, name, address_street_1, city, state, country_id, zip
- **Estimate**: id, company_id, customer_id, creator_id, estimate_date, expiry_date, estimate_number, status, template_name, discount, discount_type, discount_val, sub_total, tax, total, currency_id, exchange_rate, base_sub_total, base_discount_val, base_tax, base_total, unique_hash
  - company_id -> Company (many-to-one)
  - customer_id -> Customer (many-to-one)
  - creator_id -> User (many-to-one)
  - currency_id -> Currency (many-to-one)
- **EstimateItem**: id, estimate_id, item_id, name, description, quantity, price, discount_type, discount_val, total, tax
  - estimate_id -> Estimate (many-to-one)
  - item_id -> Item (many-to-one)
- **EstimateTax**: id, estimate_id, estimate_item_id, tax_type_id, percent, amount
  - estimate_id -> Estimate (many-to-one)
  - estimate_item_id -> EstimateItem (many-to-one)
  - tax_type_id -> TaxType (many-to-one)
- **Invoice**: id, company_id, customer_id, creator_id, recurring_invoice_id, invoice_date, due_date, invoice_number, status, paid_status, overdue, sent, viewed, due_amount, template_name, discount, discount_type, discount_val, sub_total, tax, total, currency_id, exchange_rate, base_sub_total, base_discount_val, base_tax, base_total, base_due_amount, unique_hash
  - company_id -> Company (many-to-one)
  - customer_id -> Customer (many-to-one)
  - creator_id -> User (many-to-one)
  - recurring_invoice_id -> RecurringInvoice (many-to-one)
  - currency_id -> Currency (many-to-one)
- **InvoicePaidStatus**: invoice_id, value
  - invoice_id -> Invoice (many-to-one)
- **InvoiceItem**: id, invoice_id, item_id, name, description, quantity, price, discount_type, discount_val, total, tax
  - invoice_id -> Invoice (many-to-one)
  - item_id -> Item (many-to-one)
- **InvoiceTax**: id, invoice_id, invoice_item_id, tax_type_id, percent, amount
  - invoice_id -> Invoice (many-to-one)
  - invoice_item_id -> InvoiceItem (many-to-one)
  - tax_type_id -> TaxType (many-to-one)
- **RecurringInvoice**: id, company_id, customer_id, creator_id, starts_at, frequency, next_invoice_at, limit_by, limit_count, limit_date, status, send_automatically, sub_total, tax, total, currency_id, exchange_rate, due_amount
  - company_id -> Company (many-to-one)
  - customer_id -> Customer (many-to-one)
  - creator_id -> User (many-to-one)
  - currency_id -> Currency (many-to-one)
- **Payment**: id, company_id, customer_id, creator_id, invoice_id, payment_method_id, payment_date, payment_number, payment_mode, amount, currency_id, exchange_rate, base_amount, notes, unique_hash
  - company_id -> Company (many-to-one)
  - customer_id -> Customer (many-to-one)
  - creator_id -> User (many-to-one)
  - invoice_id -> Invoice (many-to-one)
  - payment_method_id -> PaymentMethod (many-to-one)
  - currency_id -> Currency (many-to-one)
- **Expense**: id, company_id, customer_id, creator_id, expense_category_id, payment_method_id, expense_date, amount, currency_id, exchange_rate, base_amount, notes
  - company_id -> Company (many-to-one)
  - customer_id -> Customer (many-to-one)
  - creator_id -> User (many-to-one)
  - expense_category_id -> ExpenseCategory (many-to-one)
  - payment_method_id -> PaymentMethod (many-to-one)
  - currency_id -> Currency (many-to-one)
- **ExpenseCategory**: id, company_id, name, description
  - company_id -> Company (many-to-one)
- **Transaction**: id, company_id, type, amount, transaction_uuid
  - company_id -> Company (many-to-one)

## Contracts
- Contract `tenant-resolution` [http] companies -> customers -> catalog -> estimates -> invoices -> payments (CMP-R01, CMP-R02, CMP-R10)
  - idempotency: Read endpoints are idempotent; the company header fallback is deterministic per user (CMP-R03)
- Contract `document-lifecycle` [http] invoices -> payments -> estimates (INV-R02, INV-R04, INV-R09, INV-R11)
  - idempotency: Status and paid_status transitions are guarded per endpoint; bulk deletes are idempotent on id lists (INV-R08)
- Contract `payment-application` [http] payments -> invoices (PAY-R04, PAY-R05, PAY-R06, PAY-R08)
  - idempotency: Update restores then re-applies due_amount so repeated updates converge (PAY-R05)
- Contract `estimate-conversion` [http] estimates -> invoices (EST-R07, EST-R08, EST-R09)
  - idempotency: Conversion is guarded by the estimate status; estimate_convert_action controls the source state (EST-R09)
- Contract `recurring-invoice-scheduler` [job] invoices -> invoices (INV-R12, INV-R13, INV-R14, INV-R15)
  - idempotency: Each ACTIVE recurring invoice owns one cron registration; next_invoice_at bounds duplicate generation (INV-R14)
  - on_failure: Failed generation leaves next_invoice_at for the next cron tick; job errors are logged, not retried inline
- Contract `overdue-and-expiry-flags` [job] invoices -> invoices -> estimates (INV-R09, EST-R05, EST-R06)
  - idempotency: Daily flagging is idempotent: overdue and EXPIRED are boolean/date-derived flags (INV-R09, EST-R05)
  - on_failure: A failed run is retried on the next daily schedule; flags are recomputed from dates, not events
- Contract `payment-pdf-job` [job] payments -> PDF Storage (PAY-R07)
  - idempotency: Regeneration overwrites the same PDF artifact per payment (PAY-R07)
  - on_failure: Queue failure leaves the previous PDF in place; the job can be re-dispatched manually
- Contract `customer-portal` [screen] customers -> Customer Portal (CUS-R06, CUS-R07, CUS-R09)
- Contract `public-document-access` [http] invoices -> Customer Portal (EST-R10, INV-R10, CUS-R07)
  - idempotency: Hash URLs are read-only GETs; estimate accept/reject updates status once (EST-R11)

---
Gate status: OK
