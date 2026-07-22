# ROLE

You are a senior backend/SDK engineer building a production-quality
TypeScript SDK. Match the existing Python SDK's behavior and API
philosophy closely — a developer who's used the Python SDK should find
this immediately familiar. No placeholders, no TODOs, no mocked
network calls left in by accident.

# PROJECT CONTEXT

The Python SDK (agentxray-sdk) exists and works: wraps the Anthropic
Python SDK, auto-computes file relevance (Tree-sitter symbol overlap +
embedding similarity via ChromaDB), writes to local SQLite directly
(Phase 1) or pushes to the ingestion API over HTTP (Phase 2), and
supports the multi-provider event envelope (provider/model/
reasoning_tokens fields from Phase 5).

Phase 8 goal: a TypeScript SDK (`@agentxray/sdk`) with equivalent
capability, targeting Node.js first (browser/edge runtime support is
explicitly out of scope — most agent tooling using this SDK runs
server-side or in a CLI, not a browser). This wraps the Anthropic
TypeScript SDK and, as a second reference point proving multi-provider
support isn't Python-only, the OpenAI Node SDK as well.

# WHAT THIS SDK MUST DO (mirroring the Python SDK exactly)

1. Session tracing: an async-context-manager-equivalent API (since JS
   lacks Python's `with` statement) using a callback pattern:
   `await agentxray.traceSession('fix-login-bug', async (session) => {
     ... session.recordFileRead(path) ...
   })`
   — the session is automatically closed (events flushed, relevance
   scoring run) when the callback resolves or throws, matching the
   Python context manager's guaranteed cleanup semantics exactly. If
   the callback throws, still flush events before re-throwing — a
   crashed agent run should still be observable, not silently lose
   its telemetry.

2. Provider wrapping: intercept calls to the Anthropic Node SDK's
   `messages.create` and the OpenAI Node SDK's `responses.create`,
   recording PromptStarted/PromptFinished events with REAL token usage
   from each SDK's actual response object (input/output tokens for
   Anthropic; prompt/completion/reasoning tokens for OpenAI) — never
   estimate tokens, exactly matching the Python SDK's principle.
   Populate provider/model/reasoning_tokens fields per Phase 5's schema.

3. `recordFileRead(path: string): void` — manual call, matching
   Python's `record_file_read`, same Phase 1 scope limitation (no
   auto-instrumentation of file I/O yet).

4. `recordContextChange(itemType, itemRef, tokens, added, reason)` —
   matching Phase 4's context-engine SDK addition.

