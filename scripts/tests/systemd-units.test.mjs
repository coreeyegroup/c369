// Why: guards the systemd units the deploy installs, so a clean restart is never logged as a failure again (0.8.1).
// Never: starts, stops or installs anything; it only reads the unit files in the repository.
// Used by: npm run test:scripts (CI and agents).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const unit = (name) => readFileSync(new URL(`../../deploy/systemd/${name}`, import.meta.url), 'utf8');

describe('systemd units', () => {
  it('treats the web exit on SIGTERM (143) as a clean stop', () => {
    assert.match(unit('c369-web.service'), /^SuccessExitStatus=143 SIGTERM$/m);
  });
  it('gives the API a writable folder for uploaded photos (0.9.0)', () => {
    const api = unit('c369-api.service');
    assert.match(api, /^StateDirectory=c369$/m);
    assert.match(api, /^Environment=MEDIA_DIR=\/var\/lib\/c369\/media$/m);
  });
  it('still restarts both services after a real crash', () => {
    for (const name of ['c369-web.service', 'c369-api.service']) {
      assert.match(unit(name), /^Restart=on-failure$/m, name);
    }
  });
  it('runs the backup every night as the app user, from the live release (0.29.0)', () => {
    assert.match(unit('c369-backup.timer'), /^OnCalendar=\*-\*-\* 03:00:00 Asia\/Kolkata$/m);
    assert.match(unit('c369-backup.service'), /^ExecStart=\/bin\/bash __HOME__\/current\/scripts\/server-backup.sh nightly$/m);
    assert.match(unit('c369-backup.service'), /^User=__APP_USER__$/m);
  });
});
