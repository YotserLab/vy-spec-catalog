# Spec (generated; do not edit)

**LiteFarm is a not-for-profit farm management platform where farmers record fields, crops, tasks, harvests, livestock and finances, with support for offline field work and citizen-science data sharing.**  (size L)

**Users:** owner: Farm owner with full administrative rights over the farm, members and records; manager: Farm manager able to manage members, tasks, crops, animals and finances; worker: Field worker assigned tasks and recording work with wage tracking; worker_without_account: Pseudo role for workers tracked without a user account; extension_officer: Agricultural extension officer with elevated advisory permissions; integration: External client consuming the REST API within farm-scoped permissions

**Scope:** farm entities with members, roles, units, currency, locations and fields with organic status; task lifecycle including completion, recompletion, abandonment, wages and notifications; crop catalog, varieties, planting and harvest records, yields and management plans; livestock animals, groups, batches, movements and related tasks; farm expenses, sales, products, prices and revenue types; notifications, offline event logging, surveys and certifications

**Out of scope:** user authentication internals (passwords, tokens, OAuth provider details); webapp UI components, maps rendering and offline client storage internals; weather provider integrations and sensor hardware protocols; market directory partner administration and certification workflow details; payment processing for subscriptions or in-app purchases

## farm-access (FMR) - Farm records, membership with roles and permissions, locations and fields with organic status tracking.
- **Farm**: id, farm_name, address, country_id, owner_operated, grid_points, units, currency, utc_offset, sandbox_farm
- **UserFarm**: user_id, farm_id, role_id, status, wage, consent_version, has_consent
- **FarmRole**: role_id, role
- **Location**: location_id, farm_id, name, notes
- **Field**: location_id, organic_status, transition_date, station_id
- **FarmPermission**: permission_id, name, description
- States UserFarm: Invited -> Active | Inactive; Active -> Inactive; Inactive -> Active
- `FMR-R01` A farm stores name, address, country, operator flag, map grid points, unit system, currency code, UTC offset and sandbox flag.
- `FMR-R02` Farm unit system is either metric or imperial and the farm also fixes a currency code and date display format.
- `FMR-R03` Membership links a user to a farm with a role and a status of Invited, Active or Inactive.
- `FMR-R04` Defined roles are Owner, Manager, Worker, Worker Without Account and Extension Officer, each mapped to a permission set.
- `FMR-R05` Permissions are named actions such as add, edit, delete and get per resource, granted to roles through a join table.
- `FMR-R06` Only Active members can be assigned or act on farm work; invited members must accept before becoming Active.
- `FMR-R07` Each member may carry a wage of hourly or annual type used to compute task payouts.
- `FMR-R08` Locations are named places within a farm and fields extend locations with an organic status of Non-Organic, Transitional or Organic.
- `FMR-R09` A field's organic transition is recorded with a transition date and an organic history trail.
- `FMR-R10` Members must record consent with a consent version before full participation; consent state is tracked per member.
- `FMR-R11` Every model is soft-deleted through a deleted flag and stamps creator, updater and timestamps.
- `FMR-R12` Sandbox farms are flagged so test data is distinguishable from production farms.

**Stories:**
- `FMR-UC01` [P1] Owner adds a worker to the farm (FMR-R03, FMR-R04, FMR-R06)
  - Given an owner, when a worker is invited with role Worker, then membership is created with status Invited until accepted
  - Given an inactive member, when work is assigned, then the member cannot act until reactivated
- `FMR-UC02` [P1] Manager configures farm units and currency (FMR-R01, FMR-R02)
  - Given a farm, when unit system and currency are set, then all quantities and prices render in those units
- `FMR-UC03` [P2] Farmer marks a field as transitional organic (FMR-R08, FMR-R09)
  - Given a field, when organic status becomes Transitional with transition date, then history records the change
- `FMR-UC04` [P2] Owner sets worker wage (FMR-R07, FMR-R03)
  - Given a member, when hourly wage is stored on membership, then completed tasks compute payout from it

