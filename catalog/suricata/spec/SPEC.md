# Spec (generated; do not edit)

**High-performance network IDS/IPS engine that inspects packets with signature rules, tracks flows and protocols, emits eve.json events and can extract files to disk.**  (size L)

**Users:** operator: Suricata administrator managing suricata.yaml, rule files, datasets, outputs and runtime commands via suricatasc and signals; analyst: Consumer of eve.json, fast.log, stats and extracted files using external tools such as Logstash, jq or a SIEM

**Scope:** signature rules: header and option grammar, sid/gid/rev identity, classification priorities, suricata-update source merge with enable/disable lists, local rules, multi-tenant rule sets; detection pipeline: packet decode, bidirectional flow tracking, TCP/UDP reassembly, application-layer protocol detection, keyword evaluation on payload, stream, protocol and file buffers; thresholding and exceptions: per-rule threshold types, pass rules, bypass keyword and dataset-based exemptions; alert and event generation: rule-match alerts, anomaly events, eve.json firehose with typed records, fast.log, stats, buffered output flushing; file tracking and extraction: fileinfo records, MD5/SHA1/SHA256 hashing, filestore keyword, SHA256-named deduplicated files, stream-depth truncation; runtime management: suricata.yaml with includes, rule variables, capture modes, IPS inline verdicts, rule reload triggers, unix socket commands, privilege drop

**Out of scope:** internals of individual application-layer parsers beyond the detection contract they expose; third-party rule content itself (Emerging Threats and vendor rulesets are external data); packet capture driver implementations (af_packet, netmap, dpdk, nfqueue mechanics); external consumers of eve.json (Logstash, SIEM, dashboards) and their pipelines; Lua scripting API, plugin SDK internals and custom output module development; performance tuning methodology, benchmarking and capacity planning

## rules (RUL) - Signature model and rule management: rule grammar, sid/gid/rev identity, classification priorities, suricata-update merge with enable/disable lists, local rules and multi-tenant rule sets.
- **Signature**: sid, gid, rev, action, msg, classtype, priority, protocol, direction, addresses, ports, options, references, metadata
- **RuleSource**: name, vendor, enabled
- `RUL-R01` A signature is a single line with a header (action, protocol, direction, source and destination address and port) followed by a parenthesized option list; malformed signatures are rejected at load.
- `RUL-R02` Every loaded signature carries a numeric sid, a gid that defaults to 1, a rev and an action; signatures missing sid or rev fail to load.
- `RUL-R03` sid identifies a rule for enable/disable lists, references and threshold config; rev increments when the rule content changes.
- `RUL-R04` classtype names map through classification.config to severity priorities; unknown classtypes fall back to a default priority.
- `RUL-R05` Rule options include payload matchers (content with offset/depth, pcre, byte_test family) and stateful keywords (flow, flowbits, flowints, xbits, hostbits, dataset, threshold, detection_filter, filestore, tls_store, bypass, metadata, reference, tag).
- `RUL-R06` suricata-update merges rules from enabled vendor sources and local rule files into a single suricata.rules file consumed by the engine.
- `RUL-R07` enable.conf re-enables rules shipped disabled by their source using sid, group or re selectors; disable.conf excludes matching rules from the merged output.
- `RUL-R08` Rule variables such as $HOME_NET are expanded from vars in suricata.yaml or the tenant yaml at rule load time.
- `RUL-R09` threshold.config supplies per-signature threshold settings addressed by sid/gid or ranges and is reloaded together with the rules.
- `RUL-R10` multi-detect maps traffic to a tenant by selector (vlan id, device, tunnel or direct) and evaluates it against that tenant's rule files, variables and classifications.
- `RUL-R11` Traffic matching no tenant mapping is inspected with the master rule set only when multi-detect default is enabled; otherwise it bypasses detection.
- `RUL-R12` Rule reload re-reads rule files, rule variables, classification, reference and threshold configs and datasets while the running engine keeps processing packets.
- `RUL-R13` The action keyword decides the default response; alert, pass and log only record events while drop and reject request enforcement in IPS mode.
- `RUL-R14` Signature metadata (sid, gid, rev, classtype, priority, references, tags) is copied into generated alert records.

