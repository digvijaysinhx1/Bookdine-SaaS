export default (err, req, res, next) => {
  const statusCode = err.statusCode || (err.type === "entity.too.large" ? 413 : err.type === "entity.parse.failed" ? 400 : 500);
  const isOperational = statusCode < 500;

  if (!isOperational || req.originalUrl.split("?", 1)[0].endsWith("/manage/otp")) {
    console.error(JSON.stringify({ event: "request_error", request_id: req.requestId, method: req.method, path: req.originalUrl.split("?", 1)[0], status: statusCode, code: err.code || "INTERNAL_SERVER_ERROR", error_name: err.name || "Error", error_message: String(err.message || "Unknown error").slice(0, 500) }));
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code: err.code || (isOperational ? "REQUEST_FAILED" : "INTERNAL_SERVER_ERROR"),
      message: isOperational
        ? (err.type === "entity.too.large" ? "Request body is too large" : err.type === "entity.parse.failed" ? "Request body contains invalid JSON" : err.message)
        : "Internal Server Error",
    },
    request_id: req.requestId,
  });
};
