# Spec (generated; do not edit)

**Open-source threat intelligence platform for organizations to share, store, correlate and publish events of indicators of compromise (IOCs) across MISP communities.**  (size L)

**Users:** site_admin: Instance administrator managing global settings, taxonomies and servers; org_admin: Administrator of one organization managing its users, sharing groups and settings; analyst: Organization member creating, editing, tagging and publishing events, attributes and sightings; sync_user: Machine account used by remote MISP instances for automated sync and publishing; rest_client: Read-oriented API consumer restricted to fetching events and attributes

**Scope:** events with distribution, threat level, analysis state and publish lifecycle; attributes, objects and object templates carrying typed indicators; sightings and false-positive reporting against events and attributes; tags, taxonomies, galaxies and collections for classification; organizations, users, roles, sharing groups and API auth keys; federation: remote servers, feeds, publish/pull sync, warninglists, taxii; REST API, web UI, audit logging, background jobs, modules and notifications

**Out of scope:** PyMISP client library internals and standalone RustMISP/draugnet tooling; galaxy editor standalone app and community hub features; mobile applications and third-party module implementations; long-tail admin screens not listed above

## events (EVT) - Lifecycle of threat intelligence events shared across MISP communities.
- **Event**: id, uuid, info, date, published, analysis, threat_level_id, distribution, sharing_group_id, orgc_id, org_id, publish_timestamp, timestamp
- States Event: unpublished -> published -> unpublished
- `EVT-R01` Event info is required and cannot exceed 65535 bytes.
- `EVT-R02` threat_level_id must be one of 1, 2, 3, 4 (undefined, low, medium, high).
- `EVT-R03` analysis must be 0, 1 or 2 (initial, ongoing, completed).
- `EVT-R04` distribution must be 0-4 (org only, community, connected communities, all communities, sharing group).
- `EVT-R05` distribution 4 requires a valid sharing_group_id.
- `EVT-R06` Each event records orgc_id (creator organization) and org_id (owner organization), which differ when delegated.
- `EVT-R07` Every event has a unique uuid used for deduplication during sync.
- `EVT-R08` A newly created event starts unpublished.
- `EVT-R09` Publishing sets published true and records publish_timestamp; unpublishing clears it.
- `EVT-R10` Only published events are pushed to remote servers and included in published feeds.
- `EVT-R11` Event date is the occurrence date chosen by the analyst; timestamp tracks last modification.
- `EVT-R12` Deleting an event removes its attributes, objects, tags, sightings and notes in the same operation.

**Stories:**
- `EVT-UC01` [P1] Analyst creates an event describing an intrusion campaign (EVT-R01, EVT-R02, EVT-R03, EVT-R04, EVT-R07, EVT-R08)
  - Given a logged analyst, when they save an event with info 'Campaign X', then the event is stored unpublished with a unique uuid
  - Given the event form, when info is empty, then validation fails and nothing is saved
- `EVT-UC02` [P1] Analyst publishes an event so remote communities receive it (EVT-R09, EVT-R10)
  - Given an unpublished event, when the analyst publishes it, then published becomes true and publish_timestamp is set
  - Given a published event, when a sync runs, then the event is pushed to eligible remote servers
- `EVT-UC03` [P2] Org admin restricts an event to a sharing group (EVT-R04, EVT-R05)
  - Given distribution 4, when no sharing group is selected, then validation fails
  - Given a sharing group selected, when saved, then only group members can read the event
- `EVT-UC04` [P2] Org admin delegates ownership of an event to another organization (EVT-R06)
  - Given an org-owned event, when delegated, then org_id changes while orgc_id keeps the creator org

## attributes (ATR) - Typed indicators of compromise attached to events, including objects, templates, shadow proposals and binary samples.
- **Attribute**: id, event_id, type, category, value, to_ids, distribution, disable_correlation, enforce flags, first_seen, last_seen, uuid
- **MispObject**: id, event_id, name, template_uuid, distribution, uuid
- **ShadowAttribute**: id, event_id, attribute_uuid, proposal_to_delete, type, value, org_id
- States ShadowAttribute: pending -> accepted | rejected
- `ATR-R01` Attribute type must be a registered MISP attribute type; unknown types are rejected.
- `ATR-R02` When category enforcement is enabled, the attribute category must match the one defined for its type.
- `ATR-R03` Value format enforcement per type can reject malformed values unless the bypass flag is set.
- `ATR-R04` to_ids marks an attribute as a detection indicator usable by correlation and feeds.
- `ATR-R05` disable_correlation excludes the attribute from correlation matching.
- `ATR-R06` Attribute distribution accepts 0-5 where 5 inherits the parent event distribution and cannot exceed it.
- `ATR-R07` first_seen and last_seen are recorded; repeated observations update last_seen.
- `ATR-R08` Attributes can carry multiple tags independently of their value.
- `ATR-R09` Shadow attributes let non-owner organizations propose add, edit or delete; the owner reviews before applying.
- `ATR-R10` MISP objects group related attributes via an object template that defines required elements.
- `ATR-R11` Sample and attachment attributes store binary payloads with hash metadata; access follows distribution rules.
- `ATR-R12` Deleting an attribute removes its tags, notes, sightings and proposals in the same operation.
- `ATR-R13` REST search over events and attributes supports filtering, sorting, full-text matching and pagination.
- `ATR-R14` Binary uploads such as samples and attachments are constrained by configured size and extension allowlists.

