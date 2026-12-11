# Spec (generated; do not edit)

**Highlight.io ingests session replays, errors, logs, traces and metrics from SDKs and serves an internal observability dashboard to the teams that own the monitored projects.**  (size L)

**Users:** admin: Workspace or project administrator who configures projects, alerts, integrations and billing; member: Workspace member with read access to projects they are scoped to; sdk_client: Instrumented application sending telemetry through the public GraphQL ingestion API; end_user: End user of a monitored app whose session, errors and logs are captured

**Scope:** Project and workspace model, roles, invites and settings; Public GraphQL ingestion of sessions, replay events, errors, logs, metrics and traces; Error grouping, fingerprints, embeddings-based matching and group states; Session replay viewing, comments, exports and feedback; Alert definitions for errors, sessions, logs and metric thresholds with destinations; Private GraphQL dashboard API, dashboards, saved segments and visualizations; Authentication of admins, API secrets, OAuth and SSO integrations; Third-party integrations (Slack, Jira, Linear, Vercel, Zapier, Stripe billing)

**Out of scope:** Mobile SDK internals and rrweb recording mechanics; Self-hosted deployment topology and Kubernetes manifests; Marketing site and docs content; Full billing/payments implementation (only quota and limit enforcement); ClickHouse query engine internals

## projects (PRJ) - Projects are the unit of data isolation inside a workspace; each project owns its ingestion secret, sampling, filters and detection tuning.
- **Project**: id, name, secret, workspaceId, freeTier, excludedUsers, errorFilters, errorJsonPaths, platforms, rageClickWindowSeconds, rageClickRadiusPixels, rageClickCount, filterChromeExtension
- **ProjectFilterSettings**: id, projectId, sessionSamplingRate, errorSamplingRate, logSamplingRate, traceSamplingRate, metricSamplingRate, perMinuteRateLimits, exclusionQueries, autoResolveStaleErrorsDayInterval, filterSessionsWithoutError
- **ProjectClientSamplingSettings**: id, projectId, spanSamplingConfigs, logSamplingConfigs
- **SetupEvent**: id, projectId, type, createdAt
- `PRJ-R01` Every project belongs to exactly one workspace and authenticates ingestion through its project secret and verbose id.
- `PRJ-R02` A project can exclude end users by identifier or email so their sessions and telemetry are dropped at ingestion.
- `PRJ-R03` A project can define error filters and error JSON paths so matching backend errors are never stored.
- `PRJ-R04` Rage click detection thresholds are configurable per project with defaults of a 5 second window, 8 pixel radius and 5 clicks.
- `PRJ-R05` A project can enable filtering of sessions coming from browser extensions.
- `PRJ-R06` The first received payload of each data type (session, error, logs, traces, metrics) records a setup event for the project.
- `PRJ-R07` Sampling rates and per-minute rate limits per product can be configured per project, overriding workspace-level behavior.
- `PRJ-R08` Client-side span and log sampling configurations are stored per project and returned during session initialization.
- `PRJ-R09` A project marked as free tier bypasses some billing enforcement paths.
- `PRJ-R10` Per-product exclusion queries let a project drop telemetry matching a filter expression before persistence.
- `PRJ-R11` Stale errors can be auto-resolved after a configurable number of days without new occurrences.

**Stories:**
- `PRJ-UC01` [P1] Admin creates a project inside a workspace and obtains its ingestion credentials (PRJ-R01)
  - Given an authenticated admin, when a project is created in a workspace, then it gets a secret and verbose id used for ingestion
- `PRJ-UC02` [P1] Admin configures sampling and rate limits to control telemetry volume (PRJ-R07, PRJ-R08)
  - Given a project with default settings, when admin sets session sampling rate to 0.5, then half of incoming sessions are sampled
  - Given client sampling config saved for the project, when a session initializes, then the SDK receives the sampling configuration
- `PRJ-UC03` [P2] Admin excludes specific end users from recording (PRJ-R02)
  - Given a project with an excluded user email, when that user starts a session, then the session is not recorded
- `PRJ-UC04` [P2] Admin tunes rage click detection for their app (PRJ-R04)
  - Given a project with rage click count 3, when a user clicks 3 times within the window and radius, then a rage click event is recorded
- `PRJ-UC05` [P3] Admin filters noisy backend errors by JSON path (PRJ-R03)
  - Given an error JSON path filter configured, when an error matching the path arrives, then it is not stored

## ingest (ING) - Public GraphQL ingestion pipeline that receives telemetry from SDKs, enqueues it on Kafka and persists sessions, errors, logs, metrics and traces.
- **TelemetryPayload**: id, projectId, sessionSecureId, type, compressed, storageKey, processedAt
- **ReplayEvent**: id, sessionId, type, timestamp, data
- **ErrorObject**: id, projectId, sessionSecureId, event, type, url, source, stackTrace, timestamp, environment, serviceName, fingerprint
- **MetricPoint**: id, projectId, sessionSecureId, name, value, timestamp, tags, traceId
- **LogRecord**: id, projectId, sessionSecureId, body, level, timestamp, traceId
- States TelemetryPayload: received -> queued -> processed | dropped
- States ErrorObject: received -> grouped -> stored
- `ING-R01` Session initialization submits an async job and marks the session pending until a worker creates it.
- `ING-R02` When the workspace session quota is exceeded, session initialization returns a billing quota error to the SDK.
- `ING-R03` Replay events and resources arrive compressed and are queued for a worker to decompress and store.
- `ING-R04` Payloads that exceed a size threshold are moved to object storage and only a reference is kept.
- `ING-R05` Backend errors submitted without a session are still ingested and associated to the project by service and environment.
- `ING-R06` Metrics carry optional trace and span identifiers so they can be correlated with traces.
- `ING-R07` A beacon payload indicates the page is unloading; a subsequent non-beacon payload clears the beacon marker.
- `ING-R08` Session data resumed after worker processing is tracked so replays can stitch pre- and post-processing events.
- `ING-R09` Privacy flags sent at initialization (strict privacy, privacy setting, network recording domains) are stored on the session before events are recorded.
- `ING-R10` Identify session links an anonymous session to a user identifier and user object, optionally backfilling earlier events.
- `ING-R11` Client-side sampling configuration fetched at initialization is returned to the SDK in the initialize response.
- `ING-R12` Payloads matching project exclusion queries, sampling decisions or rate limits are dropped before persistence.
- `ING-R13` Errors that match project error filters or excluded JSON paths are discarded at ingestion.
- `ING-R14` Rage click events are derived from replay click events using the project's window, radius and count thresholds.

