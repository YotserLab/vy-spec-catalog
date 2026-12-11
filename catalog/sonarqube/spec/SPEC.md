# Spec (generated; do not edit)

**Server for continuous inspection of code quality that ingests scanner analysis reports, computes measures and issues, evaluates quality gates and exposes results through a web API and UI.**  (size L)

**Users:** developer: Engineer who browses projects, reviews and resolves issues, comments and assigns work; project_admin: User with admin rights on a project who manages its settings, permissions, quality profile and gate assignment; issue_admin: User with issue administration rights on a project who can resolve, close, reopen and bulk-change issues; instance_admin: Server administrator who manages global settings, quality gates, profiles, users, groups and provisioning; scanner: CI job or IDE plugin that submits analysis reports using a project analysis token; alm: Application lifecycle manager (GitHub, GitLab, Azure DevOps, Bitbucket) that syncs pull request and branch metadata

**Scope:** project, branch and pull request components with visibility and provisioning; analysis report ingestion via scanner tokens and asynchronous compute-engine processing; issue lifecycle state machine, resolutions, severities, tracking across analyses; measures computed per component for overall code and new code periods; quality gates with metric/operator/threshold conditions and OK/ERROR evaluation; quality profiles per language with built-in read-only and custom editable variants; global and project permissions, groups, permission templates and public-project implicit access

**Out of scope:** the scanner-side analysis engine and language plugins that produce reports; the web UI and React application rendering; ALM-specific integration details beyond the synced pull request contract; portfolio-level aggregation and application views; commercial edition features (portfolio, enterprise security reports); authentication provider specifics (SAML, OAuth, LDAP) beyond local user model; webhook/notification delivery channels beyond issue and gate change events

## quality-gates (QG) - Quality gate definitions with metric/operator/threshold conditions, effective-gate selection per project and per-condition evaluation producing the project gate status.
- **QualityGate**: uuid, name, is_default, conditions
- **QualityGateCondition**: quality_gate_uuid, metric_uuid, operator, error_threshold
- **QualityGateStatus**: project_uuid, status, conditions_evaluated
- States QualityGate: defined -> assigned | deleted
- States QualityGateStatus: pending -> OK | ERROR
- `QG-R01` Each quality gate condition pairs a metric, a comparison operator (GT or LT) and an error threshold value.
- `QG-R02` During analysis the effective quality gate for a project is the gate explicitly assigned to it, falling back to the instance default gate when none is assigned.
- `QG-R03` If no default quality gate exists at all, analysis fails because the effective gate cannot be resolved.
- `QG-R04` A condition whose metric produced no value is evaluated as NO_VALUE and does not fail the gate.
- `QG-R05` A condition fails when the metric value violates its operator/threshold pair; any single failing condition makes the whole gate ERROR.
- `QG-R06` The gate status is stored per project after each analysis and drives badges, pull request decoration and quality gate details.
- `QG-R07` Conditions referencing metrics that no longer exist are silently dropped when the gate is loaded for evaluation.
- `QG-R08` Only one quality gate can be marked default; setting a new default replaces the previous one.
- `QG-R09` Gate conditions may target either overall-code metrics or new-code metrics depending on the metric's period configuration.
- `QG-R10` Cayc (Clean as You Code) is a built-in quality gate preset aligned with the new-code focus rather than overall-code thresholds.

**Stories:**
- `QG-UC01` [P1] Instance admin defines a gate and assigns it to a project so failing analyses are flagged (QG-R01, QG-R02, QG-R05, QG-R06)
  - Given a gate with a new-bugs GT 0 condition assigned to a project, when analysis finds a new bug, then the project gate status becomes ERROR
  - Given no project assignment, when analysis runs, then the instance default gate is evaluated instead
- `QG-UC02` [P2] Reviewer inspects why a gate failed via per-condition details (QG-R04, QG-R05, QG-R07)
  - Given a gate with three conditions where one metric has no value, when evaluated, then the gate result reports that condition as NO_VALUE without failing on it
  - Given a condition on a deleted metric, when the gate loads, then that condition is ignored

