# Spec (generated; do not edit)

**Ralph is an open-source asset management, DCIM and CMDB system tracking physical and virtual assets across data centers and back offices through a configurable status-transition engine.**  (size L)

**Users:** admin: Superuser or staff member with Django model permissions managing catalogs, warehouses, licences and operations; asset_manager: Staff member operating day-to-day asset lifecycle transitions, deployments and returns; requester: Staff member requesting an asset operation such as deployment, loan or disposal; auditor: Read-only observer of asset states, operations history and entitlements

**Scope:** asset catalog model with models, categories, manufacturers, services and environments; asset lifecycle driven by configurable transitions with per-transition permissions, conditions, forms and history; back-office assets with warehouses, users, owners, loans and stocktaking support; data center hierarchy of data centers, server rooms, racks and positioned assets plus virtual assets; operations for change, incident, problem and failure tracking linked to assets; entitlements: licences with seat counts, vendor supports, domains with contracts and providers, trade marks and SSL certificates; bulk data import through declarative resources resolving foreign keys by name or identifier; row-level visibility scoping and per-field permissions on top of Django auth

**Out of scope:** authentication backends, LDAP internals and session mechanics; DC visualization rendering and rack graphics internals; network discovery and SNMP polling mechanics; API endpoint enumeration beyond shared permission semantics; plugin/extension packaging and frontend presentation details; billing and invoicing workflows; report generation internals beyond what asset fields feed

## assets (AST) - Core asset catalog — every managed object shares a base model with identification, ownership, pricing and depreciation fields, classified by model, category, manufacturer and service.
- **Asset**: id, model_id, hostname, sn, barcode, niw, required_support, order_no, invoice_no, invoice_date, provider, depreciation_rate, force_depreciation, depreciation_end_date, buyout_date, property_of_id, budget_info_id, start_usage
- **AssetModel**: id, name, category_id, manufacturer_id, type
- **Category**: id, name, show_price, show_warranty_date, show_buyout_date, show_depreciation
- **Manufacturer**: id, name, kind_id
- **Service**: id, name
- **ServiceEnvironment**: id, name, service_id, profit_center_id, business_segment_id, region_id
- **AssetHolder**: id, name
- **BudgetInfo**: id, name
- `AST-R01` Every asset must have a serial number or a barcode — at least one of the two is required — and both reject values containing spaces when set.
- `AST-R02` Serial number and barcode are unique across all assets when set; empty values are stored as null so uniqueness is not violated by blanks.
- `AST-R03` Every asset must declare a property owner (AssetHolder) identifying who legally owns it.
- `AST-R04` An asset belongs to an AssetModel which in turn carries category, manufacturer and type, so classification is normalized rather than free text.
- `AST-R05` Category flags control which commercial fields are exposed — price, warranty date, buyout date and depreciation are shown only when the category enables them.
- `AST-R06` Buyout date is auto-computed as invoice date plus a category-configured number of months, unless already set.
- `AST-R07` An asset is depreciated when force_depreciation is set, when no invoice date exists, or when the computed depreciation end date has passed; depreciation rate is a percentage per period.
- `AST-R08` Assets carry procurement metadata — order number, invoice number and date, provider and budget info — used for cost reporting.
- `AST-R09` Hostnames are generated from a per-model prefix/postfix with an incrementing counter that skips values already taken by an availability checker.
- `AST-R10` Service environments group assets under a service with optional profit center, business segment and region dimensions for organizational reporting.
- `AST-R11` required_support flags whether the asset must have a vendor support contract attached.
- `AST-R12` Concrete asset kinds — back-office device, data-center asset, accessory, licence, domain — all inherit the same base fields so reports and imports share one shape.

**Stories:**
- `AST-UC01` [P1] Register a new device in the catalog (AST-R01, AST-R02, AST-R03, AST-R04)
  - Given a model and serial number, when the asset is saved, then it is created with property owner and model classification
  - Given an asset with neither serial nor barcode, when saved, then validation fails on both fields
- `AST-UC02` [P1] Asset shows depreciation status (AST-R06, AST-R07)
  - Given an asset with invoice date and category buyout months, when saved, then buyout date is computed and depreciation status reflects the rate
