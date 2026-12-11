# Spec (generated; do not edit)

**Open-source LLM observability platform for tracing, evaluating and debugging AI applications.**  (size L)

**Users:** org_owner: Organization OWNER who administers org settings, members, API keys and billing plan; org_admin: Organization ADMIN who manages members, invitations and org-level resources; project_owner: Project-scoped OWNER with full control over one project; project_admin: Project-scoped ADMIN who manages project resources but not ownership transfer; project_member: Project-scoped MEMBER who creates and edits project content; project_viewer: Project-scoped VIEWER who can only read project data; annotator: Member assigned annotation queue items to score traces and observations; api_client: External application or script calling the public REST API with an API key; instrumented_app: Application or SDK sending traces, observations and scores via ingestion endpoints; worker: Background job processor running evaluations, exports, retention and monitor checks

**Scope:** organizations, projects, memberships, invitations, groups and role-based access control; public and org-scoped API keys with ingestion-only and score-only system roles; trace, observation and session telemetry ingestion via batch API and OTLP; trace and observation domain model: types, levels, tags, bookmarks, public sharing, comments; scores and score configs with annotation queues and correction scores; prompt management with immutable versions, labels and protected labels; datasets with versioned items, dataset runs and experiment items; evaluators (LLM-as-judge, code, decision model, topic facets), evaluation rules and job executions; monitors, automations, webhooks, Slack integration and notifications; plans, entitlements, media uploads, batch exports, audit logs and data retention

**Out of scope:** AI Gateway model routing, spend limits and guardrails internals (separate gateway product surface); In-app agent (Halo) conversations, runs and tool approvals; ClickHouse billing provider integration and Stripe checkout details; Frontend component library and UI rendering internals; Cloud-only features gated by deployment flags (SaaS billing cycles, SFDC sync)

## access (ACC) - Organizations, projects, users, memberships, invitations, groups, role assignments and API keys that scope every resource.
- **Organization**: id, name, plan, cloud_config, public_sharing_disabled, verified_domains
- **Project**: id, org_id, name, retention_days, deleted_at, metadata
- **User**: id, name, email, admin, feature_flags
- **OrganizationMembership**: id, org_id, user_id, role
- **ProjectMembership**: project_id, user_id, role
- **MembershipInvitation**: id, email, org_id, org_role, project_id, project_role
- **Group**: id, org_id, display_name, external_id, source
- **RoleAssignment**: id, owner_id, principal_id, system_role, project_id, org_id, expires_at, tags
- **ApiKey**: id, public_key, hashed_secret_key, scope, project_id, org_id, user_id, expires_at, last_used_at
- States Project: active -> deleted (deletedAt set) | purged
- States MembershipInvitation: pending -> accepted | superseded by re-invite
- States ApiKey: active -> expired | deleted
- States Group: synced -> renamed -> removed (membership cascades)
- `ACC-R01` An organization membership grants one of OWNER, ADMIN, MEMBER or VIEWER and is unique per (orgId, userId).
- `ACC-R02` A project membership role overrides the user's org role for that project; the effective role is the highest of direct org/project roles plus non-expired group grants, and groups never lower access.
- `ACC-R03` Groups (SCIM-synced or manual) grant roles through role_assignments rows bound to the group; group membership cascades when the user leaves the org.
- `ACC-R04` A membership invitation is unique per (email, orgId), carries an orgRole plus optional projectId/projectRole, and re-inviting updates the pending invitation.
- `ACC-R05` An API key has scope ORGANIZATION, PROJECT or USER, a unique publicKey (pk-lf-*) and a secret stored only as a hash; the UI shows a masked displaySecretKey.
- `ACC-R06` API keys can be bound to system roles: INGEST allows traces:create, scores:save, media:create, project:read; SCORES_INGEST allows only scores:save; APPLICATION adds prompts:read and skills:read.
- `ACC-R07` A role assignment binds a principal (user, apiKey or group) to a system role on an org or project owner with optional expiresAt and tags; it is unique per (ownerId, principalId, roleId).
- `ACC-R08` An API key bound to a user is revoked when that user leaves the organization.
- `ACC-R09` Deleting a project sets deletedAt and enqueues a project-delete job that purges its Postgres and ClickHouse data; org deletion cascades to all projects.
- `ACC-R10` Organizations support SSO via SsoConfig and SCIM provisioning through /api/public/scim endpoints for Users and Groups.
- `ACC-R11` An org can set publicSharingDisabled, after which trace/session public flags are ignored for access checks and publishing is rejected.
- `ACC-R12` Every sensitive admin action writes an AuditLog row with actor (user or apiKey), org/project roles, resource type and id, action, and before/after JSON snapshots.
- `ACC-R13` Users authenticate through NextAuth with email+password credentials, OAuth providers (Google, GitHub, GitHub Enterprise) or enterprise SSO; a user must sign in with the same provider that created the account.
- `ACC-R14` Password reset and email sign-in use single-use email verification tokens; resetting consumes the token and sets the new password in one transaction.

**Stories:**
- `ACC-UC01` [P1] Org owner invites a member and assigns project access (ACC-R01, ACC-R02, ACC-R04)
  - Given an org, when the owner invites user@x.com as MEMBER with project viewer role, then a pending invitation exists unique per email+org
  - Given the invitee accepts, when they open the project, then their effective role is the project role, not the org role
- `ACC-UC02` [P1] Developer creates a project API key for ingestion (ACC-R05, ACC-R06, ACC-R07)
  - Given a project, when a member creates an API key with INGEST role, then the key can send traces and scores but cannot read prompts
  - Given the secret, when displayed later, then only the masked displaySecretKey is shown
- `ACC-UC03` [P2] Admin provisions users via SCIM groups with roles (ACC-R03, ACC-R10)
  - Given a SCIM-synced group with a role assignment, when a user joins the group, then they gain that role on the org or project
  - Given the user is removed from the org, when memberships are cleaned up, then their group memberships and bound API keys are revoked

