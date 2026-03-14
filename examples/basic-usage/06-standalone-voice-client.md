# Example 6: Standalone `VoiceClient`

## Goal

Use `VoiceClient` directly when voice credentials are managed outside `WiilClient`.

## Key Ideas

- You provide WebRTC connection values directly.
- This is useful for custom provisioning pipelines.

## Code

```ts
import { VoiceClient } from 'wiil-web';

async function standaloneVoiceExample() {
  const voiceClient = new VoiceClient();

  await voiceClient.connect({
    appId: 'your-app-id',
    channelName: 'channel-name',
    token: 'your-token',
    userId: 'user-id',
  });

  voiceClient.on('remoteAudioStarted', ({ user }) => {
    console.log('Remote audio from:', user.uid);
  });

  await voiceClient.startRecording();
}
```

## Why This Pattern

Choose this path for advanced apps that separate media setup from SDK orchestration.
