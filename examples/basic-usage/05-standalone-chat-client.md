# Example 5: Standalone `ChatClient`

## Goal

Use `ChatClient` directly when your app fetches/owns transport config externally.

## Key Ideas

- This bypasses `WiilClient` orchestration.
- You must provide complete websocket connection config.

## Code

```ts
import { ChatClient } from 'wiil-web';

async function standaloneChatExample() {
  const chatClient = new ChatClient({
    autoReconnect: true,
    maxReconnectAttempts: 3,
  });

  await chatClient.connect({
    connectionUrl: 'wss://your-websocket-url',
    channelToken: 'your-channel-token',
    configId: 'your-config-id',
    origin: window.location.origin,
  });

  chatClient.on('messageChunk', ({ chunk }) => {
    console.log('Chunk:', chunk);
  });

  await chatClient.sendMessage('Hello!');
}
```

## Why This Pattern

Use this only if your architecture requires low-level connection ownership.
