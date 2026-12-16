<div align="center">

  <img src="./public/assets/design/logo.svg" alt="Hyperbeam Watch Party Logo" width="96" height="96" />

  # Aryan Kumar Gupta | Hyperbeam Watch Party

  <p align="center">
    <strong>A real-time watch party web application with synchronized local video playback, room chat, live voice &amp; video calls, and friend presence.</strong>
  </p>

  <p align="center">
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge&logo=opensourceinitiative&logoColor=white" alt="License MIT" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React_18-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB" alt="React 18" /></a>
    <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite_6-%23646CFF.svg?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 6" /></a>
    <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" /></a>
    <a href="https://firebase.google.com/"><img src="https://img.shields.io/badge/Firebase-DD2C00?style=for-the-badge&logo=firebase&logoColor=white" alt="Firebase" /></a>
    <a href="https://socket.io/"><img src="https://img.shields.io/badge/Socket.IO-010101?style=for-the-badge&logo=socketdotio&logoColor=white" alt="Socket.IO" /></a>
    <a href="https://livekit.io/"><img src="https://img.shields.io/badge/LiveKit-111111?style=for-the-badge&logo=livekit&logoColor=white" alt="LiveKit" /></a>
    <a href="https://render.com/"><img src="https://img.shields.io/badge/Render-Deployed-46E3B7.svg?style=for-the-badge&logo=render&logoColor=white" alt="Render" /></a>
  </p>

  <p align="center">
    <em>Watch together without uploading video files — playback, chat, reactions, and WebRTC calls stay synchronized across every connected device.</em>
  </p>

  <p align="center">
    <strong>🔗 Live Demo: <a href="https://watchparty-frontend-dxio.onrender.com/">watchparty-frontend-dxio.onrender.com</a></strong>
  </p>

</div>

---

## 📖 Table of Contents

