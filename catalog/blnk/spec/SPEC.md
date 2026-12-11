# Spec (generated; do not edit)

**Open-source double-entry ledger engine for fintechs recording balances, holds, scheduled and bulk transactions across ledgers and identities.**  (size L)

**Users:** api_developer: Integrator building wallets, payments or lending flows on top of the ledger REST API; finance_ops: Operations user uploading statements and running reconciliations against ledger records; platform_admin: Administrator managing ledgers, identities, API keys, monitors and deployment configuration

**Scope:** ledgers, accounts and multi-currency balances with credit, debit, inflight and queued aggregates; single transactions with splits/distributions, refunds, voids, precision handling, overdraft limits and scheduled effective dates; inflight holds with partial commit, void, auto-expiry and commit scheduling; bulk transaction batches with atomic all-or-nothing semantics and async processing; reconciliation of uploaded external statements against internal transactions via matching rules and strategies; identities with tokenizable PII, API keys with scopes and balance monitors with webhook callbacks

**Out of scope:** fund lineage shadow-ledger allocation engine internals (allocation strategies and lineage workers); queue infrastructure (asynq/redis), database schema migrations and indexing/search internals; Kubernetes manifests, monitoring exporters and deployment scripts; hosted Blnk cloud control plane features not present in this repository; end-user facing UI; the project exposes a REST API and worker processes only

## ledgers (LDGR) - Ledgers, linked accounts and balances with credit, debit, inflight and queued aggregates per currency.
- **Ledger**: id, ledger_id, name, created_at, meta_data
- **Account**: account_id, name, number, bank_name, currency, balance_id, identity_id, ledger_id
- **Balance**: balance_id, ledger_id, identity_id, currency, balance, credit_balance, debit_balance, inflight_balance, inflight_credit_balance, inflight_debit_balance, queued_debit_balance, queued_credit_balance, version, indicator, inflight_expires_at
- `LDGR-R01` A ledger is a named container identified by a generated ledger_id that groups balances and transactions.
- `LDGR-R02` An account links an external account number, bank name and currency to an identity and a ledger, and resolves to a balance.
- `LDGR-R03` A balance is uniquely identified by balance_id and belongs to exactly one ledger, one identity and one currency.
- `LDGR-R04` Each balance tracks committed balance plus separate credit, debit, inflight and queued aggregates for observability.
- `LDGR-R05` The available spendable amount subtracts inflight debit balance (and queued debit balance when enabled) from the committed balance.
- `LDGR-R06` Balance updates are versioned and applied inside database transactions so concurrent mutations serialize per balance.
- `LDGR-R07` Balances support an optional indicator label used to group or flag related balances.
- `LDGR-R08` Historical balance reconstruction uses effective dates; a balance at a point in time replays committed transactions up to that timestamp.
- `LDGR-R09` A newly created balance starts with zero committed, credit, debit, inflight and queued amounts.
- `LDGR-R10` Balance metadata is an arbitrary JSON map stored alongside the balance for integrator use.

**Stories:**
- `LDGR-UC01` [P1] Developer provisions a ledger, identity and customer balance (LDGR-R01, LDGR-R02, LDGR-R03)
  - Given a new ledger, when the developer creates it, then it returns a ledger_id usable in subsequent calls
  - Given an identity and currency, when a balance is created under the ledger, then a balance with zero aggregates is returned
- `LDGR-UC02` [P1] Developer reads balance breakdown including holds (LDGR-R04, LDGR-R05)
  - Given a balance with committed 100 and inflight debit 30, when the balance is queried, then credit, debit and inflight aggregates are reported separately

