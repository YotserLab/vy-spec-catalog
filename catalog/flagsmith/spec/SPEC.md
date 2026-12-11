# Spec (generated; do not edit)

**Feature flag management platform where organisations define projects, environments and segments, then serve flag evaluations to SDKs and edge proxies with identity-level overrides.**  (size L)

**Users:** organisation_admin: Admin role member of an organisation with unrestricted access to its projects, environments and settings; organisation_user: Regular organisation member whose access is governed by RBAC permission groups and direct grants; sdk_client: Client or server SDK authenticating with an environment api_key or server API key to fetch flag documents and identify users; api_consumer: External system calling the REST API with a master API key or user session

**Scope:** feature definitions, environment default states, multivariate options and evaluation priority; identities with traits, segment matching and per-identity flag overrides; segment rules (ALL/ANY/NONE) with typed conditions and deterministic rollout operators; environments with api keys, cloning, SDK environment document and per-environment flags; organisations with ADMIN/USER roles, invitations, plan quotas and org-level webhooks; RBAC permission groups and per-project/environment grants; outbound webhooks and integration providers triggered by flag lifecycle events; change requests with approvals, ignore_conflicts and scheduled live_from activation

**Out of scope:** dashboard authentication flows, SSO configuration and session management; billing internals: Chargebee sync, payment methods and metered overage reporting; edge proxy runtime, DynamoDB migrator internals and local-evaluation engine details; cohorts engine internals (only system-segment ownership is covered); import/export bulk operations, experimentation/A-B test analysis and feature health; React frontend behavior and admin UI

## features (FET) - Feature definitions, environment default states, multivariate options and evaluation priority.
- **Feature**: id, projectId, name, description, defaultEnabled, initialValue, type, isArchived, isServerKeyOnly, owners, groupOwners
- **FeatureState**: id, featureId, environmentId, identityId, featureSegmentId, enabled, liveFrom, version, environmentFeatureVersionId, mvHashingSalt
- **FeatureStateValue**: id, featureStateId, type, booleanValue, integerValue, stringValue
- **MultivariateFeatureOption**: id, featureId, type, stringValue, integerValue, booleanValue
- **MultivariateFeatureStateValue**: id, featureStateId, multivariateFeatureOptionId, percentageAllocation
- States Feature: active -> archived (is_archived); archived features are hidden from flag lists
- States FeatureState: scheduled -> live | superseded by newer live_from
- `FET-R01` A feature belongs to exactly one project; its name is unique per project via a database uniqueness index.
- `FET-R02` A feature has a default_enabled boolean and an initial_value used when no environment state exists.
- `FET-R03` Feature types are release, boolean, integer, string and multivariate; the value is stored typed in FeatureStateValue.
- `FET-R04` Every feature state change produces a FeatureStateValue automatically via a post-create hook.
- `FET-R05` Evaluation priority is identity override first, then feature segment by priority order, then the environment default.
- `FET-R06` Among environment default states for the same feature, the one with the latest live_from wins, with version breaking ties; future live_from states are not yet live.
- `FET-R07` A feature segment association is unique per (feature, environment, segment, environment_feature_version) and ordered by an auto priority.
- `FET-R08` Multivariate options carry typed values and percentage allocations that must sum to 100 for a multivariate feature state.
- `FET-R09` Archiving a feature (is_archived) hides it from flag listings while preserving its states for existing SDKs.
- `FET-R10` is_server_key_only restricts a feature to server-side SDK keys, excluding client-side evaluation.
- `FET-R11` Feature owners and group owners are many-to-many references to users and permission groups used for ownership workflows.
- `FET-R12` Feature and feature state models are soft-deletable and exportable; deletions set deleted_at rather than removing rows.

**Stories:**
- `FET-UC01` [P1] Admin creates a boolean feature and toggles its environment default (FET-R01, FET-R02, FET-R03, FET-R06)
  - Given a project, when an admin creates feature 'new-checkout' disabled, then a disabled environment default state exists
  - Given two default states, when the newer live_from one is enabled, then SDK evaluation returns enabled
- `FET-UC02` [P1] Admin configures a multivariate feature with percentage splits (FET-R03, FET-R08)
  - Given a multivariate feature, when options allocate 50/50, then evaluation deterministically buckets identities into one of the variants
- `FET-UC03` [P2] Admin schedules a flag change for a future time (FET-R06)
  - Given a feature state with live_from tomorrow, when evaluated today, then the current live state is returned; after live_from it becomes the winning state

