# BoomChat Frontend — Project Documentation

## 1. Overview

**BoomChat Frontend** (`boomchat-frontend`) is a **Create React App** (`react-scripts` 5.0.1) client for the BoomChat real-time messaging and calling platform (`boomchat-backend`). It provides email-OTP authentication with rotating refresh tokens, public and private group chats, 1-to-1 direct messages, message delivery/read ticks, emoji reactions, replies, edits, media/file uploads, WhatsApp-style voice messages, instant in-memory cache-first room loading, WebRTC audio/video calling with screen sharing, and light/dark theming.

### Stack

- **UI Framework:** React 18 (`react-scripts` 5.0.1 — pure CRA, no Next.js, no Vite)
- **Component Library:** Material UI v5 (`@mui/material`, `@mui/icons-material`, `@emotion/react`, `@emotion/styled`)
- **Routing:** React Router v6 (`react-router-dom`)
- **HTTP Client:** Native `fetch` wrapper (`src/api/apiClient.js` — no Axios)
- **Real-Time:** `socket.io-client` v4
- **Calling & Screen Share:** Browser WebRTC (`RTCPeerConnection`, `getUserMedia`, `getDisplayMedia`)
- **Voice Recording:** Browser `MediaRecorder` API
- **Styling:** MUI theme (`src/theme/theme.js`) + minimal CSS (`src/index.css` — no Tailwind CSS)

---

## 2. Project Structure

```text
boomchat-frontend/
├── public/
│   ├── index.html                  # App shell, Inter font, theme-color meta tag
│   └── manifest.json
├── src/
│   ├── api/
│   │   └── apiClient.js            # Native fetch wrapper, timeouts, FormData, silent refresh
│   ├── components/
│   │   ├── AccountSettingsDialog.jsx # Edit profile, update password, privacy, blocked users
│   │   ├── CallModal.jsx           # Incoming call dialog, active call grid, screen-share banner
│   │   ├── ChatRoom.jsx            # Feed, cache-first sync, ticks, reactions, edits, media, voice
│   │   ├── ContactInfoDrawer.jsx   # DM contact details, presence/last seen, block, clear chat
│   │   ├── CreateRoomDialog.jsx    # Create public/private & admins-only group dialog
│   │   ├── DiscoverGroupsDialog.jsx # Browse/search public & private groups and join/request
│   │   ├── GroupInfoDrawer.jsx     # Members, admin roles, join requests, settings, leave/delete
│   │   ├── MessageInput.jsx        # Composer, reply/edit bars, emoji, file picker, MediaRecorder
│   │   ├── OnlineUsersList.jsx     # Active users currently in the selected room
│   │   ├── RoomSidebar.jsx         # Filter tabs, search (local + backend), rooms, DMs, previews
│   │   ├── TypingIndicator.jsx     # Animated typing dots and label
│   │   └── VoiceMessagePlayer.jsx  # Custom single-active voice note player with seek bar
│   ├── context/
│   │   ├── AuthContext.js          # Session state, OTP flows, profile/privacy, logout + cache clear
│   │   ├── CallContext.js          # WebRTC peer mesh, ICE servers, media toggles, screen share
│   │   ├── SocketContext.js        # Socket.io lifecycle, room join/leave, typing, onlineUsers
│   │   └── ThemeModeContext.js     # Persistent dark/light mode state & CSS theme syncing
│   ├── pages/
│   │   ├── AuthPage.jsx            # Login, register, verify OTP, forgot/reset password
│   │   └── ChatPage.jsx            # Responsive 3-column workspace & global socket event handlers
│   ├── theme/
│   │   └── theme.js                # Dark/light tokens, MUI theme factory, avatar colors/initials
│   ├── utils/
│   │   ├── chatCache.js            # In-memory Map cache for rooms & latest 100 msgs/room
│   │   └── sounds.js               # Web Audio API chimes, ringtone, ringback, call-end tones
│   ├── App.js                      # Provider tree, Protected/Public routes, CallModal mount
│   ├── index.css                   # Scrollbars, canvas dot texture, typing/recording keyframes
│   └── index.js                    # React root
├── .env.example
├── package.json
├── README.md
└── PROJECT_DOCUMENTATION.md
```

