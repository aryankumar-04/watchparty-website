# Watch Party

Watch Party is a React and Vite app for creating watch party rooms and connecting with friends. Firebase provides authentication, room and friend data, and online presence; Cloudinary is used for profile avatar uploads.

## Features

- Create, join, and manage rooms using room codes.
- Choose a room avatar and banner when creating a room.
- Send, accept, reject, and remove friend requests with Firestore-backed updates.
- Sign in with Firebase Authentication using email/password or Google.
- Show online presence using Firebase Realtime Database.
- Use the room page's virtual browser interface and room controls.
- Manage account, appearance, and notification preferences.

The room interface does not currently provide synchronized media playback.

## Tech stack

- React 18, Vite, and React Router
- Tailwind CSS and PostCSS
- Firebase Authentication, Cloud Firestore, and Realtime Database
- Lucide React and React Easy Crop

## Getting started

### Prerequisites

- Node.js 18 or later
- npm

### Install and configure

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install
cp .env.example .env
```

In Windows PowerShell, copy the example with `Copy-Item .env.example .env`. Fill in the values for your Firebase web app and Cloudinary setup. The Cloudinary upload preset must allow unsigned uploads. Keep `.env` local; only `.env.example` belongs in source control.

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

### Available scripts

```bash
npm run dev       # Start the Vite development server
npm run build     # Create a production build
npm run preview   # Preview the production build locally
```

## Firebase setup

1. Create a Firebase project and web app, then set the `VITE_FIREBASE_*` values in `.env` from the web app configuration.
2. Enable Email/Password and Google providers in Firebase Authentication.
3. Create a Cloud Firestore database. The Firestore rules are in `firestore.rules`; indexes are configured in `firestore.indexes.json`.
4. Create a Firebase Realtime Database. Set its URL in `VITE_FIREBASE_DATABASE_URL`; its rules are in `database.rules.json`.
5. Install the Firebase CLI, sign in, select your Firebase project, and deploy the rules:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use <your-firebase-project-id>
   firebase deploy --only firestore:rules,database
   ```

`firebase.json` connects the CLI to the Firestore rules, indexes, and Realtime Database rules. Review the security rules and configure the Firebase project for your own use before inviting users.

## Project structure

```text
public/                 Static assets
src/components/         Shared, room, settings, and dashboard UI
src/context/             Authentication and settings state
src/data/                Static data and options
src/pages/               App pages
src/services/            Firebase and application services
  avatarStorage.js       Browser storage for room avatar images
src/utils/               Shared utilities
database.rules.json      Realtime Database rules
firestore.rules          Cloud Firestore rules
firebase.json            Firebase CLI configuration
```

This is an independent learning and clone project. It is not affiliated with or endorsed by Hyperbeam.

Licensed under the [MIT License](LICENSE).
