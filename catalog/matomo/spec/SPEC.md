# Spec (generated; do not edit)

**Matomo is a self-hostable web analytics platform that tracks visits and actions on measured websites, archives them into queryable reports and serves them through a reporting API and dashboards.**  (size L)

**Users:** superuser: Instance administrator with full access to all sites, users and settings; admin: User with admin access to one or more sites who can edit settings and manage reports; writer: User with write access who can manage some site content but not settings; viewer: User with view-only access to reports of assigned sites; anonymous: Unauthenticated visitor who can view public reports if granted view access; tracker: External website or app sending tracking hits to the tracker endpoint

**Scope:** Site (website) model, settings, timezones and access checks; Tracker request handling, visit recognition and action recording; Goals and ecommerce conversions with revenue; Cron archiving of raw logs into period archives and invalidation; Saved segments and segment-based archiving; Users, per-site access levels, API tokens and two-factor auth; Privacy controls: IP anonymization, Do Not Track, consent, data subject export/delete; Reporting API, dashboards, widgets and scheduled email reports

**Out of scope:** Tag Manager containers, triggers and tags internals; Marketplace plugin installation and paid features; Mobile app SDKs and log analytics tables; Heatmaps and session recording plugins; Full UI implementation details (Vue/Twig templates)

## sites (STE) - Websites (measurables) are the unit of measurement; each site has URLs, timezone, currency, ecommerce settings and its own tracking and privacy configuration.
- **Site**: id, name, mainUrl, timezone, currency, ecommerce, sitesearch, excludedIps, excludedQueryParameters, excludedUserAgents, excludedReferrers, type, group
- **Goal**: id, idsite, name, matchAttribute, patternType, pattern, caseSensitive
- **MeasurableSettings**: idsite, settingName, settingValue
- `STE-R01` Every tracked hit and report is scoped to a site id; access to a site is checked before any data is returned.
- `STE-R02` Creating or deleting a site requires superuser access; updating settings requires admin access on that site.
- `STE-R03` Each site has a timezone used for report periods, scheduled reports and "today" calculations.
- `STE-R04` Sites can be ecommerce-enabled, which activates order and item tracking for that site.
- `STE-R05` A site can exclude specific IP addresses, query parameters, user agents, referrers and URLs from tracking.
- `STE-R06` Sites can enable site search tracking with defined search keyword and category parameters.
- `STE-R07` Custom dimensions and variables extend the default set of tracked dimensions per site.
- `STE-R08` Site settings are stored as typed key-value pairs readable through the API.
- `STE-R09` Sites can be grouped so reports aggregate across multiple sites.
- `STE-R10` The anonymous user can be granted view access to a site for public dashboards.

**Stories:**
- `STE-UC01` [P1] Superuser creates a website to track (STE-R01, STE-R02, STE-R03)
  - Given a superuser, when a site is added with name, URL and timezone, then tracking hits for that site id are accepted
- `STE-UC02` [P1] Admin configures ecommerce on a site (STE-R04)
  - Given an ecommerce-enabled site, when an order tracking hit arrives, then the order is recorded with revenue
- `STE-UC03` [P2] Admin excludes internal traffic by IP (STE-R05)
  - Given an excluded IP configured on the site, when a hit arrives from that IP, then the visit is not recorded
- `STE-UC04` [P3] Viewer sees reports only for assigned sites (STE-R01, STE-R10)
  - Given a viewer with access to site 1 only, when requesting site 2 data, then access is denied