## identities (IDT) - End-user identities per environment with traits, segment matching and per-identity flag overrides.
- **Identity**: id, environmentId, identifier, createdDate, systemTraits
- **Trait**: id, identityId, traitKey, traitValue, valueType
- **IdentityFeatureState**: id, identityId, featureId, enabled, featureStateValueId
- States Trait: absent -> set -> updated -> deleted
- `IDT-R01` An identity is unique per (environment, identifier); the identifier is capped at 2000 characters.
- `IDT-R02` Identifying an unknown identifier creates the identity on first use; subsequent identifies reuse it.
- `IDT-R03` Traits are typed values — integer, float, string (max 2000 chars) or boolean — keyed by trait_key unique per identity.
- `IDT-R04` An organisation with persist_trait_data disabled rejects trait persistence as a final defense even if earlier layers allowed it.
- `IDT-R05` Traits sent during identify are applied to the identity and may add it to or remove it from segments before flags are evaluated.
- `IDT-R06` The identify response returns the identity's flags, traits and matching segments in one payload.
- `IDT-R07` An identity feature state overrides the environment and segment states for that feature, highest priority in evaluation.
- `IDT-R08` An identity belongs to segments whose rules evaluate true against its traits; system segments are managed by cohorts, not users.
- `IDT-R09` When use_identity_composite_key_for_hashing is enabled, identity hashing uses environment_api_key_identifier instead of the identity id.
- `IDT-R10` Edge/dynamo-backed identities store overrides as IdentityOverrideV2 documents keyed by composite key for low-latency evaluation.
- `IDT-R11` hide_sensitive_data on the environment strips sensitive fields from identity payloads returned to SDK clients.

**Stories:**
- `IDT-UC01` [P1] SDK identifies a user with traits and receives their flag states (IDT-R02, IDT-R05, IDT-R06, IDT-R07)
  - Given identifier 'user-42' with trait plan=premium, when identify is called, then the identity is created, traits stored, segments re-evaluated and flags returned
  - Given an identity override enabling a flag, when evaluated, then the override wins over segment and environment states
- `IDT-UC02` [P2] Admin inspects an identity's traits and segment membership in the dashboard (IDT-R08, IDT-R03)
  - Given an identity matching a segment rule, when viewed, then its traits and the segments it belongs to are listed

## segments (SEG) - Project segments defined by rules of typed conditions that decide which identities or environments match.
- **Segment**: id, projectId, name, description, version, versionOf, changeRequestId, isSystemSegment, managedBy
- **SegmentRule**: id, segmentId, ruleId, type, priority
- **Condition**: id, ruleId, property, operator, value
- States Segment: draft -> versioned (via change request); edits create a new version linked by version_of
- `SEG-R01` A segment belongs to a project and is evaluated against identity traits or environment context.
- `SEG-R02` Rules group conditions with a type of ALL (every condition true), ANY (at least one) or NONE (none true).
- `SEG-R03` Conditions compare a property to a value using operators including equal, not equal, greater/less than (with inclusive variants), contains, not contains, regex, in, is set and is not set.
- `SEG-R04` Percentage split and modulo operators enable deterministic partial rollouts within a segment rule.
- `SEG-R05` A feature can target a segment in an environment via FeatureSegment, which carries its own enabled state and value.
- `SEG-R06` Segment changes made through a change request produce a new segment version; version_of links the versions.
- `SEG-R07` is_system_segment marks segments owned by cohorts or integrations that users cannot edit through normal APIs.
- `SEG-R08` Condition values are capped by SEGMENT_CONDITION_VALUE_LIMIT and property names by 1000 characters.
- `SEG-R09` Deleting a segment enqueues cleanup tasks and writes an audit log entry.
- `SEG-R10` Environment-level segment evaluation can restrict to segments that have overrides in that environment (overrides_only mode).

**Stories:**
- `SEG-UC01` [P1] Admin builds a segment matching premium users and targets a flag at it (SEG-R02, SEG-R03, SEG-R05)
  - Given a rule ALL with condition trait plan equals premium, when an identity with plan=premium is evaluated, then it matches the segment and receives the segment flag state
  - Given an identity with plan=free, when evaluated, then it does not match and falls back to the environment default
- `SEG-UC02` [P2] Admin rolls out a feature to 25% of a segment via percentage split (SEG-R04)
  - Given a percentage split condition at 25, when identities are evaluated, then a deterministic quarter match the segment

