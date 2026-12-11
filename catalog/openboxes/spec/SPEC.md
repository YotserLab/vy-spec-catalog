# Spec (generated; do not edit)

**Open-source warehouse and inventory management system for tracking products, stock movements across locations, procurement orders, internal requisitions and shipments.**  (size L)

**Users:** system_admin: Administrator managing users, roles, locations, catalogs and system configuration; inventory_manager: User managing stock levels, adjustments, cycle counts and inventory configuration; requestor: User at a consuming location who creates and submits requisitions for stock; fulfiller: User at a supplying location who verifies, picks, packs and ships outbound requests; approver: User with approval authority for purchase orders and requisitions when required; receiver: User receiving inbound shipments and purchase orders into stock

**Scope:** product catalog with categories, product types, units of measure, conversions, suppliers and prices; location hierarchy with location types, supported activities and organization scoping; inventory ledger of debit/credit transactions, inventory levels, reorder thresholds and availability; purchase, transfer, sales and work orders with status lifecycle and approval; requisitions with optional approval workflow, picking, issuing and receiving; outbound stock movements and shipments with picking, packing, dispatch and partial receiving; cycle counts, stock adjustments, stocklists and inventory audits; users, roles, location-based permissions and activity support per location

**Out of scope:** procurement accounting depth (GL accounts, budgets, invoices matching) beyond order linkage; forecasting, dashboards and reporting read models; importer/exporter bulk data formats and EDI integrations; notification delivery internals (email, SMS, webhooks); frontend presentation and the REST API surface beyond the documented flows

## catalog (CAT) - Product catalog with categories, product types, units of measure and conversions, suppliers, prices and availability flags.
- **Product**: id, name, product_code, category, product_type, unit_of_measure, active, cold_chain, controlled_substance, requires_prescription
- **Category**: id, name, parent_category, categories
- **ProductType**: id, name, product_categories
- **UnitOfMeasure**: id, code, name
- **UnitOfMeasureConversion**: from_uom, to_uom, factor
- **ProductSupplier**: product, supplier, supplier_product_code, lead_time
- **ProductPrice**: product, price, currency, effective_date
- **ProductAvailability**: product, location, active
- States Product: active -> inactive | active
- States Category: active -> inactive | active
- `CAT-R01` A product requires a name, a category and a product type; product code is optional but unique when present.
- `CAT-R02` Product categories form a tree via parent category; a category with children cannot be assigned directly to a product unless parent assignment is enabled.
- `CAT-R03` Each product declares a unit of measure; conversions between units are defined per unit pair with a factor.
- `CAT-R04` Products carry flags for cold chain, controlled substance and prescription requirement that constrain handling downstream.
- `CAT-R05` A supplier link records supplier product code and lead time per product; the same supplier can supply many products.
- `CAT-R06` Product prices are time-effective records per product and currency used for order valuation.
- `CAT-R07` Product availability records control whether a product can be requested or ordered at a given location.
- `CAT-R08` Product types define which categories they may contain, grouping products for reporting and rules.
- `CAT-R09` Synonyms and tags provide alternate names and labels for search and classification without changing the canonical product.
- `CAT-R10` Inactive products are hidden from new requisitions and orders but remain visible in historical transactions.

**Stories:**
- `CAT-UC01` [P1] Inventory manager creates a product with category, type and unit of measure (CAT-R01, CAT-R02, CAT-R03, CAT-R10)
  - Given a valid category and product type, when the product is saved with a unique code, then it is available for stock operations
  - Given an inactive product, when a requestor browses, then the product is not offered for new orders
- `CAT-UC02` [P2] Manager links suppliers and prices to a product (CAT-R05, CAT-R06)
  - Given a product and supplier, when a supplier link with lead time is saved, then orders can reference it
- `CAT-UC03` [P3] Manager marks product availability per location (CAT-R07)
  - Given a product unavailable at a location, when a request is attempted there, then it is blocked