---

## 3. Environment Configuration

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `REACT_APP_API_URL` | Yes | `http://localhost:5000/api/v1` | Backend REST base URL **including `/api/v1`** (no trailing slash) |
| `REACT_APP_SOCKET_URL` | Yes | `http://localhost:5000` | Backend Socket.io origin (**without** `/api/v1`) |

Ensure `boomchat-backend` allows the frontend origin in CORS and Socket.io CORS with credentials enabled (for HttpOnly refresh cookies).

---

## 4. Architecture & Provider Tree

```text
ThemeModeProvider
 └── ThemeProvider + CssBaseline
      └── AuthProvider
           └── SocketProvider
                └── CallProvider
                     ├── BrowserRouter
                     │    ├── /auth  (PublicOnlyRoute -> AuthPage)
                     │    ├── /chat  (ProtectedRoute  -> ChatPage)
                     │    └── *      (Redirect to /chat)
                     └── CallModal (global overlay for incoming & active calls)
```

### Routing Behavior

- `ProtectedRoute`: waits for initial `/auth/me` verification (`authLoading`), then renders children or redirects to `/auth`.
- `PublicOnlyRoute`: waits for `authLoading`, then renders `AuthPage` or redirects authenticated users to `/chat`.

---

## 5. Authentication & `apiClient.js`

All HTTP requests go through [src/api/apiClient.js](src/api/apiClient.js) using native `fetch` with `credentials: 'include'` and a 15-second default timeout (`AbortController`; media/voice uploads pass `timeoutMs: 60000`).

### Key Behaviors

- **Bearer Authorization:** Automatically attaches `Authorization: Bearer <token>` unless `skipAuth: true`.
- **Automatic `FormData` Handling:** Skips setting `Content-Type` when `body instanceof FormData` so the browser sets the `multipart/form-data` boundary automatically.
- **Single-Flight Silent Token Refresh:** On a `401` response from a non-excluded endpoint, `apiClient` calls `POST /api/v1/auth/refresh` once via a shared `activeRefreshPromise` (preventing concurrent 401s from triggering backend refresh-token reuse revocation), persists the new token, dispatches `roomtalk:token-refreshed`, and retries the original request. If refresh fails, it clears storage and dispatches `roomtalk:unauthorized`.
- **Auth Endpoints Excluded from Refresh:** `/auth/login`, `/auth/signup`, `/auth/register`, `/auth/verify-otp`, `/auth/verify-email`, `/auth/resend-otp`, `/auth/resend-verification-otp`, `/auth/forgot-password`, `/auth/verify-reset-otp`, `/auth/reset-password`, `/auth/refresh`, `/auth/logout`.
- **Unified Errors:** Throws `ApiError` with `{ name, message, status, data }` and exports `getApiErrorMessage(error, fallback)`.

### `localStorage` Keys & Custom Window Events

*(Note: existing storage key and event names retain the legacy `roomtalk_` prefix for backwards compatibility.)*

| Identifier | Kind | Purpose |
| --- | --- | --- |
| `roomtalk_token` | `localStorage` | Current access JWT |
| `roomtalk_user` | `localStorage` | Serialized normalized user object |
| `roomtalk_theme_mode` | `localStorage` | `'dark'` (default) or `'light'` |
| `roomtalk_sound_enabled` | `localStorage` | `'true'` (default) or `'false'` |
| `roomtalk:token-refreshed` | `window` event | Syncs refreshed `{ token, user }` into `AuthContext` |
| `roomtalk:unauthorized` | `window` event | Triggers session wipe and redirect to `/auth` |

---

## 6. REST API Contract (`/api/v1`)

### Auth & Profile

