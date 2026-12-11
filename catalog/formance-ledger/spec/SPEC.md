# Spec (generated; do not edit)

**Distributed double-entry ledger service: clients post balanced multi-asset transactions into named ledgers and query exact balances, with Numscript-driven posting generation.**  (size M)

**Users:** api_client: External integration calling the REST/gRPC API with a JWT carrying granular scopes; anonymous: Unauthenticated caller whose effective permissions come from configured anonymous scopes

**Scope:** ledger provisioning: create, get, list, soft-delete, promote and per-ledger metadata; chart of accounts: account types, address patterns, segment constraints and enforcement modes; transaction posting: explicit postings or Numscript execution, references, force, bulk and revert; saved Numscript library: immutable semver versions, selectors and execution; balances and volumes: per (account, asset, color) input/output aggregation and ledger statistics

**Out of scope:** JWT issuance, OIDC providers, keysets and token lifecycle; only required scopes are modeled; Raft consensus, audit chain internals, snapshots, backup/restore and cluster membership; mirror-source sync pipeline internals; only the ledger mode contract is specified; indexes, prepared queries, analyze endpoints, events sinks, signing-key administration and ops endpoints; WebAssembly scripting, query language and client SDKs

## ledgers (LED) - Ledger provisioning and lifecycle - create, read, list, soft-delete, promote and per-ledger typed metadata.
- **Ledger**: name, mode, created_at, deleted_at, mirror_source, default_enforcement_mode, metadata_schema, metadata
- **MetadataValue**: string, int, uint, datetime, bool, None
- States Ledger: normal|mirror active -> deleted; mirror active -> normal active on promote; deleted is terminal
- `LED-R01` Ledger creation requires a nonempty name that satisfies the shared ledger-name invariant; invalid characters or excessive length are rejected with a 400 validation error.
- `LED-R02` Ledger creation commits the ledger row, initial metadata, metadata schema, account types, mode and mirror source in a single atomic proposal; invalid input leaves no observable ledger.
- `LED-R03` Ledger mode defaults to NORMAL; MIRROR requires a mirror source and produces a read-only ledger synced from an external source, while NORMAL must omit the mirror source.
- `LED-R04` Initial ledger metadata accepts typed scalar values (string, int, uint, datetime, bool, null); plain JSON null entries are omitted and explicit typed nulls are stored.
- `LED-R05` Metadata writes are bounded by replicated cluster-policy ceilings, defaulting to 128 entries per entity, 256 bytes per key, 16384 bytes per value, 65536 bytes per entity and 1048576 bytes per request.
- `LED-R06` When the committed metadata ceilings are absent or inconsistent, metadata validation rejects loudly instead of admitting unbounded metadata.
- `LED-R07` Ledger creation requires the ledger:WriteLedger scope; subsequent ledger metadata save and delete require ledger:WriteMetadata.
- `LED-R08` Deleting a ledger is a soft delete that records deleted_at; operations on a deleted ledger are rejected, including promote with LEDGER_DELETED.
- `LED-R09` Promoting a mirror ledger switches it to NORMAL mode and stops its mirror sync worker; promoting a non-mirror ledger is rejected with LEDGER_NOT_IN_MIRROR_MODE.
- `LED-R10` Saving ledger metadata merges typed key-value pairs onto the ledger; values may be read back with a typed-metadata media type that preserves explicit protobuf variants.
- `LED-R11` Deleting ledger metadata removes a single key; keys containing slashes are addressed percent-encoded and keys containing percent characters are rejected on write.
- `LED-R12` Listing ledgers returns a name-ordered page with cursor tokens; getting a ledger enriches it with its stored typed metadata.
- `LED-R13` Initial schema declarations are stored verbatim as metadata type hints and never coerce stored values; creation accepts values whose type differs from the declared type.
- `LED-R14` Ledger log listing exposes the committed per-ledger log entries in sequence order for audit and debugging.

**Stories:**
- `LED-UC01` [P1] Operator creates a normal ledger with initial metadata and account types (LED-R01, LED-R02, LED-R04, LED-R05, LED-R07, LED-R13)
  - Given valid name, metadata and account types, when creation commits, then ledger, metadata, schema and types exist atomically
  - Given metadata exceeding a cluster-policy ceiling, when creation is validated, then the whole creation is rejected and no ledger exists
