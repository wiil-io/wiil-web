/**
 * @fileoverview Chat client wrapper with typed event system, message queue, and auto-reconnect.
 * @module core/chat-client
 */

import z from 'zod';
import { OttWebSocketClient } from '../services/ott/ott-websocket-client';
import {
  OttWebSocketConnectionConfig,
  OttIncomingMessage,
  OttAssistantChunkMessage,
  OttAssistantCompleteMessage,
} from '../services/ott/ott-models';
import { ConnectionState } from './wiil-client-options';

/**
 * Chat client options schema.
 */
export const ChatClientOptionsSchema = z.object({
  /**
   * Enable auto-reconnect on disconnect.
   * @default true
   */
  autoReconnect: z.boolean().default(true),

  /**
   * Maximum reconnection attempts.
   * @default 5
   */
  maxReconnectAttempts: z.number().int().positive().default(5),

  /**
   * Base delay between reconnection attempts (ms).
   * Actual delay uses exponential backoff.
   * @default 1000
   */
  reconnectDelay: z.number().int().positive().default(1000),

  /**
   * Maximum queue size. Oldest messages dropped when exceeded.
   * @default 50
   */
  maxQueueSize: z.number().int().positive().default(50),

  /**
   * Message expiry time (ms). Messages older than this are not sent.
   * @default 300000 (5 minutes)
   */
  messageExpiryMs: z.number().int().positive().default(300000),
});

export type ChatClientOptions = z.input<typeof ChatClientOptionsSchema>;
export type ChatClientOptionsResolved = z.output<typeof ChatClientOptionsSchema>;

/**
 * Queued message status.
 */
export const QueuedMessageStatus = {
  PENDING: 'pending',
  SENDING: 'sending',
  SENT: 'sent',
  FAILED: 'failed',
  EXPIRED: 'expired',
} as const;

export type QueuedMessageStatus = (typeof QueuedMessageStatus)[keyof typeof QueuedMessageStatus];

/**
 * Queued message structure.
 */
export interface QueuedMessage {
  id: string;
  content: string;
  conversationId: string;
  timestamp: number;
  status: QueuedMessageStatus;
}

/**
 * Chat event types.
 */
export type ChatEventType =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'reconnecting'
  | 'reconnected'
  | 'reconnectFailed'
  | 'message'
  | 'messageChunk'
  | 'messageComplete'
  | 'thinking'
  | 'processing'
  | 'messageSent'
  | 'messageQueued'
  | 'queueProcessed'
  | 'error';

/**
 * Message chunk event payload.
 */
export interface MessageChunkPayload {
  chunk: string;
  conversationId?: string;
  streamId?: string | null;
  timestamp?: number;
}

/**
 * Message complete event payload.
 */
export interface MessageCompletePayload {
  conversationId?: string;
  content?: string | null;
  timestamp?: number;
}

/**
 * Chat event payloads.
 */
export interface ChatEventMap {
  connecting: void;
  connected: void;
  disconnected: { code: number; reason: string };
  reconnecting: { attempt: number; maxAttempts: number };
  reconnected: void;
  reconnectFailed: { error: Error };
  message: OttIncomingMessage;
  messageChunk: MessageChunkPayload;
  messageComplete: MessageCompletePayload;
  thinking: { isThinking: boolean };
  processing: { isProcessing: boolean };
  messageSent: { conversationId: string; messageId?: string };
  messageQueued: { message: QueuedMessage };
  queueProcessed: { sent: number; expired: number; failed: number };
  error: Error;
}

/**
 * Chat event listener callback type.
 */
export type ChatEventListener<T extends ChatEventType> = (
  payload: ChatEventMap[T]
) => void;

/**
 * Chat client for WebSocket messaging with message queue and auto-reconnect.
 *
 * @example
 * ```typescript
 * const chat = new ChatClient({
 *   autoReconnect: true,
 *   maxReconnectAttempts: 5,
 * });
 *
 * chat.on('messageChunk', ({ chunk }) => console.log('Streaming:', chunk));
 * chat.on('messageQueued', ({ message }) => console.log('Queued:', message.id));
 * chat.on('reconnecting', ({ attempt }) => console.log('Reconnecting...', attempt));
 *
 * await chat.connect(config);
 * await chat.sendMessage('Hello!');
 * ```
 */
