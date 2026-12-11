# Spec (generated; do not edit)

**Open-source CTI platform to create, share and correlate cyber threat intelligence entities, relationships and observables across organizations, with connectors ingesting external data.**  (size L)

**Users:** analyst: Cybersecurity analyst creating, enriching and correlating CTI entities; workspace_member: User collaborating inside a workspace on draft entity changes; org_admin: Administrator managing users, groups, roles and organization membership; connector_admin: Operator configuring data connectors, streams and playbooks; auditor: Read-oriented user inspecting audit logs, dashboards and public views

**Scope:** STIX entities: domain objects, cyber observables, meta objects and core objects; relationships between entities including inferred and embedded relations; marking definitions restricting entity visibility per group; users, groups, roles, capabilities and per-entity access rights; connectors, streams, ingestion and playbooks for external data; workspaces and draft workspaces for collaborative curation; labels, statuses, retention/decay rules, settings and audit logs; GraphQL API and web UI

**Out of scope:** opencti-front rendering internals and design-system component details; worker-side connector implementations themselves (only the platform contract); enterprise-edition exclusive modules not present in the community codebase; client-python SDK internals

## stix-objects (STX) - Core STIX entity model storing threat intelligence objects (actors, malware, indicators, observables, reports) with validation, labels and platform metadata.
- **StixDomainObject**: id, internal_id, standard_id, entity_type, name, description, created_at, updated_at, revoked, confidence
- **StixCyberObservable**: id, internal_id, standard_id, entity_type, observable_value, first_seen, last_seen
- **StixMetaObject**: id, entity_type, name, definition
- **Indicator**: id, pattern, valid_from, x_opencti_score, kill_chain_phases
- `STX-R01` Every entity has internal_id, uuid, standard_id, entity_type, created_at and updated_at.
- `STX-R02` entity_type must be a registered STIX type; payloads are validated against the schema before persistence.
- `STX-R03` standard_id must match the STIX identifier format for the entity type.
- `STX-R04` Indicator entities require a valid STIX pattern and a valid_from timestamp.
- `STX-R05` StixCyberObservable entities hold typed observable values such as file hashes, IPs, domains and URLs.
- `STX-R06` Labels can be attached to any entity and grouped by color for filtering.
- `STX-R07` x_opencti_* extension fields carry platform metadata without breaking STIX compatibility.
- `STX-R08` Revoking an object marks it revoked instead of physically removing it immediately.
- `STX-R09` Duplicate entities can be merged into a canonical entity preserving relationships.
- `STX-R10` Entity creation and update emit stream events so workers and connectors react asynchronously.
- `STX-R11` Entities support filtered, sorted, full-text-searched and paginated list queries.
- `STX-R12` Confidence values on entities are bounded and displayed as numeric scores.

**Stories:**
- `STX-UC01` [P1] Analyst creates a malware entity describing a new family (STX-R01, STX-R02, STX-R03, STX-R07)
  - Given the analyst, when creating a Malware with name and description, then the entity is stored with uuid, standard_id and timestamps
  - Given an invalid attribute, when saving, then schema validation rejects it
- `STX-UC02` [P1] Analyst creates an indicator with a STIX pattern (STX-R04, STX-R12)
  - Given a pattern '[ipv4-addr:value = ''203.0.113.10'']', when created, then the indicator is stored with valid_from
  - Given an empty pattern, when saving, then validation fails
- `STX-UC03` [P2] Analyst merges two duplicate threat actor entities (STX-R09)
  - Given two entities of the same type, when merged, then one canonical entity keeps the relationships of both

