# Spec (generated; do not edit)

**farmOS is a web-based farm record-keeping platform where workers log activities, harvests and inputs against farm assets, plan work, and track material quantities and inventory.**  (size M)

**Users:** owner: Farm owner with full control over the farm organization and its records; manager: Manager role able to view, create, update and delete all farm entity records; worker: Field worker able to view all records and create or edit records within per-type grants; viewer: Read-only role able to view all records without create, update or delete rights; account_admin: Role administrator allowed to configure the account_admin role permissions; config_admin: Configuration administrator managing site and module configuration; integration: External API client acting through OAuth scopes mapped to farm roles

**Scope:** farm organization model with managed roles and per-type permission granularity; asset entities, asset types, archive and clone lifecycle, grouping, location and ownership; log records with pending/done/abandoned workflow attached to assets; plan and plan record lifecycle for scheduled farm work; quantity values, measures, units and derived asset inventory from log adjustments; CSV import/export, JSON API, notifications and comments as supporting capabilities

**Out of scope:** authentication provider details, password reset and session management; theme and UI layout specifics of the Quick and Timeline interfaces; migration tooling from farmOS 3.x and custom module development; sensor hardware integrations and weather data providers; billing, subscriptions and multi-currency financial reporting

## organization (ORG) - Farm organizations, managed roles and the permission granularity that governs who can view, create, update or delete farm records.
- **Farm**: id, name, archived, location_id
- **FarmRole**: id, name, config_access, entity_access
- **FarmMember**: user_id, role_id, status
- States Farm: active -> archived; archived -> active
- `ORG-R01` farmOS organizes records under Organization entities of type farm, and multiple farm organizations can coexist in one installation.
- `ORG-R02` Access is governed by managed roles viewer, worker, manager, account_admin, config_admin plus the farm owner, defined per installation.
- `ORG-R03` The manager role grants view, create, update and delete on all entity types without per-record ownership restrictions.
- `ORG-R04` The viewer role grants view on all entity types but no create, update or delete rights.
- `ORG-R05` The worker role grants view on all records and create, update or delete limited by per-entity-type grants, distinguishing own from any records.
- `ORG-R06` The account_admin role exists to configure account administration and its own permissions are editable through a dedicated access policy.
- `ORG-R07` Assets, logs, plans, plan records and quantities can be assigned to a farm organization through a farm field on the record.
- `ORG-R08` Cross-farm references are rejected by validation: logs must point to assets of the same farm and group or parent assignments cannot cross farms.
- `ORG-R09` Every save of a farm-controlled entity forces a new revision recording author and timestamp, giving a full audit trail.
- `ORG-R10` Organization, asset, plan and quantity records support archive and unarchive actions that toggle visibility without deleting data.
- `ORG-R11` Organization records support a clone action that duplicates a farm organization and its configuration.
- `ORG-R12` API clients authenticate through OAuth scopes mapped to the same managed roles, so role restrictions apply equally to API access.

**Stories:**
- `ORG-UC01` [P1] Farm owner invites a worker (ORG-R02, ORG-R05, ORG-R07)
  - Given a worker account, when assigned the worker role on a farm, then they can view all records but only modify records their grants allow
  - Given a viewer account, when any create or update is attempted, then it is denied
- `ORG-UC02` [P1] Manager oversees all farm records (ORG-R03)
  - Given manager role, when any asset, log, plan or quantity is created or edited, then the operation is allowed regardless of ownership
- `ORG-UC03` [P2] Admin duplicates a farm organization (ORG-R11, ORG-R10)
  - Given an existing farm, when clone is executed, then a new organization with the same configuration is created
- `ORG-UC04` [P2] Integration reads records via API (ORG-R12, ORG-R04)
  - Given an OAuth token with viewer scope, when the API lists records, then reads succeed and writes are rejected

