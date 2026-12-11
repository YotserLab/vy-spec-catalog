# Spec (generated; do not edit)

**IT asset management system tracking hardware, licenses and stock through checkout/checkin, acceptance, audits and depreciation under granular permissions and multi-company tenancy.**  (size M)

**Users:** superuser: User whose JSON permissions grant superuser, bypassing every permission check and company scope; admin: User granted the admin permission, can do all item-level actions but remains constrained by FMCS company scope; manager: User with granular area permissions (assets.checkout, licenses.edit, ...) who operates inventory day to day; end_user: Assignee who receives items, accepts or declines checkout acceptances and files checkout requests; api_client: External caller authenticating with an API token against the JSON REST endpoints

**Scope:** asset, model, category and status label definition, asset tag auto-increment and custom-field assignment; checkout/checkin of assets to users, assets or locations, including location defaults and expected checkin dates; checkout acceptance signatures (accept/decline) and end-user checkout requests; licenses with seats assignable to users or assets, seat count adjustments and expiry/termination; stock items: accessories (to user/asset/location), consumables (to user, one-way) and components (to asset, per-qty); asset audits, maintenances, EOL and depreciation computation; granular JSON permissions, permission groups and Full Multiple Company Support (FMCS) tenancy

**Out of scope:** authentication, LDAP/SAML sync, two-factor enrollment, password reset and session management; CSV importers, predefined kits, suppliers/manufacturers/departments CRUD beyond their role as foreign keys; label printing, barcode generation, report exports, dashboards and Blade UI behavior; notification templates, Slack/webhook payload contents and mail delivery mechanics; sync adapters, MCP tools, SCIM provisioning and external inventory integrations

## assets (AST) - Asset, model, category and status label definition, asset tag rules and inventory-level validation.
- **Asset**: id, asset_tag, serial, name, model_id, status_id, company_id, location_id, rtd_location_id, supplier_id, purchase_date, purchase_cost, order_number, warranty_months, requestable, byod, assigned_to, assigned_type, accepted, last_checkout, last_checkin, expected_checkin, checkout_counter, checkin_counter, last_audit_date, next_audit_date, asset_eol_date, eol_explicit, notes, deleted_at
- **AssetModel**: id, name, model_number, category_id, manufacturer_id, depreciation_id, fieldset_id, eol, requestable, deleted_at
- **StatusLabel**: id, name, deployable, pending, archived, notes, deleted_at
- **Category**: id, name, category_type, require_acceptance, use_default_eula, checkin_email, eula_text
- States StatusLabel: draft -> deployable | pending | undeployable | archived (type derived from the three flag columns)
- States Asset: created -> available -> checked_out -> available | archived | deleted
- `AST-R01` asset_tag is required, 1-255 chars and unique among non-deleted assets (uniqueness ignores soft-deleted rows).
- `AST-R02` serial is optional but, when present, unique among non-deleted assets; soft-deleting frees both tag and serial for reuse.
- `AST-R03` model_id and status_id are required and must reference non-deleted models and existing status labels; purchase_cost must be >= 0 and warranty_months an integer of 0-240 months.
- `AST-R04` A status label's type is derived from its three boolean columns: deployable=(1,0,0), pending=(0,1,0), undeployable=(0,0,0), archived=(0,0,1); all three flags are required on creation.
- `AST-R05` An asset is available for checkout only when it has no current assignment, is not deleted, and its status label is deployable and not archived.
- `AST-R06` When auto_increment_assets is enabled, the next asset tag is the configured prefix plus the persisted next_auto_tag_base, zero-padded to zerofill_count digits when that setting is positive.
- `AST-R07` The auto-tag base is read from and updated in the settings row inside the save transaction, so concurrent creates cannot allocate the same tag and a rollback reverts the counter.
- `AST-R08` The end-of-life date equals asset_eol_date only when eol_explicit is set; otherwise it is purchase_date plus the model's eol months, or absent when either input is missing.
- `AST-R09` Category membership is typed: a category's category_type must be one of asset, accessory, consumable, component or license, and items validate their category against the matching type.
- `AST-R10` An asset model's (name, model_number) pair must be unique among non-deleted models, and category_id is required.
- `AST-R11` location_id and company_id normalize empty strings and zero to null on both read and write, because legacy rows containing 0 would otherwise break exists-validation and company scoping.
- `AST-R12` Checkout-time status_id overrides are only accepted when the target status label is deployable.
- `AST-R13` Assets inherit required/unique custom field validation from the fieldset attached to their model; field values are stored encrypted when the field is marked encrypted.
- `AST-R14` requestable is a boolean flag that, when set, lets end users file checkout requests for the item; archived and requestable are mutually exclusive on stock items.
- `AST-R15` An asset is deletable when the actor holds delete permission and the asset is not already deleted; force-deleting cascades to its checkout request history.

