# Spec (generated; do not edit)

**High-throughput LLM inference engine with continuous batching, paged KV cache with prefix reuse, sampling constraints and OpenAI-compatible serving APIs.**  (size L)

**Users:** api_client: Application or SDK calling the OpenAI-compatible HTTP/gRPC endpoints or the Python LLM engine API for generation, pooling and embedding tasks; operator: Engineer who launches the engine with model, parallelism, KV-cache and scheduling configuration and monitors throughput and memory; model_provider: Hugging Face or local model repository supplying weights, tokenizer and generation config consumed at startup

**Scope:** engine request lifecycle from submission through scheduling, execution, sampling and streamed output; continuous batching scheduler with token budgets, running/waiting queues, chunked prefill and preemption; paged KV-cache block management, prefix caching, allocation and eviction under memory pressure; sampling parameters, penalties, stop conditions, logprobs, structured outputs and repetition detection; OpenAI-compatible serving endpoints (chat completions, completions, responses, models, embeddings, pooling) and error/stream mapping

**Out of scope:** model architecture implementations and weight loading internals per architecture; CUDA/kernel-level attention and sampling implementations; distributed deployment topologies beyond the request-flow contract (pipeline, tensor, data parallel roles); speculative decoding draft-model internals beyond scheduler interaction; RL training environments, weight-sync and rollout orchestration; Anthropic and other provider protocol details beyond the OpenAI-compatible surface

## engine (ENG) - Engine core that accepts requests, tokenizes and validates inputs, drives the scheduler step loop, executes on workers and returns streamed outputs with finish reasons.
- **EngineCore**: scheduler, input_processor, output_processor, executor
- **Request**: request_id, prompt_token_ids, sampling_params, status, num_computed_tokens, num_output_tokens
- **EngineOutput**: request_id, new_token_ids, finish_reason, detokenized
- States Request: waiting -> running -> preempted -> finished
- `ENG-R01` A submitted request is tokenized (or accepts pre-tokenized ids/embeds), validated against model limits, wrapped with its sampling params and handed to the scheduler.
- `ENG-R02` Each engine step calls the scheduler, executes the scheduled batch on workers, samples tokens, updates request state and emits outputs to waiting clients.
- `ENG-R03` Request status progresses from waiting through running to a finished status; statuses after preempted are terminal.
- `ENG-R04` A prompt longer than max_model_len is rejected at input validation, or ignored with a length finish reason when the engine is configured to skip the check.
- `ENG-R05` An empty decoder prompt is rejected; encoder prompts are exempt when the skip flag applies to them.
- `ENG-R06` When max_tokens is unset, it defaults to max_model_len minus prompt length so generation can fill remaining context.
- `ENG-R07` abort_request marks running and waiting requests finished-aborted and their queued outputs are drained to clients.
- `ENG-R08` Every finished request produces a finish reason mapped from its terminal status (stop, length, abort, error, repetition).
- `ENG-R09` Outputs are detokenized incrementally by the output processor so streaming clients receive text deltas without re-detokenizing the full sequence.
- `ENG-R10` A request whose prompt exceeds the model length cap is finished-ignored and reported with finish reason length.
- `ENG-R11` The engine emits per-request metrics including token counts, timings and preemption counts for observability.
- `ENG-R12` Engine pause state stops scheduling entirely; new requests are rejected while paused.
- `ENG-R13` Requests carry priority and arrival time so the scheduler can order admission and account for queueing delay.
- `ENG-R14` Generation config fields from the model (eos token ids, bos handling) are merged into sampling params unless the request overrides them.
- `ENG-R15` Multi-modal inputs are expanded into prompt token ids plus media features before scheduling; encoder inputs get their own budget.

**Stories:**
- `ENG-UC01` [P1] Client submits a generation request and streams tokens (ENG-R01, ENG-R02, ENG-R08, ENG-R09)
  - Given a valid prompt, when submitted, then the request is tokenized, scheduled and streamed token deltas until a finish reason arrives
  - Given an aborted request, when abort is called, then the request finishes with reason abort and pending outputs are drained
- `ENG-UC02` [P1] Oversized prompt handling (ENG-R04, ENG-R05, ENG-R06, ENG-R10)
  - Given a prompt longer than max_model_len, when submitted, then it is rejected or finished-ignored with length reason
  - Given max_tokens unset, when the request runs, then generation continues up to the remaining context length
  - Given an empty decoder prompt, when submitted, then validation fails
