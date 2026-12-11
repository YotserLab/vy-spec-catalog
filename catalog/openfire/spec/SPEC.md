# Spec (generated; do not edit)

**Open-source XMPP server that federates user accounts, roster contacts, group chat rooms and publish-subscribe services across client sessions.**  (size L)

**Users:** user: Registered XMPP user with a bare JID who owns a roster, can join rooms and subscribe to pubsub nodes; anonymous_user: Unauthenticated guest holding an anonymous SASL session when anonymous login is enabled; admin: Operator with access to the admin console or REST API who manages users, groups, rooms, providers and server configuration; component: External XMPP component service that connects to the server to handle a dedicated JID domain

**Scope:** user accounts and account providers (native, JDBC, LDAP, POP3, hybrid with per-user mapping), user properties and in-band registration; authentication: SASL mechanism negotiation, anonymous and registered-only policies, brute-force lockout, per-user login limits, auth tokens; client, server-to-server and component sessions, resource binding, presence priorities, directed presence, stream management resumption; contact roster with subscription states, pending subscribe/unsubscribe requests and shared groups merged into the roster; groups with shared-roster visibility modes; multi-user chat rooms with affiliations, roles, moderation actions, history and room configuration; privacy lists that allow or deny presence and message stanzas per contact; message routing to the highest-priority resource, offline message storage and delivery on reconnect; publish-subscribe nodes, subscriptions and personal event publishing; admin accounts, group-based admins, security audit events and encrypted system properties

**Out of scope:** plugins shipped or contributed separately (archives, monitoring, REST API details, file transfer, push, gateways to other networks); admin console JSP/HTML presentation and i18n catalogs; certificate management internals, TLS/STARTTLS handshake mechanics and clustering implementation details; LDAP/Active Directory schema details beyond provider selection rules; message archiving, carbons plugin behavior and push notification specifics; database schema migrations and provider-specific SQL

## accounts (USR) - User accounts backed by pluggable providers (native, JDBC, LDAP, POP3, hybrid), user properties and in-band registration.
- **UserAccount**: username, name, email, creation_date, modification_date, name_visible, email_visible, provider
- **UserProperty**: username, name, value
- **UserProvider**: class_name, property_mapping, hybrid_order
- `USR-R01` Usernames are stored lowercase-insensitive per provider contract and must form a valid XMPP node name; invalid names are rejected at creation.
- `USR-R02` A user account is bound to exactly one configured UserProvider chosen by class name; the provider decides how credentials and attributes are stored.
- `USR-R03` The hybrid provider delegates each account operation to the provider mapped for that username, so one server can mix native, JDBC and LDAP-backed accounts.
- `USR-R04` User attributes (name, email) and visibility flags are optional properties; name and email can each be marked visible or hidden from other users.
- `USR-R05` Account creation and modification timestamps are set by the server; creation date is assigned at creation and modification date updates on change.
- `USR-R06` In-band registration is enabled by default and lets an unauthenticated session create an account with username, password, name and email through the registration form.
- `USR-R07` When in-band registration is disabled, registration get/set/remove requests are answered with a forbidden error.
- `USR-R08` An authenticated user can delete their own account in-band, which also deletes their roster and removes them from all groups and closes their sessions.
- `USR-R09` A user cannot change their password through registration when the provider is external/read-only or when the change-password setting is disabled.
- `USR-R10` Deleting a user fires a user-deleting event so listeners (for example admin lists) can clean up references before the account is removed.
- `USR-R11` External providers (LDAP, JDBC, POP3) can map XMPP usernames to provider-specific identifiers via an authorization mapping so the XMPP name differs from the directory name.

**Stories:**
- `USR-UC01` [P1] New user registers an account in-band and then authenticates (USR-R06, USR-R07, USR-R02)
  - Given registration is enabled, when an unauthenticated client submits the registration form, then a new account exists and the user can authenticate
  - Given registration is disabled by admin, when a client submits a registration set, then the server replies forbidden
- `USR-UC02` [P1] Admin provisions users through the configured provider (USR-R02, USR-R03, USR-R04)
  - Given a hybrid provider with JDBC for staff and LDAP for directory users, when admin creates a user in each backend, then both accounts authenticate through the same server