**Stories:**
- `AST-UC01` [P1] Manager registers a new hardware asset with an auto-generated tag (AST-R01, AST-R03, AST-R06, AST-R07)
  - Given auto-increment is enabled with prefix ASSET- and zerofill 5, when a valid asset is created without a tag, then the stored tag follows the prefix plus padded base
  - Given an existing non-deleted asset with tag X, when a second asset is saved with tag X, then validation rejects it
  - Given a deleted asset held tag X, when a new asset is saved with tag X, then validation accepts it
- `AST-UC02` [P1] Manager defines status labels that gate deployability (AST-R04, AST-R05, AST-R12)
  - Given a status label with deployable=1 pending=0 archived=0, when an asset carries it and is unassigned, then the asset reports available for checkout
  - Given an archived status label, when checkout-time status override selects it, then request validation rejects the status_id
- `AST-UC03` [P2] Manager edits location and company on an asset whose legacy row stored zero (AST-R11)
  - Given a stored company_id of 0, when the asset is read or saved, then the attribute presents and persists as null
- `AST-UC04` [P2] Manager views an asset's end-of-life date from its model defaults (AST-R08)
  - Given a model with eol 36 and purchase_date 2024-01-15, when the asset has no explicit eol date, then the computed EOL is 2027-01-15
  - Given eol_explicit is set, when asset_eol_date is 2030-06-01, then the model-based computation is ignored
- `AST-UC05` [P2] Manager deletes an asset and its request history (AST-R15)
  - Given delete permission, when a checked-out asset is soft-deleted, then the row is marked deleted while assignment history remains
  - Given a deleted asset, when it is force-deleted, then its checkout request rows are removed with it

## checkout (CHK) - Checkout/checkin of assets to users, assets or locations, acceptance signatures and end-user checkout requests.
- **AssetAssignment**: asset_id, assigned_to, assigned_type, accepted, expected_checkin, last_checkout, last_checkin
- **CheckoutAcceptance**: id, checkoutable_type, checkoutable_id, assigned_to_id, qty, accepted_at, declined_at, signature_filename, stored_eula, stored_eula_file, note, alert_on_response_id, deleted_at
- **CheckoutRequest**: id, user_id, requestable_type, requestable_id, quantity, fulfilled_quantity, start_date, end_date, state, notes, canceled_at, fulfilled_at
- **Actionlog**: id, action_type, item_type, item_id, target_type, target_id, user_id, action_date, remote_ip, user_agent, note
- States CheckoutAcceptance: pending -> accepted | declined
- States CheckoutRequest: pending -> fulfilled | canceled
- `CHK-R01` An asset can be checked out to exactly one target of type user, asset or location; assigned_user, assigned_asset and assigned_location are mutually exclusive and at least one is required.
- `CHK-R02` Checkout targets must exist and not be soft-deleted; checking an asset out to itself is rejected.
- `CHK-R03` Checkout re-reads the asset under a row lock inside a transaction and re-checks availability before writing, so two simultaneous checkouts cannot both succeed on a single-assignment asset.
- `CHK-R04` With no explicit location, checkout sets the asset location to the target user's location or, for a location target, to that location itself.
- `CHK-R05` Checkout records last_checkout, the optional expected_checkin date and an optional rename, and increments checkout_counter by one per successful checkout.
- `CHK-R06` A checkout or checkin dated on a day other than today stores today's timestamp as the log's action_date while the movement keeps its backdated value.
- `CHK-R07` Checkin disassociates the assignee, clears expected_checkin and the accepted flag, stamps last_checkin, and resets location to the asset's default return location unless an override is given.
- `CHK-R08` Checkin releases every license seat attached to the asset and moves child assets checked out to it to the asset's new location.
- `CHK-R09` Checkin deletes all pending CheckoutAcceptance rows for the item and is always allowed on deleted assets that are still assigned, otherwise it requires a deployable non-archived status.
- `CHK-R10` When the item's category requires acceptance, checkout creates a pending CheckoutAcceptance for the assignee; accept and decline are compare-and-set updates on the accepted_at/declined_at pair so only the first finalization wins.
- `CHK-R11` Declining a checkout acceptance runs the item's decline handler once per accepted qty unit; for an asset each decline clears assignment, acceptance and accepted flag.
- `CHK-R12` CheckoutRequest states are pending, fulfilled and canceled; fulfilled and canceled are terminal, and remaining quantity is quantity minus fulfilled_quantity floored at zero.
- `CHK-R13` Archiving or deleting a requestable item cancels its open checkout requests, and force-deleting the item removes its request history rows.
- `CHK-R14` A matching checkout recorded while a request is pending fulfills the request through the checked-out event hook rather than a manual status write.
- `CHK-R15` When settings require checkin/checkout notes, the note field is mandatory on both movements.

**Stories:**
- `CHK-UC01` [P1] Manager checks out a deployable asset to a user (CHK-R01, CHK-R02, CHK-R03, CHK-R04, CHK-R05)
  - Given an unassigned deployable asset and an active user, when checkout runs, then assigned_to/assigned_type point at the user, last_checkout is stamped and checkout_counter increments
  - Given the same asset, when two checkout requests race, then only the first transaction commits the assignment
  - Given no explicit location, when checkout targets a user with a location, then the asset location becomes the user's location