## issues (ISS) - Code quality issue lifecycle managed by a state machine - open, confirmed, resolved, closed and reopened transitions driven by users and by analysis tracking across reports.
- **Issue**: uuid, key, rule_key, component_uuid, status, resolution, severity, type, effort, assignee_uuid, author_login, creation_date, update_date, close_date, branch
- States Issue: IN_SANDBOX -> CONFIRMED | RESOLVED | CLOSED
- `ISS-R01` Issue status is governed by a state machine with states OPEN, CONFIRMED, REOPENED, RESOLVED, CLOSED and IN_SANDBOX; transitions not declared in the machine are rejected.
- `ISS-R02` Resolving an issue requires a resolution such as FIXED, FALSE-POSITIVE, ACCEPTED or WONTFIX and records who resolved it and when.
- `ISS-R03` Closing an issue sets a close date and is allowed from every non-sandbox state; it is the terminal cleanup transition.
- `ISS-R04` Reopening is allowed from RESOLVED and CLOSED states and returns the issue to REOPENED or OPEN depending on the transition path.
- `ISS-R05` During analysis, issues still detected are tracked to their previous occurrence while issues no longer detected are auto-resolved with resolution FIXED or REMOVED.
- `ISS-R06` A resolved issue that reappears in a later analysis is automatically reopened so it is not silently lost.
- `ISS-R07` Issue type is one of BUG, VULNERABILITY or CODE_SMELL and severity is one of BLOCKER, CRITICAL, MAJOR, MINOR or INFO.
- `ISS-R08` New issues created by analysis default to OPEN status with no resolution and are attributed to the rule that produced them.
- `ISS-R09` Issues can be assigned to users and commented on; comments and assignments do not change the status state machine.
- `ISS-R10` Issues raised inside a sandbox/project preview context use the IN_SANDBOX status and follow restricted transitions.
- `ISS-R11` Bulk change operations apply the same transition rules as single-issue changes and are limited to users with issue administration rights.

**Stories:**
- `ISS-UC01` [P1] Developer fixes a bug and the next analysis auto-resolves the issue (ISS-R05, ISS-R08, ISS-R02)
  - Given an OPEN issue whose code was fixed, when the next analysis completes, then the issue becomes RESOLVED with resolution FIXED
  - Given a new violation introduced by the change, when analysis runs, then a new OPEN issue is created attributed to the violating rule
- `ISS-UC02` [P1] Reviewer marks a false positive and closes it with justification (ISS-R01, ISS-R02, ISS-R03)
  - Given an OPEN issue confirmed as a false positive, when a user resolves it with resolution FALSE-POSITIVE, then status becomes RESOLVED
  - Given a RESOLVED issue no longer relevant, when closed, then close_date is set and status becomes CLOSED
- `ISS-UC03` [P2] Issue admin triages the backlog by confirming and reassigning (ISS-R01, ISS-R09, ISS-R11)
  - Given a backlog of OPEN issues, when an issue admin confirms one, then its status becomes CONFIRMED
  - Given a user without issue admin rights, when they try to resolve an issue, then the transition is rejected

## projects (PRJ) - Project model covering main branch, branches and pull requests as analyzed components, analysis report ingestion through the compute engine, project status and new-code period definition.
- **Project**: uuid, key, name, qualifier, visibility, main_branch_project_uuid
- **Branch**: uuid, project_uuid, branch_type, key, is_main
- **PullRequest**: uuid, project_uuid, key, title, status, base_branch_name
- **Analysis**: uuid, project_uuid, status, submitted_at, processed_at
- States Analysis: PENDING -> PROCESSING -> SUCCESS | FAILED | CANCELED
- States Project: ACTIVE -> ARCHIVED | DELETED
- States PullRequest: OPEN -> MERGED | CLOSED
- `PRJ-R01` A project is identified by an organization key plus a project key; the main branch component holds project-level measures while branches and pull requests are separate components linked to it.
- `PRJ-R02` Analysis reports are submitted by scanners with a project analysis token and processed asynchronously by the compute engine as REPORT tasks.
- `PRJ-R03` While a REPORT task runs, the project analysis status is PROCESSING; on success it becomes SUCCESS and measures, issues and the quality gate status are published atomically.
- `PRJ-R04` A failed or canceled analysis leaves the previous published snapshot intact so dashboards never show partial data.
- `PRJ-R05` Pull request components carry the PR title, source and target branch names and lifecycle status synced from the ALM integration.
- `PRJ-R06` The new-code period defines which measures count as "new" and can be configured as a number of days or anchored to a previous version or reference branch.
- `PRJ-R07` Deleting a project removes its components, issues and measures; deletion is restricted to project admins and can be batched by instance admins.
- `PRJ-R08` Project visibility is public or private; private projects require explicit permissions while public projects expose read access to everyone.
- `PRJ-R09` Provisioning projects requires the global provisioning permission or per-project provisioning permission on the target organization.
- `PRJ-R10` Measures are stored per component and per period (overall vs new code) so dashboards can show both all-code and new-code values.

