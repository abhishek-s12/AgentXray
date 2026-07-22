import { randomUUID } from "crypto";

export function wrapOpenAIClient(client: any, session: any): any {
  const completionsProxy = new Proxy(client.chat.completions, {
    get(target, prop, receiver) {
      if (prop === "create") {
        return async function (params: any, options: any) {
          const eventId = `evt-oa-${randomUUID()}`;
          const startTime = Date.now();

          // Intercept PromptStarted
          session.addEvent({
            id: eventId,
            session_id: session.sessionId,
            parent_id: null,
            type: "PromptStarted",
            timestamp: startTime,
            duration_ms: 0,
            provider: "openai",
            model: params.model || "unknown",
            metadata: {
              messages: params.messages,
            },
          });

          if (params.stream) {
            try {
              const stream = await target.create.call(client.chat.completions, params, options);

              let responseText = "";
              let inputTokens = 0;
              let outputTokens = 0;
              let reasoningTokens = null;

              const wrappedStream = new Proxy(stream, {
                get(streamTarget, streamProp) {
                  if (streamProp === Symbol.asyncIterator) {
                    return async function* () {
                      for await (const chunk of stream) {
                        if (chunk.choices?.[0]?.delta?.content) {
                          responseText += chunk.choices[0].delta.content;
                        }

                        if (chunk.usage) {
                          inputTokens = chunk.usage.prompt_tokens || 0;
                          outputTokens = chunk.usage.completion_tokens || 0;
                          if (chunk.usage.completion_tokens_details?.reasoning_tokens !== undefined) {
                            reasoningTokens = chunk.usage.completion_tokens_details.reasoning_tokens;
                          }
                        }
                        yield chunk;
                      }

                      // Stream closed, record ResponseFinished
                      const duration = Date.now() - startTime;
                      session.addEvent({
                        id: `evt-oa-resp-${randomUUID()}`,
                        session_id: session.sessionId,
                        parent_id: eventId,
                        type: "ResponseFinished",
                        timestamp: Date.now(),
                        duration_ms: duration,
                        tokens_in: inputTokens,
                        tokens_out: outputTokens,
                        provider: "openai",
                        model: params.model || "unknown",
                        reasoning_tokens: reasoningTokens,
                        metadata: {
                          response: responseText,
                        },
                      });
                    };
                  }
                  return Reflect.get(streamTarget, streamProp);
                },
              });

              return wrappedStream;
            } catch (err) {
              const duration = Date.now() - startTime;
              session.addEvent({
                id: `evt-oa-resp-${randomUUID()}`,
                session_id: session.sessionId,
                parent_id: eventId,
                type: "ResponseFinished",
                timestamp: Date.now(),
                duration_ms: duration,
                provider: "openai",
                model: params.model || "unknown",
                metadata: {
                  error: String(err),
                },
              });
              throw err;
            }
          } else {
            try {
              const response = await target.create.call(client.chat.completions, params, options);
              const duration = Date.now() - startTime;

              const inputTokens = response.usage?.prompt_tokens || 0;
              const outputTokens = response.usage?.completion_tokens || 0;
              const responseText = response.choices?.[0]?.message?.content || "";

              let reasoningTokens: number | null = null;
              if (response.usage?.completion_tokens_details?.reasoning_tokens !== undefined) {
                reasoningTokens = response.usage.completion_tokens_details.reasoning_tokens;
              }

              session.addEvent({
                id: `evt-oa-resp-${randomUUID()}`,
                session_id: session.sessionId,
                parent_id: eventId,
                type: "ResponseFinished",
                timestamp: Date.now(),
                duration_ms: duration,
                tokens_in: inputTokens,
                tokens_out: outputTokens,
                provider: "openai",
                model: params.model || "unknown",
                reasoning_tokens: reasoningTokens,
                metadata: {
                  response: responseText,
                },
              });

              return response;
            } catch (err) {
              const duration = Date.now() - startTime;
              session.addEvent({
                id: `evt-oa-resp-${randomUUID()}`,
                session_id: session.sessionId,
                parent_id: eventId,
                type: "ResponseFinished",
                timestamp: Date.now(),
                duration_ms: duration,
                provider: "openai",
                model: params.model || "unknown",
                metadata: {
                  error: String(err),
                },
              });
              throw err;
            }
          }
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const chatProxy = new Proxy(client.chat, {
    get(target, prop) {
      if (prop === "completions") {
        return completionsProxy;
      }
      return Reflect.get(target, prop);
    },
  });

  return new Proxy(client, {
    get(target, prop) {
      if (prop === "chat") {
        return chatProxy;
      }
      return Reflect.get(target, prop);
    },
  });
}
