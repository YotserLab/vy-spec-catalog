# Spec (generated; do not edit)

**Self-hosted CRM where sales teams convert leads into accounts, contacts and opportunities, run campaigns, control access via roles and automate work with workflow rules.**  (size M)

**Users:** admin: System administrator who configures modules, roles, security groups and global settings; sales_rep: Regular user who owns and works leads, accounts, contacts, opportunities and campaigns assigned to them; sales_manager: User with elevated module access who reviews pipelines and reports across teams; campaign_manager: User who plans campaigns, manages target lists and reviews campaign tracking logs

**Scope:** lead capture, qualification status and conversion into contact, account and opportunity; account hierarchy, contact relationships and opportunity sales pipeline with stage probability; campaign planning, types, budget tracking, tracker links and campaign log activities; role-based and security-group access control per module and action; workflow rules with conditions, actions and scheduler or on-save triggers

**Out of scope:** user authentication, sessions, password and MFA handling; email delivery infrastructure, SMTP configuration and bounce processing mechanics; invoice, contract, quote and product catalog (AOS) modules; report builder (AOR), portal, mobile and API endpoint implementation details; project management (AM), knowledge base (AOK), cases and bugs modules

## leads (LEAD) - Lead capture, qualification status and one-shot conversion into contact, account and opportunity records.
- **Lead**: id, first_name, last_name, salutation, title, department, account_name, account_id, lead_source, status, status_description, converted, contact_id, opportunity_id, campaign_id, email1, phone_work, phone_mobile, phone_fax, phone_other, primary_address_street, primary_address_city, primary_address_state, primary_address_postalcode, primary_address_country, deleted, created_by, assigned_user_id
- States Lead: New -> Assigned -> In Process -> Converted | Recycled | Dead
- `LEAD-R01` Lead status is one of New, Assigned, In Process, Converted, Recycled or Dead.
- `LEAD-R02` Lead source is one of the defined origins (Cold Call, Existing Customer, Self Generated, Employee, Partner, Public Relations, Direct Mail, Conference, Trade Show, Web Site, Word of mouth, Email, Campaign, Other) or empty.
- `LEAD-R03` Lead default source is Self Generated and default status is New when not provided.
- `LEAD-R04` A lead record carries a converted flag that stays 0 until the lead is converted.
- `LEAD-R05` Converting a lead requires creating a Contact and optionally an Account; Opportunity, Note, Call, Meeting and Task panels are optional.
- `LEAD-R06` On conversion the created records copy lead data and the converted lead stores the new contact_id, account_id and opportunity_id.
- `LEAD-R07` After conversion the lead status is set to Converted and its converted flag is set to 1 in the same save.
- `LEAD-R08` A Call or Meeting created during conversion must have a positive total duration in hours plus minutes.
- `LEAD-R09` When a converted lead has a campaign_id and a Contact is created, a campaign log entry with activity_type contact is recorded against that campaign.
- `LEAD-R10` If the lead photo file exists and the new contact references the same photo, the photo file is copied to the contact's upload path during conversion.
- `LEAD-R11` Leads matching existing records by name or email surface an advisory duplicates screen before save rather than blocking the write.
- `LEAD-R12` Leads deleted with the deleted flag are hidden from normal lists and visible only through the recycle bin view.
- `LEAD-R13` Leads can be captured externally through Web-to-Lead forms that populate webtolead_* fields.

**Stories:**
- `LEAD-UC01` [P1] Sales rep captures and qualifies a new lead (LEAD-R01, LEAD-R02, LEAD-R03)
  - Given a lead created without status or source, when it is saved, then status is New and source is Self Generated
  - Given a lead form with an invalid status value, when validation runs, then the write is rejected
- `LEAD-UC02` [P1] Sales rep converts a qualified lead into customer records (LEAD-R04, LEAD-R05, LEAD-R06, LEAD-R07)
  - Given a lead in In Process, when the rep converts it with a contact and account, then contact and account records exist, the lead status is Converted with converted flag 1 and the lead references the new record ids
  - Given the conversion form, when no account panel is filled, then conversion is blocked because account creation is required
