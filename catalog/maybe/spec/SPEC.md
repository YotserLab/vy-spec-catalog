# Spec (generated; do not edit)

**Open-source personal finance app where a household (family) tracks accounts, transactions, budgets and investments, syncs bank data via Plaid and imports CSVs, all scoped to the family.**  (size L)

**Users:** family_member: Household member who records transactions, budgets and imports within the family; family_admin: Member with elevated rights to invite users, manage roles, Plaid connections and API keys; super_admin: Platform-level administrator with impersonation and cross-family powers; api_client: External integration authenticating via OAuth token or single-scope API key

**Scope:** account lifecycle, accountable subtypes, balances, opening balances and reconciliation valuations; entries/transactions with kinds, categories, tags, merchants, transfers and auto-matching; monthly budgets with allocations and actuals from the income statement; CSV import sessions with mapping, dry-run, publish and revert; investment holdings, trades, valuations and exchange-rate conversion; Plaid sync orchestration with parent-child sync state machines and staleness; family tenancy, roles, invitations, API keys, MFA and deactivation

**Out of scope:** web UI rendering, Hotwire components and charts presentation; AI assistant chats and developer tooling; reports/balance-sheet and income-statement internals beyond the figures budgets consume; market-data provider implementation and Synth API details; mobile app specifics and push notification delivery

## accounts (ACC) - Family-scoped financial accounts with delegated accountable types, lifecycle states, monetized balances, opening balances and reconciliation valuations.
- **Account**: id, family_id, name, currency, balance, cash_balance, classification, status, accountable_type, subtype, plaid_account_id, import_id
- **Accountable**: depository, credit_card, investment, crypto, loan, property, vehicle, other_asset, other_liability
- **Valuation**: kind, amount, date
- States Account: draft -> active | disabled -> pending_deletion -> deleted; disabled -> active
- `ACC-R01` Every account belongs to a family and requires name, balance and currency; monetary fields are stored as Money objects in the family currency context.
- `ACC-R02` Concrete account behavior is delegated to an accountable type (depository, credit card, investment, crypto, loan, property, vehicle, other asset, other liability); the accountable is created even when attributes are empty.
- `ACC-R03` Account lifecycle is draft, active, disabled, pending_deletion; activation is allowed from draft or disabled, disable from draft or active, and deletion marking from any non-deleted state.
- `ACC-R04` Creating an account with an opening balance runs the opening-balance manager inside the same transaction and syncs the account afterwards; failures roll back creation.
- `ACC-R05` Destroying a pending-deletion account that fails transitions it back to disabled rather than leaving a broken state.
- `ACC-R06` Account balance is a cached derived value; the authoritative current balance comes from the current-anchor valuation when present, falling back to the cached balance with a warning.
- `ACC-R07` Manual cash accounts without reconciliations adjust the opening balance by the delta to reach a desired balance; other accounts append or update a reconciliation valuation dated today.
- `ACC-R08` Setting a reconciliation balance derives the new cash balance by subtracting the existing non-cash (holdings) balance from the total for that date.
- `ACC-R09` Balance type is derived from accountable type: depository and credit card are cash, property/vehicle/other asset/loan/other liability are non-cash, investment and crypto are investment.
- `ACC-R10` Valuation entries are unique per account per date, must be dated after the 30-year minimum supported date, and support reconciliation, opening_anchor and current_anchor kinds.
- `ACC-R11` Visible listings include only draft and active accounts; disabled and pending-deletion accounts are hidden.
- `ACC-R12` Linked (Plaid) accounts cannot use the manual opening-balance adjustment path when setting the current balance; they go through the reconciliation path.

**Stories:**
- `ACC-UC01` [P1] Member creates a checking account with opening balance (ACC-R01, ACC-R02, ACC-R04)
  - Given name, currency and opening balance, when the account is created, then the accountable record and opening balance entry are saved atomically and the account syncs
  - Given the opening balance manager fails, when creation runs, then nothing is persisted
