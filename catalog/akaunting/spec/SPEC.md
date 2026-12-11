# Spec (generated; do not edit)

**Self-hosted online accounting where users manage companies, issue invoices and bills, record payments and transfers, reconcile statements and read financial reports.**  (size M)

**Users:** admin: Company staff with full access including user management, settings, API key and module administration; manager: Company staff with full operational access to sales, purchases, banking, items and reports but not user management; accountant: Company staff member with read-only access to documents, banking, items, contacts and reports; api_client: External integration authenticated with a company API token, using the same validation and permission rules; portal_customer: Contact of a company with a user account limited to the client portal (own invoices, payments, profile)

**Scope:** multi-company tenancy, membership, switching, per-company settings and seeded role permissions; invoice and bill lifecycle with items, taxes, discounts, totals, statuses, history and numbering; recurring document and transaction schedules, limits and automatic generation; income and expense transactions, document payments, matching, splits and inter-account transfers; bank accounts, balances, statement reconciliation and reconciled-transaction protections; contacts, items, categories, taxes and currencies that feed documents and transactions; core financial reports and scheduled invoice and bill reminders

**Out of scope:** user authentication, registration, invitations, password recovery and session handling; module store mechanics, cloud plan limits internals and payment gateway module implementations; dashboards, widgets, UI screens, import and export file formats and PDF or print layouts; install and update wizards, firewall, email delivery internals and notification template editing

## companies (CMP) - Multi-company tenancy, membership and switching, per-company settings, seeded roles and permissions, company creation and deletion.
- **Company**: id, name, email, tax_number, phone, address, country, enabled, created_by
- **User**: id, name, email, password, locale, enabled, landing_page, last_logged_in_at
- **UserCompany**: user_id, company_id
- **Role**: id, name, display_name, permissions
- **Setting**: company_id, key, value
- States Company: enabled -> disabled | disabled -> enabled
- `CMP-R01` Every tenantable model is filtered by the current company id through a global scope; bypassing it requires an explicit all-companies scope used only by system jobs.
- `CMP-R02` The current company is identified from the company id on the request; a missing company id aborts the request and a user not attached to that company is rejected unless the URL is validly signed.
- `CMP-R03` A user belongs to many companies through user_companies and can only operate inside a company attached to them; switching companies replaces the current tenant for the session.
- `CMP-R04` Making a company current rebinds the tenant and reloads settings, currencies and category types scoped to that company.
- `CMP-R05` Creating a company seeds its settings, currencies, categories, dashboards and email templates, attaches the creating user, and enables the chosen default currency with rate 1.
- `CMP-R06` Permissions follow the verb-group-resource naming, and the seeded roles are admin with full access, manager without user management, accountant read-only and customer restricted to the client portal.
- `CMP-R07` The active company cannot be deleted; deleting another company requires membership and cascades through every tenant-owned record of that company.
- `CMP-R08` Number sequences are stored in per-company settings, so each company numbers its own invoices, bills and transactions independently.
- `CMP-R09` A disabled company no longer runs recurring schedules or reminders; schedules of a missing, disabled or dormant company can be soft-deleted by the prune option.
- `CMP-R10` A company is considered dormant for scheduled work when no attached user logged in during the last 3 months.
- `CMP-R11` Listing page size defaults to the company default.list_limit setting, and API callers get their requested limit capped by the configured API list limit.

**Stories:**
- `CMP-UC01` [P1] Admin creates a second company and switches into it (CMP-R01, CMP-R02, CMP-R03, CMP-R04, CMP-R05)
  - Given an admin attached to one company, when they create another company, then the new company is seeded, attached to the admin and can be made current
  - Given the new company is current, when a document list runs, then only rows of that company are returned
  - Given a user not attached to a company, when they open a route of that company without a signature, then the request is rejected
- `CMP-UC02` [P2] Admin deletes a company they no longer need (CMP-R07)
  - Given a non-current company the admin belongs to, when it is deleted, then all its tenant-owned records are removed and the previous current company is restored
  - Given the currently active company, when deletion is requested, then it is rejected