## relationships (REL) - Typed relationships linking STIX entities, including embedded, reference and sighting relations, with inferred relation support.
- **StixCoreRelationship**: id, relationship_type, source_id, target_id, description, confidence, first_seen, last_seen
- **StixEmbeddedRelationship**: id, relationship_type, source_id, target_id, embedded_data
- **StixRefRelationship**: id, relationship_type, source_id, target_id
- **StixSightingRelationship**: id, relationship_type, source_id, target_id, sighting_data
- `REL-R01` A relationship connects a source entity to a target entity with a defined direction.
- `REL-R02` relationship_type must come from the STIX relationship vocabulary or a registered custom vocabulary.
- `REL-R03` Each relationship type constrains which entity types may act as source and target.
- `REL-R04` Embedded relationships carry inline entity data instead of references.
- `REL-R05` Reference relationships link entities by identifier without duplicating payloads.
- `REL-R06` Sighting relationships record observations of an entity tied to a sighting payload.
- `REL-R07` Relationships can carry attributes such as description, confidence, first_seen and last_seen.
- `REL-R08` Inferred relationships are computed automatically from relationship rules and rules engine.
- `REL-R09` Deleting an entity removes all relationships where it is source or target.
- `REL-R10` Relationships contribute to the entity graph used for visualization and pivoting.
- `REL-R11` Relationship creation and deletion emit stream events for downstream consumers.

**Stories:**
- `REL-UC01` [P1] Analyst links a threat actor to a malware it uses (REL-R01, REL-R02, REL-R03, REL-R07)
  - Given a ThreatActor and a Malware, when creating 'uses' relationship, then the edge is stored with timestamps
  - Given an invalid source/target pair, when saving, then schema validation rejects it
- `REL-UC02` [P2] Analyst records a sighting of an indicator (REL-R06)
  - Given an indicator, when a sighting is reported, then a sighting relationship stores the observation data
- `REL-UC03` [P3] System derives inferred relationships automatically (REL-R08)
  - Given configured inference rules, when related entities exist, then inferred edges appear in the graph

## markings (MRK) - Marking definitions (e.g. TLP) that restrict entity visibility; groups declare which markings members may access and the maximum shareable marking.
- **MarkingDefinition**: id, entity_type, definition_type, definition, x_opencti_order, statement
- **GroupMarkingAccess**: group_id, marking_id
- **GroupMaxShareableMarking**: group_id, marking_id, order
- `MRK-R01` Marking definitions are instance-wide meta objects with a definition_type such as TLP variants.
- `MRK-R02` Each marking carries an order value used to compare restriction levels.
- `MRK-R03` Entities are only visible to users whose groups grant access to all markings on the entity.
- `MRK-R04` A relationship inherits the most restrictive markings of its endpoints.
- `MRK-R05` Groups declare allowed markings via access relations and a maximum shareable marking.
- `MRK-R06` Groups flagged auto_new_marking automatically receive newly created markings of the same type.
- `MRK-R07` Users lacking a required marking cannot see the entity even if they have list permission.
- `MRK-R08` The max shareable marking caps which markings group members may share externally.
- `MRK-R09` Internal redacted and restricted system users bypass normal marking evaluation.
- `MRK-R10` Marking changes propagate to dependent entities through relationship marking propagation.

**Stories:**
- `MRK-UC01` [P1] Org admin defines TLP marking access for an analyst group (MRK-R01, MRK-R05, MRK-R07)
  - Given a group, when granted TLP:CLEAR access, then members see clear entities but not TLP:AMBER ones
- `MRK-UC02` [P1] Analyst creates a restricted entity visible only to cleared groups (MRK-R03, MRK-R07)
  - Given an entity marked TLP:RED, when a user without that marking lists entities, then it does not appear
- `MRK-UC03` [P2] Org admin caps shareable markings for a partner group (MRK-R05, MRK-R08)
  - Given a group with max shareable TLP:GREEN, when a member tries to share a TLP:AMBER entity externally, then it is blocked