- `LED-UC02` [P1] Client saves and deletes ledger metadata (LED-R07, LED-R10, LED-R11)
  - Given ledger:WriteLedger but not WriteMetadata, when saving metadata, then the request is forbidden
  - Given a stored key containing a slash, when deleting it, then the percent-encoded path segment addresses it
- `LED-UC03` [P2] Operator provisions a mirror ledger and later promotes it (LED-R03, LED-R08, LED-R09)
  - Given mode MIRROR without mirror source, when creation validates, then it is rejected
  - Given an active mirror ledger, when promote runs, then the ledger becomes NORMAL and direct writes are accepted
  - Given a deleted ledger, when promote runs, then it fails with LEDGER_DELETED
- `LED-UC04` [P2] Client lists and reads ledgers (LED-R12)
  - Given more ledgers than one page, when listing with a cursor, then results continue in name order
  - Given a ledger with stored metadata, when it is fetched, then the response includes the typed metadata

## account-types (ATP) - Per-ledger chart of accounts - named address patterns with segment constraints, persistence and enforcement modes.
- **AccountType**: name, pattern, segment_types, persistence
- **AccountAddress**: ledger, address
- `ATP-R01` An account type is defined by a unique name, an address pattern, optional per-segment type constraints and a persistence mode.
- `ATP-R02` Account type names are bounded to 256 bytes and patterns to 4096 bytes; adding a duplicate name is rejected.
- `ATP-R03` Pattern segments and declared segment types are validated at definition time, and patterns with equal specificity that overlap are rejected as conflicts.
- `ATP-R04` Resolved posting and metadata account addresses are validated against the ledger chart; addresses matching no type fall back to the ledger default enforcement mode.
- `ATP-R05` Default enforcement STRICT rejects orders using unmatched accounts with ACCOUNT_NOT_MATCHING_TYPE; AUDIT accepts them without reporting a warning.
- `ATP-R06` Account addresses are colon-separated segments of allowed characters with bounded length; empty names and empty segments are invalid.
- `ATP-R07` Accounts are created implicitly on first use in a posting or metadata write; there is no separate account creation command.
- `ATP-R08` Removing an account type deletes it by name under the same name validation as adding; account types can be seeded atomically at ledger creation.
- `ATP-R09` Ledger creation validates each initial account type's segment constraints and rejects equal-specificity overlapping patterns before the ledger ID is allocated.
- `ATP-R10` Account-type persistence modes distinguish retained volume history from ephemeral cells whose zero volumes may be purged; the mode is part of the type definition.
- `ATP-R11` Account metadata accepts typed key-value pairs addressed by account address and supports per-key deletion under the same cluster-policy ceilings as other entity metadata.

**Stories:**
- `ATP-UC01` [P1] Operator defines account types and sets STRICT enforcement (ATP-R01, ATP-R02, ATP-R03, ATP-R05)
  - Given two types whose patterns overlap at equal specificity, when the second is added, then it is rejected with a conflict
  - Given STRICT default and an unmatched account in a posting, when the order is admitted, then it fails with ACCOUNT_NOT_MATCHING_TYPE
- `ATP-UC02` [P2] Client seeds account types during ledger creation (ATP-R08, ATP-R09)
  - Given initial account types with conflicting patterns, when ledger creation validates, then creation is rejected before any ledger exists
- `ATP-UC03` [P2] Operator switches unmatched-account handling to AUDIT (ATP-R04, ATP-R05)
  - Given AUDIT default, when a posting uses an unmatched account, then the order commits and no warning is reported