- `ACC-UC02` [P1] Member reconciles an account to a statement balance (ACC-R06, ACC-R07, ACC-R08, ACC-R10)
  - Given a manual cash account with no reconciliations, when the user sets the current balance, then the opening balance is adjusted by the delta
  - Given an investment account, when reconciling a total balance, then the cash component is derived by subtracting holdings value
  - Given an existing valuation on the same date, when reconcile runs, then that valuation is updated instead of duplicated
- `ACC-UC03` [P2] Member disables and later deletes an account (ACC-R03, ACC-R05, ACC-R11)
  - Given an active account, when it is disabled, then it disappears from visible listings but can be re-enabled
  - Given a pending-deletion account whose destroy fails, when the error is handled, then the account returns to disabled

## transactions (TRX) - Monetary entries on accounts with income/expense classification, kinds for transfers and payments, categories, tags, merchants and rule-based categorization.
- **Entry**: id, account_id, date, name, amount, currency, entryable_type, transfer_id, import_id, plaid_id
- **Transaction**: kind, category_id, merchant_id
- **Transfer**: inflow_transaction_id, outflow_transaction_id, status
- **Category**: name, classification, parent_id, color
- **Tag**: name
- States Transaction: standard -> funds_movement | cc_payment | loan_payment | one_time
- States Transfer: pending -> confirmed | destroyed(rejected)
- `TRX-R01` Every transaction is wrapped in an Entry carrying date, name, amount, currency and account; entries require all of these fields.
- `TRX-R02` Entry classification is derived from the sign of the amount: negative amounts are income and non-negative amounts are expense.
- `TRX-R03` Transaction kinds are standard, funds_movement, cc_payment, loan_payment and one_time; only standard transactions count in budget analytics while transfer kinds are excluded except loan_payment which counts as expense.
- `TRX-R04` A transfer links an inflow and an outflow transaction of different accounts in the same family; amounts must be exactly opposite for same currency or opposite in sign with a 5 percent tolerance after exchange-rate conversion for different currencies, and dates must be within 4 days.
- `TRX-R05` Auto-matching scans family entries for opposite-sign, cross-account candidates within 4 days, skipping already-transferred and previously rejected pairs, ordered by closest date difference; each transaction may join at most one transfer.
- `TRX-R06` Rejecting a transfer records a RejectedTransfer pair so the same pair is never auto-matched again; destroying a transfer resets both transactions to kind standard.
- `TRX-R07` Creating a manual transfer generates paired inflow/outflow transactions with kind funds_movement on the inflow side and a liability-aware kind on the outflow side, converting currency via exchange rates when needed.
- `TRX-R08` Transfer kind for an outflow account is loan_payment for loan accounts, cc_payment for other liabilities, and funds_movement otherwise.
- `TRX-R09` Categories belong to a family, require name, color and icon, are unique per family by name, support at most two levels, and a subcategory must share its parent's classification; subcategories inherit the parent color.
- `TRX-R10` Deleting a category nullifies its transactions' category unless a replacement is given, in which case transactions are repointed inside one transaction.
- `TRX-R11` Bulk-updating entries applies date, notes, category, merchant and tag changes to every selected entry inside a single database transaction and respects attribute locks.
- `TRX-R12` Categories, merchants and tags set via string names are found-or-created within the entry's family, keeping data family-scoped.

**Stories:**
- `TRX-UC01` [P1] Member records an expense (TRX-R01, TRX-R02, TRX-R03)
  - Given account, date, name and positive amount, when the entry is saved, then the transaction is classified as expense and kind standard
  - Given a negative amount, when the entry is saved, then it is classified as income
- `TRX-UC02` [P1] System auto-matches a bank transfer (TRX-R04, TRX-R05, TRX-R08)
  - Given an outflow of 100 and an inflow of -100 in different family accounts within 4 days, when auto-match runs, then a confirmed-kind transfer pair is created and kinds are updated
  - Given a previously rejected pair, when auto-match runs, then the pair is skipped
