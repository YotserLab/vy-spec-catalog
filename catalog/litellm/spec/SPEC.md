# Spec (generated; do not edit)

**OpenAI-compatible LLM proxy and gateway that routes requests across provider deployments with fallbacks, enforces virtual-key budgets and rate limits, caches responses and runs guardrails.**  (size L)

**Users:** api_consumer: Application or developer calling OpenAI-compatible endpoints with a virtual key; key_admin: Person who creates, restricts and revokes virtual keys, teams and users through the management API; proxy_operator: Person who deploys the proxy, configures model lists, router settings and storage backends; spend_analyst: Person who queries spend logs and budget reports per key, user, team, tag or model

**Scope:** model routing across deployments with strategies, retries, cooldowns and fallbacks; virtual key lifecycle, restrictions and authentication of inference requests; budget enforcement across key, team, user, organization, tag, model and end-user scopes; exact and semantic response caching with pluggable backends; pre-call, during-call and post-call guardrails on requests and responses; OpenAI-compatible endpoint surface and per-request spend logging

**Out of scope:** provider-specific API translation internals for every supported LLM vendor; UI admin console rendering and frontend behavior; enterprise-only features such as SSO, audit exports and custom auth plugins beyond the OSS auth model; MCP server registry, vector stores, files, batches and fine-tuning endpoint internals; cost calculation tables and model pricing data maintenance

## routing (RTE) - Model routing across provider deployments with selectable strategies, retries, cooldowns, fallbacks and health checks.
- **ModelDeployment**: model_name, litellm_params_model, api_base, timeout, rpm_limit, tpm_limit
- **ModelGroup**: model_name, deployments, routing_strategy
- **FallbackChain**: source_model, fallback_models
- **CooldownEntry**: deployment_id, expires_at
- States ModelDeployment: healthy -> cooling_down -> healthy | removed
- `RTE-R01` Each model_list entry defines a deployment with a model_name group, a provider model, credentials or api_base, and optional per-deployment timeout, rpm and tpm limits.
- `RTE-R02` An inference request names a model group and the router selects one eligible deployment inside that group according to the configured routing_strategy.
- `RTE-R03` The default routing strategy is simple-shuffle; alternatives are least-busy, usage-based-routing, latency-based-routing and cost-based-routing.
- `RTE-R04` num_retries defaults to 2 and retryable failures are retried, honoring per-exception retry_policy and per-group model_group_retry_policy overrides.
- `RTE-R05` After allowed_fails consecutive failures a deployment enters cooldown for cooldown_time seconds, which defaults to 1 second; disable_cooldowns turns this off.
- `RTE-R06` When fallbacks are configured, a request that exhausts in-group retries is retried against fallback model groups in order.
- `RTE-R07` context_window_fallbacks and content_policy_fallbacks provide dedicated fallback chains for context-length and content-policy errors respectively.
- `RTE-R08` A caller may pass fallbacks, num_retries and routing strategy hints per request, overriding router defaults for that call.
- `RTE-R09` When a request hits a deployment that does not support a parameter and fallback_on_unsupported_params is enabled, the router retries on another eligible deployment.
- `RTE-R10` With deployment affinity enabled, a user key is pinned to a deployment for a TTL defaulting to 3600 seconds to keep sessions consistent.
- `RTE-R11` A streaming request that breaks after plain assistant text may continue on a fallback deployment only when mid-stream continuation is enabled and the target supports assistant prefill.
- `RTE-R12` Health-check routing can proactively verify deployments and ignore deployments whose health data is older than the configured staleness threshold.

**Stories:**
- `RTE-UC01` [P1] Request is served by one of several deployments in a model group (RTE-R02, RTE-R03, RTE-R05)
  - Given model group gpt-4o with three deployments, when a chat request arrives, then exactly one eligible deployment serves it
  - Given a deployment failing allowed_fails times, when the next request arrives, then it is skipped until cooldown expires
