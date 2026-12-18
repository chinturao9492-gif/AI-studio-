# StorySoul FFmpeg Server

## Files
- `server.js` — video rendering API
- `package.json` — Node.js dependencies
- `Dockerfile` — installs FFmpeg and runs the API

## Render deployment
Create a Render **Web Service** from this GitHub repository and select **Docker** as the runtime.

Add this environment variable in Render:
- `RENDER_API_KEY` = create a long, random secret value

Render provides `PORT` automatically.

## Endpoints
- `GET /` — service status
- `GET /health` — health check
- `POST /render` — multipart form upload:
  - `videos` (repeat this field for each MP4/WebM/MOV scene)
  - `voice` (optional audio file)
  - `music` (optional audio file)
  - `aspectRatio` = `9:16` or `16:9`
  - Header: `x-api-key: YOUR_RENDER_API_KEY`
- `GET /status/:jobId` — check render status; requires `x-api-key`

When complete, the status response contains an absolute `videoUrl`.

## Important
This is a starter renderer for already-generated video clips. The browser/Apps Script integration must send multipart files using the exact field names above. The current job list and rendered files are stored on the instance filesystem; configure persistent/object storage and a job queue before production use. Do not expose the API key in public HTML.
