# Spec (generated; do not edit)

**Open-source infrastructure monitoring platform: the server polls agents and SNMP/HTTP endpoints, evaluates trigger expressions into problems, and actions notify or execute commands.**  (size L)

**Users:** super_admin: User with the Super admin role that can change any configuration including user management; admin: User whose role grants administration of selected frontend sections and API methods; user: Read-mostly user who views problems, hosts, maps and reports within role permissions; agent: Zabbix agent or proxy that reports metric values to the server; api_client: External integration calling the JSON-RPC API with an API token

**Scope:** hosts, host groups, interfaces and template attachment; items: types, value types, delays, preprocessing and history retention; triggers: expressions, severity, dependencies, recovery modes and states; events/problems: lifecycle, acknowledgment, comments, manual close and suppression; actions: conditions, operations, escalation steps and recovery notifications; network discovery and low-level discovery prototypes; users, user groups, roles and permission model; proxies: configuration sync, host assignment and offline buffering; maintenance periods that suppress problems and optionally stop collection

**Out of scope:** web UI layout and frontend screens in detail; agent implementation internals and active checks on the agent side; database schema migrations and upgrade scripts; report generation and dashboard widget details; HA cluster election internals

## hosts (HST) - Monitored hosts and templates with interfaces, availability, groups and proxy assignment.
- **Host**: hostid, host, name, status, flags, description, tls_connect, tls_accept, proxyid, maintenanceid, maintenance_status, inventory_mode
- **HostGroup**: groupid, name
- **Interface**: interfaceid, hostid, main, type, ip, dns, port, useip
- **Template**: hostid, host, name, status
- States Host: monitored -> not_monitored -> monitored ; template hosts have status template
- `HST-R01` Host status is monitored or not_monitored; templates are a separate host status and are linked many-to-many to hosts.
- `HST-R02` A host can belong to multiple host groups; the same host cannot appear twice in one group.
- `HST-R03` Interfaces are typed agent, SNMP, IPMI or JMX and each host can mark one interface as main per type.
- `HST-R04` An interface resolves by IP (useip) or DNS name with a port; DNS interfaces are resolved by the server or proxy.
- `HST-R05` A monitored host can be assigned to a proxy for remote monitoring.
- `HST-R06` Inventory collection mode controls whether host inventory is collected manually or automatically.
- `HST-R07` Host availability for agent and SNMP interfaces is checked periodically and reflected in interface availability state.
- `HST-R08` Deleting a host removes or unlinks its items, triggers, graphs, discovery rules and maintenance associations.
- `HST-R09` Host macros (user-defined {$MACRO}) are resolved in item and trigger configuration.
- `HST-R10` Template unlinking keeps host-level entities but removes inherited template items and triggers.
- `HST-R11` Host tags are name/value pairs used for filtering, permissions and action conditions.

**Stories:**
- `HST-UC01` [P1] Admin adds a host with an agent interface and links a template (HST-R01, HST-R02, HST-R03, HST-R10)
  - Given a valid host with an agent interface and one host group, when created, then it is monitored and inherits template items
  - Given a host linked to a template, when the link is removed, then template items disappear from the host
- `HST-UC02` [P1] Host behind NAT is assigned to a remote proxy (HST-R05, HST-R04)
  - Given a host with proxyid set, when items are polled, then requests go through that proxy
- `HST-UC03` [P2] Admin disables a decommissioned host (HST-R01)
  - Given a monitored host, when status is set to not_monitored, then polling stops and its triggers are not evaluated
- `HST-UC04` [P2] Host macros customize thresholds per host (HST-R09)
  - Given a host macro {$CPU.MAX}=90, when a trigger uses {$CPU.MAX}, then the host-level value overrides the template default

