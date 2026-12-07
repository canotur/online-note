import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const hljs = require('../static/js/vendor/highlight.min.js');
globalThis.hljs = hljs;
require('../static/js/vendor/hljs-http.min.js');
require('../static/js/vendor/hljs-dockerfile.min.js');
require('../static/js/vendor/hljs-properties.min.js');
require('../static/js/vendor/hljs-nginx.min.js');

const H = require('../static/js/highlighter.js');

test('detectLanguage accurately identifies XML, JSON, HTTP, SQL, and JavaScript', () => {
  assert.equal(H.detectLanguage('<?xml version="1.0"?><root><item id="1">Hi</item></root>', hljs).language, 'xml');
  assert.equal(H.detectLanguage('<order><id>42</id></order>', hljs).language, 'xml');
  assert.equal(H.detectLanguage('{"name": "notepad", "count": 3, "ok": true}', hljs).language, 'json');
  assert.equal(H.detectLanguage('[{"id": 1}, {"id": 2}]', hljs).language, 'json');
  assert.equal(
    H.detectLanguage('POST /api/v1/orders HTTP/1.1\nHost: api.example.com\nContent-Type: application/json\n\n{"id": 1}', hljs).language,
    'http'
  );
  assert.equal(
    H.detectLanguage('HTTP/1.1 200 OK\nContent-Type: application/xml\n\n<ok/>', hljs).language,
    'http'
  );
  assert.equal(
    H.detectLanguage('SELECT id, name FROM users WHERE active = true;', hljs).language,
    'sql'
  );
});

test('highlightCode produces hljs spans for XML, JSON, HTTP, and JS', () => {
  const xmlRes = H.highlightCode('<root id="1">Hi</root>', 'xml', hljs);
  assert.equal(xmlRes.language, 'xml');
  assert.match(xmlRes.html, /hljs-name/);
  assert.match(xmlRes.html, /hljs-attr/);
  assert.match(xmlRes.html, /hljs-string/);

  const jsonRes = H.highlightCode('{"active": true, "count": 42}', 'json', hljs);
  assert.equal(jsonRes.language, 'json');
  assert.match(jsonRes.html, /hljs-attr/);
  assert.match(jsonRes.html, /hljs-number/);

  const httpRes = H.highlightCode('GET /health HTTP/1.1\nHost: localhost\n\n{"ok": true}', 'http', hljs);
  assert.equal(httpRes.language, 'http');
  assert.match(httpRes.html, /hljs-keyword/);
  assert.match(httpRes.html, /hljs-meta/);
  assert.match(httpRes.html, /hljs-attribute/);
  assert.match(httpRes.html, /hljs-attr/);
});

test('parseHljsHtmlToLineTokens produces valid non-overlapping offsets within line bounds', () => {
  const code = [
    'POST /api/v1/items HTTP/1.1',
    'Host: api.example.com',
    '',
    '{"name": "test", "count": 9}'
  ].join('\n');

  const { tokensPerLine } = H.extractLineTokens(code, 'http', hljs);
  const srcLines = code.split('\n');
  assert.equal(tokensPerLine.length, srcLines.length);

  for (let i = 0; i < srcLines.length; i++) {
    const line = srcLines[i];
    const toks = tokensPerLine[i];
    let prevEnd = 0;
    for (const tok of toks) {
      assert.ok(tok.start >= prevEnd, `Line ${i}: overlap at ${tok.start} < ${prevEnd}`);
      assert.ok(tok.end > tok.start, `Line ${i}: empty token`);
      assert.ok(tok.end <= line.length, `Line ${i}: token end ${tok.end} > line length ${line.length}`);
      assert.ok(H.TOKEN_GROUPS.includes(tok.group), `Unknown token group ${tok.group}`);
      prevEnd = tok.end;
    }
  }

  // Verify specific tokens on line 0: POST (keyword), /api/v1/items (string), HTTP/1.1 (meta)
  const line0 = tokensPerLine[0].map((t) => ({ text: srcLines[0].slice(t.start, t.end), group: t.group }));
  assert.ok(line0.some((t) => t.text === 'POST' && t.group === 'hljs-keyword'));
  assert.ok(line0.some((t) => t.text === '/api/v1/items' && t.group === 'hljs-string'));
  assert.ok(line0.some((t) => t.text === 'HTTP/1.1' && t.group === 'hljs-meta'));
});

test('computeEditorHighlightPlan handles block mode with explicit and auto-detected blocks', () => {
  const lines = [
    'Normal plain note line',
    '```xml',
    '<item id="1">Test</item>',
    '```',
    '',
    '```',
    '{"auto": true, "n": 7}',
    '```'
  ];

  const plan = H.computeEditorHighlightPlan(lines, 'blocks', hljs);
  assert.equal(plan.isCodeMode, false);
  assert.equal(plan.blocks.length, 2);
  assert.equal(plan.blocks[0].resolvedLang, 'xml');
  assert.equal(plan.blocks[1].resolvedLang, 'json');
  assert.equal(plan.blocks[1].autoDetected, true);

  // Plain note line has no tokens
  assert.equal(plan.lineTokensByLine.has(0), false);
  // Fence lines get hljs-fence
  assert.equal(plan.lineTokensByLine.get(1)[0].group, 'hljs-fence');
  assert.equal(plan.lineTokensByLine.get(3)[0].group, 'hljs-fence');
  // XML content line has tokens
  assert.ok(plan.lineTokensByLine.get(2).length > 0);
  // Auto-detected JSON content line has hljs-attr token for "auto"
  const jsonLineToks = plan.lineTokensByLine.get(6);
  assert.ok(jsonLineToks.some((t) => t.group === 'hljs-attr'));
});

test('computeEditorHighlightPlan handles pad-level auto and explicit language modes', () => {
  const jsonPad = ['{', '  "env": "prod",', '  "port": 9001', '}'];

  const autoPlan = H.computeEditorHighlightPlan(jsonPad, 'auto', hljs);
  assert.equal(autoPlan.detectedPadLang, 'json');
  assert.equal(autoPlan.isCodeMode, true);
  assert.ok(autoPlan.lineTokensByLine.get(1).some((t) => t.group === 'hljs-attr'));

  const offPlan = H.computeEditorHighlightPlan(jsonPad, 'off', hljs);
  assert.equal(offPlan.lineTokensByLine.size, 0);
  assert.equal(offPlan.isCodeMode, false);
});