- `AST-UC03` [P2] Import assigns service environment (AST-R10)
  - Given a service environment with profit center, when an asset references it, then the asset inherits the organizational dimensions

## lifecycle (LCY) - Configurable transition engine that moves any status-bearing model between states with permissions, conditions, dynamic forms, attachments and an append-only history.
- **Transition**: id, name, model_content_type, model_field_name, source, target, is_active, is_async, order
- **TransitionAction**: id, transition_id, action_type, form_fields
- **TransitionCondition**: id, transition_id, model_field, expected_value
- **TransitionsHistory**: id, transition_name, content_type, object_id, logged_user_id, source, target, actions, kwargs, date
- **Job**: id, name, status, requester_id, content_type, object_ids
- States Job: pending -> running -> finished | failed
- `LCY-R01` A transition is defined per model class and status field, declaring allowed source states, a target state, an order and whether it runs synchronously or asynchronously.
- `LCY-R02` Executing a transition requires the Django permission named after the transition on the target model; the superuser bypasses the check.
- `LCY-R03` Each transition declares conditions — field expectations on the object — that must hold before it can run; failing conditions reject the transition with an error.
- `LCY-R04` Transition actions declare the extra form fields they collect (user pickers, dates, remarks) and post functions that mutate the instance, such as assigning a user or clearing fields.
- `LCY-R05` Every executed transition writes a TransitionsHistory record capturing requester, source, target, collected field values and attachments, integrated with django-reversion for field-level diffs.
- `LCY-R06` Preconditions are checked per object before mutating — for example a bulk deploy fails for any asset whose requester is not its owner or user — and the whole batch aborts on the first violation.
- `LCY-R07` Asynchronous transitions create a Job record polled by the client; the job tracks per-object progress and final status.
- `LCY-R08` Transitions can be restricted by requester: the person triggering must match the asset owner or user unless they hold the transition permission.
- `LCY-R09` Status fields are integer choice columns (TransitionField) so the same engine serves every asset kind with its own status vocabulary.
- `LCY-R10` History entries store the transition name and human-readable field diffs, enabling audit of who moved which asset between which states and when.
- `LCY-R11` Multi-object transitions apply the same transition to a queryset atomically — either all objects change state or none do.
- `LCY-R12` Liquidated is treated as terminal: helpers exclude liquidated objects from default querysets and block further transitions that would resurrect them.

**Stories:**
- `LCY-UC01` [P1] Bulk deploy of back-office assets to a user (LCY-R01, LCY-R02, LCY-R04, LCY-R06, LCY-R11)
  - Given three assets owned by the requester, when deploy runs, then all move to in-use with the user assigned and one history entry per asset
  - Given one asset owned by someone else, when deploy runs, then the whole batch is rejected
- `LCY-UC02` [P1] Async return of many assets (LCY-R07, LCY-R05)
  - Given a large asset selection, when the return transition is async, then a job is created and assets update as the job progresses
- `LCY-UC03` [P2] Audit who changed an asset status (LCY-R05, LCY-R10)
  - Given a deployed asset, when viewing history, then each transition lists requester, source, target and changed fields

## back-office (BOF) - Back-office assets — laptops, printers and peripherals tracked per warehouse with a rich status vocabulary covering loans, repairs, sales and disposal.
- **BackOfficeAsset**: id, model_id, hostname, sn, barcode, niw, status, user_id, owner_id, warehouse_id, office_infrastructure_id, loan_end_date, purchase_order, last_status_change, remarks
- **Warehouse**: id, name, stocktaking_enabled, stocktaking_tag_suffix, external_depot_id
- **OfficeInfrastructure**: id, name
- States BackOfficeAsset: new -> in_progress -> used | loan | damaged | liquidated | in_service | reserved | sale | to_buyout | in_maintenance | to_find
- `BOF-R01` Back-office asset status is a data-driven choice list with values such as new, in progress, waiting for release, in use, loan, damaged, liquidated, reserved, sale, to buyout and in maintenance.
- `BOF-R02` Each status change goes through the transition engine, so moves require the matching transition permission and record history.
- `BOF-R03` Deployment assigns both user and owner; loan transitions carry a loan end date used for return reminders.
- `BOF-R04` Assign-user transitions verify the requester is the asset owner or user unless they hold elevated rights.
- `BOF-R05` Liquidated assets are excluded from default listings and blocked from further lifecycle moves.
- `BOF-R06` Depreciation follows the same invoice-date-plus-rate rule as the base asset, and force-depreciation or a passed end date marks the asset depreciated for billing reports.
- `BOF-R07` Warehouses hold stock locations; stocktaking can be enabled per warehouse with a tag suffix and an external depot id for integration.
- `BOF-R08` Office infrastructure objects (desks, meeting rooms) group back-office assets for location-aware reports.
- `BOF-R09` Warranty and support dates come from the linked model or attached support contract, driving renewal reports.
- `BOF-R10` Bulk transitions across mixed-ownership assets fail fast when any asset fails its requester check.