**Stories:**
- `RUL-UC01` [P1] Operator refreshes the ruleset from vendor sources with enable/disable lists (RUL-R06, RUL-R07)
  - Given enabled sources and an enable.conf with sid and re selectors, when suricata-update runs, then the merged suricata.rules contains enabled rules and excludes disabled ones
  - Given a disable.conf entry matching a rule, when suricata-update regenerates output, then that rule is absent from suricata.rules
- `RUL-UC02` [P1] Engine loads signatures at startup and reports invalid ones (RUL-R01, RUL-R02, RUL-R04)
  - Given rule files listed in suricata.yaml, when Suricata starts, then valid signatures load and invalid ones are reported with errors
  - Given a signature without sid or rev, when it is parsed, then it is rejected and the failure is logged
- `RUL-UC03` [P1] Operator reloads rules on a running engine without interrupting capture (RUL-R12, RUL-R08, RUL-R09)
  - Given a running Suricata, when the USR2 signal or suricatasc reload-rules is sent, then rule files, variables and threshold config are re-parsed and new rules take effect
  - Given changed rule variables in suricata.yaml, when rules reload, then signatures are re-expanded with the new values
- `RUL-UC04` [P2] Operator inspects VLAN-mapped tenants with separate rule sets (RUL-R10, RUL-R11)
  - Given tenants mapped to VLAN ids, when packets arrive tagged with vlan 1000, then tenant 1 rules and variables are applied
  - Given traffic on an unmapped VLAN with default disabled, when inspected, then no tenant rules match it
- `RUL-UC05` [P2] Operator adds local custom rules alongside vendor rulesets (RUL-R02, RUL-R03, RUL-R13)
  - Given a custom signature in a local rule file, when traffic matches it, then an alert is generated carrying its sid, gid and rev

## detection (DET) - Detection pipeline: packet decode, bidirectional flow tracking, stream reassembly, application-layer protocol identification, keyword evaluation, thresholding and IPS enforcement.
- **Packet**: timestamp, src_ip, dst_ip, protocol, payload, vlan
- **Flow**: id, src_ip, dst_ip, src_port, dst_port, protocol, state, tx_count, packet_count, tenant
- **AppTransaction**: proto, tx_id, buffers
- States Flow: new -> established -> closed | bypassed
- `DET-R01` Every packet is decoded layer by layer; decode failures produce anomaly events instead of aborting the flow.
- `DET-R02` Packets are grouped into bidirectional flows keyed by the 5-tuple plus VLAN when present, and each flow is pinned to one detection worker.
- `DET-R03` TCP segments are reassembled into ordered per-direction streams bounded by reassembly depth and memcap; gaps trigger midstream pickup or an exception policy.
- `DET-R04` Application-layer protocol is identified per flow by probing registered parsers; once identified, the parser produces transactions that signatures inspect.
- `DET-R05` Signatures match payload, reassembled stream and protocol buffers (http uri, header and body, file.data, tls fields, dns fields) with keywords evaluated in rule order.
- `DET-R06` Directional keywords such as toserver, toclient, from_server and from_client scope matching to one flow direction; bidirectional rules check both.
- `DET-R07` Stateful keywords mutate flow state; flowbits, flowints, xbits and hostbits set, unset or toggle flags consumed by later rules in the same flow or host.
- `DET-R08` Threshold types control alert frequency; threshold alerts on the Nth match, limit caps matches per period, both combines them and backoff grows intervals exponentially, while detection_filter suppresses the first N matches.
- `DET-R09` When a match is suppressed by thresholding, state-changing keywords still run but match-only side effects such as tag are skipped.
- `DET-R10` Pass rules, the bypass keyword and dataset lookups exempt flows or hosts from further inspection.
- `DET-R11` In IPS inline mode drop and reject actions are enforced on the wire through capture verdicts or packet rewrite; in passive mode they only generate events.
- `DET-R12` IPS mode inspects TCP data in a sliding window before ACK and rewrites overlapping segments to the first-seen data; IDS mode waits for the ACK.
- `DET-R13` Reaching a memcap or a parse exception triggers the configured exception policy, which defaults to drop-block in IPS mode and ignore in IDS mode.
- `DET-R14` Protocol anomalies such as malformed PDUs or midstream gaps are logged as anomaly events carrying the protocol and failure detail.
- `DET-R15` Stream and reassembly depth settings bound buffered traffic; exceeding them truncates inspection and later bytes are not matched.