- `ENG-UC03` [P2] Operator pauses and resumes the engine (ENG-R12)
  - Given a paused engine, when a request arrives, then it is rejected and nothing is scheduled
- `ENG-UC04` [P2] Client observes request metrics (ENG-R11, ENG-R13)
  - Given completed requests, when metrics are collected, then token counts, latencies and preemption counts per request are available

## scheduler (SCH) - V1 continuous-batching scheduler that assigns each step's token budget across running and waiting requests, handles chunked prefill, decode cadence and KV-cache-driven preemption.
- **Scheduler**: running_queue, waiting_queue, token_budget, input_budget, preemption_mode
- **SchedulerConfig**: max_num_batched_tokens, max_num_seqs, enable_chunked_prefill, long_prefill_token_threshold
- **ScheduledRequest**: request, num_new_tokens, num_computed_tokens, blocks
- States ScheduledRequest: waiting -> running -> preempted -> waiting
- `SCH-R01` Each scheduling step has no separate prefill or decode phase; every request simply advances num_computed_tokens toward num_tokens_with_spec within the step's token budget.
- `SCH-R02` The per-step token budget is max_num_batched_tokens (default 2048, or 256 per rank for batched data parallel) and additionally caps running requests at max_num_seqs (default 128).
- `SCH-R03` Running requests are scheduled first each step, then waiting requests are admitted while budget and free KV blocks remain.
- `SCH-R04` With chunked prefill enabled (default), a long prompt is split across steps so it cannot consume the whole batch budget in one step.
- `SCH-R05` long_prefill_token_threshold caps how many tokens one prefill chunk may take per step to protect decode latency, unless it is the only request.
- `SCH-R06` When KV blocks cannot be allocated for a running request, the request is preempted: its blocks are freed, num_computed_tokens resets to zero and it returns to the waiting queue with num_preemptions incremented.
- `SCH-R07` Preempted requests recompute their KV from scratch; in-flight outputs are marked stale but still delivered so speculative-decode acceptance is not perturbed.
- `SCH-R08` Waiting requests are re-ordered to prefer those whose prompt prefix already has cached KV blocks, improving prefix-cache hit rate.
- `SCH-R09` A request whose prompt alone exceeds max_model_len is finished-ignored rather than scheduled.
- `SCH-R10` Waiting requests are ordered by (priority, arrival time) with smaller priority values served first; ties break by earlier arrival.
- `SCH-R11` Decode steps may be throttled or deferred on non-cadence-aligned steps for data-parallel prefill balancing while decodes still fill the step.
- `SCH-R12` Encoder/multimodal inputs consume a separate encoder token budget and are scheduled independently of decoder tokens.
- `SCH-R13` Speculative-decoding draft slots are reserved inside the input budget so drafts do not starve real token computation.
- `SCH-R14` When paused, the scheduler assigns zero token budget and schedules nothing until resumed.

**Stories:**
- `SCH-UC01` [P1] Continuous batching mixes prefill and decode in one step (SCH-R01, SCH-R02, SCH-R03)
  - Given running decodes and a waiting prefill, when a step runs, then both advance within the same token budget
  - Given the token budget exhausted mid-queue, when the step ends, then remaining requests wait for the next step
- `SCH-UC02` [P1] Long prompt is chunked instead of starving the batch (SCH-R04, SCH-R05)
  - Given a 100k-token prompt and a 2048-token budget, when scheduled, then the prompt is computed over many steps while decodes continue
  - Given long_prefill_token_threshold set and other requests present, when a prefill chunk is scheduled, then it is capped at the threshold
- `SCH-UC03` [P1] KV pressure preempts a running request (SCH-R06, SCH-R07, SCH-R08)
  - Given free blocks insufficient for a decode step, when allocation fails, then a running request is preempted to waiting with computed tokens reset
  - Given several waiting requests, when re-ordered, then the one with the largest cached prefix is admitted first
- `SCH-UC04` [P2] Priority requests jump the queue (SCH-R10)
  - Given a waiting request with priority 0 and one with priority 5, when budget allows one, then the priority 0 request is admitted
