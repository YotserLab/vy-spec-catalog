# Spec (generated; do not edit)

**Django source of truth for data-center infrastructure, IP addressing, tenancy and permissions with full change logging and webhooks.**  (size M)

**Users:** admin: Superuser who bypasses all object permission checks and manages the instance configuration; staff: Authenticated user whose access is limited to the object permissions and constraints granted to them or their groups; api_client: Integration authenticated with an API token that reads and mutates objects under the token owner's permissions

**Scope:** sites, locations, racks, rack reservations and devices with rack placement; device components (interfaces, console ports, power ports, bays) created from device type templates; cables with polymorphic terminations, compatibility rules and traced cable paths; IP prefixes, IP ranges, IP addresses, VLANs and VRFs with uniqueness and status rules; tenants, tenant groups, contacts and contact groups; object permissions, API tokens, object change logging and webhook event rules

**Out of scope:** circuits, providers and WAN circuit provisioning; virtualization (clusters, virtual machines), wireless LANs and VPN tunnels; power feeds, cooling and module bay inventory depth beyond placement rules; plugins, custom scripts, reports and dashboard widgets; LDAP/SSO authentication backends and user preference internals; GraphQL schema specifics beyond the shared permission model

## dcim (DCI) - Sites, locations, racks, devices, device components and cables with placement, compatibility and path tracing rules.
- **Site**: id, name, slug, status, region_id, site_group_id, tenant_id, facility, description
- **Rack**: id, site_id, location_id, rack_type_id, status, form_factor, width, u_height, starting_unit, airflow, tenant_id
- **RackReservation**: id, rack_id, user_id, status, description
- **DeviceType**: id, manufacturer_id, model, slug, u_height, is_full_depth, is_child_device
- **Device**: id, device_type_id, role_id, site_id, rack_id, location_id, position, face, status, name, serial, platform_id, primary_ip4_id, primary_ip6_id, oob_ip_id, tenant_id
- **DeviceComponent**: id, device_id, name, label, type, cable_termination_id
- **Interface**: id, device_id, name, type, mode, parent_id, untagged_vlan_id, tagged_vlan_ids, primary_mac_address_id
- **Cable**: id, status, type, length, length_unit, color, profile_id
- **CableTermination**: id, cable_id, cable_end, termination_type, termination_id
- **CablePath**: id, path, is_active, is_complete, is_split
- States Device: planned -> staging -> active -> decommissioning -> retired
- States Rack: planned -> active -> reserved | reserved -> active | planned -> reserved
- `DCI-R01` Device status is one of planned, staging, active, decommissioning or retired.
- `DCI-R02` A device must belong to a site, and its rack and location must be consistent with that site.
- `DCI-R03` A rack position must be a multiple of 0.5 rack units and requires a rack face to be set.
- `DCI-R04` A 0U device type cannot be assigned a rack position, and child device types cannot take a face or position.
- `DCI-R05` A device position must fall inside the contiguous free units required by its device type height on the chosen face.
- `DCI-R06` Device names are optional but must be unique when set.
- `DCI-R07` Component names must be unique per device, and components cannot be moved to a different device.
- `DCI-R08` Creating a device auto-creates its console, power, interface and module-bay components from the device type templates.
- `DCI-R09` A new cable must define both A and B terminations, and all terminations on one end must be the same type.
- `DCI-R10` Termination types on opposite ends must be compatible per the compatible-types map, and the same object cannot terminate both ends.
- `DCI-R11` An object can hold at most one cable termination, and objects flagged mark-connected or of nonconnectable type cannot be cabled.
- `DCI-R12` Channel subinterfaces cannot be cabled directly; the parent interface must be terminated instead.
- `DCI-R13` Cable paths store ordered node hops; a path is active only when every cable in it has connected status.
- `DCI-R14` A device primary IPv4 or out-of-band IP must be an IPv4 address assigned to the device or its virtual chassis peers, and primary IPv6 must be IPv6.
- `DCI-R15` An interface parent must belong to the same device or same virtual chassis, and a primary MAC must be assigned to that interface.

