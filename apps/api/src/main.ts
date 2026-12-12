/**
 * API entry point (systemd unit c369-api runs `node apps/api/dist/main.js`).
 * Must never: listen on a public interface by default; Caddy is the only public entry.
 */
import { createApp } from './app';
import { loadConfig } from './config';

async function main(): Promise<void> {
  const cfg = loadConfig();
  const app = await createApp(cfg);
  await app.listen(cfg.port, cfg.host);
  console.log(JSON.stringify({ level: 'info', msg: 'c369-api listening', host: cfg.host, port: cfg.port, version: cfg.version, commit: cfg.commit, env: cfg.env }));
}

main().catch((err) => {
  console.error(JSON.stringify({ level: 'fatal', msg: 'c369-api failed to start', error: (err as Error).message }));
  process.exit(1);
});