- `SCH-UC05` [P3] Speculative decoding reserves draft budget (SCH-R13)
  - Given speculative decoding enabled, when a step schedules, then draft slots are accounted inside the input budget

## kvcache (KVC) - Paged KV-cache manager that allocates fixed-size blocks per request, reuses cached prefix blocks across requests and frees blocks on finish or preemption.
- **KVCacheBlock**: block_id, hash, ref_count, group
- **KVCacheBlocks**: block_ids, computed_tokens
- **KVCacheManager**: block_pool, prefix_cache, usage
- **PrefixCacheStats**: hits, misses, computed_tokens
- States KVCacheBlock: free -> allocated -> cached -> free
- `KVC-R01` KV cache is stored in fixed-size blocks; block_size is configurable and must divide any alignment granularity the model requires.
- `KVC-R02` Each request's KV state is a list of block ids grouped per KV-cache group (attention, sliding window, Mamba, etc.).
- `KVC-R03` Block allocation happens per scheduling step for exactly the tokens about to be computed, including lookahead slots for speculative decoding.
- `KVC-R04` Prefix caching hashes block contents so a new request can reuse blocks whose token prefix matches a previously computed sequence.
- `KVC-R05` Prefix-cache hits are only recognized at hash-block boundaries, so reuse granularity equals the configured hash block size.
- `KVC-R06` Cached blocks are reference counted; a block shared by a cached prefix and an in-flight request is freed only when all references are gone.
- `KVC-R07` When free blocks run out during allocation, the manager evicts cached prefix blocks before forcing request preemption.
- `KVC-R08` Freeing a request releases its blocks in reverse order so tail blocks are evicted first.
- `KVC-R09` gpu_memory_utilization caps the fraction of device memory the engine may use for weights, activations and KV cache; unset defaults to a device-dependent value.
- `KVC-R10` kv_cache_memory_bytes, when set, overrides the gpu_memory_utilization-based sizing for the KV cache pool.
- `KVC-R11` Preempted requests free all their KV blocks and lose computed-token progress; cached prefix blocks survive for reuse.
- `KVC-R12` Sliding-window and Mamba-state caches have their own block accounting and cannot share the full-attention prefix hash.
- `KVC-R13` The manager exposes cache usage as a fraction of allocated blocks and prefix hit/miss statistics for metrics.
- `KVC-R14` Encoder (multimodal cross-attention) inputs get separately managed cache entries with encoder-specific eviction.

**Stories:**
- `KVC-UC01` [P1] Shared prompt prefix is computed once (KVC-R04, KVC-R05, KVC-R06, KVC-R13)
  - Given two requests sharing a long prefix, when the second is scheduled, then its prefix blocks are hits and only the suffix is computed
  - Given a prefix ending mid-block, when the second request arrives, then reuse starts at the last full hash-block boundary
- `KVC-UC02` [P1] Allocation under memory pressure evicts cache before preempting (KVC-R03, KVC-R07, KVC-R08)
  - Given all blocks allocated and cached prefixes present, when a new allocation arrives, then cached blocks are evicted to satisfy it
  - Given a finished request, when its blocks are freed, then tail blocks are released first
- `KVC-UC03` [P1] Preemption releases KV progress (KVC-R11)
  - Given a preempted request, when it re-enters the queue, then its KV blocks were freed and prefix hits may still apply
- `KVC-UC04` [P2] Operator sizes the KV pool (KVC-R01, KVC-R09, KVC-R10)
  - Given gpu_memory_utilization 0.9, when the engine starts, then weights plus KV pool stay within 90 percent of device memory
  - Given kv_cache_memory_bytes set, when sizing runs, then the explicit byte budget wins over the utilization fraction
- `KVC-UC05` [P3] Mixed attention architectures keep separate accounting (KVC-R02, KVC-R12, KVC-R14)
  - Given a hybrid model with sliding-window layers, when blocks are allocated, then each cache group is accounted separately

