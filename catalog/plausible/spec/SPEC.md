# Spec (generated; do not edit)

**Privacy-friendly web analytics platform that ingests cookieless pageviews and custom events per site and serves filterable dashboards and a stats API under team, sharing and subscription controls.**  (size M)

**Users:** owner: Team member with the owner role who controls the team, its billing and its membership; admin: Team member with the admin role who manages members below owner and team settings; editor: Team member or site guest with the editor role who manages site configuration, goals and shields; viewer: Team member or site guest with the viewer role who gets read-only stats access; guest: User invited to individual sites without team membership, holding a site-scoped viewer or editor role; api_client: External integration authenticated by API key calling the Stats or Sites APIs; visitor: End user of a tracked website whose events are collected; link_visitor: Anonymous person opening a shared link or a public site dashboard

**Scope:** site registration, domain normalization and uniqueness including domain renames; event ingestion request validation, drop policies, salting and sessionization; goals of event, pageview and scroll types, revenue goals and funnels; stats query contract with metrics, dimensions, filter grammar and API key authorization; shared links, password-protected and segment-scoped sharing and public dashboards; team roles, invitations, guest memberships and site ownership transfers; trial, subscription states, traffic acceptance windows, grace periods and quota limits

**Out of scope:** user registration, login, password reset, two-factor and SSO internals; tracker script behavior and client-side snippet configuration; dashboard UI states, chart rendering and screen navigation; stats imports from Google Analytics or Search Console beyond their query inclusion flag; Paddle webhook signature verification and payment provider API internals; email content, CRM tooling, audit trail and feature-flag plumbing

## sites (SIT) - Site registration, domain normalization and renames, onboarding, visibility controls and shared links for read-only stat access.
- **Site**: id, domain, domain_changed_from, domain_changed_at, timezone, public, consolidated, onboarding_status, allowed_event_props, ingest_rate_limit_threshold, ingest_rate_limit_scale_seconds, stats_start_date, team_id
- **SharedLink**: id, site_id, name, slug, password_hash, segment_id
- **Segment**: id, site_id, name, type, segment_data
- States Site: new_site -> verification_succeeded -> first_pageview -> completed
- `SIT-R01` A site domain is required and normalized before validation by downcasing, trimming and stripping a leading http or https scheme, leading www. and surrounding slashes.
- `SIT-R02` A domain may contain only letters, numbers, periods, hyphens, underscores and slashes, and must not contain URI reserved characters.
- `SIT-R03` A domain must be unique across all sites and also cannot equal a value stored in domain_changed_from of any other site.
- `SIT-R04` Renaming a site domain records the previous domain in domain_changed_from with a timestamp; old domains stay resolvable as site_id in stats queries but can never be re-registered.
- `SIT-R05` Timezone is required and must be a valid IANA timezone name; dashboard day boundaries are computed in it.
- `SIT-R06` Onboarding status only advances forward through new_site, verification_succeeded, first_pageview and completed, and may skip intermediate values.
- `SIT-R07` A consolidated site skips verification, starts with completed onboarding, never receives direct ingestion and is excluded from regular site queries.
- `SIT-R08` A shared link has a globally unique slug and a name unique per site; it exposes read-only stats of exactly one site without login.
- `SIT-R09` A shared link can be password-protected; a correct password sets a signed cookie bound to that link's slug, which authorizes subsequent views of that link only.
- `SIT-R10` A shared link can be limited to a segment; opening it constrains the shared dashboard to that segment's saved filters.
- `SIT-R11` Reserved shared link names such as the WordPress shared dashboard can only be created through the plugins API, stay hidden from site settings and bypass the SharedLinks feature check.
- `SIT-R12` Making a site public exposes its dashboard to everyone anonymously; reverting to private removes that access while shared links keep working.
- `SIT-R13` Deleting a site removes the row, prunes the team's guest memberships and invitations, records a pending stats deletion and clears the domain caches, including a former domain after a rename.
- `SIT-R14` A user can pin at most 9 sites; pinning beyond the limit is rejected with too_many_pins.
- `SIT-R15` A segment is a saved named filter set limited to 500 per site, with a name of 1 to 255 bytes and a serialized definition of at most 5 KB.

**Stories:**
- `SIT-UC01` [P1] Owner registers a site and starts tracking (SIT-R01, SIT-R02, SIT-R03, SIT-R05, SIT-R06)
  - Given "https://www.Example.com/" as domain, when the owner creates the site, then it is stored as example.com with onboarding new_site
  - Given a domain already registered or recorded as domain_changed_from, when creation is attempted, then validation rejects it as taken
  - Given a domain containing a URI reserved character, when creation is attempted, then validation rejects the domain format
- `SIT-UC02` [P1] Editor renames a site domain without losing stats continuity (SIT-R04)
  - Given a renamed site, when an API client queries stats with the old domain as site_id, then the site still resolves
  - Given a renamed site, when someone tries to register the old domain, then registration is rejected