## transactions (TXN) - Double-entry transaction posting - explicit postings or Numscript execution, balance-checked volumes, references, metadata, bulk and revert.
- **Transaction**: id, ledger, postings, metadata, timestamp, reference, reverted, reverted_by_transaction, reverts_transaction, post_commit_volumes
- **Posting**: source, destination, asset, amount, color
- **TransactionReference**: ledger, reference, transaction_id
- States Transaction: committed -> reverted (by a new compensating transaction)
- `TXN-R01` Creating a transaction requires at least one explicit posting or a Numscript (inline or saved reference) that produces postings; combining postings with a script is rejected and an empty result is rejected.
- `TXN-R02` Every posting must carry an amount (a present zero is valid); assets use base/precision form such as USD/2 and colors are uppercase-only with the empty string as the uncolored bucket.
- `TXN-R03` For every committed transaction, per asset and color, the sum of posting amounts equals the sum of source outputs and equals the sum of destination inputs; value is conserved exactly.
- `TXN-R04` Before each posting applies, the source account must hold sufficient balance in the same asset and color bucket, checked after each posting in order, unless the order sets force.
- `TXN-R05` The special account named world is exempt from the balance check and acts as the mint/burn counterpart for external funds.
- `TXN-R06` Force skips the insufficient-funds check but never skips uint256 overflow checks on either volume side; overflow rejects the whole order.
- `TXN-R07` Volumes are tracked per (account, asset, color) tuple as non-negative input and output big integers; the balance is input minus output.
- `TXN-R08` A transaction reference is optional, at most 4096 characters and unique per ledger; a conflicting reference is rejected and maps to its owning transaction id.
- `TXN-R09` Reverting a transaction creates a new transaction that swaps source and destination of every original posting while preserving amount, asset and color, then marks the original reverted with the compensating transaction id.
- `TXN-R10` A transaction can be reverted at most once; reverting an already-reverted or nonexistent transaction is rejected, and revert accepts force and effective-date options.
- `TXN-R11` Numscript execution accepts inline source or a saved script resolved to latest or an exact semver; a metadata-only result updates account metadata without creating a transaction.
- `TXN-R12` Bulk apply commits a batch of ordered operations atomically; per-element skippable reasons allow continuing past selected failures while a hard failure discards the batch effects.
- `TXN-R13` Requests carrying an Idempotency-Key replay the frozen original outcome and sequence instead of re-executing, including across response-mode changes.
- `TXN-R14` Transaction creation requires the ledger:write scope and Numscript execution requires ledger:ExecuteNumscript; when signing enforcement is on, requests must carry a valid Ed25519 signature.
- `TXN-R15` Transaction metadata accepts typed key-value pairs on an existing transaction and supports per-key deletion under the same cluster-policy size ceilings as other entity metadata.

**Stories:**
- `TXN-UC01` [P1] Client posts a balanced transfer between two accounts (TXN-R01, TXN-R02, TXN-R03, TXN-R04, TXN-R07)
  - Given bank with balance 100 USD/2 and world, when posting bank->world 40 USD/2 commits, then bank output and world input increase by 40 and conservation holds
  - Given bank balance 10 USD/2, when posting bank->wallet 40 USD/2, then the order fails with insufficient funds and no volumes change
  - Given postings combined with an inline script, when the order is admitted, then it is rejected as a conflict
- `TXN-UC02` [P1] Client executes a Numscript that produces postings (TXN-R01, TXN-R11)
  - Given a saved script name with version latest, when execute runs, then postings are produced and a transaction is created
  - Given a script that only updates account metadata, when execute runs, then no transaction is created and the response is 204
- `TXN-UC03` [P1] Client reverts a mistaken transaction (TXN-R09, TXN-R10)
  - Given committed transaction T, when revert runs, then a new transaction with swapped postings is created and T is marked reverted
  - Given T already reverted, when revert runs again, then it is rejected
- `TXN-UC04` [P2] Client posts with a unique reference and force (TXN-R04, TXN-R06, TXN-R08)
  - Given reference already used, when a new transaction claims it, then creation conflicts
  - Given insufficient funds and force true, when posting commits, then the source bucket balance becomes negative
  - Given force and an amount causing uint256 overflow, when posting applies, then the order is rejected
- `TXN-UC05` [P2] Client submits an atomic bulk batch and annotates a transaction (TXN-R12, TXN-R13, TXN-R15)
  - Given a batch where one element fails non-skippably, when apply runs, then no element's business effect commits
  - Given the same Idempotency-Key retried, when the batch replays, then the original outcomes and sequences return
  - Given an existing transaction, when metadata is saved and a key deleted, then the transaction reflects the merged typed values