| Method | Path | Body / Notes |
| --- | --- | --- |
| `POST` | `/auth/signup` | `{ email, username?, password }` — sends 6-digit OTP; no JWT issued yet |
| `POST` | `/auth/verify-otp` | `{ email, otp }` — returns `{ token, user }` |
| `POST` | `/auth/resend-otp` | `{ email }` — 60s client cooldown |
| `POST` | `/auth/login` | `{ identifier, password }` — `403 { requiresVerification, email }` switches to OTP view |
| `POST` | `/auth/refresh` | Rotating HttpOnly refresh cookie — returns `{ token, user? }` |
| `POST` | `/auth/logout` | Clears refresh session cookie |
| `GET` | `/auth/me` | Validates current JWT on boot |
| `POST` | `/auth/forgot-password` | `{ email }` |
| `POST` | `/auth/verify-reset-otp` | `{ email, otp }` |
| `POST` | `/auth/reset-password` | `{ email, otp, newPassword }` |
| `PATCH` | `/auth/update-password` | `{ currentPassword, newPassword }` — persists rotated token if returned |
| `PUT` | `/auth/profile` | `{ username?, bio? }` |

### Users, Privacy & Direct Message Requests

| Method | Path | Body / Notes |
| --- | --- | --- |
| `GET` | `/users?excludeSelf=true` | Directory users with online/last-seen/block/DM status |
| `GET` | `/users/search?q=<query>` | Debounced (250ms) live user search in `RoomSidebar` |
| `GET` | `/users/notifications` | Restores pending DM request badge count on mount |
| `GET` | `/users/dm-requests` | Pending incoming DM requests |
| `POST` | `/users/dm-requests/:fromUserId` | `{ action: 'approve' \| 'reject' }` |
| `PATCH` | `/users/privacy` | `{ isPrivateAccount: boolean }` |
| `GET` | `/users/blocked` | List of users blocked by current user |
| `POST` | `/users/:targetUserId/block` | Block user |
| `DELETE` | `/users/:targetUserId/block` | Unblock user |

### Rooms, Groups, Messages & Calls

| Method | Path | Body / Notes |
| --- | --- | --- |
| `GET` | `/rooms` | Joined rooms/groups |
| `POST` | `/rooms` | `{ name, description, isPrivate, adminsOnlyChat }` |
| `GET` | `/rooms/discover?search=<q>` | Discover joinable groups |
| `POST` | `/rooms/:roomId/join` | Join public group or submit join request for private group |
| `POST` | `/rooms/direct` | `{ targetUserId }` — returns room or `202 { status: 'pending', message }` for private accounts |
| `PATCH` | `/rooms/:roomId/settings` | Toggle group settings (e.g., `isPrivate`, `adminsOnlyChat`) |
| `POST` | `/rooms/:roomId/members` | `{ userId, makeAdmin }` |
| `PATCH` | `/rooms/:roomId/members/:memberId/role` | `{ role: 'admin' \| 'member' }` |
| `DELETE` | `/rooms/:roomId/members/:memberId` | Remove member |
| `GET` | `/rooms/:roomId/requests` | Pending group join requests (admins) |
| `POST` | `/rooms/:roomId/requests/:userId` | `{ action: 'approve' \| 'reject' }` |
| `POST` | `/rooms/:roomId/leave` | Leave group |
| `DELETE` | `/rooms/:roomId` | Delete group |
| `GET` | `/rooms/:roomId/messages` | Fetch message history (also used for silent cache refresh) |
| `POST` | `/rooms/:roomId/messages/media` | `FormData`: `file`, optional `caption`, `duration` (voice notes, seconds), `replyTo` |
| `PATCH` | `/rooms/:roomId/messages/:messageId` | `{ text }` — edit message |
| `DELETE` | `/rooms/:roomId/messages/:messageId?scope=me\|everyone` | Delete message |
| `DELETE` | `/rooms/:roomId/messages?scope=me\|everyone` | Clear room history |
| `POST` | `/rooms/:roomId/read` | Mark room messages as read |
| `POST` | `/rooms/:roomId/messages/:messageId/reactions` | `{ emoji }` — HTTP fallback when socket is disconnected |
| `GET` | `/rooms/call/ice-servers` | STUN/TURN servers (falls back to Google STUN servers) |

