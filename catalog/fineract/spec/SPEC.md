# Spec (generated; do not edit)

**Open-source core banking platform for financial institutions managing clients, loans, savings, charges, double-entry GL and role-based access.**  (size L)

**Users:** back_office_admin: Configures products, charges, GL accounts, offices, roles and maker-checker settings; loan_officer: Creates client and loan applications and runs approvals, disbursements, transactions and recoveries; teller: Records deposits, withdrawals, repayments and charge payments for their office; api_integrator: External system or client app calling the REST API on behalf of staff or end customers

**Scope:** client registry with KYC identifiers, addresses and office/staff assignment; loan products, applications, approval, disbursement (incl. multi-disbursement tranches), repayment schedule, transactions, write-off and close; savings products, applications, deposits, withdrawals, holds, interest posting and closure; charge definitions (applies-to, calculation type, charge time) and charge occurrences on clients, loans and savings accounts; double-entry general ledger: GL accounts, product-to-account mappings, journal entries and reversals; app users, roles, fine-grained permissions and maker-checker command approval

**Out of scope:** share products, recurring deposits, fixed deposits, groups, centers and JLG; account transfers, collection sheets, cash or banking (COB) and loan origination modules; tax configuration beyond charge linkage, provisioning criteria detail and reporting engine; notification delivery channels, batch scheduler internals and the web UI; document/image storage internals beyond client-level metadata rules

## clients (CLNT) - Client registry with activation lifecycle, KYC identifiers, addresses and office/staff assignment.
- **Client**: id, account_no, office_id, staff_id, legal_form, status, activation_date, firstname, lastname, display_name, mobile_no, email_address, date_of_birth, gender
- **ClientIdentifier**: id, client_id, document_type_id, document_key, status
- **ClientAddress**: id, client_id, address_line_1, city, country, is_active
- **Office**: id, name, parent_id, opening_date
- **Staff**: id, office_id, firstname, lastname, is_loan_officer
- States Client: pending -> active -> closed | rejected | withdrawn
- `CLNT-R01` A new client is created in pending status and only becomes active through activation, which requires an activation date and the configured mandatory fields.
- `CLNT-R02` Client lifecycle follows pending -> active -> closed, with rejected and withdrawn reachable before closure, and transfers in progress for office moves.
- `CLNT-R03` Closing a client is rejected while the client still has active or non-closed portfolio accounts.
- `CLNT-R04` A client identifier document key must be unique within its document type across all clients, enforced by a database unique constraint.
- `CLNT-R05` The same document key cannot be active twice for the same client, enforced by a per-client unique constraint on active identifiers.
- `CLNT-R06` Offices form a hierarchy with parent links; staff and loan officers belong to an office and can be assigned to clients.
- `CLNT-R07` Each client carries at most one current loan officer; assignment history keeps previous officers with effective dates.
- `CLNT-R08` Client activation and closure are recorded with the acting user and date for audit.
- `CLNT-R09` A client may hold several addresses, each with its own active flag and optional location reference.
- `CLNT-R10` Personal fields (name, DOB, gender, mobile, email) are required on activation according to the configured client-level field rules.

**Stories:**
- `CLNT-UC01` [P1] Loan officer registers a new client and activates the account (CLNT-R01, CLNT-R10)
  - Given a valid client payload with mandatory fields, when the officer creates the client, then the client exists in pending status
  - Given a pending client with complete data, when the officer activates it with an activation date, then the client becomes active
  - Given a pending client missing a mandatory field, when activation is attempted, then the request is rejected with validation errors
- `CLNT-UC02` [P1] Officer records KYC identifiers for a client (CLNT-R04, CLNT-R05)
  - Given a document key not used by any client, when the officer adds the identifier, then it is stored as active
  - Given a document key already active for another client with the same document type, when adding the identifier, then it is rejected as duplicate
- `CLNT-UC03` [P2] Admin closes a client after all accounts are settled (CLNT-R02, CLNT-R03)
  - Given an active client with only closed accounts, when the admin closes the client, then the client status becomes closed
  - Given an active client with an active savings account, when closing is attempted, then it is rejected until accounts are closed
