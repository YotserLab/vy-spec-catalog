# Spec (generated; do not edit)

**Feature flagging and experimentation platform that ships reviewed flag definitions to SDK payloads and analyzes experiments against a connected warehouse.**  (size M)

**Users:** admin: Organization member with the admin role holding every policy including team, billing and settings management; project_admin: Member holding the reserved projectAdmin role inside specific projects; experimenter: Member who manages features and analyzes experiments (union of engineer and analyst policies); engineer: Member who manages flags, environments, SDK connections, saved groups and targeting attributes; analyst: Member who runs queries and manages metrics, fact tables, dimensions and experiment analysis; collaborator: Member who reads data, comments and contributes ideas and presentations; viewer: Member with the readonly role who views features and experiment results; api_client: External integration authenticated by an organization API key against the public REST API

**Scope:** feature flag value types, targeting rules, prerequisites, schedules, safe rollouts and per-environment settings; flag revision lifecycle with review cycles, publish gates, landing engines and deferred publishing; experiments with phases, variations, linked features, bandits, holdouts and scheduled status updates; fact tables, fact metrics, legacy metrics, data sources, segments and dimensions; organizations, members, three-tier role scoping, invites, teams, projects, environments and API keys; SDK connections, payload options, proxy mode, event webhooks, notifications and the audit log

**Out of scope:** user registration, login, session, SSO and identity provider internals; front-end application screens, visual editor DOM changes and SDK client evaluation internals; the Python stats engine's statistical computations and warehouse query compilation; billing, subscription and license-server internals beyond the licenseKey reference; infrastructure deployment, MongoDB operations and background job plumbing; the public REST API's endpoint-by-endpoint surface beyond rules needed for payload and lifecycle behavior

## features (FLG) - Feature flag definitions, typed targeting rules, environment and project scoping, prerequisites, schedules, saved groups and safe rollouts.
- **Feature**: id, organization, project, targeting_projects, targeting_all_projects, value_type, default_value, base_config, version, environment_settings, rules, prerequisites, holdout, linked_experiments, json_schema, archived, never_stale, next_scheduled_update, tags, owner
- **FeatureRule**: id, type, description, condition, all_environments, environments, all_projects, projects, enabled, schedule_rules, saved_groups, prerequisites, sparse
- **FeatureEnvironment**: enabled, prerequisites
- **SavedGroup**: id, organization, attribute_key, type, values, condition, projects, owner
- **ScheduleRule**: timestamp, enabled
- **SafeRollout**: id, feature_id, environment, status, datasource_id, guardrail_metric_ids, ramp_up_schedule, seed
- States Feature: active -> archived
- States SafeRollout: running -> released | rolled_back | stopped
- `FLG-R01` A feature's value_type is boolean, string, number or json; every value is serialized as a string, and json flags may declare a JSON schema plus cross-field invariants evaluated at the save gate.
- `FLG-R02` A feature has one governance project plus optional targeting_projects or targeting_all_projects that widen read, discovery and SDK payload scoping; approval authority stays with the governance project.
- `FLG-R03` Targeting rules form a single ordered array on the feature; each rule carries a unique id of the form fr_ plus a uniqid, and post-migration rules from a v1 collision carry a __ env suffix that REST emits and SDK consumers strip.
- `FLG-R04` A rule type is force, rollout, experiment, experiment-ref, contextual-bandit-ref or safe-rollout; the inline experiment type is legacy and new experiments attach through experiment-ref rules instead.
- `FLG-R05` A rule with all_environments true must omit its environments list; when false, the rule applies only to the listed environments.
- `FLG-R06` A rule with all_projects false is limited to its projects list, and an empty projects list means the rule applies to NO project rather than every project, so project-deletion cleanup cannot widen a flag.
- `FLG-R07` Rollout rules bucket visitors by hash_attribute with an optional fallback_attribute, a seed and a coverage fraction, using hash_version 1 or 2.
- `FLG-R08` An experiment-ref rule maps the referenced experiment's variation ids to feature values; the experiment owns hashing, coverage and phase state while the flag contributes the served value.
- `FLG-R09` A safe-rollout rule carries a control value, a variation value and a status of running, rolled-back, released or stopped; released serves the variation to everyone and rolled-back serves the control.
- `FLG-R10` Schedule rules are timestamp plus enabled pairs that toggle a rule at absolute instants; the schedule_type hint distinguishes none, a simple start/end schedule and a multi-step ramp.
- `FLG-R11` Prerequisites gate evaluation at two levels; feature-level prerequisites apply everywhere while environment_settings entries carry per-environment prerequisites, and an unmet prerequisite fails closed.
- `FLG-R12` environment_settings holds a per-environment enabled kill switch; a disabled environment serves the default value regardless of matching rules.
- `FLG-R13` JSON features may mark a rule value sparse, in which case the partial object is merged onto the default value at payload compile time instead of replacing it.
- `FLG-R14` A config-backed JSON flag stores a base_config reference; the payload compiler injects the config as the base layer under the default and every rule value, and rule values are stored as pure override patches.
- `FLG-R15` Staleness is computed per environment with reasons such as no-rules, rules-one-sided, abandoned-draft, toggled-off and old-temp-rollout; never_stale disables detection for the whole feature.