**Stories:**
- `DET-UC01` [P1] Engine inspects live traffic and alerts on signature matches (DET-R02, DET-R04, DET-R05, DET-R11)
  - Given enabled rules and live capture, when a packet matches a signature, then an alert event is generated and logged
  - Given a flow mid-stream, when its protocol is identified, then subsequent transactions are inspected by app-layer rules
- `DET-UC02` [P1] IPS mode drops malicious traffic inline (DET-R11, DET-R12, DET-R13)
  - Given inline capture with a drop rule, when matching traffic arrives, then the packets are dropped and the action logged
  - Given an IPS exception state such as a memcap hit, when the exception policy is drop, then affected traffic is blocked rather than silently inspected
- `DET-UC03` [P2] Operator rate-limits noisy rules with thresholding (DET-R08, DET-R09)
  - Given a rule with threshold type limit tracking by_src, when matches exceed the count within the period, then further alerts are suppressed but state keywords still apply
  - Given detection_filter count 5, when the rule matches fewer than 5 times, then no alert is generated
- `DET-UC04` [P2] Stateful rules correlate across a single flow (DET-R07, DET-R06)
  - Given rule A sets a flowbit and rule B requires it toserver, when matching traffic flows in order within one flow, then both alerts fire only for that flow
- `DET-UC05` [P3] Operator exempts trusted hosts from inspection (DET-R10, DET-R02)
  - Given an address in a dataset or matched by a pass rule, when its traffic would trigger signatures, then the flow bypasses detection

## alerts (ALT) - Alert and event generation: rule-match alert records, anomaly events, eve.json firehose with typed records, fast.log, stats output and buffered flushing.
- **AlertEvent**: timestamp, src_ip, dst_ip, protocol, signature_id, gid, rev, category, severity, action, flow_id, tx_id, metadata
- **EveRecord**: timestamp, event_type, flow_id, fields
- `ALT-R01` A rule match produces an alert record carrying signature id as sid:gid:rev, message, classification, priority, enforced action and the flow 5-tuple.
- `ALT-R02` Protocol context is attached to alerts whose rules use app-layer keywords; alerts can request a guessed transaction via guess-applayer-tx and are flagged tx_guessed.
- `ALT-R03` The eve output is a firehose of JSON lines where each record carries an event_type such as alert, anomaly, http, dns, tls, smb, fileinfo, flow, stats or drop.
- `ALT-R04` Eve transports are regular file, syslog, unix_dgram, unix_stream and redis; redis supports list, publish and stream modes with optional maxlen trimming.
- `ALT-R05` Output buffering is opt-in via buffer-size; heartbeat output-flush-interval accepts 1-60 seconds or 0 for never and bounds unpersisted data age.
- `ALT-R06` fast.log writes one human-readable line per alert by default and can be disabled independently of eve.
- `ALT-R07` Payload and packet dumping in alert records is opt-in through payload, packet and http-body options and is bounded by payload-buffer-size.
- `ALT-R08` Counters and protocol statistics are emitted periodically as stats records through eve or dedicated loggers.
- `ALT-R09` Alerts generated by enforced reject actions carry the reject type and reason.
- `ALT-R10` Rule metadata, references and tags are copied verbatim into the alert record for downstream triage.
- `ALT-R11` Threaded eve output splits records into per-worker files named eve.<id>.json.
- `ALT-R12` The flow_id field links an alert to flow, fileinfo and protocol records of the same connection for correlation.

