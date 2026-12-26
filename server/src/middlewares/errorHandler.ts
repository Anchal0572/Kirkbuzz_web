import { Request, Response, NextFunction } from 'express';

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Route not found' });
}

export function errorHandler(
  err: HttpError,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err.type === 'entity.parse.failed' || err.status === 400) {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }
  if (err.type === 'entity.too.large' || err.status === 413) {
    res.status(413).json({ error: 'Payload too large' });
    return;
  }
  console.error('[server error]', err.message);
  res.status(500).json({ error: 'Internal server error' });
}