**Stories:**
- `BOF-UC01` [P1] Deploy a laptop to an employee (BOF-R02, BOF-R03, BOF-R04)
  - Given a new asset owned by the requester, when deploy runs, then status becomes in use with user and owner set
  - Given an asset owned by another user, when a plain requester deploys, then the transition is rejected
- `BOF-UC02` [P1] Loan with end date (BOF-R03)
  - Given an in-use asset, when loan transition runs with an end date, then the asset shows loan status and the end date is stored
- `BOF-UC03` [P2] Liquidation removes asset from active lists (BOF-R05)
  - Given a liquidated asset, when listing active assets, then it does not appear

## data-center (DCN) - Data-center inventory — hierarchy of data centers, server rooms and racks holding positioned assets, plus virtual machines, clusters and cloud hosts.
- **DataCenter**: id, name, dc_type_id, address, description
- **ServerRoom**: id, name, data_center_id, description
- **Rack**: id, name, server_room_id, rack_module_id, u_height, orientation, description
- **RackModule**: id, name, data_center_id, description
- **DataCenterAsset**: id, model_id, hostname, sn, barcode, status, rack_id, position, orientation, slot_no, parent_id, firmware_version, bios_version, delivery_date, production_year, source, vendor_contract_number, leasing_rate
- **VirtualServer**: id, hostname, model_id, status
- **Cluster**: id, name, members
- States DataCenterAsset: new -> used | free | damaged | liquidated | to_deploy | cleaned | pre_liquidated
- States VirtualServer: new -> in_use | suspended | liquidated
- `DCN-R01` Data centers contain server rooms which contain racks; racks may belong to a rack module and declare U height and orientation for visualization.
- `DCN-R02` A data-center asset must be placed in a rack (rack is required) and may carry a position, orientation (front, back, middle, left, right) and a blade slot number limited to 1-16 with optional A/B postfix.
- `DCN-R03` Changing an asset's rack or position cascades to all child assets so blades follow their chassis.
- `DCN-R04` Data-center asset status uses its own vocabulary — new, in use, free, damaged, liquidated, to deploy, cleaned, pre-liquidated — driven by the same transition engine.
- `DCN-R05` An asset marked in use must have a hostname; the validation rejects saving without one.
- `DCN-R06` Liquidated data-center assets are excluded from default querysets.
- `DCN-R07` Virtual servers, clusters and cloud hosts are separate asset kinds sharing the base asset fields but without rack placement.
- `DCN-R08` Data-center assets carry operational metadata — firmware, BIOS, delivery date, production year, source and vendor contract number — feeding lifecycle and warranty reports.
- `DCN-R09` Accessory objects attach to racks (rack accessories) for non-server equipment placed in the same frame.
- `DCN-R10` Network devices such as switches and firewalls are data-center assets with network ports and connections modeled for cabling traces.
- `DCN-R11` When a DC asset status changes, a linked back-office asset (when the DC asset is converted) has its status mapped through a converter so both views stay consistent.

**Stories:**
- `DCN-UC01` [P1] Register a blade chassis with blades in slots (DCN-R02, DCN-R03, DCN-R05)
  - Given a chassis at rack position 10, when blades are added with slot numbers, then each blade inherits the parent's rack and position
  - Given a used asset without hostname, when saved, then validation fails
- `DCN-UC02` [P1] Move asset between racks (DCN-R03)
  - Given a chassis with children, when its rack changes, then all descendants move to the new rack
