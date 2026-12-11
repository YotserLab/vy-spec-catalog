# Spec (generated; do not edit)

**In-memory key-value store for strings, hashes, lists, sets, sorted sets and streams, with expiry, transactions, pub/sub, replication, persistence and clustering.**  (size L)

**Users:** client: Application or CLI client issuing commands over the RESP protocol; replica: Replica instance receiving replicated writes from its primary; module: Native module code executing inside the server process; operator: Administrator configuring the server, ACL users and persistence policy

**Scope:** flat keyspace model with binary-safe keys and per-key expiry, eviction and notifications; six data types (string, hash, list, set, sorted set, stream) plus bitmaps, hyperloglog and geospatial indexes; MULTI/EXEC transactions, WATCH optimistic locking, Lua scripts and Redis Functions; publish/subscribe channels, pattern subscriptions and cluster sharded channels; replication roles, replication offsets, backlog, partial resynchronization and failover; RDB snapshots and AOF append/rewrite with configurable durability; ACL users with command categories, key/channel patterns and per-command selectors; cluster mode: hash slots, redirection errors, gossip bus, failover and slot migration; module API surface: command registration, timers, keyspace notifications and blocked clients; operational surface: INFO, CONFIG, CLIENT, SLOWLOG, MONITOR, COMMAND and Sentinel

**Out of scope:** RESP protocol wire framing, client libraries and redis-cli/valkey-cli UI internals; module SDK C header internals beyond the documented API contract; TLS, authentication at the transport layer and proxy concerns; third-party modules and the Redis Stack distribution

## keys (KEY) - Flat binary-safe keyspace with per-key expiry, lazy and active expiration, eviction under maxmemory, keyspace notifications and cursor-based SCAN.
- **Key**: name, type, encoding, value, expires_at
- **Database**: index, key_count, expires_count
- **ExpireEntry**: key, when
- States Key: active -> expired | deleted | evicted
- States Database: online -> loading -> online
- `KEY-R01` Keys are binary-safe strings of any content; the server imposes no separator or namespace semantics beyond the flat keyspace.
- `KEY-R02` The server hosts 16 numbered logical databases selected with SELECT; most commands operate on the selected database only.
- `KEY-R03` TYPE, EXISTS, DEL and TOUCH inspect or remove keys; DEL is synchronous while UNLINK frees memory in a background thread.
- `KEY-R04` An expired key behaves as nonexistent for every command, and accessing it removes it lazily before the command runs.
- `KEY-R05` A background expiration cycle runs periodically, sampling random keys with TTL and deleting expired ones within a time budget.
- `KEY-R06` EXPIRE-family commands set TTL in seconds or milliseconds; a non-positive resulting TTL deletes the key immediately.
- `KEY-R07` EXPIRE accepts NX, XX, GT and LT conditions that only apply the new TTL when the current expiry state satisfies them.
- `KEY-R08` PERSIST removes the TTL; TTL returns -2 for missing keys, -1 for keys without expiry and the remaining seconds otherwise.
- `KEY-R09` SCAN iterates the keyspace with an opaque cursor guaranteeing that keys present for the whole iteration are returned at least once.
- `KEY-R10` RENAME overwrites an existing destination key atomically; RENAMENX fails with nil when the destination exists.
- `KEY-R11` COPY duplicates a key into the same or another database and only overwrites the destination when REPLACE is given.
- `KEY-R12` OBJECT ENCODING reports the internal encoding (raw, int, listpack, quicklist, intset, hashtable, ziplist, stream) chosen for memory efficiency.
- `KEY-R13` When used memory exceeds maxmemory the server evicts keys per policy; noeviction instead rejects write commands with an OOM error.
- `KEY-R14` Eviction policies are allkeys-lru, allkeys-lfu, allkeys-random, volatile-lru, volatile-lfu, volatile-random, volatile-ttl and noeviction; volatile-* only consider keys with a TTL.
- `KEY-R15` Keyspace notifications publish events on the __keyspace@<db>__ and __keyevent@<db>__ channels filtered by class flags K, E, g, $, l, s, h, z, x, e, t, m, n and A.

**Stories:**
- `KEY-UC01` [P1] Client stores and retrieves a value under a binary-safe key (KEY-R01, KEY-R02, KEY-R03)
  - Given key 'a\x00b' holding a string, when GET 'a\x00b' runs, then the value is returned byte-for-byte
  - Given the client selected database 3, when SET k v runs, then GET k on database 0 returns nil
- `KEY-UC02` [P1] Client sets a TTL with expiry conditions (KEY-R06, KEY-R07, KEY-R08)
  - Given a key with 100 seconds left, when EXPIRE k 50 XX runs, then the TTL becomes 50
  - Given a key with no TTL, when EXPIRE k 10 GT runs, then TTL returns -1 because GT requires an existing expiry
  - Given PERSIST on a key with TTL, when it completes, then TTL returns -1
- `KEY-UC03` [P1] Server keeps memory bounded under maxmemory pressure (KEY-R13, KEY-R14)
  - Given maxmemory reached with allkeys-lru, when a write needs memory, then the least recently used key is evicted and the write succeeds
  - Given maxmemory reached with noeviction, when a write needs memory, then the command fails with an OOM error
- `KEY-UC04` [P2] Client iterates all keys without blocking (KEY-R09)
  - Given 10000 keys, when SCAN runs repeatedly until cursor 0, then every key present throughout the iteration was returned
- `KEY-UC05` [P2] Subscriber receives keyspace change notifications (KEY-R15)
  - Given a client subscribed to __keyevent@0__:g$ with notify-keyspace-events configured, when SET foo bar runs, then a set event for foo is published

## strings (STR) - String commands covering SET options, byte-range access, atomic counters and multi-key get/set.
- **StringValue**: key, bytes, encoding
- `STR-R01` SET stores a binary-safe string and overwrites any existing value of any type; GET on a non-string key fails with WRONGTYPE.
- `STR-R02` SET with NX only writes when the key does not exist and with XX only when it exists; a failed condition returns nil and changes nothing.
- `STR-R03` SET accepts at most one of EX, PX, EXAT or PXAT for the TTL, plus KEEPTTL to retain an existing TTL and GET to return the old value.
- `STR-R04` SETRANGE writes bytes at an offset padding gaps with zero bytes and extends the string; GETRANGE returns the inclusive byte range or empty when out of bounds.
- `STR-R05` INCR, DECR, INCRBY and DECRBY operate atomically on the decimal integer value of the string and error when the value is not an integer.
- `STR-R06` INCRBYFLOAT increments by a long-double value and stores the result as a string; it errors on non-numeric values and on overflow to inf.
- `STR-R07` APPEND concatenates to the end of the string, creating the key when absent, and enforces the 512MB value limit.
- `STR-R08` MSET sets all key-value pairs atomically; MSETNX sets them only when none of the keys exist and returns 0 otherwise.
- `STR-R09` GETEX returns the value while optionally applying EX, PX, EXAT, PXAT or PERSIST to change or remove the TTL without touching the value.
- `STR-R10` GETDEL atomically returns the value and deletes the key; GETEX with PERSIST keeps the value and removes expiry.
- `STR-R11` SET with both GET and NX or XX returns the old value only when the condition succeeds; on failure it returns nil and does not overwrite.
- `STR-R12` LCS computes the longest common subsequence length or string between two string keys.

**Stories:**
- `STR-UC01` [P1] Client stores a value with TTL and conditional write (STR-R01, STR-R02, STR-R03)
  - Given key missing, when SET k v NX EX 10 runs, then the key exists with a 10 second TTL
  - Given key exists, when SET k v2 NX runs, then nil is returned and the old value is kept