## sampling (SMP) - Sampling parameter model and validation that governs token selection, penalties, stop conditions, logprobs, structured outputs and repetition detection.
- **SamplingParams**: temperature, top_p, top_k, min_p, seed, max_tokens, min_tokens, stop, stop_token_ids, presence_penalty, frequency_penalty, repetition_penalty, logit_bias, structured_outputs, repetition_detection
- **LogprobResult**: token_ids, logprobs, sampled_logprob
- States SamplingParams: created -> validated -> applied
- `SMP-R01` Defaults are temperature 1.0, top_p 1.0, top_k 0 (disabled), min_p 0.0, seed None, max_tokens 16 and all penalties at neutral values.
- `SMP-R02` seed -1 is normalized to None meaning a random seed per request; any other integer fixes the RNG for reproducibility.
- `SMP-R03` temperature below a small epsilon is clamped upward with a warning because near-zero temperatures cause NaN/Inf in sampling math.
- `SMP-R04` stop accepts a string or list of strings, deduplicated, and requires a tokenizer; stop_token_ids accepts token ids and requires neither.
- `SMP-R05` The number of stop strings and stop token ids each have configurable maximums; exceeding them fails validation.
- `SMP-R06` logit_bias values are clamped to [-100, 100] and keys must convert to integer token ids or validation fails naming the offending keys.
- `SMP-R07` min_tokens forces generation to continue past eos/stop conditions until the minimum is reached.
- `SMP-R08` ignore_eos disables end-of-sequence stopping entirely for the request.
- `SMP-R09` Structured outputs (guided decoding via xgrammar/outlines or JSON schema) constrain the sampler to a grammar; the scheduler obtains a grammar bitmask per step.
- `SMP-R10` Repetition detection parameters define an N-gram size range; detected repetition ends generation early with a repetition finish reason.
- `SMP-R11` thinking_token_budget caps reasoning-token generation for models that separate thinking from answer tokens.
- `SMP-R12` logprobs requests return per-token log probabilities and optionally top-k alternatives; prompt_logprobs scores prompt tokens too.
- `SMP-R13` allowed_token_ids restricts sampling to a whitelist; bad_words suppress listed token sequences.
- `SMP-R14` Sampling params are merged with the model's generation config defaults; explicit request values win.
- `SMP-R15` n > 1 produces n independent sampled sequences per request sharing the same prompt.

**Stories:**
- `SMP-UC01` [P1] Client tunes decoding for quality vs diversity (SMP-R01, SMP-R02, SMP-R03)
  - Given no sampling params, when generating, then defaults temperature 1.0 top_p 1.0 top_k 0 apply
  - Given seed 42, when the same request repeats, then identical tokens are produced
  - Given temperature 0.0001, when params are built, then it is clamped to the minimum safe value
- `SMP-UC02` [P1] Client constrains output with stop conditions and structured output (SMP-R04, SMP-R05, SMP-R09)
  - Given stop 'END' and stop_token_ids [99], when either is generated, then output stops and stop strings are excluded unless include_stop_str_in_output
  - Given a JSON schema in structured_outputs, when generating, then only grammar-valid token sequences are emitted
  - Given more stop strings than the configured maximum, when params are validated, then an error names the limit
- `SMP-UC03` [P2] Client detects repetitive degeneration (SMP-R10)
  - Given repetition detection enabled, when an N-gram pattern repeats within the configured size range, then generation ends with finish reason repetition
- `SMP-UC04` [P2] Client requests token-level probabilities (SMP-R12, SMP-R13)
  - Given logprobs 5, when tokens are generated, then each carries its logprob plus up to 5 alternatives
  - Given allowed_token_ids, when sampling runs, then tokens outside the whitelist are never emitted
- `SMP-UC05` [P3] Client forces minimum output length (SMP-R07, SMP-R08, SMP-R11)
  - Given min_tokens 100 and an early eos, when generation reaches eos, then it continues until 100 tokens
  - Given thinking_token_budget set, when a thinking model generates, then reasoning tokens are capped at the budget