**Stories:**
- `ING-UC01` [P1] SDK initializes a session and receives sampling config (ING-R01, ING-R11, ING-R02)
  - Given a valid project verbose id, when initializeSession is called, then a pending session is created and sampling config is returned
  - Given the workspace exceeded its session quota, when initializeSession is called, then a BillingQuotaExceeded error is returned
- `ING-UC02` [P1] SDK pushes compressed replay events for a session (ING-R03, ING-R04)
  - Given an initialized session, when pushSessionEvents sends compressed data, then events are queued and later stored against the session
- `ING-UC03` [P1] Backend service submits errors without browser session (ING-R05, ING-R13)
  - Given a backend error payload with service name and environment, when pushBackendPayload is called, then the error is stored under the project
- `ING-UC04` [P2] End user is identified mid-session (ING-R10)
  - Given an anonymous session, when identifySession provides a user identifier, then the session is linked to that user
- `ING-UC05` [P2] Session unloads via beacon and later resumes (ING-R07, ING-R08)
  - Given a beacon payload received, when a normal payload arrives later, then the beacon marker is cleared and events continue

## sessions (SES) - Recorded user sessions with replay events, timeline indicators, rage clicks, comments, exports and feedback viewed in the dashboard.
- **Session**: id, secureId, projectId, clientId, identified, identifier, email, ip, city, country, browserName, osName, length, activeLength, hasErrors, hasRageClicks, hasComments, viewed, starred, isPublic, withinBillingQuota, excluded, excludedReason, privacySetting, eventCounts, pagesVisited
- **SessionComment**: id, sessionId, adminId, type, body, createdAt
- **CommentReply**: id, commentId, authorId, body
- **SessionExport**: id, sessionId, type, url, error, targetEmails
- **SessionInsight**: id, sessionId, insight
- States Session: created -> recording -> ended | excluded
- States SessionExport: pending -> ready | failed
- `SES-R01` Each session gets a unique secure id used in shareable URLs; making a session public allows unauthenticated access via that id.
- `SES-R02` A session records length, active length, page views and a normalized 100-point event count histogram for timeline rendering.
- `SES-R03` Sessions can be marked viewed or starred per admin through a many-to-many view tracking table.
- `SES-R04` Sessions that would normally be deleted are soft-excluded with a reason such as sampling, quota exceeded, retention exceeded or exclusion filter.
- `SES-R05` Comments on sessions are authored either by workspace admins or by end-user feedback submitted through the SDK.
- `SES-R06` Comment replies and followers allow threading and notifications on session comments.
- `SES-R07` A session can be exported as video (mp4), gif or png; the export job stores a URL or error and notifies target emails.
- `SES-R08` Sessions record whether the browser unload event fired and the last user interaction time to distinguish active from idle time.
- `SES-R09` Timeline indicator events and rage click events are derived from replay events and surfaced on the session.
- `SES-R10` AI-generated insights can be attached to a session as text summaries.
- `SES-R11` Session properties submitted by the SDK are stored as fields searchable across sessions.
- `SES-R12` Feedback submitted by an end user creates an admin-type comment linked to the session with verbatim text and timestamp.

**Stories:**
- `SES-UC01` [P1] Admin opens a session replay from the dashboard (SES-R01, SES-R02)
  - Given a recorded session, when admin opens its secure id URL, then the replay timeline with events and resources is shown
- `SES-UC02` [P1] Admin shares a session publicly (SES-R01)
  - Given a session marked public, when an unauthenticated user opens the secure id link, then the replay is visible without login
- `SES-UC03` [P1] Admin comments on a session for the team (SES-R05, SES-R06)
  - Given an open session, when admin posts a comment, then team members see it and followers get notified
- `SES-UC04` [P2] Admin exports a session as video (SES-R07)
  - Given a recorded session, when admin requests an mp4 export, then an export job is created and target emails are notified when ready
- `SES-UC05` [P2] End user submits feedback attached to the session (SES-R12)
  - Given an active session, when the end user submits feedback via SDK, then an admin comment with the verbatim text appears on the session
- `SES-UC06` [P3] Admin reviews sessions already viewed by the team (SES-R03)
  - Given a session viewed by an admin, when another admin opens the session list, then the viewed marker reflects prior views

## errors (ERR) - Backend and frontend errors are grouped into deduplicated error groups using fingerprints and embeddings, with lifecycle states and activity logs.
- **ErrorObject**: id, projectId, event, type, url, source, stackTrace, timestamp, environment, serviceName, serviceVersion, fingerprint
- **ErrorGroup**: id, secureId, projectId, event, type, stackTrace, mappedStackTrace, state, snoozedUntil, environments, serviceName, isPublic
- **ErrorFingerprint**: id, errorGroupId, fingerprint, score
- **ErrorTag**: id, title, description, embedding
- **ErrorGroupActivityLog**: id, errorGroupId, adminId, eventType, eventData
- States ErrorGroup: OPEN -> RESOLVED | IGNORED | snoozed until SnoozedUntil -> OPEN
- States ErrorObject: received -> matched to group | new group
- `ERR-R01` Each ingested error is matched against existing error groups of the same project by fingerprint or embedding similarity before a new group is created.
- `ERR-R02` Error groups deduplicate repeated occurrences; each occurrence is stored as an error object linked to the group with its own timestamp.
- `ERR-R03` An error group has a secure id for shareable URLs and can be made public for unauthenticated access.
- `ERR-R04` Group states are OPEN, RESOLVED and IGNORED; resolving or ignoring logs an activity event with the acting admin or system.
- `ERR-R05` A group can be snoozed until a future time, after which it returns to OPEN.
- `ERR-R06` Stale open errors can be auto-resolved after a configurable number of days without occurrences.
- `ERR-R07` Errors are matched primarily by stack trace fingerprints, with source-mapped stack traces improving grouping accuracy.
- `ERR-R08` Embedding-based matching groups semantically similar errors when enabled at workspace level, using a similarity threshold.
- `ERR-R09` Error tags with embeddings can be suggested or applied to groups to categorize them.
- `ERR-R10` Error groups track first and last occurrence, occurrence frequency and distribution metrics for dashboards.
- `ERR-R11` Errors carry environment and service name/version so groups can be filtered and attributed to deployments.
- `ERR-R12` Error objects support comments and replies visible to the team, similar to session comments.
- `ERR-R13` Error alert matching evaluates each incoming error against enabled project error alerts by query and threshold.

