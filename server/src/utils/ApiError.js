class ApiError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message
   * @param {string[]} errors  field-level validation messages
   * @param {object|string} dataOrStack  extra JSON-safe data for the client (e.g. { orderNumber });
   *                                     a string is treated as a stack trace for backwards compatibility
   */
  constructor(statusCode, message = 'Something went wrong', errors = [], dataOrStack = null) {
    super(message);
    this.statusCode = statusCode;
    this.message = message;
    this.success = false;
    this.errors = errors;
    this.data = dataOrStack && typeof dataOrStack === 'object' ? dataOrStack : null;

    if (typeof dataOrStack === 'string' && dataOrStack) {
      this.stack = dataOrStack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

module.exports = ApiError;