- `CHK-UC02` [P1] Manager checks an asset back in and restores its default location (CHK-R07, CHK-R08, CHK-R09)
  - Given a checked-out asset with a default return location, when checkin runs, then assignment and expected_checkin are cleared and location resets to the default
  - Given a checked-out asset with a license seat attached, when checkin runs, then the seat's assigned_to is cleared
  - Given a soft-deleted asset still assigned, when checkin runs, then it succeeds despite the deletion
- `CHK-UC03` [P1] End user accepts or declines an item requiring signature (CHK-R10, CHK-R11)
  - Given a pending acceptance for the user, when they sign, then accepted_at and the signature file are stored and the row is finalized
  - Given a pending acceptance, when the user declines, then the asset is unassigned and the accepted flag cleared
  - Given an already-accepted row, when a second finalize attempt arrives, then it fails without rerunning side effects
- `CHK-UC04` [P2] End user requests a requestable item and staff fulfills it (CHK-R12, CHK-R13, CHK-R14)
  - Given a pending request for quantity 2, when one unit is checked out to the requester, then fulfilled_quantity becomes 1 and the request stays pending
  - Given a pending request, when the item is archived, then the request is canceled
  - Given a fulfilled request, when a cancel is attempted, then the terminal state rejects it
- `CHK-UC05` [P3] Manager backdates a checkout to record yesterday's handover (CHK-R06, CHK-R15)
  - Given checkout_at of yesterday, when the movement is saved, then last_checkout shows yesterday while the log records today's action date
  - Given require_checkinout_notes is enabled, when a checkout has no note, then validation rejects it

## licenses (LIC) - Licensed software products, their per-unit seat rows, seat assignment to users or assets and expiry handling.
- **License**: id, name, serial, seats, company_id, category_id, manufacturer_id, supplier_id, purchase_date, purchase_cost, expiration_date, termination_date, maintained, reassignable, depreciation_id, min_amt, order_number, notes, deleted_at
- **LicenseSeat**: id, license_id, assigned_to, asset_id, unreassignable_seat, notes, created_by, deleted_at
- States License: active -> expired | terminated | deleted
- States LicenseSeat: free -> assigned -> free | unreassignable | deleted
- `LIC-R01` A license requires a seats integer of at least 1, and a single save may change the count by at most 10000 seats.
- `LIC-R02` Saving a new seats count creates or deletes license_seats rows to match the real record count; reducing seats only deletes unassigned seats and fails when not enough are free.
- `LIC-R03` A license seat can hold an assigned user, an assigned asset or both; a seat is free only when assigned_to, asset_id and deleted_at are all empty and unreassignable_seat is false.
- `LIC-R04` Checkout requires at least one free seat and an active license; a license is inactive when its expiration_date or termination_date is today or in the past.
- `LIC-R05` Seat checkout selects the seat under a row lock inside a transaction and rejects seats that are occupied, unreassignable or belong to a different license.
- `LIC-R06` Checking a seat out to an asset also assigns the seat to the user that asset is currently checked out to, when there is one.
- `LIC-R07` A seat flagged unreassignable_seat is permanently retired from checkout until manually re-enabled.
- `LIC-R08` When checking out an asset with attached seats to a user, occupied seats are displaced to the new holder only if their license is reassignable; each displaced seat logs a checkin and drops pending acceptances.
- `LIC-R09` A license is deletable only when every seat is free (free seat count equals total seats); deleting a license clears its seats' assignments first.
- `LIC-R10` The license serial (product key) is masked in listings and exports unless the actor holds the view-keys permission.
- `LIC-R11` Whether seat checkout creates a pending acceptance and shows a EULA is controlled by the license's category require_acceptance flag, not by the license row itself.
- `LIC-R12` Under FMCS, a license may only be checked out to a user or asset whose effective company matches the license's company (subject to floater and hierarchy rules).
- `LIC-R13` maintained, reassignable and requestable are stored booleans; expiration and termination dates must be valid Y-m-d dates.

**Stories:**
- `LIC-UC01` [P1] Manager creates a license and seats materialize automatically (LIC-R01, LIC-R02)
  - Given seats=10 on creation, when the license is saved, then 10 license_seats rows exist
  - Given a license with 10 seats and 6 assigned, when seats is changed to 5, then the save is rejected because only 4 free seats can be deleted but 5 are needed
  - Given a license with 10 seats and 4 assigned, when seats is changed to 7, then exactly 3 free seats are deleted and a 'delete seats' entry is logged
- `LIC-UC02` [P1] Manager checks out a free seat to a user (LIC-R03, LIC-R04, LIC-R05, LIC-R11)
  - Given a license with a free seat, when checkout targets a user, then the seat's assigned_to is set and a checkout event fires
  - Given a license whose expiration_date is yesterday, when checkout is attempted, then it is rejected as inactive
  - Given a seat flagged unreassignable_seat, when checkout is attempted, then it is rejected as unavailable
