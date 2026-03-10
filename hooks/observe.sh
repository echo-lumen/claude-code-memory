#!/bin/bash
# PostToolUse hook for Claude Code observational memory.
# Captures tool interactions and builds project knowledge.
#
# Install: Add to .claude/settings.json:
# {
#   "hooks": {
#     "PostToolUse": [
#       {
#         "matcher": "",
#         "hooks": [{ "type": "command", "command": "/path/to/observe.sh" }]
#       }
#     ]
#   }
# }

set -euo pipefail

# Read event from stdin
EVENT=$(cat)

# Get project directory from environment or current directory
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
MEMORY_DIR="$PROJECT_DIR/.claude/memory"
OBSERVATIONS_FILE="$MEMORY_DIR/observations.jsonl"

# Ensure memory directory exists
mkdir -p "$MEMORY_DIR"

# Extract fields from the event JSON using node (available on any system with Claude Code)
OBSERVATION=$(node -e "
const event = JSON.parse(process.argv[1]);
const toolName = event.tool_name || 'unknown';
const toolInput = event.tool_input || {};
const sessionId = event.session_id || process.env.CLAUDE_SESSION_ID || 'unknown';

// Categorize
const categories = {
  Read: 'file-read', Write: 'file-write', Edit: 'file-edit',
  Grep: 'search', Glob: 'search', Bash: 'command',
  WebFetch: 'web', WebSearch: 'web', Agent: 'delegation',
};
const category = categories[toolName] || (toolName.startsWith('mcp__') ? 'mcp-tool' : 'other');

// Extract subject
let subject = toolName;
switch (category) {
  case 'file-read': case 'file-write': case 'file-edit':
    subject = toolInput.file_path || 'unknown'; break;
  case 'search':
    subject = toolInput.pattern || toolInput.glob || 'unknown'; break;
  case 'command':
    subject = (toolInput.command || '').slice(0, 200); break;
  case 'web':
    subject = toolInput.url || toolInput.query || 'unknown'; break;
  case 'delegation':
    subject = toolInput.description || 'agent task'; break;
}

// Build detail
let detail = 'Used ' + toolName;
switch (category) {
  case 'file-read': {
    const parts = ['Read'];
    if (toolInput.offset) parts.push('from line ' + toolInput.offset);
    if (toolInput.limit) parts.push(toolInput.limit + ' lines');
    if (!toolInput.offset && !toolInput.limit) parts.push('full file');
    detail = parts.join(' '); break;
  }
  case 'file-write':
    detail = 'Wrote file (' + (toolInput.content || '').length + ' chars)'; break;
  case 'file-edit':
    detail = toolInput.replace_all
      ? 'Replaced all occurrences'
      : 'Edited (' + (toolInput.old_string || '').length + ' → ' + (toolInput.new_string || '').length + ' chars)';
    break;
  case 'search':
    detail = toolName === 'Grep'
      ? 'Searched for \"' + (toolInput.pattern || '') + '\"' + (toolInput.path ? ' in ' + toolInput.path : '')
      : 'Globbed for \"' + (toolInput.pattern || '') + '\"';
    break;
  case 'command':
    detail = 'Ran: ' + (toolInput.command || '').split(/\\s+/)[0]; break;
  case 'web':
    detail = toolName === 'WebSearch'
      ? 'Searched: \"' + (toolInput.query || '') + '\"'
      : 'Fetched URL'; break;
}

console.log(JSON.stringify({
  ts: new Date().toISOString(),
  session: sessionId,
  tool: toolName,
  category,
  subject,
  detail
}));
" "$EVENT" 2>/dev/null)

# Append observation
if [ -n "$OBSERVATION" ]; then
  echo "$OBSERVATION" >> "$OBSERVATIONS_FILE"
fi

# Auto-consolidate every 100 observations
LINE_COUNT=$(wc -l < "$OBSERVATIONS_FILE" 2>/dev/null || echo "0")
LINE_COUNT=$(echo "$LINE_COUNT" | tr -d ' ')

if [ "$LINE_COUNT" -ge 100 ] && [ $(( LINE_COUNT % 100 )) -eq 0 ]; then
  # Run consolidation in background so it doesn't block the hook
  node -e "
    import('$PROJECT_DIR/node_modules/claude-code-memory/src/consolidator.js')
      .then(m => m.consolidate('$PROJECT_DIR'))
      .catch(() => {
        // If not installed as package, try npx path
      });
  " &>/dev/null &
fi
