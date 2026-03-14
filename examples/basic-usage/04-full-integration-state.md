# Example 4: Full Chat + Voice Integration With State Tracking

## Goal

Coordinate chat and voice workflows with global state listeners and network-awareness.

## Key Ideas

- Subscribe to both `chat:stateChanged` and `voice:stateChanged`.
- Handle `network:offline` and `network:online` globally.
- Switch channels intentionally (disconnect chat before connecting voice).

## Code

```ts
import { WiilClient, RouteService } from 'wiil-web';

async function fullIntegrationExample() {
  const client = new WiilClient({
    configId: 'your-config-id',
    routeService: RouteService.NA,
    debug: true,
    chat: { autoReconnect: true },
  });

  client.on('chat:stateChanged', ({ previous, current }) => {
    console.log(`Chat: ${previous} -> ${current}`);
    updateChatStatus(current);
  });

  client.on('voice:stateChanged', ({ previous, current }) => {
    console.log(`Voice: ${previous} -> ${current}`);
    updateVoiceStatus(current);
  });

  client.on('network:offline', () => {
    showOfflineBanner();
  });

  client.on('network:online', () => {
    hideOfflineBanner();
  });

  await client.connectChat();

  client.disconnectChat();
  await client.connectVoice();
  await client.voice.startRecording();

  const states = client.getConnectionStates();
  console.log('Chat state:', states.chat);
  console.log('Voice state:', states.voice);
}
```

## Why This Pattern

This mirrors real production transitions where users move between chat and voice while network quality changes.