## environments (ENV) - Environments within a project holding flag states, API keys, SDK document endpoint and cloning.
- **Environment**: id, projectId, name, apiKey, uuid, minimumChangeRequestApprovals, allowClientTraits, hideDisabledFlags, hideSensitiveData, useV2FeatureVersioning, useIdentityCompositeKeyForHashing, isCreating, firstEvaluatedAt, updatedAt
- **EnvironmentAPIKey**: id, environmentId, key, name, expiresAt, active, createdAt
- **Webhook**: id, environmentId, url, secret, enabled, triggers
- States EnvironmentAPIKey: active -> expired (expires_at) | deactivated
- States Environment: created -> evaluated (first_evaluated_at set on first SDK call)
- `ENV-R01` An environment belongs to a project and has a unique api_key used by SDKs and the X-Environment-Key header.
- `ENV-R02` Server-side API keys (EnvironmentAPIKey, prefix ser.) can be created per environment with optional expiry and an active flag.
- `ENV-R03` Cloning an environment copies its configuration and feature states under a new name and new api_key, optionally asynchronously.
- `ENV-R04` The SDK environment document endpoint requires a valid environment key and returns flags plus metadata with a Last-Modified style updated-at header.
- `ENV-R05` allow_client_traits=false prevents client-side SDKs from writing traits for that environment.
- `ENV-R06` hide_disabled_flags removes disabled flags from SDK responses to reduce payload size.
- `ENV-R07` hide_sensitive_data strips sensitive fields from documents served to clients.
- `ENV-R08` minimum_change_request_approvals on the environment overrides the project default for change request approval counts; null means no requirement.
- `ENV-R09` use_v2_feature_versioning switches state comparison from live_from/version to published EnvironmentFeatureVersion ordering.
- `ENV-R10` use_identity_composite_key_for_hashing changes identity bucketing keys for multivariate hashing consistency.
- `ENV-R11` Webhooks attach to an environment with a URL, optional HMAC secret and enabled flag, triggered by flag lifecycle events.
- `ENV-R12` An environment records first_evaluated_at and first_evaluated_sdk_label on first SDK evaluation for adoption analytics.
- `ENV-R13` Environment names are not required unique per project; the api_key is the unique identifier.

**Stories:**
- `ENV-UC01` [P1] Admin clones production environment to staging with all flag states (ENV-R03, ENV-R01)
  - Given a production environment, when cloned as 'staging', then a new environment exists with copied feature states and a distinct api_key
- `ENV-UC02` [P1] SDK fetches the environment document for local evaluation (ENV-R04, ENV-R06, ENV-R07)
  - Given a valid server key, when GET /environment-document is called, then the full flag document is returned with an updated-at header
  - Given hide_disabled_flags enabled, when the document is served, then disabled flags are omitted
- `ENV-UC03` [P2] Admin issues a read-only server key for a backend service (ENV-R02)
  - Given an environment, when a ser. key is created with expires_at, then it authenticates until expiry or deactivation

## organisations (ORG) - Organisations, membership roles, invitations, subscription plan limits and org-level settings.
- **Organisation**: id, name, webhookNotificationEmail, hasRequestedFeatures, stopServingFlags, restrictProjectCreateToAdmin, persistTraitData, blockAccessToAdmin, featureAnalytics, force2fa, targetingKey, isDeleted
- **UserOrganisation**: id, userId, organisationId, role, isActive, dateJoined
- **Subscription**: id, organisationId, plan, maxSeats, maxApiCalls, billingStatus, paymentMethod, subscriptionId
- **OrganisationWebhook**: id, organisationId, name, url, secret, enabled
- States UserOrganisation: active -> inactive (is_active false); inactive members can log in but cannot access the organisation and do not count toward seats
- States Subscription: free -> paid plan; cancellation_date records end of paid period
- `ORG-R01` An organisation has members via UserOrganisation with role ADMIN or USER; (user, organisation) is unique.
- `ORG-R02` Organisation admins bypass RBAC checks for resources inside their organisation.
- `ORG-R03` restrict_project_create_to_admin limits project creation to admins unless the user holds the CREATE_PROJECT organisation permission.
- `ORG-R04` persist_trait_data=false blocks trait persistence organisation-wide as a privacy control.
- `ORG-R05` block_access_to_admin hides the admin/dashboard from non-admin members of the organisation.
- `ORG-R06` force_2fa requires two-factor authentication for all organisation members.
- `ORG-R07` Subscription plans carry max_seats and max_api_calls limits; the free plan defaults to a small seat count and API call quota.
- `ORG-R08` Inactive memberships do not count toward the seat limit but the user can still authenticate.
- `ORG-R09` stop_serving_flags halts flag evaluation responses for the organisation when set.
- `ORG-R10` Organisation webhooks notify on organisation-level events and are separate from per-environment webhooks.
- `ORG-R11` OrganisationWebhook has a name, URL, optional secret for HMAC signing and an enabled toggle.
- `ORG-R12` OrganisationSubscriptionInformationCache tracks rolling api_calls_24h/7d/30d and allowed quotas for enforcement and billing sync.
- `ORG-R13` An organisation invite creates a pending membership that activates when the invited user registers or accepts.
- `ORG-R14` Organisations and related models are soft-deletable and exportable for data portability.