## scripts (SCR) - Saved Numscript library - immutable semver-versioned scripts per ledger with selectors, listing and usage.
- **Numscript**: ledger, name, versions, latest_version, source
- **NumscriptVersion**: name, semver, source, content_hash
- `SCR-R01` Saving a Numscript appends an immutable version under a name; the version must be an explicit full semver and an existing version cannot be overwritten.
- `SCR-R02` The per-name latest version is always the greatest stored semver, regardless of insertion order.
- `SCR-R03` Reading a Numscript accepts a version selector - full semver for exact, partial semver for greatest in range, and omitted, empty or latest for the greatest stored version; malformed selectors return not-found.
- `SCR-R04` Listing Numscripts returns each name at its greatest stored version with cursor pagination and optional descending name order.
- `SCR-R05` Listing versions returns all stored semver versions of a name; usage reporting exposes where the script is referenced.
- `SCR-R06` Numscript source analysis reports the sorted external inputs a script requires and returns typed diagnostics for invalid source or version without touching ledger state.
- `SCR-R07` Executing a saved script resolves latest or an exact semver at admission; a nameless reference is not executable content.
- `SCR-R08` Numscript names and versions travel as single URL path segments decoded exactly once; names containing slashes are percent-encoded by clients.

**Stories:**
- `SCR-UC01` [P1] Client saves a versioned Numscript and executes it by reference (SCR-R01, SCR-R02, SCR-R07)
  - Given saved versions 1.0.0 and 2.0.0, when latest is requested, then 2.0.0 is returned
  - Given an existing version is saved again, when the save commits, then it fails with NUMSCRIPT_VERSION_ALREADY_EXISTS
- `SCR-UC02` [P2] Client inspects the script library (SCR-R03, SCR-R04, SCR-R05)
  - Given versions 1.0.0, 1.2.0 and 2.0.0, when selector 1 is requested, then 1.2.0 is returned
  - Given a malformed selector, when the script is read, then it returns not-found
- `SCR-UC03` [P2] Client analyzes Numscript source before saving (SCR-R06)
  - Given valid source with external inputs, when analyze runs, then the sorted inputs are returned
  - Given invalid source, when analyze runs, then typed diagnostics are returned in a 200 response

## balances (BAL) - Read-side balances - per (account, asset, color) volume aggregation, account listing and ledger statistics.
- **Volume**: ledger, account, asset, color, input, output
- **AggregatedVolume**: asset, color, input, output, balance
- **LedgerStats**: transaction_count, log_count, posting_count, revert_count, numscript_execution_count, reference_count, volume_count
- `BAL-R01` Each volume bucket stores non-negative input and output big integers per (account, asset, color); the reported balance is the signed difference input minus output.
- `BAL-R02` Aggregating volumes sums input, output and balance per asset across accounts matching the generic filter, keeping color segregation unless collapseColors is requested.
- `BAL-R03` Group-by-prefix aggregation assigns each account to the first matching prefix only, in request order; accounts matching no prefix are excluded and repeated prefixes yield empty groups.
- `BAL-R04` With useMaxPrecision, assets sharing the same base merge at the highest observed precision instead of remaining separate precision variants.
- `BAL-R05` Listing accounts returns addresses in alphabetical order with cursor pagination, an optional generic filter such as an address-prefix match, and a reverse option.
- `BAL-R06` Ledger statistics report transactionCount and logCount from authoritative state while usage-derived counters may lag committed state and read zero at historical checkpoints.
- `BAL-R07` Volume and account reads require the ledger:ReadAccount scope; statistics require ledger:read.
- `BAL-R08` Reading a single account returns its address and stored typed metadata; accounts with no postings may still exist through metadata writes.
- `BAL-R09` Transactions and committed log entries carry numeric identifiers exposed in responses and links; compact write acknowledgements return only the global committed sequence.

**Stories:**
- `BAL-UC01` [P1] Client aggregates volumes across accounts of a ledger (BAL-R01, BAL-R02, BAL-R04, BAL-R07)
  - Given postings across two accounts in USD/2, when volumes aggregate, then per-asset totals equal the sum of bucket inputs and outputs
  - Given USD/2 and USD/3 buckets and useMaxPrecision, when aggregation runs, then amounts merge at precision 3
- `BAL-UC02` [P1] Client groups balances by account prefix (BAL-R02, BAL-R03)
  - Given accounts users:a and users:b and prefix users:, when groupByPrefixes runs, then one group holds both accounts' volumes
  - Given an account matching two listed prefixes, when grouping runs, then it counts only in the first match
- `BAL-UC03` [P2] Client lists accounts with filter and pagination (BAL-R05, BAL-R08)
  - Given more accounts than one page, when listing with a cursor, then addresses continue alphabetically
  - Given filter on address prefix users:, when listing runs, then only matching accounts return
