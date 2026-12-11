# Spec (generated; do not edit)

**Log management platform: collects logs via inputs, routes them through streams into searchable indices, enriches them, and alerts on conditions.**  (size L)

**Users:** admin: Cluster administrator who manages inputs, streams, index sets, users, roles and system configuration; operator: Day-to-day user who creates streams, pipelines, dashboards and alert conditions within their permissions; analyst: Read-only user who searches and analyzes messages in streams they are allowed to see; api_client: External integration calling the REST API or pushing logs into inputs

**Scope:** stream routing rules, matching types, default stream and stream outputs; input lifecycle, binding to nodes, static fields and desired vs runtime state; message extractors embedded in inputs (types, cursor strategies, conditions); pipeline rules engine: stages, rules, conditions, functions and message mutation; message ingestion, stream assignment, index sets, rotation, retention and search permissions; alert conditions on streams and alarm callbacks (email, HTTP)

**Out of scope:** authentication backends, SSO, sessions and user provisioning details; web UI screens and dashboard/widget editing details; content packs export/import format and marketplace; enterprise-only features (sidecars, audit reports, multi-tenancy); Elasticsearch/OpenSearch internals and data node implementation

## streams (STR) - Stream routing configuration that decides which messages belong to which index set and outputs.
- **Stream**: id, title, description, disabled, matching_type, stream_rules, output_ids, index_set_id, creator_user_id, created_at, is_default, remove_matches_from_default_stream, content_pack, categories, is_editable, is_paused
- **StreamRule**: id, type, field, value, stream_id
- **IndexSet**: id, title, index_prefix, rotation_strategy, retention_strategy
- **StreamOutput**: id, output_id
- States Stream: enabled -> disabled (paused) -> enabled
- `STR-R01` A stream rule type is one of exact, regex, greater, smaller, presence, contains, always_match and match_input.
- `STR-R02` A stream evaluates all its rules under matching_type AND or OR; the default is AND and an unknown value is rejected.
- `STR-R03` An always_match rule matches every message without inspecting fields.
- `STR-R04` A match_input rule matches only messages produced by the referenced input.
- `STR-R05` Messages not matched by any non-default stream remain assigned to the default system stream.
- `STR-R06` When a stream sets remove_matches_from_default_stream, messages matching it are removed from the default stream assignment.
- `STR-R07` Each stream references exactly one index_set_id; updates reject nonexistent, non-writable or non-regular index sets.
- `STR-R08` Streams bind outputs via output_ids; added outputs accumulate as a set and removed outputs are pulled individually.
- `STR-R09` System streams (default, failures, events, system events) have fixed ids and are not editable through normal CRUD.
- `STR-R10` Stream deletion runs registered deletion guards first and is rejected with StreamGuardException when a guard fails.
- `STR-R11` Pausing a stream sets disabled to true and resuming sets it to false; both publish a StreamsChangedEvent.
- `STR-R12` Every stream change publishes a StreamsChangedEvent that forces every node to rebuild its router engine with a new fingerprint.
- `STR-R13` Stream titles are trimmed on create and update; a rename publishes a StreamRenamedEvent to the cluster.
- `STR-R14` Streams contributed by content packs record content_pack provenance and keep is_editable semantics instead of looking user-created.

**Stories:**
- `STR-UC01` [P1] Admin creates a stream that routes messages matching a rule into a dedicated index set (STR-R01, STR-R02, STR-R07)
  - Given a stream with matching_type AND and two rules, when a message matches only one rule, then it is not routed to that stream
  - Given matching_type OR with the same rules, when a message matches one rule, then it is routed to the stream
  - Given an index set id that does not exist, when the stream is updated, then the update is rejected
- `STR-UC02` [P1] Operator pauses a noisy stream without deleting its configuration (STR-R11, STR-R12)
  - Given an enabled stream, when the operator pauses it, then disabled becomes true and a StreamsChangedEvent is published
  - Given a paused stream, when the operator resumes it, then disabled becomes false