- `USR-UC03` [P2] User deletes their own account in-band (USR-R08, USR-R10)
  - Given an authenticated session, when the user sends a registration remove, then the account, roster and group memberships are deleted and the session is closed

## authentication (AUT) - SASL authentication for client connections, policy gates for anonymous and registered-only logins, brute-force lockout and per-account login limits.
- **SaslMechanism**: name, channel_binding, scram_family
- **AuthToken**: username, session_id, anonymous
- **LockOutFlag**: username, start_time, end_time, failed_attempts
- States LockOutFlag: active -> expired | cleared
- `AUT-R01` The server advertises only SASL mechanisms eligible for the session, including PLAIN, SCRAM-SHA-1/256/512 variants, DIGEST-MD5, EXTERNAL and ANONYMOUS when enabled.
- `AUT-R02` SCRAM mechanisms are offered only when the user's provider stores SCRAM credentials (salt, iterations, keys) and the connection can supply required channel-binding data for -PLUS variants.
- `AUT-R03` Anonymous login is offered only when anonymous login is enabled and the connecting IP is allowed by the anonymous IP restriction.
- `AUT-R04` When only-registered-users login is enabled, anonymous sessions are rejected after authentication.
- `AUT-R05` Failed authentication attempts are counted per account; exceeding the configured threshold locks the account for a configurable duration.
- `AUT-R06` A locked account cannot authenticate until the lockout expires or an admin clears it; the lockout provider is the single source of lock state shared across a cluster.
- `AUT-R07` Login attempts per account and per IP address are limited by configured maximums to slow brute force and credential stuffing.
- `AUT-R08` Successful SASL authentication produces an AuthToken that marks the session authenticated and anonymous tokens carry the anonymous flag.
- `AUT-R09` A mechanism downgrade or missing channel binding must not silently weaken a SCRAM-SHA-*-PLUS exchange; ineligible mechanisms are filtered from the advertised list.
- `AUT-R10` Shared-secret authentication, when enabled, yields an anonymous authorization rather than a registered account.

**Stories:**
- `AUT-UC01` [P1] Registered user authenticates with a password over SASL (AUT-R01, AUT-R02, AUT-R08)
  - Given a user with SCRAM credentials, when the client selects SCRAM-SHA-256, then the challenge exchange completes and the session becomes authenticated
  - Given a client offering only ineligible mechanisms, when authentication starts, then the server does not advertise them
- `AUT-UC02` [P2] Attacker triggers brute-force lockout on an account (AUT-R05, AUT-R06, AUT-R07)
  - Given repeated failed logins for one account, when the failure threshold is reached, then the account is locked and further attempts are refused until unlock
- `AUT-UC03` [P2] Admin disables anonymous access (AUT-R03, AUT-R04)
  - Given anonymous login disabled, when a guest tries ANONYMOUS SASL, then the mechanism is not offered or the session is rejected

## sessions (SES) - Client, server-to-server and component session lifecycle, resource binding, presence priority, directed presence and XEP-0198 stream management.
- **ClientSession**: address, username, resource, auth_token, presence, stream_id
- **ServerSession**: remote_domain, verified
- **ComponentSession**: component_jid, service_domain
- States ServerSession: pending -> verified -> closed | failed
- `SES-R01` A client connection starts unauthenticated; the session has no routable JID until SASL authentication and resource binding complete.
- `SES-R02` Resource binding assigns the full JID node@domain/resource; multiple resources of one user may be online simultaneously.
- `SES-R03` When several resources of a user are available, full stanzas are routed to the resource(s) with the highest presence priority; equal priorities receive copies.
- `SES-R04` Sending negative (unavailable) presence makes the resource unavailable and stops it from receiving routed messages, but the session may remain connected.
- `SES-R05` Directed presence temporarily extends a user's effective presence to a specific contact without changing the roster subscription.
- `SES-R06` Stream management (XEP-0198) lets a client resume an interrupted session by stream id and last handled stanza id, avoiding message loss during reconnects.
- `SES-R07` Server-to-server sessions negotiate domain verification before stanzas are routed between domains; an unverified server session cannot exchange user traffic.
- `SES-R08` Component sessions connect as a trusted service for a dedicated domain and receive stanzas routed to that domain by configuration.
- `SES-R09` A session initialization happens once after the first available presence, delivering offline messages, pending subscription requests and presence statuses are pushed to the client.
- `SES-R10` Closing the last session of a user leaves the user offline; presence of other resources is unaffected.
- `SES-R11` Presence priority is an integer where higher values win routing; resources with priority below zero are treated as unavailable for routing.