- `SIT-UC03` [P1] Owner shares a read-only dashboard through a link (SIT-R08, SIT-R09, SIT-R10)
  - Given a shared link slug, when an anonymous visitor opens it, then they see the site's stats without logging in
  - Given a password-protected link, when the visitor submits the right password, then a cookie scoped to that slug unlocks the dashboard
  - Given a link limited to a segment, when the visitor opens it, then the dashboard applies only the segment's filters
- `SIT-UC04` [P2] Owner deletes a site and its stored stats (SIT-R13)
  - Given a site with guests and a former domain, when the owner deletes it, then the site row is removed, guests are pruned and a pending stats deletion is recorded
- `SIT-UC05` [P3] WordPress plugin provisions an embedded shared dashboard (SIT-R11)
  - Given a team without the SharedLinks feature, when the plugins API creates the reserved-name link, then it is still accessible while a same-named link via site settings is rejected

## ingestion (ING) - Validation of tracker event requests, the ordered drop pipeline, cookieless visitor identity and sessionization into buffered rows.
- **EventRequest**: remote_ip, user_agent, event_name, uri, hostname, pathname, referrer, domains, ip_classification, hash_mode, props, scroll_depth, engagement_time, interactive, tracker_script_version, timestamp
- **ClickhouseEvent**: site_id, name, hostname, pathname, user_id, session_id, meta_key, meta_value, timestamp
- **Session**: session_id, site_id, user_id, hostname, entry_page, exit_page, is_bounce, duration, pageviews, events, referrer_source, utm_source, utm_medium, utm_campaign, country_code, browser, operating_system, screen_size, start, timestamp
- **ShieldRule**: id, site_id, action, inet, hostname, page_path, country_code
- **SessionSalt**: salt, inserted_at
- States EventRequest: received -> validated -> gated -> enriched -> buffered | dropped
- States Session: new -> updated -> expired
- `ING-R01` An event request requires a JSON object body, a URL of at most 2000 bytes whose scheme is not data, an event name up to 120 characters accepting strings or integers, and a resolvable non-empty domain.
- `ING-R02` The domain field accepts a comma-separated list; one request fans out to one event per domain and each entry is sanitized by trimming and stripping the leading www.; a missing domain falls back to the URL hostname.
- `ING-R03` The event hostname is the URL host without a leading www. or the literal (none) when absent; the pathname defaults to / and appends the decoded fragment when hash mode is 1.
- `ING-R04` Per domain the gatekeeper drops events for unknown or non-regular sites as not_found, past accept_traffic_until as payment_required, a zero ingest threshold as block and over-budget traffic as throttle; a rate-limiter internal error allows the event.
- `ING-R05` When the request referrer host is on the spam blocklist, every fanned-out event is dropped as spam_referrer before gatekeeping.
- `ING-R06` Events are dropped as bot when the user agent parses as a bot or Headless Chrome, as dc_ip or threat_ip per the IP classification header and as verification_agent for the install-verification agent; a user-agent parse timeout lets the event through.
- `ING-R07` Shield rules drop events by hostname allowlist, page denylist and IP denylist evaluated before geolocation, and by country denylist evaluated after geolocation resolves the remote IP, where anonymous VPNs map to country code A1.
- `ING-R08` Shield rule limits per site are 30 IP rules, 30 page rules, 30 country rules and 10 hostname rules.
- `ING-R09` The visitor user_id is SipHash of the current salt over user agent, remote IP, site domain and the hostname's registrable root domain, and is nil when no salt exists.
- `ING-R10` Salts keep a current and a previous value; session lookup retries the user_id computed with the previous salt so sessions survive rotation, and salts older than 48 hours are deleted.
- `ING-R11` A session matches an event only when the event timestamp is at most 30 minutes after the session's last timestamp; a pageview creating a session sets entry page, exit page and hostname, while a first non-pageview leaves entry page empty and bounces unless interactive, a flag only non-system events can unset.
- `ING-R12` Updating a session writes a sign -1 plus sign +1 row pair, recomputes duration, advances the exit page on pageviews and clears is_bounce once a second pageview or an interactive non-pageview event arrives.
- `ING-R13` An engagement event requires a valid integer scroll depth clamped to 0-100 or an engagement time below 30 days; both missing rejects the request, and an engagement event without a live session is dropped as no_session_for_engagement.
- `ING-R14` Session source is the utm_source, source or ref query parameter canonicalized through source aliases, else the referrer mapped through custom sources and referer categorization; internal and localhost referrers are ignored, and an untagged medium is inferred as (gclid) for Google plus gclid or (msclkid) for Bing plus msclkid.
- `ING-R15` Event props are capped at 30 entries, pairs with nested values or blank members are dropped silently, and a key over 300 bytes or a value over 2000 bytes rejects the whole request; dropped events still answer 202 with an x-plausible-dropped count while only schema-invalid events answer 400.