## transactions (TXN) - Single ledger transactions moving value between balances with splits, refunds, voids, precision, overdraft limits and scheduled effective dates.
- **Transaction**: transaction_id, parent_transaction, source, destination, amount, precise_amount, precision, currency, reference, description, status, hash, allow_overdraft, overdraft_limit, inflight, atomic, effective_date, scheduled_for, meta_data, created_at
- **TransactionDistribution**: identifier, distribution, transaction_id, precise_distribution
- States Transaction: queued -> applied | scheduled | rejected | inflight
- `TXN-R01` A transaction moves a positive amount from a source balance to a destination balance, or credits a destination when source is omitted.
- `TXN-R02` The transaction currency must match the currency of both source and destination balances; mismatches are rejected.
- `TXN-R03` Amounts are converted to precise_amount using the transaction precision; callers may supply precise_amount directly for exact values.
- `TXN-R04` A transaction is accepted only if the source balance covers the amount after subtracting inflight and queued debit balances, unless overdraft applies.
- `TXN-R05` When allow_overdraft is set with overdraft_limit 0 the balance check is skipped entirely; otherwise the post-transaction balance may not go below the negated overdraft limit.
- `TXN-R06` Transactions can split across multiple destinations via distributions expressed as percentages, fixed amounts or "left" remainder, and must allocate exactly.
- `TXN-R07` A transaction may carry an effective_date that backdates or schedules when it counts toward balances; scheduled_for queues deferred execution.
- `TXN-R08` Applied transactions can be refunded, which creates a new reversal transaction copying the original; the original is never modified and a second full refund is rejected.
- `TXN-R09` Dry-run and preview modes compute the resulting balances and splits without persisting anything.
- `TXN-R10` Each applied transaction gets a deterministic hash used for integrity checks and idempotent handling.
- `TXN-R11` Transaction metadata is an arbitrary JSON map stored with the transaction for integrator use.
- `TXN-R12` Rejected transactions record a machine-readable rejection reason (for example insufficient funds or overdraft limit) instead of failing silently.

**Stories:**
- `TXN-UC01` [P1] Developer posts a payment between two balances (TXN-R01, TXN-R02, TXN-R04)
  - Given source balance 100 USD and destination balance 0 USD, when a 40 USD transaction is posted, then source becomes 60 and destination becomes 40
  - Given a EUR transaction against USD balances, when posted, then it is rejected with a currency mismatch
  - Given source balance 10 with an inflight debit of 8, when a 5 USD debit is posted, then it is rejected for insufficient funds
- `TXN-UC02` [P1] Developer posts a split payout to multiple destinations (TXN-R06, TXN-R03)
  - Given a 100 USD transaction split 60% to A and "left" to B, when posted, then A receives 60 and B receives 40
  - Given distributions that do not sum to the total, when posted, then the transaction is rejected
- `TXN-UC03` [P1] Developer refunds an applied transaction (TXN-R08)
  - Given an applied 25 USD transaction, when it is refunded, then a reversal transaction of 25 USD is created and balances are restored
  - Given a transaction already fully refunded, when refunded again, then it is rejected as already refunded
- `TXN-UC04` [P2] Developer allows controlled overdraft on a merchant balance (TXN-R05)
  - Given a balance of 0 with allow_overdraft and overdraft_limit 50, when a 30 debit posts, then the balance becomes -30
  - Given overdraft_limit 50, when a 60 debit posts on balance 0, then it is rejected exceeding the overdraft limit
- `TXN-UC05` [P2] Developer previews a transaction before committing (TXN-R09)
  - Given a valid transaction, when dry-run is requested, then the resulting source and destination balances are returned without persisting

## inflight (HOLD) - Inflight transactions that reserve balance, with commit (full or partial), void and automatic expiry.
- **InflightTransaction**: transaction_id, parent_transaction, source, destination, amount, precise_amount, currency, reference, status, inflight_expires_at, inflight_commit_date, meta_data
- **BalanceHold**: balance_id, inflight_balance, inflight_credit_balance, inflight_debit_balance
- States InflightTransaction: inflight -> committed | void | expired
- `HOLD-R01` An inflight transaction reserves funds on the source balance immediately, increasing inflight debit balance without moving committed balance.
- `HOLD-R02` Committing an inflight transaction applies the held amount to committed balances; partial commits are supported and the remainder stays held.
- `HOLD-R03` Voiding an inflight transaction releases the reservation and restores available balance without moving committed funds.
- `HOLD-R04` Only transactions in inflight status can be committed or voided; terminal transactions reject further actions.
- `HOLD-R05` An inflight transaction may carry an expiry timestamp; when it passes, a scheduled worker voids the hold automatically.
- `HOLD-R06` An inflight transaction may carry a commit date that schedules automatic commit at that time.
- `HOLD-R07` A queued inflight reservation uses placeholder legs; commit and void resolve to the real inflight legs and never release balance twice.
- `HOLD-R08` Commit and void actions are idempotent per action id, so retries replay the recorded outcome instead of double-applying.
- `HOLD-R09` The reserved amount cannot exceed the source balance available after other inflight and queued debits, subject to the same overdraft rules as normal transactions.
- `HOLD-R10` Inflight transactions can split across multiple destinations like regular transactions.
- `HOLD-R11` Committing more than the remaining held amount is rejected.

