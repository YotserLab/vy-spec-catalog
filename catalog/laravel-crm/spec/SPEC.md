# Spec (generated; do not edit)

**Open-source Laravel CRM where sales teams manage leads through pipelines, contacts, quotations and follow-up activities.**  (size M)

**Users:** admin: Administrator whose role grants all permissions and who manages users, roles, pipelines and workflows; sales_user: CRM user who owns leads, quotes, contacts and activities within a configurable data scope; system: Framework events, model hooks and queued listeners that log activities, run workflows and send notifications

**Scope:** lead records assigned to an owner, source, type and contact person; sales pipelines with ordered stages, stage probability and rotten-days staleness; lead stage transitions including won and lost closing semantics; lead product line items synced to quote line items; quotations with addresses, discount, tax, adjustment, totals, expiry and PDF output; persons and organizations as the customer anchor for leads and quotes; activities of types call, meeting, lunch, note and system with participants and files; automation workflows triggered by entity events with conditions and actions; users, roles, permission lists and per-user data scope (global, group, individual)

**Out of scope:** email account synchronization, mailbox UI and inbound/outbound mail transport beyond queued sends; product catalog administration, warehouses, inventory levels and stock allocation; web forms, marketing campaigns, Google Contacts sync and data import/export tools; custom attribute schema administration, though attribute-driven values are described where rules depend on them; authentication endpoints, sessions, password recovery and API token issuance details; reporting dashboards, chart aggregations and kanban/list UI rendering details

## leads (LEAD) - Lead records owned by a sales user, organized in configurable pipelines with ordered stages, staleness detection and won/lost closing.
- **Lead**: id, title, description, leadValue, status, lostReason, expectedCloseDate, closedAt, userId, personId, leadSourceId, leadTypeId, leadPipelineId, leadPipelineStageId, createdAt
- **Pipeline**: id, name, rottenDays, isDefault
- **Stage**: id, code, name, probability, sortOrder, leadPipelineId
- **LeadProduct**: id, leadId, productId, amount, quantity, price
- States Lead: open -> won | lost -> open
- `LEAD-R01` Pipelines own ordered stages, each with a code, name, probability, sort_order and lead_pipeline_id; marking a pipeline is_default clears the flag on every other pipeline.
- `LEAD-R02` The installer seeds one default pipeline whose stages are coded new, follow-up, prospect, negotiation, won and lost, where won carries probability 100 and lost carries probability 0.
- `LEAD-R03` A lead created without an explicit pipeline is placed in the default pipeline at its first stage; a lead created with only a stage derives the pipeline from that stage.
- `LEAD-R04` Lead creation requires title, an owning user, a person, a lead source and a lead type; status starts active and expected_close_date is optional.
- `LEAD-R05` A pipeline's rotten_days defines staleness: a lead whose age in days since creation is greater than or equal to rotten_days is flagged rotten in lists and kanban.
- `LEAD-R06` Moving a lead to a stage whose code is won or lost sets closed_at to the current time on create or update; moving it back to any other stage clears closed_at.
- `LEAD-R07` Moving a lead to the lost stage accepts a lost_reason text that is stored on the lead record.
- `LEAD-R08` Lead creation with inline person data creates a new person when no person id is given, or reuses the existing person; the person owner falls back to the lead owner or the current user.
- `LEAD-R09` Quick-add lead creation assigns the current user as owner when user_id is empty.
- `LEAD-R10` Lead product line items are created with the lead (amount equals price times quantity) and are added, updated or removed on edit by their row identity.
- `LEAD-R11` Visibility follows the owner's data scope: global sees all leads, group sees own plus group members' leads, individual sees only own; out-of-scope records abort with unauthorized.
- `LEAD-R12` Changing a lead's stage may also change its pipeline because the pipeline id is always derived from the selected stage.
- `LEAD-R13` A lead keeps a boolean active status flag separate from its pipeline position; the terminal outcome is expressed by the won/lost stage code and closed_at, not by status.

**Stories:**
- `LEAD-UC01` [P1] Sales user creates a lead and it enters the default pipeline (LEAD-R03, LEAD-R04, LEAD-R09)
  - Given no pipeline chosen, when a lead is created with title and person, then it lands in the default pipeline at the first stage with status active
  - Given quick add without owner, when the lead is stored, then user_id is the current user