## locations (LOC) - Location hierarchy and types that define where stock lives and which stock activities each location supports.
- **Location**: id, name, location_type, parent_location, organization, active, supported_activities
- **LocationType**: id, name, location_type_code, supported_activities
- **LocationGroup**: id, name, locations
- **LocationRole**: id, name, location
- States Location: active -> inactive | active
- States LocationType: active -> inactive | active
- `LOC-R01` Locations form a hierarchy via parent location and are typed by a location type code (depot, zone, internal, supplier, donor, consumer, distributor, disposal, virtual and related codes).
- `LOC-R02` Each location type declares supported activities (send, receive, consume, issue, approve, place, fulfill, putaway, pick, hold and related codes) that gate stock operations.
- `LOC-R03` A location that supports the approve-request activity requires approval before outbound requests can proceed.
- `LOC-R04` Depot and supplier location types must be associated with an organization; the organization's active flag also controls location availability.
- `LOC-R05` A location is usable only when both it and its organization are active; inactive locations are excluded from stock operations.
- `LOC-R06` Internal sub-locations (bin/internal types) hold physical stock under a parent depot; stock can be put away, picked and held within them.
- `LOC-R07` A stock transfer cannot target the same location and bin location as the source.
- `LOC-R08` Location groups collect related locations for dashboards, reporting and bulk operations.
- `LOC-R09` Users are granted access to locations through roles and manager relationships; operations check the location's supported activities, not just user roles.
- `LOC-R10` Virtual and disposal location types receive stock that cannot be stored physically (damaged, expired, destroyed) without counting as sellable inventory.

**Stories:**
- `LOC-UC01` [P1] Admin configures depot, zone and bin locations under an organization (LOC-R01, LOC-R04, LOC-R05)
  - Given an organization, when depot/zone/bin locations are created under it, then stock can be received and put away
- `LOC-UC02` [P1] Fulfiller checks whether a location supports sending stock (LOC-R02, LOC-R03)
  - Given a source location, when a transfer is attempted, then only supported activities allow the operation
- `LOC-UC03` [P2] Admin enables approval requirement on a consumer location (LOC-R03)
  - Given a location supporting approve-request, when a request is submitted, then it must pass through approval before fulfillment

## inventory (INV) - Stock ledger, inventory levels with reorder thresholds, availability-to-promise, adjustments and cycle counts.
- **Inventory**: id, location, product
- **InventoryItem**: id, inventory, lot_number, expiration_date, quantity_on_hand
- **InventoryLevel**: inventory, product, min_quantity, reorder_quantity, max_quantity, preferred_bin_location
- **Transaction**: id, transaction_number, transaction_date, transaction_type, location
- **TransactionEntry**: transaction, inventory_item, quantity, transaction_code
- **CycleCount**: id, location, status, date_created
- **CycleCountItem**: cycle_count, inventory_item, counted_quantity, status
- States CycleCount: requested -> counting -> counted -> investigating -> ready_to_review -> reviewed -> completed | canceled
- States CycleCountItem: ready_to_count -> counting -> counted -> investigating -> ready_to_review -> reviewed -> approved | rejected | canceled
- `INV-R01` Every stock change is written as transaction entries with a debit or credit code per inventory item; quantity on hand is the sum of entries for that item.
- `INV-R02` Inventory is tracked per location+product+lot/expiration combination as an inventory item.
- `INV-R03` Quantity available to promise equals quantity on hand minus quantity committed to outgoing shipments at the same location and product.
- `INV-R04` An inventory level per inventory+product may define min, reorder and max quantities plus a preferred bin location and a replenishment source.
- `INV-R05` Stock status is derived from thresholds - below min, below reorder, below/above max, in stock, out of stock or never in stock.
- `INV-R06` Inter-location transfers require quantity greater than zero and not exceeding quantity on hand at the source.
- `INV-R07` Cycle counts follow the workflow requested -> counting -> counted -> investigating -> ready_to_review -> reviewed -> completed, with cancellation allowed before completion.
- `INV-R08` Counted quantities that differ from the ledger generate adjustment entries when the count is approved.
- `INV-R09` Stock adjustments require a reason and are recorded as adjustment transactions with before and after quantities.
- `INV-R10` Negative quantities are retained in the ledger for data quality purposes but excluded from bin-level availability display.
- `INV-R11` Expiration and lot-controlled products track lot numbers and expiration dates on inventory items, enabling expiry-based alerts and recall.

**Stories:**
- `INV-UC01` [P1] Manager records stock received into a location (INV-R01, INV-R02)
  - Given a receipt, when stock is received, then credit transaction entries increase quantity on hand per inventory item
- `INV-UC02` [P1] Requestor sees available-to-promise quantity (INV-R03)
  - Given on-hand 100 and 30 committed to shipments, when availability is queried, then 70 is returned