## tracking (TRK) - The tracker endpoint receives hits from websites, recognizes visitors, records visits and actions, and excludes bots, prefetches and configured traffic.
- **Visit**: id, idsite, idvisitor, visitIp, visitLastActionTime, refererUrl, userId, customVariables
- **Action**: id, idvisit, idsite, idaction, serverTime, url, type
- **VisitAction**: idlinkva, idvisit, idaction, idsite, serverTime, customDimension
- **Visitor**: idvisitor, fingerprint, firstVisit, lastVisit
- States Visit: open -> closed (after visit timeout) -> archived
- `TRK-R01` A tracking request carries a site id and is rejected or ignored when the site does not exist or tracking is disabled.
- `TRK-R02` The tracker writes raw hits to log tables (visits, actions, conversions, links) synchronously during the request.
- `TRK-R03` A visit is recognized by visitor cookie or fingerprint fallback and linked to subsequent actions within the visit timeout.
- `TRK-R04` Search engine bots and known crawlers are detected and their hits excluded from statistics.
- `TRK-R05` Prefetch requests are detected and excluded because they are not real visits.
- `TRK-R06` Requests can be excluded by configured IP, user agent, URL, query parameter or referrer spam lists.
- `TRK-R07` The ignore cookie set by the opt-out mechanism excludes subsequent visits of that browser.
- `TRK-R08` Do Not Track headers exclude the visit when server-side DNT support is enabled.
- `TRK-R09` A force-record parameter can override exclusion checks for specific requests when enabled.
- `TRK-R10` Bulk tracking requests can submit multiple visits in one POST authenticated by token auth.
- `TRK-R11` Visit recognition computes a fingerprint from user agent, IP prefix, language and plugins when cookies are unavailable.
- `TRK-R12` Custom variables and dimensions attached to hits are stored on the visit or action.
- `TRK-R13` Download, outlink, site search and event actions are classified by URL patterns and recorded as typed actions.
- `TRK-R14` Ecommerce order hits record revenue, items, categories and quantities against the order id.

**Stories:**
- `TRK-UC01` [P1] Website records a page view (TRK-R01, TRK-R02, TRK-R03)
  - Given a valid site id, when a pageview hit arrives, then a visit row and action row are written to the log tables
- `TRK-UC02` [P1] Bot traffic is filtered out (TRK-R04, TRK-R05, TRK-R06)
  - Given a request from a known crawler or prefetch, when the hit arrives, then it is excluded and not counted
- `TRK-UC03` [P1] Visitor with cookies disabled still tracked via fingerprint (TRK-R11)
  - Given a browser without cookies, when multiple hits arrive, then they are grouped into one visit by fingerprint
- `TRK-UC04` [P2] Admin excludes internal office traffic (TRK-R06, TRK-R09)
  - Given an excluded IP on the site, when office staff browse, then their visits are not recorded
- `TRK-UC05` [P2] Bulk import of historical visits (TRK-R10)
  - Given a token-authenticated bulk POST, when multiple visits are submitted, then each is tracked in the request

## goals (GOA) - Goals and ecommerce conversions are defined per site with pattern matching rules and recorded against visits with optional revenue.
- **Goal**: id, idsite, name, matchAttribute, patternType, pattern, caseSensitive, revenue, allowMultipleConversionsPerVisit
- **Conversion**: idvisit, idsite, idgoal, revenue, items, timestamp, url
- **EcommerceOrder**: idorder, idsite, revenue, subtotal, tax, shipping, items, customerEmail
- `GOA-R01` A goal is scoped to a site and matches on an attribute such as page URL, page title, event action, event category, event name, file download or visit duration.
- `GOA-R02` Goal patterns support three match types: contains, exact and regex, each with a case sensitivity flag.
- `GOA-R03` URL-based goals match against the action URL; the pattern type decides substring, full equality or regular expression matching.
- `GOA-R04` A visit duration goal uses the greater_than pattern type comparing minutes against the configured threshold.
- `GOA-R05` Manual goals are triggered by an idgoal parameter on the tracking request, including the special order (0) and cart (-1) ids.
- `GOA-R06` Ecommerce requires the site to be ecommerce-enabled; order hits record revenue, tax, shipping, items with sku, name, category, price and quantity.
- `GOA-R07` Revenue is stored with precision of 2 decimal places and bounded by a maximum allowed value.
- `GOA-R08` An order can contain at most 5 product categories in its item metadata.
- `GOA-R09` Goals can allow or forbid multiple conversions per visit per goal.
- `GOA-R10` Conversions are stored in the log conversion table linked to the visit and attributed to the matched goal.
- `GOA-R11` Abandoned cart reporting uses the cart goal id to compare carts against completed orders.

**Stories:**
- `GOA-UC01` [P1] Admin defines a "thank you" page goal (GOA-R01, GOA-R02, GOA-R03)
  - Given a goal matching URL contains /thank-you, when a visit reaches that page, then a conversion is recorded for the goal
- `GOA-UC02` [P1] Store records an ecommerce order (GOA-R06, GOA-R07)
  - Given an ecommerce-enabled site, when an order hit arrives with revenue and items, then the order is stored with item details