## ingestion (ING) - Batch and OTLP ingestion pipeline that validates telemetry events, stages them in S3 and queues them for ClickHouse processing.
- **IngestionEvent**: id, type, body, project_id
- **IngestionBatch**: events, source, attribution
- **IngestionQueue**: project_id, entity_id, shard
- States IngestionEvent: received -> validated -> staged -> queued -> processed | rejected | sampled-out
- `ING-R01` POST /api/public/ingestion accepts a batch of typed events; each event is validated against a discriminated schema and invalid events are reported per id while valid ones proceed.
- `ING-R02` Event types cover trace-create, event/span/generation/agent/tool/chain/retriever/evaluator/embedding/guardrail create and update, score-create, dataset-run-item-create, sdk-log and legacy observation-create/update.
- `ING-R03` Events are grouped by ClickHouse entity type plus body.id so multiple updates to the same trace or observation are stored as one S3 blob before queueing.
- `ING-R04` A validated batch is uploaded to S3 event storage and then each entity is enqueued to the Redis ingestion queue; an S3 upload failure aborts processing with an error.
- `ING-R05` S3 SlowDown responses mark the project for the secondary ingestion queue so throttled projects keep ingesting on a separate lane.
- `ING-R06` OTLP traces arrive through the OpenTelemetry-compatible endpoint and are normalized into the same ingestion event pipeline as SDK events.
- `ING-R07` Ingestion requires a project-scoped API key carrying ingestion rights (Basic auth publicKey:secretKey); keys without a project scope are rejected.
- `ING-R08` Optional per-project trace sampling deterministically keeps or drops events by SHA-256 hash of the traceId against a configured rate; invalid rates conservatively keep everything.
- `ING-R09` Events arriving between 23:45 and 00:15 UTC get an extra queue delay to avoid duplicate out-of-order processing; scores and OTEL events skip the delay.
- `ING-R10` sdk-log events are written to server logs and removed from further processing.
- `ING-R11` Scores arriving through ingestion pass the same validateAndInflateScore choke point as the public scores endpoint, including config validation.
- `ING-R12` Entity ids are sanitized before becoming S3 object key segments; oversized or invalid ids are reduced to a hashed safe segment.

**Stories:**
- `ING-UC01` [P1] Instrumented app sends a batch of trace and generation events (ING-R01, ING-R02, ING-R03, ING-R04, ING-R07)
  - Given a valid batch with two updates to the same generation, when posted to /api/public/ingestion, then one S3 blob holds both events and one queue job is enqueued
  - Given one malformed event in the batch, when posted, then the response reports that id as an error and the rest are accepted
- `ING-UC02` [P1] OTEL collector forwards spans to Langfuse (ING-R06, ING-R07)
  - Given an OTLP trace request with a project key, when posted to the otel endpoint, then spans are converted into ingestion events and stored
- `ING-UC03` [P2] High-volume project gets sampled or throttled gracefully (ING-R05, ING-R08, ING-R09)
  - Given a project configured at 10 percent sampling, when events arrive, then roughly one in ten traceIds is kept deterministically
  - Given S3 SlowDown responses, when a batch is processed, then the project is flagged for the secondary queue

## traces (TRC) - Trace, observation, session and comment domain model served from ClickHouse with tags, bookmarks, public sharing and deletion.
- **Trace**: id, project_id, environment, name, timestamp, tags, release, version, user_id, session_id, input, output, metadata, public, bookmarked
- **Observation**: id, trace_id, project_id, type, parent_observation_id, start_time, end_time, level, model, usage_details, cost_details, prompt_id, prompt_version
- **TraceSession**: id, project_id, environment, bookmarked, public
- **Comment**: id, project_id, object_type, object_id, content, data_field, path, range_start, range_end
- States Trace: ingested -> queryable -> deleted | expired by retention
- States Observation: ingested -> enriched -> deleted | expired by retention
- States TraceSession: created -> bookmarked | deleted
- `TRC-R01` A trace groups observations by traceId within a project and environment and carries name, timestamp, tags, release, version, userId, sessionId, input, output and metadata.
- `TRC-R02` Observation types are SPAN, EVENT, GENERATION, AGENT, TOOL, CHAIN, RETRIEVER, EVALUATOR, EMBEDDING and GUARDRAIL; observations nest via parentObservationId under a traceId.
- `TRC-R03` Observations carry level DEBUG, DEFAULT, WARNING or ERROR, statusMessage, latency, timeToFirstToken, usageDetails, costDetails, model parameters and prompt linkage (promptId, promptName, promptVersion).
- `TRC-R04` Generation-like types (GENERATION, AGENT, TOOL, CHAIN, RETRIEVER, EVALUATOR, EMBEDDING, GUARDRAIL) expose input/output and model fields used by evaluations and the UI.
- `TRC-R05` Traces and sessions can be bookmarked and flagged public; a public trace is readable without authentication through its share URL.
- `TRC-R06` When the org disables public sharing, public flags are ignored by access checks and publishing is rejected.
- `TRC-R07` Comments attach to traces, observations, sessions or prompts and may carry inline positions: dataField, JSON path array and UTF-16 range offsets; users can add emoji reactions.
- `TRC-R08` Deleting a trace enqueues a trace-delete job that removes the trace and its observations; bulk deletions are tracked in pending_deletions until processed.
- `TRC-R09` Trace sessions group traces by sessionId for conversation views; TraceSession rows store bookmarked and public flags per project and environment.
- `TRC-R10` Trace, observation and session reads are served from the ClickHouse events table with mandatory projectId scoping, filters, search and pagination.