**Stories:**
- `ING-UC01` [P1] Visitor pageview is validated and buffered into a new session (ING-R01, ING-R02, ING-R03, ING-R11)
  - Given a valid pageview payload, when the tracker posts it, then a 202 is returned and an event plus a new session are buffered
  - Given a payload without a domain or URL, when it is posted, then validation returns 400 with field errors
  - Given a URL with hash mode enabled, when the pageview arrives, then the pathname carries the decoded fragment
- `ING-UC02` [P1] Ingestion policies drop abusive traffic without revealing the reason (ING-R04, ING-R05, ING-R06, ING-R07, ING-R15)
  - Given a site over its ingest bucket, when events arrive, then they are dropped as throttle and the response is still 202
  - Given a bot user agent, when an event arrives, then it is dropped as bot with a 202 and an x-plausible-dropped count
  - Given a hostname allowlist shield, when an event from an unlisted hostname arrives, then it is dropped
- `ING-UC03` [P1] Repeated events from one visitor share a session (ING-R09, ING-R10, ING-R11, ING-R12)
  - Given a pageview followed by a custom event within 30 minutes, when they arrive, then both land in the same session
  - Given the salt rotated between two events of the same visitor, when the second arrives, then the previous-salt user id still finds the session
  - Given an interactive custom event after a single pageview, when it lands, then the session is no longer counted as a bounce
- `ING-UC04` [P2] Tracker sends scroll depth and engagement heartbeats (ING-R13)
  - Given an engagement event with no matching session, when it arrives, then it is dropped as no_session_for_engagement
  - Given an engagement event with neither scroll depth nor engagement time, when it is posted, then the request is rejected as invalid
  - Given a scroll depth of 150, when the event is processed, then the stored scroll depth is 100
- `ING-UC05` [P2] Editor attaches custom properties to conversions (ING-R15)
  - Given a request with 31 props, when it arrives, then only 30 entries are kept
  - Given a prop value longer than 2000 bytes, when the request is posted, then the request is rejected
- `ING-UC06` [P2] Session is attributed to campaign and referrer sources (ING-R14)
  - Given a tagged utm_source, when the event arrives, then the session source is the canonicalized tag rather than the referrer host
  - Given a Google click id without a tagged medium, when the event arrives, then utm_medium is inferred as (gclid)
  - Given a referrer equal to the tracked site's own hostname, when the event arrives, then no source is attributed from it

## goals (GOA) - Conversion goal definitions (custom events, pageviews, scrolls), automated goals, custom-prop narrowing, revenue goals and funnels.
- **Goal**: id, site_id, event_name, page_path, scroll_threshold, display_name, currency, custom_props
- **Funnel**: id, site_id, name, funnel_type, strict_order, first_and_last
- **FunnelStep**: id, funnel_id, goal_id, step_order
- `GOA-R01` A goal is exactly one of custom event, pageview or page scroll; event_name and page_path can never coexist on the same goal.
- `GOA-R02` page_path must start with a slash and a missing leading slash is added automatically; scroll_threshold defaults to -1, accepts 0 to 100 and requires a page_path when set.
- `GOA-R03` event_name is capped at 120 characters, and the reserved names engagement and the journey-end event are rejected as goals.
- `GOA-R04` display_name defaults to the event name or Visit plus the page path, is trimmed, required and unique per site; the event name and the page path plus scroll threshold configurations are each unique per site.
- `GOA-R05` Automated goals (404, Outbound Link: Click, Cloaked Link: Click, File Download, Form: Submission, WP Search Queries, WP Form Completions) cannot have their event name or display name changed after creation.
- `GOA-R06` A goal may carry up to 3 custom properties with string keys and values bounded by the prop limits, narrowing which events count as conversions.
- `GOA-R07` A revenue goal sets a currency only on custom event goals; the currency is silently dropped when a page path is present and can never change after creation.
- `GOA-R08` A site is limited to 1000 goals, with the cap configurable by instance.
- `GOA-R09` Goals are always available because Goals is a free feature; custom properties, funnels and revenue tracking are plan-gated entitlements.
- `GOA-R10` A funnel has a name unique per site and 2 to 8 ordered steps; steps either reference an existing goal of the same site or are embedded dynamic steps.
- `GOA-R11` Funnel types are sequential, strict and flexible; sequential is the default and the type maps onto the strict_order and first_and_last flags.
- `GOA-R12` Creating or updating a funnel requires the Funnels entitlement on the owning team and fails with upgrade_required without it; steps referencing goals of another site are rejected as invalid.

**Stories:**
- `GOA-UC01` [P1] Editor defines a custom event conversion goal (GOA-R01, GOA-R03, GOA-R04, GOA-R09)
  - Given an event name, when the editor saves the goal, then the display name defaults to the event name
  - Given the reserved name engagement, when the editor saves it, then validation rejects it
  - Given an event name already configured on the site, when a second goal uses it, then the uniqueness check rejects it