- `INV-UC03` [P2] Manager runs a cycle count and posts adjustments (INV-R07, INV-R08, INV-R09)
  - Given a counted discrepancy, when the count is approved, then an adjustment transaction reconciles the ledger
- `INV-UC04` [P2] Manager transfers stock between bin locations (INV-R06, INV-R01)
  - Given sufficient on-hand quantity, when a transfer executes, then debit and credit entries move stock between items

## orders (ORD) - Purchase, transfer, sales, production and work orders with item quantities, fulfillment tracking and approval.
- **Order**: id, order_type, status, source_location, destination_location, supplier, date_created, date_approved, date_shipped
- **OrderItem**: id, order, product, quantity_requested, quantity_fulfilled, quantity_outstanding, partial_receipt_allowed
- **OrderType**: id, name, code, order_type_code
- **OrderAdjustment**: id, order_item, quantity_adjusted, reason
- States Order: pending -> approved -> placed -> partially_received -> received -> completed | canceled | rejected
- `ORD-R01` An order belongs to an order type code (purchase, transfer, sales, production, work) that determines its workflow and allowed locations.
- `ORD-R02` Order status progresses pending -> approved -> placed -> partially_received -> received -> completed, with canceled and rejected as terminal alternatives.
- `ORD-R03` Order items track requested, fulfilled and outstanding quantities; fulfillment is derived from linked shipments and receipts.
- `ORD-R04` A purchase order can only be approved by a user holding the purchase approver role when order approval is enabled.
- `ORD-R05` A placed order becomes partially received when some items arrive and received when all are fulfilled; completed closes the order.
- `ORD-R06` Partial receipts are allowed per order item only when the order type or configuration permits it; otherwise receipt waits for full quantities.
- `ORD-R07` Order adjustments modify outstanding quantities with a reason and are recorded per item.
- `ORD-R08` Transfer orders link an internal source location to a destination location and follow the same status lifecycle as purchase orders.
- `ORD-R09` Orders reference products, quantities and optional accounting fields (budget code, GL account) when required by configuration.
- `ORD-R10` Canceling an order is allowed only before it is fully received; canceled orders keep their history.
- `ORD-R11` Order numbers are generated by dedicated identifier services per order kind (purchase, shipment, receipt, requisition) to keep sequences unique.

**Stories:**
- `ORD-UC01` [P1] Buyer creates a purchase order and gets it approved (ORD-R01, ORD-R02, ORD-R04)
  - Given a purchase order in pending, when an approver approves it, then status becomes approved and it can be placed
- `ORD-UC02` [P1] Receiver records goods receipt against a placed order (ORD-R03, ORD-R05, ORD-R06)
  - Given a placed order, when items are received partially, then status becomes partially_received until all quantities arrive
- `ORD-UC03` [P2] Manager cancels an unfulfilled order (ORD-R10)
  - Given a placed but unreceived order, when canceled, then status becomes canceled and no further receipts are accepted

## requisitions (REQ) - Internal stock requisitions from consuming locations to supplying locations, with optional approval, picking, issuing and receiving.
- **Requisition**: id, status, origin_location, destination_location, approval_required, date_created, date_approved, date_rejected, approved_by, rejected_by
- **RequisitionItem**: id, requisition, product, quantity_requested, quantity_issued, quantity_received, status_code
- **RequisitionTemplate**: id, name, items
- States Requisition: created -> editing -> pending_approval -> approved | rejected -> verifying -> picking -> picked -> checking -> issued -> received | canceled | deleted
- `REQ-R01` A requisition links a requesting (origin) location to a fulfilling (destination) location and carries requested item quantities per product.
- `REQ-R02` Requisition status flows created -> editing -> verifying -> picking -> picked -> checking -> issued -> received, with canceled and deleted as terminal alternatives.
- `REQ-R03` When the fulfilling location supports approve-request, submitting moves the requisition to pending_approval; otherwise it goes straight to verifying.
- `REQ-R04` Approval transitions require the fulfilling location to support request approval; approving sets date_approved and approver, rejecting sets date_rejected and rejecter with a required comment path.
- `REQ-R05` Items track requested, issued and received quantities; received quantity cannot exceed issued quantity.
- `REQ-R06` Issuing a requisition decrements stock at the fulfilling location through stock movement transactions.
- `REQ-R07` Receiving a requisition credits stock at the requesting location and marks item quantities received.
- `REQ-R08` Canceling is allowed before issuance; canceled and rejected requisitions are terminal.
- `REQ-R09` Requisition items may be substituted or modified during picking with reason codes recorded on the item status.
- `REQ-R10` Requisition templates predefine standard item lists for recurring requests.
- `REQ-R11` Each status transition appends an event entry recording actor, timestamp and optional comment for audit.