- `RTE-UC02` [P1] Primary deployment fails and the request falls back (RTE-R04, RTE-R06, RTE-R07)
  - Given fallbacks configured from group A to group B, when all A deployments fail retryably, then the request is attempted on B
  - Given a context-window error, when context_window_fallbacks exist, then the context-window chain is used instead of the general chain
- `RTE-UC03` [P2] Operator tunes routing for cost or latency (RTE-R03, RTE-R12)
  - Given routing_strategy cost-based-routing, when requests arrive, then cheaper eligible deployments are preferred per strategy metrics
  - Given stale health data beyond the threshold, when health-check routing is on, then that deployment is not preferred

## virtual-keys (KEY) - Virtual key lifecycle, format, restrictions (models, teams, budgets, rate limits, expiry) and their enforcement on inference requests.
- **VirtualKey**: token, key_alias, models, team_id, user_id, organization_id, metadata, rpm_limit, tpm_limit, max_parallel_requests, max_budget, budget_duration, duration, blocked
- **Team**: team_id, models, max_budget
- **User**: user_id, max_budget, spend
- States VirtualKey: active -> expired | blocked | deleted
- States Team: active -> updated -> deleted
- `KEY-R01` Virtual keys start with 'sk-' and are at least 16 characters; when no key is supplied a unique 16-digit key is generated.
- `KEY-R02` Key generation and management require the master key or an admin virtual key; organization admins are limited to their own organization.
- `KEY-R03` A key may be restricted to a list of allowed models; requests for models outside the list are denied.
- `KEY-R04` Keys can be associated with a user, team, organization and end-user, and spend and limits aggregate along those dimensions.
- `KEY-R05` Keys support key aliases for stable naming, free-form metadata tags and a duration after which the key expires.
- `KEY-R06` Per-key limits include max_budget with budget_duration, rpm_limit, tpm_limit, tpd_limit and max_parallel_requests, plus per-model budget and rate overrides.
- `KEY-R07` A blocked key is refused on every request; a blocked source address receives 429 before credentials are checked.
- `KEY-R08` Keys can be updated (models, limits, metadata, aliases) and deleted; spend and budgets can be reset per key, team member or user.
- `KEY-R09` Requests exceeding a key's rpm or tpm limit are rejected with a rate-limit error.
- `KEY-R10` Auto-rotation of keys requires a key_alias so the rotated secret keeps a stable name.

**Stories:**
- `KEY-UC01` [P1] Admin issues a restricted key for a service (KEY-R01, KEY-R03, KEY-R05, KEY-R06)
  - Given admin credentials, when a key is generated with models [gpt-4o] and max_budget 10, then calls to other models are denied and spend is capped
  - Given an expired key, when used, then the request is rejected
- `KEY-UC02` [P1] Consumer authenticates inference calls with the virtual key (KEY-R03, KEY-R07, KEY-R09)
  - Given a key allowed only model X, when a request names model Y, then it is denied before reaching the router
  - Given rpm_limit exceeded, when another request arrives, then it is rejected with rate limit
- `KEY-UC03` [P2] Admin rotates a leaked key (KEY-R08, KEY-R10)
  - Given key alias svc-payments, when auto-rotate runs, then the new key keeps the alias and the old key is revoked

