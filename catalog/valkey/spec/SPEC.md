# Spec (generated; do not edit)

**Open-source in-memory data structure store (Redis-compatible fork) with strings, hashes, lists, sets, sorted sets and streams, expiry, transactions, pub/sub, replication and an improved cluster mode.**  (size L)

**Users:** client: Application or CLI client issuing commands over the RESP protocol; replica: Replica instance receiving replicated writes from its primary; operator: Administrator configuring the server, ACL users, persistence and cluster topology

**Scope:** flat binary-safe keyspace with per-key expiry and maxmemory eviction policies; six data types (string, hash, list, set, sorted set, stream) with per-type commands and hash field TTL; MULTI/EXEC transactions, WATCH optimistic locking, Lua scripts and functions; publish/subscribe including cluster sharded channels; replication with dual-channel diskless option, replica-serve-stale-data and partial resync; RDB snapshots and multi-part AOF with configurable fsync durability; ACL users with command categories, key/channel patterns and selectors; valkey cluster mode: shard IDs, hash slots, redirects, atomic slot migration, slot stats and the cluster bus

**Out of scope:** RESP protocol wire framing, client libraries and valkey-cli UI internals; Sentinel orchestration and the module C API, inherited from Redis and covered by the redis catalog entry; TLS, transport authentication and proxy concerns; third-party modules and commercial distributions

## keyspace (KEY) - Flat binary-safe keyspace with per-key expiry, lazy and active expiration, maxmemory eviction policies and keyspace notifications.
- **Key**: name, type, encoding, value, expires_at
- **Database**: index, key_count, expires_count
- States Key: active -> expired | deleted | evicted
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
- `KEY-R12` When used memory exceeds maxmemory the server evicts keys per policy; noeviction instead rejects write commands with an OOM error.
- `KEY-R13` Eviction policies are allkeys-lru, allkeys-lfu, allkeys-random, volatile-lru, volatile-lfu, volatile-random, volatile-ttl and noeviction; volatile-* only consider keys with a TTL.
- `KEY-R14` Keyspace notifications publish events on __keyspace@<db>__ and __keyevent@<db>__ channels filtered by class flags for keyspace, keyevent, generic, string, list, set, hash, zset, expired, evicted, stream, key-miss, new and all.

**Stories:**
- `KEY-UC01` [P1] Client stores and retrieves a value under a binary-safe key (KEY-R01, KEY-R02, KEY-R03)
  - Given key 'a\x00b' holding a string, when GET 'a\x00b' runs, then the value is returned byte-for-byte
  - Given the client selected database 3, when SET k v runs, then GET k on database 0 returns nil
- `KEY-UC02` [P1] Client sets a TTL with expiry conditions (KEY-R06, KEY-R07, KEY-R08)
  - Given a key with 100 seconds left, when EXPIRE k 50 XX runs, then the TTL becomes 50
  - Given PERSIST on a key with TTL, when it completes, then TTL returns -1
- `KEY-UC03` [P1] Server keeps memory bounded under maxmemory pressure (KEY-R12, KEY-R13)
  - Given maxmemory reached with allkeys-lfu, when a write needs memory, then the least frequently used key is evicted
  - Given maxmemory reached with noeviction, when a write needs memory, then the command fails with an OOM error
- `KEY-UC04` [P2] Subscriber receives keyspace change notifications (KEY-R14)
  - Given a client subscribed to __keyevent@0__:g$ with notifications configured, when SET foo bar runs, then a set event for foo is published

## strings (STR) - String commands covering SET options, byte-range access, atomic counters, LCS and multi-key get/set.
- **StringValue**: key, bytes, encoding
- `STR-R01` SET stores a binary-safe string and overwrites any existing value of any type; GET on a non-string key fails with WRONGTYPE.
- `STR-R02` SET with NX only writes when the key does not exist and with XX only when it exists; a failed condition returns nil and changes nothing.
- `STR-R03` SET accepts at most one of EX, PX, EXAT or PXAT for the TTL, plus KEEPTTL to retain an existing TTL and GET to return the old value.
- `STR-R04` SETRANGE writes bytes at an offset padding gaps with zero bytes; GETRANGE returns the inclusive byte range or empty when out of bounds.
- `STR-R05` INCR, DECR, INCRBY and DECRBY operate atomically on the decimal integer value of the string and error when the value is not an integer.
- `STR-R06` INCRBYFLOAT increments by a long-double value and stores the result as a string; it errors on non-numeric values.
- `STR-R07` APPEND concatenates to the end of the string, creating the key when absent, and enforces the 512MB value limit.
- `STR-R08` MSET sets all key-value pairs atomically; MSETNX sets them only when none of the keys exist.
- `STR-R09` GETEX returns the value while optionally applying EX, PX, EXAT, PXAT or PERSIST to change or remove the TTL.
- `STR-R10` GETDEL atomically returns the value and deletes the key.
- `STR-R11` SET with both GET and NX or XX returns the old value only when the condition succeeds; on failure it returns nil.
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

