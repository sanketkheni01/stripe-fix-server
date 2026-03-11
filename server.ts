import { loadStore, listFixes, getFix, createFix, updateFix, appendLog } from './store'
import { spawnFixAgent } from './spawn'

const PORT = 3461
const API_KEY = process.env.FIX_SERVER_API_KEY || 'changeme'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function err(message: string, status = 400): Response {
  return json({ error: message }, status)
}

async function parseBody(req: Request): Promise<Record<string, unknown>> {
  try {
    return await req.json()
  } catch {
    return {}
  }
}

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const method = req.method
  const pathname = url.pathname

  // CORS preflight
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  // Health check — no auth required
  if (method === 'GET' && (pathname === '/' || pathname === '/health')) {
    return json({ status: 'ok', fixes: listFixes().length })
  }

  // API key auth
  const apiKey = req.headers.get('X-API-Key') || req.headers.get('Authorization')?.replace('Bearer ', '')
  if (apiKey !== API_KEY) {
    return err('Unauthorized', 401)
  }

  console.log(`[server] ${method} ${pathname}`)

  // POST /fix — Create a new fix request
  if (method === 'POST' && pathname === '/fix') {
    const body = await parseBody(req)
    const { elementPath, elementTag, componentHint, description, pageUrl, screenshot } = body as Record<string, string>

    if (!description?.trim()) {
      return err('description is required')
    }

    const fix = await createFix({
      elementPath: elementPath || '',
      elementTag: elementTag || 'unknown',
      componentHint: componentHint || '',
      description: description.trim(),
      pageUrl: pageUrl || '',
      ...(screenshot ? { screenshot } : {}),
    })

    // Spawn agent async — don't block response
    spawnFixAgent(fix).catch(e => console.error('[server] spawnFixAgent error:', e))

    return json(fix, 201)
  }

  // GET /fixes — List all fix requests (strip screenshot — too large)
  if (method === 'GET' && pathname === '/fixes') {
    return json(listFixes().map(({ screenshot: _s, ...f }) => f))
  }

  // GET /fixes/:id — Get single fix
  if (method === 'GET' && pathname.match(/^\/fixes\/[^/]+$/)) {
    const id = pathname.replace('/fixes/', '')
    const fix = getFix(id)
    if (!fix) return err('Fix not found', 404)
    return json(fix)
  }

  // PATCH /fixes/:id — Update status/statusMessage
  if (method === 'PATCH' && pathname.match(/^\/fixes\/[^/]+$/)) {
    const id = pathname.replace('/fixes/', '')
    const body = await parseBody(req)
    const { status, statusMessage } = body as Record<string, string>

    const fix = await updateFix(id, { status, statusMessage })
    if (!fix) return err('Fix not found', 404)
    return json(fix)
  }

  // POST /fixes/:id/log — Append log entry
  if (method === 'POST' && pathname.match(/^\/fixes\/[^/]+\/log$/)) {
    const id = pathname.replace('/fixes/', '').replace('/log', '')
    const body = await parseBody(req)
    const { type, message } = body as Record<string, string>

    if (!message?.trim()) {
      return err('message is required')
    }

    const fix = await appendLog(id, { type: type || 'info', message: message.trim() })
    if (!fix) return err('Fix not found', 404)
    return json(fix)
  }

  return err('Not found', 404)
}

// Load store then start server
await loadStore()

// Auto-recover: respawn agents for any pending fixes on startup
const pendingFixes = listFixes().filter(f => f.status === 'pending')
if (pendingFixes.length > 0) {
  console.log(`[server] Found ${pendingFixes.length} pending fix(es) — respawning agents...`)
  for (const fix of pendingFixes) {
    console.log(`[server] Respawning agent for ${fix.id}: "${fix.description.slice(0, 50)}"`)
    spawnFixAgent(fix).catch(e => console.error(`[server] Respawn error for ${fix.id}:`, e))
  }
}

const server = Bun.serve({
  port: PORT,
  fetch: handleRequest,
})

console.log(`[server] Fix server running on http://localhost:${PORT}`)
console.log(`[server] Endpoints:`)
console.log(`  POST   /fix`)
console.log(`  GET    /fixes`)
console.log(`  GET    /fixes/:id`)
console.log(`  PATCH  /fixes/:id`)
console.log(`  POST   /fixes/:id/log`)
