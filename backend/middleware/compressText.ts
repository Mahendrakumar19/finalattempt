/**
 * Sends JSON and other text answers compressed. One day of current affairs is 100–600 KB and the list of editions over
 * 1 MB, which took a slow connection many seconds; compressed they are four to five times smaller.
 * It works inside res.send, so the answer still goes out at once and code that checks res.headersSent stays right.
 * Files sent as a Buffer or from disk (PDF, pictures) are compressed formats already and pass through unchanged.
 */
import zlib from 'zlib';
import { NextFunction, Request, Response } from 'express';

const SMALLEST = 1024; // below this a smaller answer saves no time

export function compressText(req: Request, res: Response, next: NextFunction): void {
  const send = res.send.bind(res);
  res.send = (body?: any) => {
    if (typeof body !== 'string' || res.headersSent || res.getHeader('Content-Encoding')) return send(body);
    res.vary('Accept-Encoding');
    const how = Buffer.byteLength(body) < SMALLEST ? false : req.acceptsEncodings(['br', 'gzip', 'identity']);
    if (how !== 'br' && how !== 'gzip') return send(body);
    // Express gives text this type by itself, but not a Buffer
    if (!res.getHeader('Content-Type')) res.type('html');
    const raw = Buffer.from(body, 'utf8');
    const small = how === 'br'
      ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
      : zlib.gzipSync(raw, { level: 4 });
    res.setHeader('Content-Encoding', how);
    return send(small);
  };
  next();
}
