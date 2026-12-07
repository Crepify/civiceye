# CivicEye — Roboflow proxy (Cloudflare Worker)

Free Worker, 30s timeout (vs Vercel Hobby's 10s). Browser → Worker →
Roboflow (server-side, no CORS).

> **The Roboflow key lives only here (as a Worker secret).** The frontend
> never holds or sends it. Never create a `VITE_ROBOFLOW_API_KEY` — anything
> prefixed `VITE_` is baked into the public JS bundle.

## Deploy

```bash
npm i -g wrangler
cd worker
wrangler login
wrangler secret put ROBOFLOW_API_KEY      # paste your Roboflow key (rotate it if it was ever VITE_)
wrangler secret put SUPABASE_ANON_KEY     # enables the "must be signed in" check
wrangler deploy                            # → https://roboflow-proxy.<you>.workers.dev
```

Plain vars (Dashboard → Worker → Settings → Variables, or `wrangler.toml [vars]`):

| Var | Default | Purpose |
|---|---|---|
| `SUPABASE_URL` | — | `https://<project>.supabase.co`. With `SUPABASE_ANON_KEY` set, every call needs a valid Supabase session. **Strongly recommended** — stops strangers draining your quota. |
| `ALLOWED_ORIGINS` | `https://civiceye.co.in,https://www.civiceye.co.in,http://localhost:5173,http://localhost:4173` | CORS allow-list (no more `*`). |
| `ROBOFLOW_WORKSPACE` | `aswathram-kumar` | Workflow workspace. |
| `ROBOFLOW_WORKFLOW_ID` | `civiceye-pothole-reporting-starter-1786336062967` | Workflow id. |
| `ROBOFLOW_ALLOWED_MODELS` | — | Optional comma list of `project/version` models the client may request. |

## Point the app at it

```env
VITE_ROBOFLOW_PROXY_URL=https://roboflow-proxy.<you>.workers.dev
```

The app calls the same-origin Vercel function `/api/roboflow` first and only
uses `VITE_ROBOFLOW_PROXY_URL` when that route is missing (404/405/network
error). If you do use the Worker, its `ROBOFLOW_API_KEY` secret must be the
**private** key — a stale/publishable key returns 401 "not authorized for
serverless inference":

```bash
npx wrangler secret put ROBOFLOW_API_KEY   # paste the private key
```

## Test locally

```bash
wrangler dev
curl -X POST http://localhost:8787 \
  -H "Origin: http://localhost:5173" \
  -H "Authorization: Bearer <supabase access token>" \
  -H "Content-Type: application/json" \
  -d '{"image":"<base64>"}'
```