- `GOA-UC03` [P2] Admin tracks visit duration conversions (GOA-R04)
  - Given a goal on visit_duration greater_than 5, when a visit exceeds 5 minutes, then a conversion is recorded
- `GOA-UC04` [P2] Marketing fires a manual conversion from a campaign (GOA-R05)
  - Given a tracking request with idgoal set, when the hit is processed, then the specified goal converts regardless of URL pattern
- `GOA-UC05` [P3] Admin reviews abandoned carts (GOA-R11, GOA-R08)
  - Given cart and order goals tracked, when reports run, then carts without matching orders appear as abandoned

## archiving (ARC) - Cron archiving aggregates raw log tables into period archives (day, week, month, year) per site and segment, with invalidation and purging of old data.
- **Archive**: idsite, period, date1, date2, name, blob
- **ArchiveInvalidation**: idsite, period, date, report, segment
- **ArchiveState**: idsite, period, date, status
- **DataTable**: metadata, rows, serializedBlob
- States ArchiveInvalidation: pending -> processed | failed
- States Archive: missing -> invalidated -> rebuilt
- `ARC-R01` Reports are pre-aggregated into archives per site, period (day, week, month, year) and segment; queries read archives instead of raw logs.
- `ARC-R02` New tracking data invalidates the affected archives so they are rebuilt on next archiving run.
- `ARC-R03` Cron archiving can run for all sites, a subset of sites, or a single site and processes periods in chronological order.
- `ARC-R04` Archiving uses chunked loading and loader locks so large log tables do not exhaust memory.
- `ARC-R05` Each plugin contributes archivers that build its reports; archiver exceptions are collected without aborting the whole run.
- `ARC-R06` Segmented archives are computed separately per segment definition for sites with segment archiving enabled.
- `ARC-R07` Archive purging deletes archives older than the configured archive retention while raw data follows its own retention.
- `ARC-R08` Invalidated archives can be listed and selectively rebuilt via API.
- `ARC-R09` Archive blobs are serialized DataTables stored in dedicated archive tables keyed by site, period, date and report name.
- `ARC-R10` Browser-triggered archiving can compute archives on demand with a time limit when cron has not run.
- `ARC-R11` The archiving status per site and period is tracked so invalid or incomplete archives are detectable.

**Stories:**
- `ARC-UC01` [P1] Cron job archives yesterday's data for all sites (ARC-R01, ARC-R02, ARC-R03)
  - Given new hits for site 1 today, when cron archiving runs, then day archives for affected periods are rebuilt
- `ARC-UC02` [P1] Admin invalidates archives after fixing tracking (ARC-R08, ARC-R02)
  - Given incorrect data was tracked, when archives are invalidated for the date range, then next run rebuilds them from raw logs
- `ARC-UC03` [P2] Large site archives without memory issues (ARC-R04)
  - Given a site with millions of actions, when archiving runs, then records are processed in chunks under loader locks
- `ARC-UC04` [P2] Old archives are purged per retention (ARC-R07)
  - Given archives older than retention, when purge runs, then those blobs are deleted while recent archives remain
- `ARC-UC05` [P3] Report requested before cron finishes (ARC-R10)
  - Given archives missing for today, when a report is requested, then archiving is triggered on demand within limits

## segments (SEG) - Segments are reusable filter definitions over visit and action dimensions that scope reports and trigger segment-specific archiving.
- **Segment**: idsegment, name, definition, login, enableAllUsers, enableOnlyIdsite, deleted
- **SegmentArchive**: idsite, period, date, name
- States Segment: active -> deleted (soft delete keeps idsegment)
- `SEG-R01` A segment definition is a boolean expression over dimension operators (==, !=, >, <, like, notLike, etc.) combined with AND/OR.
- `SEG-R02` Segments are scoped per site or enabled for all sites the creator can access.
- `SEG-R03` Segment names are unique per user across the instance.
- `SEG-R04` Deleting a segment soft-deletes it so idsegment values in archives remain interpretable.
- `SEG-R05` Reports and the API accept a segment parameter that filters the underlying data before aggregation.
- `SEG-R06` Sites can enable segment archiving so archives are precomputed per segment for fast queries.
- `SEG-R07` There is a per-site limit on the number of segments that can be auto-archived.
- `SEG-R08` Segments can be shared with other users who have access to the same site.
- `SEG-R09` Segment definitions are validated against known dimension and operator names before saving.
- `SEG-R10` The segment editor UI builds definitions but the same segment string works through the API and tracking.

