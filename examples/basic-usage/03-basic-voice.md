# Example 3: Basic Voice Integration

## Goal

Connect to voice transport, react to microphone and remote-audio states, and handle errors.

## Key Ideas

- Use `connectVoice()` before recording.
- Use voice events to drive UI state.
- Capture and display voice errors clearly.

## Code

```ts
import { WiilClient, RouteService } from 'wiil-web';

async function basicVoiceExample() {
  const client = new WiilClient({
    configId: 'your-config-id',
    routeService: RouteService.NA,
  });

  await client.connectVoice();

  client.voice.on('connected', () => {
    enableCallButton();
  });

  client.voice.on('recordingStarted', () => {
    showRecordingIndicator();
  });

  client.voice.on('recordingStopped', () => {
    hideRecordingIndicator();
  });

  client.voice.on('remoteAudioStarted', ({ user }) => {
    console.log('Agent speaking:', user.uid);
    showAgentSpeakingIndicator();
  });

  client.voice.on('remoteAudioStopped', () => {
    hideAgentSpeakingIndicator();
  });

  client.voice.on('error', (error) => {
    console.error('Voice error:', error.message);
    showVoiceError(error);
  });

  await client.voice.startRecording();
}
```

## Why This Pattern

Voice UX should always be event-driven so UI can reflect live microphone and agent audio states.