**Stories:**
- `FLG-UC01` [P1] Engineer creates a flag and scopes rules to environments and projects (FLG-R01, FLG-R02, FLG-R03, FLG-R05, FLG-R06)
  - Given a boolean flag in project web with a rule scoped to environments production, when the payload for staging compiles, then the rule is absent and the default value is served
  - Given a rule with all_projects false and an empty projects list, when the payload compiles for any project, then the rule never applies
  - Given a rule with all_environments true, when a caller also submits an environments list, then validation rejects the rule
- `FLG-UC02` [P1] Engineer configures a percentage rollout with a fallback attribute (FLG-R07)
  - Given a rollout rule at coverage 0.25 on hash_attribute userId, when two users evaluate, then assignment is deterministic for the same user and seed across evaluations
  - Given a rollout rule with fallback_attribute deviceId, when the primary attribute is missing, then bucketing uses the fallback
- `FLG-UC03` [P2] Experimenter runs a safe rollout with automatic ramp (FLG-R09, FLG-R10)
  - Given a safe-rollout rule in status running, when a guardrail fails, then the status moves to rolled-back and the control value is served
  - Given a ramp schedule with percent steps, when a step's date is reached, then coverage advances and the feature is republished
- `FLG-UC04` [P2] Engineer gates a flag behind another flag (FLG-R11, FLG-R12)
  - Given a feature whose prerequisite flag evaluates to a non-matching value, when the dependent flag evaluates, then it fails closed
  - Given environment_settings with enabled false for dev, when the dev payload compiles, then only the default value is served
- `FLG-UC05` [P3] Engineer ships a config-backed JSON flag with sparse overrides (FLG-R13, FLG-R14)
  - Given a json flag with base_config and a sparse rule value, when the payload compiles, then the rule value merges over the config layer rather than replacing the default object

## revisions (REV) - Flag revision lifecycle with review cycles, publish gates, the two landing engines, deferred publishing, reverts and stranded-merge recovery.
- **FeatureRevision**: organization, feature_id, version, status, base_version, target, comment, published_by, review_cycle, auto_publish_on_approval, scheduled_publish_at, date_created, date_updated
- **GenericRevision**: id, organization, target, status, changes, base_version, review_cycle
- **ReviewVerdict**: reviewer, decision, review_cycle, date_created
- States FeatureRevision: draft -> pending_review -> approved -> merged
- States GenericRevision: draft -> pending_review -> approved -> merged
- `REV-R01` A proposed change to a live flag becomes a feature revision addressed by organization, feature_id and a monotonically increasing version, carrying a full target snapshot of rules, environment settings, prerequisites and base config.
- `REV-R02` Revision status moves draft to pending_review to approved or changes_requested, then to merged on publish or discarded on close; verdicts can flip between approved and changes_requested, and recall returns the revision to draft.
- `REV-R03` Every return into the review group increments review_cycle and verdicts bind to the cycle they were formed in, so a stale approval from a retracted round can never satisfy a resubmitted draft.
- `REV-R04` When the organization requires review, publishing demands an approval verdict on the current review_cycle unless the caller holds the bypass approval policy for that flag family.
- `REV-R05` Authority is judged on two different bases; draft, review, recall and discard actions check the revision's target snapshot while publish, revert, archive and rebase actions check the live entity with an explicit scope.
- `REV-R06` The feature engine lands by writing the guarded feature first, updating satellites, re-fencing on the feature's date_updated and claiming the revision merged last, registering a rewind at each step.
- `REV-R07` The feature writer requires a compare-and-swap on date_updated; a lost CAS or a stale baseline aborts the publish with a conflict, nothing written and the revision reopened.
- `REV-R08` Before writing, landing asserts the live entity is unchanged since the caller read it and that this revision is still the newest merged one; a newer landing invalidates older pending publishes.
- `REV-R09` On mid-landing failure, compensation restores satellites and the entity only if live still holds what this publish wrote, and the revision is reopened last so an open draft never coexists with its already-landed state.
- `REV-R10` The generic engine for configs, constants and saved groups claims merged first then writes the entity; a crash strands a claimed revision with unchanged live state and republish routes through stranded-merge recovery.
- `REV-R11` Stranded-merge recovery re-applies only when live still matches the revision's base; a rival landing in between refuses recovery and requires a manual rebase, and bulk publishing has no automatic recovery at all.
- `REV-R12` A revision can be armed to auto-publish on approval, scheduled for a future date, or both; arming captures acknowledgment fingerprints of the content, so content changed after arming cannot publish under that consent.
- `REV-R13` A changes_requested verdict disarms auto-publish and scrubs the schedule; scheduled publish failures retry with backoff and terminal failure parks the schedule, emits publish_failed and leaves the draft open.
- `REV-R14` Revert builds a revision that restores a previously published state and immediately publishes it, requiring revert authority on every affected environment; restored values that mismatch the value type or JSON schema return warnings that must be acknowledged.
- `REV-R15` A publish that lands dispatches change events and refreshes the SDK payload for the affected environments as the final satellite step.

**Stories:**
- `REV-UC01` [P1] Experimenter edits a flag, gets review and publishes to production (REV-R01, REV-R02, REV-R04, REV-R05)
  - Given an organization requiring review, when a draft is submitted, then it reaches pending_review and cannot merge before an approval on the same review cycle
  - Given an approved revision, when the publisher holds publish authority on the live flag's environments, then the publish lands and the revision becomes merged
- `REV-UC02` [P1] Two publishers race to land conflicting revisions (REV-R07, REV-R08)
  - Given two open revisions on the same flag, when both publishers act, then the second landing loses the compare-and-swap and its publish aborts with nothing written
  - Given a stale baseline read, when landing is attempted, then the conflict check refuses before any entity write