- `CLNT-UC04` [P2] Officer transfers a client between offices (CLNT-R02, CLNT-R06)
  - Given an active client in office A, when a transfer to office B is initiated, then the client enters transfer-in-progress until approved

## loans (LOAN) - Loan products and lifecycle from application through approval, disbursement, repayment schedule, transactions, write-off and closure.
- **LoanProduct**: id, name, currency_code, interest_method, interest_calculation_period, amortization_method, days_in_year, principal, number_of_repayments, interest_rate_per_period, min_principal, max_principal, in_arrears_tolerance
- **Loan**: id, account_no, client_id, loan_officer_id, product_id, fund_id, loan_status, loan_sub_status, principal, approved_principal, expected_disbursement_date, actual_disbursement_date, submitted_on_date, approved_on_date, closed_on_date, currency_code, interest_rate_per_period
- **LoanRepaymentPeriod**: id, loan_id, period_number, from_date, due_date, principal_amount, interest_amount, fees_amount, penalty_amount, obligations_met_on_date, written_off_on_date, rescheduled_on_date
- **LoanTransaction**: id, loan_id, transaction_type, transaction_date, amount, external_id
- **LoanDisbursementDetail**: id, loan_id, expected_disbursedon_date, principal
- States Loan: submitted_and_pending_approval -> approved -> active -> closed_obligations_met | closed_written_off | closed_reschedule_outstanding_amount | overpaid
- `LOAN-R01` A new loan application starts in submitted-and-pending-approval; approval moves it to approved and disbursement moves it to active.
- `LOAN-R02` Disbursement is allowed only from approved status, or from closed-obligations-met when resuming an overpaid loan.
- `LOAN-R03` Undo of an approval returns the loan to submitted-and-pending-approval; undo of a disbursement returns it to approved.
- `LOAN-R04` Repayment transactions must be dated on or after the loan's submitted date and allocate to outstanding interest, fees, penalty and principal per the configured payment allocation order.
- `LOAN-R05` When cumulative repayments meet all obligations the loan closes as closed-obligations-met; further payments make it overpaid and reactivate it to active.
- `LOAN-R06` Write-off is allowed only for active loans and moves the loan to closed-written-off; recovery repayments on a written-off loan create recovery transactions.
- `LOAN-R07` A loan is closed as rescheduled-outstanding-amount when marked for rescheduling, and later disbursements move it back to active or closed per balance.
- `LOAN-R08` Multi-disbursement loans keep scheduled tranche disbursement details, each with expected date and principal, and tranches are disbursed independently.
- `LOAN-R09` Interest method (declining balance, flat, etc.), amortization (equal installments or equal principal) and days-in-year are product parameters copied onto the loan at creation.
- `LOAN-R10` Penalty and late interest accrue on overdue installments according to the product's penalty configuration and posting rules.
- `LOAN-R11` Waiving interest or charges creates waiver transactions that reduce amounts due; undo restores the waived amounts.
- `LOAN-R12` Transactions on a loan must use the loan's currency code.
- `LOAN-R13` Early repayment penalty is applied when the product configures it and repayment occurs before the scheduled end.
- `LOAN-R14` The non-performing (NPA) flag is cleared automatically when the loan reaches closed or overpaid status.

**Stories:**
- `LOAN-UC01` [P1] Officer applies for, approves and disburses a loan (LOAN-R01, LOAN-R02, LOAN-R09)
  - Given a client and product, when the officer submits a loan application, then the loan is created in submitted-and-pending-approval with the product's interest parameters
  - Given an approved loan, when the officer records disbursement with actual date and amount, then the loan becomes active and a repayment schedule is generated
  - Given a submitted loan, when the officer approves it, then the status becomes approved
- `LOAN-UC02` [P1] Teller records a repayment against an active loan (LOAN-R04, LOAN-R05)
  - Given an active loan with outstanding installments, when a repayment is recorded, then it allocates to penalty, interest, fees and principal in order and updates the schedule
  - Given a repayment covering all obligations, when it is processed, then the loan closes as closed-obligations-met
- `LOAN-UC03` [P2] Officer writes off an active loan and later records recovery (LOAN-R06)
  - Given an active loan with outstanding balance, when write-off is executed, then the loan becomes closed-written-off
  - Given a closed-written-off loan, when a recovery repayment is received, then a recovery repayment transaction is recorded