## tasks (TSK) - Farm tasks with typed detail records, assignment, completion, recompletion, abandonment, wage capture and notifications.
- **Task**: task_id, task_type_id, due_date, owner_user_id, assignee_user_id, complete_date, abandon_date, abandonment_reason, happiness, duration, wage_at_moment, override_hourly_wage, revision_date, revised_by_user_id
- **TaskType**: task_type_id, task_name, farm_id, task_translation_key
- **TaskLocation**: task_id, location_id
- **TaskNotification**: recipient_id, sender_id, task_id, type
- States Task: open -> completed; open -> abandoned; completed -> reopened; abandoned -> open
- `TSK-R01` A task requires a type, due date and owner; task types include Planting, Harvesting, Weeding, Scouting, Irrigation, Field Work, Pest Control, Soil Amendment, Cleaning, Transport and others.
- `TSK-R02` Each task type maps to a typed detail table such as planting_task, harvest_task, irrigation_task or field_work_task holding type-specific fields.
- `TSK-R03` A task can be assigned to an assignee user and a wage snapshot is captured at assignment or completion time.
- `TSK-R04` Completing a task sets complete_date, duration, happiness rating and completion notes inside a transaction that also updates related entities and management plan dates.
- `TSK-R05` Only the assignee or an authorized user may complete a task; unauthorized completion is rejected with a permission error.
- `TSK-R06` A completed task can be recompleted, which stamps revision_date and revised_by_user_id and replaces detail records such as harvest uses.
- `TSK-R07` An abandoned task records abandon_date, a required abandonment reason from a fixed list, optional other reason text and notes.
- `TSK-R08` Abandonment reasons are OTHER, CROP_FAILURE, LABOUR_ISSUE, MARKET_PROBLEM, WEATHER, MACHINERY_ISSUE, SCHEDULING_ISSUE and NO_ANIMALS.
- `TSK-R09` An already abandoned task cannot be completed, and completion of a deleted task is rejected.
- `TSK-R10` Completing or abandoning a task notifies the assignee through task notifications.
- `TSK-R11` Task completion can update the current location of linked animals, animal batches or fields based on the latest completed task of that type.
- `TSK-R12` Tasks support attachments to locations, crops, animals and animal batches through relationship records.
- `TSK-R13` Wage at completion uses the member's stored wage unless override_hourly_wage is set with an explicit wage_at_moment.

**Stories:**
- `TSK-UC01` [P1] Worker completes an assigned harvest task (TSK-R04, TSK-R05, TSK-R10)
  - Given task assigned to worker, when worker submits completion with duration and harvest uses, then task gets complete_date and notification is sent
  - Given task assigned to another worker, when a different worker tries to complete it, then it is rejected
- `TSK-UC02` [P1] Manager abandons a task that cannot be done (TSK-R07, TSK-R08, TSK-R09)
  - Given open task, when manager abandons with WEATHER reason, then abandon_date and reason are stored
  - Given abandoned task, when completion is attempted, then it is rejected
- `TSK-UC03` [P2] Worker recompletes a task with corrections (TSK-R06, TSK-R04)
  - Given completed task, when recompleted with new harvest uses, then revision fields are stamped and old detail rows replaced
- `TSK-UC04` [P2] Manager tracks worker payout (TSK-R03, TSK-R13)
  - Given member hourly wage, when task completes, then wage_at_moment reflects member wage unless override is set