**Stories:**
- `ORG-UC01` [P1] Admin invites a teammate and assigns the USER role (ORG-R01, ORG-R13, ORG-R08)
  - Given an admin, when they invite user@x.com, then a pending membership is created that activates on acceptance
  - Given an inactive member, when they log in, then they authenticate but cannot access organisation resources
- `ORG-UC02` [P2] Admin locks down an organisation to admins only (ORG-R05, ORG-R06, ORG-R03)
  - Given block_access_to_admin and force_2fa enabled, when a non-admin member logs in, then dashboard access is denied and 2FA is enforced

## access (ACC) - Role-based access control via permission groups, per-project/environment permissions and organisation roles.
- **PermissionModel**: key, description, type
- **UserPermissionGroup**: id, organisationId, name
- **UserPermissionGroupProjectPermission**: id, groupId, projectId, permissions, admin
- **UserPermissionGroupEnvironmentPermission**: id, groupId, environmentId, permissions, admin
- **UserProjectPermission**: id, userId, projectId, permissions, admin
- **UserEnvironmentPermission**: id, userId, environmentId, permissions, admin
- States UserPermissionGroup: active -> deleted (soft)
- `ACC-R01` Permissions are typed PROJECT, ENVIRONMENT or ORGANISATION and referenced by string keys such as CREATE_PROJECT, MANAGE_USER_GROUPS, VIEW_PROJECT, CREATE_ENVIRONMENT, VIEW_ENVIRONMENT, CREATE_FEATURE, UPDATE_FEATURE_STATE.
- `ACC-R02` Access is granted either directly to a user (UserProjectPermission/UserEnvironmentPermission) or via a permission group (UserPermissionGroup) the user belongs to.
- `ACC-R03` A group-project permission row is unique per (group, project) and a user-project row per (user, project); the admin flag grants full admin on that resource.
- `ACC-R04` Organisation role ADMIN bypasses all RBAC checks inside the organisation; USER role relies on explicit grants.
- `ACC-R05` MANAGE_USER_GROUPS organisation permission is required to create or modify permission groups and their memberships.
- `ACC-R06` CREATE_PROJECT organisation permission is required to create projects unless restricted to admins.
- `ACC-R07` Feature state updates require UPDATE_FEATURE_STATE on the project, or MANAGE_SEGMENT_OVERRIDES when the state belongs to a feature segment.
- `ACC-R08` Environment-scoped permissions (VIEW_ENVIRONMENT etc.) gate access to a single environment within a project the user can otherwise see.
- `ACC-R09` SDK requests authenticate with environment keys or server API keys instead of user sessions and are not subject to RBAC.
- `ACC-R10` Permission checks are enforced server-side per endpoint action via action_permission_map, not only hidden in the UI.
- `ACC-R11` Users can hold both direct and group-derived permissions; effective access is the union of all grants.

**Stories:**
- `ACC-UC01` [P1] Admin creates a permission group with update-only access to a project (ACC-R02, ACC-R03, ACC-R07)
  - Given a group granted UPDATE_FEATURE_STATE on project P, when a member updates a flag state in P, then it succeeds; creating a feature fails without CREATE_FEATURE
- `ACC-UC02` [P1] Non-admin user is denied admin-only endpoints (ACC-R04, ACC-R10)
  - Given a USER-role member without grants, when they call an admin endpoint, then the server returns 403