- `LOAN-UC04` [P2] Borrower overpays and the loan reactivates (LOAN-R05)
  - Given a closed-obligations-met loan, when a payment exceeds remaining balance, then the loan becomes overpaid
  - Given an overpaid loan, when another payment arrives while balance is zero, then the loan returns to active until obligations are met
- `LOAN-UC05` [P3] Officer disburses a multi-disbursement loan in tranches (LOAN-R08)
  - Given a loan with scheduled tranches, when each tranche is disbursed on its expected date, then outstanding principal reduces progressively and tranche disbursement charges may apply

## savings (SAVE) - Savings account products and lifecycle with deposits, withdrawals, balance holds, interest posting, fees and closure.
- **SavingsProduct**: id, name, currency_code, interest_calculation_type, interest_compounding_period, interest_posting_period, interest_calculation_days_in_year, min_required_opening_balance, lockin_period, preclosure_penal_interest
- **SavingsAccount**: id, account_no, client_id, product_id, status, sub_status, submitted_on_date, approved_on_date, activated_on_date, closed_on_date, currency_code, nominal_annual_interest_rate, min_required_balance, max_allowed_balance
- **SavingsAccountTransaction**: id, savings_account_id, transaction_type, transaction_date, amount, is_reversed
- **PostingPeriod**: id, savings_account_id, period_start, period_end, interest_earned
- States SavingsAccount: submitted_and_pending_approval -> approved -> active -> closed | pre_mature_closure | matured
- `SAVE-R01` A savings application follows pending -> approved -> active through submission, approval and activation, with withdrawal-by-applicant and rejection before activation.
- `SAVE-R02` Deposits credit the account balance and withdrawals debit it; a withdrawal cannot exceed the balance available after holds and pending charges.
- `SAVE-R03` Amount hold transactions reserve part of the balance and release transactions restore it; held amounts are not withdrawable.
- `SAVE-R04` Sub-statuses inactive, dormant, escheat, block, block-credit and block-debit restrict transactions without changing the main lifecycle status.
- `SAVE-R05` Interest is computed per posting period (daily, monthly, quarterly, semi-annual, annual or bi-annual) using the product's calculation and compounding method and posted as an interest transaction.
- `SAVE-R06` Closing a fixed-term or lock-in account before maturity produces a pre-mature closure with penalty interest per the product configuration.
- `SAVE-R07` Savings charges such as annual fee, withdrawal fee, monthly fee, weekly fee, no-activity fee and overdraft fee are generated as transactions when their charge time triggers.
- `SAVE-R08` Savings accounts support overdraft only when the product allows it; overdraft interest is posted as a debit transaction.
- `SAVE-R09` An account in approved-but-not-active status rejects financial transactions until activation.
- `SAVE-R10` Reaching the maturity date on a fixed-term product moves the account to matured status and allows closure.
- `SAVE-R11` Transactions on a savings account must use the account's currency code.
- `SAVE-R12` Dormant and escheat sub-statuses are assigned to accounts with prolonged inactivity by scheduled processes, and escheat records a debit transaction for the unclaimed balance.
- `SAVE-R13` Savings transactions can be reversed; a reversed transaction restores the balance and marks the original as reversed without deleting it.

**Stories:**
- `SAVE-UC01` [P1] Client opens a savings account and makes deposits and withdrawals (SAVE-R01, SAVE-R02)
  - Given an approved savings account, when it is activated, then deposits and withdrawals are accepted
  - Given a balance of 100, when a withdrawal of 150 is attempted, then it is rejected for insufficient funds
  - Given a balance of 100 with a hold of 60, when a withdrawal of 50 is attempted, then it is rejected because held amounts are not available
- `SAVE-UC02` [P1] System posts periodic interest on savings accounts (SAVE-R05)
  - Given an active savings account, when the posting period ends, then an interest posting transaction credits the earned interest
- `SAVE-UC03` [P2] Teller places and releases a hold on a savings account (SAVE-R03, SAVE-R04)
  - Given an active account, when an amount hold is placed, then the held amount leaves the withdrawable balance
  - Given a block sub-status, when a deposit is attempted, then it is rejected until the block is lifted