- `GOA-UC02` [P1] Editor defines a pageview or scroll goal (GOA-R01, GOA-R02, GOA-R04)
  - Given the path pricing without a slash, when the goal is saved, then it is stored as /pricing and displayed as Visit /pricing
  - Given a scroll threshold without a page path, when the goal is saved, then validation rejects it
  - Given both an event name and a page path, when the goal is saved, then validation rejects the combination
- `GOA-UC03` [P2] Editor tracks revenue on a custom event (GOA-R07)
  - Given a custom event goal with a currency, when it is saved, then the currency persists for revenue reporting
  - Given an existing revenue goal, when the editor changes its currency, then validation rejects the change
  - Given a pageview goal saved with a currency, when it is persisted, then the currency is dropped
- `GOA-UC04` [P2] Editor builds a funnel from existing goals (GOA-R10, GOA-R11, GOA-R12)
  - Given 3 site goals, when the editor creates a sequential funnel, then the steps are stored in order
  - Given 1 or 9 steps, when the funnel is saved, then it is rejected as invalid_funnel_size
  - Given a team without the Funnels entitlement, when creation is attempted, then it fails with upgrade_required
- `GOA-UC05` [P3] System keeps automated goals canonical (GOA-R05)
  - Given the Outbound Link: Click goal, when the editor renames it, then the rename is rejected for automated goals

## stats (STA) - Versioned stats query contract covering metrics, dimensions, filter trees, imports and API key authorization with per-team rate limits.
- **StatsQuery**: site_id, metrics, dimensions, filters, date_range, order_by, pagination, include, timezone, consolidated_site_ids
- **ApiKey**: id, user_id, team_id, scopes, name, key
- **FilterTree**: operator, dimension, clauses, modifiers
- `STA-R01` A stats query requires a site_id matching the site domain or a former domain from domain_changed_from, a metrics list and a date_range; the site_id in params must equal the authorized site's domain.
- `STA-R02` date_range accepts day, 24h, month, year, all, Nd for 1 to 5000 days, Nmo for 1 to 100 months or an ISO date or datetime pair; realtime and realtime_30m are dashboard-only.
- `STA-R03` Valid metrics are visitors, visits, pageviews, views_per_visit, bounce_rate, visit_duration, exit_rate, events, conversion_rate, group_conversion_rate, total_visitors, time_on_page, percentage and scroll_depth, plus EE revenue metrics; anything else fails invalid_metrics.
- `STA-R04` Dimensions accept time, time:minute, time:hour, time:day, time:week and time:month plus event:*, visit:*, event:props:<key> and segment; event:prop_key is a breakdown-only dimension that cannot filter.
- `STA-R05` Filters form a tree whose leaf operators are is, is_not, contains, contains_not, matches, matches_not, matches_wildcard and matches_wildcard_not with a clause list and optional modifiers, whose node operators are and, or and not, and whose behavioral operators are has_done and has_not_done.
- `STA-R06` Behavioral filters has_done and has_not_done cannot be nested and may only wrap event:* dimension filters.
- `STA-R07` event:goal and event:hostname filters are only valid at the top level of the filter tree.
- `STA-R08` The case_sensitive modifier is rejected on the pattern operators matches, matches_not, matches_wildcard and matches_wildcard_not.
- `STA-R09` visit:country is and is_not clauses must be two-letter codes, visit:city clauses must be integer geoname ids and segment clauses must be integer ids.
- `STA-R10` Filtering or breaking down by event:props:<key> requires the prop to be allowed for the site, which is the configured allow list plus internal keys, all stored props when the list was never configured, or only internal keys without the Props entitlement.
- `STA-R11` Pagination defaults to limit 10000 and offset 0; order_by entries are a metric or dimension plus asc or desc and must reference known names.
- `STA-R12` include.imports merges imported rows only when completed imports exist, overlap the range, and the interval and query shape support imported data; otherwise the query records the skip reason no_imported_data, out_of_range, unsupported_interval or unsupported_query.
- `STA-R13` API keys authenticate as Bearer tokens whose scope strings match the requested route scope by prefix; stats:read:* and sites:read:* are implicitly granted to every valid key.
- `STA-R14` API requests are rate limited per key and team by the team's hourly_api_request_limit, defaulting to 600 per hour, plus a burst limit; denials answer 429.
- `STA-R15` Site access via API requires site membership, a super admin or a team-bound key of the same team; a locked team answers site_locked and a missing Stats or Sites API entitlement answers upgrade_required.

**Stories:**
- `STA-UC01` [P1] API client queries aggregated stats for a site (STA-R01, STA-R02, STA-R03, STA-R11)
  - Given a valid key and a metrics list with a 30d range, when the query is posted, then aggregated results return
  - Given an unknown metric name, when the query is posted, then it fails invalid_metrics
  - Given a date_range of 5001d, when the query is posted, then it fails invalid_date_range