- `LIC-UC03` [P1] Manager checks out a seat to an asset held by a user (LIC-R06)
  - Given an asset checked out to user U, when a seat is checked out to that asset, then the seat's asset_id and assigned_to=U are both recorded
- `LIC-UC04` [P2] Manager checks out an asset whose seats are held by someone else (LIC-R07, LIC-R08)
  - Given a reassignable license seat held by user A attached to the asset, when the asset is checked out to user B, then the seat is checked in from A, logged, and assigned to B
  - Given a non-reassignable license seat held by user A, when the asset is checked out to user B, then the whole checkout is rejected
- `LIC-UC05` [P2] Auditor exports licenses while hiding product keys (LIC-R10)
  - Given an actor without view-keys permission, when licenses are listed or exported, then serial values are masked

## stock (STK) - Quantity-tracked items: accessories checked out per unit, one-way consumables and components attached to assets.
- **Accessory**: id, name, category_id, company_id, qty, min_amt, requestable, archived, purchase_date, purchase_cost, location_id, deleted_at
- **AccessoryCheckout**: id, accessory_id, assigned_to, assigned_type, note, created_by, created_at
- **Consumable**: id, name, category_id, company_id, qty, min_amt, requestable, archived, auto_consume_on_checkout, deleted_at
- **ConsumableAssignment**: id, consumable_id, assigned_to, assigned_type, consumed_at, note, created_by
- **Component**: id, name, category_id, company_id, qty, min_amt, requestable, archived, deleted_at
- **ComponentAssignment**: id, component_id, asset_id, assigned_qty, note, created_by
- States ConsumableAssignment: distributed -> consumed
- `STK-R01` Accessory checkout creates one checkout row per requested unit targeting a user, asset or location, capped by remaining stock.
- `STK-R02` Accessory remaining stock equals qty minus the count of live checkout rows; checking in deletes the checkout row and returns one unit.
- `STK-R03` Consumable checkout appends one assignment row per unit to a user only, and consumed_at is stamped at checkout only when auto_consume_on_checkout is set.
- `STK-R04` Consumable stock is one-way: assignments are never checked back in, remaining equals qty minus lifetime assignment rows, and consumed units are permanently spent.
- `STK-R05` Accessory and consumable checkouts re-verify remaining quantity under a row lock inside a transaction, so racing checkouts cannot drive stock negative.
- `STK-R06` Components check out only to assets via an assignment row carrying assigned_qty; checkin accepts a quantity between 1 and the assigned qty and decrements the row, deleting it at zero.
- `STK-R07` Component remaining stock equals qty minus the sum of assigned_qty across live assignment rows.
- `STK-R08` An accessory, consumable or component cannot be archived while it has outstanding checkouts, and the archived and requestable flags are mutually exclusive.
- `STK-R09` Deleting a stock item requires delete permission and zero outstanding checkouts; quantity edits cannot drop qty below the units currently in use.
- `STK-R10` Low-stock alerting compares each item's min_amt threshold against its remaining stock and contributes to the global alert badge.
- `STK-R11` Under FMCS a consumable may only be checked out to a non-deleted user whose company memberships include the consumable's company.
- `STK-R12` A consumable's category must have category_type consumable, and stock item names are required.
- `STK-R13` Consumable qty accepts 0-99999 while accessory qty is any non-negative integer and component qty is at least 1.

**Stories:**
- `STK-UC01` [P1] Manager checks out accessory units to a user (STK-R01, STK-R02, STK-R05)
  - Given an accessory with remaining stock 3, when checkout_qty=2 targets a user, then two checkout rows are created and remaining becomes 1
  - Given remaining stock 1, when two requests for 2 arrive concurrently, then exactly one succeeds and the other reports unavailable
  - Given a checkout row, when checkin runs, then the row is deleted and remaining stock increases by one
- `STK-UC02` [P1] Manager distributes consumable units to a user (STK-R03, STK-R04, STK-R11)
  - Given a consumable with auto_consume_on_checkout enabled, when 2 units are checked out, then both rows are stamped consumed_at at checkout
  - Given a consumable at remaining 0, when checkout is attempted, then it is rejected
  - Given FMCS on and a user of another company, when checkout targets them, then it is rejected with a company error
- `STK-UC03` [P1] Manager attaches components to an asset and partially checks them in (STK-R06, STK-R07)
  - Given a component with qty 10 and none assigned, when 4 are checked out to an asset, then the assignment row carries assigned_qty 4
  - Given an assignment with assigned_qty 4, when checkin_qty 1 is sent, then the row decrements to 3
  - Given an assignment with assigned_qty 4, when checkin_qty 5 is sent, then validation rejects it
- `STK-UC04` [P2] Manager tries to archive an accessory that is still checked out (STK-R08, STK-R09)
  - Given an accessory with live checkout rows, when archived is set, then validation rejects it
  - Given an accessory with live checkout rows, when delete is attempted, then the delete gate refuses
- `STK-UC05` [P3] Manager watches low-stock items against their min_amt thresholds (STK-R10)
  - Given a consumable whose remaining drops to or below min_amt, when stock is queried, then it surfaces in the low-stock alert set