- `SAVE-UC04` [P2] Client closes a fixed-term savings account early (SAVE-R06, SAVE-R10)
  - Given a matured fixed-term account, when it is closed, then the full balance is paid out
  - Given an account closed before maturity, when closure is processed, then pre-mature penalty interest is applied per product rules

## charges (CHRG) - Charge definitions with applies-to scope, calculation types and charge times, and their occurrences on clients, loans and savings accounts.
- **Charge**: id, name, applies_to, charge_time, charge_calculation, currency_code, amount, percentage, min_cap, max_cap, fee_on_month_day
- **ChargeOccurrence**: id, charge_id, client_id, loan_id, savings_account_id, amount_or_percentage, amount, paid, waived, due_date, status
- States ChargeOccurrence: pending -> active -> paid | waived | written_off
- `CHRG-R01` A charge definition declares applies-to scope (client, loan, savings, shares or working capital loan), charge time and calculation type.
- `CHRG-R02` Calculation types are flat amount, percent of amount, percent of amount and interest, percent of interest only, or percent of disbursement amount, with optional min/max caps.
- `CHRG-R03` Charge times include disbursement, tranche disbursement, instalment fee, overdue installment, down payment, specified due date, savings activation, savings closure, withdrawal fee, annual/monthly/weekly fee, overdraft fee, no-activity fee and share lifecycle events.
- `CHRG-R04` Charge payment mode is either regular (external payment detail) or account transfer between the payer's own accounts.
- `CHRG-R05` Charges due at disbursement are computed on the disbursed amount and can be paid by the client or added to the loan balance per configuration.
- `CHRG-R06` Client-level charges attach to the client and are paid through a client transaction with payment detail.
- `CHRG-R07` Waiving a charge reduces the amount due and records a waiver; undo restores the waived amount, and waived charges stop accruing penalties.
- `CHRG-R08` Overdue installment charges are generated per overdue period according to the loan product's charge configuration.
- `CHRG-R09` A charge currency must match the currency of the account it is applied to.
- `CHRG-R10` Savings withdrawal fees are triggered by withdrawal transactions, and recurring savings fees post on their scheduled day.
- `CHRG-R11` Charge payments are recorded as transactions linked to the charge occurrence so the paid amount and outstanding amount stay consistent.
- `CHRG-R12` Penalty charges and late fees feed into the loan summary totals used to compute overdue amounts.

**Stories:**
- `CHRG-UC01` [P1] Admin defines a loan charge and the officer adds it to a loan (CHRG-R01, CHRG-R02, CHRG-R05)
  - Given a charge defined as percent of amount due at disbursement, when a loan is disbursed, then the charge amount is computed on the disbursed principal
  - Given an active loan, when the officer adds a charge with a specified due date, then a charge occurrence is created pending payment
- `CHRG-UC02` [P1] Teller collects payment for an outstanding charge (CHRG-R04, CHRG-R11)
  - Given a charge occurrence with outstanding amount, when the teller records a charge payment with payment detail, then the paid amount increases and a linked transaction is created
- `CHRG-UC03` [P2] Officer waives a loan charge (CHRG-R07)
  - Given an unpaid charge on a loan, when the officer waives it, then the amount due becomes zero and no further penalties accrue
  - Given a waived charge, when the waiver is undone, then the outstanding amount is restored
- `CHRG-UC04` [P2] System applies withdrawal and recurring fees on savings accounts (CHRG-R10)
  - Given a savings product with a withdrawal fee charge, when a withdrawal occurs, then a fee charge occurrence is generated