- `REV-UC03` [P1] A landing fails halfway and heals itself (REV-R06, REV-R09, REV-R11)
  - Given a feature publish that fails after the entity write, when compensation runs, then live state is restored and the revision is reopened last
  - Given a generic revision claimed merged whose entity write never landed, when it is republished, then stranded-merge recovery re-applies it only if live still matches its base
- `REV-UC04` [P2] Reviewer recalls a submitted draft and the old verdict is neutralized (REV-R02, REV-R03)
  - Given a pending_review revision that is recalled and resubmitted, when the previous approval verdict is evaluated, then it belongs to the old review_cycle and cannot satisfy the new one
- `REV-UC05` [P2] Engineer arms a draft to auto-publish on approval (REV-R12, REV-R13)
  - Given an armed revision whose content changed after arming, when approval lands, then publish refuses because the fingerprints no longer match
  - Given a scheduled publish whose job fails terminally, when retries exhaust, then the schedule is parked and the draft stays open
- `REV-UC06` [P3] Engineer reverts a flag to a previous version (REV-R14)
  - Given a published feature, when revert is requested, then a revision restoring the older state is created and published immediately
  - Given a revert that would restore values violating the current JSON schema, when warnings are returned, then the caller must acknowledge them to proceed

## experiments (EXP) - Experiment lifecycle with phases, variations, linked features, bandits, holdouts, analysis settings and scheduled status updates.
- **Experiment**: id, organization, project, status, type, phases, variations, hash_attribute, fallback_attribute, hash_version, goal_metrics, secondary_metrics, guardrail_metrics, activation_metric, datasource, exposure_query_id, segment, linked_features, pending_feature_drafts, pending_feature_unlinks, released_variation_id, exclude_from_payload, results, winner, archived, holdout_id, bandit_stage, stats_engine, auto_snapshots, status_update_schedule, analysis_summary
- **ExperimentPhase**: date_started, date_ended, name, reason, coverage, condition, namespace, seed, variation_weights, variations, bandit_events
- **Variation**: id, key, name, description, screenshots
- **Holdout**: id, organization, projects, analysis_settings
- States Experiment: draft -> running -> stopped
- `EXP-R01` Experiment status is draft, running or stopped; archived is a separate flag, and a holdout or multi-armed-bandit type is recorded independently of status.
- `EXP-R02` Cluster-randomized experiments cannot run as multi-armed bandits; the combination is rejected at validation.
- `EXP-R03` Each phase captures its targeting condition, namespace, coverage, seed and variation weights; stopping closes the open phase with date_ended and retargeting or restarting opens a new phase.
- `EXP-R04` Visitors bucket deterministically by hash_attribute with an optional fallback_attribute under hash_version 1 or 2, and each phase's variation weights decide assignment.
- `EXP-R05` A stopped experiment records a results verdict of dnf, won, lost or inconclusive plus the winning variation index, and released_variation_id controls which value the flag serves afterwards.
- `EXP-R06` exclude_from_payload removes the experiment's rule from SDK payloads, while a released variation keeps a temp-rollout rule serving that variation.
- `EXP-R07` Linked features hold experiment-ref rules; drafts queued in pending_feature_drafts are merged sequentially when status becomes running, one row per feature and revision version pair.
- `EXP-R08` Unlinking a flag that still carries the experiment's live rule queues it in pending_feature_unlinks until neither live nor any open draft holds the rule.
- `EXP-R09` Bandits run an explore stage then exploit or paused; bandit events record each weight update with its snapshot, and burn-in, schedule and conversion-window settings drive the cadence.
- `EXP-R10` Analysis settings are per experiment; the stats engine is bayesian or frequentist, sequential testing carries a tuning parameter, regression adjustment is optional, and the attribution model is first_exposure, experiment_duration or lookback_override.
- `EXP-R11` Metric overrides on the experiment adjust conversion windows, delays, priors and regression adjustment per metric without mutating the shared metric definition.
- `EXP-R12` Guardrail metric failures, sample-ratio mismatch and multiple exposures feed the analysis summary health and trigger experiment notifications such as srm, guardrail_failed, significance, ending_soon, stale and underpowered.
- `EXP-R13` A status update schedule plans a future start or stop; a failed scheduled update is parked in scheduled_status_update_failure until a new one is staged.
- `EXP-R14` auto_snapshots refreshes analysis on a cadence driven by last and next snapshot attempt timestamps, and an experiment may opt out with disable_auto_snapshots.
- `EXP-R15` Running or stopping an experiment requires the environment-scoped run permission in every environment the experiment touches.

**Stories:**
- `EXP-UC01` [P1] Experimenter links a flag, starts an experiment and the queued drafts land (EXP-R01, EXP-R05, EXP-R07)
  - Given a draft flag revision queued in pending_feature_drafts, when the experiment starts running, then the queued drafts merge in order
  - Given an experiment-ref rule on a flag, when the experiment is draft and the connection excludes draft refs, then the rule is absent from the payload
- `EXP-UC02` [P1] Experimenter stops an experiment and releases a winner (EXP-R05, EXP-R06, EXP-R08)
  - Given a running experiment, when it is stopped with result won and a winner, then released_variation_id is set and the flag keeps serving that variation
  - Given a stopped experiment with exclude_from_payload, when the payload compiles, then its rule is absent
