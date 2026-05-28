# Matt Fuller AI Recruiting Receptionist

Production-ready AI voice receptionist for **Matt Fuller**, who recruits physicians for **locums** opportunities. Inbound callers are handled by **Vapi** voice AI (OpenAI + ElevenLabs), bridged from **Twilio**, with real **Calendly** availability checks and booking.

## Features

- Answers inbound phone calls via Twilio
- Natural voice conversation with Vapi (interruptions supported)
- Professional recruiter persona for locums physician recruiting
- Schedules 30-minute calls with Matt using live Calendly data
- OpenAI function/tool calling for `checkAvailability` and `bookMeeting`
- Structured logging (calls, bookings, failures)
- Deployable to Railway or Render

## Tech stack

| Layer | Technology |
|--------|------------|
| Server | Node.js, Express |
| Telephony | Twilio |
| Voice AI | Vapi (OpenAI LLM, Deepgram STT, ElevenLabs TTS) |
| Scheduling | Calendly API |
| Validation | Zod |
| Security | Helmet, CORS, rate limiting |

## Project structure

```
├── server.js
├── config/env.js
├── routes/          # health, twilio, calendly, webhook
├── controllers/
├── services/        # openai, calendly, vapi, twilio
├── middleware/
├── utils/           # logger, prompts, calendlyCache
├── cache/           # calendlyCache.json (auto-generated)
├── scripts/         # initCalendly.js
└── public/
```

---