## accounting (GLAC) - Double-entry general ledger with GL account hierarchy, product-to-account mappings, journal entries, reversals and office closing dates.
- **GLAccount**: id, name, gl_code, type, usage, parent_id, disabled, manual_entries_allowed, description
- **JournalEntry**: id, office_id, gl_account_id, entry_type, amount, currency_code, transaction_id, transaction_date, entity_type, entity_id, reversed, manual_entry, reversal_id
- **FinancialActivityAccount**: id, name, gl_account_id
- **ProductToGlAccountMapping**: id, product_id, product_type, financial_activity_account_id
- States JournalEntry: posted -> reversed
- `GLAC-R01` Every financial transaction (loan disbursement and repayment, savings deposit and withdrawal, charge payment) generates journal entries resolved through product-to-GL-account mappings for each financial activity.
- `GLAC-R02` Journal entries are typed debit or credit; a balanced transaction requires the sum of debits to equal the sum of credits per entity and date.
- `GLAC-R03` A manual journal entry must contain at least one debit and one credit, every line must specify account and amount, debit and credit accounts must differ, and line sums must match the entry amount.
- `GLAC-R04` Journal entries cannot be posted for a future date or before the office's last accounting closing date.
- `GLAC-R05` Entries against disabled GL accounts or accounts that do not allow manual entries are rejected.
- `GLAC-R06` Reversing a journal entry creates a linked counter-entry and marks the original as reversed; the original is never edited in place.
- `GLAC-R07` GL accounts are hierarchical with a type (asset, liability, equity, income, expense) and a usage flag distinguishing header accounts from detail accounts that receive postings.
- `GLAC-R08` Each product maps its financial activities (disbursement, repayment, interest income, penalty, charges, savings deposit/withdrawal/interest) to specific GL accounts per office context.
- `GLAC-R09` Journal entries carry the source transaction reference (loan, savings, client or share transaction id) for audit traceability.
- `GLAC-R10` Provisioning entries for loan loss reserves are generated from provisioning criteria and posted to the configured GL accounts.
- `GLAC-R11` Office accounting closing sets a closing date that blocks all backdated journal entries for that office.
- `GLAC-R12` Journal entry currency follows the source transaction currency.

**Stories:**
- `GLAC-UC01` [P1] Loan disbursement posts balanced journal entries automatically (GLAC-R01, GLAC-R02, GLAC-R08)
  - Given a loan product mapped to GL accounts, when a disbursement is recorded, then debit and credit journal entries are created that balance per GL account
  - Given an unmapped financial activity, when the transaction posts, then it fails or falls back per configuration
- `GLAC-UC02` [P1] Accountant posts a manual journal entry (GLAC-R03, GLAC-R04, GLAC-R05)
  - Given two valid GL accounts, when a manual entry with equal debit and credit sums is posted, then the entry is recorded
  - Given debit and credit sums that differ, when posting is attempted, then it is rejected as unbalanced
  - Given an entry dated before the office closing date, when posting is attempted, then it is rejected
- `GLAC-UC03` [P2] Accountant reverses an erroneous journal entry (GLAC-R06)
  - Given a posted journal entry, when it is reversed, then a counter-entry is created, linked by reversal id, and the original is marked reversed

## security (SEC) - App users, offices, roles, fine-grained permissions, self-service client links and maker-checker command approval.
- **AppUser**: id, username, password, office_id, firstname, lastname, email, is_deleted, is_self_service_user, client_id, staff_id
- **Role**: id, name, description, is_baseline, is_enabled
- **Permission**: id, entity_name, action_name, code, can_maker_checker, is_approval_allowed
- **MakerCheckerEntry**: id, command_as_json, maker_id, resource_id, subresource_id, status
- States MakerCheckerEntry: awaiting_approval -> processed | rejected
- `SEC-R01` Permissions are fine-grained codes combining entity and action (for example CREATE_SAVINGACCOUNT or APPROVE_LOAN) and are granted to roles, not directly evaluated per user.
- `SEC-R02` A user holds one or more roles; the union of role permissions defines what the user can do, and a baseline role applies to all users.
- `SEC-R03` Users are assigned to an office and optionally linked to a staff record or a client record for self-service access.
- `SEC-R04` Self-service users are linked to a client and can only operate on that client's own data.
- `SEC-R05` For each task permission, maker-checker can be enabled per permission; enabled commands from non-checker-superusers are stored awaiting approval instead of executing.
- `SEC-R06` A maker cannot approve their own pending entry unless same-maker-checker is explicitly enabled; checker-superusers bypass maker-checker.
- `SEC-R07` Submitting an identical command while a pending maker-checker entry exists for the same entity and action is rejected as a duplicate.
- `SEC-R08` Approving a maker-checker entry re-executes the stored command JSON; rejecting marks it rejected and nothing executes.
- `SEC-R09` Deleting a pending maker-checker entry removes it without execution; only awaiting-approval entries can be actioned.
- `SEC-R10` Every processed command produces an auditable record (command source/audit) with maker, checker, action, entity and timestamp.
- `SEC-R11` Passwords are stored hashed and users authenticate with username and password; deleted users cannot authenticate.