## access-control (ACC) - Identity and authorization model: users, groups, roles with granular capabilities, organization membership and per-entity member access rights.
- **User**: id, email, name, is_instance_admin, default_language, settings
- **Group**: id, name, max_shareable_marking, auto_new_marking
- **Role**: id, name, capabilities
- **IdentityOrganization**: id, name, sectors, roles
- **EntityAccess**: entity_id, member_id, member_type, access_right
- `ACC-R01` Every mutation requires the caller to hold the matching capability string for that operation.
- `ACC-R02` Roles bundle capability strings; the built-in roles are Default and Administrator.
- `ACC-R03` Entity access rights are scoped per member as view, use, edit or admin and can target all or creator entities.
- `ACC-R04` The entity creator receives implicit rights over the entity they created.
- `ACC-R05` Users belong to groups; groups grant markings access and shareable marking ceilings.
- `ACC-R06` Organization restriction capability limits a user to entities of their organization.
- `ACC-R07` API tokens authenticate as a user with that user's capabilities and markings scope.
- `ACC-R08` User merge consolidates duplicate accounts preserving ownership of created entities.
- `ACC-R09` Platform settings mutations require dedicated SET* capabilities checked server-side.
- `ACC-R10` The administrator role bypasses member-level access checks.
- `ACC-R11` Authentication supports local accounts plus external providers such as OIDC and SAML.
- `ACC-R12` Repeated failed local logins trigger a temporary lockout with notification.

**Stories:**
- `ACC-UC01` [P1] Org admin grants an analyst edit rights on a workspace (ACC-R03, ACC-R05)
  - Given a workspace, when the admin grants edit access to the analyst group, then members can modify workspace entities
- `ACC-UC02` [P1] Analyst without delete capability attempts removal (ACC-R01, ACC-R02)
  - Given a user lacking KNOWLEDGE_KNDELETE, when deleting an entity, then the operation is rejected
- `ACC-UC03` [P2] Admin merges two user accounts (ACC-R08)
  - Given two users, when merged, then entities owned by the merged account transfer to the canonical user

## ingestion (ING) - Data ingestion pipeline: connectors running as streams, playbooks processing events, ingestion health tracking and CSV import.
- **Connector**: id, name, connector_type, config, validation_schema
- **Stream**: id, connector_id, stream_type, state, last_run, last_error
- **Playbook**: id, name, definition, status
- **Ingestion**: id, stream_id, entities_pushed, state
- States Stream: initialized -> running -> paused | stopped | error
- States Ingestion: running -> completed | failed
- `ING-R01` Connectors are external workers registered through a stream contract; the platform never embeds connector logic.
- `ING-R02` A stream tracks its connector instance lifecycle and last execution status.
- `ING-R03` Each connector declares supported entity types and a configuration schema validated before start.
- `ING-R04` Ingested entities are validated against schemas and deduplicated by standard identifiers.
- `ING-R05` Playbooks execute workflow definitions triggered by platform events.
- `ING-R06` Ingestion health exposes per-stream status and last run for monitoring.
- `ING-R07` CSV import maps columns through configurable mappers before creating entities.
- `ING-R08` Data sharing supports push and pull connectors plus hub registration for federation.
- `ING-R09` Entity mutations are published on a message bus consumed by workers and subscribers.
- `ING-R10` Stream failures are logged with retry/backoff semantics handled by the connector runtime.

**Stories:**
- `ING-UC01` [P1] Connector admin registers a threat feed connector (ING-R01, ING-R02, ING-R03)
  - Given a connector definition, when the admin starts its stream, then the stream enters running state and begins pushing entities
- `ING-UC02` [P1] Ingested duplicate entities are deduplicated (ING-R04)
  - Given an entity already present by standard_id, when the connector pushes it again, then it is updated not duplicated
- `ING-UC03` [P2] Analyst imports a CSV of indicators (ING-R07)
  - Given a CSV file and a mapper, when imported, then rows become validated indicator entities

