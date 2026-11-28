const sendSuccess = (res, statusCode = 200, message = 'Success', data = null, pagination = undefined) => {
  const body = { success: true, message, data };
  if (pagination) body.pagination = pagination;
  return res.status(statusCode).json(body);
};

const sendPaginatedSuccess = (res, statusCode = 200, message = 'Success', data = [], pagination = {}) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    pagination: {
      total: pagination.total || 0,
      page: pagination.page || 1,
      pages: pagination.pages || 1,
      limit: pagination.limit || 12,
    },
  });
};

const sendError = (res, statusCode = 500, message = 'Internal Server Error', errors = null) => {
  return res.status(statusCode).json({
    success: false,
    message,
    errors,
  });
};

module.exports = { sendSuccess, sendPaginatedSuccess, sendError };