- `STR-UC02` [P1] Client implements an atomic counter (STR-R05, STR-R06)
  - Given counter '7', when INCRBY c 3 runs twice, then it returns 10 then 13
  - Given counter 'abc', when INCR c runs, then it fails with an integer parse error
- `STR-UC03` [P2] Client edits a string at a byte offset (STR-R04)
  - Given string 'Hello', when SETRANGE k 6 '!' runs, then GETRANGE k 0 -1 returns 'Hello!'
  - Given SETRANGE k 10 x on a 5-byte string, when read back, then bytes 5-9 are zero-filled
- `STR-UC04` [P2] Client conditionally replaces a value (STR-R03, STR-R11)
  - Given key 'old', when SET k new XX GET runs, then 'old' is returned and the value becomes 'new'
  - Given key missing, when SET k new XX GET runs, then nil is returned and no key is created

## hashes (HASH) - Hash field maps with per-field values, atomic increments, field-level TTL (hash field expiration) and unordered field access.
- **HashField**: field, value, expires_at
- **Hash**: key, field_count
- States HashField: active -> expired -> deleted
- States Hash: created -> active -> deleted
- `HASH-R01` A hash maps binary-safe field names to binary-safe values; commands on a non-hash key fail with WRONGTYPE.
- `HASH-R02` HSET sets one or more field-value pairs and returns the count of fields that did not previously exist.
- `HASH-R03` HGETALL returns all fields as a flat alternating list; HKEYS and HVALS return the same unordered sets separately.
- `HASH-R04` HMGET returns values aligned with the requested fields, using nil for missing fields without error.
- `HASH-R05` HINCRBY increments a field by an integer and HINCRBYFLOAT by a long double; both create the field when absent and error on non-numeric values.
- `HASH-R06` Field-level TTL commands HEXPIRE, HPEXPIRE, HEXPIREAT, HPEXPIREAT, HTTL, HPTTL, HEXPIRETIME, HPEXPIRETIME, HPERSIST and HEXISTS-family variants set per-field expiry with NX, XX, GT and LT conditions.
- `HASH-R07` An expired hash field is treated as absent and is removed lazily on access or by background maintenance.
- `HASH-R08` When the last field of a hash is deleted or expires, the hash key itself is removed from the keyspace.
- `HASH-R09` HRANDFIELD returns random fields; a positive count returns distinct fields, a negative count allows duplicates, and WITHVALUES returns field-value pairs.
- `HASH-R10` HSTRLEN returns the byte length of a field value; HLEN returns the field count.
- `HASH-R11` HDEL removes fields and returns the number actually removed; HSETNX sets a field only when it does not exist.
- `HASH-R12` HMSET sets multiple fields but is deprecated in favor of HSET; both overwrite existing fields.
- `HASH-R13` Hash field count and value sizes are bounded only by the 512MB value limit per field and memory.

**Stories:**
- `HASH-UC01` [P1] Client stores a profile as field-value pairs (HASH-R01, HASH-R02, HASH-R03)
  - Given HSET user:1 name Ada age 36, when HGETALL user:1 runs, then it returns name, Ada, age, 36 in some order
  - Given field age exists, when HSET user:1 age 37 runs, then it returns 0 new fields
- `HASH-UC02` [P1] Client expires individual hash fields (HASH-R06, HASH-R07, HASH-R08)
  - Given field session on hash h, when HEXPIRE h 100 FIELDS 1 session runs, then HTTL h FIELDS 1 session returns about 100
  - Given the only field expires, when it lapses, then EXISTS h returns 0
- `HASH-UC03` [P2] Client samples random hash fields (HASH-R09)
  - Given a 10-field hash, when HRANDFIELD h -20 runs, then it returns 20 fields possibly with duplicates
  - Given HRANDFIELD h 3 WITHVALUES, when run, then it returns 3 field-value pairs
- `HASH-UC04` [P2] Client increments numeric hash fields atomically (HASH-R05)
  - Given field views missing, when HINCRBY h views 5 runs, then it creates views=5 and returns 5

## lists (LIST) - Ordered doubly-linked lists with head/tail pushes, range access, blocking pops and atomic move operations between lists.
- **ListElement**: value, position
- **List**: key, length, head, tail
- `LIST-R01` A list is an ordered sequence of binary-safe elements allowing duplicates; index 0 is the head and -1 the tail.
- `LIST-R02` LPUSH and RPUSH prepend or append elements and return the new length; LPUSHX/RPUSHX only write when the key already exists.
- `LIST-R03` LPOP and RPOP remove and return head or tail elements; with a count they return a list and remove up to that many.
- `LIST-R04` LRANGE returns the inclusive index range with negative indexes counting from the tail; out-of-range bounds are clamped.
- `LIST-R05` LINDEX reads one element by index; LSET overwrites an element by index and errors when the index is out of range.
- `LIST-R06` LREM removes count occurrences scanning from head (positive), tail (negative) or all (zero) matching a pivot value.
- `LIST-R07` LINSERT inserts before or after a pivot element; LTRIM keeps only the inclusive range and deletes the key when it becomes empty.
- `LIST-R08` LMOVE and BLMOVE atomically pop from one list and push to another, supporting LEFT/RIGHT on both ends and a destination equal to source.
- `LIST-R09` RPOPLPUSH is the legacy single-element rotate equivalent of LMOVE RIGHT LEFT.
- `LIST-R10` BLPOP, BRPOP, BLMPOP and BZPOPMIN-style blocking pops wait up to the timeout for an element, serving blocked clients in order and returning nil on timeout.
- `LIST-R11` LPOS returns the index of the first matching element, optionally searching from head/tail with rank and maxlen bounds.
- `LIST-R12` Blocking list commands issued inside MULTI do not block; they return immediately as if the timeout already expired.
- `LIST-R13` When the last element is removed the list key is deleted from the keyspace.
- `LIST-R14` List operations on a non-list key fail with WRONGTYPE; pushing to an existing string or set key errors instead of converting.

**Stories:**
- `LIST-UC01` [P1] Client uses a list as a FIFO queue (LIST-R01, LIST-R02, LIST-R03)
  - Given RPUSH q a b c, when LPOP q runs, then it returns a and LRANGE q 0 -1 returns b, c
  - Given LPOP q on a missing key, when run, then it returns nil
- `LIST-UC02` [P1] Worker blocks waiting for queue items (LIST-R10, LIST-R12)
  - Given empty list q, when BLPOP q 5 runs and another client RPUSHes x within 5s, then BLPOP returns q and x
  - Given BLPOP inside MULTI on an empty list, when EXEC runs, then it returns nil immediately without blocking
- `LIST-UC03` [P2] Client rotates elements between lists atomically (LIST-R08)
  - Given src [a b] and dst [c], when LMOVE src dst RIGHT LEFT runs, then src=[a] dst=[b c]
  - Given LMOVE src src LEFT RIGHT on [a b], when run, then the list becomes [b a]
- `LIST-UC04` [P2] Client trims a list to a sliding window (LIST-R07, LIST-R13)
  - Given list of 100 items, when LTRIM k 90 -1 runs, then only the last 10 remain
  - Given LTRIM k 5 2 (empty range), when run, then the key is deleted