---

## 7. Socket.io Contract

Connection is managed in [src/context/SocketContext.js](src/context/SocketContext.js) with `{ auth: { token }, transports: ['websocket', 'polling'], reconnection: true, reconnectionAttempts: 10, reconnectionDelay: 1000 }`. On reconnect, `SocketContext` automatically re-emits `joinRoom` for the active room.

### Client -> Server Events

| Event | Payload | Notes |
| --- | --- | --- |
| `joinRoom` | `{ roomId }` | Joins room; also re-emitted automatically on reconnect |
| `leaveRoom` | `{ roomId }` | Leaves room on switch/unmount |
| `chatMessage` | `{ roomId, text, replyTo? }` | Uses ack callback; restores composer draft on error |
| `reactMessage` | `{ roomId, messageId, emoji }` | Toggles reaction; falls back to REST POST if disconnected |
| `typing` | `{ roomId, isTyping }` | Debounced in `MessageInput` (1800ms idle timeout) |
| `markAsRead` | `{ roomId }` | Sent on room open, window focus, and visible incoming messages |
| `call:start` | `{ roomId, callType }` | Ack returns `{ ok, call, alreadyActive? }` |
| `call:join` | `{ callId }` or `{ roomId }` | Ack returns `{ ok, call, existingParticipants }` |
| `call:decline` | `{ callId }` | Declines incoming call |
| `call:leave` | `{ callId }` | Leaves/ends active call |
| `call:offer` | `{ callId, targetUserId, offer }` | WebRTC SDP offer |
| `call:answer` | `{ callId, targetUserId, answer }` | WebRTC SDP answer |
| `call:iceCandidate` | `{ callId, targetUserId, candidate }` | Trickle ICE candidate |
| `call:mediaState` | `{ callId, isMuted?, isVideoOff?, isScreenSharing? }` | Broadcasts mic, camera, and screen-share state |

### Server -> Client Events

| Event | Handler Location | Behavior |
| --- | --- | --- |
| `onlineUsers` | `SocketContext` | Updates room online user list |
| `typing` | `SocketContext` | Updates room typing users with 3500ms safety timeout |
| `error` | `SocketContext`, `ChatRoom` | Surfaces socket errors inline |
| `chatMessage` | `ChatRoom` | Normalizes, deduplicates, caches, appends, marks read if focused |
| `systemMessage` | `ChatPage`, `ChatRoom` | Updates sidebar preview and appends centered pill |
| `messageEdited` | `ChatRoom` | Updates message content, `isEdited`, `editedAt`, and cache |
| `messageDeleted` | `ChatRoom` | Removes (`scope: 'me'`) or tombstones (`everyone`) in state + cache |
| `messageReactionUpdated` | `ChatRoom` | Updates reaction chips in state + cache |
| `chatCleared` | `ChatRoom` | Empties feed and clears room cache |
| `messagesDelivered` | `ChatRoom` | Upgrades outgoing tick status (never downgrades via `STATUS_RANK`) |
| `messagesRead` | `ChatRoom` | Upgrades outgoing ticks to `read` and clears unread badge |
| `roomCreated` / `roomUpdated` / `roomDeleted` | `ChatPage` | Syncs sidebar, active room, discover dialog, and cache |
| `joinRequestReceived` / `joinRequestResolved` | `ChatPage` | Updates badge counts, triggers chime/notification, adds approved group |
| `memberRemoved` | `ChatPage` | Removes room, clears its cached messages, falls back to General/first room |
| `dmRequestReceived` / `dmRequestResolved` | `ChatPage` | Updates DM requests modal/badge and direct room mapping |
| `userBlockUpdated` | `ChatPage` | Updates `isBlockedByMe` / `hasBlockedMe` on directory & active DM |
| `userPresenceUpdated` | `ChatPage` | Syncs `isOnline` / `lastSeen` across directory, rooms, and active DM |
| `newMessageNotification` | `ChatPage` | Updates preview, unread count, moves room to top, plays sound/notification |
| `call:activeUpdated` | `ChatPage` | Updates ongoing call banner on room |
| `call:incoming` | `CallContext` | Opens incoming call modal, starts ringtone, shows Browser Notification |
| `call:offer` / `call:answer` / `call:iceCandidate` | `CallContext` | Completes SDP negotiation & flushes queued ICE candidates |
| `call:participantJoined` / `call:participantLeft` | `CallContext` | Updates call participants, closes departed peer connection |
| `call:mediaStateUpdated` | `CallContext` | Syncs remote mute, video-off, and `isScreenSharing` flags |
| `call:declined` / `call:ended` | `CallContext` | Stops ringtones, cleans media/peers, plays end tone, shows notice |