**Stories:**
- `PRJ-UC01` [P1] CI pipeline submits an analysis report and the compute engine publishes results (PRJ-R02, PRJ-R03, PRJ-R04)
  - Given a valid scanner token, when an analysis report is submitted, then a REPORT task is queued and status shows PROCESSING
  - Given the report processing fails, when the task terminates, then the previous measures remain published and status shows FAILED
- `PRJ-UC02` [P1] Developer analyzes a feature branch and a pull request separately (PRJ-R01, PRJ-R05, PRJ-R06)
  - Given a project with main branch, when a branch analysis completes, then branch measures are stored under the branch component linked to the main project
  - Given new code defined as previous version, when a release is analyzed, then only changes since that version count as new code
- `PRJ-UC03` [P2] Admin provisions and retires projects at scale (PRJ-R07, PRJ-R08, PRJ-R09)
  - Given a user with provisioning permission, when creating a project under an org, then the project is registered with default quality profile and gate
  - Given a private project, when an unauthorized user browses it, then access is denied

## quality-profiles (QPR) - Quality profiles bundle rules per language; built-in profiles are read-only while custom profiles can be edited, set as default per language and assigned to projects.
- **QualityProfile**: uuid, name, language, is_built_in, is_default, rules
- **QualityProfileRule**: profile_uuid, rule_key, severity, parameters
- States QualityProfile: custom -> default | deleted
- `QPR-R01` Every quality profile targets exactly one language and contains a set of rules with per-rule severity and parameters.
- `QPR-R02` Built-in profiles are read-only; to customize them a user must copy the profile into a custom profile first.
- `QPR-R03` A custom profile can be renamed, have rules activated/deactivated and parameters changed; changes apply to subsequent analyses.
- `QPR-R04` Exactly one profile per language can be the default; new projects without an explicit assignment use the default profile of their detected languages.
- `QPR-R05` A project can be assigned a specific quality profile per language, overriding the default for that language only.
- `QPR-R06` Deleting a custom profile is blocked while projects still reference it or it is the language default.
- `QPR-R07` Rules come from installed plugins; a profile can only activate rules that exist for its language.
- `QPR-R08` Changing a rule's severity inside a profile affects only issues raised under that profile, not the rule definition itself.
- `QPR-R09` The "Sonar way" built-in profile is the default for most languages and embodies the recommended rule set.

**Stories:**
- `QPR-UC01` [P1] Admin customizes the Java profile to relax a rule for the team (QPR-R02, QPR-R03, QPR-R04)
  - Given the built-in Java profile, when an admin tries to deactivate a rule directly, then the operation is rejected as read-only
  - Given a copied custom profile, when the rule is deactivated and the profile set as default, then new Java projects use it
- `QPR-UC02` [P2] Project admin assigns a stricter profile to a single project (QPR-R05, QPR-R08)
  - Given a project using the default Java profile, when a custom profile is assigned, then only that project uses the custom rules
  - Given the assignment, when issues are raised, then their severity follows the profile's rule configuration

## permissions (PER) - Global and project-level permission model with users, groups and permission templates; public projects implicitly grant read permissions to everyone.
- **User**: uuid, login, name, email, active, local
- **Group**: uuid, name, description
- **PermissionTemplate**: uuid, name, permissions
- **Authorization**: entity_uuid, entity_type, permission, grantee_type, grantee_uuid
- States User: ACTIVE -> DEACTIVATED
- States PermissionTemplate: defined -> applied | deleted
- `PER-R01` Global permissions include admin, gateadmin, profileadmin, provisioning, scan and application/portfolio creator rights checked at instance level.
- `PER-R02` Project permissions are admin, user, codeviewer, issueadmin, securityhotspotadmin, architectureadmin and scan, granted per project to users or groups.
- `PER-R03` On public projects every authenticated user implicitly holds user and codeviewer permissions even without an explicit grant.
- `PER-R04` Private projects require explicit grants; browse access is denied to users and groups without any permission on the project.
- `PER-R05` Permission templates bundle project permissions and can be applied to projects in bulk to standardize access.
- `PER-R06` The scan permission allows submitting analysis reports with a project token without granting UI browse access.
- `PER-R07` Group membership aggregates permissions - a user inherits every permission granted to any group they belong to.
- `PER-R08` Deactivating a user revokes their access immediately while preserving their historical actions such as issue assignments.
- `PER-R09` Project admins can grant and revoke project-level permissions but cannot grant global permissions.
- `PER-R10` Provisioning permission allows creating projects under an organization; without it project creation is rejected.

