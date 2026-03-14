# Example 7: Custom UI Integration Pattern

## Goal

Model a UI-layer wrapper around `WiilClient` to keep rendering logic isolated from transport logic.

## Key Ideas

- Keep state in a class/store (`messages`, `currentStreamingMessage`, `isThinking`).
- Update UI on chat stream events.
- Push user messages optimistically before awaiting transport send.

## Code

```ts
import { WiilClient, RouteService } from 'wiil-web';

class ChatUI {
  private client: WiilClient;
  private messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  private currentStreamingMessage = '';
  private isThinking = false;

  constructor(configId: string, routeService: RouteService) {
    this.client = new WiilClient({
      configId,
      routeService,
      chat: { autoReconnect: true },
    });
  }

  async initialize() {
    await this.client.connectChat();

    this.client.chat.on('messageChunk', ({ chunk }) => {
      this.currentStreamingMessage += chunk;
      this.render();
    });

    this.client.chat.on('messageComplete', () => {
      if (this.currentStreamingMessage) {
        this.messages.push({
          role: 'assistant',
          content: this.currentStreamingMessage,
        });
        this.currentStreamingMessage = '';
      }
      this.render();
    });

    this.client.chat.on('thinking', ({ isThinking }) => {
      this.isThinking = isThinking;
      this.render();
    });
  }

  async sendMessage(content: string) {
    this.messages.push({ role: 'user', content });
    this.render();
    await this.client.chat.sendMessage(content);
  }

  private render() {
    console.log('Messages:', this.messages);
    console.log('Streaming:', this.currentStreamingMessage);
    console.log('Thinking:', this.isThinking);
  }

  async destroy() {
    await this.client.destroy();
  }
}
```

## Why This Pattern

This keeps transport concerns and UI concerns separated, making components easier to test and maintain.
