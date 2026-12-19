import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { DEMO } from './demo';

const firebaseConfig = {
  apiKey:            process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain:        process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId:         process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket:     process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId:             process.env.REACT_APP_FIREBASE_APP_ID,
};

// Demo mode never talks to Firebase, but the SDK still wants a config to
// initialise; placeholders keep it from throwing.
const app = initializeApp(DEMO ? { apiKey: 'demo', projectId: 'demo', appId: 'demo' } : firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export default app;
