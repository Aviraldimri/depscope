// Error with an HTTP status code. Throw it from any controller:
//   throw new ApiError(404, 'Application not found');
class ApiError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.details = details; // optional, e.g. a list of field errors
  }
}

module.exports = ApiError;