- `STR-UC03` [P1] Messages flow through the router engine and land in the default stream when nothing matches (STR-R03, STR-R05, STR-R06)
  - Given no stream rule matches a message, when routing runs, then the message keeps the default stream assignment
  - Given a stream with remove_matches_from_default_stream, when a message matches it, then the message is removed from the default stream
- `STR-UC04` [P2] Admin deletes a stream that is still referenced by a guard (STR-R10)
  - Given a stream that fails a deletion guard, when delete is requested, then StreamGuardException is raised and the stream remains
- `STR-UC05` [P2] Admin attaches an output to a stream so matched messages are forwarded (STR-R08)
  - Given a stream, when an output id is added, then it accumulates in output_ids; when removed, only that output is pulled

## inputs (INP) - Input lifecycle for log collection endpoints bound to nodes or global, including static fields and runtime state reporting.
- **Input**: id, title, type, name, configuration, node_id, global, extractors, static_fields, desired_state, creator_user_id, created_at, attributes, content_pack
- **Codec**: name, config
- **Transport**: type, config
- States Input: created -> running -> stopped -> running | failed
- `INP-R01` Each input has a type (raw, beats, gelf or syslog variants) plus a codec that decodes the raw payload into messages.
- `INP-R02` An input is either global, running on every node, or bound to a specific node_id.
- `INP-R03` Static fields defined on an input are added to every message it produces; re-adding the same key replaces the previous value.
- `INP-R04` desired_state persists the intended started/stopped state independently of the observed runtime state.
- `INP-R05` Runtime status is aggregated into RUNNING, NOT_RUNNING, SETUP and FAILED from the underlying IOState set.
- `INP-R06` Creating or updating an input validates its static fields and configuration before persistence.
- `INP-R07` Extractors attached to an input are validated on write: title, type, cursor strategy, source field, creator user id and config are all required.
- `INP-R08` Updating an extractor removes the old embedded copy and appends the new document, then publishes ExtractorUpdated.
- `INP-R09` BEATS inputs support TLS encryption configuration for the transport.
- `INP-R10` Starting or stopping an input records the desired state and drives the transport lifecycle on the bound node.
- `INP-R11` Reserved input ids are reserved for system use and cannot be assigned to user inputs.
- `INP-R12` Inputs created by content packs record content_pack provenance on the document.

**Stories:**
- `INP-UC01` [P1] Admin creates a GELF UDP input bound to one node to receive application logs (INP-R01, INP-R02, INP-R06)
  - Given a valid input configuration, when it is created bound to a node_id, then it persists with that binding
  - Given a global input, when it is created, then it runs on every node
- `INP-UC02` [P1] Operator stops a misbehaving input without deleting it (INP-R04, INP-R05, INP-R10)
  - Given a running input, when stop is requested, then desired_state becomes stopped and runtime status eventually reports NOT_RUNNING
  - Given an input in INVALID_CONFIGURATION, when status is queried, then it is reported as FAILED
- `INP-UC03` [P1] Every message produced by an input carries the configured static fields (INP-R03)
  - Given an input with static field env=prod, when it emits a message, then the message contains env=prod
  - Given the same static key set twice, when the input is updated, then only the latest value remains
- `INP-UC04` [P2] Admin attaches an extractor to an input (INP-R07, INP-R08)
  - Given an extractor with a blank title, when it is added to the input, then validation fails
  - Given a valid extractor update, when it is saved, then the old embedded extractor is replaced and ExtractorUpdated is published