- `TRX-UC03` [P2] Member creates a manual transfer between accounts (TRX-R07, TRX-R08)
  - Given source, destination, date and amount, when the transfer is created, then paired named transactions exist in both accounts and both accounts are scheduled to sync
  - Given different account currencies, when the transfer is created, then the inflow amount is converted via the exchange rate
- `TRX-UC04` [P2] Member deletes a category in use (TRX-R10)
  - Given transactions reference the category, when it is deleted without replacement, then those transactions become uncategorized
  - Given a replacement category, when delete runs, then all transactions are repointed before deletion

## budgets (BUD) - Monthly family budgets that allocate expected income across expense categories and compare allocations with actuals from the income statement.
- **Budget**: id, family_id, start_date, end_date, currency, budgeted_spending, expected_income, allocated_spending, actual_spending, available_to_spend, available_to_allocate
- **BudgetCategory**: id, budget_id, category_id, budgeted_spending
- States Budget: uninitialized -> initialized (budgeted_spending present)
- `BUD-R01` A budget covers one calendar month per family; start and end dates are unique per family and normalized to month bounds, with currency taken from the family.
- `BUD-R02` Budgets are only valid from the earlier of two years ago or the family's oldest entry date up to the current month; invalid months cannot be opened.
- `BUD-R03` Opening or syncing a budget auto-creates budget categories for every expense category of the family and removes budget categories whose category no longer exists.
- `BUD-R04` Only root (non-subcategory) budget categories count toward allocated spending; available-to-allocate equals budgeted spending minus allocated spending and must stay non-negative for allocations to be valid.
- `BUD-R05` Actual spending per budget category comes from the family's income statement expense totals restricted to the budget period; uncategorized spending falls into a synthetic uncategorized budget category.
- `BUD-R06` Available-to-spend per category equals its budgeted amount minus actual spending; percent-spent and overage are derived ratios guarded against zero denominators.
- `BUD-R07` Estimated spending and income come from median monthly figures of the income statement; actual income compares against expected income with remaining and surplus percentages derived.
- `BUD-R08` Budget categories are unique per budget and category pair; a budget category without a real category resolves to the family's uncategorized category.
- `BUD-R09` Copying or initializing uses previous-month parameters only when the target month passes the same validity window.

**Stories:**
- `BUD-UC01` [P1] Member opens a budget month (BUD-R01, BUD-R02, BUD-R03)
  - Given a valid month, when the budget is opened, then it is created with family currency and one budget category per expense category
  - Given a month before the validity window, when opened, then it is rejected
  - Given a family expense category added later, when the budget syncs, then a zero-amount budget category appears for it
- `BUD-UC02` [P1] Member allocates income across categories (BUD-R04, BUD-R05, BUD-R06)
  - Given budgeted spending of 5000 and allocations totaling 4000, when queried, then available-to-allocate is 1000 and allocations are valid
  - Given actual expenses in a category, when actuals compute, then available-to-spend is budgeted minus actual for that category
- `BUD-UC03` [P2] Member reviews income vs expectations (BUD-R07)
  - Given expected and actual income, when computed, then remaining-expected-income and surplus percentage reflect the difference

