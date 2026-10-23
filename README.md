# Watch Party

Watch Party is a React and Vite learning clone for creating rooms, joining friends, and sharing a watch-party-style room experience. It uses Firebase for authentication, account and room records, and realtime presence, with Cloudinary unsigned uploads for custom avatars.

## Features

- Create rooms, join with a room code or link, and manage owned and joined room cards.
- View room members and online counts, plus room online/offline status.
- Use a room interface with browser controls and chat, queue, and history panels.
- Sign in or register with Firebase email/password or Google authentication.
- Send, accept, reject, and manage friend requests, including pending requests.
- View online/offline presence and last-seen status backed by Realtime Database.
- Choose room avatars and banners using preset artwork or a custom Cloudinary image.
- Edit the account avatar in Settings and manage account, appearance, and notification preferences.

The room browser and chat panels are client-side interface elements. This project does not currently connect shared media playback or persist room chat messages.

## Tech stack

- React 18, Vite, and React Router
- Tailwind CSS and PostCSS
- Firebase Authentication, Cloud Firestore, and Realtime Database
- Cloudinary unsigned image uploads
- Lucide React and React Easy Crop

## Getting started

### Prerequisites

- Node.js 18 or later
- npm
- A Firebase project for authentication and data
- A Cloudinary account and unsigned upload preset for custom avatar uploads

### Install and configure

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install
```

Copy `.env.example` to `.env` and fill in your Firebase web app settings and Cloudinary upload settings. In Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

The app reads these environment variable names:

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

Start the development server:

```bash
npm run dev
```

### npm scripts

- `npm run dev` starts the Vite development server.
- `npm run build` creates a production build in `dist/`.
- `npm run preview` serves the production build locally.

## Firebase setup

1. Create a Firebase project and register a web app. Put its web configuration in the matching `VITE_FIREBASE_*` variables in `.env`.
2. Enable Email/Password and Google sign-in in Firebase Authentication.
3. Create a Cloud Firestore database. Its security rules are in `firestore.rules`, with indexes in `firestore.indexes.json`.
4. Create a Realtime Database in the Singapore region and set its database URL in `VITE_FIREBASE_DATABASE_URL`. The rules in `database.rules.json` cover user status, room membership and slots, room live status, and room shutdown signals.
5. Install and authenticate with the Firebase CLI, select your Firebase project, then deploy the configured rules:

   ```bash
   npm install --global firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,database
   ```

`firebase.json` points the Firebase CLI to the Realtime Database rules, Firestore rules, and Firestore indexes. Review the rules and select your own Firebase project before deployment.

## Cloudinary setup

Create an unsigned upload preset in Cloudinary. Set its name in `VITE_CLOUDINARY_UPLOAD_PRESET` and your cloud name in `VITE_CLOUDINARY_CLOUD_NAME`. Do not put a Cloudinary API secret in this client application or in `.env.example`.

## Project structure

```text
public/                  Static images, icons, fonts, and videos
src/components/          Shared, dashboard, room, and settings components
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
