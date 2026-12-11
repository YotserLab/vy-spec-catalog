# Spec (generated; do not edit)

**Self-service business intelligence platform where analysts connect databases, curate datasets, build charts and dashboards, run SQL queries and automate reports and alerts.**  (size L)

**Users:** admin: Trusted operator with unrestricted access to configuration, databases, security and all data; alpha: Power user who can register databases, create datasets, charts and dashboards and use SQL Lab; gamma: Viewer who can explore existing charts and dashboards but cannot create datasources or run free SQL; sql_lab: Specialized role granting access to SQL Lab without full Alpha rights; public: Anonymous viewer with minimal read-only access to published dashboards and charts; embedded_guest: Scoped anonymous viewer authenticated via a signed guest token for embedded dashboards; report_runner: Principal (usually a scheduled job on behalf of a user) that evaluates alerts and generates reports

**Scope:** database connection management (SQLAlchemy URI, encrypted password, per-database capability flags); datasets over physical tables or virtual SQL queries, with typed columns, metrics and calculated columns; chart creation and configuration via a viz_type plugin system; dashboards with positioned charts, cross-filters, published state and embedding; SQL Lab: query execution lifecycle, result limits, CTAS/CVAS, saved queries and tab state; row-level security filters and the built-in role model (Admin, Alpha, Gamma, sql_lab, Public) with object-level access control; scheduled alerts and reports with cron schedules, execution logs and email/Slack/Teams/webhook notifications; tags applied to datasets, charts and dashboards; asset import/export between Superset instances via versioned bundles

**Out of scope:** SQL dialect semantics and query planning inside each database engine; frontend chart rendering internals and the plugin SDK implementation details; database driver implementations for each supported engine spec; authentication backend internals beyond the public contract (FAB, OAuth providers, LDAP); query result caching internals beyond cache TTL configuration; exploration and semantic layer query generation details; deployment packaging, Helm charts and Docker Compose composition

## connections (CON) - Database connections that Superset uses as the execution target for datasets, SQL Lab and reports.
- **Database**: id, database_name, verbose_name, sqlalchemy_uri, password, cache_timeout, expose_in_sqllab, allow_run_async, allow_file_upload, allow_ctas, allow_cvas, allow_dml, force_ctas_schema, extra
- `CON-R01` A Database has a unique database_name used to build per-database FAB permissions and a unique verbose_name for display.
- `CON-R02` The password field is stored encrypted via a configurable encrypted-field factory; it is never returned in plain text by the API.
- `CON-R03` allow_ctas and allow_cvas default to false; CTAS/CVAS creation is rejected server-side when the corresponding flag is off.
- `CON-R04` allow_dml defaults to false and gates whether non-SELECT statements can run through SQL Lab against the database.
- `CON-R05` expose_in_sqllab defaults to true; databases with it disabled do not appear as SQL Lab query targets.
- `CON-R06` allow_run_async defaults to false and gates whether queries against the database may run asynchronously via Celery.
- `CON-R07` force_ctas_schema, when set, overrides the target schema chosen by the user for CTAS/CVAS table creation.
- `CON-R08` The sqlalchemy_uri plus catalog/schema/expose settings determine the default catalog and schema used for unqualified dataset references.
- `CON-R09` cache_timeout on a database or dataset controls how long query results are cached; a null value falls back to the global timeout.
- `CON-R10` A saved query context may carry a per-database catalog and schema that override the connection defaults for that run.
- `CON-R11` Database records support soft deletion; deleted databases no longer resolve as query targets but remain for audit.
- `CON-R12` Extra engine parameters (connect_args, metadata params, feature flags) live in a JSON blob validated by the driver spec, not by the API schema.

**Stories:**
- `CON-UC01` [P1] Alpha registers a PostgreSQL database and enables SQL Lab access (CON-R01, CON-R02, CON-R05)
  - Given an authenticated Alpha, when a database is created with a valid SQLAlchemy URI, then it appears in the database list
  - Given an existing database_name, when a duplicate is submitted, then validation rejects it