- `LEAD-UC02` [P1] Sales user moves a lead through the kanban and closes it (LEAD-R06, LEAD-R07, LEAD-R12)
  - Given a lead in stage new, when it is moved to negotiation, then closed_at stays empty
  - Given a lead moved to lost with a reason, when saved, then closed_at is set and lost_reason is stored
  - Given a won lead moved back to prospect, when saved, then closed_at is cleared
- `LEAD-UC03` [P1] Stale leads are flagged by pipeline rotten days (LEAD-R05)
  - Given a pipeline with rotten_days 30, when a lead is 30 or more days old, then it is flagged rotten
  - Given a lead younger than rotten_days, when listed, then it is not flagged rotten
- `LEAD-UC04` [P2] Sales user attaches product interests to a lead (LEAD-R10)
  - Given a lead created with two products, when saved, then two lead product rows exist with amount equal to price times quantity
  - Given a lead edit removing one product row, when saved, then that row is deleted and others updated
- `LEAD-UC05` [P2] Restricted user only sees leads inside their data scope (LEAD-R11)
  - Given individual scope, when listing leads, then only leads owned by the user appear
  - Given a lead owned outside the user's scope, when its page is requested, then access is denied
- `LEAD-UC06` [P3] Administrator configures pipelines and default flag (LEAD-R01, LEAD-R02)
  - Given two pipelines, when one is marked default, then the other's is_default is cleared
  - Given the seeded pipeline, when inspected, then stages are ordered new through lost with won probability 100 and lost probability 0

## quotes (QUO) - Quotations issued to a contact person, optionally seeded from a lead, with line items, addresses, totals and expiry.
- **Quote**: id, subject, description, billingAddress, shippingAddress, discountPercent, discountAmount, taxAmount, adjustmentAmount, subTotal, grandTotal, expiredAt, userId, personId, createdAt
- **QuoteItem**: id, quoteId, productId, name, quantity, price, total, discountAmount, taxAmount, finalTotal
- `QUO-R01` A quote requires a subject, a contact person (person_id, cascade delete) and an owning user; billing and shipping addresses are optional JSON payloads.
- `QUO-R02` Creating a quote from a lead prefills person, owner, billing address from the person's organization address and expired_at from the lead expected_close_date, falling back to the current date.
- `QUO-R03` A quote may be created without line items via quick add; full creation requires an items array where each item has an existing product_id and non-negative numeric quantity, price, total, discount_amount, tax_amount and final_total.
- `QUO-R04` Item money fields are submitted by the client and validated as non-negative numerics; the server persists them without recomputing totals.
- `QUO-R05` Quote-level money fields sub_total, grand_total, discount_percent, discount_amount, tax_amount and adjustment_amount are stored as submitted decimal values.
- `QUO-R06` When the same-as-billing flag is set, the shipping address is overwritten with the billing address before the quote is saved.
- `QUO-R07` A quote links to leads through a pivot; updating a quote detaches all previous lead links and attaches only the requested lead.
- `QUO-R08` When a quote item has a product_id, the product is upserted into the linked lead's product list with amount equal to price times quantity; removing a quote item removes the matching lead product.
- `QUO-R09` A quote can be rendered to PDF for print/download, named Quote_<subject>_<creation date>.
- `QUO-R10` Quote create and update are denied when the quote owner or the linked lead or person falls outside the acting user's data scope.
- `QUO-R11` expired_at is an optional datetime; the listing exposes an expired flag derived by comparing expired_at with the current time.
- `QUO-R12` An edit form for a quote with no items offers to prefill items from the linked lead's products using their stored price and quantity.

**Stories:**
- `QUO-UC01` [P1] Sales user creates a quote seeded from a lead (QUO-R02, QUO-R03, QUO-R07)
  - Given a lead with products and expected close date, when a quote is created from it, then person, owner, billing address and expiry are prefilled and the lead is linked
  - Given quick add with only subject and owner, when saved, then the quote exists with no items
- `QUO-UC02` [P1] Sales user manages quote line items and totals (QUO-R03, QUO-R04, QUO-R05)
  - Given a quote edit adding a product row, when saved, then the item is created with the submitted quantity, price and totals
  - Given an item with negative quantity, when validated, then the request is rejected
  - Given a quote with two items and a discount, when saved, then sub_total, discount and grand_total are stored as submitted