**Stories:**
- `SES-UC01` [P1] User connects, authenticates and becomes reachable (SES-R01, SES-R02, SES-R09, SES-R11)
  - Given valid credentials, when the client binds a resource and sends available presence, then the session is initialized and receives pending data
  - Given two resources with priorities 5 and 1, when a message arrives for the bare JID, then it is routed to the priority-5 resource
- `SES-UC02` [P2] Mobile client resumes a dropped stream (SES-R06)
  - Given an enabled stream-management session that dropped, when the client resumes with the stream id and last handled id, then unacknowledged stanzas are retransmitted
- `SES-UC03` [P2] Federated server delivers stanzas between domains (SES-R07)
  - Given two verified server sessions, when a user on domain A messages a user on domain B, then the stanza is routed through the verified session

## roster (ROS) - Per-user contact list with XMPP presence subscription lifecycle, pending requests and roster push notifications.
- **RosterItem**: jid, subscription, ask, recv, nickname, groups, sub_type, server_groups
- States RosterItem: none -> to | from | both | pending_out | pending_in -> none
- `ROS-R01` Each user owns a roster of RosterItems keyed by contact bare JID; items persist across sessions.
- `ROS-R02` Subscription state is derived from two pending flags - ask (outgoing request) and recv (incoming request), each being none, subscribe or unsubscribe.
- `ROS-R03` A contact subscription becomes 'to' when the local user subscribes to the contact's presence and the contact has not subscribed back; 'from' is the inverse; 'both' means mutual subscription.
- `ROS-R04` An outgoing subscribe with no answer sets ask=subscribe; an incoming subscribe sets recv=subscribe until the user answers.
- `ROS-R05` Answering an incoming subscribe with a subscription creates mutual 'both' only when the user also subscribed to the contact; otherwise the states stay asymmetric.
- `ROS-R06` Removing a roster item deletes the item and sends an unsubscribe to the contact so the remote roster is updated.
- `ROS-R07` Every roster change (add, remove, rename, group change, subscription change) triggers a roster push to all of the user's sessions so clients stay in sync.
- `ROS-R08` Roster items can carry a nickname and belong to one or more user-defined groups for organization.
- `ROS-R09` Contacts that are members of a visible shared group appear in the user's roster automatically with a server-managed group marker, without a stored roster item.
- `ROS-R10` An incoming presence subscribe from a contact is processed according to the contact's privacy lists before reaching the user.
- `ROS-R11` Duplicate roster items for the same JID are not allowed; adding an existing JID updates the existing item instead.

**Stories:**
- `ROS-UC01` [P1] User adds a contact and subscribes to presence (ROS-R01, ROS-R03, ROS-R04)
  - Given a user adds a contact JID, when the user sends subscribe, then a roster item exists with ask=subscribe until the contact answers
  - Given the contact accepts, when the roster updates, then the item becomes mutual 'both' and a roster push is sent
- `ROS-UC02` [P1] User answers an incoming subscription request (ROS-R04, ROS-R05, ROS-R07)
  - Given a contact sent subscribe, when the user accepts and subscribes back, then recv and ask clear and the subscription becomes 'both'
  - Given the user declines, when the decline is processed, then the pending request clears and no subscription is stored
- `ROS-UC03` [P2] Shared group members appear automatically in rosters (ROS-R09)
  - Given a group shared with all users, when a user opens their roster, then group members appear as roster entries marked as server groups

