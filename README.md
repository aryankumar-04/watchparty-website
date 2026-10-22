# Watch Party

Watch Party is a React and Vite learning clone for watch party rooms, room membership, and friends. It uses Firebase for authentication and room/account data, Realtime Database for presence, and Cloudinary for custom avatar uploads.

## Features

- Create rooms and join rooms by code or link, with room cards for owned and joined rooms.
- See live room membership and unique online counts, with a maximum of 10 members per room.
- View room online/offline status, account online/offline status, and last-seen time.
- Use the room's browser/media area, chat interface, queue, and history panel.
- Sign in with email/password or Google through Firebase Authentication.
- Send, accept, reject, and manage friend requests, including pending requests.
- Choose room avatars and banners, including preset avatars and optional Cloudinary images.
- Edit the account avatar in Settings and manage account, appearance, and notification preferences.

The room page provides a watch-together interface, but synchronized media playback and persisted shared chat are not implemented in this client yet.

## Tech stack

- React 18, Vite, and React Router
- Tailwind CSS and PostCSS
- Firebase Authentication, Cloud Firestore, and Realtime Database
- Cloudinary image uploads
- Lucide React and React Easy Crop

## Getting started

### Prerequisites

- Node.js 18 or later
- npm
- A Firebase project and a Cloudinary account for custom avatar uploads

### Install and configure

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install
```

Copy `.env.example` to `.env` and fill in the values for your Firebase web app and Cloudinary upload preset. In Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

The app reads these environment variables; `.env.example` contains the same names with empty values:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_CLOUDINARY_CLOUD_NAME`
- `VITE_CLOUDINARY_UPLOAD_PRESET`

Start the development server with:

```bash
npm run dev
```

### npm scripts

- `npm run dev` — start the Vite development server.
- `npm run build` — create a production build in `dist/`.
- `npm run preview` — serve the production build locally.

## Firebase setup

1. Create a Firebase project and web app. Put its web configuration in the corresponding `VITE_FIREBASE_*` variables in `.env`.
2. Enable Email/Password and Google sign-in in Firebase Authentication.
3. Create a Cloud Firestore database. The rules are in `firestore.rules` and indexes are in `firestore.indexes.json`.
4. Create a Realtime Database in the Singapore region and set its full database URL in `VITE_FIREBASE_DATABASE_URL`. Its rules are in `database.rules.json`; the rules cover user status, room membership and slots, room live status, and room shutdown signals.
5. Install and authenticate with the Firebase CLI, select your project, and deploy the configured rules:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,database
   ```

`firebase.json` connects the CLI to the Firestore rules and indexes and the Realtime Database rules. Review the rules and Firebase project configuration before deploying to your own project.

## Cloudinary setup

Create an **unsigned upload preset** in Cloudinary and set its name in `VITE_CLOUDINARY_UPLOAD_PRESET`; set your Cloudinary cloud name in `VITE_CLOUDINARY_CLOUD_NAME`. Keep any Cloudinary API secret out of the client and out of `.env.example`.

## Project structure

```text
public/                  Static images, icons, fonts, and videos
src/components/          Shared, dashboard, room, and settings UI
src/context/              Authentication, friends, and settings state
src/data/                 Static data and options
src/pages/                Application pages
src/services/             Firebase, presence, room, avatar, and settings services
src/utils/                Shared utilities
database.rules.json       Realtime Database security rules
firestore.rules           Cloud Firestore security rules
firestore.indexes.json    Cloud Firestore indexes
firebase.json             Firebase CLI configuration
```

This is an independent learning clone project and is not affiliated with or endorsed by Hyperbeam.

Licensed under the [MIT License](LICENSE).