**Stories:**
- `ERR-UC01` [P1] Admin reviews grouped errors for a project (ERR-R01, ERR-R02, ERR-R10)
  - Given repeated occurrences of the same exception, when errors are ingested, then they are grouped under one error group with occurrence counts
- `ERR-UC02` [P1] Admin resolves an error group after a fix (ERR-R04)
  - Given an OPEN error group, when admin marks it resolved, then state becomes RESOLVED and an activity log entry is recorded
- `ERR-UC03` [P2] Admin snoozes a noisy known issue (ERR-R05)
  - Given an OPEN error group, when admin snoozes it for a week, then it stays out of the default view until the snooze expires
- `ERR-UC04` [P2] Admin shares an error group publicly with a customer (ERR-R03)
  - Given an error group marked public, when an unauthenticated user opens the secure id link, then the group details are visible
- `ERR-UC05` [P3] Workspace relies on embeddings to catch variant errors (ERR-R08, ERR-R09)
  - Given embedding grouping enabled, when a new error is semantically similar to an existing group, then it is attached to that group

## alerts (ALT) - Configurable alerts over errors, sessions, logs and metric thresholds that notify external destinations when conditions are met.
- **Alert**: id, projectId, metricId, name, productType, functionType, functionColumn, query, groupByKey, disabled, belowThreshold, thresholdValue, thresholdWindow, thresholdCooldown, thresholdType, thresholdCondition, destinations
- **AlertDestination**: id, alertId, destinationType, typeId, typeName, authorization
- **ErrorAlert**: id, projectId, query, countThreshold, thresholdWindow, frequency, disabled, excludedEnvironments, regexGroups
- **SessionAlert**: id, projectId, query, countThreshold, thresholdWindow, trackProperties, userProperties, excludeRules
- **LogAlert**: id, projectId, query, countThreshold, thresholdWindow, belowThreshold
- **AlertEvent**: id, alertId, targetId, sentAt
- States Alert: active -> disabled
- States AlertEvent: pending -> sent
- States ErrorAlert: active -> disabled
- `ALT-R01` Alerts are scoped to a project and a product type (sessions, errors, logs, traces, metrics) with an aggregation function over a query.
- `ALT-R02` Threshold alerts fire when a metric crosses a configured value within a time window, either above or below the threshold.
- `ALT-R03` Alert types include constant thresholds and anomaly detection over metric monitors.
- `ALT-R04` Each alert can have a cooldown period to prevent notification spam after firing.
- `ALT-R05` Destinations supported are Slack, Discord, Microsoft Teams, webhook and email, each storing the channel or target reference.
- `ALT-R06` Error alerts match incoming errors against an optional query filter and a count threshold within a window before notifying.
- `ALT-R07` Session alerts can filter by track properties, user properties and exclusion rules before counting matching sessions.
- `ALT-R08` Log alerts evaluate log queries over a window and can fire on counts above or below a threshold.
- `ALT-R09` Each fired alert records an alert event linking the alert to the specific error, session or log range that triggered it.
- `ALT-R10` Disabled alerts stop evaluating and do not send notifications.
- `ALT-R11` A default alert is created during project setup to give immediate notification coverage.
- `ALT-R12` Alert queries use the same filter language as dashboard search so conditions stay consistent.

**Stories:**
- `ALT-UC01` [P1] Admin creates an error alert for a spike in exceptions (ALT-R01, ALT-R06, ALT-R05)
  - Given a project, when admin creates an error alert with count threshold 10 in 5 minutes to Slack, then the 11th matching error triggers a Slack notification
- `ALT-UC02` [P1] Admin creates a metric threshold alert on p95 latency (ALT-R02, ALT-R03, ALT-R04)
  - Given a metric monitor on request latency, when p95 exceeds the threshold inside the window, then destinations are notified once per cooldown
- `ALT-UC03` [P2] Admin limits alert noise with cooldown and disabled state (ALT-R04, ALT-R10)
  - Given an alert that fired recently, when the condition stays true, then no new notification is sent until the cooldown elapses
- `ALT-UC04` [P2] Admin gets alerted on log error rate drops or spikes (ALT-R08)
  - Given a log alert below threshold enabled, when matching log count falls under the limit, then a notification is sent
- `ALT-UC05` [P3] New project gets a default alert automatically (ALT-R11)
  - Given a newly set up project, when setup completes, then a default alert exists pointing at the configured destination

