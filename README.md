# Watch Party

Watch Party is an independent React and Vite learning clone for room-based viewing, real-time chat, friends, and online presence. Room chat and synchronized local-video playback are provided by a separate Node.js Socket.IO service, and chat history is stored in Cloud Firestore. Local video files are never uploaded: every member picks the same file on their own device and playback is kept in sync.

## Features

- Create, join, and edit owned rooms (change room name and avatar with image cropping), view room members and online counts.
- Send real-time room chat messages, browse persisted chat history, and edit or delete eligible messages.
- Express real-time live emoji reactions with a YouTube-style vertical reaction strip, spring pop animations, and organic floating paths.
- Send, accept, reject, and manage friend requests, including pending requests.
- Sign up and sign in with Firebase email/password or Google authentication, with automatic default display name and unique username reservation.
- View online/offline status and last-seen information backed by Realtime Database.
- Responsive room participant tiles with dynamic avatar-extracted soft radial gradients and role markers.
- Use preset room avatars and banners, or upload a custom room avatar through Cloudinary.
- Edit the account avatar and manage account, appearance, and notification settings.
- Watch a local video file together: each member picks the same file on their device (matched by name and extension, never uploaded) and play, pause, seek, skip, and speed changes stay synchronized with periodic clock sync and drift correction.
- Use the custom player's VLC-style keyboard shortcuts, and switch audio tracks or embedded subtitles locally; personal controls such as mute and fullscreen stay local.

## Tech stack

- Front end: React 18, Vite, React Router, Tailwind CSS, and the Firebase web SDK
- Chat and playback service: Node.js, Express, Socket.IO, and Firebase Admin
- Data: Cloud Firestore and Realtime Database (playback state lives only in service memory)
- Local media: mediabunny for audio-track probing and remux, plus custom MP4/Matroska parsers for embedded subtitles
- Media uploads: Cloudinary unsigned upload presets
- UI utilities: Lucide React and React Easy Crop

## Getting started

### Prerequisites

- Node.js 18 or later and npm
- A Firebase project with Authentication, Cloud Firestore, and Realtime Database enabled
- A Firebase service-account JSON credential for the private chat service
- A Cloudinary account and unsigned upload preset for custom avatar uploads

### Install and configure the front end

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install
```

Copy `.env.example` to `.env` and fill in the values for your Firebase web app, Realtime Database, optional chat-service URL, and Cloudinary account. In Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

The front end reads these environment variable names:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_CHAT_SERVER_URL`
- `VITE_CLOUDINARY_CLOUD_NAME`
- `VITE_CLOUDINARY_UPLOAD_PRESET`
- `VITE_CHAT_DEBUG` (optional, set to `true` for verbose chat and playback logging)

`VITE_CHAT_SERVER_URL` can be left empty for local development; the client then connects to the chat service on port 3001.

Start the front end:

```bash
npm run dev
```

### Run the chat and playback service

In a second terminal, install the service dependencies and copy its environment template. The same Socket.IO service handles room chat and synchronized local-video playback; playback state is kept in memory only, and room membership is read from Realtime Database.

```bash
cd server
npm install
```

```powershell
Copy-Item .env.example .env
```

Set the server variables in `server/.env`:

- `PORT`
- `FRONTEND_ORIGIN`
- `FIREBASE_DATABASE_URL`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `NODE_ENV`
- `CHAT_DEBUG` (optional, set to `true` for verbose socket logging)

`FIREBASE_SERVICE_ACCOUNT_JSON` must contain the Firebase Admin service-account JSON. Keep this credential in the ignored local `server/.env`; never commit it. Start the service from the `server/` directory:

```bash
npm run dev
```

The server package also provides `npm start` for a non-watch run.

### Available front-end scripts

- `npm run dev` starts the Vite development server.
- `npm run build` creates a production build in `dist/`.
- `npm run preview` serves the production build locally.

## Firebase setup

1. Create a Firebase project, register a web app, and set its web configuration in the matching `VITE_FIREBASE_*` variables.
2. Enable Email/Password and Google sign-in in Firebase Authentication.
3. Create a Cloud Firestore database. Its rules are in `firestore.rules`, and indexes are in `firestore.indexes.json`.
4. Create a Realtime Database in the Singapore region. Set its database URL in both `VITE_FIREBASE_DATABASE_URL` and the chat service's `FIREBASE_DATABASE_URL`. The Realtime Database rules cover user status, room membership and slots, room live status, and room shutdown signals.
5. Create a service account for the chat service and place its JSON in the local `FIREBASE_SERVICE_ACCOUNT_JSON` setting. The service verifies Firebase sign-in tokens and uses the Admin SDK to store chat history.
6. Install and authenticate with the Firebase CLI, select your project, and deploy the configured rules and indexes:

   ```bash
   npm install --global firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes,database
   ```

`firebase.json` points the CLI to `firestore.rules`, `firestore.indexes.json`, and `database.rules.json`. This checkout does not include a `.firebaserc`; `firebase use --add` selects a project for your local checkout.

## Cloudinary setup

Create an unsigned upload preset in Cloudinary. Set its name in `VITE_CLOUDINARY_UPLOAD_PRESET` and the account cloud name in `VITE_CLOUDINARY_CLOUD_NAME`. The client uses unsigned uploads; do not put a Cloudinary API secret in the app or its environment examples.

## Project structure

```text
public/                    Static images, icons, fonts, and videos
src/components/            Shared, dashboard, room, and settings components
src/context/               Authentication, friends, and settings state
src/data/                  Static data and options
src/pages/                 Application pages
src/services/              Firebase, chat, presence, room, avatar, and settings services
src/utils/                 Shared utilities
server/                    Socket.IO chat and playback-sync service, Firebase Admin setup
database.rules.json        Realtime Database security rules
firestore.rules            Cloud Firestore security rules
firestore.indexes.json     Cloud Firestore indexes
firebase.json              Firebase CLI configuration
```

This is an independent learning clone project and is not affiliated with or endorsed by Hyperbeam.

License: see [LICENSE](LICENSE).
