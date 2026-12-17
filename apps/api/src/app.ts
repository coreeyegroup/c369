/**
 * Builds the Nest application (shared by main.ts and the tests).
 * Must never: start listening by itself; the caller decides host and port.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { Config } from './config';

/**
 * Photo uploads arrive as the raw image bytes (POST …/media, and 0.18.0 POST /api/admin/site-media, with an image/*
 * Content-Type). JSON routes are untouched.
 * One byte over the limit stops reading and answers 413, so a large upload never fills memory.
 */
function rawImageBody(limit: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST' || !/^\/api\/admin\/(tours\/[^/]+\/media|site-media)$/.test(req.path) || !/^image\//i.test(req.header('content-type') ?? '')) return next();
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    req.on('data', (c: Buffer) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        res.status(413).json({ statusCode: 413, message: `The photo is larger than ${Math.round(limit / 1048576)} MB. Save it smaller and try again.` });
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      (req as Request & { body: unknown }).body = Buffer.concat(chunks);
      next();
    });
    req.on('error', (e) => {
      if (!done) {
        done = true;
        next(e);
      }
    });
  };
}

export async function createApp(cfg: Config): Promise<INestApplication> {
  // rawBody (0.23.0): payment provider events are verified over the exact bytes received (req.rawBody).
  const app = await NestFactory.create(AppModule.register(cfg), { logger: ['error', 'warn', 'log'], rawBody: true });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  http.set('trust proxy', 'loopback'); // Caddy runs on the same host
  http.use(rawImageBody(cfg.mediaMaxBytes));
  return app;
}