**Stories:**
- `PER-UC01` [P1] Admin grants a team read access to a private project via group (PER-R02, PER-R04, PER-R07)
  - Given a private project and a group with codeviewer permission, when a group member browses it, then access is allowed
  - Given a user not in any granted group, when they browse the project, then access is denied
- `PER-UC02` [P1] CI job submits analysis using a token scoped to scan permission (PER-R06, PER-R10)
  - Given a project analysis token with scan permission, when the scanner submits a report, then it is accepted without UI permissions
  - Given a token without scan permission, when submitting, then the request is rejected
- `PER-UC03` [P2] Admin standardizes access across projects with a permission template (PER-R05, PER-R09)
  - Given a template granting user and codeviewer, when applied to selected projects, then all members get the same read permissions
  - Given a project admin, when they try to grant a global permission, then the operation is rejected

## Non-functional
- `NF01` Analysis results are published atomically per project; a failed report processing never leaves partially updated measures or issues.
- `NF02` Issue workflow transitions are enforced by a single state machine shared by UI, API and bulk operations.
- `NF03` Public projects expose user and codeviewer permissions implicitly to every authenticated user.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream SonarSource/sonarqube at commit 44595d7324f2eaa08c1359e1ccb79d497a6e69ef on branch master.
- `A02` Coverage targets the community edition server; commercial features and the embedded database administration UI are excluded.
- `A03` The compute engine pipeline is described at task-type level; per-step internals of project analysis are summarized.
- `A04` Measures are described by their period (overall vs new code) contract; individual metric formulas belong to language plugins.

## Constraints
- **team**: na: upstream is maintained by SonarSource with community contributors; no fixed delivery team
- **deadline**: na: continuously released open-source project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted server; infrastructure cost is operator-chosen (DB + JVM host)
- **infra_allowed**: ['Java runtime host for web server and compute engine', 'external relational database (PostgreSQL, MSSQL or Oracle)', 'bundled Elasticsearch for search and rules', 'scanner clients over HTTPS']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'embedded H2 database for production']

## Technical plan
- **backend**: Java server (SonarQube) exposing web API v2 and legacy webservices; React web UI is out of scope
- **compute**: compute engine (CE) processes REPORT tasks asynchronously, reading work from the DB task queue
- **storage**: external relational database (PostgreSQL/MSSQL/Oracle) for measures, issues and tasks; bundled Elasticsearch for search/rules
- **integrations**: scanner report ingest over HTTPS with project tokens; ALM sync for GitHub, GitLab, Azure DevOps and Bitbucket
- `D01` Asynchronous compute engine pipeline: scanners submit reports, CE processes REPORT tasks and publishes atomically
  - because: PRJ-R02/R03/R04: heavy analysis never blocks the web tier; a failed report keeps the previous published snapshot
  - rejected: Synchronous report processing inside the web request
  - accepted_loss: Eventual consistency between submit and publish; operators must run CE workers
  - revisit_when: Analysis latency or CE queue backlog becomes a scaling bottleneck
- `D02` Measures stored per component and per period (overall vs new code)
  - because: PRJ-R10/PRJ-R06: dashboards and quality gates need both all-code and new-code values; new-code period is configurable
  - rejected: Single measure set per component
  - accepted_loss: Double storage and evaluation logic for period variants
  - revisit_when: Metric cardinality makes per-period storage too expensive
- `D03` Issue lifecycle as a single state machine shared by UI, API and bulk operations
  - because: NF02/ISS-R01: one transition table prevents divergent behavior across entry points; analysis auto-tracks and reopens (ISS-R05/R06)
  - rejected: Per-endpoint status handling
  - accepted_loss: Bulk operations inherit single-issue constraints and need issueadmin rights (ISS-R11)
  - revisit_when: New issue states require schema-level workflow changes
- `D04` Quality gates as data (metric + operator + threshold conditions) evaluated at analysis time with default-gate fallback
  - because: QG-R01/R02/R05: gates are configurable rows, not code; unresolvable gate fails analysis (QG-R03)
  - rejected: Hard-coded gate logic per project
  - accepted_loss: NO_VALUE conditions silently pass (QG-R04) which can mask missing metrics
  - revisit_when: Gate expressiveness needs compound or statistical conditions
