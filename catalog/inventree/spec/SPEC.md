# Spec (generated; do not edit)

**Inventory and manufacturing system that tracks stock items precisely, consumes components in build orders, and receives or ships stock through purchasing and sales workflows.**  (size M)

**Users:** worker: Inventory or production operator performing stock, build and shipment actions; manager: User responsible for orders, approvals and inventory oversight; integration: External API client manipulating stock and order resources within permissions; system: Background workers completing expensive build and shipment operations

**Scope:** stock item status, quantity mutation, serialization, merge, movement and stock history invariants; build order lifecycle, output creation and completion, allocation and cancellation constraints; purchase order receiving and sales order allocation, shipment and cancellation workflows

**Out of scope:** part catalog and BOM administration details beyond their effect on stock and builds; supplier, customer, pricing, report, plugin and barcode subsystem behavior; authentication, user permission administration and notification content; return orders, importer behavior and user-interface presentation

## stock (STK) - Stock item lifecycle, quantity safeguards, serial behavior, merging, availability and audit history.
- **StockItem**: id, part_id, quantity, serial, batch, status, location_id, parent_id, build_id, purchase_order_id, customer_id, serialized, stocktake_date
- **StockLocation**: id, name, parent_id
- **StockItemTracking**: id, item_id, tracking_type, date, user_id, notes, deltas
- States StockItem: available -> unavailable | destroyed; unavailable -> available
- `STK-R01` Stock status codes are OK, attention needed, damaged, destroyed, rejected, lost, quarantined and returned.
- `STK-R02` Only OK, attention-needed, damaged and returned stock items count as available stock.
- `STK-R03` A stocktake count cannot be negative and locks the stock item row before quantity update.
- `STK-R04` Stocktake records stocktake date and user whenever quantity or another tracked field changes, and records a tracking event even if no effective change occurred.
- `STK-R05` Manual stock addition is rejected for serialized stock, invalid decimals and quantities less than or equal to zero.
- `STK-R06` Manual stock removal is rejected for serialized stock, invalid decimals and quantities less than or equal to zero.
- `STK-R07` Stock removal locks the row and caps removal at current quantity, so it can never drive quantity negative or record a larger removal than actually occurred.
- `STK-R08` Add, remove and stocktake tracking entries record the operation amount and resulting quantity.
- `STK-R09` Changing location, status or supported order references during stock operations is captured in the same tracking-entry delta.
- `STK-R10` A serialized stock item represents quantity one and cannot be adjusted through quantity add, remove or ordinary bulk count semantics.
- `STK-R11` Stock merge validates both directions, rejects missing rows and locks all involved rows in primary-key order before changing quantities.
- `STK-R12` Merging stock increases the surviving item quantity, deletes or subsumes merged items, moves build and sales allocations to the survivor and preserves weighted purchase-price information when available.
- `STK-R13` Stock merge is forbidden when either side fails compatibility checks involving serialization, production state, installation, order assignment or customer assignment.
- `STK-R14` Destroyed stock is marked with the destroyed status and its quantity is depleted rather than remaining available inventory.
- `STK-R15` Stock history codes distinguish manual count, add, remove, serialization, movement, installation, split, merge, disassembly, build consumption, purchase receipt, sales shipment and customer transfer.

**Stories:**
- `STK-UC01` [P1] Worker performs a stocktake (STK-R03, STK-R04, STK-R08)
  - Given counted quantity differs, when stocktake succeeds, then quantity, stocktake user/date and history entry are updated
  - Given negative count, when stocktake is attempted, then it is rejected
- `STK-UC02` [P1] Two workers remove stock concurrently (STK-R07)
  - Given quantity five and concurrent removals of four each, when operations complete, then total removed never exceeds five
- `STK-UC03` [P1] Worker merges duplicate stock rows (STK-R11, STK-R12, STK-R13)
  - Given compatible rows with allocations, when merge succeeds, then survivor quantity is summed and allocations point to survivor
  - Given one row is serialized incompatibly, when merge is attempted, then it is rejected
- `STK-UC04` [P2] Worker isolates damaged stock (STK-R01, STK-R02)
  - Given damaged stock, when availability is calculated, then it is still grouped as available
  - Given quarantined stock, when availability is calculated, then it is unavailable
- `STK-UC05` [P2] Serialized item is counted (STK-R10)
  - Given a serialized item, when stocktake runs, then quantity remains one and ordinary quantity adjustment is not applied