## workspaces (WRK) - Workspaces group related entities for collaboration; draft workspaces hold proposed create/update/delete operations until validated.
- **Workspace**: id, name, description, template_id
- **WorkspaceMember**: workspace_id, member_id, member_type, access_right
- **DraftWorkspace**: id, workspace_id, name, status, created_by
- **DraftOperation**: id, draft_id, operation_type, entity_type, data, status
- States DraftWorkspace: open -> validated
- States DraftOperation: pending -> applied | discarded
- `WRK-R01` A workspace groups entities and defines member access rights of view, use, edit or admin.
- `WRK-R02` Workspace templates seed new workspaces with predefined entities and labels.
- `WRK-R03` A draft workspace accumulates draft operations proposing entity changes.
- `WRK-R04` Draft statuses move from open to validated; validated drafts apply their operations.
- `WRK-R05` Only members with edit rights can add or modify draft operations.
- `WRK-R06` Applying a draft creates or updates real entities attributed to the submitting user.
- `WRK-R07` Individual draft operations can be discarded before validation.
- `WRK-R08` Draft entities are not visible outside the workspace until applied.
- `WRK-R09` Deleting a workspace removes its member grants and contained draft workspaces.

**Stories:**
- `WRK-UC01` [P1] Analyst drafts new entities inside a workspace before publishing (WRK-R03, WRK-R04, WRK-R06)
  - Given a workspace, when the analyst adds draft operations and validates the draft, then real entities are created attributed to them
- `WRK-UC02` [P2] Team collaborates on a threat investigation workspace (WRK-R01, WRK-R05, WRK-R08)
  - Given a workspace with members, when a member edits entities, then changes are scoped to workspace members
- `WRK-UC03` [P3] Analyst discards a bad draft operation (WRK-R07)
  - Given an open draft, when an operation is discarded, then it is removed without affecting entities

## governance (GOV) - Platform governance: labels and statuses on entities, custom fields, retention and decay rules, settings, public dashboards and audit logging.
- **Label**: id, value, color
- **StatusTemplate**: id, entity_type, statuses
- **CustomField**: id, name, type, entity_types
- **RetentionRule**: id, entity_type, criteria, delay
- **DecayRule**: id, entity_type, criteria, delay, multi
- **Log**: id, user_id, action, entity_type, entity_id, timestamp
- `GOV-R01` Labels categorize entities with a value and color and can be filtered in lists.
- `GOV-R02` Status templates define the allowed statuses per entity type; entities carry a status field.
- `GOV-R03` Custom fields extend entities with typed attributes scoped to entity types.
- `GOV-R04` Retention rules automatically delete entities matching criteria older than a delay.
- `GOV-R05` Decay rules progressively reduce indicator scores based on age and criteria.
- `GOV-R06` Platform settings require dedicated capabilities and changes are recorded.
- `GOV-R07` Audit logs record who did what on which entity and when.
- `GOV-R08` Public dashboards expose read-only filtered views without authentication.
- `GOV-R09` Data sanity checks detect inconsistencies such as orphaned relationships.
- `GOV-R10` Entity settings control per-type behavior such as enrichment and marking propagation.
- `GOV-R11` Users receive in-app notifications for relevant platform events such as entity updates and mentions.

**Stories:**
- `GOV-UC01` [P1] Analyst labels entities for a campaign (GOV-R01)
  - Given entities, when a label is applied, then filtering by the label returns exactly those entities
- `GOV-UC02` [P2] Admin schedules retention cleanup of old reports (GOV-R04)
  - Given a retention rule for reports older than 365 days, when it runs, then matching entities are deleted
- `GOV-UC03` [P3] Auditor reviews the activity log (GOV-R07)
  - Given log entries, when filtered by user and action, then matching audit records are returned

## Non-functional
- `NF01` Every entity query and mutation is filtered by the caller's markings access and member access rights; no read may leak restricted entities.
- `NF02` Entity lists paginate and filter server-side over indexed fields; deep pagination must not degrade on large graphs.
- `NF03` Secrets (tokens, connector credentials, SMTP passwords) live in encrypted settings or environment config, never in entity payloads.
- `NF04` Mutations on security-relevant entities emit stream events consumed by workers and audit subscribers.
- `NF05` Deletion of an entity cascades through its relationships and drafts via explicit delete operations.
- `NF06` Runtime dependencies are pinned via the yarn lockfile.