- `STA-UC02` [P1] API client composes a filter tree (STA-R05, STA-R06, STA-R07, STA-R08, STA-R09)
  - Given a has_done wrapping a has_done, when the query is parsed, then it is rejected as nested behavioral filters
  - Given an event:goal filter inside a not node, when the query is parsed, then it is rejected as top-level only
  - Given a visit:country clause of 3 letters, when the query is parsed, then it is rejected as an invalid country code
- `STA-UC03` [P1] Team member queries custom properties within their entitlement (STA-R10)
  - Given a team without the Props entitlement filtering on a custom prop, when the query runs, then it fails with a feature access error
  - Given an internal prop key like url, when the same team filters on it, then the query is allowed
- `STA-UC04` [P1] API client is authorized and rate limited per team (STA-R13, STA-R14, STA-R15)
  - Given a key whose scopes prefix-match the route scope, when a request arrives, then access is granted
  - Given a team-bound key used against another team's site, when the request arrives, then it fails as site_not_found
  - Given the hourly limit exceeded, when a request arrives, then it is rejected with 429
- `STA-UC05` [P2] Dashboard merges imported historical data when supported (STA-R12)
  - Given imports outside the queried range, when imports are requested, then the query reports out_of_range and serves only native data
  - Given a realtime range, when imports are requested, then no import rows are merged

## teams (TEM) - Team structure, the six membership roles, role-change authorization, invitations, guest memberships and site ownership transfers.
- **Team**: id, identifier, name, trial_expiry_date, accept_traffic_until, locked, setup_complete, hourly_api_request_limit, policy, grace_period
- **Membership**: id, team_id, user_id, role, is_autocreated
- **TeamInvitation**: id, team_id, email, role, inviter_id, invitation_id
- **GuestMembership**: id, team_membership_id, site_id, role
- **GuestInvitation**: id, team_invitation_id, site_id, role, invitation_id
- **SiteTransfer**: id, site_id, email, transfer_id, transfer_guests, initiator_id, destination_team_id
- States TeamInvitation: pending -> accepted | revoked
- States SiteTransfer: pending -> accepted | revoked
- `TEM-R01` Membership roles are owner, admin, editor, viewer, billing and guest; a guest holds a team membership of role guest plus per-site guest memberships carrying viewer or editor and gets no team-wide access.
- `TEM-R02` An owner may assign any role and modify any member; an admin may assign admin, editor, viewer or billing but never owner, and may modify only members holding admin, editor or viewer.
- `TEM-R03` An admin may modify a pending invitation of role billing even though admins cannot modify an accepted billing member, because only the member has real subscription access.
- `TEM-R04` The last remaining owner cannot leave, be removed or be demoted; the operation fails only_one_owner.
- `TEM-R05` A site transfer can be initiated only by an owner or admin of the site's team; re-initiating to the same email resends the existing transfer and bumps its timestamp rather than duplicating it.
- `TEM-R06` Accepting a transfer with members keeps the site's guests and pending invitations and demotes the prior team's owners to guest editors; accepting without members drops all guest memberships and invitations.
- `TEM-R07` A direct team change moves a site between teams the actor manages while keeping guests and demoting the prior team's owners to guest editors.
- `TEM-R08` A team invitation is unique per team and email and re-inviting upserts role and timestamp; a pending guest invitation blocks a team invitation as invited_as_guest and a pending member invitation blocks a guest invite as invited_as_member.
- `TEM-R09` Inviting fails when the invitee is already a member or a guest, or when a site transfer to the same email and site is pending as already sent.
- `TEM-R10` Inviting any role except owner enforces the team's member limit, excluding the invitee email from usage; pending invitations count toward member usage and the team owner is never counted.
- `TEM-R11` Accepting an invitation creates the membership idempotently, upgrading an existing membership only when its role is guest, deletes the consumed invitation, prunes empty guest invitations and notifies the inviter; SSO users cannot accept team invitations.
- `TEM-R12` When an accepted role is not guest, all of that membership's guest memberships are deleted; a team invitation of role guest is deleted once its last guest invitation is removed.
- `TEM-R13` Team name is required, at most 50 characters and 255 bytes, must not contain a URL scheme and cannot equal the reserved default team name.

**Stories:**
- `TEM-UC01` [P1] Owner invites a member with a role (TEM-R01, TEM-R08, TEM-R09, TEM-R10, TEM-R11)
  - Given an email with no membership, when the owner invites it, then a pending invitation is stored and emailed
  - Given the same email already invited as member, when a guest invite is created, then it fails invited_as_member
  - Given the team at its member limit, when a non-owner invite is attempted, then it fails over_limit
