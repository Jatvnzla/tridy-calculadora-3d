import test from 'node:test';
import assert from 'node:assert/strict';
import { safeExternalUrl } from '../src/lib/browser.js';

test('safeExternalUrl permite solo enlaces http/https válidos', () => {
  assert.equal(safeExternalUrl('https://makerworld.com/en/models/123456'), 'https://makerworld.com/en/models/123456');
  assert.equal(safeExternalUrl(' http://printables.com/model/1 '), 'http://printables.com/model/1');
  assert.equal(safeExternalUrl('https://example.com/a b'), 'https://example.com/a%20b');
});

test('safeExternalUrl rechaza esquemas peligrosos y valores vacíos', () => {
  for (const value of ['', null, undefined, '   ', 'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd', 'no-es-url']) {
    assert.equal(safeExternalUrl(value), '');
  }
});