## groups (GRP) - Named groups with members and administrators, plus shared-group visibility modes that expose group members on other users' rosters.
- **Group**: name, description, members, administrators, shared_visibility, properties
- **GroupJID**: group_name, host
- `GRP-R01` A group has a unique name, an optional description, a member list and a separate administrator list; members and administrators are JIDs.
- `GRP-R02` Group names must be valid XMPP node names; invalid or duplicate names are rejected on create or rename.
- `GRP-R03` Renaming a group updates its JID and all references to the old name; a rename fails if the new name is invalid or already taken.
- `GRP-R04` Shared-group visibility is one of nobody (members hidden), everybody (members visible to all users) or onlyGroup (members visible only to users of selected groups).
- `GRP-R05` When visibility is onlyGroup, the group lists which other groups may see its members; visibility to users of the same group is configured through the same property.
- `GRP-R06` Members of a shared group appear in other users' rosters as server-managed contacts marked as belonging to that group, and cannot be edited like normal roster items.
- `GRP-R07` Group administrators are group members with elevated rights to manage membership and properties of that group only.
- `GRP-R08` Deleting a user removes them from every group's member and administrator lists.
- `GRP-R09` Group properties (for example display name, shared roster flags) are stored per group and read through the group provider.
- `GRP-R10` Group membership queries must use the group provider so hybrid backends (native, JDBC, LDAP) stay consistent.

**Stories:**
- `GRP-UC01` [P1] Admin creates a group and shares its members (GRP-R01, GRP-R02, GRP-R04, GRP-R06)
  - Given admin creates a group with members and visibility everybody, when a user opens their roster, then group members appear as server-group contacts
  - Given visibility nobody, when a user opens their roster, then group members do not appear
- `GRP-UC02` [P2] Group admin manages membership of their group (GRP-R07, GRP-R10)
  - Given a user is an administrator of one group, when they add a member, then membership updates only for that group
- `GRP-UC03` [P3] Admin renames a group (GRP-R03)
  - Given an existing group, when admin renames it to a valid unique name, then the group JID and references use the new name

## muc (MUC) - Multi-user chat service with rooms, long-lived affiliations (owner, admin, member, outcast) and per-visit roles (moderator, participant, visitor) governing moderation.
- **MUCRoom**: room_jid, name, subject, members_only, moderated, locked, password_protected, persistent, history_strategy, affiliations, configuration
- **MUCOccupant**: jid, role, affiliation, nickname
- States MUCOccupant: none -> visitor | participant | moderator -> none
- `MUC-R01` A room JID is room@service.host/nick; occupants join with a nickname that must be unique among current occupants.
- `MUC-R02` Affiliation is long-lived (owner, admin, member, outcast, none); role is per-visit (moderator, participant, visitor, none) and is derived from affiliation plus room moderation settings.
- `MUC-R03` Outcast affiliation always forbids joining the room; members-only rooms admit only owner, admin or member affiliations.
- `MUC-R04` In a moderated room, unaffiliated occupants join as visitors without voice; affiliated members join as participants; owners and admins join as moderators.
- `MUC-R05` In a non-moderated room, occupants with member affiliation or better join as participants; unaffiliated occupants also join as participants.
- `MUC-R06` Only the room owner (or server admin when configured) can grant or revoke admin affiliation and transfer ownership; admins can manage member and outcast affiliations.
- `MUC-R07` Moderators and room admins can kick occupants and ban users (which grants outcast affiliation); banned users cannot rejoin while the affiliation persists.
- `MUC-R08` A locked room rejects new occupants but keeps current occupants; unlocking restores joins.
- `MUC-R09` A password-protected room requires the configured password to join; occupants can change subject only when room configuration allows it.
- `MUC-R10` Room history is stored per the room's history strategy and sent to new occupants according to that strategy when they join.
- `MUC-R11` Destroying a room removes the room and all affiliation records; persistent rooms can be re-created, non-persistent configuration is lost.
- `MUC-R12` Room affiliation changes are broadcast as presence updates so occupants see role changes in real time.
- `MUC-R13` Members-only persistent rooms support registration where an occupant registers a reserved nick that future joins must use.

**Stories:**
- `MUC-UC01` [P1] User joins an open room and chats (MUC-R01, MUC-R04, MUC-R05)
  - Given an open non-moderated room, when a user joins with a free nickname, then they become a participant and can send messages
  - Given a nickname already taken, when the user joins, then the join is rejected
- `MUC-UC02` [P1] Moderator kicks a disruptive occupant (MUC-R02, MUC-R07)
  - Given a moderator occupant, when they kick another occupant, then the target leaves and others see the role/presence change
  - Given a ban action, when processed, then the target's affiliation becomes outcast and they cannot rejoin