**Stories:**
- `TRC-UC01` [P1] Engineer inspects a trace tree after ingestion (TRC-R01, TRC-R02, TRC-R03, TRC-R10)
  - Given ingested events, when GET /api/public/traces/{id} is called, then the trace with its observations is returned
  - Given a generation observation, when viewed, then model, usage, cost and prompt version are shown
- `TRC-UC02` [P1] Engineer shares a trace publicly and bookmarks a session (TRC-R05, TRC-R09)
  - Given a trace flagged public, when opened without auth, then the trace detail is visible
  - Given a sessionId shared by traces, when listed, then the session groups them chronologically
- `TRC-UC03` [P2] Team annotates a trace with inline comments (TRC-R07)
  - Given a trace output field, when a comment is added with a JSON path and range, then it renders anchored to that text

## scores (SCO) - Score configs, scores of five data types, sources and human annotation queues.
- **ScoreConfig**: id, project_id, name, data_type, is_archived, min_value, max_value, categories
- **Score**: id, project_id, name, value, string_value, data_type, source, config_id, queue_id, trace_id, session_id, dataset_run_id, observation_id
- **AnnotationQueue**: id, project_id, name, score_config_ids, session_view_id
- **AnnotationQueueItem**: id, queue_id, object_id, object_type, status, locked_at, locked_by_user_id, annotator_user_id, completed_at
- States ScoreConfig: active -> archived -> active
- States AnnotationQueueItem: pending -> completed
- `SCO-R01` A score config name is 1-80 characters from a restricted charset; dataType is NUMERIC, CATEGORICAL, BOOLEAN or TEXT with optional min/max and categories; archived configs reject new scores.
- `SCO-R02` BOOLEAN configs require exactly two categories labelled True=1 and False=0; NUMERIC configs require maxValue greater than minValue when both are set; categorical labels and values must be unique.
- `SCO-R03` Score data types are NUMERIC, CATEGORICAL, BOOLEAN, CORRECTION and TEXT; a TEXT score's stringValue is 1-500 characters.
- `SCO-R04` A score attaches to exactly one of traceId, sessionId, datasetRunId or observationId and carries environment, timestamp, source (API, EVAL or ANNOTATION), author, comment, metadata and optional configId and queueId.
- `SCO-R05` The public create-score endpoint accepts only API and ANNOTATION sources; EVAL is reserved for internal evaluator outputs.
- `SCO-R06` ANNOTATION scores require a configId except CORRECTION scores; when configId is set, the config name overrides the body name and the value is validated against the config range or categories.
- `SCO-R07` CORRECTION scores store the corrected output in longStringValue, force the name 'output', cannot attach to sessions or dataset runs, and become billable only for rows created after 2026-11-23.
- `SCO-R08` Scores are upserted by id: posting a score with an existing id replaces the stored value.
- `SCO-R09` Annotation queues group trace, observation or session objects for human scoring; items are PENDING or COMPLETED and may be locked (lockedAt, lockedByUserId) and assigned to an annotator.
- `SCO-R10` Annotation queue names are unique per project; a queue may restrict itself to a session view and a set of score configs.
- `SCO-R11` Score aggregations only include NUMERIC, BOOLEAN and CATEGORICAL types; CORRECTION and TEXT scores are excluded from aggregates.

**Stories:**
- `SCO-UC01` [P1] Developer posts numeric and categorical scores via API (SCO-R03, SCO-R04, SCO-R05, SCO-R08)
  - Given a trace id, when POST /api/public/scores is called with a numeric value, then a NUMERIC score is stored
  - Given an existing score id, when posted again with a new value, then the score is updated in place
- `SCO-UC02` [P1] Annotator works through an annotation queue (SCO-R06, SCO-R09, SCO-R10)
  - Given a queue with pending items, when an annotator claims one, then it is locked and assigned until completed
  - Given an annotation score without configId for a non-correction type, when submitted, then it is rejected
- `SCO-UC03` [P2] Admin defines a score config and archives it (SCO-R01, SCO-R02)
  - Given a BOOLEAN config, when created with True/False categories, then scores must be 0 or 1
  - Given an archived config, when a new score references it, then ingestion rejects it

## prompts (PRM) - Versioned prompt management with labels, protected labels, composition dependencies and skills.
- **Prompt**: id, project_id, name, version, type, prompt, config, tags, labels, commit_message, created_by
- **PromptDependency**: id, project_id, parent_id, child_name, child_label, child_version
- **PromptProtectedLabels**: id, project_id, label
- **Skill**: id, project_id, name, description, frontmatter, version, tags, labels
- **SkillFile**: id, project_id, skill_id, blob_id, path
- **SkillBlob**: id, project_id, sha256_hash, content_type, content_length, content
- States Prompt: created -> labeled -> deleted
- States Skill: created -> labeled -> deleted
- `PRM-R01` A prompt version is immutable and unique per (projectId, name, version); each new version increments the version counter.
- `PRM-R02` Every newly created prompt version carries the 'latest' label; when a label is added to a new version it is removed from previous versions of the same prompt.
- `PRM-R03` The 'production' label designates the default served version; prompt fetches by label resolve to the single version carrying it.
- `PRM-R04` Prompt names are non-empty without HTML, at most 255 chars, cannot contain '|', cannot equal reserved names (new, metrics, prompt-detail) and may include folder paths.
- `PRM-R05` Labels are lowercase alphanumeric with _-. up to 36 chars, at most 4000 per version; tags are shared across versions, at most 200; commitMessage is at most 500 chars.
- `PRM-R06` Prompt types are 'text' (string template with {{variables}}) and 'chat' (ordered chat messages); config holds type-specific options like model and temperature.
- `PRM-R07` Prompt composition uses @@langfusePrompt:name=...|label=... tags; PromptDependency rows record parent-to-child references for usage tracing.
- `PRM-R08` Protected labels require the promptProtectedLabels:CUD scope; without it users cannot create, delete or relabel prompts carrying a protected label.
- `PRM-R09` Deleting the version that carries 'latest' moves the label to the highest remaining version of that prompt.
- `PRM-R10` Skills are versioned file bundles; file contents are stored once as SkillBlob rows content-addressed by sha256, unique per project, and referenced by path.

