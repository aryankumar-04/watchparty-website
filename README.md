# Watch Party

Watch Party is a Hyperbeam-style web app for creating rooms and connecting with friends. It is a learning and clone project built with React, Vite, and Firebase.

## Features

- Public landing page and responsive layouts for desktop, tablet, and mobile.
- Firebase email/password and Google authentication.
- Account, appearance, and notification settings.
- Create, join, and delete rooms using room codes, with a 10-member room limit.
- Friends: send requests, view pending requests, accept or reject requests, and remove friends, with live Firestore sync.
- Browser caching to reduce Firestore reads, plus network error handling.
- Room interface with a virtual browser and room controls.

## Tech stack

- React 18 and Vite
- React Router
- Tailwind CSS and PostCSS
- Firebase Authentication and Cloud Firestore
- Lucide React and React Easy Crop

## Project structure

```text
public/                 Static images, icons, fonts, and video assets
src/components/         Landing page, shared, room, settings, and dashboard UI
src/context/            Authentication, settings, and friends state
src/data/                Initial data and options
src/pages/               Landing, authentication, rooms, friends, and settings pages
src/services/            Firebase, auth, room, friends, cache, and network helpers
src/utils/               Shared utilities
firestore.rules          Firestore security rules
firebase.json            Firebase CLI configuration
```

## Getting started

### Prerequisites

- Node.js 18 or later
- npm

### Install and configure

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
npm install
```

Create a local environment file from the example, then fill in the Firebase web app configuration values from your own Firebase project. Keep `.env` local and do not commit it.

```bash
cp .env.example .env
```

In Windows PowerShell, use `Copy-Item .env.example .env` instead. The required variable names are listed in `.env.example`.

### Run and build

```bash
npm run dev
npm run build
```

Use `npm run preview` to serve a local preview of the production build.

## Firebase setup

Create a Firebase project and web app, then provide its web configuration through the `VITE_FIREBASE_*` variables in your local `.env` file. In Firebase Authentication, enable Email/Password and Google sign-in. Create a Cloud Firestore database and deploy the rules in `firestore.rules`:

```bash
firebase login
firebase use <your-firebase-project-id>
firebase deploy --only firestore:rules
```

`firebase.json` points the Firebase CLI to the rules and indexes files. Review the rules for your own deployment before inviting users. No project keys or secrets belong in this README or in source control.

## Status

Authentication, settings, room management, and the friends system use Firebase. The room page currently provides a virtual browser interface and controls; synchronized playback and a production shared-media backend remain future work.

This is an independent learning and clone project. It is not affiliated with or endorsed by Hyperbeam.

## Author

Aryan · [GitHub: aryankumar-04](https://github.com/aryankumar-04)