## workspaces (WSK) - Workspaces group projects, admins, billing plan, retention periods and usage limits; organizations sit above workspaces for multi-tenant billing.
- **Organization**: id, name, billingEmail, admins, trialEndDate, planTier, monthlySessionLimit
- **Workspace**: id, name, admins, projects, planTier, retentionPeriod, errorsRetentionPeriod, logsRetentionPeriod, tracesRetentionPeriod, metricsRetentionPeriod, monthlyLimits, maxCostCents, trialEndDate, allowMeterOverage, stripeCustomerId, enableBillingLimits
- **WorkspaceAdmin**: adminId, workspaceId, role, projectIds
- **WorkspaceInviteLink**: id, workspaceId, inviteeEmail, inviteeRole, expirationDate, secret, projectIds
- **WorkspaceAccessRequest**: id, adminId, lastRequestedWorkspace
- **AllWorkspaceSettings**: id, workspaceId, aiApplication, aiInsights, aiQueryBuilder, errorEmbeddingsGroup, enableBillingLimits
- States WorkspaceInviteLink: created -> accepted | expired
- `WSK-R01` A workspace contains projects and workspace admins; an admin role can be scoped to a subset of project ids.
- `WSK-R02` Workspace admin roles are ADMIN or MEMBER; only ADMINs receive billing notification emails.
- `WSK-R03` Members can be invited by email through invite links that carry a role, optional project scope, secret and expiration date.
- `WSK-R04` Expired or consumed invite links cannot be used to join the workspace.
- `WSK-R05` An admin not belonging to a workspace can request access; the request records the last requested workspace.
- `WSK-R06` Workspaces on the free plan tier have zero paid quota for metered products.
- `WSK-R07` During an active trial period all products are allowed regardless of metered usage.
- `WSK-R08` If the Stripe customer billing is invalid, metered products are blocked as if the quota were zero.
- `WSK-R09` When usage exceeds included amounts, overage cost is computed per product with a retention multiplier and compared against the workspace max cost.
- `WSK-R10` Workspaces can disable billing limits enforcement via settings, restoring access even when over quota.
- `WSK-R11` Retention periods are configured per product (sessions default 7 days, errors 7 days, logs/traces/metrics 30 days; grandfathered workspaces keep 6 months).
- `WSK-R12` Monthly limits per product (sessions, errors, logs, traces, metrics) and member count can be set per workspace with overage pricing via Stripe.
- `WSK-R13` Workspace settings control AI features and embedding-based error grouping and tagging.
- `WSK-R14` Billing notification emails are deduplicated per workspace and email type, and skip admins who opted out of billing emails.

**Stories:**
- `WSK-UC01` [P1] Admin creates a workspace and invites teammates (WSK-R01, WSK-R03, WSK-R04)
  - Given a workspace admin, when an invite link is created with ADMIN role and expiry, then the invitee can join until the link expires
- `WSK-UC02` [P1] Workspace on free plan hits usage limits (WSK-R06, WSK-R09, WSK-R10)
  - Given a free workspace that exhausted included sessions, when new telemetry arrives, then ingestion is blocked unless billing limits are disabled
- `WSK-UC03` [P2] Admin scopes a member to specific projects (WSK-R01, WSK-R02)
  - Given a MEMBER admin with projectIds set, when listing projects, then only the scoped projects are visible
- `WSK-UC04` [P2] Workspace admin manages retention per product (WSK-R11)
  - Given a workspace, when logs retention is set to 90 days, then logs older than that are purged while sessions keep their own retention
- `WSK-UC05` [P3] Admin outside workspace requests access (WSK-R05)
  - Given an admin without workspace membership, when they request access, then the request is recorded for the target workspace

## auth (AUT) - Admin authentication for the dashboard supporting password, Firebase, cloud and simple auth providers plus OAuth and SSO for enterprise customers.
- **Admin**: id, email, name, firebaseUid, verified, createdAt
- **SSOClient**: id, clientId, workspaceId, config
- **OAuthClientStore**: id, clientId, clientSecret, redirectUris
- **OAuthOperation**: id, type, args, sessionId
- **EmailOptOut**: id, adminId, category
- **RegistrationData**: id, email, source, createdAt
- States OAuthOperation: pending -> completed | expired
- `AUT-R01` Dashboard authentication supports multiple providers selected by deployment configuration: password, Firebase, cloud and simple auth.
- `AUT-R02` Session tokens issued by the auth provider are exchanged for a dashboard session via a GraphQL auth route.
- `AUT-R03` Emails under the platform domain must be verified before the admin context carries the email claim.
- `AUT-R04` OAuth clients can be registered for third-party apps and store redirect URIs and secrets.
- `AUT-R05` OAuth operations track authorization-code flows between request and callback.
- `AUT-R06` Enterprise workspaces can use SSO clients identified by a client id to authenticate admins.
- `AUT-R07` Zapier integrations authenticate API calls with a project-scoped token resolved through middleware.
- `AUT-R08` Admins can opt out of email categories; billing emails are skipped for admins opted out of All or Billing.
- `AUT-R09` Email signups and registration data capture the source of each admin registration.
- `AUT-R10` The private graph rejects unauthenticated requests except for public operations and auth routes.

**Stories:**
- `AUT-UC01` [P1] Admin logs into the dashboard (AUT-R01, AUT-R02, AUT-R10)
  - Given valid credentials for the configured auth provider, when the admin authenticates, then a dashboard session token is issued
  - Given no valid session, when calling a private GraphQL query, then the request is rejected
- `AUT-UC02` [P2] Enterprise workspace admin logs in via SSO (AUT-R06)
  - Given an SSO client configured for the workspace, when the admin authenticates through it, then they get a dashboard session scoped to that workspace
- `AUT-UC03` [P3] Third-party app uses OAuth to access the API (AUT-R04, AUT-R05)
  - Given a registered OAuth client, when it completes the authorization flow, then it receives tokens for API access

## integrations (INT) - Third-party integrations connect Highlight workspaces and projects to Slack, Jira, Linear, Vercel, Zapier, Stripe billing and webhook destinations.
- **ResthookSubscription**: id, projectId, url, events, secret
- **VercelIntegrationConfig**: id, workspaceId, accessToken, teamId
- **IntegrationProjectMapping**: id, integrationId, projectId, externalId
- **IntegrationWorkspaceMapping**: id, integrationId, workspaceId, externalId
- **SlackChannel**: id, workspaceId, channelId, name, alertMapping
- **Service**: id, projectId, name, status, githubRepoPath, processName, processVersion
- States Service: created -> healthy | error
- `INT-R01` Workspace-level integrations store access tokens for Slack, Jira, Linear, Microsoft Teams, Vercel, ClickUp and Discord at the workspace scope.
- `INT-R02` Project-level mappings link external resources (repos, channels, projects) to Highlight projects so alerts and errors route correctly.
- `INT-R03` Resthook subscriptions register webhook URLs per project that receive signed events for configured event types.
- `INT-R04` Vercel integration stores an access token and team id used to link deployments to projects.
- `INT-R05` Services represent deployable units of a project tracked by name, status, repository path and process version.
- `INT-R06` A service transitions to error status when its linked deployment or health check reports failures, and back to healthy on recovery.
- `INT-R07` Stripe customer id on the workspace connects usage meters to billing and overage prices.
- `INT-R08` HubSpot company id links the workspace to the CRM record for sales tracking.
- `INT-R09` Integration secrets (OAuth tokens, webhook secrets) are stored server-side and never exposed through the public API.
- `INT-R10` Disconnecting an integration removes its tokens and mappings without deleting already-ingested telemetry.

