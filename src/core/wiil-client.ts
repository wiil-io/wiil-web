/**
 * @fileoverview Main WiilClient orchestrator for chat and voice.
 * @module core/wiil-client
 */

import { HttpClient } from '../client/HttpClient';
import { OttService } from '../services/ott/ott-service';
import { OttChatConfig, OttVoiceConfig } from '../services/ott/ott-models';
import { VoiceClient } from '../voice/voice-client';
import { ChatClient, ChatClientOptions } from './chat-client';
import {
  WiilClientOptions,
  WiilClientOptionsSchema,
  WiilClientOptionsResolved,
  ContactInfo,
  ContactInfoSchema,
  ConnectionState,
  ConnectionStates,
  WIIL_API_BASE_URL,
} from './wiil-client-options';

/**
 * SDK version sent with API requests.
 */
const SDK_VERSION = '1.0.0';

/**
 * Extended options including chat client options.
 */
export interface WiilClientFullOptions extends WiilClientOptions {
  /**
   * Chat client options (auto-reconnect, queue settings).
   */
  chat?: ChatClientOptions;
}

/**
 * WiilClient event types.
 */
export type WiilClientEventType =
  | 'chat:stateChanged'
  | 'voice:stateChanged'
  | 'network:online'
  | 'network:offline';

/**
 * WiilClient event payloads.
 */
export interface WiilClientEventMap {
  'chat:stateChanged': { previous: ConnectionState; current: ConnectionState };
  'voice:stateChanged': { previous: ConnectionState; current: ConnectionState };
  'network:online': void;
  'network:offline': void;
}

/**
 * WiilClient event listener type.
 */
export type WiilClientEventListener<T extends WiilClientEventType> = (
  payload: WiilClientEventMap[T]
) => void;

/**
 * Main entry point for the WIIL Web SDK.
 *
 * Provides unified access to chat and voice functionality with lazy initialization.
 *
 * @example
 * ```typescript
 * import { WiilClient } from 'wiil-web';
 *
 * const client = new WiilClient({
 *   configId: 'your-config-id',
 * });
 *
 * // Optional: set contact info
 * client.setContactInfo({ email: 'user@example.com' });
 *
 * // Connect to chat
 * await client.connectChat();
 * await client.chat.sendMessage('Hello!');
 *
 * // Connect to voice
 * await client.connectVoice();
 * await client.voice.startRecording();
 *
 * // Cleanup
 * await client.destroy();
 * ```
 */
export class WiilClient {
  private readonly options: WiilClientOptionsResolved;
  private readonly chatOptions?: ChatClientOptions;
  private readonly httpClient: HttpClient;
  private readonly ottService: OttService;

  private chatClient: ChatClient | null = null;
  private voiceClient: VoiceClient | null = null;

  private chatConfig: OttChatConfig | null = null;
  private voiceConfig: OttVoiceConfig | null = null;

  private contactInfo: ContactInfo = {};
  private isOnline: boolean = true;

  private readonly eventListeners = new Map<
    WiilClientEventType,
    Set<WiilClientEventListener<WiilClientEventType>>
  >();

  private connectionStates: ConnectionStates = {
    chat: ConnectionState.DISCONNECTED,
    voice: ConnectionState.DISCONNECTED,
  };

  constructor(options: WiilClientFullOptions) {
    const { chat, ...baseOptions } = options;
    const parsed = WiilClientOptionsSchema.parse(baseOptions);
    this.options = parsed;
    this.chatOptions = chat;

    this.httpClient = new HttpClient({ baseUrl: WIIL_API_BASE_URL });
    this.ottService = new OttService(this.httpClient);

    this.setupNetworkMonitoring();
  }

  /**
   * The chat client instance.
   * Throws if chat has not been connected yet.
   */
  public get chat(): ChatClient {
    if (!this.chatClient) {
      throw new Error('Chat not connected. Call connectChat() first.');
    }
    return this.chatClient;
  }

  /**
   * The voice client instance.
   * Throws if voice has not been connected yet.
   */
  public get voice(): VoiceClient {
    if (!this.voiceClient) {
      throw new Error('Voice not connected. Call connectVoice() first.');
    }
    return this.voiceClient;
  }

  /**
   * Returns true if chat client exists (may or may not be connected).
   */
  public get hasChatClient(): boolean {
    return this.chatClient !== null;
  }

  /**
   * Returns true if voice client exists (may or may not be connected).
   */
  public get hasVoiceClient(): boolean {
    return this.voiceClient !== null;
  }

  /**
   * Sets contact information for API requests.
   *
   * @param contact - Contact info (email and/or phone)
   */
  public setContactInfo(contact: ContactInfo): void {
    this.contactInfo = ContactInfoSchema.parse(contact);
  }

  /**
   * Returns current contact information.
   */
  public getContactInfo(): ContactInfo {
    return { ...this.contactInfo };
  }

  /**
   * Fetches chat configuration and connects to the chat WebSocket.
   */
  public async connectChat(): Promise<void> {
    if (this.connectionStates.chat === ConnectionState.CONNECTING) {
      return;
    }

    if (this.connectionStates.chat === ConnectionState.CONNECTED) {
      return;
    }

    this.updateConnectionState('chat', ConnectionState.CONNECTING);

    // Fetch chat config
    this.chatConfig = await this.ottService.getChatConfig({
      configId: this.options.configId,
      routeService: this.options.routeService,
      contact: this.contactInfo,
      widgetVersion: SDK_VERSION,
      origin: this.getOrigin(),
    });

    // Create and connect chat client with options
    this.chatClient = new ChatClient(this.chatOptions);

    // Forward state changes
    this.chatClient.on('connected', () => {
      this.updateConnectionState('chat', ConnectionState.CONNECTED);
    });

    this.chatClient.on('disconnected', () => {
      this.updateConnectionState('chat', ConnectionState.DISCONNECTED);
    });

    this.chatClient.on('error', () => {
      this.updateConnectionState('chat', ConnectionState.ERROR);
    });

    await this.chatClient.connect({
      connectionUrl: this.chatConfig.connection_url,
      channelToken: this.chatConfig.channel_token,
      configId: this.options.configId,
      origin: this.getOrigin(),
    });
  }

