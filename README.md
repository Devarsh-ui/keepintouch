# Keep in Touch

Stay close, no matter the distance.

Phase 1 of an academic real-time communication platform using React, Redux Toolkit, Bootstrap, Express, MongoDB, Socket.IO, WebRTC, Cloudinary, Brevo and a Progressive Web App. The public website, authenticated workspace and super administrator console share the same design tokens and appearance preferences.

## Run locally

Prerequisites: Node.js 22 LTS or later, npm, a MongoDB deployment, Cloudinary account and a verified Brevo sender.

1. Run `npm install` at the root.
2. Copy `server/.env.example` to `server/.env`.
3. Fill in the environment configuration described below. Use a dedicated development database and service credentials.
4. Run `npm run dev`. The website is available at `http://localhost:5173`; the API uses port 4000.
5. Register an account, verify the code received through Brevo, and connect with another verified account.

The development server proxies API and Socket.IO requests to Express. MongoDB can run locally or in Atlas; configure an Atlas database user, connection URI and network access appropriate for your hosting environment.

## Environment configuration

| Variable | Purpose |
| --- | --- |
| `NODE_ENV`, `PORT` | Runtime and Express port |
| `MONGODB_URI` | MongoDB connection URI |
| `CLIENT_URL`, `SERVER_URL` | Frontend origin and API origin |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HASH_SECRET` | Three distinct randomly generated secrets, at least 32 characters each |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary account configuration |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | Brevo transactional email credentials and verified sender |
| `STUN_URLS`, `TURN_URLS` | Comma-separated ICE server URLs |
| `TURN_SHARED_SECRET` | coturn REST authentication shared secret for short-lived credentials |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push keys and contact URI |
| `MAX_UPLOAD_MB` | Absolute upload limit; category limits also apply |
| `TRUST_PROXY` | Number of trusted reverse proxy hops |

Generate each authentication secret independently with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Keep `.env` private. The server validates required credentials at startup. Use the Cloudinary dashboard to obtain API credentials and confirm file limits and private delivery support. Create a verified sender and API key in Brevo to deliver registration and recovery OTP emails. Email logs store submission outcomes and provider IDs without storing OTP contents.

For WebRTC across networks, deploy or configure a TURN server supporting time-limited REST credentials. Supply its URLs and shared secret. STUN-only configurations may fail on restrictive networks. Browsers require HTTPS (or localhost) for microphone and camera access.

To generate Web Push keys, use `npx web-push generate-vapid-keys`, add the values to the server environment and provide `VAPID_SUBJECT=mailto:your-support-address`. Enable notifications in the user settings after installing or visiting the app with a supported browser and HTTPS.

## Administrator

Run `npm run admin:create` in an interactive terminal. The script prompts for credentials and uses bcrypt to hash the password. There is no public admin registration endpoint. Sign in normally using the admin username or email to access the dedicated console.

## Project commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run Vite and Express together |
| `npm run build` | Build frontend and PWA assets |
| `npm start` | Start Express, serving the built client in production mode |
| `npm test` | Run backend security unit tests |
| `npm run admin:create` | Initialize the super admin |

## Production deployment

Provision a MongoDB database, Cloudinary account and Brevo credentials. Deploy the repository as a single Node service with `npm ci && npm run build` and `npm start`. Set `NODE_ENV=production`, use the public HTTPS origin for both URL environment variables, configure credentials in the host's secret settings and set the appropriate trusted proxy count. The health endpoint is `/api/health`. Allow the WebSocket upgrade through the reverse proxy. The SPA is served by Express. The PWA service worker caches app shell assets only, with no API or private media caching. Review and publish legal policy drafts before deployment.

## Data and operational limitations

- Messages are server-persisted and are not end-to-end encrypted. WebRTC uses encrypted peer media transport. Voice and video call contents are not stored.
- Account deletion anonymizes the account, revokes sessions, and removes personal connections/invitations/notifications. Shared messages remain available to their conversation participants. Unreferenced media becomes eligible for cleanup after a day.
- Private media access links expire quickly after a membership check. Test Cloudinary private delivery and supported file formats against your account. Legacy binary Office files are currently excluded.
- The signaling and presence implementation uses a single Node instance. Horizontal scaling requires a shared Socket.IO adapter, distributed call state, distributed rate limiting, and a dedicated cleanup worker.
- Real incoming-call behavior, push delivery and native installation depend on the browser, operating system, network and available permissions. Background calls are subject to platform restrictions. Messages and calls require connectivity.
- Administrative service statuses for media and email are explicitly unmonitored unless an incident is published. Database health is live.
- Platform-specific installation, external service integrations, end-to-end OTP, live call and device testing must be completed with real development credentials and test accounts before a public deployment.

## Verification checklist

The production client build and six backend tests passed on Node.js 24 with a local isolated MongoDB database. Browser QA verified sign-in, logout, message sending, live database-backed admin counts and theme switching. The production dependency audit reported zero known vulnerabilities. Three moderate advisories remain in the Workbox build-time glob dependency chain; npm could not resolve them within its current compatible dependency ranges.

To run the isolated MongoDB integration test on Windows PowerShell, set `KIT_INTEGRATION_URI` to a development MongoDB connection URI and run `npm test`. For example:

```powershell
$env:KIT_INTEGRATION_URI = 'mongodb://127.0.0.1:27017'
npm test
```

The test creates a randomly named temporary database and drops that database on completion. Its Brevo adapter is intercepted for testing only, so verification and password recovery are exercised without sending real emails. Live email delivery, Cloudinary upload and playback, browser media permissions, TURN connectivity, push notifications and installed PWA behavior still require configured services and device testing.

Use a dedicated test database and two test accounts. No production data should be used. Exercise registration, duplicate identities, expired/wrong/reused OTP, resend cooldown, password recovery, login, logout and revoked sessions. Verify peer invitations, group membership checks, blocking and reporting. Test text delivery, read receipts, reconnect recovery, cursor pagination, duplicate client message IDs, unsupported uploads and access from an unauthorized user. Use two different browsers/devices with a configured TURN service to test voice/video, rejection, ringing timeout, disconnects and media cleanup. Check admin role enforcement and suspension, install and offline behavior on desktop and mobile, push permissions, and light/dark/system preferences across both sessions.
