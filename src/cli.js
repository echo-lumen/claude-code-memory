#!/usr/bin/env node

/**
 * claude-memory CLI
 *
 * Commands:
 *   stats      - Show observation stats for the current project
 *   knowledge  - Display or regenerate project knowledge
 *   summary    - Show latest session summary
 *   observe    - Manually add an observation (reads event from stdin)
 *   reset      - Archive observations and start fresh
 */

import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import {
  readObservations,
  getObservationCount,
  getObservationFileSize,
  readKnowledge,
  archiveObservations,
  getObservationsPath,
  getKnowledgePath,
  getSessionSummaryPath,
  getMemoryDir,
  appendObservation,
} from './storage.js';
import { consolidate } from './consolidator.js';
import { extractObservation } from './observer.js';

const HELP = `
claude-memory — Observational memory for Claude Code

Usage:
  claude-memory stats                Show observation statistics
  claude-memory knowledge            Display project knowledge (consolidate if needed)
  claude-memory summary              Show latest session summary
  claude-memory consolidate          Force consolidation of observations into knowledge
  claude-memory observe              Read PostToolUse event from stdin and record observation
  claude-memory reset                Archive observations and start fresh
  claude-memory hook-config          Print hook configuration JSON for .claude/settings.json

Options:
  --project <dir>    Project directory (default: cwd)
  --help, -h         Show this help
`.trim();

function main() {
  const args = process.argv.slice(2);
  const command = args.find(a => !a.startsWith('-')) || 'help';

  let projectDir = process.cwd();
  const projectIdx = args.indexOf('--project');
  if (projectIdx !== -1 && args[projectIdx + 1]) {
    projectDir = args[projectIdx + 1];
  }

  switch (command) {
    case 'stats':
      return cmdStats(projectDir);
    case 'knowledge':
      return cmdKnowledge(projectDir);
    case 'summary':
      return cmdSummary(projectDir);
    case 'consolidate':
      return cmdConsolidate(projectDir);
    case 'observe':
      return cmdObserve(projectDir);
    case 'reset':
      return cmdReset(projectDir);
    case 'hook-config':
      return cmdHookConfig();
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      return;
    default:
      console.error(`Unknown command: ${command}`);
      console.log(HELP);
      process.exit(1);
  }
}

function cmdStats(projectDir) {
  const count = getObservationCount(projectDir);
  const size = getObservationFileSize(projectDir);

  if (count === 0) {
    console.log('No observations recorded yet.');
    console.log(`Memory dir: ${getMemoryDir(projectDir)}`);
    return;
  }

  const observations = readObservations(projectDir);
  const sessions = new Set(observations.map(o => o.session));
  const categories = {};
  for (const o of observations) {
    categories[o.category] = (categories[o.category] || 0) + 1;
  }

  console.log(`Observations: ${count}`);
  console.log(`File size: ${formatBytes(size)}`);
  console.log(`Sessions: ${sessions.size}`);
  console.log('');
  console.log('By category:');
  for (const [cat, num] of Object.entries(categories).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${cat}: ${num}`);
  }

  const knowledgePath = getKnowledgePath(projectDir);
  if (existsSync(knowledgePath)) {
    console.log(`\nKnowledge file: ${knowledgePath}`);
  } else {
    console.log('\nNo knowledge file yet. Run: claude-memory consolidate');
  }
}

function cmdKnowledge(projectDir) {
  let knowledge = readKnowledge(projectDir);
  if (!knowledge) {
    const count = getObservationCount(projectDir);
    if (count === 0) {
      console.log('No observations to consolidate.');
      return;
    }
    // Auto-consolidate
    const result = consolidate(projectDir);
    knowledge = result.knowledge;
  }
  console.log(knowledge);
}

function cmdSummary(projectDir) {
  const summaryPath = getSessionSummaryPath(projectDir);
  if (!existsSync(summaryPath)) {
    const count = getObservationCount(projectDir);
    if (count === 0) {
      console.log('No session data yet.');
      return;
    }
    consolidate(projectDir);
  }

  console.log(readFileSync(summaryPath, 'utf-8'));
}

function cmdConsolidate(projectDir) {
  const count = getObservationCount(projectDir);
  if (count === 0) {
    console.log('No observations to consolidate.');
    return;
  }

  const result = consolidate(projectDir);
  console.log(`Consolidated ${result.observationCount} observations.`);
  console.log(`Knowledge: ${getKnowledgePath(projectDir)}`);
  console.log(`Summary: ${getSessionSummaryPath(projectDir)}`);
}

async function cmdObserve(projectDir) {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const input = Buffer.concat(chunks).toString('utf-8').trim();
  if (!input) {
    console.error('No input received. Pipe a PostToolUse event JSON to stdin.');
    process.exit(1);
  }

  try {
    const event = JSON.parse(input);
    const observation = extractObservation(event);
    appendObservation(observation, projectDir);
    console.log(JSON.stringify(observation, null, 2));
  } catch (err) {
    console.error(`Failed to parse event: ${err.message}`);
    process.exit(1);
  }
}

function cmdReset(projectDir) {
  const count = getObservationCount(projectDir);
  if (count === 0) {
    console.log('No observations to archive.');
    return;
  }

  // Consolidate first
  consolidate(projectDir);
  const archivePath = archiveObservations(projectDir);
  console.log(`Archived ${count} observations to ${archivePath}`);
  console.log('Observations file reset. Knowledge file preserved.');
}

function cmdHookConfig() {
  const config = {
    hooks: {
      PostToolUse: [
        {
          matcher: '',
          hooks: [
            {
              type: 'command',
              command: 'npx claude-code-memory observe',
            },
          ],
        },
      ],
    },
  };
  console.log(JSON.stringify(config, null, 2));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

main();
