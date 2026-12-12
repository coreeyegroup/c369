"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * API entry point (systemd unit c369-api runs `node apps/api/dist/main.js`).
 * Must never: listen on a public interface by default; Caddy is the only public entry.
 */
const app_1 = require("./app");
const config_1 = require("./config");
async function main() {
    const cfg = (0, config_1.loadConfig)();
    const app = await (0, app_1.createApp)(cfg);
    await app.listen(cfg.port, cfg.host);
    console.log(JSON.stringify({ level: 'info', msg: 'c369-api listening', host: cfg.host, port: cfg.port, version: cfg.version, commit: cfg.commit, env: cfg.env }));
}
main().catch((err) => {
    console.error(JSON.stringify({ level: 'fatal', msg: 'c369-api failed to start', error: err.message }));
    process.exit(1);
});
//# sourceMappingURL=main.js.map