import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getDatabase } from 'firebase-admin/database'

function readServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is required in server/.env.')

  try {
    const serviceAccount = JSON.parse(raw)
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('The service account JSON is missing project_id, client_email, or private_key.')
    }
    return serviceAccount
  } catch (error) {
    throw new Error(`FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service account JSON. ${error.message}`)
  }
}

export function initializeFirebaseAdmin() {
  const databaseURL = process.env.FIREBASE_DATABASE_URL
  if (!databaseURL) throw new Error('FIREBASE_DATABASE_URL is required in server/.env.')

  const serviceAccount = readServiceAccount()
  const app = getApps()[0] || initializeApp({
    credential: cert(serviceAccount),
    databaseURL,
  })

  return {
    app,
    auth: getAuth(app),
    firestore: getFirestore(app),
    realtimeDatabase: getDatabase(app),
  }
}