## hashes (HASH) - Hash field maps with per-field values, atomic increments, field-level TTL and unordered field access.
- **HashField**: field, value, expires_at
- **Hash**: key, field_count
- States HashField: active -> expired | deleted
- States Hash: created -> active -> deleted
- `HASH-R01` A hash maps binary-safe field names to binary-safe values; commands on a non-hash key fail with WRONGTYPE.
- `HASH-R02` HSET sets one or more field-value pairs and returns the count of fields that did not previously exist.
- `HASH-R03` HGETALL returns all fields as a flat alternating list; HKEYS and HVALS return the same unordered sets separately.
- `HASH-R04` HMGET returns values aligned with the requested fields, using nil for missing fields without error.
- `HASH-R05` HINCRBY increments a field by an integer and HINCRBYFLOAT by a long double; both create the field when absent and error on non-numeric values.
- `HASH-R06` Field-level TTL commands HEXPIRE, HPEXPIRE, HEXPIREAT, HPEXPIREAT, HTTL, HPTTL, HEXPIRETIME, HPEXPIRETIME and HPERSIST set per-field expiry with NX, XX, GT and LT conditions.
- `HASH-R07` An expired hash field is treated as absent and is removed lazily on access or by background maintenance.
- `HASH-R08` When the last field of a hash is deleted or expires, the hash key itself is removed from the keyspace.
- `HASH-R09` HRANDFIELD returns random fields; a positive count returns distinct fields, a negative count allows duplicates, and WITHVALUES returns field-value pairs.
- `HASH-R10` HSTRLEN returns the byte length of a field value; HLEN returns the field count.
- `HASH-R11` HDEL removes fields and returns the number actually removed; HSETNX sets a field only when it does not exist.
- `HASH-R12` HMSET sets multiple fields but is deprecated in favor of HSET; both overwrite existing fields.

**Stories:**
- `HASH-UC01` [P1] Client stores a profile as field-value pairs (HASH-R01, HASH-R02, HASH-R03)
  - Given HSET user:1 name Ada age 36, when HGETALL user:1 runs, then it returns name, Ada, age, 36 in some order
  - Given field age exists, when HSET user:1 age 37 runs, then it returns 0 new fields
- `HASH-UC02` [P1] Client expires individual hash fields (HASH-R06, HASH-R07, HASH-R08)
  - Given field session on hash h, when HEXPIRE h 100 FIELDS 1 session runs, then HTTL h FIELDS 1 session returns about 100
  - Given the only field expires, when it lapses, then EXISTS h returns 0
- `HASH-UC03` [P2] Client samples random hash fields (HASH-R09)
  - Given a 10-field hash, when HRANDFIELD h -20 runs, then it returns 20 fields possibly with duplicates

## lists (LIST) - Ordered doubly-linked lists with head/tail pushes, range access, blocking pops and atomic move operations between lists.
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
- `LIST-R10` BLPOP, BRPOP, BLMPOP and BZMPOP-style blocking pops wait up to the timeout for an element, serving blocked clients in order and returning nil on timeout.
- `LIST-R11` LPOS returns the index of the first matching element, optionally searching from head/tail with rank and maxlen bounds.
- `LIST-R12` Blocking list commands issued inside MULTI do not block; they return immediately as if the timeout already expired.
- `LIST-R13` When the last element is removed the list key is deleted; list operations on a non-list key fail with WRONGTYPE.

**Stories:**
- `LIST-UC01` [P1] Client uses a list as a FIFO queue (LIST-R01, LIST-R02, LIST-R03)
  - Given RPUSH q a b c, when LPOP q runs, then it returns a and LRANGE q 0 -1 returns b, c
  - Given LPOP q on a missing key, when run, then it returns nil
- `LIST-UC02` [P1] Worker blocks waiting for queue items (LIST-R10, LIST-R12)
  - Given empty list q, when BLPOP q 5 runs and another client RPUSHes x within 5s, then BLPOP returns q and x
- `LIST-UC03` [P2] Client rotates elements between lists atomically (LIST-R08)
  - Given src [a b] and dst [c], when LMOVE src dst RIGHT LEFT runs, then src=[a] dst=[b c]