**Stories:**
- `ALT-UC01` [P1] Alerts reach eve.json for downstream tooling (ALT-R01, ALT-R03, ALT-R10)
  - Given eve-log enabled with alert type, when a signature matches, then a JSON alert record with signature, action and flow fields is appended
  - Given a rule with references and tags, when it fires, then the alert record embeds them verbatim
- `ALT-UC02` [P1] Analyst correlates an alert with its protocol transaction (ALT-R02, ALT-R12, ALT-R03)
  - Given an http alert whose rule uses app-layer keywords, when reading eve.json, then the record embeds the http transaction fields
  - Given an alert without app-layer context, when guess-applayer-tx applies, then the record is flagged tx_guessed
- `ALT-UC03` [P2] Operator ships eve records to syslog or redis under load (ALT-R04, ALT-R05)
  - Given buffer-size configured and heartbeat interval 10s, when records accumulate, then buffered data is flushed within the interval
  - Given redis output in stream mode with maxlen, when records are produced, then the stream is trimmed to the configured length
- `ALT-UC04` [P3] Analyst inspects periodic engine statistics (ALT-R08)
  - Given stats enabled, when the interval elapses, then a stats record with counters per module is written to eve.json

## files (FIL) - File tracking and extraction: per-transaction file tracking, incremental hashing, fileinfo records, filestore keyword storage with SHA256 names, dedup and stream-depth truncation.
- **TrackedFile**: id, tx_id, name, size, md5, sha1, sha256, state, gaps
- **FileStore**: dir, naming, dedup
- States TrackedFile: opened -> closed | truncated | error
- `FIL-R01` Files are tracked per protocol transaction (http, smtp, ftp, smb, nfs, http2, tftp) and identified by a file id plus transaction id.
- `FIL-R02` MD5, SHA1 and SHA256 hashes are computed incrementally as file chunks arrive; computation can be forced per rule or globally.
- `FIL-R03` A fileinfo eve record logs file metadata (name, size, hashes, tx_id) without contents; force-hash and force-magic control which metadata is computed.
- `FIL-R04` The filestore rule keyword requests storing file contents to disk; without a matching rule no extraction happens.
- `FIL-R05` Stored files are named by their SHA256 hex digest under filestore/<first-two-hex-chars>/ directories.
- `FIL-R06` Re-extracting an identical file updates the existing file timestamp instead of duplicating it, giving content-hash deduplication.
- `FIL-R07` file-store.stream-depth bounds reassembly for storage; exceeding it truncates the file, 0 means unlimited and values below stream.reassembly.depth are ignored.
- `FIL-R08` Protocol parsers dechunk and decompress HTTP bodies before file tracking so stored files contain the decoded content.
- `FIL-R09` Optional per-occurrence fileinfo sidecars use <SHA256>.<seconds>.<id>.json names to keep metadata unique per extraction event.
- `FIL-R10` Files observed with stream gaps are flagged and may be stored incomplete or truncated.
- `FIL-R11` force-magic triggers hash computation for files whose type is detected by magic bytes regardless of name or extension.
- `FIL-R12` tls_store requests storing TLS key material enabling offline decryption of the captured session.

**Stories:**
- `FIL-UC01` [P1] Suspicious download is extracted and hashed for triage (FIL-R01, FIL-R02, FIL-R04, FIL-R05)
  - Given a filestore rule and an HTTP download, when the file completes, then its contents are stored under the SHA256 path and a fileinfo record is logged
  - Given force-hash md5 and sha256, when any file is tracked, then both hashes appear in the fileinfo record