## assets (AST) - Farm assets of every type, their archive lifecycle, grouping, geographic location, ownership and cloning.
- **Asset**: id, name, asset_type, archived, last_archived, parent_id, location_id, farm_id, owner_id
- **AssetType**: id, label, bundle
- **AssetLocation**: id, asset_id, geometry
- States Asset: active -> archived; archived -> active
- `AST-R01` Assets are typed by bundle plugin asset types including animal, plant, land, equipment, material, product, seed, sensor, structure, water, compost and group.
- `AST-R02` An asset has a required name and an optional farm assignment; archived assets keep their data and record a last_archived timestamp.
- `AST-R03` Archiving and unarchiving are reversible actions that toggle the archived flag rather than deleting the record.
- `AST-R04` An asset can be cloned through a dedicated action that creates a copy of the asset and its fields.
- `AST-R05` Assets can be grouped through group membership and parent references; circular group membership is rejected by validation.
- `AST-R06` An asset can be assigned a geographic location or geometry used for maps and spatial reports.
- `AST-R07` Assets carry owner references so records can be assigned to one or more responsible users.
- `AST-R08` Asset visibility and editing in lists is scoped so users see assets of farms they can access.
- `AST-R09` New asset bundles are declared as plugins and cannot be created ad hoc through the entity add form.

**Stories:**
- `AST-UC01` [P1] Worker registers a new animal asset (AST-R01, AST-R02, AST-R07)
  - Given animal asset type enabled, when a worker creates an asset with name and owner, then the asset is stored under the animal type
  - Given missing name, when creation is attempted, then validation rejects it
- `AST-UC02` [P1] Manager retires equipment by archiving (AST-R03, AST-R02)
  - Given active asset, when archive action runs, then archived flag is set and last_archived recorded
  - Given archived asset, when unarchive runs, then it returns to active
- `AST-UC03` [P2] Manager groups animals under a herd group (AST-R05, AST-R08)
  - Given a group asset and animal assets, when membership is assigned, then animals belong to the group
  - Given membership that would create a cycle, when saved, then validation rejects it
- `AST-UC04` [P3] Manager duplicates an asset configuration (AST-R04)
  - Given an existing asset, when clone runs, then a new asset with copied fields is created

## logs (LOG) - Log records that document events on farm assets, with a pending/done/abandoned status workflow and quantity adjustments.
- **Log**: id, log_type, timestamp, status, asset_id, farm_id, owner_id, notes
- **LogType**: id, label, bundle, workflow
- **LogAsset**: log_id, asset_id
- States Log: pending -> done | abandoned; done -> pending | abandoned; abandoned -> pending | done
- `LOG-R01` Logs record timestamped events against assets; shipped log types include activity, birth, harvest, input, lab_test, maintenance, medical, observation, seeding and transplanting.
- `LOG-R02` Every log has a status from the farm log workflow with states pending, done and abandoned.
- `LOG-R03` All status transitions are allowed between pending, done and abandoned, so records can be corrected or reopened.
- `LOG-R04` A log must reference an asset of the same farm organization; cross-farm asset assignment is rejected.
- `LOG-R05` A log records its own timestamp that determines ordering for inventory and timeline views.
- `LOG-R06` Logs can carry quantity records that adjust the asset inventory with reset, increment or decrement semantics.
- `LOG-R07` Logs support owner assignment so responsibility for a record can be tracked.
- `LOG-R08` Every save of a log creates a new revision preserving the audit history of changes.
- `LOG-R09` Log types are bundle plugins with their own fields, so different log kinds capture different data.

**Stories:**
- `LOG-UC01` [P1] Worker logs a harvest on a crop asset (LOG-R01, LOG-R04, LOG-R06)
  - Given a plant asset and harvest log type, when worker submits log with quantities, then log is stored and asset inventory adjusts
  - Given asset of another farm, when log is created, then it is rejected
- `LOG-UC02` [P1] Manager reopens a mistakenly completed log (LOG-R02, LOG-R03)
  - Given done log, when status moves to pending, then transition succeeds and revision is created
  - Given pending log, when marked abandoned, then status becomes abandoned
- `LOG-UC03` [P2] Worker reviews pending logs before closing day (LOG-R02, LOG-R08)
  - Given pending logs, when listing filtered by status, then only pending records are returned
- `LOG-UC04` [P2] Observer records field observation (LOG-R01, LOG-R09, LOG-R05)
  - Given observation log type with custom fields, when log is saved, then type-specific data is captured