- `CMP-UC03` [P2] Daily scheduler skips dormant and disabled companies (CMP-R09, CMP-R10)
  - Given a disabled company with an active schedule, when the recurring check runs, then no child record is created for that company
  - Given a company whose users last logged in over 3 months ago, when the recurring check runs with prune, then its schedule is soft-deleted

## documents (DOC) - Unified invoice and bill entity with items, per-line and global discounts, five tax types, totals, history, statuses, numbering, sharing and recurring templates.
- **Document**: id, company_id, type, document_number, order_number, status, issued_at, due_at, amount, currency_code, currency_rate, discount_type, discount_rate, category_id, contact_id, contact_name, contact_email, parent_id
- **DocumentItem**: id, document_id, item_id, name, sku, quantity, price, tax, discount_type, discount_rate, total
- **DocumentItemTax**: id, document_id, document_item_id, tax_id, name, amount
- **DocumentTotal**: id, document_id, code, name, amount, sort_order
- **DocumentHistory**: id, document_id, status, notify, description
- **Recurring**: id, recurable, frequency, interval, started_at, status, limit_by, limit_count, limit_date, auto_send
- States Document: draft -> sent -> viewed -> partial -> paid | draft -> received -> partial -> paid | cancelled -> draft | any accrued -> cancelled
- States Recurring: active -> ended | active -> completed
- `DOC-R01` Invoice, invoice-recurring, bill and bill-recurring are the document types; invoices map to customers and income and bills map to vendors and expenses, including the matching contact, category and transaction types.
- `DOC-R02` document_number is unique among live documents of the same company and type; a submitted number already in use is replaced by the next free number instead of failing.
- `DOC-R03` The document amount is always recomputed from items, taxes and totals, never taken from the request.
- `DOC-R04` The next number is the per-company number prefix plus the next counter padded to the configured digits, and consuming it increments the counter.
- `DOC-R05` issued_at and due_at are required datetimes with issued_at before or equal to due_at.
- `DOC-R06` A discount is percentage capped at 100 or fixed capped at the discounted amount; a document discount submitted without a type is stored and applied as fixed.
- `DOC-R07` Line taxes apply in a fixed order, with inclusive taxes extracted from the discounted price, fixed taxes adding rate times quantity, normal taxes on the discounted net, withholding taxes subtracting and compound taxes on the running total.
- `DOC-R08` A document line without an item id creates a catalog item using the line price as both sale and purchase price.
- `DOC-R09` Statuses paid and partial are only ever derived from recorded transactions; writes that set them directly are rejected for API callers.
- `DOC-R10` Marking sent or received does not override partial or paid, a zero-amount document marked that way becomes paid, and viewed applies only from sent.
- `DOC-R11` Cancelling a document deletes its transactions and recurring schedule and sets status cancelled; it is forbidden while any of its transactions is reconciled.
- `DOC-R12` Restoring a cancelled document sets its status back to draft.
- `DOC-R13` A recurring document is a template whose schedule clones it into a draft child with the next number on each due date until the count or date limit is met, then the schedule completes.
- `DOC-R14` A schedule requires a frequency of daily, weekly, monthly or yearly, a custom one needs an interval of at least 1, and a limit is either a count or a date.
- `DOC-R15` Updating a document with items rebuilds lines, taxes and totals, and when a paid amount exists the status becomes paid once the new total is at or below it, otherwise partial.

**Stories:**
- `DOC-UC01` [P1] Staff creates an invoice with items, taxes and a discount and sends it (DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R06, DOC-R07, DOC-R10)
  - Given a draft invoice with two taxed items, when it is stored, then its amount equals the computed lines plus taxes minus discounts regardless of any amount sent
  - Given the next invoice number is INV-00042, when the invoice is created, then it takes INV-00042 and the counter moves on
  - Given a draft invoice, when it is marked sent, then its status becomes sent
