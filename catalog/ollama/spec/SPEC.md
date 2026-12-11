# Spec (generated; do not edit)

**Local LLM runtime storing models as content-addressed blobs, building custom models from Modelfiles, scheduling GPU runners and serving generate, chat and OpenAI-compatible APIs.**  (size L)

**Users:** api_client: CLI, desktop app, SDK or third-party tool sending inference, model-management and embedding requests over HTTP; operator: Person running 'ollama serve' who sets environment configuration (models dir, VRAM budgets, parallelism, keep-alive) and inspects loaded models; registry: Remote OCI-style model registry (default registry.ollama.ai or self-hosted) that serves manifests and blobs for pull and push

**Scope:** model names with default namespace and tag resolution, and manifest/blob content-addressed storage layout; pull, push, copy, delete, show and tags operations against the local model store and remote registries; Modelfile parsing and model creation from GGUF/safetensors files or registry models; generate, chat and embed inference with streaming NDJSON, sampling options, context handling and keep_alive unload semantics; scheduler that spawns runner subprocesses, predicts memory, places models on GPUs, enforces parallel slots and expires idle models; OpenAI-compatible (/v1/*) and Anthropic-compatible (/v1/messages) request mapping, including streaming

**Out of scope:** desktop app UI, tray, updater and installer behavior; cloud model execution internals; only the routing decision that cloud-sourced models bypass local runners is described; GGUF/safetensors tensor-level format parsing internals; model-specific template and renderer implementations beyond the dispatch contract; authentication and multi-user access control of the local HTTP API; CLI command UX beyond the HTTP contract it calls

## store (MOD) - Local model store of content-addressed blobs and per-name manifests, plus pull/push/copy/delete/show/tags operations against remote OCI-style registries.
- **Model**: name, namespace, tag, digest, size, modified_at
- **Manifest**: host, config_digest, layers, media_types
- **Blob**: digest, size, path
- States Model: absent -> pulled -> stored -> deleted
- States Blob: downloading -> verified -> stored
- `MOD-R01` A bare model name resolves to namespace 'library' and tag 'latest'; 'name:tag' and 'host/namespace/name:tag' forms select other namespaces, tags and registries.
- `MOD-R02` Manifests are stored per host, namespace, model and tag under the models directory; blobs are stored once as content-addressed files named by their sha256 digest.
- `MOD-R03` Pull downloads the manifest, then the config and each layer blob, verifying every blob against its declared sha256 digest before writing the manifest.
- `MOD-R04` Pull streams progress events (manifest, each blob, verifying, writing manifest) and skips or resumes blobs already present and verified.
- `MOD-R05` Pull of a name suffixed ':cloud' or resolved to the cloud source is proxied to Ollama cloud instead of writing local manifests and blobs.
- `MOD-R06` Push uploads each missing layer blob to the remote registry (cross-repository mount attempt, then chunked upload completed by digest) before PUTting the manifest.
- `MOD-R07` Delete removes the manifest for the named model and returns not-found when no manifest exists; shared blobs are retained for other manifests.
- `MOD-R08` Copy creates a new manifest entry pointing at the same config and layers without duplicating blob data, and rejects cloud-sourced models as source.
- `MOD-R09` The tags listing returns local models with name, digest, size and modified_at, sorted by most recently modified first.
- `MOD-R10` A blob digest must match the 'sha256:' prefix followed by 64 hex characters; malformed digests are rejected before any filesystem access.
- `MOD-R11` Show returns the model's Modelfile, parameters, template, system prompt, model info, capabilities and projector details reconstructed from the stored manifest.
- `MOD-R12` Pull and push accept an insecure flag that permits plain-HTTP registries; without it only HTTPS endpoints are used.

**Stories:**
- `MOD-UC01` [P1] Client pulls a model from the registry into the local store (MOD-R01, MOD-R03, MOD-R04, MOD-R09)
  - Given an empty store, when the client pulls 'llama3.2', then the manifest, config and layer blobs are stored and 'llama3.2:latest' appears in tags
  - Given a blob already verified locally, when the same model is pulled again, then that blob is not downloaded again
  - Given a corrupt blob download, when digest verification fails, then the manifest is not written and an error is reported
- `MOD-UC02` [P1] Client copies a local model to a new name (MOD-R08)
  - Given model 'a:latest' exists, when the client copies it to 'b:latest', then 'b:latest' resolves to the same manifest without new blob downloads
  - Given a cloud-sourced model, when copy is requested, then the request is rejected as invalid
- `MOD-UC03` [P2] Client deletes a model and inspects remaining state (MOD-R07, MOD-R09)
  - Given 'a:latest' exists, when delete is called, then its manifest is removed and tags no longer lists it
  - Given a model that does not exist, when delete is called, then a not-found error is returned
- `MOD-UC04` [P2] Client pushes a locally built model to a registry (MOD-R06, MOD-R12)
  - Given a local model with layers, when push targets a registry, then blobs are uploaded first and the manifest is written last
  - Given a self-hosted HTTP registry, when insecure is set, then the push proceeds over plain HTTP
- `MOD-UC05` [P3] Client inspects a stored model's configuration (MOD-R11)
  - Given a pulled model, when show is called, then the response includes the Modelfile, parameters, template and capability details

## createfile (CRT) - Modelfile parsing and model creation that turns FROM references plus instruction layers into a stored manifest usable by inference.
- **Modelfile**: commands, parameters, messages, template, system
- **Command**: name, args, line_number
- **ModelLayer**: media_type, digest, source
- States Modelfile: parsed -> validated -> built -> stored
- States ModelLayer: source -> hashed -> stored
- `CRT-R01` A Modelfile must contain a FROM command naming a base model or local file; parsing fails with 'no FROM line' otherwise.
- `CRT-R02` Valid Modelfile commands are from, license, template, system, adapter, draft, renderer, parser, parameter, message, requires and capability.
- `CRT-R03` An unrecognized command or a non-alpha command name produces a parse error that reports the line number.
- `CRT-R04` MESSAGE commands accept only the roles system, user and assistant; any other role fails parsing.
- `CRT-R05` FROM accepts a registry model name (pulled automatically when missing) or a local GGUF/safetensors path; a local path equal to another FROM argument is rejected.
- `CRT-R06` PARAMETER commands set named generation defaults stored in the model config and applied when the request does not override them.
- `CRT-R07` TEMPLATE and SYSTEM commands define the chat template and default system prompt that are carried into the created model's manifest layers.
- `CRT-R08` Multiple instruction commands compose in file order, so later PARAMETER, SYSTEM or TEMPLATE entries override or extend earlier ones.
- `CRT-R09` ADAPTER layers are deprecated: existing adapter layers are carried over into new models but creating new adapters is no longer supported.
- `CRT-R10` Creating from a directory scans it for weight files (*.gguf, *.safetensors) plus tokenizer and config JSON files to assemble the layer set.
- `CRT-R11` LICENSE commands attach the license text as a manifest layer so it is preserved and shown with the model.
- `CRT-R12` requires and capability commands declare hardware or feature requirements that gate whether the model can be scheduled on the current machine.
- `CRT-R13` A successfully created model is written as a manifest with computed config and is immediately listed by the tags endpoint.
- `CRT-R14` Comment lines starting with '#' are ignored by the parser and quoted arguments may span escaped characters.

**Stories:**
- `CRT-UC01` [P1] Client builds a custom model from a Modelfile (CRT-R01, CRT-R05, CRT-R06, CRT-R13)
  - Given a Modelfile 'FROM llama3.2
PARAMETER temperature 0.2', when create runs, then a new named model exists whose default temperature is 0.2
  - Given a Modelfile without FROM, when create runs, then it fails with a missing FROM error
  - Given a FROM pointing at a registry model not yet pulled, when create runs, then the base model is pulled first
- `CRT-UC02` [P1] Client defines chat behavior with template, system and messages (CRT-R04, CRT-R07, CRT-R08)
  - Given a Modelfile with TEMPLATE and SYSTEM lines, when create runs, then the model renders chat prompts with that template and system prompt
  - Given a MESSAGE with role 'tool', when parsed, then creation fails with an invalid role error
- `CRT-UC03` [P2] Client creates a model directly from a weights directory (CRT-R10, CRT-R11)
  - Given a directory with model.safetensors and tokenizer files, when create runs on the directory, then a manifest is assembled from the discovered files
  - Given a LICENSE file or LICENSE command, when create finishes, then the license text is stored as a retrievable layer
- `CRT-UC04` [P2] Client reuses a legacy adapter layer (CRT-R09)
  - Given a base model with an adapter layer, when a derived model is created, then the adapter layer is carried over with a deprecation warning
- `CRT-UC05` [P3] Client declares capability requirements (CRT-R12)
  - Given a model declaring a capability the runner lacks, when scheduling is attempted, then the model is rejected instead of crashing the runner

## inference (INF) - Generate, chat and embed endpoints that render prompts, schedule runners, stream NDJSON responses and report timing metrics and unload semantics.
- **Model**: name, digest
- **InferenceRequest**: endpoint, payload
- **GenerateRequest**: model, prompt, system, template, raw, images, options, stream, keep_alive
- **ChatRequest**: model, messages, tools, options, stream, keep_alive
- **InferenceResponse**: model, response, message, done, done_reason, context, metrics
- **Options**: num_ctx, num_predict, temperature, top_p, top_k, seed, repeat_penalty, stop
- States Model: unloaded -> loading -> loaded -> expired -> unloaded
- States InferenceRequest: received -> scheduled -> generating -> done
- `INF-R01` Generate accepts prompt, system, raw and images; raw bypasses template rendering and system is prepended as a system message.
- `INF-R02` Chat accepts a message list with roles and optional tool definitions; the chat prompt is rendered through the model's template before being sent to the runner.
- `INF-R03` When the rendered chat prompt exceeds num_ctx, oldest non-system messages are dropped first while always keeping system messages and the latest message.
- `INF-R04` Responses stream newline-delimited JSON by default; setting stream to false returns one final JSON document.
- `INF-R05` Each streamed chunk carries incremental response or message content and the final chunk sets done true plus a done_reason.
- `INF-R06` done_reason is 'stop' when generation ends naturally or on a stop sequence, and 'length' when num_predict or the context limit is reached.
- `INF-R07` keep_alive on a request sets how long the model stays loaded after the response; keep_alive of 0 requests unload once the response completes.
- `INF-R08` Default generation options are temperature 0.8, top_p 0.9, top_k 40, repeat_penalty 1.0, seed -1 and num_predict -1 (unbounded until stop or context end).
- `INF-R09` num_ctx defaults to the server context length configuration, which itself defaults to an automatic VRAM-tier value when unset.
- `INF-R10` Every response reports timing metrics: total_duration, load_duration, prompt_eval_count/duration and eval_count/duration.
- `INF-R11` Embeddings endpoints return a normalized vector per input and reject vectors containing NaN or infinite values.
- `INF-R12` A request for a model that is not stored locally fails with a model-not-found error unless the name resolves to a pullable registry reference.
- `INF-R13` Options supplied per request override the model's stored parameters, which in turn override the built-in defaults.
- `INF-R14` Format option (e.g. json) constrains output through the model's grammar/structured-output support when the runner provides it.
- `INF-R15` An empty-prompt request with keep_alive acts purely as a load or unload command and returns no generated content.

**Stories:**
- `INF-UC01` [P1] Client streams a text completion (INF-R01, INF-R04, INF-R05, INF-R06, INF-R08, INF-R10)
  - Given a pulled model, when generate is called with stream default, then NDJSON chunks arrive until a final chunk with done true and done_reason 'stop'
  - Given num_predict 5, when generation exceeds it, then the final chunk reports done_reason 'length'
  - Given stream false, when generate completes, then a single JSON response with full text and metrics is returned
- `INF-UC02` [P1] Client runs a multi-turn chat with context overflow (INF-R02, INF-R03, INF-R13)
  - Given messages whose rendered prompt exceeds num_ctx, when chat runs, then oldest non-system messages are dropped and system plus the last message are kept
  - Given model parameter temperature 0.1 and request temperature 0.9, when chat runs, then 0.9 wins
- `INF-UC03` [P1] Client controls model residency via keep_alive (INF-R07, INF-R15)
  - Given a loaded model, when a request sets keep_alive 0, then the model is unloaded after the response and ps no longer lists it
  - Given keep_alive '10m', when the request finishes, then the model remains listed with an expires_at about 10 minutes out
  - Given an empty prompt and keep_alive 0, when generate is called, then the model is loaded and immediately unloaded
- `INF-UC04` [P2] Client obtains embeddings (INF-R11)
  - Given an embedding-capable model, when embed is called with a prompt, then a unit-normalized vector is returned
  - Given an empty prompt on embed, when called, then only the model load happens and an empty embedding is returned
- `INF-UC05` [P2] Client requests structured JSON output (INF-R14)
  - Given format 'json', when generate runs on a capable model, then output is constrained to valid JSON

## runner (RUN) - Scheduler that maps models to runner subprocesses, predicts memory, places models across GPUs, multiplexes parallel slots and expires idle runners.
- **Model**: name, digest
- **Runner**: model_key, process, num_parallel, gpus, context_length, memory_size, vram_size, ref_count, expires_at, session_duration
- **RunnerRef**: runner, ref_count, expire_timer, session_duration
- States Model: unloaded -> loading -> loaded -> busy -> idle -> expired -> unloaded
- States Runner: spawned -> ready -> serving -> terminating
- `RUN-R01` Each loaded model key maps to at most one runner subprocess that serves all its requests; a different key (model plus incompatible options) spawns a separate runner.
- `RUN-R02` Before launching, the scheduler predicts the runner's memory footprint from the model file, context length and parallelism and selects GPU placement from that estimate.
- `RUN-R03` Unless spread scheduling is enabled, the scheduler prefers a single GPU whose available memory covers at least 80 percent headroom above the prediction; otherwise it spreads layers across GPUs.
- `RUN-R04` Parallel slots per runner come from server configuration (default backend-chosen); non-completion models on non-MLX runners are forced to a single slot.
- `RUN-R05` The effective context budget per request scales with parallelism, so KV memory is reserved as context times slots.
- `RUN-R06` When a model goes idle, its keep_alive session duration starts a timer; when the timer fires and no request holds a reference, the runner subprocess is terminated and the model unloads.
- `RUN-R07` keep_alive of zero or less makes the runner expire as soon as the last in-flight request finishes, instead of waiting for a timer.
- `RUN-R08` A new request bumps the runner's ref count and, when it completes, either starts, resets or clears the expiry timer based on the session duration.
- `RUN-R09` When memory is needed for a new model, the scheduler unloads an existing runner chosen by an eviction policy rather than failing immediately.
- `RUN-R10` If a runner hits an out-of-memory error at runtime, all idle loaded runners are expired so the next request retries on freed memory.
- `RUN-R11` If a load fails with OOM, the scheduler retries with a reduced automatic context length and batch size when the context was auto-selected.
- `RUN-R12` The ps endpoint lists loaded models with size, VRAM size, context length, runner name, digest and expires_at snapshot from the scheduler.
- `RUN-R13` Requests for the same model queue on the runner's parallel slots; excess requests wait rather than spawning extra runners for that key.
- `RUN-R14` MLX-backed models let the MLX runtime own batching, so the scheduler does not apply llama.cpp-style parallel-slot accounting to them.

**Stories:**
- `RUN-UC01` [P1] First inference request loads the model onto the best GPU (RUN-R01, RUN-R02, RUN-R03, RUN-R05)
  - Given an unloaded model, when generate arrives, then a runner spawns with GPU placement chosen from predicted VRAM
  - Given two GPUs where only one fits the prediction, when the model loads, then it lands entirely on the fitting GPU
  - Given num_parallel 4 and num_ctx 4096, when the runner launches, then KV memory is budgeted for 16384 effective context tokens
- `RUN-UC02` [P1] Concurrent requests share one runner's slots (RUN-R04, RUN-R13)
  - Given a loaded runner with N slots, when N+1 requests arrive, then N run in parallel and the extra waits
  - Given an embedding-only model on llama.cpp, when requests arrive, then the runner serves them serially with one slot
- `RUN-UC03` [P1] Idle model expires and frees memory (RUN-R06, RUN-R07, RUN-R08, RUN-R12)
  - Given keep_alive '5m', when the last request finishes, then after 5 minutes the runner terminates and ps stops listing the model
  - Given keep_alive 0, when the response completes, then the model unloads immediately and ps is empty
  - Given a new request during the idle window, when it completes, then the expiry timer resets
- `RUN-UC04` [P2] Memory pressure evicts or shrinks runners (RUN-R09, RUN-R10, RUN-R11)
  - Given a new model that does not fit alongside loaded ones, when scheduled, then an existing runner is unloaded to make room
  - Given a runtime OOM during generation, when the error surfaces, then idle runners expire so the retry has memory
  - Given auto num_ctx and a load OOM, when retried, then context and batch shrink until the load succeeds or gives up
- `RUN-UC05` [P3] Operator spreads layers across GPUs (RUN-R03, RUN-R14)
  - Given spread enabled and a model too large for one GPU, when it loads, then layers distribute across GPUs
  - Given an MLX model, when scheduled, then slot accounting follows MLX batching rather than llama.cpp rules

## compat (CMP) - OpenAI-compatible and Anthropic-compatible HTTP surfaces that translate requests into native calls and re-encode responses, including SSE streaming and cloud passthrough.
- **CompatRequest**: endpoint, payload, stream, model
- **CompatResponse**: id, object, choices, usage
- States CompatRequest: received -> translated -> executed -> translated_back -> sent
- `CMP-R01` /v1/chat/completions accepts OpenAI chat payloads (messages, tools, temperature, stream) and is served by the same chat pipeline as /api/chat.
- `CMP-R02` /v1/completions accepts legacy OpenAI completion payloads (prompt, max_tokens, logprobs) and is served by the generate pipeline.
- `CMP-R03` /v1/embeddings accepts OpenAI embedding payloads with input text or token arrays and returns OpenAI-shaped embedding objects.
- `CMP-R04` /v1/models lists local models as OpenAI model objects and /v1/models/{model} returns the show details of one model.
- `CMP-R05` /v1/responses accepts the OpenAI Responses API payload and maps it onto the chat pipeline, including tool and reasoning fields.
- `CMP-R06` /v1/audio/transcriptions, /v1/audio/translations and /v1/audio/speech expose speech-to-text, translation and text-to-speech model capabilities.
- `CMP-R07` /v1/messages accepts Anthropic Messages API payloads (system, messages, tools, thinking) and returns Anthropic-shaped responses and errors.
- `CMP-R08` Streaming compat responses use server-sent events chunks with OpenAI or Anthropic envelope shapes, terminated by a finish chunk carrying the stop reason.
- `CMP-R09` Non-streaming compat responses return a single JSON object with id, object type, created timestamp, model and choices.
- `CMP-R10` Requests naming cloud-sourced models are passed through to the Ollama cloud proxy instead of the local scheduler.
- `CMP-R11` Compat endpoints translate validation failures into the provider's error envelope (OpenAI error object or Anthropic error type) with the matching HTTP status.
- `CMP-R12` Usage and timing fields are mapped where the provider schema defines them; fields with no provider equivalent are omitted rather than invented.

**Stories:**
- `CMP-UC01` [P1] OpenAI client runs chat completions against local models (CMP-R01, CMP-R08, CMP-R09)
  - Given an OpenAI chat request with stream true, when sent to /v1/chat/completions, then SSE deltas arrive and a final chunk carries finish_reason 'stop'
  - Given stream false, when the request completes, then one JSON object with choices and usage is returned
- `CMP-UC02` [P1] OpenAI client lists and inspects models (CMP-R04)
  - Given two local models, when GET /v1/models runs, then the response lists both as model objects with ids matching their Ollama names
  - Given a missing model id, when GET /v1/models/{id} runs, then a not-found error in OpenAI envelope is returned
- `CMP-UC03` [P2] Anthropic client runs Messages API requests (CMP-R07, CMP-R11)
  - Given an Anthropic messages payload with system and tools, when POST /v1/messages runs, then the response follows the Anthropic message schema
  - Given an invalid payload, when posted, then the error uses the Anthropic error type and status mapping
- `CMP-UC04` [P2] OpenAI client uses responses and embeddings endpoints (CMP-R03, CMP-R05)
  - Given a Responses API payload with input items, when POST /v1/responses runs, then output items are returned in Responses shape
  - Given an embeddings request, when POST /v1/embeddings runs, then embedding arrays come back indexed per input
- `CMP-UC05` [P3] Cloud-sourced model request bypasses local runners (CMP-R10)
  - Given a model name ending in ':cloud', when a /v1 request arrives, then it is proxied to the cloud upstream rather than the local scheduler

## Non-functional
- `NF01` Inference responses stream as newline-delimited JSON by default and a single JSON document when stream is false.
- `NF02` Every downloaded blob is verified against its sha256 digest before the manifest that references it is written.
- `NF03` Loaded models expire and are unloaded after their keep_alive window elapses without requests, defaulting to 5 minutes server-side.
- `NF04` The scheduler predicts runner memory before launch and reduces auto context length or placement when predicted memory exceeds available VRAM.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream ollama/ollama at commit c1c091a7784c441213351dad5a4f15ef061bd92d on the default branch.
- `A02` Coverage is partial; cloud-proxy passthrough, speech/decision model families and desktop app internals are summarized or excluded.
- `A03` Runner refers to whichever backend subprocess serves the model (llama-server, MLX, etc.); backend-specific flags are out of scope.

## Constraints
- **team**: Open-source maintainer team; no fixed delivery cadence
- **infra_allowed**: ['local disk for models', 'GPU and CPU inference runtimes', 'outbound HTTPS to model registries']
- **infra_forbidden**: ['mandatory hosted service dependencies', 'redistribution of proprietary model weights']

## Technical plan
- **server**: Go HTTP API streaming newline-delimited JSON responses
- **store**: content-addressed blobs plus manifests on local disk under the models directory
- **runners**: subprocess inference backends (llama.cpp family) with GPU scheduling, num_parallel and memory prediction
- **createfile**: Modelfile parser producing layered model artifacts
- **compat**: OpenAI-compatible /v1 endpoints translating requests to native ones
- **registry**: pull/push of models to the Ollama registry over HTTPS
- `D01` Go server orchestrating subprocess runner backends
  - because: constraints infra_allowed lists GPU/CPU inference runtimes; runners isolate crashes and backend lifecycles
  - rejected: in-process inference only
  - accepted_loss: runner process management and IPC overhead
  - revisit_when: runner APIs stabilize enough to embed directly
- `D02` Content-addressed blob store with sha256-verified manifests
  - because: NF02 every downloaded blob verified against digest before manifest write
  - rejected: mutable model files referenced by name only
  - accepted_loss: storage duplication across tags sharing layers
  - revisit_when: registry supports efficient delta sync
- `D03` keep_alive expiry with ref-counted runners
  - because: NF03 models unload after the keep_alive window (default 5 minutes) without requests
  - rejected: models pinned in memory indefinitely
  - accepted_loss: cold-start latency after idle periods
  - revisit_when: latency SLAs require a warm pool
- `D04` OpenAI-compatible endpoints as a translation layer
  - because: compat domain maps foreign request shapes onto native generate/chat
  - rejected: native-only API
  - accepted_loss: subset of OpenAI request features supported
  - revisit_when: divergent request shapes outgrow the translation layer

## Data model
- **CompatRequest**: endpoint, payload, stream, model
  - model -> Model (many-to-one)
- **CompatResponse**: id, object, choices, usage
- **Modelfile**: commands, parameters, messages, template, system
  - commands -> Command (one-to-many)
- **Command**: name, args, line_number
- **ModelLayer**: media_type, digest, source
  - digest -> Blob (many-to-one)
- **Model**: name, digest, namespace, tag, size, modified_at
  - digest -> Manifest (one-to-one)
  - model_key -> Runner (one-to-many)
- **InferenceRequest**: endpoint, payload
- **GenerateRequest**: model, prompt, system, template, raw, images, options, stream, keep_alive
  - model -> Model (many-to-one)
  - options -> Options (one-to-one)
- **ChatRequest**: model, messages, tools, options, stream, keep_alive
  - model -> Model (many-to-one)
  - options -> Options (one-to-one)
- **InferenceResponse**: model, response, message, done, done_reason, context, metrics
  - model -> Model (many-to-one)
- **Options**: num_ctx, num_predict, temperature, top_p, top_k, seed, repeat_penalty, stop
- **Runner**: model_key, process, num_parallel, gpus, context_length, memory_size, vram_size, ref_count, expires_at, session_duration
  - model_key -> Model (many-to-one)
- **RunnerRef**: runner, ref_count, expire_timer, session_duration
  - runner -> Runner (many-to-one)
- **Manifest**: host, config_digest, layers, media_types
  - layers -> Blob (one-to-many)
- **Blob**: digest, size, path

## Contracts
- Contract `pull-model` [queue] model-registry -> store (MOD-R01, MOD-R02, MOD-R03, MOD-R04, MOD-R05, MOD-R06, MOD-R07, MOD-R08, MOD-R09, MOD-R10, MOD-R11, MOD-R12)
  - idempotency: blob digests dedup downloads; manifest written only after all layers verify
  - on_failure: sha256 mismatch aborts pull; partial blobs cleaned on retry
- Contract `create-model` [http] client-applications -> createfile (CRT-R01, CRT-R02, CRT-R03, CRT-R04, CRT-R05, CRT-R06, CRT-R07, CRT-R08, CRT-R09, CRT-R10, CRT-R11, CRT-R12, CRT-R13, CRT-R14)
  - idempotency: Modelfile commands applied in order; resulting model is a new digest
- Contract `run-inference` [http] client-applications -> inference (INF-R01, INF-R02, INF-R03, INF-R04, INF-R05, INF-R06, INF-R07, INF-R08, INF-R09, INF-R10, INF-R11, INF-R12, INF-R13, INF-R14, INF-R15)
  - idempotency: stateless per request; keep_alive controls runner residency
  - on_failure: runner failure returns error; scheduler may place on another runner
- Contract `schedule-runner` [job] inference -> runner (RUN-R01, RUN-R02, RUN-R03, RUN-R04, RUN-R05, RUN-R06, RUN-R07, RUN-R08, RUN-R09, RUN-R10, RUN-R11, RUN-R12, RUN-R13, RUN-R14, INF-R13, INF-R14, INF-R15)
  - idempotency: runner keyed by model; ref_count tracks concurrent requests
  - on_failure: memory prediction failure rejects placement; expiry timer unloads idle runners
- Contract `serve-compat` [http] openai-compatible-clients -> compat (CMP-R01, CMP-R02, CMP-R03, CMP-R04, CMP-R05, CMP-R06, CMP-R07, CMP-R08, CMP-R09, CMP-R10, CMP-R11, CMP-R12)
  - idempotency: translated requests mapped onto native endpoints
  - on_failure: unsupported parameters rejected or ignored per compat rules

---
Gate status: OK