export class ChatClient {
  private readonly options: ChatClientOptionsResolved;
  private wsClient: OttWebSocketClient | null = null;
  private connectionState: ConnectionState = ConnectionState.DISCONNECTED;
  private conversationId: string | null = null;
  private config: OttWebSocketConnectionConfig | null = null;

  private readonly messageQueue: QueuedMessage[] = [];
  private reconnectAttempts: number = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isReconnecting: boolean = false;
  private messageIdCounter: number = 0;

  private readonly eventListeners = new Map<ChatEventType, Set<ChatEventListener<ChatEventType>>>();
  private unsubscribeFns: Array<() => void> = [];

  constructor(options?: ChatClientOptions) {
    this.options = ChatClientOptionsSchema.parse(options ?? {});
  }

  /**
   * Connects to the chat WebSocket.
   *
   * @param config - WebSocket connection configuration
   */
  public async connect(config: OttWebSocketConnectionConfig): Promise<void> {
    if (this.connectionState === ConnectionState.CONNECTING) {
      return;
    }

    if (this.connectionState === ConnectionState.CONNECTED) {
      return;
    }

    this.config = config;
    this.updateState(ConnectionState.CONNECTING);
    this.emit('connecting', undefined as void);

    this.wsClient = new OttWebSocketClient(config);
    this.setupEventListeners();

    await this.wsClient.connect();

    this.conversationId = config.configId;
    this.reconnectAttempts = 0;
    this.updateState(ConnectionState.CONNECTED);
    this.emit('connected', undefined as void);

    // Process any queued messages
    this.processMessageQueue();
  }

  /**
   * Disconnects from the chat WebSocket.
   *
   * @param clearQueue - Whether to clear the message queue
   */
  public disconnect(clearQueue: boolean = false): void {
    if (this.connectionState === ConnectionState.DISCONNECTED) {
      return;
    }

    this.cancelReconnect();
    this.cleanupEventListeners();

    if (this.wsClient) {
      this.wsClient.disconnect();
      this.wsClient = null;
    }

    if (clearQueue) {
      this.messageQueue.length = 0;
    }

    this.updateState(ConnectionState.DISCONNECTED);
    this.emit('disconnected', { code: 1000, reason: 'Client disconnected' });
  }

  /**
   * Sends a user message. Queues if not connected.
   *
   * @param content - Message content
   * @returns Message ID (for tracking)
   */
  public async sendMessage(content: string): Promise<string> {
    const convId = this.conversationId ?? this.config?.configId ?? '';
    const messageId = this.generateMessageId();

    // If connected, send immediately
    if (this.wsClient && this.wsClient.isConnected()) {
      this.wsClient.sendUserMessage(content, convId);
      this.emit('messageSent', { conversationId: convId, messageId });
      return messageId;
    }

    // Queue the message
    const queuedMessage: QueuedMessage = {
      id: messageId,
      content,
      conversationId: convId,
      timestamp: Date.now(),
      status: QueuedMessageStatus.PENDING,
    };

    this.addToQueue(queuedMessage);
    this.emit('messageQueued', { message: queuedMessage });

    // Trigger reconnect if needed
    if (this.options.autoReconnect && this.config && !this.isReconnecting) {
      this.scheduleReconnect();
    }

    return messageId;
  }

  /**
   * Sends a typing indicator.
   *
   * @param isTyping - Whether user is typing
   */
  public sendTypingIndicator(isTyping: boolean): void {
    if (this.wsClient && this.wsClient.isConnected()) {
      this.wsClient.sendTypingIndicator(isTyping);
    }
  }

  /**
   * Returns the current connection state.
   */
  public getState(): ConnectionState {
    return this.connectionState;
  }

  /**
   * Returns true if connected.
   */
  public isConnected(): boolean {
    return this.connectionState === ConnectionState.CONNECTED;
  }