## imports (IMP) - CSV-based import sessions for transactions, trades, accounts and mint data with column mapping, dry-run previews, publish and revert lifecycles.
- **Import**: id, family_id, account_id, type, status, col_sep, number_format, amount_type_strategy, signage_convention, error
- **ImportRow**: raw row data
- **ImportMapping**: account, category, tag, merchant targets
- States Import: pending -> importing -> complete | failed; complete -> reverting -> pending | revert_failed
- `IMP-R01` Import types are limited to TransactionImport, TradeImport, AccountImport and MintImport; each type defines its own column keys and required columns.
- `IMP-R02` CSV parsing supports comma or semicolon separators, liberal parsing, header rows and four number formats covering US, European, French and zero-decimal conventions; a default number format is set before validation.
- `IMP-R03` Amount handling supports a signed-amount strategy or a custom-column strategy, and an optional inflows-positive or inflows-negative signage convention.
- `IMP-R04` Imports start pending; publishing requires the import to be publishable and within the row-count limit, transitions to importing, then completes with family sync or fails storing the error message.
- `IMP-R05` Reverting is only allowed on completed imports, transitions to reverting, destroys all imported accounts and entries inside one transaction, syncs the family and returns to pending; failures land in revert_failed.
- `IMP-R06` Dry-run reports counts of rows plus creatable category, tag and account mappings without writing domain data.
- `IMP-R07` Column mappings resolve source columns to date, amount, payee, category, tags and account targets, with find-or-create semantics scoped to the family.
- `IMP-R08` Imports are listed newest-first per family and may be scoped to a single account.

**Stories:**
- `IMP-UC01` [P1] Member imports a bank CSV (IMP-R02, IMP-R03, IMP-R04, IMP-R07)
  - Given a CSV with mapped columns, when publish runs, then transactions are created, the import completes and the family syncs
  - Given an oversized file, when publish is attempted, then it is rejected for exceeding the row limit
  - Given a failure mid-import, when publish runs, then the import is marked failed with the error stored
- `IMP-UC02` [P1] Member previews then reverts an import (IMP-R05, IMP-R06)
  - Given a pending import, when dry-run runs, then row and creatable-mapping counts are returned without writes
  - Given a completed import, when revert runs, then all imported accounts and entries are destroyed atomically and the import returns to pending
- `IMP-UC03` [P2] Member imports holdings for an investment account (IMP-R01, IMP-R04)
  - Given a TradeImport or AccountImport type, when publish runs, then holdings/trades are generated through the same publish lifecycle

## investments (INV) - Investment and crypto accounts tracking securities, trades, dated holdings, valuations and multi-currency conversion via exchange rates.
- **Security**: ticker, name, exchange, current_price
- **Trade**: security_id, qty, price, currency, kind buy|sell
- **Holding**: security_id, qty, price, amount, currency, date
- **Valuation**: kind, amount, date
- **ExchangeRate**: from_currency, to_currency, date, rate
- States Security: active -> delisted (inferred)
- `INV-R01` Trades require security, quantity, price and currency; trade names are derived as Buy/Sell plus absolute quantity and ticker.
- `INV-R02` Holdings require security, quantity, price, amount, currency and date with non-negative numeric values, and are stored per account per security per date.
- `INV-R03` Current holdings are the latest non-zero holding per security in the account's currency, ordered by amount descending.
- `INV-R04` Average cost approximates cost basis by averaging trade prices up to the holding date, converting each trade's currency to the account currency via same-date exchange rates and falling back to rate 1.
- `INV-R05` Unrealized gain/loss compares current security price times quantity against cost basis for non-negative-quantity trades; missing prices yield nil.
- `INV-R06` Historical prices and exchange rates come from an external market-data provider, required whenever the family holds trades or multi-currency data.
- `INV-R07` Deleting a holding's security history destroys all related trade entries and the holding inside one transaction, then syncs the account.
- `INV-R08` Investment accounts expose balance type investment, mixing liquid cash and illiquid holdings; reconciliation derives cash by subtracting holdings value from total balance.

**Stories:**
- `INV-UC01` [P1] Member records a stock purchase (INV-R01, INV-R02)
  - Given a buy trade with qty, price and currency, when saved, then a named 'Buy N shares of TICKER' trade entry exists on the investment account
  - Given a holding snapshot, when saved, then qty, price, amount and date are validated non-negative
