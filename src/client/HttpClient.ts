/**
 * @fileoverview HTTP client for browser-based API requests using native fetch.
 * @module client/HttpClient
 */

import { ZodType } from 'zod';
import {
  WiilAPIError,
  WiilNetworkError,
  WiilValidationError,
} from '../errors/WiilError';
import { WiilWebClientConfig, APIResponse, APIErrorResponse } from './types';

const DEFAULT_BASE_URL = 'https://ott.wiil.io';
const DEFAULT_TIMEOUT = 10000;

/**
 * HTTP client for communicating with the WIIL OTT API using native fetch.
 */
export class HttpClient {
  private readonly baseUrl: string;
  private readonly timeout: number;

  constructor(config?: WiilWebClientConfig) {
    this.baseUrl = config?.baseUrl ?? DEFAULT_BASE_URL;
    this.timeout = config?.timeout ?? DEFAULT_TIMEOUT;
  }

  /**
   * Makes a GET request to the API.
   */
  public async get<T>(
    path: string,
    options?: {
      headers?: Record<string, string>;
    }
  ): Promise<T> {
    const url = this.buildUrl(path);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...options?.headers,
        },
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-cache',
      });

      clearTimeout(timeoutId);
      return this.handleResponse<T>(response);
    } catch (error) {
      clearTimeout(timeoutId);
      throw this.handleError(error);
    }
  }

  /**
   * Makes a POST request to the API with request validation.
   */
  public async post<TRequest, TResponse>(
    path: string,
    data: TRequest,
    schema?: ZodType<TRequest>,
    options?: {
      headers?: Record<string, string>;
    }
  ): Promise<TResponse> {
    if (schema) {
      const validation = schema.safeParse(data);
      if (!validation.success) {
        throw new WiilValidationError(
          'Request validation failed',
          validation.error.issues
        );
      }
    }

    const url = this.buildUrl(path);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...options?.headers,
        },
        body: JSON.stringify(data),
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-cache',
      });

      clearTimeout(timeoutId);
      return this.handleResponse<TResponse>(response);
    } catch (error) {
      clearTimeout(timeoutId);
      throw this.handleError(error);
    }
  }

  private buildUrl(path: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.baseUrl}${normalizedPath}`;
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    if (!response.ok) {
      let errorData: APIErrorResponse | undefined;

      try {
        errorData = await response.json();
      } catch {
        // Response body is not JSON
      }

      if (errorData && !errorData.success) {
        throw new WiilAPIError(
          errorData.message || 'Request failed',
          errorData.status || response.status,
          errorData.code || 'API_ERROR',
          errorData.meta
        );
      }

      throw new WiilAPIError(
        `Request failed with status ${response.status}`,
        response.status,
        'UNKNOWN_ERROR'
      );
    }

    const result: APIResponse<T> = await response.json();

    if (!result.success) {
      throw new WiilAPIError(
        'Request failed',
        response.status,
        'REQUEST_FAILED',
        result
      );
    }

    return result.data;
  }

  private handleError(error: unknown): Error {
    if (error instanceof WiilAPIError || error instanceof WiilValidationError) {
      return error;
    }

    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        return new WiilNetworkError('Request timeout', {
          originalError: error.message,
        });
      }

      return new WiilNetworkError(error.message || 'Network error occurred', {
        originalError: error.message,
      });
    }

    return new WiilAPIError(
      'An unknown error occurred',
      undefined,
      'UNKNOWN_ERROR',
      error
    );
  }
}
