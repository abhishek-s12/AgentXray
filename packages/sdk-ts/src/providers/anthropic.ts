import { randomUUID } from "crypto";

export function wrapAnthropicClient(client: any, session: any): any {
  const messagesProxy = new Proxy(client.messages, {
    get(target, prop, receiver) {
      if (prop === "create") {
        return async function (params: any, options: any) {
          const eventId = `evt-ant-${randomUUID()}`;
          const startTime = Date.now();

          // Intercept PromptStarted
          session.addEvent({
            id: eventId,
            session_id: session.sessionId,
            parent_id: null,
            type: "PromptStarted",
            timestamp: startTime,
            duration_ms: 0,
            provider: "anthropic",
            model: params.model || "unknown",
            metadata: {
              messages: params.messages,
              max_tokens: params.max_tokens,
            },
          });

          if (params.stream) {
            try {
              const stream = await target.create.call(client.messages, params, options);

              let inputTokens = 0;
              let outputTokens = 0;
              let responseText = "";

              const wrappedStream = new Proxy(stream, {
                get(streamTarget, streamProp) {
                  if (streamProp === Symbol.asyncIterator) {
                    return async function* () {
                      for await (const chunk of stream) {
                        if (chunk.type === "message_start" && chunk.message?.usage) {
                          inputTokens = chunk.message.usage.input_tokens || 0;
                        }
                        if (chunk.type === "content_block_delta" && chunk.delta?.text) {
                          responseText += chunk.delta.text;
                        }
                        if (chunk.type === "message_delta" && chunk.usage) {
                          outputTokens = chunk.usage.output_tokens || 0;
                        }
                        yield chunk;
                      }

                      // Stream closed, record ResponseFinished
                      const duration = Date.now() - startTime;
                      session.addEvent({
                        id: `evt-ant-resp-${randomUUID()}`,
                        session_id: session.sessionId,
                        parent_id: eventId,
                        type: "ResponseFinished",
                        timestamp: Date.now(),
                        duration_ms: duration,
                        tokens_in: inputTokens,
                        tokens_out: outputTokens,
                        provider: "anthropic",
                        model: params.model || "unknown",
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
                id: `evt-ant-resp-${randomUUID()}`,
                session_id: session.sessionId,
                parent_id: eventId,
                type: "ResponseFinished",
                timestamp: Date.now(),
                duration_ms: duration,
                provider: "anthropic",
                model: params.model || "unknown",
                metadata: {
                  error: String(err),
                },
              });
              throw err;
            }
          } else {
            try {
              const response = await target.create.call(client.messages, params, options);
              const duration = Date.now() - startTime;

              const inputTokens = response.usage?.input_tokens || 0;
              const outputTokens = response.usage?.output_tokens || 0;
              const responseText = response.content?.[0]?.text || "";

              session.addEvent({
                id: `evt-ant-resp-${randomUUID()}`,
                session_id: session.sessionId,
                parent_id: eventId,
                type: "ResponseFinished",
                timestamp: Date.now(),
                duration_ms: duration,
                tokens_in: inputTokens,
                tokens_out: outputTokens,
                provider: "anthropic",
                model: params.model || "unknown",
                metadata: {
                  response: responseText,
                },
              });

              return response;
            } catch (err) {
              const duration = Date.now() - startTime;
              session.addEvent({
                id: `evt-ant-resp-${randomUUID()}`,
                session_id: session.sessionId,
                parent_id: eventId,
                type: "ResponseFinished",
                timestamp: Date.now(),
                duration_ms: duration,
                provider: "anthropic",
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

  return new Proxy(client, {
    get(target, prop) {
      if (prop === "messages") {
        return messagesProxy;
      }
      return Reflect.get(target, prop);
    },
  });
}