- `CON-UC02` [P1] Admin restricts a database to read-only SQL Lab usage (CON-R03, CON-R04, CON-R06)
  - Given a database with allow_dml false, when a user submits a DELETE statement, then the statement is rejected before execution
  - Given allow_ctas false, when a CTAS query targets the database, then an error names the missing grant
- `CON-UC03` [P2] Admin tests connectivity and inspects schemas of a registered database (CON-R08, CON-R12)
  - Given a configured database, when the test action runs, then the connection is validated and errors surface to the admin

## datasets (DST) - Curated datasets built on physical tables or virtual SQL, with typed columns, metrics and calculated expressions used by charts and dashboards.
- **Dataset**: id, database_id, catalog, schema, table_name, sql, filter_select_enabled, offset, main_dttm_col, is_sqllab_view, owners, editors, viewers, row_level_security_filters
- **DatasetColumn**: id, column_name, type, is_dttm, expression, filterable, groupby, verbose_name
- **DatasetMetric**: id, metric_name, expression, verbose_name, warning_text
- `DST-R01` A dataset is either a physical table reference (table_name plus catalog/schema) or a virtual dataset defined by a stored SQL query; the unique key is database_id+catalog+schema+table_name.
- `DST-R02` A virtual dataset stores its defining SQL and is flagged is_sqllab_view; it can only reference tables the creator had access to.
- `DST-R03` Each dataset column carries a generic type, a is_dttm flag for temporal columns and an optional SQL expression that is templated at query time.
- `DST-R04` Metrics are named SQL expressions evaluated per dataset; adhoc metrics in charts can extend but not replace stored metrics.
- `DST-R05` A stored column or metric expression is validated at save time with the same rules applied to adhoc expressions; Jinja-templated expressions are checked on their static skeleton.
- `DST-R06` main_dttm_col marks the default temporal column used for time-series bucketing when a chart does not specify one.
- `DST-R07` filter_select_enabled plus offset drive whether filter values are fetched as distinct select options with pagination.
- `DST-R08` Deleting a dataset is a soft delete; references from existing charts keep the datasource id but the dataset no longer resolves for new queries.
- `DST-R09` Dataset rows participate in audit/version tracking; ownership and permission-string fields are excluded from versioned content.
- `DST-R10` Dataset edits require the dataset edit permission resolved through the security manager; reads go through base filters by role.
- `DST-R11` A dataset can be flagged certified with certified_by/certification_details metadata shown to explorers.
- `DST-R12` Calculated columns render SQL expressions with access to the row context; expressions containing Jinja are rendered per query with the user context.

**Stories:**
- `DST-UC01` [P1] Alpha creates a dataset from a physical table and refines its columns (DST-R01, DST-R03, DST-R06)
  - Given a registered database, when an Alpha selects a table, then a dataset with columns is created
  - Given a dataset, when a column is marked as the main datetime, then charts default to it for time grain
- `DST-UC02` [P1] Alpha creates a virtual dataset with custom SQL (DST-R02, DST-R05)
  - Given a dataset editor, when custom SQL is saved, then the dataset becomes a sqllab view usable by charts
  - Given invalid SQL in a virtual dataset, when saved, then validation returns an error
- `DST-UC03` [P2] Gamma explores a dataset through an existing chart (DST-R04, DST-R10)
  - Given a chart on a dataset, when Gamma opens Explore, then dataset columns and metrics are available for selection

## charts (CHT) - Charts (slices) built from a dataset with a viz_type plugin, params JSON, and ownership/access metadata.
- **Chart**: id, slice_name, datasource_type, datasource_id, viz_type, params, description, certified_by, certification_details, owners, editors, viewers
- `CHT-R01` A chart binds a datasource_type plus datasource_id; a chart on a dataset stores the dataset id and resolves its columns and metrics at query time.
- `CHT-R02` viz_type selects the rendering plugin; params is a JSON blob of plugin-specific configuration validated per viz type.
- `CHT-R03` slice_name is required and limited to 250 characters.
- `CHT-R04` A chart may carry certification metadata (certified_by, certification_details) displayed to explorers.
- `CHT-R05` Chart query execution goes through a query context built from datasource, filters, granularity and metrics; the result is cached per query context.
- `CHT-R06` Soft-deleted charts remain in storage but are excluded from listings and cannot render on dashboards.
- `CHT-R07` Chart ownership (owners/editors/viewers) plus role permissions decide who can edit, view or delete the chart.
- `CHT-R08` A chart's data endpoint enforces datasource access via raise_for_access on the underlying dataset, including RLS filters.
- `CHT-R09` Charts can be exported/imported as part of asset bundles keyed by UUID.
- `CHT-R10` Changing a chart's datasource invalidates cached query results for that chart.