- `QUO-UC03` [P1] Quote items stay in sync with lead products (QUO-R08)
  - Given a quote linked to a lead, when an item with product_id is added, then the lead gains a product row with amount price times quantity
  - Given a quote item deleted, when saved, then the matching lead product is removed
- `QUO-UC04` [P2] Sales user prints the quotation as PDF (QUO-R09)
  - Given a quote the user may access, when print is requested, then a PDF named Quote_<subject>_<date> is produced
- `QUO-UC05` [P2] Restricted user cannot quote outside their scope (QUO-R10)
  - Given a quote owned outside the user's scope, when edit is requested, then access is denied
  - Given a lead outside the user's scope passed as lead_id, when creating a quote, then access is denied
- `QUO-UC06` [P3] Expired quotations are flagged in the listing (QUO-R11)
  - Given a quote whose expired_at is in the past, when the list is filtered by expired, then it appears

## contacts (CON) - Contact persons and organizations that anchor leads, quotes and activities, with owner-based data scoping and tags.
- **Person**: id, name, emails, contactNumbers, jobTitle, userId, organizationId, uniqueId
- **Organization**: id, name, address, userId
- **Tag**: id, name, color, userId
- `CON-R01` A person requires a name; emails and contact_numbers are JSON arrays of labeled values, job_title is optional, and organization_id is optional.
- `CON-R02` Each person stores a unique_id computed by joining the owner user id, organization id, first email value and first contact number with '|' separators; the column is unique.
- `CON-R03` An empty organization_id is normalized to null and contact number entries without a value are filtered out before the person is saved.
- `CON-R04` A person may belong to an organization that carries a name, address and owning user; persons can also exist without an organization.
- `CON-R05` A helper resolves an organization by exact name or creates one, so forms can attach a person to a named company without a prior lookup.
- `CON-R06` Persons are the customer anchor for leads and quotes: both reference person_id with cascade delete, and a quote requires an existing person.
- `CON-R07` Person visibility follows the same owner data scope as leads: global, group or individual view_permission decides which persons a user may list or open.
- `CON-R08` Tags are many-to-many on persons and leads; a tag has a name, a color and an owning user.
- `CON-R09` Inline person data submitted with a lead or quote creates a person owned by the record owner or the current user when no person id is provided.
- `CON-R10` Person create, update and delete produce system activities attached to the person, and updates record old and new attribute values.

**Stories:**
- `CON-UC01` [P1] Sales user registers a contact person with email and phone (CON-R01, CON-R02, CON-R03)
  - Given name, one email and one phone, when the person is saved, then unique_id joins owner, organization, first email and first phone
  - Given an empty organization selection, when saved, then organization_id is null
- `CON-UC02` [P1] Person is reused as the customer for leads and quotes (CON-R06, CON-R09)
  - Given a person created from a lead form, when a quote is created for that lead, then the quote inherits the lead's person
  - Given person data without id on a quote, when saved, then a new person is created and linked
- `CON-UC03` [P2] Organization groups related persons (CON-R04, CON-R05)
  - Given an organization name typed on a person form, when resolved, then the existing organization is reused or a new one created
  - Given an organization with two persons, when listed, then both persons reference it
- `CON-UC04` [P2] Restricted user sees only in-scope contacts (CON-R07)
  - Given group scope, when listing persons, then only own and group members' persons appear
  - Given an out-of-scope person, when its page is requested, then access is denied
- `CON-UC05` [P3] Sales user tags a person for segmentation (CON-R08)
  - Given a person and a tag, when attached, then the person appears under the tag filter

## activities (ACT) - Follow-up activities such as calls, meetings and lunches linked to leads and persons, plus automatic system activities that audit record changes.
- **Activity**: id, title, type, location, comment, additional, scheduleFrom, scheduleTo, isDone, userId
- **Participant**: id, activityId, userId, personId
- **ActivityFile**: id, activityId
- States Activity: scheduled -> done
- `ACT-R01` User-facing activity types are call, meeting and lunch; internal types note and system are created by workflows and model hooks rather than the type picker.
- `ACT-R02` An activity carries title, optional location, comment and additional JSON, optional schedule_from and schedule_to datetimes, an is_done flag defaulting to false and an owning user.
- `ACT-R03` Activities link to leads, persons, products and warehouses through pivot tables, and participants link activities to users and persons.
- `ACT-R04` Files can be attached to an activity and are scoped by the activity's owner chain.
- `ACT-R05` Entities using the activity-logging trait auto-create a done system activity on record creation, and one system activity per changed attribute on update storing attribute name plus old and new values in additional JSON.
- `ACT-R06` Deleting a record removes its linked activities through the same trait.
- `ACT-R07` Activity visibility resolves the owning user ids of the activity and its linked records; records outside the user's data scope are denied.
- `ACT-R08` Calendar-oriented listings consider only call, meeting and lunch types; done activities are marked separately from scheduled ones.

