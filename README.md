# boomchat-frontend

Production-ready **Create React App** (`react-scripts`) frontend for **BoomChat**, a real-time chat and calling application built with React 18, Material UI v5, Socket.io, WebRTC, and a native `fetch` API client.

## Tech Stack

- **React 18** (`react-scripts` 5.0.1 — pure Create React App; no Next.js, no Vite)
- **Material UI v5** (`@mui/material`, `@mui/icons-material`, `@emotion/react`, `@emotion/styled`)
- **Native `fetch` API client** (`src/api/apiClient.js` — no Axios)
- **Socket.io Client** (`socket.io-client`)
- **WebRTC** (`RTCPeerConnection`, `getUserMedia`, `getDisplayMedia`)
- **Browser `MediaRecorder` API** for WhatsApp-style voice messages
- **React Router v6** (`react-router-dom`)
- Plain CSS (`src/index.css`) for custom scrollbars, canvas dot texture, typing dots, and recording pulse (no Tailwind CSS)

## Features

- **Authentication (`/auth`)**
  - Email + username + password signup with OTP email verification (`/api/v1/auth/signup`, `/verify-otp`, `/resend-otp`).
  - Login with email or username (`identifier`) + password.
  - Forgot/reset password via OTP flow.
  - Rotating HttpOnly refresh cookie with **automatic single-flight silent token refresh** inside `apiClient.js`.
  - Light / Dark theme toggle (`ThemeModeContext`).
- **Instant Cache-First Loading (`src/utils/chatCache.js`)**
  - In-memory `Map` cache holding the room list and the latest ~100 messages per `roomId`.
  - Switching back to a previously visited room renders cached messages instantly with no blocking spinner while refreshing silently in the background.
  - Kept synchronized on every Socket.io event (`chatMessage`, `systemMessage`, `messageEdited`, `messageDeleted`, `messageReactionUpdated`, `messagesDelivered`, `messagesRead`, `chatCleared`).
  - Cleared automatically on logout or session expiry.
- **Groups & Direct Messages (`/chat`)**
  - Public and private group rooms with discovery, join requests, admin-only chat, member management, and group info drawer.
  - 1-to-1 direct messages (including private account DM approval requests and block/unblock).
  - Unread badges, sidebar previews, live online/last-seen presence, inline search-in-chat, reply quoting, editing, emoji reactions, delete for me/everyone, and clear chat.
- **Message Delivery & Read Ticks**
  - Real-time status progression on outgoing messages:
    - Single check (`sent`)
    - Double check (`delivered`)
    - Blue double check (`read`)
- **Voice & Media Messages**
  - **Voice messages:** When the text input is empty, the composer shows a **Mic** button that opens a WhatsApp-style recording bar with pulsing indicator, live timer, **Cancel**, and **Send**. Uploaded as `multipart/form-data` via `POST /api/v1/rooms/:roomId/messages/media` (`file`, `duration`, optional `replyTo`; `Content-Type` is left to the browser so the multipart boundary is set automatically).
  - **Voice message player (`VoiceMessagePlayer.jsx`):** Custom Play/Pause button, seek bar, duration/elapsed readout, message timestamp, and read ticks. Only one voice note plays at a time.
  - **Attachments:** Upload images, videos, audio, PDFs, or TXT files via file picker, clipboard paste (images), or drag-and-drop. Images open in a full-screen lightbox.
- **WebRTC Audio/Video Calling & Screen Sharing (`CallContext`, `CallModal`)**
  - 1-to-1 and group audio/video calls with incoming ringtone, outgoing ringback, mute/unmute, camera toggle, call duration timer, and ongoing call join banner.
  - **Screen sharing:** Uses `navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })` and swaps the outgoing track via `videoSender.replaceTrack(screenTrack)`.
  - Automatically handles `screenTrack.onended` (browser stop button) to restore the camera cleanly and emit `call:mediaState` (`{ callId, isScreenSharing }`).
  - Displays a `"You are sharing your screen"` banner with a **Stop** button for the presenter, and a `"Presenting"` badge on screen-shared tiles rendered un-mirrored with `object-fit: contain`.
- **Encryption & Security Note**
  - Messages and captions are protected with **server-side AES-256-GCM encryption at rest** by `boomchat-backend` (`enc:v1:` format). Transport should use HTTPS/WSS in production. (This is encryption at rest, not client-side end-to-end encryption.)

## Folder Structure

```text
boomchat-frontend/
├── public/
│   ├── index.html
│   └── manifest.json
├── src/
│   ├── api/
│   │   └── apiClient.js              # Native fetch client with silent JWT refresh
│   ├── components/
│   │   ├── AccountSettingsDialog.jsx
│   │   ├── CallModal.jsx             # Incoming/active call overlay + screen share UI
│   │   ├── ChatRoom.jsx              # Feed, cache-first sync, ticks, media & voice player
│   │   ├── ContactInfoDrawer.jsx
│   │   ├── CreateRoomDialog.jsx
│   │   ├── DiscoverGroupsDialog.jsx
│   │   ├── GroupInfoDrawer.jsx
│   │   ├── MessageInput.jsx          # Composer, attachments, emoji & MediaRecorder bar
│   │   ├── OnlineUsersList.jsx
│   │   ├── RoomSidebar.jsx
│   │   ├── TypingIndicator.jsx
│   │   └── VoiceMessagePlayer.jsx    # Custom single-active voice note player
│   ├── context/
│   │   ├── AuthContext.js
│   │   ├── CallContext.js            # WebRTC peer connections & call signaling
│   │   ├── SocketContext.js
│   │   └── ThemeModeContext.js
│   ├── pages/
│   │   ├── AuthPage.jsx
│   │   └── ChatPage.jsx
│   ├── theme/
│   │   └── theme.js
│   ├── utils/
│   │   ├── chatCache.js              # In-memory Map cache for rooms & messages
│   │   └── sounds.js
│   ├── App.js
│   ├── index.js
│   └── index.css
├── .env.example
├── package.json
└── README.md
```

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