## sets (SET) - Unordered unique-member sets with algebraic operations, cardinality-only variants, random sampling and HyperLogLog/bitmap approximations stored as strings.
- **Set**: key, member_count
- `SET-R01` A set holds unique binary-safe members; SADD returns the count of members that were not already present.
- `SET-R02` SREM removes members and returns the count removed; SMISMEMBER and SISMEMBER report membership per member.
- `SET-R03` SMEMBERS returns all members in unspecified order; SCARD returns the cardinality; SSCAN iterates with a cursor.
- `SET-R04` SRANDMEMBER returns random members; positive count gives distinct members capped at set size, negative count allows repeats.
- `SET-R05` SPOP removes and returns random members; a count returns up to that many removed members.
- `SET-R06` SMOVE atomically moves a member between two sets and returns 1 only when the member existed in the source.
- `SET-R07` SINTER, SUNION and SDIFF combine sets; their STORE variants write the result to a destination key, overwriting it, and return its cardinality.
- `SET-R08` SINTERCARD returns only the cardinality of the intersection without materializing the result set.
- `SET-R09` PFADD registers elements in a HyperLogLog and PFCOUNT estimates cardinality with about 0.81% standard error using sparse or dense encodings.
- `SET-R10` PFMERGE merges multiple HyperLogLogs into a destination, producing the union estimate.
- `SET-R11` BITCOUNT counts set bits in a string range; BITOP applies AND/OR/XOR/NOT across strings; GETBIT, SETBIT and BITPOS address single bits.
- `SET-R12` Set commands on a non-set key fail with WRONGTYPE, including string keys; an emptied set key is deleted.
- `SET-R13` HyperLogLog and bitmap commands operate on string-encoded keys and therefore return WRONGTYPE on real sets, hashes or lists.

**Stories:**
- `SET-UC01` [P1] Client tracks unique tags per item (SET-R01, SET-R02, SET-R03)
  - Given SADD tags a b a, when run, then it returns 2 and SMEMBERS returns a and b
  - Given SREM tags a, when run, then it returns 1 and SISMEMBER tags a returns 0
- `SET-UC02` [P1] Client computes set algebra across collections (SET-R07, SET-R08)
  - Given A={1,2,3} B={2,3,4}, when SINTERCARD 2 A B runs, then it returns 2
  - Given SUNIONSTORE dst A B, when run, then dst={1,2,3,4}
- `SET-UC03` [P2] Client estimates unique visitors with bounded memory (SET-R09, SET-R10)
  - Given PFADD h user1 user2, when PFCOUNT h runs, then it returns approximately 2

## zsets (ZSET) - Sorted sets ordering members by numeric score then lexicographically, with range queries by score or lex, rank lookup, pops and geospatial commands layered on top.
- **ZSetMember**: member, score
- **ZSet**: key, member_count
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
- `ZSET-R12` GEOADD stores longitude/latitude members into a zset as geohash-encoded scores; GEOSEARCH, GEODIST, GEOHASH and GEOPOS read them back.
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
  - Given two cities added with GEOADD, when GEOSEARCH runs BYRADIUS, then only cities inside the radius return

## streams (STREAM) - Append-only event logs with millisecond-sequence entry IDs, consumer groups, pending-entry tracking, claiming and trimming.
- **StreamEntry**: id, fields
- **Stream**: key, first_id, last_id, length, groups
- **ConsumerGroup**: name, last_delivered_id, pending_count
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
- `STREAM-R09` XCLAIM and XAUTOCLAIM transfer ownership of pending entries idle longer than a threshold to another consumer.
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

## transactions (TX) - MULTI/EXEC command queueing with WATCH optimistic locking, plus server-side Lua scripts and functions executing atomically.
- **Transaction**: client, queued_commands, watched_keys
- **Function**: library_name, engine, code
- States Transaction: idle -> watching -> queued -> executing | discarded
- `TX-R01` MULTI opens a transaction that queues subsequent commands; EXEC runs them sequentially and atomically with no interleaving from other clients.
- `TX-R02` A command that fails to queue (unknown command, arity or syntax error) marks the transaction dirty and EXEC returns EXECABORT without running anything.
- `TX-R03` Runtime errors inside EXEC produce per-command error replies while the remaining queued commands still execute.
- `TX-R04` DISCARD empties the queue and exits MULTI; EXEC or DISCARD outside MULTI returns an error.
- `TX-R05` WATCH marks keys; if any watched key is modified before EXEC the transaction aborts and EXEC returns nil; UNWATCH clears the watch list.
- `TX-R06` Watched-key dirty tracking covers writes, expiry and FLUSH operations; WATCH is not allowed inside MULTI.
- `TX-R07` EVAL and EVALSHA run a Lua script atomically on the server; the script sees and modifies data without interleaving.
- `TX-R08` EVALSHA runs a cached script by SHA1; a missing script returns a NOSCRIPT error and the client must fall back to EVAL or SCRIPT LOAD.
- `TX-R09` SCRIPT LOAD caches a script, SCRIPT EXISTS checks cache presence, SCRIPT FLUSH clears it, and SCRIPT KILL terminates a running script.
- `TX-R10` Scripts and functions propagate verbatim to replicas and AOF by default; effects-replication mode ships only the deterministic writes they produced.
- `TX-R11` FUNCTION LOAD registers a library of functions callable via FCALL/FCALL_RO; FUNCTION LIST, FUNCTION DELETE and FUNCTION DUMP/RESTORE manage them.
- `TX-R12` Blocking commands inside MULTI return immediately without blocking, as if they timed out.
- `TX-R13` A client disconnect discards its open transaction state.