## integrations (INT) - Outbound webhooks and third-party integration providers triggered by flag and audit events.
- **Webhook**: id, environmentId, url, secret, enabled, triggers
- **OrganisationWebhook**: id, organisationId, name, url, secret, enabled
- **Integration**: id, organisationId, provider, config, enabled
- States Webhook: enabled -> disabled
- `INT-R01` Webhook event types are FLAG_UPDATED, FLAG_DELETED, AUDIT_LOG_CREATED and NEW_VERSION_PUBLISHED.
- `INT-R02` Webhooks exist at environment level and organisation level; each has a URL, optional secret and enabled flag.
- `INT-R03` When a webhook has a secret, the payload is HMAC-signed so receivers can verify authenticity.
- `INT-R04` Webhook delivery retries up to 3 times by default and failures are logged; a failure email can be sent after retries are exhausted.
- `INT-R05` Only enabled webhooks receive events; disabled webhooks are skipped at trigger time.
- `INT-R06` Integration providers (e.g. segment/analytics destinations, GitHub/GitLab comments) are configured per organisation and react to feature lifecycle hooks.
- `INT-R07` Deleting or archiving a feature triggers provider callbacks such as GitHub/GitLab comments when the project is linked.
- `INT-R08` Webhook payloads carry the event data mapping for the triggering change; organisation webhooks receive org-scoped events.
- `INT-R09` Webhook calls are dispatched asynchronously through registered task handlers so API responses are not blocked.

**Stories:**
- `INT-UC01` [P1] Admin configures an environment webhook for flag updates (INT-R01, INT-R02, INT-R03, INT-R05)
  - Given an enabled webhook subscribed to FLAG_UPDATED, when a flag state changes, then the endpoint receives a signed POST
  - Given the webhook disabled, when a flag changes, then no call is made
- `INT-UC02` [P2] Receiver endpoint is down and retries exhaust (INT-R04)
  - Given a failing webhook endpoint, when delivery is attempted, then it retries up to 3 times and a failure notification path exists

## change-requests (CRQ) - Change requests that stage flag, segment and identity changes pending approval and scheduled go-live.
- **ChangeRequest**: id, title, description, userId, projectId, environmentId, committedAt, committedById, ignoreConflicts, liveFrom
- **ChangeRequestApproval**: id, changeRequestId, userId, approvedAt
- **ChangeRequestGroupAssignment**: id, changeRequestId, groupId
- **ChangeSet**: id, changeRequestId, liveFrom
- States ChangeRequest: open (uncommitted) -> committed (committed_at set); committed changes with future live_from activate when live_from passes
- `CRQ-R01` A change request belongs to a project or a specific environment and groups staged feature, segment or identity changes.
- `CRQ-R02` A change request is committed by setting committed_at and committed_by; before commit its changes do not affect evaluation.
- `CRQ-R03` Users cannot approve their own change request.
- `CRQ-R04` Approvals are recorded per user with approved_at; is_approved requires the count of approvals to meet minimum_change_request_approvals of the environment (or project when no environment is set).
- `CRQ-R05` When minimum_change_request_approvals is null or unset, no approval is required and the change request can be committed directly.
- `CRQ-R06` A committed change request whose feature states have a future live_from schedules activation at that time instead of applying immediately.
- `CRQ-R07` The change request's live_from is derived from the earliest live_from among its feature states or change sets.
- `CRQ-R08` Change request groups can be assigned to permission groups so only members can view or act on them.
- `CRQ-R09` ignore_conflicts controls whether committing overwrites conflicting concurrent changes.
- `CRQ-R10` With use_v2_feature_versioning, committed changes publish an EnvironmentFeatureVersion recording published_at and published_by.
- `CRQ-R11` Committing a change request triggers webhook events of type NEW_VERSION_PUBLISHED where applicable.

**Stories:**
- `CRQ-UC01` [P1] Admin proposes a flag change requiring one approval before commit (CRQ-R02, CRQ-R03, CRQ-R04, CRQ-R05)
  - Given minimum_change_request_approvals=1, when the author commits without approvals, then it is rejected; after another user approves, commit succeeds
  - Given the author tries to approve their own request, when the approval is submitted, then it is rejected
- `CRQ-UC02` [P1] Admin schedules a flag flip for next Monday via change request (CRQ-R06, CRQ-R07)
  - Given a committed change request with live_from next Monday, when evaluated before then, then current states apply; at live_from the new states become live

