import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
  import {
    getFirestore, doc, getDoc, setDoc, increment, writeBatch,
    collection, query, where, documentId, getDocs, orderBy, limit, startAfter, serverTimestamp
  } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

  const firebaseConfig = {
    apiKey: "AIzaSyAp3tOyqOZDn3oDziKpoE00r5NLRY6mxhE",
    authDomain: "lucknow-travel.firebaseapp.com",
    projectId: "lucknow-travel",
    storageBucket: "lucknow-travel.firebasestorage.app",
    messagingSenderId: "3425587574",
    appId: "1:3425587574:web:d41052fd37c4316e11ea57",
    measurementId: "G-K0QQYMKDF6"
  };

  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);

  /* Expose just what the regular (non-module) theme scripts need,
     via a plain global object, since a module script has its own
     isolated scope that other plain scripts can't reach directly. */
  window.lcRatings = {
    db: db, doc: doc, getDoc: getDoc, setDoc: setDoc, increment: increment, writeBatch: writeBatch,
    collection: collection, query: query, where: where, orderBy: orderBy, limit: limit,
    startAfter: startAfter, documentId: documentId, getDocs: getDocs, serverTimestamp: serverTimestamp
  };
  window.dispatchEvent(new Event('lcFirebaseReady'));