**Stories:**
- `ATR-UC01` [P1] Analyst adds an IP indicator to an event (ATR-R01, ATR-R04, ATR-R06, ATR-R07)
  - Given an event, when the analyst saves attribute type 'ip-dst' value '203.0.113.10', then the attribute is stored with first_seen set
  - Given an unknown type, when saving, then validation rejects it
- `ATR-UC02` [P1] Analyst tags several attributes for classification (ATR-R08)
  - Given an attribute, when two tags are added, then both are stored and listing filters by either tag
- `ATR-UC03` [P2] Partner org proposes a correction via shadow attribute (ATR-R09)
  - Given an attribute owned by another org, when a partner submits a shadow proposal, then it stays pending until accepted or rejected
- `ATR-UC04` [P2] Analyst builds a malware object from a template (ATR-R10)
  - Given an object template, when the analyst adds required elements, then the object validates before save

## sightings (SHT) - Reports of observed indicators against events and attributes, including false positives and expirations.
- **Sighting**: id, event_id, attribute_id, org_id, type, date_sighting, source, value, uuid, sighting_uuid
- **Sightingdb**: id, org_id, name, url, default, publish
- `SHT-R01` Sighting type must be 0 (sighting), 1 (false positive) or 2 (expiration).
- `SHT-R02` A sighting targets an event or a single attribute and always records org_id and date_sighting.
- `SHT-R03` A sighting may carry an optional payload value and a free-text source note.
- `SHT-R04` sighting_uuid deduplicates re-submitted sightings from the same source.
- `SHT-R05` Sightings do not modify the attribute value or its correlation state.
- `SHT-R06` When sightingdb publishing is enabled, new sightings are pushed to configured remote sighting databases.
- `SHT-R07` Per-organization sighting blocklists filter incoming sighting values.
- `SHT-R08` Deleting a sighting requires modify rights on the related event or sightingdb management rights.
- `SHT-R09` Sighting counts can be displayed on attributes and events as observation metrics.
- `SHT-R10` Bulk sighting import is supported through the API for feed-style submissions.

**Stories:**
- `SHT-UC01` [P1] SOC analyst reports an IOC was observed in the wild (SHT-R01, SHT-R02, SHT-R03, SHT-R04)
  - Given an attribute, when the analyst submits type 0 with a source note, then the sighting is stored with org_id and date
  - Given the same sighting_uuid resubmitted, when saved, then it is deduplicated
- `SHT-UC02` [P2] Analyst marks an indicator as false positive (SHT-R01, SHT-R02)
  - Given a misleading indicator, when type 1 is submitted, then the false-positive sighting is recorded without altering the attribute
- `SHT-UC03` [P3] Org publishes sightings to a community sightingdb (SHT-R06, SHT-R07)
  - Given a configured sightingdb with publish enabled, when a sighting is created, then it is pushed remotely

## taxonomies (TXO) - Classification system of tags, taxonomies, galaxies and collections used to label events, attributes, objects and sightings.
- **Tag**: id, name, org_id, local
- **Taxonomy**: id, name, version, namespace, enabled
- **TaxonomyEntry**: id, taxonomy_id, predicate, entry, expanded
- **Galaxy**: id, name, type, enabled
- **GalaxyCluster**: id, galaxy_id, value, tag_name, enabled
- **TagCollection**: id, name, description
- States Taxonomy: enabled -> disabled
- States Galaxy: enabled -> disabled
- States GalaxyCluster: enabled -> disabled
- `TXO-R01` Plain tag names must match the allowed character set; unknown namespaces are rejected.
- `TXO-R02` Namespaced tags use taxonomy:entry or taxonomy:predicate=entry format validated against the taxonomy.
- `TXO-R03` Each organization can enable or disable entire taxonomies.
- `TXO-R04` Each organization can enable or disable individual galaxy clusters.
- `TXO-R05` Galaxy clusters link related tags and can relate across galaxies through cluster relations.
- `TXO-R06` Favourite tags are stored per user for fast repeated tagging.
- `TXO-R07` Tag collections bundle several tags applied to an entity in one action.
- `TXO-R08` Tags not matching any taxonomy are stored as local tags scoped to the creating organization.
- `TXO-R09` Applying an already present tag to the same entity is idempotent and skipped.
- `TXO-R10` Taxonomy entries carry metadata such as description, version and expansion text.