---

## 8. Key Features & Implementation Details

### 8.1 Instant Cache-First Loading (`src/utils/chatCache.js`)

- Stores `cachedRooms` and a `messagesByRoom` `Map` capped at **100 latest messages per `roomId`**.
- **On `ChatPage` mount:** initializes `publicRooms` and `activeRoom` from `getCachedRooms()`, skips the blocking spinner on cache hit, and silently refreshes `GET /rooms` in the background.
- **On room switch in `ChatRoom`:**
  - Cache hit renders cached messages immediately (0 ms, `loadingHistory = false`) and scrolls to bottom while fetching fresh history silently in the background.
  - Cache miss shows the loading spinner until `GET /rooms/:roomId/messages` completes.
  - Background fetch failures do not wipe visible cached messages.
- **Cache sync:** updated via `upsertCachedMessage`, `transformCachedMessages`, `clearCachedRoomMessages`, and `deleteCachedRoomMessages` across all socket events and local actions.
- **Logout / expiry:** `AuthContext.clearLocalSession()` invokes `clearChatCache()` so stale data never leaks across accounts.

### 8.2 WhatsApp-Style Voice Messages

- **Recording (`MessageInput.jsx`):**
  - Displays a **Mic** button whenever text is empty, no file is selected, and edit mode is inactive.
  - Clicking starts `MediaRecorder` (`{ audio: true }`) selecting the first supported MIME from `audio/webm;codecs=opus`, `audio/webm`, `audio/ogg;codecs=opus`, `audio/ogg`, `audio/mp4`.
  - Strips codec parameters (e.g., `;codecs=opus`) so the uploaded `File` matches `boomchat-backend`'s MIME allowlist (`uploadMiddleware.js`).
  - Replaces the composer with a recording bar containing **Cancel**, a pulsing red dot (`.record-pulse-dot`), elapsed timer (`mm:ss`), and **Send**.
  - Stops microphone tracks and clears timers automatically on cancel, room switch, or unmount.
- **Upload (`ChatRoom.jsx`):** sends `FormData` containing `file`, `duration` (seconds rounded to 1 decimal), and optional `replyTo` to `POST /api/v1/rooms/:roomId/messages/media` with a 60s timeout and no manual `Content-Type` header.
- **Playback (`VoiceMessagePlayer.jsx`):**
  - Renders `msg.type === 'audio'` with Play/Pause button, MUI `Slider` seek bar, elapsed/total duration (`media.duration` fallback before metadata loads), and existing bubble timestamp + read ticks.
  - Uses a module-level `currentlyPlayingAudio` reference so starting one voice note immediately pauses any other playing voice note.

### 8.3 WebRTC Calling & Screen Sharing

