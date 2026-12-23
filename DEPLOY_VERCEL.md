# Deploying SkyChat AI on Vercel

SkyChat AI is pre-configured for Vercel (`vercel.json` + serverless Express API in `api/index.ts` sharing routes with `server/createApiApp.ts`).

## Steps
1. Push this project to a GitHub repository (make sure `.env` is never committed — `.gitignore` already excludes it).
2. In Vercel, click **Add New… → Project** and import the repository.
3. Keep the detected defaults (`npm run build` and output directory `dist`).
4. Go to **Settings → Environment Variables** and add:
   - `NVIDIA_API_KEY` *(required)* — your NVIDIA NIM API key.
   - `GITHUB_TOKEN` *(optional)* — a read-only GitHub token to raise the public repo importer limit from 60 to 5,000 requests/hour.
5. Click **Deploy**.

## Good to know
- **Streaming replies & Deep Think**: `api/index.ts` is configured with `maxDuration: 60` in `vercel.json` (Hobby/Pro plan limits apply).
- **Large PDF uploads**: Vercel serverless functions enforce a 4.5 MB request body cap per call, so very large PDFs should be split or trimmed. Images are already compressed in the browser before sending.
- **PWA updates**: `/sw.js` and `/manifest.webmanifest` are served with `max-age=0, must-revalidate` so installed mobile apps pick up new builds cleanly.