- `INV-UC02` [P1] Member reviews portfolio value and cost basis (INV-R03, INV-R04, INV-R05)
  - Given multiple dated holdings per security, when current holdings are listed, then only the latest non-zero row per security appears
  - Given trades in foreign currency, when average cost computes, then each trade price is converted by the same-date exchange rate or treated as 1:1
  - Given a current security price, when unrealized gain computes, then it compares market value to cost basis
- `INV-UC03` [P2] Member removes a security position (INV-R07)
  - Given holdings for a security, when they are destroyed, then all associated trade entries and the holding are removed atomically and the account syncs

## sync (SYN) - Bank-data synchronization via Plaid items and accounts, orchestrated by a parent-child Sync state machine with windows, staleness cleanup and post-sync balance calculation.
- **Sync**: id, syncable_type, syncable_id, parent_id, status, window_start_date, window_end_date, error
- **PlaidItem**: family_id, name, access_token, plaid_region, status, scheduled_for_deletion, raw_payload
- **PlaidAccount**: plaid_item_id, mask, name, type, subtype
- States Sync: pending -> syncing -> completed | failed | stale; pending window may expand
- States PlaidItem: good -> requires_update; active -> scheduled_for_deletion -> deleted
- `SYN-R01` Every syncable entity (family, account, Plaid item) creates Sync records; syncs may form parent-child trees where children finalize before parents.
- `SYN-R02` Sync lifecycle is pending, syncing, completed, failed, stale; a sync only starts from pending, fails store the error message, and a parent completes only when all children are finalized, failing if any child failed.
- `SYN-R03` Syncs unresolved after 24 hours are marked stale by cleanup; UI visibility is limited to incomplete syncs younger than 5 minutes.
- `SYN-R04` A pending sync's date window can expand to the earliest start and latest end of newly requested windows; window start must not be after window end.
- `SYN-R05` Plaid item access tokens are stored with deterministic encryption; items carry region (us/eu), status good or requires_update, and a scheduled_for_deletion flag for deferred destruction.
- `SYN-R06` Connecting or updating a Plaid item stores the provider snapshot (available and billed products, raw payload) and schedules account syncs under the parent sync.
- `SYN-R07` Provider ITEM_NOT_FOUND errors mark the item requires_update instead of deleting it; disconnect marks scheduled_for_deletion and enqueues destruction which removes the provider-side item first.
- `SYN-R08` After a successful sync completes, the family's latest_sync_completed_at timestamp is touched, which invalidates balance-sheet and aggregation caches.
- `SYN-R09` Entry changes schedule an account sync whose window starts at the earliest affected date, keeping historical balances consistent.

**Stories:**
- `SYN-UC01` [P1] Member connects a bank via Plaid (SYN-R05, SYN-R06, SYN-R07)
  - Given a Plaid link flow, when the item is stored, then the access token is encrypted, the snapshot saved and account syncs scheduled
  - Given the provider reports ITEM_NOT_FOUND, when the error is handled, then the item is marked requires_update rather than deleted
- `SYN-UC02` [P1] System runs a scheduled account sync (SYN-R01, SYN-R02, SYN-R04, SYN-R09)
  - Given a pending sync, when performed, then it transitions syncing, runs the syncable, and completes or fails with the error stored
  - Given a parent sync with children, when the last child finalizes, then the parent completes only if no child failed
  - Given a pending sync and a wider requested window, when expand runs, then the window widens to cover both
- `SYN-UC03` [P2] System cleans up stale syncs (SYN-R03, SYN-R08)
  - Given an incomplete sync older than 24 hours, when cleanup runs, then it is marked stale
  - Given a completed sync, when it finalizes, then the family sync timestamp updates and caches invalidate