## crops (CRP) - Crop catalog and varieties with agronomic data, plus planting, harvest and yield records tied to farm locations.
- **Crop**: crop_id, crop_common_name, crop_variety, crop_genus, crop_specie, crop_group, nutrients, kc_values, user_added, reviewed
- **CropVariety**: crop_variety_id, crop_id, crop_variety_name, organic, treated, genetically_engineered, supplier
- **PlantingRecord**: task_id, crop_id, variety, location_id, seeding_date, plant_date, germination_date
- **HarvestRecord**: task_id, harvest_date, quantity, units
- **Yield**: yield_id, crop_id, quantity_kg_per_m2, date
- **ManagementPlan**: plan_id, name, start_date, tasks
- `CRP-R01` The crop catalog stores common name, variety, genus, specie, group, nutrient composition, rooting depth and crop coefficient values.
- `CRP-R02` Crops can be user-added and carry a reviewed flag distinguishing curated catalog entries from farmer contributions.
- `CRP-R03` Crop varieties belong to a crop and record name, supplier, organic flag, treated status and genetically-engineered status.
- `CRP-R04` Planting and seeding are recorded through typed tasks that capture seeding, germination, transplant and plant dates per location.
- `CRP-R05` Harvest is recorded through harvest tasks capturing date, quantity and units, with harvest uses describing what the produce was used for.
- `CRP-R06` Yield records store kilograms per square meter per crop with a measurement date for productivity analysis.
- `CRP-R07` Management plans group scheduled tasks for a crop or field and their start date can shift when linked tasks complete.
- `CRP-R08` Crop-related records are scoped to the farm and cannot reference crops or locations of another farm.
- `CRP-R09` Users can search the shared crop catalog and add custom crops and varieties to their farm.
- `CRP-R10` Nutrient and irrigation coefficients on crops feed decision-support calculations such as fertilizer and water prescriptions.

**Stories:**
- `CRP-UC01` [P1] Farmer plants a new crop on a field (CRP-R04, CRP-R03, CRP-R08)
  - Given a field and crop variety, when planting task completes with seeding and plant dates, then the record is stored against the location
  - Given another farm's location, when referenced, then it is rejected
- `CRP-UC02` [P1] Farmer records harvest quantity (CRP-R05, CRP-R06)
  - Given harvest task, when completed with quantity and harvest uses, then yield and usage records are stored
  - Given yield entry, when saved, then kg/m2 value is stored for the crop
- `CRP-UC03` [P2] Farmer adds a custom crop variety (CRP-R03, CRP-R09)
  - Given catalog lacks the variety, when farmer adds it with organic flag, then a farm-scoped variety is created
- `CRP-UC04` [P2] Manager plans seasonal crop schedule (CRP-R07, CRP-R04)
  - Given management plan with tasks, when a linked task completes, then plan start date can be patched accordingly

## livestock (ANM) - Animal records, identity and grouping, batches with sex and use details, movements and animal-related tasks.
- **Animal**: animal_id, name, internal_identifier, animal_group_id, animal_batch_id, location_id, sex, breed, type
- **AnimalGroup**: animal_group_id, name, farm_id
- **AnimalBatch**: animal_batch_id, name, quantity, default_type_id, custom_type_id, default_breed_id, custom_breed_id, organic_status
- **AnimalMovement**: task_id, animal_id, from_location_id, to_location_id, purpose
- **AnimalSale**: animal_sale_id, sale_id, animal_id, animal_batch_id, price
- `ANM-R01` Individual animals record name, internal identifier, sex, breed or type references, group, batch and current location.
- `ANM-R02` Animal groups organize animals into named herds or pastures within a farm.
- `ANM-R03` Animal batches represent groups of animals counted in quantity with default or custom type and breed references.
- `ANM-R04` Batches can carry sex details and use relationships describing how the animals are used.
- `ANM-R05` Animal movement is recorded through movement tasks that track purpose and change the animal or batch location.
- `ANM-R06` Completing an animal-related task updates the current location of linked animals and batches based on the most recent completed task.
- `ANM-R07` Animals and batches can be linked to sales records recording price per animal or batch.
- `ANM-R08` Animal identifiers can carry colors and types to support visual or regulatory identification.
- `ANM-R09` Animal records are soft-deleted and scoped to the farm like all other records.
- `ANM-R10` Custom animal breeds and types let farms extend the default catalogs with their own entries.

**Stories:**
- `ANM-UC01` [P1] Worker moves animals between pastures (ANM-R05, ANM-R06)
  - Given animals at location A, when movement task completes to location B, then animal location updates to B
  - Given batch moved, when location queried, then batch reflects latest completed movement
- `ANM-UC02` [P1] Manager registers a new animal batch (ANM-R03, ANM-R04)
  - Given batch of 20 layers, when created with type and sex details, then batch and sex breakdown are stored
