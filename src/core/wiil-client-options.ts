/**
 * @fileoverview Configuration schemas for WiilClient.
 * @module core/wiil-client-options
 */

import z from 'zod';

/**
 * Internal API base URL. Not configurable by clients.
 */
export const WIIL_API_BASE_URL = 'https://ott.wiil.io';

export enum RouteService {
  NA='north-america',
  EU='europe',
}

/**
 * Contact information for user identification.
 */
export const ContactInfoSchema = z.object({
  email: z.email().optional(),
  phone: z.string().optional(),
});

export type ContactInfo = z.infer<typeof ContactInfoSchema>;

/**
 * WiilClient initialization options.
 */
export const WiilClientOptionsSchema = z.object({
  /**
   * Configuration ID for the WIIL service.
   */
  configId: z.string().min(1),

  /**
   * Route service prefix for API paths.
   */
  routeService: z.enum(RouteService),

  /**
   * Enable debug logging.
   * @default false
   */
  debug: z.boolean().default(false),
});

export type WiilClientOptions = z.input<typeof WiilClientOptionsSchema>;
export type WiilClientOptionsResolved = z.output<typeof WiilClientOptionsSchema>;

/**
 * Connection states for chat and voice.
 */
export const ConnectionState = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  ERROR: 'error',
} as const;

export type ConnectionState = (typeof ConnectionState)[keyof typeof ConnectionState];

/**
 * Combined connection states for the client.
 */
export interface ConnectionStates {
  chat: ConnectionState;
  voice: ConnectionState;
}