**Stories:**
- `REQ-UC01` [P1] Requestor submits a requisition for stock (REQ-R01, REQ-R02, REQ-R03)
  - Given a requisition with items, when submitted at a location without approval, then status moves to verifying for the fulfiller
- `REQ-UC02` [P1] Approver approves a pending requisition (REQ-R04)
  - Given a requisition in pending_approval at an approval-enabled location, when approved, then approvalRequired and approver are recorded and fulfillment can proceed
- `REQ-UC03` [P1] Fulfiller picks and issues stock against the requisition (REQ-R05, REQ-R06, REQ-R11)
  - Given an approved requisition, when items are picked and issued, then stock leaves the source location and quantities are recorded
- `REQ-UC04` [P2] Requestor receives issued stock (REQ-R07)
  - Given an issued requisition, when received at the origin, then stock is credited there and item received quantities update

## shipments (SHP) - Outbound stock movements and shipments moving stock between locations or to external parties, with pick/pack/dispatch workflow and partial receiving.
- **Shipment**: id, shipment_type, shipment_method, status, origin_location, destination_location, carrier, date_shipped, date_delivered
- **ShipmentItem**: id, shipment, product, quantity_shipped, quantity_received
- **ShipmentWorkflow**: id, name, steps
- **StockMovement**: id, status_code, direction, origin_location, destination_location
- States Shipment: created -> pending -> approved -> picking -> picked -> packed -> reviewing -> dispatched -> received
- States StockMovement: created -> requesting -> requested -> pending_approval -> validating -> validated -> approved -> picking -> picked -> checking -> checked -> packed -> reviewing -> dispatched | canceled | rejected
- `SHP-R01` An outbound stock movement moves stock from an origin to a destination location or external party, with direction inbound, outbound or internal.
- `SHP-R02` Stock movement status follows created -> requesting -> requested -> (pending_approval ->) validating -> validated -> approved -> picking -> picked -> checking -> checked -> packed -> reviewing -> dispatched, with canceled and rejected terminals.
- `SHP-R03` The pending_approval and approved stages apply only when the origin location requires request approval; otherwise the flow skips them.
- `SHP-R04` Picking decrements available stock reservation; dispatching physically ships the packed items and records carrier and tracking data.
- `SHP-R05` Shipment items track quantity shipped and quantity received; partial receiving is allowed when the destination supports the partial-receiving activity.
- `SHP-R06` Receiving a shipment credits inventory at the destination for received quantities and updates order fulfillment when linked.
- `SHP-R07` A shipment cannot dispatch quantities exceeding what was picked and checked.
- `SHP-R08` Shipment types and methods categorize movements (transfer, sales, return) and carriers; return orders reverse the flow back to the supplier or origin.
- `SHP-R09` Combined shipments group multiple stock movements into one physical dispatch.
- `SHP-R10` Each stock movement transition is recorded with actor and timestamp for audit.
- `SHP-R11` Substituted or changed items during picking are flagged on the movement item with reason codes.

**Stories:**
- `SHP-UC01` [P1] Fulfiller picks and dispatches an outbound shipment (SHP-R02, SHP-R04, SHP-R10)
  - Given an approved stock movement, when picked, checked and packed, then dispatch records carrier and ships the items
- `SHP-UC02` [P1] Receiver partially receives a shipment (SHP-R05, SHP-R06)
  - Given a dispatched shipment at a partial-receiving location, when some quantities arrive, then only received amounts are credited
- `SHP-UC03` [P2] Approver releases a pending outbound request (SHP-R03)
  - Given a stock movement pending approval at an approval location, when approved, then picking can begin