**Stories:**
- `PRM-UC01` [P1] Engineer versions a prompt and promotes it to production (PRM-R01, PRM-R02, PRM-R03, PRM-R05)
  - Given prompt 'greeter' v3, when v4 is created, then v4 gets 'latest' and v3 loses it
  - Given v4 labeled 'production', when the app fetches by name, then v4 is returned
- `PRM-UC02` [P1] App composes prompts from shared sub-prompts (PRM-R06, PRM-R07)
  - Given a parent prompt containing an @@langfusePrompt tag, when rendered, then the child prompt version is resolved and a dependency row exists
- `PRM-UC03` [P2] Admin protects the 'production' label from accidental edits (PRM-R08)
  - Given 'production' is a protected label, when a member without the scope tries to move it, then the action is forbidden

## datasets (DST) - Datasets with versioned items, named runs and experiment items linking items to evaluated executions.
- **Dataset**: id, project_id, name, description, metadata, input_schema, expected_output_schema, remote_experiment_url
- **DatasetItem**: id, project_id, dataset_id, status, input, expected_output, metadata, source_trace_id, source_observation_id, valid_from, valid_to, is_deleted
- **DatasetRuns**: id, project_id, dataset_id, name, description, metadata
- **DatasetRunItem**: id, dataset_id, dataset_run_id, dataset_item_id, trace_id, observation_id, output, status
- States DatasetItem: active -> archived | deleted (isDeleted) | superseded by new validFrom version
- States DatasetRuns: created -> populated with run items -> compared
- `DST-R01` Dataset names are unique per project and support folder paths; datasets may declare JSON inputSchema and expectedOutputSchema for item validation.
- `DST-R02` A dataset item stores input, expectedOutput, metadata and optional sourceTraceId/sourceObservationId provenance, with status ACTIVE or ARCHIVED.
- `DST-R03` Dataset items are versioned: an update closes the live version (validTo set) and inserts a new row with a fresh validFrom; isDeleted marks removed versions.
- `DST-R04` A dataset run is a named execution unique per (datasetId, projectId, name) used to group item results for comparison.
- `DST-R05` A dataset run item links an item to a run and records the actual output plus optional traceId/observationId of the evaluated execution; items can be upserted into runs via API or experiment jobs.
- `DST-R06` A dataset can trigger a remote experiment endpoint on run creation, authenticating with an encrypted secret key and optional custom headers.
- `DST-R07` Deleting a dataset enqueues a dataset-delete job that removes its items, runs and run items.
- `DST-R08` Experiment items expose per-run outputs through the public experiments and experiment-items endpoints so runs can be compared side by side.

**Stories:**
- `DST-UC01` [P1] Engineer builds a dataset from production traces (DST-R01, DST-R02, DST-R03)
  - Given a trace, when added as a dataset item with its input/output, then the item is stored with sourceTraceId provenance
  - Given an item update, when saved, then a new version row exists and the old one has validTo set
- `DST-UC02` [P1] Team runs an experiment over a dataset (DST-R04, DST-R05, DST-R08)
  - Given dataset 'qa' and run 'v2', when the app executes each item, then run items record output and trace ids for comparison
  - Given two runs, when experiment-items are listed, then outputs can be compared per item
- `DST-UC03` [P3] Dataset triggers a remote experiment service (DST-R06)
  - Given a remoteExperimentUrl configured, when a run is created, then the service is called with the signed secret

## evaluations (EVL) - Evaluators (LLM-as-judge, code, decision model, topic facets), evaluation rules, assignments and job executions that produce EVAL scores.
- **Evaluator**: id, project_id, name, type, is_built_in, description, blocked_at, block_reason
- **EvaluatorVersion**: id, evaluator_id, version, prompt, prompt_messages, model, provider, variable_mapping, output_definition, source_code, questions
- **EvaluationRule**: id, project_id, name, status, target_object, filter, sampling, delay, time_scope
- **EvaluationRuleEvaluatorAssignment**: id, evaluation_rule_id, evaluator_id, variable_mapping
- **JobExecution**: id, project_id, job_configuration_id, status, started_at, finished_at, error
- **TopicConfig**: id, project_id, map_size, cluster_distance_threshold
- States JobExecution: pending -> delayed -> completed | error | cancelled
- States Evaluator: active -> blocked (blockedAt + reason) | deleted
- States EvaluationRule: active -> inactive
- `EVL-R01` Evaluator types are LLM_AS_JUDGE, CODE, DECISION_MODEL and FACET; each evaluator has immutable numbered versions with prompts, model config, variable mapping and output schema.
- `EVL-R02` LLM-as-judge evaluators define a prompt with variables and a model/provider; code evaluators carry sourceCode in Python or TypeScript up to 256KB; decision-model evaluators store question definitions.
- `EVL-R03` An evaluation rule binds a target object (trace, observation, session or dataset run item), a filter, a sampling ratio between 0 and 1, a delay in ms and a timeScope defaulting to NEW.
- `EVL-R04` Rule-to-evaluator assignments carry an optional per-assignment variableMapping; one rule can fan out to multiple evaluators.
- `EVL-R05` When a matching trace, observation or dataset run item becomes ready after its configured idle time, the worker enqueues an evaluation job that writes a score with source EVAL.
- `EVL-R06` Each evaluation attempt is recorded as a JobExecution with status COMPLETED, ERROR, PENDING, CANCELLED or DELAYED; evaluator execution counts derive from these rows.
- `EVL-R07` Evaluators and job configurations can be blocked with a reason (for example LLM_CONNECTION_AUTH_INVALID or EVAL_MODEL_UNAVAILABLE) plus a user-facing message; blocked evaluators stop producing scores.
- `EVL-R08` Built-in evaluators (isBuiltIn) ship with the platform; custom evaluators are owned by a project and deletable by its admins.
- `EVL-R09` FACET evaluators power topic clustering: a TopicConfig per project drives clustering runs that assign traces to topics summarized asynchronously.
- `EVL-R10` Evaluation rules and evaluators are manageable through the public v2 API endpoints for programmatic setup.

