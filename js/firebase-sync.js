import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js';
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyANvDGsQrfJLUdBoLzAZ8dWR3HIVM4SoqI',
  authDomain: 'franceparagraf.firebaseapp.com',
  projectId: 'franceparagraf',
  storageBucket: 'franceparagraf.firebasestorage.app',
  messagingSenderId: '538531795191',
  appId: '1:538531795191:web:dd13485ee9015619df43f2'
};

const app = initializeApp(firebaseConfig);

const db = getFirestore(app);
const LIBRARY_DOC_REF = doc(db, 'atelier_library', 'default');

let lastSavedHash = '';
let remoteCallback = null;

function hashArticles(articles) {
  try {
    return JSON.stringify(articles);
  } catch (_) {
    return '';
  }
}

async function saveArticlesToCloud(articles) {
  if (!Array.isArray(articles) || articles.length === 0) return;
  const serialized = hashArticles(articles);
  if (serialized === lastSavedHash) return;
  lastSavedHash = serialized;

  try {
    await setDoc(
      LIBRARY_DOC_REF,
      {
        articles,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('[FirebaseSync] 雲端儲存失敗（離線或權限不足）：', err.message);
  }
}

function startRealtimeSync(onUpdate, getLocalArticles) {
  remoteCallback = onUpdate;
  try {
    onSnapshot(
      LIBRARY_DOC_REF,
      snapshot => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data.articles) && data.articles.length > 0) {
            const incomingHash = hashArticles(data.articles);
            if (incomingHash !== lastSavedHash) {
              lastSavedHash = incomingHash;
              if (typeof remoteCallback === 'function') {
                remoteCallback(data.articles);
              }
            }
          }
        } else if (typeof getLocalArticles === 'function') {
          const local = getLocalArticles();
          if (Array.isArray(local) && local.length > 0) {
            saveArticlesToCloud(local);
          }
        }
      },
      err => {
        console.warn('[FirebaseSync] 無法監聽 Firestore（離線或尚未開啟規則）：', err.message);
      }
    );
  } catch (err) {
    console.warn('[FirebaseSync] 初始化即時同步失敗：', err.message);
  }
}

window.FirebaseSync = {
  saveArticles: saveArticlesToCloud,
  startRealtimeSync
};

window.dispatchEvent(new CustomEvent('firebase-sync-ready'));
