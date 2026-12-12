import type { Response } from 'express';
import type { Health, Readiness } from '@c369/contracts';
import { Config } from '../config';
import { DatabaseService } from '../db/database.service';
export declare class HealthController {
    private readonly cfg;
    private readonly db;
    private readonly started;
    constructor(cfg: Config, db: DatabaseService);
    health(): Health;
    ready(res: Response): Promise<Readiness>;
}
