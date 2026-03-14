/**
 * @fileoverview Voice client wrapping Agora RTC SDK for voice calls.
 * @module voice/voice-client
 */

import {
  VoiceConnectionState,
  VoiceClientOptions,
  VoiceClientOptionsSchema,
  VoiceConnectionConfig,
  VoiceConnectionConfigSchema,
  VoiceEventType,
  VoiceEventMap,
  VoiceEventListener,
  IAgoraRTCClient,
  IAgoraRTCLocalTrack,
  IAgoraRTCRemoteUser,
  IAgoraRTC,
} from './voice-models';

export type { VoiceClientOptions };

/**
 * Voice client for real-time audio communication via Agora.
 *
 * @example
 * ```typescript
 * const voiceClient = new VoiceClient();
 *
 * voiceClient.on('connected', () => console.log('Connected'));
 * voiceClient.on('remoteAudioStarted', ({ user }) => console.log('Agent speaking'));
 *
 * await voiceClient.connect({
 *   appId: 'your-app-id',
 *   channelName: 'channel-123',
 *   token: 'agora-token',
 *   userId: 'user-456',
 * });
 *
 * await voiceClient.startRecording();
 * ```
 */
export class VoiceClient {
  private readonly options: Required<VoiceClientOptions>;
  private agoraClient: IAgoraRTCClient | null = null;
  private microphoneTrack: IAgoraRTCLocalTrack | null = null;
  private connectionState: VoiceConnectionState = VoiceConnectionState.DISCONNECTED;
  private config: VoiceConnectionConfig | null = null;

  private readonly eventListeners = new Map<VoiceEventType, Set<VoiceEventListener<VoiceEventType>>>();

  constructor(options?: VoiceClientOptions) {
    const parsedOptions = VoiceClientOptionsSchema.parse(options ?? {});
    this.options = {
      codec: parsedOptions.codec ?? 'h264',
      mode: parsedOptions.mode ?? 'rtc',
    };
  }

  /**
   * Connects to an Agora voice channel.
   *
   * @param config - Voice connection configuration from server
   * @throws Error if Agora SDK is not loaded or connection fails
   */
  public async connect(config: VoiceConnectionConfig): Promise<void> {
    if (this.connectionState === VoiceConnectionState.CONNECTING) {
      return;
    }

    if (this.connectionState === VoiceConnectionState.CONNECTED ||
        this.connectionState === VoiceConnectionState.RECORDING) {
      return;
    }

    const parsedConfig = VoiceConnectionConfigSchema.parse(config);
    this.config = parsedConfig;

    this.updateState(VoiceConnectionState.CONNECTING);
    this.emit('connecting', undefined as void);

    const agoraRTC = this.getAgoraRTC();

    this.agoraClient = agoraRTC.createClient({
      mode: this.options.mode,
      codec: this.options.codec,
    });

    this.setupAgoraEventListeners();

    await this.agoraClient.join(
      parsedConfig.appId,
      parsedConfig.channelName,
      parsedConfig.token,
      parsedConfig.userId
    );

    this.updateState(VoiceConnectionState.CONNECTED);
    this.emit('connected', undefined as void);
  }

  /**
   * Disconnects from the voice channel.
   */
  public async disconnect(): Promise<void> {
    if (this.connectionState === VoiceConnectionState.DISCONNECTED) {
      return;
    }

    if (this.connectionState === VoiceConnectionState.RECORDING) {
      await this.stopRecording();
    }

    if (this.agoraClient && this.agoraClient.connectionState === 'CONNECTED') {
      await this.agoraClient.leave();
    }

    this.agoraClient = null;
    this.config = null;

    this.updateState(VoiceConnectionState.DISCONNECTED);
    this.emit('disconnected', undefined as void);
  }

  /**
   * Starts recording from the microphone and publishes to the channel.
   *
   * @throws Error if not connected or microphone access fails
   */
  public async startRecording(): Promise<void> {
    if (this.connectionState === VoiceConnectionState.RECORDING) {
      return;
    }

    if (this.connectionState !== VoiceConnectionState.CONNECTED) {
      throw new Error('Voice client must be connected before recording.');
    }

    const hasAccess = await this.verifyMicrophoneAccess();
    if (!hasAccess) {
      const error = new Error('Microphone access denied or unavailable.');
      this.emit('error', error);
      throw error;
    }

    const agoraRTC = this.getAgoraRTC();
    this.microphoneTrack = await agoraRTC.createMicrophoneAudioTrack();

    if (!this.agoraClient) {
      throw new Error('Agora client not initialized.');
    }

    await this.agoraClient.publish([this.microphoneTrack]);

    this.updateState(VoiceConnectionState.RECORDING);
    this.emit('recordingStarted', undefined as void);
  }