## items (ITM) - Metric items that collect, push or compute values with delays, preprocessing, value maps and history retention.
- **Item**: itemid, hostid, name, key_, type, value_type, delay, history, trends, status, state, error, units, valuemapid, logtimefmt, preprocessing
- **ValueMap**: valuemapid, name, mappings
- **PreprocessingStep**: type, params, error_handler
- States Item: active -> disabled -> active ; state normal -> notsupported | unknown
- `ITM-R01` Item types include Zabbix agent active/passive, trapper, simple check, internal, calculated, dependent, SNMP, IPMI, JMX, SSH, TELNET, HTTP agent, script, database monitor, HTTP test, external check, aggregate, nested LLD, browser and telemetry query.
- `ITM-R02` Value type is one of float, character, log, unsigned integer, text, binary and JSON.
- `ITM-R03` Each item has a numeric delay controlling the polling interval; flexible intervals and specific schedules are supported.
- `ITM-R04` history and trends periods define retention for raw values and aggregated trend data independently.
- `ITM-R05` Disabling an item stops polling while preserving configuration and history.
- `ITM-R06` Calculated items compute a value from expressions over other items.
- `ITM-R07` Dependent items derive values from a master item plus preprocessing steps.
- `ITM-R08` Preprocessing steps (regex, JSONPath, multiplier, custom multiplier, change detection, throttle) transform raw values before storage.
- `ITM-R09` Value maps translate raw values into display strings and can define ranges.
- `ITM-R10` Items linked from templates are inherited by hosts and store host-level overrides.
- `ITM-R11` Collection failure marks the item state notsupported or unknown and records the error.
- `ITM-R12` Trapper items accept pushed values via trapper/sender instead of server polling.

**Stories:**
- `ITM-UC01` [P1] Admin adds an agent item polling CPU utilization every 30s (ITM-R01, ITM-R03, ITM-R04)
  - Given an agent item with delay 30s, when the poller runs, then the value is stored in history with the configured retention
- `ITM-UC02` [P1] Calculated item derives disk usage percentage from used and total items (ITM-R06)
  - Given a calculated item with expression last(/host/disk.used)/last(/host/disk.total)*100, when inputs update, then the result is stored as a new value
- `ITM-UC03` [P2] Preprocessing converts a JSON response into a numeric field (ITM-R08, ITM-R09)
  - Given a JSONPath preprocessing step, when a JSON payload arrives, then the extracted value is stored; on error the configured error handler applies
- `ITM-UC04` [P2] External system pushes values to a trapper item (ITM-R12)
  - Given a trapper item, when zabbix_sender posts a value for its key, then the value is stored without server polling

## triggers (TRG) - Trigger expressions that evaluate item values into OK/PROBLEM states with severity, dependencies and recovery modes.
- **Trigger**: triggerid, description, expression, recovery_expression, priority, status, type, value, state, error, dependencies, tags, comments
- **TriggerDependency**: triggerid_down, triggerid_up
- States Trigger: ok -> problem -> ok ; problem -> unknown | ok
- `TRG-R01` A trigger expression uses functions like last(), min(), avg(), max(), count(), sum(), nodata(), date() and time() over item keys.
- `TRG-R02` Severity is one of not classified, information, warning, average, high and disaster (0 to 5).
- `TRG-R03` A trigger becomes PROBLEM when its expression evaluates true and OK when false; it is UNKNOWN when it cannot be evaluated.
- `TRG-R04` Recovery mode expression recovers when the same expression turns false; recovery expression uses a separate expression; none disables automatic recovery.
- `TRG-R05` Triggers can depend on other triggers up to 32 levels deep; dependent problems do not generate their own notifications while the parent problem exists.
- `TRG-R06` Trigger type multiple_true allows several simultaneous problem events per trigger.
- `TRG-R07` Triggers carry tags used for event filtering, correlation and action conditions.
- `TRG-R08` Disabled triggers keep configuration but stop evaluation.
- `TRG-R09` Expressions support macros that resolve per host, template and global scope.
- `TRG-R10` Each problem event stores the trigger value and expression snapshot that caused it.
- `TRG-R11` Event correlation by tag can link a child problem to a root-cause problem for display.

**Stories:**
- `TRG-UC01` [P1] CPU trigger fires when average over 5m exceeds threshold (TRG-R01, TRG-R02, TRG-R03)
  - Given an expression avg(/host/cpu,5m)>90 with severity high, when the average exceeds 90, then the trigger becomes PROBLEM and a problem event is created
  - Given the trigger is PROBLEM, when the average drops below 90, then the trigger returns to OK