**Stories:**
- `TXO-UC01` [P1] Analyst classifies an event with taxonomy tags (TXO-R02, TXO-R09)
  - Given a taxonomy tag 'tlp:amber', when applied to an event, then it is stored once
  - Given an invalid predicate, when saving, then validation rejects it
- `TXO-UC02` [P2] Org admin disables a noisy taxonomy (TXO-R03, TXO-R04)
  - Given an enabled taxonomy, when the org admin disables it, then its tags stop being suggested but existing tags remain
- `TXO-UC03` [P3] Analyst applies a tag collection to an object (TXO-R07)
  - Given a collection with three tags, when applied, then all three tags are added to the target

## organisations (ORG) - Tenancy model of organizations, users, roles with granular permissions, sharing groups and API authentication keys.
- **Organisation**: id, uuid, name, local, created_by_org_id
- **User**: id, email, org_id, role_id, disabled, authkey
- **Role**: id, name, perm_add, perm_modify, perm_publish, perm_modify_org, perm_sync, perm_admin, perm_site_admin
- **SharingGroup**: id, uuid, name, description
- **SharingGroupOrg**: sharing_group_id, org_id
- **AuthKey**: id, user_id, authkey, comment, last_used
- States User: active -> disabled
- States AuthKey: active -> revoked
- `ORG-R01` Every user belongs to exactly one organization and inherits its visibility scope.
- `ORG-R02` Roles carry independent permission flags for add, modify, publish, modify_org, sync, admin, site_admin and audit.
- `ORG-R03` The site_admin role can only be assigned to users of the host organization on this instance.
- `ORG-R04` Org admins manage users and sharing groups of their own organization only.
- `ORG-R05` API authentication accepts either a session or an authkey tied to a user and organization.
- `ORG-R06` Auth keys can be revoked individually without affecting the user password.
- `ORG-R07` Sharing group names must be unique; membership is defined by organizations and remote servers.
- `ORG-R08` Distribution 4 events are visible only to members of the selected sharing group.
- `ORG-R09` An organization can delegate event ownership to another organization while keeping the creator org.
- `ORG-R10` Organization blocklists prevent synchronization with listed remote organizations.
- `ORG-R11` Disabling a user blocks login and invalidates active sessions.
- `ORG-R12` User settings such as theme, pagination and defaults are stored per user.
- `ORG-R13` Authentication supports local passwords plus external providers such as LDAP, OIDC, SAML/AAD and Shibboleth configured per instance.
- `ORG-R14` Repeated failed logins trigger progressive delays tracked by a bruteforce mechanism.

**Stories:**
- `ORG-UC01` [P1] Org admin invites an analyst to the organization (ORG-R01, ORG-R02, ORG-R04)
  - Given an org admin, when creating a user with the analyst role, then the user can create and publish events but not manage org settings
- `ORG-UC02` [P1] Analyst obtains an API key for automation (ORG-R05, ORG-R06)
  - Given a user, when an authkey is generated, then API calls with it act as that user until revoked
- `ORG-UC03` [P2] Org admin creates a sharing group for a trust circle (ORG-R07, ORG-R08)
  - Given two organizations, when added to a sharing group and an event uses distribution 4, then only group members see it
- `ORG-UC04` [P2] Site admin assigns the admin role (ORG-R03)
  - Given a user of a non-host org, when assigning site_admin, then validation rejects it