**Stories:**
- `ACT-UC01` [P1] Sales user schedules a follow-up call on a lead (ACT-R01, ACT-R02, ACT-R03)
  - Given a lead, when a call activity with schedule times is created and linked, then it appears on the lead timeline
  - Given an activity with is_done false, when completed, then is_done becomes true
- `ACT-UC02` [P1] Record changes are audited as system activities (ACT-R05, ACT-R06)
  - Given a lead updated on two attributes, when saved, then two system activities record old and new values
  - Given a person created, when saved, then a done system activity titled as created is attached
- `ACT-UC03` [P2] Meeting invites participants (ACT-R03)
  - Given a meeting activity, when users and persons are added as participants, then each participant row links the activity to that user or person
- `ACT-UC04` [P2] Calendar shows only scheduled engagement types (ACT-R08)
  - Given a note and a system activity plus a call, when the calendar lists activities, then only the call appears
- `ACT-UC05` [P3] Restricted user cannot open an activity outside scope (ACT-R07)
  - Given an activity whose owners are outside the user's scope, when requested, then access is denied

## workflows (WFL) - Automation workflows that react to entity lifecycle events with attribute conditions and a fixed set of actions.
- **Workflow**: id, name, description, entityType, event, conditionType, conditions, actions
- **Webhook**: id, name, url, payload
- `WFL-R01` Workflows bind an entity_type (leads, activities, persons or quotes) to an event: create.after, update.after or delete.before.
- `WFL-R02` Conditions are a JSON list evaluated against entity attributes; empty or incomplete conditions are skipped, condition_type 'and' requires every condition to match while 'or' succeeds on the first match.
- `WFL-R03` Supported actions are update_lead, update_person, send_email_to_person, send_email_to_sales_owner, add_tag, add_note_as_activity and trigger_webhook.
- `WFL-R04` The add_tag action finds a tag by name or creates one with a random palette color owned by the current user, then attaches it to the entity if absent.
- `WFL-R05` The add_note_as_activity action creates a done activity of type note authored by the current user and links it to the triggering entity.
- `WFL-R06` Email actions resolve an email template by id, replace placeholders with entity values and queue the message; a missing template or send failure is swallowed without failing the event.
- `WFL-R07` The trigger_webhook action dispatches the entity payload to a configured webhook; delivery failures are reported and do not break the triggering operation.
- `WFL-R08` An exception inside one workflow's actions is caught and logged so remaining workflows and the triggering request continue.
- `WFL-R09` Workflows are evaluated synchronously inside the entity event dispatch for every matching event name, in repository order.

**Stories:**
- `WFL-UC01` [P1] Administrator automates lead follow-up on creation (WFL-R01, WFL-R02, WFL-R05)
  - Given a workflow on lead.create.after with a condition on lead source, when a matching lead is created, then a note activity is attached to the lead
  - Given a lead that fails the condition, when created, then no action runs
- `WFL-UC02` [P1] Workflow updates related records and notifies people (WFL-R03, WFL-R04, WFL-R06)
  - Given a workflow with update_person and add_tag actions, when it fires, then the linked person attribute is updated and the tag attached
  - Given a send_email_to_person action with a valid template, when it fires, then a queued email goes to the person's addresses with placeholders replaced
- `WFL-UC03` [P2] Workflow notifies external systems via webhook (WFL-R07, WFL-R08)
  - Given a trigger_webhook action, when the event fires, then the entity payload is sent to the webhook URL
  - Given the webhook endpoint fails, when the event completes, then the error is reported and the lead save still succeeds