## budgets (BUD) - Spend caps enforced across key, team, user, organization, tag, model and end-user scopes using shared counters and persisted spend.
- **Budget**: max_budget, budget_duration, tpm_limit, rpm_limit, model_max_budget, soft_budget, budget_id
- **SpendCounter**: scope, window, spent
- **SpendLog**: request_id, model, spend, key_alias, team_id, user_id, end_user, tags, timestamp
- States Budget: active -> exceeded -> reset
- `BUD-R01` A budget is defined by max_budget plus a budget_duration window such as 1d or 30d; spend accumulates inside each window and resets when it rolls over.
- `BUD-R02` Every inference request is checked against all applicable budget scopes in order: team, virtual key, user, organization, tags, model access groups, team member and end user.
- `BUD-R03` When accumulated spend reaches max_budget the request is refused with a budget-exceeded error before reaching the provider.
- `BUD-R04` Spend counters live in Redis keyed per scope and budget_duration window, with persisted spend totals as fallback so enforcement survives restarts.
- `BUD-R05` model_max_budget, model_tpm_limit and model_rpm_limit apply additional per-model caps inside a budget holder.
- `BUD-R06` Multiple budget windows on one holder each keep an independent counter keyed by their budget_duration.
- `BUD-R07` Soft budgets emit percentage-threshold alerts to configured channels without blocking requests; hard budgets block.
- `BUD-R08` Spend and budget can be reset for a key, team member or user, and team members can carry budgets different from the team default.
- `BUD-R09` A global proxy max_budget greater than zero caps total proxy spend across all keys.
- `BUD-R10` Requests to free models skip all budget checks.
- `BUD-R11` Every completed request writes a spend log recording model, token counts, computed cost and the key, team, user, tag and end-user dimensions.
- `BUD-R12` Spend can be queried per key, user, team, tag, model and date range, including daily aggregations.

**Stories:**
- `BUD-UC01` [P1] Key hits its monthly budget and is refused (BUD-R01, BUD-R03, BUD-R04)
  - Given a key with max_budget 10 and budget_duration 30d, when cumulative spend reaches 10, then subsequent requests fail with budget exceeded
  - Given the Redis counter is lost, when spend is re-read, then persisted spend still enforces the cap
- `BUD-UC02` [P1] Team and end-user budgets both apply to one request (BUD-R02, BUD-R05, BUD-R06)
  - Given a team budget and an end-user budget, when either is exceeded, then the request is refused citing the exceeded scope
  - Given model_max_budget on gpt-4o, when that model's spend exceeds its cap, then only gpt-4o requests are refused
- `BUD-UC03` [P2] Analyst reviews spend breakdowns (BUD-R11, BUD-R12)
  - Given requests with tags, when /spend/tags is queried for a date range, then spend is grouped by tag

## caching (CCH) - Exact and semantic response caching with pluggable backends, TTL control and per-key or per-end-user semantic scope.
- **CacheEntry**: cache_key, response, ttl, similarity_score
- **CacheBackend**: backend_type, connection, embedding_model
- States CacheEntry: miss -> stored -> hit -> expired
- `CCH-R01` Exact caching hashes the normalized request and returns the stored response when an identical request repeats within the TTL.
- `CCH-R02` Semantic caching embeds the request and returns the closest stored response whose similarity meets the configured threshold, defaulting within the 0 to 1 range.
- `CCH-R03` Exact-cache backends are local in-memory, redis, s3, gcs and azure-blob; semantic backends are redis-semantic, valkey-semantic and qdrant-semantic.
- `CCH-R04` Caching applies to completion, embedding, transcription, text completion, rerank, responses and anthropic messages call types.
- `CCH-R05` The semantic cache scope can be isolated per virtual key or per end user.
- `CCH-R06` Each cache entry has a configurable TTL and callers can pass cache control options per request to bypass or influence caching.
- `CCH-R07` The semantic cache uses a configurable embedding model, defaulting to text-embedding-ada-002, and a configurable index name.
- `CCH-R08` Responses served from cache are marked so callers can distinguish exact hits from semantic hits.

**Stories:**
- `CCH-UC01` [P1] Identical requests are served from cache (CCH-R01, CCH-R06, CCH-R08)
  - Given caching enabled with redis backend, when the same chat request is sent twice within TTL, then the second response comes from cache marked as a hit
  - Given a request with cache disabled flag, when sent, then it bypasses the cache and calls the provider
- `CCH-UC02` [P2] Semantically similar prompts reuse answers (CCH-R02, CCH-R05, CCH-R07)
  - Given semantic caching with threshold 0.8, when a paraphrased prompt scores above threshold, then the cached response is returned
  - Given scope end_user, when two different keys ask the same end user, then they share the semantic cache entries

