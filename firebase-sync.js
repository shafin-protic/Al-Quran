/* Al-Quran Web — Firebase Cloud Backup & Real-Time Sync (Android <-> Web) */
(() => {
  'use strict';

  // Public Firebase Web client configuration (access is strictly enforced by Firestore Security Rules & Google Auth)
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyDkRdgxMcqfgLl31OVAoYopZLTh9qFMeFI',
    authDomain: 'gen-lang-client-0557129362.firebaseapp.com',
    projectId: 'gen-lang-client-0557129362',
    storageBucket: 'gen-lang-client-0557129362.firebasestorage.app',
    messagingSenderId: '1093123735652',
    appId: '1:1093123735652:web:alquran-sync'
  };

  const FIRESTORE_DATABASE_ID = 'ai-studio-android-remixalq-4dea163f-6b66-48f6-b586-f252967dc9a1';
  const FIREBASE_SDK_VER = '10.14.1';
  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

  let sdkPromise = null;
  let firebaseApp = null;
  let auth = null;
  let db = null;
  let sdk = null;
  let activeUnsubs = [];
  let currentUser = null;
  let authListeners = new Set();

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function bookmarkDocId(type, surahId, ayahNum) {
    return type === 'surah' ? `surah_${surahId}` : `ayah_${surahId}_${ayahNum}`;
  }

  function logFirestoreError(err, operationType, path) {
    const info = {
      error: (err && err.message) ? err.message : String(err),
      operationType,
      path,
      authInfo: {
        userId: currentUser ? currentUser.uid : null,
        email: currentUser ? currentUser.email : null,
        emailVerified: currentUser ? Boolean(currentUser.emailVerified) : false,
        isAnonymous: currentUser ? Boolean(currentUser.isAnonymous) : false
      }
    };
    console.error('[FirestoreError]', JSON.stringify(info));
  }

  async function ensureSdk() {
    if (sdk && db && auth) return sdk;
    if (sdkPromise) return sdkPromise;

    sdkPromise = (async () => {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VER}`;
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-firestore.js`)
      ]);

      firebaseApp = appMod.getApps().length
        ? appMod.getApps()[0]
        : appMod.initializeApp(FIREBASE_CONFIG);
      auth = authMod.getAuth(firebaseApp);
      // Always connect to the exact named Firestore database shared with Android
      db = fsMod.getFirestore(firebaseApp, FIRESTORE_DATABASE_ID);

      sdk = { appMod, authMod, fsMod };

      authMod.onAuthStateChanged(auth, (user) => {
        currentUser = user || null;
        if (!currentUser) {
          stopRealtimeListeners();
        }
        const profile = user ? {
          uid: user.uid,
          displayName: user.displayName || null,
          email: user.email || null
        } : null;
        authListeners.forEach((cb) => {
          try { cb(profile); } catch { /* ignore */ }
        });
      });

      return sdk;
    })().catch((err) => {
      sdkPromise = null;
      throw err;
    });

    return sdkPromise;
  }

  function requireUid() {
    if (!currentUser || !currentUser.uid) {
      throw new Error('Please sign in with Google to sync data.');
    }
    return currentUser.uid;
  }

  function buildSettingsFields(settingsObj, clientUpdatedAt) {
    const safeSurah = clamp(Math.floor(Number(settingsObj.lastReadSurahId) || 1), 1, 114);
    const safeAyah = clamp(Math.floor(Number(settingsObj.lastReadAyahNum) || 1), 1, 286);
    const safeLastSurah = clamp(Math.floor(Number(settingsObj.lastSurahId) || safeSurah), 1, 114);
    const safeTrackIdx = clamp(Math.floor(Number(settingsObj.lastTrackIndex) || 0), 0, 300);
    const safeViewMode = settingsObj.viewMode === 'reading' ? 'reading' : 'verse';
    const safeThemeMode = (settingsObj.themeMode === 'oled' || settingsObj.themeMode === 'light')
      ? settingsObj.themeMode
      : 'dark';
    const safeReciter = (typeof settingsObj.selectedReciterId === 'string' && settingsObj.selectedReciterId.trim())
      ? settingsObj.selectedReciterId.trim().slice(0, 64)
      : 'master';
    const safeTrans = (typeof settingsObj.selectedTranslationSourceId === 'string' && settingsObj.selectedTranslationSourceId.trim())
      ? settingsObj.selectedTranslationSourceId.trim().slice(0, 64)
      : 'taisirul_quran';

    return {
      fontSize: clamp(Number(Number(settingsObj.fontSize || 2.3).toFixed(2)), 1.4, 3.6),
      lineSpacingScale: clamp(Number(Number(settingsObj.lineSpacingScale || 1.0).toFixed(2)), 0.85, 1.85),
      wordSpacingScale: clamp(Number(Number(settingsObj.wordSpacingScale || 1.0).toFixed(2)), 1.0, 4.0),
      viewMode: safeViewMode,
      themeMode: safeThemeMode,
      listeningMode: Boolean(settingsObj.isListeningMode),
      selectedReciterId: safeReciter,
      playbackSpeed: clamp(Math.round((Number(settingsObj.playbackSpeed) || 1.0) * 20) / 20, 0.5, 2.0),
      continuousPlaybackEnabled: Boolean(settingsObj.continuousPlaybackEnabled),
      backgroundPlaybackEnabled: settingsObj.backgroundPlaybackEnabled !== false,
      openLastReadOnStartup: settingsObj.openLastReadOnStartup !== false,
      keepScreenAwake: Boolean(settingsObj.keepScreenAwake),
      translationView: Boolean(settingsObj.isTranslationView),
      selectedTranslationSourceId: safeTrans,
      lastReadSurahId: safeSurah,
      lastReadAyahNum: safeAyah,
      lastSurahId: safeLastSurah,
      lastTrackIndex: safeTrackIdx,
      clientUpdatedAt: Math.max(0, Math.floor(Number(clientUpdatedAt) || Date.now()))
    };
  }

  function parseSettingsData(data) {
    if (!data || typeof data !== 'object') return null;
    return {
      settings: {
        fontSize: clamp(Number(data.fontSize || 2.3), 1.4, 3.6),
        lineSpacingScale: clamp(Number(data.lineSpacingScale || 1.0), 0.85, 1.85),
        wordSpacingScale: clamp(Number(data.wordSpacingScale || 1.0), 1.0, 4.0),
        viewMode: data.viewMode === 'reading' ? 'reading' : 'verse',
        themeMode: (data.themeMode === 'oled' || data.themeMode === 'light') ? data.themeMode : 'dark',
        isListeningMode: Boolean(data.listeningMode),
        selectedReciterId: typeof data.selectedReciterId === 'string' && data.selectedReciterId ? data.selectedReciterId : 'master',
        playbackSpeed: clamp(Number(data.playbackSpeed || 1.0), 0.5, 2.0),
        continuousPlaybackEnabled: Boolean(data.continuousPlaybackEnabled),
        backgroundPlaybackEnabled: data.backgroundPlaybackEnabled !== false,
        openLastReadOnStartup: data.openLastReadOnStartup !== false,
        keepScreenAwake: Boolean(data.keepScreenAwake),
        isTranslationView: Boolean(data.translationView),
        selectedTranslationSourceId: typeof data.selectedTranslationSourceId === 'string' && data.selectedTranslationSourceId
          ? data.selectedTranslationSourceId
          : 'taisirul_quran',
        lastReadSurahId: clamp(Math.floor(Number(data.lastReadSurahId) || 1), 1, 114),
        lastReadAyahNum: clamp(Math.floor(Number(data.lastReadAyahNum) || 1), 1, 286),
        lastSurahId: clamp(Math.floor(Number(data.lastSurahId) || Number(data.lastReadSurahId) || 1), 1, 114),
        lastTrackIndex: clamp(Math.floor(Number(data.lastTrackIndex) || 0), 0, 300)
      },
      clientUpdatedAt: Math.max(0, Math.floor(Number(data.clientUpdatedAt) || 0))
    };
  }

  function buildBookmarkFields(bm) {
    const type = bm.type === 'surah' ? 'surah' : 'ayah';
    const surahId = clamp(Math.floor(Number(bm.surahId) || 1), 1, 114);
    const ayahNum = type === 'surah' ? 0 : clamp(Math.floor(Number(bm.ayahNum) || 1), 1, 286);
    const surahName = (typeof bm.surahName === 'string' && bm.surahName.trim())
      ? bm.surahName.trim().slice(0, 100)
      : `Surah ${surahId}`;
    const time = (typeof bm.time === 'string') ? bm.time.trim().slice(0, 60) : '';
    const clientTimestamp = Math.max(0, Math.floor(Number(bm.timestamp) || Date.now()));
    return { type, surahId, ayahNum, surahName, time, clientTimestamp };
  }

  function parseBookmarkData(data) {
    if (!data || typeof data !== 'object') return null;
    const type = data.type === 'surah' ? 'surah' : 'ayah';
    const surahId = clamp(Math.floor(Number(data.surahId) || 0), 1, 114);
    const ayahNum = type === 'surah' ? 0 : clamp(Math.floor(Number(data.ayahNum) || 1), 1, 286);
    return {
      type,
      surahId,
      ayahNum,
      surahName: typeof data.surahName === 'string' && data.surahName ? data.surahName : `Surah ${surahId}`,
      time: typeof data.time === 'string' ? data.time : '',
      timestamp: Math.max(0, Math.floor(Number(data.clientTimestamp) || Date.now()))
    };
  }

  function parseStatData(docId, data) {
    if (!data || typeof data !== 'object') return null;
    const dateKey = typeof data.dateKey === 'string' ? data.dateKey : docId;
    if (!DATE_KEY_RE.test(dateKey)) return null;
    return {
      dateKey,
      secondsRead: clamp(Math.floor(Number(data.secondsRead) || 0), 0, 8640000),
      ayahsRead: clamp(Math.floor(Number(data.ayahsRead) || 0), 0, 1000000),
      lastUpdatedAt: Math.max(0, Math.floor(Number(data.lastUpdatedAt) || Date.now()))
    };
  }

  async function upsertPreservingCreatedAt(docRef, path, uid, mutableFields, updateOnlyFields) {
    const { fsMod } = await ensureSdk();
    let snap;
    try {
      snap = await fsMod.getDoc(docRef);
    } catch (err) {
      logFirestoreError(err, 'get', path);
      throw err;
    }

    if (snap.exists()) {
      const payload = {
        ...(updateOnlyFields || mutableFields),
        updatedAt: fsMod.serverTimestamp()
      };
      try {
        await fsMod.updateDoc(docRef, payload);
      } catch (err) {
        logFirestoreError(err, 'update', path);
        throw err;
      }
    } else {
      const payload = {
        ...mutableFields,
        userId: uid,
        createdAt: fsMod.serverTimestamp(),
        updatedAt: fsMod.serverTimestamp()
      };
      try {
        await fsMod.setDoc(docRef, payload);
      } catch (err) {
        logFirestoreError(err, 'create', path);
        throw err;
      }
    }
  }

  function stopRealtimeListeners() {
    for (const unsub of activeUnsubs) {
      try { unsub(); } catch { /* ignore */ }
    }
    activeUnsubs = [];
  }

  async function startRealtimeListeners(handlers) {
    stopRealtimeListeners();
    const { fsMod } = await ensureSdk();
    const uid = currentUser && currentUser.uid;
    if (!uid) return;

    const settingsRef = fsMod.doc(db, 'users', uid, 'sync', 'settings');
    const bmCol = fsMod.collection(db, 'users', uid, 'bookmarks');
    const statsCol = fsMod.collection(db, 'users', uid, 'readingStats');

    activeUnsubs.push(
      fsMod.onSnapshot(settingsRef, (snap) => {
        if (!snap.exists()) return;
        const parsed = parseSettingsData(snap.data());
        if (parsed && handlers.onSettings) handlers.onSettings(parsed);
      }, (err) => {
        logFirestoreError(err, 'get', `users/${uid}/sync/settings`);
      })
    );

    activeUnsubs.push(
      fsMod.onSnapshot(bmCol, (querySnap) => {
        const list = [];
        querySnap.forEach((docSnap) => {
          const parsed = parseBookmarkData(docSnap.data());
          if (parsed) list.push(parsed);
        });
        if (handlers.onBookmarks) handlers.onBookmarks(list);
      }, (err) => {
        logFirestoreError(err, 'list', `users/${uid}/bookmarks`);
      })
    );

    activeUnsubs.push(
      fsMod.onSnapshot(statsCol, (querySnap) => {
        const list = [];
        querySnap.forEach((docSnap) => {
          const parsed = parseStatData(docSnap.id, docSnap.data());
          if (parsed) list.push(parsed);
        });
        if (handlers.onReadingStats) handlers.onReadingStats(list);
      }, (err) => {
        logFirestoreError(err, 'list', `users/${uid}/readingStats`);
      })
    );
  }

  async function signInWithGoogle() {
    if (window.location.protocol === 'file:') {
      throw new Error('Google Sign-In requires opening this page via http:// or https:// (e.g., localhost or hosted web URL), not file://.');
    }
    const { authMod } = await ensureSdk();
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const result = await authMod.signInWithPopup(auth, provider);
      currentUser = result.user;
      return {
        uid: result.user.uid,
        displayName: result.user.displayName || null,
        email: result.user.email || null
      };
    } catch (err) {
      if (err && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) {
        return null;
      }
      if (err && err.code === 'auth/unauthorized-domain') {
        throw new Error(`Domain "${window.location.hostname}" is not authorized in Firebase Auth. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.`);
      }
      throw err;
    }
  }

  async function signOut() {
    stopRealtimeListeners();
    const { authMod } = await ensureSdk();
    await authMod.signOut(auth);
    currentUser = null;
  }

  async function pushSettings(settingsObj, clientUpdatedAt) {
    const { fsMod } = await ensureSdk();
    const uid = requireUid();
    const ref = fsMod.doc(db, 'users', uid, 'sync', 'settings');
    await upsertPreservingCreatedAt(
      ref,
      `users/${uid}/sync/settings`,
      uid,
      buildSettingsFields(settingsObj, clientUpdatedAt)
    );
  }

  async function pushBookmark(bm) {
    const { fsMod } = await ensureSdk();
    const uid = requireUid();
    const fields = buildBookmarkFields(bm);
    const docId = bookmarkDocId(fields.type, fields.surahId, fields.ayahNum);
    const ref = fsMod.doc(db, 'users', uid, 'bookmarks', docId);
    await upsertPreservingCreatedAt(ref, `users/${uid}/bookmarks/${docId}`, uid, fields);
  }

  async function deleteBookmark(type, surahId, ayahNum) {
    const { fsMod } = await ensureSdk();
    const uid = requireUid();
    const docId = bookmarkDocId(type, surahId, ayahNum);
    const path = `users/${uid}/bookmarks/${docId}`;
    const ref = fsMod.doc(db, 'users', uid, 'bookmarks', docId);
    try {
      await fsMod.deleteDoc(ref);
    } catch (err) {
      logFirestoreError(err, 'delete', path);
      throw err;
    }
  }

  async function pushReadingStat(stat) {
    if (!stat || !DATE_KEY_RE.test(stat.dateKey)) return;
    const { fsMod } = await ensureSdk();
    const uid = requireUid();
    const ref = fsMod.doc(db, 'users', uid, 'readingStats', stat.dateKey);
    const createFields = {
      dateKey: stat.dateKey,
      secondsRead: clamp(Math.floor(Number(stat.secondsRead) || 0), 0, 8640000),
      ayahsRead: clamp(Math.floor(Number(stat.ayahsRead) || 0), 0, 1000000),
      lastUpdatedAt: Math.max(0, Math.floor(Number(stat.lastUpdatedAt) || Date.now()))
    };
    const updateFields = {
      secondsRead: createFields.secondsRead,
      ayahsRead: createFields.ayahsRead,
      lastUpdatedAt: createFields.lastUpdatedAt
    };
    await upsertPreservingCreatedAt(
      ref,
      `users/${uid}/readingStats/${stat.dateKey}`,
      uid,
      createFields,
      updateFields
    );
  }

  async function backupAllToCloud(localState) {
    const { fsMod } = await ensureSdk();
    const uid = requireUid();
    const now = Date.now();

    // 1. Settings
    await pushSettings(localState.settings, now);

    // 2. Bookmarks (mirror local bookmarks, remove deleted ones)
    const localBmMap = new Map();
    for (const bm of (localState.bookmarks || [])) {
      const fields = buildBookmarkFields(bm);
      localBmMap.set(bookmarkDocId(fields.type, fields.surahId, fields.ayahNum), fields);
    }

    const bmCol = fsMod.collection(db, 'users', uid, 'bookmarks');
    let remoteBmSnap;
    try {
      remoteBmSnap = await fsMod.getDocs(bmCol);
    } catch (err) {
      logFirestoreError(err, 'list', `users/${uid}/bookmarks`);
      throw err;
    }

    for (const docSnap of remoteBmSnap.docs) {
      if (!localBmMap.has(docSnap.id)) {
        try {
          await fsMod.deleteDoc(docSnap.ref);
        } catch (err) {
          logFirestoreError(err, 'delete', `users/${uid}/bookmarks/${docSnap.id}`);
          throw err;
        }
      }
    }

    for (const [docId, fields] of localBmMap.entries()) {
      const ref = fsMod.doc(db, 'users', uid, 'bookmarks', docId);
      await upsertPreservingCreatedAt(ref, `users/${uid}/bookmarks/${docId}`, uid, fields);
    }

    // 3. Reading stats (merge maxOf with existing cloud values so no device progress is lost)
    const statsCol = fsMod.collection(db, 'users', uid, 'readingStats');
    let remoteStatsSnap;
    try {
      remoteStatsSnap = await fsMod.getDocs(statsCol);
    } catch (err) {
      logFirestoreError(err, 'list', `users/${uid}/readingStats`);
      throw err;
    }
    const remoteStatsMap = new Map();
    remoteStatsSnap.forEach((docSnap) => {
      const parsed = parseStatData(docSnap.id, docSnap.data());
      if (parsed) remoteStatsMap.set(parsed.dateKey, parsed);
    });

    const localStatsArr = Object.values(localState.readingStatsMap || {}).filter(
      (r) => r && DATE_KEY_RE.test(r.dateKey)
    );
    for (const stat of localStatsArr) {
      const remote = remoteStatsMap.get(stat.dateKey);
      const merged = remote ? {
        dateKey: stat.dateKey,
        secondsRead: Math.max(stat.secondsRead || 0, remote.secondsRead || 0),
        ayahsRead: Math.max(stat.ayahsRead || 0, remote.ayahsRead || 0),
        lastUpdatedAt: Math.max(stat.lastUpdatedAt || 0, remote.lastUpdatedAt || 0)
      } : stat;
      await pushReadingStat(merged);
    }

    return {
      settingsUpdatedAt: now,
      bookmarksSynced: localBmMap.size,
      statsDaysSynced: localStatsArr.length,
      message: `Backed up settings, ${localBmMap.size} bookmarks & ${localStatsArr.length} reading days to Firebase.`
    };
  }

  async function restoreAllFromCloud() {
    const { fsMod } = await ensureSdk();
    const uid = requireUid();

    const settingsRef = fsMod.doc(db, 'users', uid, 'sync', 'settings');
    const bmCol = fsMod.collection(db, 'users', uid, 'bookmarks');
    const statsCol = fsMod.collection(db, 'users', uid, 'readingStats');

    const [settingsSnap, bmSnap, statsSnap] = await Promise.all([
      fsMod.getDoc(settingsRef).catch((err) => { logFirestoreError(err, 'get', `users/${uid}/sync/settings`); throw err; }),
      fsMod.getDocs(bmCol).catch((err) => { logFirestoreError(err, 'list', `users/${uid}/bookmarks`); throw err; }),
      fsMod.getDocs(statsCol).catch((err) => { logFirestoreError(err, 'list', `users/${uid}/readingStats`); throw err; })
    ]);

    const cloudSettings = settingsSnap.exists() ? parseSettingsData(settingsSnap.data()) : null;
    const cloudBookmarks = [];
    bmSnap.forEach((d) => {
      const parsed = parseBookmarkData(d.data());
      if (parsed) cloudBookmarks.push(parsed);
    });
    const cloudStats = [];
    statsSnap.forEach((d) => {
      const parsed = parseStatData(d.id, d.data());
      if (parsed) cloudStats.push(parsed);
    });

    const hasAny = Boolean(cloudSettings || cloudBookmarks.length || cloudStats.length);
    return {
      hasAny,
      cloudSettings,
      cloudBookmarks,
      cloudStats,
      message: hasAny
        ? `Restored settings, ${cloudBookmarks.length} bookmarks & ${cloudStats.length} reading days from Firebase.`
        : 'No cloud backup found yet for this Google account.'
    };
  }

  async function syncTwoWay(localState) {
    const { fsMod } = await ensureSdk();
    const uid = requireUid();

    const restored = await restoreAllFromCloud();
    const localUpdatedAt = Number(localState.settingsUpdatedAt || 0);

    // 1. Settings merge
    let appliedCloudSettings = null;
    let finalSettingsUpdatedAt = localUpdatedAt;
    if (restored.cloudSettings && restored.cloudSettings.clientUpdatedAt > localUpdatedAt) {
      appliedCloudSettings = restored.cloudSettings.settings;
      finalSettingsUpdatedAt = restored.cloudSettings.clientUpdatedAt;
    } else {
      finalSettingsUpdatedAt = Math.max(localUpdatedAt, Date.now());
      await pushSettings(localState.settings, finalSettingsUpdatedAt);
    }

    // 2. Bookmarks union
    const localBmMap = new Map();
    for (const bm of (localState.bookmarks || [])) {
      const f = buildBookmarkFields(bm);
      localBmMap.set(bookmarkDocId(f.type, f.surahId, f.ayahNum), {
        type: f.type,
        surahId: f.surahId,
        ayahNum: f.ayahNum,
        surahName: f.surahName,
        time: f.time,
        timestamp: f.clientTimestamp
      });
    }
    const remoteBmMap = new Map();
    for (const bm of restored.cloudBookmarks) {
      remoteBmMap.set(bookmarkDocId(bm.type, bm.surahId, bm.ayahNum), bm);
    }

    const mergedBookmarks = [];
    const allBmKeys = new Set([...localBmMap.keys(), ...remoteBmMap.keys()]);
    for (const key of allBmKeys) {
      const loc = localBmMap.get(key);
      const rem = remoteBmMap.get(key);
      if (loc && !rem) {
        mergedBookmarks.push(loc);
        await pushBookmark(loc);
      } else if (!loc && rem) {
        mergedBookmarks.push(rem);
      } else if (loc && rem) {
        const winner = rem.timestamp > loc.timestamp ? rem : loc;
        mergedBookmarks.push(winner);
        if (loc.timestamp > rem.timestamp) {
          await pushBookmark(loc);
        }
      }
    }
    mergedBookmarks.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    // 3. Reading Stats maxOf per dateKey
    const localStatsObj = localState.readingStatsMap || {};
    const remoteStatsMap = new Map();
    for (const st of restored.cloudStats) {
      remoteStatsMap.set(st.dateKey, st);
    }
    const allDates = new Set([
      ...Object.keys(localStatsObj).filter((k) => DATE_KEY_RE.test(k)),
      ...remoteStatsMap.keys()
    ]);

    const mergedStatsMap = {};
    for (const dateKey of allDates) {
      const loc = localStatsObj[dateKey];
      const rem = remoteStatsMap.get(dateKey);
      const merged = {
        dateKey,
        secondsRead: Math.max((loc && loc.secondsRead) || 0, (rem && rem.secondsRead) || 0),
        ayahsRead: Math.max((loc && loc.ayahsRead) || 0, (rem && rem.ayahsRead) || 0),
        lastUpdatedAt: Math.max((loc && loc.lastUpdatedAt) || 0, (rem && rem.lastUpdatedAt) || 0)
      };
      mergedStatsMap[dateKey] = merged;
      if (!rem || merged.secondsRead > rem.secondsRead || merged.ayahsRead > rem.ayahsRead) {
        await pushReadingStat(merged);
      }
    }

    return {
      appliedCloudSettings,
      settingsUpdatedAt: finalSettingsUpdatedAt,
      mergedBookmarks,
      mergedStatsMap,
      message: `Synced ${mergedBookmarks.length} bookmarks & ${allDates.size} reading days across devices.`
    };
  }

  window.QURAN_CLOUD = {
    init() {
      return ensureSdk().catch((err) => {
        console.warn('[FirebaseSync] SDK deferred (offline or unavailable):', err && err.message ? err.message : err);
        return null;
      });
    },
    onAuthChange(cb) {
      authListeners.add(cb);
      if (currentUser) {
        cb({
          uid: currentUser.uid,
          displayName: currentUser.displayName || null,
          email: currentUser.email || null
        });
      }
      return () => authListeners.delete(cb);
    },
    getCurrentUser() {
      if (!currentUser) return null;
      return {
        uid: currentUser.uid,
        displayName: currentUser.displayName || null,
        email: currentUser.email || null
      };
    },
    signInWithGoogle,
    signOut,
    startRealtimeListeners,
    stopRealtimeListeners,
    syncTwoWay,
    backupAllToCloud,
    restoreAllFromCloud,
    pushSettings,
    pushBookmark,
    deleteBookmark,
    pushReadingStat,
    bookmarkDocId
  };
})();