- `WFL-UC04` [P3] Delete events trigger cleanup workflows (WFL-R01)
  - Given a workflow on quote.delete.before, when a quote is deleted, then matching workflows execute before removal

## users (USR) - Back-office users with roles, permission lists, group membership and per-user data scope controlling record visibility.
- **User**: id, name, email, image, password, apiToken, roleId, status, viewPermission, createdBy
- **Role**: id, name, description, permissionType, permissions, createdBy
- **Group**: id, name, description
- **UserGroup**: userId, groupId
- `USR-R01` A role grants access by permission_type: 'all' permits every action, 'custom' permits only the strings in its permissions array, and a custom role with empty permissions grants nothing.
- `USR-R02` Permission checks short-circuit to allowed when the acting user's role permission_type is 'all'; otherwise the requested permission string must appear in the role permissions.
- `USR-R03` Missing permission on a guarded action aborts with unauthorized (401).
- `USR-R04` User view_permission resolves authorized owner ids: 'global' returns unrestricted, 'group' returns the user plus all members of their groups, 'individual' returns only the user.
- `USR-R05` Record queries are limited to rows whose user_id is inside the authorized owner ids; records without a user_id column are not scoped this way.
- `USR-R06` User creation requires unique email, name and an existing role_id; groups are required when view_permission is 'group' and each group must exist; password is optional and bcrypt-hashed when provided.
- `USR-R07` A non-administrator cannot assign a role or a data scope broader than their own, and cannot manage users whose privileges exceed their own.
- `USR-R08` A non-administrator editing their own account may change only profile fields; changing own role or view_permission is rejected unless the user is an administrator.
- `USR-R09` The primary administrator (id 1) cannot be demoted, rescoped or disabled.
- `USR-R10` created_by records the creator of each user so individual-scope users see only users they created.
- `USR-R11` User creation queues a notification email to the new user; delivery failures are reported without failing the request.
- `USR-R12` User accounts carry an api_token column intended for API authentication; issuance details are outside this spec.

**Stories:**
- `USR-UC01` [P1] Administrator creates a scoped sales user (USR-R01, USR-R04, USR-R06)
  - Given a custom role with lead permissions and view_permission group, when the user is created with two groups, then the user sees own and group members' records
  - Given view_permission group without groups, when submitted, then validation fails
- `USR-UC02` [P1] Privilege escalation is blocked (USR-R07, USR-R08)
  - Given a non-admin editing their own role_id, when saved, then the request is rejected
  - Given a non-admin assigning an administrator role to another user, when submitted, then it is rejected
- `USR-UC03` [P1] Record visibility follows data scope (USR-R04, USR-R05)
  - Given individual scope, when listing leads, then only own leads appear
  - Given group scope with two groups, when listing persons, then own plus all group members' persons appear
  - Given global scope, when listing any entity, then no owner filter applies
- `USR-UC04` [P2] Primary administrator is protected (USR-R09)
  - Given an attempt to disable or rescope user id 1, when submitted, then the change is rejected
- `USR-UC05` [P3] New user receives a welcome notification (USR-R11)
  - Given a successfully created user, when the request completes, then a notification email is queued

## Non-functional
- `NF01` Money fields (lead_value, price, totals, discounts, taxes, adjustments) are decimal(12,4) and item-level money inputs must be numeric and non-negative.
- `NF02` Every owned record carries user_id and visibility is resolved through the owner's view_permission scope (global, group, individual); out-of-scope access aborts with 401.
- `NF03` Record timestamps are stored by the framework and formatted for display; schedule_from and schedule_to are optional datetimes on activities.
- `NF04` Custom attribute values are stored separately per entity through the attribute system; entity_type values are 'leads', 'persons', 'quotes' and similar plural codes.
- `NF05` Entity create/update/delete side effects produce 'system' activities attached to the entity, capturing old and new attribute values.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d8f5615 on the 2.2 branch; coverage is partial and focused on core CRM entities.
- `A02` Role permission strings are referenced by action name but the full permission catalog is not enumerated.
- `A03` Pipeline and stage metadata (names, probabilities, rotten_days) is administrator-configurable; shipped defaults are described as seeded.