- `TEM-UC02` [P1] Invitee accepts an invitation (TEM-R11, TEM-R12)
  - Given a pending team invitation, when the invitee accepts, then a membership is created and the invitation is deleted
  - Given a user who already holds a non-guest membership, when they accept a new invitation, then their existing role is kept
  - Given an SSO user, when they try to accept a team invitation, then it is denied
- `TEM-UC03` [P1] Admin changes a member's role within the permission matrix (TEM-R02, TEM-R03, TEM-R04)
  - Given an admin, when they demote another admin to viewer, then the change succeeds
  - Given an admin, when they try to change an owner's role, then it is denied
  - Given the last owner, when a demotion is attempted, then it fails only_one_owner
- `TEM-UC04` [P2] Owner transfers a site to another team (TEM-R05, TEM-R06, TEM-R07)
  - Given a transfer accepted with members, when it completes, then guests keep access and prior owners become guest editors
  - Given a transfer accepted without members, when it completes, then all guest memberships are dropped
  - Given a pending guest invitation for the same site and email, when a transfer is initiated, then it is rejected
- `TEM-UC05` [P2] Owner invites a guest to a single site (TEM-R01, TEM-R08, TEM-R09)
  - Given an email, when a guest site invitation is accepted, then a guest team membership plus a guest membership for that site are created
  - Given the last guest invitation of a team invitation is removed, when pruning runs, then the empty guest team invitation is deleted

## billing (BIL) - Trial and subscription lifecycle, traffic acceptance windows, usage quotas, grace periods and the resulting site locking.
- **Subscription**: id, team_id, type, paddle_subscription_id, paddle_plan_id, billing_subscription_id, billing_interval, status, next_bill_amount, next_bill_date, last_bill_date, currency_code
- **Plan**: generation, kind, features, monthly_pageview_limit, site_limit, team_member_limit, volume, data_retention_in_years, monthly_product_id, yearly_product_id
- **EnterprisePlan**: id, team_id, paddle_plan_id, billing_interval, monthly_pageview_limit, site_limit, team_member_limit, hourly_api_request_limit
- **GracePeriod**: end_date, is_over, manual_lock
- States Subscription: active -> past_due -> paused | deleted | active
- `BIL-R01` A new team starts a trial expiring 30 days out, and ingestion traffic is accepted until the trial expiry plus 14 days via accept_traffic_until.
- `BIL-R02` With a subscription, accept_traffic_until is the next_bill_date plus 30 days, while a free_10k plan accepts traffic effectively forever.
- `BIL-R03` Subscription statuses are active, past_due, paused and deleted and change only through provider webhooks; past_due keeps stats access while paused restricts it.
- `BIL-R04` Subscription creation is idempotent on the provider subscription id; a duplicate webhook delivery inserts nothing and reports the divergence instead.
- `BIL-R05` A cancelled subscription is recorded without locking anything: the team keeps the plan until next_bill_date and owners plus billing members are notified.
- `BIL-R06` A successful payment records the billing dates and amount, refreshes accept_traffic_until and cancels any scheduled team deletion.
- `BIL-R07` A team that outgrows its plan gets a 7-day grace period; when it ends with usage still over limit the team's sites are locked and owners plus billing members are emailed.
- `BIL-R08` A manual grace period has no end date and can only be lifted manually, serving enterprise accounts.
- `BIL-R09` Monthly pageview usage is pageviews plus custom events across all owned sites over the current, last and penultimate billing cycles, or the last 30 days when no billing anchor exists.
- `BIL-R10` Trials get 10 sites, 10 team members and unlimited pageviews; teams created before 2021-05-05 are grandfathered to unlimited sites, and the free_10k plan gets 50 sites and 10k monthly pageviews.
- `BIL-R11` A plan change whose limits the current usage cannot fit is rejected, unless the team's one-time allow_next_upgrade_override flag is set, which the change consumes.
- `BIL-R12` Enterprise teams may always add sites even over the site limit to avoid disruption; overage is flagged by the background usage check instead.
- `BIL-R13` A manual subscription without provider checkout is allowed only for the team's latest enterprise plan, only with yearly billing and only when no manual or resumable subscription exists.
- `BIL-R14` Applying subscription state realigns the team by refreshing accept_traffic_until, removing the grace period, consuming the upgrade override, recomputing the lock, cancelling deletion schedules and syncing the hourly API limit from an enterprise plan.
- `BIL-R15` Feature availability gates Props, Funnels, Stats API, Sites API and Shared Links per plan while Goals is free for every plan.

**Stories:**
- `BIL-UC01` [P1] Team runs through trial into a paid subscription (BIL-R01, BIL-R02, BIL-R03)
  - Given a new team, when it is created, then trial expiry is set 30 days out and traffic is accepted 14 days beyond it
  - Given a subscription webhook activating a plan, when it is applied, then accept_traffic_until moves to next_bill_date plus 30 days
