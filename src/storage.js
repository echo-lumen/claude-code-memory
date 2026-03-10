/**
 * Storage — append-only JSONL file for observations + knowledge file management.
 */

import { readFileSync, appendFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';

const DEFAULT_DIR = '.claude/memory';

export function getMemoryDir(projectDir) {
  const dir = join(projectDir || process.cwd(), DEFAULT_DIR);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function getObservationsPath(projectDir) {
  return join(getMemoryDir(projectDir), 'observations.jsonl');
}

export function getKnowledgePath(projectDir) {
  return join(getMemoryDir(projectDir), 'project-knowledge.md');
}

export function getSessionSummaryPath(projectDir) {
  return join(getMemoryDir(projectDir), 'session-summary.md');
}

export function appendObservation(observation, projectDir) {
  const path = getObservationsPath(projectDir);
  appendFileSync(path, JSON.stringify(observation) + '\n', 'utf-8');
}

export function readObservations(projectDir) {
  const path = getObservationsPath(projectDir);
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf-8').trim().split('\n').filter(Boolean);
  return lines.map(line => {
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }).filter(Boolean);
}

export function getObservationCount(projectDir) {
  const path = getObservationsPath(projectDir);
  if (!existsSync(path)) return 0;
  const content = readFileSync(path, 'utf-8');
  return content.trim().split('\n').filter(Boolean).length;
}

export function getObservationFileSize(projectDir) {
  const path = getObservationsPath(projectDir);
  if (!existsSync(path)) return 0;
  return statSync(path).size;
}

export function writeKnowledge(content, projectDir) {
  const path = getKnowledgePath(projectDir);
  writeFileSync(path, content, 'utf-8');
}

export function readKnowledge(projectDir) {
  const path = getKnowledgePath(projectDir);
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf-8');
}

export function writeSessionSummary(content, projectDir) {
  const path = getSessionSummaryPath(projectDir);
  writeFileSync(path, content, 'utf-8');
}

export function archiveObservations(projectDir) {
  const path = getObservationsPath(projectDir);
  if (!existsSync(path)) return;
  const archivePath = join(getMemoryDir(projectDir), `observations-${Date.now()}.jsonl`);
  const content = readFileSync(path, 'utf-8');
  writeFileSync(archivePath, content, 'utf-8');
  writeFileSync(path, '', 'utf-8');
  return archivePath;
}