- `LEAD-UC03` [P2] Conversion also creates follow-up activities (LEAD-R05, LEAD-R08)
  - Given a lead being converted, when the rep adds a Call with zero total duration, then the conversion form rejects it
  - Given a lead being converted with a Task panel, when the rep saves, then the task is linked to the new records
- `LEAD-UC04` [P2] Campaign-attributed lead conversion feeds campaign metrics (LEAD-R09)
  - Given a lead created by a campaign, when it converts and produces a contact, then a campaign log entry of type contact is recorded for that campaign
- `LEAD-UC05` [P3] Rep avoids duplicate leads (LEAD-R11)
  - Given an existing lead with the same name, when a rep saves a matching lead, then a duplicates screen lists the candidate before the write completes

## sales (SALE) - Account hierarchy, contact records and the opportunity pipeline with stage-based probability and currency amounts.
- **Account**: id, name, parent_id, parent_name, industry, sic_code, email_opt_out, invalid_email, email1, phone_office, website, billing_address_street, billing_address_city, billing_address_state, billing_address_postalcode, billing_address_country, shipping_address_street, deleted, created_by
- **Contact**: id, first_name, last_name, salutation, title, department, account_name, account_id, reports_to_id, reports_to_name, lead_source, email1, email_opt_out, invalid_email, phone_work, phone_mobile, phone_fax, phone_other, primary_address_street, deleted, created_by
- **Opportunity**: id, name, opportunity_type, account_name, account_id, campaign_id, lead_source, amount, amount_usdollar, currency_id, date_closed, next_step, sales_stage, probability, deleted, created_by
- States Opportunity: Prospecting -> Qualification -> Needs Analysis -> Value Proposition -> Id. Decision Makers -> Perception Analysis -> Proposal/Price Quote -> Negotiation/Review -> Closed Won | Closed Lost
- `SALE-R01` An account requires a name and may reference a parent account through parent_id, forming an account hierarchy.
- `SALE-R02` A contact optionally belongs to an account via account_name and account_id and may reference a manager through reports_to_id.
- `SALE-R03` Contact names are stored as first_name and last_name with optional salutation, title and department.
- `SALE-R04` An opportunity requires name, account, amount, date_closed and sales_stage to be saved.
- `SALE-R05` Sales stage is one of Prospecting, Qualification, Needs Analysis, Value Proposition, Id. Decision Makers, Perception Analysis, Proposal/Price Quote, Negotiation/Review, Closed Won or Closed Lost, defaulting to Prospecting.
- `SALE-R06` Each defined sales stage maps to a fixed default probability percentage, from Prospecting 10 up to Closed Won 100 and Closed Lost 0.
- `SALE-R07` The amount field stores the unconverted deal amount while amount_usdollar stores the display-formatted amount in the record's currency.
- `SALE-R08` Opportunity type is one of Existing Business or New Business, or empty.
- `SALE-R09` Closed Won and Closed Lost are the terminal pipeline stages with probability 100 and 0 respectively.
- `SALE-R10` Contacts and opportunities are linked through a relationship join so a contact can be associated with an opportunity.
- `SALE-R11` Accounts and contacts carry email_opt_out and invalid_email flags that suppress outbound email to the record.
- `SALE-R12` Opportunities support duplicate detection with merge capability; accounts and contacts show an advisory duplicates screen before save.
- `SALE-R13` The next_step field records the planned follow-up action text for an open opportunity.

**Stories:**
- `SALE-UC01` [P1] Sales rep creates an account hierarchy and contacts (SALE-R01, SALE-R02, SALE-R03)
  - Given a parent account, when a rep creates a child account with parent_id set, then the child is linked in the hierarchy
  - Given a contact form with an account selected, when saved, then the contact stores the account id and name
- `SALE-UC02` [P1] Sales rep opens and progresses an opportunity (SALE-R04, SALE-R05, SALE-R06, SALE-R09)
  - Given the opportunity form, when name, account, amount, date_closed or sales_stage is missing, then the save is rejected
  - Given an opportunity in Negotiation/Review, when the rep moves it to Closed Won, then the pipeline stage and probability reflect the closed outcome
- `SALE-UC03` [P2] Opportunity tracks multi-currency amount (SALE-R07)
  - Given an opportunity with a non-USD currency, when saved, then amount keeps the native value and amount_usdollar holds the formatted display value