## plans (PLN) - Plans that schedule farm work with a status workflow, plus plan records that associate plans with assets.
- **Plan**: id, name, status, archived, owner_id, farm_id
- **PlanType**: id, label, bundle
- **PlanRecord**: id, plan_id, asset_id
- States Plan: planning -> active | done | abandoned; active -> planning | done | abandoned; done -> planning | active | abandoned; abandoned -> planning | active | done
- `PLN-R01` A plan has a name, a status, an owner, an optional farm assignment and an archived flag.
- `PLN-R02` Plan status follows a workflow with states planning, active, done and abandoned.
- `PLN-R03` Every status transition is allowed between planning, active, done and abandoned so plans can be replanned or reopened.
- `PLN-R04` Plan records are relationship entities that associate a plan with assets it concerns.
- `PLN-R05` Plan records must reference assets of the same farm as the plan; cross-farm assignment is rejected.
- `PLN-R06` Plans can be archived and unarchived without deleting them.
- `PLN-R07` Every save of a plan or plan record creates a new revision for audit purposes.
- `PLN-R08` Plans support owner assignment so a responsible user is recorded on the plan.

**Stories:**
- `PLN-UC01` [P1] Manager creates a seasonal plan (PLN-R01, PLN-R02, PLN-R04)
  - Given plan type, when manager creates plan named for the season, then it starts in planning status
  - Given assets to cover, when plan records are added, then each links plan to asset
- `PLN-UC02` [P1] Manager activates plan when work begins (PLN-R02, PLN-R03)
  - Given planning plan, when transitioned to active, then status updates and revision is saved
  - Given active plan, when all work done, then it can move to done
- `PLN-UC03` [P2] Manager abandons an obsolete plan (PLN-R03, PLN-R06)
  - Given active plan no longer needed, when marked abandoned, then status reflects it and plan can be archived

## quantities (QTY) - Quantity values with measures and units, and the derived asset inventory computed from ordered log adjustments.
- **Quantity**: id, measure, value_numerator, value_denominator, units_id, label, asset_id, log_id
- **QuantityType**: id, label, bundle
- **InventoryAdjustment**: quantity_id, log_id, type
- `QTY-R01` A quantity has a measure chosen from a fixed list: count, length, weight, area, volume, time, temperature, pressure, water_content, value, rate, rating, ratio, probability and speed.
- `QTY-R02` Quantity values are stored as exact fractions with numerator and denominator to avoid floating-point rounding errors.
- `QTY-R03` Quantity units are taxonomy term references that are auto-created when a new unit label is entered.
- `QTY-R04` Shipped quantity types are bundles including standard and material, each carrying its own field definitions.
- `QTY-R05` Log quantities carry an inventory adjustment type of reset, increment or decrement applied to the asset.
- `QTY-R06` Asset inventory is the ordered sum of adjustments by log timestamp then log id, starting from the most recent reset when present.
- `QTY-R07` Inventory can be queried for a specific measure and units pair or summarized across all pairs of an asset.
- `QTY-R08` A quantity may carry a label describing what was measured, such as a product name or purpose.

**Stories:**
- `QTY-UC01` [P1] Worker records harvested weight on a log (QTY-R01, QTY-R02, QTY-R05)
  - Given harvest log, when quantity 12.5 kg is added, then inventory for weight measure increases by the exact fraction
  - Given measure not in the allowed list, when saved, then validation rejects it
- `QTY-UC02` [P1] Manager checks current stock of a material asset (QTY-R06, QTY-R07)
  - Given inputs and usages logged over time, when inventory is queried, then totals reflect increments minus decrements after latest reset
  - Given a reset adjustment, when inventory is computed, then earlier adjustments are excluded
- `QTY-UC03` [P2] Worker uses a new unit label (QTY-R03, QTY-R01)
  - Given unit label not yet existing, when quantity is saved, then a new unit term is auto-created

## exchange (EXC) - Data exchange and collaboration features: CSV and KML import/export, JSON API access, notifications via data streams, and comments.
- **DataStream**: id, type, conditions, deliveries
- **Comment**: id, entity_type, entity_id, author_id, body
- **CsvImport**: id, entity_type, file, status
- `EXC-R01` Entities can be exported to CSV and KML through dedicated action derivers for supported entity types.
- `EXC-R02` Entities can be imported from CSV files through import configuration that maps columns to fields.
- `EXC-R03` The JSON API exposes farm entities to authenticated clients and respects managed role permissions.
- `EXC-R04` Notifications are delivered through data streams that evaluate conditions such as numeric thresholds and send via channels like email.
- `EXC-R05` Entities support comments so users can attach discussion to records.
- `EXC-R06` Entity revisions created on every save provide the history consumed by exports and API consumers.

**Stories:**
- `EXC-UC01` [P2] Manager exports assets to CSV (EXC-R01, EXC-R06)
  - Given assets with fields, when CSV export runs, then a file with one row per asset is produced
