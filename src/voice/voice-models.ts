/**
 * @fileoverview Types and schemas for voice client operations.
 * @module voice/voice-models
 */

import z from 'zod';

/**
 * Voice connection states.
 */
export const VoiceConnectionState = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECORDING: 'recording',
  ERROR: 'error',
} as const;

export type VoiceConnectionState = (typeof VoiceConnectionState)[keyof typeof VoiceConnectionState];

/**
 * Agora client configuration options.
 */
export const VoiceClientOptionsSchema = z.object({
  codec: z.enum(['h264', 'vp8', 'vp9', 'av1']).default('h264'),
  mode: z.enum(['rtc', 'live']).default('rtc'),
});

export type VoiceClientOptions = z.infer<typeof VoiceClientOptionsSchema>;

/**
 * Voice connection configuration from server.
 */
export const VoiceConnectionConfigSchema = z.object({
  appId: z.string().min(1),
  channelName: z.string().min(1),
  token: z.string().min(1),
  userId: z.union([z.string(), z.number()]),
});

export type VoiceConnectionConfig = z.infer<typeof VoiceConnectionConfigSchema>;

/**
 * Remote user info for audio events.
 */
export interface VoiceRemoteUser {
  uid: string | number;
}

/**
 * Voice event types.
 */
export type VoiceEventType =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'recordingStarted'
  | 'recordingStopped'
  | 'remoteAudioStarted'
  | 'remoteAudioStopped'
  | 'connectionStateChanged'
  | 'error';

/**
 * Voice event payloads.
 */
export interface VoiceEventMap {
  connecting: void;
  connected: void;
  disconnected: void;
  recordingStarted: void;
  recordingStopped: void;
  remoteAudioStarted: { user: VoiceRemoteUser };
  remoteAudioStopped: { user: VoiceRemoteUser };
  connectionStateChanged: { current: string; previous: string };
  error: Error;
}

/**
 * Voice event listener callback type.
 */
export type VoiceEventListener<T extends VoiceEventType> = (
  payload: VoiceEventMap[T]
) => void;

/**
 * Agora RTC client interface (subset of AgoraRTC types).
 * Defines the expected shape of the Agora client for type safety.
 */
export interface IAgoraRTCClient {
  connectionState: string;
  join(
    appId: string,
    channel: string,
    token: string | null,
    uid?: string | number | null
  ): Promise<string | number>;
  leave(): Promise<void>;
  publish(tracks: IAgoraRTCLocalTrack[]): Promise<void>;
  unpublish(tracks?: IAgoraRTCLocalTrack[]): Promise<void>;
  subscribe(user: IAgoraRTCRemoteUser, mediaType: 'audio' | 'video'): Promise<void>;
  on(event: string, callback: (...args: unknown[]) => void): void;
  off(event: string, callback: (...args: unknown[]) => void): void;
}

/**
 * Agora local track interface.
 */
export interface IAgoraRTCLocalTrack {
  close(): void;
  isPlaying?: boolean;
}

/**
 * Agora remote user interface.
 */
export interface IAgoraRTCRemoteUser {
  uid: string | number;
  audioTrack?: IAgoraRTCRemoteAudioTrack;
}

/**
 * Agora remote audio track interface.
 */
export interface IAgoraRTCRemoteAudioTrack {
  play(): void;
  stop(): void;
}

/**
 * Agora RTC SDK factory interface.
 */
export interface IAgoraRTC {
  createClient(config: { mode: string; codec: string }): IAgoraRTCClient;
  createMicrophoneAudioTrack(): Promise<IAgoraRTCLocalTrack>;
}

/**
 * Global AgoraRTC reference type.
 */
declare global {
  interface Window {
    AgoraRTC?: IAgoraRTC;
  }
}
