import { writeFile } from 'fs/promises'
import type { FixRequest } from './store'

const AGENT_HOOK = 'http://127.0.0.1:18789/hooks/agent'
const AGENT_TOKEN = '70691e983d78554712ecbb30c546093797f164149526525b'
const FIX_SERVER_BASE = 'http://localhost:3461'
const PROJECT_DIR = '/root/.openclaw/workspace/stripe-dashboard'

function buildAgentPrompt(fix: FixRequest, screenshotPath?: string): string {
  return `You are a code fix agent. Do exactly what the user asked.

Project: ${PROJECT_DIR} (Next.js 15 + shadcn/ui + Tailwind CSS)
Element: <${fix.elementTag}> at "${fix.elementPath}"
Page: ${fix.pageUrl}
${screenshotPath ? `Screenshot of the element saved at ${screenshotPath} — use the image tool to view it.` : ''}
USER REQUEST: ${fix.description}

## Status API
Before starting: curl -s -X PATCH ${FIX_SERVER_BASE}/fixes/${fix.id} -H "Content-Type: application/json" -d '{"status":"working"}'
When done: curl -s -X PATCH ${FIX_SERVER_BASE}/fixes/${fix.id} -H "Content-Type: application/json" -d '{"status":"done","statusMessage":"<what you did>"}'
If failed: curl -s -X PATCH ${FIX_SERVER_BASE}/fixes/${fix.id} -H "Content-Type: application/json" -d '{"status":"failed","statusMessage":"<why>"}'

## Log API (so user sees live progress)
curl -s -X POST ${FIX_SERVER_BASE}/fixes/${fix.id}/log -H "Content-Type: application/json" -d '{"type":"info","message":"..."}'
Types: info, read, edit, build, error, done

## Rules
- Do NOT run bun run build (crashes dev server). Use npx tsc --noEmit to verify.
- Max 2 files. Keep changes minimal.
- Log what you're doing so the user can follow along.
`
}

export async function spawnFixAgent(fix: FixRequest): Promise<void> {
  // Write screenshot to disk if present
  let screenshotPath: string | undefined
  if (fix.screenshot) {
    try {
      const base64Data = fix.screenshot.replace(/^data:image\/\w+;base64,/, '')
      const buffer = Buffer.from(base64Data, 'base64')
      screenshotPath = `/tmp/fix-screenshot-${fix.id}.png`
      await writeFile(screenshotPath, buffer)
      console.log(`[spawn] Screenshot written to ${screenshotPath}`)
    } catch (err) {
      console.error(`[spawn] Failed to write screenshot for ${fix.id}:`, err)
      screenshotPath = undefined
    }
  }

  const prompt = buildAgentPrompt(fix, screenshotPath)

  console.log(`[spawn] Spawning agent for fix ${fix.id}`)

  try {
    const res = await fetch(AGENT_HOOK, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${AGENT_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: prompt,
        name: 'StripeFix',
        model: 'anthropic/claude-opus-4-6',
        deliver: false,
      }),
    })

    if (!res.ok) {
      const text = await res.text()
      console.error(`[spawn] Agent hook returned ${res.status}: ${text}`)
    } else {
      const data = await res.json().catch(() => ({}))
      console.log(`[spawn] Agent spawned successfully for fix ${fix.id}:`, JSON.stringify(data).slice(0, 200))
    }
  } catch (err) {
    console.error(`[spawn] Failed to spawn agent for fix ${fix.id}:`, err)
  }
}