- `EXC-UC02` [P2] Manager sets a low-inventory notification (EXC-R04)
  - Given data stream with numeric condition on inventory, when threshold is crossed, then an email delivery is triggered
- `EXC-UC03` [P3] Worker imports records from spreadsheet (EXC-R02, EXC-R03)
  - Given a valid CSV mapping, when import runs, then records are created respecting field validation

## Non-functional
- `NF01` Every save of a farm-controlled entity creates a new revision recording the author and timestamp, providing a complete audit trail.
- `NF02` Inventory totals are computed on read using exact fraction arithmetic over ordered log adjustments, avoiding floating-point drift.
- `NF03` Farm-scoped validation rejects cross-organization references between assets, logs, plans, groups and quantities.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream farmOS 4.x behavior at commit b2b2128dbcf81a34db40c80c84efca47e746b0fa on branch 4.x; the codebase is a Drupal 11 distribution and coverage is partial.
- `A02` Managed role permission details may be extended by modules via managed_role_permissions declarations; the spec covers the shipped role matrix.
- `A03` JSON:API availability and field exposure depend on enabled modules and OAuth configuration not fully enumerated here.

## Constraints
- **team**: farmOS open-source community with core maintainers
- **deadline**: na: community open-source project without fixed deadlines
- **budget_monthly**: na: open-source farm management; self-hosted by farms and organizations
- **infra_allowed**: ['single server or container running PHP/Drupal with MariaDB/MySQL', 'web server (Apache/nginx) serving Drupal', 'cron for Drupal cron and queued updates', 'optional Redis for cache and BigPipe', 'Node toolchain only for asset builds']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: PHP on Drupal 11 as the farmOS distribution
- **database**: MariaDB/MySQL through the Drupal database API
- **frontend**: Drupal twig templates plus React components for record forms
- **api**: JSON:API with OAuth2 scopes mapped to farm roles
- **jobs**: Drupal cron and queue workers for imports and data streams
- `D01` farmOS implemented as a Drupal distribution reusing core entity, field and permission APIs
  - because: the module ecosystem, update hooks and entity system provide assets, logs and plans without bespoke persistence
  - rejected: standalone PHP application
  - accepted_loss: tied to Drupal release cadence and APIs
  - revisit_when: a Drupal major version forces a platform migration
- `D02` Every save creates a revision recording author and timestamp
  - because: NF01 gives a complete audit trail for farm-controlled entities
  - rejected: mutable records without history
  - accepted_loss: storage grows with every edit
  - revisit_when: revision retention needs configurable pruning
- `D03` Inventory totals computed on read with exact fraction arithmetic
  - because: NF02 avoids floating-point drift in material quantities
  - rejected: stored float totals updated on each adjustment
  - accepted_loss: read-time computation cost grows with log volume
  - revisit_when: quantity history outgrows read-time aggregation
- `D04` Farm-scoped validation rejects cross-organization references
  - because: NF03 keeps each farm's assets, logs, plans and quantities isolated
  - rejected: global entity references across farms
  - accepted_loss: every reference must resolve within the same farm
  - revisit_when: inter-farm sharing becomes a requirement

## Data model
- **Farm**: id: uuid, name: string, archived: bool, location_id: uuid
  - farm_id -> Asset (one-to-many)
  - farm_id -> Log (one-to-many)
  - farm_id -> Plan (one-to-many)
  - farm_id -> FarmMember (one-to-many)
- **FarmRole**: id: uuid, name: string, config_access: json, entity_access: json
  - role_id -> FarmMember (one-to-many)
- **FarmMember**: user_id: uuid, role_id: uuid FK FarmRole, status: enum
  - role_id -> FarmRole (many-to-one)
  - farm_id -> Farm (many-to-one)
- **Asset**: id: uuid, name: string, asset_type: string, archived: bool, last_archived: datetime, parent_id: uuid FK Asset, location_id: uuid, farm_id: uuid FK Farm, owner_id: uuid
  - farm_id -> Farm (many-to-one)
  - parent_id -> Asset (many-to-one)
  - asset_type -> AssetType (many-to-one)
  - asset_id -> AssetLocation (one-to-many)
  - asset_id -> Log (one-to-many)
  - asset_id -> PlanRecord (one-to-many)
  - asset_id -> Quantity (one-to-many)