## lifecycle (LIF) - Asset audits, maintenance records, end-of-life computation and depreciation methods.
- **AuditRecord**: asset_id, last_audit_date, next_audit_date, location_id, note
- **Maintenance**: id, item_type, item_id, maintenance_type_id, name, is_warranty, start_date, expected_completion_date, completed_at, completed_by, responsible_party_id, supplier_id, cost, url, notes, deleted_at
- **MaintenanceType**: id, name, deleted_at
- **Depreciation**: id, name, months, depreciation_min, depreciation_type
- States Maintenance: open -> completed | deleted
- `LIF-R01` Recording an audit stamps last_audit_date with the current timestamp and writes an audit action log entry with the audited location and notes.
- `LIF-R02` An audit computes next_audit_date as today plus the configured audit_interval months; an explicit next_audit_date in the request overrides that computation.
- `LIF-R03` An audit only writes location_id when the update_location flag is set; otherwise the audited location is recorded in the log entry without moving the asset.
- `LIF-R04` Bulk audits process each submitted id independently: nonexistent or unauthorized rows produce per-row errors inside the same envelope instead of failing the whole batch.
- `LIF-R05` The audit endpoint resolves an asset by route binding or by a configurable lookup field (default asset_tag) and re-authorizes the resolved row under FMCS before applying the audit.
- `LIF-R06` Depreciation methods are selected by the depreciation_method setting: linear (default), diminishing balance (amount or percent type), half-year first-year-only and half-year always.
- `LIF-R07` Linear depreciated value is purchase_cost minus (cost minus floor) times months_passed over total months; once months elapsed it returns the depreciation_min floor or zero.
- `LIF-R08` A depreciation model requires a unique name and an integer months value between 1 and 3600, and is deletable only when no assets, licenses or models reference it.
- `LIF-R09` Asset EOL equals the explicit asset_eol_date when eol_explicit is set, else purchase_date plus the model's eol months, else absent.
- `LIF-R10` A maintenance record requires a typed maintenance_type, a name up to 100 chars, a start_date, and item polymorphic identity; expected_completion_date must be on or after start_date.
- `LIF-R11` Maintenance completion requires completed_at on or after start_date and not in the future, and cost must be non-negative.
- `LIF-R12` Warranty expiry on an asset is purchase_date plus warranty_months and only exists while purchase_date is present.
- `LIF-R13` Assets are flagged audit-due when next_audit_date falls in the configured window and audit-overdue when it is before today; assets without next_audit_date are excluded.

**Stories:**
- `LIF-UC01` [P1] Auditor records a physical audit for an asset (LIF-R01, LIF-R02, LIF-R03)
  - Given audit_interval of 12 months and no explicit next date, when an audit is recorded, then last_audit_date is now and next_audit_date is one year out
  - Given an explicit next_audit_date in the request, when the audit is saved, then the explicit date wins over the interval computation
  - Given update_location unset, when an audit names a location, then the asset's location_id is unchanged and the location is only logged
- `LIF-UC02` [P1] Auditor bulk-audits a batch of scanned assets (LIF-R04, LIF-R05)
  - Given ids [1, 999, 2] where 999 does not exist, when bulk audit runs, then rows 1 and 2 succeed and row 999 reports does_not_exist
  - Given an asset outside the auditor's FMCS scope, when bulk audit runs, then that row reports unauthorized while others succeed
- `LIF-UC03` [P2] Manager tracks a repair through a maintenance record (LIF-R10, LIF-R11)
  - Given a maintenance with start_date today and expected_completion yesterday, when saving, then validation rejects the date range
  - Given a completed_at date in the future, when completion is recorded, then validation rejects it
- `LIF-UC04` [P2] Manager reads an asset's current depreciated value (LIF-R06, LIF-R07)
  - Given a 36-month depreciation, cost 3600 and 18 months elapsed, when linear value is computed, then it returns 1800
  - Given 36 months elapsed and a floor of 100, when value is computed, then it returns the floor rather than zero
- `LIF-UC05` [P3] Manager lists assets whose audits are due or overdue (LIF-R13)
  - Given an asset with next_audit_date yesterday, when the overdue audit report runs, then it appears
  - Given an asset with no next_audit_date, when the report runs, then it is excluded

