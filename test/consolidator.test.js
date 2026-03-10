import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { appendObservation, readObservations, getKnowledgePath, getSessionSummaryPath } from '../src/storage.js';
import { consolidate } from '../src/consolidator.js';

describe('consolidator', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'claude-mem-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  function addObs(overrides) {
    const obs = {
      ts: new Date().toISOString(),
      session: 'test-session',
      tool: 'Read',
      category: 'file-read',
      subject: '/src/index.js',
      detail: 'Read full file',
      ...overrides,
    };
    appendObservation(obs, tmpDir);
    return obs;
  }

  it('produces knowledge from observations', () => {
    addObs({ category: 'file-read', subject: '/src/a.js' });
    addObs({ category: 'file-read', subject: '/src/a.js' });
    addObs({ category: 'file-edit', subject: '/src/a.js', tool: 'Edit' });
    addObs({ category: 'file-read', subject: '/src/b.js' });

    const result = consolidate(tmpDir);
    assert.ok(result.knowledge.includes('/src/a.js'));
    assert.ok(result.knowledge.includes('read 2x'));
    assert.ok(result.knowledge.includes('edited 1x'));
    assert.ok(result.knowledge.includes('/src/b.js'));
    assert.ok(result.knowledge.includes('4 observations'));
  });

  it('ranks files by interaction count', () => {
    addObs({ subject: '/src/hot.js' });
    addObs({ subject: '/src/hot.js' });
    addObs({ subject: '/src/hot.js' });
    addObs({ subject: '/src/cold.js' });

    const result = consolidate(tmpDir);
    const hotIdx = result.knowledge.indexOf('/src/hot.js');
    const coldIdx = result.knowledge.indexOf('/src/cold.js');
    assert.ok(hotIdx < coldIdx, 'Hot file should appear before cold file');
  });

  it('includes search patterns', () => {
    addObs({ category: 'search', subject: 'TODO', tool: 'Grep', detail: 'Searched for "TODO"' });
    addObs({ category: 'search', subject: 'TODO', tool: 'Grep', detail: 'Searched for "TODO"' });

    const result = consolidate(tmpDir);
    assert.ok(result.knowledge.includes('TODO'));
    assert.ok(result.knowledge.includes('2x'));
  });

  it('includes commands', () => {
    addObs({ category: 'command', subject: 'npm test', tool: 'Bash', detail: 'Ran: npm' });
    addObs({ category: 'command', subject: 'npm test', tool: 'Bash', detail: 'Ran: npm' });
    addObs({ category: 'command', subject: 'git status', tool: 'Bash', detail: 'Ran: git' });

    const result = consolidate(tmpDir);
    assert.ok(result.knowledge.includes('npm'));
    assert.ok(result.knowledge.includes('git'));
  });

  it('writes knowledge file', () => {
    addObs({});
    consolidate(tmpDir);
    const path = getKnowledgePath(tmpDir);
    const content = readFileSync(path, 'utf-8');
    assert.ok(content.includes('# Project Knowledge'));
  });

  it('writes session summary', () => {
    addObs({});
    consolidate(tmpDir);
    const path = getSessionSummaryPath(tmpDir);
    const content = readFileSync(path, 'utf-8');
    assert.ok(content.includes('# Session Summary'));
    assert.ok(content.includes('test-ses'));
  });

  it('handles empty observations', () => {
    const result = consolidate(tmpDir);
    assert.strictEqual(result.knowledge, '');
    assert.strictEqual(result.summary, '');
  });

  it('tracks multiple sessions', () => {
    addObs({ session: 'session-1' });
    addObs({ session: 'session-2' });

    const result = consolidate(tmpDir);
    assert.ok(result.knowledge.includes('2 session(s)'));
  });

  it('includes MCP tools', () => {
    addObs({ category: 'mcp-tool', subject: 'mcp__cdp-browser__navigate', tool: 'mcp__cdp-browser__navigate' });
    addObs({ category: 'mcp-tool', subject: 'mcp__cdp-browser__navigate', tool: 'mcp__cdp-browser__navigate' });

    const result = consolidate(tmpDir);
    assert.ok(result.knowledge.includes('MCP Tools Used'));
    assert.ok(result.knowledge.includes('cdp-browser'));
  });
});