- `BIL-UC02` [P1] Failed payment degrades access progressively (BIL-R03, BIL-R05, BIL-R06, BIL-R07)
  - Given a payment failure, when the status becomes past_due, then stats access continues
  - Given a cancelled subscription, when the webhook lands, then the team is notified but nothing locks before next_bill_date
  - Given a successful payment, when it is recorded, then deletion schedules are cancelled and traffic acceptance is refreshed
- `BIL-UC03` [P1] Over-limit team is grace-perioded then locked (BIL-R07, BIL-R09, BIL-R12)
  - Given usage over the plan limit, when the grace period expires still over limit, then the team's sites lock and owners are emailed
  - Given usage back under limit when the period ends, when it is checked, then the grace period is removed instead of locking
  - Given a team needing upgrade that owns no sites, when the check runs, then it is unlocked rather than locked
- `BIL-UC04` [P2] Support provisions a manual enterprise subscription (BIL-R13)
  - Given the team's latest enterprise plan with yearly billing and no resumable subscription, when the manual subscription is created, then it succeeds
  - Given an older enterprise plan or a monthly interval, when the manual subscription is attempted, then it is rejected
- `BIL-UC05` [P2] Team upgrades within plan limits (BIL-R10, BIL-R11, BIL-R15)
  - Given usage exceeding the target plan's limits, when the change is attempted without override, then it is rejected
  - Given the one-time override flag set, when the change completes, then the flag is consumed

## Non-functional
- `NF01` Visitors are identified by a hash of a rotating salt over user agent, IP, site domain and hostname root domain, so raw IPs are never persisted in the events store.
- `NF02` Ingestion answers 202 even when events are dropped for policy reasons, so senders cannot probe which filter rejected traffic.
- `NF03` Session updates are written as a sign -1 row plus a sign +1 row rather than in-place mutation, suiting a collapsing event store.
- `NF04` Site-facing dates and report boundaries are computed in the site's configured timezone while all timestamps are stored in UTC.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream plausible/analytics at commit 602db3a213d2f5ece38caf8a3f50d421bbdd093c on master; EE-only modules present in the tree (funnels, revenue goals, replayed sessions) are covered and flagged per rule.
- `A02` Feature availability is enforced as per-team entitlement gates; the spec records the gate behavior, not the commercial plan catalog.
- `A03` Consolidated rollup sites exist only in the EE build; rules mentioning them apply only where that feature is enabled.

## Constraints
- **team**: na: cataloged upstream project (plausible/analytics); no delivery team
- **deadline**: na: no deadline; continuously developed open-source project
- **budget_monthly**: na: self-hosted open-source project; no budget constraint
- **infra_allowed**: ['single VPS or small VM running Docker Compose', 'ClickHouse for event analytics', 'PostgreSQL for relational data']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh']

## Technical plan
- **backend**: Elixir / Phoenix 1.8 + Ecto
- **database**: ClickHouse for events + PostgreSQL for relational data
- **frontend**: React 18 + TypeScript dashboard inside Phoenix
- **jobs**: Oban on PostgreSQL
- **billing**: Paddle hosted checkout and webhooks
- **ingestion**: tracker JS snippet POSTing to /api/event
- `D01` Identify visitors by a rotating salted hash of user agent, IP, site domain and hostname root domain instead of cookies
  - because: privacy-by-design is the product differentiator and raw IPs must never be stored (NF01)
  - rejected: cookie-based and fingerprint-based visitor tracking
  - accepted_loss: cross-site visitor identity is impossible and sessions are approximate
  - revisit_when: a privacy-preserving browser identity standard is widely adopted
- `D02` Store raw events in ClickHouse and relational state in PostgreSQL
  - because: columnar scans over high-cardinality event data are the analytics workload (NF03)
  - rejected: PostgreSQL-only storage for events
  - accepted_loss: two databases to operate, migrate and keep consistent
  - revisit_when: event volume or ClickHouse operational cost outgrows the benefit
- `D03` Run background jobs with Oban on PostgreSQL
  - because: keeps the self-host footprint to the two required databases in constraints.infra_allowed
  - rejected: a dedicated broker such as RabbitMQ or Redis
  - accepted_loss: job throughput is bounded by PostgreSQL
  - revisit_when: job volume saturates PostgreSQL workers

## Data model
- **Subscription**: id, team_id, type, paddle_subscription_id, paddle_plan_id, billing_subscription_id, billing_interval, status, next_bill_amount, next_bill_date, last_bill_date, currency_code
  - team_id -> Team (many-to-one)
  - paddle_plan_id -> Plan (many-to-one)
- **Plan**: generation, kind, features, monthly_pageview_limit, site_limit, team_member_limit, volume, data_retention_in_years, monthly_product_id, yearly_product_id
- **EnterprisePlan**: id, team_id, paddle_plan_id, billing_interval, monthly_pageview_limit, site_limit, team_member_limit, hourly_api_request_limit
  - team_id -> Team (many-to-one)