- `DCN-UC03` [P2] DC status lifecycle to liquidation (DCN-R04, DCN-R06)
  - Given a pre-liquidated asset, when the liquidation transition runs, then the asset leaves default listings

## operations (OPS) - Operations — ITIL-style records for changes, incidents, problems and failures linked to affected assets with assignee, reporter and external ticket reference.
- **Operation**: id, type_id, title, description, status_id, assignee_id, reporter_id, ticket_id, created_date, update_date, resolved_date, tags
- **OperationType**: id, name, parent_id
- **OperationStatus**: id, name
- **OperationObject**: id, operation_id, content_type, object_id
- States Operation: open -> in_progress -> resolved -> closed
- `OPS-R01` Operation type is a tree with fixed top-level groups — change, incident, problem and failure — and each concrete type must descend from one of those roots.
- `OPS-R02` Each operation stores a title, description, status (a named OperationStatus), assignee, reporter and an external ticket id that must be unique.
- `OPS-R03` Operations attach to assets through a polymorphic link, so any BaseObject kind — device, licence, domain — can be listed as affected.
- `OPS-R04` Proxy models Change, Incident, Problem and Failure reuse the same table but restrict their querysets to descendants of their type root, so each kind has clean managers.
- `OPS-R05` Creating or updating an operation validates that the chosen type belongs to the operation's subtree — a failure operation cannot carry a change type.
- `OPS-R06` Resolved date is stamped when the operation reaches a resolved status, feeding lead-time reports.
- `OPS-R07` Operations are taggable for cross-cutting categorization beyond the type tree.
- `OPS-R08` The ticket id links Ralph to the external issue tracker; the operation exposes a composed ticket URL.
- `OPS-R09` Operations feed dashboards as allow-listed entities, so recent changes and incidents surface on the home page.

**Stories:**
- `OPS-UC01` [P1] Report a hardware failure on an asset (OPS-R01, OPS-R02, OPS-R03, OPS-R05)
  - Given a failure type under the failure root, when an operation is created linked to a dead device, then it is stored with reporter and ticket id
  - Given a change type chosen on a failure operation, when validated, then it is rejected
- `OPS-UC02` [P1] Track incident resolution time (OPS-R02, OPS-R06)
  - Given an open incident, when resolved, then resolved date is stamped and reports can compute lead time
- `OPS-UC03` [P2] List all objects affected by a change (OPS-R03, OPS-R04)
  - Given a change touching three assets, when viewing the operation, then all three appear via the polymorphic link

## entitlements (ENT) - Non-physical entitlements — software licences with seat counts, vendor supports with status and assigned objects, domains with lifecycle and contracts, trade marks and SSL certificates.
- **Licence**: id, name, licence_type_id, software_id, number_of_licences, expiry_date, owner_id, provider, remarks, price, price_currency
- **LicenceUser**: id, licence_id, user_id
- **Software**: id, name
- **LicenceType**: id, name
- **Support**: id, name, support_type_id, provider, number, expiry_date, price, price_currency
- **SupportType**: id, name
- **Domain**: id, name, domain_type_id, domain_category_id, status, expiry_date, registrant_id, dns_provider_id
- **DomainContract**: id, domain_id, provider, expiry_date
- **TradeMark**: id, name, number, expiry_date
- **SSLCertificate**: id, name, expiry_date, provider
- States Domain: active -> pending_lapse -> lapsed | pending_transfer -> transfered_away
- States Support: new -> active -> expired
- `ENT-R01` A licence declares a total seat count and tracks assignments to users and to assets; used and free counts are computed from assignments rather than stored.
- `ENT-R02` Licence assignment to an asset or user enforces the seat limit — over-assignment is rejected.
- `ENT-R03` Licence types and software catalogs normalize naming so the same product is not duplicated.
- `ENT-R04` Supports carry provider, contract number, expiry date and price; status moves from new to active to expired based on the expiry date.
- `ENT-R05` Supports attach to any asset through a polymorphic link, so one support contract can cover many devices.
- `ENT-R06` required_support on an asset drives reports listing assets missing an active support.
- `ENT-R07` Domains have their own lifecycle — active, pending lapse, lapsed, pending transfer, transferred away — plus registrant, DNS provider and website type metadata.
- `ENT-R08` Domain contracts record per-provider renewal windows so multi-registrar portfolios stay comparable.
- `ENT-R09` Expiry dates on licences, supports, domains, trade marks and certificates feed unified renewal reports.
- `ENT-R10` Entitlements inherit base asset fields including price with currency, feeding cost reports.
- `ENT-R11` Licence and support assignments are reversible — removing an assignment frees a seat or unlinks an asset.