## Constraints
- **team**: na: upstream krayin/laravel-crm (Webkul) maintained by a small core team; no fixed delivery team
- **deadline**: na: no fixed deadline; continuous development on the 2.2 branch
- **budget_monthly**: na: no budget; MIT-licensed self-hosted CRM
- **infra_allowed**: ['MySQL-compatible database', 'filesystem or object storage for uploads', 'SMTP mail transport', 'sync or queued job runner']
- **infra_forbidden**: ['databases without JSON column support']

## Technical plan
- **backend**: PHP 8.3 + Laravel 12, modular monolith under packages/Webkul/{Lead,Contact,Activity,Quote,User,Automation,...}
- **data_access**: Eloquent models behind repositories bound via contracts in each module's service provider
- **database**: MySQL (DB_CONNECTION=mysql) with JSON columns for attributes, emails and conditions
- **queue**: Laravel queue (QUEUE_CONNECTION=sync by default, Redis/database drivers supported) for mail and notifications
- **frontend**: server-rendered Blade admin views with JS assets bundled by Vite
- **money**: decimal(12,4) columns for all money fields (NF01)
- `D01` The CRM is a modular monolith: each domain lives in packages/Webkul/<Module> with its own providers, repositories, routes and migrations
  - because: modules must be installable and upgradable independently while sharing the Laravel container (upstream convention)
  - rejected: a single flat app/ tree or separate services per domain
  - accepted_loss: cross-module calls still share one process and database
  - revisit_when: a module needs independent deployment
- `D02` Record visibility is resolved through the owner's view_permission data scope (global, group, individual) inside queries
  - because: out-of-scope records must be invisible in listings and denied on write, not just hidden in the UI (NF02, LEAD-R11, USR-R04, USR-R05)
  - rejected: UI-level filtering or post-query checks only
  - accepted_loss: every query must compute authorized owner ids
  - revisit_when: row-level security moves enforcement into the database
- `D03` Entity lifecycle side effects are captured as 'system' activities via a model trait on create/update/delete
  - because: audit history must be automatic and attached to the entity without per-controller code (NF05, ACT-R05, ACT-R06, CON-R10)
  - rejected: explicit logging calls in each controller
  - accepted_loss: activity rows are written synchronously inside the request
  - revisit_when: audit volume requires asynchronous or append-only storage
- `D04` Automation workflows are evaluated synchronously inside entity event dispatch, in repository order, with per-workflow exception isolation
  - because: workflow effects (tags, notes, emails, webhooks) must observe the committed entity state deterministically (WFL-R08, WFL-R09)
  - rejected: a queue-based workflow engine with eventual execution
  - accepted_loss: slow email/webhook actions lengthen the triggering request
  - revisit_when: workflow latency or volume demands queued execution
- `D05` Client-submitted item money fields are validated as non-negative numerics and persisted without server-side recomputation
  - because: quote and lead totals are stored client-computed values; the server trusts validated input for compatibility (NF01, QUO-R04, QUO-R05)
  - rejected: recomputing all totals server-side on every write
  - accepted_loss: malformed or stale client totals can be persisted
  - revisit_when: upstream moves to server-authoritative totals

## Data model
- **Activity**: id, title, type, location, comment, additional, scheduleFrom, scheduleTo, isDone, userId
  - activityId -> Participant (one-to-many)
  - activityId -> ActivityFile (one-to-many)
  - userId -> User (many-to-one)
- **Participant**: id, activityId, userId, personId
  - activityId -> Activity (many-to-one)
  - userId -> User (many-to-one)
  - personId -> Person (many-to-one)
- **ActivityFile**: id, activityId
  - activityId -> Activity (many-to-one)
- **Person**: id, name, emails, contactNumbers, jobTitle, userId, organizationId, uniqueId
  - organizationId -> Organization (many-to-one)
  - userId -> User (many-to-one)
  - person_tag -> Tag (many-to-many)
  - personId -> Lead (one-to-many)
  - personId -> Quote (one-to-many)
- **Organization**: id, name, address, userId
  - organizationId -> Person (one-to-many)
  - userId -> User (many-to-one)
- **Tag**: id, name, color, userId
  - person_tag -> Person (many-to-many)
  - lead_tag -> Lead (many-to-many)
  - userId -> User (many-to-one)