- `MUC-UC03` [P2] Admin configures a members-only room (MUC-R03, MUC-R06, MUC-R08)
  - Given a members-only room, when a non-member tries to join, then the join is forbidden
  - Given the room is locked, when a member tries to join, then the join is rejected until unlock
- `MUC-UC04` [P3] Room owner destroys the room (MUC-R11)
  - Given the room owner, when they destroy the room, then all occupants are disconnected and affiliation data is removed

## privacy (PRV) - Per-user privacy lists that allow or deny incoming presence, message and IQ stanzas based on ordered rules matching JID, roster group or subscription type.
- **PrivacyList**: user_jid, name, is_default, items
- **PrivacyItem**: type, value, action, order, filter_message, filter_presence_in, filter_presence_out, filter_iq
- `PRV-R01` Each user can own multiple named privacy lists; at most one list is marked default and applies to all sessions including offline analysis.
- `PRV-R02` When no default list exists and no active list is set for a session, all incoming communication is allowed.
- `PRV-R03` An active list set on a session overrides the default list for the duration of that session only.
- `PRV-R04` Privacy items are evaluated in ascending order and the first matching rule decides allow or deny; no further rules are evaluated.
- `PRV-R05` A privacy item matches by type jid (resource, domain or bare JID match), group (contact belongs to a roster group) or subscription (contact subscription status matches).
- `PRV-R06` Each privacy item can restrict which stanza kinds it filters (message, presence-in, presence-out and IQ); an item with no filter defined blocks all stanzas it matches.
- `PRV-R07` Denied stanzas are silently dropped for the user; the sender is not notified of the block.
- `PRV-R08` Stanzas sent by the server itself are never blocked by privacy lists.
- `PRV-R09` When a user is offline, the default list is still consulted to decide whether incoming messages are stored offline or discarded.
- `PRV-R10` Privacy lists apply to incoming communication toward the list owner; they do not filter what the owner sends to others.

**Stories:**
- `PRV-UC01` [P1] User blocks a contact's messages via a privacy list (PRV-R01, PRV-R04, PRV-R05, PRV-R06, PRV-R07)
  - Given a default list with a deny rule for a contact JID filtering messages, when that contact sends a message, then the message is dropped and never stored offline
  - Given the same list has an allow rule ordered first for another JID, when that contact messages, then the message is delivered
- `PRV-UC02` [P2] User activates a privacy list for one session (PRV-R03)
  - Given a user has a default list and a stricter work list, when the work session activates the work list, then only that session applies the stricter rules while other sessions use the default

## messaging (MSG) - Stanza routing between JIDs with highest-priority resource delivery and persistent offline message storage replayed on reconnect.
- **OfflineMessage**: username, message_xml, creation_date
- **StoredPacket**: recipient_jid, sender_jid, stanza_type
- States OfflineMessage: stored -> delivered | expired
- `MSG-R01` A message addressed to a full JID (node@domain/resource) is delivered only to that session.
- `MSG-R02` A message addressed to a bare JID is routed to the available resource(s) with the highest presence priority; ties send a copy to each.
- `MSG-R03` A message to a bare JID with no available resource is stored as an offline message for the recipient.
- `MSG-R04` Offline messages are stored per user with sender, XML body and creation date and persist across server restarts.
- `MSG-R05` Stored messages that cannot be parsed are never delivered and are always deleted so they do not count against the user's storage quota.
- `MSG-R06` Offline messages are delivered when the user comes online with non-negative presence, unless the user stopped offline flood via service discovery.
- `MSG-R07` If any session of the user stopped offline flood, no session floods the user with offline messages.
- `MSG-R08` Offline messages can optionally auto-clean after a configured number of days via a periodic cleanup job.
- `MSG-R09` Undeliverable or unroutable stanzas are bounced or dropped according to stanza type; messages to nonexistent users are stored offline like normal recipients.
- `MSG-R10` Presence subscriptions control whether presence stanzas are routed; messages do not require a subscription.

**Stories:**
- `MSG-UC01` [P1] Message reaches an online user on the best resource (MSG-R01, MSG-R02)
  - Given a user online on phone (priority 1) and desktop (priority 5), when a contact sends a message to the bare JID, then only the desktop receives it
