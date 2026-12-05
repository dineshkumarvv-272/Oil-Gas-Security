// public/js/firebaseConfig.js
//
// Client-side Firebase config — safe to be public (this is how Firebase's
// web SDK is designed to work; real security comes from Firestore rules
// and backend auth checks, not from hiding this key).
//
// This is the config from your registered Web App in the Firebase console.

const firebaseConfig = {
  apiKey: "AIzaSyDAxU7cxrmIQg-fn2vPypzsvuxwGTIg0FA",
  authDomain: "ot-security-a01d0.firebaseapp.com",
  projectId: "ot-security-a01d0",
  storageBucket: "ot-security-a01d0.firebasestorage.app",
  messagingSenderId: "712272454775",
  appId: "1:712272454775:web:d72c9c9814f28106d9d272",
};

firebase.initializeApp(firebaseConfig);