## guardrails (GRD) - Pre-call, during-call, post-call and logging-only guardrails that screen requests and responses for PII, injection and policy violations.
- **Guardrail**: name, mode, callbacks, scan_raw_request, run_in_parallel
- **GuardrailResult**: verdict, violations, masked_content
- States Guardrail: configured -> applied -> bypassed
- `GRD-R01` Guardrails run in modes pre_call before the LLM call, during_call while streaming or processing, post_call on the response, or logging_only for record-only verdicts.
- `GRD-R02` A pre_call guardrail that finds a violation blocks the request before any provider call is made.
- `GRD-R03` A post_call guardrail can replace or modify the LLM response when it detects a violation.
- `GRD-R04` Built-in guardrail categories cover PII detection and masking, prompt-injection detection and content filtering; custom guardrails plug in via callbacks.
- `GRD-R05` Guardrails can be attached globally, per model group, per team or per key so different callers get different screening.
- `GRD-R06` Opted-in pre_call and post_call guardrails may run concurrently with other opted-in guardrails instead of sequentially.
- `GRD-R07` When scan_raw_request is set, a pre_call guardrail evaluates the request exactly as received, before any earlier guardrail modified it.
- `GRD-R08` A guardrail raising a violation error surfaces that error to the caller for pre_call and post_call modes rather than silently passing content through.

**Stories:**
- `GRD-UC01` [P1] PII in a prompt is masked before reaching the provider (GRD-R01, GRD-R02, GRD-R04)
  - Given a pre_call PII guardrail, when a prompt contains an email, then the provider receives masked content or the request is blocked per policy
- `GRD-UC02` [P1] Unsafe model output is caught after generation (GRD-R01, GRD-R03, GRD-R04)
  - Given a post_call content filter, when the model returns disallowed content, then the response is replaced or an error is returned
- `GRD-UC03` [P2] Audit-only screening for compliance review (GRD-R01, GRD-R08)
  - Given a logging_only guardrail, when a request has borderline content, then the verdict is recorded and the request proceeds normally

## gateway (GWY) - OpenAI-compatible HTTP surface of the proxy, request authentication, model resolution, passthrough routes and spend logging.
- **ProxyEndpoint**: path, call_type, required_scope
- **SpendLog**: request_id, model, api_base, spend, prompt_tokens, completion_tokens, key_alias, team_id, user_id, end_user, tags, timestamp
- **PassthroughRoute**: path, provider, credential_source
- States SpendLog: pending -> finalized
- `GWY-R01` The proxy exposes OpenAI-compatible endpoints such as /v1/chat/completions, /v1/embeddings, /v1/responses, /v1/messages and /v1/rerank that translate to provider APIs.
- `GWY-R02` Inference requests authenticate with an Authorization Bearer virtual key starting with sk-, or with the master key for admin-allowed calls.
- `GWY-R03` The model name in a request resolves through configured model groups and aliases to an eligible provider deployment.
- `GWY-R04` Every inference request produces a spend log entry with model, tokens, computed cost and the key, team, user, end-user and tag dimensions.
- `GWY-R05` Management endpoints for keys, teams, users, models and spend require the master key or an admin virtual key with the matching permission.
- `GWY-R06` Spend reports are queryable per key, user, team, tag, model and date range through dedicated endpoints.
- `GWY-R07` Passthrough endpoints forward provider-native paths using the configured provider credentials without translation.
- `GWY-R08` Responses and errors may carry LiteLLM metadata such as attempted fallbacks and routing decisions for observability.
- `GWY-R09` Updating the proxy config reloads the model list and router settings while persisted key, team and spend state remains in the database.
- `GWY-R10` Health and readiness endpoints report proxy status and the health of configured dependencies.

**Stories:**
- `GWY-UC01` [P1] Consumer calls chat completions through the proxy (GWY-R01, GWY-R02, GWY-R03, GWY-R04)
  - Given a valid sk- key, when POST /v1/chat/completions names an allowed model, then the request is routed and a spend log entry is written
  - Given no or invalid credentials, when the endpoint is called, then it is rejected before routing
- `GWY-UC02` [P1] Admin inspects spend across dimensions (GWY-R05, GWY-R06)
  - Given admin credentials, when /spend/keys and /spend/tags are queried, then spend is returned grouped per requested dimension