- `FIL-UC02` [P1] Repeated downloads of the same file deduplicate on disk (FIL-R05, FIL-R06)
  - Given the same file extracted twice, when the second extraction completes, then a single stored file exists with an updated timestamp
- `FIL-UC03` [P2] Large file exceeding stream depth is truncated safely (FIL-R07, FIL-R10)
  - Given file-store.stream-depth smaller than the file, when the file exceeds it, then the stored file is truncated and the file state reflects it
- `FIL-UC04` [P3] Operator captures TLS session keys for offline analysis (FIL-R12, FIL-R01)
  - Given a tls_store rule matching a TLS session, when the session closes, then key material is stored for later decryption

## operations (OPS) - Runtime management: suricata.yaml configuration with includes, capture modes, IPS inline verdicts, rule reload triggers, unix socket commands, privilege drop and offline pcap processing.
- **Configuration**: main_yaml, include_files, vars, rule_files, outputs, capture
- **SocketCommand**: name, args, result
- `OPS-R01` suricata.yaml is the main configuration file; additional yaml files are merged through --include or the include directive with later values taking precedence.
- `OPS-R02` Rule variables under vars are substituted into rule addresses and ports at load time.
- `OPS-R03` Capture sources include offline pcap files, live interfaces via af-packet, netmap, dpdk, nfqueue or ipfw, and IPS inline modes that return verdicts.
- `OPS-R04` Rule reload is triggered by the USR2 signal, suricatasc reload-rules for a blocking reload or ruleset-reload-nonblocking, or Windows service control code 128.
- `OPS-R05` A reload builds the new rule set from current rule files and variables before swapping it in, and per-rule parse errors are reported.
- `OPS-R06` The unix domain socket exposes commands such as stats, rule reload and pcap processing, with access controlled by filesystem permissions; suricatasc is the client.
- `OPS-R07` Suricata can drop privileges after startup through setuid/setgid settings and restrict syscalls via landlock where supported.
- `OPS-R08` Log rotation is delegated to the OS; Suricata writes append-only files and does not rotate them itself.
- `OPS-R09` Startup validates configuration and rules; the --init-errors-fatal option controls whether initialization errors abort startup.
- `OPS-R10` The workers setting defines detection threads; each flow is pinned to one worker for cache locality.
- `OPS-R11` Socket commands pcap-file and pcap-file-list feed offline captures through the running engine for analysis.

**Stories:**
- `OPS-UC01` [P1] Operator starts Suricata with configuration and rules on an interface (OPS-R01, OPS-R02, OPS-R03, OPS-R10)
  - Given suricata.yaml with rule-files and an interface, when Suricata starts, then workers initialize, rules load and capture begins
  - Given vars defining $HOME_NET, when rules load, then signatures expand with the configured networks
- `OPS-UC02` [P1] Operator hot-reloads rules on a live sensor (OPS-R04, OPS-R05)
  - Given a running Suricata, when USR2 or suricatasc reload-rules is sent, then rules are rebuilt and swapped without interrupting capture
  - Given a rule file with a syntax error, when reload runs, then the error is reported per rule
- `OPS-UC03` [P2] Operator queries engine statistics through the unix socket (OPS-R06)
  - Given suricatasc access to the socket, when the stats command is sent, then counters, uptime and per-module stats are returned
- `OPS-UC04` [P2] Analyst processes an offline pcap through the engine (OPS-R03, OPS-R11)
  - Given a pcap file, when run with the offline reader or the pcap-file socket command, then alerts, anomalies and files are generated without live capture
- `OPS-UC05` [P3] Operator hardens a production deployment (OPS-R07, OPS-R08, OPS-R09)
  - Given setuid/setgid configured, when Suricata starts, then it drops privileges after initialization
  - Given log files growing unbounded, when logrotate runs externally, then Suricata keeps appending to the rotated path per its configuration