## builds (BLD) - Build order lifecycle, output creation and completion, component allocation, child-build constraints and asynchronous cleanup.
- **Build**: id, reference, part_id, quantity, completed, status, parent_id, sales_order_id, batch, destination_id
- **BuildLine**: id, build_id, bom_item_id, quantity
- **BuildItem**: id, build_line_id, stock_item_id, quantity, install_into_id
- **StockItem**: id, build_id, is_building, quantity, serial, batch, location_id, status
- States Build: pending -> production | on hold | cancelled; production -> on hold | cancelled | complete; on hold -> production | cancelled
- `BLD-R01` Build status codes are pending, production, on hold, cancelled and complete.
- `BLD-R02` Pending, production and on-hold builds are active; complete and cancelled builds are not active.
- `BLD-R03` A build may move from pending or on hold to production, and issuing it schedules an asynchronous stock-availability check.
- `BLD-R04` A build may move from pending or production to on hold.
- `BLD-R05` A build may be cancelled from pending, production or on hold, with expensive deallocation and incomplete-output cleanup delegated to a background task.
- `BLD-R06` Build reference is required and unique; the next suggested reference increments the latest reference while skipping references already used.
- `BLD-R07` A build cannot complete while any output remains incomplete.
- `BLD-R08` When the require-closed-children setting is enabled, a build cannot complete while it has open child builds.
- `BLD-R09` Build completion work is offloaded and consumes allocations, removes build-item allocation records and may trim excess allocated stock according to the completion option.
- `BLD-R10` A build output created for a part with trackable components requires serial numbers.
- `BLD-R11` Output creation defaults location to the build destination or the built part default location and can auto-allocate matching serialized components.
- `BLD-R12` Completing an output validates required tests and may split the output when only a partial quantity is completed.
- `BLD-R13` Completing an output consumes its allocated component stock, deletes allocation rows, clears is_building, assigns destination and status, records a build-output-completed stock event and triggers an output-completed event.
- `BLD-R14` Completed build quantity is incremented with a database-level F expression so concurrently completed outputs cannot overwrite one another.
- `BLD-R15` Automatic allocation can target untracked lines, tracked lines or all lines, respects substitute and optional-item options, and excludes expired stock unless expired stock is allowed for building.

**Stories:**
- `BLD-UC01` [P1] Manager issues a pending build (BLD-R02, BLD-R03)
  - Given pending status, when issue is requested, then status becomes production and stock check is scheduled
  - Given complete status, when issue is requested, then transition is not legal
- `BLD-UC02` [P1] Worker creates serialized build outputs (BLD-R10, BLD-R11)
  - Given the built part has trackable BOM components and no serials, when output creation runs, then validation fails
  - Given valid serials, when output creation succeeds, then output stock items are created in destination or default location
- `BLD-UC03` [P1] Worker completes an output (BLD-R12, BLD-R13, BLD-R14)
  - Given required tests pass and allocations exist, when output completion succeeds, then components are consumed and output is no longer building
  - Given two outputs complete concurrently, when both finish, then completed quantity includes both quantities
- `BLD-UC04` [P1] Manager completes the entire build (BLD-R07, BLD-R08, BLD-R09)
  - Given one incomplete output, when completion is requested, then validation fails
  - Given open child builds and the strict setting enabled, when completion is requested, then validation fails
- `BLD-UC05` [P2] Manager cancels a production build (BLD-R05)
  - Given production status, when cancellation is requested, then cancellation cleanup is delegated and allocations can be removed according to options