## access (ACC) - Users, roles and location-scoped permissions controlling who can perform which stock activities where.
- **User**: id, username, person, active, roles, manager
- **Person**: id, first_name, last_name, email
- **Role**: id, name, role_type, locations
- States User: active -> inactive | active
- `ACC-R01` Every stock operation checks both the user's role grants and the location's supported activities; either can deny the action.
- `ACC-R02` Roles are typed (employee, buyer, order clerk, picker, packer, receiver, stocker, worker, pharmacist, purchase approver and organization/external types) and map to allowed activities.
- `ACC-R03` Locations support activities via their type or explicit supported activity lists; a location lacking an activity blocks the operation regardless of role.
- `ACC-R04` A location that supports approve-request requires an approver role to release pending requisitions and stock movements.
- `ACC-R05` Purchase order approval requires the purchase approver role when purchasing approval is enabled in configuration.
- `ACC-R06` Users relate to locations through manager relationships and role assignments; users without a location assignment cannot transact stock there.
- `ACC-R07` Organization-type roles (supplier, donor, manufacturer, carrier, clearing agent) model external parties that participate in orders and shipments without internal stock access.
- `ACC-R08` Disabling a user blocks login and stock operations while preserving their historical transactions and audit trail.
- `ACC-R09` Activity codes also gate auxiliary features such as partial receiving, accounting requirements and notification enablement per location.

**Stories:**
- `ACC-UC01` [P1] Admin assigns a picker role scoped to a depot (ACC-R01, ACC-R02, ACC-R06)
  - Given a user with picker role at a depot, when picking a shipment there, then the operation is allowed; at another location it is denied
- `ACC-UC02` [P1] System enforces approval requirement (ACC-R04, ACC-R05)
  - Given an approval-enabled location, when a non-approver tries to release a pending request, then the action is denied
- `ACC-UC03` [P2] External supplier participates in a purchase order (ACC-R07)
  - Given a supplier organization role, when linked to a purchase order, then it can be referenced as the counterparty

## Non-functional
- `NF01` Every stock change is recorded as a transaction entry (debit or credit) per inventory item, so quantity on hand is derived from the ledger rather than mutated in place.
- `NF02` Quantity available to promise equals quantity on hand minus quantity already committed to outgoing shipments for the same location and product.
- `NF03` Transfers between locations reject quantities greater than the quantity on hand at the source and quantities less than or equal to zero.
- `NF04` Domain entities use UUID identifiers and carry created/updated audit fields plus optional localization suffixes on display names.
- `NF05` Requisition and shipment status transitions are recorded as event entries with actor and timestamp for auditability.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream openboxes/openboxes at commit 51e2ba7065568d47a79ec0d0ef2287db08f3bf83 on branch develop.
- `A02` Only backend behavior in grails-app domain/services and src/main service code is extracted; GSP views, React frontend and importer details are excluded.
- `A03` Coverage is partial; dashboards, forecasting, GL accounting, notifications and bulk import formats are declared out of scope.

## Constraints
- **team**: OpenBoxes community (EPL-1.0)
- **deadline**: na: ongoing warehouse management system
- **budget_monthly**: na: self-hosted Grails application
- **infra_allowed**: ['PostgreSQL database', 'single JVM Grails deployment with embedded Quartz scheduler', 'SMTP server for notifications', 'barcode and RFID scanner hardware at workstations']
- **infra_forbidden**: ['mandatory message broker for core flows', 'mandatory container orchestration']

## Technical plan
- **language**: Groovy/Grails (JVM)
- **framework**: Grails web framework with GORM/Hibernate domain classes and Quartz scheduled jobs
- **backend**: monolithic grails-app: controllers, services, domain, taglib
- **database**: PostgreSQL via Hibernate/GORM with Liquibase migrations under liquibase/
- **frontend**: server-rendered GSP/asset-pipeline UI plus Angular-based mobile/warehouse screens
- **jobs**: Quartz scheduler for background tasks (grails-app/jobs)
- **notifications**: email via configured SMTP for requisition and shipment events
- `D01` Every stock change is written as debit/credit transaction entries and quantity on hand is derived from the ledger
  - because: NF01 requires an auditable ledger; INV-R01 defines the derivation
  - rejected: mutating a quantity_on_hand column in place
  - accepted_loss: reads aggregate entries instead of reading one column
  - revisit_when: ledger aggregation becomes too slow for hot SKUs
