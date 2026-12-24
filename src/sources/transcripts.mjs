import { open, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { readJson, writeAtomic } from '../fsutil.mjs';

const CHUNK = 1 << 20;
const NEWLINE = 10;

/**
 * SOURCE: local token statistics.
 * Reads Claude Code transcripts (<claude config>/projects/**\/*.jsonl, subagents included) and
 * records the `usage` block of every model response in the ledger. Message text is never kept.
 */
export class TranscriptSource {
  constructor({ projectsDir, dataDir }, ledger) {
    this.projectsDir = projectsDir;
    this.ledger = ledger;
    this.statePath = join(dataDir, 'scan-state.json');
    this.offsets = {};
    if (!ledger.isNew) {
      try {
        this.offsets = readJson(this.statePath) ?? {};
      } catch {
        // Unreadable state only costs a full re-read; the ledger removes duplicates.
      }
    }
  }

  async refresh() {
    const files = await listTranscripts(this.projectsDir);
    if (files === null) {
      return { status: 'absent', detail: `No Claude Code transcripts at ${this.projectsDir}`, files: 0 };
    }
    let dirty = false;
    const failures = [];
    // Oldest first, so that a repeated response is credited to the session that made it.
    for (const file of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      const known = this.offsets[file.path];
      const from = known && known.ino === file.ino && known.offset <= file.size ? known.offset : 0;
      if (known && from === known.offset && file.size === known.size) continue;
      try {
        const { entries, offset } = await readUsage(file.path, from);
        this.ledger.add(entries);
        this.offsets[file.path] = { ino: file.ino, offset, size: file.size };
        dirty = true;
      } catch (err) {
        failures.push(`${basename(file.path)}: ${err.code ?? err.message}`);
      }
    }
    const present = new Set(files.map((f) => f.path));
    for (const path of Object.keys(this.offsets)) {
      if (!present.has(path)) {
        delete this.offsets[path];
        dirty = true;
      }
    }
    if (dirty) writeAtomic(this.statePath, JSON.stringify(this.offsets));
    if (failures.length) {
      return { status: 'error', detail: `${failures.length} unreadable transcript(s): ${failures[0]}`, files: files.length };
    }
    return { status: 'ok', detail: `${files.length} transcript(s) read`, files: files.length };
  }
}

async function listTranscripts(dir) {
  let names;
  try {
    names = await readdir(dir, { recursive: true });
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.jsonl')) continue;
    const path = join(dir, name);
    try {
      const info = await stat(path);
      if (info.isFile()) files.push({ path, size: info.size, mtimeMs: info.mtimeMs, ino: info.ino });
    } catch (err) {
      if (err.code !== 'ENOENT') throw err; // Deleted by Claude Code's cleanup between the two calls.
    }
  }
  return files;
}

/** Usage entries from `from` to the last complete line, and the offset where that line ends. */
export async function readUsage(path, from = 0) {
  const handle = await open(path, 'r');
  const entries = [];
  let position = from;
  let consumed = from;
  let pending = [];
  try {
    const chunk = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      const { bytesRead } = await handle.read(chunk, 0, CHUNK, position);
      if (!bytesRead) break;
      let start = 0;
      for (let end; (end = chunk.subarray(0, bytesRead).indexOf(NEWLINE, start)) !== -1; start = end + 1) {
        const line = Buffer.concat([...pending, chunk.subarray(start, end)]).toString('utf8');
        pending = [];
        consumed = position + end + 1;
        const entry = parseLine(line);
        if (entry) entries.push(entry);
      }
      pending.push(Buffer.from(chunk.subarray(start, bytesRead)));
      position += bytesRead;
    }
  } finally {
    await handle.close();
  }
  return { entries, offset: consumed };
}

/** A ledger entry for a transcript line that carries billed usage, else null. */
export function parseLine(line) {
  if (!line.includes('"usage"') || !line.includes('"assistant"')) return null;
  let record;
  try {
    record = JSON.parse(line);
  } catch {
    return null;
  }
  const { message } = record;
  const usage = message?.usage;
  if (record.type !== 'assistant' || !usage || !message.id) return null;
  if (record.isApiErrorMessage || message.model === '<synthetic>') return null; // Written locally, not by a model.
  const time = Date.parse(record.timestamp);
  if (Number.isNaN(time)) return null;
  return {
    // One response spans several lines, one per content block, each repeating the same usage.
    k: record.requestId ? `${message.id}:${record.requestId}` : message.id,
    t: time,
    s: record.sessionId ?? 'unknown',
    p: record.cwd ? record.cwd.split(/[\\/]/).filter(Boolean).pop() ?? record.cwd : 'unknown',
    m: message.model ?? 'unknown',
    i: count(usage.input_tokens),
    w: count(usage.cache_creation_input_tokens),
    r: count(usage.cache_read_input_tokens),
    o: count(usage.output_tokens),
  };
}

const count = (value) => (Number.isFinite(value) && value > 0 ? value : 0);