## family (FAM) - Household tenancy: families own all financial data, users hold roles, invitations onboard members, API keys expose scoped access and deactivation purges users.
- **Family**: id, name, currency, locale, country, date_format, latest_sync_completed_at
- **User**: id, family_id, email, role, active, otp_required, default_period
- **Invitation**: family_id, inviter_id, email, role, token, expires_at, accepted_at
- **ApiKey**: user_id, display_key, scopes, source, expires_at, revoked_at
- States User: active -> deactivated(pending purge) -> purged
- States Invitation: pending -> accepted | expired
- States ApiKey: active -> revoked | expired
- `FAM-R01` All financial data (accounts, entries, categories, budgets, rules, imports) is scoped to a family; every query is constrained through the family association.
- `FAM-R02` User roles are member, admin and super_admin; admin status covers both admin and super_admin, and only admins can invite members.
- `FAM-R03` Invitations require a valid email, role admin or member, a unique token and a unique email per family; they expire after 3 days and only count as pending while unaccepted and unexpired.
- `FAM-R04` Email changes go through an unconfirmed-email flow with a 1-day token in managed mode, or apply directly in self-hosted mode when confirmation is not required; passwords reset via 15-minute tokens.
- `FAM-R05` Deactivating a user rewrites the email to a deactivated alias and enqueues a purge; an admin cannot deactivate while other family users remain, and purging the last user destroys the whole family.
- `FAM-R06` API keys are single-scope (read or read_write), source web or mobile, stored with deterministic encryption, unique per user per source while active, expiring optionally and revocable; inactive or expired keys are rejected.
- `FAM-R07` External API access accepts OAuth tokens with read or read_write scopes and API keys; endpoints require at least read-equivalent scope.
- `FAM-R08` Family-level settings include currency, locale, country and a validated date format from a fixed list; date formats drive CSV import parsing.
- `FAM-R09` Users can enable TOTP MFA with an 8-code backup set; backup codes are single-use and removed on verification.

**Stories:**
- `FAM-UC01` [P1] Admin invites a family member (FAM-R02, FAM-R03)
  - Given an admin inviter, when an invitation is created, then a unique token is generated, expiry set to 3 days and the member can accept while pending
  - Given a duplicate email in the same family, when inviting, then it is rejected
  - Given a non-admin inviter, when inviting, then it is rejected
- `FAM-UC02` [P1] Member uses an API key for integrations (FAM-R06, FAM-R07)
  - Given a read_write key, when calling the API, then both read and write endpoints accept it; a read key is rejected on writes
  - Given a revoked or expired key, when authenticating, then it is rejected
- `FAM-UC03` [P2] Admin deactivates a member (FAM-R05)
  - Given a non-admin member, when deactivated, then the email is aliased, sessions are purged asynchronously and the user cannot log in
  - Given the last remaining user, when purged, then the entire family and its data are destroyed
- `FAM-UC04` [P2] Member secures the account with MFA (FAM-R09)
  - Given MFA setup, when enabled, then TOTP plus 8 backup codes are issued; a used backup code is consumed and cannot be reused

## Non-functional
- `NF01` All monetary values are Money objects stored in the account or family currency and converted via same-date exchange rates.
- `NF02` Family is the tenant boundary; every financial record is reachable only through the family association.
- `NF03` Multi-entity mutations run inside a single database transaction.
- `NF04` Sync state is eventually consistent; caches invalidate on latest_sync_completed_at.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 77b5469832758d1cbee1a940f3012a1ae1c74cd3 on the default branch; coverage is partial.
- `A02` Expense amounts are stored positive and income negative, per Entry#classification.
- `A03` Managed vs self-hosted mode differences (email confirmation, AI availability) are noted but not exhaustively modeled.

## Constraints
- **team**: na: community open-source project without a single accountable team
- **deadline**: na: continuously maintained open-source project
- **budget_monthly**: na: self-hosted Rails app; no mandated infrastructure spend
- **infra_allowed**: ['postgresql', 'redis', 'sidekiq background workers', 'plaid api (external saas)', 'smtp email delivery']
- **infra_forbidden**: ['proprietary hosted-only dependencies']

