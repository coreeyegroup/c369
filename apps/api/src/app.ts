/**
 * Builds the Nest application (shared by main.ts and the tests).
 * Must never: start listening by itself; the caller decides host and port.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Config } from './config';

export async function createApp(cfg: Config): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(cfg), { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  http.set('trust proxy', 'loopback'); // Caddy runs on the same host
  return app;
}
