/**
 * Builds the Nest application (shared by main.ts and the tests).
 * Must never: start listening by itself; the caller decides host and port.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Config } from './config';
export declare function createApp(cfg: Config): Promise<INestApplication>;