- `GWY-UC03` [P2] Consumer hits a provider-native passthrough route (GWY-R07, GWY-R09)
  - Given a configured passthrough for a provider path, when called with provider credentials, then the request is forwarded untranslated

## Non-functional
- `NF01` Router state such as cooldowns, spend counters and dynamic queues is shared across proxy workers through Redis when configured, falling back to in-process state otherwise.
- `NF02` Budget checks read Redis spend counters first and fall back to persisted spend totals, so enforcement survives worker restarts.
- `NF03` Every inference request writes a spend log entry with model, tokens, cost and the key/user/team/tag dimensions used for later aggregation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream BerriAI/litellm at commit 8054a3cd277ab6e1ae2a9ffa8fe4071a19a8ff65 on branch main.
- `A02` Coverage targets the OSS proxy/router/key/budget/caching/guardrail behavior; enterprise modules and the Rust router internals are treated as implementation detail.
- `A03` Authentication of management calls uses the master key or admin virtual keys; SSO and custom auth plugins are out of scope.
- `A04` Provider credential handling (env vars, secret managers) is a deployment concern and only its effect on routing is specified.

## Constraints
- **infra_allowed**: ['self-hosted proxy process serving OpenAI-compatible HTTP endpoints', 'relational database for keys, teams, budgets and spend logs', 'Redis or compatible store for shared router and spend counters', 'object storage or vector DB for semantic cache backends']
- **infra_forbidden**: ['mandatory dependency on a hosted control plane for routing, keys or budgets', 'per-worker budget counters that diverge across replicas']

## Technical plan
- **proxy**: Python FastAPI proxy exposing OpenAI-compatible HTTP endpoints
- **router**: LiteLLM router over ModelDeployment entries with strategies, fallbacks and cooldowns
- **state**: Redis for shared router/spend counters with relational DB persistence for keys, teams and budgets
- **providers**: adapters for OpenAI, Anthropic, Bedrock, Azure OpenAI and Vertex AI
- **cache**: semantic and exact-response cache backends (Redis, in-memory, vector stores)
- **guardrails**: pluggable pre/post call guardrail callbacks with allow/deny/mask verdicts
- `D01` OpenAI-compatible HTTP facade over pluggable provider adapters
  - because: constraints infra_allowed centers on a self-hosted OpenAI-compatible proxy; one contract covers many providers
  - rejected: per-provider native APIs exposed to clients
  - accepted_loss: lowest-common-denominator feature set per provider
  - revisit_when: provider-specific features become a hard requirement
- `D02` Redis shared state for cooldowns and spend counters with DB fallback
  - because: NF01/NF02 share router state across workers and constraints.infra_forbidden bans per-worker counters that diverge
  - rejected: in-process-only counters
  - accepted_loss: Redis becomes a soft dependency for correct multi-worker behavior
  - revisit_when: deployments are provably single-worker
- `D03` Virtual keys with team/user budget hierarchy enforced per request
  - because: NF03 writes a spend log per request feeding later aggregation and budget checks
  - rejected: organization-level quotas only
  - accepted_loss: key and team management overhead
  - revisit_when: usage-based billing changes the hierarchy
- `D04` Fallback chains plus deployment cooldowns on provider errors
  - because: router state tracks cooldowns so failed deployments rotate out automatically
  - rejected: fail-fast to a single provider
  - accepted_loss: fallbacks can mask provider outages and change cost profiles
  - revisit_when: cost guarantees require strict single-provider routing

## Data model
- **Budget**: max_budget, budget_duration, tpm_limit, rpm_limit, model_max_budget, soft_budget, budget_id
  - scope -> SpendCounter (one-to-many)
- **SpendCounter**: scope, window, spent
- **SpendLog**: request_id, model, spend, key_alias, team_id, user_id, end_user, tags, timestamp, api_base, prompt_tokens, completion_tokens
  - key_alias -> VirtualKey (many-to-one)
  - team_id -> Team (many-to-one)
  - user_id -> User (many-to-one)