**Stories:**
- `EVL-UC01` [P1] Engineer creates an LLM-as-judge evaluator and rule (EVL-R01, EVL-R02, EVL-R03, EVL-R05)
  - Given an evaluator with a judge prompt, when a matching trace becomes idle, then a job executes and writes an EVAL score on the trace
  - Given sampling 0.5, when 10 matching traces arrive, then roughly half are evaluated
- `EVL-UC02` [P1] Engineer runs a code evaluator over dataset run items (EVL-R02, EVL-R03, EVL-R04, EVL-R06)
  - Given a Python code evaluator assigned to a rule on dataset run items, when items complete, then executions are recorded per item
  - Given a failing evaluator, when the job errors, then the JobExecution shows ERROR with the failure detail
- `EVL-UC03` [P2] Admin inspects why evaluations stopped (EVL-R07, EVL-R08)
  - Given an invalid LLM connection, when executions fail, then the evaluator is blocked with LLM_CONNECTION_AUTH_INVALID and a message

## monitoring (MON) - Monitors with threshold evaluation, automations (trigger + action), outbound webhooks, Slack and email notifications.
- **Monitor**: id, project_id, name, view, filters, metric, window_ms, cadence_ms, threshold_operator, alert_threshold, warning_threshold, severity, status, next_run_at, trigger_ids
- **Automation**: id, project_id, name, trigger_id, action_id
- **Trigger**: id, project_id, event_source, event_actions, filter, status
- **Action**: id, project_id, type, config
- **AutomationExecution**: id, automation_id, status, scheduled_at, executed_at, error
- **SlackIntegration**: id, project_id, team_id, team_name, bot_token, installer_user_id
- **NotificationPreference**: id, user_id, project_id, channel, type, enabled
- States Monitor: active -> paused | error_bad_query; severity unknown -> ok | warning | alert | no_data
- States AutomationExecution: pending -> completed | error | cancelled
- `MON-R01` A monitor evaluates a metric query over views OBSERVATIONS, SCORES_NUMERIC, SCORES_CATEGORICAL, SCORES_BOOLEAN or BILLABLE_UNITS within a sliding windowMs on a cadenceMs schedule.
- `MON-R02` The monitor compares the metric against warningThreshold and alertThreshold using an operator GT, GTE, LT, LTE, EQ or NEQ; severity resolves to OK, WARNING, ALERT, NO_DATA or UNKNOWN and is tracked with severityChangedAt.
- `MON-R03` Only monitors in ACTIVE status are evaluated by the scheduler; PAUSED and ERROR_BAD_QUERY monitors are skipped; evaluations are sharded by schedulerBatchId with nextRunAt scheduling.
- `MON-R04` On a severity breach the monitor fires its linked triggerIds through automations; renotify and noData policies control repeat alerts and missing-data behavior, and alertedAt records the last alert.
- `MON-R05` An automation pairs a Trigger (eventSource such as trace or prompt, eventActions like created/updated/deleted, optional filter) with an Action of type WEBHOOK, SLACK, GITHUB_DISPATCH or PAGERDUTY.
- `MON-R06` Each automation execution is recorded with status PENDING, COMPLETED, ERROR or CANCELLED; webhook actions carry URL, method, headers and a secret reference in their config.
- `MON-R07` A project connects at most one Slack workspace via SlackIntegration storing an encrypted bot token; only the installing user's Slack identity may use private channels.
- `MON-R08` In-app notifications such as comment mentions are sent over the EMAIL channel and can be muted per user, project, channel and type via NotificationPreference.
- `MON-R09` The number of monitors per project is limited by the org plan entitlement (for example 2 on cloud Hobby, 100 on Enterprise).

**Stories:**
- `MON-UC01` [P1] Engineer alerts the team when error rate spikes (MON-R01, MON-R02, MON-R03, MON-R04, MON-R05)
  - Given a monitor on observation ERROR count over 5 minutes, when the value exceeds alertThreshold, then severity becomes ALERT and linked webhooks fire
  - Given a PAUSED monitor, when the scheduler runs, then it is skipped
- `MON-UC02` [P2] Team wires Slack alerts for prompt changes (MON-R05, MON-R06, MON-R07)
  - Given a trigger on prompt updated and a SLACK action, when a prompt changes, then a message is posted and the execution recorded

