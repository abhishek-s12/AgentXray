# @agentxray/sdk

TypeScript SDK for AgentXray context observability, token optimization, and cost tracing.

## Installation

```bash
npm install @agentxray/sdk
```

## Usage

```typescript
import { traceSession } from '@agentxray/sdk';
import Anthropic from '@anthropic-ai/sdk';

await traceSession('fix-login-bug', async (session) => {
  const anthropic = session.wrapAnthropic(new Anthropic());
  const response = await anthropic.messages.create({
    model: 'claude-3-opus-20240229',
    max_tokens: 1000,
    messages: [{ role: 'user', content: 'Explain closures' }]
  }); // auto-traced

  session.recordFileRead('src/auth/login.ts');
});
```

## Local Embeddings Note

Unlike the Python SDK, the TypeScript SDK uses `@xenova/transformers` to run the `all-MiniLM-L6-v2` model in ONNX format locally within the Node.js runtime. This removes the need for any external Python subprocess or API dependency while generating comparable embeddings.