## serving (SRV) - OpenAI-compatible HTTP serving layer that validates requests, maps them to engine calls and formats streaming or final responses including usage stats and errors.
- **ApiRequest**: endpoint, payload, stream, model
- **ApiResponse**: id, object, choices, usage, model
- States ApiRequest: received -> validated -> executed -> responded
- `SRV-R01` POST /v1/chat/completions accepts OpenAI chat payloads with messages, tools, temperature and stream, returning chat.completion or chat.completion.chunk objects.
- `SRV-R02` POST /v1/completions accepts legacy prompt-based payloads returning text_completion objects.
- `SRV-R03` POST /v1/responses implements the OpenAI Responses API including GET /v1/responses/{id} retrieval and POST cancel.
- `SRV-R04` GET /v1/models lists served models and GET /v1/models/{id} returns one model's metadata.
- `SRV-R05` Embeddings and pooling endpoints serve /v1/embeddings and task-specific pooling (classify, score, tokenize, embed) routes.
- `SRV-R06` Streaming responses emit server-sent events: role delta first, content deltas, then a finish chunk carrying finish_reason and optional usage.
- `SRV-R07` Non-streaming responses return one JSON object with id, object, created, model, choices and usage populated from engine stats.
- `SRV-R08` Validation failures return HTTP 400 with an OpenAI-style error object containing message, type, param and code fields.
- `SRV-R09` Engine-side request failures surface as error finish reasons or error responses rather than hanging the HTTP request.
- `SRV-R10` Usage stats report prompt_tokens, completion_tokens and total_tokens derived from token counts, plus optional timings.
- `SRV-R11` An optional API key configured on the server is required as a bearer credential on protected routes when set.
- `SRV-R12` Request ids are generated per call and echoed in responses for client-side correlation.
- `SRV-R13` Chat tool calls are parsed from model output into structured tool_calls fields, with parser selection driven by the model's tool parser config.
- `SRV-R14` Reasoning/thinking content is separated into a reasoning field or reasoning_content delta when the model emits it.

**Stories:**
- `SRV-UC01` [P1] OpenAI client streams a chat completion (SRV-R01, SRV-R06, SRV-R10)
  - Given stream true, when POST /v1/chat/completions runs, then SSE chunks arrive ending with finish_reason 'stop' and usage
  - Given stream false, when the request completes, then one chat.completion JSON object is returned
- `SRV-UC02` [P1] Client lists and inspects served models (SRV-R04)
  - Given the engine serving 'meta-llama/Llama-3-8B', when GET /v1/models runs, then the model appears with its id and metadata
  - Given an unknown model id, when GET /v1/models/{id} runs, then a 404 error object is returned
- `SRV-UC03` [P2] Client uses Responses API lifecycle (SRV-R03)
  - Given a created response id, when GET /v1/responses/{id} runs, then the stored response is returned
  - Given an in-flight response, when POST cancel runs, then generation aborts and the response reflects cancellation
- `SRV-UC04` [P2] Client receives embeddings and pooling outputs (SRV-R05)
  - Given an embedding request, when POST /v1/embeddings runs, then embedding vectors are returned per input in OpenAI shape
  - Given a classification request, when the pooling route runs, then class scores are returned in the provider schema
- `SRV-UC05` [P3] Operator protects the server with an API key (SRV-R11)
  - Given an API key configured, when a request lacks the bearer token, then it is rejected before reaching the engine

## Non-functional
- `NF01` Requests are processed asynchronously through a step loop where each step schedules, executes and samples a batch, enabling continuous batching across prefill and decode.
- `NF02` Prompt length is validated against max_model_len and requests exceeding it are rejected or ignored with a length finish reason.
- `NF03` KV cache memory is allocated in fixed-size blocks and prefix-cache hits are computed at block boundaries.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream vllm-project/vllm at commit d8f358c6bec9a9f03333c81d2696b3b10faf8f96 on the default branch.
- `A02` Coverage is partial; the v1 engine, scheduler, KV cache, sampling and OpenAI serving surface are covered while model architectures, kernels and distributed internals are summarized.
- `A03` Structured outputs, logprobs and tool-call parsing are described at the request contract level, not per-parser implementation.

## Constraints
- **team**: Open-source maintainer team; no fixed delivery cadence
- **infra_allowed**: ['GPU/CPU accelerator hardware', 'local or remote model weights storage', 'outbound HTTPS to model hubs']
- **infra_forbidden**: ['mandatory hosted inference dependencies', 'proprietary runtime licenses']

