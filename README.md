# PURI AI

**A Hindi + English AI assistant for rural India — built by Kushal Puri (17) from a village in Uttar Pradesh, on a phone. No laptop.**

- Ask in Hindi, English or Hinglish, get answers in the same language
- Practical farming help (crops, irrigation, seeds) for small farmers
- `/image` command for AI image generation
- Mobile-first, works on slow networks
- Built with Next.js + Google Gemini

**Try it live:** https://puri-ai-new.onrender.com

## Demo

![PURI AI answering a farming question in Hindi](docs/puri-ai-demo.gif)

Full demo video (43s): [docs/puri-ai-demo.mp4](docs/puri-ai-demo.mp4)

---

# PURI AI

Mobile-first AI assistant for Indian users, especially rural and farming users in Uttar Pradesh.

Ask in Hindi (Devanagari), English, or Hinglish. Generate images with `/image <prompt>` or the image button.

## Setup

Set `GEMINI_API_KEY` in the environment. Optional model overrides:

- `GEMINI_TEXT_MODEL` (default `gemini-3.5-flash-lite`)
- `GEMINI_TEXT_FALLBACK_MODEL` (default `gemini-flash-latest`)
- `GEMINI_IMAGE_MODEL` (default `gemini-3.1-flash-image`)
- `GEMINI_IMAGE_FALLBACK_MODEL` (default `gemini-2.5-flash-image`)

The server reads these from `process.env`. The key never goes to the browser.

```bash
npm install
npm run build
npm start
```

`npm start` listens on `process.env.PORT` (default `3000`) and host `0.0.0.0`.

Health check: `GET /api/health`

## Deploy on Railway from a phone

1. Put this source in your GitHub repository.
2. Open [railway.com](https://railway.com) in the phone browser and sign in.
3. Tap **New Project** → **Deploy from GitHub repo** and choose the PURI AI repo.
4. Open the new service → **Variables** and add `GEMINI_API_KEY`. Optional: add the model variables above.
5. Open **Settings** → **Networking** → **Generate Domain**.
6. Open the domain, then check `https://YOUR-DOMAIN/api/health`. `keyConfigured` and `aiReachable` should be true.

Railway builds with `npm run build` and starts with `npm start`. No extra host secrets or login are required.

Built by Kushal Puri, 17, from rural UP.