**Stories:**
- `CHT-UC01` [P1] Alpha builds a chart from a dataset in Explore and saves it (CHT-R01, CHT-R02, CHT-R03)
  - Given a dataset, when Alpha picks a viz_type and saves, then the chart appears in the chart list
  - Given an empty slice_name, when saving, then validation rejects the request
- `CHT-UC02` [P1] Gamma views a published chart on a dashboard (CHT-R05, CHT-R07, CHT-R08)
  - Given a dashboard containing the chart, when Gamma opens it, then chart data renders within the viewer's permissions

## dashboards (DBD) - Dashboards that position charts on a grid, hold cross-filters and native filters, and expose published/embedded views.
- **Dashboard**: id, dashboard_title, slug, position_json, json_metadata, css, published, is_managed_externally, theme_id, owners, editors, viewers, roles
- `DBD-R01` dashboard_title is required (max 500 chars); slug is an optional unique human-readable identifier used in URLs.
- `DBD-R02` position_json stores the grid layout (rows, columns, chart placements, markdown and divider components).
- `DBD-R03` json_metadata carries dashboard-level configuration such as color scheme, refresh intervals, expanded slices state and filter bar defaults.
- `DBD-R04` published controls whether the dashboard is visible to non-editors; unpublished dashboards are editor-only by default.
- `DBD-R05` A dashboard references charts through a many-to-many slice association; removing a chart from the layout removes the association.
- `DBD-R06` Dashboards support native filters and cross-filtering state stored in metadata and applied at chart query time.
- `DBD-R07` is_managed_externally marks dashboards whose content is owned by an external system (e.g. Preset); Superset avoids overwriting their position/metadata on export cycles.
- `DBD-R08` Deleting a dashboard is a soft delete; its slug is released for reuse on dialects with partial unique indexes (Postgres, MySQL 8+).
- `DBD-R09` Dashboard access resolves through owners/editors/viewers plus role-based permissions; embedded access requires a signed guest token.
- `DBD-R10` Dashboard data loads each member chart through its own query context, so per-chart datasource permissions and RLS still apply.
- `DBD-R11` css and theme_id customize appearance; the theme record is referenced by id.

**Stories:**
- `DBD-UC01` [P1] Alpha assembles a dashboard from saved charts (DBD-R01, DBD-R02, DBD-R05)
  - Given saved charts, when Alpha drags them onto the grid, then position_json records each placement
  - Given a dashboard title, when saved, then it appears in the dashboard list
- `DBD-UC02` [P1] Alpha publishes a dashboard and shares the link (DBD-R04, DBD-R09)
  - Given an unpublished dashboard, when Alpha publishes it, then Gamma can view it without edit rights
  - Given a Public-role viewer, when opening a published dashboard, then only its charts' public-permitted data renders
- `DBD-UC03` [P2] Admin embeds a dashboard in an external app with a guest token (DBD-R09, DBD-R10)
  - Given a valid guest token scoped to the dashboard, when the embedded view loads, then charts render filtered to the token's RLS rules

