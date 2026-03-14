/**
 * @fileoverview Type definitions for WIIL Web SDK client configuration.
 * @module client/types
 */

/**
 * Configuration options for the WIIL Web SDK client.
 */
export interface WiilWebClientConfig {
  /**
   * Base URL for the OTT API.
   *
   * @defaultValue 'https://ott.wiil.io'
   */
  baseUrl?: string;

  /**
   * Request timeout in milliseconds.
   *
   * @defaultValue 10000 (10 seconds)
   */
  timeout?: number;
}

/**
 * Standard API response wrapper.
 */
export interface APIResponse<T> {
  success: boolean;
  data: T;
  metadata?: {
    timestamp: number;
    version: string;
  };
}

/**
 * Error response from the API.
 */
export interface APIErrorResponse {
  success: false;
  status: number;
  code: string;
  message: string;
  meta?: Record<string, unknown>;
  timestamp: string;
}