**Stories:**
- `TX-UC01` [P1] Client batches related writes atomically (TX-R01, TX-R02, TX-R03)
  - Given MULTI then SET a 1 SET b 2 EXEC, when run, then both sets apply and EXEC returns [OK, OK]
  - Given a queued command with wrong arity, when EXEC runs, then it returns EXECABORT and no queued command executes
- `TX-UC02` [P1] Client guards a read-modify-write with WATCH (TX-R05, TX-R06)
  - Given WATCH balance, when another client INCRs balance before EXEC, then EXEC returns nil and the client retries
  - Given WATCH balance then UNWATCH, when the key changes, then EXEC proceeds normally
- `TX-UC03` [P2] Client runs reusable server-side logic (TX-R07, TX-R08, TX-R09)
  - Given SCRIPT LOAD of a counter script, when EVALSHA runs with missing cache, then it returns NOSCRIPT error
  - Given a long-running script, when SCRIPT KILL arrives from another client, then the script aborts at the next Lua hook check

## pubsub (PUB) - Channel publish/subscribe with pattern matching, RESP push delivery, slot-bound shard channels for cluster mode and pub/sub introspection.
- **Channel**: name, subscriber_count
- `PUB-R01` PUBLISH sends a message to every client subscribed to the exact channel name and returns the number of receivers.
- `PUB-R02` PSUBSCRIBE subscribes to glob-style patterns; a published message reaches every subscriber whose pattern matches, in addition to exact subscribers.
- `PUB-R03` Messages are pushed to subscribers as pubsub message replies; RESP3 clients receive them as push type messages.
- `PUB-R04` A client subscribed to both a channel and a matching pattern receives the message once per matching subscription.
- `PUB-R05` UNSUBSCRIBE and PUNSUBSCRIBE without arguments remove all subscriptions of that kind; with arguments they remove only the named ones.
- `PUB-R06` Subscription confirmation and unsubscribe replies are delivered to the subscribing client itself.
- `PUB-R07` SPUBLISH publishes to a shard channel bounded to a cluster slot; SSUBSCRIBE and SUNSUBSCRIBE manage shard subscriptions.
- `PUB-R08` In cluster mode shard-channel messages only reach subscribers on nodes serving that slot; the channel name must hash to the slot.
- `PUB-R09` In non-cluster mode shard channels behave like regular channels on the single instance.
- `PUB-R10` PUBSUB CHANNELS lists active channels optionally filtered by glob; PUBSUB NUMSUB and NUMPAT report per-channel and pattern subscriber counts.
- `PUB-R11` PUBSUB SHARDCHANNELS and PUBSUB SHARDNUMSUB introspect shard channels; SHARDNUMSUB accepts multiple channels.
- `PUB-R12` A subscriber that is also a publisher counts as a receiver when subscribed to the channel it publishes to.

**Stories:**
- `PUB-UC01` [P1] Client broadcasts events to subscribers (PUB-R01, PUB-R03)
  - Given two clients subscribed to 'news', when PUBLISH news hello runs, then both receive ['message','news','hello'] and the return is 2
- `PUB-UC02` [P1] Client subscribes by pattern (PUB-R02, PUB-R04)
  - Given PSUBSCRIBE news.*, when PUBLISH news.tech runs, then the pattern subscriber receives ['pmessage','news.*','news.tech','hello']
- `PUB-UC03` [P2] Cluster client uses shard channels for slot-local fanout (PUB-R07, PUB-R08)
  - Given cluster slot served by node A, when SPUBLISH chan.{slot} msg runs on A, then only subscribers of that slot receive it