## platform (PLT) - Cross-cutting platform concerns: plans and entitlements, media, batch exports, audit logs, retention, encryption, model pricing and saved views.
- **Plan**: id, name, entitlements, entitlement_limits
- **Media**: id, project_id, entity_type, entity_id, field, content_type, bucket_path
- **BatchExport**: id, project_id, status, table_name, query, file_format, file_url, heartbeat
- **AuditLog**: id, org_id, project_id, api_key_id, user_id, resource_type, resource_id, action, before, after
- **EncryptionKey**: id, org_id, status, encrypted_data_key
- **Model**: id, scope, project_id, organization_id, model_name, match_pattern, input_price, output_price, unit
- **Dashboard**: id, project_id, name, definition, widgets
- States BatchExport: queued -> processing -> completed | failed | cancelled
- States EncryptionKey: active -> rotated | revoked
- `PLT-R01` Each org resolves a plan (cloud hobby/core/pro/team/enterprise or self-hosted oss/pro/enterprise/gov) that maps to a fixed table of entitlements and numeric limits.
- `PLT-R02` Entitlements gate features such as rbac-project-roles, audit-logs, data-retention, prompt-protected-labels, admin-api, external-media-storage, scheduled-blob-exports and public-sharing-controls; limits cap annotation queues, org members, data access days, monitors, prompts and model-based evaluators.
- `PLT-R03` Media files attach to traces, observations or dataset items, are stored in S3 or external media storage, and downloads go through signed URLs that force attachment for content types outside a safe-inline allowlist.
- `PLT-R04` Batch exports write traces, observations, scores, sessions or dataset run items to JSON, CSV or JSONL; they run asynchronously with statuses QUEUED, PROCESSING, COMPLETED, FAILED or CANCELLED, a 5-minute heartbeat and abandonment after 15 minutes.
- `PLT-R05` Audit logs are append-only rows recording actor, org/project roles, resource, action and before/after JSON; they are staged in an outbox table and relayed to ClickHouse.
- `PLT-R06` Project retentionDays drives scheduled data-retention jobs that delete traces, observations and scores older than the configured window.
- `PLT-R07` Secrets such as Slack bot tokens, remote experiment keys and webhook headers are encrypted at rest via EncryptionKey rows with a status lifecycle.
- `PLT-R08` Model definitions scoped to project, organization or Langfuse map incoming model names via matchPattern to price tiers; generation usage and cost details are computed from those prices.
- `PLT-R09` Project and org deletion run through queue jobs that purge Postgres and ClickHouse data; the append-only billable_events ledger is excluded from every deletion and retention path.
- `PLT-R10` Dashboards, widgets, table view presets, session views and default views are project-scoped saved configurations managed through tRPC and the unstable dashboards API.

**Stories:**
- `PLT-UC01` [P1] Org upgrades plan and gains features (PLT-R01, PLT-R02)
  - Given a cloud hobby org, when upgraded to enterprise, then audit logs, data retention and unlimited monitors become available
- `PLT-UC02` [P1] User exports traces to CSV (PLT-R04)
  - Given a filter on traces, when a CSV export is requested, then a BatchExport job runs and produces a downloadable file
  - Given an export stuck in PROCESSING, when 15 minutes pass without heartbeat, then it no longer blocks the next export
- `PLT-UC03` [P2] Admin reviews who changed a prompt (PLT-R05, PLT-R07)
  - Given a prompt update, when audit logs are queried, then the actor, action and before/after snapshots are listed

## Non-functional
- `NF01` Telemetry lands in ClickHouse via an S3-staged event log plus a Redis ingestion queue; queries read the events table with project-scoped filters.
- `NF02` Ingestion accepts batched events grouped by entity id so updates to the same trace or observation are stored as one blob before queueing.
- `NF03` Score, prompt, dataset and project resources are always filtered by projectId; every Prisma relation cascades from the project.
- `NF04` Public API pagination is cursor/limit based with a documented maximum page size.
- `NF05` Batch exports are asynchronous jobs with statuses QUEUED, PROCESSING, COMPLETED, FAILED or CANCELLED and a heartbeat that refreshes updatedAt every 5 minutes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream langfuse/langfuse at commit 360b055892aeed283013f5e1aa38b7a898e5970a on branch main; cloud-only billing internals are summarized at the entitlement level.
- `A02` Coverage is partial: the AI Gateway and in-app agent surfaces are listed as out of scope; eval internals are described through their configuration and execution contracts.
- `A03` Self-hosted and cloud share the same codebase; plan differences are expressed as entitlements rather than separate domains.

## Constraints
- **team**: Langfuse core team plus open-source contributors
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['postgresql', 'clickhouse', 'redis', 's3-compatible-object-storage', 'nextjs-web', 'nodejs-worker']
- **infra_forbidden**: ['kubernetes-required', 'proprietary-database']

## Technical plan
- **web**: Next.js application with public REST/tRPC API
- **workers**: Node.js background workers for ingestion, evaluations, batch exports and automations
- **metadata**: PostgreSQL via Prisma for orgs, projects, prompts, scores, datasets and configs
- **analytics**: ClickHouse events table queried with project-scoped filters
- **ingestion**: Redis queue plus S3-compatible event staging for batched telemetry
- **auth**: API keys (public/secret pair) and session auth with project-scoped RBAC
- `D01` Next.js web tier plus Node.js workers over a shared codebase
  - because: constraints infra_allowed lists nextjs-web and nodejs-worker; one deployable app keeps self-hosting simple
  - rejected: separate SPA and API services
  - accepted_loss: web and worker scaling are coupled in deployment
  - revisit_when: traffic outgrows a single web tier
- `D02` ClickHouse for telemetry, PostgreSQL for product metadata
  - because: NF01 puts telemetry in ClickHouse via staged event log while NF03 keeps project-scoped resources in relational tables
  - rejected: single store for both workloads
  - accepted_loss: cross-store consistency handled at the application layer
  - revisit_when: query patterns shift enough to justify one store
- `D03` Redis ingestion queue with S3 staging for batched events
  - because: NF02 groups events by entity id into one blob before queueing, smoothing ClickHouse writes
  - rejected: synchronous per-event database writes
  - accepted_loss: queue adds an infrastructure dependency
  - revisit_when: ingest volume drops enough to simplify the pipeline
- `D04` Cursor/limit pagination with a documented maximum page size
  - because: NF04 bounds public API pagination cost
  - rejected: offset-based pagination on large tables
  - accepted_loss: clients must handle opaque cursors
  - revisit_when: API consumers demand offset semantics

## Data model
- **Organization**: id, name, plan, cloud_config, public_sharing_disabled, verified_domains
  - org_id -> OrganizationMembership (one-to-many)
  - org_id -> Project (one-to-many)
  - org_id -> Group (one-to-many)
- **Project**: id, org_id, name, retention_days, deleted_at, metadata
  - org_id -> Organization (many-to-one)
  - project_id -> ApiKey (one-to-many)