- `MSG-UC02` [P1] Offline user receives stored messages on reconnect (MSG-R03, MSG-R04, MSG-R06)
  - Given a user offline with stored messages, when they connect and send available presence, then the stored messages are delivered and removed from the store
- `MSG-UC03` [P2] User opts out of offline flood (MSG-R07)
  - Given a user disabled offline flood on one resource, when they come online on any resource, then no offline messages are flooded to them

## pubsub (PUB) - XMPP publish-subscribe service with leaf and collection nodes, node affiliations, access models and approvable subscriptions.
- **PubSubNode**: node_id, service, node_type, title, access_model, persist_items, max_items, affiliates
- **NodeAffiliate**: node_id, jid, affiliation
- **NodeSubscription**: node_id, jid, state, subscription_id
- **PublishedItem**: node_id, item_id, payload
- States NodeAffiliate: none -> publisher -> owner | outcast
- States NodeSubscription: pending -> active | none
- `PUB-R01` The pubsub service hosts leaf nodes (which store items) and collection nodes (which aggregate child nodes); each node belongs to a service domain.
- `PUB-R02` Node affiliations are owner, publisher, none and outcast; only owners configure, delete and purge the node, publishers and subscribers publish and subscribe.
- `PUB-R03` Access models control who may subscribe - open (anyone), authorize (whitelist only), presence (subscribers must share presence), roster (contact of an affiliate) and whitelist.
- `PUB-R04` A subscription starts pending when the node requires configuration or owner approval; it becomes active only after both steps complete and the subscriber receives notifications only when active.
- `PUB-R05` Node owners can approve or reject pending subscriptions; rejected subscriptions become inactive.
- `PUB-R06` Items published to a node are stored according to node persistence settings and delivered as event notifications to active subscribers.
- `PUB-R07` Subscribers may receive notifications for all items or only new items, and collection subscribers can limit to first-level children.
- `PUB-R08` Node owners can purge all items and delete nodes they own; node configuration includes title, access model, item persistence and maximum items.
- `PUB-R09` A subscription JID may subscribe multiple times with different subscription ids when the node allows it; each subscription is evaluated independently.
- `PUB-R10` Personal Event Publishing (PEP) exposes user data (for example vCard and presence extensions) as auto-created nodes owned by the user.
- `PUB-R11` Node and subscription changes fire events so caches and dependent services stay consistent.

**Stories:**
- `PUB-UC01` [P1] User subscribes to a node and receives published items (PUB-R01, PUB-R04, PUB-R06)
  - Given an open node, when a user subscribes without required approval, then the subscription becomes active
  - Given an active subscription, when a publisher publishes an item, then the subscriber receives an event notification with the payload
- `PUB-UC02` [P2] Owner moderates subscriptions on an authorize node (PUB-R03, PUB-R05)
  - Given an authorize node, when a non-whitelisted user subscribes, then the subscription stays pending until the owner approves it
- `PUB-UC03` [P3] User publishes personal data via PEP (PUB-R10)
  - Given a user publishes to a PEP node, when the publish is processed, then the node is auto-created owned by that user and subscribers receive updates

## admin (ADM) - Administrative access via admin accounts, group-based admin providers, security audit events, encrypted system properties and plugin management.
- **AdminAccount**: jid, provider
- **SecurityAuditEvent**: event_type, actor, target, timestamp, details
- **SystemProperty**: name, value, encrypted, sensitive
- `ADM-R01` Admin accounts are JIDs stored through a configurable AdminProvider; the default provider keeps the list in server properties, JDBC and group-based providers store it elsewhere.
- `ADM-R02` Group-based admin provider grants admin rights to members of configured groups, so directory groups can drive admin access.
- `ADM-R03` A user being deleted is removed from the admin list so a recreated account does not inherit admin rights.
- `ADM-R04` Security audit events record administrative and security-relevant actions with actor, target, timestamp and details through a pluggable SecurityAuditProvider.
- `ADM-R05` The default audit provider appends events to a dedicated audit stream that is write-only for regular operation.
- `ADM-R06` System properties are global key-value configuration; sensitive properties (passwords, secrets) are stored encrypted and flagged so they are never rendered in cleartext.
- `ADM-R07` Property changes can be marked encrypted at write time and the encryptor is selectable so secrets can be rotated without exposing values.
- `ADM-R08` Admin actions on sessions (inspect, terminate) and on user lockouts are exposed to operators for incident response.
- `ADM-R09` Plugins extend server behavior and are installed, updated and removed through the update manager which tracks download state per plugin.
- `ADM-R10` The admin console authenticates administrators separately from XMPP user sessions and checks the admin list for every privileged action.
- `ADM-R11` Server statistics and session summaries expose operational counters (packets, sessions, memory) to administrators.