**Stories:**
- `SEG-UC01` [P1] Admin creates a segment for mobile visitors (SEG-R01, SEG-R02, SEG-R09)
  - Given a site, when admin saves a segment 'deviceType==mobile', then reports can be filtered by it
- `SEG-UC02` [P1] Viewer applies a saved segment to a report (SEG-R05, SEG-R08)
  - Given a shared segment, when a viewer requests a report with that segment, then only matching visits are aggregated
- `SEG-UC03` [P2] Site enables auto-archiving for key segments (SEG-R06, SEG-R07)
  - Given segment archiving enabled, when cron runs, then archives exist per segment up to the site limit
- `SEG-UC04` [P3] Admin deletes an obsolete segment (SEG-R04)
  - Given an existing segment, when deleted, then it disappears from pickers but historical archives stay valid

## users (USR) - Users authenticate to the dashboard and reporting API with per-site access levels, API tokens and optional two-factor authentication.
- **User**: login, password, email, alias, superuserAccess, twoFactorAuthEnabled
- **Access**: login, idsite, access
- **ApiToken**: tokenAuth, login, description, createdAt, expiry
- `USR-R01` Access levels per site are ordered noaccess, view, write, admin; superuser is a global flag bypassing per-site checks.
- `USR-R02` A user's effective access is the highest of their superuser flag or the highest per-site access row.
- `USR-R03` Only superusers can create or delete users and grant access on arbitrary sites.
- `USR-R04` Non-superusers can only see and manage users that share at least one site with them.
- `USR-R05` API tokens authenticate reporting API calls and can be scoped to specific sites and access levels.
- `USR-R06` Token auth can be anonymous-scoped, allowing unauthenticated-style access limited to granted sites.
- `USR-R07` Two-factor authentication can be enforced or optional per user via TOTP.
- `USR-R08` Passwords are stored hashed and login attempts go through the auth layer, not the API.
- `USR-R09` A user can hold different access levels on different sites simultaneously.
- `USR-R10` The anonymous pseudo-user can be granted view access to sites for public reporting.
- `USR-R11` User listings and role queries respect the caller's own access scope.

**Stories:**
- `USR-UC01` [P1] Superuser creates a user with view access to one site (USR-R01, USR-R03, USR-R09)
  - Given a superuser, when a user is created with view access on site 1 only, then they see reports only for site 1
- `USR-UC02` [P1] Admin generates an API token for reporting (USR-R05, USR-R06)
  - Given a user, when an API token is created scoped to sites, then API calls with that token return only those sites' data
- `USR-UC03` [P2] Admin manages users limited to their sites (USR-R04)
  - Given a non-superuser admin, when listing users, then only users sharing accessible sites appear
- `USR-UC04` [P2] User enables two-factor authentication (USR-R07)
  - Given a user, when 2FA is enabled with a TOTP secret, then login requires the second factor
- `USR-UC05` [P3] Public dashboard without login (USR-R10)
  - Given anonymous view access granted, when an unauthenticated visitor opens the dashboard, then public widgets render

## privacy (PRV) - Privacy controls govern IP and referrer anonymization, Do Not Track, consent-aware tracking, opt-out and GDPR data subject export, deletion and anonymization.
- **PrivacySettings**: idsite, anonymizeIpEnabled, ipMaskLength, anonymizeOrder, doNotTrackEnabled, consentAwareEnabled, deleteDataSubjects
- **DataSubjectVisit**: idsite, visitIds, matchedBySegment
- **LogDataAnonymization**: idlinkva, visitIds, columnsAnonymized
- States DataSubjectVisit: found -> exported | deleted | anonymized
- `PRV-R01` IP anonymization can be enabled per site with a configurable mask length that resets the least significant octets before storage.
- `PRV-R02` Anonymization order controls whether the IP is masked before or after geolocation lookup.
- `PRV-R03` Do Not Track header checking can be activated or deactivated globally and excludes visits when the header is present.
- `PRV-R04` Consent-aware analytics requires visitor consent before tracking certain data, configurable per site.
- `PRV-R05` Referrer URLs can be anonymized by stripping query parameters before storage.
- `PRV-R06` Data subjects can be found by segment per site and their visits exported or deleted through the privacy API.
- `PRV-R07` Deleting a data subject removes their visit data across log and archive tables and invalidates affected archives.
- `PRV-R08` Raw data anonymization masks selected columns of link visit actions for matched visits without deleting rows.
- `PRV-R09` Scheduled deletion of raw logs, reports and scheduled report data can be configured per site.
- `PRV-R10` The opt-out iframe/js sets an ignore cookie that excludes the visitor from future tracking.
- `PRV-R11` Visit columns available for anonymization are enumerated so admins choose which fields to mask.
- `PRV-R12` Compliance policies per site track GDPR-oriented settings status.

