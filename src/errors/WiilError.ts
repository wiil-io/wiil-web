/**
 * @fileoverview Custom error classes for WIIL Web SDK.
 * @module errors/WiilError
 */

/**
 * Base error class for all WIIL SDK errors.
 */
export class WiilError extends Error {
  public readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = 'WiilError';
    this.details = details;
    Object.setPrototypeOf(this, WiilError.prototype);
  }
}

/**
 * Error thrown when an API request fails.
 */
export class WiilAPIError extends WiilError {
  public readonly statusCode?: number;
  public readonly code?: string;

  constructor(
    message: string,
    statusCode?: number,
    code?: string,
    details?: unknown
  ) {
    super(message, details);
    this.name = 'WiilAPIError';
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, WiilAPIError.prototype);
  }
}

/**
 * Error thrown when request or response validation fails.
 */
export class WiilValidationError extends WiilError {
  constructor(message: string, details?: unknown) {
    super(message, details);
    this.name = 'WiilValidationError';
    Object.setPrototypeOf(this, WiilValidationError.prototype);
  }
}

/**
 * Error thrown when network communication fails.
 */
export class WiilNetworkError extends WiilError {
  constructor(message: string, details?: unknown) {
    super(message, details);
    this.name = 'WiilNetworkError';
    Object.setPrototypeOf(this, WiilNetworkError.prototype);
  }
}