## sets (SET) - Unordered unique-member sets with algebraic operations, cardinality-only variants, random sampling and HyperLogLog/bitmap approximations stored as strings.
- **SetMember**: value
- **Set**: key, member_count
- **HLL**: key, cached_cardinality, encoding
- `SET-R01` A set holds unique binary-safe members; SADD returns the count of members that were not already present.
- `SET-R02` SREM removes members and returns the count removed; SMISMEMBER and SISMEMBER report membership per member.
- `SET-R03` SMEMBERS returns all members in unspecified order; SCARD returns the cardinality; SSCAN iterates with a cursor.
- `SET-R04` SRANDMEMBER returns random members; positive count gives distinct members capped at set size, negative count allows repeats.
- `SET-R05` SPOP removes and returns random members; a count returns up to that many removed members.
- `SET-R06` SMOVE atomically moves a member between two sets and returns 1 only when the member existed in the source.
- `SET-R07` SINTER, SUNION and SDIFF combine sets; their STORE variants write the result to a destination key, overwriting it, and return its cardinality.
- `SET-R08` SINTERCARD computes the intersection cardinality directly without materializing the result set.
- `SET-R09` SUNIONSTORE and friends accept the destination as one of the sources; the operation still computes correctly.
- `SET-R10` PFADD registers elements in a HyperLogLog and PFCOUNT estimates cardinality with about 0.81% standard error using sparse or dense encodings.
- `SET-R11` PFMERGE merges multiple HyperLogLogs into a destination, producing the union estimate.
- `SET-R12` BITCOUNT counts set bits in a string range; BITOP applies AND/OR/XOR/NOT across strings; GETBIT and SETBIT address single bits; BITPOS finds the first bit of a value.
- `SET-R13` Set commands on a non-set key fail with WRONGTYPE, including string keys; an emptied set key is deleted.
- `SET-R14` HyperLogLog and bitmap commands operate on string-encoded keys and therefore return WRONGTYPE on real sets, hashes or lists.

**Stories:**
- `SET-UC01` [P1] Client tracks unique tags per item (SET-R01, SET-R02, SET-R03)
  - Given SADD tags a b a, when run, then it returns 2 and SMEMBERS returns a and b
  - Given SREM tags a, when run, then it returns 1 and SISMEMBER tags a returns 0
- `SET-UC02` [P1] Client computes set algebra across collections (SET-R07, SET-R08, SET-R09)
  - Given A={1,2,3} B={2,3,4}, when SINTERCARD 2 A B runs, then it returns 2
  - Given SUNIONSTORE dst A B, when run, then dst={1,2,3,4} and SMEMBERS dst returns 4 members
- `SET-UC03` [P2] Client estimates unique visitors with bounded memory (SET-R10, SET-R11)
  - Given PFADD h user1 user2, when PFCOUNT h runs, then it returns approximately 2
  - Given two HLLs h1 h2, when PFMERGE h3 h1 h2 runs, then PFCOUNT h3 approximates the union
- `SET-UC04` [P2] Client maintains a bitmap flag per index (SET-R12)
  - Given SETBIT flags 7 1, when GETBIT flags 7 runs, then it returns 1 and the string is 1 byte
  - Given BITCOUNT flags, when run, then it returns the number of set bits in the range

## zsets (ZSET) - Sorted sets ordering members by numeric score then lexicographically, with range queries by score or lex, rank lookup, pops and geospatial commands layered on top.
- **ZSetMember**: member, score
- **ZSet**: key, member_count
- **GeoPoint**: member, longitude, latitude
- States ZSetMember: active -> removed
- States ZSet: created -> active -> deleted
- `ZSET-R01` A sorted set holds unique binary-safe members each with a double-precision score; members order by score then lexicographically by member.
- `ZSET-R02` ZADD inserts or updates members with scores; NX, XX, GT and LT restrict when updates apply and CH makes it return changed count instead of new-member count.
- `ZSET-R03` ZADD with INCR atomically increments the member score and returns the new score, behaving like ZINCRBY.
- `ZSET-R04` Scores must be finite numbers; NaN is rejected and infinite scores are allowed.
- `ZSET-R05` ZRANGE and ZREVRANGE return members by index range; BYSCORE and BYLEX switch to score or lexicographic bounds with inclusive/exclusive parentheses and LIMIT offset count.
- `ZSET-R06` ZRANK and ZREVRANK return the 0-based position of a member or nil when absent.
- `ZSET-R07` ZCOUNT counts members within a score range; ZLEXCOUNT counts within a lexicographical range; ZCARD returns total members.
- `ZSET-R08` ZPOPMIN and ZPOPMAX remove and return the lowest or highest scored members, optionally with a count.
- `ZSET-R09` ZREM removes members by value; ZREMRANGEBYRANK, ZREMRANGEBYSCORE and ZREMRANGEBYLEX remove by position, score or lex bounds.
- `ZSET-R10` ZSCAN iterates members with their scores using a cursor; ZRANDMEMBER samples members with optional WITHSCORES.
- `ZSET-R11` ZMSCORE returns the scores of multiple members aligned with the request, nil for missing ones.
- `ZSET-R12` GEOADD stores longitude/latitude members into a zset as geohash-encoded scores; GEOSEARCH, GEORADIUS-style queries, GEODIST, GEOHASH and GEOPOS read them back.
- `ZSET-R13` GEOSEARCH returns members within a radius or bounding box sorted optionally by distance, and errors when the key holds non-geo members.
- `ZSET-R14` An emptied sorted set key is deleted; all range commands clamp out-of-bounds indexes like lists do.

**Stories:**
- `ZSET-UC01` [P1] Client maintains a leaderboard ordered by score (ZSET-R01, ZSET-R02, ZSET-R03)
  - Given ZADD lb 100 alice 90 bob, when ZREVRANGE lb 0 -1 WITHSCORES runs, then alice 100 precedes bob 90
  - Given ZINCRBY lb 5 alice, when run, then alice score becomes 105 and the return is 105