- `SALE-UC04` [P2] Marketing suppression on account and contact records (SALE-R11)
  - Given a contact flagged email_opt_out, when a campaign targets the record, then outbound email is suppressed for it
- `SALE-UC05` [P3] Rep merges duplicate opportunities (SALE-R12)
  - Given two opportunities flagged as duplicates, when a manager merges them, then a single surviving record retains the merged data

## campaigns (CAMP) - Marketing campaign planning, types, budgets, tracker links and per-target activity logging.
- **Campaign**: id, name, campaign_type, status, start_date, end_date, budget, expected_revenue, actual_cost, currency_id, impressions, description, deleted, created_by
- **CampaignTracker**: id, campaign_id, tracker_name, tracker_url, deleted
- **CampaignLog**: id, campaign_id, target_tracker_key, target_id, target_type, activity_type, activity_date, related_id, related_type, archived, hits, list_id, deleted
- States Campaign: Planning -> Active -> Inactive -> Complete
- `CAMP-R01` Campaign status is one of Planning, Active, Inactive or Complete.
- `CAMP-R02` Campaign type is one of Telesales, Mail, Email, Print, Web, Radio, Television, NewsLetter or Survey.
- `CAMP-R03` Campaign end_date is required and start_date must be before end_date when both are set.
- `CAMP-R04` Each campaign can define named tracker links with a tracker_name and tracker_url used as merge placeholders in campaign content.
- `CAMP-R05` Campaign monetary fields budget, expected_revenue and actual_cost are paired with a currency_id reference.
- `CAMP-R06` A campaign log entry is identified by campaign_id plus target_tracker_key, target_id and target_type where target_type is a module such as Contacts or Leads.
- `CAMP-R07` Campaign log activity_type is one of targeted, send error, invalid email, link, viewed, removed, lead, contact, blocked or Survey.
- `CAMP-R08` Each click-thru on a tracked link increments the hits counter of the matching campaign log row.
- `CAMP-R09` When a lead carrying campaign_id converts into a contact, a campaign log row with activity_type contact is created for that campaign.
- `CAMP-R10` A target opting out produces a campaign log activity of type removed and is reflected in the record's email suppression flags.
- `CAMP-R11` Campaigns and their logs are soft-deleted via the deleted flag and excluded from normal queries.
- `CAMP-R12` Campaign log rows can be archived via the archived flag without deleting them.

**Stories:**
- `CAMP-UC01` [P1] Campaign manager plans and schedules a campaign (CAMP-R01, CAMP-R02, CAMP-R03, CAMP-R05)
  - Given the campaign form, when type, status or end_date is missing or invalid, then the save is rejected
  - Given a start_date after end_date, when validation runs, then the write is rejected
- `CAMP-UC02` [P1] Campaign tracks recipient engagement (CAMP-R04, CAMP-R06, CAMP-R07, CAMP-R08)
  - Given a sent email campaign, when a recipient clicks a tracker link, then a campaign log row records the link activity and hits increments
  - Given a bounced address, when the bounce is processed, then a log row records the send error or invalid email activity
- `CAMP-UC03` [P2] Lead conversion attributes new contacts to the campaign (CAMP-R09)
  - Given a lead created through a campaign, when it converts into a contact, then a campaign log row of type contact exists for that campaign
- `CAMP-UC04` [P2] Recipient opts out of future campaign email (CAMP-R07, CAMP-R10)
  - Given an active campaign targeting a contact, when the contact opts out, then a removed activity is logged and the contact's email suppression flag is set
- `CAMP-UC05` [P3] Manager reviews campaign cost and revenue (CAMP-R05)
  - Given a completed campaign, when the manager opens ROI detail, then budget, expected_revenue and actual_cost are compared in the campaign currency