## replication (REPL) - Primary/replica replication with full and partial resync, replication backlog, offsets, WAIT, replica-serve-stale-data and optional dual-channel diskless sync.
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
- `REPL-R07` Replicas default to read-only and reject write commands with READONLY; replica-read-only no restores writability.
- `REPL-R08` A replica can itself accept replicas, forming chains; writes still flow only from the ultimate primary.
- `REPL-R09` Diskless replication streams the RDB over the replication socket when repl-diskless-sync is enabled, avoiding a temp file.
- `REPL-R10` Dual-channel replication is an opt-in mode (dual-channel-replication-enabled) that carries the RDB snapshot on a dedicated channel separate from the command stream.
- `REPL-R11` replica-serve-stale-data controls whether a disconnected replica keeps serving its last known data or rejects reads while the link is down.
- `REPL-R12` On promotion the replica frees its replication backlog and generates a new replication ID while keeping the old one for partial resync of lagging replicas.
- `REPL-R13` min-replicas-to-write and min-replicas-max-lag make the primary refuse writes when too few replicas are reachable within the lag.
- `REPL-R14` INFO replication reports role, master link state, offset and per-replica lag for observability.

**Stories:**
- `REPL-UC01` [P1] Operator scales reads with replicas (REPL-R01, REPL-R03, REPL-R07)
  - Given REPLICAOF primary 6379, when sync completes, then the replica holds the primary's data and rejects writes with READONLY
  - Given replica lagging, when PSYNC offset is within backlog, then only the missing writes stream without a new RDB
- `REPL-UC02` [P1] Primary ensures writes are durable on replicas (REPL-R06)
  - Given WAIT 1 5000 after a write, when one replica acked the offset, then WAIT returns 1
  - Given no replica acks within timeout, when WAIT runs, then it returns the count achieved (0)
- `REPL-UC03` [P2] Replica restarts and resyncs cheaply (REPL-R04, REPL-R05)
  - Given replica restart with persisted replid/offset, when it PSYNCs, then the primary sends only backlog writes if offset is in range
  - Given offset older than backlog, when it PSYNCs, then the primary falls back to full resync
- `REPL-UC04` [P2] Operator uses dual-channel sync for large datasets (REPL-R09, REPL-R10)
  - Given dual-channel-replication-enabled, when full resync runs, then the RDB arrives on a separate channel while commands stream independently

## persistence (PERS) - Point-in-time RDB snapshots, multi-part append-only file durability modes, background rewrites and restart loading order.
- **RDBSnapshot**: file, timestamp, checksum
- **AOFManifest**: dir, base_file, incr_files
- `PERS-R01` RDB is a point-in-time binary snapshot of all databases; SAVE writes it synchronously while BGSAVE forks a child to write it in the background.
- `PERS-R02` BGSAVE fails with an error when another save or AOF rewrite is already in progress.
- `PERS-R03` LASTSAVE reports the unix timestamp of the last successful RDB save.
- `PERS-R04` Automatic BGSAVE triggers when the number of changes since the last save reaches a configured threshold within the configured seconds.
- `PERS-R05` AOF records every write command in an appendfsync everysec, always or no mode controlling fsync frequency.
- `PERS-R06` everysec can lose up to about one second of acknowledged writes on crash; always bounds loss to the in-flight command.
- `PERS-R07` BGREWRITEAOF forks a child that compacts the log into a minimal command sequence while the parent keeps appending to a new incr file.
- `PERS-R08` The AOF lives in a manifest directory with a base file plus incr files; on restart with appendonly enabled the server replays them in order.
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
  - Given appendonly yes, when the server starts, then it replays the AOF manifest base plus incr files
- `PERS-UC03` [P2] Operator compacts a large AOF (PERS-R07)
  - Given a 10GB AOF, when BGREWRITEAOF completes, then the new base file contains only commands reconstructing current state

## cluster (CLU) - Valkey Cluster mode distributing 16384 hash slots across shard primaries with shard IDs, atomic slot migration, slot stats, replica failover and the gossip bus.
- **ClusterNode**: id, shard_id, role, ip, port, slots
- **ClusterShard**: id, primary, replicas
- **ClusterSlot**: id, primary, replicas, migrating_to, importing_from
- **SlotMigrationJob**: slot, direction, state
- States ClusterSlot: served -> migrating -> imported
- States ClusterNode: handshake -> connected -> fail -> replica-promoted
- `CLU-R01` Cluster mode splits the keyspace into 16384 hash slots; a key's slot is CRC16 of the key modulo 16384.
- `CLU-R02` A hash tag is the substring between the first '{' and the next '}' in the key; when non-empty it replaces the whole key in the slot computation.
- `CLU-R03` Multi-key commands require all keys in the same slot or fail with CROSSSLOT; commands touching keys during slot migration can fail with TRYAGAIN.
- `CLU-R04` When a command targets a slot served by another node the server replies -MOVED <slot> <ip>:<port> so clients update their slot map.
- `CLU-R05` During slot migration the source replies -ASK <slot> <ip>:<port>; the client resends with ASKING to allow reading the migrating key.
- `CLU-R06` ASK redirects apply to a single command; the client returns to MOVED-based routing once migration completes.
- `CLU-R07` When the cluster state is not ok write commands fail with CLUSTERDOWN unless cluster-require-full-coverage is disabled.
- `CLU-R08` Nodes are grouped into shards identified by CLUSTER MYSHARDID; CLUSTER SHARDS reports each shard's primary, replicas and slots.
- `CLU-R09` CLUSTER SLOT-STATS reports per-slot CPU time and network bytes ordered ascending or descending for load analysis.
- `CLU-R10` CLUSTER MIGRATESLOTS performs atomic slot migration between shards, coordinating import/export states and key transfer in one operation.
- `CLU-R11` Each node runs a cluster bus on client port + 10000 exchanging gossip, ping/pong and failure-detection messages with peers.
- `CLU-R12` Replicas replicate their shard primary and are promoted by failover election when the primary is detected failed past cluster-node-timeout.
- `CLU-R13` READONLY lets a client read from replicas; READWRITE restores primary-only reads; these modes affect replica reads in cluster.
- `CLU-R14` CLUSTER KEYSLOT, COUNTKEYSINSLOT, GETKEYSINSLOT, SLOTS, NODES, INFO, ADDSLOTS, DELSLOTS, FLUSHSLOTS and RESET manage and inspect the topology.
- `CLU-R15` Sharded pub/sub channels in cluster mode are bound to a slot and delivered only to subscribers of nodes serving that slot.