- `ZSET-UC02` [P1] Client queries members inside a score window (ZSET-R05, ZSET-R07)
  - Given scores 1..100, when ZRANGEBYSCORE z 10 20 LIMIT 0 5 runs, then the 5 lowest members in [10,20] return
  - Given ZCOUNT z (10 20, when run, then members with score exactly 10 are excluded
- `ZSET-UC03` [P2] Client finds nearby places (ZSET-R12, ZSET-R13)
  - Given GEOADD cities 13.361389 38.115556 "Palermo" and GEOADD cities 15.087269 37.502669 "Catania", when GEOSEARCH cities FROMLONLAT 15 37 BYRADIUS 200 km runs, then Catania is returned and Palermo is not
  - Given GEODIST between the two, when run, then it returns about 166274 meters
- `ZSET-UC04` [P2] Client consumes highest-priority items (ZSET-R08, ZSET-R09)
  - Given zset with priorities, when ZPOPMAX z 3 runs, then the 3 highest-score members are removed and returned

## streams (STREAM) - Append-only event logs with millisecond-sequence entry IDs, consumer groups, pending-entry tracking, claiming and trimming.
- **StreamEntry**: id, fields
- **Stream**: key, first_id, last_id, length, groups
- **ConsumerGroup**: name, last_delivered_id, pending_count, consumers
- **Consumer**: name, pending_count, idle_time
- States StreamEntry: appended -> pending -> acked | deleted
- States ConsumerGroup: created -> active -> empty
- `STREAM-R01` XADD appends an entry with field-value pairs under an ID of milliseconds-sequence; '*' or omitted sequence auto-generates an ID greater than the last.
- `STREAM-R02` Explicit entry IDs must be greater than the stream's last ID; equal IDs must have a higher sequence or the command fails.
- `STREAM-R03` XREAD returns new entries after a given ID per stream, blocking up to the timeout when BLOCK is given and returning nil on timeout.
- `STREAM-R04` XRANGE and XREVRANGE return entries within inclusive ID bounds, supporting partial IDs like '1526984818136-0'.
- `STREAM-R05` XGROUP CREATE creates a consumer group at a start ID ('$' for new entries only, '0' for all history) with MKSTREAM creating the stream when absent.
- `STREAM-R06` XREADGROUP reads pending or new entries for a consumer inside a group; entries delivered become pending for that consumer.
- `STREAM-R07` XPENDING reports pending entries per consumer or for a specific consumer with idle times and delivery counts.
- `STREAM-R08` XACK removes entries from a consumer's pending list when the group confirms processing.
- `STREAM-R09` XCLAIM and XAUTOCLAIM transfer ownership of pending entries idle longer than a threshold to another consumer, optionally resetting idle time and delivery count.
- `STREAM-R10` XTRIM bounds the stream by MAXLEN or MINID, with approximate '~' trimming that removes whole radix-tree nodes for efficiency.
- `STREAM-R11` XDEL marks entries deleted by ID without reclaiming memory; deleted entries disappear from reads but remain until trimming.
- `STREAM-R12` XINFO STREAM, XINFO GROUPS and XINFO CONSUMERS expose stream metadata, group state and consumer pending counts; XSETID rewrites the stream's first/last IDs.
- `STREAM-R13` A consumer is created implicitly on first XREADGROUP; pending entries stay owned until XACK or XCLAIM moves them.
- `STREAM-R14` Stream commands on a non-stream key fail with WRONGTYPE; group commands require an existing group.

**Stories:**
- `STREAM-UC01` [P1] Producer appends events and consumers read them by offset (STREAM-R01, STREAM-R02, STREAM-R03)
  - Given XADD s * f v, when run, then an ID like '1699999999999-0' is returned and XRANGE s - + shows the entry
  - Given XREAD BLOCK 5000 STREAMS s 0, when another client XADDs, then the blocked reader returns the new entry
- `STREAM-UC02` [P1] Consumer group distributes work among workers (STREAM-R05, STREAM-R06, STREAM-R07, STREAM-R08)
  - Given group g on stream s, when two consumers XREADGROUP, then each gets distinct pending entries
  - Given a processed entry, when XACK s g id runs, then XPENDING no longer lists it
- `STREAM-UC03` [P2] Failed worker's pending entries are reclaimed (STREAM-R09)
  - Given pending entry idle 60000ms owned by dead consumer, when XAUTOCLAIM s g other 30000 0 runs, then the entry transfers to 'other'
- `STREAM-UC04` [P2] Operator bounds stream memory (STREAM-R10, STREAM-R11)
  - Given 1M entries, when XTRIM s MAXLEN ~ 1000 runs, then length shrinks near 1000 without blocking long

## transactions (TX) - MULTI/EXEC command queueing with WATCH optimistic locking, plus server-side Lua scripts and Redis Functions executing atomically.
- **Transaction**: client, queued_commands, watched_keys
- **LuaScript**: sha1, body, effects_replicated
- **Function**: library_name, engine, code
- States Transaction: idle -> watching -> queued -> executing | discarded
- `TX-R01` MULTI opens a transaction that queues subsequent commands; EXEC runs them sequentially and atomically with no interleaving from other clients.
- `TX-R02` A command that fails to queue (unknown command, arity or syntax error) marks the transaction dirty and EXEC returns EXECABORT without running anything.
- `TX-R03` Runtime errors inside EXEC produce per-command error replies while the remaining queued commands still execute.
- `TX-R04` DISCARD empties the queue and exits MULTI; EXEC or DISCARD outside MULTI returns an error.
- `TX-R05` WATCH marks keys; if any watched key is modified before EXEC the transaction aborts and EXEC returns nil; UNWATCH clears the watch list.
- `TX-R06` Watched-key dirty tracking covers writes, expiry and FLUSH operations; nested MULTI is rejected with an error.
- `TX-R07` WATCH is not allowed inside MULTI; it must be issued before MULTI to take effect.
- `TX-R08` EVAL and EVALSHA run a Lua script atomically on the server; the script sees and modifies data without interleaving.
- `TX-R09` EVALSHA runs a cached script by SHA1; a missing script returns a NOSCRIPT error and the client must fall back to EVAL or SCRIPT LOAD.
- `TX-R10` SCRIPT LOAD caches a script, SCRIPT EXISTS checks cache presence, SCRIPT FLUSH clears it, and SCRIPT KILL terminates a running script on request.
- `TX-R11` By default scripts and functions propagate verbatim to replicas and AOF; effects-replication mode instead ships only the deterministic writes they produced.
- `TX-R12` FUNCTION LOAD registers a library of functions callable via FCALL/FCALL_RO; FUNCTION LIST, FUNCTION DELETE and FUNCTION DUMP/RESTORE manage them.
- `TX-R13` Blocking commands inside MULTI return immediately without blocking, as if they timed out.
- `TX-R14` A client disconnect discards its open transaction state.

**Stories:**
- `TX-UC01` [P1] Client batches related writes atomically (TX-R01, TX-R02, TX-R03)
  - Given MULTI then SET a 1 SET b 2 EXEC, when run, then both sets apply and EXEC returns [OK, OK]
  - Given a queued command with wrong arity, when EXEC runs, then it returns EXECABORT and no queued command executes
- `TX-UC02` [P1] Client guards a read-modify-write with WATCH (TX-R05, TX-R06, TX-R07)
  - Given WATCH balance, when another client INCRs balance before EXEC, then EXEC returns nil and the client retries
  - Given WATCH balance then UNWATCH, when the key changes, then EXEC proceeds normally
- `TX-UC03` [P2] Client runs reusable server-side logic (TX-R08, TX-R09, TX-R10)
  - Given SCRIPT LOAD of a counter script, when EVALSHA runs with missing cache, then it returns NOSCRIPT error
  - Given a long-running script, when SCRIPT KILL arrives from another client, then the script aborts at the next Lua hook check
- `TX-UC04` [P2] Client registers named functions (TX-R12)
  - Given FUNCTION LOAD with a library, when FCALL myfunc runs, then the function executes and FCALL_RO enforces read-only

## pubsub (PUB) - Channel publish/subscribe with pattern matching, RESP push delivery, shard-scoped channels for cluster mode and pub/sub introspection.
- **Channel**: name, subscriber_count
- **PatternSubscription**: pattern, subscriber
- **ShardChannel**: name, slot
- `PUB-R01` PUBLISH sends a message to every client subscribed to the exact channel name and returns the number of receivers.
- `PUB-R02` PSUBSCRIBE subscribes to glob-style patterns; a published message reaches every subscriber whose pattern matches, in addition to exact subscribers.
- `PUB-R03` Messages are pushed to subscribers as pubsub message replies; RESP3 clients receive them as push type messages.
- `PUB-R04` A client subscribed to both a channel and a matching pattern receives the message once per matching subscription.
- `PUB-R05` UNSUBSCRIBE and PUNSUBSCRIBE without arguments remove all subscriptions of that kind; with arguments they remove only the named ones.
- `PUB-R06` Subscription confirmation and unsubscribe replies are delivered to the subscribing client itself.
- `PUB-R07` SPUBLISH publishes to a shard channel bounded to a cluster slot; SSUBSCRIBE and SUNSUBSCRIBE manage shard subscriptions.
- `PUB-R08` In cluster mode shard-channel messages only reach subscribers connected to nodes serving that slot; the channel name must hash to the slot.
- `PUB-R09` In non-cluster mode shard channels behave like regular channels on the single instance.
- `PUB-R10` PUBSUB CHANNELS lists active channels optionally filtered by glob; PUBSUB NUMSUB and NUMPAT report per-channel and pattern subscriber counts.
- `PUB-R11` PUBSUB SHARDCHANNELS and PUBSUB SHARDNUMSUB introspect shard channels; SHARDNUMSUB accepts multiple channels.
- `PUB-R12` A subscriber that is also a publisher counts as a receiver when subscribed to the channel it publishes to.

**Stories:**
- `PUB-UC01` [P1] Client broadcasts events to subscribers (PUB-R01, PUB-R03)
  - Given two clients subscribed to 'news', when PUBLISH news hello runs, then both receive ['message','news','hello'] and the return is 2
- `PUB-UC02` [P1] Client subscribes by pattern (PUB-R02, PUB-R04)
  - Given PSUBSCRIBE news.*, when PUBLISH news.tech runs, then the pattern subscriber receives ['pmessage','news.*','news.tech','hello']
  - Given a client subscribed to both news.tech and news.*, when PUBLISH news.tech runs, then it receives two messages
- `PUB-UC03` [P2] Cluster client uses shard channels for slot-local fanout (PUB-R07, PUB-R08)
  - Given cluster slot served by node A, when SPUBLISH chan.{slot} msg runs on A, then only subscribers of that slot receive it
  - Given PUBSUB SHARDCHANNELS, when run, then active shard channels are listed
- `PUB-UC04` [P3] Operator inspects pub/sub usage (PUB-R10, PUB-R11)
  - Given channels a and b with 2 and 1 subscribers, when PUBSUB NUMSUB a b runs, then it returns a 2 b 1

## replication (REPL) - Primary/replica replication with full and partial resynchronization, replication backlog, offsets, WAIT acknowledgement and replica read-only enforcement.
- **ReplicationLink**: primary, replica, state, offset
- **ReplicationBacklog**: replid, offset, history
- **Replica**: id, offset, lag, state
- States ReplicationLink: handshake -> sync -> online | broken
- States Replica: connecting -> syncing -> online | down
- `REPL-R01` REPLICAOF host port turns the instance into a replica of the given primary; REPLICAOF NO ONE promotes it to primary.
- `REPL-R02` A replica starts with a SYNC/PSYNC handshake; without prior replication ID it performs a full resynchronization.
- `REPL-R03` Full resync makes the primary produce an RDB snapshot (forked or diskless) then stream accumulated writes to the replica.
- `REPL-R04` The primary keeps a circular replication backlog of recent writes; PSYNC with a matching replication ID and in-range offset gets a partial resync.
- `REPL-R05` Partial resync fails and falls back to full when the replica offset predates the backlog or the replication ID changed.
- `REPL-R06` Every propagated write advances the replication offset; WAIT numreplicas timeout blocks until that many replicas acknowledge the offset.
- `REPL-R07` Replicas default to read-only and reject write commands with READONLY; replica-read-only no restores writability for failover scenarios.
- `REPL-R08` A replica can itself accept replicas, forming chains; writes still flow only from the ultimate primary.
- `REPL-R09` Diskless replication streams the RDB over the replication socket when repl-diskless-sync is enabled, avoiding a temp file.
- `REPL-R10` On promotion the replica frees its replication backlog and generates a new replication ID while keeping the old one for partial resync of lagging replicas.
- `REPL-R11` min-replicas-to-write and min-replicas-max-lag make the primary refuse writes when too few replicas are reachable within the lag.
- `REPL-R12` INFO replication reports role, master link state, offset and per-replica lag for observability.
- `REPL-R13` Expired keys on a replica are removed lazily like on a primary, but authoritative deletes arrive through the replication stream.
- `REPL-R14` During full resync the replica serves stale data until the RDB loads and the backlog catches up.

**Stories:**
- `REPL-UC01` [P1] Operator scales reads with replicas (REPL-R01, REPL-R03, REPL-R07)
  - Given REPLICAOF primary 6379, when sync completes, then the replica holds the primary's data and rejects writes with READONLY
  - Given replica lagging, when PSYNC offset is within backlog, then only the missing writes stream without a new RDB
- `REPL-UC02` [P1] Primary ensures writes are durable on replicas (REPL-R06)
  - Given WAIT 1 5000 after a write, when one replica acked the offset, then WAIT returns 1
  - Given no replica acks within timeout, when WAIT runs, then it returns the count achieved (0)
- `REPL-UC03` [P2] Operator fails over manually (REPL-R10, REPL-R14)
  - Given a synced replica, when REPLICAOF NO ONE runs, then it becomes primary, frees its backlog and accepts writes
  - Given old replicas pointing at the old primary, when it reconnects, then partial resync may still work via the kept replication ID
- `REPL-UC04` [P2] Replica restarts and resyncs cheaply (REPL-R04, REPL-R05)
  - Given replica restart with persisted replid/offset, when it PSYNCs, then the primary sends only backlog writes if offset is in range
  - Given offset older than backlog, when it PSYNCs, then the primary falls back to full resync

## sentinel (SENT) - Redis Sentinel processes that monitor primaries and replicas, detect failures by quorum, elect a leader and orchestrate automatic failover.
- **SentinelInstance**: id, role, monitored_primaries
- **Master**: name, ip, port, quorum, parallel_syncs
- **Replica**: name, ip, port, state
- **SentinelState**: master_name, current_epoch, leader
- States Master: ok -> sdown -> odown -> failover -> ok
- States Replica: ok -> sdown | promoted
- `SENT-R01` Each Sentinel monitors configured masters with a quorum of Sentinels that must agree a master is subjectively down before it is objectively down.
- `SENT-R02` A Sentinel marks a master SDOWN after failing ping/INFO checks for down-after-milliseconds; ODOW N requires quorum agreement.
- `SENT-R03` When a master is ODOW N, Sentinels hold an election; the winner is authorized to perform the failover.
- `SENT-R04` Failover promotes the best replica (lowest replication offset, then runid ordering) and reconfigures remaining replicas and clients.
- `SENT-R05` parallel-syncs limits how many replicas resynchronize with the promoted master concurrently during failover.
- `SENT-R06` Sentinel rewrites its own configuration file on state changes so the monitor topology survives restarts.
- `SENT-R07` failover-timeout bounds each failover stage; a stuck failover is retried after the timeout.
- `SENT-R08` Sentinel publishes master changes via Pub/Sub channels __sentinel__:hello and notifies via configured notification scripts.
- `SENT-R09` Clients discover the current master through SENTINEL get-master-addr-by-name or by subscribing to sentinel hello messages.
- `SENT-R10` Sentinel also monitors replicas of each master and can trigger replica failover when a replica is reported down.
- `SENT-R11` A Sentinel removed from the quorum view or unable to reach quorum cannot authorize failovers and only reports state.
- `SENT-R12` Sentinel auto-discovers other Sentinels and replicas through the master's published topology and hello messages.

**Stories:**
- `SENT-UC01` [P1] Operator runs Sentinel quorum for automatic failover (SENT-R01, SENT-R02, SENT-R03, SENT-R04)
  - Given 3 Sentinels quorum 2 and master goes down, when 2 mark it SDOW N then ODOW N, then one is elected leader
  - Given a failover authorized, when the best replica is promoted, then remaining replicas are reconfigured to follow it
- `SENT-UC02` [P2] Client discovers the active master dynamically (SENT-R08, SENT-R09)
  - Given a failover completed, when a client queries SENTINEL get-master-addr-by-name, then it receives the promoted replica address
  - Given a client subscribed to __sentinel__:hello, when the master changes, then it receives the switch event
- `SENT-UC03` [P3] Operator restarts a Sentinel without losing state (SENT-R06, SENT-R12)
  - Given a Sentinel that performed failovers, when it restarts, then it reloads its rewritten config and rejoins the quorum

## persistence (PERS) - Point-in-time RDB snapshots, append-only file durability modes, background rewrites and restart loading order.
- **RDBSnapshot**: file, timestamp, checksum
- **AOFManifest**: dir, base_file, incr_files
- **SavePoint**: seconds, changes
- `PERS-R01` RDB is a point-in-time binary snapshot of all databases; SAVE writes it synchronously while BGSAVE forks a child to write it in the background.
- `PERS-R02` BGSAVE fails with an error when another save or AOF rewrite is already in progress.
- `PERS-R03` LASTSAVE reports the unix timestamp of the last successful RDB save.
- `PERS-R04` Automatic BGSAVE triggers when the number of changes since the last save reaches a configured threshold within the configured seconds.
- `PERS-R05` AOF records every write command; appendfsync everysec fsyncs once per second, always fsyncs per command, and no lets the OS decide.
- `PERS-R06` everysec can lose up to about one second of acknowledged writes on OS or process crash; always is the only mode bounding loss to the in-flight command.
- `PERS-R07` BGREWRITEAOF forks a child that compacts the log into a minimal command sequence while the parent keeps appending to a new incr file.
- `PERS-R08` On restart with appendonly enabled the server loads the AOF; otherwise it loads the RDB snapshot, preferring AOF when both exist.
- `PERS-R09` RDB files carry a checksum verified on load; a corrupt snapshot aborts startup instead of loading partial data.
- `PERS-R10` SHUTDOWN performs a final RDB save unless nosave is given; replication full resync also uses the RDB format including its preamble.
- `PERS-R11` CONFIG SET save replaces the save-point rules; an empty save list disables automatic snapshots.
- `PERS-R12` WAITAOF blocks until the local AOF fsync (and optionally replicas) reaches a target offset, mirroring WAIT for replication.

**Stories:**
- `PERS-UC01` [P1] Operator snapshots data without blocking clients (PERS-R01, PERS-R02)
  - Given BGSAVE running, when another BGSAVE is issued, then it returns an error 'Background save already in progress'
  - Given BGSAVE completed, when LASTSAVE runs, then it returns the save timestamp
- `PERS-UC02` [P1] Server survives restart with minimal data loss (PERS-R05, PERS-R06, PERS-R08)
  - Given appendfsync everysec and a crash, when the server restarts, then at most the last unfsynced second of writes is lost
  - Given appendonly yes and both AOF and RDB exist, when the server starts, then the AOF is loaded
- `PERS-UC03` [P2] Operator compacts a large AOF (PERS-R07)
  - Given a 10GB AOF, when BGREWRITEAOF completes, then the new base file contains only commands reconstructing current state
- `PERS-UC04` [P2] Application waits for durability before acknowledging (PERS-R12)
  - Given WAITAOF 0 0 5000 after writes, when local fsync reaches the offset, then it returns the fsynced offset

## acl (ACL) - Access control lists with named users, command categories and subcommands, glob key and channel patterns, password hashes and per-command selectors.
- **ACLUser**: name, enabled, nopass, passwords, commands, key_patterns, channel_patterns, selectors
- **ACLLogEntry**: user, reason, context, count, age
- States ACLUser: created -> enabled -> disabled
- `ACL-R01` Every connection authenticates as a user; the default user exists with nopass, allcommands, allkeys and allchannels so unauthenticated clients get full access when no password is configured.
- `ACL-R02` ACL SETUSER creates or updates a user with rules: on/off, ~key-pattern, &channel-pattern, +command/-command, +@category/-@category, >password and <hashed-password, plus allkeys/allchannels/allcommands/nopass/reset modifiers.
- `ACL-R03` Commands are organized into categories like @read, @write, @admin, @dangerous, @keyspace, @connection, @scripting, @pubsub, @transaction, @slow and @fast; ACL CAT lists them.
- `ACL-R04` Key patterns are glob expressions; ~* grants all keys and resetchannels/allchannels control channel access separately.
- `ACL-R05` Channel patterns &<pattern> restrict which pub/sub channels a user may publish to or subscribe from.
- `ACL-R06` Passwords are stored as SHA-256 hashes; nopass users authenticate without a password and off users cannot authenticate at all.
- `ACL-R07` Selectors in parentheses after the user rules create per-command subsets with their own key/channel patterns inside one user.
- `ACL-R08` AUTH <user> <password> authenticates the connection; HELLO with AUTH does the same during handshake; unauthenticated clients may only run a small no-auth command set.
- `ACL-R09` ACL LOG records authentication and authorization failures with reason, context and object, retrievable via ACL LOG and reset via ACL LOG RESET.
- `ACL-R10` ACL GETUSER, ACL LIST, ACL USERS and ACL WHOAMI expose user definitions; ACL DRYRUN tests whether a user could run a command on given keys and channels.
- `ACL-R11` ACL LOAD reads users from the configured aclfile and ACL SAVE writes them; the default user cannot be removed.
- `ACL-R12` Command rules support subcommand granularity such as +config|get and -client|kill.
- `ACL-R13` ACL GENPASS generates password candidates; key and channel patterns use glob matching where * matches any sequence.

**Stories:**
- `ACL-UC01` [P1] Operator restricts an application to read-only key access (ACL-R02, ACL-R03, ACL-R04)
  - Given ACL SETUSER app on >secret ~app:* +@read, when app runs GET app:x, then it succeeds
  - Given the same user, when it runs SET app:x v, then it fails with NOPERM because @write is not granted
- `ACL-UC02` [P1] Operator scopes pub/sub access per user (ACL-R05, ACL-R08)
  - Given user with &news.* only, when it subscribes to private.*, then the subscribe fails with NOPERM
  - Given the same user, when it publishes to news.tech, then it succeeds
- `ACL-UC03` [P2] Operator audits denied access attempts (ACL-R09)
  - Given a user denied a command, when ACL LOG runs, then an entry with reason and the command appears
  - Given ACL LOG RESET, when ACL LOG runs again, then the entries are cleared
- `ACL-UC04` [P2] Operator tests permissions without changing state (ACL-R10)
  - Given user app, when ACL DRYRUN app GET app:x runs, then it reports whether the command would be allowed

## cluster (CLU) - Redis Cluster mode distributing 16384 hash slots across primary nodes with replica failover, client redirection, gossip bus and atomic slot migration.
- **ClusterNode**: id, role, ip, port, slots
- **ClusterSlot**: id, primary, replicas, migrating_to, importing_from
- **ClusterBus**: port, peers
- States ClusterSlot: served -> migrating -> imported
- States ClusterNode: handshake -> connected -> fail -> replica-promoted
- `CLU-R01` Cluster mode splits the keyspace into 16384 hash slots; a key's slot is CRC16 of the key modulo 16384.
- `CLU-R02` A hash tag is the substring between the first '{' and the next '}' in the key; when non-empty it replaces the whole key in the slot computation.
- `CLU-R03` Multi-key commands require all keys in the same slot or fail with CROSSSLOT; commands touching keys during slot migration can fail with TRYAGAIN.
- `CLU-R04` When a command targets a slot served by another node the server replies -MOVED <slot> <ip>:<port> so clients update their slot map.
- `CLU-R05` During slot migration the source replies -ASK <slot> <ip>:<port>; the client resends with ASKING to allow reading the migrating key.
- `CLU-R06` ASK redirects apply to a single command; the client returns to MOVED-based routing once migration completes.
- `CLU-R07` When the cluster state is not ok (uncovered slots, manual failover) write commands fail with CLUSTERDOWN unless cluster-require-full-coverage is disabled.
- `CLU-R08` Each node runs a cluster bus on client port + 10000 exchanging gossip, ping/pong and failure-detection messages with peers.
- `CLU-R09` Nodes have 40-hex-char IDs; replicas replicate their primary and are promoted by failover election when the primary is detected failed.
- `CLU-R10` Failure detection uses cluster-node-timeout gossip marks; a replica waits for a majority of primaries to agree before failing over.
- `CLU-R11` Slot migration moves keys one by one via MIGRATE/RESTORE or CLUSTER SETSLOT IMPORTING/MIGRATING/ NODE protocols while serving both sides.
- `CLU-R12` READONLY lets a client read from replicas; READWRITE restores primary-only reads; these modes affect replica reads in cluster.
- `CLU-R13` CLUSTER KEYSLOT, COUNTKEYSINSLOT, GETKEYSINSLOT, SLOTS, NODES, INFO, ADDSLOTS, DELSLOTS, FLUSHSLOTS and RESET manage and inspect the topology.
- `CLU-R14` A replica only serves the slots of its primary; promoted replicas take over exactly those slots.
- `CLU-R15` Sharded pub/sub channels in cluster mode are bound to a slot and delivered only to subscribers of nodes serving that slot.

**Stories:**
- `CLU-UC01` [P1] Client routes keys across a cluster transparently (CLU-R01, CLU-R02, CLU-R04)
  - Given key 'user:{42}:name', when CLUSTER KEYSLOT runs, then the slot equals CRC16('42') mod 16384 regardless of prefix
  - Given a command for a remote slot, when it executes, then the server returns MOVED with the serving node address
- `CLU-UC02` [P1] Operator migrates a slot between nodes online (CLU-R05, CLU-R06, CLU-R11)
  - Given slot migrating from A to B, when a client gets ASK and resends with ASKING, then B serves the migrating key
  - Given all keys moved, when CLUSTER SETSLOT NODE completes, then subsequent commands get MOVED to B
- `CLU-UC03` [P2] Replica takes over when primary fails (CLU-R08, CLU-R09, CLU-R10, CLU-R14)
  - Given primary unreachable past node-timeout, when a majority of primaries mark it failed, then the best replica is promoted for its slots
  - Given promotion, when clients query the slot, then they get MOVED to the promoted node
- `CLU-UC04` [P3] Client reads from replicas to scale reads (CLU-R12)
  - Given READONLY issued on a replica connection, when GET on a replicated slot runs, then the replica serves it instead of redirecting

## modules (MOD) - Native module API letting in-process C extensions register commands, timers, keyspace notification callbacks, blocked clients and thread-safe contexts.
- **RedisModule**: name, path, version
- **ModuleCommand**: name, handler, flags
- **ModuleTimer**: id, period_ms, callback
- `MOD-R01` MODULE LOAD loads a shared library that runs RedisModule_OnLoad inside the server process; MODULE LIST and MODULE UNLOAD manage loaded modules.
- `MOD-R02` A module registers commands via RedisModule_CreateCommand with name, handler and flags such as write, deny-oom and allow-oom.
- `MOD-R03` Command handlers receive a RedisModuleCtx and args and reply through RedisModule_Reply* calls; they run on the main thread.
- `MOD-R04` Modules can create periodic timers with RedisModule_CreateTimer and event-loop timers for deferred work.
- `MOD-R05` RedisModule_SubscribeToKeyspaceEvents delivers keyspace notification callbacks to modules for classes like string, list, expired and evicted.
- `MOD-R06` RedisModule_BlockClient lets a module park a client while async work completes, then RedisModule_UnblockClient resumes it with a reply.
- `MOD-R07` RedisModule_GetThreadSafeContext and RedisModule_FreeThreadSafeContext let worker threads issue commands safely via locking.
- `MOD-R08` Modules access data through RedisModule_OpenKey/Call and can implement custom data types via RedisModule_CreateDataType with rdb/aof load-save callbacks.
- `MOD-R09` RedisModule_Call executes commands from module code with the same semantics as client commands including ACL checks where applicable.
- `MOD-R10` Modules can register fork-safe child info, monotonic clocks, server events and configuration parameters via RedisModule_Register* APIs.

**Stories:**
- `MOD-UC01` [P1] Module exposes a custom command to clients (MOD-R01, MOD-R02, MOD-R03)
  - Given MODULE LOAD mymod.so, when MYCMD arg runs, then the module handler replies and the command appears in COMMAND output
- `MOD-UC02` [P2] Module performs async work and unblocks the client (MOD-R06, MOD-R07)
  - Given a module command that blocks its client, when the worker thread finishes, then RedisModule_UnblockClient delivers the reply
- `MOD-UC03` [P2] Module reacts to keyspace changes (MOD-R05)
  - Given a module subscribed to expired events, when a key expires, then its callback fires with the key name and event class
- `MOD-UC04` [P3] Module persists a custom data type (MOD-R08)
  - Given a module data type stored under a key, when BGSAVE runs, then its save callback serializes state into the RDB

## management (MGT) - Operational introspection and control commands: INFO, CONFIG, CLIENT, SLOWLOG, MONITOR, COMMAND, DEBUG-gated diagnostics and server administration.
- **ClientConnection**: id, addr, name, db, flags, age
- **SlowLogEntry**: id, timestamp, duration, command, client
- States ClientConnection: connected -> blocked -> closed
- `MGT-R01` INFO returns sections of server metrics (server, clients, memory, persistence, stats, replication, cpu, cluster, keyspace) as bulk text.
- `MGT-R02` CONFIG GET/SET/REWRITE/RESETSTAT read and modify runtime parameters; unknown or immutable parameters return errors.
- `MGT-R03` CLIENT LIST enumerates connections with id, address, name, age, idle time, flags and command; CLIENT KILL terminates matching clients.
- `MGT-R04` CLIENT SETNAME/GETNAME manage per-connection names used in logs and CLIENT LIST filtering.
- `MGT-R05` CLIENT PAUSE and CLIENT UNPAUSE suspend command processing for matching clients up to a timeout.
- `MGT-R06` SLOWLOG GET returns the slowest commands exceeding slowlog-log-slower-than, bounded by slowlog-max-len entries.
- `MGT-R07` MONITOR streams every command processed by the server to the monitoring client in real time.
- `MGT-R08` COMMAND, COMMAND INFO, COMMAND COUNT, COMMAND DOCS and COMMAND GETKEYS expose the command table metadata and arity.
- `MGT-R09` DBSIZE returns the key count of the selected database; TIME returns server unix time and microseconds; RANDOMKEY returns a random key.
- `MGT-R10` DEBUG subcommands (SEGFAULT, SLEEP, JMAP, QUICK-PACKED-THRESHOLD etc.) are development diagnostics not intended for production.
- `MGT-R11` SHUTDOWN saves data per save points and stops the server; NOSAVE and NOW force variants control the save and wait behavior.
- `MGT-R12` SWAPDB atomically exchanges two logical databases; MOVE migrates a key between databases atomically.
- `MGT-R13` RESET resets the connection state (auth, selected db, watched keys); HELLO negotiates RESP protocol version per connection.

**Stories:**
- `MGT-UC01` [P1] Operator inspects server health (MGT-R01, MGT-R09)
  - Given INFO memory, when run, then it returns used_memory, maxmemory and mem_fragmentation_ratio fields
  - Given 5 keys in db 0, when DBSIZE runs, then it returns 5
- `MGT-UC02` [P1] Operator finds slow commands (MGT-R06)
  - Given a command taking longer than slowlog-log-slower-than, when it finishes, then SLOWLOG GET lists it with duration and args
- `MGT-UC03` [P2] Operator changes configuration at runtime (MGT-R02)
  - Given CONFIG SET maxmemory 1gb, when CONFIG GET maxmemory runs, then it returns the new value until restart
  - Given CONFIG REWRITE, when run, then redis.conf is updated with current values
- `MGT-UC04` [P2] Operator audits live traffic (MGT-R07, MGT-R03)
  - Given MONITOR active, when another client runs GET k, then the monitor client receives the command line
  - Given CLIENT LIST, when run, then each connection shows id, addr, name, db and flags

## Non-functional
- `NF01` Commands execute atomically on the single-threaded main loop unless they explicitly yield, so no two commands interleave mid-operation.
- `NF02` Keys may hold values up to 512MB and hash sets may hold up to about 4 billion members; exceeding limits returns an error instead of truncating.
- `NF03` Expired keys are removed lazily on access and proactively by a time-bounded background cycle that adapts its effort to the ratio of expiring keys.
- `NF04` AOF fsync everysec trades up to about one second of acknowledged writes for bounded disk latency on the main loop.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes redis/redis at commit cb335e56aabe1fbfe925c4a30b822dcee5dd7d48 on branch unstable (Redis 8.x line, tri-licensed RSALv2/SSPLv1/AGPLv3 for new code, BSDv3 for releases <= 7.2).
- `A02` Coverage is core: all data-type commands, expiry, transactions, pub/sub, replication, Sentinel, persistence, ACL and cluster mode; RESP wire framing and client libraries are out of scope.
- `A03` Redis modules are covered at the API contract level (commands, timers, notifications, blocked clients); module SDK internals are not.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source']

## Technical plan
- **language**: C
- **protocol**: RESP/RESP2+RESP3 over TCP
- **threading**: single-threaded command loop with IO threads option
- **storage**: in-memory dict + encodings (listpack, skiplist, intset, hashtable)
- **persistence**: RDB snapshots + AOF (multi-part manifest)
- **replication**: primary->replica async/sync with backlog
- **ha**: Sentinel for failover; Redis Cluster for sharding
- **extensibility**: module API (RedisModule)
- `D01` Single-threaded command execution with I/O threading optional
  - because: KEY/STR rules rely on atomicity of single commands without locks; constraints keep it minimal
  - rejected: Multi-threaded command execution — breaks atomic command semantics
  - accepted_loss: One slow command blocks the loop
  - revisit_when: CPU-bound workloads dominate (modules address this)
- `D02` Dual persistence: point-in-time RDB + append-only AOF with manifest
  - because: PERS rules require both snapshot speed and incremental durability
  - rejected: Single mechanism — either slow restarts or big data loss windows
  - accepted_loss: Two files to manage and compact
  - revisit_when: Storage engines change
- `D03` Hash-slot cluster (16384 slots) with bus protocol and replica failover
  - because: CLU rules define slot migration and replica takeover
  - rejected: Proxy-based sharding — moves complexity to clients
  - accepted_loss: Multi-key ops restricted to same slot
  - revisit_when: Cross-slot transactions become a requirement

## Data model
- **ACLUser**: name: number, enabled: bool, nopass: bool, passwords: string, commands: number, key_patterns: string, channel_patterns: string, selectors: string
- **ACLLogEntry**: user: string, reason: string, context: string, count: number, age: string
- **ClusterNode**: id: uuid, role: string, ip: string, port: number, slots: string
- **ClusterSlot**: id: uuid, primary: number, replicas: string, migrating_to: number, importing_from: number
- **ClusterBus**: port: number, peers: string
- **HashField**: field: string, value: json, expires_at: timestamp
- **Hash**: key: string, field_count: number
- **Key**: name: number, type: string, encoding: string, value: json, expires_at: timestamp
- **Database**: index: bool, key_count: number, expires_count: number
- **ExpireEntry**: key: string, when: string
- **ListElement**: value: json, position: number
- **List**: key: string, length: number, head: string, tail: string
- **ClientConnection**: id: uuid, addr: string, name: number, db: string, flags: number, age: string
- **SlowLogEntry**: id: uuid, timestamp: timestamp, duration: string, command: number, client: string
- **RedisModule**: name: number, path: string, version: number
- **ModuleCommand**: name: number, handler: string, flags: number
- **ModuleTimer**: id: uuid, period_ms: number, callback: string
- **RDBSnapshot**: file: string, timestamp: timestamp, checksum: string
- **AOFManifest**: dir: string, base_file: string, incr_files: string
- **SavePoint**: seconds: string, changes: bool
- **Channel**: name: number, subscriber_count: number
- **PatternSubscription**: pattern: string, subscriber: string
- **ShardChannel**: name: number, slot: string
- **ReplicationLink**: primary: number, replica: string, state: string, offset: number
- **ReplicationBacklog**: replid: string, offset: number, history: json
- **Replica**: id: uuid, ip: string, lag: number, name: number, offset: number, port: number, state: string
- **SentinelInstance**: id: uuid, role: string, monitored_primaries: number
- **Master**: name: number, ip: string, port: number, quorum: number, parallel_syncs: string
- **SentinelState**: master_name: number, current_epoch: number, leader: string
- **SetMember**: value: json
- **Set**: key: string, member_count: number
- **HLL**: key: string, cached_cardinality: string, encoding: string
- **StreamEntry**: id: uuid, fields: json
- **Stream**: key: string, first_id: uuid, last_id: uuid, length: number, groups: string
- **ConsumerGroup**: name: number, last_delivered_id: uuid, pending_count: number, consumers: number
- **Consumer**: name: number, pending_count: number, idle_time: timestamp
- **StringValue**: key: string, bytes: json, encoding: string
- **Transaction**: client: string, queued_commands: number, watched_keys: string
- **LuaScript**: sha1: string, body: json, effects_replicated: string
- **Function**: library_name: number, engine: string, code: json
- **ZSetMember**: member: number, score: number
- **ZSet**: key: string, member_count: number
- **GeoPoint**: member: number, longitude: string, latitude: string

## Contracts
- Contract `client_commands` [http] ['redis-clients'] -> keys -> strings -> hashes -> lists -> sets -> zsets -> streams -> transactions -> pubsub -> acl -> cluster -> management -> persistence -> replication -> sentinel -> modules (STR-R01, LIST-R01, SET-R01, ZSET-R01, STREAM-R01, TX-R01, KEY-R01, ACL-R01, CLU-R01, MGT-R01, PERS-R01, REPL-R01, SENT-R01, MOD-R01)
  - idempotency: na: commands declare own semantics (SET NX, INCR, etc.)
- Contract `pubsub_events` [event] ['pubsub'] -> redis-subscribers (PUB-R01, PUB-R02, PUB-R05, PUB-R08)
  - idempotency: na: pub/sub is fire-and-forget
  - on_failure: na: messages dropped for slow subscribers by design (PUB rules)
- Contract `replication_stream` [event] ['replication'] -> sentinel -> cluster -> replication (REPL-R01, REPL-R05, REPL-R09, SENT-R05, CLU-R05)
  - idempotency: offset-ordered replication stream with backlog
  - on_failure: replica resyncs full or partial per REPL rules; sentinel promotes per SENT rules
- Contract `persistence_writes` [job] ['persistence'] -> keys -> strings -> hashes -> lists -> sets -> zsets -> streams (PERS-R01, PERS-R04, PERS-R07, PERS-R10)
  - idempotency: RDB snapshot atomic rename; AOF manifest rewrite
  - on_failure: failed save retried next cycle; AOF fsync policy bounds loss per PERS rules
- Contract `stream_consumption` [queue] ['streams'] -> stream-workers (STREAM-R02, STREAM-R05, STREAM-R08, STREAM-R11)
  - idempotency: consumer-group pending entries acked explicitly
  - on_failure: pending entries reclaimed after idle timeout per STREAM rules

---
Gate status: OK