**Stories:**
- `PRV-UC01` [P1] Admin enables IP anonymization (PRV-R01, PRV-R02)
  - Given a site, when IP anonymization is enabled with mask length 2, then stored visit IPs have the last octets zeroed
- `PRV-UC02` [P1] Visitor exercises right to erasure (PRV-R06, PRV-R07)
  - Given a data subject found by segment, when delete is requested, then their visits are removed and archives invalidated
- `PRV-UC03` [P2] Site requires consent before tracking (PRV-R04)
  - Given consent-aware analytics enabled, when a visitor has not consented, then tracking respects the consent state
- `PRV-UC04` [P2] Admin anonymizes raw action data instead of deleting (PRV-R08, PRV-R11)
  - Given matched visits, when anonymize is run on selected columns, then those fields are masked while rows remain
- `PRV-UC05` [P3] End user opts out via the privacy page (PRV-R10, PRV-R03)
  - Given the opt-out page, when the user confirms, then an ignore cookie excludes their future visits

## reports (RPT) - The reporting layer exposes metadata-driven APIs, dashboards with widgets, evolution graphs and scheduled email reports built on archives.
- **Report**: module, action, parameters, documentation
- **Widget**: idwidget, dashboard, module, action, parameters
- **ScheduledReport**: idreport, description, period, hour, reportType, evolutionPeriod, displayFormat, parameters
- **EvolutionGraph**: idsite, period, date, report
- States ScheduledReport: active -> paused | deleted
- `RPT-R01` Every report is identified by module and action and exposes typed parameters with documented metadata via API.get.
- `RPT-R02` Report queries enforce the caller's access level per site before returning archive data.
- `RPT-R03` Reports support period (day, week, month, year, range) and date parameters resolved in the site's timezone.
- `RPT-R04` The segment parameter filters report data for both archived and ad-hoc queries.
- `RPT-R05` Dashboards contain widgets that each render a module/action report with stored parameters.
- `RPT-R06` Scheduled reports are sent weekly or monthly on the site's local calendar at a saved UTC hour.
- `RPT-R07` Scheduled reports support formats such as HTML, PDF, CSV, TSV, XML, RSS and evolution graphs by email.
- `RPT-R08` Report evolution graphs render metric trends over a configurable number of prior periods.
- `RPT-R09` API responses can be formatted as JSON, XML, CSV, TSV, PHP or HTML.
- `RPT-R10` Report metadata (dimensions, metrics, columns) is discoverable so clients can render generically.
- `RPT-R11` Live visitor reports query raw recent data instead of archives for near-real-time counts.
- `RPT-R12` Row evolution and metadata APIs expose per-row trends for table reports.

**Stories:**
- `RPT-UC01` [P1] Viewer requests a report via the API (RPT-R01, RPT-R02, RPT-R03)
  - Given a viewer token, when API.getProcessedReport is called for a site they can view, then archive data is returned
- `RPT-UC02` [P1] Admin schedules a weekly email report (RPT-R06, RPT-R07)
  - Given a scheduled report weekly on Mondays, when the cron runs, then an email with the report is sent to recipients
- `RPT-UC03` [P2] Team builds a dashboard of widgets (RPT-R05, RPT-R10)
  - Given a dashboard, when widgets for visits summary and goals are added, then each renders its report with saved parameters
- `RPT-UC04` [P2] Analyst compares periods with evolution graphs (RPT-R08, RPT-R04)
  - Given a metric report, when evolution is requested over 12 periods with a segment, then trends per period are returned