**Stories:**
- `CLU-UC01` [P1] Client routes keys across a cluster transparently (CLU-R01, CLU-R02, CLU-R04)
  - Given key 'user:{42}:name', when CLUSTER KEYSLOT runs, then the slot equals CRC16('42') mod 16384 regardless of prefix
  - Given a command for a remote slot, when it executes, then the server returns MOVED with the serving node address
- `CLU-UC02` [P1] Operator migrates slots atomically between shards (CLU-R05, CLU-R06, CLU-R10)
  - Given CLUSTER MIGRATESLOTS moving a slot, when it completes, then keys and ownership transfer atomically and clients get MOVED to the target
  - Given a client that cached the old node during migration, when it queries the slot, then it receives ASK and resends with ASKING
- `CLU-UC03` [P2] Operator inspects shard layout and per-slot load (CLU-R08, CLU-R09, CLU-R14)
  - Given CLUSTER SHARDS, when run, then each shard lists its primary, replicas and owned slots
  - Given CLUSTER SLOT-STATS ORDERBY cpu DESC, when run, then the busiest slots by CPU are returned first
- `CLU-UC04` [P2] Replica takes over when primary fails (CLU-R11, CLU-R12)
  - Given primary unreachable past node-timeout, when a majority of primaries mark it failed, then the best replica is promoted for its slots

## acl (ACL) - Access control lists with named users, command categories and subcommands, glob key and channel patterns, password hashes and per-command selectors.
- **ACLUser**: name, enabled, nopass, passwords, commands, key_patterns, channel_patterns, selectors
- States ACLUser: created -> enabled -> disabled
- `ACL-R01` Every connection authenticates as a user; the default user exists with nopass, allcommands, allkeys and allchannels so unauthenticated clients get full access when no password is configured.
- `ACL-R02` ACL SETUSER creates or updates a user with rules: on/off, ~key-pattern, &channel-pattern, +command/-command, +@category/-@category, >password and <hashed-password, plus allkeys/allchannels/allcommands/nopass/reset modifiers.
- `ACL-R03` Commands are organized into categories like @read, @write, @admin, @dangerous, @keyspace, @connection, @scripting, @pubsub, @transaction, @slow and @fast; ACL CAT lists them.
- `ACL-R04` Key patterns are glob expressions; ~* grants all keys and allchannels controls channel access separately.
- `ACL-R05` Channel patterns &<pattern> restrict which pub/sub channels a user may publish to or subscribe from.
- `ACL-R06` Passwords are stored as SHA-256 hashes; nopass users authenticate without a password and off users cannot authenticate at all.
- `ACL-R07` Selectors in parentheses after the user rules create per-command subsets with their own key/channel patterns inside one user.
- `ACL-R08` AUTH <user> <password> authenticates the connection; HELLO with AUTH does the same during handshake; unauthenticated clients may only run a small no-auth command set.
- `ACL-R09` ACL LOG records authentication and authorization failures with reason, context and object, retrievable via ACL LOG and reset via ACL LOG RESET.
- `ACL-R10` ACL GETUSER, ACL LIST, ACL USERS, ACL WHOAMI and ACL DRYRUN expose user definitions and test whether a user could run a command on given keys and channels.
- `ACL-R11` ACL LOAD reads users from the configured aclfile and ACL SAVE writes them; the default user cannot be removed.
- `ACL-R12` Command rules support subcommand granularity such as +config|get and -client|kill.