- `DOC-UC02` [P1] Staff collects payment until the invoice is paid (DOC-R09, TRX-R03, TRX-R04)
  - Given a sent invoice of 100, when a payment of 60 is added, then the invoice status becomes partial
  - Given the partial invoice, when a payment of 40 is added, then the invoice status becomes paid
  - Given an API request writing status paid directly, when it is validated, then it is rejected
- `DOC-UC03` [P1] Staff cancels an unpaid invoice and restores it (DOC-R11, DOC-R12)
  - Given a sent invoice with payments but none reconciled, when it is cancelled, then its transactions are deleted and its status is cancelled
  - Given a cancelled invoice, when it is restored, then its status is draft
  - Given a document with a reconciled transaction, when cancel is requested, then it is rejected
- `DOC-UC04` [P2] Staff schedules a monthly recurring invoice for a customer (DOC-R13, DOC-R14)
  - Given an invoice-recurring template with frequency monthly and a limit of 12 runs, when the daily check reaches a due date, then a draft invoice child is created with the next number
  - Given the template already produced 12 children, when the check runs, then its status becomes completed and no new child is created
- `DOC-UC05` [P2] Staff edits a partially paid invoice to a lower total (DOC-R15)
  - Given a partial invoice with 60 already paid, when its total is edited down to 50, then its status becomes paid
  - Given the same invoice, when its total is edited to 80, then its status stays partial

## transactions (TRX) - Income and expense records linked to accounts, contacts, categories and documents; document payments, matching, splits, inter-account transfers and recurring schedules.
- **Transaction**: id, company_id, type, number, account_id, paid_at, amount, currency_code, currency_rate, document_id, contact_id, category_id, payment_method, reference, parent_id, split_id, reconciled
- **TransactionTax**: id, transaction_id, tax_id, name, amount
- **Transfer**: id, expense_transaction_id, income_transaction_id
- `TRX-R01` Transaction types are income, expense, income-transfer, expense-transfer, income-split, expense-split, income-recurring and expense-recurring; income payments apply to invoices and expense payments to bills.
- `TRX-R02` The transaction number is unique among live transactions of the company and is generated from the per-company transaction number prefix and counter.
- `TRX-R03` A document payment defaults to the unpaid remainder and inherits the document company, contact, category and default account and payment method; one above the remainder is rejected after currency conversion.
- `TRX-R04` Paying exactly the remaining amount sets the document to paid and paying less sets it to partial.
- `TRX-R05` A payment in a currency different from the document is converted with the transaction and document rates before the remainder comparison.
- `TRX-R06` The payment method must be a key of the registered payment methods provided by the core or by installed modules.
- `TRX-R07` The transaction amount must be positive for payments; standalone income or expense records accept zero through the amount rule parameter.
- `TRX-R08` A transfer creates a pair of expense-transfer and income-transfer transactions on two different accounts and converts the amount when the account currencies differ.
- `TRX-R09` A transaction that belongs to a transfer cannot be deleted directly; the transfer must be deleted, which removes both paired transactions.
- `TRX-R10` Splitting a transaction clones it per target document, changes the original type to its split type and requires the sum of the split amounts to equal the original amount.
- `TRX-R11` Matching an existing transaction to a document applies the same remaining-amount check and sets the document to paid or partial.
- `TRX-R12` A reconciled transaction cannot be deleted and a document with any reconciled transaction cannot be cancelled or deleted.
- `TRX-R13` Deleting a document payment reverts the invoice to sent or the bill to received, or to partial while other payments remain.
- `TRX-R14` Recurring transactions use the same schedule model as recurring documents and the daily check clones them on each due date.
- `TRX-R15` Changing the contact of a document propagates the new contact to its non-reconciled transactions.

**Stories:**
- `TRX-UC01` [P1] Staff records a customer payment against an invoice (TRX-R03, TRX-R04, TRX-R05, TRX-R06)
  - Given an invoice of 100 with nothing paid, when a payment is added without an amount, then it defaults to 100 and the invoice becomes paid
  - Given the same invoice, when a payment of 120 is submitted, then it is rejected as over-payment
  - Given an invoice in USD paid from an EUR transaction, when the payment is recorded, then it is converted by the two rates before being compared to the remainder
