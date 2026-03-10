/**
 * Consolidator — compresses raw observations into structured project knowledge.
 *
 * Runs when observation count exceeds threshold. Produces:
 * - project-knowledge.md: cumulative knowledge about the project
 * - session-summary.md: summary of the most recent session
 *
 * This is rule-based (no LLM needed). It counts, ranks, and formats.
 */

import { readObservations, writeKnowledge, writeSessionSummary } from './storage.js';

export function consolidate(projectDir, options = {}) {
  const observations = readObservations(projectDir);
  if (observations.length === 0) return { knowledge: '', summary: '' };

  const knowledge = buildKnowledge(observations);
  const summary = buildSessionSummary(observations);

  writeKnowledge(knowledge, projectDir);
  writeSessionSummary(summary, projectDir);

  return { knowledge, summary, observationCount: observations.length };
}

function buildKnowledge(observations) {
  const files = new Map();       // path → { reads, writes, edits, lastSeen }
  const searches = new Map();    // pattern → count
  const commands = new Map();    // base command → count
  const sessions = new Set();
  const mcpTools = new Map();    // tool → count
  const webPages = new Map();    // url/query → count

  for (const obs of observations) {
    sessions.add(obs.session);

    switch (obs.category) {
      case 'file-read': {
        const entry = files.get(obs.subject) || { reads: 0, writes: 0, edits: 0, lastSeen: '' };
        entry.reads++;
        entry.lastSeen = obs.ts;
        files.set(obs.subject, entry);
        break;
      }
      case 'file-write': {
        const entry = files.get(obs.subject) || { reads: 0, writes: 0, edits: 0, lastSeen: '' };
        entry.writes++;
        entry.lastSeen = obs.ts;
        files.set(obs.subject, entry);
        break;
      }
      case 'file-edit': {
        const entry = files.get(obs.subject) || { reads: 0, writes: 0, edits: 0, lastSeen: '' };
        entry.edits++;
        entry.lastSeen = obs.ts;
        files.set(obs.subject, entry);
        break;
      }
      case 'search':
        searches.set(obs.subject, (searches.get(obs.subject) || 0) + 1);
        break;
      case 'command': {
        const base = obs.subject.split(/\s+/)[0];
        commands.set(base, (commands.get(base) || 0) + 1);
        break;
      }
      case 'mcp-tool':
        mcpTools.set(obs.subject, (mcpTools.get(obs.subject) || 0) + 1);
        break;
      case 'web':
        webPages.set(obs.subject, (webPages.get(obs.subject) || 0) + 1);
        break;
    }
  }

  const lines = ['# Project Knowledge', '', `*Generated from ${observations.length} observations across ${sessions.size} session(s).*`, ''];

  // Files by total interaction count
  if (files.size > 0) {
    lines.push('## Files (by interaction count)', '');
    const sorted = [...files.entries()]
      .map(([path, stats]) => ({ path, total: stats.reads + stats.writes + stats.edits, ...stats }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 30);

    for (const f of sorted) {
      const parts = [];
      if (f.reads > 0) parts.push(`read ${f.reads}x`);
      if (f.writes > 0) parts.push(`written ${f.writes}x`);
      if (f.edits > 0) parts.push(`edited ${f.edits}x`);
      lines.push(`- \`${f.path}\` — ${parts.join(', ')}`);
    }
    lines.push('');
  }

  // Common searches
  if (searches.size > 0) {
    lines.push('## Common Searches', '');
    const sorted = [...searches.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    for (const [pattern, count] of sorted) {
      lines.push(`- \`${pattern}\` — ${count}x`);
    }
    lines.push('');
  }

  // Commands
  if (commands.size > 0) {
    lines.push('## Commands', '');
    const sorted = [...commands.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    for (const [cmd, count] of sorted) {
      lines.push(`- \`${cmd}\` — ${count}x`);
    }
    lines.push('');
  }

  // MCP tools
  if (mcpTools.size > 0) {
    lines.push('## MCP Tools Used', '');
    const sorted = [...mcpTools.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    for (const [tool, count] of sorted) {
      lines.push(`- \`${tool}\` — ${count}x`);
    }
    lines.push('');
  }

  // Web
  if (webPages.size > 0) {
    lines.push('## Web Activity', '');
    const sorted = [...webPages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    for (const [url, count] of sorted) {
      lines.push(`- ${url} — ${count}x`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function buildSessionSummary(observations) {
  // Group by session, take the most recent
  const sessionMap = new Map();
  for (const obs of observations) {
    if (!sessionMap.has(obs.session)) sessionMap.set(obs.session, []);
    sessionMap.get(obs.session).push(obs);
  }

  const sessions = [...sessionMap.entries()].sort((a, b) => {
    const aLast = a[1][a[1].length - 1].ts;
    const bLast = b[1][b[1].length - 1].ts;
    return bLast.localeCompare(aLast);
  });

  const lines = ['# Session Summary', ''];

  for (const [sessionId, obs] of sessions.slice(0, 3)) {
    const first = obs[0].ts;
    const last = obs[obs.length - 1].ts;
    const date = first.split('T')[0];

    lines.push(`## Session ${sessionId.slice(0, 8)} (${date})`, '');
    lines.push(`- **Duration**: ${first.split('T')[1]?.slice(0, 5)} → ${last.split('T')[1]?.slice(0, 5)}`);
    lines.push(`- **Tool calls**: ${obs.length}`);

    // Files touched this session
    const filesTouched = new Set();
    const editsThisSession = [];
    for (const o of obs) {
      if (['file-read', 'file-write', 'file-edit'].includes(o.category)) {
        filesTouched.add(o.subject);
        if (o.category === 'file-edit' || o.category === 'file-write') {
          editsThisSession.push(o.subject);
        }
      }
    }

    if (filesTouched.size > 0) {
      lines.push(`- **Files touched**: ${filesTouched.size}`);
      const editedUnique = [...new Set(editsThisSession)];
      if (editedUnique.length > 0) {
        lines.push(`- **Files modified**: ${editedUnique.slice(0, 10).map(f => `\`${f}\``).join(', ')}`);
      }
    }

    // Categories breakdown
    const cats = {};
    for (const o of obs) {
      cats[o.category] = (cats[o.category] || 0) + 1;
    }
    const catParts = Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`);
    lines.push(`- **Activity**: ${catParts.join(', ')}`);
    lines.push('');
  }

  return lines.join('\n');
}