**Stories:**
- `HOLD-UC01` [P1] Developer authorizes a card payment as an inflight hold then commits it (HOLD-R01, HOLD-R02)
  - Given a balance of 100, when a 30 inflight transaction is created, then committed balance stays 100 but available balance drops to 70
  - Given the hold, when it is committed, then the balance becomes 70 committed and the hold is released
- `HOLD-UC02` [P1] Merchant voids an authorization that will not settle (HOLD-R03, HOLD-R04)
  - Given an inflight hold of 30 on balance 100, when it is voided, then available balance returns to 100 and committed balance is unchanged
  - Given a committed transaction, when void is attempted, then it is rejected because it is not inflight
- `HOLD-UC03` [P2] Authorization expires automatically (HOLD-R05, HOLD-R07)
  - Given an inflight transaction with expiry at T, when T passes, then the expiry worker voids the hold and releases the reservation exactly once
- `HOLD-UC04` [P2] Partial capture of an authorization (HOLD-R02, HOLD-R11)
  - Given an inflight hold of 100, when a commit of 60 is requested, then 60 is applied and 40 remains held
  - Given remaining hold of 40, when a commit of 50 is requested, then it is rejected

## bulk (BULK) - Bulk transaction batches posting many transactions atomically or asynchronously with per-item results.
- **BulkTransactionBatch**: batch_id, status, transactions, inflight, atomic, run_async, created_at
- **BulkTransactionItem**: transaction_id, batch_id, status, error
- States BulkTransactionBatch: processing -> applied | inflight | failed
- `BULK-R01` A bulk request posts a list of transactions in one call, optionally as inflight holds.
- `BULK-R02` When atomic is set, the whole batch succeeds or fails together; on failure a compensation pass reverses already-applied items within a bounded rollback budget.
- `BULK-R03` Non-atomic batches apply each transaction independently; per-item failures are reported without rolling back successful items.
- `BULK-R04` Bulk batches can run asynchronously, returning a batch_id whose status progresses through processing to applied, inflight or failed.
- `BULK-R05` Inflight bulk batches reserve balances for all items and can later be committed or voided as a group.
- `BULK-R06` Each item in a batch produces its own transaction record with the same validation rules as single transactions, including currency and overdraft checks.
- `BULK-R07` Batch results expose per-item status and error so callers can identify which transactions failed.
- `BULK-R08` Very large atomic batches get a rollback budget scaled by item count so compensation is not cut off prematurely.

**Stories:**
- `BULK-UC01` [P1] Developer settles a batch of payouts atomically (BULK-R01, BULK-R02, BULK-R06)
  - Given 50 valid payout transactions, when posted as an atomic batch, then all are applied and balances update together
  - Given one invalid item in an atomic batch, when posted, then no item is applied and compensation leaves balances unchanged
- `BULK-UC02` [P2] Developer runs a large batch asynchronously (BULK-R04, BULK-R07)
  - Given 10,000 transactions with run_async, when submitted, then a batch_id is returned immediately and the batch status can be polled until applied or failed
  - Given a batch with 3 failed items, when results are fetched, then the 3 items carry error details while others show applied

