# roomtalk-frontend

Production-ready **Create React App** (`react-scripts`) frontend for **roomtalk**, a dark-mode real-time chat application built with Material UI, Socket.io, Axios, and React Router.

## Tech Stack

- **React 18** (`react-scripts` 5.0.1 — pure CRA, no Next.js / Vite)
- **Material UI v5** (`@mui/material`, `@mui/icons-material`, `@emotion/react`, `@emotion/styled`)
- **Socket.io Client** (`socket.io-client`)
- **Axios** (`axios`)
- **React Router v6** (`react-router-dom`)
- Plain CSS (`src/index.css`) only for custom scrollbars, dark canvas texture, and typing dot animation (no Tailwind CSS)

## Features

- **Authentication (`/auth`)**
  - Tabbed **Log In** (`identifier` = email or username + `password`) and **Register** (`email` + `username` + `password`) flows.
  - Persists JWT token and user profile in `localStorage` via `AuthContext`.
  - Validates existing token via `GET /api/auth/me` on reload and logs out cleanly on `401` responses.
  - Guest login is intentionally omitted since the app follows the registered Email + Username + Password account flow.
- **Chat Workspace (`/chat`)**
  - Responsive 3-column dark layout inspired by WhatsApp Web:
    - Left `RoomSidebar` (permanent on desktop, temporary `Drawer` on mobile) with search filter, public rooms, **Create Room** dialog, and **Direct Messages** user directory.
    - Center `ChatRoom` with top `AppBar`, active room details, online count toggle, mobile drawer toggle, logout button, scrollable message feed, date separators, sender avatars & timestamps, auto-scroll + scroll-to-bottom button, animated `TypingIndicator`, and `MessageInput` (blocks empty/whitespace messages).
    - Right `OnlineUsersList` panel (toggleable on large screens, slide-over `Drawer` on smaller screens).
- **Real-Time Lifecycle (`SocketContext`)**
  - Connects using `{ auth: { token } }` when authenticated and disconnects on logout.
  - Handles `joinRoom`, `leaveRoom`, `chatMessage`, `typing`, and `onlineUsers`.
  - Automatically re-joins the active room on reconnect.
  - Cleans up listeners on room switch and unmount so messages never duplicate.
- **Message History**
  - Fetches `GET /api/rooms/:roomId/messages` immediately when switching rooms.

## Folder Structure

```text
roomtalk-frontend/
├── public/
│   ├── index.html
│   └── manifest.json
├── src/
│   ├── api/
│   │   └── axiosClient.js
│   ├── components/
│   │   ├── ChatRoom.jsx
│   │   ├── CreateRoomDialog.jsx
│   │   ├── MessageInput.jsx
│   │   ├── OnlineUsersList.jsx
│   │   ├── RoomSidebar.jsx
│   │   └── TypingIndicator.jsx
│   ├── context/
│   │   ├── AuthContext.js
│   │   └── SocketContext.js
│   ├── pages/
│   │   ├── AuthPage.jsx
│   │   └── ChatPage.jsx
│   ├── theme/
│   │   └── theme.js
│   ├── App.js
│   ├── index.js
│   └── index.css
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

```env
REACT_APP_API_URL=http://localhost:5000
REACT_APP_SOCKET_URL=http://localhost:5000
```

- `REACT_APP_API_URL`: Backend REST API origin (without trailing slash; trailing `/api` is automatically stripped to avoid duplicate `/api/api/...` paths).
- `REACT_APP_SOCKET_URL`: Backend Socket.io server origin.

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
- `npm test` — Run CRA test runner.

## Expected Backend Contract

### REST Endpoints

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | `{ email, username, password }` | `{ token, user }` |
| `POST` | `/api/auth/login` | `{ identifier, password }` | `{ token, user }` |
| `GET` | `/api/auth/me` | — (Bearer token) | `{ user }` |
| `GET` | `/api/rooms` | — | `Room[]` or `{ rooms: Room[] }` |
| `POST` | `/api/rooms` | `{ name, description }` | `Room` or `{ room: Room }` |
| `POST` | `/api/rooms/direct` | `{ recipientId }` | `Room` or `{ room: Room }` |
| `GET` | `/api/users` | — | `User[]` or `{ users: User[] }` |
| `GET` | `/api/rooms/:roomId/messages` | — | `Message[]` or `{ messages: Message[] }` |

### Socket.io Events

Handshake authentication passes `{ auth: { token } }`.

| Event | Direction | Payload |
| --- | --- | --- |
| `joinRoom` | Client -> Server | `{ roomId }` |
| `leaveRoom` | Client -> Server | `{ roomId }` |
| `chatMessage` | Client <-> Server | Client emits `{ roomId, content }`; server broadcasts normalized message object |
| `typing` | Client <-> Server | Client emits `{ roomId, isTyping }`; server broadcasts `{ roomId, userId, username, isTyping }` |
| `onlineUsers` | Server -> Client | `User[]` or `{ roomId, users: User[] }` |

## Deploying to Netlify

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. In Netlify, choose **Add new site** -> **Import an existing project**.
3. Configure the build settings:
   - **Build command:** `npm run build`
   - **Publish directory:** `build`
4. Add environment variables in **Site configuration -> Environment variables**:
   - `REACT_APP_API_URL` = `https://your-backend-api-url.com`
   - `REACT_APP_SOCKET_URL` = `https://your-backend-socket-url.com`
5. Configure SPA fallback routing for React Router (so refreshing `/chat` or `/auth` does not 404). Either:
   - Create `public/_redirects` containing `/* /index.html 200`, or
   - Add a `netlify.toml` at the repo root:
     ```toml
     [[redirects]]
       from = "/*"
       to = "/index.html"
       status = 200
     ```
6. Ensure your backend CORS policy and Socket.io CORS `origin` include your deployed Netlify URL (`https://<your-site>.netlify.app`).
7. Click **Deploy site**.

> **Note:** On Netlify, `CI=true` treats ESLint warnings as build errors. All source files in this repo are written cleanly without unused imports or hook-dependency warnings.
