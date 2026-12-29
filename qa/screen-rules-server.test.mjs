// The runner that serves the build must never read outside it, and a missing
// path must not stream a symlinked 404 page from outside either.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serveDist } from './screen-rules-site.mjs';

const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-rules-outside-'));
fs.writeFileSync(path.join(outside, 'secret.txt'), 'OUTSIDE THE BUILD');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-rules-root-'));
fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>inside</title><p>inside</p>');
fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'link.txt'));
fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, '404.html'));

const server = await serveDist(root, 0);
const port = server.address().port;

const get = (requestPath) => new Promise((resolve, reject) => {
  const request = http.request({ host: '127.0.0.1', port, path: requestPath }, (response) => {
    let body = '';
    response.on('data', (chunk) => { body += chunk; });
    response.on('end', () => resolve({ status: response.statusCode, body }));
  });
  request.on('error', reject);
  request.end();
});

test.after(() => {
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

test('a symlink inside the build pointing outside it is not served', async () => {
  const response = await get('/link.txt');
  assert.equal(response.status, 404);
  assert.ok(!response.body.includes('OUTSIDE THE BUILD'));
});

test('a symlinked 404 page is not streamed from outside the build', async () => {
  const response = await get('/no-such-page');
  assert.equal(response.status, 404);
  assert.ok(!response.body.includes('OUTSIDE THE BUILD'));
});