- **User**: id, name, email, admin, feature_flags
  - user_id -> OrganizationMembership (one-to-many)
  - user_id -> ProjectMembership (one-to-many)
  - user_id -> ApiKey (one-to-many)
  - user_id -> NotificationPreference (one-to-many)
- **OrganizationMembership**: id, org_id, user_id, role
  - org_id -> Organization (many-to-one)
  - user_id -> User (many-to-one)
- **ProjectMembership**: project_id, user_id, role
  - project_id -> Project (many-to-one)
  - user_id -> User (many-to-one)
- **MembershipInvitation**: id, email, org_id, org_role, project_id, project_role
  - org_id -> Organization (many-to-one)
  - project_id -> Project (many-to-one)
- **Group**: id, org_id, display_name, external_id, source
  - org_id -> Organization (many-to-one)
- **RoleAssignment**: id, owner_id, principal_id, system_role, project_id, org_id, expires_at, tags
  - project_id -> Project (many-to-one)
  - org_id -> Organization (many-to-one)
- **ApiKey**: id, public_key, hashed_secret_key, scope, project_id, org_id, user_id, expires_at, last_used_at
  - project_id -> Project (many-to-one)
  - org_id -> Organization (many-to-one)
  - user_id -> User (many-to-one)
- **Dataset**: id, project_id, name, description, metadata, input_schema, expected_output_schema, remote_experiment_url
  - project_id -> Project (many-to-one)
  - dataset_id -> DatasetItem (one-to-many)
  - dataset_id -> DatasetRuns (one-to-many)
- **DatasetItem**: id, project_id, dataset_id, status, input, expected_output, metadata, source_trace_id, source_observation_id, valid_from, valid_to, is_deleted
  - dataset_id -> Dataset (many-to-one)
  - project_id -> Project (many-to-one)
  - dataset_item_id -> DatasetRunItem (one-to-many)
- **DatasetRuns**: id, project_id, dataset_id, name, description, metadata
  - dataset_id -> Dataset (many-to-one)
  - project_id -> Project (many-to-one)
  - dataset_run_id -> DatasetRunItem (one-to-many)
- **DatasetRunItem**: id, dataset_id, dataset_run_id, dataset_item_id, trace_id, observation_id, output, status
  - dataset_run_id -> DatasetRuns (many-to-one)
  - dataset_item_id -> DatasetItem (many-to-one)
  - trace_id -> Trace (many-to-one)
  - observation_id -> Observation (many-to-one)
- **Evaluator**: id, project_id, name, type, is_built_in, description, blocked_at, block_reason
  - project_id -> Project (many-to-one)
  - evaluator_id -> EvaluatorVersion (one-to-many)
- **EvaluatorVersion**: id, evaluator_id, version, prompt, prompt_messages, model, provider, variable_mapping, output_definition, source_code, questions
  - evaluator_id -> Evaluator (many-to-one)
- **EvaluationRule**: id, project_id, name, status, target_object, filter, sampling, delay, time_scope
  - project_id -> Project (many-to-one)
  - evaluation_rule_id -> EvaluationRuleEvaluatorAssignment (one-to-many)
- **EvaluationRuleEvaluatorAssignment**: id, evaluation_rule_id, evaluator_id, variable_mapping
  - evaluation_rule_id -> EvaluationRule (many-to-one)
  - evaluator_id -> Evaluator (many-to-one)
- **JobExecution**: id, project_id, job_configuration_id, status, started_at, finished_at, error
  - project_id -> Project (many-to-one)
- **TopicConfig**: id, project_id, map_size, cluster_distance_threshold
  - project_id -> Project (many-to-one)
- **IngestionEvent**: id, type, body, project_id
  - project_id -> Project (many-to-one)
- **IngestionBatch**: events, source, attribution
  - events -> IngestionEvent (one-to-many)
- **IngestionQueue**: project_id, entity_id, shard
  - project_id -> Project (many-to-one)
- **Monitor**: id, project_id, name, view, filters, metric, window_ms, cadence_ms, threshold_operator, alert_threshold, warning_threshold, severity, status, next_run_at, trigger_ids
  - project_id -> Project (many-to-one)
- **Automation**: id, project_id, name, trigger_id, action_id
  - project_id -> Project (many-to-one)
  - trigger_id -> Trigger (many-to-one)
  - action_id -> Action (many-to-one)
  - automation_id -> AutomationExecution (one-to-many)
- **Trigger**: id, project_id, event_source, event_actions, filter, status
  - project_id -> Project (many-to-one)
- **Action**: id, project_id, type, config
  - project_id -> Project (many-to-one)
- **AutomationExecution**: id, automation_id, status, scheduled_at, executed_at, error
  - automation_id -> Automation (many-to-one)
- **SlackIntegration**: id, project_id, team_id, team_name, bot_token, installer_user_id
  - project_id -> Project (many-to-one)
  - installer_user_id -> User (many-to-one)
- **NotificationPreference**: id, user_id, project_id, channel, type, enabled
  - project_id -> Project (many-to-one)
- **Plan**: id, name, entitlements, entitlement_limits
- **Media**: id, project_id, entity_type, entity_id, field, content_type, bucket_path
  - project_id -> Project (many-to-one)
- **BatchExport**: id, project_id, status, table_name, query, file_format, file_url, heartbeat
  - project_id -> Project (many-to-one)
- **AuditLog**: id, org_id, project_id, api_key_id, user_id, resource_type, resource_id, action, before, after
  - org_id -> Organization (many-to-one)
  - project_id -> Project (many-to-one)
  - api_key_id -> ApiKey (many-to-one)
  - user_id -> User (many-to-one)
- **EncryptionKey**: id, org_id, status, encrypted_data_key
  - org_id -> Organization (many-to-one)