**Stories:**
- `SEC-UC01` [P1] Admin grants permissions by composing roles (SEC-R01, SEC-R02)
  - Given a role with CREATE_SAVINGACCOUNT, when a user with that role calls the create endpoint, then the request is authorized
  - Given a user without the permission, when the same call is made, then it is rejected with insufficient permissions
- `SEC-UC02` [P1] Maker-checker approval flow for sensitive commands (SEC-R05, SEC-R06, SEC-R08)
  - Given maker-checker enabled for APPROVE_LOAN, when a non-checker user submits approval, then the command is stored awaiting approval and the loan does not change status
  - Given a pending entry, when a different checker approves it, then the stored command executes and the entry becomes processed
  - Given a pending entry, when the maker tries to approve it, then it is rejected because same-maker-checker is disabled
- `SEC-UC03` [P2] Self-service client accesses only own accounts (SEC-R04)
  - Given a self-service user linked to client A, when they list savings accounts, then only client A's accounts are returned

## Non-functional
- `NF01` Monetary amounts are stored as fixed-precision decimals and each account carries an explicit currency.
- `NF02` Every write request passes through command processing that records an auditable command entry before execution.
- `NF03` Fine-grained permissions (entity + action) are checked per request; office hierarchy scopes data visibility.
- `NF04` The backend is a Spring Boot modular monolith over JPA supporting MySQL, PostgreSQL and MariaDB.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes apache/fineract at commit 7bc235e16daba739b59b5b5c27c3572629c22323 (branch develop); coverage is partial, focused on portfolio, charges, accounting and security modules.
- `A02` Batch jobs (interest posting, accruals, delinquency tagging, NPA) are described only where they change persisted entity state or money.
- `A03` Deposit account types other than savings (recurring, fixed) share the savings domain skeleton but their product-specific rules are out of scope.

## Constraints
- **team**: na: upstream Apache community project; no fixed delivery team
- **deadline**: na: rolling upstream releases on develop
- **budget_monthly**: na: self-hosted core banking; infrastructure cost borne by the deploying institution
- **infra_allowed**: ['JVM application server', 'MySQL', 'PostgreSQL', 'MariaDB', 'SMTP notification gateway']
- **infra_forbidden**: ['kafka']

## Technical plan
- **backend**: Java 25 / Spring Boot modular monolith: api -> service -> repository layers per module
- **persistence**: JPA/Hibernate over MySQL, PostgreSQL or MariaDB with versioned schema migrations
- **scheduling**: Quartz-based scheduled batch jobs for interest posting, accruals, delinquency and NPA
- **api**: REST (JAX-RS) with Swagger/OpenAPI; command-processing pipeline records an auditable entry per write
- **auth**: OAuth2/JWT and basic auth; fine-grained entity+action RBAC with maker-checker command approval
- **clients**: No UI in scope: community web apps and self-service clients consume the REST API
- `D01` Modular monolith with a command-processing pipeline for every write
  - because: Each write must produce an auditable command entry before execution (NF02) and support maker-checker (SEC-R05)
  - rejected: Independent deployable services per banking module
  - accepted_loss: Modules share one release train and database
  - revisit_when: A module needs independent scaling or team ownership boundaries
- `D02` Double-entry GL fed by product-to-account mappings for every financial activity
  - because: Every loan, savings or charge event must post balanced journals traceable to the source transaction (GLAC-R01, GLAC-R02, GLAC-R09)
  - rejected: Mutable balance counters without journal audit
  - accepted_loss: Each product needs GL account mappings configured per office
  - revisit_when: Multi-entity consolidation changes the posting model