- **GracePeriod**: end_date, is_over, manual_lock
- **Goal**: id, site_id, event_name, page_path, scroll_threshold, display_name, currency, custom_props
  - site_id -> Site (many-to-one)
- **Funnel**: id, site_id, name, funnel_type, strict_order, first_and_last
  - site_id -> Site (many-to-one)
- **FunnelStep**: id, funnel_id, goal_id, step_order
  - funnel_id -> Funnel (many-to-one)
  - goal_id -> Goal (many-to-one)
- **EventRequest**: remote_ip, user_agent, event_name, uri, hostname, pathname, referrer, domains, ip_classification, hash_mode, props, scroll_depth, engagement_time, interactive, tracker_script_version, timestamp
- **ClickhouseEvent**: site_id, name, hostname, pathname, user_id, session_id, meta_key, meta_value, timestamp
  - site_id -> Site (many-to-one)
  - session_id -> Session (many-to-one)
- **Session**: session_id, site_id, user_id, hostname, entry_page, exit_page, is_bounce, duration, pageviews, events, referrer_source, utm_source, utm_medium, utm_campaign, country_code, browser, operating_system, screen_size, start, timestamp
  - site_id -> Site (many-to-one)
- **ShieldRule**: id, site_id, action, inet, hostname, page_path, country_code
  - site_id -> Site (many-to-one)
- **SessionSalt**: salt, inserted_at
- **Site**: id, domain, domain_changed_from, domain_changed_at, timezone, public, consolidated, onboarding_status, allowed_event_props, ingest_rate_limit_threshold, ingest_rate_limit_scale_seconds, stats_start_date, team_id
  - team_id -> Team (many-to-one)
  - site_id -> Segment (one-to-many)
  - site_id -> Goal (one-to-many)
  - site_id -> Funnel (one-to-many)
  - site_id -> SharedLink (one-to-many)
  - site_id -> ShieldRule (one-to-many)
  - site_id -> Session (one-to-many)
  - site_id -> StatsQuery (one-to-many)
- **SharedLink**: id, site_id, name, slug, password_hash, segment_id
  - site_id -> Site (many-to-one)
  - segment_id -> Segment (many-to-one)
- **Segment**: id, site_id, name, type, segment_data
  - site_id -> Site (many-to-one)
- **StatsQuery**: site_id, metrics, dimensions, filters, date_range, order_by, pagination, include, timezone, consolidated_site_ids
  - site_id -> Site (many-to-one)
- **ApiKey**: id, user_id, team_id, scopes, name, key
  - team_id -> Team (many-to-one)
- **FilterTree**: operator, dimension, clauses, modifiers
- **Team**: id, identifier, name, trial_expiry_date, accept_traffic_until, locked, setup_complete, hourly_api_request_limit, policy, grace_period
  - grace_period -> GracePeriod (one-to-one)
  - team_id -> Site (one-to-many)
  - team_id -> Membership (one-to-many)
  - team_id -> Subscription (one-to-many)
  - team_id -> ApiKey (one-to-many)
- **Membership**: id, team_id, user_id, role, is_autocreated
  - team_id -> Team (many-to-one)
- **TeamInvitation**: id, team_id, email, role, inviter_id, invitation_id
  - team_id -> Team (many-to-one)
- **GuestMembership**: id, team_membership_id, site_id, role
  - team_membership_id -> Membership (many-to-one)
  - site_id -> Site (many-to-one)
- **GuestInvitation**: id, team_invitation_id, site_id, role, invitation_id
  - team_invitation_id -> TeamInvitation (many-to-one)
  - site_id -> Site (many-to-one)
- **SiteTransfer**: id, site_id, email, transfer_id, transfer_guests, initiator_id, destination_team_id
  - site_id -> Site (many-to-one)
  - destination_team_id -> Team (many-to-one)

## Contracts
- Contract `tracker_ingest` [http] Plausible tracker script -> ingestion (ING-R01, ING-R02, ING-R04, ING-R06)
  - idempotency: Each request is an independent event batch; duplicates are not deduplicated because events are append-only
- Contract `stats_api` [http] stats -> API clients (STA-R02, STA-R04, STA-R14)
  - idempotency: Queries are read-only and safe to retry
- Contract `paddle_webhooks` [http] Paddle -> billing (BIL-R03, BIL-R04, BIL-R06)
  - idempotency: Subscription upserts are idempotent on the provider subscription id (BIL-R04)
- Contract `event_pipeline` [queue] ingestion -> stats (ING-R09, ING-R12, STA-R04)
  - idempotency: Buffered events are appended once; session updates use sign -1/+1 row pairs (ING-R12)
  - on_failure: After retries the event is dropped; ingestion already answered 202 so senders cannot probe drops (NF02)

---
Gate status: OK