## reconciliation (RECON) - Reconciliation of uploaded external statements against internal transactions using matching rules and one-to-one, one-to-many and many-to-one strategies.
- **ExternalTransaction**: id, amount, reference, currency, description, date, source
- **MatchingRule**: rule_id, name, description, criteria
- **MatchingCriteria**: field, operator, value, pattern, allowable_drift
- **Reconciliation**: reconciliation_id, upload_id, status, matched_transactions, unmatched_transactions, is_dry_run, started_at, completed_at
- **ReconciliationMatch**: external_transaction_id, internal_transaction_id, status
- States Reconciliation: running -> completed | failed
- `RECON-R01` External transactions are uploaded as structured records (amount, reference, currency, description, date, source) and stored under an upload id before matching.
- `RECON-R02` Matching rules combine criteria over fields with operators, literal values or patterns, plus an optional allowable numeric drift.
- `RECON-R03` Reconciliation strategies are one_to_one, one_to_many and many_to_one, applied per uploaded statement.
- `RECON-R04` An internal transaction can be claimed by at most one match within a reconciliation run, preventing double-matching across groups.
- `RECON-R05` Dry-run reconciliations compute matches and counts without mutating transaction metadata.
- `RECON-R06` A completed reconciliation reports matched and unmatched transaction counts and lists unmatched external ids.
- `RECON-R07` Matching results can update matched internal transactions' metadata to record the reconciliation linkage.
- `RECON-R08` Reconciliation runs track progress resumable by last processed external transaction id.
- `RECON-R09` Instant reconciliation accepts external transactions inline without a file upload and follows the same matching pipeline.
- `RECON-R10` Unsupported strategies log a warning and produce no matches rather than guessing.

**Stories:**
- `RECON-UC01` [P1] Ops reconciles a bank statement against ledger transactions (RECON-R01, RECON-R03, RECON-R06)
  - Given an uploaded statement of 500 external transactions, when one_to_one reconciliation runs with a reference matching rule, then matched and unmatched counts are reported
  - Given an external transaction with no internal counterpart, when reconciliation completes, then its id appears in the unmatched list
- `RECON-UC02` [P2] Ops previews a reconciliation before committing metadata (RECON-R05, RECON-R07)
  - Given a statement upload, when dry-run reconciliation runs, then match results are returned without changing any transaction metadata
  - Given a real run, when matches are found, then matched internal transactions get reconciliation metadata updated
- `RECON-UC03` [P2] Ops matches aggregated external payouts to many internal transactions (RECON-R03, RECON-R04)
  - Given one external payout covering three internal transactions, when many_to_one reconciliation runs, then all three are matched to the external record exactly once

## identity (IDNT) - Identities holding PII that can be linked to balances and transactions, with optional field-level tokenization.
- **Identity**: identity_id, identity_type, organization_name, category, first_name, last_name, other_names, gender, email_address, phone_number, nationality, street, country, state, post_code, city, dob, meta_data, created_at
- **TokenizedField**: identity_id, field, token
- `IDNT-R01` An identity is a profile (person or organization) identified by a generated identity_id, usable as the owner of balances and transactions.
- `IDNT-R02` Identity fields cover names, gender, email, phone, nationality, full address and date of birth, plus arbitrary metadata.
- `IDNT-R03` PII fields can be tokenized at rest using AES-based tokenization keyed by a configured 32-byte secret; tokenization is disabled when no secret is configured.
- `IDNT-R04` Tokenization supports modes including standard AES and format-preserving encryption so tokens can keep the shape of the original value.
- `IDNT-R05` Tokens can be detokenized back to the original PII value by holders of the configured secret.
- `IDNT-R06` Identities link to balances through identity_id on the balance and to accounts through account records.
- `IDNT-R07` Updating an identity replaces its fields in place; there is no approval workflow.

**Stories:**
- `IDNT-UC01` [P1] Developer registers a customer identity and links a balance (IDNT-R01, IDNT-R06)
  - Given customer PII, when an identity is created, then an identity_id is returned that can own balances
  - Given an identity, when a balance is created with that identity_id, then transactions on the balance are attributable to the identity
- `IDNT-UC02` [P2] Admin enables PII tokenization for identities (IDNT-R03, IDNT-R04, IDNT-R05)
  - Given a configured 32-byte tokenization secret, when a phone number is tokenized, then the stored value is an opaque token
  - Given a token, when detokenized with the secret, then the original phone number is returned
  - Given no tokenization secret configured, when tokenization is attempted, then it is disabled and plain values are stored