- `TRX-UC02` [P1] Staff transfers money between two accounts with different currencies (TRX-R08, TRX-R09)
  - Given an EUR account and a USD account, when 100 EUR is transferred, then an expense-transfer of 100 EUR and an income-transfer converted to USD are created as one pair
  - Given a transfer transaction, when deleting only one side is attempted, then it is rejected
- `TRX-UC03` [P2] Staff splits one bank credit across two invoices (TRX-R10, TRX-R11)
  - Given an income transaction of 150, when it is split into 100 for invoice A and 50 for invoice B, then the original becomes income-split, two children are matched to the documents and each document gets paid or partial
  - Given splits summing to 140 for a transaction of 150, when the split is submitted, then it is rejected because the totals differ
- `TRX-UC04` [P2] Staff deletes a wrongly recorded payment (TRX-R12, TRX-R13)
  - Given a paid invoice whose only payment is deleted, when the delete finishes, then the invoice status reverts to sent
  - Given a reconciled transaction, when deletion is attempted, then it is rejected
- `TRX-UC05` [P3] Scheduler generates a monthly recurring expense (TRX-R14, CMP-R09)
  - Given an active expense-recurring template due today, when the recurring check runs for its enabled company, then a new expense transaction is created from the template

## banking (BNK) - Bank accounts with opening balances and computed balances, and statement reconciliations that clear transactions over a non-overlapping period when the difference is zero.
- **Account**: id, company_id, type, name, number, currency_code, opening_balance, bank_name, enabled
- **Reconciliation**: id, company_id, account_id, started_at, ended_at, closing_balance, transactions, reconciled
- States Reconciliation: unreconciled -> reconciled | reconciled -> unreconciled
- `BNK-R01` The balance of an account is its opening balance plus the sum of its income transactions minus the sum of its expense transactions.
- `BNK-R02` The company default account cannot be deleted, and an account can only be disabled or deleted while it is not the default and has no transactions, recurring transactions or reconciliations.
- `BNK-R03` A transfer requires two different accounts of the same company, a positive amount and rates greater than zero.
- `BNK-R04` A reconciliation records the account, a started and ended period and the statement closing balance; its period cannot overlap the period of another reconciled reconciliation of the same account.
- `BNK-R05` Only transactions of the account paid within the period and not already covered by another reconciled period can be checked; submitted keys use the type-id form like income_12 and empty or false values count as unchecked.
- `BNK-R06` Marking a reconciliation reconciled requires a zero difference, computed at the account currency precision as the closing balance minus the opening balance minus the checked incomes plus the checked expenses.
- `BNK-R07` After creation only the reconciled flag and the checked transactions can be updated; account, period and closing balance stay as created.
- `BNK-R08` Unreconciling or deleting a reconciliation clears the reconciled flag of the transactions its period covered so they can be reconciled again.
- `BNK-R09` The opening balance used by a reconciliation is the account opening balance plus incomes minus expenses paid before the period start.
- `BNK-R10` A document counts as fully reconciled when the sum of its reconciled transactions converted to the document currency equals its amount.

**Stories:**
- `BNK-UC01` [P1] Staff reconciles a monthly bank statement (BNK-R04, BNK-R05, BNK-R06, BNK-R09)
  - Given an account with opening balance 0 and a statement from the 1st to the 31st closing at 250, when the staff checks transactions netting 250 and marks reconciled, then the reconciliation is saved as reconciled and those transactions are flagged reconciled
  - Given the same period but a difference of 10, when reconcile is submitted, then it is rejected reporting the difference
  - Given a second reconciliation overlapping the reconciled period, when it is saved, then it is rejected for overlapping