## Technical plan
- **backend**: Ruby on Rails 7.2 modular monolith (app/models + app/services per domain)
- **database**: PostgreSQL via ActiveRecord
- **cache_and_queue**: Redis with Sidekiq and sidekiq-cron for sync and import jobs
- **frontend**: Hotwire (Turbo/Stimulus) server-rendered UI plus importmap assets
- **external_integrations**: Plaid API for bank sync, Synth market-data API for prices and rates, SMTP for email
- `D01` Single Rails modular monolith with service objects per domain
  - because: NF03 requires multi-entity mutations inside one database transaction; a monolith keeps family-scoped writes atomic (NF02).
  - rejected: Splitting domains into separately deployed services would break transactional guarantees required by NF03.
  - accepted_loss: All domains share one deployable unit and schema.
  - revisit_when: Independent scaling or team ownership of domains becomes necessary.
- `D02` Family row is the tenant boundary enforced through associations in every query
  - because: NF02 mandates that every financial record is reachable only through the family.
  - rejected: Relying on database row-level security alone leaves application paths unscoped.
  - accepted_loss: No cross-family reporting or super-admin aggregation without explicit bypasses.
  - revisit_when: A multi-tenant hosted offering needs stronger isolation guarantees.
- `D03` Money is stored per account currency and converted via same-date exchange rates with a 1:1 fallback (NF01)
- `D04` Background work runs on Sidekiq/Redis so sync and import jobs retry independently of web requests (NF04 eventual consistency)

## Data model
- **Account**: id: uuid pk, family_id: uuid fk, name: string, currency: char(3), balance: decimal, cash_balance: decimal, classification: enum, status: enum, accountable_type: string, subtype: string, plaid_account_id: uuid fk nullable, import_id: uuid fk nullable
  - family_id -> Family (many-to-one)
  - plaid_account_id -> PlaidAccount (many-to-one)
  - import_id -> Import (many-to-one)
- **Accountable**: depository: enum, credit_card: enum, investment: enum, crypto: enum, loan: enum, property: enum, vehicle: enum, other_asset: enum, other_liability: enum
- **Valuation**: kind: string, amount: decimal, date: date
- **Budget**: id: uuid pk, family_id: uuid fk, start_date: date, end_date: date, currency: char(3), budgeted_spending: decimal, expected_income: decimal, allocated_spending: decimal, actual_spending: decimal, available_to_spend: decimal, available_to_allocate: decimal
  - family_id -> Family (many-to-one)
  - budget_id -> BudgetCategory (one-to-many)
- **BudgetCategory**: id: uuid pk, budget_id: uuid fk, category_id: uuid fk, budgeted_spending: decimal
  - budget_id -> Budget (many-to-one)
  - category_id -> Category (many-to-one)
- **Family**: id: uuid pk, name: string, currency: char(3), locale: string, country: string, date_format: string, latest_sync_completed_at: timestamp nullable
  - family_id -> Account (one-to-many)
  - family_id -> User (one-to-many)
  - family_id -> Budget (one-to-many)
- **User**: id: uuid pk, family_id: uuid fk, email: string, role: enum, active: boolean, otp_required: boolean, default_period: string
  - family_id -> Family (many-to-one)
  - user_id -> ApiKey (one-to-many)
  - inviter_id -> Invitation (one-to-many)
- **Invitation**: family_id: uuid fk, inviter_id: uuid fk, email: string, role: enum, token: string, expires_at: timestamp, accepted_at: timestamp nullable
  - family_id -> Family (many-to-one)
  - inviter_id -> User (many-to-one)
- **ApiKey**: user_id: uuid fk, display_key: string, scopes: string, source: string, expires_at: timestamp nullable, revoked_at: timestamp nullable
  - user_id -> User (many-to-one)