- `D02` Available-to-promise equals on-hand minus outgoing committed quantities per location and product
  - because: NF02 prevents overselling the same stock twice across orders and shipments
  - rejected: trusting requested quantities alone
  - accepted_loss: every availability check joins inventory items and movements
  - revisit_when: high-concurrency reservations need a dedicated ATP cache
- `D03` Stock operations check both user role grants and the location's supported activities
  - because: ACC-R01/LOC-R02 require either check to deny; activity codes gate auxiliary features too
  - rejected: role-only authorization
  - accepted_loss: every operation resolves location type activity lists
  - revisit_when: activity resolution becomes a measurable hot path
- `D04` Single JVM Grails monolith with embedded Quartz and Liquibase migrations
  - because: constraints allow PostgreSQL plus a single JVM deployment with no mandatory broker; NF04 UUIDs and audit fields fit GORM
  - rejected: splitting services or requiring a message broker for core flows
  - accepted_loss: horizontal scaling limited to app replicas sharing one DB
  - revisit_when: warehouse throughput exceeds single-DB write capacity

## Data model
- **Product**: id, name, product_code, category, product_type, unit_of_measure, active, cold_chain, controlled_substance, requires_prescription
  - category -> Category (many-to-one)
  - product_type -> ProductType (many-to-one)
  - unit_of_measure -> UnitOfMeasure (many-to-one)
  - product -> ProductSupplier (one-to-many)
  - product -> ProductPrice (one-to-many)
  - product -> ProductAvailability (one-to-many)
  - product -> Inventory (one-to-many)
  - product -> InventoryLevel (one-to-many)
  - product -> OrderItem (one-to-many)
  - product -> RequisitionItem (one-to-many)
  - product -> ShipmentItem (one-to-many)
- **Category**: id, name, parent_category, categories
  - category -> Product (one-to-many)
- **ProductType**: id, name, product_categories
  - product_type -> Product (one-to-many)
- **UnitOfMeasure**: id, code, name
  - unit_of_measure -> Product (one-to-many)
  - from_uom -> UnitOfMeasureConversion (one-to-many)
  - to_uom -> UnitOfMeasureConversion (one-to-many)
- **UnitOfMeasureConversion**: from_uom, to_uom, factor
  - from_uom -> UnitOfMeasure (many-to-one)
  - to_uom -> UnitOfMeasure (many-to-one)
- **ProductSupplier**: product, supplier, supplier_product_code, lead_time
  - product -> Product (many-to-one)
- **ProductPrice**: product, price, currency, effective_date
  - product -> Product (many-to-one)
- **ProductAvailability**: product, location, active
  - product -> Product (many-to-one)
  - location -> Location (many-to-one)
- **Location**: id, name, location_type, parent_location, organization, active, supported_activities
  - location_type -> LocationType (many-to-one)
  - location -> ProductAvailability (one-to-many)
  - location -> LocationRole (one-to-many)
  - location -> Inventory (one-to-many)
  - location -> Transaction (one-to-many)
  - location -> CycleCount (one-to-many)
  - source_location -> Order (one-to-many)
  - destination_location -> Order (one-to-many)
  - origin_location -> Requisition (one-to-many)
  - destination_location -> Requisition (one-to-many)
  - origin_location -> Shipment (one-to-many)
  - destination_location -> Shipment (one-to-many)
  - origin_location -> StockMovement (one-to-many)
  - destination_location -> StockMovement (one-to-many)
- **LocationType**: id, name, location_type_code, supported_activities
  - location_type -> Location (one-to-many)
- **LocationGroup**: id, name, locations
- **LocationRole**: id, name, location
  - location -> Location (many-to-one)
- **Inventory**: id, location, product
  - location -> Location (many-to-one)
  - product -> Product (many-to-one)
  - inventory -> InventoryItem (one-to-many)
  - inventory -> InventoryLevel (one-to-many)
- **InventoryItem**: id, inventory, lot_number, expiration_date, quantity_on_hand
  - inventory -> Inventory (many-to-one)
  - inventory_item -> TransactionEntry (one-to-many)
  - inventory_item -> CycleCountItem (one-to-many)
- **InventoryLevel**: inventory, product, min_quantity, reorder_quantity, max_quantity, preferred_bin_location
  - inventory -> Inventory (many-to-one)
  - product -> Product (many-to-one)
- **Transaction**: id, transaction_number, transaction_date, transaction_type, location
  - location -> Location (many-to-one)
  - transaction -> TransactionEntry (one-to-many)