**Stories:**
- `ENT-UC01` [P1] Allocate licence seats to users and assets (ENT-R01, ENT-R02, ENT-R11)
  - Given a 10-seat licence with 10 assignments, when assigning an 11th user, then it is rejected
  - Given a removed assignment, when recounting, then free seats increase by one
- `ENT-UC02` [P1] Track domain expirations (ENT-R07, ENT-R08, ENT-R09)
  - Given a domain past expiry, when status is evaluated, then it shows lapsed and appears in renewal reports
- `ENT-UC03` [P2] Support coverage report (ENT-R04, ENT-R05, ENT-R06)
  - Given an asset flagged required_support without an active support, when the report runs, then the asset is listed

## imports (IMP) - Bulk data import powered by declarative resources that resolve foreign keys by name or identifier, normalize prices and support many-to-many relations.
- **ImportResource**: id, model, fields, widgets
- **ImportBatch**: id, resource, status, results
- States ImportBatch: pending -> running -> finished | failed
- `IMP-R01` Each importable model has a declarative resource describing which fields are exported or imported and how each is parsed.
- `IMP-R02` Foreign keys resolve through widgets that accept human-readable values — a model name, a service name, a user login — and translate them to ids during import.
- `IMP-R03` References can also resolve by unique identifiers such as serial number, barcode or hostname so re-imports update existing records instead of duplicating them.
- `IMP-R04` Many-to-many fields import through through-model widgets that link joined records such as licence users or support attachments.
- `IMP-R05` Price fields split into amount and currency widgets so monetary values keep their currency.
- `IMP-R06` Service environment references resolve by service name plus environment name pairs, matching the nested organizational structure.
- `IMP-R07` Import validates each row and collects per-row errors instead of aborting the whole file on the first bad record.
- `IMP-R08` Imports cover assets, back-office assets, data-center assets, networks, licences, supports, domains, operations and users — the resource set mirrors the domain models.
- `IMP-R09` Imported records go through the same model validation as manual entry, so required fields and unique constraints still apply.

**Stories:**
- `IMP-UC01` [P1] Bulk import devices from spreadsheet (IMP-R02, IMP-R03, IMP-R09)
  - Given a CSV with model names and serials, when imported, then devices are created under the resolved models and existing serials are updated
- `IMP-UC02` [P1] Import licences with user assignments (IMP-R01, IMP-R04, IMP-R05)
  - Given a licence row with seat count and user list, when imported, then the licence is created with assignments and price currency preserved
- `IMP-UC03` [P2] Row-level error reporting (IMP-R07)
  - Given a file where row 5 lacks a barcode and serial, when imported, then rows 1-4 succeed and row 5 reports the validation error

## access (ACC) - Authorization layer — Django auth users extended with per-field permissions, composable row-level visibility predicates, regions and teams.
- **RalphUser**: id, username, email, is_active, is_superuser, region_id, team_id
- **Region**: id, name
- **Team**: id, name
- **FieldPermission**: id, content_type, codename
- **VisibilityPredicate**: id, model, rules
- States RalphUser: active -> inactive
- `ACC-R01` Users are Django auth users extended with region and team membership plus autocomplete metadata for pickers.
- `ACC-R02` Model-level access uses standard Django permissions per app and model, checked on views, APIs and admin.
- `ACC-R03` Field-level permissions generate synthetic codenames per model field; a user may view a field when holding either the view or the change permission for it.
- `ACC-R04` allowed_fields computes the editable/viewable field set per user, excluding blacklisted fields, and forms hide or lock fields the user cannot change.
- `ACC-R05` Row-level visibility uses composable user_permission predicates — functions returning Q objects combined with logical operators — so querysets filter objects by ownership, region or team.
- `ACC-R06` The superuser bypasses permission checks everywhere; non-superusers always evaluate predicates.
- `ACC-R07` Regions and teams act as organizational scopes that predicates use to limit which objects a user sees.
- `ACC-R08` Deactivating a user (is_active false) blocks authentication while preserving their history references.
- `ACC-R09` Permission checks run server-side on querysets and forms; hiding a field in the UI never substitutes for the backend check.