## orders (ORD) - Purchase order placement and receipt, sales order issue, allocation, shipment completion and cancellation side effects.
- **PurchaseOrder**: id, reference, supplier_id, status, issue_date, complete_date
- **PurchaseOrderLineItem**: id, order_id, part_id, quantity, received
- **SalesOrder**: id, reference, customer_id, status, shipment_date
- **SalesOrderLineItem**: id, order_id, part_id, quantity, shipped
- **SalesOrderShipment**: id, order_id, shipment_date, tracking_number, invoice_number
- **SalesOrderAllocation**: id, line_id, shipment_id, item_id, quantity
- States PurchaseOrder: pending -> placed | on hold | cancelled; placed -> on hold | complete | cancelled; on hold -> placed | cancelled
- States SalesOrder: pending -> in progress | on hold | cancelled; in progress -> shipped | complete | on hold | cancelled; shipped -> complete | cancelled
- `ORD-R01` Purchase order statuses are pending, placed, on hold, complete, cancelled, lost and returned.
- `ORD-R02` Pending, on-hold and placed purchase orders are open; cancelled, lost and returned purchase orders are failed terminal groups.
- `ORD-R03` A purchase order can be placed only from pending or on hold, and placing records the issue date and notifies responsible users.
- `ORD-R04` A purchase order can complete only from placed; completion records completion date and schedules pricing refreshes for unique received parts.
- `ORD-R05` A purchase order can be cancelled only while pending, on hold or placed.
- `ORD-R06` Purchase lines are pending while received quantity is less than ordered quantity and complete once received is greater than or equal to quantity.
- `ORD-R07` Stock can be received only against a purchase order in placed status.
- `ORD-R08` Bulk receipt locks all purchase-order line rows before reading or incrementing received quantities, preventing concurrent receipts from losing updates.
- `ORD-R09` Every received line must belong to the target purchase order and have a linked supplier part and base part.
- `ORD-R10` Receipt creates stock items in the selected location, increments line received quantities and records received-against-purchase-order tracking entries with serials, batch, status and notes where supplied.
- `ORD-R11` Sales order statuses are pending, in progress, shipped, on hold, complete, cancelled, lost and returned.
- `ORD-R12` A sales order can be issued from pending or on hold to in progress.
- `ORD-R13` A sales order can be cancelled from pending, on hold, in progress or shipped, and cancellation deletes all pending stock allocations.
- `ORD-R14` Sales order lines are complete when shipped quantity is at least ordered quantity; virtual parts are excluded from pending stock-allocation calculations.
- `ORD-R15` Completing a shipment validates it, stores optional tracking, invoice and link fields, then offloads per-line stock removal, shipped-quantity updates and shipment-date completion to a background task.

**Stories:**
- `ORD-UC01` [P1] Manager places a purchase order (ORD-R02, ORD-R03)
  - Given pending status, when place is requested, then status becomes placed and issue date is recorded
  - Given complete status, when place is requested, then transition is illegal
- `ORD-UC02` [P1] Worker receives supplier stock (ORD-R06, ORD-R07, ORD-R08, ORD-R09, ORD-R10)
  - Given a placed order and valid lines, when receipt succeeds, then stock items are created and received quantities increase
  - Given pending order status, when receipt is attempted, then validation fails
  - Given two concurrent receipts, when both commit, then received quantity reflects both without a lost update
- `ORD-UC03` [P1] Manager cancels a sales order (ORD-R11, ORD-R13)
  - Given allocated stock on an in-progress order, when cancellation succeeds, then allocations are deleted
- `ORD-UC04` [P1] Worker ships allocated stock (ORD-R14, ORD-R15)
  - Given valid allocated shipment, when completion starts, then shipment metadata is saved and completion work is offloaded
  - Given a line fully shipped, when line completion is evaluated, then shipped quantity is at least ordered quantity
- `ORD-UC05` [P2] Purchase order is completed (ORD-R04, ORD-R06)
  - Given all lines fully received and order placed, when completion succeeds, then completion date is set and pricing updates are scheduled

## Non-functional
- `NF01` Stock quantities use decimal arithmetic and quantity-changing operations lock database rows before checking or updating values.
- `NF02` Build completion counters and concurrent shipment or receipt paths use atomic database updates or row locks to prevent lost updates.
- `NF03` Significant stock mutations create stock-history entries with user, quantity deltas, location or order references and notes even when no net quantity change occurs.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 251a611f0ae4292002337b8e72b3c5c103664955 on the default branch; coverage is partial.
- `A02` Boolean global settings can alter details such as expired stock use, completed-order editing and whether shipment completion also completes the order.
- `A03` The extraction covers core backend behavior, including work delegated to background tasks, but not exact task scheduling guarantees.

## Constraints
- **team**: na: open-source project; no fixed delivery team
- **deadline**: na: continuous upstream development, no release deadline
- **budget_monthly**: na: open-source, no budget data
- **infra_allowed**: ['docker', 'docker-compose', 'postgres', 'sqlite', 'redis', 'gunicorn', 'caddy', 'django-q']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **backend**: Python 3 + Django 5 + Django REST Framework
- **database**: PostgreSQL (production) or SQLite (default) via Django ORM
- **background_jobs**: django-q worker with Redis or database broker
- **frontend**: Vue 3 single-page application
- **deployment**: Docker Compose: gunicorn web, django-q worker, PostgreSQL, optional Redis, Caddy reverse proxy
- `D01` Serialize stock quantity mutations with database row locks and atomic F() updates
  - because: Concurrent stocktake, removal, receipt and shipment paths must never lose updates or drive quantities negative (NF01, NF02, STK-R07, ORD-R08)
  - rejected: Application-level locking or a message queue between stock operations
  - accepted_loss: Higher database contention under heavy concurrent stock traffic
  - revisit_when: Lock-wait metrics show stock endpoints as a throughput bottleneck