- `RPT-UC05` [P3] Ops checks live visitors right now (RPT-R11)
  - Given recent tracking hits, when the Live plugin queries, then current visitor counts are returned without waiting for archives

## Non-functional
- `NF01` Tracking requests must stay fast and avoid per-request database queries or remote calls.
- `NF02` Archiving aggregates high-volume log tables and must avoid N+1 queries and unbounded memory.
- `NF03` Raw log tables (log_visit, log_link_visit_action) are large and schema changes need migration strategy.
- `NF04` Every API method enforces access checks server-side per site before returning data.

## Assumptions (assumed, not confirmed)
- `A01` Assumed access levels are ordered noaccess < view < write < admin < superuser with superuser bypassing per-site checks.
- `A02` Assumed reports are served from pre-aggregated archives, not raw logs, for performance.
- `A03` Assumed the tracker accepts hits synchronously and queue-based tracking is optional.

## Constraints
- **team**: na: small core team with a large plugin contributor community
- **deadline**: na: continuous upstream development with monthly releases
- **budget_monthly**: na: self-hosted open-source project without dedicated infrastructure budget
- **infra_allowed**: ['PHP-FPM application server', 'MySQL/MariaDB database', 'Redis as optional cache backend', 'cron workers for archiving', 'SMTP relay for scheduled reports']
- **infra_forbidden**: ['Elasticsearch as a hard dependency', 'Kafka as a message bus', 'Kubernetes as a hard runtime requirement']

## Technical plan
- **backend**: PHP monolith (Matomo core plus plugins) serving tracker, API and UI
- **database**: MySQL/MariaDB with raw log_* tables and archive tables holding serialized DataTable blobs
- **tracker**: matomo.php/piwik.php tracking endpoint writing raw log tables synchronously during the request
- **archiving**: cron core:archive aggregating log tables into period archives per site and segment
- **cache**: optional Redis or file-based cache; no hard broker dependency
- **frontend**: Vue.js components and Twig templates served by the same PHP app
- **api**: token-authenticated Reporting API (module/action methods) over HTTP
- `D01` Raw hits are written synchronously to log tables during tracking, and reports are pre-aggregated into archive blobs by cron.
  - because: TRK-R02 and NF01 keep tracking fast while ARC-R01 and RPT-R02 serve report queries from archives instead of raw logs.
  - rejected: Aggregating reports directly over raw log tables on every query.
  - accepted_loss: Report data lags until the next archiving run; ad-hoc queries can be slower.
  - revisit_when: Near-real-time reporting becomes a hard requirement.
- `D02` Archive blobs are serialized DataTables stored in dedicated archive tables keyed by site, period, date and report name.
  - because: ARC-R09 fixes the storage shape so report plugins share one blob mechanism.
  - rejected: Normalized fact tables per report metric.
  - accepted_loss: The blob format couples storage to PHP serialization.
  - revisit_when: Cross-language analytics consumers require open table formats.
- `D03` Segments are boolean filter definitions over dimensions evaluated at query and archive time.
  - because: SEG-R01 keeps one definition working identically in the API, tracking and segment archiving.
  - rejected: Materializing membership rows for every segment up front.
  - accepted_loss: Auto-archived segments multiply archive cardinality, bounded by SEG-R07.
  - revisit_when: Segment count or complexity outgrows pre-aggregation.
- `D04` The tracker is a separate lightweight endpoint that also accepts token-authenticated bulk hits.
  - because: TRK-R10 bulk tracking needs an ingest path that does not load the full reporting stack.
  - rejected: Routing all tracking through the UI request stack.
  - accepted_loss: Two request paths must be secured and rate-limited.
  - revisit_when: Ingest volume demands a dedicated collector service.

## Data model
- **Site**: id, name, mainUrl, timezone, currency, ecommerce, sitesearch, excludedIps, excludedQueryParameters, excludedUserAgents, excludedReferrers, type, group
- **Goal**: id, idsite, name, matchAttribute, patternType, pattern, caseSensitive, revenue, allowMultipleConversionsPerVisit
  - idsite -> Site (many-to-one)
- **MeasurableSettings**: idsite, settingName, settingValue
  - idsite -> Site (many-to-one)