## sqllab (SQL) - SQL Lab query execution lifecycle, result handling, CTAS/CVAS creation, saved queries and asynchronous execution.
- **Query**: id, client_id, database_id, sql, status, executed_sql, selected_columns, rejected_columns, data, query_count, progress, error_message, rows, query_timeout, template_params
- **SavedQuery**: id, label, sql, db_id, schema, catalog, description
- States Query: pending -> running -> success | failed | timed_out | stopped; running -> fetching -> success | failed
- `SQL-R01` Every executed statement creates a Query record with a client-generated client_id for idempotent correlation.
- `SQL-R02` Query status moves pending -> running -> fetching -> success, or to failed/timed_out/stopped; finished states are terminal.
- `SQL-R03` A stop request cannot overwrite a query already in success, failed or timed_out (FINISHED_QUERY_STATUSES).
- `SQL-R04` Result rows are capped by the database engine limit and the global SQL_MAX_ROW bound before serialization.
- `SQL-R05` SQL Lab enforces per-database flags: CTAS requires allow_ctas, CVAS requires allow_cvas, and DML requires allow_dml, checked server-side before execution.
- `SQL-R06` When allow_run_async is enabled on the database, queries may execute asynchronously via Celery and results are polled by status.
- `SQL-R07` Jinja template parameters are rendered server-side per query; only whitelisted context variables are exposed to templates.
- `SQL-R08` Script-level mutation detection scans statements; SELECT-only scripts skip mutation checks, others are validated per engine rules.
- `SQL-R09` Saved queries store label, SQL, database, catalog and schema for reuse; they are owned by their creator.
- `SQL-R10` Query results can be exported to CSV using the same row limit applied at execution time.
- `SQL-R11` Query errors surface a structured SupersetError with an error type and level (warning vs error) rather than a bare exception.
- `SQL-R12` Estimate/cost preflight may run the statement under a dry-run mode where the engine supports it.

**Stories:**
- `SQL-UC01` [P1] sql_lab user runs a SELECT and sees tabular results (SQL-R01, SQL-R02, SQL-R04)
  - Given a query window, when the user runs SELECT, then a Query record transitions to success with rows
  - Given a result set larger than the limit, when fetched, then only the capped rows are returned
- `SQL-UC02` [P1] Alpha creates a table from a query result via CTAS (SQL-R05, SQL-R08)
  - Given a database with allow_ctas, when a CTAS statement runs, then the target table is created
  - Given allow_ctas false, when CTAS is submitted, then the request is rejected with a permission error
- `SQL-UC03` [P2] User stops a long-running query (SQL-R02, SQL-R03)
  - Given a running query, when stop is requested, then status becomes stopped
  - Given a query that already succeeded, when stop is requested, then the finished status is preserved

## security (SEC) - Role-based access control (FAB permissions), object-level access checks, row-level security filters, guest tokens and API key scoping.
- **User**: id, username, first_name, last_name, roles
- **Role**: id, name
- **PermissionView**: permission name, view menu name
- **RowLevelSecurityFilter**: id, name, filter_type, group_key, clause, subjects, tables
- **Subject**: id, label, secondary_label
- **GuestToken**: signed JWT with datasets/dashboards/RLS claims and revocation version
- `SEC-R01` Built-in roles Admin, Alpha, Gamma and sql_lab are synced from permission-view predicates at startup; Admin receives every permission.
- `SEC-R02` Alpha can create datasets, charts and dashboards; Gamma is read-oriented and cannot create datasources or run free SQL.
- `SEC-R03` The Public role is minimal read-only; PUBLIC_ROLE_LIKE can clone permissions from another role (e.g. Gamma) when configured.
- `SEC-R04` Data-bearing resources (dashboards, charts, datasets, queries, databases) enforce object-level access via raise_for_access in addition to route decorators.
- `SEC-R05` Non-data resources (annotations, tags, CSS templates, reports) rely on route-level permissions plus DAO base filters for ownership scoping.
- `SEC-R06` Row-level security filters are SQL WHERE clauses attached to datasets and subjects; filter_type Regular applies to matching subjects, Base applies as a fallback to everyone not targeted by their own Base filter.
- `SEC-R07` RLS filters sharing a group_key are grouped so that only the most specific applicable clause set is injected into the query.
- `SEC-R08` RLS clauses support Jinja templating rendered with the current user context before being appended to the dataset query.
- `SEC-R09` Guest tokens are signed JWTs carrying allowed dashboards, datasets and RLS overrides; they include a revocation version so all tokens can be invalidated globally.
- `SEC-R10` Guest token identity fields (username, first_name, last_name) are constrained in length to prevent token abuse.
- `SEC-R11` API keys can be issued per user and are scoped to a subset of permissions; a key cannot exceed the issuing user's own permissions.
- `SEC-R12` Embedded dashboard access requires the guest token's resources to intersect the requested dashboard and dataset.