**Stories:**
- `INT-UC01` [P1] Admin connects Slack to receive alert notifications (INT-R01, INT-R02)
  - Given a workspace admin, when Slack is connected and a channel is mapped, then alerts can deliver to that channel
- `INT-UC02` [P1] Admin registers a webhook for error events (INT-R03)
  - Given a project, when a resthook subscription is created for error events, then matching events are POSTed to the URL with a signature
- `INT-UC03` [P2] Admin links Vercel deployments to a project (INT-R04, INT-R02)
  - Given Vercel credentials configured on the workspace, when a project is mapped to a Vercel project, then deployment errors attribute to that project
- `INT-UC04` [P2] Team tracks service health per deployment (INT-R05, INT-R06)
  - Given a service linked to a deployment, when errors spike for that service, then its status shows error until resolved
- `INT-UC05` [P3] Admin disconnects an integration (INT-R10)
  - Given a connected integration, when admin disconnects it, then tokens are removed and future notifications stop while history remains

## dashboards (DSH) - Custom dashboards, saved segments and metric visualizations that let teams query and chart sessions, errors, logs, traces and metrics.
- **Dashboard**: id, projectId, name, layout, isDefault, metrics
- **DashboardMetric**: id, dashboardId, name, description, componentType, chartType, aggregator, thresholds, units, filters, groups
- **DashboardMetricFilter**: id, metricId, tag, op, value
- **SavedSegment**: id, projectId, name, entityType, params
- **Graph**: id, projectId, name, query, chartConfig
- **Visualization**: id, graphId, type, config
- `DSH-R01` A project can have multiple dashboards; one can be marked default and opened first.
- `DSH-R02` Dashboard metrics combine a chart type, aggregator function and optional unit, description and help article.
- `DSH-R03` Metric aggregators include count, count distinct, min, avg, percentiles p50/p90/p95/p99, max and sum.
- `DSH-R04` Metrics can define good, needs-improvement and poor value thresholds for visual health indicators.
- `DSH-R05` Metric filters match tags with operators such as equals and are grouped per dashboard metric.
- `DSH-R06` Saved segments store named query parameters scoped to a project and entity type (session, error, log, trace).
- `DSH-R07` Custom graphs store a query and chart configuration that renders arbitrary analytics over telemetry.
- `DSH-R08` Visualizations render graph results in configurable chart types inside dashboards.
- `DSH-R09` Dashboard and graph queries use the same filter language as alerts and search for consistency.
- `DSH-R10` Dashboard metrics can be grouped by attributes to produce breakdown series.

**Stories:**
- `DSH-UC01` [P1] Admin builds a dashboard for a project (DSH-R01, DSH-R02, DSH-R03)
  - Given a project, when admin creates a dashboard with a p95 latency metric chart, then the dashboard renders the metric over the selected range
- `DSH-UC02` [P1] Team saves a segment for repeated filtering (DSH-R06)
  - Given a filtered error list, when admin saves it as a segment named Checkout errors, then the segment reuses the same query params later
- `DSH-UC03` [P2] Admin adds health thresholds to a metric (DSH-R04, DSH-R05)
  - Given a latency metric, when thresholds are set and a filter on environment=prod is added, then the chart colors values by health band
- `DSH-UC04` [P2] Member creates a custom graph for ad-hoc analysis (DSH-R07, DSH-R08)
  - Given a query over session data, when member saves it as a graph with a line chart, then the visualization renders in their dashboard
- `DSH-UC05` [P3] Admin compares metrics grouped by service (DSH-R10)
  - Given a metric grouped by service name, when rendered, then separate series appear per service

## Non-functional
- `NF01` Ingestion accepts high-volume telemetry asynchronously through Kafka queues before persistence.
- `NF02` Session replay payloads may be compressed and moved to object storage, with only metadata kept in Postgres.
- `NF03` Per-product usage quotas and retention periods are enforced per workspace to bound storage cost.
- `NF04` Sampling rates and per-minute rate limits can be configured per project per product to control volume.
- `NF05` Replay data supports privacy modes (strict privacy, privacy setting, selective network recording) before storage.

## Assumptions (assumed, not confirmed)
- `A01` Assumed member role has read-only access and cannot mutate project or workspace settings.
- `A02` Assumed SDK authentication for ingestion uses the project secret plus the project verbose id.
- `A03` Assumed billing enforcement blocks ingestion when the workspace exceeds its paid quota.

## Constraints
- **team**: Highlight.io company engineering team (commercial open-core product)
- **deadline**: na: continuous product delivery, no fixed deadline
- **budget_monthly**: na: company-funded SaaS; self-hosted edition has no license fee
- **infra_allowed**: ['AWS ECS/Fargate task deployment (deploy/*.json)', 'Kafka', 'ClickHouse', 'PostgreSQL', 'S3-compatible object storage', 'React SPA frontend', 'Go backend services']
- **infra_forbidden**: ['sqlite-only persistence', 'single-process monolith without async workers']

## Technical plan
- **ingestion_api**: Go public GraphQL service receiving SDK telemetry
- **dashboard_api**: Go private GraphQL service for the authenticated dashboard
- **workers**: Go background workers consuming Kafka queues (sessions, errors, logs, traces, metrics)
- **streaming**: Kafka topics between ingestion API and workers (justified by NF01 and constraints.infra_allowed)
- **analytics_db**: ClickHouse for session/error/log/trace/metric analytics queries
- **primary_db**: PostgreSQL for projects, workspaces, auth, alerts and dashboards metadata
- **object_storage**: S3-compatible object storage for compressed replay payloads (NF02)
- **frontend**: React SPA dashboard
- **deployment**: AWS ECS/Fargate task definitions under deploy/ (constraints.infra_allowed)
- `D01` Buffer all SDK telemetry on Kafka topics before persistence.
  - because: Ingestion must absorb high-volume bursts without blocking SDKs (NF01, ING-R01, ING-R03); justified by NF01 and constraints.infra_allowed.
  - rejected: Synchronous write-through to ClickHouse/Postgres on the ingest request.
  - accepted_loss: End-to-end visibility is delayed by queue processing; workers must handle dedup and drops (ING-R12).
  - revisit_when: Kafka operational cost outweighs ingest volume for self-hosters.