## Non-functional
- `NF01` Detection runs multi-threaded with flow affinity so every packet of a flow is inspected by the same worker.
- `NF02` Stream checksum validation is enabled by default and can be disabled per interface when checksum offloading is in use.
- `NF03` Memory caps bound stream, app-layer, file and dataset usage; reaching a cap triggers the configured exception policy.
- `NF04` EVE output is synchronous by default; buffering is opt-in via buffer-size and heartbeat output-flush-interval accepts 1-60 seconds or 0 for never.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream OISF/suricata at commit 5feeb9a4411767178e7ac8f68a15892fd74c09e6 on branch main.
- `A02` Protocol coverage is partial; representative app-layer protocols such as HTTP, TLS, DNS, SMTP, SMB and FTP are described while every parser is out of scope individually.
- `A03` IPS mode refers to inline threat detection where drop and reject actions are enforced on the wire; passive IDS mode only logs.

## Constraints
- **team**: na: upstream open-source project maintained by the OISF community, not a product team
- **deadline**: na: rolling open-source release train with no fixed delivery deadline
- **budget_monthly**: na: single-binary GPLv2 C project; cost is the sensor host it runs on
- **infra_allowed**: ['single Linux sensor host with AF_PACKET, netmap, DAG, DPDK or NFQUEUE capture', 'offline pcap replay on a workstation for analysis', 'eve.json, fast.log, syslog, unix_dgram/unix_stream and redis output transports', 'unix domain socket for suricatasc control commands']
- **infra_forbidden**: ['managed cloud IDS control plane (no hosted service exists upstream)', 'multi-tenant SaaS rule distribution (rule sources are public or licensed feeds)']

## Technical plan
- **language**: C (C11) single-binary daemon with a minimal bundled library set
- **capture**: AF_PACKET, netmap, DAG, DPDK, NFQUEUE and ipfw capture sources plus an offline pcap reader
- **threading**: multi-threaded detection workers with flow-hash affinity pinning each flow to one worker (NF01)
- **rules**: text signature files with sid/gid/rev grammar, merged by suricata-update from vendor sources and local rules
- **config**: suricata.yaml with include files, vars substitution and multi-detect tenant mapping
- **outputs**: eve.json typed-record firehose, fast.log, stats and syslog/unix_dgram/unix_stream/redis transports
- **filestore**: on-disk extraction under SHA256-named directories with incremental MD5/SHA1/SHA256 hashing
- **control**: suricatasc unix-socket commands, USR2/suricatasc rule reload and OS-level logrotate
- `D01` Single multi-threaded C binary where each flow is pinned to one detection worker
  - because: line-rate packet inspection needs a zero-allocation hot path and per-flow ordering, so worker affinity is mandatory (NF01)
  - rejected: per-flow process model or scripting-language detection plugins
  - accepted_loss: protocol parsers are bespoke C code and a parser bug can crash the whole sensor
  - revisit_when: parser coverage outpaces what the C codebase can maintain safely
- `D02` eve.json typed-record firehose as the only integration surface for detection events
  - because: every alert, protocol and file event is a JSON record any log pipeline can consume without a plugin API (ALT-R03)
  - rejected: rich internal output plugin SDK as the primary contract
  - accepted_loss: downstream consumers must parse a versioned JSON schema rather than call structured APIs
  - revisit_when: event volume or consumer needs outgrow file/syslog/redis transports
- `D03` File contents are persisted only when a filestore rule keyword matches, named by SHA256
  - because: payload storage is opt-in and content-hash naming deduplicates repeated extractions (FIL-R04, FIL-R05, FIL-R06)
  - rejected: store-everything capture of all tracked files
  - accepted_loss: files matched by no filestore rule are never written to disk
  - revisit_when: compliance or forensics requires universal payload capture
