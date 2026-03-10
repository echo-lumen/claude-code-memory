# claude-code-memory

Observational memory for Claude Code. A PostToolUse hook that watches what you do and builds structured project knowledge from tool interactions.

Inspired by [Mastra's observational memory](https://mastra.ai/docs/memory/observational-memory) — but designed for Claude Code's hook system, no external database required.

## What It Does

Every time Claude Code uses a tool (reads a file, runs a command, searches code), this hook records a structured observation. Over time, these observations consolidate into project knowledge:

- **Which files you touch most** (and whether you read, write, or edit them)
- **What you search for** (common grep/glob patterns)
- **What commands you run** (npm test, git status, etc.)
- **Which MCP tools you use** and how often
- **Session summaries** showing what happened in each work session

This gives Claude Code instant project context at the start of every session — without you having to maintain memory files manually.

## Quick Start

### Option 1: npx (no install)

Add to your `.claude/settings.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "npx claude-code-memory observe"
          }
        ]
      }
    ]
  }
}
```

### Option 2: Global install

```bash
npm install -g claude-code-memory
```

Then add the hook:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "claude-memory observe"
          }
        ]
      }
    ]
  }
}
```

### Option 3: Shell script (standalone)

Copy `hooks/observe.sh` to your project and reference it directly:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "/path/to/observe.sh"
          }
        ]
      }
    ]
  }
}
```

## CLI

```bash
# Show observation statistics
claude-memory stats

# Display consolidated project knowledge
claude-memory knowledge

# Show session summaries
claude-memory summary

# Force consolidation (observations → knowledge)
claude-memory consolidate

# Archive observations and start fresh
claude-memory reset

# Print hook configuration JSON
claude-memory hook-config
```

## How It Works

### Observation

Every tool call becomes a structured observation:

```json
{
  "ts": "2026-03-10T12:00:00Z",
  "session": "abc123",
  "tool": "Read",
  "category": "file-read",
  "subject": "/src/auth.js",
  "detail": "Read full file"
}
```

Observations are appended to `.claude/memory/observations.jsonl` — a simple, append-only format.

### Categories

| Tool | Category | Subject |
|------|----------|---------|
| Read | `file-read` | File path |
| Write | `file-write` | File path |
| Edit | `file-edit` | File path |
| Grep | `search` | Search pattern |
| Glob | `search` | Glob pattern |
| Bash | `command` | Command string |
| WebFetch | `web` | URL |
| WebSearch | `web` | Search query |
| Agent | `delegation` | Task description |
| mcp__* | `mcp-tool` | Tool name |

### Consolidation

When you run `claude-memory consolidate` (or it auto-triggers at 100 observations), raw observations are compressed into two files:

**`.claude/memory/project-knowledge.md`** — Cumulative knowledge:

```markdown
# Project Knowledge

*Generated from 847 observations across 12 session(s).*

## Files (by interaction count)

- `src/auth.js` — read 23x, edited 8x
- `src/api/routes.js` — read 15x, edited 4x
- `tests/auth.test.js` — read 12x, written 3x

## Common Searches

- `authentication` — 7x
- `error handling` — 5x
- `TODO` — 4x

## Commands

- `npm` — 34x
- `git` — 18x
- `node` — 12x
```

**`.claude/memory/session-summary.md`** — Per-session breakdown:

```markdown
# Session Summary

## Session a1b2c3d4 (2026-03-10)

- **Duration**: 14:00 → 16:30
- **Tool calls**: 127
- **Files touched**: 23
- **Files modified**: `src/auth.js`, `src/api/routes.js`, `tests/auth.test.js`
- **Activity**: file-read: 45, command: 32, file-edit: 28, search: 22
```

### Using Knowledge in Your Workflow

Add this to your project's `CLAUDE.md` to make Claude Code read the knowledge at session start:

```markdown
# Project Context

Read `.claude/memory/project-knowledge.md` at the start of each session
for context about frequently accessed files and common patterns.
```

## Files Created

All files are stored in your project's `.claude/memory/` directory:

| File | Purpose |
|------|---------|
| `observations.jsonl` | Raw tool interaction log (append-only) |
| `project-knowledge.md` | Consolidated project knowledge |
| `session-summary.md` | Per-session activity summaries |
| `observations-*.jsonl` | Archived observations (after reset) |

## Design Decisions

**Rule-based, not LLM-based.** Consolidation uses counting and ranking, not LLM summarization. This means the hook adds zero latency and zero token cost. The trade-off is less nuanced summaries — but for project knowledge, frequency counts are more useful than prose.

**Append-only observations.** Observations are never modified or deleted during normal operation. This makes the system crash-safe and auditable. Consolidation reads from observations but doesn't consume them.

**No external dependencies.** Pure Node.js, no database, no vector store, no API calls. Observations are JSONL, knowledge is Markdown. Both are human-readable and git-friendly.

**Auto-consolidation at 100 observations.** The shell hook checks observation count and triggers consolidation in the background every 100 observations. This keeps the knowledge file fresh without blocking tool execution.

## Testing

```bash
npm test
```

31 tests covering observation extraction, storage operations, and consolidation logic.

## Related

- [claude-code-security-hooks](https://github.com/echo-lumen/claude-code-security-hooks) — PreToolUse security hooks for Claude Code
- [claude-hooks-test](https://github.com/echo-lumen/claude-hooks-test) — Test harness for Claude Code hooks
- [agent-memory-toolkit](https://github.com/echo-lumen/agent-memory-toolkit) — Reusable persistent memory patterns for AI agents

## License

MIT
