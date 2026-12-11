# Spec (generated; do not edit)

**Personal finance ledger where users record double-entry transactions across accounts and control spending through budgets and automated budget limits.**  (size M)

**Users:** owner: Primary user who owns accounts, transactions and budgets; member: User-group member with transaction or account management permissions; api_client: External integration using the JSON API with user-scoped access; scheduler: Background job actor that creates recurring automatic budget limits

**Scope:** account validation, lookup, creation semantics and opening balance constraints; transaction group and journal validation, double-entry creation, currencies, reconciliation and duplicate detection; budgets, manual budget limits and automatic reset, rollover and adjusted budget limit generation

**Out of scope:** authentication, user-group administration, roles implementation and OAuth clients; rule engine actions, recurring transactions, bills, piggy banks, categories, tags and attachments beyond transaction references; reports, charts, import routines and bank-data importer behavior; webhooks payloads, notification delivery and administration UI behavior

## accounts (ACC) - Account types, validation, uniqueness, lookup precedence and system-generated supporting accounts.
- **Account**: id, user_id, user_group_id, account_type_id, name, iban, bic, account_number, active, virtual_balance, order, currency_id, account_role, opening_balance, opening_balance_date, liability_direction, include_net_worth
- States Account: active -> inactive | deleted; inactive accounts have display order zero
- `ACC-R01` Creatable account families are asset, expense, revenue, cash and liabilities; liability input must resolve to loan, debt or mortgage.
- `ACC-R02` Account name is required and must be unique for the owning user.
- `ACC-R03` IBAN must be syntactically valid when supplied and is checked for uniqueness in the user's compatible account namespace.
- `ACC-R04` Account number is optional but must be unique in the user's compatible account namespace when supplied.
- `ACC-R05` Opening balance amount and opening balance date are required together; supplying only one is invalid.
- `ACC-R06` Asset accounts require an account role; the credit-card asset role requires a credit-card payment type, and monthly-full payment requires a monthly payment date.
- `ACC-R07` Liability accounts require liability type and direction credit or debit; liability amount and liability start date are required together.
- `ACC-R08` New accounts default to active true and include_in_net_worth true unless explicitly supplied otherwise.
- `ACC-R09` Virtual balance must be numeric and positive when supplied.
- `ACC-R10` Transaction account resolution searches in precedence order by id, IBAN, account number and name, constrained to account types valid for the transaction side.
- `ACC-R11` Transaction-driven implicit creation is limited to expense, revenue, initial-balance and liability-credit style accounts; asset accounts are not silently created from arbitrary transaction input.
- `ACC-R12` If journal creation cannot resolve a destination account after validation, the factory substitutes the user's cash account as a safety fallback.
- `ACC-R13` When account ordering is reset, inactive accounts receive order zero while active asset and liability accounts are renumbered contiguously within their type groups.
- `ACC-R14` A reconciliation account is generated per asset account and currency using a deterministic localized name, and an existing matching reconciliation account is reused.

**Stories:**
- `ACC-UC01` [P1] Owner creates an asset account with opening balance (ACC-R01, ACC-R02, ACC-R05, ACC-R06, ACC-R08)
  - Given valid name, type asset, role and opening balance with date, when creation validates, then the active account is saved
  - Given opening balance without date, when validation runs, then creation is rejected
- `ACC-UC02` [P1] Owner creates a liability account (ACC-R01, ACC-R07)
  - Given type liability without liability direction, when validation runs, then creation is rejected
  - Given loan with direction debit, when creation validates, then the liability account is saved
- `ACC-UC03` [P2] Transaction input resolves an existing account deterministically (ACC-R10, ACC-R11)
  - Given both id and name, when resolution runs, then id is considered before the other identifiers
  - Given a nonexistent asset name in transaction input, when validation runs, then no asset account is implicitly created