- `D03` Maker-checker enforced at the command layer, not the UI
  - because: Regulated finance needs four-eyes approval regardless of client; pending commands store the full command JSON (SEC-R05 to SEC-R08)
  - rejected: Approval flags handled only in web screens
  - accepted_loss: Pending commands add latency and storage
  - revisit_when: Multi-step workflow orchestration beyond approve/reject is required
- `D04` JPA abstraction supporting MySQL, PostgreSQL and MariaDB
  - because: Deploying institutions run different databases; portability outweighs DB-specific features
  - rejected: A single vendor-locked database
  - accepted_loss: Dialect abstraction limits use of DB-specific capabilities
  - revisit_when: constraints or a deployment mandate a single database

## Data model
- **GLAccount**: id: int, name: text, gl_code: text, type: text, usage: text, parent_id: int, disabled: bool, manual_entries_allowed: bool, description: text
  - parent_id -> GLAccount (many-to-one)
- **JournalEntry**: id: int, office_id: int, gl_account_id: int, entry_type: text, amount: decimal, currency_code: text, transaction_id: int, transaction_date: timestamp, entity_type: text, entity_id: int, reversed: bool, manual_entry: bool, reversal_id: int
  - office_id -> Office (many-to-one)
  - gl_account_id -> GLAccount (many-to-one)
  - reversal_id -> JournalEntry (many-to-one)
- **FinancialActivityAccount**: id: int, name: text, gl_account_id: int
  - gl_account_id -> GLAccount (many-to-one)
- **ProductToGlAccountMapping**: id: int, product_id: int, product_type: text, financial_activity_account_id: int
  - financial_activity_account_id -> FinancialActivityAccount (many-to-one)
- **Charge**: id: int, name: text, applies_to: text, charge_time: timestamp, charge_calculation: text, currency_code: text, amount: decimal, percentage: decimal, min_cap: decimal, max_cap: decimal, fee_on_month_day: decimal
- **ChargeOccurrence**: id: int, charge_id: int, client_id: int, loan_id: int, savings_account_id: int, amount_or_percentage: decimal, amount: decimal, paid: int, waived: bool, due_date: timestamp, status: text
  - charge_id -> Charge (many-to-one)
  - client_id -> Client (many-to-one)
  - loan_id -> Loan (many-to-one)
  - savings_account_id -> SavingsAccount (many-to-one)
- **Client**: id: int, account_no: text, office_id: int, staff_id: int, legal_form: text, status: text, activation_date: timestamp, firstname: text, lastname: text, display_name: text, mobile_no: text, email_address: text, date_of_birth: text, gender: text
  - office_id -> Office (many-to-one)
  - staff_id -> Staff (many-to-one)
- **ClientIdentifier**: id: int, client_id: int, document_type_id: int, document_key: text, status: text
  - client_id -> Client (many-to-one)
- **ClientAddress**: id: int, client_id: int, address_line_1: text, city: text, country: text, is_active: bool
  - client_id -> Client (many-to-one)
- **Office**: id: int, name: text, parent_id: int, opening_date: timestamp
  - parent_id -> Office (many-to-one)
- **Staff**: id: int, office_id: int, firstname: text, lastname: text, is_loan_officer: bool
  - office_id -> Office (many-to-one)
- **LoanProduct**: id: int, name: text, currency_code: text, interest_method: decimal, interest_calculation_period: decimal, amortization_method: text, days_in_year: int, principal: decimal, number_of_repayments: text, interest_rate_per_period: decimal, min_principal: decimal, max_principal: decimal, in_arrears_tolerance: text
- **Loan**: id: int, account_no: text, client_id: int, loan_officer_id: int, product_id: int, fund_id: int, loan_status: text, loan_sub_status: text, principal: decimal, approved_principal: decimal, expected_disbursement_date: timestamp, actual_disbursement_date: timestamp, submitted_on_date: timestamp, approved_on_date: timestamp, closed_on_date: timestamp, currency_code: text, interest_rate_per_period: decimal
  - client_id -> Client (many-to-one)
  - product_id -> LoanProduct (many-to-one)
  - loan_officer_id -> Staff (many-to-one)