- **Lead**: id, title, description, leadValue, status, lostReason, expectedCloseDate, closedAt, userId, personId, leadSourceId, leadTypeId, leadPipelineId, leadPipelineStageId, createdAt
  - personId -> Person (many-to-one)
  - userId -> User (many-to-one)
  - leadPipelineId -> Pipeline (many-to-one)
  - leadPipelineStageId -> Stage (many-to-one)
  - leadId -> LeadProduct (one-to-many)
  - lead_tag -> Tag (many-to-many)
  - quote_lead -> Quote (many-to-many)
- **Pipeline**: id, name, rottenDays, isDefault
  - leadPipelineId -> Stage (one-to-many)
  - leadPipelineId -> Lead (one-to-many)
- **Stage**: id, code, name, probability, sortOrder, leadPipelineId
  - leadPipelineId -> Pipeline (many-to-one)
  - leadPipelineStageId -> Lead (one-to-many)
- **LeadProduct**: id, leadId, productId, amount, quantity, price
  - leadId -> Lead (many-to-one)
- **Quote**: id, subject, description, billingAddress, shippingAddress, discountPercent, discountAmount, taxAmount, adjustmentAmount, subTotal, grandTotal, expiredAt, userId, personId, createdAt
  - personId -> Person (many-to-one)
  - userId -> User (many-to-one)
  - quoteId -> QuoteItem (one-to-many)
  - quote_lead -> Lead (many-to-many)
- **QuoteItem**: id, quoteId, productId, name, quantity, price, total, discountAmount, taxAmount, finalTotal
  - quoteId -> Quote (many-to-one)
- **User**: id, name, email, image, password, apiToken, roleId, status, viewPermission, createdBy
  - roleId -> Role (many-to-one)
  - user_group -> Group (many-to-many)
  - userId -> Activity (one-to-many)
  - userId -> Lead (one-to-many)
  - userId -> Quote (one-to-many)
  - userId -> Person (one-to-many)
- **Role**: id, name, description, permissionType, permissions, createdBy
  - roleId -> User (one-to-many)
- **Group**: id, name, description
  - user_group -> User (many-to-many)
- **UserGroup**: userId, groupId
  - userId -> User (many-to-one)
  - groupId -> Group (many-to-one)
- **Workflow**: id, name, description, entityType, event, conditionType, conditions, actions
  - trigger_webhook -> Webhook (one-to-many)
- **Webhook**: id, name, url, payload

## Contracts
- Contract `crm_api` [http] browser_clients -> leads -> quotes -> contacts -> activities -> workflows -> users (LEAD-R04, QUO-R01, CON-R01, ACT-R02, USR-R03, USR-R06)
  - idempotency: entity updates are applied per record id; quick-add flows create-or-reuse inline persons deterministically (LEAD-R08, QUO-R02)
- Contract `workflow_dispatch` [event] ['leads', 'quotes', 'contacts', 'activities'] -> workflows (WFL-R01, WFL-R02, WFL-R08, WFL-R09)
  - idempotency: workflows match on entity_type plus event name and run in repository order on every dispatch (WFL-R01, WFL-R09)
  - on_failure: an exception inside one workflow's actions is caught and logged so remaining workflows and the request continue (WFL-R08)
- Contract `webhook_delivery` [event] workflows -> webhook_endpoints (WFL-R07)
  - idempotency: each trigger_webhook action dispatches the entity payload once per matching workflow evaluation (WFL-R07)
  - on_failure: delivery failures are reported and do not fail the triggering request (WFL-R07)
- Contract `email_actions` [job] ['workflows', 'users'] -> mail_transport (WFL-R03, WFL-R06, USR-R11)
  - idempotency: email actions resolve a template, replace placeholders and queue one message per action evaluation (WFL-R06)
  - on_failure: a missing template skips the send and delivery failures are reported without failing the request (WFL-R06, USR-R11)
- Contract `quote_pdf` [job] quotes -> pdf_renderer (QUO-R09)
  - idempotency: the PDF is named Quote_<subject>_<creation date> and regenerated per render request (QUO-R09)
  - on_failure: na: rendering errors surface to the requester; no persisted artifact to reconcile
- Contract `activity_audit_trail` [event] ['leads', 'quotes', 'contacts'] -> activities (ACT-R05, ACT-R06, CON-R10)
  - idempotency: one system activity per changed attribute set per update, capturing old and new values (ACT-R05, CON-R10)
  - on_failure: na: activity logging runs inside the same request; a failure aborts with the record change

---
Gate status: OK