- `D02` Split the API into a public ingestion graph and a private dashboard graph sharing the model package.
  - because: Ingestion is unauthenticated and high-volume while the dashboard is authenticated and query-heavy; separate schemas limit blast radius (AUT-R10).
  - rejected: Single GraphQL schema for both audiences.
  - accepted_loss: Two services to deploy and keep schema-compatible.
  - revisit_when: Federation or a unified schema becomes practical.
- `D03` Offload large replay payloads to object storage and keep only references in Postgres.
  - because: Replay blobs are large and rarely queried relationally (NF02, ING-R04).
  - rejected: Storing full replay payloads in Postgres.
  - accepted_loss: Replay reads require an object-storage fetch; payload moves are asynchronous.
  - revisit_when: Object storage costs or fetch latency dominate.
- `D04` Group errors by stack-trace fingerprint with optional embedding similarity.
  - because: Fingerprinting is deterministic and cheap; embeddings catch semantic duplicates when enabled per workspace (ERR-R01, ERR-R07, ERR-R08, WSK-R13).
  - rejected: Time-window-only grouping or LLM-based clustering for every error.
  - accepted_loss: Embedding matching adds model dependency and tuning (similarity threshold).
  - revisit_when: Grouping accuracy complaints outweigh embedding cost.
- `D05` Enforce billing quotas at ingestion time per workspace per product.
  - because: Metered usage must be bounded before storage cost is incurred (NF03, ING-R02, WSK-R06).
  - rejected: Post-hoc quota enforcement or soft deletion only.
  - accepted_loss: SDKs see quota errors during initialize; over-quota telemetry is dropped (SES-R04).
  - revisit_when: Usage-based pricing requires finer-grained metering.

## Data model
- **Alert**: id: string, projectId: ref Project, metricId: string, name: string, productType: enum, functionType: enum, functionColumn: string, query: string, groupByKey: string, disabled: bool, belowThreshold: bool, thresholdValue: float, thresholdWindow: int, thresholdCooldown: int, thresholdType: enum, thresholdCondition: enum, destinations: list
  - projectId -> Project (many-to-one)
  - alertId -> AlertDestination (one-to-many)
  - alertId -> AlertEvent (one-to-many)
- **AlertDestination**: id: string, alertId: ref Alert, destinationType: enum, typeId: string, typeName: string, authorization: json
  - alertId -> Alert (many-to-one)
- **ErrorAlert**: id: string, projectId: ref Project, query: string, countThreshold: int, thresholdWindow: int, frequency: enum, disabled: bool, excludedEnvironments: list, regexGroups: list
  - projectId -> Project (many-to-one)
- **SessionAlert**: id: string, projectId: ref Project, query: string, countThreshold: int, thresholdWindow: int, trackProperties: json, userProperties: json, excludeRules: json
  - projectId -> Project (many-to-one)
- **LogAlert**: id: string, projectId: ref Project, query: string, countThreshold: int, thresholdWindow: int, belowThreshold: bool
  - projectId -> Project (many-to-one)
- **AlertEvent**: id: string, alertId: ref Alert, targetId: string, sentAt: datetime
  - alertId -> Alert (many-to-one)
- **Admin**: id: string, email: string, name: string, firebaseUid: string, verified: bool, createdAt: datetime
  - adminId -> EmailOptOut (one-to-many)
  - adminId -> WorkspaceAdmin (one-to-many)
  - adminId -> WorkspaceAccessRequest (one-to-many)
  - adminId -> SessionComment (one-to-many)
  - adminId -> ErrorGroupActivityLog (one-to-many)
- **SSOClient**: id: string, clientId: string, workspaceId: ref Workspace, config: json
  - workspaceId -> Workspace (many-to-one)
- **OAuthClientStore**: id: string, clientId: string, clientSecret: string, redirectUris: list
- **OAuthOperation**: id: string, type: enum, args: json, sessionId: string
- **EmailOptOut**: id: string, adminId: ref Admin, category: enum
  - adminId -> Admin (many-to-one)
- **RegistrationData**: id: string, email: string, source: string, createdAt: datetime
- **Dashboard**: id: string, projectId: ref Project, name: string, layout: json, isDefault: bool, metrics: list
  - projectId -> Project (many-to-one)
  - dashboardId -> DashboardMetric (one-to-many)
- **DashboardMetric**: id: string, dashboardId: ref Dashboard, name: string, description: string, componentType: enum, chartType: enum, aggregator: enum, thresholds: json, units: string, filters: json, groups: list
  - dashboardId -> Dashboard (many-to-one)
  - metricId -> DashboardMetricFilter (one-to-many)
- **DashboardMetricFilter**: id: string, metricId: ref DashboardMetric, tag: string, op: enum, value: string
  - metricId -> DashboardMetric (many-to-one)
- **SavedSegment**: id: string, projectId: ref Project, name: string, entityType: enum, params: json
  - projectId -> Project (many-to-one)
- **Graph**: id: string, projectId: ref Project, name: string, query: string, chartConfig: json
  - projectId -> Project (many-to-one)
  - graphId -> Visualization (one-to-many)
- **Visualization**: id: string, graphId: ref Graph, type: enum, config: json
  - graphId -> Graph (many-to-one)
- **ErrorObject**: id: string, projectId: ref Project, sessionSecureId: string, event: string, type: string, url: string, source: string, stackTrace: string, timestamp: datetime, environment: string, serviceName: string, serviceVersion: string, fingerprint: string
  - projectId -> Project (many-to-one)
  - sessionSecureId -> Session (many-to-one)
  - fingerprint -> ErrorGroup (many-to-one)
- **ErrorGroup**: id: string, secureId: string, projectId: ref Project, event: string, type: string, stackTrace: string, mappedStackTrace: string, state: enum, snoozedUntil: datetime, environments: list, serviceName: string, isPublic: bool
  - projectId -> Project (many-to-one)
  - errorGroupId -> ErrorFingerprint (one-to-many)
  - errorGroupId -> ErrorGroupActivityLog (one-to-many)