**Stories:**
- `ACC-UC01` [P1] Field-restricted user edits an asset (ACC-R03, ACC-R04, ACC-R09)
  - Given a user without change permission on remarks, when editing an asset, then the remarks field is read-only and server-side update of remarks is rejected
- `ACC-UC02` [P1] Regional user sees only regional assets (ACC-R05, ACC-R07)
  - Given assets in two regions, when a regional user lists them, then only their region's assets appear
- `ACC-UC03` [P2] Deactivated user loses access (ACC-R08)
  - Given a deactivated account, when it tries to log in, then authentication is denied

## Non-functional
- `NF01` Every status transition executes inside a transaction and records a TransitionsHistory row with the requester, source and target states, changed fields and attachments.
- `NF02` Authorization is enforced twice — Django model permissions gate the transition itself, and field-level permissions gate which fields each user may view or change.
- `NF03` Row-level visibility uses composable permission predicates so querysets only return objects the user is allowed to see, evaluated per request.
- `NF04` Transitions may run asynchronously through job records, letting heavy multi-asset operations complete in the background with status polling.
- `NF05` Statuses are data (choice rows), so the same transition engine serves back-office, data-center, accessory, licence and domain lifecycles without code changes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream allegro/ralph at commit 1552ca5cf831d31d84698461cfe9bff91716ab6d on branch ng. The assigned slug ralph-ng/ralph does not exist on GitHub; allegro/ralph is the canonical Ralph project.
- `A02` Coverage targets asset lifecycle, inventory domains and the transition engine; deployment tooling, DC view rendering and network discovery internals are out of scope.
- `A03` Ralph is a single-tenant Django application; multi-tenancy is not applicable.

## Constraints
- **team**: na: upstream open-source project (allegro/ralph); no delivery team
- **deadline**: na: upstream open-source project; no delivery deadline
- **budget_monthly**: na: upstream open-source project; no hosting budget
- **infra_allowed**: ['single-server or small-cluster Django deployment behind nginx/Apache', 'MySQL (default) or PostgreSQL via DATABASE_ENGINE', 'Redis for django-rq background job queues', 'optional LDAP/AD bind authentication and S3-compatible backup storage']
- **infra_forbidden**: ['multi-tenant SaaS hosting; Ralph is a single-tenant application (A03)', 'non-relational primary datastore']

## Technical plan
- **framework**: Django 4.2 (ralphng) with Django admin, Django REST Framework API and django-import-export
- **database**: MySQL by default; DATABASE_ENGINE allows PostgreSQL or SQLite
- **async**: django-rq over Redis for background transition jobs
- **auth**: Django auth plus optional django-auth-ldap; custom field-level and row-level permission predicates
- **frontend**: Django templates with js-asset pipeline; dc_view app for rack visualization
- **integrations**: external issue tracker via ticket_id, S3/boto3 storage, optional LDAP/AD
- `D01` Drive every asset-kind lifecycle through one configurable Transition engine keyed by (model, status field).
  - because: LCY-R01 and LCY-R09 make statuses data (choice rows) so NF05's single engine serves back-office, data-center, licence and domain lifecycles.
  - rejected: Per-model hardcoded state machines
  - accepted_loss: Every status change pays a transition-definition lookup; complex flows need data, not code.
  - revisit_when: If a lifecycle needs branching logic the declarative engine cannot express.
- `D02` Enforce authorization twice: Django model permissions gate the transition, composable predicates and field permissions gate rows and fields.
  - because: ACC-R02 through ACC-R05 with NF02/NF03 require server-side queryset and field enforcement, never UI-only hiding.
  - rejected: Hiding actions and fields only in templates
  - accepted_loss: Every queryset must compose permission predicates, adding per-request query cost.
  - revisit_when: If predicate composition becomes a measured bottleneck.