- **LoanRepaymentPeriod**: id: int, loan_id: int, period_number: int, from_date: timestamp, due_date: timestamp, principal_amount: decimal, interest_amount: decimal, fees_amount: decimal, penalty_amount: decimal, obligations_met_on_date: timestamp, written_off_on_date: timestamp, rescheduled_on_date: timestamp
  - loan_id -> Loan (many-to-one)
- **LoanTransaction**: id: int, loan_id: int, transaction_type: text, transaction_date: timestamp, amount: decimal, external_id: int
  - loan_id -> Loan (many-to-one)
- **LoanDisbursementDetail**: id: int, loan_id: int, expected_disbursedon_date: timestamp, principal: decimal
  - loan_id -> Loan (many-to-one)
- **SavingsProduct**: id: int, name: text, currency_code: text, interest_calculation_type: decimal, interest_compounding_period: decimal, interest_posting_period: decimal, interest_calculation_days_in_year: decimal, min_required_opening_balance: decimal, lockin_period: text, preclosure_penal_interest: decimal
- **SavingsAccount**: id: int, account_no: text, client_id: int, product_id: int, status: text, sub_status: text, submitted_on_date: timestamp, approved_on_date: timestamp, activated_on_date: timestamp, closed_on_date: timestamp, currency_code: text, nominal_annual_interest_rate: decimal, min_required_balance: decimal, max_allowed_balance: decimal
  - client_id -> Client (many-to-one)
  - product_id -> SavingsProduct (many-to-one)
- **SavingsAccountTransaction**: id: int, savings_account_id: int, transaction_type: text, transaction_date: timestamp, amount: decimal, is_reversed: bool
  - savings_account_id -> SavingsAccount (many-to-one)
- **PostingPeriod**: id: int, savings_account_id: int, period_start: timestamp, period_end: timestamp, interest_earned: decimal
  - savings_account_id -> SavingsAccount (many-to-one)
- **AppUser**: id: int, username: text, password: text, office_id: int, firstname: text, lastname: text, email: text, is_deleted: bool, is_self_service_user: bool, client_id: int, staff_id: int
  - office_id -> Office (many-to-one)
  - client_id -> Client (many-to-one)
  - staff_id -> Staff (many-to-one)
- **Role**: id: int, name: text, description: text, is_baseline: bool, is_enabled: bool
- **Permission**: id: int, entity_name: text, action_name: text, code: text, can_maker_checker: bool, is_approval_allowed: bool
- **MakerCheckerEntry**: id: int, command_as_json: text, maker_id: int, resource_id: int, subresource_id: int, status: text
  - maker_id -> AppUser (many-to-one)

## Contracts
- Contract `rest_api` [http] API client -> clients -> loans -> savings -> charges -> accounting -> security (S, E, C, -, R, 0, 1, ,,  , L, O, A, N, -, R, 0, 1, ,,  , C, L, N, T, -, R, 0, 1, ,,  , G, L, A, C, -, R, 0, 1)
  - idempotency: Writes flow through command processing with permission checks; GETs are office-scoped reads
- Contract `maker_checker` [http] Checker user -> security (S, E, C, -, R, 0, 5, ,,  , S, E, C, -, R, 0, 6, ,,  , S, E, C, -, R, 0, 7, ,,  , S, E, C, -, R, 0, 8)
  - idempotency: SEC-R07 rejects an identical command while a pending entry exists for the same entity and action
- Contract `batch_jobs` [job] Scheduler -> savings -> loans -> accounting (S, A, V, E, -, R, 0, 5, ,,  , S, A, V, E, -, R, 1, 2, ,,  , L, O, A, N, -, R, 1, 0, ,,  , G, L, A, C, -, R, 1, 0)
  - idempotency: Interest posting and accrual jobs are idempotent per posting period; reruns regenerate the same period entries
  - on_failure: Jobs rerun on the next schedule; postings are transaction-scoped per account so partial failures roll back
- Contract `self_service` [http] Self-service client application -> clients -> security (S, E, C, -, R, 0, 3, ,,  , S, E, C, -, R, 0, 4, ,,  , C, L, N, T, -, R, 0, 1)
  - idempotency: Self-service users are linked to one client and can only operate on that client data

---
Gate status: OK