**Stories:**
- `SEC-UC01` [P1] Admin creates an RLS filter restricting a dataset to a region (SEC-R06, SEC-R08)
  - Given a dataset and a role subject, when an admin adds a Regular filter 'region = {{ current_user_region }}', then queries for that role append the clause
  - Given a user without a matching subject, when querying the dataset, then no filter clause is injected
- `SEC-UC02` [P1] Operator embeds a dashboard for external customers (SEC-R09, SEC-R12)
  - Given a signed guest token limited to one dashboard, when embedded, then only that dashboard's permitted charts render
  - Given a revoked token version, when the token is presented, then access is denied
- `SEC-UC03` [P2] Gamma tries to create a dataset and is denied (SEC-R02, SEC-R04)
  - Given a Gamma user, when POST /api/v1/dataset is called, then the request is forbidden

## reports (REP) - Scheduled alerts and reports that evaluate chart/dashboard/SQL conditions on a cron schedule and deliver results via notification channels.
- **ReportSchedule**: id, type, name, description, context_markdown, active, crontab, timezone, report_format, chart_id, dashboard_id, database_id, sql, run_as_type, run_as_fk, run_alert_query_as_type, last_eval_dttm, last_state, last_value
- **ReportExecutionLog**: id, report_schedule_id, state, value, error_message, logged_at
- **Notification**: type email|slack|slackv2|teams|webhook, recipients, content
- States ReportExecutionLog: working -> success | error | grace | retrying | noop
- `REP-R01` A ReportSchedule has a type of Alert or Report, a name, an active flag, a crontab expression and a timezone (default UTC).
- `REP-R02` Alert schedules bind a chart (or SQL query on a database); Report schedules bind a chart or dashboard.
- `REP-R03` report_format selects the output format among PDF, PNG, CSV, XLSX, TEXT or NONE (notification without attachment).
- `REP-R04` Alert evaluation compares the query result's last_value against configured validator conditions (NOT_NULL or OPERATOR) to decide firing.
- `REP-R05` Minimum intervals are enforced per schedule type via ALERT_MINIMUM_INTERVAL and REPORT_MINIMUM_INTERVAL configuration.
- `REP-R06` Each execution writes a ReportExecutionLog row with state (success/error/grace/retrying/noop), the evaluated value and error details.
- `REP-R07` Schedules can run as a specified user (run_as) so recipients and permissions reflect that identity.
- `REP-R08` Notification channels include email, Slack (v1 and v2), Microsoft Teams and generic webhook; recipients may be restricted to existing users via config.
- `REP-R09` E-mail recipients can be restricted to registered users or to an allow-list of domains.
- `REP-R10` Failed executions retry within configured limits and are visible in the execution log with error_message.
- `REP-R11` Context markdown lets authors attach explanatory text to the delivered report.
- `REP-R12` Report content is generated through the chart export path so dashboard reports assemble member charts' data.

**Stories:**
- `REP-UC01` [P1] Alpha creates an alert that emails when a KPI drops below a threshold (REP-R01, REP-R02, REP-R04, REP-R08)
  - Given a chart with a metric, when Alpha configures an alert with crontab and recipients, then due executions evaluate the metric
  - Given the metric crosses the threshold, when the schedule fires, then an email with the configured format is sent
- `REP-UC02` [P2] Alpha schedules a weekly dashboard PDF report (REP-R03, REP-R06, REP-R11)
  - Given a dashboard, when a Report schedule runs weekly, then a PDF is generated and logged
  - Given a failed generation, when checked in the log, then state error with error_message is recorded

## tags (TAG) - User-defined tags attached polymorphically to queries, charts, dashboards and datasets, with favorites per user.
- **Tag**: id, name, type, description
- **TaggedObject**: id, tag_id, object_id, object_type
- `TAG-R01` Tag names are unique (max 250 chars) and each tag has a type classifying its usage.
- `TAG-R02` TaggedObject links a tag to an object via a polymorphic object_type enum (query, chart, dashboard, dataset) plus object_id; no foreign key is enforced because the id space is shared across tables.
- `TAG-R03` Tagging an object requires access to that object; the association does not grant access by itself.
- `TAG-R04` Users can favorite tags; favorites are per-user and do not affect other users.
- `TAG-R05` Deleting a tag removes its associations; deleting a tagged object leaves orphan handling to the application layer.
- `TAG-R06` Tags are searchable/filterable in list endpoints for charts, dashboards and datasets.