- **AssetType**: id: uuid, label: string, bundle: string
  - asset_type -> Asset (one-to-many)
- **AssetLocation**: id: uuid, asset_id: uuid FK Asset, geometry: json
  - asset_id -> Asset (many-to-one)
- **Log**: id: uuid, log_type: string FK LogType, timestamp: datetime, status: enum, asset_id: uuid FK Asset, farm_id: uuid FK Farm, owner_id: uuid, notes: text
  - farm_id -> Farm (many-to-one)
  - asset_id -> Asset (many-to-one)
  - log_type -> LogType (many-to-one)
  - log_id -> LogAsset (one-to-many)
  - log_id -> Quantity (one-to-many)
  - log_id -> InventoryAdjustment (one-to-many)
- **LogType**: id: uuid, label: string, bundle: string, workflow: json
  - log_type -> Log (one-to-many)
- **LogAsset**: log_id: uuid FK Log, asset_id: uuid FK Asset
  - log_id -> Log (many-to-one)
  - asset_id -> Asset (many-to-one)
- **Plan**: id: uuid, name: string, status: enum, archived: bool, owner_id: uuid, farm_id: uuid FK Farm
  - farm_id -> Farm (many-to-one)
  - plan_id -> PlanRecord (one-to-many)
- **PlanType**: id: uuid, label: string, bundle: string
  - bundle -> Plan (one-to-many)
- **PlanRecord**: id: uuid, plan_id: uuid FK Plan, asset_id: uuid FK Asset
  - plan_id -> Plan (many-to-one)
  - asset_id -> Asset (many-to-one)
- **Quantity**: id: uuid, measure: string, value_numerator: int, value_denominator: int, units_id: uuid, label: string, asset_id: uuid FK Asset, log_id: uuid FK Log
  - asset_id -> Asset (many-to-one)
  - log_id -> Log (many-to-one)
  - units_id -> QuantityType (many-to-one)
  - quantity_id -> InventoryAdjustment (one-to-many)
- **QuantityType**: id: uuid, label: string, bundle: string
  - units_id -> Quantity (one-to-many)
- **InventoryAdjustment**: quantity_id: uuid FK Quantity, log_id: uuid FK Log, type: enum
  - quantity_id -> Quantity (many-to-one)
  - log_id -> Log (many-to-one)
- **DataStream**: id: uuid, type: string, conditions: json, deliveries: json
- **Comment**: id: uuid, entity_type: string, entity_id: uuid, author_id: uuid, body: text
- **CsvImport**: id: uuid, entity_type: string, file: string, status: enum

## Contracts
- Contract `asset_jsonapi` [http] assets -> farmOS web client -> JSON:API client (AST-R01, AST-R02, AST-R03, AST-R04, AST-R05)
  - idempotency: JSON:API writes create revisions (NF01); repeated PATCH converges to the same field values
- Contract `log_jsonapi` [http] logs -> farmOS web client -> JSON:API client (LOG-R01, LOG-R02, LOG-R03, LOG-R04, LOG-R05)
  - idempotency: log transitions follow the workflow states; revising a done log creates a new revision
- Contract `quantity_jsonapi` [http] quantities -> farmOS web client -> JSON:API client (QTY-R01, QTY-R02, QTY-R03, QTY-R04, QTY-R05)
  - idempotency: quantity writes are validated fractions; totals are recomputed on read (NF02)
- Contract `plan_jsonapi` [http] plans -> farmOS web client -> JSON:API client (PLN-R01, PLN-R02, PLN-R03, PLN-R04)
  - idempotency: plan records link assets within the same farm only (NF03)
- Contract `oauth_scope_api` [http] organization -> External API client (ORG-R01, ORG-R02, ORG-R03, ORG-R04, ORG-R05)
  - idempotency: OAuth tokens map to farm roles; scope checks deny out-of-role entity access
- Contract `csv_import_job` [job] exchange -> assets -> logs -> quantities (EXC-R01, EXC-R02, EXC-R03, EXC-R04, EXC-R05)
  - idempotency: each import row is applied once; re-running the same file is rejected by file hash
  - on_failure: failed imports are marked failed and rolled back; no partial records persist
- Contract `data_stream_delivery_job` [job] exchange -> External API client (EXC-R06)
  - idempotency: each delivery carries the entity revision id so receivers can deduplicate
  - on_failure: failed deliveries retry with backoff; the entity change is already committed

---
Gate status: OK
