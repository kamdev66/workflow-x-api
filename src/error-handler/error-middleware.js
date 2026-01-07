const { AppError } = require("./index");

// Centralized Error Handler
const errorMiddleware = (err, req, res, next) => {
  console.log("---- Error Handler Triggered ----");
  console.log(`${req.method} ${req.originalUrl}`);
  console.log("Message:", err.message);

  // If AppError → custom controlled error
  if (err instanceof AppError) {
    console.log("AppError:", err.message);

    return res.status(err.statusCode).json({
      status: "error",
      message: err.message,
      ...(err.details && { details: err.details }),
    });
  }

  // =====================
  // JWT Errors
  // =====================
  if (err.name === "JsonWebTokenError") {
    return res.status(401).json({
      status: "error",
      message: "Invalid token, authentication failed.",
    });
  }

  if (err.name === "TokenExpiredError") {
    return res.status(401).json({
      status: "error",
      message: "Token expired, please login again.",
    });
  }

  // =====================
  // Mongoose Errors
  // =====================

  // Invalid ObjectId
  if (err.name === "CastError") {
    return res.status(400).json({
      status: "error",
      message: `Invalid ${err.path}: ${err.value}`,
    });
  }

  // Validation Errors
  if (err.name === "ValidationError") {
    const errors = Object.values(err.errors).map((e) => e.message);

    return res.status(400).json({
      status: "error",
      message: "Validation failed",
      errors,
    });
  }

  // Duplicate Key
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];

    return res.status(400).json({
      status: "error",
      message: `${field} already exists`,
    });
  }

  // =====================
  // Default Fallback Error
  // =====================
  console.log("Unexpected Error:", err);

  return res.status(500).json({
    status: "error",
    message: "Something went wrong, please try again later.",
  });
};

module.exports = errorMiddleware;
