import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { traceSession, retryQueue } from "../traceSession";
import { configure } from "../config";

vi.mock("../scoring/embeddingScorer", () => {
  return {
    getEmbedding: vi.fn().mockResolvedValue(new Array(384).fill(0.1)),
    cosineSimilarity: vi.fn().mockReturnValue(0.8),
  };
});

class MockAnthropic {
  messages = {
    async create(params: any) {
      if (params.stream) {
        return {
          async *[Symbol.asyncIterator]() {
            yield { type: "message_start", message: { usage: { input_tokens: 10 } } };
            yield { type: "content_block_delta", delta: { text: "Hello stream!" } };
            yield { type: "message_delta", usage: { output_tokens: 20 } };
          },
        };
      } else {
        return {
          content: [{ text: "Hello non-stream!" }],
          usage: { input_tokens: 5, output_tokens: 8 },
        };
      }
    },
  };
}

class MockOpenAI {
  chat = {
    completions: {
      async create(params: any) {
        if (params.stream) {
          return {
            async *[Symbol.asyncIterator]() {
              yield { choices: [{ delta: { content: "Hello stream " } }] };
              yield { choices: [{ delta: { content: "from OpenAI!" } }] };
              yield { usage: { prompt_tokens: 12, completion_tokens: 18, completion_tokens_details: { reasoning_tokens: 5 } } };
            },
          };
        } else {
          return {
            choices: [{ message: { content: "Hello non-stream from OpenAI!" } }],
            usage: {
              prompt_tokens: 15,
              completion_tokens: 25,
              completion_tokens_details: { reasoning_tokens: 10 },
            },
          };
        }
      },
    },
  };
}

describe("traceSession & LLM Wrapper Clients", () => {
  let originalFetch: any;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "ok" }),
    });
    retryQueue.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("traces session, records files read and wraps Anthropic non-streaming", async () => {
    const result = await traceSession("ant-test", async (session) => {
      session.recordFileRead("src/auth.ts");
      const anthropic = session.wrapAnthropic(new MockAnthropic());

      const res = await anthropic.messages.create({
        model: "claude-3-opus",
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 100,
      });

      expect(res.content[0].text).toBe("Hello non-stream!");
      return "done";
    });

    expect(result).toBe("done");

    // Wait for the retry queue to drain
    await retryQueue.waitForDrain();

    // Verify fetch was called for event ingestion
    expect(globalThis.fetch).toHaveBeenCalled();
  });

  it("handles Anthropic streaming responses correctly", async () => {
    await traceSession("ant-stream-test", async (session) => {
      const anthropic = session.wrapAnthropic(new MockAnthropic());
      const stream = await anthropic.messages.create({
        model: "claude-3-opus",
        messages: [{ role: "user", content: "Hi" }],
        stream: true,
      });

      let text = "";
      for await (const chunk of stream) {
        if (chunk.type === "content_block_delta") {
          text += chunk.delta.text;
        }
      }
      expect(text).toBe("Hello stream!");
    });

    await retryQueue.waitForDrain();
    expect(globalThis.fetch).toHaveBeenCalled();
  });

  it("handles OpenAI streaming and non-streaming responses correctly", async () => {
    await traceSession("openai-test", async (session) => {
      const openai = session.wrapOpenAI(new MockOpenAI());

      // Test non-streaming
      const res = await openai.chat.completions.create({
        model: "gpt-4-turbo",
        messages: [{ role: "user", content: "Hi" }],
      });
      expect(res.choices[0].message.content).toBe("Hello non-stream from OpenAI!");

      // Test streaming
      const stream = await openai.chat.completions.create({
        model: "gpt-4-turbo",
        messages: [{ role: "user", content: "Hi" }],
        stream: true,
      });

      let text = "";
      for await (const chunk of stream) {
        if (chunk.choices?.[0]?.delta?.content) {
          text += chunk.choices[0].delta.content;
        }
      }
      expect(text).toBe("Hello stream from OpenAI!");
    });

    await retryQueue.waitForDrain();
    expect(globalThis.fetch).toHaveBeenCalled();
  });

  it("flushes telemetry events before propagating thrown errors", async () => {
    let errorThrown = false;
    try {
      await traceSession("fail-test", async (session) => {
        session.recordFileRead("src/failed.ts");
        throw new Error("Callback crashed");
      });
    } catch (e: any) {
      if (e.message === "Callback crashed") {
        errorThrown = true;
      }
    }

    expect(errorThrown).toBe(true);

    // Verify retry queue enqueued and flushed even during crash
    await retryQueue.waitForDrain();
    expect(globalThis.fetch).toHaveBeenCalled();
  });
});