- `ANM-UC03` [P2] Manager records sale of animals (ANM-R07)
  - Given sale record, when animal or batch sale lines are added with price, then revenue is linked to the sale
- `ANM-UC04` [P2] Farmer tags animal with identifier color (ANM-R08, ANM-R01)
  - Given animal, when identifier color and type are assigned, then the tag is stored on the record

## finance (FIN) - Farm financial records: expenses with types, sales with revenue types and prices, products and linked crop or animal lines.
- **FarmExpense**: farm_expense_id, expense_date, value, note, expense_type_id, farm_id
- **ExpenseType**: expense_type_id, expense_type_name, expense_type_category
- **Sale**: sale_id, customer_name, sale_date, value, note, revenue_type_id, farm_id
- **RevenueType**: revenue_type_id, revenue_type_name
- **Product**: product_id, product_name, unit, sku, price
- **CropVarietySale**: crop_variety_sale_id, sale_id, crop_variety_id, quantity, price
- **AnimalSale**: animal_sale_id, sale_id, animal_id, animal_batch_id, price
- `FIN-R01` A farm expense requires expense date, value, note, expense type and farm; expenses can link to crops, varieties and animals.
- `FIN-R02` Expense types are categorized so spending can be grouped by kind such as inputs, labor or equipment.
- `FIN-R03` A sale requires customer name, sale date, revenue type and farm, with optional value and note.
- `FIN-R04` Revenue types categorize income sources such as produce sales, livestock sales or services.
- `FIN-R05` Sale line items link crop varieties and animals or batches with quantity and unit price.
- `FIN-R06` Products catalog items with name, unit, SKU and price that can be sold through sale records.
- `FIN-R07` Prices can be recorded per product, crop variety or market to support price tracking over time.
- `FIN-R08` Financial records are scoped to the farm and respect the farm's configured currency and units.
- `FIN-R09` Expenses and sales are soft-deleted rather than destroyed, preserving referential history.

**Stories:**
- `FIN-UC01` [P1] Manager records a produce sale (FIN-R03, FIN-R05, FIN-R06)
  - Given a customer order, when sale is created with crop variety lines and prices, then sale and line items are stored
  - Given missing customer name or revenue type, when saved, then validation rejects it
- `FIN-UC02` [P1] Manager logs a fertilizer expense (FIN-R01, FIN-R02)
  - Given expense of 200 for fertilizer, when recorded with type and date, then expense is stored and categorized
- `FIN-UC03` [P2] Manager tracks price history of a product (FIN-R07, FIN-R06)
  - Given a product, when price entries are added over time, then price history is available for comparison

## engagement (ENG) - User engagement features: in-app notifications with preferences, offline event telemetry, surveys, certifications and weather lookups.
- **NotificationUser**: notification_id, user_id, farm_id, task_id, type, read_at
- **UserLog**: log_id, user_id, action, farm_id, created_at
- **OfflineEventLog**: id, session_id, event_name, event_at, went_online_at, status_code, url, app_version
- **UserNotificationSetting**: alert_weather, alert_worker_finish, alert_action_after_scouting, alert_before_planned_date, alert_pest
- **SurveyResponse**: survey_response_id, farm_id, survey_version, project_id, responses
- **Certification**: certification_id, farm_id, certification_system, status
- `ENG-R01` Task completion, abandonment, deletion and reassignment send typed notifications to the assignee or relevant users.
- `ENG-R02` Users hold per-alert notification settings for weather, worker finish, post-scouting action, pre-due-date and pest alerts.
- `ENG-R03` User activity is recorded in a user log capturing actions performed within the farm context.
- `ENG-R04` Offline clients upload batches of queued events identified by session UUID with event name, timestamp and optional sync time.
- `ENG-R05` Offline event telemetry records device, browser, OS, network and app version context for diagnostics.
- `ENG-R06` Surveys can be answered per farm with a survey version and project identifier, and drafts can be saved before submission.
- `ENG-R07` Farms can hold certification records tied to a certification system for organic or sustainability claims.
- `ENG-R08` Weather lookups are served per farm location to support alerts and planning.
- `ENG-R09` Engagement records are farm-scoped and respect the same soft-delete and audit conventions as other models.

