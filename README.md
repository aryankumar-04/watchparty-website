# Watch Party Website (Hyperbeam Inspired)

A modern, responsive watch party and virtual room web application inspired by Hyperbeam. Built with React, Vite, Tailwind CSS, and Firebase.

> **Disclaimer**: This is an independent student project inspired by [Hyperbeam](https://hyperbeam.com/). It is not affiliated with, endorsed by, or sponsored by Hyperbeam Inc.

---

## 🚀 Tech Stack

- **Frontend**: [React 18](https://react.dev/) + [Vite](https://vitejs.dev/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) + PostCSS
- **Routing**: [React Router v7](https://reactrouter.com/)
- **Backend & Auth**: [Firebase](https://firebase.google.com/) (Authentication & Cloud Firestore)
- **UI Components & Utilities**: [Lucide React](https://lucide.dev/) (Icons), [React Easy Crop](https://github.com/ValentinH/react-easy-crop) (Avatar Cropping)

---

## ✨ Features

- **Landing Page**: Modern landing interface with animated CTAs and feature highlights.
- **Authentication**:
  - Email & Password registration and login.
  - Google OAuth sign-in.
  - Multi-step signup flow with age and date-of-birth verification.
  - Protected route redirection (`ProtectedRoute` and `PublicRoute`).
- **Rooms Area**: Interactive rooms dashboard for discovering and joining virtual watch party rooms.
- **User Settings**:
  - **Account & Profile**: Update display name, date of birth, and bio.
  - **Username Management**: Unique username reservation backed by Firestore transactions.
  - **Avatar Customization**: Image upload with interactive zoom and crop tool.
  - **Appearance**: Dark and custom theme appearance preferences.
  - **Notifications**: Granular toggles for email and app notifications.
  - **Security**: Password change and secure account deletion.
- **Coming Soon**: Subscription tiers and third-party integrations (with interactive preview popovers).

---

## 🗄️ Firestore Data Structure

```text
users/{uid}
├── (fields: uid, createdAt)
├── loginDetails/
│   └── profile (fields: email, displayName, photoURL, provider, dateOfBirth, createdAt, lastLoginAt)
└── settings/
    ├── account
    ├── notifications
    └── subscription

usernames/{name}
└── (fields: uid, createdAt) — Enforces global username uniqueness
```

### Security Rules Deployment

Security rules are defined in `firestore.rules`. To validate and deploy them:

```bash
firebase deploy --only firestore:rules
```

---

## 📁 Project Structure

```text
├── public/                 # Static assets, branding SVGs, and graphics
│   └── assets/
├── src/
│   ├── components/         # Reusable UI, settings, and modal components
│   ├── context/            # React context providers (AuthContext, etc.)
│   ├── data/               # Mock data and initial configurations
│   ├── pages/              # Route pages (Landing, Login, Signup, Rooms, Settings)
│   ├── services/           # Firebase auth and Firestore services
│   ├── utils/              # Helper utilities
│   ├── App.jsx             # Top-level routing and layout
│   ├── index.css           # Global Tailwind CSS directives
│   └── main.jsx            # Application entry point
├── .env.example            # Environment template for Firebase configuration
├── firebase.json           # Firebase project and rules configuration
├── firestore.rules         # Production Firestore security rules
├── package.json            # Scripts and dependencies
├── tailwind.config.js      # Tailwind design configuration
└── vite.config.js          # Vite configuration
```

---

## 🛠️ Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- npm or yarn

### 1. Clone the repository

```bash
git clone https://github.com/aryankumar-04/watchparty-website.git
cd watchparty-website
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example environment file and provide your Firebase project web credentials:

```bash
cp .env.example .env
```

Open `.env` and fill in the values from your Firebase Console:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_MEASUREMENT_ID=your_measurement_id
```

### 4. Run development server

```bash
npm run dev
```

### 5. Build for production

```bash
npm run build
```

To preview the production build locally:

```bash
npm run preview
```

---

## 📄 License

This project is open-source under the MIT License.
