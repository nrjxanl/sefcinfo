import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, get, child, set } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { invalidateCache } from "./firebase.js";

const firebaseConfig = {
  apiKey: "AIzaSyAQzQ8YuS3zNq2Dp40vHNNiFaQI6Yjl0wE",
  authDomain: "sefcinfo.firebaseapp.com",
  databaseURL: "https://sefcinfo-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "sefcinfo",
  storageBucket: "sefcinfo.firebasestorage.app",
  messagingSenderId: "745959737246",
  appId: "1:745959737246:web:97eca4876e73113b98f88f",
  measurementId: "G-BEHCWWHSR0"
};

const app = initializeApp(firebaseConfig);

export const db = getDatabase(app);
export const auth = getAuth(app);

export async function loadAuthData(path) {
    try {
        const dbRef = ref(db);
        const snapshot = await get(child(dbRef, path));

        if (snapshot.exists()) {
            return snapshot.val();
        } else {
            return {};
        }
    } catch (error) {
        console.error(`Firebase loadAuthData('${path}') 실패:`, error);
        throw error;
    }
}

export async function touchMeta(pathKey) {
    const rootKey = String(pathKey || '').replace(/^\/+/, '').split('/')[0];
    if (!rootKey) return;

    try {
        await set(ref(db, `meta/updatedAt/${rootKey}`), Date.now());
    } catch (err) {
        console.warn('meta/updatedAt 갱신 실패(보안 규칙 확인 필요):', rootKey, err);
    }

    await invalidateCache([rootKey]);
}