- `BAL-UC04` [P2] Client reads ledger statistics (BAL-R06)
  - Given committed transactions, when stats reads live, then transactionCount and logCount are exact while usage counters may lag
  - Given a checkpoint-scoped read, when stats runs, then usage-derived counters return zero as not available at that checkpoint

## Non-functional
- `NF01` Posting amounts and volume input/output are arbitrary-precision non-negative integers; balances are signed big integers, never binary floats.
- `NF02` Every accepted order applies as one atomic committed entry; a failed order leaves no partial business effect.
- `NF03` All ledger state is namespaced by ledger name; the ledger is the tenant boundary for accounts, transactions, scripts and volumes.
- `NF04` Applying committed entries is deterministic, so every replica reconstructs identical state.
- `NF05` Monetary HTTP values may be transported as exact decimal strings to preserve full integer precision.
- `NF06` Business errors return a machine-readable errorCode mapped to an HTTP status; validation failures are 400, conflicts 409 and authorization failures 401 or 403.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f919af17db18699246062d05b3b734de3cc474cf on the default branch during the v3 release-candidate phase; coverage is partial.
- `A02` The special account named world is treated as an unlimited mint/burn account by design, exempt from balance checks.
- `A03` Authentication is summarized through required scopes; token issuance and key management are outside scope.
- `A04` Mirror ledgers accept ingestion from an external source; the sync transport itself is outside scope.

## Constraints
- **team**: Formance engineering team (open-source ledger project); distributed systems and fintech domain experts
- **deadline**: na: v3 is in release-candidate phase with continuous iteration, no fixed deadline
- **budget_monthly**: na: open-source project funded by Formance SAS, no tracked budget
- **infra_allowed**: ['Go 1.27 toolchain', 'Raft consensus via go.etcd.io/raft/v3', 'Pebble embedded storage engine', 'chi HTTP router and gRPC with grpc-gateway', 'Numscript VM from github.com/formancehq/numscript', 'OpenTelemetry OTLP export; optional Kafka/NATS/ClickHouse event sinks behind build tags', 'Kubernetes operator deployment or single-node local binary']
- **infra_forbidden**: ['external SQL database as primary store', 'binary floating point for monetary amounts']

## Technical plan
- **language**: Go 1.27
- **consensus**: Raft via go.etcd.io/raft/v3; every replica applies committed entries through a deterministic FSM (NF04)
- **storage**: Pebble embedded KV store; audit chain is the only source of truth, all other datasets are verified projections
- **api**: chi HTTP router plus gRPC with grpc-gateway; JWT bearer auth with granular scopes
- **scripting**: Numscript compiler+VM from github.com/formancehq/numscript for posting generation
- **observability**: OpenTelemetry traces/metrics/logs over OTLP
- **deploy**: Single-node binary for local/dev; Kubernetes operator (StatefulSet) for clustered production
- `D01` Raft-replicated deterministic finite-state machine with Pebble storage
  - because: Ledger correctness requires every replica to reconstruct identical state from committed entries (see NF02, NF04)
  - rejected: External SQL database with application-level replication - loses deterministic replay and adds a second consistency domain
  - accepted_loss: Operational complexity of running a Raft cluster; membership and snapshots are out of spec scope
  - revisit_when: Cluster sizes or throughput exceed what the embedded Raft group sustains
- `D02` Ledger name namespaces all state; the ledger is the tenant boundary
  - because: Multi-tenant isolation must be enforced inside one cluster without per-tenant infrastructure (see NF03)
  - rejected: One cluster per tenant - operational cost grows linearly with customers
  - accepted_loss: Noisy-neighbor risk inside a shared cluster; per-ledger limits live in replicated cluster policy
  - revisit_when: A single tenant's volume threatens cluster-wide latency
- `D03` Numscript lives in an external pinned module (formancehq/numscript) rather than in core
  - because: The script compiler/VM evolves independently (semver releases) while the ledger core stays stable
  - rejected: Inlining the scripting engine - couples release cadence and bloats the core binary
  - accepted_loss: Version skew between ledger and numscript module must be managed explicitly
  - revisit_when: Numscript language changes require coordinated breaking releases
- `D04` All monetary values are arbitrary-precision integers transported as decimal strings over HTTP
  - because: Financial correctness forbids binary floats and silent rounding (see NF01, NF05)
  - rejected: float64 or int64 amounts - overflow and precision loss on large or fractional assets
  - accepted_loss: API consumers must handle big-integer/decimal-string encodings
  - revisit_when: A client ecosystem standardizes on a different exact-decimal encoding