## Technical plan
- **language**: Python + CUDA kernels
- **api**: FastAPI OpenAI-compatible server (chat/completions, responses, embeddings)
- **engine**: PagedAttention KV cache + continuous batching scheduler (V1)
- **scheduler**: per-step token budget across running/waiting queues
- **sampling**: temperature/top-p/top-k/min-p, penalties, structured outputs
- **model loading**: HF safetensors + optional GPU/CPU offload
- `D01` Paged KV cache with prefix-cache reuse
  - because: KVC rules require block-level allocation and prefix sharing to beat contiguous allocation
  - rejected: Contiguous KV allocation — internal fragmentation wastes GPU memory
  - accepted_loss: Block-table indirection overhead
  - revisit_when: Attention architectures change (e.g. MLA variants)
- `D02` Continuous batching with chunked prefill and preemption
  - because: SCH rules mix prefill/decode per step and preempt under KV pressure
  - rejected: Static batching — decode steps idle GPUs
  - accepted_loss: Scheduler complexity and preemption recompute cost
  - revisit_when: Hardware schedulers (e.g. NVIDIA) absorb this
- `D03` OpenAI-compatible API as the serving contract
  - because: SRV rules expose /v1/chat/completions etc.; ecosystem compatibility is the adoption driver
  - rejected: Custom API only — forces client rewrites
  - accepted_loss: API constrained to OpenAI semantics
  - revisit_when: Spec extensions needed beyond OpenAI surface

## Data model
- **EngineCore**: scheduler: string, input_processor: string, output_processor: string, executor: string
- **Request**: request_id: uuid, prompt_token_ids: uuid[], sampling_params: number, status: string, num_computed_tokens: number, num_output_tokens: number
  - request_id -> EngineOutput (one-to-many)
- **EngineOutput**: request_id: uuid, new_token_ids: uuid[], finish_reason: string, detokenized: number
  - request_id -> Request (many-to-one)
- **KVCacheBlock**: block_id: uuid, hash: string, ref_count: number, group: string
- **KVCacheBlocks**: block_ids: uuid[], computed_tokens: number
- **KVCacheManager**: block_pool: string, prefix_cache: string, usage: number
- **PrefixCacheStats**: hits: string, misses: number, computed_tokens: number
- **SamplingParams**: temperature: number, top_p: number, top_k: number, min_p: number, seed: number, max_tokens: number, min_tokens: number, stop: string, stop_token_ids: uuid[], presence_penalty: number, frequency_penalty: number, repetition_penalty: number, logit_bias: string, structured_outputs: string, repetition_detection: string
- **LogprobResult**: token_ids: uuid[], logprobs: string, sampled_logprob: number
- **Scheduler**: running_queue: string, waiting_queue: string, token_budget: number, input_budget: number, preemption_mode: number
- **SchedulerConfig**: max_num_batched_tokens: number, max_num_seqs: number, enable_chunked_prefill: bool, long_prefill_token_threshold: number
- **ScheduledRequest**: request: string, num_new_tokens: number, num_computed_tokens: number, blocks: string
- **ApiRequest**: endpoint: string, payload: json, stream: bool, model: number
- **ApiResponse**: id: uuid, object: string, choices: string, usage: number, model: number

## Contracts
- Contract `openai_api` [http] ['serving'] -> api-clients -> openai-sdk-users (SRV-R01, SRV-R03, SRV-R05, SRV-R08, SRV-R11)
  - idempotency: request ids; streaming SSE per SRV rules
- Contract `generation_requests` [event] ['serving'] -> engine -> scheduler (ENG-R01, ENG-R04, ENG-R07, SCH-R01, SCH-R04)
  - idempotency: request_id dedup in engine
  - on_failure: request failed/aborted; partial output returned per ENG rules
- Contract `kvcache_allocation` [event] ['scheduler'] -> kvcache -> engine (KVC-R01, KVC-R05, KVC-R09, SCH-R06, SCH-R09)
  - idempotency: block hashes dedup prefix blocks
  - on_failure: preemption releases blocks; allocation retried per KVC/SCH rules
- Contract `model_loading` [job] ['model-hubs', 'model-storage'] -> engine (ENG-R02, ENG-R10, ENG-R12)
  - idempotency: weight manifest checksum
  - on_failure: load aborts engine start; falls back per ENG rules
- Contract `sampling_validation` [http] ['serving'] -> sampling -> engine (SMP-R01, SMP-R04, SMP-R07, SMP-R10, SMP-R13)
  - idempotency: params validated per request

---
Gate status: OK