**Stories:**
- `ACL-UC01` [P1] Operator restricts an application to read-only key access (ACL-R02, ACL-R03, ACL-R04)
  - Given ACL SETUSER app on >secret ~app:* +@read, when app runs GET app:x, then it succeeds
  - Given the same user, when it runs SET app:x v, then it fails with NOPERM because @write is not granted
- `ACL-UC02` [P1] Operator scopes pub/sub access per user (ACL-R05, ACL-R08)
  - Given user with &news.* only, when it subscribes to private.*, then the subscribe fails with NOPERM
- `ACL-UC03` [P2] Operator audits denied access attempts (ACL-R09)
  - Given a user denied a command, when ACL LOG runs, then an entry with reason and the command appears

## management (MGT) - Operational introspection and control commands: INFO, CONFIG, CLIENT, SLOWLOG, MONITOR, COMMAND and server administration.
- **ClientConnection**: id, addr, name, db, flags, age
- States ClientConnection: connected -> blocked -> closed
- `MGT-R01` INFO returns sections of server metrics (server, clients, memory, persistence, stats, replication, cpu, cluster, keyspace) as bulk text.
- `MGT-R02` CONFIG GET/SET/REWRITE/RESETSTAT read and modify runtime parameters; unknown or immutable parameters return errors.
- `MGT-R03` CLIENT LIST enumerates connections with id, address, name, age, idle time, flags and command; CLIENT KILL terminates matching clients.
- `MGT-R04` CLIENT SETNAME/GETNAME manage per-connection names used in logs and CLIENT LIST filtering.
- `MGT-R05` CLIENT PAUSE and CLIENT UNPAUSE suspend command processing for matching clients up to a timeout.
- `MGT-R06` SLOWLOG GET returns the slowest commands exceeding slowlog-log-slower-than, bounded by slowlog-max-len entries.
- `MGT-R07` MONITOR streams every command processed by the server to the monitoring client in real time.
- `MGT-R08` COMMAND, COMMAND INFO, COMMAND COUNT, COMMAND DOCS and COMMAND GETKEYS expose the command table metadata and arity.
- `MGT-R09` DBSIZE returns the key count of the selected database; TIME returns server unix time and microseconds.
- `MGT-R10` SHUTDOWN saves data per save points and stops the server; NOSAVE and NOW force variants control the save and wait behavior.
- `MGT-R11` SWAPDB atomically exchanges two logical databases; MOVE migrates a key between databases atomically.
- `MGT-R12` RESET resets the connection state (auth, selected db, watched keys); HELLO negotiates RESP protocol version per connection.
- `MGT-R13` RESET and HELLO are among the few commands allowed for unauthenticated connections.

**Stories:**
- `MGT-UC01` [P1] Operator inspects server health (MGT-R01, MGT-R09)
  - Given INFO memory, when run, then it returns used_memory, maxmemory and mem_fragmentation_ratio fields
  - Given 5 keys in db 0, when DBSIZE runs, then it returns 5
- `MGT-UC02` [P1] Operator finds slow commands (MGT-R06)
  - Given a command taking longer than slowlog-log-slower-than, when it finishes, then SLOWLOG GET lists it with duration and args
- `MGT-UC03` [P2] Operator changes configuration at runtime (MGT-R02)
  - Given CONFIG SET maxmemory 1gb, when CONFIG GET maxmemory runs, then it returns the new value until restart
  - Given CONFIG REWRITE, when run, then the config file is updated with current values

## Non-functional
- `NF01` Commands execute atomically on the main thread unless they explicitly yield; Valkey adds optional multi-threaded I/O for parsing and socket writes without changing command semantics.
- `NF02` Keys may hold values up to 512MB and sets up to about 4 billion members; exceeding limits returns an error instead of truncating.
- `NF03` Expired keys are removed lazily on access and proactively by a sampled background expiration cycle bounded by a time budget.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes valkey-io/valkey at commit a66eb90c01d9d8f7a7aa570356684ea78b803f95 on branch unstable (Valkey 9 line, BSD-3-Clause).
- `A02` Coverage is core-plus: all data types, expiry, transactions, pub/sub, replication, persistence, ACL and the valkey cluster extensions; RESP wire framing and client libraries are out of scope.
- `A03` Behavior inherited unchanged from Redis is described at the same abstraction level; valkey-specific deltas (dual-channel replication, shard IDs, atomic slot migration, slot stats) are called out explicitly.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source']