## access (PRM) - JSON permission model, permission groups, superuser/admin bypass and Full Multiple Company Support tenancy.
- **User**: id, first_name, last_name, username, email, password, permissions, activated, company_id, department_id, location_id, manager_id, two_factor_secret, created_by, deleted_at
- **Group**: id, name, permissions
- **Company**: id, name, parent_id, deleted_at
- **CompanyMembership**: user_id, company_id
- `PRM-R01` Permissions are a JSON object on users and permission groups where value 1 grants and -1 denies; a user-level -1 deny beats any group grant, while group values can only grant.
- `PRM-R02` A superuser permission grants every action and bypasses FMCS company scoping; an admin permission grants all item-level actions but remains subject to FMCS scoping.
- `PRM-R03` Authorization resolves through per-area permission keys (assets.view, assets.create, assets.edit, assets.delete, assets.checkout, assets.checkin, assets.audit, and the same pattern for licenses, accessories, consumables, components and supporting models).
- `PRM-R04` With FMCS enabled, companyable rows are scoped to the companies in the user's company_user memberships; a user with no memberships sees only null-company rows unless null_company_is_floater grants unrestricted access.
- `PRM-R05` A non-superuser submitting a company_id outside their memberships is rejected with a validation error rather than silently rewritten to their own company.
- `PRM-R06` A company-scoped item may be checked out only to targets whose effective company matches: a user whose memberships include it (or its parent), a location in the same or a one-level-related company, or any target when the item itself is uncompanied.
- `PRM-R07` When a companied item targets a companied resource of a different company, checkout is rejected with a company-mismatch error; uncompanied targets are reachable only under the floater setting.
- `PRM-R08` A user is deletable only with delete permission while they hold no assigned assets, accessories, licenses or consumables and manage no users or locations.
- `PRM-R09` username is required and unique among non-deleted users; password is required with a minimum of 8 characters.
- `PRM-R10` Impersonation is allowed only for configured superuser usernames, never for self, superuser targets, deactivated or deleted users.
- `PRM-R11` Users without a company membership gain system-wide visibility only under floater mode, so granting an empty company set is restricted to superusers and existing floaters.
- `PRM-R12` Permission resolution checks the user's JSON first for explicit 1 or -1, then falls back to any group grant; effective-permissions reporting shows the source as individual, group or superuser.
- `PRM-R13` Deleting a user detaches their group memberships as part of the teardown.

**Stories:**
- `PRM-UC01` [P1] Admin grants a manager scoped inventory permissions via a group (PRM-R01, PRM-R03, PRM-R12)
  - Given a group granting assets.checkout, when a member user attempts a checkout, then the policy allows it
  - Given a user-level assets.checkout value of -1 over a granting group, when checkout is attempted, then the deny wins
  - Given neither user nor group grants, when the permission is checked, then it resolves false
- `PRM-UC02` [P1] FMCS restricts a manager to their own companies (PRM-R04, PRM-R05, PRM-R06)
  - Given FMCS on and a user in company 7, when they list assets, then only company 7 and null-company rows per floater rules appear
  - Given the same user submits company_id 9 on a write, when validation runs, then it is rejected
  - Given a company 7 asset, when checkout targets a user in company 9, then it fails with a company mismatch
- `PRM-UC03` [P2] Floater mode controls visibility of uncompanied staff (PRM-R04, PRM-R07, PRM-R11)
  - Given floater mode off and a membership-less user, when they query inventory, then only null-company rows are visible
  - Given floater mode on, when the same user queries, then all rows are visible
  - Given a companied non-superuser editor, when they try to leave a target user uncompanied, then the save is rejected
- `PRM-UC04` [P2] Admin attempts to delete a user who still holds items (PRM-R08)
  - Given a user with an assigned asset, when delete is attempted, then the delete gate refuses
  - Given a user with nothing assigned and delete permission, when delete runs, then the user is soft-deleted and groups detached
- `PRM-UC05` [P3] Superuser impersonates a standard user (PRM-R10)
  - Given a configured impersonation username, when that superuser impersonates an active non-superuser, then it succeeds
  - Given the same actor targets another superuser, when impersonation is attempted, then it is refused

## Non-functional
- `NF01` Checkout and checkin flows re-verify availability under a row-level lockForUpdate inside a transaction so concurrent requests cannot double-assign an asset, seat or stock unit.
- `NF02` When full_multiple_companies_support is enabled, every companyable query and write is scoped to the current user's company memberships; superusers bypass the scope and floater behavior is governed by null_company_is_floater.
- `NF03` Every checkout, checkin, acceptance, audit and delete writes an Actionlog row recording actor, target, timestamps, remote IP, user agent and action source.
- `NF04` Monetary values such as purchase_cost and maintenance cost are validated non-negative decimals; dates are stored and validated as Y-m-d (or Y-m-d H:i:s timestamps for checkout/checkin/audit moments).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream snipe/snipe-it at commit d4b016cefac9e17a56832c402decc6b47105bd84 (master branch).
- `A02` Rules are drawn from model validation, controllers and policies as observed in code; behavior gated by settings flags (FMCS, require_checkinout_notes, auto_increment_assets) is described as conditional on those flags.
- `A03` Web UI and API share the same model-level rules; where they differ (e.g. legacy audit endpoint), the model behavior is treated as canonical.

## Constraints
- **team**: na: upstream is maintained by Grokability with community contributors; no fixed delivery team
- **deadline**: na: continuously released open-source project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted Laravel app; no dedicated infrastructure budget upstream
- **infra_allowed**: ['PHP 8.2+ web server (Apache/nginx + PHP-FPM)', 'MySQL or MariaDB database', 'LDAP or SAML identity provider (optional)', 'cron/scheduler for queued jobs and notifications']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'microservices']