**Stories:**
- `TAG-UC01` [P2] Alpha tags a dashboard for organizational browsing (TAG-R02, TAG-R03)
  - Given access to a dashboard, when Alpha applies tag 'finance', then the dashboard appears under that tag
  - Given no access to a chart, when tagging is attempted, then the operation is denied
- `TAG-UC02` [P3] Gamma favorites a frequently used tag (TAG-R04)
  - Given a tag list, when Gamma favorites one, then it is pinned for that user only

## Non-functional
- `NF01` Chart and dashboard data endpoints respond within the cache TTL configured per dataset or database, defaulting to the global cache timeout.
- `NF02` SQL Lab rows are capped by a configurable per-query limit before results are returned to the client.
- `NF03` Every model table carries created_on/changed_on audit columns and changed_by/created_by foreign keys.
- `NF04` Embedded guest tokens are signed and expire; expired or malformed tokens are rejected.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream apache/superset at commit aa588bdda38baf5f41e236cd39dbfd4a7c0125b9 on branch master.
- `A02` Coverage targets the core Flask/SQLAlchemy backend and its REST API; React/TypeScript frontend rendering is partially covered via user-facing behavior only.
- `A03` Authentication backends (LDAP, OAuth, database) are represented by the user/role contract, not by provider internals.
- `A04` Semantic layers and the MCP service are treated as external integration surfaces and only their boundary contract is described.

## Constraints
- **team**: Apache community contributors; ASF governance
- **budget_monthly**: na: open-source project, no budget constraint
- **infra_allowed**: ['self-hosted', 'docker', 'kubernetes', 'cloud']
- **infra_forbidden**: []

## Technical plan
- **backend**: Python Flask + Flask-AppBuilder + SQLAlchemy
- **metadata store**: RDBMS (Postgres/MySQL) via SQLAlchemy
- **async jobs**: Celery workers on Redis or RabbitMQ broker
- **cache**: Redis/memcached
- **frontend**: React + Ant Design + ECharts/DeckGL plugins
- **query execution**: per-database SQLAlchemy engines with Jinja templating
- **security**: FAB RBAC + row-level security + guest tokens
- `D01` Viz-type plugin architecture: each chart type is a frontend plugin over dataset queries
  - because: CHT rules show viz_type dispatch; plugins keep core stable
  - rejected: Fixed chart types in core — every new viz needs a release
  - accepted_loss: Plugin API stability burden
  - revisit_when: Plugin interface needs breaking change
- `D02` Celery for async query execution, reports and alerts
  - because: SQL-R/REP rules need background execution surviving requests; constraints.infra_allowed permits cloud/self-hosted workers
  - rejected: In-request execution — timeouts and no scheduling
  - accepted_loss: Broker adds infra dependency
  - revisit_when: Synchronous-only deployments demanded
- `D03` Guest tokens (signed JWT) for embedded dashboards with RLS claims
  - because: SEC rules require scoped external access without user accounts
  - rejected: Shared static embed links — no per-user row filtering
  - accepted_loss: Token revocation needs version checks
  - revisit_when: Embed requirements outgrow JWT claims

## Data model
- **Chart**: id: uuid, slice_name: number, datasource_type: string, datasource_id: uuid, viz_type: string, params: json, description: string, certified_by: string, certification_details: string, owners: string, editors: string, viewers: string
  - chart_id -> ReportSchedule (one-to-many)
- **Database**: id: uuid, database_name: number, verbose_name: number, sqlalchemy_uri: number, password: string, cache_timeout: number, expose_in_sqllab: bool, allow_run_async: bool, allow_file_upload: bool, allow_ctas: bool, allow_cvas: bool, allow_dml: bool, force_ctas_schema: bool, extra: json
  - database_id -> Dataset (one-to-many)
  - database_id -> ReportSchedule (one-to-many)
  - database_id -> Query (one-to-many)
