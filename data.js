/* Al-Quran Web — Metadata, Reciters, Translation Sources, Embedded Timestamps & IndexedDB Offline Storage */

window.QURAN_DATA = (() => {
  const GITHUB_DOWNLOAD_BASE = 'https://github.com/shafin-protic/Quran.com/releases/download/Audio/';
  const SHEET_CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSx2oo6lqW72Hx060xVQG9CjkB6SsGHK0-0rv-tCmR7_Q9skkjZU5uB8Hh0tgQU-AsTDa1yWw921ejF/pub?output=csv';
  const FALLBACK_EVERYAYAH_BASE = 'https://everyayah.com/data/Abdurrahmaan_As-Sudais_192kbps/';

  const RECITER_OPTIONS = [
    {
      id: 'alafasy',
      displayName: 'Al-Afasy',
      subtitle: 'Mishary Rashid Al-Afasy (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: 123,
      mp3QuranServer: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/',
      mp3QuranSearchTerms: ['mishary alafasy', 'alafasy', 'alfasy'],
      qdcId: 7,
      everyAyahFolder: 'Alafasy_128kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'sudais',
      displayName: 'Sheikh Sudais',
      subtitle: 'Abdur-Rahman as-Sudais (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: 54,
      mp3QuranServer: 'https://cdn.mp3quran.net/audio/abdulrahman-sudais/r1/',
      mp3QuranSearchTerms: ['abdulrahman alsudais', 'sudais', 'al-sudais'],
      qdcId: 3,
      everyAyahFolder: 'Abdurrahmaan_As-Sudais_192kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'shuraim',
      displayName: 'Saud Shuraim',
      subtitle: "Sa'ud ash-Shuraim (Full Quran • MP3Quran & synced timings)",
      mp3QuranReadId: 31,
      mp3QuranServer: 'https://cdn.mp3quran.net/audio/saud-shuraim/r1/',
      mp3QuranSearchTerms: ['saud al-shuraim', 'shuraim', 'shuraym'],
      qdcId: 10,
      everyAyahFolder: 'Saood_ash-Shuraym_128kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'dussary',
      displayName: 'Yasser Ad-Dussary',
      subtitle: 'Yasser Al-Dosari (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server11.mp3quran.net/yasser/',
      mp3QuranSearchTerms: ['yasser al-dosari', 'dosari', 'dussary', 'yasser'],
      qdcId: null,
      everyAyahFolder: 'Yasser_Ad-Dussary_128kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'bukhatir',
      displayName: 'Salaah AbdulRahman Bukhatir',
      subtitle: 'Salah Bukhatir (Full Quran • MP3Quran & EveryAyah)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server8.mp3quran.net/bu_khtr/',
      mp3QuranSearchTerms: ['salah bukhatir', 'bukhatir'],
      qdcId: null,
      everyAyahFolder: 'Salaah_AbdulRahman_Bukhatir_128kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'alqatami',
      displayName: 'Nasser Alqatami',
      subtitle: 'Nasser Al-Qatami (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server6.mp3quran.net/qtm/',
      mp3QuranSearchTerms: ['nasser alqatami', 'qatami', 'alqatami'],
      qdcId: null,
      everyAyahFolder: 'Nasser_Alqatami_128kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'qasim',
      displayName: 'Muhsin Al Qasim',
      subtitle: 'Abdulmohsen Al-Qasim (Full Quran • MP3Quran & EveryAyah)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server8.mp3quran.net/qasm/',
      mp3QuranSearchTerms: ['abdulmohsen al-qasim', 'muhsin al qasim', 'qasim', 'al-qasim'],
      qdcId: null,
      everyAyahFolder: 'Muhsin_Al_Qasim_192kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'arakani',
      displayName: 'Abdul Wali Al Arakani',
      subtitle: 'Abdulwali Al-Arkani (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server9.mp3quran.net/arkani/',
      mp3QuranSearchTerms: ['abdulwali al-arkani', 'al-arkani', 'arakani', 'arkani'],
      qdcId: null,
      everyAyahFolder: null,
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'ghamadi',
      displayName: 'Saad Al-Ghamadi',
      subtitle: 'Saad Al-Ghamdi (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server7.mp3quran.net/s_gmd/',
      mp3QuranSearchTerms: ['saad al-ghamdi', 'ghamdi', 'ghamadi'],
      qdcId: null,
      everyAyahFolder: 'Ghamadi_40kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'juhani',
      displayName: 'Abdullah Awad al-Juhani',
      subtitle: 'Abdullah Al-Juhany (Full Quran • EveryAyah 128kbps direct)',
      mp3QuranReadId: null,
      mp3QuranServer: null,
      mp3QuranSearchTerms: [],
      qdcId: null,
      everyAyahFolder: 'Abdullaah_3awwaad_Al-Juhaynee_128kbps',
      preferDirectEveryAyah: true,
      isDefaultRecommended: false
    },
    {
      id: 'muaiqly',
      displayName: 'Maher Al Muaiqly',
      subtitle: 'Maher Al-Mueaqly (Full Quran • MP3Quran & synced timings)',
      mp3QuranReadId: null,
      mp3QuranServer: 'https://server12.mp3quran.net/maher/',
      mp3QuranSearchTerms: ['maher al-mueaqly', 'maher al meaqli', 'maher al muaiqly', 'muaiqly', 'mueaqly', 'meaqli'],
      qdcId: null,
      everyAyahFolder: 'MaherAlMuaiqly128kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: false
    },
    {
      id: 'master',
      displayName: 'Master Collection (Github)',
      subtitle: 'Default recommended • GitHub MP3 + Google Sheet timestamps',
      mp3QuranReadId: null,
      mp3QuranServer: null,
      mp3QuranSearchTerms: [],
      qdcId: null,
      everyAyahFolder: 'Abdurrahmaan_As-Sudais_192kbps',
      preferDirectEveryAyah: false,
      isDefaultRecommended: true
    }
  ];

  const TRANSLATION_SOURCES = [
    {
      id: 'taisirul_quran',
      displayName: 'Taisirul Quran (Tawheed Publication)',
      shortName: 'Taisirul Quran',
      subtitle: 'Bangla • Tawheed Publication (Quran.com API)',
      quranComResourceId: 161,
      quranEncKey: null
    },
    {
      id: 'sheikh_mujibur_rahman',
      displayName: 'Sheikh Mujibur Rahman',
      shortName: 'Mujibur Rahman',
      subtitle: 'Bangla • Darussalaam Publication (Quran.com API)',
      quranComResourceId: 163,
      quranEncKey: null
    },
    {
      id: 'abu_bakr_zakaria',
      displayName: 'Dr. Abu Bakr Muhammad Zakaria',
      shortName: 'Dr. Zakaria',
      subtitle: 'Bangla • King Fahd Complex (Quran.com & QuranEnc)',
      quranComResourceId: 213,
      quranEncKey: 'bengali_zakaria'
    }
  ];

  const SURAH_METADATA = [
    { id: 1, name: 'Al-Fatihah', ar: 'الفاتحة', ayahs: 7, type: 'Makki', icon: '🕋' },
    { id: 2, name: 'Al-Baqarah', ar: 'البقرة', ayahs: 286, type: 'Madani', icon: '🕌' },
    { id: 3, name: "Ali 'Imran", ar: 'آل عمران', ayahs: 200, type: 'Madani', icon: '🕌' },
    { id: 4, name: 'An-Nisa', ar: 'النساء', ayahs: 176, type: 'Madani', icon: '🕌' },
    { id: 5, name: "Al-Ma'idah", ar: 'المائدة', ayahs: 120, type: 'Madani', icon: '🕌' },
    { id: 6, name: "Al-An'am", ar: 'الأنعام', ayahs: 165, type: 'Makki', icon: '🕋' },
    { id: 7, name: "Al-A'raf", ar: 'الأعراف', ayahs: 206, type: 'Makki', icon: '🕋' },
    { id: 8, name: 'Al-Anfal', ar: 'الأنفال', ayahs: 75, type: 'Madani', icon: '🕌' },
    { id: 9, name: 'At-Tawbah', ar: 'التوبة', ayahs: 129, type: 'Madani', icon: '🕌' },
    { id: 10, name: 'Yunus', ar: 'يونس', ayahs: 109, type: 'Makki', icon: '🕋' },
    { id: 11, name: 'Hud', ar: 'هود', ayahs: 123, type: 'Makki', icon: '🕋' },
    { id: 12, name: 'Yusuf', ar: 'يوسف', ayahs: 111, type: 'Makki', icon: '🕋' },
    { id: 13, name: "Ar-Ra'd", ar: 'الرعد', ayahs: 43, type: 'Madani', icon: '🕌' },
    { id: 14, name: 'Ibrahim', ar: 'إبراهيم', ayahs: 52, type: 'Makki', icon: '🕋' },
    { id: 15, name: 'Al-Hijr', ar: 'الحجر', ayahs: 99, type: 'Makki', icon: '🕋' },
    { id: 16, name: 'An-Nahl', ar: 'النحل', ayahs: 128, type: 'Makki', icon: '🕋' },
    { id: 17, name: 'Al-Isra', ar: 'الإسراء', ayahs: 111, type: 'Makki', icon: '🕋' },
    { id: 18, name: 'Al-Kahf', ar: 'الكهف', ayahs: 110, type: 'Makki', icon: '🕋' },
    { id: 19, name: 'Maryam', ar: 'مريم', ayahs: 98, type: 'Makki', icon: '🕋' },
    { id: 20, name: 'Taha', ar: 'طه', ayahs: 135, type: 'Makki', icon: '🕋' },
    { id: 21, name: 'Al-Anbiya', ar: 'الأنبياء', ayahs: 112, type: 'Makki', icon: '🕋' },
    { id: 22, name: 'Al-Hajj', ar: 'الحج', ayahs: 78, type: 'Madani', icon: '🕌' },
    { id: 23, name: "Al-Mu'minun", ar: 'المؤمنون', ayahs: 118, type: 'Makki', icon: '🕋' },
    { id: 24, name: 'An-Nur', ar: 'النور', ayahs: 64, type: 'Madani', icon: '🕌' },
    { id: 25, name: 'Al-Furqan', ar: 'الفرقان', ayahs: 77, type: 'Makki', icon: '🕋' },
    { id: 26, name: "Ash-Shu'ara", ar: 'الشعراء', ayahs: 227, type: 'Makki', icon: '🕋' },
    { id: 27, name: 'An-Naml', ar: 'النمل', ayahs: 93, type: 'Makki', icon: '🕋' },
    { id: 28, name: 'Al-Qasas', ar: 'القصص', ayahs: 88, type: 'Makki', icon: '🕋' },
    { id: 29, name: "Al-'Ankabut", ar: 'العنكبوت', ayahs: 69, type: 'Makki', icon: '🕋' },
    { id: 30, name: 'Ar-Rum', ar: 'الروم', ayahs: 60, type: 'Makki', icon: '🕋' },
    { id: 31, name: 'Luqman', ar: 'لقمان', ayahs: 34, type: 'Makki', icon: '🕋' },
    { id: 32, name: 'As-Sajdah', ar: 'السجدة', ayahs: 30, type: 'Makki', icon: '🕋' },
    { id: 33, name: 'Al-Ahzab', ar: 'الأحزاب', ayahs: 73, type: 'Madani', icon: '🕌' },
    { id: 34, name: 'Saba', ar: 'سبأ', ayahs: 54, type: 'Makki', icon: '🕋' },
    { id: 35, name: 'Fatir', ar: 'فاطر', ayahs: 45, type: 'Makki', icon: '🕋' },
    { id: 36, name: 'Ya-Sin', ar: 'يس', ayahs: 83, type: 'Makki', icon: '🕋' },
    { id: 37, name: 'As-Saffat', ar: 'الصافات', ayahs: 182, type: 'Makki', icon: '🕋' },
    { id: 38, name: 'Sad', ar: 'ص', ayahs: 88, type: 'Makki', icon: '🕋' },
    { id: 39, name: 'Az-Zumar', ar: 'الزمر', ayahs: 75, type: 'Makki', icon: '🕋' },
    { id: 40, name: 'Ghafir', ar: 'غافر', ayahs: 85, type: 'Makki', icon: '🕋' },
    { id: 41, name: 'Fussilat', ar: 'فصلت', ayahs: 54, type: 'Makki', icon: '🕋' },
    { id: 42, name: 'Ash-Shura', ar: 'الشورى', ayahs: 53, type: 'Makki', icon: '🕋' },
    { id: 43, name: 'Az-Zukhruf', ar: 'الزخرف', ayahs: 89, type: 'Makki', icon: '🕋' },
    { id: 44, name: 'Ad-Dukhan', ar: 'الدخان', ayahs: 59, type: 'Makki', icon: '🕋' },
    { id: 45, name: 'Al-Jathiyah', ar: 'الجاثية', ayahs: 37, type: 'Makki', icon: '🕋' },
    { id: 46, name: 'Al-Ahqaf', ar: 'الأحقاف', ayahs: 35, type: 'Makki', icon: '🕋' },
    { id: 47, name: 'Muhammad', ar: 'محمد', ayahs: 38, type: 'Madani', icon: '🕌' },
    { id: 48, name: 'Al-Fath', ar: 'الفتح', ayahs: 29, type: 'Madani', icon: '🕌' },
    { id: 49, name: 'Al-Hujurat', ar: 'الحجرات', ayahs: 18, type: 'Madani', icon: '🕌' },
    { id: 50, name: 'Qaf', ar: 'ق', ayahs: 45, type: 'Makki', icon: '🕋' },
    { id: 51, name: 'Adh-Dhariyat', ar: 'الذاريات', ayahs: 60, type: 'Makki', icon: '🕋' },
    { id: 52, name: 'At-Tur', ar: 'الطور', ayahs: 49, type: 'Makki', icon: '🕋' },
    { id: 53, name: 'An-Najm', ar: 'النجم', ayahs: 62, type: 'Makki', icon: '🕋' },
    { id: 54, name: 'Al-Qamar', ar: 'القمر', ayahs: 55, type: 'Makki', icon: '🕋' },
    { id: 55, name: 'Ar-Rahman', ar: 'الرحمن', ayahs: 78, type: 'Madani', icon: '🕌' },
    { id: 56, name: "Al-Waqi'ah", ar: 'الواقعة', ayahs: 96, type: 'Makki', icon: '🕋' },
    { id: 57, name: 'Al-Hadid', ar: 'الحديد', ayahs: 29, type: 'Madani', icon: '🕌' },
    { id: 58, name: 'Al-Mujadila', ar: 'المجادلة', ayahs: 22, type: 'Madani', icon: '🕌' },
    { id: 59, name: 'Al-Hashr', ar: 'الحشر', ayahs: 24, type: 'Madani', icon: '🕌' },
    { id: 60, name: 'Al-Mumtahanah', ar: 'الممتحنة', ayahs: 13, type: 'Madani', icon: '🕌' },
    { id: 61, name: 'As-Saff', ar: 'الصف', ayahs: 14, type: 'Madani', icon: '🕌' },
    { id: 62, name: "Al-Jumu'ah", ar: 'الجمعة', ayahs: 11, type: 'Madani', icon: '🕌' },
    { id: 63, name: 'Al-Munafiqun', ar: 'المنافقون', ayahs: 11, type: 'Madani', icon: '🕌' },
    { id: 64, name: 'At-Taghabun', ar: 'التغابن', ayahs: 18, type: 'Madani', icon: '🕌' },
    { id: 65, name: 'At-Talaq', ar: 'الطلاق', ayahs: 12, type: 'Madani', icon: '🕌' },
    { id: 66, name: 'At-Tahrim', ar: 'التحريم', ayahs: 12, type: 'Madani', icon: '🕌' },
    { id: 67, name: 'Al-Mulk', ar: 'الملك', ayahs: 30, type: 'Makki', icon: '🕋' },
    { id: 68, name: 'Al-Qalam', ar: 'القلم', ayahs: 52, type: 'Makki', icon: '🕋' },
    { id: 69, name: 'Al-Haqqah', ar: 'الحاقة', ayahs: 52, type: 'Makki', icon: '🕋' },
    { id: 70, name: "Al-Ma'arij", ar: 'المعارج', ayahs: 44, type: 'Makki', icon: '🕋' },
    { id: 71, name: 'Nuh', ar: 'نوح', ayahs: 28, type: 'Makki', icon: '🕋' },
    { id: 72, name: 'Al-Jinn', ar: 'الجن', ayahs: 28, type: 'Makki', icon: '🕋' },
    { id: 73, name: 'Al-Muzzammil', ar: 'المزمل', ayahs: 20, type: 'Makki', icon: '🕋' },
    { id: 74, name: 'Al-Muddaththir', ar: 'المدثر', ayahs: 56, type: 'Makki', icon: '🕋' },
    { id: 75, name: 'Al-Qiyamah', ar: 'القيامة', ayahs: 40, type: 'Makki', icon: '🕋' },
    { id: 76, name: 'Al-Insan', ar: 'الإنسان', ayahs: 31, type: 'Madani', icon: '🕌' },
    { id: 77, name: 'Al-Mursalat', ar: 'المرسلات', ayahs: 50, type: 'Makki', icon: '🕋' },
    { id: 78, name: 'An-Naba', ar: 'النبأ', ayahs: 40, type: 'Makki', icon: '🕋' },
    { id: 79, name: "An-Nazi'at", ar: 'النازعات', ayahs: 46, type: 'Makki', icon: '🕋' },
    { id: 80, name: "'Abasa", ar: 'عبس', ayahs: 42, type: 'Makki', icon: '🕋' },
    { id: 81, name: 'At-Takwir', ar: 'التكوير', ayahs: 29, type: 'Makki', icon: '🕋' },
    { id: 82, name: 'Al-Infitar', ar: 'الانفطار', ayahs: 19, type: 'Makki', icon: '🕋' },
    { id: 83, name: 'Al-Mutaffifin', ar: 'المطففين', ayahs: 36, type: 'Makki', icon: '🕋' },
    { id: 84, name: 'Al-Inshiqaq', ar: 'الانشقاق', ayahs: 25, type: 'Makki', icon: '🕋' },
    { id: 85, name: 'Al-Buruj', ar: 'البروج', ayahs: 22, type: 'Makki', icon: '🕋' },
    { id: 86, name: 'At-Tariq', ar: 'الطارق', ayahs: 17, type: 'Makki', icon: '🕋' },
    { id: 87, name: "Al-A'la", ar: 'الأعلى', ayahs: 19, type: 'Makki', icon: '🕋' },
    { id: 88, name: 'Al-Ghashiyah', ar: 'الغاشية', ayahs: 26, type: 'Makki', icon: '🕋' },
    { id: 89, name: 'Al-Fajr', ar: 'الفجر', ayahs: 30, type: 'Makki', icon: '🕋' },
    { id: 90, name: 'Al-Balad', ar: 'البلد', ayahs: 20, type: 'Makki', icon: '🕋' },
    { id: 91, name: 'Ash-Shams', ar: 'الشمس', ayahs: 15, type: 'Makki', icon: '🕋' },
    { id: 92, name: 'Al-Layl', ar: 'الليل', ayahs: 21, type: 'Makki', icon: '🕋' },
    { id: 93, name: 'Ad-Duha', ar: 'الضحى', ayahs: 11, type: 'Makki', icon: '🕋' },
    { id: 94, name: 'Ash-Sharh', ar: 'الشرح', ayahs: 8, type: 'Makki', icon: '🕋' },
    { id: 95, name: 'At-Tin', ar: 'التين', ayahs: 8, type: 'Makki', icon: '🕋' },
    { id: 96, name: "Al-'Alaq", ar: 'العلق', ayahs: 19, type: 'Makki', icon: '🕋' },
    { id: 97, name: 'Al-Qadr', ar: 'القدر', ayahs: 5, type: 'Makki', icon: '🕋' },
    { id: 98, name: 'Al-Bayyinah', ar: 'البينة', ayahs: 8, type: 'Madani', icon: '🕌' },
    { id: 99, name: 'Az-Zalzalah', ar: 'الزلزلة', ayahs: 8, type: 'Madani', icon: '🕌' },
    { id: 100, name: "Al-'Adiyat", ar: 'العاديات', ayahs: 11, type: 'Makki', icon: '🕋' },
    { id: 101, name: "Al-Qari'ah", ar: 'القارعة', ayahs: 11, type: 'Makki', icon: '🕋' },
    { id: 102, name: 'At-Takathur', ar: 'التكاثر', ayahs: 8, type: 'Makki', icon: '🕋' },
    { id: 103, name: "Al-'Asr", ar: 'العصر', ayahs: 3, type: 'Makki', icon: '🕋' },
    { id: 104, name: 'Al-Humazah', ar: 'الهمزة', ayahs: 9, type: 'Makki', icon: '🕋' },
    { id: 105, name: 'Al-Fil', ar: 'الفيل', ayahs: 5, type: 'Makki', icon: '🕋' },
    { id: 106, name: 'Quraysh', ar: 'قريش', ayahs: 4, type: 'Makki', icon: '🕋' },
    { id: 107, name: "Al-Ma'un", ar: 'الماعون', ayahs: 7, type: 'Makki', icon: '🕋' },
    { id: 108, name: 'Al-Kawthar', ar: 'الكوثر', ayahs: 3, type: 'Makki', icon: '🕋' },
    { id: 109, name: 'Al-Kafirun', ar: 'الكافرون', ayahs: 6, type: 'Makki', icon: '🕋' },
    { id: 110, name: 'An-Nasr', ar: 'النصر', ayahs: 3, type: 'Madani', icon: '🕌' },
    { id: 111, name: 'Al-Masad', ar: 'المسد', ayahs: 5, type: 'Makki', icon: '🕋' },
    { id: 112, name: 'Al-Ikhlas', ar: 'الإخلاص', ayahs: 4, type: 'Makki', icon: '🕋' },
    { id: 113, name: 'Al-Falaq', ar: 'الفلق', ayahs: 5, type: 'Makki', icon: '🕋' },
    { id: 114, name: 'An-Nas', ar: 'الناس', ayahs: 6, type: 'Makki', icon: '🕋' }
  ];

  // Instant built-in Surah 1 for zero-latency first render even offline
  const BUILTIN_SURAH_1 = [
    { ayahNum: 1, text: 'بِسۡمِ اللهِ الرَّحۡمٰنِ الرَّحِيۡمِ' },
    { ayahNum: 2, text: 'اَلۡحَمۡدُ لِلّٰهِ رَبِّ الۡعٰلَمِيۡنَۙ‏' },
    { ayahNum: 3, text: 'الرَّحۡمٰنِ الرَّحِيۡمِۙ‏' },
    { ayahNum: 4, text: 'مٰلِكِ يَوۡمِ الدِّيۡنِؕ‏' },
    { ayahNum: 5, text: 'اِيَّاكَ نَعۡبُدُ وَاِيَّاكَ نَسۡتَعِيۡنُؕ‏' },
    { ayahNum: 6, text: 'اِهۡدِنَا الصِّرَاطَ الۡمُسۡتَقِيۡمَۙ‏' },
    { ayahNum: 7, text: 'صِرَاطَ الَّذِيۡنَ اَنۡعَمۡتَ عَلَيۡهِمۡ ۙ‏ غَيۡرِ الۡمَغۡضُوۡبِ عَلَيۡهِمۡ وَلَا الضَّآلِّيۡنَ‏' }
  ];

  // Bundled sheet_timestamps.csv snapshot (auto-refreshed live from Google Sheet)
  const DEFAULT_SHEET_CSV = `surah_id,verse_start,verse_end,start_time,end_time,duration
1,1,1,0,4.79,4.79
1,2,2,4.79,9.71,4.91
1,3,3,9.71,13.69,3.99
1,4,4,13.69,19.58,5.89
1,5,5,19.58,26.33,6.75
1,6,6,26.33,32.62,6.28
1,7,7,32.62,48.1,15.48
75,1,1,6.18,10.61,4.43
75,2,2,10.61,15.57,4.95
75,3,3,15.57,20.93,5.36
75,4,4,20.93,26.56,5.64
75,5,5,26.56,31.6,5.04
75,6,6,31.6,35.18,3.58
75,7,7,35.18,37.51,2.33
75,8,8,37.51,39.66,2.15
75,9,9,39.66,42.36,2.7
75,10,10,42.36,47.87,5.51
75,11,11,47.87,50.03,2.16
75,12,12,50.03,54.23,4.2
75,13,13,54.23,61.64,7.41
75,14,14,61.64,67.36,5.72
75,15,15,86.11,89.27,3.16
75,16,16,89.27,94.26,4.99
75,17,17,94.26,98.73,4.47
75,18,18,98.73,103.32,4.59
75,19,19,103.32,107.15,3.83
75,20,20,107.15,110.82,3.67
75,21,21,110.82,113.56,2.74
75,22,22,113.56,117.63,4.06
75,23,23,117.63,120.58,2.95
75,24,24,120.58,126.06,5.49
75,25,25,130.8,136,5.2
75,26,27,136,146,10
75,28,28,146,150.28,4.28
75,29,29,150.28,154.42,4.14
75,30,30,154.42,160.16,5.73
75,31,31,160.16,163.87,3.72
75,32,32,163.87,167.51,3.64
75,33,33,167.51,172.44,4.93
75,34,34,172.44,175.47,3.03
75,35,35,175.47,179.24,3.77
75,36,36,179.24,185.01,5.77
75,37,37,185.01,190.47,5.46
75,38,38,190.47,198.8,8.33
75,39,39,198.8,204.77,5.97
75,40,40,204.77,214.88,10.11
62,1,1,6.19,15.2,9.01
62,2,2,15.2,36.62,21.42
62,3,3,36.62,43.88,7.26
62,4,4,43.88,54.03,10.15
62,5,5,54.03,72.03,18
62,6,6,72.03,96.35,24.32
62,7,7,96.35,107.02,10.67
62,8,8,107.02,125.55,18.53
62,9,9,135.52,155.66,20.14
62,10,10,155.66,167.78,12.13
62,11,11,167.78,189.75,21.97
67,1,1,5.97,13.26,7.29
67,2,2,13.26,23.06,9.8
67,3,3,23.06,37.18,14.12
67,4,4,37.18,45.28,8.1
67,5,5,45.28,59.11,13.83
67,6,6,59.11,66.29,7.18
67,7,7,66.29,72.46,6.17
67,8,8,72.46,83.37,10.91
67,9,9,83.37,97.05,13.68
67,10,10,97.05,105.56,8.51
67,11,11,105.56,111.32,5.76
67,12,12,111.32,121.9,10.58
67,13,13,121.9,130.22,8.32
67,14,14,130.22,135.92,5.69
67,15,15,135.92,146.44,10.52
67,16,16,146.44,156.91,10.47
67,17,17,156.91,168.54,11.63
67,18,18,168.54,174.87,6.33
67,19,19,174.87,191.63,16.76
67,20,20,191.63,205.46,13.84
67,21,21,205.46,215.32,9.86
67,22,22,215.32,227.21,11.89
67,23,23,227.21,238.41,11.2
67,24,24,238.41,243.39,4.99
67,25,25,243.39,250.8,7.4
67,26,26,250.8,259.56,8.76
67,27,27,259.56,274.26,14.7
67,28,28,274.26,286.07,11.81
67,29,29,286.07,297.59,11.52
67,30,30,297.59,312.25,14.66
92,1,4,6.09,26.36,20.27
92,5,7,26.36,38.58,12.22
92,8,9,38.58,48.99,10.41
92,10,10,48.99,53.47,4.48
92,11,12,53.47,68.48,15.01
92,13,13,68.48,75.12,6.64
92,14,15,75.12,88.58,13.46
92,16,16,88.58,93.14,4.55
92,17,17,93.14,98.66,5.53
92,18,18,98.66,104.45,5.78
92,19,19,104.45,116.02,11.57
92,20,21,116.02,130.59,14.57
93,1,4,6.36,19.04,12.68
93,5,5,19.04,23.85,4.82
93,6,6,23.85,28.58,4.73
93,7,8,28.58,40.69,12.11
93,9,9,40.69,45.72,5.03
93,10,10,45.72,51.11,5.39
93,11,11,51.11,57.54,6.43
94,1,1,6.12,9.99,3.87
94,2,2,9.99,14.78,4.79
94,3,3,14.78,21.81,7.02
94,4,4,21.81,25.25,3.44
94,5,6,25.25,35.49,10.24
94,7,7,35.49,40.37,4.88
94,8,8,40.37,44.79,4.42
95,1,1,5.98,11.85,5.87
95,2,2,11.85,17.09,5.24
95,3,3,17.09,22,4.91
95,4,4,22,30.94,8.94
95,5,5,30.94,37.85,6.91
95,6,6,37.85,48.6,10.75
95,7,7,48.6,55.17,6.57
95,8,8,55.17,62.08,6.9
98,1,1,6.2,17.46,11.26
98,2,2,17.46,23.76,6.3
98,3,3,23.76,27.19,3.43
98,4,4,27.19,38.42,11.22
98,5,5,38.42,56.78,18.37
98,6,6,56.78,73.84,17.06
98,7,7,73.84,84.99,11.15
98,8,8,84.99,109.38,24.39
18,1,1,2.94,12.84,9.9
18,2,2,12.84,34.96,22.12
18,3,4,34.96,45.64,10.68
18,5,5,45.64,66.08,20.44
18,6,6,66.08,77.26,11.18
18,7,7,77.26,88.12,10.86
18,8,8,88.12,96.6,8.48
18,9,9,96.6,107.58,10.98
18,10,10,107.58,122.53,14.95
18,11,12,122.53,139.68,17.15
18,13,13,139.68,154.91,15.23
18,14,14,154.91,175.53,20.62
18,15,15,175.53,199.99,24.46
18,16,16,199.99,223.25,23.25
18,17,17,223.25,267.71,44.46
18,18,18,267.71,297.45,29.74
18,19,19,297.45,350.85,53.41
18,20,20,350.85,366.08,15.23
52,1,1,5.97,8.54,2.57
52,2,2,8.54,12.19,3.64
52,3,5,12.19,20.31,8.13
52,6,6,20.31,22.86,2.54
52,7,7,22.86,26.71,3.85
52,8,8,26.71,29.62,2.91
52,9,9,29.62,34.78,5.16
52,10,10,34.78,42.38,7.6
52,11,11,42.38,46.77,4.39
52,12,12,46.77,51.25,4.48
52,13,13,51.25,56.83,5.58
52,14,14,56.83,63,6.17
52,15,15,63,68.89,5.89
52,16,16,68.89,81.03,12.13
52,17,17,81.03,86.74,5.72
52,18,18,86.74,95.69,8.94
52,19,19,95.69,102.59,6.91
52,20,20,102.59,111.05,8.46
52,21,21,111.05,131.52,20.47
52,22,22,131.52,138.59,7.08
52,23,23,138.59,146.75,8.16
52,24,24,146.75,155.06,8.31
52,25,25,155.06,161.22,6.17
52,26,26,161.22,167.14,5.92
52,27,27,167.14,172.83,5.69
52,28,28,172.83,180.57,7.74
52,29,29,180.57,188.77,8.2
52,30,30,188.77,195.11,6.33
52,31,31,195.11,202.18,7.07
52,32,32,202.18,210.29,8.11
52,33,33,210.29,215.25,4.96
52,34,34,215.25,221.62,6.37
52,35,35,221.62,226.61,4.99
52,36,36,226.61,231.79,5.18
52,37,37,231.79,239.68,7.88
52,38,38,239.68,248.89,9.22
52,39,39,248.89,252.58,3.69
52,40,40,252.58,259.16,6.58
52,41,41,259.16,263.45,4.29
52,42,42,263.45,269.76,6.32
52,43,43,269.76,277.93,8.17
52,44,44,277.93,289.32,11.39
52,45,45,289.32,295.65,6.32
52,46,46,295.65,303.28,7.64
52,47,47,303.28,313.28,10
52,48,48,313.28,323.74,10.46
52,49,49,323.74,332.38,8.63
70,1,1,0,9.49,9.49
70,2,2,9.49,14.97,5.48
70,3,3,14.97,18.78,3.81
70,4,4,18.78,34,15.22
70,5,5,34,38.93,4.94
70,6,6,38.93,44.04,5.1
70,7,7,44.04,47.06,3.03
70,8,8,47.06,53.93,6.87
70,9,9,53.93,58,4.07
70,10,10,58,63.19,5.19
70,11,11,63.19,77.59,14.4
70,12,12,77.59,83.04,5.45
70,13,13,83.04,89.7,6.65
70,14,14,89.7,100.75,11.06
70,15,15,100.75,106.25,5.49
70,16,16,106.25,109.82,3.57
70,17,17,109.82,114.19,4.38
70,18,18,114.19,116.9,2.7
70,19,19,116.9,124.22,7.33
70,20,20,124.22,128.94,4.72
70,21,22,128.94,137.88,8.93
70,23,23,137.88,147.03,9.16
70,24,24,147.03,157.86,10.83
70,25,25,157.86,165.43,7.57
70,26,26,165.43,172.44,7.01
70,27,27,172.44,182.31,9.87
70,28,28,182.31,189.78,7.46
70,29,29,189.78,197.06,7.29
70,30,30,197.06,212.14,15.07
70,31,31,212.14,225.89,13.75
70,32,32,225.89,234.5,8.61
70,33,33,234.5,244.56,10.06
70,34,34,244.56,252.29,7.73
70,35,35,252.29,262.25,9.96
70,36,36,262.25,268.88,6.63
70,37,37,268.88,275.21,6.33
70,38,38,275.21,286.19,10.98
70,39,39,286.19,298.28,12.09
70,40,40,298.28,311.78,13.5
70,41,41,311.78,325.26,13.48
70,42,42,325.26,337.57,12.31
70,43,43,337.57,352.37,14.8
70,44,44,352.37,367.89,15.52`;

  // IndexedDB Wrapper for offline storage (Arabic text, Bangla translations, Reciter timings, Audio blobs)
  class QuranDB {
    constructor() {
      this.dbName = 'alquran_web_db';
      this.version = 1;
      this.dbPromise = null;
    }

    open() {
      if (this.dbPromise) return this.dbPromise;
      this.dbPromise = new Promise((resolve) => {
        if (!('indexedDB' in window)) {
          resolve(null);
          return;
        }
        try {
          const req = indexedDB.open(this.dbName, this.version);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('arabic_surahs')) {
              db.createObjectStore('arabic_surahs', { keyPath: 'surahId' });
            }
            if (!db.objectStoreNames.contains('translations')) {
              db.createObjectStore('translations', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('reciter_timings')) {
              db.createObjectStore('reciter_timings', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('audio_blobs')) {
              db.createObjectStore('audio_blobs', { keyPath: 'id' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      return this.dbPromise;
    }

    async get(storeName, key) {
      const db = await this.open();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }

    async put(storeName, value) {
      const db = await this.open();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).put(value);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }

    async delete(storeName, key) {
      const db = await this.open();
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).delete(key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }

    async getAllKeys(storeName) {
      const db = await this.open();
      if (!db) return [];
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).getAllKeys();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });
    }
  }

  function findReciterOption(reciterId) {
    return RECITER_OPTIONS.find(r => r.id === reciterId) || RECITER_OPTIONS[RECITER_OPTIONS.length - 1];
  }

  function findTranslationSource(sourceId) {
    return TRANSLATION_SOURCES.find(t => t.id === sourceId) || TRANSLATION_SOURCES[0];
  }

  function findSurahMeta(surahId) {
    return SURAH_METADATA.find(s => s.id === surahId) || SURAH_METADATA[0];
  }

  return {
    GITHUB_DOWNLOAD_BASE,
    SHEET_CSV_URL,
    FALLBACK_EVERYAYAH_BASE,
    RECITER_OPTIONS,
    TRANSLATION_SOURCES,
    SURAH_METADATA,
    BUILTIN_SURAH_1,
    DEFAULT_SHEET_CSV,
    findReciterOption,
    findTranslationSource,
    findSurahMeta,
    db: new QuranDB()
  };
})();