## access (ACL) - Role-based and security-group access control evaluated per module and per action with owner-scoped and group-scoped grants.
- **ACLRole**: id, name, description, deleted, date_modified
- **ACLRoleUser**: role_id, user_id
- **SecurityGroup**: id, name, deleted
- **SecurityGroupUser**: group_id, user_id
- **User**: id, user_name, is_admin, user_type, status
- **ACLAction**: id, category, acltype, name, aclaccess, deleted
- `ACL-R01` Access levels are numeric tiers where Disabled is -98, None is -99, Owner is 75, Group is 80, Enabled is 89, All is 90 and Admin is 99.
- `ACL-R02` A module is usable only when its module-level access action is at least ACL_ALLOW_ENABLED (89); below that the module is hidden and blocked.
- `ACL-R03` Per-action access for view, list, edit and delete supports All, Owner, Default and None levels independently of module access.
- `ACL-R04` An administrator user bypasses all ACL checks regardless of role assignments.
- `ACL-R05` Effective access for a user is the maximum level granted across all roles assigned to that user.
- `ACL-R06` Owner-level access grants the action only on records whose assigned user or created-by user matches the current user.
- `ACL-R07` Security groups grant module access to their member users and can be required as a precondition for specific actions.
- `ACL-R08` The Calendar pseudo-category grants access when any of Calls, Meetings or Tasks grants the requested action.
- `ACL-R09` The Activities pseudo-category grants access when any of Calls, Meetings, Tasks, Emails or Notes grants the requested action.
- `ACL-R10` Roles are assigned to users through a role-user relationship and roles themselves can be enabled or disabled.
- `ACL-R11` Computed access decisions are cached per user in the session and invalidated when role or group assignments change.
- `ACL-R12` Modules below the enabled threshold are removed from navigation and list views through disabled module filtering.
- `ACL-R13` Line-item categories such as product quotes inherit access when any of the parent quote, invoice or contract modules grants the action.

**Stories:**
- `ACL-UC01` [P1] Admin configures module access per role (ACL-R02, ACL-R03, ACL-R05)
  - Given a role, when the admin sets the edit action on a module to Owner, then only the record owner can edit it for users holding that role
  - Given a module access set to Disabled, when a non-admin user logs in, then the module is absent from navigation and requests are blocked
- `ACL-UC02` [P1] Admin bypasses restrictions (ACL-R04)
  - Given a module disabled for a role, when an administrator user requests it, then access is granted
- `ACL-UC03` [P2] Sales team shares access through a security group (ACL-R07)
  - Given a security group with members, when the group is granted access to a module, then every member can perform the granted action
- `ACL-UC04` [P2] Calendar visibility follows constituent modules (ACL-R08, ACL-R09)
  - Given a user with view access only on Tasks, when opening the Calendar or Activities view, then access is granted because one constituent module allows it
- `ACL-UC05` [P3] Role change takes effect after cache invalidation (ACL-R05, ACL-R11)
  - Given a user whose role lost edit access, when the assignment changes and the session cache clears, then subsequent requests are denied

## workflow (WF) - Module-scoped automation rules with conditions and actions triggered on save or by the scheduler.
- **AOW_WorkFlow**: id, name, status, flow_module, run_when, run_on, multiple_runs, deleted, created_by
- **AOW_Condition**: id, aow_workflow_id, condition_lines, deleted
- **AOW_Action**: id, aow_workflow_id, name, type, action_lines, deleted
- **AOW_Processed**: id, aow_workflow_id, parent_id, parent_type, status, deleted
- States AOW_Processed: Pending -> Running -> Complete | Failed
- `WF-R01` A workflow status is Active or Inactive and only Active workflows execute.
- `WF-R02` run_when scopes the trigger to Always, On_Save (only on save) or In_Scheduler (only in scheduler runs).
- `WF-R03` run_on scopes which records trigger the flow: All_Records, New_Records or Modified_Records.
- `WF-R04` Condition lines combine with And or Or operators and support condition types Value, Field, Any_Change, SecurityGroup, Date and Multi (one of).
- `WF-R05` Workflow action types are Modify Record, Create Record, Send Email and Compute Field.
- `WF-R06` Action assignment options target ALL users, all users in a role, or all users in a security group, with Round Robin, Least Busy and Random distribution strategies.
- `WF-R07` Each flow execution is journaled as an AOW_Processed record with status Pending, Running, Complete or Failed, and each action result is tracked individually.
- `WF-R08` A workflow without multiple_runs skips records that already have a Complete processed entry for that flow.
- `WF-R09` On record save, workflows whose run_when allows On_Save or Always evaluate conditions against the saved record.
- `WF-R10` Date actions compute offsets in minutes, hours, days, weeks, months, years or business hours relative to now, today or another field.
- `WF-R11` Workflows are bound to a single flow_module and respect the deleted flag on the workflow and its conditions and actions.