## extractors (EXT) - Per-input message extractors that turn unstructured fields into structured message fields.
- **Extractor**: id, title, type, target_field, source_field, cursor_strategy, condition_type, condition_value, extractor_config, converters, order, creator_user_id
- `EXT-R01` Extractor type is one of substring, regex, regex_replace, split_and_index, copy_input, grok, json and lookup_table.
- `EXT-R02` cursor_strategy CUT removes the extracted portion from the source field; COPY leaves the source unchanged.
- `EXT-R03` condition_type NONE, STRING or REGEX gates whether the extractor runs for a given message.
- `EXT-R04` Extraction always reads source_field and writes results into target_field.
- `EXT-R05` Extractors execute in a defined order per input.
- `EXT-R06` Extractor validation requires non-blank title, type, cursor strategy, source field and creator user id plus a non-null config.
- `EXT-R07` An extractor failure raises ExtractorException and increments the exception counter without dropping the message.
- `EXT-R08` Converters post-process extracted values and track converter exceptions separately from extractor exceptions.
- `EXT-R09` Extractors are embedded documents inside the input, not standalone entities.
- `EXT-R10` GROK, JSON and REGEX extractors can produce multiple structured fields from one unstructured field.
- `EXT-R11` The lookup_table extractor resolves output values through a configured lookup table.

**Stories:**
- `EXT-UC01` [P1] Operator adds a JSON extractor that parses a raw log field into structured attributes (EXT-R01, EXT-R04, EXT-R06)
  - Given a JSON extractor on source_field message targeting parsed, when a JSON payload arrives, then parsed.* fields are set on the message
  - Given an extractor with blank source_field, when added to the input, then validation fails
- `EXT-UC02` [P1] Extractor with COPY cursor strategy enriches without mutating the source (EXT-R02, EXT-R04)
  - Given cursor_strategy COPY, when extraction runs, then the source field keeps its original content
  - Given cursor_strategy CUT, when extraction runs, then the extracted portion is removed from the source field
- `EXT-UC03` [P2] Extractor only runs when its condition matches (EXT-R03)
  - Given condition_type REGEX matching error, when a message without 'error' arrives, then the extractor does not run
- `EXT-UC04` [P2] Malformed payload hits extractor failure path (EXT-R07, EXT-R08)
  - Given a JSON extractor and an invalid JSON payload, when extraction fails, then an ExtractorException is recorded and the message continues processing

## pipelines (PLN) - Declarative pipeline rules engine that enriches, mutates or drops messages before indexing.
- **Pipeline**: id, title, description, stages, creator_user_id, created_at, content_pack
- **PipelineRule**: id, title, description, pipeline_id, source, condition, actions, priority
- **Stage**: stage_number
- `PLN-R01` A pipeline is divided into stages evaluated sequentially by numeric stage order.
- `PLN-R02` A rule executes its actions only when its condition expression evaluates to true for the message.
- `PLN-R03` Rules within a stage execute ordered by their priority.
- `PLN-R04` Pipeline rules can be bound to specific inputs, streams or applied to all messages.
- `PLN-R05` The function library covers string and number conversion, dates, JSON, lookup tables, grok matching, message field access and IP utilities.
- `PLN-R06` A rule can set or remove message fields and can drop the message so remaining stages skip it.
- `PLN-R07` When a message is dropped, the interpreter stops executing further stages for that message.
- `PLN-R08` A failing rule increments its failure metric without dropping the message.
- `PLN-R09` Pipeline metadata updates are published so every node reloads the active pipeline definitions.
- `PLN-R10` Rules support let statements binding intermediate values and conditional branches in their source.
- `PLN-R11` A simulator evaluates a pipeline against sample messages without affecting stored data.

**Stories:**
- `PLN-UC01` [P1] Operator enriches matching messages with a parsed field via a pipeline rule (PLN-R02, PLN-R03, PLN-R05)
  - Given a rule whose condition matches the message, when the stage runs, then its actions execute in priority order
  - Given a rule whose condition does not match, when the stage runs, then its actions are skipped
- `PLN-UC02` [P1] A rule drops noisy debug messages before indexing (PLN-R06, PLN-R07)
  - Given a rule calling drop, when it matches a message, then the message is dropped and later stages do not run
- `PLN-UC03` [P2] Operator tests a pipeline against sample messages in the simulator (PLN-R11)
  - Given a draft rule, when simulated on a sample message, then the resulting fields are shown without persisting anything