- `D05` Clustered deployments run under a Kubernetes operator with StatefulSets
  - because: Raft clusters need stable identities and persistent volumes; the operator is listed in constraints.infra_allowed and matches the upstream deployment docs
  - rejected: Imperative VM provisioning - cannot guarantee the ordered, persistent membership Raft requires
  - accepted_loss: Kubernetes is mandatory for multi-node production; single-node binary remains for dev
  - revisit_when: A non-Kubernetes orchestrator gains first-class operator support

## Data model
- **Ledger**: name: string, mode: enum(MIRROR|NORMAL), created_at: timestamp, deleted_at: timestamp, mirror_source: string, default_enforcement_mode: enum(STRICT|AUDIT), metadata_schema: json, metadata: json
  - ledger -> Transaction (one-to-many)
  - ledger -> Numscript (one-to-many)
  - ledger -> Volume (one-to-many)
  - ledger -> AccountType (one-to-many)
  - ledger -> TransactionReference (one-to-many)
  - ledger -> MetadataValue (one-to-many)
  - ledger -> AccountAddress (one-to-many)
  - ledger -> LedgerStats (one-to-one)
- **MetadataValue**: type: enum(string|int|uint|datetime|bool|null), value: variant
  - ledger -> Ledger (many-to-one)
- **AccountType**: name: string, pattern: regex, segment_types: list, persistence: enum
  - ledger -> Ledger (many-to-one)
- **AccountAddress**: ledger: string, address: string
  - ledger -> Ledger (many-to-one)
- **Transaction**: id: uint256, ledger: string, postings: list, metadata: json, timestamp: timestamp, reference: string, reverted: bool, reverted_by_transaction: uint256, reverts_transaction: uint256, post_commit_volumes: map
  - ledger -> Ledger (many-to-one)
  - transaction_id -> Posting (one-to-many)
  - transaction_id -> TransactionReference (one-to-many)
- **Posting**: source: account, destination: account, asset: string, amount: uint256, color: string
  - transaction_id -> Transaction (many-to-one)
- **TransactionReference**: ledger: string, reference: string, transaction_id: uint256
  - ledger -> Ledger (many-to-one)
  - transaction_id -> Transaction (many-to-one)
- **Numscript**: ledger: string, name: string, versions: list, latest_version: semver, source: string
  - ledger -> Ledger (many-to-one)
  - name -> NumscriptVersion (one-to-many)
- **NumscriptVersion**: name: string, semver: string, source: string, content_hash: string
  - name -> Numscript (many-to-one)
- **Volume**: ledger: string, account: string, asset: string, color: string, input: uint256, output: uint256
  - ledger -> Ledger (many-to-one)
- **AggregatedVolume**: asset: string, color: string, input: uint256, output: uint256, balance: int256
- **LedgerStats**: transaction_count: int, log_count: int, posting_count: int, revert_count: int, numscript_execution_count: int, reference_count: int, volume_count: int
  - ledger -> Ledger (many-to-one)

## Contracts
- Contract `ledger_http_grpc_api` [http] transactions -> Ledger API clients (TXN-R08, TXN-R14, LED-R10)
  - idempotency: Transaction references dedupe replays per ledger; skipResponse=true returns only the committed sequence
  - on_failure: Business errors map to machine-readable errorCodes with HTTP status; conflicts return 409
- Contract `numscript_execution` [http] scripts -> transactions (SCR-R01, SCR-R05, TXN-R01)
  - idempotency: Saved script versions are immutable; a metadata-only execution returns 204 without a transaction
  - on_failure: Compile or runtime errors reject the order with no partial effect (see NF02)
- Contract `committed_entry_replication` [event] transactions -> balances (TXN-R02, BAL-R01, BAL-R04)
  - idempotency: Each committed entry applies exactly once per replica via the Raft log index
  - on_failure: A failed apply leaves the entry unapplied; replicas converge on replay of the same log
- Contract `mirror_ledger_ingestion` [queue] ledgers -> transactions (LED-R05, LED-R06, LED-R07)
  - idempotency: Mirror source head is tracked so replayed source events apply once
  - on_failure: Mirror status records sync position; promote converts MIRROR to NORMAL only after sync

---
Gate status: OK