- **Model**: id, scope, project_id, organization_id, model_name, match_pattern, input_price, output_price, unit
  - project_id -> Project (many-to-one)
  - organization_id -> Organization (many-to-one)
- **Dashboard**: id, project_id, name, definition, widgets
  - project_id -> Project (many-to-one)
- **Prompt**: id, project_id, name, version, type, prompt, config, tags, labels, commit_message, created_by
  - project_id -> Project (many-to-one)
  - parent_id -> PromptDependency (one-to-many)
- **PromptDependency**: id, project_id, parent_id, child_name, child_label, child_version
  - parent_id -> Prompt (many-to-one)
  - project_id -> Project (many-to-one)
- **PromptProtectedLabels**: id, project_id, label
  - project_id -> Project (many-to-one)
- **Skill**: id, project_id, name, description, frontmatter, version, tags, labels
  - project_id -> Project (many-to-one)
  - skill_id -> SkillFile (one-to-many)
- **SkillFile**: id, project_id, skill_id, blob_id, path
  - skill_id -> Skill (many-to-one)
  - blob_id -> SkillBlob (many-to-one)
  - project_id -> Project (many-to-one)
- **SkillBlob**: id, project_id, sha256_hash, content_type, content_length, content
  - project_id -> Project (many-to-one)
- **ScoreConfig**: id, project_id, name, data_type, is_archived, min_value, max_value, categories
  - project_id -> Project (many-to-one)
- **Score**: id, project_id, name, value, string_value, data_type, source, config_id, queue_id, trace_id, session_id, dataset_run_id, observation_id
  - project_id -> Project (many-to-one)
  - config_id -> ScoreConfig (many-to-one)
  - queue_id -> AnnotationQueue (many-to-one)
  - trace_id -> Trace (many-to-one)
  - session_id -> TraceSession (many-to-one)
  - dataset_run_id -> DatasetRuns (many-to-one)
  - observation_id -> Observation (many-to-one)
- **AnnotationQueue**: id, project_id, name, score_config_ids, session_view_id
  - project_id -> Project (many-to-one)
  - queue_id -> AnnotationQueueItem (one-to-many)
- **AnnotationQueueItem**: id, queue_id, object_id, object_type, status, locked_at, locked_by_user_id, annotator_user_id, completed_at
  - queue_id -> AnnotationQueue (many-to-one)
  - annotator_user_id -> User (many-to-one)
- **Trace**: id, project_id, environment, name, timestamp, tags, release, version, user_id, session_id, input, output, metadata, public, bookmarked
  - project_id -> Project (many-to-one)
  - user_id -> User (many-to-one)
  - session_id -> TraceSession (many-to-one)
  - trace_id -> Observation (one-to-many)
- **Observation**: id, trace_id, project_id, type, parent_observation_id, start_time, end_time, level, model, usage_details, cost_details, prompt_id, prompt_version
  - trace_id -> Trace (many-to-one)
  - project_id -> Project (many-to-one)
  - prompt_id -> Prompt (many-to-one)
- **TraceSession**: id, project_id, environment, bookmarked, public
  - project_id -> Project (many-to-one)
- **Comment**: id, project_id, object_type, object_id, content, data_field, path, range_start, range_end
  - project_id -> Project (many-to-one)

## Contracts
- Contract `ingest-telemetry` [http] sdk-clients -> ingestion (ING-R01, ING-R02, ING-R03, ING-R04, ING-R05, ING-R06, ING-R07, ING-R08)
  - idempotency: events grouped by entity id stored as one blob per entity per batch
  - on_failure: client retries batch; server dedups by event id within queue shard
- Contract `queue-to-analytics` [queue] ingestion -> traces (ING-R09, ING-R10, ING-R11, ING-R12, TRC-R01, TRC-R02, TRC-R03, TRC-R04, TRC-R05)
  - idempotency: entity blobs are upserted by id before ClickHouse staging
  - on_failure: Redis queue retries; S3-staged events replayed until indexed
- Contract `score-ingest` [http] sdk-clients -> scores (SCO-R01, SCO-R02, SCO-R03, SCO-R04, SCO-R05, SCO-R06, SCO-R07, SCO-R08, SCO-R09, SCO-R10, SCO-R11)
  - idempotency: score configs gate allowed names and data types per project
- Contract `manage-prompts` [http] sdk-clients -> prompts (PRM-R01, PRM-R02, PRM-R03, PRM-R04, PRM-R05, PRM-R06, PRM-R07, PRM-R08, PRM-R09, PRM-R10)
  - idempotency: prompt versions are immutable; labels move between versions
- Contract `dispatch-automation` [job] monitoring -> slack (MON-R01, MON-R02, MON-R03, MON-R04, MON-R05, MON-R06, MON-R07, MON-R08, MON-R09)
  - idempotency: automation executions recorded per trigger firing
  - on_failure: AutomationExecution stores status and error; next trigger retries
- Contract `run-evaluations` [job] evaluations -> traces (EVL-R01, EVL-R02, EVL-R03, EVL-R04, EVL-R05, EVL-R06, EVL-R07, EVL-R08, EVL-R09, EVL-R10)
  - idempotency: JobExecution tracks status per evaluation rule run
  - on_failure: failed executions marked with error; rule sampling bounds retries
- Contract `export-batch` [job] platform -> s3-compatible-storage (PLT-R01, PLT-R02, PLT-R03, PLT-R04, PLT-R05, PLT-R06, PLT-R07, PLT-R08, PLT-R09, PLT-R10)
  - idempotency: heartbeat refreshes updatedAt every 5 minutes during long exports
  - on_failure: export status moves to FAILED or CANCELLED with error detail
- Contract `authorize-access` [http] sdk-clients -> access (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10, ACC-R11, ACC-R12, ACC-R13, ACC-R14)
  - idempotency: API key scopes and RBAC checked per request

---
Gate status: OK
