import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Existing Firebase Web App: my-tele-calling-service
const firebaseConfig = {
  apiKey: "AIzaSyBUTsAip611YmvrKtvzFsgjKscyXHhQT9Y",
  authDomain: "my-tele-calling-service.firebaseapp.com",
  projectId: "my-tele-calling-service",
  storageBucket: "my-tele-calling-service.firebasestorage.app",
  messagingSenderId: "414300040489",
  appId: "1:414300040489:web:f9431fc503f0d358aa1b38"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