- [📸 Preview](#-preview)
- [✨ About The Project](#-about-the-project)
  - [🎯 For Users](#-for-users)
  - [💻 For Developers](#-for-developers)
- [🚀 Key Features](#-key-features)
- [🔄 How Sync Works](#-how-sync-works)
- [🔧 Tech Stack](#-tech-stack)
- [📂 Project Structure](#-project-structure)
- [🏁 Getting Started](#-getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Variables](#environment-variables)
  - [Firebase & LiveKit Setup](#firebase--livekit-setup)
  - [Running Locally](#running-locally)
  - [Production Build](#production-build)
- [🌐 Deployment (Render)](#-deployment-render)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)
- [📫 Contact & Connect](#-contact--connect)

---

## 📸 Preview

<p align="center">
  <em>A walkthrough of the landing page, authentication, rooms dashboard, friends list, settings, and live watch party room.</em>
</p>

<!-- Screenshots folder: ./public/screenshorts -->
<table align="center" width="100%">
  <tr>
    <td align="center" width="50%">
      <a href="./public/screenshorts/01_landing_page.png"><img src="./public/screenshorts/01_landing_page.png" alt="Landing Page" width="100%" /></a><br />
      <sub><b>01 · Landing Page</b></sub>
    </td>
    <td align="center" width="50%">
      <a href="./public/screenshorts/02_login.png"><img src="./public/screenshorts/02_login.png" alt="Login" width="100%" /></a><br />
      <sub><b>02 · Login</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <a href="./public/screenshorts/03_rooms.png"><img src="./public/screenshorts/03_rooms.png" alt="Rooms" width="100%" /></a><br />
      <sub><b>03 · Rooms</b></sub>
    </td>
    <td align="center" width="50%">
      <a href="./public/screenshorts/04_friends.png"><img src="./public/screenshorts/04_friends.png" alt="Friends" width="100%" /></a><br />
      <sub><b>04 · Friends</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <a href="./public/screenshorts/05_settings.png"><img src="./public/screenshorts/05_settings.png" alt="Settings" width="100%" /></a><br />
      <sub><b>05 · Settings</b></sub>
    </td>
    <td align="center" width="50%">
      <a href="./public/screenshorts/06_watch_party.png"><img src="./public/screenshorts/06_watch_party.png" alt="Inside a Watch Party" width="100%" /></a><br />
      <sub><b>06 · Inside a Watch Party</b></sub>
    </td>
  </tr>
</table>

---

## ✨ About The Project

**Hyperbeam Watch Party** is a full-stack real-time watch party platform built with React, Vite, Firebase, Socket.IO, and LiveKit. It lets friends watch local video files together in lockstep while talking over voice/video calls and chatting with GIFs and live reactions.

### 🎯 For Users

- **Private & Public Rooms**: Create rooms with custom names, banners, and avatars (up to 10 members per room), and invite friends with a 10-character shareable `/room/<code>` link.
- **Zero-Upload Watch Parties**: Everyone selects the matching video file directly from their own device—no waiting on multi-gigabyte uploads or degraded re-encoding.
- **Synced Controls Across Devices**: Play, pause, seek, ±10s skip, and playback speed stay aligned for everyone in the room.
- **Voice, Video & Chat Together**: Hop on LiveKit audio/video calls, exchange real-time messages and Klipy GIFs, and pop floating emoji reactions on screen.
- **Friends & Live Status**: Add friends by `Name#1234` username, manage pending requests, and see real-time online/offline status and last-seen timestamps.

### 💻 For Developers

Under the hood, the repository separates persistent state, ephemeral presence, real-time room events, and WebRTC media across specialized services:

- **React 18 + Vite Frontend (`src/`)**: Manages routing, guarded Firestore transactions, local byte-slice media parsing (`mediabunny`, `mp4box`, `ebml`), NTP-style clock offset synchronization, and LiveKit WebRTC room orchestration.
- **Express + Socket.IO Companion Server (`server/`)**: Verifies Firebase ID tokens and Realtime Database membership (`roomMembers/<code>/<uid>`), maintains server-authoritative playback state with token-bucket rate limiting, batches chat history into Firestore (`chatBatches`), applies adaptive load thinning to live reactions, and mints short-lived LiveKit JWTs via `POST /livekit-token`.
- **Cloud Firestore & Realtime Database**: Firestore stores user profiles, unique `usernames`, `rooms`, `joinedRooms`, `roomCodes` mirrors, paired friend records, and batched chat history (`firestore.rules`), while RTDB handles multi-tab `onDisconnect` online presence, last-seen timestamps, 10-slot room occupancy leases, and room shutdown signals (`database.rules.json`).

---

## 🚀 Key Features

### 🔐 Authentication & Profiles
- **Email/Password & Google Sign-In**: Firebase Authentication with `browserLocalPersistence`, two-step account signup, and automatic unique `Name#1234` username reservation.
- **Profile & Account Controls**: Update display name, username (`Name#1234`), password (create or change), custom cropped avatars uploaded via Cloudinary (`react-easy-crop`), profile accent color, autoplay preferences, and full account deletion.

### 🏠 Rooms & Access Management
- **Public & Private Visibility**: Public rooms can be joined via shareable 10-character room links; private rooms restrict entry to the room owner and designated admins.
- **Room Roles & Customization**: Promote or demote room admins, remove members, shut down a room for all connected participants, or customize room title, description, and avatar.
- **10-Slot Live Occupancy**: Real-time member tracking via RTDB `roomMembers`, `roomSlots`, and `roomLive` lease tokens with automatic reconnect handling.

### 🎬 Synchronized Local Playback & Media Engine
- **Synced Playback Controls**: Server-authoritative `play`, `pause`, `seek`, `±10s skip`, and `0.5x`–`3x` speed controls with periodic drift detection and correction.
- **File Matching**: Members match by filename and extension (`mp4`, `m4v`, `webm`, `ogg`, `ogv`, `mov`, `mkv`, `avi`, `mpg`, `mpeg`, `3gp`, `ts`, `wmv`, `flv`) without uploading any video data.
- **Embedded Audio & Subtitle Tracks**: Client-side byte-slice inspection (`mediabunny`, `mp4box`, `ebml`) switches embedded audio tracks via Web Audio and renders embedded MP4 (`tx3g`) / MKV / WebM text subtitles with customizable styling.
- **Personal Player Controls**: Per-user volume, mute, brightness, fullscreen, touch gestures, and keyboard shortcuts (`Space`/`Backspace`, `←`/`→`, `-`/`+`, `F`, `M`).

### 💬 Real-Time Chat & Floating Reactions
- **Persisted Room Chat**: Socket.IO messaging with optimistic delivery states, typing indicators, configurable slow mode (`2s` to `1h`), message editing/deletion (15-minute owner window + admin moderation), and scroll-up pagination of Firestore `chatBatches`.
- **Klipy GIFs & Emoji Picker**: Search and send trending or queried GIFs via Klipy alongside an inline emoji picker.
- **Floating Live Reactions**: Send `heart`, `happy`, `party`, `flushed`, and `100` reactions animated smoothly over the room, backed by server-side batching and adaptive load thinning.

### 🎙️ LiveKit Voice & Video Calls
- **Multi-User Audio & Video**: Toggle microphone (with echo cancellation, noise suppression, and auto-gain control) and camera (720p VP8 simulcast) inside any room.
- **Call Diagnostics & Recovery**: Live voice activity visualizers, signal quality bars, autoplay-blocked resume banner, reconnection status banners, and hardware permission guidance modals.

### 👥 Friends & Live Presence
- **Username Lookup & Paired Requests**: Search users by `Name#1234`, send friend requests, accept or reject incoming requests, cancel outgoing requests, and remove friends atomically under strict Firestore rules.
- **Online Status & Last Seen**: Multi-connection RTDB status tracking (`status/<uid>`) with automatic offline fallback and last-seen timestamps.

---

## 🔄 How Sync Works

Video files **never leave the user's device**. Each participant selects a local copy of the video file in their browser, and the browser plays it directly via a local object URL while Socket.IO keeps everyone synchronized:

1. **Presence & Socket Verification**: Entering a room claims an RTDB occupancy slot (`roomSlots` / `roomMembers`). Both the playback Socket.IO handler and chat/reaction Socket.IO handler verify the user's Firebase ID token and confirm active RTDB membership before joining the room channel.
2. **Clock Offset Calibration (`clock:sync`)**: The client exchanges 5 `clock:sync` pings containing `t0`, picks the sample with the lowest round-trip time, and stores `serverTimeOffsetMs` to translate between local and server clocks.
3. **File Selection & Matching (`file:select`)**: Only `{ name, extension, duration }` metadata is sent to `playbackServer.js`. Matching is checked case-insensitively on filename and extension—members with the same file enter the `matched` state and snap to the room's current position.
4. **Authoritative State & Drift Correction**: Every `playback:play`, `playback:pause`, `playback:seek`, `playback:skip`, and `playback:speed` event updates the server's in-memory room state (`position`, `playing`, `speed`, `updatedAt`) and broadcasts `playback:state`. Every 3 seconds, `useLocalPlaybackSync.js` computes the expected position `position + (serverNow - updatedAt) * speed` and corrects drift exceeding `0.3s` (nudge or seek).

```mermaid
flowchart LR
  User["Browser Client (React + Local Video)"]

  subgraph Firebase["Firebase Services"]
    Auth["Firebase Auth (ID Tokens)"]
    Firestore["Cloud Firestore (Profiles, Rooms, Friends, Chat Batches)"]
    RTDB["Realtime Database (Online Status, Room Slots & Members)"]
  end

  subgraph Backend["Companion Server (Express + Socket.IO)"]
    Playback["Playback Sync (clock:sync, file:select, playback:*)"]
    Chat["Chat & Reactions (chat:*, reaction:*)"]
    TokenAPI["POST /livekit-token (JWT Minting)"]
  end

  LiveKit["LiveKit SFU (WebRTC Audio & Video)"]

  User -->|"Sign in / Refresh ID Token"| Auth
  User -->|"Read & Write Rooms, Friends, Settings"| Firestore
  User -->|"Presence Heartbeat & Room Slot Lease"| RTDB
  User -->|"Socket.IO + Firebase ID Token"| Playback
  User -->|"Socket.IO + Firebase ID Token"| Chat
  User -->|"POST /livekit-token (Bearer ID Token)"| TokenAPI
  TokenAPI -->|"Verify Token & Membership, Issue 10m JWT"| User
  User -->|"WebRTC Audio & Video Streams"| LiveKit

  Playback -.->|"Verify roomMembers"| RTDB
  Chat -.->|"Persist chatBatches"| Firestore
  Chat -.->|"Verify roomMembers"| RTDB
  TokenAPI -.->|"Verify roomMembers"| RTDB
```

---

## 🔧 Tech Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=react,js,vite,tailwind,firebase,nodejs,express,html,css,git,github" alt="Tech Stack Icons" />
</p>

| Category | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | [React 18](https://react.dev/) | Component architecture, hooks, and real-time room state |
| **Build Tooling** | [Vite 6](https://vite.dev/) | Fast HMR dev server, local HTTPS (`basicSsl`), and production bundling |
| **Routing** | [React Router 7](https://reactrouter.com/) | Public/protected routes and shareable `/room/:id` URLs |
| **Styling & Icons** | [Tailwind CSS 3](https://tailwindcss.com/) & [Lucide React](https://lucide.dev/) | Utility-first styling, custom theme tokens, and UI icons |
| **Backend Server** | [Node.js](https://nodejs.org/) & [Express 4](https://expressjs.com/) | HTTP API (`/health`, `/livekit-token`), CORS origin validation, and lifecycle management |
| **Real-Time Transport** | [Socket.IO 4](https://socket.io/) | Playback synchronization, clock sync, live chat, typing, and reaction batches |
| **Audio & Video Calls** | [LiveKit](https://livekit.io/) (`livekit-client`, `@livekit/components-react`, `livekit-server-sdk`) | WebRTC SFU room connections, VP8 simulcast video, audio rendering, and JWT access tokens |
| **Auth & Databases** | [Firebase](https://firebase.google.com/) (Auth, Firestore, Realtime Database, Admin SDK) | User auth, relational/document data, security rules, batched chat storage, and live presence |
| **Local Media Engine** | [mediabunny](https://mediabunny.dev/), [mp4box](https://gpac.github.io/mp4box.js/), [ebml](https://www.npmjs.com/package/ebml) | Byte-slice audio track remuxing and embedded subtitle extraction in-browser |
| **Media & GIFs** | [Cloudinary](https://cloudinary.com/) & [Klipy](https://klipy.com/) | Unsigned direct image uploads for avatars (`react-easy-crop`) and in-chat GIF search |
| **Hosting** | [Render](https://render.com/) | Static Site hosting for the frontend and Web Service hosting for the companion server |

---

## 📂 Project Structure

```text
watchparty-website-main/
├── public/                             # Static public assets served at root
│   ├── assets/
│   │   ├── design/                     # Brand logos (logo.svg, logo.png), default avatar, UI artwork
│   │   ├── fonts/                      # Self-hosted LatoLatin and Plein web fonts
│   │   ├── icons/                      # Favicons, social icons, and default room avatars
│   │   ├── images/                     # Landing page graphics, room banners, and feature cards
│   │   └── videos/                     # Landing page preview videos (.mp4 and .webm)
│   └── screenshorts/                   # README preview screenshots (01–06)
├── server/                             # Companion Node.js + Express + Socket.IO server
│   ├── chatServer.js                   # Room chat, typing, slow mode, moderation, Firestore batching
│   ├── diagnostics.js                  # Structured server rejection logging
│   ├── firebase.js                     # Firebase Admin SDK initialization (Auth, Firestore, RTDB)
│   ├── index.js                        # Express app, CORS, Socket.IO auth middleware, graceful shutdown
│   ├── livekitToken.js                 # POST /livekit-token route with rate limiting & RTDB checks
│   ├── playbackServer.js               # Authoritative room playback state, clock sync & rate limits
│   ├── reactionServer.js               # Reaction batching & adaptive server-load thinning
│   ├── .env.example                    # Backend environment variable template
│   └── package.json                    # Backend dependencies and scripts
├── src/
│   ├── components/
│   │   ├── common/                     # AppSidebar, Avatar, Protected/Public routes, Toast, Inbox
│   │   ├── dashboard/                  # Create/Edit/Delete room dialogs, RoomCard, image cropper
│   │   ├── room/                       # LocalVideoPlayer, useLocalPlaybackSync, RoomRightPanel, LiveKit dock
│   │   │   ├── settings/               # Room settings tabs (Overview, Members, Invites, Experimental)
│   │   │   └── subtitles/              # Subtitle overlay, speed panel, audio/subtitle track selectors
│   │   └── settings/                   # Account, Notification, Subscription, and Integration views
│   ├── context/                        # AuthContext, SettingsContext, FriendsContext, LiveKitCallContext
│   ├── data/                           # UI constants and preset options
│   ├── pages/                          # Landing, Login, SignupStep1/2, RoomsDashboard, RoomView, Friends, Settings
│   ├── services/                       # Firebase SDK, Socket.IO clients, RTDB presence, Cloudinary, Klipy, LiveKit
│   ├── utils/                          # AudioSwitchEngine, byte-slice subtitle parsers, image crop, formatting
│   ├── App.jsx                         # Root router and global context providers
│   ├── index.css                       # Global styles, theme variables, and Tailwind layers
│   └── main.jsx                        # React application entry point
├── .env.example                        # Frontend environment variable template
├── .gitignore                          # Git exclusions (.env, server/.env, service accounts, build artifacts)
├── database.rules.json                 # Firebase Realtime Database security rules
├── firebase.json                       # Firebase CLI mapping for Firestore & RTDB rules/indexes
├── firestore.indexes.json              # Cloud Firestore composite index definitions
├── firestore.rules                     # Cloud Firestore security rules
├── index.html                          # Single-page application HTML entry point
├── LICENSE                             # MIT License
├── package.json                        # Frontend dependencies and scripts
├── tailwind.config.js                  # Tailwind CSS configuration
└── vite.config.js                      # Vite dev server (HTTPS on :3000) and backend proxy (/socket.io, /livekit-token)
```

---

## 🏁 Getting Started

Follow these steps to run both the frontend and companion backend server locally.

### Prerequisites

- [Node.js](https://nodejs.org/) (`18.x` or higher) and `npm`
- A [Firebase](https://console.firebase.google.com/) project with **Authentication**, **Cloud Firestore**, and **Realtime Database** enabled, plus a **Service Account** private key JSON
- A [LiveKit](https://livekit.io/) Cloud project (or self-hosted LiveKit server) for voice/video calls
- A [Cloudinary](https://cloudinary.com/) account with an **unsigned upload preset** for profile and room avatars
- *(Optional)* A [Klipy](https://klipy.com/) API key for in-chat GIF search

### Installation

Clone the repository and install dependencies for both the frontend and the backend server:

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install

cd server
npm install
cd ..
```

### Environment Variables

1. **Frontend (`.env` in the project root)**:

   ```bash
   cp .env.example .env
   ```

   Populate `.env` with your credentials (leave `VITE_CHAT_SERVER_URL` empty in local development so Vite's proxy forwards requests to `localhost:3001`):

   ```env
   VITE_FIREBASE_API_KEY=your_firebase_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your-project-id
   VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   VITE_FIREBASE_MEASUREMENT_ID=your_measurement_id
   VITE_FIREBASE_DATABASE_URL=https://your-project-default-rtdb.region.firebasedatabase.app
   VITE_CHAT_SERVER_URL=
   VITE_KLIPY_KEY=your_klipy_api_key
   VITE_CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
   VITE_CLOUDINARY_UPLOAD_PRESET=your_unsigned_upload_preset
   VITE_CHAT_DEBUG=false
   ```

2. **Backend (`server/.env`)**:

   ```bash
   cp server/.env.example server/.env
   ```

   Populate `server/.env` with your Firebase Admin service account JSON (single-line stringified) and LiveKit credentials:

   ```env
   PORT=3001
   FRONTEND_ORIGIN=https://localhost:3000,http://localhost:3000
   FIREBASE_DATABASE_URL=https://your-project-default-rtdb.region.firebasedatabase.app
   FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"...","private_key":"...","client_email":"..."}
   NODE_ENV=development
   CHAT_DEBUG=false
   LIVEKIT_URL=wss://your-livekit-project.livekit.cloud
   LIVEKIT_API_KEY=your_livekit_api_key
   LIVEKIT_API_SECRET=your_livekit_api_secret
   ```

> **Security Note:** Never commit `.env`, `server/.env`, or service account JSON files. Both `.env` and `server/.env` are excluded in `.gitignore` and `server/.gitignore`.

### Firebase & LiveKit Setup

1. **Firebase Authentication**: Enable **Email/Password** and **Google** sign-in providers in the Firebase Console.
2. **Cloud Firestore & Realtime Database**: Create both databases and deploy the included security rules and indexes using the Firebase CLI:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes,database
   ```

3. **Firebase Service Account**: Under **Project Settings → Service accounts**, generate a private key JSON and paste its stringified content into `FIREBASE_SERVICE_ACCOUNT_JSON` inside `server/.env`.
4. **LiveKit**: Create a LiveKit project and copy its WebSocket URL, API Key, and API Secret into `server/.env`.
5. **Cloudinary**: Create an **Unsigned** upload preset in **Settings → Upload → Upload presets** and set `VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET` in `.env`.

### Running Locally

Start the backend server in one terminal (`http://localhost:3001` by default):

```bash
cd server
npm run dev
```

Start the frontend Vite server in a second terminal (`https://localhost:3000` with `@vitejs/plugin-basic-ssl` in dev mode, automatically proxying `/socket.io`, `/livekit-token`, and `/health` to `http://localhost:3001`):

```bash
npm run dev
```

### Production Build

Build the frontend static bundle into `dist/` and preview it locally:

```bash
npm run build
npm run preview
```

Start the backend server in production mode:

```bash
cd server
npm start
```

---

## 🌐 Deployment (Render)

This project runs as two services on [Render](https://render.com/): a **Static Site** for the React frontend and a **Web Service** for the Node.js companion server.

### 1. Backend Web Service (`server/`)

1. In the Render Dashboard, click **New + → Web Service** and connect this repository.
2. Configure the service settings:
   - **Root Directory**: `server`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
3. Add the following **Environment Variables** in Render:
   - `NODE_ENV` = `production`
   - `FRONTEND_ORIGIN` = `https://watchparty-frontend-dxio.onrender.com` *(comma-separated if allowing multiple origins, no trailing slash)*
   - `FIREBASE_DATABASE_URL`
   - `FIREBASE_SERVICE_ACCOUNT_JSON`
   - `LIVEKIT_URL`
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
   - `CHAT_DEBUG` *(optional, `false` in production)*

### 2. Frontend Static Site (`.`)

1. Click **New + → Static Site** and connect the same repository.
2. Configure the build settings:
   - **Root Directory**: *(leave blank / repo root)*
   - **Build Command**: `npm install && npm run build`
   - **Publish Directory**: `dist`
3. Under **Redirects/Rewrites**, add an SPA catch-all rewrite rule so client-side routes like `/room/:id` and `/friends` resolve properly:
   - **Source**: `/*`
   - **Destination**: `/index.html`
   - **Action**: `Rewrite`
4. Add all `VITE_*` **Environment Variables** in Render:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_MEASUREMENT_ID`
   - `VITE_FIREBASE_DATABASE_URL`
   - `VITE_CHAT_SERVER_URL` = *your deployed Render backend Web Service URL (e.g., `https://your-backend.onrender.com`)*
   - `VITE_KLIPY_KEY`
   - `VITE_CLOUDINARY_CLOUD_NAME`
   - `VITE_CLOUDINARY_UPLOAD_PRESET`
   - `VITE_CHAT_DEBUG` *(optional)*

> **Note:** Also add your deployed frontend domain to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works in production.

---

## 🤝 Contributing

Contributions, issues, and feature suggestions are welcome!

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for full details.

```text
Copyright (c) 2026 aryankumar-04
```

---

## 📫 Contact & Connect

<div align="center">

  <h3>Aryan Kumar Gupta</h3>
  <p>Software Engineer &amp; AI Enthusiast</p>

  <p>
    <a href="mailto:contact.aryankgupta@gmail.com"><img src="https://img.shields.io/badge/Email-contact.aryankgupta%40gmail.com-D14836?style=for-the-badge&logo=gmail&logoColor=white" alt="Email" /></a>
    <a href="https://linkedin.com/in/aryankumargupta04"><img src="https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn" /></a>
    <a href="https://github.com/aryankumar-04"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub" /></a>
    <a href="https://x.com/aryankumar_04"><img src="https://img.shields.io/badge/X-000000?style=for-the-badge&logo=x&logoColor=white" alt="X" /></a>
  </p>

</div>