**Stories:**
- `DCI-UC01` [P1] Operator racks a device in a site (DCI-R02, DCI-R03, DCI-R05, DCI-R08)
  - Given a device type of 2U and a rack face, when the device is placed at a free position, then its components are created from templates
  - Given an occupied position or insufficient contiguous space, when saving, then validation fails
  - Given a rack from another site, when assigning, then validation fails
- `DCI-UC02` [P1] Operator cables two devices (DCI-R09, DCI-R10, DCI-R11, DCI-R13)
  - Given two compatible interfaces, when a cable is created, then A and B terminations are recorded and a cable path is retraced
  - Given an interface already cabled, when a second cable targets it, then validation fails as duplicate termination
  - Given a channel subinterface, when cabled, then validation fails directing to the parent interface
- `DCI-UC03` [P2] Operator assigns management IPs to a device (DCI-R14)
  - Given an IPv4 address assigned to the device interface, when set as primary_ip4, then it is accepted
  - Given an IPv6 address, when set as primary_ip4, then validation fails on address family
- `DCI-UC04` [P2] Operator builds a virtual chassis member relationship (DCI-R15)
  - Given two devices in the same virtual chassis, when one interface parents another, then it is accepted
  - Given interfaces on different devices outside the chassis, when parenting, then validation fails

## ipam (IPA) - IP prefixes, ranges, addresses, VLANs, VLAN groups, VRFs and their uniqueness, status and Q-in-Q rules.
- **VRF**: id, name, rd, enforce_unique, description
- **Prefix**: id, prefix, vrf_id, tenant_id, vlan_id, status, role_id, is_pool, mark_utilized, depth, children_count
- **IPRange**: id, start_address, end_address, vrf_id, status, mark_populated
- **IPAddress**: id, address, vrf_id, tenant_id, status, role, dns_name, assigned_object_type, assigned_object_id, nat_inside_id
- **VLANGroup**: id, name, slug, scope_type, scope_id, vid_ranges, min_vid, max_vid
- **VLAN**: id, site_id, group_id, vid, name, tenant_id, status, role_id, qinq_svlan_id, qinq_role
- States Prefix: container -> active | reserved | deprecated
- States IPAddress: active -> reserved | deprecated | dhcp | slaac
- States VLAN: active -> reserved | deprecated
- `IPA-R01` A prefix mask length of zero is rejected and host bits are cleared so the stored value is always a CIDR network.
- `IPA-R02` Duplicate prefix detection is enforced per VRF when the VRF has enforce_unique, or globally when ENFORCE_GLOBAL_UNIQUE applies to unscoped prefixes.
- `IPA-R03` An IP address mask length of zero is rejected, and network or broadcast addresses cannot be assigned to an interface except at /31, /32, /127 or /128.
- `IPA-R04` Duplicate IP detection uses the same VRF/global scoping as prefixes, and addresses with non-unique roles are exempt from the check.
- `IPA-R05` IP addresses cannot be created inside an IP range marked mark_populated for the same VRF.
- `IPA-R06` SLAAC status may only be assigned to IPv6 addresses.
- `IPA-R07` An IP address designated as primary or out-of-band for its parent cannot be reassigned to a different parent object.
- `IPA-R08` VLAN IDs are integers between 1 and 4094 and must be unique per VLAN group, as must the VLAN name.
- `IPA-R09` A VLAN vid must fall inside the vid ranges of its group, and a site-scoped group cannot hold a VLAN from a different site.
- `IPA-R10` Only Q-in-Q customer VLANs may reference a service VLAN, and a customer-role VLAN must reference one.
- `IPA-R11` Prefix status is one of container, active, reserved or deprecated, where container organizes child prefixes.
- `IPA-R12` Prefix depth and child counts are cached fields recomputed when prefix containment changes.
- `IPA-R13` VRF-scoped objects such as prefixes and addresses are protected from deletion while referenced.

**Stories:**
- `IPA-UC01` [P1] Operator carves a prefix hierarchy (IPA-R01, IPA-R11, IPA-R12)
  - Given a /16 prefix, when a /24 child is created, then the parent depth and child counts update
  - Given a prefix with host bits set, when saved, then it is normalized to the CIDR network
  - Given a /0 prefix, when saving, then validation fails