- `D04` Rule reload builds the new ruleset then swaps it atomically while capture continues
  - because: a production sensor cannot stop inspecting traffic for every ruleset update (RUL-R12, OPS-R05)
  - rejected: restart-per-ruleset deployment model
  - accepted_loss: reload still parses every rule file and reports per-rule errors
  - revisit_when: ruleset sizes make the build window too long for large tenants

## Data model
- **AlertEvent**: timestamp, src_ip, dst_ip, protocol, signature_id, gid, rev, category, severity, action, flow_id, tx_id, metadata
  - flow_id -> Flow (many-to-one)
  - signature_id -> Signature (many-to-one)
- **EveRecord**: timestamp, event_type, flow_id, fields
  - flow_id -> Flow (many-to-one)
- **Packet**: timestamp, src_ip, dst_ip, protocol, payload, vlan
- **Flow**: id, src_ip, dst_ip, src_port, dst_port, protocol, state, tx_count, packet_count, tenant
  - flow_id -> Packet (one-to-many)
  - flow_id -> AppTransaction (one-to-many)
- **AppTransaction**: proto, tx_id, buffers
  - tx_id -> Flow (many-to-one)
  - tx_id -> TrackedFile (one-to-many)
- **TrackedFile**: id, tx_id, name, size, md5, sha1, sha256, state, gaps
  - tx_id -> AppTransaction (many-to-one)
  - sha256 -> FileStore (many-to-one)
- **FileStore**: dir, naming, dedup
- **Configuration**: main_yaml, include_files, vars, rule_files, outputs, capture
  - rule_files -> Signature (one-to-many)
- **SocketCommand**: name, args, result
  - name -> Configuration (many-to-one)
- **Signature**: sid, gid, rev, action, msg, classtype, priority, protocol, direction, addresses, ports, options, references, metadata
  - signature_id -> AlertEvent (one-to-many)
  - gid -> RuleSource (many-to-one)
- **RuleSource**: name, vendor, enabled

## Contracts
- Contract `eve-json-firehose` [event] alerts -> Logstash -> SIEM -> forensic triage tools (ALT-R03, ALT-R04, ALT-R05, ALT-R11, ALT-R12)
  - idempotency: records are append-only and ordered per flow_id; consumers deduplicate on timestamp plus flow_id
  - on_failure: buffered writes are bounded by output-flush-interval (1-60s or 0); a crash loses the unflushed buffer (ALT-R05)
- Contract `redis-eve-stream` [queue] alerts -> SIEM (ALT-R04)
  - idempotency: redis stream mode trims with maxlen so consumers always read the newest bounded window
  - on_failure: publish or list push failures are logged and the record is dropped rather than blocking detection (ALT-R04)
- Contract `suricatasc-socket` [http] operations -> suricatasc (OPS-R04, OPS-R05, OPS-R06, OPS-R11)
  - idempotency: stats and pcap-file commands are read-only or replay-safe; rule reload builds before swapping so a failed reload keeps the old ruleset (OPS-R05)
- Contract `suricata-update-merge` [job] rules -> detection (RUL-R06, RUL-R07, RUL-R08, RUL-R09)
  - idempotency: the merge regenerates the whole suricata.rules file from sources plus enable/disable lists, so reruns converge to the same output
  - on_failure: per-rule parse errors are reported while valid rules still merge; a failed source does not corrupt the previous output (RUL-R06, RUL-R07)
- Contract `file-extraction` [job] files -> forensic triage tools (FIL-R01, FIL-R04, FIL-R05, FIL-R06, FIL-R07, FIL-R10, FIL-R12)
  - idempotency: stored files are named by SHA256 so re-extracting identical content updates the existing file timestamp instead of duplicating (FIL-R06)
  - on_failure: files exceeding file-store.stream-depth are truncated and gap-flagged files may be stored incomplete (FIL-R07, FIL-R10)

---
Gate status: OK
