/**
 * @fileoverview OTT service operations.
 * @module services/ott/ott-service
 */

import { HttpClient } from '../../client/HttpClient';
import { WiilValidationError } from '../../errors/WiilError';
import { OttWebSocketClient } from './ott-websocket-client';
import {
  OttChatConfig,
  OttChatConfigSchema,
  OttGetChatConfigRequest,
  OttGetChatConfigRequestSchema,
  OttGetVoiceConfigRequest,
  OttGetVoiceConfigRequestSchema,
  OttVoiceConfig,
  OttVoiceConfigSchema,
  OttWebSocketClientOptions,
  OttWebSocketClientOptionsSchema,
  OttWebSocketConnectionConfig,
  OttWebSocketConnectionConfigSchema,
} from './ott-models';

const VOICE_CONFIG_PATH = 'commission-service-agent';
const CHAT_CONFIG_PATH = 'chat-service-config';
const DEFAULT_WIDGET_VERSION = '1.0.0';

/**
 * Service class for OTT voice/chat connection setup.
 */
export class OttService {
  private readonly http: HttpClient;

  /**
   * Creates a new OttService instance.
   *
   * @param http - HTTP client for API communication
   */
  constructor(http: HttpClient) {
    this.http = http;
  }

  /**
   * Fetches voice configuration by config id.
   */
  public async getVoiceConfig(request: OttGetVoiceConfigRequest): Promise<OttVoiceConfig> {
    const requestParse = OttGetVoiceConfigRequestSchema.safeParse(request);
    if (!requestParse.success) {
      throw new WiilValidationError(
        'Invalid OTT voice config request payload.',
        requestParse.error.issues
      );
    }

    const validatedRequest = requestParse.data;
    const path = this.buildConfigPath(VOICE_CONFIG_PATH, validatedRequest);

    const headers = this.buildHeaders(validatedRequest);
    const response = await this.http.get<OttVoiceConfig>(path, { headers });

    const responseParse = OttVoiceConfigSchema.safeParse(response);
    if (!responseParse.success) {
      throw new WiilValidationError(
        'Invalid OTT voice config response payload.',
        responseParse.error.issues
      );
    }

    return responseParse.data;
  }

  /**
   * Fetches chat configuration by config id.
   */
  public async getChatConfig(request: OttGetChatConfigRequest): Promise<OttChatConfig> {
    const requestParse = OttGetChatConfigRequestSchema.safeParse(request);
    if (!requestParse.success) {
      throw new WiilValidationError(
        'Invalid OTT chat config request payload.',
        requestParse.error.issues
      );
    }

    const validatedRequest = requestParse.data;
    const path = this.buildConfigPath(CHAT_CONFIG_PATH, validatedRequest);

    const headers = this.buildHeaders(validatedRequest);
    const response = await this.http.get<OttChatConfig>(path, { headers });

    const responseParse = OttChatConfigSchema.safeParse(response);
    if (!responseParse.success) {
      throw new WiilValidationError(
        'Invalid OTT chat config response payload.',
        responseParse.error.issues
      );
    }

    return responseParse.data;
  }

  /**
   * Creates a typed websocket client for caller-managed message subscriptions.
   */
  public createWebSocketClient(
    config: OttWebSocketConnectionConfig,
    options?: OttWebSocketClientOptions
  ): OttWebSocketClient {
    const configParse = OttWebSocketConnectionConfigSchema.safeParse(config);
    if (!configParse.success) {
      throw new WiilValidationError(
        'Invalid OTT websocket connection config.',
        configParse.error.issues
      );
    }

    const optionsParse = OttWebSocketClientOptionsSchema.safeParse(options ?? {});
    if (!optionsParse.success) {
      throw new WiilValidationError(
        'Invalid OTT websocket client options.',
        optionsParse.error.issues
      );
    }

    return new OttWebSocketClient(configParse.data, optionsParse.data);
  }

  private buildConfigPath(
    endpoint: string,
    request: OttGetVoiceConfigRequest | OttGetChatConfigRequest
  ): string {
    const routeService = request.routeService?.replace(/^\/+|\/+$/g, '') ?? '';
    const encodedConfigId = encodeURIComponent(request.configId);
    const basePath = routeService.length > 0
      ? `/${routeService}/${endpoint}/${encodedConfigId}`
      : `/${endpoint}/${encodedConfigId}`;

    const queryParams = new URLSearchParams();

    if (request.contact?.email) {
      queryParams.set('email', request.contact.email);
    }

    if (request.contact?.phone) {
      queryParams.set('phone', request.contact.phone);
    }

    return queryParams.toString().length > 0
      ? `${basePath}?${queryParams.toString()}`
      : basePath;
  }

  private buildHeaders(
    request: OttGetVoiceConfigRequest | OttGetChatConfigRequest
  ): Record<string, string> {
    const headers: Record<string, string> = {
      'X-Widget-Version': request.widgetVersion ?? DEFAULT_WIDGET_VERSION,
    };

    if (request.origin) {
      headers['X-Origin'] = request.origin;
    }

    return headers;
  }
}