- `BNK-UC02` [P2] Staff corrects a reconciliation that covered a wrong transaction (BNK-R07, BNK-R08)
  - Given a reconciled period, when the staff unchecks a transaction and saves unreconciled, then that transaction is no longer flagged reconciled
  - Given the same reconciliation, when an update tries to change its account or period, then those fields are not accepted
- `BNK-UC03` [P2] Staff tries to remove the default account (BNK-R01, BNK-R02)
  - Given the company default account, when deletion is attempted, then it is rejected
  - Given a non-default account with transactions, when disabling is attempted, then it is rejected
  - Given a non-default account with no transactions, when it is disabled, then it is excluded from balances

## catalog (CAT) - Contacts, items, categories, taxes and currencies that feed documents and transactions, with their validation and relationship-based deletion protections.
- **Contact**: id, company_id, type, name, email, user_id, tax_number, phone, address, country, currency_code, enabled
- **ContactPerson**: id, contact_id, name, email, phone
- **Item**: id, company_id, type, name, description, sale_price, purchase_price, category_id, enabled
- **Category**: id, company_id, name, type, color, enabled
- **Tax**: id, company_id, name, rate, type, enabled
- **Currency**: id, company_id, name, code, rate, precision, enabled, default
- `CAT-R01` Contact types are customer, vendor and employee; customers feed invoices, vendors feed bills and the document routes only accept the matching type.
- `CAT-R02` A contact email, when present, must pass RFC and DNS validation and be unique among live contacts of the same company and type.
- `CAT-R03` A contact, item, category, tax or currency referenced by documents or transactions cannot be deleted, and a contact with such relationships cannot be disabled either.
- `CAT-R04` Creating a customer with create_user makes a portal user for them with the role holding the client portal permission; it fails when a user with that email already exists.
- `CAT-R05` An item is of type product or service and needs at least one of sale price or purchase price; the sale or purchase information flags make the matching price required.
- `CAT-R06` Tax types are normal, inclusive, withholding, fixed and compound and the type decides how the line tax is computed per DOC-R07.
- `CAT-R07` The rate charged on a document line is the one the caller sent for that line, falling back to the tax current rate, so later tax rate changes do not rewrite issued documents.
- `CAT-R08` Category types are income, expense, direct_cost, item and other, and a document or transaction must use a category of the type mapped by its own type.
- `CAT-R09` A currency code is three letters and must belong to the company enabled currencies to be used on documents, transactions, accounts or contacts.
- `CAT-R10` The default currency cannot be deleted and always keeps rate 1; a currency referenced by records cannot be deleted and cannot be disabled either.
- `CAT-R11` Contact email uniqueness also applies against the user account table when the contact has a linked user.

**Stories:**
- `CAT-UC01` [P1] Staff registers a customer with a portal account (CAT-R01, CAT-R02, CAT-R04, CAT-R11)
  - Given a new customer with an email and create_user, when the contact is saved, then a user with the portal customer role is created and attached to the company
  - Given a second customer in the same company with the same email, when it is saved, then it is rejected for the duplicate email
- `CAT-UC02` [P1] Staff configures taxes used on invoice lines (CAT-R06, CAT-R07)
  - Given a compound tax of 10 percent, when it is applied on a line, then it is computed on the running amount after the other taxes per DOC-R07
  - Given a line submitted with tax ids and stored tax rates, when the tax rate later changes, then the issued document keeps the originally charged rate
- `CAT-UC03` [P2] Staff tries to delete a currency that is in use (CAT-R09, CAT-R10)
  - Given the default currency, when deletion is attempted, then it is rejected
  - Given a currency used by an invoice, when deletion is attempted, then it is rejected naming the relationships
- `CAT-UC04` [P2] Staff disables a vendor that has bills (CAT-R03)
  - Given a vendor with bills, when disabling is requested, then it is rejected listing the relationships
  - Given a vendor without any records, when disabling is requested, then it is turned off