- `EXP-UC03` [P2] Experimenter changes targeting mid-flight and a new phase opens (EXP-R03, EXP-R04)
  - Given a running experiment whose coverage changes, when the change lands, then the current phase closes with date_ended and a new phase begins with its own seed and weights
- `EXP-UC04` [P2] Analyst watches health and gets notified on guardrail failure (EXP-R11, EXP-R12, EXP-R14)
  - Given a guardrail metric breaching its threshold on a fresh snapshot, when the snapshot lands, then the analysis summary health flags it and a guardrail_failed notification fires
  - Given an experiment with disable_auto_snapshots, when the scheduler runs, then no snapshot is attempted for it
- `EXP-UC05` [P3] Experimenter schedules an automatic stop date (EXP-R13, EXP-R15)
  - Given a scheduled stop reaching its date, when the scheduled job runs and the caller lacks run authority in a touched environment, then the update fails and is parked
  - Given a parked schedule failure, when a new schedule is staged, then the failure record clears
- `EXP-UC06` [P3] Experimenter runs a bandit with burn-in (EXP-R02, EXP-R09)
  - Given a cluster-randomized assignment, when the experiment type is set to multi-armed-bandit, then validation rejects the combination
  - Given a bandit past burn-in, when a snapshot lands, then a bandit event records the updated weights

## metrics (MET) - Data sources, fact tables and fact metrics, legacy metrics, metric overrides, segments, dimensions and analysis plumbing.
- **DataSource**: id, organization, type, params, settings, exposure_queries, projects
- **FactTable**: id, organization, datasource, name, sql, columns, filters, projects
- **FactMetric**: id, organization, datasource, metric_type, numerator, denominator, quantile_settings, funnel_settings, conversion_window, projects
- **Metric**: id, organization, datasource, type, goal, cap, conversion_window, sql, conditions, projects
- **Segment**: id, datasource, sql, identifier_type, projects
- **Dimension**: id, datasource, sql, projects
- `MET-R01` Every metric belongs to a data source; fact metrics reference fact tables and their filters instead of carrying free-form SQL.
- `MET-R02` A fact metric's type is proportion, retention, mean, quantile, ratio, dailyParticipation, funnel or compound; quantile settings are mandatory for quantile metrics and funnel settings for funnel metrics.
- `MET-R03` Ratio metrics require a denominator aggregate whose column is a real column or one of the special values distinct users, count or distinct dates depending on the metric type.
- `MET-R04` Legacy metric types are binomial, count, duration and revenue, each with a goal of increase or decrease, an optional cap and a conversion window of none, conversion or lookback with minute to week units.
- `MET-R05` Metric capping is none, absolute or percentile, applied to the raw values before aggregation.
- `MET-R06` An experiment's metric overrides adjust window type and hours, delay hours, priors and regression adjustment per metric without changing the shared metric definition.
- `MET-R07` A Bayesian metric may declare a proper prior whose standard deviation must be greater than zero.
- `MET-R08` Data sources declare experiment assignment identifier types and exposure queries mapping each unit type to the columns that join fact tables.
- `MET-R09` Segments and dimensions are reusable SQL slices bound to a data source; custom metric slices narrow a metric's rows inside one experiment only.
- `MET-R10` An activation metric filters the analyzed population to users who completed the activation event before exposure.
- `MET-R11` A precomputed unit dimension list on an experiment is bounded by a fixed maximum and validation rejects longer lists.
- `MET-R12` Goal, secondary and guardrail assignment lives on the experiment, not on the metric; the same metric can play different roles in different experiments.
- `MET-R13` Data source connection parameters hold credentials and are never exposed through API responses; datasources are organization scoped with optional project restriction.
- `MET-R14` Fact table filters define reusable row subsets referenced by fact metrics, so the same fact table can host metrics over disjoint populations.
- `MET-R15` Retention and dailyParticipation metrics enforce their own denominator constraints, and proportion metrics must have an empty value column beyond user counting.

**Stories:**
- `MET-UC01` [P1] Analyst defines a fact metric on a shared fact table (MET-R01, MET-R02, MET-R03)
  - Given a fact table with a revenue column, when an analyst creates a mean fact metric on it, then the metric references the table and its filter rather than embedding SQL
  - Given a ratio fact metric, when the denominator is omitted, then validation rejects the metric
  - Given a quantile metric without quantile settings, when it is saved, then validation rejects it
- `MET-UC02` [P1] Experimenter overrides a metric window for one experiment (MET-R06, MET-R12)
  - Given a metric shared by two experiments, when one experiment sets a 72 hour conversion window override, then the other experiment's analysis keeps the metric's own window
  - Given the same metric used as guardrail in one experiment and goal in another, when analysis runs, then the role is resolved per experiment
- `MET-UC03` [P2] Analyst configures a data source with multiple identifier types (MET-R08, MET-R13)
  - Given a data source with user and anonymous identifier types, when an experiment assigns units by the anonymous type, then the exposure query for that type resolves the join columns
  - Given a data source's stored credentials, when the API serializes it, then the sensitive params are withheld
- `MET-UC04` [P3] Analyst applies a proper prior to a Bayesian metric (MET-R07)
  - Given a proper prior with a non-positive standard deviation, when the metric is saved, then validation rejects it