- **Visit**: id, idsite, idvisitor, visitIp, visitLastActionTime, refererUrl, userId, customVariables
  - idsite -> Site (many-to-one)
- **Action**: id, idvisit, idsite, idaction, serverTime, url, type
  - idvisit -> Visit (many-to-one)
  - idsite -> Site (many-to-one)
- **VisitAction**: idlinkva, idvisit, idaction, idsite, serverTime, customDimension
  - idvisit -> Visit (many-to-one)
  - idsite -> Site (many-to-one)
- **Visitor**: idvisitor, fingerprint, firstVisit, lastVisit
- **Archive**: idsite, period, date1, date2, name, blob
  - idsite -> Site (many-to-one)
- **ArchiveInvalidation**: idsite, period, date, report, segment
  - idsite -> Site (many-to-one)
- **ArchiveState**: idsite, period, date, status
  - idsite -> Site (many-to-one)
- **DataTable**: metadata, rows, serializedBlob
- **Conversion**: idvisit, idsite, idgoal, revenue, items, timestamp, url
  - idsite -> Site (many-to-one)
  - idgoal -> Goal (many-to-one)
  - idvisit -> Visit (many-to-one)
- **EcommerceOrder**: idorder, idsite, revenue, subtotal, tax, shipping, items, customerEmail
  - idsite -> Site (many-to-one)
- **PrivacySettings**: idsite, anonymizeIpEnabled, ipMaskLength, anonymizeOrder, doNotTrackEnabled, consentAwareEnabled, deleteDataSubjects
  - idsite -> Site (many-to-one)
- **DataSubjectVisit**: idsite, visitIds, matchedBySegment
  - idsite -> Site (many-to-one)
- **LogDataAnonymization**: idlinkva, visitIds, columnsAnonymized
  - idlinkva -> VisitAction (many-to-one)
- **Report**: module, action, parameters, documentation
- **Widget**: idwidget, dashboard, module, action, parameters
- **ScheduledReport**: idreport, description, period, hour, reportType, evolutionPeriod, displayFormat, parameters
- **EvolutionGraph**: idsite, period, date, report
  - idsite -> Site (many-to-one)
- **Segment**: idsegment, name, definition, login, enableAllUsers, enableOnlyIdsite, deleted
- **SegmentArchive**: idsite, period, date, name
  - idsite -> Site (many-to-one)
- **User**: login, password, email, alias, superuserAccess, twoFactorAuthEnabled
- **Access**: login, idsite, access
  - idsite -> Site (many-to-one)
  - login -> User (many-to-one)
- **ApiToken**: tokenAuth, login, description, createdAt, expiry
  - login -> User (many-to-one)

## Contracts
- Contract `tracker_endpoint` [http] Measured website -> tracking (TRK-R01, TRK-R02, TRK-R13)
  - idempotency: visits are deduplicated by visitor id and visit timestamp within the visit window
- Contract `bulk_tracking` [http] Measured website -> tracking (TRK-R10)
  - idempotency: bulk requests are authenticated by token auth and processed as a batch
- Contract `reporting_api` [http] Reporting API client -> reports (RPT-R01, RPT-R02, RPT-R09, USR-R05)
  - idempotency: report queries are read-only; format negotiated per request
- Contract `cron_archiving` [job] archiving -> archiving (ARC-R03, ARC-R05, ARC-R09, ARC-R11)
  - idempotency: each site, period, date and report produces one archive blob; invalidated archives rebuild on next run
  - on_failure: per-archiver exceptions are collected without aborting the whole run and incomplete archives stay flagged
- Contract `segment_archiving` [job] segments -> archiving (SEG-R06, ARC-R06, SEG-R07)
  - idempotency: segmented archives are computed once per segment, site, period and date
  - on_failure: failed segment archives are retried on the next archiving run
- Contract `scheduled_email_report` [job] reports -> SMTP relay (RPT-R06, RPT-R07)
  - idempotency: each scheduled report sends once per configured period and hour in site timezone
  - on_failure: failed sends are retried on the next scheduled occurrence
- Contract `privacy_export_delete` [job] privacy -> archiving -> tracking (PRV-R06, PRV-R07, PRV-R09)
  - idempotency: deleting a data subject removes visit data once across log and archive tables
  - on_failure: affected archives are invalidated and rebuilt; partial failures are retried

---
Gate status: OK