## transactions (TRX) - Transaction group validation, type-specific account combinations, balanced journal creation, multi-currency handling and reconciliation protection.
- **TransactionGroup**: id, user_id, user_group_id, title
- **TransactionJournal**: id, transaction_group_id, transaction_type_id, transaction_currency_id, description, date, date_tz, order, bill_id, completed
- **Transaction**: id, transaction_journal_id, account_id, transaction_currency_id, amount, foreign_currency_id, foreign_amount, reconciled
- States TransactionGroup: batch_incomplete -> completed
- States Transaction: unreconciled -> reconciled; reconciled rows cannot have financial fields updated unless first unreconciled
- `TRX-R01` Transaction type must be withdrawal, deposit, transfer, opening-balance or reconciliation.
- `TRX-R02` Amount is required and must be a positive decimal amount; foreign amount is optional and must be zero or positive.
- `TRX-R03` A transaction group must contain at least one transaction split, and all splits in one group must have the same transaction type.
- `TRX-R04` A group with more than one split requires a non-empty group title.
- `TRX-R05` Every transaction journal is represented by two transaction rows - a negative row on the source account and a positive row on the destination account.
- `TRX-R06` Withdrawal source and destination accounts must match configured type combinations; transfer additionally rejects identical source and destination accounts.
- `TRX-R07` A reconciliation transaction must identify either a source account or a destination account, but not both and not neither.
- `TRX-R08` A bill reference is stored only when the transaction type is withdrawal; bill input on other types is ignored for the journal bill link.
- `TRX-R09` When source and destination asset or liability accounts use different currencies, foreign amount and foreign currency are mandatory and must correspond to the destination currency for transfers and withdrawals.
- `TRX-R10` For multi-currency transfers or asset-liability movements, the positive destination row swaps primary and foreign currency amounts so each account sees amount in its expected currency.
- `TRX-R11` Foreign currency identical to normal currency is normalized away instead of being persisted as foreign currency.
- `TRX-R12` When error_if_duplicate_hash is true, a journal whose deterministic content hash already exists for the user is rejected as a duplicate of the original transaction group.
- `TRX-R13` If creating one journal in a multi-journal batch fails or duplicates, all journals already created for that batch are force-deleted before the error is returned.
- `TRX-R14` Creation emits transaction-group events after persistence with independent flags for rule execution, webhooks and batch submission; rules and webhooks default to enabled.
- `TRX-R15` A reconciled transaction cannot update amount, foreign amount, currencies or source and destination account identifiers while it remains reconciled.

**Stories:**
- `TRX-UC01` [P1] User records a simple withdrawal (TRX-R01, TRX-R02, TRX-R05, TRX-R06)
  - Given valid asset source and expense destination, when the withdrawal is created, then the journal contains negative source and positive destination rows
  - Given zero amount, when validation runs, then creation is rejected
- `TRX-UC02` [P1] User records a transfer between different currency accounts (TRX-R09, TRX-R10, TRX-R11)
  - Given EUR source and USD destination without foreign amount, when validation runs, then the transfer is rejected
  - Given foreign currency USD and both amounts, when creation succeeds, then source and destination rows expose amounts in their own account currencies
- `TRX-UC03` [P1] API client imports transactions idempotently (TRX-R12, TRX-R13, TRX-R14)
  - Given error_if_duplicate_hash true and identical content already exists, when creation runs, then a duplicate validation error is returned
  - Given the second split fails after the first was created, when the batch ends, then no partial journal batch remains
- `TRX-UC04` [P2] User edits a reconciled transaction (TRX-R15)
  - Given a reconciled transaction and a new amount in the update payload, when validation runs, then the financial field is rejected
  - Given reconciled is first set false, when the same financial field is updated, then the reconciliation protection no longer applies
- `TRX-UC05` [P2] User creates a split transaction group (TRX-R03, TRX-R04)
  - Given two withdrawal splits without group title, when validation runs, then the group is rejected
  - Given mixed withdrawal and deposit splits, when validation runs, then the group is rejected

