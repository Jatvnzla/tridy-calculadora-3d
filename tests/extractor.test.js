import test from 'node:test';
import assert from 'node:assert/strict';
import { validateModelUrl } from '../src/js/extractCore.js';

const blocked = [
  'http://localhost/',
  'http://127.0.0.1/',
  'http://169.254.169.254/latest/meta-data/',
  'http://10.0.0.5/',
  'http://192.168.1.1/',
  'http://172.16.0.1/',
  'http://100.64.0.1/',
  'http://[::1]/',
  'http://[::]/',
  'http://[::ffff:127.0.0.1]/',
  'http://[fe80::1]/',
  'http://[fd00::1]/',
  'http://[fc00::1]/',
  'http://[ff02::1]/',
  'http://2130706433/',
  'http://0x7f000001/',
  'http://metadata.google.internal/',
  'http://servidor-interno/',
  'ftp://github.com/file',
  'file:///etc/passwd',
  'https://user:pass@example.com/',
  'https://example.com:8080/',
];

for (const url of blocked) {
  test(`validateModelUrl bloquea ${url}`, () => {
    assert.throws(() => validateModelUrl(url));
  });
}

const allowed = [
  'https://makerworld.com/en/models/123456',
  'https://www.printables.com/model/123456',
  'https://example.com/modelo',
  'https://cdn.example.com:443/pagina',
  'http://example.com:80/pagina',
];

for (const url of allowed) {
  test(`validateModelUrl permite ${url}`, () => {
    assert.doesNotThrow(() => validateModelUrl(url));
  });
}