## access (ACC) - Organizations, members, three-tier role scoping, invites, teams, projects, environments and API keys.
- **Organization**: id, members, invites, pending_members, teams, license_key, settings, restricted_login_method
- **Member**: id, role, limit_access_by_environment, environments, project_roles, additional_roles, teams, managed_by_idp
- **ProjectRole**: project, role, limit_access_by_environment, environments, additional_roles
- **Project**: id, organization, name, settings
- **Environment**: id, organization, projects, default_state
- **Team**: id, organization, name, role, project_roles, limit_access_by_environment
- **Invite**: email, key, role, project_roles, date_created, invited_by
- **ApiKey**: id, organization, secret, role, project, environment, encrypt_sdk, disabled, expires_at
- States Member: invited -> active -> removed
- States ApiKey: active -> expired | disabled
- `ACC-R01` Permissions come in three scopes; global permissions apply organization-wide, project-scoped permissions may be limited to listed projects, and environment-scoped permissions can be narrowed further by a member's environments list.
- `ACC-R02` A member holds exactly one global role plus optional project_roles, each binding a role to one project with its own optional environment restriction and additional_roles.
- `ACC-R03` Project role rules must not duplicate a project, because two entries for the same project would union and grant more than meant; extra roles inside one project attach via additional_roles instead.
- `ACC-R04` Default roles are noaccess, readonly, collaborator, visualEditor, engineer, analyst, experimenter and admin plus the reserved projectAdmin, and custom roles compose policies from permission atoms.
- `ACC-R05` Reserved role ids cannot be reused by custom roles; the legacy designer and developer ids stay reserved because just-in-time migrations inside the organization object still reference them.
- `ACC-R06` The environment-scoped set covers create, publish, revert and delete per flag entity plus run_experiments, manage_environments, sdk connection and webhook management; review authority is scoped exactly where publish is so no one may approve what they could not publish.
- `ACC-R07` Delivering a flag into another project requires targeting authority checked in the added project, and setting targeting to all projects requires an unscoped grant.
- `ACC-R08` Invites snapshot a role and project roles bound to an email with a unique key and the inviter's identity.
- `ACC-R09` API keys carry their own role and optional project and environment scope; revealing key values and changing a key's authority needs key-management permission, and deleting a key also disables it.
- `ACC-R10` A commercial feature gate and the permission check must both pass for premium behavior; holding the permission alone is insufficient.
- `ACC-R11` Deleting an entity is environment-scoped while it is live, but deleting an already archived flag carries no environment binding.
- `ACC-R12` Teams group members and can carry their own role and project roles; writing a member's whole record without team-management authority must leave the global role untouched.
- `ACC-R13` Every permission decision is re-asked inside compare-and-swap retries because a concurrent rebase can move the entity into a project where the caller holds nothing; flows that already established authority pass it explicitly.
- `ACC-R14` Environments are organization objects optionally restricted to projects, and creating or editing them needs the environment-scoped manage_environments permission.
- `ACC-R15` The noaccess global role grants no data access and is meant to be combined with project-scoped roles for per-project membership.

**Stories:**
- `ACC-UC01` [P1] Admin invites a member scoped to one project and one environment (ACC-R01, ACC-R02, ACC-R08)
  - Given an invite with global role readonly plus a project role engineer on project web limited to environment dev, when the invitee accepts, then they hold readonly everywhere and engineer only inside web dev
  - Given a member without limit_access_by_environment, when project-scoped permissions are checked, then all environments of the project are allowed
- `ACC-UC02` [P1] Admin grants two roles in the same project without duplicating rules (ACC-R03)
  - Given a member with two project_role entries for the same project, when the update is validated, then it is rejected
  - Given a member needing engineer and analyst in one project, when additional_roles carries the second role, then the union is granted
- `ACC-UC03` [P1] Reviewer cannot approve a change they could not publish (ACC-R06)
  - Given a member holding review authority on dev but not production, when a revision footprint spans production, then the review verdict is refused
- `ACC-UC04` [P2] Engineer targets a flag into another project (ACC-R07)
  - Given a member holding targeting authority in project mobile only, when they add targeting to project web, then the write is rejected
  - Given a member with an unscoped targeting grant, when they set targeting_all_projects, then the write is allowed
- `ACC-UC05` [P2] Admin rotates an API key's authority (ACC-R09, ACC-R10)
  - Given a member without key-management permission, when they try to change a key's role, then the change is denied
  - Given a deleted key, when a client authenticates with it, then the request is rejected because deletion disabled it
- `ACC-UC06` [P3] Admin defines a custom role from permission atoms (ACC-R04, ACC-R05)
  - Given a custom role submitted with the id developer, when it is validated, then it is rejected as reserved