## budgets (BUD) - Budget validity, manual period limits, spending aggregation and automatic reset, rollover or adjusted limit generation.
- **Budget**: id, user_id, user_group_id, name, active, order, auto_budget_type, auto_budget_amount, auto_budget_period, auto_budget_currency_id
- **BudgetLimit**: id, budget_id, transaction_currency_id, start_date, end_date, amount, generated, notes
- States Budget: active -> inactive | deleted; inactive budgets do not generate automatic limits
- `BUD-R01` Budget name is required, one to 255 characters and unique for the owning user.
- `BUD-R02` Auto-budget type is one of reset, rollover, adjusted or none.
- `BUD-R03` Reset, rollover and adjusted auto-budgets require positive amount and period; valid periods are daily, weekly, monthly, quarterly, half_year and yearly.
- `BUD-R04` Manual budget limits require start before end, positive amount and dates after 1970-01-02 and before 2038-01-17.
- `BUD-R05` A budget cannot have two limits with the same currency and exact start and end dates.
- `BUD-R06` If a manual limit omits currency, the user's primary currency is selected and enabled before duplicate detection.
- `BUD-R07` Automatic generation runs only on magic days - every day for daily, Monday for weekly, the first day for monthly, quarter starts, half-year starts or January first.
- `BUD-R08` Automatic generation skips inactive budgets and deletes auto-budget configuration whose budget no longer exists.
- `BUD-R09` Automatic generation does nothing for a period when a limit with the same exact start, end and budget already exists.
- `BUD-R10` Reset auto-budgets create the configured amount for the new period when no exact period limit exists.
- `BUD-R11` R rollover auto-budgets add positive leftover from the previous period to the configured amount, but reset to the configured amount when the previous period was overspent.
- `BUD-R12` Adjusted auto-budgets add both the previous limit and current configured amount to previous spending when nonnegative, and collapse the new limit to one when overspending is too large to recover.
- `BUD-R13` Automatically created budget limits are marked generated true and use the configured auto-budget currency and period boundaries.
- `BUD-R14` Budget expenses are withdrawal journals in the period; amounts may be converted to the primary currency when user conversion preference is enabled.
- `BUD-R15` Average budgeted amount per day is calculated per limit as amount divided by inclusive period length and then averaged across limits, treating a zero-day difference as one day.

**Stories:**
- `BUD-UC01` [P1] Owner creates a budget with monthly reset (BUD-R01, BUD-R02, BUD-R03)
  - Given type reset without amount, when validation runs, then creation is rejected
  - Given type reset, amount 500 and monthly period, when validation succeeds, then auto-budget configuration is saved
- `BUD-UC02` [P1] Scheduler creates the next monthly limit (BUD-R07, BUD-R08, BUD-R09, BUD-R10, BUD-R13)
  - Given an active monthly reset budget and no current-period limit, when the job runs on day one, then a generated limit is created
  - Given the exact current-period limit already exists, when the job runs again, then no duplicate limit is created
- `BUD-UC03` [P1] Rollover carries unspent budget forward (BUD-R11, BUD-R14)
  - Given previous limit 500 and spending minus 300, when rollover runs, then the next limit is 700
  - Given previous limit 500 and spending minus 600, when rollover runs, then the next limit is the configured amount rather than a negative carryover
- `BUD-UC04` [P2] Adjusted budget responds to overspending (BUD-R12)
  - Given unrecoverable overspending, when adjusted generation runs, then the new period limit is one monetary unit
- `BUD-UC05` [P2] Owner manually creates a currency-specific budget limit (BUD-R04, BUD-R05, BUD-R06)
  - Given end before start, when validation runs, then creation is rejected
  - Given same currency and exact date range as an existing limit, when validation runs, then creation is rejected

## Non-functional
- `NF01` Monetary arithmetic uses decimal string arithmetic rather than binary floating point.
- `NF02` Every journal creates balanced negative source and positive destination transaction rows in the same operation, and failed journal creation force-deletes partially created rows.
- `NF03` Accounts, journals, budgets and limits are scoped to the owning user or user group in repositories and validation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 18542db456d7324d2572e9e8d6f5974f463d1960 on the default branch; coverage is partial.
- `A02` User and user-group ownership are treated as the tenant boundary; role implementation details are outside scope.
- `A03` Transaction type names in API input are lowercase while stored type labels may be capitalized.