- **ErrorFingerprint**: id: string, errorGroupId: ref ErrorGroup, fingerprint: string, score: float
  - errorGroupId -> ErrorGroup (many-to-one)
- **ErrorTag**: id: string, title: string, description: string, embedding: vector
- **ErrorGroupActivityLog**: id: string, errorGroupId: ref ErrorGroup, adminId: ref Admin, eventType: enum, eventData: json
  - errorGroupId -> ErrorGroup (many-to-one)
  - adminId -> Admin (many-to-one)
- **TelemetryPayload**: id: string, projectId: ref Project, sessionSecureId: string, type: enum, compressed: bool, storageKey: string, processedAt: datetime
  - projectId -> Project (many-to-one)
  - sessionSecureId -> Session (many-to-one)
- **ReplayEvent**: id: string, sessionId: ref Session, type: enum, timestamp: datetime, data: json
  - sessionId -> Session (many-to-one)
- **MetricPoint**: id: string, projectId: ref Project, sessionSecureId: string, name: string, value: float, timestamp: datetime, tags: json, traceId: string
  - projectId -> Project (many-to-one)
  - sessionSecureId -> Session (many-to-one)
- **LogRecord**: id: string, projectId: ref Project, sessionSecureId: string, body: string, level: enum, timestamp: datetime, traceId: string
  - projectId -> Project (many-to-one)
  - sessionSecureId -> Session (many-to-one)
- **ResthookSubscription**: id: string, projectId: ref Project, url: string, events: list, secret: string
  - projectId -> Project (many-to-one)
- **VercelIntegrationConfig**: id: string, workspaceId: ref Workspace, accessToken: string, teamId: string
  - workspaceId -> Workspace (many-to-one)
- **IntegrationProjectMapping**: id: string, integrationId: string, projectId: ref Project, externalId: string
  - projectId -> Project (many-to-one)
- **IntegrationWorkspaceMapping**: id: string, integrationId: string, workspaceId: ref Workspace, externalId: string
  - workspaceId -> Workspace (many-to-one)
- **SlackChannel**: id: string, workspaceId: ref Workspace, channelId: string, name: string, alertMapping: json
  - workspaceId -> Workspace (many-to-one)
- **Service**: id: string, projectId: ref Project, name: string, status: enum, githubRepoPath: string, processName: string, processVersion: string
  - projectId -> Project (many-to-one)
- **Project**: id: string, name: string, secret: string, workspaceId: ref Workspace, freeTier: bool, excludedUsers: list, errorFilters: json, errorJsonPaths: list, platforms: list, rageClickWindowSeconds: int, rageClickRadiusPixels: int, rageClickCount: int, filterChromeExtension: bool
  - workspaceId -> Workspace (many-to-one)
  - projectId -> ProjectFilterSettings (one-to-one)
  - projectId -> ProjectClientSamplingSettings (one-to-many)
  - projectId -> SetupEvent (one-to-many)
  - projectId -> Session (one-to-many)
  - projectId -> ErrorGroup (one-to-many)
  - projectId -> Dashboard (one-to-many)
  - projectId -> SavedSegment (one-to-many)
  - projectId -> Graph (one-to-many)
  - projectId -> Alert (one-to-many)
  - projectId -> ResthookSubscription (one-to-many)
  - projectId -> Service (one-to-many)
- **ProjectFilterSettings**: id: string, projectId: ref Project, sessionSamplingRate: float, errorSamplingRate: float, logSamplingRate: float, traceSamplingRate: float, metricSamplingRate: float, perMinuteRateLimits: json, exclusionQueries: list, autoResolveStaleErrorsDayInterval: int, filterSessionsWithoutError: bool
  - projectId -> Project (many-to-one)
- **ProjectClientSamplingSettings**: id: string, projectId: ref Project, spanSamplingConfigs: json, logSamplingConfigs: json
  - projectId -> Project (many-to-one)
- **SetupEvent**: id: string, projectId: ref Project, type: enum, createdAt: datetime
  - projectId -> Project (many-to-one)
- **Session**: id: string, secureId: string, projectId: ref Project, clientId: string, identified: bool, identifier: string, email: string, ip: string, city: string, country: string, browserName: string, osName: string, length: int, activeLength: int, hasErrors: bool, hasRageClicks: bool, hasComments: bool, viewed: bool, starred: bool, isPublic: bool, withinBillingQuota: bool, excluded: bool, excludedReason: string, privacySetting: enum, eventCounts: json, pagesVisited: int
  - projectId -> Project (many-to-one)
  - sessionId -> ReplayEvent (one-to-many)
  - sessionId -> SessionComment (one-to-many)
  - sessionId -> SessionExport (one-to-many)
  - sessionId -> SessionInsight (one-to-many)
- **SessionComment**: id: string, sessionId: ref Session, adminId: ref Admin, type: enum, body: string, createdAt: datetime
  - sessionId -> Session (many-to-one)
  - adminId -> Admin (many-to-one)
  - commentId -> CommentReply (one-to-many)
- **CommentReply**: id: string, commentId: ref SessionComment, authorId: string, body: string
  - commentId -> SessionComment (many-to-one)
- **SessionExport**: id: string, sessionId: ref Session, type: enum, url: string, error: string, targetEmails: list
  - sessionId -> Session (many-to-one)
- **SessionInsight**: id: string, sessionId: ref Session, insight: string
  - sessionId -> Session (many-to-one)
- **Organization**: id: string, name: string, billingEmail: string, admins: list, trialEndDate: datetime, planTier: enum, monthlySessionLimit: int
- **Workspace**: id: string, name: string, admins: list, projects: list, planTier: enum, retentionPeriod: int, errorsRetentionPeriod: int, logsRetentionPeriod: int, tracesRetentionPeriod: int, metricsRetentionPeriod: int, monthlyLimits: json, maxCostCents: int, trialEndDate: datetime, allowMeterOverage: bool, stripeCustomerId: string, enableBillingLimits: bool
  - workspaceId -> Project (one-to-many)
  - workspaceId -> WorkspaceAdmin (one-to-many)
  - workspaceId -> WorkspaceInviteLink (one-to-many)
  - workspaceId -> AllWorkspaceSettings (one-to-one)
  - workspaceId -> SSOClient (one-to-many)
  - workspaceId -> SlackChannel (one-to-many)
  - workspaceId -> VercelIntegrationConfig (one-to-many)
  - workspaceId -> IntegrationWorkspaceMapping (one-to-many)
