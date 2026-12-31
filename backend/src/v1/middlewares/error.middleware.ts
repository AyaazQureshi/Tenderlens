import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { AppError } from '../../utils/errors';

export const errorMiddleware = (
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
) => {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ success: false, message: err.message });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File is too large. The maximum size is 10 MB.'
        : err.code === 'LIMIT_UNEXPECTED_FILE'
          ? 'Unexpected upload field. Send the PDF in the "file" field.'
          : `Upload error: ${err.message}`;
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message });
  }

  if (err instanceof ZodError) {
    const message = err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
    return res.status(400).json({ success: false, message });
  }

  // http-errors compatibility
  const httpErr = err as { status?: number; message?: string };
  if (httpErr.status) {
    return res
      .status(httpErr.status)
      .json({ success: false, message: httpErr.message ?? 'An error occurred.' });
  }

  console.error('[Unhandled Error]', err);
  return res.status(500).json({ success: false, message: 'Internal server error.' });
};