## platform (PLAT) - Platform access and notification controls: scoped API keys, outbound webhooks for transaction events and balance monitors with alert conditions.
- **ApiKey**: api_key_id, key, name, owner_id, scopes, expires_at, last_used_at, is_revoked, revoked_at
- **WebhookEndpoint**: callback_url, event
- **BalanceMonitor**: monitor_id, balance_id, description, callback_url, condition, trigger, condition_state
- `PLAT-R01` API keys carry an owner, a name, optional scopes, an expiry timestamp and a last-used timestamp, and authenticate API requests.
- `PLAT-R02` A revoked API key stops authenticating immediately; revocation records revoked_at.
- `PLAT-R03` Every transaction status change emits a webhook event named after the status (transaction.queued, applied, scheduled, inflight, void, rejected) to registered callback URLs.
- `PLAT-R04` Webhook delivery is asynchronous; delivery failures are retried by the queue worker rather than blocking the transaction.
- `PLAT-R05` A balance monitor watches one balance against a condition on a numeric field (value, balance, credit or debit aggregates) with a precision-aware threshold.
- `PLAT-R06` Monitors support edge trigger (fire once when the condition flips to true) or level trigger (fire while the condition holds).
- `PLAT-R07` Creating or moving a monitor invalidates the cached monitor set for both the old and new balance.
- `PLAT-R08` Monitor callbacks receive the alert payload at the configured callback URL when the condition triggers.

**Stories:**
- `PLAT-UC01` [P1] Admin issues a scoped API key for an integration (PLAT-R01, PLAT-R02)
  - Given a new API key with scopes and expiry, when created, then requests authenticated with it are authorized for the granted scopes
  - Given a revoked key, when a request uses it, then authentication fails
- `PLAT-UC02` [P1] System notifies integrator of transaction events (PLAT-R03, PLAT-R04)
  - Given a registered webhook, when a transaction is applied, then a transaction.applied event is delivered asynchronously to the callback URL
- `PLAT-UC03` [P2] Ops sets a low-balance alert on a customer balance (PLAT-R05, PLAT-R06, PLAT-R08)
  - Given a monitor with condition balance below 100 on edge trigger, when the balance drops under 100, then the callback fires once
  - Given the balance stays below 100, when more transactions post, then no repeat alerts fire under edge trigger

## Non-functional
- `NF01` Amounts are stored as big integers scaled by a per-transaction precision; monetary math avoids float drift.
- `NF02` Balance mutations are serialized per balance row with optimistic version checks inside database transactions.
- `NF03` Every ledger mutation emits webhook events to registered callback URLs for transaction and balance changes.
- `NF04` The service is a Go modular monolith with PostgreSQL persistence and Redis/asynq queues, deployable via Docker.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes blnkledger/blnk at commit a4fe6b13ebb9d213a376c9fd3241edc85051dda0 (branch main); coverage is partial, focused on core ledger, transaction, hold, bulk, reconciliation and identity behavior.
- `A02` Queued-balance enforcement is described only where it affects transaction acceptance; queue tuning parameters are out of scope.
- `A03` Effective-date historical balance reconstruction is summarized as a query capability; snapshot internals are out of scope.

## Constraints
- **team**: upstream community (blnkledger/blnk maintainers)
- **deadline**: na: continuous open-source development, no fixed delivery deadline
- **budget_monthly**: na: Apache-2.0 project; hosting costs borne by self-hosters
- **infra_allowed**: ['postgresql', 'redis', 'docker containers', 'linux hosts']
- **infra_forbidden**: ['mongodb', 'kafka', 'rabbitmq', 'elasticsearch']

## Technical plan
- **language**: Go
- **architecture**: single deployable binary exposing a REST API plus worker processes (blnk start / blnk workers)
- **persistence**: PostgreSQL via embedded migrations; Redis + asynq for queues
- **api**: REST/JSON API authenticated by scoped API keys
- **arithmetic**: big integers scaled by per-transaction precision (NF01)
- `D01` Balances keep committed, credit, debit, inflight and queued aggregates side by side
  - because: holds must reduce spendable funds without moving money, and available balance is derived by subtraction (LDGR-R04, LDGR-R05)
  - rejected: a single mutable balance field per account
  - accepted_loss: every balance read must aggregate several columns correctly
  - revisit_when: a ledger model without holds is needed
- `D02` Amounts are big integers scaled by per-transaction precision, with precise_amount accepted directly
  - because: avoids binary floating point drift in monetary math (NF01, TXN-R03)
  - rejected: float64 amounts with rounding at display time
  - accepted_loss: callers must understand precision scaling
  - revisit_when: a fixed global precision is mandated
