/**
 * @fileoverview Types for OTT service operations and websocket messaging.
 * @module services/ott/ott-models
 */

import z from 'zod';

/**
 * Contact information passed to OTT service config endpoints.
 */
export const OttContactInfoSchema = z.object({
  email: z.email().optional(),
  phone: z.string().optional(),
});

/**
 * Voice configuration returned from commission-service-agent endpoint.
 *
 * @remarks
 * Property names match the external OTT API response contract.
 */
export const OttVoiceConfigSchema = z.looseObject({
  sdrtn_id: z.string(),
  channel_identifier: z.string(),
  channel_token: z.string(),
  platform_user_id: z.union([z.string(), z.number()]),
});

/**
 * Chat configuration needed to bootstrap websocket connectivity.
 */
export const OttChatConfigSchema = z.looseObject({
  connection_url: z.url(),
  channel_token: z.string(),
  channel_identifier: z.string(),
});

/**
 * Input payload for getting voice configuration.
 */
export const OttGetVoiceConfigRequestSchema = z.object({
  configId: z.string().min(1),
  routeService: z.string().optional(),
  contact: OttContactInfoSchema.optional(),
  widgetVersion: z.string().optional(),
  origin: z.string().optional(),
});

/**
 * Input payload for getting chat configuration.
 */
export const OttGetChatConfigRequestSchema = z.object({
  configId: z.string().min(1),
  routeService: z.string().optional(),
  contact: OttContactInfoSchema.optional(),
  widgetVersion: z.string().optional(),
  origin: z.string().optional(),
});

/**
 * Websocket connection input for OTT chat.
 */
export const OttWebSocketConnectionConfigSchema = z.object({
  connectionUrl: z.url(),
  channelToken: z.string().min(1),
  configId: z.string().min(1),
  origin: z.string().optional(),
});

/**
 * Websocket runtime options.
 */
export const OttWebSocketClientOptionsSchema = z.object({
  heartbeatIntervalMs: z.number().int().positive().optional(),
});

/**
 * Generic incoming websocket message.
 */
export const OttIncomingMessageBaseSchema = z.looseObject({
  type: z.string(),
});

export const OttConnectionEstablishedMessageSchema = z.looseObject({
  type: z.literal('connection_established'),
});

export const OttThinkingStartedMessageSchema = z.looseObject({
  type: z.literal('thinking_started'),
});

export const OttProcessingStartedMessageSchema = z.looseObject({
  type: z.literal('processing_started'),
});

export const OttAssistantChunkMessageSchema = z.looseObject({
  type: z.literal('assistant_chunk'),
  content: z.string().optional(),
  conversation_id: z.string().optional(),
  timestamp: z.number().optional(),
  iso_timestamp: z.string().optional(),
  stream_id: z.string().nullable().optional(),
});

export const OttAssistantCompleteMessageSchema = z.looseObject({
  type: z.literal('assistant_complete'),
  content: z.string().nullable().optional(),
  conversation_id: z.string().optional(),
  timestamp: z.number().optional(),
  iso_timestamp: z.string().optional(),
  turnComplete: z.boolean().optional(),
});

export const OttPongMessageSchema = z.looseObject({
  type: z.literal('pong'),
});

export const OttErrorMessageSchema = z.looseObject({
  type: z.literal('error'),
  data: z.unknown().optional(),
});

export const OttUnknownMessageSchema = OttIncomingMessageBaseSchema;

export const OttIncomingMessageSchema = z.union([
  OttConnectionEstablishedMessageSchema,
  OttThinkingStartedMessageSchema,
  OttProcessingStartedMessageSchema,
  OttAssistantChunkMessageSchema,
  OttAssistantCompleteMessageSchema,
  OttPongMessageSchema,
  OttErrorMessageSchema,
  OttUnknownMessageSchema,
]);

/**
 * Outgoing user message payload for OTT chat websocket.
 */
export const OttUserMessagePayloadSchema = z.object({
  type: z.literal('user_message'),
  content: z.string(),
  conversation_id: z.string(),
  timestamp: z.number(),
});

/**
 * Outgoing typing indicator payload for OTT chat websocket.
 */
export const OttTypingMessagePayloadSchema = z.object({
  type: z.literal('typing'),
  data: z.object({
    isTyping: z.boolean(),
    configId: z.string(),
  }),
});

/**
 * Outgoing heartbeat ping payload.
 */
export const OttPingMessagePayloadSchema = z.object({
  type: z.literal('ping'),
});

/**
 * Union of supported outgoing websocket payloads.
 */
export const OttOutgoingMessageSchema = z.union([
  OttUserMessagePayloadSchema,
  OttTypingMessagePayloadSchema,
  OttPingMessagePayloadSchema,
]);

export type OttContactInfo = z.infer<typeof OttContactInfoSchema>;
export type OttVoiceConfig = z.infer<typeof OttVoiceConfigSchema>;
export type OttChatConfig = z.infer<typeof OttChatConfigSchema>;
export type OttGetVoiceConfigRequest = z.infer<typeof OttGetVoiceConfigRequestSchema>;
export type OttGetChatConfigRequest = z.infer<typeof OttGetChatConfigRequestSchema>;
export type OttWebSocketConnectionConfig = z.infer<typeof OttWebSocketConnectionConfigSchema>;
export type OttWebSocketClientOptions = z.infer<typeof OttWebSocketClientOptionsSchema>;
export type OttIncomingMessageBase = z.infer<typeof OttIncomingMessageBaseSchema>;
export type OttConnectionEstablishedMessage = z.infer<typeof OttConnectionEstablishedMessageSchema>;
export type OttThinkingStartedMessage = z.infer<typeof OttThinkingStartedMessageSchema>;
export type OttProcessingStartedMessage = z.infer<typeof OttProcessingStartedMessageSchema>;
export type OttAssistantChunkMessage = z.infer<typeof OttAssistantChunkMessageSchema>;
export type OttAssistantCompleteMessage = z.infer<typeof OttAssistantCompleteMessageSchema>;
export type OttPongMessage = z.infer<typeof OttPongMessageSchema>;
export type OttErrorMessage = z.infer<typeof OttErrorMessageSchema>;
export type OttUnknownMessage = z.infer<typeof OttUnknownMessageSchema>;
export type OttIncomingMessage = z.infer<typeof OttIncomingMessageSchema>;
export type OttUserMessagePayload = z.infer<typeof OttUserMessagePayloadSchema>;
export type OttTypingMessagePayload = z.infer<typeof OttTypingMessagePayloadSchema>;
export type OttPingMessagePayload = z.infer<typeof OttPingMessagePayloadSchema>;
export type OttOutgoingMessage = z.infer<typeof OttOutgoingMessageSchema>;

/**
 * Listener callback for parsed OTT websocket messages.
 */
export type OttMessageListener = (message: OttIncomingMessage) => void;

/**
 * Listener callback for websocket lifecycle errors.
 */
export type OttErrorListener = (error: Error) => void;

/**
 * Listener callback for websocket close events.
 */
export type OttCloseListener = (event: CloseEvent) => void;