- **WorkspaceAdmin**: adminId: ref Admin, workspaceId: ref Workspace, role: enum, projectIds: list
  - adminId -> Admin (many-to-one)
  - workspaceId -> Workspace (many-to-one)
- **WorkspaceInviteLink**: id: string, workspaceId: ref Workspace, inviteeEmail: string, inviteeRole: enum, expirationDate: datetime, secret: string, projectIds: list
  - workspaceId -> Workspace (many-to-one)
- **WorkspaceAccessRequest**: id: string, adminId: ref Admin, lastRequestedWorkspace: string
  - adminId -> Admin (many-to-one)
- **AllWorkspaceSettings**: id: string, workspaceId: ref Workspace, aiApplication: bool, aiInsights: bool, aiQueryBuilder: bool, errorEmbeddingsGroup: bool, enableBillingLimits: bool
  - workspaceId -> Workspace (many-to-one)

## Contracts
- Contract `sdk-ingestion` [http] Highlight SDK -> ingest (I, N, G, -, R, 0, 1, ,,  , I, N, G, -, R, 0, 2, ,,  , I, N, G, -, R, 0, 5, ,,  , I, N, G, -, R, 0, 7, ,,  , I, N, G, -, R, 0, 9, ,,  , I, N, G, -, R, 1, 0, ,,  , I, N, G, -, R, 1, 1)
  - idempotency: initialize_session returns client sampling config; beacon flag cleared by next non-beacon payload (ING-R07, ING-R11)
- Contract `telemetry-pipeline` [queue] ingest -> sessions -> errors -> integrations (I, N, G, -, R, 0, 3, ,,  , I, N, G, -, R, 0, 4, ,,  , I, N, G, -, R, 0, 6, ,,  , I, N, G, -, R, 0, 8, ,,  , I, N, G, -, R, 1, 2, ,,  , I, N, G, -, R, 1, 3, ,,  , I, N, G, -, R, 1, 4)
  - idempotency: payloads carry type and session references; dropped before persistence when excluded (ING-R12, ING-R13)
  - on_failure: large payloads spill to object storage keeping only a reference (ING-R04, NF02)
- Contract `error-grouping` [job] ingest -> errors (E, R, R, -, R, 0, 1, ,,  , E, R, R, -, R, 0, 2, ,,  , E, R, R, -, R, 0, 6, ,,  , E, R, R, -, R, 0, 7, ,,  , E, R, R, -, R, 0, 8, ,,  , E, R, R, -, R, 1, 1, ,,  , E, R, R, -, R, 1, 3)
  - idempotency: each error matched to a group by fingerprint or embedding before creating a new group (ERR-R01, ERR-R02)
  - on_failure: errors without session still ingest by service/environment (ING-R05)
- Contract `alert-dispatch` [job] alerts -> Slack -> Discord -> Microsoft Teams -> webhook endpoints -> SMTP mail service (A, L, T, -, R, 0, 2, ,,  , A, L, T, -, R, 0, 4, ,,  , A, L, T, -, R, 0, 5, ,,  , A, L, T, -, R, 0, 6, ,,  , A, L, T, -, R, 0, 7, ,,  , A, L, T, -, R, 0, 8, ,,  , A, L, T, -, R, 0, 9, ,,  , A, L, T, -, R, 1, 0)
  - idempotency: cooldown prevents notification spam; each firing records an alert event (ALT-R04, ALT-R09)
  - on_failure: disabled alerts stop evaluating; failed sends surface as alert events (ALT-R10)
- Contract `resthook-events` [event] integrations -> webhook endpoints (I, N, T, -, R, 0, 3, ,,  , I, N, T, -, R, 0, 9, ,,  , I, N, T, -, R, 1, 0)
  - idempotency: subscriptions register per project for configured event types with a signing secret (INT-R03)
  - on_failure: disconnecting an integration removes tokens without deleting telemetry (INT-R10)
- Contract `session-export` [job] sessions -> SMTP mail service (S, E, S, -, R, 0, 7)
  - idempotency: export stores a URL or error on the SessionExport record (SES-R07)
  - on_failure: export record keeps error field for retry/inspection (SES-R07)
- Contract `stripe-billing` [http] Stripe -> workspaces (W, S, K, -, R, 0, 6, ,,  , W, S, K, -, R, 0, 7, ,,  , W, S, K, -, R, 0, 8, ,,  , W, S, K, -, R, 0, 9, ,,  , W, S, K, -, R, 1, 2, ,,  , I, N, T, -, R, 0, 7)
  - idempotency: stripe customer id links usage meters to billing; invalid billing blocks metered products (WSK-R08, INT-R07)
- Contract `dashboard-analytics` [http] dashboards -> ClickHouse (D, S, H, -, R, 0, 1, ,,  , D, S, H, -, R, 0, 6, ,,  , D, S, H, -, R, 0, 7, ,,  , D, S, H, -, R, 0, 8, ,,  , D, S, H, -, R, 0, 9, ,,  , D, S, H, -, R, 1, 0)
  - idempotency: dashboards, alerts and search share one filter language (DSH-R09, ALT-R12)
- Contract `admin-auth` [http] auth -> Firebase -> SSO identity provider (A, U, T, -, R, 0, 1, ,,  , A, U, T, -, R, 0, 2, ,,  , A, U, T, -, R, 0, 3, ,,  , A, U, T, -, R, 0, 4, ,,  , A, U, T, -, R, 0, 5, ,,  , A, U, T, -, R, 0, 6, ,,  , A, U, T, -, R, 1, 0)
  - idempotency: provider session tokens exchanged once for a dashboard session; unverified platform emails rejected (AUT-R02, AUT-R03, AUT-R06)
- Contract `vercel-integration` [http] Vercel -> integrations (I, N, T, -, R, 0, 4, ,,  , I, N, T, -, R, 0, 9)
  - idempotency: access token and team id stored server-side, never exposed via public API (INT-R04, INT-R09)

---
Gate status: OK