- `PLN-UC04` [P2] Pipeline definition change propagates to all nodes (PLN-R09)
  - Given a pipeline edit, when it is saved, then a metadata update event causes every node to reload pipeline definitions

## messages (MSG) - Message ingestion into per-stream indices, index lifecycle (rotation, retention, tiering) and permission-scoped search.
- **Message**: id, timestamp, source, message, level, hostname, stream_ids, fields, index
- **IndexSet**: id, title, index_prefix, rotation_strategy, retention_strategy
- **Index**: name, index_set_id, state
- `MSG-R01` A message carries timestamp, source, message, level, hostname, stream ids and arbitrary key-value fields.
- `MSG-R02` After ingestion, each message is routed to streams by evaluating every enabled stream's rules.
- `MSG-R03` A message is written to the indices of each assigned stream's index set.
- `MSG-R04` Index sets rotate indices using a time-based, size-based or message-count rotation strategy.
- `MSG-R05` Index lifetime config bounds retention with explicit index_lifetime_min and index_lifetime_max periods.
- `MSG-R06` Indexes older than their retention period are deleted by the retention job.
- `MSG-R07` Data tiering can move indices between hot, warm and cold storage tiers.
- `MSG-R08` Search supports Lucene query strings plus filters by stream, time range and fields.
- `MSG-R09` Reading a single message requires messages:read; searches require searches:* permissions scoped to allowed streams.
- `MSG-R10` Stream filters restrict which streams a user may see when searching.
- `MSG-R11` Messages that fail processing are collected into the failures system stream.
- `MSG-R12` Each index set defines an index prefix and template used to name rotated indices.

**Stories:**
- `MSG-UC01` [P1] A log payload arrives at an input, is enriched and lands in the stream's index (MSG-R01, MSG-R02, MSG-R03)
  - Given a message matching a stream rule, when routing completes, then the message is indexed under that stream's index set
  - Given no stream matches, when routing completes, then the message stays in the default stream's index set
- `MSG-UC02` [P1] Analyst searches messages within a time range and allowed streams (MSG-R08, MSG-R09, MSG-R10)
  - Given an analyst without access to a stream, when they search, then results from that stream are not returned
  - Given a relative-time search, when executed, then it resolves against the user's permitted streams
- `MSG-UC03` [P1] Index rotation and retention bound how long logs are kept (MSG-R04, MSG-R05, MSG-R06)
  - Given a size-based rotation strategy, when an index reaches the size limit, then a new index is created
  - Given an index older than index_lifetime_max, when retention runs, then the index is deleted
- `MSG-UC04` [P2] Broken message lands in the failures stream for inspection (MSG-R11)
  - Given a message that fails processing, when the failure is recorded, then it is routed to the failures stream

## alerts (ALT) - Stream-scoped alert conditions evaluated on a schedule, producing alarm state transitions and notifications via callbacks.
- **AlertCondition**: id, type, config, stream_id, creator_user_id, created_at
- **Alarm**: id, condition_id, virtual_status, historical_states
- **AlarmCallback**: id, title, type, configuration, disabled, stream_id
- States Alarm: ok -> pending -> alert -> ok
- `ALT-R01` Alert conditions are attached to a stream and evaluated periodically on a configured schedule.
- `ALT-R02` Condition types are field_value threshold, field_content_value match and message_count within a window.
- `ALT-R03` An alert only triggers after the condition holds continuously for its configured grace period.
- `ALT-R04` The alarm returns to ok when the condition stops holding for the configured recovery grace period.
- `ALT-R05` A triggered alert produces an alert event visible in the stream's events and dashboards.
- `ALT-R06` Alarm callbacks of type email and HTTP deliver alert notifications to configured receivers or URLs.
- `ALT-R07` An HTTP alarm callback requires a 2xx response; any other status raises AlarmCallbackException.
- `ALT-R08` An email alarm callback validates its recipient configuration and raises a notification on invalid transport config.
- `ALT-R09` Alarm callbacks can be disabled per configuration without deleting them.
- `ALT-R10` Alert receivers can be configured per stream so notifications only fire for matching alerts.

