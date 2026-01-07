class AppError extends Error {
  constructor(message, statusCode, isOperational = true, details) {
    super(message);

    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.details = details;

    Error.captureStackTrace(this);
  }
}

// 404 - Resource Not Found
class NotFoundError extends AppError {
  constructor(message = "Resource not found") {
    super(message, 404);
  }
}

// 400 - Validation Error (Joi/Zod/Mongoose)
class ValidationError extends AppError {
  constructor(message = "Invalid Request Data", details) {
    super(message, 400, true, details);
  }
}

// 401 - Authentication Error
class AuthError extends AppError {
  constructor(message = "Unauthorized Access") {
    super(message, 401);
  }
}

// 403 - Forbidden RBAC / Permission
class ForbiddenError extends AppError {
  constructor(message = "Forbidden Access") {
    super(message, 403);
  }
}

// 409 - Workflow / State Conflict (IMPORTANT FOR ASSIGNMENT)
class ConflictError extends AppError {
  constructor(message = "Request state conflict") {
    super(message, 409);
  }
}

// 500 - Database Error
class DatabaseError extends AppError {
  constructor(message = "Database Error", details) {
    super(message, 500, true, details);
  }
}

// 429 - Rate Limit
class RateLimitError extends AppError {
  constructor(message = "Too Many Requests, please try again later") {
    super(message, 429);
  }
}

module.exports = {
  AppError,
  NotFoundError,
  ValidationError,
  AuthError,
  ForbiddenError,
  ConflictError,
  DatabaseError,
  RateLimitError,
};