## delivery (DLV) - SDK connections and payload options, proxy mode, SDK webhooks, event webhooks with wildcard filters, notification events and the audit log.
- **SdkConnection**: id, organization, name, environment, projects, languages, sdk_version, key, encrypt_payload, encryption_key, proxy_enabled, proxy_host, proxy_signing_key, sse_enabled, remote_eval_enabled, hash_secure_attributes, include_flags, saved_group_format, archived
- **SdkWebhook**: id, endpoint, signing_key, payload_format, sdk_connection, enabled
- **EventWebhook**: id, organization, url, events, method, payload_type, headers, enabled, last_state
- **EventWebhookLog**: id, webhook, result, response_code, payload
- **Event**: id, organization, event, data, date_created
- **AuditEntry**: organization, entity, event, user, details, date_created
- States SdkConnection: active -> archived -> deleted
- States EventWebhook: none -> success | error
- `DLV-R01` An SDK connection binds one environment, one or more projects and a list of languages; its payload is the published feature definitions for that environment filtered to the connection's projects.
- `DLV-R02` An archived connection serves no payload, and a connection must be archived before it can be deleted.
- `DLV-R03` Payload shaping is per connection; draft experiments and draft experiment-ref rules are excluded by default unless the connection opts in, and visual experiments, redirect experiments, experiment names and rule ids are independent includes.
- `DLV-R04` Saved groups serialize as inline, referencesV1 or referencesV2 per the connection's saved_group_format; referencesV2 steps down to referencesV1 when the connected SDK version cannot handle it.
- `DLV-R05` encrypt_payload encrypts the payload with the connection's encryption key, and hash_secure_attributes protects sensitive attributes in remote-eval mode.
- `DLV-R06` Proxy mode forwards payload fetches through an organization-controlled host whose requests are signed by a proxy signing key.
- `DLV-R07` sse_enabled advertises server-sent events so SDKs refresh definitions in near real time.
- `DLV-R08` Event webhooks subscribe to notification event names of the form resource dot action, the wildcard star meaning all events, or a resource-dot-star pattern restricted to lowercase dotted segments.
- `DLV-R09` An event webhook delivers by POST, PUT or PATCH with a payload type of raw, json, slack, discord or datadog, and the datadog payload type accepts only a restricted event set.
- `DLV-R10` Webhook subscription filters scope delivery by environments, projects and tags; notification events exist for feature, experiment, holdout, sdk connection, saved group, constant, config, user login, api key expiry and webhook test.
- `DLV-R11` Every delivery attempt updates the webhook's last_state between none, success and error, and a delivery log records the result per attempt.
- `DLV-R12` A publish that lands refreshes the SDK payload for every connection of the affected environments as part of the satellite step.
- `DLV-R13` Audit entries never store secrets; an SDK connection's encryption key and proxy signing key are stripped when the entry is written and scrubbed again when it is read.
- `DLV-R14` The public REST API authenticates by organization API key bearer tokens at versioned paths, while the internal app API uses session cookies; the two surfaces are distinct.
- `DLV-R15` Revision audit entries record who, what and when only; a revision's snapshot and contents never enter the audit log because audit history is not read-gated by the entity.

**Stories:**
- `DLV-UC01` [P1] Engineer creates an SDK connection and the app serves a scoped payload (DLV-R01, DLV-R02, DLV-R03)
  - Given a connection for environment production and projects web, when the payload is served, then only published definitions for production rules visible to web are included
  - Given an archived connection, when an SDK fetches its payload, then nothing is served and deletion is only allowed afterwards
  - Given a draft experiment linked by experiment-ref, when the connection does not opt into draft refs, then the rule is absent from the payload
- `DLV-UC02` [P1] Admin subscribes an event webhook to feature updates (DLV-R08, DLV-R09, DLV-R10, DLV-R11)
  - Given a webhook subscribed to feature.updated filtered to environment production, when a publish lands on production, then a delivery is attempted and last_state becomes success
  - Given a wildcard pattern that is not resource-dot-star shaped, when the webhook is saved, then validation rejects it
  - Given a datadog webhook subscribed to an unsupported event, when it is saved, then validation rejects the event
- `DLV-UC03` [P2] Engineer enables proxy mode for a connection (DLV-R05, DLV-R06)
  - Given proxy_enabled with a proxy host, when the SDK requests definitions through the host, then requests are signed by the proxy signing key
  - Given an encrypt_payload connection, when the payload is served, then it is encrypted with the connection's encryption key
- `DLV-UC04` [P2] Auditor reads history without seeing secrets (DLV-R13, DLV-R15)
  - Given an audit entry for an sdk connection, when it is read, then neither the encryption key nor the proxy signing key appears
  - Given an audit entry for a revision, when it is read, then the details hold status and version metadata but never the revision snapshot
- `DLV-UC05` [P3] Engineer upgrades a connection to referencesV2 saved groups (DLV-R04)
  - Given a connection set to referencesV2, when an SDK of an older version fetches the payload, then the payload steps down to referencesV1

## Non-functional
- `NF01` Permission checks are enforced server-side on every model action and re-asked inside compare-and-swap retries, because a concurrent write can move the entity into a project where the caller holds nothing.
- `NF02` Landing a revision cannot be made atomic across collections, so every step registers a rewind and compensation restores live state before the revision is reopened.
- `NF03` Secrets never reach audit entries or API responses; SDK connection encryption and proxy signing keys are stripped at write time and again at read time.
- `NF04` All scheduling timestamps are absolute UTC instants; payloads are recompiled per affected environment whenever a publish lands.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream growthbook/growthbook at commit e195def72856bad52f0ff8fe893437c3ca75796d on main; the tree carries MIT license headers with portions under separate terms.
- `A02` Behavior gated by license keys or the external license server is recorded only where the open-source code enforces the gate.
- `A03` The spec records the permission and lifecycle contracts; the Zod validators in packages/shared are treated as the source of truth for shapes and enum values.