**Stories:**
- `ALT-UC01` [P1] Operator creates a message-count alert on a stream and gets notified when the threshold is exceeded (ALT-R01, ALT-R02, ALT-R03, ALT-R06)
  - Given a message_count condition with a grace period, when the count exceeds the threshold for the grace period, then the alarm transitions to alert
  - Given a triggered alarm, when an email callback is configured, then a notification is sent to the receivers
- `ALT-UC02` [P1] Alarm recovers automatically when the condition clears (ALT-R04)
  - Given an alarmed condition, when the metric stays below threshold for the recovery period, then the alarm returns to ok
- `ALT-UC03` [P2] HTTP callback failure surfaces as an exception (ALT-R07)
  - Given an HTTP callback endpoint returning 500, when the alert fires, then AlarmCallbackException is raised
- `ALT-UC04` [P2] Operator disables a noisy callback temporarily (ALT-R09)
  - Given a disabled alarm callback, when an alert fires, then no notification is sent but the callback remains configured

## Non-functional
- `NF01` Messages are persisted in Elasticsearch/OpenSearch indices grouped by stream index sets; MongoDB stores only configuration entities.
- `NF02` Every stream, input, pipeline and alert change publishes a cluster event so all nodes converge on the same routing configuration.
- `NF03` Index rotation and retention are configured per index set with explicit minimum and maximum index lifetime bounds.
- `NF04` Access to streams, messages, inputs and dashboards is enforced by per-resource permissions such as streams:read, messages:read and searches:relative.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 0f1486f on master; coverage is partial (streams, inputs, extractors, pipelines, message indexing/search, alerts).
- `A02` Dashboards, search views and report generation are represented only through their permission surface, not their widget model.
- `A03` Enterprise modules (sidecars, data nodes as a service, audit log reports) are treated as out of scope even when files exist in the repository.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source']

## Technical plan
- **backend**: Java 21, Maven multi-module build (graylog2-server)
- **web**: React + TypeScript web interface (graylog2-web-interface)
- **config_store**: MongoDB for streams, inputs, pipelines, users and cluster state
- **message_store**: Elasticsearch/OpenSearch indices grouped by index sets
- **transport**: Netty-based inputs (beats, gelf, syslog) plus a REST API
- **clustering**: cluster change events published through the shared store so every node rebuilds its routers
- `D01` Keep configuration entities in MongoDB and messages in Elasticsearch/OpenSearch indices
  - because: NF01 reflects the split: config is document-shaped while log search needs an inverted index per index set
  - rejected: storing messages in MongoDB or config in the search engine
  - accepted_loss: two stores to operate and keep consistent
  - revisit_when: when a single-store deployment becomes a supported topology
- `D02` Embed extractors as documents inside their input instead of standalone entities
  - because: EXT-R09 fixes the model: extractors are always input-scoped, so embedding avoids orphan lifecycle handling
  - rejected: a standalone extractor collection referenced by inputs
  - accepted_loss: extractor queries must traverse the parent input document
  - revisit_when: na: extraction model settled upstream
- `D03` Publish cluster events (StreamsChangedEvent, StreamRenamedEvent, ExtractorUpdated) so every node rebuilds its router with a new fingerprint
  - because: NF02 requires all nodes to converge on the same routing configuration after any stream, input or pipeline change
  - rejected: each node polling or diffing configuration independently
  - accepted_loss: event delivery depends on the shared cluster store being healthy
  - revisit_when: na: convergence mechanism is the shipped design
- `D04` Rotate and retain indices per index set with explicit index_lifetime_min/max bounds and optional hot/warm/cold tiering
  - because: NF03 makes retention predictable per stream group instead of global, and tiering bounds storage cost
  - rejected: one global index with a single retention policy
  - accepted_loss: operators must plan index sets before routing streams
  - revisit_when: when tiered storage backends beyond hot/warm/cold are required