- **TransactionEntry**: transaction, inventory_item, quantity, transaction_code
  - transaction -> Transaction (many-to-one)
  - inventory_item -> InventoryItem (many-to-one)
- **CycleCount**: id, location, status, date_created
  - location -> Location (many-to-one)
  - cycle_count -> CycleCountItem (one-to-many)
- **CycleCountItem**: cycle_count, inventory_item, counted_quantity, status
  - cycle_count -> CycleCount (many-to-one)
  - inventory_item -> InventoryItem (many-to-one)
- **Order**: id, order_type, status, source_location, destination_location, supplier, date_created, date_approved, date_shipped
  - order_type -> OrderType (many-to-one)
  - source_location -> Location (many-to-one)
  - destination_location -> Location (many-to-one)
  - order -> OrderItem (one-to-many)
- **OrderItem**: id, order, product, quantity_requested, quantity_fulfilled, quantity_outstanding, partial_receipt_allowed
  - order -> Order (many-to-one)
  - product -> Product (many-to-one)
  - order_item -> OrderAdjustment (one-to-many)
- **OrderType**: id, name, code, order_type_code
  - order_type -> Order (one-to-many)
- **OrderAdjustment**: id, order_item, quantity_adjusted, reason
  - order_item -> OrderItem (many-to-one)
- **Requisition**: id, status, origin_location, destination_location, approval_required, date_created, date_approved, date_rejected, approved_by, rejected_by
  - origin_location -> Location (many-to-one)
  - destination_location -> Location (many-to-one)
  - approved_by -> User (many-to-one)
  - rejected_by -> User (many-to-one)
  - requisition -> RequisitionItem (one-to-many)
- **RequisitionItem**: id, requisition, product, quantity_requested, quantity_issued, quantity_received, status_code
  - requisition -> Requisition (many-to-one)
  - product -> Product (many-to-one)
- **RequisitionTemplate**: id, name, items
- **Shipment**: id, shipment_type, shipment_method, status, origin_location, destination_location, carrier, date_shipped, date_delivered
  - origin_location -> Location (many-to-one)
  - destination_location -> Location (many-to-one)
  - shipment -> ShipmentItem (one-to-many)
- **ShipmentItem**: id, shipment, product, quantity_shipped, quantity_received
  - shipment -> Shipment (many-to-one)
  - product -> Product (many-to-one)
- **ShipmentWorkflow**: id, name, steps
- **StockMovement**: id, status_code, direction, origin_location, destination_location
  - origin_location -> Location (many-to-one)
  - destination_location -> Location (many-to-one)
- **User**: id, username, person, active, roles, manager
  - person -> Person (many-to-one)
  - approved_by -> Requisition (one-to-many)
  - rejected_by -> Requisition (one-to-many)
- **Person**: id, first_name, last_name, email
  - person -> User (one-to-many)
- **Role**: id, name, role_type, locations

## Contracts
- Contract `stock-ledger` [event] inventory -> orders -> requisitions -> shipments (INV-R01, INV-R02, INV-R03)
  - idempotency: transaction entries are append-only keyed by transaction_number; on-hand is derived, never mutated
  - on_failure: ledger writes are transactional; a failed stock change rolls back entirely
- Contract `order-fulfillment` [job] orders -> shipments -> inventory (ORD-R03, ORD-R05, SHP-R06)
  - idempotency: order items track requested/fulfilled/outstanding so retries never double-count receipts
  - on_failure: fulfillment jobs retry; partial receipts stay visible per item
- Contract `requisition-flow` [event] requisitions -> inventory (REQ-R02, REQ-R06, REQ-R07, REQ-R11)
  - idempotency: each status transition appends an event entry; issuing decrements stock once
  - on_failure: failed issue/receive retries the movement; canceled requests stop further transitions
- Contract `shipment-dispatch` [http] shipments -> inventory -> orders (SHP-R04, SHP-R05, SHP-R07)
  - idempotency: dispatch validates picked+checked quantities so replays cannot overship
  - on_failure: na: synchronous api
- Contract `access-enforcement` [http] access -> catalog -> locations -> inventory -> orders -> requisitions -> shipments (ACC-R01, ACC-R03, ACC-R04)
  - idempotency: permission checks are read-only evaluations per request
  - on_failure: na: synchronous check

---
Gate status: OK
