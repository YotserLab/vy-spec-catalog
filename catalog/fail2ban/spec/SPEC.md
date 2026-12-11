# Spec (generated; do not edit)

**Intrusion prevention daemon that watches log sources for failure patterns, counts them per IP inside jails and bans offenders through configurable actions.**  (size M)

**Users:** operator: Fail2ban administrator configuring jails, filters and actions and issuing fail2ban-client commands over the socket; analyst: Read-only consumer of jail status, ban lists and statistics through fail2ban-client status commands

**Scope:** jail lifecycle: layered configuration (jail.conf, jail.local, jail.d), enabled flag, per-jail filter/action bindings and jail-specific findtime, maxretry, bantime and ignoreip; log filters: failregex and ignoreregex matching with named groups, prefregex pre-filter, multiline buffering, datepattern parsing and file/journal log sources with persisted positions; ban lifecycle: fail counting per IP inside findtime, promotion to ban at maxretry, bantime with increment/formula/maxtime/rndtime, expiry, manual unban and database restore; actions: action.d command families (start, stop, check, ban, unban) with tag substitution, per-jail action instances and runtime reload; server operations: fail2ban-client line protocol over unix socket, SQLite persistence of jails/logs/bans/bips, status and stats observers, fail2ban-regex offline tool

**Out of scope:** individual filter.d regex content and action.d command implementations for specific firewalls (iptables, nftables, cloudflare); whois/geolocation enrichment details of ban list extensions; packaging, init scripts and OS-specific path defaults; the fail2ban-client interactive UX and beautifier formatting

