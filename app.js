/* Al-Quran Web — Complete Application Controller */
(() => {
  'use strict';

  const DATA = window.QURAN_DATA;
  const DB = DATA.db;

  // ==================== STORAGE KEYS ====================
  const LS_SETTINGS = 'alquran_web_settings_v1';
  const LS_BOOKMARKS = 'alquran_web_bookmarks_v1';
  const LS_STATS = 'alquran_web_stats_v1';
  const LS_CSV = 'alquran_web_csv_v1';
  const LS_CLOUD_META = 'alquran_web_cloud_meta_v1';
  const CLOUD = window.QURAN_CLOUD || null;

  // ==================== DEFAULT SETTINGS ====================
  const DEFAULT_SETTINGS = {
    fontSize: 2.30,
    lineSpacingScale: 1.00,
    wordSpacingScale: 1.00,
    viewMode: 'verse', // 'verse' | 'reading'
    themeMode: 'oled', // 'oled' | 'dark' | 'light'
    isListeningMode: false,
    selectedReciterId: 'master',
    playbackSpeed: 1.00,
    continuousPlaybackEnabled: false,
    backgroundPlaybackEnabled: true,
    openLastReadOnStartup: true,
    keepScreenAwake: false,
    isTranslationView: false,
    selectedTranslationSourceId: 'taisirul_quran',
    lastReadSurahId: 1,
    lastReadAyahNum: 1,
    lastSurahId: 1,
    lastTrackIndex: 0
  };

  // ==================== APPLICATION STATE ====================
  let settings = loadSettings();
  let bookmarks = loadBookmarks();
  let readingStatsMap = loadStatsMap(); // { 'YYYY-MM-DD': { dateKey, secondsRead, ayahsRead, lastUpdatedAt } }
  let csvTimingsMap = parseCsvRows(localStorage.getItem(LS_CSV) || DATA.DEFAULT_SHEET_CSV);

  const state = {
    currentSurahId: settings.openLastReadOnStartup ? settings.lastReadSurahId : settings.lastSurahId,
    arabicVerses: [],
    translationVerses: [],
    isLoadingVerses: false,
    translationUnavailableOffline: false,

    tracks: [],
    currentTrackIndex: 0,
    isPlaying: false,
    isBuffering: false,
    playbackProgress: 0,
    isLoopingChunk: false,
    rangeRepeatStart: null,
    rangeRepeatEnd: null,
    showSpeedControls: false,

    // Audio internals
    activeAudioUrl: null,
    activeObjectUrl: null,
    activeTrackIsFullFile: false,
    pendingSeekSec: null,
    audioLoadSeq: 0,
    surahLoadSeq: 0,

    // Live reciter catalog cache
    reciterCatalogLoaded: false,
    reciterCatalogPromise: null,
    resolvedReciters: new Map(), // reciterId -> { mp3QuranReadId, mp3QuranServer, qdcId }

    // Offline library state
    activeOfflineTab: 'audio',
    downloadedAudioKeys: new Set(),
    downloadedTransKeys: new Set(),
    downloadingAudioSurahId: null,
    downloadingTransSurahId: null,
    batchAudioDownloading: false,
    batchTransDownloading: false,
    cancelAudioBatch: false,
    cancelTransBatch: false,

    // UI modal states
    activeBookmarkTab: 'all',
    activeStatsPeriod: 'DAILY',
    selectedStatsBarIndex: -1,
    currentStatsPoints: [],

    // Interaction & stats tracker
    lastManualScrollAt: 0,
    lastUserActivityAt: Date.now(),
    pendingStatsSeconds: 0,
    visitedAyahsSession: new Set(),
    wakeLockSentinel: null,
    toastTimer: null,
    isRefreshingCsv: false,

    // Firebase Cloud Sync state
    cloudUser: null,
    isCloudBusy: false,
    isApplyingRemoteSync: false,
    cloudSettingsPushTimer: null,
    cloudMeta: loadCloudMeta()
  };

  // ==================== DOM HELPERS ====================
  const $ = (id) => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgIcon(pathsMarkup) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.innerHTML = pathsMarkup; // static internal SVG path constants only
    return svg;
  }

  const ICON_BOOKMARK = '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>';
  const ICON_DOWNLOAD = '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>';
  const ICON_TRASH = '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>';
  const ICON_CHECK = '<polyline points="20 6 9 17 4 12"/>';

  function pad3(n) {
    return String(n).padStart(3, '0');
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function formatDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const parts = String(key).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatDuration(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds || 0));
    if (s < 60) return `${s}s`;
    const mins = Math.floor(s / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
  }

  function formatDurationCompact(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds || 0));
    if (s === 0) return '0';
    if (s < 60) return `${s}s`;
    const mins = Math.floor(s / 60);
    if (mins < 60) return `${mins}m`;
    const hrs = (s / 3600).toFixed(1).replace(/\.0$/, '');
    return `${hrs}h`;
  }

  function showToast(msg, durationMs = 2800) {
    const bar = $('toastBar');
    if (!bar) return;
    bar.textContent = msg;
    bar.classList.remove('hidden');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      bar.classList.add('hidden');
    }, durationMs);
  }

  function markUserActive() {
    state.lastUserActivityAt = Date.now();
  }

  // ==================== STORAGE LOAD / SAVE ====================
  function loadSettings() {
    try {
      const raw = localStorage.getItem(LS_SETTINGS);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return sanitizeSettings(parsed);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function sanitizeSettings(obj) {
    const s = { ...DEFAULT_SETTINGS };
    if (!obj || typeof obj !== 'object') return s;
    if (typeof obj.fontSize === 'number' && isFinite(obj.fontSize)) {
      s.fontSize = clamp(Number(obj.fontSize.toFixed(2)), 1.40, 3.60);
    }
    if (typeof obj.lineSpacingScale === 'number' && isFinite(obj.lineSpacingScale)) {
      s.lineSpacingScale = clamp(Number(obj.lineSpacingScale.toFixed(2)), 0.85, 1.85);
    }
    if (typeof obj.wordSpacingScale === 'number' && isFinite(obj.wordSpacingScale)) {
      s.wordSpacingScale = clamp(Number(obj.wordSpacingScale.toFixed(2)), 1.00, 4.00);
    }
    if (obj.viewMode === 'verse' || obj.viewMode === 'reading') s.viewMode = obj.viewMode;
    if (obj.themeMode === 'oled' || obj.themeMode === 'dark' || obj.themeMode === 'light') s.themeMode = obj.themeMode;
    if (typeof obj.isListeningMode === 'boolean') s.isListeningMode = obj.isListeningMode;
    if (typeof obj.selectedReciterId === 'string' && DATA.RECITER_OPTIONS.some(r => r.id === obj.selectedReciterId)) {
      s.selectedReciterId = obj.selectedReciterId;
    }
    if (typeof obj.playbackSpeed === 'number' && isFinite(obj.playbackSpeed)) {
      s.playbackSpeed = clamp(Math.round(obj.playbackSpeed * 20) / 20, 0.50, 2.00);
    }
    if (typeof obj.continuousPlaybackEnabled === 'boolean') s.continuousPlaybackEnabled = obj.continuousPlaybackEnabled;
    if (typeof obj.backgroundPlaybackEnabled === 'boolean') s.backgroundPlaybackEnabled = obj.backgroundPlaybackEnabled;
    if (typeof obj.openLastReadOnStartup === 'boolean') s.openLastReadOnStartup = obj.openLastReadOnStartup;
    if (typeof obj.keepScreenAwake === 'boolean') s.keepScreenAwake = obj.keepScreenAwake;
    if (typeof obj.isTranslationView === 'boolean') s.isTranslationView = obj.isTranslationView;
    if (typeof obj.selectedTranslationSourceId === 'string' && DATA.TRANSLATION_SOURCES.some(t => t.id === obj.selectedTranslationSourceId)) {
      s.selectedTranslationSourceId = obj.selectedTranslationSourceId;
    }
    if (typeof obj.lastReadSurahId === 'number') s.lastReadSurahId = clamp(Math.floor(obj.lastReadSurahId), 1, 114);
    if (typeof obj.lastReadAyahNum === 'number') s.lastReadAyahNum = Math.max(1, Math.floor(obj.lastReadAyahNum));
    if (typeof obj.lastSurahId === 'number') s.lastSurahId = clamp(Math.floor(obj.lastSurahId), 1, 114);
    if (typeof obj.lastTrackIndex === 'number') s.lastTrackIndex = Math.max(0, Math.floor(obj.lastTrackIndex));
    return s;
  }

  function loadCloudMeta() {
    try {
      const raw = localStorage.getItem(LS_CLOUD_META);
      if (!raw) return { autoSyncEnabled: true, settingsUpdatedAt: 0, lastSyncAt: 0 };
      const p = JSON.parse(raw);
      return {
        autoSyncEnabled: p.autoSyncEnabled !== false,
        settingsUpdatedAt: Number(p.settingsUpdatedAt) || 0,
        lastSyncAt: Number(p.lastSyncAt) || 0
      };
    } catch {
      return { autoSyncEnabled: true, settingsUpdatedAt: 0, lastSyncAt: 0 };
    }
  }

  function saveCloudMeta() {
    try {
      localStorage.setItem(LS_CLOUD_META, JSON.stringify(state.cloudMeta));
    } catch { /* quota */ }
  }

  function saveSettings() {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
    } catch { /* quota */ }
    if (!state.isApplyingRemoteSync) {
      state.cloudMeta.settingsUpdatedAt = Date.now();
      saveCloudMeta();
      scheduleCloudSettingsPush();
    }
  }

  function loadBookmarks() {
    try {
      const raw = localStorage.getItem(LS_BOOKMARKS);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(b => b && (b.type === 'surah' || b.type === 'ayah'))
        .map(b => {
          const sId = clamp(parseInt(b.surahId, 10) || 1, 1, 114);
          const aNum = b.type === 'surah' ? 0 : Math.max(1, parseInt(b.ayahNum, 10) || 1);
          const meta = DATA.findSurahMeta(sId);
          return {
            type: b.type,
            surahId: sId,
            ayahNum: aNum,
            surahName: typeof b.surahName === 'string' && b.surahName ? b.surahName : meta.name,
            time: typeof b.time === 'string' ? b.time : '',
            timestamp: typeof b.timestamp === 'number' && isFinite(b.timestamp) ? b.timestamp : Date.now()
          };
        });
    } catch {
      return [];
    }
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(LS_BOOKMARKS, JSON.stringify(bookmarks));
    } catch { /* quota */ }
  }

  function loadStatsMap() {
    try {
      const raw = localStorage.getItem(LS_STATS);
      if (!raw) return {};
      const obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : {};
    } catch {
      return {};
    }
  }

  function saveStatsMap() {
    try {
      localStorage.setItem(LS_STATS, JSON.stringify(readingStatsMap));
    } catch { /* quota */ }
  }

  // ==================== CSV TIMESTAMP PARSER ====================
  function parseCsvRows(csvText) {
    const map = new Map();
    if (!csvText || typeof csvText !== 'string') return map;
    const lines = csvText.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 5) continue;
      const surahId = parseInt(cols[0], 10);
      const startAyah = parseInt(cols[1], 10);
      const endAyah = parseInt(cols[2], 10);
      const startSec = parseFloat(cols[3]);
      const endSec = parseFloat(cols[4]);
      if (isNaN(surahId) || isNaN(startAyah) || isNaN(endAyah) || isNaN(startSec) || isNaN(endSec)) continue;
      if (surahId < 1 || surahId > 114 || endSec <= startSec) continue;
      if (!map.has(surahId)) map.set(surahId, []);
      map.get(surahId).push({
        startAyah,
        endAyah: Math.max(startAyah, endAyah),
        startSec,
        endSec
      });
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.startSec - b.startSec);
    }
    return map;
  }

  async function refreshSheetTimestamps(isManual = false) {
    if (state.isRefreshingCsv) return;
    state.isRefreshingCsv = true;
    const lbl = $('lblRefreshCsv');
    if (lbl) lbl.textContent = 'Syncing Timestamps...';

    try {
      const url = `${DATA.SHEET_CSV_URL}&_ts=${Date.now()}`;
      const resp = await fetchWithTimeout(url, 12000);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      const parsed = parseCsvRows(text);
      if (parsed.size === 0) throw new Error('No valid timestamp rows');
      csvTimingsMap = parsed;
      try {
        localStorage.setItem(LS_CSV, text);
      } catch { /* ignore */ }

      // Clear cached reciter timings for current surah if non-master
      if (settings.selectedReciterId !== 'master') {
        await DB.delete('reciter_timings', `${settings.selectedReciterId}_${state.currentSurahId}`);
      }
      await rebuildTracksForCurrentSurah(false);
      if (isManual) showToast(`Timestamps synced (${parsed.size} surahs in sheet)`);
    } catch {
      if (isManual) showToast('Could not sync CSV timestamps — using saved data');
    } finally {
      state.isRefreshingCsv = false;
      if (lbl) lbl.textContent = 'Refresh Timestamps (CSV)';
    }
  }

  // ==================== NETWORK UTILITIES ====================
  async function fetchWithTimeout(url, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  function cleanArabicText(text) {
    return String(text || '')
      .replace(/[\u200b\ufeff\u2002\u2003]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanTranslationHtml(raw) {
    if (!raw) return '';
    let s = String(raw);
    // Remove footnote superscripts completely
    s = s.replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '');
    s = s.replace(/<[^>]+>/g, '');
    // Decode HTML entities safely via DOMParser/textarea equivalent without executing scripts
    const dec = document.createElement('textarea');
    dec.innerHTML = s;
    return dec.value.replace(/\s+/g, ' ').trim();
  }

  // ==================== TEXT LOADING (ARABIC & BANGLA) ====================
  function normalizeVerses(list) {
    if (!Array.isArray(list)) return [];
    return list
      .map((v, idx) => {
        let num = Number(v && (v.ayahNum ?? v.verseNumber ?? v.numberInSurah ?? v.aya));
        if (!Number.isFinite(num) || num < 1) {
          if (v && typeof v.verse_key === 'string' && v.verse_key.includes(':')) {
            num = parseInt(v.verse_key.split(':')[1], 10);
          }
        }
        if (!Number.isFinite(num) || num < 1) num = idx + 1;
        return {
          ayahNum: Math.floor(num),
          text: String((v && v.text) || '').trim()
        };
      })
      .filter(v => v.text.length > 0);
  }

  async function loadArabicSurah(surahId) {
    if (surahId === 1 && DATA.BUILTIN_SURAH_1) {
      return normalizeVerses(DATA.BUILTIN_SURAH_1);
    }

    const cached = await DB.get('arabic_surahs', surahId);
    if (cached && Array.isArray(cached.verses) && cached.verses.length > 0) {
      return normalizeVerses(cached.verses);
    }

    // Primary: Quran.com IndoPak Nastaleeq
    try {
      const resp = await fetchWithTimeout(`https://api.quran.com/api/v4/quran/verses/indopak?chapter_number=${surahId}`, 12000);
      if (resp.ok) {
        const json = await resp.json();
        const verses = normalizeVerses((json.verses || []).map((v, idx) => {
          const numPart = v.verse_key ? parseInt(String(v.verse_key).split(':')[1], 10) : (idx + 1);
          return {
            ayahNum: isNaN(numPart) ? (idx + 1) : numPart,
            text: cleanArabicText(v.text_indopak || v.text_uthmani || '')
          };
        }));
        if (verses.length > 0) {
          await DB.put('arabic_surahs', { surahId, verses, updatedAt: Date.now() });
          return verses;
        }
      }
    } catch { /* fallback below */ }

    // Fallback: AlQuran Cloud Uthmani
    try {
      const resp = await fetchWithTimeout(`https://api.alquran.cloud/v1/surah/${surahId}/quran-uthmani`, 12000);
      if (resp.ok) {
        const json = await resp.json();
        const ayahs = (json.data && json.data.ayahs) || [];
        const verses = normalizeVerses(ayahs.map((a, idx) => {
          let txt = cleanArabicText(a.text || '');
          // Strip leading Bismillah from Ayah 1 of non-Fatihah/non-Tawbah surahs in Uthmani fallback
          if (surahId !== 1 && surahId !== 9 && a.numberInSurah === 1 && txt.startsWith('بِسْمِ ٱللَّهِ')) {
            txt = txt.replace(/^بِسْمِ\s+ٱللَّهِ\s+ٱلرَّحْمَٰنِ\s+ٱلرَّحِيمِ\s*/, '').trim();
          }
          return {
            ayahNum: a.numberInSurah || (idx + 1),
            text: txt
          };
        }));
        if (verses.length > 0) {
          await DB.put('arabic_surahs', { surahId, verses, updatedAt: Date.now() });
          return verses;
        }
      }
    } catch { /* failed */ }

    return [];
  }

  async function fetchBanglaTranslation(source, surahId, markDownloaded = false) {
    const key = `${source.id}_${surahId}`;
    const cached = await DB.get('translations', key);
    if (cached && Array.isArray(cached.verses) && cached.verses.length > 0) {
      const normalized = normalizeVerses(cached.verses);
      if (markDownloaded && !cached.downloaded) {
        await DB.put('translations', { ...cached, verses: normalized, downloaded: true, updatedAt: Date.now() });
        state.downloadedTransKeys.add(key);
      }
      return normalized;
    }

    // Primary: Quran.com v4 translations API
    try {
      const url = `https://api.quran.com/api/v4/quran/translations/${source.quranComResourceId}?chapter_number=${surahId}`;
      const resp = await fetchWithTimeout(url, 12000);
      if (resp.ok) {
        const json = await resp.json();
        const list = json.translations || [];
        const verses = list.map((t, idx) => ({
          ayahNum: idx + 1,
          text: cleanTranslationHtml(t.text || '')
        })).filter(v => v.text.length > 0);
        if (verses.length > 0) {
          await DB.put('translations', {
            id: key,
            sourceId: source.id,
            surahId,
            verses,
            downloaded: markDownloaded,
            updatedAt: Date.now()
          });
          if (markDownloaded) state.downloadedTransKeys.add(key);
          return verses;
        }
      }
    } catch { /* fallback below */ }

    // Fallback for Dr. Abu Bakr Zakaria: QuranEnc API
    if (source.quranEncKey) {
      try {
        const url = `https://quranenc.com/api/v1/translation/sura/${source.quranEncKey}/${surahId}`;
        const resp = await fetchWithTimeout(url, 12000);
        if (resp.ok) {
          const json = await resp.json();
          const list = json.result || [];
          const verses = list.map((item, idx) => ({
            ayahNum: parseInt(item.aya, 10) || (idx + 1),
            text: cleanTranslationHtml(item.translation || '')
          })).filter(v => v.text.length > 0);
          if (verses.length > 0) {
            await DB.put('translations', {
              id: key,
              sourceId: source.id,
              surahId,
              verses,
              downloaded: markDownloaded,
              updatedAt: Date.now()
            });
            if (markDownloaded) state.downloadedTransKeys.add(key);
            return verses;
          }
        }
      } catch { /* failed */ }
    }

    return [];
  }

  // ==================== LIVE RECITER CATALOG & TIMINGS ====================
  function normalizeName(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  async function ensureReciterCatalog() {
    if (state.reciterCatalogLoaded) return;
    if (state.reciterCatalogPromise) return state.reciterCatalogPromise;

    state.reciterCatalogPromise = (async () => {
      let mp3Reciters = [];
      let timedReads = [];
      let qdcReciters = [];

      await Promise.all([
        fetchWithTimeout('https://www.mp3quran.net/api/v3/reciters?language=eng', 9000)
          .then(r => r.ok ? r.json() : null)
          .then(j => { if (j && Array.isArray(j.reciters)) mp3Reciters = j.reciters; })
          .catch(() => {}),
        fetchWithTimeout('https://www.mp3quran.net/api/v3/ayat_timing/reads', 9000)
          .then(r => r.ok ? r.json() : null)
          .then(j => { if (Array.isArray(j)) timedReads = j; })
          .catch(() => {}),
        fetchWithTimeout('https://api.qurancdn.com/api/qdc/audio/reciters', 9000)
          .then(r => r.ok ? r.json() : null)
          .then(j => { if (j && Array.isArray(j.reciters)) qdcReciters = j.reciters; })
          .catch(() => {})
      ]);

      const timedReadIds = new Set(timedReads.map(t => Number(t.id)));

      for (const opt of DATA.RECITER_OPTIONS) {
        if (opt.id === 'master' || opt.preferDirectEveryAyah) continue;
        let readId = opt.mp3QuranReadId;
        let server = opt.mp3QuranServer;
        let qdcId = opt.qdcId;

        const terms = (opt.mp3QuranSearchTerms || []).map(normalizeName);

        // Match MP3Quran reciter + moshaf
        if (mp3Reciters.length > 0 && terms.length > 0) {
          const match = mp3Reciters.find(r => {
            const n = normalizeName(r.name);
            return terms.some(t => n.includes(t));
          });
          if (match && Array.isArray(match.moshaf) && match.moshaf.length > 0) {
            // Prefer Hafs Murattal with all 114 surahs and timing support
            const sortedMoshafs = [...match.moshaf].sort((a, b) => {
              const aTimed = timedReadIds.has(Number(a.id)) ? 1 : 0;
              const bTimed = timedReadIds.has(Number(b.id)) ? 1 : 0;
              if (aTimed !== bTimed) return bTimed - aTimed;
              const aTotal = Number(a.surah_total || 0);
              const bTotal = Number(b.surah_total || 0);
              return bTotal - aTotal;
            });
            const best = sortedMoshafs[0];
            if (best) {
              if (best.server) {
                server = best.server.endsWith('/') ? best.server : `${best.server}/`;
              }
              if (timedReadIds.has(Number(best.id))) {
                readId = Number(best.id);
              }
            }
          }
        }

        // Match QuranCDN reciter
        if (!qdcId && qdcReciters.length > 0 && terms.length > 0) {
          const qMatch = qdcReciters.find(r => {
            const n = normalizeName(r.name || (r.translated_name && r.translated_name.name) || '');
            return terms.some(t => n.includes(t));
          });
          if (qMatch && qMatch.id) {
            qdcId = Number(qMatch.id);
          }
        }

        state.resolvedReciters.set(opt.id, {
          mp3QuranReadId: readId,
          mp3QuranServer: server,
          qdcId
        });
      }
      state.reciterCatalogLoaded = true;
    })();

    return state.reciterCatalogPromise;
  }

  function getResolvedReciterInfo(reciter) {
    const resolved = state.resolvedReciters.get(reciter.id);
    return {
      mp3QuranReadId: resolved?.mp3QuranReadId ?? reciter.mp3QuranReadId,
      mp3QuranServer: resolved?.mp3QuranServer ?? reciter.mp3QuranServer,
      qdcId: resolved?.qdcId ?? reciter.qdcId
    };
  }

  async function resolveReciterTimings(reciter, surahId) {
    if (reciter.id === 'master') {
      const sheetRows = csvTimingsMap.get(surahId) || [];
      return {
        chunks: sheetRows,
        fullAudioUrl: sheetRows.length > 0 ? `${DATA.GITHUB_DOWNLOAD_BASE}${pad3(surahId)}.mp3` : null
      };
    }

    if (reciter.preferDirectEveryAyah) {
      return { chunks: [], fullAudioUrl: null };
    }

    const cacheKey = `${reciter.id}_${surahId}`;
    const cached = await DB.get('reciter_timings', cacheKey);
    if (cached && Array.isArray(cached.chunks) && cached.chunks.length > 0 && cached.fullAudioUrl) {
      return { chunks: cached.chunks, fullAudioUrl: cached.fullAudioUrl };
    }

    await ensureReciterCatalog();
    const info = getResolvedReciterInfo(reciter);

    // 1. Try MP3Quran ayat_timing API
    if (info.mp3QuranReadId && info.mp3QuranServer) {
      try {
        const url = `https://www.mp3quran.net/api/v3/ayat_timing?surah=${surahId}&read=${info.mp3QuranReadId}`;
        const resp = await fetchWithTimeout(url, 9000);
        if (resp.ok) {
          const arr = await resp.json();
          if (Array.isArray(arr) && arr.length > 0) {
            const chunks = arr
              .filter(item => Number(item.ayah) > 0 && Number(item.end_time) > Number(item.start_time))
              .map(item => ({
                startAyah: Number(item.ayah),
                endAyah: Number(item.ayah),
                startSec: Number(item.start_time) / 1000,
                endSec: Number(item.end_time) / 1000
              }))
              .sort((a, b) => a.startAyah - b.startAyah);

            if (chunks.length > 0) {
              const fullAudioUrl = `${info.mp3QuranServer}${pad3(surahId)}.mp3`;
              await DB.put('reciter_timings', { id: cacheKey, chunks, fullAudioUrl, updatedAt: Date.now() });
              return { chunks, fullAudioUrl };
            }
          }
        }
      } catch { /* try QDC */ }
    }

    // 2. Try QuranCDN audio_files with segments
    if (info.qdcId) {
      try {
        const url = `https://api.qurancdn.com/api/qdc/audio/reciters/${info.qdcId}/audio_files?chapter=${surahId}&segments=true`;
        const resp = await fetchWithTimeout(url, 9000);
        if (resp.ok) {
          const json = await resp.json();
          const fileObj = (json.audio_files && json.audio_files[0]) || null;
          if (fileObj && fileObj.audio_url && Array.isArray(fileObj.verse_timings)) {
            const chunks = fileObj.verse_timings.map((vt, idx) => {
              const ayahNum = vt.verse_key ? parseInt(String(vt.verse_key).split(':')[1], 10) : (idx + 1);
              return {
                startAyah: isNaN(ayahNum) ? (idx + 1) : ayahNum,
                endAyah: isNaN(ayahNum) ? (idx + 1) : ayahNum,
                startSec: Number(vt.timestamp_from || 0) / 1000,
                endSec: Number(vt.timestamp_to || 0) / 1000
              };
            }).filter(c => c.endSec > c.startSec);

            if (chunks.length > 0) {
              const fullAudioUrl = fileObj.audio_url;
              await DB.put('reciter_timings', { id: cacheKey, chunks, fullAudioUrl, updatedAt: Date.now() });
              return { chunks, fullAudioUrl };
            }
          }
        }
      } catch { /* fallback to EveryAyah or server full MP3 */ }
    }

    // Fallback: if reciter has no EveryAyah folder (e.g. Arakani), use MP3Quran server full file
    if (!reciter.everyAyahFolder && info.mp3QuranServer) {
      return {
        chunks: [],
        fullAudioUrl: `${info.mp3QuranServer}${pad3(surahId)}.mp3`
      };
    }

    return { chunks: [], fullAudioUrl: null };
  }

  function getEveryAyahUrl(reciter, surahId, ayahNum) {
    const base = reciter.everyAyahFolder
      ? `https://everyayah.com/data/${reciter.everyAyahFolder}/`
      : DATA.FALLBACK_EVERYAYAH_BASE;
    return `${base}${pad3(surahId)}${pad3(ayahNum)}.mp3`;
  }

  function getBismillahUrl(reciter) {
    if (reciter.id === 'master') {
      return `${DATA.GITHUB_DOWNLOAD_BASE}000.mp3`;
    }
    return getEveryAyahUrl(reciter, 1, 1);
  }

  async function buildTracksForSurah(surahId, verses, reciter) {
    const meta = DATA.findSurahMeta(surahId);
    const totalAyahs = verses.length > 0 ? verses.length : meta.ayahs;
    const includeBismillah = surahId !== 1 && surahId !== 9;
    const tracks = [];

    const { chunks, fullAudioUrl } = await resolveReciterTimings(reciter, surahId);

    if (chunks.length > 0 && fullAudioUrl) {
      if (includeBismillah) {
        const firstStart = chunks[0].startSec;
        if (reciter.id !== 'master' && firstStart >= 1.5) {
          tracks.push({
            index: 0,
            startAyah: 0,
            endAyah: 0,
            label: 'Bismillah',
            isBismillah: true,
            isFullFile: true,
            startSec: 0,
            endSec: firstStart,
            audioUrl: fullAudioUrl,
            fallbackUrl: getBismillahUrl(reciter),
            blobKey: `${reciter.id}_${surahId}`
          });
        } else {
          tracks.push({
            index: 0,
            startAyah: 0,
            endAyah: 0,
            label: 'Bismillah',
            isBismillah: true,
            isFullFile: false,
            startSec: 0,
            endSec: 0,
            audioUrl: getBismillahUrl(reciter),
            fallbackUrl: `${DATA.FALLBACK_EVERYAYAH_BASE}001001.mp3`,
            blobKey: reciter.id === 'master' ? 'master_000' : `${reciter.id}_001_001`
          });
        }
      }

      for (const c of chunks) {
        const label = c.startAyah === c.endAyah
          ? `Ayah ${c.startAyah}`
          : `Ayah ${c.startAyah}-${c.endAyah}`;
        tracks.push({
          index: tracks.length,
          startAyah: c.startAyah,
          endAyah: c.endAyah,
          label,
          isBismillah: false,
          isFullFile: true,
          startSec: c.startSec,
          endSec: c.endSec,
          audioUrl: fullAudioUrl,
          fallbackUrl: getEveryAyahUrl(reciter, surahId, c.startAyah),
          blobKey: `${reciter.id}_${surahId}`
        });
      }
      return tracks;
    }

    // No synced timings available: use per-ayah EveryAyah if supported
    if (reciter.everyAyahFolder || !fullAudioUrl) {
      if (includeBismillah) {
        tracks.push({
          index: 0,
          startAyah: 0,
          endAyah: 0,
          label: 'Bismillah',
          isBismillah: true,
          isFullFile: false,
          startSec: 0,
          endSec: 0,
          audioUrl: getBismillahUrl(reciter),
          fallbackUrl: `${DATA.FALLBACK_EVERYAYAH_BASE}001001.mp3`,
          blobKey: `${reciter.id}_001_001`
        });
      }
      for (let a = 1; a <= totalAyahs; a++) {
        tracks.push({
          index: tracks.length,
          startAyah: a,
          endAyah: a,
          label: `Ayah ${a}`,
          isBismillah: false,
          isFullFile: false,
          startSec: 0,
          endSec: 0,
          audioUrl: getEveryAyahUrl(reciter, surahId, a),
          fallbackUrl: `${DATA.FALLBACK_EVERYAYAH_BASE}${pad3(surahId)}${pad3(a)}.mp3`,
          blobKey: `${reciter.id}_${surahId}_${a}`
        });
      }
      return tracks;
    }

    // Full MP3 without explicit timestamps (e.g. Arakani fallback): play whole surah cleanly
    tracks.push({
      index: 0,
      startAyah: 1,
      endAyah: totalAyahs,
      label: `Full Surah (1-${totalAyahs})`,
      isBismillah: false,
      isFullFile: true,
      startSec: 0,
      endSec: 99999,
      audioUrl: fullAudioUrl,
      fallbackUrl: `${DATA.FALLBACK_EVERYAYAH_BASE}${pad3(surahId)}001.mp3`,
      blobKey: `${reciter.id}_${surahId}`
    });
    return tracks;
  }

  // ==================== AUDIO PLAYER ENGINE ====================
  const audioEl = $('quranAudio');

  function applyPlaybackSpeed() {
    const spd = settings.playbackSpeed;
    audioEl.playbackRate = spd;
    // Speed & pitch synchronized just like Android ExoPlayer PlaybackParameters(speed, speed)
    if ('preservesPitch' in audioEl) audioEl.preservesPitch = false;
    if ('mozPreservesPitch' in audioEl) audioEl.mozPreservesPitch = false;
    if ('webkitPreservesPitch' in audioEl) audioEl.webkitPreservesPitch = false;
    updateSpeedUI();
  }

  function revokeActiveObjectUrl() {
    if (state.activeObjectUrl) {
      URL.revokeObjectURL(state.activeObjectUrl);
      state.activeObjectUrl = null;
    }
  }

  async function resolveTrackMediaSrc(track) {
    // Prefer offline cached blob in IndexedDB if available
    if (track.blobKey) {
      const stored = await DB.get('audio_blobs', track.blobKey);
      if (stored && stored.blob) {
        return { url: URL.createObjectURL(stored.blob), isObjectUrl: true };
      }
    }
    return { url: track.audioUrl, isObjectUrl: false };
  }

  async function playTrackAtIndex(trackIndex, autoPlay = true) {
    if (!state.tracks.length) return;
    const idx = clamp(trackIndex, 0, state.tracks.length - 1);
    const track = state.tracks[idx];
    const seq = ++state.audioLoadSeq;

    state.currentTrackIndex = idx;
    settings.lastTrackIndex = idx;
    if (!track.isBismillah && track.startAyah > 0) {
      settings.lastReadSurahId = state.currentSurahId;
      settings.lastReadAyahNum = track.startAyah;
      recordVisitedAyah(state.currentSurahId, track.startAyah);
    }
    saveSettings();
    updateActiveVerseHighlight(true);
    updatePlayerUI();
    updateHeaderUI();

    const sameFullFile = track.isFullFile &&
      state.activeTrackIsFullFile &&
      state.activeAudioUrl === track.audioUrl &&
      audioEl.readyState >= 1;

    if (sameFullFile) {
      try {
        audioEl.currentTime = Math.max(0, track.startSec);
      } catch { /* ignore */ }
      applyPlaybackSpeed();
      if (autoPlay) {
        startAudioPlay();
      }
      updateMediaSession();
      return;
    }

    state.isBuffering = autoPlay;
    updatePlayerUI();

    const resolved = await resolveTrackMediaSrc(track);
    if (seq !== state.audioLoadSeq) {
      if (resolved.isObjectUrl) URL.revokeObjectURL(resolved.url);
      return;
    }

    revokeActiveObjectUrl();
    if (resolved.isObjectUrl) state.activeObjectUrl = resolved.url;
    state.activeAudioUrl = track.audioUrl;
    state.activeTrackIsFullFile = track.isFullFile;
    state.pendingSeekSec = track.isFullFile ? Math.max(0, track.startSec) : 0;

    audioEl.src = resolved.url;
    audioEl.dataset.fallbackUrl = track.fallbackUrl || '';
    audioEl.dataset.usedFallback = '0';
    audioEl.load();
    applyPlaybackSpeed();

    if (autoPlay) {
      startAudioPlay();
    } else {
      state.isBuffering = false;
      updatePlayerUI();
    }
    updateMediaSession();
  }

  function startAudioPlay() {
    applyPlaybackSpeed();
    const p = audioEl.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        state.isPlaying = true;
        state.isBuffering = false;
        updatePlayerUI();
        updateMediaSession();
      }).catch((err) => {
        if (err && err.name === 'AbortError') return;
        state.isPlaying = false;
        state.isBuffering = false;
        updatePlayerUI();
      });
    }
  }

  function togglePlayPause() {
    markUserActive();
    if (!settings.isListeningMode) {
      setListeningMode(true);
    }
    if (state.isPlaying) {
      audioEl.pause();
      state.isPlaying = false;
      state.isBuffering = false;
      updatePlayerUI();
    } else {
      if (!audioEl.src && state.tracks.length > 0) {
        playTrackAtIndex(state.currentTrackIndex, true);
      } else {
        startAudioPlay();
      }
    }
  }

  function findTrackIndexForAyah(ayahNum) {
    if (!state.tracks.length) return 0;
    const exact = state.tracks.findIndex(t => !t.isBismillah && ayahNum >= t.startAyah && ayahNum <= t.endAyah);
    if (exact >= 0) return exact;
    const next = state.tracks.findIndex(t => !t.isBismillah && t.startAyah >= ayahNum);
    return next >= 0 ? next : Math.max(0, state.tracks.length - 1);
  }

  function handleTrackFinished() {
    const current = state.tracks[state.currentTrackIndex];
    if (!current) return;

    // 1. Repeat Single Chunk
    if (state.isLoopingChunk) {
      if (current.isFullFile) {
        audioEl.currentTime = Math.max(0, current.startSec);
        startAudioPlay();
      } else {
        audioEl.currentTime = 0;
        startAudioPlay();
      }
      return;
    }

    // 2. Range Repeat (X to Y)
    if (state.rangeRepeatStart !== null && state.rangeRepeatEnd !== null) {
      const nextIdx = state.currentTrackIndex + 1;
      const nextTrack = state.tracks[nextIdx];
      if (nextTrack && !nextTrack.isBismillah && nextTrack.startAyah <= state.rangeRepeatEnd) {
        advanceToNextTrackSmoothly(nextIdx);
      } else {
        const startIdx = findTrackIndexForAyah(state.rangeRepeatStart);
        playTrackAtIndex(startIdx, true);
      }
      return;
    }

    // 3. Advance to next chunk in surah
    const nextIdx = state.currentTrackIndex + 1;
    if (nextIdx < state.tracks.length) {
      advanceToNextTrackSmoothly(nextIdx);
      return;
    }

    // 4. End of Surah: Continuous Playback?
    if (settings.continuousPlaybackEnabled && state.currentSurahId < 114) {
      loadSurah(state.currentSurahId + 1, { autoPlay: true, initialAyah: null });
      return;
    }

    // Done
    audioEl.pause();
    state.isPlaying = false;
    state.isBuffering = false;
    state.playbackProgress = 1;
    updatePlayerUI();
  }

  function advanceToNextTrackSmoothly(nextIdx) {
    const prev = state.tracks[state.currentTrackIndex];
    const next = state.tracks[nextIdx];
    if (!next) return;

    const contiguousSameFile = prev && prev.isFullFile && next.isFullFile &&
      prev.audioUrl === next.audioUrl &&
      Math.abs(next.startSec - prev.endSec) < 0.35;

    if (contiguousSameFile) {
      state.currentTrackIndex = nextIdx;
      settings.lastTrackIndex = nextIdx;
      if (!next.isBismillah && next.startAyah > 0) {
        settings.lastReadSurahId = state.currentSurahId;
        settings.lastReadAyahNum = next.startAyah;
        recordVisitedAyah(state.currentSurahId, next.startAyah);
      }
      saveSettings();
      updateActiveVerseHighlight(true);
      updatePlayerUI();
      updateHeaderUI();
      updateMediaSession();
    } else {
      playTrackAtIndex(nextIdx, true);
    }
  }

  function handleAudioTick() {
    if (!state.tracks.length) return;
    const track = state.tracks[state.currentTrackIndex];
    if (!track) return;

    const cur = audioEl.currentTime || 0;
    const dur = isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 0;

    // Update overall progress bar
    if (track.isFullFile && dur > 0) {
      state.playbackProgress = clamp(cur / dur, 0, 1);
    } else if (state.tracks.length > 0) {
      const sub = dur > 0 ? clamp(cur / dur, 0, 1) : 0;
      state.playbackProgress = clamp((state.currentTrackIndex + sub) / state.tracks.length, 0, 1);
    }
    const fill = $('playerProgressFill');
    if (fill) fill.style.width = `${(state.playbackProgress * 100).toFixed(2)}%`;
    const bar = $('playerProgressBar');
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(state.playbackProgress * 100)));

    // Check segment boundary for full-file synced playback
    if (state.isPlaying && track.isFullFile && track.endSec > 0 && track.endSec < 90000) {
      if (cur >= track.endSec - 0.05) {
        handleTrackFinished();
      }
    }
  }

  function seekToFraction(fraction) {
    if (!state.tracks.length) return;
    const f = clamp(fraction, 0, 1);
    const track = state.tracks[state.currentTrackIndex];

    if (track && track.isFullFile && isFinite(audioEl.duration) && audioEl.duration > 0) {
      const targetSec = f * audioEl.duration;
      const matchedIdx = state.tracks.findIndex(t => t.isFullFile && targetSec >= t.startSec && targetSec < t.endSec);
      if (matchedIdx >= 0 && matchedIdx !== state.currentTrackIndex) {
        state.currentTrackIndex = matchedIdx;
        const t = state.tracks[matchedIdx];
        if (!t.isBismillah && t.startAyah > 0) {
          settings.lastReadSurahId = state.currentSurahId;
          settings.lastReadAyahNum = t.startAyah;
        }
        saveSettings();
        updateActiveVerseHighlight(true);
        updateHeaderUI();
        updatePlayerUI();
      }
      audioEl.currentTime = targetSec;
    } else {
      const targetIdx = clamp(Math.floor(f * state.tracks.length), 0, state.tracks.length - 1);
      playTrackAtIndex(targetIdx, state.isPlaying);
    }
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const meta = DATA.findSurahMeta(state.currentSurahId);
    const reciter = DATA.findReciterOption(settings.selectedReciterId);
    const track = state.tracks[state.currentTrackIndex];
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${meta.id}. ${meta.name}${track ? ` — ${track.label}` : ''}`,
        artist: reciter.displayName,
        album: 'Al-Quran'
      });
      navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
    } catch { /* ignore */ }
  }

  function initAudioListeners() {
    audioEl.addEventListener('loadedmetadata', () => {
      if (state.pendingSeekSec !== null && state.pendingSeekSec > 0) {
        try {
          audioEl.currentTime = state.pendingSeekSec;
        } catch { /* ignore */ }
        state.pendingSeekSec = null;
      }
      applyPlaybackSpeed();
    });

    audioEl.addEventListener('playing', () => {
      state.isPlaying = true;
      state.isBuffering = false;
      applyPlaybackSpeed();
      updatePlayerUI();
      updateMediaSession();
    });

    audioEl.addEventListener('waiting', () => {
      if (state.isPlaying) {
        state.isBuffering = true;
        updatePlayerUI();
      }
    });

    audioEl.addEventListener('pause', () => {
      if (!audioEl.ended) {
        state.isPlaying = false;
        state.isBuffering = false;
        updatePlayerUI();
        updateMediaSession();
      }
    });

    audioEl.addEventListener('ended', () => {
      handleTrackFinished();
    });

    audioEl.addEventListener('error', () => {
      const fb = audioEl.dataset.fallbackUrl;
      if (fb && audioEl.dataset.usedFallback !== '1') {
        audioEl.dataset.usedFallback = '1';
        state.activeTrackIsFullFile = false;
        state.activeAudioUrl = fb;
        audioEl.src = fb;
        audioEl.load();
        if (state.isPlaying || state.isBuffering) {
          startAudioPlay();
        }
        return;
      }
      state.isPlaying = false;
      state.isBuffering = false;
      updatePlayerUI();
      showToast('Audio unavailable — check internet connection or download offline');
    });

    // High-frequency segment polling (~80ms) while playing
    setInterval(() => {
      if (state.isPlaying) handleAudioTick();
    }, 80);

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => { if (!state.isPlaying) togglePlayPause(); });
        navigator.mediaSession.setActionHandler('pause', () => { if (state.isPlaying) togglePlayPause(); });
        navigator.mediaSession.setActionHandler('previoustrack', () => stepChunk(-1));
        navigator.mediaSession.setActionHandler('nexttrack', () => stepChunk(1));
      } catch { /* ignore */ }
    }
  }

  // ==================== SURAH LOADING ====================
  async function loadSurah(surahId, opts = {}) {
    const id = clamp(Number(surahId) || 1, 1, 114);
    const seq = ++state.surahLoadSeq;
    const {
      autoPlay = false,
      initialAyah = null,
      preserveTrackIndex = null
    } = opts;

    // Stop current playback cleanly
    audioEl.pause();
    state.isPlaying = false;
    state.isBuffering = false;
    state.activeAudioUrl = null;
    state.activeTrackIsFullFile = false;
    revokeActiveObjectUrl();
    state.rangeRepeatStart = null;
    state.rangeRepeatEnd = null;
    state.playbackProgress = 0;

    state.currentSurahId = id;
    settings.lastSurahId = id;
    if (initialAyah && initialAyah >= 1) {
      settings.lastReadSurahId = id;
      settings.lastReadAyahNum = initialAyah;
    }
    saveSettings();

    renderSurahHeader();
    updateHeaderUI();
    updateDrawerActiveHighlight();

    // Show loading spinner
    state.isLoadingVerses = true;
    state.translationUnavailableOffline = false;
    $('readerLoading').classList.remove('hidden');
    $('readerLoadingText').textContent = settings.isTranslationView
      ? `Loading ${DATA.findTranslationSource(settings.selectedTranslationSourceId).shortName}...`
      : 'Loading Ayahs...';
    $('readerEmptyState').classList.add('hidden');
    $('versesContainer').textContent = '';

    const reciter = DATA.findReciterOption(settings.selectedReciterId);

    // Fetch Arabic (always needed for count & script) + Translation if active
    const arabicPromise = loadArabicSurah(id);
    const transPromise = settings.isTranslationView
      ? fetchBanglaTranslation(DATA.findTranslationSource(settings.selectedTranslationSourceId), id, false)
      : Promise.resolve([]);

    const [arabicVerses, transVerses] = await Promise.all([arabicPromise, transPromise]);
    if (seq !== state.surahLoadSeq) return;

    state.arabicVerses = arabicVerses;
    state.translationVerses = transVerses;
    state.isLoadingVerses = false;
    $('readerLoading').classList.add('hidden');

    if (settings.isTranslationView && transVerses.length === 0) {
      state.translationUnavailableOffline = true;
      $('emptyStateTitle').textContent = 'Bangla translation is not cached locally yet for this surah.';
      $('emptyStateSub').textContent = 'Connect to the internet to load or download this translation.';
      $('btnEmptyDownloadTrans').classList.remove('hidden');
      $('readerEmptyState').classList.remove('hidden');
    } else if (!settings.isTranslationView && arabicVerses.length === 0) {
      $('emptyStateTitle').textContent = 'Unable to load Arabic verses for this surah.';
      $('emptyStateSub').textContent = 'Check your internet connection and tap Retry.';
      $('btnEmptyDownloadTrans').classList.add('hidden');
      $('readerEmptyState').classList.remove('hidden');
    } else {
      renderVerses();
    }

    // Build tracks
    const tracks = await buildTracksForSurah(id, arabicVerses, reciter);
    if (seq !== state.surahLoadSeq) return;
    state.tracks = tracks;

    if (initialAyah && initialAyah >= 1) {
      state.currentTrackIndex = findTrackIndexForAyah(initialAyah);
    } else if (preserveTrackIndex !== null) {
      state.currentTrackIndex = clamp(preserveTrackIndex, 0, Math.max(0, tracks.length - 1));
    } else {
      state.currentTrackIndex = 0;
    }

    updateActiveVerseHighlight(false);
    updateHeaderUI();
    updatePlayerUI();

    // Scroll to initial ayah or top
    if (initialAyah && initialAyah >= 1) {
      scrollToAyah(initialAyah, false);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    if (autoPlay && tracks.length > 0) {
      playTrackAtIndex(state.currentTrackIndex, true);
    }
  }

  async function rebuildTracksForCurrentSurah(autoPlay = false) {
    const reciter = DATA.findReciterOption(settings.selectedReciterId);
    const activeAyah = getActiveAyahNum();
    audioEl.pause();
    state.isPlaying = false;
    state.activeAudioUrl = null;
    state.activeTrackIsFullFile = false;
    revokeActiveObjectUrl();

    state.tracks = await buildTracksForSurah(state.currentSurahId, state.arabicVerses, reciter);
    state.currentTrackIndex = activeAyah > 0 ? findTrackIndexForAyah(activeAyah) : 0;
    updateActiveVerseHighlight(false);
    updateHeaderUI();
    updatePlayerUI();

    if (autoPlay && state.tracks.length > 0) {
      playTrackAtIndex(state.currentTrackIndex, true);
    }
  }

  function getActiveAyahNum() {
    const t = state.tracks[state.currentTrackIndex];
    if (!t) return 1;
    return t.isBismillah ? 0 : t.startAyah;
  }

  // ==================== RENDERING: READER ====================
  function renderSurahHeader() {
    const meta = DATA.findSurahMeta(state.currentSurahId);
    $('surahArabicTitle').textContent = `سورة ${meta.ar}`;
    $('surahEnglishTitle').textContent = `${meta.id}. ${meta.name}`;
    $('surahTypePill').textContent = `${meta.icon} ${meta.type}`;
    $('surahAyahCount').textContent = `${meta.ayahs} Ayahs`;

    const isBm = isSurahBookmarked(meta.id);
    const bmBtn = $('btnBookmarkSurah');
    bmBtn.classList.toggle('bookmarked', isBm);
    bmBtn.setAttribute('aria-label', isBm ? 'Remove Surah Bookmark' : 'Bookmark Surah');

    const bismillahBanner = $('bismillahBanner');
    const bismillahText = $('bismillahText');
    if (meta.id === 1 || meta.id === 9) {
      bismillahBanner.classList.add('hidden');
    } else {
      bismillahBanner.classList.remove('hidden');
      bismillahBanner.classList.toggle('translation-view', settings.isTranslationView);
      bismillahText.textContent = settings.isTranslationView
        ? 'পরম করুণাময় অতি দয়ালু আল্লাহর নামে শুরু করছি।'
        : 'بِسۡمِ اللهِ الرَّحۡمٰنِ الرَّحِيۡمِ';
    }
  }

  function renderVerses() {
    const container = $('versesContainer');
    container.textContent = '';

    const verses = settings.isTranslationView ? state.translationVerses : state.arabicVerses;
    if (!verses.length) return;

    const frag = document.createDocumentFragment();

    if (settings.viewMode === 'reading') {
      const wrap = el('div', 'mushaf-wrapper');
      const para = el('div', `mushaf-paragraph${settings.isTranslationView ? ' translation-view' : ''}`);
      para.setAttribute('dir', settings.isTranslationView ? 'ltr' : 'rtl');

      verses.forEach((v, idx) => {
        const ayahNum = Number.isFinite(Number(v.ayahNum)) && Number(v.ayahNum) > 0
          ? Math.floor(Number(v.ayahNum))
          : (idx + 1);
        const span = el('span', 'mushaf-verse-span');
        span.dataset.ayah = String(ayahNum);
        if (isAyahBookmarked(state.currentSurahId, ayahNum)) {
          span.classList.add('bookmarked');
        }

        const txtSpan = el('span', 'mushaf-verse-txt', v.text);
        const marker = el('span', 'mushaf-marker', `(${ayahNum})`);
        marker.setAttribute('dir', 'ltr');
        span.appendChild(txtSpan);
        span.appendChild(marker);

        // Tap to play in Listening Mode
        span.addEventListener('click', () => {
          markUserActive();
          if (settings.isListeningMode) {
            const trackIdx = findTrackIndexForAyah(ayahNum);
            playTrackAtIndex(trackIdx, true);
          }
        });

        // Double-click or contextmenu to bookmark in Mushaf mode
        span.addEventListener('dblclick', (e) => {
          e.preventDefault();
          toggleAyahBookmark(state.currentSurahId, ayahNum);
        });
        span.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          toggleAyahBookmark(state.currentSurahId, ayahNum);
        });

        // Touch long-press (550ms) to bookmark in Mushaf mode
        let pressTimer = null;
        span.addEventListener('touchstart', () => {
          pressTimer = setTimeout(() => {
            toggleAyahBookmark(state.currentSurahId, ayahNum);
            pressTimer = null;
          }, 550);
        }, { passive: true });
        span.addEventListener('touchend', () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } });
        span.addEventListener('touchmove', () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } });

        para.appendChild(span);
        para.appendChild(document.createTextNode(' '));
      });

      wrap.appendChild(para);
      frag.appendChild(wrap);
    } else {
      // Verse List Mode
      verses.forEach((v, idx) => {
        const ayahNum = Number.isFinite(Number(v.ayahNum)) && Number(v.ayahNum) > 0
          ? Math.floor(Number(v.ayahNum))
          : (idx + 1);
        const card = el('article', 'verse-card');
        card.dataset.ayah = String(ayahNum);

        const topRow = el('div', 'verse-top-row');
        const ref = el('span', 'verse-ref', `${state.currentSurahId}:${ayahNum}`);
        ref.setAttribute('dir', 'ltr');
        const bmBtn = el('button', 'verse-bm-btn');
        bmBtn.type = 'button';
        bmBtn.setAttribute('aria-label', `Bookmark Ayah ${ayahNum}`);
        bmBtn.appendChild(svgIcon(ICON_BOOKMARK));
        if (isAyahBookmarked(state.currentSurahId, ayahNum)) {
          bmBtn.classList.add('bookmarked');
        }
        bmBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleAyahBookmark(state.currentSurahId, ayahNum);
        });

        topRow.appendChild(ref);
        topRow.appendChild(bmBtn);

        const bodyRow = el('div', `verse-body-row${settings.isTranslationView ? ' ltr' : ''}`);
        const medallion = el('span', 'ayah-medallion', String(ayahNum));
        medallion.setAttribute('dir', 'ltr');

        if (settings.isTranslationView) {
          const tText = el('p', 'verse-translation-text', v.text);
          bodyRow.appendChild(tText);
          bodyRow.appendChild(medallion);
        } else {
          const aText = el('p', 'verse-arabic-text', v.text);
          bodyRow.appendChild(medallion);
          bodyRow.appendChild(aText);
        }

        card.appendChild(topRow);
        card.appendChild(bodyRow);

        card.addEventListener('click', () => {
          markUserActive();
          if (settings.isListeningMode) {
            const trackIdx = findTrackIndexForAyah(ayahNum);
            playTrackAtIndex(trackIdx, true);
          }
        });

        frag.appendChild(card);
      });
    }

    container.appendChild(frag);
    updateActiveVerseHighlight(false);
  }

  function updateActiveVerseHighlight(shouldAutoScroll) {
    const track = state.tracks[state.currentTrackIndex];
    const showActive = settings.isListeningMode && !!track;

    const bismillahBanner = $('bismillahBanner');
    bismillahBanner.classList.toggle('playing', showActive && track.isBismillah);

    const nodes = $('versesContainer').querySelectorAll('[data-ayah]');
    let firstActiveEl = null;

    for (const node of nodes) {
      const aNum = parseInt(node.dataset.ayah, 10);
      const isActive = showActive && !track.isBismillah && aNum >= track.startAyah && aNum <= track.endAyah;
      node.classList.toggle('active', isActive);
      if (isActive && !firstActiveEl) firstActiveEl = node;
    }

    if (shouldAutoScroll && showActive) {
      const timeSinceManualScroll = Date.now() - state.lastManualScrollAt;
      if (timeSinceManualScroll > 3000) {
        if (track.isBismillah) {
          bismillahBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (firstActiveEl) {
          firstActiveEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }

  function scrollToAyah(ayahNum, smooth = true) {
    const target = $('versesContainer').querySelector(`[data-ayah="${ayahNum}"]`);
    if (target) {
      target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
    }
  }

  // ==================== UI SYNC FUNCTIONS ====================
  function applyTheme() {
    document.body.classList.remove('theme-oled', 'theme-dark', 'theme-light');
    document.body.classList.add(`theme-${settings.themeMode}`);
    const metaTheme = $('metaThemeColor');
    if (metaTheme) {
      metaTheme.setAttribute('content',
        settings.themeMode === 'oled' ? '#000000'
          : settings.themeMode === 'dark' ? '#090D11'
            : '#FFFFFF'
      );
    }
    updateDisplaySettingsUI();
    updateHeaderUI();
  }

  function applyTypography() {
    const root = document.documentElement;
    root.style.setProperty('--font-size-rem', String(settings.fontSize));
    root.style.setProperty('--line-spacing-scale', String(settings.lineSpacingScale));
    const extraWordEm = Math.max(0, (settings.wordSpacingScale - 1.0) * 0.25);
    root.style.setProperty('--word-spacing-em', `${extraWordEm.toFixed(3)}em`);
    updateDisplaySettingsUI();
  }

  function setListeningMode(enabled) {
    settings.isListeningMode = enabled;
    if (!enabled) {
      audioEl.pause();
      state.isPlaying = false;
      state.isBuffering = false;
      state.showSpeedControls = false;
    }
    saveSettings();
    document.body.classList.toggle('listening-mode', enabled);
    $('bottomPlayerBar').classList.toggle('hidden', !enabled);
    $('floatingPlayerBubble').classList.toggle('hidden', enabled);
    updateActiveVerseHighlight(false);
    updateHeaderUI();
    updatePlayerUI();
  }

  function updateHeaderUI() {
    const meta = DATA.findSurahMeta(state.currentSurahId);
    const reciter = DATA.findReciterOption(settings.selectedReciterId);
    const transSource = DATA.findTranslationSource(settings.selectedTranslationSourceId);
    const track = state.tracks[state.currentTrackIndex];

    $('headerSurahLabel').textContent = `${meta.id}. ${meta.name}`;
    $('btnTopPrevSurah').disabled = meta.id <= 1;
    $('btnTopNextSurah').disabled = meta.id >= 114;

    $('headerChunkLabel').textContent = track
      ? (track.isBismillah ? 'Bismillah' : track.label)
      : `Ayah ${settings.lastReadAyahNum}`;

    // Bookmark badge
    const bmCount = bookmarks.length;
    const badge = $('headerBookmarkBadge');
    badge.textContent = bmCount > 99 ? '99+' : String(bmCount);
    badge.classList.toggle('hidden', bmCount === 0);
    $('btnOpenBookmarks').classList.toggle('has-bookmarks', bmCount > 0);

    // Top overflow menu states
    $('btnModeReadOnly').classList.toggle('selected', !settings.isListeningMode);
    $('btnModeListening').classList.toggle('selected', settings.isListeningMode);
    $('btnLayoutVerse').classList.toggle('selected', settings.viewMode === 'verse');
    $('btnLayoutMushaf').classList.toggle('selected', settings.viewMode === 'reading');

    const lastReadText = `${settings.lastReadSurahId}:${settings.lastReadAyahNum}`;
    $('menuLastReadVal').textContent = lastReadText;
    $('drawerLastReadVal').textContent = `Surah ${lastReadText}`;

    $('menuTransLabel').textContent = settings.isTranslationView ? 'Arabic Script View' : 'Translation View';
    $('menuTransTrailing').textContent = settings.isTranslationView ? 'IndoPak' : transSource.shortName;
    $('menuToggleTranslation').classList.toggle('active-item', settings.isTranslationView);

    $('menuThemeVal').textContent = settings.themeMode === 'oled' ? 'OLED' : (settings.themeMode === 'dark' ? 'Dark' : 'Light');
    $('menuReciterVal').textContent = reciter.displayName;
    $('menuTodayStatsVal').textContent = formatDuration(getTodayStatsSeconds());
  }

  function updatePlayerUI() {
    const track = state.tracks[state.currentTrackIndex];
    const ayahBadge = $('playerAyahBadge');
    if (track) {
      ayahBadge.textContent = track.isBismillah
        ? '﷽'
        : (track.startAyah === track.endAyah ? String(track.startAyah) : `${track.startAyah}-${track.endAyah}`);
    } else {
      ayahBadge.textContent = '1';
    }

    $('btnPrevSurah').disabled = state.currentSurahId <= 1;
    $('btnNextSurah').disabled = state.currentSurahId >= 114;
    $('btnPrevChunk').disabled = state.currentTrackIndex <= 0;
    $('btnNextChunk').disabled = state.currentTrackIndex >= Math.max(0, state.tracks.length - 1);

    $('playIcon').classList.toggle('hidden', state.isPlaying || state.isBuffering);
    $('pauseIcon').classList.toggle('hidden', !state.isPlaying || state.isBuffering);
    $('playSpinner').classList.toggle('hidden', !state.isBuffering);
    $('btnPlayPause').setAttribute('aria-label', state.isPlaying ? 'Pause' : 'Play');

    // Bottom overflow menu indicators
    const hasActiveFeature = settings.continuousPlaybackEnabled || state.isLoopingChunk || state.rangeRepeatStart !== null;
    $('playerFeatureDot').classList.toggle('hidden', !hasActiveFeature);

    $('menuContinuousPlayback').classList.toggle('active-item', settings.continuousPlaybackEnabled);
    $('chkContinuous').classList.toggle('hidden', !settings.continuousPlaybackEnabled);

    $('menuRepeatChunk').classList.toggle('active-item', state.isLoopingChunk);
    $('chkLoopChunk').classList.toggle('hidden', !state.isLoopingChunk);

    const hasRange = state.rangeRepeatStart !== null && state.rangeRepeatEnd !== null;
    $('menuRepeatRange').classList.toggle('active-item', hasRange);
    $('valRangeRepeat').classList.toggle('hidden', !hasRange);
    if (hasRange) $('valRangeRepeat').textContent = `${state.rangeRepeatStart}-${state.rangeRepeatEnd}`;

    const curAyah = getActiveAyahNum();
    const bmAyahNum = curAyah > 0 ? curAyah : 1;
    const isCurBm = isAyahBookmarked(state.currentSurahId, bmAyahNum);
    $('lblBookmarkCurrentAyah').textContent = isCurBm ? `Remove Bookmark (Ayah ${bmAyahNum})` : `Bookmark Ayah ${bmAyahNum}`;
    $('menuBookmarkCurrentAyah').classList.toggle('gold-item', isCurBm);

    $('lblBottomToggleView').textContent = settings.viewMode === 'verse'
      ? 'Switch to Reading Mode'
      : 'Switch to Verse List';

    updateSpeedUI();
  }

  function updateSpeedUI() {
    const pct = Math.round(settings.playbackSpeed * 100);
    const isCustom = Math.abs(settings.playbackSpeed - 1.0) > 0.001;
    const trig = $('btnSpeedToggle');
    trig.textContent = `${pct}%`;
    trig.classList.toggle('active', isCustom || state.showSpeedControls);

    $('speedControlsPanel').classList.toggle('hidden', !state.showSpeedControls);
    $('btnSpeedDec').disabled = settings.playbackSpeed <= 0.501;
    $('btnSpeedInc').disabled = settings.playbackSpeed >= 1.999;
    const resetBtn = $('btnSpeedReset');
    resetBtn.textContent = `${pct}% (${settings.playbackSpeed.toFixed(2)}x)`;
    resetBtn.classList.toggle('custom-speed', isCustom);
  }

  function updateDisplaySettingsUI() {
    $('btnThemeDark').classList.toggle('selected', settings.themeMode === 'dark');
    $('btnThemeOled').classList.toggle('selected', settings.themeMode === 'oled');
    $('btnThemeLight').classList.toggle('selected', settings.themeMode === 'light');

    $('btnDisplayVerse').classList.toggle('selected', settings.viewMode === 'verse');
    $('btnDisplayReading').classList.toggle('selected', settings.viewMode === 'reading');

    const trans = DATA.findTranslationSource(settings.selectedTranslationSourceId);
    $('btnScriptArabic').classList.toggle('selected', !settings.isTranslationView);
    $('btnScriptBangla').classList.toggle('selected', settings.isTranslationView);
    $('btnScriptBangla').textContent = `Bangla (${trans.shortName})`;
    $('displayTranslatorShort').textContent = trans.shortName;

    $('lblFontSize').textContent = `FONT SIZE (${settings.fontSize.toFixed(2)}rem)`;
    $('lblLineSpacing').textContent = `LINE SPACING (${settings.lineSpacingScale.toFixed(2)}x)`;
    $('lblWordSpacing').textContent = `WORD SPACING (${settings.wordSpacingScale.toFixed(1)}x)`;

    $('chkKeepScreenAwake').checked = settings.keepScreenAwake;
    $('chkOpenLastRead').checked = settings.openLastReadOnStartup;
  }

  // ==================== WAKE LOCK ====================
  async function syncWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (settings.keepScreenAwake && !document.hidden) {
        if (!state.wakeLockSentinel) {
          state.wakeLockSentinel = await navigator.wakeLock.request('screen');
          state.wakeLockSentinel.addEventListener('release', () => {
            state.wakeLockSentinel = null;
          });
        }
      } else if (state.wakeLockSentinel) {
        await state.wakeLockSentinel.release();
        state.wakeLockSentinel = null;
      }
    } catch { /* ignore unsupported/denied */ }
  }

  // ==================== BOOKMARKS ====================
  function isSurahBookmarked(surahId) {
    return bookmarks.some(b => b.type === 'surah' && b.surahId === surahId);
  }

  function isAyahBookmarked(surahId, ayahNum) {
    return bookmarks.some(b => b.type === 'ayah' && b.surahId === surahId && b.ayahNum === ayahNum);
  }

  function toggleSurahBookmark(surahId) {
    const meta = DATA.findSurahMeta(surahId);
    const idx = bookmarks.findIndex(b => b.type === 'surah' && b.surahId === surahId);
    let createdItem = null;
    if (idx >= 0) {
      bookmarks.splice(idx, 1);
      showToast(`Removed Surah ${meta.name} bookmark`);
    } else {
      createdItem = {
        type: 'surah',
        surahId: meta.id,
        ayahNum: 0,
        surahName: meta.name,
        time: new Date().toLocaleDateString(),
        timestamp: Date.now()
      };
      bookmarks.unshift(createdItem);
      showToast(`Bookmarked Surah ${meta.name}`);
    }
    saveBookmarks();
    if (CLOUD && state.cloudUser && state.cloudMeta.autoSyncEnabled && !state.isApplyingRemoteSync) {
      if (createdItem) CLOUD.pushBookmark(createdItem).catch(() => {});
      else CLOUD.deleteBookmark('surah', meta.id, 0).catch(() => {});
    }
    renderSurahHeader();
    updateHeaderUI();
    if (!$('modalBookmarks').classList.contains('hidden')) renderBookmarksList();
  }

  function toggleAyahBookmark(surahId, ayahNum) {
    const meta = DATA.findSurahMeta(surahId);
    const idx = bookmarks.findIndex(b => b.type === 'ayah' && b.surahId === surahId && b.ayahNum === ayahNum);
    let createdItem = null;
    if (idx >= 0) {
      bookmarks.splice(idx, 1);
      showToast(`Removed bookmark ${surahId}:${ayahNum}`);
    } else {
      createdItem = {
        type: 'ayah',
        surahId: meta.id,
        ayahNum,
        surahName: meta.name,
        time: new Date().toLocaleDateString(),
        timestamp: Date.now()
      };
      bookmarks.unshift(createdItem);
      showToast(`Bookmarked ${meta.name} ${surahId}:${ayahNum}`);
    }
    saveBookmarks();
    if (CLOUD && state.cloudUser && state.cloudMeta.autoSyncEnabled && !state.isApplyingRemoteSync) {
      if (createdItem) CLOUD.pushBookmark(createdItem).catch(() => {});
      else CLOUD.deleteBookmark('ayah', meta.id, ayahNum).catch(() => {});
    }
    updateHeaderUI();
    updatePlayerUI();

    // Update live DOM bookmark state without full re-render
    const node = $('versesContainer').querySelector(`[data-ayah="${ayahNum}"]`);
    if (node) {
      const bm = isAyahBookmarked(surahId, ayahNum);
      if (settings.viewMode === 'reading') {
        node.classList.toggle('bookmarked', bm);
      } else {
        const btn = node.querySelector('.verse-bm-btn');
        if (btn) btn.classList.toggle('bookmarked', bm);
      }
    }
    if (!$('modalBookmarks').classList.contains('hidden')) renderBookmarksList();
  }

  function renderBookmarksList() {
    const list = $('bookmarksList');
    list.textContent = '';

    const filtered = bookmarks.filter(b => {
      if (state.activeBookmarkTab === 'surah') return b.type === 'surah';
      if (state.activeBookmarkTab === 'ayah') return b.type === 'ayah';
      return true;
    });

    if (!filtered.length) {
      list.appendChild(el('div', 'empty-list-msg', 'No bookmarks saved in this category yet.'));
      return;
    }

    const frag = document.createDocumentFragment();
    for (const bm of filtered) {
      const row = el('div', 'bm-row');
      const left = el('div');
      const title = bm.type === 'surah'
        ? `Surah ${bm.surahId}. ${bm.surahName}`
        : `${bm.surahName} (${bm.surahId}:${bm.ayahNum})`;
      left.appendChild(el('div', 'bm-title', title));

      const sub = el('div', 'bm-sub');
      const tag = el('strong', '', bm.type === 'surah' ? 'SURAH' : `AYAH ${bm.ayahNum}`);
      sub.appendChild(tag);
      sub.appendChild(document.createTextNode(bm.time ? ` • ${bm.time}` : ''));
      left.appendChild(sub);

      const delBtn = el('button', 'icon-btn compact icon-danger');
      delBtn.type = 'button';
      delBtn.setAttribute('aria-label', 'Delete Bookmark');
      delBtn.appendChild(svgIcon(ICON_TRASH));
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (bm.type === 'surah') toggleSurahBookmark(bm.surahId);
        else toggleAyahBookmark(bm.surahId, bm.ayahNum);
      });

      row.appendChild(left);
      row.appendChild(delBtn);

      row.addEventListener('click', () => {
        closeModal('modalBookmarks');
        const targetAyah = bm.type === 'ayah' ? bm.ayahNum : 1;
        if (bm.surahId === state.currentSurahId) {
          scrollToAyah(targetAyah, true);
          if (settings.isListeningMode) {
            playTrackAtIndex(findTrackIndexForAyah(targetAyah), true);
          }
        } else {
          loadSurah(bm.surahId, { autoPlay: settings.isListeningMode, initialAyah: targetAyah });
        }
      });

      frag.appendChild(row);
    }
    list.appendChild(frag);
  }

  // ==================== LEFT SURAH DRAWER & PICKERS ====================
  function renderDrawerSurahList(query = '') {
    const container = $('drawerSurahList');
    container.textContent = '';
    const q = query.trim().toLowerCase();

    const matches = DATA.SURAH_METADATA.filter(s =>
      !q ||
      String(s.id).includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.ar.includes(q)
    );

    if (!matches.length) {
      container.appendChild(el('div', 'empty-list-msg', 'No matching Surah found.'));
      return;
    }

    const frag = document.createDocumentFragment();
    for (const s of matches) {
      const btn = el('button', `drawer-surah-item${s.id === state.currentSurahId ? ' selected' : ''}`);
      btn.type = 'button';
      btn.dataset.surahId = String(s.id);

      const left = el('div', 'drawer-surah-left');
      left.appendChild(el('span', 'surah-num-circle', String(s.id)));

      const metaDiv = el('div', 'drawer-surah-meta');
      metaDiv.appendChild(el('div', 'drawer-surah-name truncate', s.name));
      metaDiv.appendChild(el('div', 'drawer-surah-sub', `${s.icon} ${s.type} • ${s.ayahs} Ayahs`));
      left.appendChild(metaDiv);

      const ar = el('span', 'drawer-surah-ar', s.ar);
      ar.setAttribute('dir', 'rtl');

      btn.appendChild(left);
      btn.appendChild(ar);

      btn.addEventListener('click', () => {
        closeSurahDrawer();
        loadSurah(s.id, { autoPlay: false });
      });

      frag.appendChild(btn);
    }
    container.appendChild(frag);
  }

  function updateDrawerActiveHighlight() {
    const items = $('drawerSurahList').querySelectorAll('.drawer-surah-item');
    for (const item of items) {
      item.classList.toggle('selected', Number(item.dataset.surahId) === state.currentSurahId);
    }
  }

  function openSurahDrawer() {
    closeAllDropdowns();
    $('surahDrawer').classList.add('open');
    $('surahDrawerOverlay').classList.add('open');
    $('surahDrawer').setAttribute('aria-hidden', 'false');
    $('surahDrawerOverlay').setAttribute('aria-hidden', 'false');
    updateDrawerActiveHighlight();
    const active = $('drawerSurahList').querySelector('.drawer-surah-item.selected');
    if (active) active.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  function closeSurahDrawer() {
    $('surahDrawer').classList.remove('open');
    $('surahDrawerOverlay').classList.remove('open');
    $('surahDrawer').setAttribute('aria-hidden', 'true');
    $('surahDrawerOverlay').setAttribute('aria-hidden', 'true');
  }

  function renderSurahPickerList(query = '') {
    const list = $('surahPickerList');
    list.textContent = '';
    const q = query.trim().toLowerCase();
    const matches = DATA.SURAH_METADATA.filter(s =>
      !q || String(s.id).includes(q) || s.name.toLowerCase().includes(q) || s.ar.includes(q)
    );

    const frag = document.createDocumentFragment();
    for (const s of matches) {
      const btn = el('button', `picker-item${s.id === state.currentSurahId ? ' selected' : ''}`);
      btn.type = 'button';

      const left = el('div');
      left.appendChild(el('div', 'bold-sm', `${s.id}. ${s.name}`));
      left.appendChild(el('div', 'picker-sub', `${s.icon} ${s.type} • ${s.ayahs} Ayahs`));

      const ar = el('span', 'picker-ar', s.ar);
      ar.setAttribute('dir', 'rtl');

      btn.appendChild(left);
      btn.appendChild(ar);

      btn.addEventListener('click', () => {
        closeModal('modalSurahPicker');
        loadSurah(s.id, { autoPlay: false });
      });
      frag.appendChild(btn);
    }
    list.appendChild(frag);
  }

  function renderChunkPickerList() {
    const list = $('chunkPickerList');
    list.textContent = '';
    const frag = document.createDocumentFragment();

    if (state.tracks.length > 0) {
      for (const t of state.tracks) {
        const btn = el('button', `picker-item${t.index === state.currentTrackIndex ? ' selected' : ''}`);
        btn.type = 'button';
        btn.appendChild(el('span', 'bold-sm', t.label));
        if (t.isFullFile && t.endSec < 90000) {
          btn.appendChild(el('span', 'muted-sm', `${formatDuration(t.startSec)} – ${formatDuration(t.endSec)}`));
        }
        btn.addEventListener('click', () => {
          closeModal('modalChunkPicker');
          if (settings.isListeningMode) {
            playTrackAtIndex(t.index, true);
          } else {
            state.currentTrackIndex = t.index;
            if (!t.isBismillah && t.startAyah > 0) {
              settings.lastReadSurahId = state.currentSurahId;
              settings.lastReadAyahNum = t.startAyah;
              saveSettings();
              scrollToAyah(t.startAyah, true);
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            updateHeaderUI();
          }
        });
        frag.appendChild(btn);
      }
    } else {
      const meta = DATA.findSurahMeta(state.currentSurahId);
      for (let a = 1; a <= meta.ayahs; a++) {
        const btn = el('button', 'picker-item');
        btn.type = 'button';
        btn.appendChild(el('span', 'bold-sm', `Ayah ${a}`));
        btn.addEventListener('click', () => {
          closeModal('modalChunkPicker');
          scrollToAyah(a, true);
        });
        frag.appendChild(btn);
      }
    }

    list.appendChild(frag);
    const active = list.querySelector('.picker-item.selected');
    if (active) active.scrollIntoView({ block: 'center', behavior: 'auto' });
  }

  function renderReciterPickerList(query = '') {
    const list = $('reciterPickerList');
    list.textContent = '';
    const q = query.trim().toLowerCase();

    const matches = DATA.RECITER_OPTIONS.filter(r =>
      !q || r.displayName.toLowerCase().includes(q) || r.subtitle.toLowerCase().includes(q)
    );

    const frag = document.createDocumentFragment();
    for (const r of matches) {
      const isSelected = r.id === settings.selectedReciterId;
      const btn = el('button', `picker-item picker-item-card${isSelected ? ' selected' : ''}`);
      btn.type = 'button';

      const left = el('div');
      const titleRow = el('div', 'picker-title-row');
      titleRow.appendChild(el('span', 'bold-sm', r.displayName));
      if (r.isDefaultRecommended) {
        titleRow.appendChild(el('span', 'pill-badge emerald', 'Recommended'));
      }
      left.appendChild(titleRow);
      left.appendChild(el('div', 'picker-sub', r.subtitle));

      btn.appendChild(left);
      if (isSelected) {
        const chk = svgIcon(ICON_CHECK);
        chk.classList.add('ic-emerald');
        btn.appendChild(chk);
      }

      btn.addEventListener('click', async () => {
        closeModal('modalReciterPicker');
        if (settings.selectedReciterId === r.id) return;
        const wasPlaying = state.isPlaying;
        settings.selectedReciterId = r.id;
        saveSettings();
        updateHeaderUI();
        showToast(`Reciter: ${r.displayName}`);
        await rebuildTracksForCurrentSurah(wasPlaying);
      });

      frag.appendChild(btn);
    }
    list.appendChild(frag);
  }

  // ==================== UNIFIED OFFLINE LIBRARY ====================
  async function refreshOfflineKeySets() {
    const audioKeys = await DB.getAllKeys('audio_blobs');
    state.downloadedAudioKeys = new Set(audioKeys);

    const transKeys = await DB.getAllKeys('translations');
    const savedTrans = new Set();
    for (const k of transKeys) {
      const rec = await DB.get('translations', k);
      if (rec && rec.downloaded) savedTrans.add(k);
    }
    state.downloadedTransKeys = savedTrans;
  }

  function populateOfflineSelects() {
    const recSel = $('offlineReciterSelect');
    recSel.textContent = '';
    for (const r of DATA.RECITER_OPTIONS) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.isDefaultRecommended ? `${r.displayName} (Default)` : r.displayName;
      recSel.appendChild(opt);
    }
    recSel.value = settings.selectedReciterId;

    const transSel = $('offlineTransSelect');
    transSel.textContent = '';
    for (const t of DATA.TRANSLATION_SOURCES) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = t.displayName;
      transSel.appendChild(opt);
    }
    transSel.value = settings.selectedTranslationSourceId;
  }

  function renderOfflineLibrary() {
    $('tabOfflineAudio').classList.toggle('active', state.activeOfflineTab === 'audio');
    $('tabOfflineTranslation').classList.toggle('active', state.activeOfflineTab === 'translation');
    $('paneOfflineAudio').classList.toggle('hidden', state.activeOfflineTab !== 'audio');
    $('paneOfflineTranslation').classList.toggle('hidden', state.activeOfflineTab !== 'translation');

    if (state.activeOfflineTab === 'audio') renderOfflineAudioPane();
    else renderOfflineTranslationPane();
  }

  function renderOfflineAudioPane() {
    const reciter = DATA.findReciterOption($('offlineReciterSelect').value || settings.selectedReciterId);
    const isMaster = reciter.id === 'master';
    $('offlineReciterBannerText').textContent = isMaster
      ? 'Suggested Default: Master Collection (Github) follows Google Sheet timestamps.'
      : `Selected: ${reciter.displayName}. Switch back to Master Collection for default Sheet timestamps.`;
    $('btnUseDefaultReciter').classList.toggle('hidden', isMaster);

    let savedCount = 0;
    for (let s = 1; s <= 114; s++) {
      if (state.downloadedAudioKeys.has(`${reciter.id}_${s}`)) savedCount++;
    }
    const remaining = 114 - savedCount;
    $('audioProgressTitle').textContent = `${reciter.displayName} (${savedCount} / 114)`;
    $('audioProgressRemain').textContent = remaining === 0 ? 'All saved' : `${remaining} remaining`;
    $('audioProgressFill').style.width = `${((savedCount / 114) * 100).toFixed(1)}%`;

    const curBtn = $('btnDownloadCurrentAudio');
    const curSaved = state.downloadedAudioKeys.has(`${reciter.id}_${state.currentSurahId}`);
    curBtn.textContent = curSaved ? `Surah ${state.currentSurahId} Saved` : `Download Surah ${state.currentSurahId}`;
    curBtn.disabled = curSaved || state.batchAudioDownloading || state.downloadingAudioSurahId !== null;

    const allBtn = $('btnDownloadAllAudio');
    allBtn.textContent = state.batchAudioDownloading ? 'Cancel Batch' : (remaining === 0 ? 'All Saved ✓' : `Download All (${remaining})`);
    allBtn.disabled = !state.batchAudioDownloading && remaining === 0;

    const list = $('offlineAudioSurahList');
    list.textContent = '';
    const frag = document.createDocumentFragment();

    for (const s of DATA.SURAH_METADATA) {
      const key = `${reciter.id}_${s.id}`;
      const isSaved = state.downloadedAudioKeys.has(key);
      const isDownloading = state.downloadingAudioSurahId === s.id;

      const row = el('div', `offline-row${isSaved ? ' saved' : ''}`);
      const left = el('div', 'offline-row-left');
      left.appendChild(el('span', 'offline-row-num', `${s.id}.`));
      const metaCol = el('div');
      metaCol.appendChild(el('div', 'offline-row-title', s.name));
      metaCol.appendChild(el('div', 'offline-row-sub', `${s.ayahs} Ayahs • ${s.type}`));
      left.appendChild(metaCol);

      const actions = el('div', 'offline-row-actions');
      if (isDownloading) {
        const sp = el('div', 'spinner');
        sp.style.width = '18px';
        sp.style.height = '18px';
        actions.appendChild(sp);
      } else if (isSaved) {
        actions.appendChild(el('span', 'saved-chip', 'Saved'));
        const delBtn = el('button', 'icon-btn tiny icon-danger');
        delBtn.type = 'button';
        delBtn.setAttribute('aria-label', `Delete Surah ${s.id} audio`);
        delBtn.appendChild(svgIcon(ICON_TRASH));
        delBtn.addEventListener('click', async () => {
          await DB.delete('audio_blobs', key);
          state.downloadedAudioKeys.delete(key);
          renderOfflineAudioPane();
          showToast(`Deleted offline audio for Surah ${s.id}`);
        });
        actions.appendChild(delBtn);
      } else {
        const dlBtn = el('button', 'icon-btn tiny ic-emerald');
        dlBtn.type = 'button';
        dlBtn.setAttribute('aria-label', `Download Surah ${s.id} audio`);
        dlBtn.disabled = state.batchAudioDownloading || state.downloadingAudioSurahId !== null;
        dlBtn.appendChild(svgIcon(ICON_DOWNLOAD));
        dlBtn.addEventListener('click', () => downloadSurahAudio(reciter, s.id));
        actions.appendChild(dlBtn);
      }

      row.appendChild(left);
      row.appendChild(actions);
      frag.appendChild(row);
    }
    list.appendChild(frag);
  }

  async function downloadSurahAudio(reciter, surahId, silent = false) {
    const key = `${reciter.id}_${surahId}`;
    state.downloadingAudioSurahId = surahId;
    renderOfflineAudioPane();

    try {
      await ensureReciterCatalog();
      const info = getResolvedReciterInfo(reciter);
      const { fullAudioUrl } = await resolveReciterTimings(reciter, surahId);

      // Candidate URLs in priority order (handles GitHub CORS fallback gracefully)
      const candidates = [];
      if (fullAudioUrl) candidates.push(fullAudioUrl);
      if (reciter.id === 'master') {
        candidates.push(`${DATA.GITHUB_DOWNLOAD_BASE}${pad3(surahId)}.mp3`);
        // CORS-friendly CDN fallback for Sudais full surah
        candidates.push(`https://cdn.mp3quran.net/audio/abdulrahman-sudais/r1/${pad3(surahId)}.mp3`);
      } else if (info.mp3QuranServer) {
        candidates.push(`${info.mp3QuranServer}${pad3(surahId)}.mp3`);
      } else if (reciter.everyAyahFolder) {
        // Direct EveryAyah reciter (e.g. Juhani): download Ayah 1 check or full QuranCDN if available
        candidates.push(`https://everyayah.com/data/${reciter.everyAyahFolder}/${pad3(surahId)}001.mp3`);
      }

      let downloadedBlob = null;
      for (const url of [...new Set(candidates)]) {
        try {
          const resp = await fetchWithTimeout(url, 30000);
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob && blob.size > 1000) {
              downloadedBlob = blob;
              break;
            }
          }
        } catch { /* try next candidate */ }
      }

      if (!downloadedBlob) {
        if (!silent) showToast(`Browser CORS blocked direct download for Surah ${surahId} (streaming still works online)`);
        return false;
      }

      await DB.put('audio_blobs', {
        id: key,
        reciterId: reciter.id,
        surahId,
        blob: downloadedBlob,
        savedAt: Date.now()
      });
      state.downloadedAudioKeys.add(key);
      if (!silent) showToast(`Saved Surah ${surahId} offline (${(downloadedBlob.size / 1048576).toFixed(1)} MB)`);
      return true;
    } finally {
      state.downloadingAudioSurahId = null;
      renderOfflineAudioPane();
    }
  }

  async function downloadAllAudioForReciter() {
    if (state.batchAudioDownloading) {
      state.cancelAudioBatch = true;
      return;
    }
    const reciter = DATA.findReciterOption($('offlineReciterSelect').value || settings.selectedReciterId);
    state.batchAudioDownloading = true;
    state.cancelAudioBatch = false;
    renderOfflineAudioPane();

    let savedNow = 0;
    let failedCount = 0;
    for (let s = 1; s <= 114; s++) {
      if (state.cancelAudioBatch) break;
      if (state.downloadedAudioKeys.has(`${reciter.id}_${s}`)) continue;
      const ok = await downloadSurahAudio(reciter, s, true);
      if (ok) savedNow++;
      else failedCount++;
      if (failedCount >= 3 && savedNow === 0) {
        showToast('Download stopped — server blocked browser offline fetch (CORS)');
        break;
      }
    }

    state.batchAudioDownloading = false;
    state.cancelAudioBatch = false;
    renderOfflineAudioPane();
    if (savedNow > 0) showToast(`Saved ${savedNow} surah(s) offline for ${reciter.displayName}`);
  }

  function renderOfflineTranslationPane() {
    const source = DATA.findTranslationSource($('offlineTransSelect').value || settings.selectedTranslationSourceId);
    let savedCount = 0;
    for (let s = 1; s <= 114; s++) {
      if (state.downloadedTransKeys.has(`${source.id}_${s}`)) savedCount++;
    }
    const remaining = 114 - savedCount;
    $('transProgressTitle').textContent = `${source.shortName} (${savedCount} / 114)`;
    $('transProgressRemain').textContent = remaining === 0 ? 'All saved' : `${remaining} remaining`;
    $('transProgressFill').style.width = `${((savedCount / 114) * 100).toFixed(1)}%`;

    const curBtn = $('btnDownloadCurrentTrans');
    const curSaved = state.downloadedTransKeys.has(`${source.id}_${state.currentSurahId}`);
    curBtn.textContent = curSaved ? `Surah ${state.currentSurahId} Saved` : `Download Surah ${state.currentSurahId}`;
    curBtn.disabled = curSaved || state.batchTransDownloading || state.downloadingTransSurahId !== null;

    const allBtn = $('btnDownloadAllTrans');
    allBtn.textContent = state.batchTransDownloading ? 'Cancel Batch' : (remaining === 0 ? 'All Saved ✓' : `Download All (${remaining})`);
    allBtn.disabled = !state.batchTransDownloading && remaining === 0;

    const list = $('offlineTransSurahList');
    list.textContent = '';
    const frag = document.createDocumentFragment();

    for (const s of DATA.SURAH_METADATA) {
      const key = `${source.id}_${s.id}`;
      const isSaved = state.downloadedTransKeys.has(key);
      const isDownloading = state.downloadingTransSurahId === s.id;

      const row = el('div', `offline-row${isSaved ? ' saved' : ''}`);
      const left = el('div', 'offline-row-left');
      left.appendChild(el('span', 'offline-row-num', `${s.id}.`));
      const metaCol = el('div');
      metaCol.appendChild(el('div', 'offline-row-title', s.name));
      metaCol.appendChild(el('div', 'offline-row-sub', `${s.ayahs} Ayahs • Bangla`));
      left.appendChild(metaCol);

      const actions = el('div', 'offline-row-actions');
      if (isDownloading) {
        const sp = el('div', 'spinner');
        sp.style.width = '18px';
        sp.style.height = '18px';
        actions.appendChild(sp);
      } else if (isSaved) {
        actions.appendChild(el('span', 'saved-chip', 'Saved'));
        const delBtn = el('button', 'icon-btn tiny icon-danger');
        delBtn.type = 'button';
        delBtn.setAttribute('aria-label', `Delete Surah ${s.id} translation`);
        delBtn.appendChild(svgIcon(ICON_TRASH));
        delBtn.addEventListener('click', async () => {
          await DB.delete('translations', key);
          state.downloadedTransKeys.delete(key);
          renderOfflineTranslationPane();
          showToast(`Deleted Surah ${s.id} translation`);
        });
        actions.appendChild(delBtn);
      } else {
        const dlBtn = el('button', 'icon-btn tiny ic-emerald');
        dlBtn.type = 'button';
        dlBtn.setAttribute('aria-label', `Download Surah ${s.id} translation`);
        dlBtn.disabled = state.batchTransDownloading || state.downloadingTransSurahId !== null;
        dlBtn.appendChild(svgIcon(ICON_DOWNLOAD));
        dlBtn.addEventListener('click', () => downloadSurahTranslation(source, s.id));
        actions.appendChild(dlBtn);
      }

      row.appendChild(left);
      row.appendChild(actions);
      frag.appendChild(row);
    }
    list.appendChild(frag);
  }

  async function downloadSurahTranslation(source, surahId, silent = false) {
    state.downloadingTransSurahId = surahId;
    renderOfflineTranslationPane();
    try {
      const verses = await fetchBanglaTranslation(source, surahId, true);
      if (verses.length > 0) {
        state.downloadedTransKeys.add(`${source.id}_${surahId}`);
        if (!silent) showToast(`Saved ${source.shortName} — Surah ${surahId}`);
        if (settings.isTranslationView && surahId === state.currentSurahId && settings.selectedTranslationSourceId === source.id) {
          state.translationVerses = verses;
          state.translationUnavailableOffline = false;
          $('readerEmptyState').classList.add('hidden');
          renderVerses();
        }
        return true;
      }
      if (!silent) showToast(`Failed to download Surah ${surahId} translation`);
      return false;
    } finally {
      state.downloadingTransSurahId = null;
      renderOfflineTranslationPane();
    }
  }

  async function downloadAllTranslationsForSource() {
    if (state.batchTransDownloading) {
      state.cancelTransBatch = true;
      return;
    }
    const source = DATA.findTranslationSource($('offlineTransSelect').value || settings.selectedTranslationSourceId);
    state.batchTransDownloading = true;
    state.cancelTransBatch = false;
    renderOfflineTranslationPane();

    let count = 0;
    for (let s = 1; s <= 114; s++) {
      if (state.cancelTransBatch) break;
      if (state.downloadedTransKeys.has(`${source.id}_${s}`)) continue;
      const ok = await downloadSurahTranslation(source, s, true);
      if (ok) count++;
    }

    state.batchTransDownloading = false;
    state.cancelTransBatch = false;
    renderOfflineTranslationPane();
    if (count > 0) showToast(`Downloaded ${count} surahs for ${source.shortName}`);
  }

  // ==================== READING STATISTICS & BAR CHART ====================
  function recordVisitedAyah(surahId, ayahNum) {
    const key = `${surahId}:${ayahNum}`;
    if (state.visitedAyahsSession.has(key)) return;
    state.visitedAyahsSession.add(key);
    const todayKey = formatDateKey(new Date());
    const rec = readingStatsMap[todayKey] || { dateKey: todayKey, secondsRead: 0, ayahsRead: 0, lastUpdatedAt: Date.now() };
    rec.ayahsRead = (rec.ayahsRead || 0) + 1;
    rec.lastUpdatedAt = Date.now();
    readingStatsMap[todayKey] = rec;
    saveStatsMap();
  }

  function flushPendingStats() {
    if (state.pendingStatsSeconds <= 0) return;
    const todayKey = formatDateKey(new Date());
    const rec = readingStatsMap[todayKey] || { dateKey: todayKey, secondsRead: 0, ayahsRead: 0, lastUpdatedAt: Date.now() };
    rec.secondsRead = (rec.secondsRead || 0) + state.pendingStatsSeconds;
    rec.lastUpdatedAt = Date.now();
    readingStatsMap[todayKey] = rec;
    state.pendingStatsSeconds = 0;
    saveStatsMap();
    if (CLOUD && state.cloudUser && state.cloudMeta.autoSyncEnabled) {
      CLOUD.pushReadingStat(rec).catch(() => {});
    }
    updateHeaderUI();
  }

  function getTodayStatsSeconds() {
    const todayKey = formatDateKey(new Date());
    return ((readingStatsMap[todayKey] && readingStatsMap[todayKey].secondsRead) || 0) + state.pendingStatsSeconds;
  }

  function startReadingStatsLoop() {
    let ticks = 0;
    setInterval(() => {
      const activeRecently = (Date.now() - state.lastUserActivityAt) <= 120000;
      const shouldCount =
        (!document.hidden && (activeRecently || state.isPlaying)) ||
        (document.hidden && state.isPlaying && settings.backgroundPlaybackEnabled);

      if (shouldCount) {
        state.pendingStatsSeconds += 5;
        ticks++;
        if (ticks >= 2) {
          flushPendingStats();
          ticks = 0;
        }
      }
    }, 5000);
  }

  function computeStatsSummary() {
    flushPendingStats();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayKey = formatDateKey(today);

    // Week start (Monday)
    const dayOfWeek = (today.getDay() + 6) % 7; // 0 = Mon
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - dayOfWeek);

    const monthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

    let todaySec = 0;
    let weekSec = 0;
    let monthSec = 0;
    let totalSec = 0;
    let activeDays = 0;

    for (const [key, item] of Object.entries(readingStatsMap)) {
      const sec = Number(item.secondsRead || 0);
      if (sec <= 0) continue;
      totalSec += sec;
      activeDays++;
      if (key === todayKey) todaySec += sec;
      if (key.startsWith(monthPrefix)) monthSec += sec;
      const dt = parseDateKey(key);
      if (dt && dt >= weekStart && dt <= today) weekSec += sec;
    }

    // Current consecutive streak
    let streak = 0;
    const cursor = new Date(today);
    if (!((readingStatsMap[todayKey]?.secondsRead || 0) > 0)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (true) {
      const k = formatDateKey(cursor);
      if ((readingStatsMap[k]?.secondsRead || 0) > 0) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }

    const avgSec = activeDays > 0 ? Math.round(totalSec / activeDays) : 0;
    return { todaySec, weekSec, monthSec, totalSec, activeDays, streak, avgSec };
  }

  function buildStatsPoints(period) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const points = [];

    if (period === 'DAILY') {
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        const k = formatDateKey(d);
        const sec = Number(readingStatsMap[k]?.secondsRead || 0);
        points.push({
          shortLabel: i === 0 ? 'Today' : `${d.getDate()}`,
          fullLabel: i === 0 ? 'Today' : `${monthsShort[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
          seconds: sec,
          isCurrent: i === 0
        });
      }
    } else if (period === 'WEEKLY') {
      const dayOfWeek = (today.getDay() + 6) % 7;
      const thisMon = new Date(today);
      thisMon.setDate(today.getDate() - dayOfWeek);

      for (let w = 7; w >= 0; w--) {
        const start = new Date(thisMon);
        start.setDate(thisMon.getDate() - w * 7);
        const end = new Date(start);
        end.setDate(start.getDate() + 6);
        let sum = 0;
        for (let dOff = 0; dOff < 7; dOff++) {
          const c = new Date(start);
          c.setDate(start.getDate() + dOff);
          sum += Number(readingStatsMap[formatDateKey(c)]?.secondsRead || 0);
        }
        points.push({
          shortLabel: w === 0 ? 'Now' : `${start.getDate()}/${start.getMonth() + 1}`,
          fullLabel: `${monthsShort[start.getMonth()]} ${start.getDate()} – ${monthsShort[end.getMonth()]} ${end.getDate()}`,
          seconds: sum,
          isCurrent: w === 0
        });
      }
    } else if (period === 'MONTHLY') {
      for (let m = 11; m >= 0; m--) {
        const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
        const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        let sum = 0;
        for (const [k, item] of Object.entries(readingStatsMap)) {
          if (k.startsWith(prefix)) sum += Number(item.secondsRead || 0);
        }
        points.push({
          shortLabel: monthsShort[d.getMonth()],
          fullLabel: `${monthsShort[d.getMonth()]} ${d.getFullYear()}`,
          seconds: sum,
          isCurrent: m === 0
        });
      }
    } else {
      // YEARLY (up to 6 years)
      const curYear = today.getFullYear();
      let minYear = curYear - 5;
      for (const k of Object.keys(readingStatsMap)) {
        const yr = parseInt(k.slice(0, 4), 10);
        if (!isNaN(yr) && yr < minYear) minYear = Math.max(curYear - 5, yr);
      }
      for (let y = curYear - 5; y <= curYear; y++) {
        const prefix = `${y}-`;
        let sum = 0;
        for (const [k, item] of Object.entries(readingStatsMap)) {
          if (k.startsWith(prefix)) sum += Number(item.secondsRead || 0);
        }
        points.push({
          shortLabel: String(y).slice(-2),
          fullLabel: `Year ${y}`,
          seconds: sum,
          isCurrent: y === curYear
        });
      }
    }
    return points;
  }

  function renderReadingStatsModal() {
    const sum = computeStatsSummary();
    $('statTodayVal').textContent = formatDuration(sum.todaySec);
    $('statWeekVal').textContent = formatDuration(sum.weekSec);
    $('statTotalVal').textContent = formatDuration(sum.totalSec);
    $('statStreakVal').textContent = `Streak: ${sum.streak} ${sum.streak === 1 ? 'day' : 'days'}`;
    $('statAvgVal').textContent = `Avg/Day: ${formatDuration(sum.avgSec)}`;
    $('statMonthVal').textContent = `Month: ${formatDuration(sum.monthSec)}`;

    const tabs = document.querySelectorAll('[data-stats-period]');
    for (const t of tabs) {
      t.classList.toggle('active', t.dataset.statsPeriod === state.activeStatsPeriod);
    }

    const points = buildStatsPoints(state.activeStatsPeriod);
    state.currentStatsPoints = points;
    if (state.selectedStatsBarIndex < 0 || state.selectedStatsBarIndex >= points.length) {
      state.selectedStatsBarIndex = points.length - 1;
    }

    const maxSec = Math.max(60, ...points.map(p => p.seconds));
    const hasAnyData = points.some(p => p.seconds > 0);
    $('chartEmptyHint').classList.toggle('hidden', hasAnyData);

    $('chartYMax').textContent = formatDurationCompact(maxSec);
    $('chartYMid').textContent = formatDurationCompact(Math.round(maxSec / 2));

    const sel = points[state.selectedStatsBarIndex] || points[points.length - 1];
    if (sel) {
      $('chartSelectedLabel').textContent = sel.fullLabel;
      $('chartSelectedDuration').textContent = formatDuration(sel.seconds);
    }

    // X-axis labels
    const xAxis = $('chartXLabels');
    xAxis.textContent = '';
    points.forEach((p, idx) => {
      const showLabel = points.length <= 8 || idx % 2 === 0 || idx === points.length - 1 || idx === state.selectedStatsBarIndex;
      const sp = el('span', '', showLabel ? p.shortLabel : '');
      if (idx === state.selectedStatsBarIndex) sp.classList.add('selected');
      else if (p.isCurrent) sp.classList.add('current');
      xAxis.appendChild(sp);
    });

    drawStatsBarChart(points, maxSec);
  }

  function drawStatsBarChart(points, maxSec) {
    const canvas = $('statsBarCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(200, Math.floor(rect.width || 280));
    const cssH = 150;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const style = getComputedStyle(document.body);
    const borderCol = style.getPropertyValue('--border').trim() || '#1E293B';
    const emerald = '#10B981';
    const gold = '#F59E0B';
    const mutedBar = settings.themeMode === 'light' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(16, 185, 129, 0.42)';
    const emptyBar = settings.themeMode === 'light' ? 'rgba(148, 163, 184, 0.25)' : 'rgba(148, 163, 184, 0.16)';

    // Dashed horizontal grid lines (top, mid, bottom)
    ctx.save();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    [8, cssH / 2, cssH - 4].forEach(y => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cssW, y);
      ctx.stroke();
    });
    ctx.restore();

    const slotW = cssW / points.length;
    const barW = Math.max(6, Math.min(26, slotW * 0.58));
    const topPad = 10;
    const bottomPad = 4;
    const usableH = cssH - topPad - bottomPad;

    points.forEach((p, idx) => {
      const ratio = p.seconds > 0 ? clamp(p.seconds / maxSec, 0.04, 1) : 0;
      const barH = p.seconds > 0 ? Math.max(4, ratio * usableH) : 3;
      const x = idx * slotW + (slotW - barW) / 2;
      const y = cssH - bottomPad - barH;

      if (idx === state.selectedStatsBarIndex) ctx.fillStyle = gold;
      else if (p.isCurrent && p.seconds > 0) ctx.fillStyle = emerald;
      else if (p.seconds > 0) ctx.fillStyle = mutedBar;
      else ctx.fillStyle = emptyBar;

      const r = Math.min(5, barW / 2, barH);
      ctx.beginPath();
      ctx.moveTo(x, y + barH);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + barW - r, y);
      ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
      ctx.lineTo(x + barW, y + barH);
      ctx.closePath();
      ctx.fill();
    });
  }

  // ==================== FIREBASE CLOUD SYNC (ANDROID <-> WEB) ====================
  function showCloudStatus(msg, isError) {
    const box = $('cloudStatusBox');
    if (!box) return;
    if (!msg) {
      box.classList.add('hidden');
      return;
    }
    box.textContent = msg;
    box.classList.toggle('error', Boolean(isError));
    box.classList.remove('hidden');
  }

  function updateCloudSyncUI() {
    const user = state.cloudUser;
    const signedOutBox = $('cloudSignedOutBox');
    const signedInBox = $('cloudSignedInBox');
    if (signedOutBox && signedInBox) {
      signedOutBox.classList.toggle('hidden', Boolean(user));
      signedInBox.classList.toggle('hidden', !user);
    }

    const toolSub = $('toolBackupSub');
    const toolBadge = $('toolBackupBadge');
    if (toolSub && toolBadge) {
      if (user) {
        const label = user.email || user.displayName || 'Google account';
        toolSub.textContent = `Signed in as ${label} • Syncs with Android`;
        toolBadge.textContent = 'SYNCED';
        toolBadge.classList.remove('gold');
        toolBadge.classList.add('emerald');
      } else {
        toolSub.textContent = 'Sync settings, bookmarks & stats across Android & Web';
        toolBadge.textContent = 'CLOUD';
        toolBadge.classList.remove('emerald');
        toolBadge.classList.add('gold');
      }
    }

    if (user) {
      const nameEl = $('cloudUserName');
      const metaEl = $('cloudUserMeta');
      if (nameEl) nameEl.textContent = user.displayName || user.email || 'Signed in';
      if (metaEl) {
        const parts = [];
        if (user.email && user.email !== user.displayName) parts.push(user.email);
        if (state.cloudMeta.lastSyncAt > 0) {
          const dt = new Date(state.cloudMeta.lastSyncAt);
          parts.push(`Synced ${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
        }
        metaEl.textContent = parts.length ? parts.join(' • ') : 'Connected to Firebase';
      }
    }

    const autoChk = $('chkCloudAutoSync');
    if (autoChk) autoChk.checked = state.cloudMeta.autoSyncEnabled;

    const busy = state.isCloudBusy;
    ['btnCloudGoogleSignIn', 'btnCloudSignOut', 'btnCloudSyncNow', 'btnCloudBackup', 'btnCloudRestore'].forEach((id) => {
      const btn = $(id);
      if (btn) btn.disabled = busy;
    });
  }

  function scheduleCloudSettingsPush() {
    if (!CLOUD || !state.cloudUser || !state.cloudMeta.autoSyncEnabled || state.isApplyingRemoteSync) return;
    if (state.cloudSettingsPushTimer) clearTimeout(state.cloudSettingsPushTimer);
    state.cloudSettingsPushTimer = setTimeout(() => {
      state.cloudSettingsPushTimer = null;
      if (!state.cloudUser || !state.cloudMeta.autoSyncEnabled) return;
      CLOUD.pushSettings(settings, state.cloudMeta.settingsUpdatedAt)
        .then(() => {
          state.cloudMeta.lastSyncAt = Date.now();
          saveCloudMeta();
          updateCloudSyncUI();
        })
        .catch(() => {});
    }, 1800);
  }

  function applyCloudSettingsSnapshot(newSettings, remoteUpdatedAt, switchSurahIfChanged) {
    state.isApplyingRemoteSync = true;
    try {
      const prevReciter = settings.selectedReciterId;
      const prevTrans = settings.selectedTranslationSourceId;
      const prevTransView = settings.isTranslationView;
      settings = sanitizeSettings(newSettings);
      state.cloudMeta.settingsUpdatedAt = remoteUpdatedAt || Date.now();
      saveCloudMeta();
      localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));

      applyTheme();
      applyTypography();
      applyPlaybackSpeed();
      setListeningMode(settings.isListeningMode);
      syncWakeLock();
      updateHeaderUI();

      if (switchSurahIfChanged && settings.lastReadSurahId !== state.currentSurahId) {
        loadSurah(settings.lastReadSurahId, {
          autoPlay: false,
          initialAyah: settings.lastReadAyahNum
        });
      } else if (
        prevReciter !== settings.selectedReciterId ||
        prevTrans !== settings.selectedTranslationSourceId ||
        prevTransView !== settings.isTranslationView
      ) {
        loadSurah(state.currentSurahId, { autoPlay: false, preserveTrackIndex: state.currentTrackIndex });
      }
    } finally {
      state.isApplyingRemoteSync = false;
    }
  }

  function startWebCloudListenersIfEnabled() {
    if (!CLOUD || !state.cloudUser || !state.cloudMeta.autoSyncEnabled) return;
    CLOUD.startRealtimeListeners({
      onSettings: ({ settings: remoteSettings, clientUpdatedAt }) => {
        if (clientUpdatedAt > (state.cloudMeta.settingsUpdatedAt || 0)) {
          applyCloudSettingsSnapshot(remoteSettings, clientUpdatedAt, false);
        }
      },
      onBookmarks: (remoteList) => {
        const localKeys = new Set(bookmarks.map((b) => CLOUD.bookmarkDocId(b.type, b.surahId, b.ayahNum)));
        const remoteKeys = new Set(remoteList.map((b) => CLOUD.bookmarkDocId(b.type, b.surahId, b.ayahNum)));
        let changed = localKeys.size !== remoteKeys.size;
        if (!changed) {
          for (const k of remoteKeys) {
            if (!localKeys.has(k)) { changed = true; break; }
          }
        }
        if (changed) {
          state.isApplyingRemoteSync = true;
          try {
            bookmarks = remoteList.slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            saveBookmarks();
            renderSurahHeader();
            renderVerses();
            updateHeaderUI();
            if (!$('modalBookmarks').classList.contains('hidden')) renderBookmarksList();
            if (!$('modalBackupRestore').classList.contains('hidden')) updateBackupModalSummary();
          } finally {
            state.isApplyingRemoteSync = false;
          }
        }
      },
      onReadingStats: (remoteStats) => {
        let changed = false;
        for (const r of remoteStats) {
          const cur = readingStatsMap[r.dateKey];
          const nextSec = Math.max((cur && cur.secondsRead) || 0, r.secondsRead || 0);
          const nextAyahs = Math.max((cur && cur.ayahsRead) || 0, r.ayahsRead || 0);
          if (!cur || nextSec > cur.secondsRead || nextAyahs > cur.ayahsRead) {
            readingStatsMap[r.dateKey] = {
              dateKey: r.dateKey,
              secondsRead: nextSec,
              ayahsRead: nextAyahs,
              lastUpdatedAt: Math.max((cur && cur.lastUpdatedAt) || 0, r.lastUpdatedAt || Date.now())
            };
            changed = true;
          }
        }
        if (changed) {
          saveStatsMap();
          updateHeaderUI();
          if (!$('modalBackupRestore').classList.contains('hidden')) updateBackupModalSummary();
        }
      }
    }).catch(() => {});
  }

  async function handleCloudSignIn() {
    if (!CLOUD || state.isCloudBusy) return;
    state.isCloudBusy = true;
    updateCloudSyncUI();
    showCloudStatus('Connecting Google account...', false);
    try {
      const user = await CLOUD.signInWithGoogle();
      if (!user) {
        showCloudStatus('', false);
      } else {
        state.cloudUser = user;
        updateCloudSyncUI();
        showCloudStatus(`Signed in as ${user.email || user.displayName}. Syncing...`, false);
        state.isCloudBusy = false;
        await handleCloudSyncNow(false);
        return;
      }
    } catch (err) {
      showCloudStatus(`Sign-in failed: ${err && err.message ? err.message : 'unknown error'}`, true);
    } finally {
      state.isCloudBusy = false;
      updateCloudSyncUI();
    }
  }

  async function handleCloudSignOut() {
    if (!CLOUD || state.isCloudBusy) return;
    state.isCloudBusy = true;
    updateCloudSyncUI();
    try {
      await CLOUD.signOut();
      state.cloudUser = null;
      showCloudStatus('Signed out of Firebase Cloud Sync.', false);
    } catch (err) {
      showCloudStatus(`Sign-out failed: ${err && err.message ? err.message : 'error'}`, true);
    } finally {
      state.isCloudBusy = false;
      updateCloudSyncUI();
    }
  }

  async function handleCloudSyncNow(silent) {
    if (!CLOUD || !state.cloudUser || state.isCloudBusy) return;
    state.isCloudBusy = true;
    updateCloudSyncUI();
    if (!silent) showCloudStatus('Syncing with Firebase...', false);
    flushPendingStats();
    try {
      const res = await CLOUD.syncTwoWay({
        settings,
        bookmarks,
        readingStatsMap,
        settingsUpdatedAt: state.cloudMeta.settingsUpdatedAt
      });

      state.isApplyingRemoteSync = true;
      try {
        bookmarks = res.mergedBookmarks;
        saveBookmarks();
        readingStatsMap = res.mergedStatsMap;
        saveStatsMap();
        state.cloudMeta.settingsUpdatedAt = res.settingsUpdatedAt;
        state.cloudMeta.lastSyncAt = Date.now();
        saveCloudMeta();
      } finally {
        state.isApplyingRemoteSync = false;
      }

      if (res.appliedCloudSettings) {
        applyCloudSettingsSnapshot(res.appliedCloudSettings, res.settingsUpdatedAt, !silent);
      } else {
        renderSurahHeader();
        renderVerses();
        updateHeaderUI();
      }

      updateBackupModalSummary();
      if (!silent) showCloudStatus(res.message, false);
      startWebCloudListenersIfEnabled();
    } catch (err) {
      if (!silent) {
        showCloudStatus(`Sync failed: ${err && err.message ? err.message : 'check connection'}`, true);
      }
    } finally {
      state.isCloudBusy = false;
      updateCloudSyncUI();
    }
  }

  async function handleCloudBackup() {
    if (!CLOUD || !state.cloudUser || state.isCloudBusy) return;
    state.isCloudBusy = true;
    updateCloudSyncUI();
    showCloudStatus('Backing up to Firebase...', false);
    flushPendingStats();
    try {
      const res = await CLOUD.backupAllToCloud({
        settings,
        bookmarks,
        readingStatsMap
      });
      state.cloudMeta.settingsUpdatedAt = res.settingsUpdatedAt;
      state.cloudMeta.lastSyncAt = Date.now();
      saveCloudMeta();
      showCloudStatus(res.message, false);
    } catch (err) {
      showCloudStatus(`Backup failed: ${err && err.message ? err.message : 'check connection'}`, true);
    } finally {
      state.isCloudBusy = false;
      updateCloudSyncUI();
    }
  }

  async function handleCloudRestore() {
    if (!CLOUD || !state.cloudUser || state.isCloudBusy) return;
    state.isCloudBusy = true;
    updateCloudSyncUI();
    showCloudStatus('Restoring from Firebase...', false);
    try {
      const res = await CLOUD.restoreAllFromCloud();
      if (res.hasAny) {
        state.isApplyingRemoteSync = true;
        try {
          if (res.cloudBookmarks.length > 0) {
            bookmarks = res.cloudBookmarks.slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            saveBookmarks();
          }
          for (const st of res.cloudStats) {
            const cur = readingStatsMap[st.dateKey];
            readingStatsMap[st.dateKey] = {
              dateKey: st.dateKey,
              secondsRead: Math.max((cur && cur.secondsRead) || 0, st.secondsRead || 0),
              ayahsRead: Math.max((cur && cur.ayahsRead) || 0, st.ayahsRead || 0),
              lastUpdatedAt: Math.max((cur && cur.lastUpdatedAt) || 0, st.lastUpdatedAt || Date.now())
            };
          }
          saveStatsMap();
          state.cloudMeta.lastSyncAt = Date.now();
          saveCloudMeta();
        } finally {
          state.isApplyingRemoteSync = false;
        }

        if (res.cloudSettings) {
          applyCloudSettingsSnapshot(res.cloudSettings.settings, res.cloudSettings.clientUpdatedAt, true);
        } else {
          renderSurahHeader();
          renderVerses();
          updateHeaderUI();
        }
        updateBackupModalSummary();
      }
      showCloudStatus(res.message, false);
    } catch (err) {
      showCloudStatus(`Restore failed: ${err && err.message ? err.message : 'check connection'}`, true);
    } finally {
      state.isCloudBusy = false;
      updateCloudSyncUI();
    }
  }

  function initWebFirebaseSync() {
    if (!CLOUD) return;
    CLOUD.onAuthChange((user) => {
      const prevUid = state.cloudUser && state.cloudUser.uid;
      state.cloudUser = user;
      updateCloudSyncUI();
      if (user && user.uid !== prevUid && state.cloudMeta.autoSyncEnabled) {
        handleCloudSyncNow(true);
      } else if (!user) {
        CLOUD.stopRealtimeListeners();
      }
    });
    CLOUD.init();
  }

  // ==================== BACKUP & RESTORE (ANDROID-COMPATIBLE JSON) ====================
  function updateBackupModalSummary() {
    const sum = computeStatsSummary();
    $('backupBookmarksCount').textContent = `${bookmarks.length} saved Surah & Ayah bookmarks`;
    $('backupStatsSummary').textContent = `${sum.activeDays} active days • ${formatDuration(sum.totalSec)} recorded`;
    $('backupStatusBox').classList.add('hidden');
    updateCloudSyncUI();
  }

  function exportBackupJson() {
    flushPendingStats();
    const payload = {
      format: 'al_quran_backup',
      version: 1,
      appVersion: '1.11-web',
      exportedAt: Date.now(),
      settings: { ...settings },
      bookmarks: bookmarks.map(b => ({
        type: b.type,
        surahId: b.surahId,
        ayahNum: b.ayahNum,
        surahName: b.surahName,
        time: b.time || '',
        timestamp: b.timestamp || Date.now()
      })),
      readingStats: Object.values(readingStatsMap).map(r => ({
        dateKey: r.dateKey,
        secondsRead: r.secondsRead || 0,
        ayahsRead: r.ayahsRead || 0,
        lastUpdatedAt: r.lastUpdatedAt || Date.now()
      }))
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const now = new Date();
    const stamp = `${formatDateKey(now)}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `al_quran_backup_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showBackupStatus('Backup exported successfully (.json).', false);
  }

  function importBackupJsonText(text) {
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || parsed.format !== 'al_quran_backup') {
        showBackupStatus('Invalid backup file format. Expected an Al-Quran backup (.json).', true);
        return;
      }

      // 1. Settings
      if (parsed.settings && typeof parsed.settings === 'object') {
        settings = sanitizeSettings(parsed.settings);
        saveSettings();
      }

      // 2. Bookmarks (merge & deduplicate)
      let bmImported = 0;
      if (Array.isArray(parsed.bookmarks)) {
        const existingKeys = new Set(bookmarks.map(b => `${b.type}_${b.surahId}_${b.ayahNum}`));
        for (const item of parsed.bookmarks) {
          if (!item || (item.type !== 'surah' && item.type !== 'ayah')) continue;
          const sId = clamp(parseInt(item.surahId, 10) || 1, 1, 114);
          const aNum = Math.max(1, parseInt(item.ayahNum, 10) || 1);
          const k = `${item.type}_${sId}_${aNum}`;
          if (!existingKeys.has(k)) {
            existingKeys.add(k);
            const meta = DATA.findSurahMeta(sId);
            bookmarks.push({
              type: item.type,
              surahId: sId,
              ayahNum: aNum,
              surahName: typeof item.surahName === 'string' && item.surahName ? item.surahName : meta.name,
              time: typeof item.time === 'string' ? item.time : '',
              timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now()
            });
            bmImported++;
          }
        }
        bookmarks.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        saveBookmarks();
      }

      // 3. Reading stats (merge via Math.max per dateKey, matching Android BackupManager)
      let statsMerged = 0;
      if (Array.isArray(parsed.readingStats)) {
        for (const r of parsed.readingStats) {
          if (!r || typeof r.dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.dateKey)) continue;
          const cur = readingStatsMap[r.dateKey];
          const sec = Math.max(0, Math.floor(Number(r.secondsRead) || 0));
          const ayahs = Math.max(0, Math.floor(Number(r.ayahsRead) || 0));
          readingStatsMap[r.dateKey] = {
            dateKey: r.dateKey,
            secondsRead: cur ? Math.max(cur.secondsRead || 0, sec) : sec,
            ayahsRead: cur ? Math.max(cur.ayahsRead || 0, ayahs) : ayahs,
            lastUpdatedAt: Date.now()
          };
          statsMerged++;
        }
        saveStatsMap();
      }

      // Apply restored settings immediately
      applyTheme();
      applyTypography();
      applyPlaybackSpeed();
      setListeningMode(settings.isListeningMode);
      syncWakeLock();
      updateBackupModalSummary();
      showBackupStatus(`Restored settings, ${bmImported} new bookmarks & ${statsMerged} stat days.`, false);

      const targetSurah = settings.openLastReadOnStartup ? settings.lastReadSurahId : settings.lastSurahId;
      loadSurah(targetSurah, {
        autoPlay: false,
        initialAyah: settings.openLastReadOnStartup ? settings.lastReadAyahNum : null
      });
    } catch {
      showBackupStatus('Could not read JSON file. Please pick a valid Al-Quran backup.', true);
    }
  }

  function showBackupStatus(msg, isError) {
    const box = $('backupStatusBox');
    box.textContent = msg;
    box.classList.toggle('error', isError);
    box.classList.remove('hidden');
  }

  // ==================== MODAL & DROPDOWN CONTROL ====================
  function openModal(id) {
    closeAllDropdowns();
    const modal = $(id);
    if (!modal) return;
    modal.classList.remove('hidden');
  }

  function closeModal(id) {
    const modal = $(id);
    if (!modal) return;
    modal.classList.add('hidden');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.add('hidden'));
  }

  function closeAllDropdowns() {
    $('topOverflowMenu').classList.add('hidden');
    $('btnTopMore').setAttribute('aria-expanded', 'false');
    $('bottomOverflowMenu').classList.add('hidden');
    $('btnBottomMore').setAttribute('aria-expanded', 'false');
  }

  function stepChunk(delta) {
    if (!state.tracks.length) return;
    const next = clamp(state.currentTrackIndex + delta, 0, state.tracks.length - 1);
    if (next !== state.currentTrackIndex) {
      playTrackAtIndex(next, state.isPlaying);
    }
  }

  // ==================== EVENT BINDINGS ====================
  function wireEvents() {
    // Global click outside dropdowns / modal backdrops
    document.addEventListener('click', (e) => {
      markUserActive();
      if (!e.target.closest('.menu-anchor')) {
        closeAllDropdowns();
      }
    });

    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    document.querySelectorAll('.modal-close').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.close;
        if (id) closeModal(id);
      });
    });

    // Left Surah Drawer
    $('btnOpenSurahDrawer').addEventListener('click', openSurahDrawer);
    $('btnAppLogo').addEventListener('click', openSurahDrawer);
    $('btnCloseSurahDrawer').addEventListener('click', closeSurahDrawer);
    $('surahDrawerOverlay').addEventListener('click', closeSurahDrawer);

    $('drawerSurahSearch').addEventListener('input', (e) => {
      const val = e.target.value;
      $('btnClearDrawerSearch').classList.toggle('hidden', !val);
      renderDrawerSurahList(val);
    });
    $('btnClearDrawerSearch').addEventListener('click', () => {
      $('drawerSurahSearch').value = '';
      $('btnClearDrawerSearch').classList.add('hidden');
      renderDrawerSurahList('');
    });

    $('btnDrawerLastRead').addEventListener('click', () => {
      closeSurahDrawer();
      jumpToLastRead();
    });

    // Touch swipe from left edge to open/close Surah Drawer
    let touchStartX = 0;
    let touchStartY = 0;
    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
      if (dy > 60) return;
      const drawerOpen = $('surahDrawer').classList.contains('open');
      if (!drawerOpen && touchStartX < 32 && dx > 70) {
        openSurahDrawer();
      } else if (drawerOpen && dx < -70) {
        closeSurahDrawer();
      }
    }, { passive: true });

    // Top Header Controls
    $('btnTopPrevSurah').addEventListener('click', () => {
      if (state.currentSurahId > 1) loadSurah(state.currentSurahId - 1, { autoPlay: false });
    });
    $('btnTopNextSurah').addEventListener('click', () => {
      if (state.currentSurahId < 114) loadSurah(state.currentSurahId + 1, { autoPlay: false });
    });

    $('btnSurahPicker').addEventListener('click', () => {
      $('surahPickerSearch').value = '';
      renderSurahPickerList('');
      openModal('modalSurahPicker');
      const sel = $('surahPickerList').querySelector('.picker-item.selected');
      if (sel) sel.scrollIntoView({ block: 'center' });
    });
    $('surahPickerSearch').addEventListener('input', (e) => renderSurahPickerList(e.target.value));

    $('btnChunkPicker').addEventListener('click', () => {
      renderChunkPickerList();
      openModal('modalChunkPicker');
    });

    $('btnOpenBookmarks').addEventListener('click', () => {
      renderBookmarksList();
      openModal('modalBookmarks');
    });

    $('btnTopMore').addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = $('topOverflowMenu');
      const willOpen = menu.classList.contains('hidden');
      closeAllDropdowns();
      if (willOpen) {
        updateHeaderUI();
        menu.classList.remove('hidden');
        $('btnTopMore').setAttribute('aria-expanded', 'true');
      }
    });

    // Top Overflow Menu Items
    $('btnModeReadOnly').addEventListener('click', () => { setListeningMode(false); closeAllDropdowns(); });
    $('btnModeListening').addEventListener('click', () => { setListeningMode(true); closeAllDropdowns(); });
    $('btnLayoutVerse').addEventListener('click', () => { setViewMode('verse'); closeAllDropdowns(); });
    $('btnLayoutMushaf').addEventListener('click', () => { setViewMode('reading'); closeAllDropdowns(); });

    $('menuLastRead').addEventListener('click', () => { closeAllDropdowns(); jumpToLastRead(); });
    $('menuToggleTranslation').addEventListener('click', () => { closeAllDropdowns(); toggleTranslationView(); });
    $('menuDisplaySettings').addEventListener('click', () => { updateDisplaySettingsUI(); openModal('modalDisplaySettings'); });

    $('menuSelectReciter').addEventListener('click', () => {
      $('reciterPickerSearch').value = '';
      renderReciterPickerList('');
      openModal('modalReciterPicker');
    });
    $('reciterPickerSearch').addEventListener('input', (e) => renderReciterPickerList(e.target.value));

    $('menuOfflineLibrary').addEventListener('click', async () => {
      await refreshOfflineKeySets();
      populateOfflineSelects();
      state.activeOfflineTab = 'audio';
      renderOfflineLibrary();
      openModal('modalOfflineLibrary');
    });

    $('menuReadingStats').addEventListener('click', () => {
      state.selectedStatsBarIndex = -1;
      openModal('modalReadingStats');
      requestAnimationFrame(() => renderReadingStatsModal());
    });

    $('menuToolsSync').addEventListener('click', () => {
      $('chkBackgroundPlayback').checked = settings.backgroundPlaybackEnabled;
      $('btnToolOpenSheet').href = DATA.SHEET_CSV_URL;
      openModal('modalToolsSync');
    });

    $('menuAbout').addEventListener('click', () => openModal('modalAbout'));

    // Reader Actions
    $('btnBookmarkSurah').addEventListener('click', () => toggleSurahBookmark(state.currentSurahId));
    $('bismillahBanner').addEventListener('click', () => {
      if (settings.isListeningMode && state.tracks.length > 0 && state.tracks[0].isBismillah) {
        playTrackAtIndex(0, true);
      }
    });
    $('btnEmptyRetry').addEventListener('click', () => loadSurah(state.currentSurahId, { autoPlay: false }));
    $('btnEmptyDownloadTrans').addEventListener('click', async () => {
      await refreshOfflineKeySets();
      populateOfflineSelects();
      state.activeOfflineTab = 'translation';
      renderOfflineLibrary();
      openModal('modalOfflineLibrary');
    });

    // Floating Bubble & Bottom Player Controls
    $('floatingPlayerBubble').addEventListener('click', () => setListeningMode(true));
    $('btnPlayPause').addEventListener('click', togglePlayPause);
    $('btnPrevSurah').addEventListener('click', () => {
      if (state.currentSurahId > 1) loadSurah(state.currentSurahId - 1, { autoPlay: state.isPlaying });
    });
    $('btnNextSurah').addEventListener('click', () => {
      if (state.currentSurahId < 114) loadSurah(state.currentSurahId + 1, { autoPlay: state.isPlaying });
    });
    $('btnPrevChunk').addEventListener('click', () => stepChunk(-1));
    $('btnNextChunk').addEventListener('click', () => stepChunk(1));

    // Progress Bar Scrubbing
    const progressBar = $('playerProgressBar');
    let isScrubbing = false;
    function scrubFromEvent(e) {
      const rect = progressBar.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const frac = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      seekToFraction(frac);
    }
    progressBar.addEventListener('mousedown', (e) => { isScrubbing = true; scrubFromEvent(e); });
    window.addEventListener('mousemove', (e) => { if (isScrubbing) scrubFromEvent(e); });
    window.addEventListener('mouseup', () => { isScrubbing = false; });
    progressBar.addEventListener('touchstart', (e) => { isScrubbing = true; scrubFromEvent(e); }, { passive: true });
    progressBar.addEventListener('touchmove', (e) => { if (isScrubbing) scrubFromEvent(e); }, { passive: true });
    progressBar.addEventListener('touchend', () => { isScrubbing = false; });

    // Speed & Pitch Controls
    $('btnSpeedToggle').addEventListener('click', () => {
      state.showSpeedControls = !state.showSpeedControls;
      updateSpeedUI();
    });
    $('btnSpeedDec').addEventListener('click', () => adjustSpeed(-0.05));
    $('btnSpeedInc').addEventListener('click', () => adjustSpeed(0.05));
    $('btnSpeedReset').addEventListener('click', () => {
      settings.playbackSpeed = 1.00;
      saveSettings();
      applyPlaybackSpeed();
    });

    // Bottom Overflow Menu
    $('btnBottomMore').addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = $('bottomOverflowMenu');
      const willOpen = menu.classList.contains('hidden');
      closeAllDropdowns();
      if (willOpen) {
        updatePlayerUI();
        menu.classList.remove('hidden');
        $('btnBottomMore').setAttribute('aria-expanded', 'true');
      }
    });

    $('menuContinuousPlayback').addEventListener('click', () => {
      settings.continuousPlaybackEnabled = !settings.continuousPlaybackEnabled;
      saveSettings();
      updatePlayerUI();
      showToast(settings.continuousPlaybackEnabled ? 'Continuous Surah playback enabled' : 'Continuous playback disabled');
    });

    $('menuRepeatChunk').addEventListener('click', () => {
      state.isLoopingChunk = !state.isLoopingChunk;
      if (state.isLoopingChunk) {
        state.rangeRepeatStart = null;
        state.rangeRepeatEnd = null;
      }
      updatePlayerUI();
      showToast(state.isLoopingChunk ? 'Repeating current chunk' : 'Single repeat off');
    });

    $('menuRepeatRange').addEventListener('click', () => {
      const meta = DATA.findSurahMeta(state.currentSurahId);
      $('rangeStartInput').max = String(meta.ayahs);
      $('rangeEndInput').max = String(meta.ayahs);
      $('rangeStartInput').value = String(state.rangeRepeatStart || Math.max(1, getActiveAyahNum()));
      $('rangeEndInput').value = String(state.rangeRepeatEnd || meta.ayahs);
      $('rangeErrorMsg').classList.add('hidden');
      openModal('modalRangeRepeat');
    });

    $('menuBookmarkCurrentAyah').addEventListener('click', () => {
      closeAllDropdowns();
      const a = Math.max(1, getActiveAyahNum());
      toggleAyahBookmark(state.currentSurahId, a);
    });

    $('menuBottomToggleView').addEventListener('click', () => {
      closeAllDropdowns();
      setViewMode(settings.viewMode === 'verse' ? 'reading' : 'verse');
    });

    $('menuMinimizePlayer').addEventListener('click', () => {
      closeAllDropdowns();
      setListeningMode(false);
    });

    // Range Repeat Modal
    $('btnDisableRange').addEventListener('click', () => {
      state.rangeRepeatStart = null;
      state.rangeRepeatEnd = null;
      updatePlayerUI();
      closeModal('modalRangeRepeat');
      showToast('Range repeat disabled');
    });

    $('btnApplyRange').addEventListener('click', () => {
      const meta = DATA.findSurahMeta(state.currentSurahId);
      const start = parseInt($('rangeStartInput').value, 10);
      const end = parseInt($('rangeEndInput').value, 10);
      const errEl = $('rangeErrorMsg');

      if (isNaN(start) || isNaN(end) || start < 1 || end > meta.ayahs || start > end) {
        errEl.textContent = `Enter a valid range between 1 and ${meta.ayahs} (Start ≤ End).`;
        errEl.classList.remove('hidden');
        return;
      }
      errEl.classList.add('hidden');
      state.isLoopingChunk = false;
      state.rangeRepeatStart = start;
      state.rangeRepeatEnd = end;
      closeModal('modalRangeRepeat');
      updatePlayerUI();
      showToast(`Repeating Ayah ${start} to ${end}`);
      playTrackAtIndex(findTrackIndexForAyah(start), true);
    });

    // Display Settings Modal
    $('btnThemeDark').addEventListener('click', () => setTheme('dark'));
    $('btnThemeOled').addEventListener('click', () => setTheme('oled'));
    $('btnThemeLight').addEventListener('click', () => setTheme('light'));

    $('btnDisplayVerse').addEventListener('click', () => setViewMode('verse'));
    $('btnDisplayReading').addEventListener('click', () => setViewMode('reading'));
    $('btnScriptArabic').addEventListener('click', () => setTranslationView(false));
    $('btnScriptBangla').addEventListener('click', () => setTranslationView(true));

    $('btnDisplayManageTrans').addEventListener('click', async () => {
      closeModal('modalDisplaySettings');
      await refreshOfflineKeySets();
      populateOfflineSelects();
      state.activeOfflineTab = 'translation';
      renderOfflineLibrary();
      openModal('modalOfflineLibrary');
    });

    $('btnFontDec').addEventListener('click', () => adjustFontSize(-0.15));
    $('btnFontInc').addEventListener('click', () => adjustFontSize(0.15));
    $('btnFontReset').addEventListener('click', () => { settings.fontSize = 2.30; saveSettings(); applyTypography(); });

    $('btnLineDec').addEventListener('click', () => adjustLineSpacing(-0.10));
    $('btnLineInc').addEventListener('click', () => adjustLineSpacing(0.10));
    $('btnLineReset').addEventListener('click', () => { settings.lineSpacingScale = 1.00; saveSettings(); applyTypography(); });

    $('btnWordDec').addEventListener('click', () => adjustWordSpacing(-0.25));
    $('btnWordInc').addEventListener('click', () => adjustWordSpacing(0.25));
    $('btnWordReset').addEventListener('click', () => { settings.wordSpacingScale = 1.00; saveSettings(); applyTypography(); });

    $('chkKeepScreenAwake').addEventListener('change', (e) => {
      settings.keepScreenAwake = e.target.checked;
      saveSettings();
      syncWakeLock();
    });
    $('chkOpenLastRead').addEventListener('change', (e) => {
      settings.openLastReadOnStartup = e.target.checked;
      saveSettings();
    });

    // Offline Library Modal
    $('tabOfflineAudio').addEventListener('click', () => { state.activeOfflineTab = 'audio'; renderOfflineLibrary(); });
    $('tabOfflineTranslation').addEventListener('click', () => { state.activeOfflineTab = 'translation'; renderOfflineLibrary(); });

    $('offlineReciterSelect').addEventListener('change', async (e) => {
      const recId = e.target.value;
      if (settings.selectedReciterId !== recId) {
        settings.selectedReciterId = recId;
        saveSettings();
        updateHeaderUI();
        await rebuildTracksForCurrentSurah(false);
      }
      renderOfflineAudioPane();
    });

    $('btnUseDefaultReciter').addEventListener('click', async () => {
      $('offlineReciterSelect').value = 'master';
      settings.selectedReciterId = 'master';
      saveSettings();
      updateHeaderUI();
      await rebuildTracksForCurrentSurah(false);
      renderOfflineAudioPane();
      showToast('Switched to Master Collection (Default)');
    });

    $('btnDownloadCurrentAudio').addEventListener('click', () => {
      const reciter = DATA.findReciterOption($('offlineReciterSelect').value || settings.selectedReciterId);
      downloadSurahAudio(reciter, state.currentSurahId);
    });
    $('btnDownloadAllAudio').addEventListener('click', downloadAllAudioForReciter);

    $('offlineTransSelect').addEventListener('change', (e) => {
      const srcId = e.target.value;
      if (settings.selectedTranslationSourceId !== srcId) {
        settings.selectedTranslationSourceId = srcId;
        saveSettings();
        updateHeaderUI();
        updateDisplaySettingsUI();
        if (settings.isTranslationView) {
          loadSurah(state.currentSurahId, { autoPlay: false, preserveTrackIndex: state.currentTrackIndex });
        }
      }
      renderOfflineTranslationPane();
    });

    $('btnDownloadCurrentTrans').addEventListener('click', () => {
      const source = DATA.findTranslationSource($('offlineTransSelect').value || settings.selectedTranslationSourceId);
      downloadSurahTranslation(source, state.currentSurahId);
    });
    $('btnDownloadAllTrans').addEventListener('click', downloadAllTranslationsForSource);

    // Bookmarks Filter Tabs
    $('bmTabAll').addEventListener('click', () => setBookmarkTab('all'));
    $('bmTabSurah').addEventListener('click', () => setBookmarkTab('surah'));
    $('bmTabAyah').addEventListener('click', () => setBookmarkTab('ayah'));

    // Reading Stats Tabs & Canvas Click
    document.querySelectorAll('[data-stats-period]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeStatsPeriod = btn.dataset.statsPeriod;
        state.selectedStatsBarIndex = -1;
        renderReadingStatsModal();
      });
    });

    $('statsBarCanvas').addEventListener('click', (e) => {
      if (!state.currentStatsPoints.length) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const idx = clamp(Math.floor((x / Math.max(1, rect.width)) * state.currentStatsPoints.length), 0, state.currentStatsPoints.length - 1);
      state.selectedStatsBarIndex = idx;
      renderReadingStatsModal();
    });

    // Tools & Sync + Backup/Restore
    $('chkBackgroundPlayback').addEventListener('change', (e) => {
      settings.backgroundPlaybackEnabled = e.target.checked;
      saveSettings();
    });

    $('btnToolRefreshCsv').addEventListener('click', () => refreshSheetTimestamps(true));

    $('btnToolBackupRestore').addEventListener('click', () => {
      closeModal('modalToolsSync');
      updateBackupModalSummary();
      openModal('modalBackupRestore');
    });

    // Firebase Cloud Sync buttons
    $('btnCloudGoogleSignIn').addEventListener('click', handleCloudSignIn);
    $('btnCloudSignOut').addEventListener('click', handleCloudSignOut);
    $('btnCloudSyncNow').addEventListener('click', () => handleCloudSyncNow(false));
    $('btnCloudBackup').addEventListener('click', handleCloudBackup);
    $('btnCloudRestore').addEventListener('click', handleCloudRestore);
    $('chkCloudAutoSync').addEventListener('change', (e) => {
      state.cloudMeta.autoSyncEnabled = e.target.checked;
      saveCloudMeta();
      if (e.target.checked && state.cloudUser) {
        startWebCloudListenersIfEnabled();
      } else if (CLOUD) {
        CLOUD.stopRealtimeListeners();
      }
    });

    $('btnExportBackup').addEventListener('click', exportBackupJson);
    $('btnImportBackup').addEventListener('click', () => {
      const input = $('backupFileInput');
      input.value = '';
      input.click();
    });
    $('backupFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => importBackupJsonText(String(reader.result || ''));
      reader.onerror = () => showBackupStatus('Failed to read selected file.', true);
      reader.readAsText(file);
    });

    // Scroll tracking for Last Read & manual scroll guard
    let scrollTimer = null;
    window.addEventListener('scroll', () => {
      markUserActive();
      state.lastManualScrollAt = Date.now();
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(updateLastReadFromViewport, 380);
    }, { passive: true });

    // Visibility & unload lifecycle
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        flushPendingStats();
        if (!settings.backgroundPlaybackEnabled && state.isPlaying) {
          audioEl.pause();
          state.isPlaying = false;
          updatePlayerUI();
        }
      } else {
        markUserActive();
        syncWakeLock();
      }
    });
    window.addEventListener('beforeunload', flushPendingStats);
    window.addEventListener('resize', () => {
      if (!$('modalReadingStats').classList.contains('hidden')) {
        renderReadingStatsModal();
      }
    });

    // Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        closeAllDropdowns();
        closeAllModals();
        closeSurahDrawer();
        return;
      }
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'ArrowLeft' && settings.isListeningMode) {
        e.preventDefault();
        stepChunk(-1);
      } else if (e.key === 'ArrowRight' && settings.isListeningMode) {
        e.preventDefault();
        stepChunk(1);
      } else if (e.key === 'm' || e.key === 'M') {
        if ($('surahDrawer').classList.contains('open')) closeSurahDrawer();
        else openSurahDrawer();
      }
    });
  }

  // ==================== HELPER ACTIONS ====================
  function setTheme(mode) {
    settings.themeMode = mode;
    saveSettings();
    applyTheme();
  }

  function setViewMode(mode) {
    if (settings.viewMode === mode) return;
    settings.viewMode = mode;
    saveSettings();
    renderVerses();
    updateHeaderUI();
    updatePlayerUI();
    updateDisplaySettingsUI();
  }

  function toggleTranslationView() {
    setTranslationView(!settings.isTranslationView);
  }

  function setTranslationView(enabled) {
    if (settings.isTranslationView === enabled) return;
    settings.isTranslationView = enabled;
    saveSettings();
    updateHeaderUI();
    updateDisplaySettingsUI();
    loadSurah(state.currentSurahId, { autoPlay: false, preserveTrackIndex: state.currentTrackIndex });
  }

  function adjustFontSize(delta) {
    settings.fontSize = clamp(Number((settings.fontSize + delta).toFixed(2)), 1.40, 3.60);
    saveSettings();
    applyTypography();
  }

  function adjustLineSpacing(delta) {
    settings.lineSpacingScale = clamp(Number((settings.lineSpacingScale + delta).toFixed(2)), 0.85, 1.85);
    saveSettings();
    applyTypography();
  }

  function adjustWordSpacing(delta) {
    settings.wordSpacingScale = clamp(Number((settings.wordSpacingScale + delta).toFixed(2)), 1.00, 4.00);
    saveSettings();
    applyTypography();
  }

  function adjustSpeed(delta) {
    settings.playbackSpeed = clamp(Math.round((settings.playbackSpeed + delta) * 20) / 20, 0.50, 2.00);
    saveSettings();
    applyPlaybackSpeed();
  }

  function setBookmarkTab(tab) {
    state.activeBookmarkTab = tab;
    $('bmTabAll').classList.toggle('active', tab === 'all');
    $('bmTabSurah').classList.toggle('active', tab === 'surah');
    $('bmTabAyah').classList.toggle('active', tab === 'ayah');
    renderBookmarksList();
  }

  function jumpToLastRead() {
    const sId = settings.lastReadSurahId || 1;
    const aNum = settings.lastReadAyahNum || 1;
    if (sId === state.currentSurahId) {
      scrollToAyah(aNum, true);
      if (settings.isListeningMode) {
        playTrackAtIndex(findTrackIndexForAyah(aNum), true);
      }
    } else {
      loadSurah(sId, { autoPlay: settings.isListeningMode, initialAyah: aNum });
    }
  }

  function updateLastReadFromViewport() {
    if (state.isPlaying) return;
    const nodes = $('versesContainer').querySelectorAll('[data-ayah]');
    if (!nodes.length) return;
    const threshold = 76;
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.bottom >= threshold) {
        const aNum = parseInt(node.dataset.ayah, 10);
        if (!isNaN(aNum) && aNum > 0) {
          settings.lastReadSurahId = state.currentSurahId;
          settings.lastReadAyahNum = aNum;
          saveSettings();
          recordVisitedAyah(state.currentSurahId, aNum);
          updateHeaderUI();
        }
        break;
      }
    }
  }

  // ==================== BOOTSTRAP ====================
  async function init() {
    applyTheme();
    applyTypography();
    applyPlaybackSpeed();
    setListeningMode(settings.isListeningMode);
    renderDrawerSurahList('');
    initAudioListeners();
    wireEvents();
    startReadingStatsLoop();
    syncWakeLock();

    await refreshOfflineKeySets();

    const startSurahId = settings.openLastReadOnStartup ? settings.lastReadSurahId : settings.lastSurahId;
    const startAyah = settings.openLastReadOnStartup ? settings.lastReadAyahNum : null;
    await loadSurah(startSurahId, {
      autoPlay: false,
      initialAyah: startAyah,
      preserveTrackIndex: settings.openLastReadOnStartup ? null : settings.lastTrackIndex
    });

    // Silent background Google Sheet CSV refresh on startup
    refreshSheetTimestamps(false);

    // Initialize Firebase Cloud Sync (loads SDK lazily and attaches auth listener)
    initWebFirebaseSync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