**Stories:**
- `ENG-UC01` [P1] Worker receives task completion notification (ENG-R01, ENG-R02)
  - Given assignee with notifications enabled, when another user completes their task, then a notification record is created
  - Given user disabled an alert type, when the triggering event occurs, then that alert is not sent
- `ENG-UC02` [P2] Field worker syncs offline events (ENG-R04, ENG-R05)
  - Given offline session events, when uploaded, then each event stores name, timestamp, device and network context
- `ENG-UC03` [P3] Farmer completes a survey (ENG-R06)
  - Given survey version, when responses are submitted for the farm, then the response is stored with project and version metadata

## Non-functional
- `NF01` All models use soft delete via a deleted flag and stamp created_by_user_id, updated_by_user_id and timestamps on insert and update.
- `NF02` Task completion runs inside a database transaction that updates the task, related entities and management plan dates atomically.
- `NF03` Farm-scoped data is filtered by farm_id on every query so records never leak across farms.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream LiteFarm behavior at commit 6c33fad61cd0d6d54740ab5bf488ce43f29a0a8e on branch integration; coverage is partial and focused on the Node API.
- `A02` Permission enforcement uses a role-permissions table seeded by migrations; exact permission matrices evolve across releases.
- `A03` Offline-first behavior assumes the webapp queues mutations and replays them; server-side handling of offline_event_log is telemetry only.

## Constraints
- **team**: LiteFarmOrg open-source community with BDI/Curtin University contributors
- **deadline**: na: volunteer-driven open-source project with continuous releases
- **budget_monthly**: na: self-hosted open-source deployment; no hosted billing tier in the extracted scope
- **infra_allowed**: ['Node.js Express API', 'React webapp', 'PostgreSQL via Knex', 'Redis-backed Bull job queues', 'MinIO/S3 object storage', 'imaginary image-processing sidecar', 'Docker Compose']
- **infra_forbidden**: ['hosted-only managed database as sole persistence', 'external SaaS message broker as core dependency']

## Technical plan
- **backend**: Node.js Express REST API with Knex query builder (packages/api)
- **database**: PostgreSQL 13 reached through Knex migrations and seeds
- **jobs**: Bull queues on Redis plus node-cron scheduled jobs for notifications and reminders
- **storage**: MinIO/S3-compatible object storage with an imaginary image-processing sidecar
- **frontend**: React webapp (packages/webapp) with offline-first queued mutations
- **deploy**: Docker Compose bundles (api, webapp, postgres, redis, minio, imaginary)
- `D01` Asynchronous work (notifications, scheduled reminders, offline-event processing) runs on Bull queues backed by Redis
  - because: field workloads are intermittent; durable retries keep farm operations reliable without blocking requests (ENG-R01, TSK-R05)
  - rejected: in-process timers and fire-and-forget promises
  - accepted_loss: Redis becomes a hard runtime dependency for the API
  - revisit_when: queue throughput outgrows a single Redis instance
- `D02` Every farm-scoped row carries farm_id and queries filter on it directly
  - because: multi-farm isolation must hold at the data layer, not only in permission checks (NF03, FMR-R01)
  - rejected: join-based scoping through user_farm lookups on every query
  - accepted_loss: every query must remember the farm filter
  - revisit_when: PostgreSQL row-level security replaces application scoping
- `D03` Offline mutations are queued client-side and replayed through the REST API
  - because: field workers operate without connectivity; the server treats offline_event_log as telemetry only (A03, ENG-R07)
  - rejected: server-side offline merge or CRDT conflict resolution
  - accepted_loss: conflict ordering relies on client replay order
  - revisit_when: replay conflicts become user-visible data loss
- `D04` All models use soft delete via a deleted flag with actor and timestamp stamps
  - because: farm records are auditable and recovery must not depend on backups (NF01)
  - rejected: hard deletes with database-level cascade
  - accepted_loss: storage grows with deleted rows
  - revisit_when: retention or privacy rules require physical deletion