- **CacheEntry**: cache_key, response, ttl, similarity_score
  - backend_type -> CacheBackend (many-to-one)
- **CacheBackend**: backend_type, connection, embedding_model
- **ProxyEndpoint**: path, call_type, required_scope
- **PassthroughRoute**: path, provider, credential_source
- **Guardrail**: name, mode, callbacks, scan_raw_request, run_in_parallel
- **GuardrailResult**: verdict, violations, masked_content
  - name -> Guardrail (many-to-one)
- **ModelDeployment**: model_name, litellm_params_model, api_base, timeout, rpm_limit, tpm_limit
- **ModelGroup**: model_name, deployments, routing_strategy
  - deployments -> ModelDeployment (one-to-many)
- **FallbackChain**: source_model, fallback_models
  - source_model -> ModelGroup (many-to-one)
- **CooldownEntry**: deployment_id, expires_at
  - deployment_id -> ModelDeployment (many-to-one)
- **VirtualKey**: token, key_alias, models, team_id, user_id, organization_id, metadata, rpm_limit, tpm_limit, max_parallel_requests, max_budget, budget_duration, duration, blocked
  - team_id -> Team (many-to-one)
  - user_id -> User (many-to-one)
- **Team**: team_id, models, max_budget
- **User**: user_id, max_budget, spend

## Contracts
- Contract `proxy-inference` [http] client-applications -> gateway (GWY-R01, GWY-R02, GWY-R03, GWY-R04, GWY-R05, GWY-R06, GWY-R07, GWY-R08, GWY-R09, GWY-R10)
  - idempotency: request id tracked in spend log; retries billed per attempt
  - on_failure: provider failover via fallback chain; cooldown marks failing deployment
- Contract `authorize-key` [http] virtual-keys -> gateway (KEY-R01, KEY-R02, KEY-R03, KEY-R04, KEY-R05, KEY-R06, KEY-R07, KEY-R08, KEY-R09, KEY-R10)
  - idempotency: key validation and model scope check per request
  - on_failure: invalid, expired or blocked keys rejected before routing
- Contract `enforce-budget` [http] budgets -> gateway (BUD-R01, BUD-R02, BUD-R03, BUD-R04, BUD-R05, BUD-R06, BUD-R07, BUD-R08, BUD-R09, BUD-R10, BUD-R11, BUD-R12)
  - idempotency: spend counters read Redis first then persisted totals (NF02)
  - on_failure: budget exceeded returns 429 before provider call
- Contract `route-deployment` [http] routing -> gateway (RTE-R01, RTE-R02, RTE-R03, RTE-R04, RTE-R05, RTE-R06, RTE-R07, RTE-R08, RTE-R09, RTE-R10, RTE-R11, RTE-R12)
  - idempotency: cooldown and rpm/tpm limits evaluated per request
  - on_failure: all deployments cooling down returns provider error to client
- Contract `check-cache` [http] caching -> gateway (CCH-R01, CCH-R02, CCH-R03, CCH-R04, CCH-R05, CCH-R06, CCH-R07, CCH-R08)
  - idempotency: cache key derived from request hash; similarity search optional
  - on_failure: cache miss or backend error falls through to provider call
- Contract `run-guardrails` [http] guardrails -> gateway (GRD-R01, GRD-R02, GRD-R03, GRD-R04, GRD-R05, GRD-R06, GRD-R07, GRD-R08)
  - idempotency: verdict cached per rule configuration where supported
  - on_failure: guardrail error fails closed or open per mode configuration
- Contract `call-provider` [http] gateway -> openai-api -> anthropic-api -> aws-bedrock -> azure-openai -> vertex-ai (GWY-R01, GWY-R05, GWY-R06, RTE-R05, RTE-R06, RTE-R07, RTE-R08, RTE-R09, RTE-R10)
  - idempotency: provider request ids recorded in spend log for reconciliation
  - on_failure: retry/fallback per deployment config; spend logged for every attempt

---
Gate status: OK
