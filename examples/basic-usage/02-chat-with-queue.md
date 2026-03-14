# Example 2: Chat With Queue And Reconnect

## Goal

Support offline and reconnect scenarios without losing user messages.

## Key Ideas

- Enable queue/reconnect options at client initialization.
- Surface queue and reconnect events in UI.
- Allow users to continue typing even when temporarily offline.

## Code

```ts
import { WiilClient, RouteService } from 'wiil-web';

async function chatWithQueueExample() {
  const client = new WiilClient({
    configId: 'your-config-id',
    routeService: RouteService.NA,
    chat: {
      autoReconnect: true,
      maxReconnectAttempts: 5,
      reconnectDelay: 1000,
      maxQueueSize: 50,
      messageExpiryMs: 300000,
    },
  });

  await client.connectChat();

  client.chat.on('messageQueued', ({ message }) => {
    console.log('Message queued (offline):', message.id);
    showPendingIndicator(message.id);
  });

  client.chat.on('reconnecting', ({ attempt, maxAttempts }) => {
    console.log(`Reconnecting... attempt ${attempt}/${maxAttempts}`);
    showReconnectingUI();
  });

  client.chat.on('reconnected', () => {
    hideReconnectingUI();
  });

  client.chat.on('queueProcessed', ({ sent, expired, failed }) => {
    console.log(`Queue processed: ${sent} sent, ${expired} expired, ${failed} failed`);
  });

  client.chat.on('reconnectFailed', ({ error }) => {
    console.error('Reconnection failed:', error.message);
    showOfflineError();
  });

  await client.chat.sendMessage('This will be queued if offline');

  const queueSize = client.chat.getQueueSize();
  console.log('Pending messages:', queueSize);
}
```

## Why This Pattern

Queue + reconnect gives resilient UX for mobile and unstable networks.