## Data model
- **Farm**: id, farm_name, address, country_id, owner_operated, grid_points, units, currency, utc_offset, sandbox_farm
  - farm_id -> UserFarm (one-to-many)
  - farm_id -> Location (one-to-many)
  - farm_id -> FarmExpense (one-to-many)
  - farm_id -> Sale (one-to-many)
  - farm_id -> TaskType (one-to-many)
  - farm_id -> AnimalGroup (one-to-many)
  - farm_id -> NotificationUser (one-to-many)
  - farm_id -> UserLog (one-to-many)
  - farm_id -> SurveyResponse (one-to-many)
  - farm_id -> Certification (one-to-many)
- **UserFarm**: user_id, farm_id, role_id, status, wage, consent_version, has_consent
  - farm_id -> Farm (many-to-one)
  - role_id -> FarmRole (many-to-one)
- **FarmRole**: role_id, role
  - role_id -> FarmPermission (one-to-many)
- **FarmPermission**: permission_id, name, description
- **Location**: location_id, farm_id, name, notes
  - farm_id -> Farm (many-to-one)
  - location_id -> Field (one-to-many)
  - location_id -> TaskLocation (one-to-many)
  - location_id -> Animal (one-to-many)
  - location_id -> PlantingRecord (one-to-many)
- **Field**: location_id, organic_status, transition_date, station_id
  - location_id -> Location (many-to-one)
- **Task**: task_id, task_type_id, due_date, owner_user_id, assignee_user_id, complete_date, abandon_date, abandonment_reason, happiness, duration, wage_at_moment, override_hourly_wage, revision_date, revised_by_user_id
  - task_type_id -> TaskType (many-to-one)
  - task_id -> TaskLocation (one-to-many)
  - task_id -> TaskNotification (one-to-many)
  - task_id -> PlantingRecord (one-to-many)
  - task_id -> HarvestRecord (one-to-many)
  - task_id -> AnimalMovement (one-to-many)
  - task_id -> NotificationUser (one-to-many)
- **TaskType**: task_type_id, task_name, farm_id, task_translation_key
  - farm_id -> Farm (many-to-one)
  - task_type_id -> Task (one-to-many)
- **TaskLocation**: task_id, location_id
  - task_id -> Task (many-to-one)
  - location_id -> Location (many-to-one)
- **TaskNotification**: recipient_id, sender_id, task_id, type
  - task_id -> Task (many-to-one)
- **Crop**: crop_id, crop_common_name, crop_variety, crop_genus, crop_specie, crop_group, nutrients, kc_values, user_added, reviewed
  - crop_id -> CropVariety (one-to-many)
  - crop_id -> Yield (one-to-many)
  - crop_id -> PlantingRecord (one-to-many)
- **CropVariety**: crop_variety_id, crop_id, crop_variety_name, organic, treated, genetically_engineered, supplier
  - crop_id -> Crop (many-to-one)
  - crop_variety_id -> CropVarietySale (one-to-many)
- **PlantingRecord**: task_id, crop_id, variety, location_id, seeding_date, plant_date, germination_date
  - task_id -> Task (many-to-one)
  - crop_id -> Crop (many-to-one)
  - location_id -> Location (many-to-one)
- **HarvestRecord**: task_id, harvest_date, quantity, units
  - task_id -> Task (many-to-one)
- **Yield**: yield_id, crop_id, quantity_kg_per_m2, date
  - crop_id -> Crop (many-to-one)
- **ManagementPlan**: plan_id, name, start_date, tasks
  - tasks -> Task (many-to-many)
- **Animal**: animal_id, name, internal_identifier, animal_group_id, animal_batch_id, location_id, sex, breed, type
  - animal_group_id -> AnimalGroup (many-to-one)
  - animal_batch_id -> AnimalBatch (many-to-one)
  - location_id -> Location (many-to-one)
  - animal_id -> AnimalMovement (one-to-many)
  - animal_id -> AnimalSale (one-to-many)