- `D02` Offload expensive build-output completion, build cancellation and shipment completion to django-q background tasks
  - because: Component consumption, allocation cleanup and per-line shipment removal are long-running and must not block the request path (BLD-R09, BLD-R13, ORD-R15, NF02)
  - rejected: Synchronous completion inside the HTTP request
  - accepted_loss: Completion is eventually consistent; clients must poll or handle task status
  - revisit_when: Task latency or failure rates exceed acceptable levels for operators
- `D03` Keep stock, build and order state machines server-side in Django models with explicit status transition methods
  - because: Legal transitions, terminal states and side effects are concentrated rules that must be enforced in one place (BLD-R01..R05, ORD-R01..R05, ORD-R11..R13)
  - rejected: Client-side state management or event-sourced aggregates
  - accepted_loss: State rules live in Python code rather than declarative schema
  - revisit_when: New order types require duplicating transition logic across domains

## Data model
- **StockItem**: id: uuid, part_id: fk part, quantity: decimal, serial: string, batch: string, status: enum, location_id: fk StockLocation, parent_id: fk StockItem, build_id: fk Build, purchase_order_id: fk PurchaseOrder, customer_id: fk, serialized: bool, stocktake_date: datetime
  - location_id -> StockLocation (many-to-one)
  - parent_id -> StockItem (many-to-one)
  - build_id -> Build (many-to-one)
  - purchase_order_id -> PurchaseOrder (many-to-one)
- **StockLocation**: id: uuid, name: string, parent_id: fk StockLocation
  - parent_id -> StockLocation (many-to-one)
  - location_id -> StockItem (one-to-many)
- **StockItemTracking**: id: uuid, item_id: fk StockItem, tracking_type: enum, date: datetime, user_id: fk, notes: text, deltas: json
  - item_id -> StockItem (many-to-one)
- **Build**: id: uuid, reference: string unique, part_id: fk part, quantity: decimal, completed: decimal, status: enum, parent_id: fk Build, sales_order_id: fk SalesOrder, batch: string, destination_id: fk StockLocation
  - parent_id -> Build (many-to-one)
  - sales_order_id -> SalesOrder (many-to-one)
  - destination_id -> StockLocation (many-to-one)
  - build_id -> BuildLine (one-to-many)
- **BuildLine**: id: uuid, build_id: fk Build, bom_item_id: fk, quantity: decimal
  - build_id -> Build (many-to-one)
  - build_line_id -> BuildItem (one-to-many)
- **BuildItem**: id: uuid, build_line_id: fk BuildLine, stock_item_id: fk StockItem, quantity: decimal, install_into_id: fk StockItem
  - build_line_id -> BuildLine (many-to-one)
  - stock_item_id -> StockItem (many-to-one)
  - install_into_id -> StockItem (many-to-one)
- **PurchaseOrder**: id: uuid, reference: string, supplier_id: fk, status: enum, issue_date: date, complete_date: date
  - order_id -> PurchaseOrderLineItem (one-to-many)
  - purchase_order_id -> StockItem (one-to-many)
- **PurchaseOrderLineItem**: id: uuid, order_id: fk PurchaseOrder, part_id: fk, quantity: decimal, received: decimal
  - order_id -> PurchaseOrder (many-to-one)
- **SalesOrder**: id: uuid, reference: string, customer_id: fk, status: enum, shipment_date: date
  - order_id -> SalesOrderLineItem (one-to-many)
  - order_id -> SalesOrderShipment (one-to-many)
  - line_id -> SalesOrderAllocation (one-to-many)
  - sales_order_id -> Build (one-to-many)
- **SalesOrderLineItem**: id: uuid, order_id: fk SalesOrder, part_id: fk, quantity: decimal, shipped: decimal
  - order_id -> SalesOrder (many-to-one)
  - line_id -> SalesOrderAllocation (one-to-many)
- **SalesOrderShipment**: id: uuid, order_id: fk SalesOrder, shipment_date: date, tracking_number: string, invoice_number: string
  - order_id -> SalesOrder (many-to-one)
  - shipment_id -> SalesOrderAllocation (one-to-many)