  /**
   * Disconnects from chat.
   */
  public disconnectChat(): void {
    if (this.chatClient) {
      this.chatClient.disconnect();
    }
  }

  /**
   * Fetches voice configuration and connects to the voice channel.
   */
  public async connectVoice(): Promise<void> {
    if (this.connectionStates.voice === ConnectionState.CONNECTING) {
      return;
    }

    if (this.connectionStates.voice === ConnectionState.CONNECTED) {
      return;
    }

    this.updateConnectionState('voice', ConnectionState.CONNECTING);

    // Fetch voice config
    this.voiceConfig = await this.ottService.getVoiceConfig({
      configId: this.options.configId,
      routeService: this.options.routeService,
      contact: this.contactInfo,
      widgetVersion: SDK_VERSION,
      origin: this.getOrigin(),
    });

    // Create and connect voice client
    this.voiceClient = new VoiceClient();

    // Forward state changes
    this.voiceClient.on('connected', () => {
      this.updateConnectionState('voice', ConnectionState.CONNECTED);
    });

    this.voiceClient.on('disconnected', () => {
      this.updateConnectionState('voice', ConnectionState.DISCONNECTED);
    });

    this.voiceClient.on('error', () => {
      this.updateConnectionState('voice', ConnectionState.ERROR);
    });

    await this.voiceClient.connect({
      appId: this.voiceConfig.sdrtn_id,
      channelName: this.voiceConfig.channel_identifier,
      token: this.voiceConfig.channel_token,
      userId: this.voiceConfig.platform_user_id,
    });
  }

  /**
   * Disconnects from voice.
   */
  public async disconnectVoice(): Promise<void> {
    if (this.voiceClient) {
      await this.voiceClient.disconnect();
    }
  }

  /**
   * Returns current connection states.
   */
  public getConnectionStates(): ConnectionStates {
    return { ...this.connectionStates };
  }

  /**
   * Returns true if the network is online.
   */
  public getIsOnline(): boolean {
    return this.isOnline;
  }

  /**
   * Registers an event listener.
   *
   * @param event - Event type
   * @param listener - Callback function
   * @returns Unsubscribe function
   */
  public on<T extends WiilClientEventType>(
    event: T,
    listener: WiilClientEventListener<T>
  ): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }

    const listeners = this.eventListeners.get(event)!;
    listeners.add(listener as WiilClientEventListener<WiilClientEventType>);

    return () => {
      listeners.delete(listener as WiilClientEventListener<WiilClientEventType>);
    };
  }

  /**
   * Removes an event listener.
   */
  public off<T extends WiilClientEventType>(
    event: T,
    listener: WiilClientEventListener<T>
  ): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.delete(listener as WiilClientEventListener<WiilClientEventType>);
    }
  }

  /**
   * Cleans up all resources and connections.
   */
  public async destroy(): Promise<void> {
    this.cleanupNetworkMonitoring();

    if (this.chatClient) {
      this.chatClient.destroy();
      this.chatClient = null;
    }

    if (this.voiceClient) {
      await this.voiceClient.destroy();
      this.voiceClient = null;
    }

    this.chatConfig = null;
    this.voiceConfig = null;
    this.eventListeners.clear();

    this.connectionStates = {
      chat: ConnectionState.DISCONNECTED,
      voice: ConnectionState.DISCONNECTED,
    };

    this.log('WiilClient destroyed');
  }

  private getOrigin(): string {
    if (typeof window === 'undefined' || !window.location?.origin) {
      throw new Error('WiilClient requires a browser environment with window.location.origin');
    }
    return window.location.origin;
  }

  private setupNetworkMonitoring(): void {
    if (typeof window === 'undefined') {
      return;
    }

    this.isOnline = navigator.onLine;

    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
  }

  private cleanupNetworkMonitoring(): void {
    if (typeof window === 'undefined') {
      return;
    }

    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
  }

  private handleOnline = (): void => {
    this.isOnline = true;
    this.emit('network:online', undefined as void);
    this.log('Network online');
  };

  private handleOffline = (): void => {
    this.isOnline = false;
    this.emit('network:offline', undefined as void);
    this.log('Network offline');
  };

  private updateConnectionState(
    service: 'chat' | 'voice',
    state: ConnectionState
  ): void {
    const previous = this.connectionStates[service];
    this.connectionStates[service] = state;

    const eventName = `${service}:stateChanged` as WiilClientEventType;
    this.emit(eventName, { previous, current: state });

    this.log(`${service} state: ${previous} -> ${state}`);
  }

  private emit<T extends WiilClientEventType>(
    event: T,
    payload: WiilClientEventMap[T]
  ): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          (listener as WiilClientEventListener<T>)(payload);
        } catch (error) {
          console.error(`Error in WiilClient event listener for ${event}:`, error);
        }
      });
    }
  }

  private log(...args: unknown[]): void {
    if (this.options.debug) {
      console.log('[WiilClient]', ...args);
    }
  }
}