**Stories:**
- `WF-UC01` [P1] Admin automates a field update on record save (WF-R01, WF-R02, WF-R03, WF-R05, WF-R09)
  - Given an Active workflow on Leads with run_when On_Save and run_on Modified_Records, when a lead is edited, then matching actions run once
  - Given the same workflow set to Inactive, when a lead is saved, then no action executes
- `WF-UC02` [P1] Flow assigns records by round robin (WF-R06, WF-R07)
  - Given a Create Record action with Round Robin assignment, when the flow fires for successive records, then assignments rotate across the target user pool and each run is journaled
- `WF-UC03` [P2] Flow sends email to role members (WF-R04, WF-R05, WF-R06)
  - Given a Send Email action targeting all users in a role, when the condition matches, then the email is queued for every member of that role
- `WF-UC04` [P2] Scheduler-only flow runs in batch (WF-R02)
  - Given a workflow with run_when In_Scheduler, when a record is saved interactively, then the flow does not run until the scheduler executes it
- `WF-UC05` [P3] Single-run flow does not repeat on unchanged records (WF-R08)
  - Given a workflow without multiple_runs, when a record already processed to Complete is saved again, then the flow skips that record

## Non-functional
- `NF01` Records are soft-deleted via a deleted flag and most queries exclude deleted rows rather than physically removing data.
- `NF02` Access decisions are cached per user session and recomputed from role assignments plus per-module action overrides.
- `NF03` Monetary campaign fields (budget, expected revenue, actual cost) use decimal currency values paired with a currency reference.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream salesagility/SuiteCRM at commit d3c0bc80dea550721e598833b9f4498d926e22ed on the hotfix branch.
- `A02` Coverage focuses on the classic SugarCRM-derived module system; SuiteCRM 8 frontend/API layers are described only where they change domain behavior.
- `A03` Activities (Calls, Meetings, Tasks, Notes, Emails) are treated as side effects of the CRM domains rather than a separate domain.
- `A04` Lead status transitions are described as value sets and conversion effects; no server-side state machine enforcement was verified in the legacy controllers, so transitions are treated as role-gated edits.
- `A05` Duplicate detection is treated as advisory because the duplicates screen lists matches before save without hard-blocking the write.

## Constraints
- **team**: salesagility company plus open-source community contributors
- **deadline**: na: continuous-release open-source CRM, not deadline-bound
- **budget_monthly**: na: self-hosted PHP deployment; no recurring infrastructure budget
- **infra_allowed**: ['PHP 8.1 runtime behind Apache or nginx', 'MySQL or MariaDB via the mysqli extension', 'Optional Elasticsearch for full-text search', 'cron.php scheduled jobs for workflow scheduler and trackers', 'SMTP email delivery via PHPMailer']
- **infra_forbidden**: ['kubernetes as a runtime requirement', 'kafka', 'service mesh', 'mandatory Redis']

## Technical plan
- **backend**: PHP 8.1 monolith; legacy entry-point scripts plus BeanFactory, Slim 3 controllers for the V8 API
- **database**: MySQL or MariaDB via mysqli; soft-delete flags on most tables
- **frontend**: Server-rendered Smarty templates with legacy JavaScript; SuiteCRM 8 frontend consumes the V8 API
- **scheduling**: cron.php entry point driving workflow scheduler runs and campaign tracker maintenance
- **integrations**: PHPMailer/SMTP for email, optional Elasticsearch, OAuth2 and SAML libraries on the classpath
- **deployment**: Traditional PHP hosting (Apache/nginx + PHP-FPM) or Docker image
- `D01` Keep the SugarCRM-derived module/Bean architecture with per-module controllers and metadata-driven lists
  - because: constraints.team includes community contributors maintaining a large legacy codebase; module conventions keep changes local
  - rejected: Rewrite into a modern MVC/framework migration; strangler-fig API-first rewrite
  - accepted_loss: Inconsistent patterns across modules and legacy global-state helpers
  - revisit_when: SuiteCRM 8 API coverage makes the legacy entry points obsolete
