import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasPreviewWord} from '../scripts/preview-word.mjs';

test('an unedited PR template does not pass the preview gate', () => {
  assert.equal(hasPreviewWord(readFileSync(new URL('../.github/PULL_REQUEST_TEMPLATE.md', import.meta.url), 'utf8')), false);
});
test('empty, bare and placeholder lines do not pass', () => {
  for (const b of ['', undefined, 'Preview requested by Nick: yes please', 'Preview requested by Nick: "<his words>", 29 Nov 14:28', 'Preview requested by Nick: "", 29 Nov 14:28', 'Preview requested by Nick: "ok", 29 Nov', 'xx Preview requested by Nick: "deploy it", 29 Nov 14:28'])
    assert.equal(hasPreviewWord(b), false, String(b));
});
test('a commented-out word does not pass', () => {
  assert.equal(hasPreviewWord('<!--\nPreview requested by Nick: "deploy it", 29 Nov 14:28\n-->'), false);
});
test('a quoted word with a date passes, with CRLF too', () => {
  assert.equal(hasPreviewWord('Preview: https://x\n\nPreview requested by Nick: "Deploy to preview", 29 Nov 12:19\n'), true);
  assert.equal(hasPreviewWord('a\r\nPreview requested by Nick: "Deploy to preview", 29 Nov 12:19\r\nb'), true);
});