- **SalesOrderAllocation**: id: uuid, line_id: fk SalesOrderLineItem, shipment_id: fk SalesOrderShipment, item_id: fk StockItem, quantity: decimal
  - line_id -> SalesOrderLineItem (many-to-one)
  - shipment_id -> SalesOrderShipment (many-to-one)
  - item_id -> StockItem (many-to-one)

## Contracts
- Contract `stock_rest_api` [http] ['stock'] -> REST API clients (S, t, o, c, k,  , c, o, u, n, t, ,,  , a, d, d, ,,  , r, e, m, o, v, e, ,,  , m, o, v, e,  , a, n, d,  , m, e, r, g, e,  , e, n, d, p, o, i, n, t, s,  , e, n, f, o, r, c, e,  , r, o, w,  , l, o, c, k, s,  , a, n, d,  , t, r, a, c, k, i, n, g,  , r, u, l, e, s,  , -, >,  , S, T, K, -, R, 0, 3, ,,  , S, T, K, -, R, 0, 7, ,,  , S, T, K, -, R, 1, 1)
  - idempotency: na: each request is validated and applied once; quantity guards reject invalid deltas (STK-R03, STK-R05, STK-R06)
- Contract `purchase_receipt_api` [http] ['orders'] -> stock -> REST API clients (R, e, c, e, i, p, t,  , a, g, a, i, n, s, t,  , p, l, a, c, e, d,  , p, u, r, c, h, a, s, e,  , o, r, d, e, r, s,  , c, r, e, a, t, e, s,  , s, t, o, c, k,  , i, t, e, m, s,  , a, n, d,  , t, r, a, c, k, i, n, g,  , e, n, t, r, i, e, s,  , -, >,  , O, R, D, -, R, 0, 7, ,,  , O, R, D, -, R, 0, 8, ,,  , O, R, D, -, R, 1, 0)
  - idempotency: na: receipt increments received quantities under row locks; repeated receipts are separate validated operations (ORD-R08, ORD-R10)
- Contract `build_completion_job` [job] ['builds'] -> stock (O, u, t, p, u, t,  , c, o, m, p, l, e, t, i, o, n,  , c, o, n, s, u, m, e, s,  , a, l, l, o, c, a, t, e, d,  , c, o, m, p, o, n, e, n, t, s,  , a, n, d,  , r, e, c, o, r, d, s,  , b, u, i, l, d,  , e, v, e, n, t, s,  , -, >,  , B, L, D, -, R, 1, 2, ,,  , B, L, D, -, R, 1, 3, ,,  , B, L, D, -, R, 1, 4)
  - idempotency: Completion uses atomic F() increments on build completed quantity so retried outputs cannot double-count (BLD-R14)
  - on_failure: Task failure leaves the output incomplete; the build cannot complete while outputs remain incomplete (BLD-R07)
- Contract `shipment_completion_job` [job] ['orders'] -> stock (S, h, i, p, m, e, n, t,  , c, o, m, p, l, e, t, i, o, n,  , r, e, m, o, v, e, s,  , s, t, o, c, k,  , p, e, r,  , l, i, n, e,  , a, n, d,  , u, p, d, a, t, e, s,  , s, h, i, p, p, e, d,  , q, u, a, n, t, i, t, i, e, s,  , -, >,  , O, R, D, -, R, 1, 4, ,,  , O, R, D, -, R, 1, 5)
  - idempotency: Shipment completion is offloaded once shipment metadata is stored; duplicate completion is guarded by shipment validation (ORD-R15)
  - on_failure: Failed completion leaves the shipment pending; the sales order does not reach shipped state until the task succeeds
- Contract `webhook_events` [event] ['stock', 'builds', 'orders'] -> webhook subscribers (S, t, o, c, k,  , t, r, a, c, k, i, n, g,  , e, n, t, r, i, e, s,  , a, n, d,  , b, u, i, l, d,  , o, u, t, p, u, t,  , c, o, m, p, l, e, t, i, o, n,  , e, m, i, t,  , e, v, e, n, t, s,  , t, o,  , s, u, b, s, c, r, i, b, e, r, s,  , -, >,  , S, T, K, -, R, 0, 4, ,,  , S, T, K, -, R, 0, 8, ,,  , B, L, D, -, R, 1, 3)
  - idempotency: na: plugin webhooks fire after committed stock-history entries are written (STK-R04)
  - on_failure: na: webhook delivery is plugin-managed and does not roll back stock mutations

---
Gate status: OK