- `D03` Go modular monolith with PostgreSQL persistence and Redis/asynq queues, shipped as Docker images
  - because: matches upstream deployment shape and keeps one binary for API and workers (NF04, constraints.infra_allowed)
  - rejected: splitting into independently deployed services
  - accepted_loss: worker and API scale together in one artifact
  - revisit_when: throughput demands separate API and worker scaling profiles
- `D04` Balance mutations serialize per balance row with optimistic version checks inside database transactions
  - because: concurrent transactions on the same balance must not lose updates (NF02, LDGR-R06)
  - rejected: read-modify-write without version checks
  - accepted_loss: high contention on a hot balance serializes writers
  - revisit_when: per-balance sharding is required

## Data model
- **Ledger**: id: uuid, ledger_id: string public id, name: string, created_at: timestamp, meta_data: json
  - ledger_id -> Account (one-to-many)
  - ledger_id -> Balance (one-to-many)
- **Account**: account_id: string public id, name: string, number: string, bank_name: string, currency: string, balance_id: ref, identity_id: ref, ledger_id: ref
  - ledger_id -> Ledger (many-to-one)
  - balance_id -> Balance (many-to-one)
  - identity_id -> Identity (many-to-one)
- **Balance**: balance_id: string public id, ledger_id: ref, identity_id: ref, currency: string, balance: int, credit_balance: int, debit_balance: int, inflight_balance: int, inflight_credit_balance: int, inflight_debit_balance: int, queued_debit_balance: int, queued_credit_balance: int, version: int, indicator: string, inflight_expires_at: timestamp
  - ledger_id -> Ledger (many-to-one)
  - identity_id -> Identity (many-to-one)
  - source -> Transaction (one-to-many)
  - source -> InflightTransaction (one-to-many)
  - balance_id -> BalanceHold (one-to-many)
  - balance_id -> BalanceMonitor (one-to-many)
- **Transaction**: transaction_id: string public id, parent_transaction: ref, source: ref, destination: ref, amount: int, precise_amount: int, precision: int, currency: string, reference: string, description: string, status: enum, hash: string, allow_overdraft: bool, overdraft_limit: decimal, inflight: bool, atomic: bool, effective_date: date, scheduled_for: timestamp, meta_data: json, created_at: timestamp
  - parent_transaction -> Transaction (many-to-one)
  - source -> Balance (many-to-one)
  - destination -> Balance (many-to-one)
  - transaction_id -> TransactionDistribution (one-to-many)
  - transaction_id -> BulkTransactionItem (one-to-many)
  - internal_transaction_id -> ReconciliationMatch (one-to-many)
- **TransactionDistribution**: identifier: string, distribution: value, transaction_id: ref, precise_distribution: int
  - transaction_id -> Transaction (many-to-one)
- **InflightTransaction**: transaction_id: ref, parent_transaction: ref, source: ref, destination: ref, amount: int, precise_amount: int, currency: string, reference: string, status: enum, inflight_expires_at: timestamp, inflight_commit_date: timestamp, meta_data: json
  - parent_transaction -> Transaction (many-to-one)
  - source -> Balance (many-to-one)
  - destination -> Balance (many-to-one)
- **BalanceHold**: balance_id: ref, inflight_balance: int, inflight_credit_balance: int, inflight_debit_balance: int
  - balance_id -> Balance (many-to-one)
- **BulkTransactionBatch**: batch_id: string public id, status: enum, transactions: list, inflight: bool, atomic: bool, run_async: bool, created_at: timestamp
  - batch_id -> BulkTransactionItem (one-to-many)
- **BulkTransactionItem**: transaction_id: ref, batch_id: ref, status: enum, error: string
  - batch_id -> BulkTransactionBatch (many-to-one)
  - transaction_id -> Transaction (many-to-one)
- **ExternalTransaction**: id: uuid, amount: decimal, reference: string, currency: string, description: string, date: date, source: string
  - external_transaction_id -> ReconciliationMatch (one-to-many)
- **MatchingRule**: rule_id: uuid, name: string, description: string, criteria: list
  - criteria -> MatchingCriteria (one-to-many)