- `IPA-UC02` [P1] Operator assigns IP addresses within a VRF (IPA-R02, IPA-R03, IPA-R04, IPA-R06)
  - Given a VRF with enforce_unique, when a duplicate address is added, then validation fails naming the existing object
  - Given the same address in a different VRF, when added, then it is accepted
  - Given an IPv4 address with SLAAC status, when saving, then validation fails
- `IPA-UC03` [P1] Operator builds VLANs inside a group (IPA-R08, IPA-R09)
  - Given a VLAN group with vid range 100-199, when a VLAN with vid 50 is added, then validation fails
  - Given two VLANs in the same group with the same vid, when saving the second, then the unique constraint rejects it
- `IPA-UC04` [P2] Operator configures Q-in-Q VLAN stacking (IPA-R10)
  - Given a service VLAN, when a customer VLAN references it with customer role, then it is accepted
  - Given a non-customer VLAN referencing a service VLAN, when saving, then validation fails
- `IPA-UC05` [P2] Operator allocates the next free IP from a prefix (IPA-R04, IPA-R05)
  - Given a prefix with used addresses, when the next available IP is requested, then an unused address inside the prefix is returned
  - Given a populated range covering an address, when creating it manually, then validation fails

## tenancy (TEN) - Tenants, nested tenant groups, contacts and contact groups used to organize customers across objects.
- **TenantGroup**: id, name, slug, parent_id, description
- **Tenant**: id, name, slug, group_id, description
- **ContactGroup**: id, name, parent_id, description
- **Contact**: id, name, email, phone, tenant_id, contact_group_id, contact_type_id, comments
- `TEN-R01` Tenant names and slugs must be unique within their tenant group, including ungrouped tenants.
- `TEN-R02` Deleting a tenant group is refused when ungrouping its tenants, including descendants, would create duplicate names or slugs.
- `TEN-R03` Tenant groups are nested through an ltree path so descendants can be queried efficiently.
- `TEN-R04` Tenants can be linked to infrastructure objects such as sites, racks, prefixes, VLANs and IP addresses.
- `TEN-R05` Contacts belong to a tenant optionally and carry a type from the contact type dictionary.
- `TEN-R06` Contact groups are nested ltree groups with names unique per parent.
- `TEN-R07` Deleting a tenant group does not delete its tenants; they are ungrouped unless the uniqueness guard blocks it.

**Stories:**
- `TEN-UC01` [P1] Operator organizes customers into tenant groups (TEN-R01, TEN-R03)
  - Given two tenants with the same name in the same group, when saving the second, then the unique constraint rejects it
  - Given nested groups, when listing descendants, then the ltree path returns all children
- `TEN-UC02` [P1] Operator assigns a tenant to a prefix (TEN-R04)
  - Given a tenant, when set on a prefix, then the prefix is filtered and reported under that tenant
  - Given a tenant referenced by objects, when deleting, then the references are protected by on-delete rules
- `TEN-UC03` [P2] Operator deletes a tenant group (TEN-R02, TEN-R07)
  - Given a group whose tenants would collide after ungrouping, when deleting the group, then the operation is refused
  - Given a group with no collisions, when deleting, then its tenants become ungrouped

## access (ACC) - User accounts, object permissions with queryset constraints, groups and API tokens governing REST and GraphQL access.
- **User**: id, username, email, is_active, is_superuser, is_staff, date_joined, last_login
- **Token**: id, user_id, key_digest, description, expires, allowed_ips, write_enabled
- **ObjectPermission**: id, name, description, enabled, object_types, actions, constraints, users, groups
- States User: active -> disabled
- States Token: valid -> expired
- `ACC-R01` An object permission grants a set of actions on selected object types to selected users and groups, optionally narrowed by JSON queryset constraints.
- `ACC-R02` Granted actions include view, add, change and delete plus any custom registered actions.
- `ACC-R03` Disabled object permissions grant nothing even if otherwise matched.
- `ACC-R04` Superusers bypass object permission checks entirely.
- `ACC-R05` Restricted querysets apply the effective permission set to every list, detail and write operation for non-superusers.
- `ACC-R06` Users can belong to groups whose permissions are merged with direct user permissions.
- `ACC-R07` API tokens authenticate REST and GraphQL requests on behalf of their owning user and inherit that user's object permissions.
- `ACC-R08` A token can be restricted to specific client IPs and can have write operations disabled.
- `ACC-R09` Tokens expire at a configured datetime and store only a digest of the key, never the plaintext.
- `ACC-R10` Inactive users cannot authenticate even if they hold valid permissions or tokens.