## federation (FED) - Federation layer that publishes and pulls threat intelligence with remote MISP servers, feeds, warninglists, taxii endpoints, modules and background jobs.
- **Server**: id, name, url, cert, push, pull, unpublish_event
- **Feed**: id, name, provider, url, input_source, rules, enabled
- **Warninglist**: id, name, type, enabled
- **WarninglistEntry**: id, warninglist_id, value
- **TaxiiServer**: id, name, url, version, enabled
- **Job**: id, type, data, status, execute
- States Feed: enabled -> disabled
- States Job: queued -> running -> completed | failed
- `FED-R01` Servers represent remote MISP instances configured with URL and certificate for authenticated sync.
- `FED-R02` Publishing pushes published events to remote servers within the distribution rules of each event.
- `FED-R03` Pull sync fetches events from remote servers or feeds into the local instance.
- `FED-R04` Feeds apply configurable filters such as tags, threat level and source org before import.
- `FED-R05` Unpublished events and events outside the distribution scope are never transmitted.
- `FED-R06` Warninglists define blocked and allowed values applied to correlation and sighting checks.
- `FED-R07` Heavy operations such as publish, sync and correlation run as asynchronous jobs.
- `FED-R08` Taxii servers provide an alternate STIX/TAXII sharing channel.
- `FED-R09` Remote server certificates can be pinned or verified; failures are logged without silent acceptance.
- `FED-R10` Sync respects organization blocklists and sharing group membership on both sides.
- `FED-R11` Feed results can be cached to reduce repeated remote requests.
- `FED-R12` Analysis modules enrich attributes on demand and return proposals to the requesting user.
- `FED-R13` Users receive notifications for relevant events such as their own publishes and new sightings.

**Stories:**
- `FED-UC01` [P1] Sync user publishes local events to partner servers (FED-R02, FED-R05, FED-R10)
  - Given published events with distribution 3, when publish runs, then they reach all connected servers
  - Given an unpublished event, when publish runs, then it is not transmitted
- `FED-UC02` [P1] Org pulls a curated feed of IOCs (FED-R03, FED-R04, FED-R11)
  - Given an enabled feed filtered by tag 'tlp:clear', when pull runs, then matching events are imported once
- `FED-UC03` [P2] Site admin maintains warninglists against false IOCs (FED-R06)
  - Given a warninglist entry matching an attribute value, when correlation runs, then the value is flagged or excluded
- `FED-UC04` [P3] Analyst runs an enrichment module on a suspicious attribute (FED-R12)
  - Given an attribute, when a module is invoked, then its proposals are shown to the analyst for review

## Non-functional
- `NF01` Event visibility is always filtered by distribution level and sharing group membership; no query may leak events outside the caller's scope.
- `NF02` Attribute and event searches use indexed filters and must complete on large instances without full table scans where indexes exist.
- `NF03` Secrets (DB password, auth keys, server certs) live in server config or DB settings, never in source or spec files.
- `NF04` Every mutating action on security-relevant objects is recorded in the audit log with actor and timestamp.
- `NF05` Binary payloads (samples, attachments) are stored outside the web root and served only through authorized endpoints.
- `NF06` All rendered output escapes user-controlled values; no raw HTML from attributes or info fields is served.
- `NF07` Runtime dependencies are pinned via composer and requirements lockfiles.
- `NF08` Operations on an event scale with its attribute count; a single event can exceed one million attributes.

## Assumptions (assumed, not confirmed)
- `A01` Coverage is partial; only core threat-intel domains are specified, not every controller or module.
- `A02` The instance hosts multiple organizations (multi-tenant by organization, not by database).
- `A03` A published event can still be edited and changes propagate on the next publish cycle; flagged for confirmation.
- `A04` Delete/edit rights on published or delegated events follow the standard modify permission flags; the exact matrix was not fully verified.

## Constraints
- **team**: na: upstream open-source project (MISP/MISP); community-maintained, no product team
- **deadline**: na: spec documents existing upstream behavior, no delivery deadline
- **budget_monthly**: na: self-hosted open-source software, no recurring budget
- **infra_allowed**: ['single VM or LXC container', 'MySQL or MariaDB database', 'Redis for cache and background jobs', 'Apache or nginx with PHP-FPM', 'filesystem storage for samples and attachments']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **language**: PHP 8.1+ monolith on CakePHP 2.x (app/Model, app/Controller, app/View)
- **api**: REST API on the same controllers plus server-rendered UI; PyMISP-compatible JSON
- **database**: MySQL/MariaDB (utf8mb4) via CakePHP ORM
- **cache_jobs**: Redis for cache and background job queue; APCu optional
- **workers**: PHP background workers (StartWorker shell) plus Python tooling for warninglists
- **storage**: samples, attachments and taxonomies stored under app/files outside the web root
- **federation**: MISP sync protocol push/pull over HTTPS to remote servers; optional TAXII 2 channel
- `D01` Keep the CakePHP 2.x monolith instead of rewriting the platform
  - because: the plugin, auth and module ecosystem is bound to it and the spec documents current behavior (constraints)
  - rejected: framework rewrite to a modern stack
  - accepted_loss: legacy framework patterns and an aging PHP floor
  - revisit_when: CakePHP 2.x becomes unmaintainable or blocks required PHP security fixes