## Non-functional
- `NF01` Flag evaluation must be fast and cacheable; environment documents are served with an updated-at header and cached per api_key.
- `NF02` Edge/dynamo storage supports identity overrides as documents keyed by composite key for low-latency evaluation at the edge.
- `NF03` Models use soft-delete plus audit history so changes are traceable and exportable.
- `NF04` Evaluation determinism requires stable bucketing (multivariate hashing salt, identity composite key option) so the same identity always lands in the same variant.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 2f95905 on main of Flagsmith/flagsmith; coverage focuses on the core flag evaluation domains.
- `A02` Billing internals (Chargebee sync, metered API usage) are represented only through plan limit fields; payment flows are out of scope.
- `A03` Edge API (edge_api) is summarized via identity override documents; the full edge proxy implementation is out of scope.

## Constraints
- **team**: Flagsmith core engineering team (open-source project)
- **deadline**: na: continuous open-source development, no fixed deadline
- **budget_monthly**: na: open-source project funded by company sponsorship, no project budget
- **infra_allowed**: ['PostgreSQL', 'Redis', 'Celery workers', 'S3-compatible object storage', 'DynamoDB for edge identity overrides']
- **infra_forbidden**: ['Kafka', 'Elasticsearch', 'Kubernetes-only runtime']

## Technical plan
- **backend**: Django 5 + Django REST Framework API with Celery task queue
- **database**: PostgreSQL via Django ORM; optional DynamoDB edge store for identity overrides
- **edge**: Python edge API serving environment documents and identity overrides
- **storage**: S3-compatible object storage for exports and large payloads
- **frontend**: React SPA admin and dashboard (out of scope)
- `D01` Serve SDK evaluation from a generated environment document cached per api_key instead of per-flag lookups
  - because: NF01 requires fast cacheable flag evaluation; one document fetch per client satisfies it
  - rejected: per-flag REST calls on every evaluation
  - accepted_loss: the document must be rebuilt and re-cached on every flag change
  - revisit_when: evaluation latency or document size becomes a bottleneck
- `D02` Store edge identity overrides as DynamoDB documents keyed by a composite key
  - because: NF02 requires low-latency edge evaluation and constraints.infra_allowed includes DynamoDB
  - rejected: querying PostgreSQL from the edge
  - accepted_loss: a second storage engine that must be kept in sync
  - revisit_when: edge traffic outgrows the DynamoDB cost model
- `D03` Use soft-delete plus django-simple-history audit tables on all models
  - because: NF03 requires traceable and exportable change history
  - rejected: hard deletes with log-only auditing
  - accepted_loss: storage growth and more complex queries
  - revisit_when: retention requirements force physical purges
- `D04` Deterministic bucketing via mvHashingSalt and the identity composite key option
  - because: NF04 requires the same identity to always land in the same multivariate variant
  - rejected: random per-request allocation
  - accepted_loss: rebalancing requires changing salts or keys
  - revisit_when: hash distribution problems appear at scale

## Data model
- **PermissionModel**: key, description, type
- **UserPermissionGroup**: id, organisationId, name
  - organisationId -> Organisation (many-to-one)
- **UserPermissionGroupProjectPermission**: id, groupId, projectId, permissions, admin
  - groupId -> UserPermissionGroup (many-to-one)
- **UserPermissionGroupEnvironmentPermission**: id, groupId, environmentId, permissions, admin
  - groupId -> UserPermissionGroup (many-to-one)
  - environmentId -> Environment (many-to-one)
- **UserProjectPermission**: id, userId, projectId, permissions, admin
- **UserEnvironmentPermission**: id, userId, environmentId, permissions, admin
  - environmentId -> Environment (many-to-one)
- **ChangeRequest**: id, title, description, userId, projectId, environmentId, committedAt, committedById, ignoreConflicts, liveFrom
  - environmentId -> Environment (many-to-one)
- **ChangeRequestApproval**: id, changeRequestId, userId, approvedAt
  - changeRequestId -> ChangeRequest (many-to-one)
- **ChangeRequestGroupAssignment**: id, changeRequestId, groupId
  - changeRequestId -> ChangeRequest (many-to-one)
  - groupId -> UserPermissionGroup (many-to-one)
- **ChangeSet**: id, changeRequestId, liveFrom
  - changeRequestId -> ChangeRequest (many-to-one)