- **Import**: id: uuid pk, family_id: uuid fk, account_id: uuid fk nullable, type: string, status: enum, col_sep: string, number_format: string, amount_type_strategy: string, signage_convention: string, error: text nullable
  - family_id -> Family (many-to-one)
  - account_id -> Account (many-to-one)
- **ImportRow**: raw row data: csv cells
- **ImportMapping**: account: string, category: string, tag: string, merchant targets: string
  - account -> Account (many-to-one)
  - category -> Category (many-to-one)
  - tag -> Tag (many-to-one)
- **Security**: ticker: string, name: string, exchange: string, current_price: decimal nullable
- **Trade**: security_id: uuid fk, qty: decimal, price: decimal, currency: char(3), kind: enum buy|sell
  - security_id -> Security (many-to-one)
- **Holding**: security_id: uuid fk, qty: decimal, price: decimal, amount: decimal, currency: char(3), date: date
  - security_id -> Security (many-to-one)
- **ExchangeRate**: from_currency: char(3), to_currency: char(3), date: date, rate: decimal
- **Sync**: id: uuid pk, syncable_type: string, syncable_id: uuid, parent_id: uuid fk nullable, status: enum, window_start_date: date, window_end_date: date, error: text nullable
  - parent_id -> Sync (many-to-one)
- **PlaidItem**: family_id: uuid fk, name: string, access_token: encrypted string, plaid_region: enum, status: enum, scheduled_for_deletion: boolean, raw_payload: json
  - family_id -> Family (many-to-one)
  - plaid_item_id -> PlaidAccount (one-to-many)
  - syncable_id -> Sync (one-to-many)
- **PlaidAccount**: plaid_item_id: uuid fk, mask: string, name: string, type: string, subtype: string
  - plaid_item_id -> PlaidItem (many-to-one)
  - plaid_account_id -> Account (one-to-many)
- **Entry**: id: uuid pk, account_id: uuid fk, date: date, name: string, amount: decimal, currency: char(3), entryable_type: string, transfer_id: uuid fk nullable, import_id: uuid fk nullable, plaid_id: string nullable
  - account_id -> Account (many-to-one)
  - transfer_id -> Transfer (many-to-one)
  - import_id -> Import (many-to-one)
- **Transaction**: kind: string, category_id: uuid fk nullable, merchant_id: uuid fk nullable
  - category_id -> Category (many-to-one)
- **Transfer**: inflow_transaction_id: uuid fk, outflow_transaction_id: uuid fk, status: enum
  - inflow_transaction_id -> Entry (many-to-one)
  - outflow_transaction_id -> Entry (many-to-one)
- **Category**: name: string, classification: enum, parent_id: uuid fk nullable, color: string
  - parent_id -> Category (many-to-one)
  - category_id -> BudgetCategory (one-to-many)
- **Tag**: name: string

## Contracts
- Contract `plaid_webhook` [http] plaid -> sync (SYN-R06, SYN-R07)
  - idempotency: Webhook deliveries resolve to the same PlaidItem and sync tree; repeated deliveries are deduplicated by item state
- Contract `sync_execution` [job] sync -> accounts -> transactions -> investments (SYN-R01, SYN-R02, SYN-R03, SYN-R08, SYN-R09)
  - idempotency: Sync windows upsert entries keyed by plaid_id; parent syncs finalize only after children complete
  - on_failure: Failed syncs store the error message; unresolved syncs are marked stale after 24h and caches invalidate on latest_sync_completed_at
- Contract `csv_import_publish` [job] imports -> accounts -> transactions (IMP-R04, IMP-R05, IMP-R06, IMP-R07)
  - idempotency: Publish is transactional per import; revert destroys all imported accounts and entries inside one transaction
  - on_failure: Failures transition to failed or revert_failed with the error stored; dry-run reports counts without writing domain data
- Contract `market_data_lookup` [http] synth -> investments (INV-R04, INV-R05, INV-R06)
  - idempotency: Prices and exchange rates are fetched per ticker, currency and date

---
Gate status: OK