**Stories:**
- `ACC-UC01` [P1] Admin grants read-only access to a subset of devices (ACC-R01, ACC-R02, ACC-R05)
  - Given a permission with view action on devices constrained to a site, when a member lists devices, then only matching devices are returned
  - Given the permission disabled, when listing, then no devices are visible through it
- `ACC-UC02` [P1] Integration uses an API token (ACC-R07, ACC-R08, ACC-R09)
  - Given a valid token, when calling the API, then requests run as the token owner
  - Given a token past its expiry, when calling the API, then authentication fails
  - Given a request from a disallowed IP, when using a restricted token, then it is rejected
- `ACC-UC03` [P2] Admin removes a user's access (ACC-R10, ACC-R06)
  - Given an inactive user, when authenticating, then login is refused regardless of permissions
  - Given a user removed from a group, when loading permissions, then group-granted actions disappear

## changes (CHG) - Object change logging for every mutation and webhook event rules that dispatch HTTP notifications.
- **ObjectChange**: id, time, user_id, user_name, request_id, action, changed_object_type, changed_object_id, related_object_type, related_object_id, object_repr, message, prechange_data, postchange_data
- **EventRule**: id, name, type, action_object_type, action_object_id, enabled, conditions, action_type
- **Webhook**: id, name, payload_url, http_method, http_content_type, additional_headers, body_template, secret, ssl_verification, ca_file_path, timeout
- `CHG-R01` Every create, update or delete on a change-logged model writes an ObjectChange with action, user, request id, timestamp and pre/post JSON data.
- `CHG-R02` ObjectChange actions are exactly create, update and delete.
- `CHG-R03` Changes to component models record the parent object as the related object so they surface in the parent's changelog.
- `CHG-R04` ObjectChange records the user name and a request id correlating the change to the originating request.
- `CHG-R05` Webhooks are dispatched through event rules that filter by action types and object types and evaluate optional conditions.
- `CHG-R06` Event rules can be disabled without deleting the webhook configuration.
- `CHG-R07` Webhook requests support configurable HTTP method, content type, additional Jinja2-rendered headers and body template.
- `CHG-R08` When a webhook secret is set, requests carry an X-Hook-Signature HMAC hex digest of the payload.
- `CHG-R09` Webhook SSL verification is enabled by default and a CA file path is only valid while verification is enabled.
- `CHG-R10` Delete events serialize the object payload eagerly at enqueue time because the object becomes inaccessible after deletion.
- `CHG-R11` Queued event payloads serialize lazily on first access so duplicate enqueues within a request see the latest state.
- `CHG-R12` Object change history is exposed through the REST API for auditing.

**Stories:**
- `CHG-UC01` [P1] Operator audits who changed an object (CHG-R01, CHG-R03, CHG-R04)
  - Given an interface was edited, when viewing the device changelog, then the interface change appears with user, time and request id
  - Given an object was created, when its history is listed, then a create record with post-change data exists
- `CHG-UC02` [P1] Integration receives a webhook on object change (CHG-R05, CHG-R07, CHG-R08)
  - Given a webhook subscribed to device updates, when a device is saved, then an HTTP request is queued with the serialized object
  - Given a secret configured, when the webhook fires, then the request includes a valid X-Hook-Signature
  - Given the event rule disabled, when the object changes, then no webhook is sent
- `CHG-UC03` [P2] Operator deletes an object and webhook consumers still get data (CHG-R10, CHG-R11)
  - Given an object is deleted, when the delete event is processed, then the payload contains the frozen pre-delete data
  - Given the same event enqueued twice in one request, when processed, then consumers see the latest serialized state