  /**
   * Stops recording and unpublishes from the channel.
   */
  public async stopRecording(): Promise<void> {
    if (this.connectionState !== VoiceConnectionState.RECORDING) {
      return;
    }

    if (this.microphoneTrack) {
      if (this.agoraClient && this.agoraClient.connectionState === 'CONNECTED') {
        try {
          await this.agoraClient.unpublish([this.microphoneTrack]);
        } catch {
          // Ignore unpublish errors
        }
      }

      try {
        this.microphoneTrack.close();
      } catch {
        // Ignore close errors
      }

      this.microphoneTrack = null;
    }

    this.updateState(VoiceConnectionState.CONNECTED);
    this.emit('recordingStopped', undefined as void);
  }

  /**
   * Returns the current connection state.
   */
  public getState(): VoiceConnectionState {
    return this.connectionState;
  }

  /**
   * Returns true if connected to a voice channel.
   */
  public isConnected(): boolean {
    return (
      this.connectionState === VoiceConnectionState.CONNECTED ||
      this.connectionState === VoiceConnectionState.RECORDING
    );
  }

  /**
   * Returns true if currently recording.
   */
  public isRecording(): boolean {
    return this.connectionState === VoiceConnectionState.RECORDING;
  }

  /**
   * Registers an event listener.
   *
   * @param event - Event type to listen for
   * @param listener - Callback function
   * @returns Unsubscribe function
   */
  public on<T extends VoiceEventType>(
    event: T,
    listener: VoiceEventListener<T>
  ): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }

    const listeners = this.eventListeners.get(event)!;
    listeners.add(listener as VoiceEventListener<VoiceEventType>);

    return () => {
      listeners.delete(listener as VoiceEventListener<VoiceEventType>);
    };
  }

  /**
   * Removes an event listener.
   *
   * @param event - Event type
   * @param listener - Callback function to remove
   */
  public off<T extends VoiceEventType>(
    event: T,
    listener: VoiceEventListener<T>
  ): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.delete(listener as VoiceEventListener<VoiceEventType>);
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
  public async destroy(): Promise<void> {
    await this.disconnect();
    this.removeAllListeners();
  }

  private getAgoraRTC(): IAgoraRTC {
    if (typeof window === 'undefined' || !window.AgoraRTC) {
      throw new Error(
        'Agora RTC SDK not loaded. Load the SDK before using VoiceClient: ' +
        'https://download.agora.io/sdk/release/AgoraRTC_N-4.20.0.js'
      );
    }
    return window.AgoraRTC;
  }

  private setupAgoraEventListeners(): void {
    if (!this.agoraClient) {
      return;
    }

    this.agoraClient.on('user-published', async (user: unknown, mediaType: unknown) => {
      const remoteUser = user as IAgoraRTCRemoteUser;
      const type = mediaType as 'audio' | 'video';

      if (type === 'audio' && this.agoraClient) {
        try {
          await this.agoraClient.subscribe(remoteUser, type);

          if (remoteUser.audioTrack) {
            remoteUser.audioTrack.play();
            this.emit('remoteAudioStarted', { user: { uid: remoteUser.uid } });
          }
        } catch (error) {
          this.emit('error', error instanceof Error ? error : new Error(String(error)));
        }
      }
    });

    this.agoraClient.on('user-unpublished', (user: unknown, mediaType: unknown) => {
      const remoteUser = user as IAgoraRTCRemoteUser;
      const type = mediaType as 'audio' | 'video';

      if (type === 'audio') {
        this.emit('remoteAudioStopped', { user: { uid: remoteUser.uid } });
      }
    });

    this.agoraClient.on('connection-state-changed', (curState: unknown, prevState: unknown) => {
      this.emit('connectionStateChanged', {
        current: String(curState),
        previous: String(prevState),
      });

      if (curState === 'DISCONNECTED' && this.connectionState !== VoiceConnectionState.DISCONNECTED) {
        this.updateState(VoiceConnectionState.DISCONNECTED);
        this.emit('disconnected', undefined as void);
      }
    });
  }

  private async verifyMicrophoneAccess(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioTracks = stream.getAudioTracks();

      if (audioTracks.length === 0) {
        stream.getTracks().forEach(track => track.stop());
        return false;
      }

      const hasEnabledTrack = audioTracks.some(
        track => track.enabled && track.readyState === 'live'
      );

      stream.getTracks().forEach(track => track.stop());
      return hasEnabledTrack;
    } catch {
      return false;
    }
  }

  private updateState(state: VoiceConnectionState): void {
    this.connectionState = state;
  }

  private emit<T extends VoiceEventType>(event: T, payload: VoiceEventMap[T]): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(listener => {
        try {
          (listener as VoiceEventListener<T>)(payload);
        } catch (error) {
          console.error(`Error in voice event listener for ${event}:`, error);
        }
      });
    }
  }
}