## Constraints
- **team**: GrowthBook maintainers plus open-source community contributors
- **deadline**: na: upstream follows a rolling release cadence with no fixed deadline
- **budget_monthly**: na: open-source project without a hosting budget
- **infra_allowed**: ['Node.js runtime for the Express back-end and Next.js front-end', 'MongoDB via Mongoose as the primary datastore', 'optional Redis', 'a warehouse data source such as BigQuery, Snowflake, Redshift or Databricks']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **backend**: Node.js/TypeScript Express API (packages/back-end) with Mongoose
- **frontend**: Next.js React application (packages/front-end)
- **database**: MongoDB as the primary document store
- **cache**: optional Redis
- **contracts**: Zod schemas in packages/shared as the shape source of truth
- **delivery**: per-connection compiled SDK payloads for js/react and other languages
- `D01` Store features, experiments, metrics and access entities as MongoDB documents
  - because: entities carry deeply nested rules, phases and settings that are rewritten as a unit, matching document storage and whole-entity compare-and-swap updates
  - rejected: a normalized relational schema for the flag and experiment model
  - accepted_loss: cross-entity queries need application-level joins and aggregation
  - revisit_when: when reporting workloads require relational analytics over the store
- `D02` Land flag changes through revisions with compare-and-swap on date_updated and compensation on mid-landing failure
  - because: NF01 and NF02 require permission re-checks inside CAS retries and rewindable multi-collection writes because landing cannot be atomic
  - rejected: mutating live entities directly without a revision and rollback path
  - accepted_loss: publish complexity grows with satellite refresh and stranded-merge recovery
  - revisit_when: na: revision engine is the shipped governance model
- `D03` Recompile SDK payloads per affected environment whenever a publish lands
  - because: NF04 fixes absolute UTC scheduling and payload freshness; DLV-R12 makes payload refresh a satellite step of every publish
  - rejected: serving live-evaluated flag state to SDKs on each request
  - accepted_loss: payload compilation cost on every publish and per-connection shaping
  - revisit_when: when payload size or compile latency becomes a measured bottleneck
- `D04` Treat Zod validators in packages/shared as the contract source of truth for entity shapes and enums
  - because: A03 records that API, back-end and SDK payload shapes share one schema definition, preventing drift
  - rejected: per-layer hand-maintained request/response types
  - accepted_loss: schema changes must be propagated through the shared package deliberately
  - revisit_when: na: shared schema package is the shipped contract layer

## Data model
- **Feature**: id, organization, project, targeting_projects, targeting_all_projects, value_type, default_value, base_config, version, environment_settings, rules, prerequisites, holdout, linked_experiments, json_schema, archived, never_stale, next_scheduled_update, tags, owner
  - organization -> Organization (many-to-one)
  - project -> Project (many-to-one)
  - rules -> FeatureRule (one-to-many)
  - feature_id -> FeatureRevision (one-to-many)
  - feature_id -> SafeRollout (one-to-many)
- **FeatureRule**: id, type, description, condition, all_environments, environments, all_projects, projects, enabled, schedule_rules, saved_groups, prerequisites, sparse
  - prerequisites -> Feature (many-to-one)
  - schedule_rules -> ScheduleRule (one-to-many)
  - saved_groups -> SavedGroup (many-to-many)
  - environments -> Environment (many-to-many)
  - projects -> Project (many-to-many)
- **FeatureEnvironment**: enabled, prerequisites
- **SavedGroup**: id, organization, attribute_key, type, values, condition, projects, owner
  - organization -> Organization (many-to-one)
  - projects -> Project (many-to-many)
- **ScheduleRule**: timestamp, enabled
- **SafeRollout**: id, feature_id, environment, status, datasource_id, guardrail_metric_ids, ramp_up_schedule, seed
  - feature_id -> Feature (many-to-one)
  - datasource_id -> DataSource (many-to-one)
  - guardrail_metric_ids -> Metric (many-to-many)
  - environment -> Environment (many-to-one)
- **FeatureRevision**: organization, feature_id, version, status, base_version, target, comment, published_by, review_cycle, auto_publish_on_approval, scheduled_publish_at, date_created, date_updated
  - organization -> Organization (many-to-one)
  - feature_id -> Feature (many-to-one)
  - review_cycle -> ReviewVerdict (one-to-many)
- **GenericRevision**: id, organization, target, status, changes, base_version, review_cycle
  - organization -> Organization (many-to-one)
- **ReviewVerdict**: reviewer, decision, review_cycle, date_created
  - review_cycle -> FeatureRevision (many-to-one)
- **Experiment**: id, organization, project, status, type, phases, variations, hash_attribute, fallback_attribute, hash_version, goal_metrics, secondary_metrics, guardrail_metrics, activation_metric, datasource, exposure_query_id, segment, linked_features, pending_feature_drafts, pending_feature_unlinks, released_variation_id, exclude_from_payload, results, winner, archived, holdout_id, bandit_stage, stats_engine, auto_snapshots, status_update_schedule, analysis_summary
  - organization -> Organization (many-to-one)
  - project -> Project (many-to-one)
  - phases -> ExperimentPhase (one-to-many)
  - variations -> Variation (one-to-many)
  - holdout_id -> Holdout (many-to-one)
  - datasource -> DataSource (many-to-one)
  - goal_metrics -> Metric (many-to-many)
  - secondary_metrics -> Metric (many-to-many)
  - guardrail_metrics -> Metric (many-to-many)
  - activation_metric -> Metric (many-to-one)
  - segment -> Segment (many-to-one)
  - linked_features -> Feature (many-to-many)
- **ExperimentPhase**: date_started, date_ended, name, reason, coverage, condition, namespace, seed, variation_weights, variations, bandit_events
  - variations -> Variation (one-to-many)
- **Variation**: id, key, name, description, screenshots
- **Holdout**: id, organization, projects, analysis_settings
  - organization -> Organization (many-to-one)
  - projects -> Project (many-to-many)