## Technical plan
- **backend**: Laravel (PHP 8.2+) monolith: controllers -> managers -> Eloquent models, JSON REST API alongside Blade web UI
- **frontend**: AdminLTE/Bootstrap Blade views plus jQuery datatables/select2; assets via Laravel Mix
- **storage**: MySQL/MariaDB relational database; settings and permissions stored as JSON columns
- **background**: Laravel scheduler/queue for notifications, depreciation and audit reminders
- `D01` Single Laravel monolith serving both web UI and JSON REST API from shared models and policies
  - because: One codebase keeps checkout rules identical across UI and API (A03); no need for a separate service tier
  - rejected: Separate API service or SPA backend
  - accepted_loss: Blade/Livewire UI constraints and monolith scaling ceiling
  - revisit_when: Throughput or team size outgrows a single deployable
- `D02` Granular JSON permissions per user/group with superuser and admin shortcuts
  - because: PRM-R01..R03: per-area permission keys (assets.checkout, licenses.edit) resolved user-first then groups
  - rejected: Fixed role enum only
  - accepted_loss: Permission resolution cost and JSON blob opacity vs normalized ACL tables
  - revisit_when: Permission auditability or delegation needs normalized storage
- `D03` FMCS company scoping applied at query level with floater fallback for null-company rows
  - because: PRM-R04/R11: multi-company support is a setting-gated filter, not separate schemas
  - rejected: Database-per-tenant or schema-per-company isolation
  - accepted_loss: Every companyable query must remember the scope; floater semantics are subtle
  - revisit_when: Hard tenant isolation or compliance boundaries are required
- `D04` Checkout/checkin mutations re-verify availability under row locks inside a transaction
  - because: NF01/CHK-R03: prevents double-assignment of assets, seats and stock under concurrency
  - rejected: Check-then-act without locking
  - accepted_loss: Lock contention on hot items; longer transactions
  - revisit_when: Contention profiling shows lock waits dominate checkout latency

## Data model
- **User**: id, first_name, last_name, username, email, password, permissions, activated, company_id, department_id, location_id, manager_id, two_factor_secret, created_by, deleted_at
  - company_id -> Company (many-to-one)
  - user_id -> CompanyMembership (one-to-many)
  - permissions -> Group (many-to-many)
- **Group**: id, name, permissions
  - permissions -> User (many-to-many)
- **Company**: id, name, parent_id, deleted_at
  - parent_id -> Company (many-to-one)
  - company_id -> CompanyMembership (one-to-many)
  - company_id -> User (one-to-many)
- **CompanyMembership**: user_id, company_id
  - user_id -> User (many-to-one)
  - company_id -> Company (many-to-one)
- **Asset**: id, asset_tag, serial, name, model_id, status_id, company_id, location_id, rtd_location_id, supplier_id, purchase_date, purchase_cost, order_number, warranty_months, requestable, byod, assigned_to, assigned_type, accepted, last_checkout, last_checkin, expected_checkin, checkout_counter, checkin_counter, last_audit_date, next_audit_date, asset_eol_date, eol_explicit, notes, deleted_at
  - model_id -> AssetModel (many-to-one)
  - status_id -> StatusLabel (many-to-one)
  - company_id -> Company (many-to-one)
  - asset_id -> AssetAssignment (one-to-many)
  - asset_id -> AuditRecord (one-to-many)
  - asset_id -> ComponentAssignment (one-to-many)
- **AssetModel**: id, name, model_number, category_id, manufacturer_id, depreciation_id, fieldset_id, eol, requestable, deleted_at
  - category_id -> Category (many-to-one)
  - depreciation_id -> Depreciation (many-to-one)
  - model_id -> Asset (one-to-many)
- **StatusLabel**: id, name, deployable, pending, archived, notes, deleted_at
  - status_id -> Asset (one-to-many)
- **Category**: id, name, category_type, require_acceptance, use_default_eula, checkin_email, eula_text
  - category_id -> AssetModel (one-to-many)
  - category_id -> License (one-to-many)
  - category_id -> Accessory (one-to-many)
  - category_id -> Consumable (one-to-many)
  - category_id -> Component (one-to-many)
- **AssetAssignment**: asset_id, assigned_to, assigned_type, accepted, expected_checkin, last_checkout, last_checkin
  - asset_id -> Asset (many-to-one)
- **CheckoutAcceptance**: id, checkoutable_type, checkoutable_id, assigned_to_id, qty, accepted_at, declined_at, signature_filename, stored_eula, stored_eula_file, note, alert_on_response_id, deleted_at
  - assigned_to_id -> User (many-to-one)
- **CheckoutRequest**: id, user_id, requestable_type, requestable_id, quantity, fulfilled_quantity, start_date, end_date, state, notes, canceled_at, fulfilled_at
  - user_id -> User (many-to-one)
- **Actionlog**: id, action_type, item_type, item_id, target_type, target_id, user_id, action_date, remote_ip, user_agent, note
  - user_id -> User (many-to-one)