## Quick start

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Fill in every variable in `.env` (see [Environment variables](#environment-variables)).

### 3. Run locally

```bash
npm run dev
```

Server runs at `http://localhost:3000`.

### 4. Expose webhooks (local testing)

Use [ngrok](https://ngrok.com/) or similar:

```bash
ngrok http 3000
```

Set `BASE_URL` in `.env` to your public HTTPS URL (e.g. `https://abc123.ngrok-free.app`).

Restart the server after changing `BASE_URL`.

---

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `OPENAI_API_KEY` | Yes | OpenAI API key (Vapi assistant LLM) |
| `TWILIO_ACCOUNT_SID` | Yes | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | Yes | Twilio Auth Token |
| `TWILIO_PHONE_NUMBER` | Yes | Twilio number in E.164 (e.g. `+15551234567`) |
| `VAPI_API_KEY` | Yes | Vapi private API key |
| `VAPI_ASSISTANT_ID` | Yes | Vapi assistant ID |
| `VAPI_PHONE_NUMBER_ID` | No | Vapi phone number ID (optional API registration) |
| `CALENDLY_API_KEY` | Yes | Calendly personal access token (event type auto-discovered) |
| `BASE_URL` | Yes | Public HTTPS URL of this app (no trailing slash) |
| `PORT` | No | Default `3000` |
| `NODE_ENV` | No | `development` or `production` |
| `CALENDLY_TIMEZONE` | No | Default `America/New_York` |
| `VAPI_SERVER_URL_SECRET` | No | Shared secret for Vapi webhooks |
| `SYNC_VAPI_ASSISTANT_ON_START` | No | Set `true` to PATCH assistant on boot |

---

## API routes

### Health

```http
GET /health
```

Response:

```json
{ "status": "ok" }
```

### Twilio inbound call

```http
POST /incoming-call
Content-Type: application/x-www-form-urlencoded
```

Twilio voice webhook. Returns TwiML connecting the caller to Vapi.

### Calendly (REST testing)

**Check availability**

```http
GET /api/calendly/availability?date=2026-05-30
```

**Book meeting**

```http
POST /api/calendly/book
Content-Type: application/json

{
  "name": "John Doe",
  "email": "john@example.com",
  "time": "2026-05-30T18:00:00.000Z"
}
```

**OpenAI chat with tools (local test)**

```http
POST /api/calendly/chat
Content-Type: application/json

{
  "message": "I'd like to schedule a call with Matt next Friday. My name is Jane Smith, email jane@example.com."
}
```

### Vapi webhooks

```http
POST /webhook/vapi
POST /webhook/vapi/tools
```

Handles `tool-calls`, transcripts, and end-of-call reports.

---

## Twilio setup

1. Create a [Twilio](https://www.twilio.com/) account and buy a voice-capable phone number.
2. In **Phone Numbers → Active Numbers → your number → Voice Configuration**:
   - **A call comes in**: Webhook
   - **URL**: `{BASE_URL}/incoming-call`
   - **HTTP**: POST
3. Copy Account SID, Auth Token, and phone number into `.env`.

For local signature validation issues during dev, you may set:

```env
SKIP_TWILIO_SIGNATURE=true
```

(Use only in development.)

---

## Vapi setup

1. Sign up at [dashboard.vapi.ai](https://dashboard.vapi.ai).
2. Create an assistant (or use existing) and copy `VAPI_ASSISTANT_ID`.
3. Copy your API key to `VAPI_API_KEY`.
4. **Server URL** (assistant or account level):
   - URL: `{BASE_URL}/webhook/vapi`
   - Enable server messages: `tool-calls`, `end-of-call-report`, `status-update`, `transcript`
5. Add custom tools (or set `SYNC_VAPI_ASSISTANT_ON_START=true`):
   - `checkAvailability` — date `YYYY-MM-DD`
   - `bookMeeting` — name, email, time (ISO 8601)
   - Tool server URL: `{BASE_URL}/webhook/vapi/tools` (auto-configured on sync)
6. **Twilio + Vapi bridge**: This app returns TwiML that connects Twilio Media Streams to Vapi with your `assistantId`. Ensure the assistant is published and the API key has phone permissions.

### Optional: sync assistant on startup

```env
SYNC_VAPI_ASSISTANT_ON_START=true
```

This PATCHes the assistant with the system prompt, tools, voice, and server URL from `utils/prompts.js`.

### Import Twilio number into Vapi (alternative)

You can import your Twilio number in the Vapi dashboard and point Twilio directly to Vapi. This project still supports the **custom webhook** pattern at `/incoming-call` for full control and logging.

---

## Calendly setup

Only `CALENDLY_API_KEY` is required. The server **automatically** discovers your 30-minute event type.

1. Log in to [Calendly](https://calendly.com) as Matt.
2. Create or use a **30-minute** event type (name should include `30`, `30 min`, or `30-minute` for best auto-match).
3. Generate a **Personal Access Token** at [Integrations → API & Webhooks](https://calendly.com/integrations/api_webhooks) → set `CALENDLY_API_KEY`.
4. On first start (or manually), the app fetches event types and caches the selection in `cache/calendlyCache.json` for 24 hours.

**Manual initialization (optional):**

```bash
npm run init:calendly
```

**Selection rules:**
- Active event types where the name includes `30`, `30 min`, or `30-minute`
- If none match, uses the first active event type

Ensure your Calendly plan supports the **Scheduling API** (`POST /invitees`) for direct booking.

Scopes needed: `event_types:read`, scheduling/write for invitees.

---

## Webhook configuration summary

| Service | Webhook URL | Method |
|---------|-------------|--------|
| Twilio Voice | `{BASE_URL}/incoming-call` | POST |
| Vapi Server URL | `{BASE_URL}/webhook/vapi` | POST |
| Vapi Tools (optional) | `{BASE_URL}/webhook/vapi/tools` | POST |

All URLs must be **HTTPS** in production.

---

## Production URLs (Railway)

| Endpoint | URL |
|----------|-----|
| Base | `https://ai-receptionist-production-fe9b.up.railway.app` |
| Health | `https://ai-receptionist-production-fe9b.up.railway.app/health` |
| Twilio webhook | `https://ai-receptionist-production-fe9b.up.railway.app/incoming-call` |
| Vapi webhook | `https://ai-receptionist-production-fe9b.up.railway.app/webhook/vapi` |

---

## Railway deployment

1. Push this repo to GitHub.
2. [Railway](https://railway.app) → **New Project** → **Deploy from GitHub**.
3. Add all environment variables from `.env.example`.
4. Set `BASE_URL` to `https://ai-receptionist-production-fe9b.up.railway.app`.
5. Set `NODE_ENV=production`.
6. **Do not set `PORT=3000` on Railway** unless your public domain is also routed to port 3000. Railway injects `PORT` automatically — your app listens on that value. When creating the domain, enter the same port shown in Railway **Variables** for `PORT`.
7. Railway health check uses `/health` (see `railway.toml`).
8. Update Twilio and Vapi webhooks to the Railway `BASE_URL`.
9. Optional: `SYNC_VAPI_ASSISTANT_ON_START=true` on first deploy.

**Start command:** `npm start`

---

## Render deployment

1. [Render](https://render.com) → **New Web Service** → connect repo.
2. **Build command:** `npm install`
3. **Start command:** `npm start`
4. Add environment variables (same as `.env.example`).
5. Set `BASE_URL` to your Render URL (`https://your-service.onrender.com`).
6. Update Twilio and Vapi webhooks.

---

## Local testing

### Health check

```bash
curl http://localhost:3000/health
```

### Availability

```bash
curl "http://localhost:3000/api/calendly/availability?date=2026-05-30"
```

### Book (use a real available slot from availability response)

```bash
curl -X POST http://localhost:3000/api/calendly/book \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"John Doe\",\"email\":\"john@example.com\",\"time\":\"2026-05-30T18:00:00.000Z\"}"
```

### Simulate Twilio inbound (returns TwiML)

```bash
curl -X POST http://localhost:3000/incoming-call \
  -d "CallSid=CAtest123" \
  -d "From=+15551234567" \
  -d "To=+15559876543" \
  -d "CallStatus=ringing"
```

### Phone test

1. Start server + ngrok.
2. Point Twilio voice webhook to `{BASE_URL}/incoming-call`.
3. Call your Twilio number.
4. Ask to schedule with Matt; confirm the assistant calls tools and books via Calendly.

Watch server logs for `incoming_call`, `appointment_request`, `booking_success`, and `booking_failure` events.

---

## Function calling tools

| Tool | Input | Behavior |
|------|--------|----------|
| `checkAvailability` | `{ "date": "2026-05-30" }` | Queries Calendly `GET /event_type_available_times` |
| `bookMeeting` | `{ "name", "email", "time" }` | Creates invitee via `POST /invitees` |

The system prompt forbids hallucinating slots; the assistant must use these tools.

---

## Security

- **Helmet** HTTP headers
- **Rate limiting** (300 req / 15 min per IP in production)
- **CORS** restricted in production
- **Zod** env validation on startup
- **Twilio signature** validation in production
- Optional **Vapi server URL secret**

Never commit `.env` or API keys.

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Server won't start | Check `.env` against `.env.example`; all required vars must be set |
| Twilio 403 on `/incoming-call` | Set `BASE_URL` to exact public URL; check auth token |
| No voice / call drops | Confirm Vapi assistant ID; check Twilio debugger |
| Tools not firing | Set Vapi server URL to `{BASE_URL}/webhook/vapi`; enable tool-calls |
| Calendly 403/404 | Verify token scopes; run `npm run init:calendly` |
| Wrong event type selected | Rename event to include "30 min" or run init after cache expires |
| Booking fails | Slot may be taken; re-run `checkAvailability` |
| Past date errors | Calendly only returns future availability |

---

## License

MIT