## Assumptions (assumed, not confirmed)
- `A01` Coverage is partial; only core STIX, access, ingestion, workspace and governance domains are specified.
- `A02` The platform is multi-tenant by organization membership plus markings, not by separate databases.
- `A03` Some modules are feature-flagged; rules describe the community edition defaults.

## Constraints
- **team**: OpenCTI community (Apache-2.0, Filigran)
- **deadline**: na: ongoing threat intelligence platform
- **budget_monthly**: na: self-hosted platform built on open-source components
- **infra_allowed**: ['Elasticsearch for entity and relationship indexing', 'Redis for caching and queues', 'RabbitMQ message broker for workers and connectors', 'MinIO or S3-compatible object storage for files', 'SMTP server for notifications']
- **infra_forbidden**: ['mandatory container orchestration (docker-compose and helm both supported)']

## Technical plan
- **language**: TypeScript (Node.js backend) + React frontend
- **framework**: Express + GraphQL (graphql-js) API server; React SPA frontend
- **backend**: opencti-graphql platform exposing schema-first GraphQL mutations/queries
- **database**: Elasticsearch for entity and relationship indexing and full-text search
- **cache_queue**: Redis for cache and queues; RabbitMQ message bus for workers and connectors
- **storage**: MinIO/S3-compatible object storage for files and attachments
- **workers**: connector and worker processes consuming stream events (ING-R01/R09)
- **auth**: local accounts plus OIDC/SAML providers; API tokens and capability-based RBAC
- `D01` All entity queries and mutations are filtered by markings access and per-entity access rights
  - because: NF01 forbids leaking restricted entities; MRK-R03/R07 and ACC-R03 define the checks
  - rejected: filtering only at the UI layer
  - accepted_loss: every query carries member+marking evaluation
  - revisit_when: marking checks become the dominant query cost
- `D02` Entities and relationships live in Elasticsearch with STIX payload validation before persistence
  - because: NF02 requires server-side filtered, sorted and paginated lists over large graphs; STX-R02 validates types
  - rejected: relational-only storage for the entity graph
  - accepted_loss: dual-write consistency between index and source of truth
  - revisit_when: index corruption risk outweighs query flexibility
- `D03` Connectors are external worker processes registered through a stream contract; the platform never embeds connector logic
  - because: ING-R01/R02 isolate third-party ingestion; constraints allow separate worker processes without a mandated broker vendor
  - rejected: in-process connector plugins
  - accepted_loss: connector lifecycle and retries are the worker's responsibility
  - revisit_when: stream contract overhead blocks simple one-off imports
- `D04` Entity mutations publish stream events consumed by workers, audit and playbooks
  - because: NF04 requires async reactions; STX-R10/REL-R11/ING-R09 define the event flow over RabbitMQ
  - rejected: synchronous post-write hooks
  - accepted_loss: consumers must be idempotent and tolerate replays
  - revisit_when: event volume makes RabbitMQ a bottleneck
- `D05` Collaborative curation uses draft workspaces buffering proposed operations until validated
  - because: WRK-R03/R04 let members propose changes without touching live entities
  - rejected: direct edits with per-field locking
  - accepted_loss: draft apply can conflict with concurrent live edits
  - revisit_when: draft conflict rate makes review workflow unusable

## Data model
- **StixDomainObject**: id, internal_id, standard_id, entity_type, name, description, created_at, updated_at, revoked, confidence
- **StixCyberObservable**: id, internal_id, standard_id, entity_type, observable_value, first_seen, last_seen
- **StixMetaObject**: id, entity_type, name, definition
- **Indicator**: id, pattern, valid_from, x_opencti_score, kill_chain_phases
- **StixCoreRelationship**: id, relationship_type, source_id, target_id, description, confidence, first_seen, last_seen
- **StixEmbeddedRelationship**: id, relationship_type, source_id, target_id, embedded_data
- **StixRefRelationship**: id, relationship_type, source_id, target_id
- **StixSightingRelationship**: id, relationship_type, source_id, target_id, sighting_data
- **MarkingDefinition**: id, entity_type, definition_type, definition, x_opencti_order, statement
  - marking_id -> GroupMarkingAccess (one-to-many)
  - marking_id -> GroupMaxShareableMarking (one-to-many)