- **MatchingCriteria**: field: string, operator: enum, value: string, pattern: string, allowable_drift: decimal
- **Reconciliation**: reconciliation_id: string public id, upload_id: string, status: enum, matched_transactions: list, unmatched_transactions: list, is_dry_run: bool, started_at: timestamp, completed_at: timestamp
- **ReconciliationMatch**: external_transaction_id: ref, internal_transaction_id: ref, status: enum
  - external_transaction_id -> ExternalTransaction (many-to-one)
  - internal_transaction_id -> Transaction (many-to-one)
- **Identity**: identity_id: string public id, identity_type: enum, organization_name: string, category: string, first_name: string, last_name: string, other_names: string, gender: string, email_address: string, phone_number: string, nationality: string, street: string, country: string, state: string, post_code: string, city: string, dob: date, meta_data: json, created_at: timestamp
  - identity_id -> TokenizedField (one-to-many)
  - identity_id -> Account (one-to-many)
  - identity_id -> Balance (one-to-many)
  - owner_id -> ApiKey (one-to-many)
- **TokenizedField**: identity_id: ref, field: string, token: string
  - identity_id -> Identity (many-to-one)
- **ApiKey**: api_key_id: uuid, key: string, name: string, owner_id: ref, scopes: list, expires_at: timestamp, last_used_at: timestamp, is_revoked: bool, revoked_at: timestamp
  - owner_id -> Identity (many-to-one)
- **WebhookEndpoint**: callback_url: string, event: string
- **BalanceMonitor**: monitor_id: uuid, balance_id: ref, description: string, callback_url: string, condition: string, trigger: enum, condition_state: bool
  - balance_id -> Balance (many-to-one)

## Contracts
- Contract `balances_api` [http] ledgers -> blnk api clients (LDGR-R04, LDGR-R05, LDGR-R08)
  - idempotency: na: request/response reads and creates
- Contract `transactions_api` [http] transactions -> blnk api clients (TXN-R01, TXN-R02, TXN-R04, TXN-R06, TXN-R08, TXN-R12)
  - idempotency: Applied transactions carry a deterministic hash for integrity and idempotent handling (TXN-R10)
- Contract `inflight_api` [http] inflight -> blnk api clients (HOLD-R01, HOLD-R02, HOLD-R03, HOLD-R09, HOLD-R11)
  - idempotency: Commit and void actions are idempotent per action id (HOLD-R08)
- Contract `bulk_batch_queue` [queue] bulk -> blnk worker (BULK-R02, BULK-R03, BULK-R04, BULK-R06, BULK-R07)
  - idempotency: Async batches are tracked by batch_id; per-item results are stable across retries (BULK-R04, BULK-R07)
  - on_failure: Atomic batches compensate already-applied items within a scaled rollback budget; non-atomic batches report per-item errors (BULK-R02, BULK-R03, BULK-R08)
- Contract `scheduled_hold_jobs` [job] inflight -> blnk worker (HOLD-R05, HOLD-R06, HOLD-R07, HOLD-R08)
  - idempotency: Expiry resolves placeholder legs to real inflight legs and voids idempotently so balance is never released twice (HOLD-R05, HOLD-R07)
  - on_failure: Failed expiry runs are retried by the scheduler; holds stay reserved until resolved
- Contract `webhook_delivery` [event] platform -> webhook consumers (PLAT-R03, PLAT-R04)
  - idempotency: Events are named per transaction status and delivered asynchronously; at-least-once semantics with status-named payloads (PLAT-R03)
  - on_failure: Delivery failures are retried by the queue worker rather than blocking the transaction (PLAT-R04)
- Contract `monitor_alerts` [http] platform -> webhook consumers (PLAT-R05, PLAT-R06, PLAT-R07, PLAT-R08)
  - idempotency: Edge-triggered monitors fire once per condition flip; level-triggered fire while the condition holds (PLAT-R06)
- Contract `reconciliation_api` [http] reconciliation -> blnk api clients (RECON-R02, RECON-R03, RECON-R04, RECON-R05, RECON-R08)
  - idempotency: Dry-run reconciliations compute matches without mutating transaction metadata; runs resume by last processed id (RECON-R05, RECON-R08)

---
Gate status: OK