- **`CallContext.js`:**
  - Fetches STUN/TURN config from `/rooms/call/ice-servers` (falls back to Google STUN).
  - Video calls fall back cleanly to audio-only if camera acquisition fails.
  - Buffers ICE candidates per peer until `remoteDescription` is set.
  - Screen sharing uses `navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })`, replaces outgoing video track via `videoSender.replaceTrack(screenTrack)` (or adds track if absent), tracks `screenStream` in state, listens for `screenTrack.onended` to restore `cameraTrackRef.current || null` (clearing `onended` on manual stop to avoid double-firing), and emits `call:mediaState` `{ callId, isScreenSharing }`.
- **`CallModal.jsx`:**
  - Renders incoming call dialog and full-screen active call overlay (1-to-1 with local PiP, or responsive grid for group calls).
  - Shows a `"You are sharing your screen"` banner with a **Stop** button below the top bar whenever `isScreenSharing` is true.
  - Previews `screenStream` on the presenter's own tile instead of the camera feed.
  - Displays a `"Presenting"` badge on screen-sharing tiles (remote and local) with `object-fit: contain`, dark `#000000` backdrop, and un-mirrored rendering (`mirror={false}`).

### 8.4 Message Safety, Linkifying & Status Ticks

- Plain-text URLs (`http://`, `https://`, `www.`) are rendered safely as React elements in `renderMessageText` (never `dangerouslySetInnerHTML`, validating `http:` / `https:` protocols only).
- Outgoing messages show status ticks guarded by `STATUS_RANK = { sent: 1, delivered: 2, read: 3 }` so older events never downgrade a tick.

### 8.5 Audio Notifications (`src/utils/sounds.js`)

- Synthesized purely via the browser **Web Audio API** (no external MP3 files required).
- Automatically unlocked on the first `pointerdown` / `keydown` event.
- Includes soft chimes for incoming messages and DM/group requests, looping melodic incoming ringtone, dual-tone outgoing ringback (440Hz + 480Hz), and descending call-end tone.
- Persisted toggle via `roomtalk_sound_enabled`.

### 8.6 Encryption & Security Note

- Message text and media captions are encrypted **at rest on the server** using **AES-256-GCM** (`enc:v1:` format in `boomchat-backend`).
- HTTPS/WSS should be enforced in production to encrypt data in transit.
- This is **not** client-side end-to-end encryption (E2EE).

---

## 9. Responsive Layout & Theming

- **Desktop (`lg+`):** slim 56px navigation rail + 320px `RoomSidebar` + fluid `ChatRoom` + toggleable 248px `OnlineUsersList` panel.
- **Tablet (`md`):** rail + sidebar + `ChatRoom`, with `OnlineUsersList` as a slide-over right `Drawer`.
- **Mobile (`< md`):** full-width `ChatRoom` with temporary left/right `Drawer`s for rooms/DMs and online users.
- **Theme:** `ThemeModeContext` syncs `document.documentElement.dataset.theme`, `colorScheme`, and `<meta name="theme-color">`; CSS custom properties (`--rt-*`) drive scrollbars, canvas dot background, and animations.

---

## 10. Scripts & Netlify Deployment

### Local Scripts

```bash
npm install
npm start               # Dev server at http://localhost:3000
npm test                # Jest / React Testing Library runner
npm run build           # Production bundle in build/
CI=true npm run build   # Strict build (treats ESLint warnings as errors)
```

### Netlify Deployment

1. Connect the repo in Netlify.
2. Build settings:
   - **Build command:** `CI=true npm run build`
   - **Publish directory:** `build`
3. Environment variables:
   - `REACT_APP_API_URL=https://<backend-host>/api/v1`
   - `REACT_APP_SOCKET_URL=https://<backend-host>`
4. Add SPA redirect fallback (`public/_redirects` containing `/* /index.html 200`, or equivalent `netlify.toml` redirect rule) so direct refreshes on `/chat` or `/auth` do not 404.
5. Add the Netlify origin to `boomchat-backend` CORS and Socket.io `origin` configuration with credentials enabled.