- **DataSource**: id, organization, type, params, settings, exposure_queries, projects
  - organization -> Organization (many-to-one)
  - projects -> Project (many-to-many)
  - datasource -> FactTable (one-to-many)
  - datasource -> FactMetric (one-to-many)
  - datasource -> Metric (one-to-many)
  - datasource -> Segment (one-to-many)
  - datasource -> Dimension (one-to-many)
- **FactTable**: id, organization, datasource, name, sql, columns, filters, projects
  - organization -> Organization (many-to-one)
  - datasource -> DataSource (many-to-one)
  - projects -> Project (many-to-many)
  - datasource -> FactMetric (one-to-many)
- **FactMetric**: id, organization, datasource, metric_type, numerator, denominator, quantile_settings, funnel_settings, conversion_window, projects
  - organization -> Organization (many-to-one)
  - datasource -> DataSource (many-to-one)
  - numerator -> FactTable (many-to-one)
  - projects -> Project (many-to-many)
- **Metric**: id, organization, datasource, type, goal, cap, conversion_window, sql, conditions, projects
  - organization -> Organization (many-to-one)
  - datasource -> DataSource (many-to-one)
  - projects -> Project (many-to-many)
- **Segment**: id, datasource, sql, identifier_type, projects
  - datasource -> DataSource (many-to-one)
  - projects -> Project (many-to-many)
- **Dimension**: id, datasource, sql, projects
  - datasource -> DataSource (many-to-one)
  - projects -> Project (many-to-many)
- **Organization**: id, members, invites, pending_members, teams, license_key, settings, restricted_login_method
  - members -> Member (one-to-many)
  - invites -> Invite (one-to-many)
  - teams -> Team (one-to-many)
- **Member**: id, role, limit_access_by_environment, environments, project_roles, additional_roles, teams, managed_by_idp
  - project_roles -> ProjectRole (one-to-many)
  - teams -> Team (many-to-many)
  - environments -> Environment (many-to-many)
- **ProjectRole**: project, role, limit_access_by_environment, environments, additional_roles
  - project -> Project (many-to-one)
  - environments -> Environment (many-to-many)
- **Project**: id, organization, name, settings
  - organization -> Organization (many-to-one)
- **Environment**: id, organization, projects, default_state
  - organization -> Organization (many-to-one)
  - projects -> Project (many-to-many)
- **Team**: id, organization, name, role, project_roles, limit_access_by_environment
  - organization -> Organization (many-to-one)
  - project_roles -> ProjectRole (one-to-many)
- **Invite**: email, key, role, project_roles, date_created, invited_by
  - project_roles -> ProjectRole (one-to-many)
- **ApiKey**: id, organization, secret, role, project, environment, encrypt_sdk, disabled, expires_at
  - organization -> Organization (many-to-one)
  - project -> Project (many-to-one)
  - environment -> Environment (many-to-one)
- **SdkConnection**: id, organization, name, environment, projects, languages, sdk_version, key, encrypt_payload, encryption_key, proxy_enabled, proxy_host, proxy_signing_key, sse_enabled, remote_eval_enabled, hash_secure_attributes, include_flags, saved_group_format, archived
  - organization -> Organization (many-to-one)
  - environment -> Environment (many-to-one)
  - projects -> Project (many-to-many)
  - sdk_connection -> SdkWebhook (one-to-many)
- **SdkWebhook**: id, endpoint, signing_key, payload_format, sdk_connection, enabled
  - sdk_connection -> SdkConnection (many-to-one)
- **EventWebhook**: id, organization, url, events, method, payload_type, headers, enabled, last_state
  - organization -> Organization (many-to-one)
  - webhook -> EventWebhookLog (one-to-many)
- **EventWebhookLog**: id, webhook, result, response_code, payload
  - webhook -> EventWebhook (many-to-one)
- **Event**: id, organization, event, data, date_created
  - organization -> Organization (many-to-one)
- **AuditEntry**: organization, entity, event, user, details, date_created
  - organization -> Organization (many-to-one)

## Contracts
- Contract `sdk_payload_delivery` [http] delivery -> SDK clients (DLV-R01, DLV-R03, DLV-R04, DLV-R05, DLV-R12, NF04)
  - idempotency: payloads are recompiled per affected environment on publish, so identical state yields identical bytes
- Contract `sdk_webhook` [http] delivery -> SDK webhook endpoints (DLV-R05, DLV-R06)
  - idempotency: payload pushes are signed per connection and repeatable for the same compiled payload
- Contract `event_webhook_delivery` [event] delivery -> event webhook endpoints (DLV-R08, DLV-R09, DLV-R10, DLV-R11)
  - idempotency: subscription filters by event names, environments, projects and tags make redelivery deterministic
  - on_failure: every attempt updates last_state and appends an EventWebhookLog entry with result and response code
- Contract `publish_landing` [job] revisions -> delivery (REV-R06, REV-R07, REV-R09, REV-R11, REV-R15, NF02)
  - idempotency: compare-and-swap on date_updated plus compensation restores live state before reopening the revision
  - on_failure: mid-landing failure triggers rewind; stranded merges recover only when live still matches the revision base
- Contract `experiment_analysis` [job] experiments -> warehouse data source (EXP-R10, EXP-R12, EXP-R14, MET-R01, MET-R02)
  - idempotency: analysis snapshots are keyed by experiment phase and metric overrides; auto_snapshots rerun on a fixed cadence
  - on_failure: failed snapshots retry on the next cadence and surface in the analysis summary health

---
Gate status: OK