## Technical plan
- **language**: C (fork of Redis 7.2)
- **protocol**: RESP/RESP2+RESP3
- **threading**: single-threaded command loop + I/O threads
- **storage**: in-memory dict + compact encodings
- **persistence**: RDB snapshots + multi-part AOF
- **replication**: primary->replica with backlog and offsets
- **clustering**: hash-slot cluster (16384) with shard IDs and atomic slot migration
- **extensibility**: module API
- `D01` Fork Redis 7.2 codebase, keeping RESP wire compatibility
  - because: VALKEY rules mirror Redis semantics; clients must not change
  - rejected: Clean-room rewrite — protocol drift breaks every client
  - accepted_loss: Inherited codebase constraints
  - revisit_when: never: compatibility is the project's purpose
- `D02` Cluster adds shard IDs and atomic slot migration primitives
  - because: CLU rules define atomic migration jobs; Redis-compatible slot ops alone cannot guarantee it
  - rejected: Redis Cluster protocol unchanged — cannot express atomic migration
  - accepted_loss: Cluster protocol diverges from Redis
  - revisit_when: Upstream Redis adopts equivalent primitives
- `D03` Multi-part AOF manifest for incremental durability
  - because: PERS rules require base+incr file manifest for rewrite safety
  - rejected: Single-file AOF — rewrite windows risk corruption
  - accepted_loss: More files to manage
  - revisit_when: Storage engine changes

## Data model
- **ACLUser**: name: number, enabled: bool, nopass: bool, passwords: string, commands: number, key_patterns: string, channel_patterns: string, selectors: string
- **ClusterNode**: id: uuid, shard_id: uuid, role: string, ip: string, port: number, slots: string
- **ClusterShard**: id: uuid, primary: number, replicas: string
- **ClusterSlot**: id: uuid, primary: number, replicas: string, migrating_to: number, importing_from: number
- **SlotMigrationJob**: slot: string, direction: string, state: string
- **HashField**: field: string, value: json, expires_at: timestamp
- **Hash**: key: string, field_count: number
- **Key**: name: number, type: string, encoding: string, value: json, expires_at: timestamp
- **Database**: index: bool, key_count: number, expires_count: number
- **List**: key: string, length: number, head: string, tail: string
- **ClientConnection**: id: uuid, addr: string, name: number, db: string, flags: number, age: string
- **RDBSnapshot**: file: string, timestamp: timestamp, checksum: string
- **AOFManifest**: dir: string, base_file: string, incr_files: string
- **Channel**: name: number, subscriber_count: number
- **ReplicationLink**: primary: number, replica: string, state: string, offset: number
- **ReplicationBacklog**: replid: string, offset: number, history: json
- **Replica**: id: uuid, offset: number, lag: number, state: string
- **Set**: key: string, member_count: number
- **StreamEntry**: id: uuid, fields: json
- **Stream**: key: string, first_id: uuid, last_id: uuid, length: number, groups: string
- **ConsumerGroup**: name: number, last_delivered_id: uuid, pending_count: number
- **StringValue**: key: string, bytes: json, encoding: string
- **Transaction**: client: string, queued_commands: number, watched_keys: string
- **Function**: library_name: number, engine: string, code: json
- **ZSetMember**: member: number, score: number
- **ZSet**: key: string, member_count: number

## Contracts
- Contract `client_commands` [http] ['valkey-clients'] -> keyspace -> strings -> hashes -> lists -> sets -> zsets -> streams -> transactions -> pubsub -> replication -> persistence -> cluster -> acl -> management (STR-R01, LIST-R01, HASH-R01, SET-R01, ZSET-R01, STREAM-R01, TX-R01, KEY-R01, PUB-R01, REPL-R01, PERS-R01, CLU-R01, ACL-R01, MGT-R01)
  - idempotency: na: per-command semantics
- Contract `pubsub_events` [event] ['pubsub'] -> valkey-subscribers (PUB-R01, PUB-R02, PUB-R05)
  - idempotency: na: fire-and-forget
  - on_failure: na: slow subscribers dropped per PUB rules
- Contract `cluster_replication` [event] ['replication', 'cluster'] -> cluster -> replication (CLU-R01, CLU-R06, CLU-R10, REPL-R05, REPL-R09)
  - idempotency: offset-ordered stream; atomic slot migration jobs
  - on_failure: minority partition behavior per CLU/REPL rules
- Contract `persistence_writes` [job] ['persistence'] -> keyspace -> strings -> hashes -> lists -> sets -> zsets -> streams (PERS-R01, PERS-R04, PERS-R07, PERS-R10)
  - idempotency: atomic snapshot rename; manifest rewrite
  - on_failure: retry next cycle; fsync policy bounds loss per PERS rules
- Contract `stream_consumption` [queue] ['streams'] -> stream-workers (STREAM-R02, STREAM-R05, STREAM-R08, STREAM-R11)
  - idempotency: explicit ack; pending reclaim
  - on_failure: pending entries reclaimed after idle timeout per STREAM rules

---
Gate status: OK