## Non-functional
- `NF01` Restricted querysets filter every object list and write by the effective object permissions of the requesting user or token.
- `NF02` Object changes are recorded synchronously with the mutation inside the same transaction and carry a request id for correlation.
- `NF03` Prefix containment, depth and child counts are maintained as cached database fields updated on save.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream netbox-community/netbox at commit 7bc9aa6a9edf6f4f1ef0fa8fc226babfb3c5bb8e on the main branch.
- `A02` Device and prefix status fields are choice sets whose transitions are convention-driven; no enforced state machine was found in the models.
- `A03` Webhook delivery is asynchronous via queued events; retry and dead-letter policy was not fully traced.

## Constraints
- **team**: na: upstream is a community open-source project; the catalog entry documents existing behavior
- **deadline**: na: self-hosted source-of-truth tool with no delivery deadline
- **budget_monthly**: na: zero recurring cost - Django app on PostgreSQL and Redis
- **infra_allowed**: ['single application host running gunicorn plus rq workers', 'PostgreSQL database', 'Redis for caching and the background job queue', 'outbound HTTPS from webhooks to consumer endpoints']
- **infra_forbidden**: ['kafka']

## Technical plan
- **language_runtime**: Python with Django and Django REST Framework
- **datastore**: PostgreSQL as the required database
- **cache_queue**: Redis for caching and django-rq background jobs
- **api**: REST via DRF plus a Strawberry GraphQL schema
- **delivery**: synchronous change logging and queued webhook events
- `D01` Django monolith with per-app modules (dcim, ipam, tenancy, access, changes) sharing one database
  - because: upstream NetBox is a single Django project; constraints.infra_allowed assumes one app host with workers
  - rejected: splitting domains into separately deployed services
  - accepted_loss: one deployable couples all domains to the same release
  - revisit_when: a domain must scale or deploy independently
- `D02` object-level permissions enforced inside restricted querysets on every list and write
  - because: NF01 requires every object list and write filtered by effective permissions
  - rejected: permission checks only at the view or route layer
  - accepted_loss: queryset filtering adds join cost on every request
  - revisit_when: permission evaluation becomes a measurable bottleneck
- `D03` synchronous ObjectChange writes inside the mutation transaction plus queued webhook dispatch
  - because: NF02 requires change records atomic with the mutation; CHG-R10 serializes delete payloads eagerly at enqueue time
  - rejected: fully asynchronous change logging
  - accepted_loss: webhook delivery lags the mutation by queue latency
  - revisit_when: consumers need stronger ordering or lower webhook latency
- `D04` cached database fields for prefix containment, depth and child counts
  - because: NF03 keeps tree aggregates correct without recursive queries on every read
  - rejected: computing aggregates on demand per request
  - accepted_loss: cached fields must be maintained on every save path
  - revisit_when: aggregate drift proves maintenance costlier than query cost

## Data model
- **User**: id, username, email, is_active, is_superuser, is_staff, date_joined, last_login
- **Token**: id, user_id, key_digest, description, expires, allowed_ips, write_enabled
  - user_id -> User (many-to-one)
- **ObjectPermission**: id, name, description, enabled, object_types, actions, constraints, users, groups
  - users -> User (many-to-many)
- **ObjectChange**: id, time, user_id, user_name, request_id, action, changed_object_type, changed_object_id, related_object_type, related_object_id, object_repr, message, prechange_data, postchange_data
  - user_id -> User (many-to-one)
- **EventRule**: id, name, type, action_object_type, action_object_id, enabled, conditions, action_type
- **Webhook**: id, name, payload_url, http_method, http_content_type, additional_headers, body_template, secret, ssl_verification, ca_file_path, timeout
- **Site**: id, name, slug, status, region_id, site_group_id, tenant_id, facility, description
  - tenant_id -> Tenant (many-to-one)
- **Rack**: id, site_id, location_id, rack_type_id, status, form_factor, width, u_height, starting_unit, airflow, tenant_id
  - site_id -> Site (many-to-one)
  - tenant_id -> Tenant (many-to-one)
- **RackReservation**: id, rack_id, user_id, status, description
  - rack_id -> Rack (many-to-one)
  - user_id -> User (many-to-one)
- **DeviceType**: id, manufacturer_id, model, slug, u_height, is_full_depth, is_child_device
- **Device**: id, device_type_id, role_id, site_id, rack_id, location_id, position, face, status, name, serial, platform_id, primary_ip4_id, primary_ip6_id, oob_ip_id, tenant_id
  - device_type_id -> DeviceType (many-to-one)
  - site_id -> Site (many-to-one)
  - rack_id -> Rack (many-to-one)
  - tenant_id -> Tenant (many-to-one)
  - primary_ip4_id -> IPAddress (many-to-one)
  - primary_ip6_id -> IPAddress (many-to-one)