**Stories:**
- `ADM-UC01` [P1] Operator adds an admin account (ADM-R01, ADM-R03, ADM-R10)
  - Given an existing admin, when they grant admin to a user JID, then that user can access the admin console
  - Given a user is deleted and recreated with the same name, when the new account requests admin access, then it is denied
- `ADM-UC02` [P2] Operator reviews security audit events (ADM-R04, ADM-R05)
  - Given admin actions occurred, when the operator opens the audit view, then events show actor, target and timestamp
- `ADM-UC03` [P3] Operator configures an encrypted secret property (ADM-R06, ADM-R07)
  - Given a sensitive property is set, when it is stored, then the value is encrypted and marked sensitive

## Non-functional
- `NF01` Every server is identified by a bare JID built from a node and a domain part; sessions carry a resource part and full JID routing uses node@domain/resource.
- `NF02` Sensitive system properties (passwords, secrets) are stored encrypted via the configured encryptor and flagged as sensitive so they are never exposed in cleartext.
- `NF03` Login attempts are rate-limited per account and per IP address; repeated failures lock the account for a configurable period via the lockout provider.
- `NF04` Offline messages are persisted per user and replayed when the user comes online with non-negative presence, unless offline flood was explicitly stopped.
- `NF05` Account, group and room names must not contain characters invalid for XMPP node names; duplicates are rejected by the provider layer.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream igniterealtime/Openfire at commit 3ed8d49bc54009ce8833aef54709d9ba428b8d45 on branch main.
- `A02` Only core xmppserver behavior is extracted; bundled plugins and their extensions are out of scope.
- `A03` XMPP protocol mechanics (stream framing, TLS, STARTTLS, compression) are assumed per RFC 6120/6121 and are not re-specified.
- `A04` Cluster behavior is described only where it changes business rules (cache consistency); node-to-node replication is out of scope.

## Constraints
- **team**: Ignite Realtime Foundation / Openfire community contributors
- **deadline**: na: ongoing open-source project released on maintainer schedule
- **budget_monthly**: na: community-maintained open source without commercial hosting budget
- **infra_allowed**: ['embedded hsqldb', 'mysql', 'postgresql', 'oracle', 'microsoft sql server', 'jetty', 'docker', 'server plugins']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service mesh']

## Technical plan
- **runtime**: Java 17 with Maven multi-module build (xmppserver, i18n, plugins, distribution)
- **protocol**: XMPP over TCP/TLS and HTTP-Bind via the Tinder XMPP library and Netty
- **server**: Openfire XMPP server hosted on embedded Jetty
- **datastore**: embedded HSQLDB by default or external JDBC database (MySQL, PostgreSQL, Oracle, SQL Server)
- **admin**: JSP admin console on Jetty plus REST API plugin
- **extensibility**: runtime-loadable server plugins
- `D01` XMPP stanzas as the single wire protocol for client, server and component traffic
  - because: federation and interoperability with the XMPP ecosystem require a standard protocol rather than a proprietary one
  - rejected: a proprietary messaging protocol
  - accepted_loss: XML stanza overhead and parsing cost on every routed message
  - revisit_when: a non-XMPP transport becomes dominant in the ecosystem
- `D02` User identities resolved through pluggable providers (internal, LDAP, JDBC, POP3, hybrid)
  - because: enterprises keep accounts in external directories and need a mapping layer to XMPP usernames
  - rejected: a single internal user store only
  - accepted_loss: provider-specific mapping quirks and hybrid ordering rules
  - revisit_when: a standard provisioning protocol such as SCIM is adopted
- `D03` Embedded HSQLDB as zero-install default with external JDBC databases as an option
  - because: constraints.infra_allowed lists hsqldb plus the major RDBMS engines; evaluation installs need no external database
  - rejected: requiring an external database for every installation
  - accepted_loss: HSQLDB limits for very large federations
  - revisit_when: the embedded store hits scalability limits in production
