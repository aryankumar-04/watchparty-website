# Watch Party Website

A responsive web app for creating and joining shared virtual rooms. It includes a public landing page, Firebase-backed authentication, room management, a room view with a virtual browser, friends, and account settings.

## Features

- Public landing page with product information and download prompts.
- Email/password and Google sign-in, plus a two-step sign-up flow.
- Protected routes for rooms, friends, and settings.
- Room dashboard for creating, joining, and managing rooms.
- Room view with a virtual browser, room controls, and side-panel interactions.
- Friends page with invitations and pending requests.
- Profile, notification, subscription, and integration settings.
- Firebase Authentication and Cloud Firestore integration.

## Tech stack

- React 18 and Vite
- React Router
- Tailwind CSS and PostCSS
- Firebase Authentication and Cloud Firestore
- Lucide React and React Easy Crop

## Project structure

```text
public/                 Static assets
src/
  components/           Shared, dashboard, room, and settings UI
  context/              Authentication and settings providers
  data/                 Mock data and initial configuration
  pages/                Route-level page components
  services/             Firebase, room, storage, and network services
  utils/                Helper utilities
  App.jsx               Application routes and providers
  main.jsx              Application entry point
.env.example            Firebase environment-variable template
firebase.json           Firebase project configuration
firestore.rules         Firestore security rules
package.json            Scripts and dependencies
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

Copy the environment template, then add the web-app credentials for your Firebase project. Never commit `.env`.

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

`.env` must contain these placeholder-backed variables:

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=
```

### Run locally

```bash
npm run dev
```

The available additional scripts are:

```bash
npm run build
npm run preview
```

## Firebase

Firestore rules are stored in `firestore.rules`, with Firebase project configuration in `firebase.json`.