- **Dashboard**: id: uuid, dashboard_title: string, slug: string, position_json: json, json_metadata: number, css: string, published: bool, is_managed_externally: bool, theme_id: uuid, owners: string, editors: string, viewers: string, roles: string
  - dashboard_id -> ReportSchedule (one-to-many)
- **Dataset**: id: uuid, database_id: uuid, catalog: string, schema: number, table_name: number, sql: string, filter_select_enabled: string, offset: number, main_dttm_col: number, is_sqllab_view: bool, owners: string, editors: string, viewers: string, row_level_security_filters: string
  - database_id -> Database (many-to-one)
- **DatasetColumn**: id: uuid, column_name: number, type: string, is_dttm: bool, expression: string, filterable: string, groupby: string, verbose_name: number
- **DatasetMetric**: id: uuid, metric_name: number, expression: string, verbose_name: number, warning_text: string
- **ReportSchedule**: id: uuid, type: string, name: number, description: string, context_markdown: number, active: bool, crontab: string, timezone: number, report_format: number, chart_id: uuid, dashboard_id: uuid, database_id: uuid, sql: string, run_as_type: string, run_as_fk: uuid, run_alert_query_as_type: string, last_eval_dttm: timestamp, last_state: string, last_value: string
  - chart_id -> Chart (many-to-one)
  - dashboard_id -> Dashboard (many-to-one)
  - database_id -> Database (many-to-one)
  - report_schedule_id -> ReportExecutionLog (one-to-many)
- **ReportExecutionLog**: id: uuid, report_schedule_id: uuid, state: string, value: json, error_message: number, logged_at: timestamp
  - report_schedule_id -> ReportSchedule (many-to-one)
- **Notification**: type email|slack|slackv2|teams|webhook: number, recipients: string, content: string
- **User**: id: uuid, username: number, first_name: number, last_name: number, roles: string
- **Role**: id: uuid, name: number
- **PermissionView**: permission name: number, view menu name: number
- **RowLevelSecurityFilter**: id: uuid, name: number, filter_type: string, group_key: string, clause: string, subjects: string, tables: string
- **Subject**: id: uuid, label: string, secondary_label: string
- **GuestToken**: signed JWT with datasets/dashboards/RLS claims and revocation version: number
- **Query**: id: uuid, client_id: uuid, database_id: uuid, sql: string, status: string, executed_sql: string, selected_columns: number, rejected_columns: number, data: json, query_count: number, progress: number, error_message: number, rows: string, query_timeout: number, template_params: number
  - database_id -> Database (many-to-one)
- **SavedQuery**: id: uuid, label: string, sql: string, db_id: uuid, schema: number, catalog: string, description: string
- **Tag**: id: uuid, name: number, type: string, description: string
  - tag_id -> TaggedObject (one-to-many)
- **TaggedObject**: id: uuid, tag_id: uuid, object_id: uuid, object_type: string
  - tag_id -> Tag (many-to-one)

## Contracts
- Contract `explore_api` [http] ['datasets', 'charts', 'connections'] -> superset-ui -> api-clients (DST-R05, CHT-R03, CHT-R07, CON-R07)
  - idempotency: query results cached per dataset+params
- Contract `sqllab_execution` [job] ['sqllab'] -> connections -> datasets (SQL-R01, SQL-R04, SQL-R06, SQL-R09, CON-R09)
  - idempotency: client_id dedups concurrent runs
  - on_failure: query marked failed with error_message; CTAS/CVAS rolled back per SQL rules
- Contract `scheduled_reports` [job] ['reports'] -> async-workers -> notification-channels (REP-R01, REP-R04, REP-R07, REP-R10)
  - idempotency: ReportExecutionLog records each run state
  - on_failure: retry per schedule; last_state/last_value track health per REP rules
- Contract `dashboard_render` [screen] ['dashboards', 'charts', 'datasets'] -> dashboard-viewers -> embedded-viewers (DBD-R01, DBD-R04, DBD-R08, CHT-R05, SEC-R07)
- Contract `guest_access` [http] ['security'] -> embedded-viewers (SEC-R08, SEC-R10, SEC-R11, DBD-R10)
  - idempotency: token revocation_version invalidates on bump

---
Gate status: OK