- `D02` Soft-delete records via a deleted flag and exclude them in queries instead of physical deletes (NF01)
  - because: CRM audit expectations and recycle-bin views require recoverable records; constraints forbid heavy infra so no temporal tables
  - rejected: Physical deletes with audit-log compensation; database-level temporal tables
  - accepted_loss: Every query must remember the deleted filter; storage grows over time
  - revisit_when: Storage or query performance degrades at high record volumes
- `D03` Compute effective access as the max level across a user's roles, cached per session (NF02, ACL-R05, ACL-R11)
  - because: Role and security-group checks run on every request; caching keeps the legacy PHP runtime fast under constraints.infra_allowed
  - rejected: Row-level security in MySQL; external authorization service
  - accepted_loss: Stale access decisions until session cache invalidation on assignment change
  - revisit_when: Real-time permission revocation becomes a compliance requirement
- `D04` Run workflow scheduler and tracker maintenance through cron.php invocations instead of a daemon or queue
  - because: constraints.infra_forbidden rules out mandatory brokers; cron is already the upstream scheduling mechanism
  - rejected: Persistent job queue (Redis/RabbitMQ); always-on worker daemon
  - accepted_loss: Scheduler granularity limited to cron frequency; no sub-minute execution
  - revisit_when: Workflows need near-real-time scheduled execution

## Data model
- **ACLRole**: id: int, name: string, description: string, deleted: bool, date_modified: timestamp
  - users -> ACLRoleUser (one-to-many)
- **ACLRoleUser**: role_id: int FK, user_id: int FK
  - role_id -> ACLRole (many-to-one)
  - user_id -> User (many-to-one)
- **SecurityGroup**: id: int, name: string, deleted: bool
  - users -> SecurityGroupUser (one-to-many)
- **SecurityGroupUser**: group_id: int FK, user_id: int FK
  - group_id -> SecurityGroup (many-to-one)
  - user_id -> User (many-to-one)
- **User**: id: int, user_name: string, is_admin: bool, user_type: string, status: string
- **ACLAction**: id: int, category: string, acltype: string, name: string, aclexplicit: int, aclaccess: int, deleted: bool
- **Campaign**: id: int, name: string, campaign_type: enum, status: enum(Planning,Active,Inactive,Complete), start_date: date, end_date: date, budget: decimal, expected_revenue: decimal, actual_cost: decimal, currency_id: FK, impressions: int, description: text, deleted: bool, created_by: int FK
  - trackers -> CampaignTracker (one-to-many)
  - logs -> CampaignLog (one-to-many)
  - created_by -> User (many-to-one)
- **CampaignTracker**: id: int, campaign_id: int FK, tracker_name: string, tracker_url: url, deleted: bool
  - campaign_id -> Campaign (many-to-one)
- **CampaignLog**: id: int, campaign_id: int FK, target_tracker_key: string, target_id: int, target_type: string, activity_type: enum, activity_date: datetime, related_id: int, related_type: string, archived: bool, hits: int, list_id: int, deleted: bool
  - campaign_id -> Campaign (many-to-one)
- **Lead**: id: int, first_name: string, last_name: string, salutation: string, title: string, department: string, account_name: string, account_id: int FK, lead_source: string, status: enum(New,Assigned,In Process,Converted,Recycled,Dead), status_description: string, converted: bool, contact_id: int FK, opportunity_id: int FK, campaign_id: int FK, email1: string, phone_work: string, phone_mobile: string, phone_fax: string, phone_other: string, primary_address_street: string, primary_address_city: string, primary_address_state: string, primary_address_postalcode: string, primary_address_country: string, deleted: bool, created_by: int FK, assigned_user_id: int FK
  - account_id -> Account (many-to-one)
  - contact_id -> Contact (many-to-one)
  - opportunity_id -> Opportunity (many-to-one)
  - campaign_id -> Campaign (many-to-one)
  - assigned_user_id -> User (many-to-one)
