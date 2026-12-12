import { ZodError } from 'zod';

export const errorHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const issues = err.issues || err.errors || [];
    const fieldErrors = issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(400).json({
      success: false,
      error: fieldErrors[0]?.message || 'Validation failed',
      errors: fieldErrors,
    });
  }

  if (err.code === '23505') {
    return res.status(409).json({
      success: false,
      error: 'Duplicate value violates unique constraint',
    });
  }

  if (err.code === '22P02') {
    return res.status(400).json({
      success: false,
      error: 'Invalid input syntax',
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || 'Internal server error';

  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    console.error(err);
  }

  return res.status(statusCode).json({
    success: false,
    error: message,
    ...(err.errors ? { errors: err.errors } : {}),
  });
};

export default errorHandler;
