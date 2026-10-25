import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getDatabase } from 'firebase-admin/database'

let firebaseAdminInitialized = false

function readServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is required in server/.env.')

  try {
    const serviceAccount = JSON.parse(raw)
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('The service account JSON is missing project_id, client_email, or private_key.')
    }
    // Render and other PaaS hosts sometimes store the JSON with literal \n
    // instead of real newline characters inside private_key. Fix that here.
    if (serviceAccount.private_key && !serviceAccount.private_key.includes('\n')) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n')
    }
    return serviceAccount
  } catch (error) {
    throw new Error(`FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service account JSON. ${error.message}`)
  }
}

export function initializeFirebaseAdmin() {
  const databaseURL = process.env.FIREBASE_DATABASE_URL
  if (!databaseURL) {
    console.error('[firebase-admin] FIREBASE_DATABASE_URL is not set. Server cannot start.')
    process.exit(1)
  }

  let serviceAccount
  try {
    serviceAccount = readServiceAccount()
  } catch (error) {
    console.error('[firebase-admin] Failed to read service account:', error.message)
    process.exit(1)
  }

  try {
    const app = getApps()[0] || initializeApp({
      credential: cert(serviceAccount),
      databaseURL,
    })

    firebaseAdminInitialized = true
    console.info(`[firebase-admin] Initialized for project "${serviceAccount.project_id}" with database ${databaseURL}`)

    return {
      app,
      auth: getAuth(app),
      firestore: getFirestore(app),
      realtimeDatabase: getDatabase(app),
    }
  } catch (error) {
    console.error('[firebase-admin] Initialization failed:', error.message)
    process.exit(1)
  }
}

export function isFirebaseAdminInitialized() {
  return firebaseAdminInitialized
}