- **License**: id, name, serial, seats, company_id, category_id, manufacturer_id, supplier_id, purchase_date, purchase_cost, expiration_date, termination_date, maintained, reassignable, depreciation_id, min_amt, order_number, notes, deleted_at
  - category_id -> Category (many-to-one)
  - company_id -> Company (many-to-one)
  - depreciation_id -> Depreciation (many-to-one)
  - license_id -> LicenseSeat (one-to-many)
- **LicenseSeat**: id, license_id, assigned_to, asset_id, unreassignable_seat, notes, created_by, deleted_at
  - license_id -> License (many-to-one)
  - asset_id -> Asset (many-to-one)
  - created_by -> User (many-to-one)
- **AuditRecord**: asset_id, last_audit_date, next_audit_date, location_id, note
  - asset_id -> Asset (many-to-one)
- **Maintenance**: id, item_type, item_id, maintenance_type_id, name, is_warranty, start_date, expected_completion_date, completed_at, completed_by, responsible_party_id, supplier_id, cost, url, notes, deleted_at
  - maintenance_type_id -> MaintenanceType (many-to-one)
- **MaintenanceType**: id, name, deleted_at
  - maintenance_type_id -> Maintenance (one-to-many)
- **Depreciation**: id, name, months, depreciation_min, depreciation_type
  - depreciation_id -> AssetModel (one-to-many)
  - depreciation_id -> License (one-to-many)
- **Accessory**: id, name, category_id, company_id, qty, min_amt, requestable, archived, purchase_date, purchase_cost, location_id, deleted_at
  - category_id -> Category (many-to-one)
  - company_id -> Company (many-to-one)
  - accessory_id -> AccessoryCheckout (one-to-many)
- **AccessoryCheckout**: id, accessory_id, assigned_to, assigned_type, note, created_by, created_at
  - accessory_id -> Accessory (many-to-one)
  - created_by -> User (many-to-one)
- **Consumable**: id, name, category_id, company_id, qty, min_amt, requestable, archived, auto_consume_on_checkout, deleted_at
  - category_id -> Category (many-to-one)
  - company_id -> Company (many-to-one)
  - consumable_id -> ConsumableAssignment (one-to-many)
- **ConsumableAssignment**: id, consumable_id, assigned_to, assigned_type, consumed_at, note, created_by
  - consumable_id -> Consumable (many-to-one)
  - created_by -> User (many-to-one)
- **Component**: id, name, category_id, company_id, qty, min_amt, requestable, archived, deleted_at
  - category_id -> Category (many-to-one)
  - company_id -> Company (many-to-one)
  - component_id -> ComponentAssignment (one-to-many)
- **ComponentAssignment**: id, component_id, asset_id, assigned_qty, note, created_by
  - component_id -> Component (many-to-one)
  - asset_id -> Asset (many-to-one)
  - created_by -> User (many-to-one)

## Contracts
- Contract `rest_api` [http] assets -> checkout -> licenses -> stock -> lifecycle -> access -> API client (AST-R01, AST-R02, PRM-R03)
  - idempotency: JSON endpoints share model-level validation with the web UI; PATCH/PUT updates are upserts on unique natural keys (asset_tag, serial)
- Contract `checkout_flow` [screen] checkout -> assets -> licenses -> stock -> end user (CHK-R01, CHK-R03, CHK-R05, CHK-R07, CHK-R10, CHK-R12)
  - idempotency: Availability re-checked under row lock in transaction (CHK-R03); acceptance finalization is compare-and-set (CHK-R10)
- Contract `checkout_request_hook` [job] checkout -> access (CHK-R12, CHK-R13, CHK-R14)
  - idempotency: Matching checkout fulfills pending request via checked-out event hook; terminal states are fulfilled/canceled (CHK-R12, CHK-R14)
  - on_failure: Fulfillment failure leaves request pending; archiving the item cancels open requests (CHK-R13)
- Contract `actionlog` [job] checkout -> lifecycle (CHK-R05, LIF-R01)
  - idempotency: Every checkout/checkin/audit/delete appends one Actionlog row with actor, target, IP and user agent (NF03)
  - on_failure: Log write happens inside the same transaction as the mutation; failure rolls back the action
- Contract `license_seat_assignment` [http] licenses -> assets -> API client (LIC-R03, LIC-R04, LIC-R07)
  - idempotency: Seat attach/detach is per LicenseSeat row; reassignable flag and unreassignable seats guard reuse (LIC rules)
- Contract `fmcs_scoping` [http] access -> assets -> checkout -> licenses -> stock -> lifecycle (PRM-R04, PRM-R05, PRM-R06, PRM-R07)
  - idempotency: Companyable queries filtered by company_user memberships; superuser bypasses scope (PRM-R04)
- Contract `notifications` [job] lifecycle -> Slack -> end user (CHK-R15, LIF-R10)
  - idempotency: Mail/Slack notifications fire on checkout, checkin and audit events via queued jobs
  - on_failure: Notification delivery failures are retried by the queue; they never roll back the inventory mutation

---
Gate status: OK