## jails (JAI) - Jail lifecycle and configuration layering: enabled jails bind one filter to one or more actions with per-jail findtime, maxretry, bantime options, ignoreip and log sources.
- **Jail**: name, enabled, backend, logpath, journalmatch, filter, actions, findtime, maxretry, bantime, ban_extra, ignoreip, datepattern, maxlines, usedns
- States Jail: disabled -> enabled -> running | stopped
- `JAI-R01` A jail binds one filter (failregex set plus a log source) to one or more actions and owns its findtime, maxretry, bantime and ignoreip settings.
- `JAI-R02` Jail configuration is layered; jail.conf provides defaults, jail.local and jail.d/*.local override them, and the DEFAULT section applies to every jail.
- `JAI-R03` A jail runs only when enabled is true; disabled jails are skipped at server start and reload.
- `JAI-R04` findtime is the sliding window in which failures count toward maxretry; failures older than the window are purged from the fail list.
- `JAI-R05` maxretry is the number of failures inside findtime required before an IP is banned.
- `JAI-R06` bantime is the base ban duration; bantime.increment enables growth per previous ban, factor, formula and multipliers customize it, maxtime caps it and rndtime adds random jitter.
- `JAI-R07` bantime.increment requires the database; without dbfile a warning is logged and the option has no effect.
- `JAI-R08` ignoreip lists addresses and CIDR ranges that are never banned; it can also be populated by ignorecommand executed periodically.
- `JAI-R09` Log sources per jail are file paths read by polling or inotify tailing, or systemd journal entries matched by journalmatch.
- `JAI-R10` datepattern selects which timestamp formats are tried when parsing log lines, and logtimezone converts parsed times.
- `JAI-R11` maxlines controls how many preceding lines are buffered so a failregex can match across line boundaries.
- `JAI-R12` usedns controls whether hostnames in log lines are resolved to addresses before ignoreip checks and banning.

**Stories:**
- `JAI-UC01` [P1] Operator enables a jail for SSH brute force protection (JAI-R01, JAI-R02, JAI-R03, JAI-R09)
  - Given an sshd jail enabled in jail.local with a filter and iptables action, when the server starts, then the jail's filter and action threads run and bans are applied
  - Given a jail with enabled false, when the server starts, then its threads are not started
- `JAI-UC02` [P1] Repeat offenders receive escalating ban times (JAI-R06, JAI-R07)
  - Given bantime.increment with a database configured, when an IP is banned for the second time, then its bantime grows per the formula and is capped by maxtime plus rndtime jitter
  - Given bantime.increment without dbfile, when configured, then a warning is logged and ban time stays flat
- `JAI-UC03` [P2] Operator exempts internal networks from banning (JAI-R08, JAI-R12)
  - Given ignoreip covering 10.0.0.0/8, when failures arrive from that range, then no ban ticket is created for those addresses
- `JAI-UC04` [P3] Operator tunes a running jail through socket commands (JAI-R04, JAI-R05)
  - Given a running jail, when set findtime or set maxretry is issued, then subsequent failure counting uses the new values

## filters (FLT) - Log filters: failregex and ignoreregex matching with named groups, prefregex pre-filtering, multiline buffering, datepattern timestamp parsing and file or journal log sources.
- **FailRegex**: pattern, groups, name
- **IgnoreRegex**: pattern
- **DateDetector**: templates, timezone
- **LogSource**: kind, path, journalmatch, position
- `FLT-R01` Each jail compiles an ordered list of failregex patterns; every log line is tested against them and a match extracts named groups such as the host address.
- `FLT-R02` ignoreregex patterns discard matching lines so they never count as failures; they are evaluated around the failregex match.
- `FLT-R03` prefregex must match a line before any failregex is tried, acting as a cheap pre-filter for the jail.
- `FLT-R04` A failure requires a parseable timestamp; lines matching without a date are processed with a fallback time and logged as missing-timestamp matches.
- `FLT-R05` maxlines buffers preceding lines so a failregex can match across line boundaries for multiline log entries.
- `FLT-R06` Log lines come from file backends read by polling or inotify tailing, or from the systemd journal through journalmatch expressions.
- `FLT-R07` The last read position per log source is persisted so restarts resume near the previous offset instead of reprocessing files.
- `FLT-R08` The date detector tries configured datepattern templates with their timezones to extract the event time from each line.
- `FLT-R09` Failures whose source address is in ignoreip are dropped before reaching the jail failure queue.
- `FLT-R10` Filter statistics expose per-jail match counts, ignored lines and currently processed failures to status commands.

**Stories:**
- `FLT-UC01` [P1] SSH authentication failures are detected and counted (FLT-R01, FLT-R06, FLT-R08)
  - Given the sshd filter failregex set and /var/log/auth.log as source, when failed password lines arrive, then FailTickets with the client IP reach the jail queue
- `FLT-UC02` [P1] Health-check noise is excluded by ignoreregex (FLT-R02, FLT-R03)
  - Given an ignoreregex matching a known scanner's user agent, when such lines appear, then they produce no failure
- `FLT-UC03` [P2] Failures are read from the systemd journal (FLT-R06, FLT-R07)
  - Given a jail with journalmatch for the ssh unit, when journal entries match failregex, then failures are counted and the journal position persists across restarts
- `FLT-UC04` [P3] Multiline Apache errors are matched with context (FLT-R05)
  - Given maxlines 10, when a failregex spans several lines of one error entry, then the buffered lines are joined and matched

## bans (BAN) - Ban lifecycle: per-IP failure counting inside findtime, promotion to ban at maxretry, bantime computation with increment options, expiry, manual unban and database restore.
- **FailTicket**: ip, time, attempt, retry, matches
- **BanTicket**: ip, time, bantime, ban_count, attempt, restored
- States BanTicket: banned -> unbanned
- `BAN-R01` Failures accumulate per source address in the fail manager; each new failure inside findtime increments the retry count and merges matches bounded by maxMatches.
- `BAN-R02` When an address reaches maxretry failures within findtime, its FailTicket is promoted to a BanTicket and queued for the jail actions.
- `BAN-R03` Failures older than findtime are purged from the fail list, so the count effectively resets outside the sliding window.
- `BAN-R04` A BanTicket records the address, ban start time, bantime, ban count and attempt; tickets restored from the database are flagged restored.
- `BAN-R05` A ban expires when the current time exceeds ban start plus bantime; expired tickets are removed by the periodic unban cycle.
- `BAN-R06` With bantime.increment, the next bantime derives from the previous ban count via factor, formula or multipliers, capped by maxtime and randomized by rndtime.
- `BAN-R07` Manual unban removes the ticket and notifies the jail actions; unban --all clears every active ban.
- `BAN-R08` Restored bans correct their remaining bantime by elapsed time since ban start; tickets whose remaining time is not positive are skipped.
- `BAN-R09` New failures arriving for an already banned address do not create additional fail entries; reban logic may instead prolong the active ban.
- `BAN-R10` Bans and banned-IP history persist in SQLite so active bans survive restarts and feed bantime.increment.
- `BAN-R11` Addresses in ignoreip are filtered before a failure is queued, so they never reach the ban list.

**Stories:**
- `BAN-UC01` [P1] Repeated SSH failures result in a ban (BAN-R01, BAN-R02, BAN-R05)
  - Given maxretry 5 and findtime 10m, when an IP produces 5 failures within the window, then it is banned for bantime and the action executes
  - Given a ban older than bantime, when the unban cycle runs, then the ticket is removed and the action unbans it
- `BAN-UC02` [P1] Repeat offenders get exponentially longer bans (BAN-R06, BAN-R10)
  - Given bantime.increment enabled, when an IP is banned a third time, then its bantime follows the growth formula capped at maxtime plus jitter
- `BAN-UC03` [P2] Active bans survive a server restart (BAN-R04, BAN-R08, BAN-R10)
  - Given a database with current bans, when the jail starts, then valid bans are reinstated with corrected remaining time and expired ones skipped
- `BAN-UC04` [P2] Operator unbans an address manually (BAN-R07, BAN-R11)
  - Given a banned IP, when unban <ip> is issued, then the ticket is removed and the jail action unban command runs
- `BAN-UC05` [P3] Analyst inspects the current ban list (BAN-R04, BAN-R05)
  - Given active bans, when status is queried, then banned addresses with ban end times are listed per jail

## actions (ACT) - Action execution: per-jail action instances running command families (start, stop, check, ban, unban) with ticket tag substitution, consistency repair and runtime reload.
- **Action**: name, jail, families, commands, started
- **ActionInfo**: ip, failures, matches, time, bantime
- States Action: stopped -> started
- `ACT-R01` Each jail instantiates its configured actions; action definitions under action.d provide start, stop, check, ban and unban command families.
- `ACT-R02` Action start runs when the jail starts (or on demand), stop runs when the jail stops, and check runs periodically to detect and repair state drift.
- `ACT-R03` Banning executes the actionban command family with ticket data substituted into tags such as ip, failures, matches, time and bantime.
- `ACT-R04` Unbanning executes the actionunban command family with the same substitution when a ban expires or is removed manually.
- `ACT-R05` Actions support runtime reload; when an action does not implement reload it falls back to stop followed by start.
- `ACT-R06` When a consistency check finds a banned address missing from the enforcement backend, the action attempts to reban it.
- `ACT-R07` Prolongable actions can extend an active ban's end time when reban logic fires for an already banned address.
- `ACT-R08` Command tags are substituted per ticket and escaped before shell execution so addresses and match text cannot inject commands.
- `ACT-R09` Multiple actions on one jail run independently; a failing action does not block the others.
- `ACT-R10` The dummy action performs no commands and exists to exercise the jail pipeline in tests.

**Stories:**
- `ACT-UC01` [P1] iptables action blocks a banned address on all ports (ACT-R01, ACT-R02, ACT-R03, ACT-R04)
  - Given an iptables-multiport action on the sshd jail, when an IP is banned, then firewall rules blocking the address are inserted, and on unban they are removed
- `ACT-UC02` [P1] Action lifecycle follows the jail lifecycle (ACT-R02, ACT-R05)
  - Given a jail with actions, when the jail starts, then each action start command runs; when the jail stops, then stop commands run
  - Given a reload request on an action without reload support, when applied, then the action is stopped and started again
- `ACT-UC03` [P2] Mail action notifies the administrator on ban (ACT-R03, ACT-R08)
  - Given a mail action configured with whois lines, when a ban occurs, then an email with the ticket details is sent
- `ACT-UC04` [P3] Operator repairs enforcement drift via check (ACT-R02, ACT-R06)
  - Given a banned IP missing from the firewall, when the periodic check runs, then the action re-executes the ban command

## operations (OPS) - Server operations: layered configuration files, fail2ban-client line protocol over unix socket, SQLite persistence, status observers, runtime set commands and the fail2ban-regex tool.
- **Configuration**: global_conf, jail_conf, jail_local, jail_d, filter_d, action_d
- **Database**: fail2banDb, jails, logs, bans, bips
- **SocketCommand**: name, args, result
- `OPS-R01` Configuration is layered; fail2ban.conf holds global settings, jail.conf defaults, jail.local and jail.d files override, and filter.d/action.d define reusable pieces.
- `OPS-R02` fail2ban-client talks to fail2ban-server over a unix socket (or TCP) with a line-based command protocol covering jail lifecycle, status, ban and unban, and runtime set commands.
- `OPS-R03` The server runs each jail as a filter thread and an actions thread connected by a per-jail queue.
- `OPS-R04` SQLite database fail2ban.sqlite3 persists jail definitions, log positions, active bans and banned-IP history (bips) for restart recovery and bantime.increment.
- `OPS-R05` dbpurgeage controls how long ban and failure history is retained before cleanup, bounding database growth.
- `OPS-R06` The reload command re-reads configuration, applies changes to running jails and restarts what changed; start and stop control all jails.
- `OPS-R07` Status commands expose per-jail state, currently banned addresses with end times, failure counts and filter match statistics.
- `OPS-R08` fail2ban-regex is a client-side tool that tests failregex, ignoreregex and datepattern against sample log lines without a running server.
- `OPS-R09` logtarget and loglevel socket commands change server logging at runtime without restart.
- `OPS-R10` On open, the database runs integrity checks and can repair or rebuild corrupt tables before use.

**Stories:**
- `OPS-UC01` [P1] Operator starts the server and enabled jails (OPS-R01, OPS-R02, OPS-R03, OPS-R06)
  - Given jail configuration on disk, when fail2ban-client start runs, then enabled jails start their threads and the server listens on the socket
- `OPS-UC02` [P1] Analyst checks jail and ban status (OPS-R02, OPS-R07)
  - Given a running server, when status is issued, then per-jail filter/action states and the banned IP list are returned
- `OPS-UC03` [P2] Operator reloads after editing jail configuration (OPS-R06, OPS-R01)
  - Given a running server, when reload is issued after editing jail.local, then changed jails are reconfigured without stopping unaffected ones
- `OPS-UC04` [P2] Operator validates a new failregex offline (OPS-R08)
  - Given candidate failregex lines and a sample log file, when fail2ban-regex runs, then matching lines, captured groups and dates are shown without touching the server
- `OPS-UC05` [P3] Operator purges old ban history (OPS-R04, OPS-R05)
  - Given bans older than dbpurgeage, when database maintenance runs, then stale bips and ban records are removed

## Non-functional
- `NF01` Each jail runs its filter and actions as threads feeding a per-jail queue, so failure detection and banning are decoupled.
- `NF02` Log read positions are persisted in SQLite so restarts resume without reprocessing whole files.
- `NF03` bantime.increment requires the database; without dbfile the option logs a warning and is unavailable.
- `NF04` Ban and failure history is purged after dbpurgeage (default 24h) to bound database growth.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream fail2ban/fail2ban at commit d339dce3c3345d1a11b1a7c08b0e50db81f0f568 on branch master.
- `A02` Coverage is core: the jail/filter/ban/action lifecycle and server protocol are specified; individual shipped filter and action definitions are treated as data.
- `A03` Actions are executed through the system shell with tag substitution; command correctness of third-party action files is out of scope.

## Constraints
- **team**: Fail2ban open-source community with core maintainers
- **deadline**: na: community open-source project without fixed deadlines
- **budget_monthly**: na: open-source daemon packaged by distributions; no hosted service
- **infra_allowed**: ['single host running the fail2ban daemon as a systemd service', 'local filesystem for configuration, SQLite database and log files', 'systemd journal as a log source', 'local socket for fail2ban-client communication']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: Python 3 daemon (fail2ban-server) with per-jail threads
- **database**: SQLite for log positions, ban history and bantime state
- **log_sources**: log files and systemd journal via LogSource backends
- **client**: fail2ban-client line protocol over a unix socket
- **actions**: shell command families loaded from action.d with tag substitution
- `D01` Per-jail filter and action threads feeding a per-jail queue
  - because: NF01 decouples failure detection from banning so a slow action cannot stall log processing
  - rejected: single-threaded scan-and-ban loop
  - accepted_loss: one thread pair per enabled jail
  - revisit_when: jail count makes thread overhead measurable
- `D02` SQLite persistence for read positions, ban history and bantime increment state
  - because: NF02 resumes log reads after restart, NF03 requires the database for bantime.increment and NF04 bounds growth via dbpurgeage
  - rejected: in-memory state only
  - accepted_loss: bantime.increment and restore are unavailable without dbfile
  - revisit_when: ban volume exceeds what SQLite handles comfortably
- `D03` Layered configuration: jail.conf, jail.local, jail.d, filter.d, action.d
  - because: distribution defaults stay untouched while local and drop-in overrides compose predictably
  - rejected: single monolithic config file
  - accepted_loss: configuration resolution order must be documented and tested
  - revisit_when: never; layering is the upstream contract
- `D04` Actions executed as shell command families with tag substitution
  - because: action.d files integrate arbitrary firewalls and notification tools without code changes (A03)
  - rejected: compiled per-firewall action plugins
  - accepted_loss: command correctness of third-party action files is out of scope
  - revisit_when: a first-party action API replaces shell execution

## Data model
- **Jail**: name: string unique, enabled: bool, backend: enum, logpath: string, journalmatch: string, filter: string, actions: list, findtime: duration, maxretry: int, bantime: duration, ban_extra: string, ignoreip: list, datepattern: string, maxlines: int, usedns: enum
  - actions -> Action (one-to-many)
- **FailTicket**: ip: string, time: datetime, attempt: int, retry: int, matches: list
  - ip -> BanTicket (one-to-one)
- **BanTicket**: ip: string, time: datetime, bantime: duration, ban_count: int, attempt: int, restored: bool
  - ip -> FailTicket (one-to-one)
- **FailRegex**: pattern: regex, groups: list, name: string
- **IgnoreRegex**: pattern: regex
- **DateDetector**: templates: list, timezone: string
- **LogSource**: kind: enum file|systemd, path: string, journalmatch: string, position: int
  - logpath -> Jail (many-to-one)
- **Action**: name: string, jail: string FK Jail, families: list, commands: dict, started: bool
  - jail -> Jail (many-to-one)
  - name -> ActionInfo (one-to-many)
- **ActionInfo**: ip: string, failures: int, matches: list, time: datetime, bantime: duration
  - name -> Action (many-to-one)
- **Configuration**: global_conf: path, jail_conf: path, jail_local: path, jail_d: dir, filter_d: dir, action_d: dir
  - jail_conf -> Jail (one-to-many)
- **Database**: fail2banDb: path, jails: table, logs: table, bans: table, bips: table
  - bans -> BanTicket (one-to-many)
  - jails -> Jail (one-to-many)
- **SocketCommand**: name: string, args: list, result: string

## Contracts
- Contract `filter_to_ban_event` [event] filters -> bans (FLT-R01, FLT-R02, FLT-R03, FLT-R04, BAN-R01, BAN-R02, BAN-R03)
  - idempotency: each matched line produces one FailTicket; ignore regexes suppress before counting
  - on_failure: a dropped FailTicket only delays counting; the log position still advances per FLT rules
- Contract `jail_work_queue` [queue] jails -> actions (JAI-R01, JAI-R02, JAI-R03, ACT-R01, ACT-R02, ACT-R03, ACT-R04)
  - idempotency: queue entries carry the ban/unban command once; action start/stop are idempotent families
  - on_failure: a failed action command is logged and the ban stays recorded for retry/status
- Contract `ban_action_job` [job] bans -> actions (BAN-R04, BAN-R05, BAN-R06, BAN-R07, BAN-R08, ACT-R05, ACT-R06)
  - idempotency: ban and unban commands run once per ticket; bantime expiry emits a single unban
  - on_failure: action failure is logged with the ticket; the ban remains in the database for inspection
- Contract `client_socket_api` [http] operations -> fail2ban-client (OPS-R01, OPS-R02, OPS-R03, OPS-R04, OPS-R05)
  - idempotency: status queries are read-only; mutating commands validate arguments before dispatch
- Contract `database_persistence_job` [job] operations -> SQLite database (OPS-R06, OPS-R07, OPS-R08, OPS-R09, OPS-R10)
  - idempotency: positions, bans and bips upserts converge to the latest state; dbpurgeage bounds history
  - on_failure: persistence failure degrades bantime.increment and restore with a logged warning (NF03)
- Contract `config_reload_job` [job] operations -> jails -> filters -> actions (JAI-R04, JAI-R05, JAI-R06, JAI-R07, OPS-R01)
  - idempotency: reload re-reads layered config and restarts only changed jails
  - on_failure: invalid config is rejected and the running configuration stays active

---
Gate status: OK
