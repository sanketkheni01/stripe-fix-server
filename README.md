# stripe-fix-server

Standalone fix server for the [Stripe Dashboard](https://github.com/sanketkheni01/stripe-dashboard) feedback-to-fix pipeline.

When users press `Ctrl+Shift+F` on the dashboard and describe a UI fix, this server receives the request, spawns an AI agent (via OpenClaw), and the agent implements the change directly on the server.

## How It Works

```
User selects element → describes fix → POST /fix
  → fix-server stores request
  → spawns Opus agent via OpenClaw /hooks/agent
  → agent reads files, makes edits, runs tsc, PATCHes status back
  → Next.js dev server hot-reloads
  → User sees fix live in widget (🟡→🔵→🟢)
```

## API

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/health` | None | Server status |
| POST | `/fix` | API Key | Submit fix request |
| GET | `/fixes` | API Key | List all fixes |
| GET | `/fixes/:id` | API Key | Get single fix + logs |
| PATCH | `/fixes/:id` | API Key | Update status (agent callback) |
| POST | `/fixes/:id/log` | API Key | Append log entry (agent callback) |

**Auth:** `X-API-Key: <your-key>` header on all requests except `/health`.

## Setup

### Requirements
- [Bun](https://bun.sh) runtime
- [OpenClaw](https://openclaw.ai) gateway running with `/hooks/agent` enabled

### Environment Variables

```env
FIX_SERVER_API_KEY=your-secret-key-here
```

Set these in `spawn.ts` or pass via env:
- `OPENCLAW_HOOKS_URL` — OpenClaw gateway hooks endpoint (default: `http://127.0.0.1:18789/hooks/agent`)
- `OPENCLAW_HOOKS_TOKEN` — OpenClaw hooks bearer token

### Running

```bash
bun run server.ts
```

Or as a systemd service:

```ini
[Unit]
Description=Stripe Fix Server
After=network.target

[Service]
WorkingDirectory=/path/to/stripe-fix-server
ExecStart=/root/.bun/bin/bun run server.ts
Restart=always
Environment=FIX_SERVER_API_KEY=your-key-here

[Install]
WantedBy=multi-user.target
```

### Expose via Cloudflare Tunnel

Add to your `~/.cloudflared/config.yml`:

```yaml
- hostname: stripe-fix.yourdomain.com
  service: http://localhost:3461
```

Then run: `cloudflared tunnel route dns <tunnel-id> stripe-fix.yourdomain.com`

## Frontend Integration

Set these env vars in the dashboard:

```env
NEXT_PUBLIC_FIX_SERVER_URL=https://stripe-fix.yourdomain.com
NEXT_PUBLIC_FIX_SERVER_API_KEY=your-key-here
```

The dashboard's `FeedbackTool` and `FixStatusWidget` components will use these automatically.

## Data

Fix requests are persisted to `data/fixes.json`. On server restart, any pending fixes automatically get their agents respawned.
