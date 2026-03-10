import { describe, it } from 'node:test';
import assert from 'node:assert';
import { extractObservation, categorize } from '../src/observer.js';

describe('categorize', () => {
  it('categorizes built-in tools', () => {
    assert.strictEqual(categorize('Read'), 'file-read');
    assert.strictEqual(categorize('Write'), 'file-write');
    assert.strictEqual(categorize('Edit'), 'file-edit');
    assert.strictEqual(categorize('Grep'), 'search');
    assert.strictEqual(categorize('Glob'), 'search');
    assert.strictEqual(categorize('Bash'), 'command');
    assert.strictEqual(categorize('WebFetch'), 'web');
    assert.strictEqual(categorize('WebSearch'), 'web');
    assert.strictEqual(categorize('Agent'), 'delegation');
  });

  it('categorizes MCP tools', () => {
    assert.strictEqual(categorize('mcp__cdp-browser__cdp_navigate'), 'mcp-tool');
    assert.strictEqual(categorize('mcp__playwright__browser_click'), 'mcp-tool');
  });

  it('categorizes unknown tools', () => {
    assert.strictEqual(categorize('SomeNewTool'), 'other');
  });
});

describe('extractObservation', () => {
  it('extracts file read observation', () => {
    const obs = extractObservation({
      tool_name: 'Read',
      tool_input: { file_path: '/src/index.js' },
      session_id: 'test-session',
    });
    assert.strictEqual(obs.category, 'file-read');
    assert.strictEqual(obs.subject, '/src/index.js');
    assert.strictEqual(obs.tool, 'Read');
    assert.strictEqual(obs.session, 'test-session');
    assert.match(obs.detail, /Read full file/);
  });

  it('extracts file read with offset/limit', () => {
    const obs = extractObservation({
      tool_name: 'Read',
      tool_input: { file_path: '/src/big.js', offset: 100, limit: 50 },
    });
    assert.match(obs.detail, /from line 100/);
    assert.match(obs.detail, /50 lines/);
  });

  it('extracts file write observation', () => {
    const obs = extractObservation({
      tool_name: 'Write',
      tool_input: { file_path: '/new-file.js', content: 'hello world' },
    });
    assert.strictEqual(obs.category, 'file-write');
    assert.strictEqual(obs.subject, '/new-file.js');
    assert.match(obs.detail, /11 chars/);
  });

  it('extracts edit observation', () => {
    const obs = extractObservation({
      tool_name: 'Edit',
      tool_input: { file_path: '/src/app.js', old_string: 'foo', new_string: 'bar baz' },
    });
    assert.strictEqual(obs.category, 'file-edit');
    assert.match(obs.detail, /3 → 7 chars/);
  });

  it('extracts replace_all edit', () => {
    const obs = extractObservation({
      tool_name: 'Edit',
      tool_input: { file_path: '/src/app.js', old_string: 'x', new_string: 'y', replace_all: true },
    });
    assert.match(obs.detail, /Replaced all/);
  });

  it('extracts grep search', () => {
    const obs = extractObservation({
      tool_name: 'Grep',
      tool_input: { pattern: 'TODO', path: '/src' },
    });
    assert.strictEqual(obs.category, 'search');
    assert.strictEqual(obs.subject, 'TODO');
    assert.match(obs.detail, /Searched for "TODO"/);
    assert.match(obs.detail, /in \/src/);
  });

  it('extracts glob search', () => {
    const obs = extractObservation({
      tool_name: 'Glob',
      tool_input: { pattern: '**/*.test.js' },
    });
    assert.strictEqual(obs.subject, '**/*.test.js');
  });

  it('extracts bash command', () => {
    const obs = extractObservation({
      tool_name: 'Bash',
      tool_input: { command: 'npm test --verbose' },
    });
    assert.strictEqual(obs.category, 'command');
    assert.match(obs.detail, /Ran: npm/);
  });

  it('truncates long commands in subject', () => {
    const obs = extractObservation({
      tool_name: 'Bash',
      tool_input: { command: 'a'.repeat(300) },
    });
    assert.ok(obs.subject.length <= 203); // 200 + "..."
  });

  it('extracts web search', () => {
    const obs = extractObservation({
      tool_name: 'WebSearch',
      tool_input: { query: 'mastra observational memory' },
    });
    assert.strictEqual(obs.category, 'web');
    assert.match(obs.detail, /Searched: "mastra/);
  });

  it('extracts MCP tool usage', () => {
    const obs = extractObservation({
      tool_name: 'mcp__cdp-browser__cdp_navigate',
      tool_input: { url: 'https://example.com' },
    });
    assert.strictEqual(obs.category, 'mcp-tool');
  });

  it('extracts agent delegation', () => {
    const obs = extractObservation({
      tool_name: 'Agent',
      tool_input: { description: 'Research task', prompt: 'Find all files...' },
    });
    assert.strictEqual(obs.category, 'delegation');
    assert.strictEqual(obs.subject, 'Research task');
  });

  it('includes timestamp', () => {
    const obs = extractObservation({ tool_name: 'Read', tool_input: {} });
    assert.ok(obs.ts);
    assert.match(obs.ts, /^\d{4}-\d{2}-\d{2}T/);
  });
});