## reports (RPT) - Core financial reports on cash or accrual basis, per-report permissions, scheduled invoice and bill reminders and document notification rules.
- **Report**: id, company_id, class, name, description, settings
- **EmailTemplate**: id, company_id, alias, class, name, subject, body
- `RPT-R01` The core report classes are income summary, expense summary, income-expense summary, profit-loss, tax summary and discount summary, each gated by its own reports-* read permission.
- `RPT-R02` Cash-basis figures come from non-transfer transactions by paid date while accrual-basis figures come from accrued documents, meaning every status except draft and cancelled.
- `RPT-R03` A stored report belongs to a company and keeps its class, name and saved filter settings.
- `RPT-R04` Report filters cover date field and range, basis, grouping, status, contact, category, account, item, tax, currency and amount and are applied through the shared search-string filters.
- `RPT-R05` The tax summary builds one table per enabled non-zero tax name and separates withholding taxes.
- `RPT-R06` Invoice and bill reminders run daily at the configured schedule time per enabled company, honoring the company send-reminder toggle and its configured day offsets.
- `RPT-R07` A reminder targets accrued unpaid documents whose due date matches an offset day, and a contact is notified only when the document type allows contact notification, the contact is enabled, has an email and the email passes RFC and MX DNS checks.
- `RPT-R08` Invoice payments may notify the customer and bill payments the vendor through the per-type email templates, while bill documents never notify the vendor contact on issue.

**Stories:**
- `RPT-UC01` [P1] Accountant reads the profit-loss report on accrual basis (RPT-R01, RPT-R02, RPT-R04)
  - Given an accountant role, when they open the profit-loss report, then read access is granted by the reports-profit-loss permission
  - Given accrual basis, when the report is generated, then draft and cancelled documents are excluded
  - Given cash basis, when the report is generated, then figures come from transactions excluding transfers
- `RPT-UC02` [P2] Scheduler sends invoice due reminders for one company (RPT-R06, RPT-R07, CMP-R09)
  - Given an enabled company with the send-invoice-reminder toggle on and days 1 and 7, when the daily reminder runs, then accrued unpaid invoices due 1 and 7 days ago are reminded
  - Given the same company with the toggle off, when the reminder runs, then no invoice is reminded
  - Given a customer whose email fails the MX check, when a reminder is due, then no notification is sent to that contact
- `RPT-UC03` [P3] Staff saves a filtered report view for reuse (RPT-R03, RPT-R04)
  - Given a filtered income summary, when it is saved as a report, then a company report row stores the class and the filter settings

## Non-functional
- `NF01` Monetary values are stored as double(15,4) and rounded at the currency precision on write; amount comparisons use arbitrary-precision comparison at the document currency precision.
- `NF02` Every tenantable row is filtered by the current company through a global scope and uniqueness constraints include company_id and type, so numbers and emails are unique per company, never globally.
- `NF03` Document and transaction number allocation is serialized per company and entity under an optional cache lock that degrades to unlocked when the store cannot lock, favoring availability over strict serialization.
- `NF04` Every multi-row write (document with items, taxes and totals, transfer pairs, reconciliation flags) runs inside a database transaction.
- `NF05` Destructive operations soft-delete the records; uniqueness checks ignore soft-deleted rows.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream akaunting/akaunting at commit a9eecd2cf8c4ccc0762e9ef4268a850b0085891e on master.
- `A02` Coverage targets the core application; modules, the App Store and cloud plan gates are out of scope except where their limits block core actions.
- `A03` Statuses sent, received and viewed are applied through domain events; the approved and overdue statuses exist as labels without core transitions writing them.

## Constraints
- **team**: Akaunting core team and community; BUSL-1.1 license
- **deadline**: na: ongoing open-source project
- **budget_monthly**: na: self-hosted open-source application
- **infra_allowed**: ['MySQL or MariaDB database', 'PHP/Laravel application server', 'Redis for cache and lock store (degrades gracefully when unavailable)']
- **infra_forbidden**: ['multiple company schemas inside one database', 'external accounting engine required for core flows']

