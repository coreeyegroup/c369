/** The repository or release root: the nearest parent folder holding VERSION. */
export declare function findRoot(start?: string): string;
export interface Config {
    env: string;
    host: string;
    port: number;
    databaseUrl: string;
    migrationsDir: string;
    version: string;
    commit: string;
}
export declare function loadConfig(overrides?: Partial<Config>): Config;
export declare const CONFIG: unique symbol;