## Data model
- **Stream**: id, title, description, disabled, matching_type, stream_rules, output_ids, index_set_id, creator_user_id, created_at, is_default, remove_matches_from_default_stream, content_pack, categories, is_editable, is_paused
  - stream_rules -> StreamRule (one-to-many)
  - index_set_id -> IndexSet (many-to-one)
  - output_ids -> StreamOutput (one-to-many)
  - stream_id -> AlertCondition (one-to-many)
  - stream_id -> AlarmCallback (one-to-many)
- **StreamRule**: id, type, field, value, stream_id
  - stream_id -> Stream (many-to-one)
- **IndexSet**: id, title, index_prefix, rotation_strategy, retention_strategy
  - index_set_id -> Index (one-to-many)
  - index_set_id -> Stream (one-to-many)
- **StreamOutput**: id, output_id
- **Input**: id, title, type, name, configuration, node_id, global, extractors, static_fields, desired_state, creator_user_id, created_at, attributes, content_pack
  - extractors -> Extractor (one-to-many)
- **Codec**: name, config
- **Transport**: type, config
- **Extractor**: id, title, type, target_field, source_field, cursor_strategy, condition_type, condition_value, extractor_config, converters, order, creator_user_id
- **Pipeline**: id, title, description, stages, creator_user_id, created_at, content_pack
  - stages -> PipelineRule (one-to-many)
- **PipelineRule**: id, title, description, pipeline_id, source, condition, actions, priority
  - pipeline_id -> Pipeline (many-to-one)
- **Stage**: stage_number
- **Message**: id, timestamp, source, message, level, hostname, stream_ids, fields, index
  - stream_ids -> Stream (many-to-many)
  - index -> Index (many-to-one)
- **Index**: name, index_set_id, state
  - index_set_id -> IndexSet (many-to-one)
- **AlertCondition**: id, type, config, stream_id, creator_user_id, created_at
  - stream_id -> Stream (many-to-one)
  - condition_id -> Alarm (one-to-many)
- **Alarm**: id, condition_id, virtual_status, historical_states
  - condition_id -> AlertCondition (many-to-one)
- **AlarmCallback**: id, title, type, configuration, disabled, stream_id
  - stream_id -> Stream (many-to-one)

## Contracts
- Contract `log_ingestion` [http] inputs -> messages (INP-R01, INP-R03, MSG-R01, EXT-R07)
  - idempotency: codec decoding and static field merge are deterministic per payload; extractor failures increment counters without dropping the message
- Contract `stream_routing` [job] streams -> messages (STR-R02, STR-R05, STR-R06, MSG-R02, MSG-R03, MSG-R11)
  - idempotency: routing re-evaluates every enabled stream rule set; unmatched messages fall back to the default stream deterministically
  - on_failure: messages that fail processing are collected into the failures system stream
- Contract `index_lifecycle` [job] messages -> Elasticsearch/OpenSearch (MSG-R04, MSG-R05, MSG-R06, MSG-R07, MSG-R12)
  - idempotency: index names derive from the index set prefix plus rotation strategy, so reruns target the same indices
  - on_failure: retention deletion failures are retried by the next retention job run
- Contract `pipeline_evaluation` [job] pipelines -> messages (PLN-R01, PLN-R02, PLN-R06, PLN-R07, PLN-R08, PLN-R09)
  - idempotency: stage and rule ordering by stage number and priority makes evaluation deterministic per message
  - on_failure: a failing rule increments its failure metric without dropping the message; dropped messages skip remaining stages
- Contract `alarm_notification` [http] alerts -> email receiver -> HTTP webhook endpoint (ALT-R03, ALT-R06, ALT-R07, ALT-R10)
  - idempotency: callbacks fire only while the alarm is triggered and honor per-receiver stream filters
- Contract `cluster_state_sync` [event] streams -> Graylog cluster nodes (STR-R11, STR-R12, STR-R13, NF02)
  - idempotency: each published event forces nodes to rebuild routers with a new fingerprint, converging on identical state
  - on_failure: a node that misses an event rebuilds on the next fingerprint comparison

---
Gate status: OK