## Technical plan
- **language**: PHP with the Laravel framework
- **backend**: modular monolith: controllers, managers for business logic, npjt query repositories for SQL
- **database**: MySQL or MariaDB with a global company scope on every tenantable row (NF02)
- **tenancy**: company_id column plus membership table user_companies; active company bound per request
- **concurrency**: per-company number sequences under an optional cache lock that degrades to unlocked (NF03)
- **scheduling**: Laravel scheduler runs daily recurring document/transaction generation and reminders
- `D01` Filter every tenantable row by company_id through a global scope
  - because: NF02 requires company isolation with uniqueness per company, never globally
  - rejected: separate schemas or databases per company
  - accepted_loss: every query pays a tenant predicate and bypassing the scope is a privileged operation
  - revisit_when: a single company outgrows the shared-table model
- `D02` Model invoices and bills as one Document entity discriminated by type
  - because: the same lifecycle, items, taxes, totals and numbering apply to both directions
  - rejected: separate invoice and bill tables and managers
  - accepted_loss: type-conditional validation and status rules live in one code path
  - revisit_when: divergent invoice vs bill requirements justify splitting the entity
- `D03` Derive paid and partial document statuses solely from linked transactions
  - because: DOC-R09 keeps document status consistent with recorded money movement
  - rejected: allowing direct writes of paid/partial status
  - accepted_loss: status display requires aggregating transactions on each read or write
  - revisit_when: reporting latency from transaction aggregation becomes measurable
- `D04` Soft-delete records and keep per-company number sequences in company settings
  - because: NF05 preserves auditability and CMP-R08 gives each company independent numbering
  - rejected: hard deletes and a single global document sequence
  - accepted_loss: uniqueness checks must always exclude soft-deleted rows
  - revisit_when: storage growth from soft-deleted rows needs archival

## Data model
- **Company**: id, name, email, tax_number, phone, address, country, enabled, created_by
  - user_companies -> User (many-to-many)
  - company_id -> UserCompany (one-to-many)
  - company_id -> Setting (one-to-many)
- **User**: id, name, email, password, locale, enabled, landing_page, last_logged_in_at
  - user_companies -> Company (many-to-many)
  - user_id -> UserCompany (one-to-many)
  - roles -> Role (many-to-many)
- **UserCompany**: user_id, company_id
  - user_id -> User (many-to-one)
  - company_id -> Company (many-to-one)
- **Role**: id, name, display_name, permissions
- **Setting**: company_id, key, value
  - company_id -> Company (many-to-one)
- **Document**: id, company_id, type, document_number, order_number, status, issued_at, due_at, amount, currency_code, currency_rate, discount_type, discount_rate, category_id, contact_id, contact_name, contact_email, parent_id
  - company_id -> Company (many-to-one)
  - contact_id -> Contact (many-to-one)
  - category_id -> Category (many-to-one)
  - parent_id -> Document (many-to-one)
  - document_id -> DocumentItem (one-to-many)
  - document_id -> DocumentItemTax (one-to-many)
  - document_id -> DocumentTotal (one-to-many)
  - document_id -> DocumentHistory (one-to-many)
- **DocumentItem**: id, document_id, item_id, name, sku, quantity, price, tax, discount_type, discount_rate, total
  - document_id -> Document (many-to-one)
  - item_id -> Item (many-to-one)
  - document_item_id -> DocumentItemTax (one-to-many)
- **DocumentItemTax**: id, document_id, document_item_id, tax_id, name, amount
  - document_id -> Document (many-to-one)
  - document_item_id -> DocumentItem (many-to-one)
  - tax_id -> Tax (many-to-one)
- **DocumentTotal**: id, document_id, code, name, amount, sort_order
  - document_id -> Document (many-to-one)
- **DocumentHistory**: id, document_id, status, notify, description
  - document_id -> Document (many-to-one)