- **AnimalGroup**: animal_group_id, name, farm_id
  - farm_id -> Farm (many-to-one)
  - animal_group_id -> Animal (one-to-many)
- **AnimalBatch**: animal_batch_id, name, quantity, default_type_id, custom_type_id, default_breed_id, custom_breed_id, organic_status
  - animal_batch_id -> Animal (one-to-many)
  - animal_batch_id -> AnimalSale (one-to-many)
- **AnimalMovement**: task_id, animal_id, from_location_id, to_location_id, purpose
  - task_id -> Task (many-to-one)
  - animal_id -> Animal (many-to-one)
  - from_location_id -> Location (many-to-one)
  - to_location_id -> Location (many-to-one)
- **AnimalSale**: animal_sale_id, sale_id, animal_id, animal_batch_id, price
  - sale_id -> Sale (many-to-one)
  - animal_id -> Animal (many-to-one)
  - animal_batch_id -> AnimalBatch (many-to-one)
- **FarmExpense**: farm_expense_id, expense_date, value, note, expense_type_id, farm_id
  - expense_type_id -> ExpenseType (many-to-one)
  - farm_id -> Farm (many-to-one)
- **ExpenseType**: expense_type_id, expense_type_name, expense_type_category
  - expense_type_id -> FarmExpense (one-to-many)
- **Sale**: sale_id, customer_name, sale_date, value, note, revenue_type_id, farm_id
  - revenue_type_id -> RevenueType (many-to-one)
  - farm_id -> Farm (many-to-one)
  - sale_id -> CropVarietySale (one-to-many)
  - sale_id -> AnimalSale (one-to-many)
- **RevenueType**: revenue_type_id, revenue_type_name
  - revenue_type_id -> Sale (one-to-many)
- **Product**: product_id, product_name, unit, sku, price
- **CropVarietySale**: crop_variety_sale_id, sale_id, crop_variety_id, quantity, price
  - sale_id -> Sale (many-to-one)
  - crop_variety_id -> CropVariety (many-to-one)
- **NotificationUser**: notification_id, user_id, farm_id, task_id, type, read_at
  - farm_id -> Farm (many-to-one)
  - task_id -> Task (many-to-one)
- **UserLog**: log_id, user_id, action, farm_id, created_at
  - farm_id -> Farm (many-to-one)
- **OfflineEventLog**: id, session_id, event_name, event_at, went_online_at, status_code, url, app_version
- **UserNotificationSetting**: alert_weather, alert_worker_finish, alert_action_after_scouting, alert_before_planned_date, alert_pest
- **SurveyResponse**: survey_response_id, farm_id, survey_version, project_id, responses
  - farm_id -> Farm (many-to-one)
- **Certification**: certification_id, farm_id, certification_system, status
  - farm_id -> Farm (many-to-one)

## Contracts
- Contract `rest_api` [http] farm-access -> integration_client -> webapp (FMR-R01, FMR-R04, FMR-R08, FMR-R11)
  - idempotency: REST verbs are safe to retry; farm scoping is enforced per request (NF03, FMR-R01)
- Contract `offline_event_ingestion` [http] webapp -> engagement (ENG-R01, ENG-R07, ENG-R08)
  - idempotency: each offline event carries a session_id and event_at so replays are deduplicated (ENG-R07)
- Contract `task_jobs` [job] tasks -> engagement (TSK-R05, TSK-R08, TSK-R13, ENG-R02, ENG-R03)
  - idempotency: job payloads carry task_id and a deterministic type so retries recompute the same notification (TSK-R05, ENG-R02)
  - on_failure: failed jobs are retried by Bull with backoff and dead-lettered for operator inspection (TSK-R13)
- Contract `image_processing` [job] farm-access -> image_processor (FMR-R09, FMR-R10)
  - idempotency: uploads are keyed by farm and content hash so reprocessing is idempotent (FMR-R09)
  - on_failure: processing failures leave the upload marked failed without blocking the farm record (FMR-R10)

---
Gate status: OK