## Constraints
- **team**: na: upstream open-source community project; no fixed delivery team
- **deadline**: na: continuous upstream development on main
- **budget_monthly**: na: self-hosted personal finance app; optional managed hosting only
- **infra_allowed**: ['PHP-FPM behind a web server', 'MySQL/MariaDB (PostgreSQL optional)', 'cron scheduler', 'optional Redis queue']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **backend**: PHP 8.x Laravel application; Eloquent ORM; artisan commands and scheduler
- **frontend**: Vue.js SPA plus server-rendered views
- **database**: MySQL or MariaDB (PostgreSQL supported); Laravel schema migrations
- **jobs**: Laravel scheduler via cron plus queued jobs for recurring transactions and auto-budget generation
- **api**: REST JSON API with personal access token auth and versioned routes
- **integrations**: Outbound webhooks and notification channels; bank-data importers out of scope
- `D01` Double-entry journals stored as paired negative source and positive destination transaction rows
  - because: Every journal must balance in one operation and failed creation force-deletes partial rows (NF02, TRX-R05, TRX-R13)
  - rejected: Mutable running-balance counters on accounts
  - accepted_loss: Storage doubles rows per journal
  - revisit_when: Transaction volume requires journal partitioning
- `D02` User and user-group ownership enforced in repositories and validation
  - because: Accounts, journals, budgets and limits are scoped to the owning user or group (NF03)
  - rejected: Tenant-per-schema isolation
  - accepted_loss: Group permission checks add query complexity
  - revisit_when: Organization-level shared finance features are required
- `D03` Auto-budget limits generated on magic days by a scheduled job
  - because: Reset, rollover and adjusted budgets must materialize new period limits without user action (BUD-R07 to BUD-R13)
  - rejected: Lazy limit computation at read time
  - accepted_loss: A missed cron run delays limit updates until the next run
  - revisit_when: Real-time limit enforcement becomes a requirement
- `D04` Decimal string arithmetic for all monetary values
  - because: Binary floating point corrupts amounts; NF01 requires decimal semantics end to end
  - rejected: Float/double columns for money
  - accepted_loss: Every calculation must cast and normalize decimal strings
  - revisit_when: na: retained permanently; revisit only if the storage engine changes

## Data model
- **Account**: id: int, user_id: int, user_group_id: int, account_type_id: int, name: text, iban: text, bic: text, account_number: text, active: bool, virtual_balance: decimal, order: int, currency_id: int, account_role: text, opening_balance: decimal, opening_balance_date: timestamp, liability_direction: decimal, include_net_worth: bool
- **Budget**: id: int, user_id: int, user_group_id: int, name: text, active: bool, order: int, auto_budget_type: decimal, auto_budget_amount: decimal, auto_budget_period: decimal, auto_budget_currency_id: int
- **BudgetLimit**: id: int, budget_id: int, transaction_currency_id: int, start_date: timestamp, end_date: timestamp, amount: decimal, generated: decimal, notes: text
  - budget_id -> Budget (many-to-one)
- **TransactionGroup**: id: int, user_id: int, user_group_id: int, title: text
- **TransactionJournal**: id: int, transaction_group_id: int, transaction_type_id: int, transaction_currency_id: int, description: text, date: timestamp, date_tz: text, order: int, bill_id: int, completed: bool
  - transaction_group_id -> TransactionGroup (many-to-one)
- **Transaction**: id: int, transaction_journal_id: int, account_id: int, transaction_currency_id: int, amount: decimal, foreign_currency_id: int, foreign_amount: decimal, reconciled: bool
  - transaction_journal_id -> TransactionJournal (many-to-one)
  - account_id -> Account (many-to-one)

## Contracts
- Contract `json_api` [http] API client -> accounts -> transactions -> budgets (A, C, C, -, R, 0, 1, ,,  , T, R, X, -, R, 0, 1, ,,  , T, R, X, -, R, 0, 3, ,,  , T, R, X, -, R, 0, 5)
  - idempotency: Journal creation is atomic: multi-split groups validate together and batch failures force-delete created rows
- Contract `scheduled_jobs` [job] Cron scheduler -> budgets (B, U, D, -, R, 0, 7, ,,  , B, U, D, -, R, 0, 8, ,,  , B, U, D, -, R, 0, 9, ,,  , B, U, D, -, R, 1, 3)
  - idempotency: Generation skips inactive budgets and does nothing when an exact-period limit already exists
  - on_failure: Job reruns on the next cron tick; generation is idempotent per period (BUD-R09)
- Contract `webhooks` [event] transactions -> Webhook endpoints (T, R, X, -, R, 1, 4)
  - idempotency: TRX-R14 emits transaction-group events after persistence with independent flags for rules, webhooks and batch submission
  - on_failure: na: webhook delivery failures are handled by the Laravel queue; the journal is already persisted

---
Gate status: OK