- **DeviceComponent**: id, device_id, name, label, type, cable_termination_id
  - device_id -> Device (many-to-one)
  - cable_termination_id -> CableTermination (many-to-one)
- **Interface**: id, device_id, name, type, mode, parent_id, untagged_vlan_id, tagged_vlan_ids, primary_mac_address_id
  - device_id -> Device (many-to-one)
  - parent_id -> Interface (many-to-one)
  - untagged_vlan_id -> VLAN (many-to-one)
  - tagged_vlan_ids -> VLAN (many-to-many)
- **Cable**: id, status, type, length, length_unit, color, profile_id
- **CableTermination**: id, cable_id, cable_end, termination_type, termination_id
  - cable_id -> Cable (many-to-one)
- **CablePath**: id, path, is_active, is_complete, is_split
- **VRF**: id, name, rd, enforce_unique, description
- **Prefix**: id, prefix, vrf_id, tenant_id, vlan_id, status, role_id, is_pool, mark_utilized, depth, children_count
  - vrf_id -> VRF (many-to-one)
  - tenant_id -> Tenant (many-to-one)
  - vlan_id -> VLAN (many-to-one)
- **IPRange**: id, start_address, end_address, vrf_id, status, mark_populated
  - vrf_id -> VRF (many-to-one)
- **IPAddress**: id, address, vrf_id, tenant_id, status, role, dns_name, assigned_object_type, assigned_object_id, nat_inside_id
  - vrf_id -> VRF (many-to-one)
  - tenant_id -> Tenant (many-to-one)
  - nat_inside_id -> IPAddress (many-to-one)
- **VLANGroup**: id, name, slug, scope_type, scope_id, vid_ranges, min_vid, max_vid
- **VLAN**: id, site_id, group_id, vid, name, tenant_id, status, role_id, qinq_svlan_id, qinq_role
  - site_id -> Site (many-to-one)
  - group_id -> VLANGroup (many-to-one)
  - tenant_id -> Tenant (many-to-one)
  - qinq_svlan_id -> VLAN (many-to-one)
- **TenantGroup**: id, name, slug, parent_id, description
  - parent_id -> TenantGroup (many-to-one)
- **Tenant**: id, name, slug, group_id, description
  - group_id -> TenantGroup (many-to-one)
- **ContactGroup**: id, name, parent_id, description
  - parent_id -> ContactGroup (many-to-one)
- **Contact**: id, name, email, phone, tenant_id, contact_group_id, contact_type_id, comments
  - tenant_id -> Tenant (many-to-one)
  - contact_group_id -> ContactGroup (many-to-one)

## Contracts
- Contract `rest_api` [http] api_client -> dcim -> ipam -> tenancy -> access (DCI-R01, DCI-R02, IPA-R01, IPA-R02, TEN-R01, ACC-R01)
  - idempotency: writes are plain CRUD; change logging makes retried mutations visible per CHG-R01
- Contract `graphql_api` [http] api_client -> dcim -> ipam (DCI-R02, IPA-R02, ACC-R05)
  - idempotency: queries are read-only; mutations follow the same permission and validation rules as REST
- Contract `change_logging` [event] ['dcim', 'ipam', 'tenancy', 'access'] -> changes (CHG-R01, CHG-R02, CHG-R03, CHG-R04)
  - idempotency: each mutation writes exactly one ObjectChange per CHG-R01 and CHG-R02
  - on_failure: na: logging is synchronous inside the mutation transaction per NF02, so it cannot fail independently
- Contract `webhook_delivery` [event] changes -> webhook_consumer (CHG-R05, CHG-R06, CHG-R07, CHG-R08, CHG-R09, CHG-R10, CHG-R11)
  - idempotency: event rules filter actions and object types; delete payloads serialize eagerly at enqueue time per CHG-R10
  - on_failure: na: upstream webhook retry and dead-letter policy is not fully traced (A03)

---
Gate status: OK