- `D05` External relational database plus bundled Elasticsearch rather than an embedded store
  - because: Production deployments need a supported external DB (sonar.jdbc.url for PostgreSQL/MSSQL/Oracle); search/rules live in Elasticsearch
  - rejected: Embedded database as the production store
  - accepted_loss: Operators must provision and tune DB and JVM heap
  - revisit_when: A supported embedded or managed-store option is offered

## Data model
- **Project**: uuid, key, name, qualifier, visibility, main_branch_project_uuid
  - project_uuid -> Branch (one-to-many)
  - project_uuid -> PullRequest (one-to-many)
  - project_uuid -> Analysis (one-to-many)
  - project_uuid -> QualityGateStatus (one-to-many)
  - component_uuid -> Issue (one-to-many)
- **Branch**: uuid, project_uuid, branch_type, key, is_main
  - project_uuid -> Project (many-to-one)
- **PullRequest**: uuid, project_uuid, key, title, status, base_branch_name
  - project_uuid -> Project (many-to-one)
- **Analysis**: uuid, project_uuid, status, submitted_at, processed_at
  - project_uuid -> Project (many-to-one)
- **Issue**: uuid, key, rule_key, component_uuid, status, resolution, severity, type, effort, assignee_uuid, author_login, creation_date, update_date, close_date, branch
  - component_uuid -> Project (many-to-one)
  - assignee_uuid -> User (many-to-one)
- **QualityGate**: uuid, name, is_default, conditions
  - quality_gate_uuid -> QualityGateCondition (one-to-many)
  - quality_gate_uuid -> QualityGateStatus (one-to-many)
- **QualityGateCondition**: quality_gate_uuid, metric_uuid, operator, error_threshold
  - quality_gate_uuid -> QualityGate (many-to-one)
- **QualityGateStatus**: project_uuid, status, conditions_evaluated
  - project_uuid -> Project (many-to-one)
- **QualityProfile**: uuid, name, language, is_built_in, is_default, rules
  - profile_uuid -> QualityProfileRule (one-to-many)
- **QualityProfileRule**: profile_uuid, rule_key, severity, parameters
  - profile_uuid -> QualityProfile (many-to-one)
- **User**: uuid, login, name, email, active, local
  - grantee_uuid -> Authorization (one-to-many)
  - assignee_uuid -> Issue (one-to-many)
- **Group**: uuid, name, description
  - grantee_uuid -> Authorization (one-to-many)
- **PermissionTemplate**: uuid, name, permissions
- **Authorization**: entity_uuid, entity_type, permission, grantee_type, grantee_uuid
  - grantee_uuid -> User (many-to-one)
  - grantee_uuid -> Group (many-to-one)

## Contracts
- Contract `scanner_ingest` [http] scanner -> projects (PRJ-R02, PER-R06, PRJ-R08)
  - idempotency: Reports submitted with a project analysis token; re-submission creates a new REPORT task rather than mutating in place (PRJ-R02, PER-R06)
- Contract `compute_engine_queue` [queue] projects -> compute engine -> issues -> quality-gates (PRJ-R02, PRJ-R03, PRJ-R04)
  - idempotency: One REPORT task per submitted analysis; CE picks tasks from the DB queue and publishes per project (PRJ-R02/R03)
  - on_failure: Failed or canceled analysis leaves the previous published snapshot intact; project returns to prior SUCCESS state (PRJ-R04)
- Contract `gate_evaluation` [job] quality-gates -> projects (QG-R01, QG-R02, QG-R03, QG-R05, QG-R06)
  - idempotency: Effective gate resolved per project with default fallback; conditions with no metric value evaluate as NO_VALUE (QG-R02, QG-R04)
  - on_failure: Unresolvable gate fails the analysis (QG-R03); evaluation errors leave previous gate status snapshot (PRJ-R04)
- Contract `alm_sync` [http] alm -> projects (PRJ-R05)
  - idempotency: ALM integration syncs pull request title, branches and status into PullRequest components (PRJ-R05)
- Contract `web_api` [http] projects -> issues -> quality-gates -> quality-profiles -> permissions -> web UI (PER-R02, PER-R03, PER-R04, ISS-R09)
  - idempotency: REST/webservice endpoints share permission checks; public projects implicitly grant user+codeviewer (PER-R03)
- Contract `issue_workflow` [http] issues -> permissions (ISS-R01, ISS-R02, ISS-R05, ISS-R06, ISS-R11)
  - idempotency: Single state machine enforced for single and bulk changes; analysis auto-track and reopen handled by ISS-R05/R06

---
Gate status: OK