- `D02` Run publish, sync, feeds, correlation and modules as queued background jobs
  - because: long-running work must not block API requests and job status is tracked (FED-R07)
  - rejected: inline synchronous processing in web requests
  - accepted_loss: job latency and worker operational burden
  - revisit_when: job volume outgrows single-worker throughput
- `D03` Federate by direct push/pull sync between MISP instances
  - because: each community controls its own server list, certificates and warninglists; no central hub (FED-R01, FED-R02)
  - rejected: central message broker or federation hub
  - accepted_loss: pairwise connectivity and certificate management per server
  - revisit_when: instance counts make pairwise sync unmanageable
- `D04` Store samples and attachments under app/files outside the web root
  - because: binary payloads must never be publicly reachable and are served via authorized endpoints (NF05)
  - rejected: public static file serving
  - accepted_loss: extra controller logic for downloads
  - revisit_when: object storage offload is needed at scale

## Data model
- **Attribute**: id, event_id, type, category, value, to_ids, distribution, disable_correlation, enforce_flags, first_seen, last_seen, uuid
  - event_id -> Event (many-to-one)
- **MispObject**: id, event_id, name, template_uuid, distribution, uuid
  - event_id -> Event (many-to-one)
- **ShadowAttribute**: id, event_id, attribute_uuid, proposal_to_delete, type, value, org_id
  - event_id -> Event (many-to-one)
  - attribute_uuid -> Attribute (many-to-one)
- **Event**: id, uuid, info, date, published, analysis, threat_level_id, distribution, sharing_group_id, orgc_id, org_id, publish_timestamp, timestamp
- **Server**: id, name, url, cert, push, pull, unpublish_event
- **Feed**: id, name, provider, url, input_source, rules, enabled
  - url -> Server (many-to-one)
- **Warninglist**: id, name, type, enabled
- **WarninglistEntry**: id, warninglist_id, value
  - warninglist_id -> Warninglist (many-to-one)
- **TaxiiServer**: id, name, url, version, enabled
- **Job**: id, type, data, status, execute
- **Organisation**: id, uuid, name, local, created_by_org_id
- **User**: id, email, org_id, role_id, disabled, authkey
  - org_id -> Organisation (many-to-one)
  - role_id -> Role (many-to-one)
  - user_id -> AuthKey (one-to-many)
- **Role**: id, name, perm_add, perm_modify, perm_publish, perm_modify_org, perm_sync, perm_admin, perm_site_admin
- **SharingGroup**: id, uuid, name, description
- **SharingGroupOrg**: sharing_group_id, org_id
  - sharing_group_id -> SharingGroup (many-to-one)
  - org_id -> Organisation (many-to-one)
- **AuthKey**: id, user_id, authkey, comment, last_used
  - user_id -> User (many-to-one)
- **Sighting**: id, event_id, attribute_id, org_id, type, date_sighting, source, value, uuid, sighting_uuid
  - event_id -> Event (many-to-one)
  - attribute_id -> Attribute (many-to-one)
  - org_id -> Organisation (many-to-one)
- **Sightingdb**: id, org_id, name, url, default, publish
- **Tag**: id, name, org_id, local
  - org_id -> Organisation (many-to-one)
- **Taxonomy**: id, name, version, namespace, enabled
- **TaxonomyEntry**: id, taxonomy_id, predicate, entry, expanded
  - taxonomy_id -> Taxonomy (many-to-one)
- **Galaxy**: id, name, type, enabled
- **GalaxyCluster**: id, galaxy_id, value, tag_name, enabled
  - galaxy_id -> Galaxy (many-to-one)
- **TagCollection**: id, name, description

## Contracts
- Contract `rest_api` [http] ['events', 'attributes', 'sightings', 'taxonomies'] -> REST API client -> PyMISP client (EVT-R01, ATR-R01, SHT-R01, TXO-R01)
  - idempotency: GET reads are idempotent; writes carry uuid client keys where supported
- Contract `sync_publish` [job] federation -> remote MISP instance (FED-R02, FED-R05, FED-R07, FED-R10)
  - idempotency: publish pushes are repeatable; events already seen on the remote side are deduplicated by uuid
  - on_failure: failed sync jobs stay queued with error status and retry on the next worker cycle (FED-R07)
- Contract `feed_ingest` [job] threat intel feed -> events (FED-R03, FED-R04, FED-R11)
  - idempotency: feed results are cached to avoid repeated remote fetches (FED-R11)
  - on_failure: failed feed pulls are logged and retried at the next scheduled interval without blocking other feeds
- Contract `taxii_channel` [http] federation -> TAXII server (FED-R08)
  - idempotency: STIX bundles are regenerated per publish cycle; receivers deduplicate by object id

---
Gate status: OK
