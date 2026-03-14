/**
 * @fileoverview Typed websocket client for OTT chat messaging.
 * @module services/ott/ott-websocket-client
 */

import {
  OttCloseListener,
  OttErrorListener,
  OttIncomingMessage,
  OttIncomingMessageSchema,
  OttMessageListener,
  OttOutgoingMessage,
  OttOutgoingMessageSchema,
  OttWebSocketClientOptions,
  OttWebSocketClientOptionsSchema,
  OttWebSocketConnectionConfig,
  OttWebSocketConnectionConfigSchema,
} from './ott-models';

const DEFAULT_HEARTBEAT_INTERVAL_MS = 30000;

/**
 * Lightweight websocket client that emits typed OTT messages.
 */
export class OttWebSocketClient {
  private readonly config: OttWebSocketConnectionConfig;
  private readonly options: Required<OttWebSocketClientOptions>;
  private socket: WebSocket | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly messageListeners = new Set<OttMessageListener>();
  private readonly errorListeners = new Set<OttErrorListener>();
  private readonly closeListeners = new Set<OttCloseListener>();

  constructor(
    config: OttWebSocketConnectionConfig,
    options?: OttWebSocketClientOptions
  ) {
    this.config = OttWebSocketConnectionConfigSchema.parse(config);
    const parsedOptions = OttWebSocketClientOptionsSchema.parse(options ?? {});
    this.options = {
      heartbeatIntervalMs: parsedOptions.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS,
    };
  }

  /**
   * Establishes websocket connection.
   */
  public async connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN || this.socket?.readyState === WebSocket.CONNECTING) {
      return;
    }

    const wsUrl = this.buildWebSocketUrl();

    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(wsUrl);
      this.socket = socket;

      socket.onopen = () => {
        this.startHeartbeat();
        resolve();
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        this.handleMessage(event.data);
      };

      socket.onclose = (event) => {
        this.stopHeartbeat();
        this.closeListeners.forEach((listener) => listener(event));
      };

      socket.onerror = () => {
        const error = new Error('OTT websocket connection error.');
        this.errorListeners.forEach((listener) => listener(error));
        reject(error);
      };
    });
  }

  /**
   * Closes websocket connection.
   */
  public disconnect(code = 1000, reason = 'OTT websocket disconnected'): void {
    if (!this.socket) {
      return;
    }

    this.stopHeartbeat();
    this.socket.close(code, reason);
    this.socket = null;
  }

  /**
   * Sends an outgoing websocket payload.
   */
  public send(message: OttOutgoingMessage): void {
    if (!this.isConnected()) {
      throw new Error('OTT websocket is not connected.');
    }

    const parsedMessage = OttOutgoingMessageSchema.parse(message);
    this.socket!.send(JSON.stringify(parsedMessage));
  }

  /**
   * Sends standardized user message payload.
   */
  public sendUserMessage(content: string, conversationId: string): void {
    this.send({
      type: 'user_message',
      content,
      conversation_id: conversationId,
      timestamp: Date.now(),
    });
  }

  /**
   * Sends typing indicator payload.
   */
  public sendTypingIndicator(isTyping: boolean): void {
    this.send({
      type: 'typing',
      data: {
        isTyping,
        configId: this.config.configId,
      },
    });
  }

  /**
   * Returns true when websocket is open.
   */
  public isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  /**
   * Register parsed message listener.
   */
  public onMessage(listener: OttMessageListener): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  /**
   * Register websocket error listener.
   */
  public onError(listener: OttErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  /**
   * Register websocket close listener.
   */
  public onClose(listener: OttCloseListener): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  private buildWebSocketUrl(): string {
    const url = new URL(this.config.connectionUrl);
    url.searchParams.set('token', this.config.channelToken);
    url.searchParams.set('configId', this.config.configId);

    if (this.config.origin) {
      url.searchParams.set('origin', this.config.origin);
    }

    return url.toString();
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();

    this.heartbeatTimer = setInterval(() => {
      if (!this.isConnected()) {
        return;
      }

      this.send({ type: 'ping' });
    }, this.options.heartbeatIntervalMs);
  }

  private stopHeartbeat(): void {
    if (!this.heartbeatTimer) {
      return;
    }

    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private handleMessage(rawData: string): void {
    try {
      const rawPayload = JSON.parse(rawData) as unknown;
      const parsedMessage = OttIncomingMessageSchema.safeParse(rawPayload);

      if (!parsedMessage.success) {
        throw new Error('Failed to validate OTT websocket message payload.');
      }

      this.messageListeners.forEach((listener) => listener(parsedMessage.data as OttIncomingMessage));
    } catch {
      const error = new Error('Failed to parse OTT websocket message payload.');
      this.errorListeners.forEach((listener) => listener(error));
    }
  }
}