```env
REACT_APP_API_URL=http://localhost:5000/api/v1
REACT_APP_SOCKET_URL=http://localhost:5000
```

- `REACT_APP_API_URL`: Backend REST API base URL **including `/api/v1`** (without trailing slash).
- `REACT_APP_SOCKET_URL`: Backend Socket.io server origin (**without** `/api/v1`).

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env

# 3. Start the Create React App dev server
npm start
```

The app runs at `http://localhost:3000`.

### Available Scripts

- `npm start` — Start development server with hot reload.
- `npm run build` — Build optimized production bundle into `build/`.
- `CI=true npm run build` — Build treating ESLint warnings as errors (matches Netlify CI).
- `npm test` — Run CRA test runner.

## Backend API & Socket.io Contract (`/api/v1`)

All REST calls go through `src/api/apiClient.js` using native `fetch` with `credentials: 'include'` and Bearer token auth.

### Key REST Endpoints

| Method | Path | Body / Notes |
| --- | --- | --- |
| `POST` | `/api/v1/auth/signup` | `{ email, username?, password }` |
| `POST` | `/api/v1/auth/verify-otp` | `{ email, otp }` |
| `POST` | `/api/v1/auth/resend-otp` | `{ email }` |
| `POST` | `/api/v1/auth/login` | `{ identifier, password }` |
| `POST` | `/api/v1/auth/refresh` | Uses HttpOnly refresh cookie |
| `POST` | `/api/v1/auth/logout` | Clears refresh session |
| `GET` | `/api/v1/auth/me` | Bearer token |
| `GET` | `/api/v1/users?excludeSelf=true` | Directory users & presence |
| `POST` | `/api/v1/rooms/direct` | `{ targetUserId }` (returns room or `202 { status: 'pending' }` for private accounts) |
| `GET` | `/api/v1/rooms` | Joined rooms & groups |
| `POST` | `/api/v1/rooms` | Create group |
| `GET` | `/api/v1/rooms/:roomId/messages` | Message history |
| `POST` | `/api/v1/rooms/:roomId/messages/media` | `FormData`: `file`, optional `caption`, `duration` (voice notes), `replyTo` |
| `PATCH` | `/api/v1/rooms/:roomId/messages/:messageId` | `{ text }` |
| `DELETE` | `/api/v1/rooms/:roomId/messages/:messageId?scope=me\|everyone` | Delete message |
| `DELETE` | `/api/v1/rooms/:roomId/messages?scope=me\|everyone` | Clear chat |
| `POST` | `/api/v1/rooms/:roomId/read` | Mark room messages read |
| `GET` | `/api/v1/rooms/call/ice-servers` | STUN/TURN configuration for WebRTC |

### Key Socket.io Events

Handshake authentication passes `{ auth: { token } }`.

| Event | Direction | Payload |
| --- | --- | --- |
| `joinRoom` / `leaveRoom` | Client -> Server | `{ roomId }` |
| `chatMessage` | Client <-> Server | Client emits `{ roomId, text, replyTo? }` with ack |
| `reactMessage` | Client -> Server | `{ roomId, messageId, emoji }` |
| `typing` | Client <-> Server | `{ roomId, isTyping }` |
| `markAsRead` | Client -> Server | `{ roomId }` |
| `messagesDelivered` / `messagesRead` | Server -> Client | `{ roomId, messageIds?, statusMap?, userId? }` |
| `messageEdited` / `messageDeleted` / `chatCleared` | Server -> Client | Live history & cache updates |
| `messageReactionUpdated` | Server -> Client | `{ roomId, messageId, reactions }` |
| `onlineUsers` / `userPresenceUpdated` | Server -> Client | Active room & directory presence |
| `call:start` / `call:join` / `call:leave` / `call:decline` | Client -> Server | Call lifecycle |
| `call:offer` / `call:answer` / `call:iceCandidate` | Client <-> Server | WebRTC signaling |
| `call:mediaState` / `call:mediaStateUpdated` | Client <-> Server | `{ callId, isMuted?, isVideoOff?, isScreenSharing? }` |

## Deploying to Netlify

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In Netlify, select **Add new site** -> **Import an existing project**.
3. Set build configuration:
   - **Build command:** `CI=true npm run build`
   - **Publish directory:** `build`
4. Add environment variables under **Site configuration -> Environment variables**:
   - `REACT_APP_API_URL` = `https://your-boomchat-backend.com/api/v1`
   - `REACT_APP_SOCKET_URL` = `https://your-boomchat-backend.com`
5. Configure SPA fallback routing so refreshing `/chat` or `/auth` does not 404. Either:
   - Add `public/_redirects` containing `/* /index.html 200`, or
   - Add `netlify.toml` at the repo root:
     ```toml
     [[redirects]]
       from = "/*"
       to = "/index.html"
       status = 200
     ```
6. On `boomchat-backend`, configure CORS and Socket.io `origin` to allow your Netlify URL (`https://<your-site>.netlify.app`) with credentials enabled.
7. Click **Deploy site**.
