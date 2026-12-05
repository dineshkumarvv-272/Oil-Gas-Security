/**
 * config/firebase.js
 *
 * Initializes the Firebase Admin SDK using the service account key,
 * and exports the Firestore instance so the rest of the app can
 * read/write data without re-initializing the connection everywhere.
 */

const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const path = require("path");

// Path to the service account key downloaded from:
// Firebase Console -> Project settings -> Service accounts -> Generate new private key
const serviceAccount = require(path.resolve(__dirname, "../serviceAccountKey.json"));

const app = initializeApp({
  credential: cert(serviceAccount),
});

const db = getFirestore(app);
const auth = getAuth(app);

module.exports = { db, auth };