  /**
   * Returns the current conversation ID.
   */
  public getConversationId(): string | null {
    return this.conversationId;
  }

  /**
   * Returns the current message queue.
   */
  public getMessageQueue(): ReadonlyArray<QueuedMessage> {
    return [...this.messageQueue];
  }

  /**
   * Returns the number of pending messages in queue.
   */
  public getQueueSize(): number {
    return this.messageQueue.filter(m => m.status === QueuedMessageStatus.PENDING).length;
  }

  /**
   * Clears all pending messages from the queue.
   */
  public clearQueue(): void {
    this.messageQueue.length = 0;
  }

  /**
   * Manually triggers reconnection.
   */
  public async reconnect(): Promise<void> {
    if (!this.config) {
      throw new Error('No connection config available. Call connect() first.');
    }

    if (this.isReconnecting) {
      return;
    }

    this.cancelReconnect();
    await this.performReconnect();
  }

  /**
   * Registers an event listener.
   *
   * @param event - Event type
   * @param listener - Callback function
   * @returns Unsubscribe function
   */
  public on<T extends ChatEventType>(
    event: T,
    listener: ChatEventListener<T>
  ): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }

    const listeners = this.eventListeners.get(event)!;
    listeners.add(listener as ChatEventListener<ChatEventType>);

    return () => {
      listeners.delete(listener as ChatEventListener<ChatEventType>);
    };
  }

  /**
   * Removes an event listener.
   */
  public off<T extends ChatEventType>(
    event: T,
    listener: ChatEventListener<T>
  ): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.delete(listener as ChatEventListener<ChatEventType>);
    }
  }

  /**
   * Removes all event listeners.
   */
  public removeAllListeners(): void {
    this.eventListeners.clear();
  }

  /**
   * Cleans up all resources.
   */
  public destroy(): void {
    this.disconnect(true);
    this.removeAllListeners();
    this.config = null;
    this.conversationId = null;
  }

  private setupEventListeners(): void {
    if (!this.wsClient) {
      return;
    }

    // Message handler
    const unsubMessage = this.wsClient.onMessage((message: OttIncomingMessage) => {
      this.emit('message', message);
      this.handleMessage(message);
    });
    this.unsubscribeFns.push(unsubMessage);

    // Error handler
    const unsubError = this.wsClient.onError((error: Error) => {
      this.emit('error', error);
    });
    this.unsubscribeFns.push(unsubError);

    // Close handler
    const unsubClose = this.wsClient.onClose((event: CloseEvent) => {
      this.updateState(ConnectionState.DISCONNECTED);
      this.emit('disconnected', { code: event.code, reason: event.reason });

      // Auto-reconnect on abnormal closure
      if (this.options.autoReconnect && event.code !== 1000 && event.code !== 1001) {
        this.scheduleReconnect();
      }
    });
    this.unsubscribeFns.push(unsubClose);
  }

  private cleanupEventListeners(): void {
    this.unsubscribeFns.forEach(unsub => unsub());
    this.unsubscribeFns = [];
  }

  private handleMessage(message: OttIncomingMessage): void {
    switch (message.type) {
      case 'connection_established':
        // Already handled via connect promise
        break;

      case 'thinking_started':
        this.emit('thinking', { isThinking: true });
        this.emit('processing', { isProcessing: true });
        break;

      case 'processing_started':
        this.emit('processing', { isProcessing: true });
        break;

      case 'assistant_chunk': {
        const chunkMsg = message as OttAssistantChunkMessage;
        this.emit('messageChunk', {
          chunk: chunkMsg.content ?? '',
          conversationId: chunkMsg.conversation_id,
          streamId: chunkMsg.stream_id,
          timestamp: chunkMsg.timestamp,
        });
        break;
      }

      case 'assistant_complete': {
        const completeMsg = message as OttAssistantCompleteMessage;
        this.emit('messageComplete', {
          conversationId: completeMsg.conversation_id,
          content: completeMsg.content,
          timestamp: completeMsg.timestamp,
        });
        this.emit('thinking', { isThinking: false });
        this.emit('processing', { isProcessing: false });
        break;
      }

      case 'pong':
        // Heartbeat response - ignore
        break;

      case 'error':
        this.emit('error', new Error('Server error'));
        break;
    }
  }

  private addToQueue(message: QueuedMessage): void {
    // Enforce queue size limit
    while (this.messageQueue.length >= this.options.maxQueueSize) {
      this.messageQueue.shift();
    }

    this.messageQueue.push(message);
  }

  private processMessageQueue(): void {
    if (!this.wsClient || !this.wsClient.isConnected()) {
      return;
    }

    const now = Date.now();
    let sent = 0;
    let expired = 0;
    let failed = 0;

    const pendingMessages = this.messageQueue.filter(
      m => m.status === QueuedMessageStatus.PENDING
    );

    for (const message of pendingMessages) {
      // Check if message has expired
      if (now - message.timestamp > this.options.messageExpiryMs) {
        message.status = QueuedMessageStatus.EXPIRED;
        expired++;
        continue;
      }

      try {
        message.status = QueuedMessageStatus.SENDING;
        this.wsClient.sendUserMessage(message.content, message.conversationId);
        message.status = QueuedMessageStatus.SENT;
        this.emit('messageSent', {
          conversationId: message.conversationId,
          messageId: message.id,
        });
        sent++;
      } catch {
        message.status = QueuedMessageStatus.FAILED;
        failed++;
      }
    }

    // Remove processed messages
    const processedIds = new Set(
      this.messageQueue
        .filter(m => m.status !== QueuedMessageStatus.PENDING)
        .map(m => m.id)
    );

    for (let i = this.messageQueue.length - 1; i >= 0; i--) {
      if (processedIds.has(this.messageQueue[i].id)) {
        this.messageQueue.splice(i, 1);
      }
    }

    if (sent > 0 || expired > 0 || failed > 0) {
      this.emit('queueProcessed', { sent, expired, failed });
    }
  }

  private scheduleReconnect(): void {
    if (this.isReconnecting || this.reconnectTimer) {
      return;
    }

    if (this.reconnectAttempts >= this.options.maxReconnectAttempts) {
      this.emit('reconnectFailed', {
        error: new Error(`Max reconnection attempts (${this.options.maxReconnectAttempts}) exceeded`),
      });
      return;
    }

    // Exponential backoff
    const delay = this.options.reconnectDelay * Math.pow(2, this.reconnectAttempts);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.performReconnect();
    }, delay);
  }

  private async performReconnect(): Promise<void> {
    if (!this.config || this.isReconnecting) {
      return;
    }

    this.isReconnecting = true;
    this.reconnectAttempts++;

    this.emit('reconnecting', {
      attempt: this.reconnectAttempts,
      maxAttempts: this.options.maxReconnectAttempts,
    });

    try {
      // Cleanup old connection
      this.cleanupEventListeners();
      if (this.wsClient) {
        this.wsClient.disconnect();
        this.wsClient = null;
      }

      // Reconnect
      this.wsClient = new OttWebSocketClient(this.config);
      this.setupEventListeners();
      await this.wsClient.connect();

      this.reconnectAttempts = 0;
      this.updateState(ConnectionState.CONNECTED);
      this.emit('reconnected', undefined as void);

      // Process queued messages
      this.processMessageQueue();
    } catch (error) {
      this.updateState(ConnectionState.ERROR);

      if (this.reconnectAttempts < this.options.maxReconnectAttempts) {
        this.scheduleReconnect();
      } else {
        this.emit('reconnectFailed', {
          error: error instanceof Error ? error : new Error(String(error)),
        });
      }
    } finally {
      this.isReconnecting = false;
    }
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.isReconnecting = false;
  }

  private generateMessageId(): string {
    this.messageIdCounter++;
    return `msg_${Date.now()}_${this.messageIdCounter}`;
  }

  private updateState(state: ConnectionState): void {
    this.connectionState = state;
  }

  private emit<T extends ChatEventType>(event: T, payload: ChatEventMap[T]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          (listener as ChatEventListener<T>)(payload);
        } catch (error) {
          console.error(`Error in chat event listener for ${event}:`, error);
        }
      });
    }
  }
}
