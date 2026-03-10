import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  appendObservation,
  readObservations,
  getObservationCount,
  getMemoryDir,
  archiveObservations,
  getObservationsPath,
} from '../src/storage.js';

describe('storage', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'claude-mem-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('creates memory directory', () => {
    const dir = getMemoryDir(tmpDir);
    assert.ok(existsSync(dir));
    assert.ok(dir.endsWith('.claude/memory'));
  });

  it('appends and reads observations', () => {
    const obs = { ts: '2026-01-01T00:00:00Z', tool: 'Read', category: 'file-read', subject: '/a.js', detail: 'test' };
    appendObservation(obs, tmpDir);
    appendObservation(obs, tmpDir);

    const results = readObservations(tmpDir);
    assert.strictEqual(results.length, 2);
    assert.strictEqual(results[0].subject, '/a.js');
  });

  it('counts observations', () => {
    assert.strictEqual(getObservationCount(tmpDir), 0);
    appendObservation({ tool: 'Read' }, tmpDir);
    appendObservation({ tool: 'Write' }, tmpDir);
    assert.strictEqual(getObservationCount(tmpDir), 2);
  });

  it('handles empty/missing file', () => {
    const results = readObservations(tmpDir);
    assert.strictEqual(results.length, 0);
    assert.strictEqual(getObservationCount(tmpDir), 0);
  });

  it('archives observations', () => {
    appendObservation({ tool: 'Read' }, tmpDir);
    appendObservation({ tool: 'Write' }, tmpDir);

    const archivePath = archiveObservations(tmpDir);
    assert.ok(existsSync(archivePath));
    assert.strictEqual(getObservationCount(tmpDir), 0);
  });

  it('skips malformed JSON lines', () => {
    const path = getObservationsPath(tmpDir);
    getMemoryDir(tmpDir); // ensure dir exists
    appendFileSync(path, '{"valid": true}\nnot json\n{"also": "valid"}\n');

    const results = readObservations(tmpDir);
    assert.strictEqual(results.length, 2);
  });
});
