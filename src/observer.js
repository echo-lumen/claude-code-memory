/**
 * Observer — extracts structured observations from PostToolUse events.
 *
 * Each tool interaction becomes an observation with:
 * - category (file-read, file-write, file-edit, search, command, web)
 * - subject (file path, search pattern, command, URL)
 * - detail (summary of what happened)
 */

const TOOL_CATEGORIES = {
  Read: 'file-read',
  Write: 'file-write',
  Edit: 'file-edit',
  Grep: 'search',
  Glob: 'search',
  Bash: 'command',
  WebFetch: 'web',
  WebSearch: 'web',
  Agent: 'delegation',
  NotebookEdit: 'file-edit',
};

export function categorize(toolName) {
  // Check exact match first
  if (TOOL_CATEGORIES[toolName]) return TOOL_CATEGORIES[toolName];

  // MCP tools
  if (toolName.startsWith('mcp__')) return 'mcp-tool';

  return 'other';
}

export function extractObservation(event) {
  const { tool_name, tool_input, tool_result } = event;
  const category = categorize(tool_name);
  const ts = new Date().toISOString();
  const session = event.session_id || process.env.CLAUDE_SESSION_ID || 'unknown';

  const base = { ts, session, tool: tool_name, category };

  switch (category) {
    case 'file-read':
      return {
        ...base,
        subject: tool_input?.file_path || 'unknown',
        detail: formatReadDetail(tool_input),
      };

    case 'file-write':
      return {
        ...base,
        subject: tool_input?.file_path || 'unknown',
        detail: `Wrote file (${estimateSize(tool_input?.content)} chars)`,
      };

    case 'file-edit':
      return {
        ...base,
        subject: tool_input?.file_path || 'unknown',
        detail: formatEditDetail(tool_input),
      };

    case 'search':
      return {
        ...base,
        subject: tool_input?.pattern || tool_input?.glob || 'unknown',
        detail: formatSearchDetail(tool_name, tool_input),
      };

    case 'command':
      return {
        ...base,
        subject: truncate(tool_input?.command || 'unknown', 200),
        detail: formatCommandDetail(tool_input),
      };

    case 'web':
      return {
        ...base,
        subject: tool_input?.url || tool_input?.query || 'unknown',
        detail: tool_name === 'WebSearch' ? `Searched: "${tool_input?.query}"` : `Fetched: ${tool_input?.url}`,
      };

    case 'mcp-tool':
      return {
        ...base,
        subject: tool_name,
        detail: `Called MCP tool with ${Object.keys(tool_input || {}).length} args`,
      };

    case 'delegation':
      return {
        ...base,
        subject: tool_input?.description || 'agent task',
        detail: `Delegated: ${truncate(tool_input?.prompt || '', 100)}`,
      };

    default:
      return {
        ...base,
        subject: tool_name,
        detail: `Used ${tool_name}`,
      };
  }
}

function formatReadDetail(input) {
  if (!input) return 'Read file';
  const parts = ['Read'];
  if (input.offset) parts.push(`from line ${input.offset}`);
  if (input.limit) parts.push(`${input.limit} lines`);
  if (!input.offset && !input.limit) parts.push('full file');
  return parts.join(' ');
}

function formatEditDetail(input) {
  if (!input) return 'Edited file';
  const oldLen = input.old_string?.length || 0;
  const newLen = input.new_string?.length || 0;
  if (input.replace_all) return `Replaced all occurrences (${oldLen} → ${newLen} chars)`;
  return `Edited (${oldLen} → ${newLen} chars)`;
}

function formatSearchDetail(tool, input) {
  if (tool === 'Grep') {
    const parts = [`Searched for "${input?.pattern}"`];
    if (input?.path) parts.push(`in ${input.path}`);
    if (input?.glob) parts.push(`(${input.glob})`);
    return parts.join(' ');
  }
  return `Globbed for "${input?.pattern}"`;
}

function formatCommandDetail(input) {
  const cmd = input?.command || '';
  // Extract the base command name
  const base = cmd.split(/\s+/)[0];
  return `Ran: ${base}`;
}

function truncate(str, maxLen) {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen - 3) + '...';
}

function estimateSize(content) {
  if (!content) return 0;
  return content.length;
}
