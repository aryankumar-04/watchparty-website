# Watch Party

Watch Party is an independent React and Vite learning clone inspired by Hyperbeam for room-based video watching, real-time chat, voice/video calls, friends, and online presence. Room chat and synchronized local-video playback are managed by a companion Node.js Socket.IO server, chat history is persisted in Cloud Firestore, and real-time audio/video calls are powered by LiveKit. Local video files are never uploaded: every room member selects their own copy of the video file locally, and playback, clock drift, audio tracks, and subtitles are synchronized across the room.

## Features

- **Watch party rooms with synced playback**: Watch local video files together. Each participant selects the matching video file on their device (never uploaded) and play, pause, seek, skip, and playback speed stay synchronized across members with periodic clock sync and drift correction. Includes VLC-style keyboard shortcuts, audio track switching, embedded subtitle selection, and personal controls (volume, mute, fullscreen).
- **Real-time chat & reactions**: Send room chat messages with persisted Firestore history, edit/delete eligible messages, express real-time live emoji reactions with vertical floating pop animations, and search and send animated GIFs via Klipy.
- **Voice & video calls (LiveKit)**: Multi-user audio and video calls inside rooms with microphone, webcam, and screen share controls, voice activity visualizers, audio level meters, signal quality bars, and media permission dialogs.
- **Friends system**: Search users by username, send friend requests, accept or reject incoming requests, manage pending sent requests, and view friend lists with live presence.
- **Authentication**: Sign up and sign in using Firebase email/password or Google authentication, featuring automated display names, avatars, and unique username reservations.
- **Real-time presence & status**: Track online/offline status and last-seen timestamps, plus room members and online counts, with Firebase Realtime Database.
- **Room avatars and banners**: New rooms receive randomly selected built-in avatar and banner artwork. Owners can edit room details and upload a custom room avatar using Cloudinary's unsigned upload preset.
- **User settings**: Edit account profile details and avatars, and manage notification preferences and application settings.

## Tech Stack

- **Frontend**: React 18, Vite, React Router 7, Tailwind CSS, Firebase Web SDK (Auth, Firestore, Realtime Database, Analytics)
- **Real-Time Calling**: LiveKit Client SDK (`livekit-client`), `@livekit/components-react`
- **Companion Server**: Node.js, Express, Socket.IO, Firebase Admin SDK, LiveKit Server SDK (`livekit-server-sdk`)
- **Databases**: Cloud Firestore (user profiles, rooms, chat history) and Firebase Realtime Database (presence, slots, online status)
- **Local Media Engine**: mediabunny (audio probing & remuxing), mp4box & custom EBML parsers for embedded subtitles
- **Media Uploads**: Cloudinary (unsigned upload preset for avatars)
- **Icons & UI**: Lucide React, React Easy Crop

## Getting Started

### Prerequisites

- Node.js 18 or later and npm
- A Firebase project with Authentication, Cloud Firestore, and Realtime Database enabled
- A Firebase service account JSON credential for the backend server
- A Cloudinary account with an unsigned upload preset
- *(Optional)* A LiveKit Cloud project or self-hosted instance (for voice/video calling)
- *(Optional)* A Klipy API key (for in-chat GIF search)

### 1. Install and Configure the Frontend

Clone the repository and install frontend dependencies:

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install
```

Copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

The frontend uses the following environment variable names (leave values empty or populate with your credentials):

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_CHAT_SERVER_URL`
- `VITE_KLIPY_KEY`
- `VITE_CLOUDINARY_CLOUD_NAME`
- `VITE_CLOUDINARY_UPLOAD_PRESET`
- `VITE_CHAT_DEBUG`

`VITE_CHAT_SERVER_URL` can be left blank during local development when running with the default Vite proxy.

Start the Vite development server:

```bash
npm run dev
```

Available frontend npm scripts:
- `npm run dev`: Starts the local Vite development server with host exposure.
- `npm run build`: Generates the production build output in `dist/`.
- `npm run preview`: Locally previews the production build.

### 2. Run the Backend Companion Server

In a second terminal window, install server dependencies and configure its environment:

```bash
cd server
npm install
Copy-Item .env.example .env
```

Configure the environment variables in `server/.env`:

- `PORT`
- `FRONTEND_ORIGIN`
- `FIREBASE_DATABASE_URL`
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `NODE_ENV`
- `CHAT_DEBUG`
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

`FIREBASE_SERVICE_ACCOUNT_JSON` must contain the stringified Firebase Admin service account JSON credentials. This file is git-ignored; never commit production credentials.

Start the server:

```bash
npm run dev
```

The server package also supports `npm start` for production environments.

## Firebase Setup

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/) and register a Web application.
2. Under **Authentication**, enable the **Email/Password** and **Google** sign-in providers.
3. Under **Firestore Database**, create a database. Security rules are defined in `firestore.rules`, and composite indexes are defined in `firestore.indexes.json`.
4. Under **Realtime Database**, create a database instance in the Singapore region (`asia-southeast1`). Provide its database URL in `VITE_FIREBASE_DATABASE_URL` and `FIREBASE_DATABASE_URL`. Security rules are defined in `database.rules.json` (managing presence, room slots, live lease tokens, and shutdown broadcasts).
5. In **Project Settings** > **Service accounts**, generate a private key and place its JSON content into `FIREBASE_SERVICE_ACCOUNT_JSON` in `server/.env`.
6. Deploy the rules and indexes with the Firebase CLI:

   ```bash
   npm install --global firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes,database
   ```

`firebase.json` automatically maps to `firestore.rules`, `firestore.indexes.json`, and `database.rules.json`.

## Cloudinary Setup

Create an account on [Cloudinary](https://cloudinary.com/) and set up an **Unsigned Upload Preset**:
1. Go to **Settings** > **Upload** > **Upload presets** and add a new unsigned preset.
2. Set the preset name in `VITE_CLOUDINARY_UPLOAD_PRESET`.
3. Set your account cloud name in `VITE_CLOUDINARY_CLOUD_NAME`.
4. The client uses direct unsigned uploads for room and user avatars; no API secret is required or stored on the client.

## Project Structure

```text
public/                    Static icons, logos, fonts, design assets, and video clips
server/                    Express + Socket.IO server, Firebase Admin, and LiveKit token handler
src/
  components/
    common/                Re-usable UI components (Sidebar, Avatar, Toast, Modals)
    dashboard/             Room creation, editing, room cards, and skeletons
    room/                  Playback controls, video player, chat panel, LiveKit controls, subtitles
    settings/              User profile, appearance, and notification settings
  context/                 React contexts (AuthContext, FriendsContext, SettingsContext, LiveKitCallContext)
  data/                    Mock data and UI presets
  pages/                   Landing page, Authentication, Dashboard, Room View, Friends, Settings
  services/                Firebase Web SDK, chat sockets, presence, Cloudinary, Klipy, LiveKit
  utils/                   Audio track engine, subtitle parsers, image crop, color utilities
database.rules.json        Firebase Realtime Database security rules
firebase.json              Firebase CLI configuration
firestore.indexes.json     Cloud Firestore composite index specifications
firestore.rules            Cloud Firestore security rules
```

## Disclaimer & License

This is an independent educational learning clone project and is not affiliated with, endorsed by, or sponsored by Hyperbeam.

Licensed under the MIT License - see [LICENSE](LICENSE) for details.