- **GroupMarkingAccess**: group_id, marking_id
  - group_id -> Group (many-to-one)
  - marking_id -> MarkingDefinition (many-to-one)
- **GroupMaxShareableMarking**: group_id, marking_id, order
  - group_id -> Group (many-to-one)
  - marking_id -> MarkingDefinition (many-to-one)
- **User**: id, email, name, is_instance_admin, default_language, settings
  - created_by -> DraftWorkspace (one-to-many)
  - user_id -> Log (one-to-many)
- **Group**: id, name, max_shareable_marking, auto_new_marking
  - group_id -> GroupMarkingAccess (one-to-many)
  - group_id -> GroupMaxShareableMarking (one-to-many)
- **Role**: id, name, capabilities
- **IdentityOrganization**: id, name, sectors, roles
- **EntityAccess**: entity_id, member_id, member_type, access_right
- **Connector**: id, name, connector_type, config, validation_schema
  - connector_id -> Stream (one-to-many)
- **Stream**: id, connector_id, stream_type, state, last_run, last_error
  - connector_id -> Connector (many-to-one)
  - stream_id -> Ingestion (one-to-many)
- **Playbook**: id, name, definition, status
- **Ingestion**: id, stream_id, entities_pushed, state
  - stream_id -> Stream (many-to-one)
- **Workspace**: id, name, description, template_id
  - workspace_id -> WorkspaceMember (one-to-many)
  - workspace_id -> DraftWorkspace (one-to-many)
- **WorkspaceMember**: workspace_id, member_id, member_type, access_right
  - workspace_id -> Workspace (many-to-one)
- **DraftWorkspace**: id, workspace_id, name, status, created_by
  - workspace_id -> Workspace (many-to-one)
  - created_by -> User (many-to-one)
  - draft_id -> DraftOperation (one-to-many)
- **DraftOperation**: id, draft_id, operation_type, entity_type, data, status
  - draft_id -> DraftWorkspace (many-to-one)
- **Label**: id, value, color
- **StatusTemplate**: id, entity_type, statuses
- **CustomField**: id, name, type, entity_types
- **RetentionRule**: id, entity_type, criteria, delay
- **DecayRule**: id, entity_type, criteria, delay, multi
- **Log**: id, user_id, action, entity_type, entity_id, timestamp
  - user_id -> User (many-to-one)

## Contracts
- Contract `graphql-api` [http] Web UI and API clients -> stix-objects -> relationships -> markings -> access-control -> workspaces -> governance (ACC-R01, ACC-R07, STX-R11, REL-R10)
  - idempotency: mutations are capability-checked and entity ids make retries safe
  - on_failure: na: synchronous http
- Contract `connector-ingestion` [queue] Connectors (external workers) -> ingestion (ING-R01, ING-R02, ING-R03, ING-R04, ING-R10)
  - idempotency: entities deduplicated by standard_id; stream state tracks last run
  - on_failure: stream failures logged with retry/backoff handled by the connector runtime
- Contract `entity-stream` [event] stix-objects -> ingestion -> governance (STX-R10, REL-R11, ING-R09, GOV-R07)
  - idempotency: events keyed by entity id; consumers dedupe replays
  - on_failure: workers retry; missed events recoverable via stream replay
- Contract `marking-enforcement` [http] access-control -> markings -> stix-objects (MRK-R03, MRK-R04, MRK-R07, ACC-R03)
  - idempotency: access evaluation is read-only per request
  - on_failure: na: synchronous check
- Contract `draft-apply` [event] workspaces -> stix-objects -> governance (WRK-R04, WRK-R06, WRK-R07)
  - idempotency: validated drafts apply their buffered operations once; applied status prevents replays
  - on_failure: failed applies keep the draft validated for retry

---
Gate status: OK