- `D03` Run heavy multi-asset transitions asynchronously through django-rq Job records polled by the client.
  - because: LCY-R07 and NF04 require background execution with per-object progress for bulk operations.
  - rejected: Synchronous-only multi-object transitions
  - accepted_loss: Operators must poll job status for large batches.
  - revisit_when: If job latency becomes user-visible in common flows.
- `D04` Resolve import foreign keys by human-readable names or unique identifiers (sn, barcode, hostname) via declarative widgets.
  - because: IMP-R02 and IMP-R03 let re-imports update existing records instead of duplicating them.
  - rejected: Raw database-id-only CSV columns
  - accepted_loss: Ambiguous names surface as per-row import errors.
  - revisit_when: If imports move to a typed REST API.

## Data model
- **RalphUser**: id, username, email, is_active, is_superuser, region_id, team_id
  - region_id -> Region (many-to-one)
  - team_id -> Team (many-to-one)
- **Region**: id, name
- **Team**: id, name
- **FieldPermission**: id, content_type, codename
- **VisibilityPredicate**: id, model, rules
- **Asset**: id, model_id, hostname, sn, barcode, niw, required_support, order_no, invoice_no, invoice_date, provider, depreciation_rate, force_depreciation, depreciation_end_date, buyout_date, property_of_id, budget_info_id, start_usage
  - model_id -> AssetModel (many-to-one)
  - property_of_id -> AssetHolder (many-to-one)
  - budget_info_id -> BudgetInfo (many-to-one)
- **AssetModel**: id, name, category_id, manufacturer_id, type
  - category_id -> Category (many-to-one)
  - manufacturer_id -> Manufacturer (many-to-one)
  - model_id -> Asset (one-to-many)
  - model_id -> BackOfficeAsset (one-to-many)
  - model_id -> DataCenterAsset (one-to-many)
  - model_id -> VirtualServer (one-to-many)
- **Category**: id, name, show_price, show_warranty_date, show_buyout_date, show_depreciation
- **Manufacturer**: id, name, kind_id
- **Service**: id, name
- **ServiceEnvironment**: id, name, service_id, profit_center_id, business_segment_id, region_id
  - service_id -> Service (many-to-one)
  - region_id -> Region (many-to-one)
- **AssetHolder**: id, name
- **BudgetInfo**: id, name
- **BackOfficeAsset**: id, model_id, hostname, sn, barcode, niw, status, user_id, owner_id, warehouse_id, office_infrastructure_id, loan_end_date, purchase_order, last_status_change, remarks
  - model_id -> AssetModel (many-to-one)
  - warehouse_id -> Warehouse (many-to-one)
  - office_infrastructure_id -> OfficeInfrastructure (many-to-one)
  - user_id -> RalphUser (many-to-one)
  - owner_id -> AssetHolder (many-to-one)
- **Warehouse**: id, name, stocktaking_enabled, stocktaking_tag_suffix, external_depot_id
- **OfficeInfrastructure**: id, name
- **DataCenter**: id, name, dc_type_id, address, description
  - data_center_id -> ServerRoom (one-to-many)
  - data_center_id -> RackModule (one-to-many)
- **ServerRoom**: id, name, data_center_id, description
  - data_center_id -> DataCenter (many-to-one)
  - server_room_id -> Rack (one-to-many)
- **Rack**: id, name, server_room_id, rack_module_id, u_height, orientation, description
  - server_room_id -> ServerRoom (many-to-one)
  - rack_module_id -> RackModule (many-to-one)
  - rack_id -> DataCenterAsset (one-to-many)
- **RackModule**: id, name, data_center_id, description
  - data_center_id -> DataCenter (many-to-one)
- **DataCenterAsset**: id, model_id, hostname, sn, barcode, status, rack_id, position, orientation, slot_no, parent_id, firmware_version, bios_version, delivery_date, production_year, source, vendor_contract_number, leasing_rate
  - model_id -> AssetModel (many-to-one)
  - rack_id -> Rack (many-to-one)
  - parent_id -> DataCenterAsset (many-to-one)
- **VirtualServer**: id, hostname, model_id, status
  - model_id -> AssetModel (many-to-one)