- `TRG-UC02` [P1] Dependent trigger stays silent while parent host-down problem exists (TRG-R05)
  - Given trigger B depends on trigger A, when both are in problem, then only A generates notifications
- `TRG-UC03` [P2] Separate recovery expression resolves earlier than problem expression (TRG-R04)
  - Given problem expression >90 and recovery expression <80, when value is 85, then the trigger stays PROBLEM (hysteresis)
- `TRG-UC04` [P2] Multiple true type emits repeated problem events (TRG-R06)
  - Given a multiple_true trigger that flips false then true, when it fires again, then a second problem event is created instead of reopening the first

## events (EVT) - Problem and event lifecycle: creation from triggers, acknowledgment, comments, manual close, tags and suppression.
- **Event**: eventid, source, object, objectid, clock, value, acknowledged, severity, tags
- **Problem**: eventid, triggerid, name, severity, acknowledged, close_reason, acknowledged_change
- **EventTag**: eventid, tag, value
- States Problem: problem -> resolved -> problem ; problem -> closed (manual)
- `EVT-R01` A trigger problem event is created automatically when the trigger expression becomes true.
- `EVT-R02` Every event has a source of trigger, discovery, autoregistration, internal or service and an object type.
- `EVT-R03` Acknowledging an event requires a message and does not resolve the problem.
- `EVT-R04` Problems are resolved automatically on trigger recovery or closed manually with a close reason.
- `EVT-R05` Events support tags for filtering, action conditions and correlation.
- `EVT-R06` Problems suppressed by maintenance or trigger dependencies are not sent to actions but remain visible.
- `EVT-R07` Event history retention is controlled by housekeeping periods independent of item history.
- `EVT-R08` Each problem stores the severity, name and value snapshot at creation time.
- `EVT-R09` Updates to problems (acknowledge, close, tag changes) are written to the audit log.
- `EVT-R10` Event severity mirrors the trigger severity and cannot be edited independently.

**Stories:**
- `EVT-UC01` [P1] Operator acknowledges an ongoing problem with a note (EVT-R03, EVT-R09)
  - Given an unacknowledged problem, when the operator acknowledges with a message, then acknowledged is set and the audit log records it; the problem stays open
- `EVT-UC02` [P1] Problem auto-resolves when the trigger recovers (EVT-R01, EVT-R04)
  - Given a problem event, when the trigger expression returns to OK, then the event value becomes resolved with the recovery clock
- `EVT-UC03` [P2] Operator manually closes a stale problem that cannot auto-recover (EVT-R04)
  - Given a problem whose trigger was deleted, when the operator closes it manually with a reason, then the event is closed and no longer active
- `EVT-UC04` [P2] Problem during maintenance does not notify but stays in the problem list (EVT-R06)
  - Given an active maintenance covering the host, when a trigger fires, then the problem event exists but actions are suppressed

## actions (ACT) - Trigger/discovery/autoregistration actions: conditions select events, operations notify or change infrastructure, escalations repeat.
- **Action**: actionid, name, eventsource, status, esc_period, pause_suppress, pause_symptoms
- **ActionOperation**: operationid, actionid, operationtype, opmessage
- **ActionCondition**: conditionid, actionid, conditiontype, operator, value
- **EscalationStep**: stepid, actionid, delay, operationid
- States Action: enabled -> disabled -> enabled
- `ACT-R01` An action is scoped to one event source: trigger, discovery, autoregistration, internal or service.
- `ACT-R02` Conditions filter events by type such as host group, host, trigger, event name, severity, time period, proxy, tag, acknowledged state and discovery attributes.
- `ACT-R03` Each condition has an operator (equals, not equals, like, not like, greater or equal, less or equal) combined per condition type.
- `ACT-R04` Operations include send message, execute remote command, add or remove host from group, link or unlink template, enable or disable host, update inventory, send recovery message, send update/ack message, add or remove host tags.
- `ACT-R05` Trigger actions run escalation steps with configurable delays and repeat counts over the action's period.
- `ACT-R06` Recovery operations notify when the corresponding problem resolves.
- `ACT-R07` Remote command operations execute scripts on target hosts with configurable parameters and optional confirmations.
- `ACT-R08` Message operations use media types such as email, SMS, webhook and script with typed parameters.
- `ACT-R09` Actions can be paused for a suppress period to dampen notification storms.
- `ACT-R10` Discovery and autoregistration actions create hosts, assign host groups, link templates and set macros.
- `ACT-R11` Disabled actions keep configuration but stop processing events.

