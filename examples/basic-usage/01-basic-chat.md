# Example 1: Basic Chat Integration

## Goal

Establish a chat connection, stream assistant responses chunk-by-chunk, and cleanly tear down resources.

## Key Ideas

- Use `WiilClient` as the default integration path.
- Listen to `messageChunk` for streaming output.
- Listen to `messageComplete` to finalize a response.
- Listen to `thinking` to show typing indicators.

## Code

```ts
import { WiilClient, RouteService } from 'wiil-web';

async function basicChatExample() {
  const client = new WiilClient({
    configId: 'your-config-id',
    routeService: RouteService.NA,
    debug: true,
  });

  client.setContactInfo({
    email: 'user@example.com',
  });

  await client.connectChat();

  let currentResponse = '';

  client.chat.on('messageChunk', ({ chunk, streamId }) => {
    if (streamId) {
      currentResponse += chunk;
      updateUI(currentResponse);
    }
  });

  client.chat.on('messageComplete', () => {
    finalizeMessage(currentResponse);
    currentResponse = '';
  });

  client.chat.on('thinking', ({ isThinking }) => {
    showTypingIndicator(isThinking);
  });

  await client.chat.sendMessage('Hello, I need help with my order.');

  await client.destroy();
}
```

## Why This Pattern

This is the safest baseline: one managed client, one transport lifecycle, and explicit cleanup.
