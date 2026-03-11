import { existsSync, mkdirSync } from 'fs'
import { readFile, writeFile } from 'fs/promises'
import path from 'path'

export interface LogEntry {
  timestamp: string
  type: 'info' | 'read' | 'edit' | 'build' | 'error' | 'done'
  message: string
}

export interface FixRequest {
  id: string
  elementPath: string
  elementTag: string
  componentHint: string
  description: string
  pageUrl: string
  screenshot?: string
  status: 'pending' | 'working' | 'deploying' | 'done' | 'failed'
  statusMessage?: string
  logs: LogEntry[]
  createdAt: string
  updatedAt: string
}

const DATA_DIR = path.join(import.meta.dir, 'data')
const DATA_FILE = path.join(DATA_DIR, 'fixes.json')

// In-memory store
let fixes: FixRequest[] = []

export async function loadStore(): Promise<void> {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true })
  }
  if (existsSync(DATA_FILE)) {
    try {
      const raw = await readFile(DATA_FILE, 'utf-8')
      fixes = JSON.parse(raw)
      console.log(`[store] Loaded ${fixes.length} fixes from disk`)
    } catch (err) {
      console.error('[store] Failed to load fixes.json, starting fresh:', err)
      fixes = []
    }
  } else {
    fixes = []
    console.log('[store] No existing data file, starting fresh')
  }
}

async function save(): Promise<void> {
  try {
    // Strip base64 screenshots before persisting — they're saved to disk by spawn.ts
    const toSave = fixes.map(f => {
      if (!f.screenshot) return f
      const { screenshot: _, ...rest } = f
      return rest
    })
    await writeFile(DATA_FILE, JSON.stringify(toSave, null, 2), 'utf-8')
  } catch (err) {
    console.error('[store] Failed to save fixes.json:', err)
  }
}

function generateId(): string {
  return `fix_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function listFixes(): FixRequest[] {
  // Newest first
  return [...fixes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

export function getFix(id: string): FixRequest | undefined {
  return fixes.find(f => f.id === id)
}

export async function createFix(data: {
  elementPath: string
  elementTag: string
  componentHint: string
  description: string
  pageUrl: string
  screenshot?: string
}): Promise<FixRequest> {
  const now = new Date().toISOString()
  const fix: FixRequest = {
    id: generateId(),
    elementPath: data.elementPath,
    elementTag: data.elementTag,
    componentHint: data.componentHint,
    description: data.description,
    pageUrl: data.pageUrl,
    ...(data.screenshot ? { screenshot: data.screenshot } : {}),
    status: 'pending',
    logs: [],
    createdAt: now,
    updatedAt: now,
  }
  fixes.push(fix)
  await save()
  console.log(`[store] Created fix ${fix.id}: "${fix.description.slice(0, 60)}"`)
  return fix
}

export async function updateFix(id: string, data: { status?: string; statusMessage?: string }): Promise<FixRequest | null> {
  const fix = fixes.find(f => f.id === id)
  if (!fix) return null

  if (data.status) fix.status = data.status as FixRequest['status']
  if (data.statusMessage !== undefined) fix.statusMessage = data.statusMessage
  fix.updatedAt = new Date().toISOString()

  await save()
  console.log(`[store] Updated fix ${id}: status=${fix.status}`)
  return fix
}

export async function appendLog(id: string, entry: { type: string; message: string }): Promise<FixRequest | null> {
  const fix = fixes.find(f => f.id === id)
  if (!fix) return null

  const logEntry: LogEntry = {
    timestamp: new Date().toISOString(),
    type: entry.type as LogEntry['type'],
    message: entry.message,
  }
  fix.logs.push(logEntry)
  fix.updatedAt = new Date().toISOString()

  await save()
  console.log(`[store] Log on fix ${id} [${logEntry.type}]: ${logEntry.message.slice(0, 80)}`)
  return fix
}