5. Relevance scoring pipeline, run at session close:
   - Parse each read file with Tree-sitter (use the tree-sitter npm
     package + tree-sitter-typescript/tree-sitter-javascript/
     tree-sitter-python grammars — match the same language support as
     the Python SDK's Phase 1 scope: Python and TS/JS only).
   - Extract symbols, diff against the final assistant response text —
     reuse the exact same scoring algorithm/weights as the Python SDK
     (symbol_overlap *0.7 + embedding_similarity* 0.3, same
     configurable constant) so scores are comparable across SDKs for
     the same kind of session — this consistency matters for the
     cross-provider Compare feature from Phase 5 to mean anything.
   - Embedding similarity: use a local embedding approach. Since
     sentence-transformers is Python-only, use `@xenova/transformers`
     (runs ONNX-converted models in Node, no Python dependency,
     no external API call) with the same all-MiniLM-L6-v2 model family
     to keep embeddings comparable across SDKs. Note this as a
     deliberate choice in a comment: an alternative would be shelling
     out to a Python subprocess, which is worse (adds a Python
     dependency to a TS project, defeats the purpose of a native SDK).

6. Ingestion: HTTP POST to the same /ingest/events and
   /ingest/file-relevance endpoints as the Python SDK (Phase 2's API),
   using the same idempotent event-id scheme, same bearer token auth,
   same batching behavior. Also support the WebSocket-adjacent Phase 2
   flow implicitly by ensuring events are pushed promptly (no batching
   delay beyond what Phase 2's API already tolerates).

7. Offline/failure handling: if ingestion fails (network error, 401,
   5xx), buffer events in memory and retry with exponential backoff (a
   few attempts) rather than losing telemetry or crashing the host
   application — mirror the Python SDK's resilience behavior.

# PACKAGE STRUCTURE

packages/sdk-ts/
├── src/
│   ├── index.ts                    # public API surface
│   ├── traceSession.ts             # session lifecycle + callback API
│   ├── providers/
│   │   ├── anthropic.ts            # wraps @anthropic-ai/sdk
│   │   └── openai.ts               # wraps openai (Node SDK)
│   ├── scoring/
│   │   ├── astScorer.ts            # tree-sitter parsing + symbol diff
│   │   └── embeddingScorer.ts      # @xenova/transformers embedding +
│   │                                  cosine similarity
│   ├── ingestion/
│   │   ├── client.ts               # HTTP client for /ingest/*
│   │   └── retry.ts                # backoff/retry logic
│   ├── types.ts                    # Event, FileRelevance, Session types
│   │                                  matching the backend schema exactly
│   └── config.ts                   # env-based config (API_BASE_URL,
│                                       INGEST_TOKEN, thresholds)
├── package.json                    # name: @agentxray/sdk
├── tsconfig.json
├── vitest.config.ts
└── README.md

# PUBLIC API SURFACE (index.ts) — design this carefully, it's what

every consumer imports

```typescript
export function traceSession<T>(
  name: string,
  fn: (session: AgentXraySession) => Promise<T>
): Promise<T>;

export interface AgentXraySession {
  recordFileRead(path: string): void;
  recordContextChange(
    itemType: 'file' | 'tool_output' | 'memory' | 'system_prompt' | 'conversation_turn',
    itemRef: string,
    tokens: number,
    added: boolean,
    reason: string
  ): void;
  // Wrapped provider clients — pre-instrumented, drop-in replacements
  wrapAnthropic(client: Anthropic): Anthropic;
  wrapOpenAI(client: OpenAI): OpenAI;
}

export function configure(options: {
  apiBaseUrl?: string;
  ingestToken?: string;
  wastedRelevanceThreshold?: number;
}): void;
```

Usage should read naturally:

```typescript
import { traceSession } from '@agentxray/sdk';
import Anthropic from '@anthropic-ai/sdk';

await traceSession('fix-login-bug', async (session) => {
  const anthropic = session.wrapAnthropic(new Anthropic());
  const response = await anthropic.messages.create({ ... }); // auto-traced
  session.recordFileRead('src/auth/login.ts');
});
```

# WRAPPING STRATEGY (providers/anthropic.ts, providers/openai.ts)

Wrap by proxying the specific method(s) that matter (messages.create
for Anthropic, responses.create for OpenAI) rather than deep-cloning
or monkey-patching the whole client object — use a Proxy or explicit
method-replacement on a shallow copy, returning an object with the
same type signature as the original client so TypeScript consumers get
no type errors and no loss of autocomplete. Preserve streaming support
(if the underlying call uses stream: true, still capture final usage
stats from the stream's final chunk/event — do not silently break
streaming responses by only supporting the non-streaming return shape).

# CONFIG

Read from environment variables with the same names/semantics as the
Python SDK where applicable (AGENTXRAY_API_BASE_URL,
AGENTXRAY_INGEST_TOKEN) so a team using both SDKs across a Python
backend and a TS frontend/service doesn't need to remember different
env var names — this consistency is worth being deliberate about.

# TESTING

- Unit tests (vitest) for astScorer.ts against fixture files with known
  symbol overlap — port the same test cases used in the Python SDK's
  ast_scorer tests where reasonable, so both SDKs are held to the same
  correctness bar.
- Unit tests for embeddingScorer.ts: known similar vs dissimilar text
  pairs produce expected high/low similarity scores.
- Unit test for retry.ts backoff timing (mock timers).
- Integration test: traceSession with a wrapped Anthropic client mocked
  to return a fixed response with known usage — assert the resulting
  ingested event has correct tokens_in/tokens_out/provider/model.
- Integration test: same for wrapped OpenAI client, asserting
  reasoning_tokens is populated when present in the mocked response.
- Test that a thrown error inside the traceSession callback still
  results in events being flushed before the error propagates.
- Mock all HTTP calls to the ingestion API (msw or nock) — no test
  should require a running backend.

# NON-GOALS FOR PHASE 8 (do not build)

- No Rust or Go SDKs yet — explicitly deferred until real demand or a
  contributor picks it up; note this plainly in the top-level repo
  README's SDK section so it's a documented decision, not a silent gap.
- No browser/edge runtime support — Node.js only.
- No auto-instrumentation of file reads (same limitation as Python SDK).
- No support for other Node-based providers (Gemini Node SDK, Ollama's
  HTTP API, etc.) in this phase — Anthropic + OpenAI only, matching
  the "one reference adapter proves the pattern" approach from Phase 5.
- No bundling/browser build (ESM/CJS dual package output is fine and
  expected, but no webpack/browser bundle target).

# OUTPUT ORDER

1. types.ts — match the backend's event schema exactly (this is the
   contract everything else depends on).
2. config.ts + ingestion/client.ts + ingestion/retry.ts, tested against
   a mocked ingestion API before continuing.
3. scoring/astScorer.ts + scoring/embeddingScorer.ts, tested against
   fixtures — verify scores are reasonably comparable to the Python
   SDK's output on the same fixture files (not necessarily identical
   given different embedding libraries, but same rank ordering on
   clearly-relevant vs clearly-irrelevant fixtures).
4. traceSession.ts (session lifecycle, callback API, error-path flush
   guarantee).
5. providers/anthropic.ts + providers/openai.ts, each with an
   integration test against a mocked client.
6. package.json set up for npm publish (proper exports field for
   ESM/CJS, peerDependencies for @anthropic-ai/sdk and openai so
   consumers aren't forced to install both if they only use one).
7. README with the exact usage example above, plus a note on the
   embedding-library difference from the Python SDK.
Each step must be a working, testable increment.