**Stories:**
- `ACT-UC01` [P1] Alert action emails admins when a high-severity trigger fires (ACT-R01, ACT-R02, ACT-R04, ACT-R08)
  - Given a trigger action with condition severity >= high and a send-message operation to an email media type, when the problem fires, then notifications are sent to matching users
- `ACT-UC02` [P1] Escalation repeats the notification until acknowledged (ACT-R05)
  - Given an action with 3 escalation steps at 0m/10m/30m, when the problem stays unacknowledged, then messages are sent at each step
- `ACT-UC03` [P2] Autoregistration action links a template and sets a macro for new hosts (ACT-R10)
  - Given an autoregistration action matching host name pattern, when a new host registers, then it is created with the configured group, template and macro
- `ACT-UC04` [P2] Recovery message notifies when the problem resolves (ACT-R06)
  - Given a trigger action with a recovery operation, when the problem resolves, then the recovery message is sent to the same media

## discovery (DSC) - Network discovery rules scanning IP ranges and low-level discovery prototypes that instantiate hosts, items and triggers.
- **DiscoveryRule**: druleid, iprange, port, checks, status, proxies
- **DiscoveryCheck**: type, ports, delay
- **LldRule**: itemid, name, delay, filter, overrides
- **Prototype**: host_prototype, item_prototype, trigger_prototype, graph_prototype, discovery_prototype
- `DSC-R01` A network discovery rule scans a configured IP range and port using checks such as ICMP ping, TCP port, SNMP and HTTP.
- `DSC-R02` Each discovered device produces a discovery event consumed by discovery actions.
- `DSC-R03` Low-level discovery rules run on item output and parse JSON, XML, SNMP OID walks or plain text into discovered entities.
- `DSC-R04` LLD prototypes for hosts, items, triggers, graphs and discovery rules are instantiated per discovered entity.
- `DSC-R05` Prototype fields use discovered macros like {#KEY} to map values into the created entity.
- `DSC-R06` LLD filters discard discovered entities whose macro values do not match before prototype creation.
- `DSC-R07` LLD overrides apply conditional configuration changes to prototypes based on filter matches.
- `DSC-R08` Host prototypes can set status, host groups, template links, interfaces and macros per discovered entity.
- `DSC-R09` LLD runs at the parent item's polling delay; unsupported output marks the item notsupported.
- `DSC-R10` Discovery events expose attributes like discovered host IP, service type, port, status and check result for action conditions.

**Stories:**
- `DSC-UC01` [P1] Network discovery finds hosts with open port 22 and a discovery action creates them (DSC-R01, DSC-R02, DSC-R10)
  - Given a discovery rule scanning 192.168.1.0/24 port 22 via TCP check, when a host answers, then a discovery event with dhost_ip and dservice_port is emitted
- `DSC-UC02` [P1] SNMP LLD discovers network interfaces and creates item/trigger prototypes per interface (DSC-R03, DSC-R04, DSC-R05)
  - Given an LLD rule on an SNMP walk, when interfaces are discovered, then one item and trigger prototype is instantiated per {#IFINDEX}
- `DSC-UC03` [P2] LLD filter drops virtual interfaces before creating entities (DSC-R06)
  - Given a filter requiring {#IFALIAS} not like 'veth*', when a matching interface is discovered, then no prototype entities are created for it
- `DSC-UC04` [P2] Override marks interfaces with errors as high severity (DSC-R07)
  - Given an override matching {#IFERRORS}>0, when such an interface is discovered, then its trigger prototype gets severity high

## users (USR) - Users, groups and roles defining frontend/API permissions, media notifications and authentication.
- **User**: userid, username, name, surname, roleid, passwd, lang, theme, attempts, deniedip
- **UserGroup**: usrgrpid, name, rights
- **Role**: roleid, name, type, rules
- **UserMedia**: mediaid, mediatypeid, sendto, active, severity, user userid
- **ApiToken**: tokenid, name, userid, expires_at
- `USR-R01` Users authenticate with username and password, with optional LDAP and SAML SSO backends.
- `USR-R02` Roles have a type of user role or admin role; the built-in super admin role bypasses restrictions.
- `USR-R03` User groups carry rights on resource types: hosts, actions, templates, maintenance, problems, services, media types and configuration.
- `USR-R04` A user's effective permissions are the union of rights from all groups it belongs to.
- `USR-R05` Admin roles restrict access to named frontend sections such as monitoring, inventory, reports, configuration, administration and API.
- `USR-R06` API access requires an API token tied to a user; token permissions follow the user's role and group rights.
- `USR-R07` Repeated failed logins can temporarily block a user; per-user denied IP lists are supported.
- `USR-R08` User media entries define notification channels (email, SMS, webhook, script) with severity filters.
- `USR-R09` User preferences include language, theme, refresh interval and default time period.
- `USR-R10` User and role changes are recorded in the audit log.
- `USR-R11` User macros ({$USER.MACRO}) resolve in item, trigger and script configuration.

**Stories:**
- `USR-UC01` [P1] Admin creates a user in a read-only group for the NOC team (USR-R03, USR-R04, USR-R05)
  - Given a user group with read rights on hosts and problems, when a user joins it, then the user can view monitoring data but not edit configuration
- `USR-UC02` [P1] API client obtains a token and calls the JSON-RPC API (USR-R06)
  - Given a user with API-allowed role, when an API token is created, then requests with the token inherit the user's permissions
- `USR-UC03` [P2] Repeated failed logins block the account temporarily (USR-R07)
  - Given N consecutive failed login attempts, when the limit is reached, then the user is blocked for the configured interval
- `USR-UC04` [P2] User configures email media for high-severity problems only (USR-R08)
  - Given a user media entry with severity filter high-disaster, when a warning problem fires, then no message is sent to that media

## proxies (PRX) - Zabbix proxies that monitor remote hosts, sync incremental configuration and buffer data while offline.
- **Proxy**: proxyid, name, operating_mode, address, port, allowed_addresses, custom_fp, tls_accept, proxy_groupid
- **ProxyGroup**: proxy_groupid, name
- **HostProxy**: hostid, proxyid
- States Proxy: online -> offline -> online
- `PRX-R01` A proxy operates in active mode (polls the server) or passive mode (server connects to it).
- `PRX-R02` Hosts, discovery rules and other entities can be assigned to a proxy for remote monitoring.
- `PRX-R03` The server sends only the configuration assigned to each proxy; unassigned entities are never sent.
- `PRX-R04` Configuration sync is incremental; only changed entities are transmitted.
- `PRX-R05` The proxy reports collected data back to the server and buffers it locally while offline.
- `PRX-R06` Proxy health is tracked by last access time and surfaced in the frontend.
- `PRX-R07` Proxy communication supports TLS with PSK or certificate encryption; secrets can be provided by server or proxy.
- `PRX-R08` Proxy groups distribute monitored entities across multiple proxies.
- `PRX-R09` Discovery rules assigned to a proxy run their scans through that proxy.
- `PRX-R10` A pending-history flag indicates buffered data waiting to be uploaded after reconnection.

**Stories:**
- `PRX-UC01` [P1] Admin registers an active proxy and assigns hosts to it (PRX-R01, PRX-R02, PRX-R03)
  - Given an active proxy, when a host is assigned to it, then the proxy receives only that host's configuration and reports its data back
- `PRX-UC02` [P1] Proxy loses connectivity and buffers data (PRX-R05, PRX-R10)
  - Given an offline proxy collecting values, when connectivity returns, then buffered data is uploaded and the pending-history flag clears
- `PRX-UC03` [P2] Config change propagates incrementally to proxies (PRX-R04)
  - Given a modified item on a proxied host, when sync runs, then only the changed item is sent to the proxy
- `PRX-UC04` [P2] Proxy group balances load across proxies (PRX-R08)
  - Given a proxy group with two proxies, when entities are assigned, then they are distributed across the group members

## maintenance (MNT) - Maintenance windows that suppress problem notifications and optionally stop data collection for selected hosts or groups.
- **Maintenance**: maintenanceid, name, description, active_since, active_till, status
- **MaintenancePeriod**: periodid, maintenanceid, timeperiodid
- **MaintenanceTag**: maintenanceid, tag, value
- States Maintenance: scheduled -> active -> ended -> scheduled
- `MNT-R01` A maintenance is defined by one or more periods referencing time period schedules (one-time, daily, weekly, monthly, yearly).
- `MNT-R02` Maintenance targets hosts or host groups selected by tags or group membership.
- `MNT-R03` Normal maintenance suppresses problem notifications while data collection continues.
- `MNT-R04` NODATA maintenance additionally stops data collection for affected items during the window.
- `MNT-R05` Problems occurring inside an active maintenance are suppressed from action processing.
- `MNT-R06` Each period has start and end timestamps; the maintenance is active only inside its windows.
- `MNT-R07` A maintenance can define a status window separate from its period schedule for activation control.
- `MNT-R08` Maintenance tags allow matching specific hosts by name/value pairs.
- `MNT-R09` Editing or deleting a maintenance affects future suppression only; past problems are not rewritten.
- `MNT-R10` Hosts report their maintenance status and type to the server for display and evaluation.

**Stories:**
- `MNT-UC01` [P1] Admin schedules a weekly maintenance window for a host group (MNT-R01, MNT-R02, MNT-R03)
  - Given a maintenance with a weekly period covering the DB host group, when a trigger fires inside the window, then the problem is recorded but no notification is sent
- `MNT-UC02` [P1] NODATA maintenance stops polling during firmware upgrade (MNT-R04)
  - Given a NODATA maintenance active now, when the poller evaluates the host's items, then collection is skipped for the window
- `MNT-UC03` [P2] Maintenance outside its window has no effect (MNT-R06)
  - Given a maintenance whose period ended yesterday, when a problem fires now, then notifications proceed normally

## Non-functional
- `NF01` Configuration is cached in the server; proxies receive only their assigned configuration and report back collected data.
- `NF02` Trigger expressions are evaluated periodically by the server poller against cached item values.
- `NF03` History retention is controlled per item value type via housekeeping periods.
- `NF04` Every configuration change is written to the audit log with the acting user.
- `NF05` Problem events and acknowledgments support tags for filtering and correlation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit b5fc315 on master; coverage is partial (server/frontend core: hosts, items, triggers, events, actions, discovery, users, proxies, maintenance).
- `A02` Web scenarios, maps and dashboards are represented only through their configuration surface, not their rendering.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source']

## Technical plan
- **backend**: C server (src/zabbix_server) with poller, trapper, housekeeper, alerter and task manager processes sharing a DB cache
- **frontend**: PHP web UI calling the server JSON-RPC API
- **database**: MySQL, PostgreSQL or Oracle schema in database/
- **agent**: C agent (active/passive checks) and C proxy for remote sites
- **integrations**: JSON-RPC API (api_jsonrpc.php), trapper/sender data push, media types (email, SMS, webhook, script), LDAP/SAML SSO
- `D01` Monolithic C server split into cooperating processes (pollers, trappers, housekeeper, alerter) over a shared configuration cache
  - because: Configuration is cached once and reused by every process; NF01/NF02 require cached config and periodic expression evaluation without a message bus
  - rejected: Separate microservices per function; would duplicate the config cache and complicate transactional config writes
  - accepted_loss: Single-host scaling ceiling; remote sites need proxies instead of horizontal shards
  - revisit_when: A single server can no longer hold the item/trigger working set in memory
- `D02` Relational schema (MySQL/PostgreSQL/Oracle) as the single store for config, history and events
  - because: Triggers evaluate over item history and trends with retention periods (ITM-R04, EVT-R07); SQL retention and aggregation fit housekeeper jobs
  - rejected: Time-series database for history; upstream predates TSDB adoption and keeps one store for config and data
  - accepted_loss: High-cardinality history is expensive; trends mitigate but raw history still dominates storage
  - revisit_when: Retention workloads exceed what a relational housekeeper can prune in the maintenance window
- `D03` Proxies buffer collected data locally while offline and sync only their assigned configuration
  - because: Remote sites may lose connectivity; PRX-R03/PRX-R05 require scoped config and offline buffering
  - rejected: Agents pushing directly to the server over WAN; no buffering and no config scoping
  - accepted_loss: Proxy becomes a stateful component that must be upgraded and backed up separately
  - revisit_when: Encrypted offline buffering requirements outgrow the proxy's local store

## Data model
- **Action**: actionid, name, eventsource, status, esc_period, pause_suppress, pause_symptoms
  - actionid -> ActionOperation (one-to-many)
  - actionid -> ActionCondition (one-to-many)
  - actionid -> EscalationStep (one-to-many)
- **ActionOperation**: operationid, actionid, operationtype, opmessage
  - actionid -> Action (many-to-one)
- **ActionCondition**: conditionid, actionid, conditiontype, operator, value
  - actionid -> Action (many-to-one)
- **EscalationStep**: stepid, actionid, delay, operationid
  - actionid -> Action (many-to-one)
  - operationid -> ActionOperation (many-to-one)
- **DiscoveryRule**: druleid, iprange, port, checks, status, proxies
  - proxies -> Proxy (many-to-many)
  - druleid -> DiscoveryCheck (one-to-many)
- **DiscoveryCheck**: type, ports, delay
  - druleid -> DiscoveryRule (many-to-one)
- **LldRule**: itemid, name, delay, filter, overrides
  - itemid -> Item (one-to-one)
  - itemid -> Prototype (one-to-many)
- **Prototype**: host_prototype, item_prototype, trigger_prototype, graph_prototype, discovery_prototype
  - itemid -> LldRule (many-to-one)
- **Event**: eventid, source, object, objectid, clock, value, acknowledged, severity, tags
  - eventid -> Problem (one-to-one)
  - eventid -> EventTag (one-to-many)
- **Problem**: eventid, triggerid, name, severity, acknowledged, close_reason, acknowledged_change
  - eventid -> Event (one-to-one)
  - triggerid -> Trigger (many-to-one)
- **EventTag**: eventid, tag, value
  - eventid -> Event (many-to-one)
- **Host**: hostid, host, name, status, flags, description, tls_connect, tls_accept, proxyid, maintenanceid, maintenance_status, inventory_mode
  - hostid -> HostGroup (many-to-many)
  - proxyid -> Proxy (many-to-one)
  - hostid -> Interface (one-to-many)
  - hostid -> Item (one-to-many)
  - hostid -> Template (many-to-many)
  - maintenanceid -> Maintenance (many-to-one)
- **HostGroup**: groupid, name
  - groupid -> Host (many-to-many)
- **Interface**: interfaceid, hostid, main, type, ip, dns, port, useip
  - hostid -> Host (many-to-one)
- **Template**: hostid, host, name, status
  - hostid -> Host (one-to-one)
- **Item**: itemid, hostid, name, key_, type, value_type, delay, history, trends, status, state, error, units, valuemapid, logtimefmt, preprocessing
  - hostid -> Host (many-to-one)
  - valuemapid -> ValueMap (many-to-one)
  - itemid -> PreprocessingStep (one-to-many)
  - itemid -> Trigger (one-to-many)
- **ValueMap**: valuemapid, name, mappings
  - valuemapid -> Item (one-to-many)
- **PreprocessingStep**: type, params, error_handler
  - itemid -> Item (many-to-one)
- **Maintenance**: maintenanceid, name, description, active_since, active_till, status
  - maintenanceid -> MaintenancePeriod (one-to-many)
  - maintenanceid -> MaintenanceTag (one-to-many)
  - maintenanceid -> Host (one-to-many)
- **MaintenancePeriod**: periodid, maintenanceid, timeperiodid
  - maintenanceid -> Maintenance (many-to-one)
- **MaintenanceTag**: maintenanceid, tag, value
  - maintenanceid -> Maintenance (many-to-one)
- **Proxy**: proxyid, name, operating_mode, address, port, allowed_addresses, custom_fp, tls_accept, proxy_groupid
  - proxy_groupid -> ProxyGroup (many-to-one)
  - proxyid -> Host (one-to-many)
  - proxyid -> HostProxy (one-to-many)
- **ProxyGroup**: proxy_groupid, name
  - proxy_groupid -> Proxy (one-to-many)
- **HostProxy**: hostid, proxyid
  - hostid -> Host (many-to-one)
  - proxyid -> Proxy (many-to-one)
- **Trigger**: triggerid, description, expression, recovery_expression, priority, status, type, value, state, error, dependencies, tags, comments
  - triggerid -> TriggerDependency (one-to-many)
  - triggerid -> Problem (one-to-many)
  - itemid -> Item (many-to-one)
- **TriggerDependency**: triggerid_down, triggerid_up
  - triggerid_down -> Trigger (many-to-one)
  - triggerid_up -> Trigger (many-to-one)
- **User**: userid, username, name, surname, roleid, passwd, lang, theme, attempts, deniedip
  - roleid -> Role (many-to-one)
  - userid -> UserMedia (one-to-many)
  - userid -> ApiToken (one-to-many)
  - userid -> UserGroup (many-to-many)
- **UserGroup**: usrgrpid, name, rights
  - usrgrpid -> User (many-to-many)
- **Role**: roleid, name, type, rules
  - roleid -> User (one-to-many)
- **UserMedia**: mediaid, mediatypeid, sendto, active, severity, user userid
  - userid -> User (many-to-one)
- **ApiToken**: tokenid, name, userid, expires_at
  - userid -> User (many-to-one)

## Contracts
- Contract `agent_item_polling` [job] items -> hosts (ITM-R01, ITM-R03, ITM-R11, HST-R07)
  - idempotency: Poller processes each item independently; failed checks mark the item unknown/notsupported and retry at the next delay (ITM-R11)
  - on_failure: Item enters error state; value is not written and the error is visible on the item (ITM-R11)
- Contract `trapper_value_push` [queue] Zabbix agent -> items (ITM-R12, ITM-R01)
  - idempotency: Trapper items accept pushed values idempotently by (host, key, clock); duplicates keep the newest value (ITM-R12)
  - on_failure: Rejected pushes leave the item state unchanged; sender retries on its own schedule
- Contract `proxy_config_sync` [event] proxies -> hosts -> items -> triggers -> discovery (PRX-R01, PRX-R03, PRX-R04, PRX-R05)
  - idempotency: Configuration sync is incremental; each entity version is sent once per change (PRX-R04)
  - on_failure: Proxy keeps its last synced config and buffers collected data locally until reconnect (PRX-R05, PRX-R10)
- Contract `jsonrpc_api` [http] API client -> users -> hosts -> items -> triggers -> events -> actions -> discovery -> proxies -> maintenance (USR-R06, USR-R10, HST-R08)
  - idempotency: Read methods are idempotent; write methods apply config changes transactionally and are audited (USR-R10, NF04)
  - on_failure: na: synchronous HTTP; errors return JSON-RPC error codes to the caller
- Contract `action_notifications` [event] events -> media gateway -> webhook endpoint (ACT-R05, ACT-R08, ACT-R09, EVT-R06)
  - idempotency: Escalation steps repeat on configured delays; pause_suppress dampens storms (ACT-R09)
  - on_failure: Failed sends retry per media type; escalation continues on the next step (ACT-R05)
- Contract `network_discovery` [job] discovery -> hosts -> items -> triggers (DSC-R01, DSC-R02, DSC-R03, DSC-R04, ACT-R10)
  - idempotency: Discovery events are emitted once per scan; LLD deduplicates prototypes by discovered macro values (DSC-R05, DSC-R06)
  - on_failure: Failed checks mark the discovery result unavailable; host prototypes are not created for failed checks

---
Gate status: OK