- **Cluster**: id, name, members
  - members -> DataCenterAsset (many-to-many)
- **Licence**: id, name, licence_type_id, software_id, number_of_licences, expiry_date, owner_id, provider, remarks, price, price_currency
  - licence_type_id -> LicenceType (many-to-one)
  - software_id -> Software (many-to-one)
  - owner_id -> AssetHolder (many-to-one)
  - licence_id -> LicenceUser (one-to-many)
- **LicenceUser**: id, licence_id, user_id
  - licence_id -> Licence (many-to-one)
  - user_id -> RalphUser (many-to-one)
- **Software**: id, name
- **LicenceType**: id, name
- **Support**: id, name, support_type_id, provider, number, expiry_date, price, price_currency
  - support_type_id -> SupportType (many-to-one)
- **SupportType**: id, name
- **Domain**: id, name, domain_type_id, domain_category_id, status, expiry_date, registrant_id, dns_provider_id
  - domain_id -> DomainContract (one-to-many)
- **DomainContract**: id, domain_id, provider, expiry_date
  - domain_id -> Domain (many-to-one)
- **TradeMark**: id, name, number, expiry_date
- **SSLCertificate**: id, name, expiry_date, provider
- **ImportResource**: id, model, fields, widgets
- **ImportBatch**: id, resource, status, results
  - resource -> ImportResource (many-to-one)
- **Transition**: id, name, model_content_type, model_field_name, source, target, is_active, is_async, order
  - transition_id -> TransitionAction (one-to-many)
  - transition_id -> TransitionCondition (one-to-many)
- **TransitionAction**: id, transition_id, action_type, form_fields
  - transition_id -> Transition (many-to-one)
- **TransitionCondition**: id, transition_id, model_field, expected_value
  - transition_id -> Transition (many-to-one)
- **TransitionsHistory**: id, transition_name, content_type, object_id, logged_user_id, source, target, actions, kwargs, date
  - logged_user_id -> RalphUser (many-to-one)
- **Job**: id, name, status, requester_id, content_type, object_ids
  - requester_id -> RalphUser (many-to-one)
- **Operation**: id, type_id, title, description, status_id, assignee_id, reporter_id, ticket_id, created_date, update_date, resolved_date, tags
  - type_id -> OperationType (many-to-one)
  - status_id -> OperationStatus (many-to-one)
  - assignee_id -> RalphUser (many-to-one)
  - reporter_id -> RalphUser (many-to-one)
  - operation_id -> OperationObject (one-to-many)
- **OperationType**: id, name, parent_id
  - parent_id -> OperationType (many-to-one)
- **OperationStatus**: id, name
- **OperationObject**: id, operation_id, content_type, object_id
  - operation_id -> Operation (many-to-one)

## Contracts
- Contract `transition-execution` [http] lifecycle -> assets -> back-office -> data-center -> entitlements (LCY-R01, LCY-R02, LCY-R03, LCY-R05, LCY-R08, LCY-R09, LCY-R11)
  - idempotency: Each execution writes one TransitionsHistory row inside a transaction (LCY-R05, LCY-R11)
- Contract `async-transition-jobs` [job] lifecycle -> RQ worker (LCY-R07)
  - idempotency: Job records track per-object progress; reruns skip completed objects (LCY-R07)
  - on_failure: django-rq retries failed jobs; the Job row keeps the final per-object status for polling (LCY-R07)
- Contract `bulk-import` [http] imports -> assets -> back-office -> data-center -> entitlements -> operations -> access (IMP-R01, IMP-R02, IMP-R03, IMP-R04, IMP-R07, IMP-R09)
  - idempotency: Rows resolving to existing records update them; per-row errors are collected, not fatal (IMP-R03, IMP-R07)
- Contract `operations-ticket-link` [http] operations -> Issue tracker (OPS-R02, OPS-R08)
  - idempotency: ticket_id is unique; the composed ticket URL is derived, not stored state (OPS-R02, OPS-R08)
- Contract `rest-api` [http] access -> API clients (ACC-R02, ACC-R06, ACC-R09)
  - idempotency: API calls re-check model permissions per request; superuser bypass is explicit (ACC-R02, ACC-R06)

---
Gate status: OK