- **Recurring**: id, recurable, frequency, interval, started_at, status, limit_by, limit_count, limit_date, auto_send
- **Transaction**: id, company_id, type, number, account_id, paid_at, amount, currency_code, currency_rate, document_id, contact_id, category_id, payment_method, reference, parent_id, split_id, reconciled
  - company_id -> Company (many-to-one)
  - account_id -> Account (many-to-one)
  - document_id -> Document (many-to-one)
  - contact_id -> Contact (many-to-one)
  - category_id -> Category (many-to-one)
  - transaction_id -> TransactionTax (one-to-many)
  - split_id -> Transfer (one-to-one)
- **TransactionTax**: id, transaction_id, tax_id, name, amount
  - transaction_id -> Transaction (many-to-one)
  - tax_id -> Tax (many-to-one)
- **Transfer**: id, expense_transaction_id, income_transaction_id
  - expense_transaction_id -> Transaction (many-to-one)
  - income_transaction_id -> Transaction (many-to-one)
- **Account**: id, company_id, type, name, number, currency_code, opening_balance, bank_name, enabled
  - company_id -> Company (many-to-one)
  - account_id -> Transaction (one-to-many)
  - account_id -> Reconciliation (one-to-many)
- **Reconciliation**: id, company_id, account_id, started_at, ended_at, closing_balance, transactions, reconciled
  - company_id -> Company (many-to-one)
  - account_id -> Account (many-to-one)
- **Contact**: id, company_id, type, name, email, user_id, tax_number, phone, address, country, currency_code, enabled
  - company_id -> Company (many-to-one)
  - user_id -> User (many-to-one)
  - contact_id -> ContactPerson (one-to-many)
  - contact_id -> Document (one-to-many)
- **ContactPerson**: id, contact_id, name, email, phone
  - contact_id -> Contact (many-to-one)
- **Item**: id, company_id, type, name, description, sale_price, purchase_price, category_id, enabled
  - company_id -> Company (many-to-one)
  - category_id -> Category (many-to-one)
- **Category**: id, company_id, name, type, color, enabled
  - company_id -> Company (many-to-one)
- **Tax**: id, company_id, name, rate, type, enabled
  - company_id -> Company (many-to-one)
- **Currency**: id, company_id, name, code, rate, precision, enabled, default
  - company_id -> Company (many-to-one)
- **Report**: id, company_id, class, name, description, settings
  - company_id -> Company (many-to-one)
- **EmailTemplate**: id, company_id, alias, class, name, subject, body
  - company_id -> Company (many-to-one)

## Contracts
- Contract `tenant_scope_binding` [http] companies -> documents -> transactions -> banking -> catalog -> reports (CMP-R01, CMP-R02, CMP-R03, CMP-R04)
  - idempotency: the active company is resolved once per request and applied as a global scope
- Contract `document_payment_posting` [http] transactions -> documents (TRX-R03, TRX-R04, TRX-R05, DOC-R09)
  - idempotency: paying the remaining amount is idempotent; re-posting the same payment is rejected by the remainder check
- Contract `transfer_pair_write` [http] transactions -> banking (TRX-R08, TRX-R09, BNK-R03)
  - idempotency: a transfer writes its expense/income pair in one transaction, so retries cannot leave half a pair
- Contract `bank_reconciliation` [http] banking -> transactions (BNK-R04, BNK-R05, BNK-R06, BNK-R08, TRX-R12)
  - idempotency: a reconciled transaction cannot be deleted and reconciliation only covers unreconciled transactions in the period
- Contract `recurring_schedule_runner` [job] documents -> documents -> transactions (DOC-R13, DOC-R14, TRX-R14, CMP-R09)
  - idempotency: each schedule run clones the next numbered draft once; limits stop generation after count or date
  - on_failure: a failed generation leaves the schedule untouched and retries on the next daily run
- Contract `reminder_dispatch` [job] reports -> documents (RPT-R06, RPT-R07, RPT-R08)
  - idempotency: reminders target accrued unpaid documents by due-date offset, so each document is reminded once per offset
  - on_failure: a failed send leaves the document unpaid and is retried by the next daily reminder run

---
Gate status: OK