- **Environment**: id, projectId, name, apiKey, uuid, minimumChangeRequestApprovals, allowClientTraits, hideDisabledFlags, hideSensitiveData, useV2FeatureVersioning, useIdentityCompositeKeyForHashing, isCreating, firstEvaluatedAt, updatedAt
- **EnvironmentAPIKey**: id, environmentId, key, name, expiresAt, active, createdAt
  - environmentId -> Environment (many-to-one)
- **Webhook**: id, environmentId, url, secret, enabled, triggers
  - environmentId -> Environment (many-to-one)
- **Feature**: id, projectId, name, description, defaultEnabled, initialValue, type, isArchived, isServerKeyOnly, owners, groupOwners
- **FeatureState**: id, featureId, environmentId, identityId, featureSegmentId, enabled, liveFrom, version, environmentFeatureVersionId, mvHashingSalt
  - featureId -> Feature (many-to-one)
  - environmentId -> Environment (many-to-one)
  - identityId -> Identity (many-to-one)
- **FeatureStateValue**: id, featureStateId, type, booleanValue, integerValue, stringValue
  - featureStateId -> FeatureState (many-to-one)
- **MultivariateFeatureOption**: id, featureId, type, stringValue, integerValue, booleanValue
  - featureId -> Feature (many-to-one)
- **MultivariateFeatureStateValue**: id, featureStateId, multivariateFeatureOptionId, percentageAllocation
  - featureStateId -> FeatureState (many-to-one)
  - multivariateFeatureOptionId -> MultivariateFeatureOption (many-to-one)
- **Identity**: id, environmentId, identifier, createdDate, systemTraits
  - environmentId -> Environment (many-to-one)
- **Trait**: id, identityId, traitKey, traitValue, valueType
  - identityId -> Identity (many-to-one)
- **IdentityFeatureState**: id, identityId, featureId, enabled, featureStateValueId
  - identityId -> Identity (many-to-one)
  - featureId -> Feature (many-to-one)
- **OrganisationWebhook**: id, organisationId, name, url, secret, enabled
  - organisationId -> Organisation (many-to-one)
- **Integration**: id, organisationId, provider, config, enabled
  - organisationId -> Organisation (many-to-one)
- **Organisation**: id, name, webhookNotificationEmail, hasRequestedFeatures, stopServingFlags, restrictProjectCreateToAdmin, persistTraitData, blockAccessToAdmin, featureAnalytics, force2fa, targetingKey, isDeleted
- **UserOrganisation**: id, userId, organisationId, role, isActive, dateJoined
  - organisationId -> Organisation (many-to-one)
- **Subscription**: id, organisationId, plan, maxSeats, maxApiCalls, billingStatus, paymentMethod, subscriptionId
  - organisationId -> Organisation (many-to-one)
- **Segment**: id, projectId, name, description, version, versionOf, changeRequestId, isSystemSegment, managedBy
  - changeRequestId -> ChangeRequest (many-to-one)
- **SegmentRule**: id, segmentId, ruleId, type, priority
  - segmentId -> Segment (many-to-one)
- **Condition**: id, ruleId, property, operator, value
  - ruleId -> SegmentRule (many-to-one)

## Contracts
- Contract `environment_document` [http] environments -> Flagsmith SDK clients (ENV-R04, ENV-R06, FET-R05, ENV-R13)
  - idempotency: read-only GET; Last-Modified style updated-at header enables caching
- Contract `identify_api` [http] identities -> Flagsmith SDK clients (IDT-R01, IDT-R02, IDT-R05, IDT-R06, IDT-R07)
  - idempotency: identify is upsert-like: unknown identifiers are created once then reused
- Contract `webhook_delivery` [event] integrations -> Webhook receivers (INT-R01, INT-R02, INT-R03, INT-R04, INT-R05, INT-R09)
  - idempotency: HMAC-signed payload per event type; receivers dedupe by payload
  - on_failure: INT-R04 retries up to 3 times, then logs and optionally emails
- Contract `provider_callbacks` [event] features -> integrations (INT-R06, INT-R07, FET-R09)
  - idempotency: feature lifecycle hooks fire once per committed change
  - on_failure: provider callback failures are logged and never block the feature lifecycle
- Contract `change_request_commit` [http] change-requests -> features -> segments -> identities (CRQ-R02, CRQ-R03, CRQ-R04, CRQ-R06, CRQ-R10)
  - idempotency: commit sets committed_at/committed_by once; re-commit is rejected

---
Gate status: OK