- **Account**: id: int, name: string, parent_id: int FK, parent_name: string, industry: string, sic_code: string, email_opt_out: bool, invalid_email: bool, email1: string, phone_office: string, website: string, billing_address_street: string, billing_address_city: string, billing_address_state: string, billing_address_postalcode: string, billing_address_country: string, shipping_address_street: string, deleted: bool, created_by: int FK
  - parent_id -> Account (many-to-one)
  - created_by -> User (many-to-one)
- **Contact**: id: int, first_name: string, last_name: string, salutation: string, title: string, department: string, account_name: string, account_id: int FK, reports_to_id: int FK, reports_to_name: string, lead_source: string, email1: string, email_opt_out: bool, invalid_email: bool, phone_work: string, phone_mobile: string, phone_fax: string, phone_other: string, primary_address_street: string, deleted: bool, created_by: int FK
  - account_id -> Account (many-to-one)
  - reports_to_id -> Contact (many-to-one)
  - created_by -> User (many-to-one)
- **Opportunity**: id: int, name: string, opportunity_type: string, account_name: string, account_id: int FK, campaign_id: int FK, lead_source: string, amount: decimal, amount_usdollar: decimal, currency_id: int FK, date_closed: date, next_step: string, sales_stage: string, probability: int, deleted: bool, created_by: int FK
  - account_id -> Account (many-to-one)
  - campaign_id -> Campaign (many-to-one)
  - created_by -> User (many-to-one)
- **AOW_WorkFlow**: id: int, name: string, status: enum(Active,Inactive), flow_module: string, run_when: enum(Always,On_Save,In_Scheduler), run_on: enum(All_Records,New_Records,Modified_Records), multiple_runs: bool, deleted: bool, created_by: int FK
  - conditions -> AOW_Condition (one-to-many)
  - actions -> AOW_Action (one-to-many)
  - processed -> AOW_Processed (one-to-many)
- **AOW_Condition**: id: int, aow_workflow_id: int FK, condition_lines: json, deleted: bool
  - aow_workflow_id -> AOW_WorkFlow (many-to-one)
- **AOW_Action**: id: int, aow_workflow_id: int FK, name: string, type: string, action_lines: json, deleted: bool
  - aow_workflow_id -> AOW_WorkFlow (many-to-one)
- **AOW_Processed**: id: int, aow_workflow_id: int FK, parent_id: int, parent_type: string, status: enum(Pending,Running,Complete,Failed), deleted: bool
  - aow_workflow_id -> AOW_WorkFlow (many-to-one)

## Contracts
- Contract `web_to_lead_capture` [http] Web-to-Lead forms -> leads (L, E, A, D, -, R, 1, 1,  , L, E, A, D, -, R, 1, 3)
  - idempotency: Repeated submissions create separate lead rows; duplicate detection is advisory only
- Contract `campaign_tracker_hit` [http] Campaign email recipients -> campaigns (C, A, M, P, -, R, 0, 4,  , C, A, M, P, -, R, 0, 6,  , C, A, M, P, -, R, 0, 8)
  - idempotency: Each click increments hits on the matching campaign log row keyed by campaign_id + target_tracker_key + target
- Contract `workflow_scheduler_run` [job] SuiteCRM cron daemon -> workflow (W, F, -, R, 0, 2,  , W, F, -, R, 0, 7,  , W, F, -, R, 0, 8,  , W, F, -, R, 1, 1)
  - idempotency: Flows without multiple_runs skip records already holding a Complete AOW_Processed entry (WF-R08)
  - on_failure: Failed executions are journaled as AOW_Processed status Failed and retried on the next scheduler run
- Contract `crm_web_ui` [screen] SuiteCRM frontend -> leads -> sales -> campaigns -> access -> workflow (L, E, A, D, -, R, 0, 1,  , S, A, L, E, -, R, 0, 1,  , C, A, M, P, -, R, 0, 1,  , A, C, L, -, R, 0, 2,  , W, F, -, R, 0, 1)
  - idempotency: List and detail screens are read-only renders; writes go through module save handlers
- Contract `v8_rest_api` [http] SuiteCRM frontend -> sales (S, A, L, E, -, R, 0, 3,  , S, A, L, E, -, R, 0, 7,  , S, A, L, E, -, R, 1, 2)
  - idempotency: V8 JSON:API endpoints follow HTTP method semantics per record id

---
Gate status: OK