- `D04` Extensions such as the REST API and monitoring ship as runtime plugins instead of core modules
  - because: keeps the XMPP core minimal and lets operators opt in per deployment
  - rejected: bundling every integration into the server core
  - accepted_loss: plugin compatibility must be maintained across server releases
  - revisit_when: plugin API stability becomes a release blocker

## Data model
- **UserAccount**: username, name, email, creation_date, modification_date, name_visible, email_visible, provider
  - provider -> UserProvider (many-to-one)
- **UserProperty**: username, name, value
  - username -> UserAccount (many-to-one)
- **UserProvider**: class_name, property_mapping, hybrid_order
- **AdminAccount**: jid, provider
- **SecurityAuditEvent**: event_type, actor, target, timestamp, details
- **SystemProperty**: name, value, encrypted, sensitive
- **SaslMechanism**: name, channel_binding, scram_family
- **AuthToken**: username, session_id, anonymous
  - username -> UserAccount (many-to-one)
- **LockOutFlag**: username, start_time, end_time, failed_attempts
  - username -> UserAccount (many-to-one)
- **ClientSession**: address, username, resource, auth_token, presence, stream_id
  - username -> UserAccount (many-to-one)
- **ServerSession**: remote_domain, verified
- **ComponentSession**: component_jid, service_domain
- **Group**: name, description, members, administrators, shared_visibility, properties
- **GroupJID**: group_name, host
  - group_name -> Group (many-to-one)
- **MUCRoom**: room_jid, name, subject, members_only, moderated, locked, password_protected, persistent, history_strategy, affiliations, configuration
- **MUCOccupant**: jid, role, affiliation, nickname
- **OfflineMessage**: username, message_xml, creation_date
  - username -> UserAccount (many-to-one)
- **StoredPacket**: recipient_jid, sender_jid, stanza_type
- **PrivacyList**: user_jid, name, is_default, items
  - items -> PrivacyItem (one-to-many)
  - user_jid -> UserAccount (many-to-one)
- **PrivacyItem**: type, value, action, order, filter_message, filter_presence_in, filter_presence_out, filter_iq
- **PubSubNode**: node_id, service, node_type, title, access_model, persist_items, max_items, affiliates
- **NodeAffiliate**: node_id, jid, affiliation
  - node_id -> PubSubNode (many-to-one)
- **NodeSubscription**: node_id, jid, state, subscription_id
  - node_id -> PubSubNode (many-to-one)
- **PublishedItem**: node_id, item_id, payload
  - node_id -> PubSubNode (many-to-one)
- **RosterItem**: jid, subscription, ask, recv, nickname, groups, sub_type, server_groups
  - jid -> UserAccount (many-to-one)

## Contracts
- Contract `c2s_stanzas` [event] sessions -> messaging -> roster -> muc -> privacy -> pubsub (SES-R03, MSG-R01, MSG-R02, ROS-R07)
  - idempotency: stanza ids and session resources make re-delivery of the same stanza detectable
  - on_failure: undeliverable or unroutable stanzas are bounced or dropped per MSG-R09
- Contract `s2s_federation` [event] sessions -> federated XMPP servers (SES-R07)
  - idempotency: domain verification and stream ids prevent duplicate cross-domain stanza delivery
  - on_failure: unverified remote domains are rejected before any stanza is routed per SES-R07
- Contract `component_links` [event] sessions -> XMPP external components (SES-R08, PUB-R10)
  - idempotency: component sessions are bound to a service domain so stanzas route deterministically
  - on_failure: component session teardown stops stanza delivery to its service domain
- Contract `offline_message_delivery` [event] messaging -> sessions (MSG-R05, MSG-R06)
  - idempotency: stored packets are deleted after successful delivery so they cannot be replayed
  - on_failure: unparseable stored messages are never delivered and are always deleted per MSG-R05
- Contract `admin_console` [http] admin -> accounts -> groups -> muc -> pubsub -> sessions (ADM-R01, ADM-R04, ADM-R05)
- Contract `user_providers` [http] accounts -> LDAP directories -> JDBC user databases -> POP3 servers (USR-R11, GRP-R10)

---
Gate status: OK
