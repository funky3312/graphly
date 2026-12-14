/**
 * Graphly to MP4 Standalone Converter Engine (web/stage/mp4/converter.js)
 * - Zero-touch isolated converter: drives a storage-sandboxed stage GraphApp iframe
 * - Supports .graphly / .graphly.html files and Graphly cloud share links (?s=...)
 * - Seamless board background & grid/lined/dot paper extension for 16:9 and 9:16
 * - WebCodecs H.264 + AAC (with Opus fallback) + Mp4Muxer fastStart in-memory output
 */
(() => {
  'use strict';

  const FPS = 30;
  const DEFAULT_STATIC_SLIDE_MS = 3000;
  const TARGET_SAMPLE_RATE = 48000;

  // Virtual Stylus Vector Paths (1:1 match with web/stage/index.html #virtualStylusPen)
  const STYLUS_PATHS = {
    penCap: 'M 15.6 11.0 L 17.5 12.9 C 18.7 14.1 18.7 16.0 17.5 17.2 L 17.2 17.5 C 16.0 18.7 14.1 18.7 12.9 17.5 L 11.0 15.6 Z',
    penBody: 'M 7.0 2.4 L 15.6 11.0 L 11.0 15.6 L 2.4 7.0 Z',
    penTip: 'M 0.4 0.4 L 7.0 2.4 L 2.4 7.0 Z',
    eraserHolder: 'M 11.2 4.6 L 19.0 12.4 C 20.5 13.9 20.5 16.3 19.0 17.8 L 17.8 19.0 C 16.3 20.5 13.9 20.5 12.4 19.0 L 4.6 11.2 Z',
    eraserRubber: 'M 1.0 1.0 C 2.3 -0.2 4.6 0.2 6.8 2.4 L 13.2 8.8 L 8.8 13.2 L 2.4 6.8 C 0.2 4.6 -0.2 2.3 1.0 1.0 Z',
    hlBand: 'M 17.6 11.0 L 19.5 12.9 C 20.7 14.1 20.7 16.0 19.5 17.2 L 17.2 19.5 C 16.0 20.7 14.1 20.7 12.9 19.5 L 11.0 17.6 Z',
    arrow: 'M 0.5 0.5 L 0.5 17.5 L 4.8 13.4 L 7.9 20.2 L 10.6 18.9 L 7.5 12.2 L 13.5 12.2 Z',
    pointer: 'M 0 0 L 0 10.5 L -2.6 8.6 A 1.6 1.6 0 0 0 -4.8 10.8 L -0.5 17.2 A 4.5 4.5 0 0 0 3.2 19.2 L 8.5 19.2 A 4.2 4.2 0 0 0 12.7 15.0 L 12.7 9.2 A 1.4 1.4 0 0 0 9.9 9.2 L 9.9 8.2 A 1.4 1.4 0 0 0 7.1 8.2 L 7.1 7.2 A 1.4 1.4 0 0 0 4.3 7.2 L 4.3 1.5 A 2.15 2.15 0 0 0 0 1.5 Z',
    grab: 'M2 8V2.5a1.5 1.5 0 0 1 3 0V7m0-5.5a1.5 1.5 0 0 1 3 0V7m0-4.5a1.5 1.5 0 0 1 3 0V8m0-3a1.5 1.5 0 0 1 3 0v6a6 6 0 0 1-6 6H6a6 6 0 0 1-5-2.7L-1.5 11a1.5 1.5 0 0 1 2.2-2L2 10.2V8Z',
    grabbing: 'M1 9V5.5a1.5 1.5 0 0 1 3 0V8m0-3a1.5 1.5 0 0 1 3 0V8m0-2.5a1.5 1.5 0 0 1 3 0V8m0-1.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6H5.5a6 6 0 0 1-5.2-3L-1 11.5a1.5 1.5 0 0 1 2-1.5Z',
    move: 'M 0 -11.5 L 3.8 -7.2 L 1.4 -7.2 L 1.4 -1.4 L 7.2 -1.4 L 7.2 -3.8 L 11.5 0 L 7.2 3.8 L 7.2 1.4 L 1.4 1.4 L 1.4 7.2 L 3.8 7.2 L 0 11.5 L -3.8 7.2 L -1.4 7.2 L -1.4 1.4 L -7.2 1.4 L -7.2 3.8 L -11.5 0 L -7.2 -3.8 L -7.2 -1.4 L -1.4 -1.4 L -1.4 -7.2 L -3.8 -7.2 Z',
    resizeArrow: 'M -11 0 L -6.2 -4.2 L -6.2 -1.6 L 6.2 -1.6 L 6.2 -4.2 L 11 0 L 6.2 4.2 L 6.2 1.6 L -6.2 1.6 L -6.2 4.2 Z',
    loupeArc: 'M 4.3 5.3 A 4.1 4.1 0 0 1 8.2 3.5'
  };

  const pathCache = {};
  function getPath2D(key) {
    if (!pathCache[key] && STYLUS_PATHS[key] && typeof Path2D !== 'undefined') {
      pathCache[key] = new Path2D(STYLUS_PATHS[key]);
    }
    return pathCache[key] || null;
  }

  const state = {
    engineReady: false,
    engineBootPromise: null,
    iframe: null,
    graphApp: null,
    loadedPack: null,
    loadedTitle: '',
    slides: [],
    selectedIndices: new Set(),
    aspectMode: 'auto', // 'auto' | '16:9' | 'original'
    qualityMode: '1080p', // '1080p' | '720p'
    isConverting: false,
    cancelRequested: false,
    lastResultBlob: null,
    lastResultFileName: '',
    lastResultObjectUrl: '',
    wakeLockSentinel: null,
    activeRippleStartMs: -10000,
    prevStylusWasDrawing: false,
    prevStylusKind: 'pen'
  };

  // DOM References
  const els = {
    engineStatusDot: document.getElementById('engineStatusDot'),
    engineStatusText: document.getElementById('engineStatusText'),
    errorAlertBox: document.getElementById('errorAlertBox'),
    fileDropzone: document.getElementById('fileDropzone'),
    inputGraphlyFile: document.getElementById('inputGraphlyFile'),
    inputShareUrl: document.getElementById('inputShareUrl'),
    btnLoadShareUrl: document.getElementById('btnLoadShareUrl'),
    configCard: document.getElementById('configCard'),
    lblLoadedTitle: document.getElementById('lblLoadedTitle'),
    lblLoadedMeta: document.getElementById('lblLoadedMeta'),
    inputOutputFileName: document.getElementById('inputOutputFileName'),
    btnSelectRecordedOnly: document.getElementById('btnSelectRecordedOnly'),
    btnSelectAllSlides: document.getElementById('btnSelectAllSlides'),
    inputSlideRange: document.getElementById('inputSlideRange'),
    slideListGrid: document.getElementById('slideListGrid'),
    aspectRatioGroup: document.getElementById('aspectRatioGroup'),
    qualityGroup: document.getElementById('qualityGroup'),
    lblOutputSummary: document.getElementById('lblOutputSummary'),
    btnStartConvert: document.getElementById('btnStartConvert'),
    lblStartConvertBtn: document.getElementById('lblStartConvertBtn'),
    progressCard: document.getElementById('progressCard'),
    lblProgressStep: document.getElementById('lblProgressStep'),
    lblProgressPct: document.getElementById('lblProgressPct'),
    progressFillBar: document.getElementById('progressFillBar'),
    lblProgressDetail: document.getElementById('lblProgressDetail'),
    lblProgressEta: document.getElementById('lblProgressEta'),
    btnCancelConvert: document.getElementById('btnCancelConvert'),
    livePreviewCanvas: document.getElementById('livePreviewCanvas'),
    resultCard: document.getElementById('resultCard'),
    lblResultTitle: document.getElementById('lblResultTitle'),
    lblResultMeta: document.getElementById('lblResultMeta'),
    btnDownloadAgain: document.getElementById('btnDownloadAgain'),
    resultVideoPlayer: document.getElementById('resultVideoPlayer'),
    hiddenStageHost: document.getElementById('hiddenStageHost'),
    sandboxStageIframe: document.getElementById('sandboxStageIframe')
  };

  function showError(msg) {
    if (!els.errorAlertBox) return;
    if (!msg) {
      els.errorAlertBox.textContent = '';
      els.errorAlertBox.classList.remove('show');
      return;
    }
    els.errorAlertBox.textContent = msg;
    els.errorAlertBox.classList.add('show');
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function sanitizeFileName(name) {
    const cleaned = String(name || '')
      .replace(/[\s.]+$/, '')
      .replace(/\.(?:graphly(?:\.html)?|mp4|json)$/i, '')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .trim();
    return cleaned || 'Graphly_Lecture';
  }

  function toEvenInt(val, minVal = 2) {
    const n = Math.max(minVal, Math.round(Number(val) || minVal));
    return (n % 2 === 0) ? n : (n + 1);
  }

  // iPadOS / Android file input accept guard (prevents .graphly greyed out in Files app)
  function syncMobileFilePickerAccept() {
    if (!els.inputGraphlyFile) return;
    const ua = navigator.userAgent || '';
    const isMobileOrPad = /iPad|iPhone|iPod|Android/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isMobileOrPad) {
      els.inputGraphlyFile.removeAttribute('accept');
    }
  }

  // ============================================================================
  // 1. Sandboxed Stage Engine Boot (0-byte touch on main app + 0 storage mutation)
  // ============================================================================
  async function bootSandboxEngine() {
    if (state.engineReady && state.graphApp) return state.graphApp;
    if (state.engineBootPromise) return state.engineBootPromise;

    state.engineBootPromise = (async () => {
      try {
        els.engineStatusText.textContent = '렌더링 엔진 초기화 중...';
        const stageBaseHref = new URL('../', window.location.href).href;
        const res = await fetch(new URL('../index.html', window.location.href).href, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`스테이지 엔진 로드 실패 (HTTP ${res.status})`);
        }
        let htmlText = await res.text();

        // Inject base URL + storage Copy-on-Write sandbox + clean replay CSS right after <head>
        const sandboxInjection = `
<base href="${stageBaseHref}">
<script>
(function() {
  // In-memory storage sandbox: prevents converter iframe from mutating user's live workspace settings/backups
  const memLocal = new Map();
  const memSession = new Map();
  memLocal.set('graphly_intro_dismissed_v1', '1');
  memLocal.set('graphly_has_visited_v1', '1');
  try {
    const origGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function(key) {
      const k = String(key);
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      if (map.has(k)) return map.get(k);
      if (/autobackup|unsaved|draft|last_pdf|recent_work/i.test(k)) return null;
      try { return origGetItem.call(this, k); } catch (_) { return null; }
    };
    Storage.prototype.setItem = function(key, val) {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      map.set(String(key), String(val));
    };
    Storage.prototype.removeItem = function(key) {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      map.delete(String(key));
    };
    Storage.prototype.clear = function() {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      map.clear();
    };
  } catch (_) {}

  // Prevent redundant service worker registration inside hidden renderer
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function() { return Promise.resolve({}); };
    }
  } catch (_) {}
})();
</script>
<style id="mp4CleanStageOverrides">
  #sidebarRail, #railDrawer, #rightActionToolbar, #inkFloatingToolbar, #quickPillRemote,
  #lessonPlaylistNavBar, #audioSyncFloatingBar, #btnAudioCenterPlayPause, #audioCenterActionFlash,
  #wrapAudioRecordToggle, #wrapStealthRecordDot, #panelAudioRecordActions, #panelStealthRecordActions,
  #btnRestoreAllUITab, #toastMsg, #smartNoteViewerOverlay, #viewerGraphTouchBar, #sharedResetBar,
  #introWelcomeOverlay, #modalIntroWelcome, .intro-welcome-backdrop, .smart-modal-backdrop,
  .cloud-modal-backdrop, .cloud-dup-modal-backdrop, #lassoActionFloatingBar, #curveContextBar,
  #pwRegionPopover, #graphlyDesktopTitlebar, #audioLectureEndingOverlay, .problem-card-resize-handle,
  .problem-card-actions {
    display: none !important;
    opacity: 0 !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
  }
</style>`;

        if (/<head[^>]*>/i.test(htmlText)) {
          htmlText = htmlText.replace(/<head[^>]*>/i, (m) => m + sandboxInjection);
        } else {
          htmlText = sandboxInjection + htmlText;
        }

        const iframe = els.sandboxStageIframe;
        // Load real same-origin HTTP(S) shell first so window.location.protocol stays 'https:' (not 'about:srcdoc'),
        // ensuring Firestore REST & Cloud Share readers pass protocol checks seamlessly.
        await new Promise((resolve, reject) => {
          const shellTimeout = setTimeout(() => reject(new Error('샌드박스 프레임 로드 시간 초과')), 10000);
          iframe.onload = () => {
            clearTimeout(shellTimeout);
            resolve();
          };
          iframe.src = './stage-runner.html?v=' + Date.now();
        });

        const runnerDoc = iframe.contentDocument;
        runnerDoc.open();
        runnerDoc.write(htmlText);
        runnerDoc.close();

        await new Promise((resolve, reject) => {
          const timeoutId = setTimeout(() => reject(new Error('렌더링 엔진 부팅 시간이 초과되었습니다.')), 25000);
          const checkReady = () => {
            try {
              const win = iframe.contentWindow;
              if (win && win.graphApp && win.graphApp.canvas && typeof win.graphApp.render === 'function') {
                clearTimeout(timeoutId);
                resolve();
                return;
              }
            } catch (_) { }
            setTimeout(checkReady, 60);
          };
          setTimeout(checkReady, 80);
        });

        const win = iframe.contentWindow;
        const app = win.graphApp;

        // Neutralize any IndexedDB workspace auto-backup writes or blocking modals inside sandbox
        app._saveWorkspaceAutoBackup = async () => { };
        app._clearWorkspaceAutoBackup = async () => { };
        app._maybeOfferWorkspaceAutoBackupRestore = async () => false;
        app._maybeOfferSharedHomeworkAutoBackupRestore = async () => false;
        app.promptCloudConfirmDialog = async () => true;
        app.hasUnsavedEditsBeforeFileOpen = () => false;
        if (typeof app.closeIntroWelcomeModal === 'function') {
          try { app.closeIntroWelcomeModal(true); } catch (_) { }
        }

        state.iframe = iframe;
        state.graphApp = app;
        state.engineReady = true;
        els.engineStatusDot.classList.remove('error');
        els.engineStatusDot.classList.add('ready');
        els.engineStatusText.textContent = '렌더링 엔진 준비 완료';
        return app;
      } catch (err) {
        els.engineStatusDot.classList.add('error');
        els.engineStatusText.textContent = '엔진 초기화 실패';
        showError(`렌더링 엔진 준비 중 오류가 발생했습니다: ${err.message || err}`);
        state.engineBootPromise = null;
        throw err;
      }
    })();

    return state.engineBootPromise;
  }

  // ============================================================================
  // 2. Source Loaders (.graphly / .graphly.html File & Share URL)
  // ============================================================================
  function slideHasValidAudio(slide) {
    if (!slide || !slide.audioSyncData) return false;
    const sync = slide.audioSyncData;
    const dur = Number(sync.durationMs) || 0;
    if (dur <= 0) return false;
    const hasSegs = Array.isArray(sync.audioSegments) && sync.audioSegments.length > 0;
    const hasUrl = typeof sync.audioDataUrl === 'string' && sync.audioDataUrl.length > 16;
    return Boolean(hasSegs || hasUrl || sync._compact);
  }

  function getSlideDurationMs(slide) {
    if (slideHasValidAudio(slide)) {
      return Math.max(200, Math.round(Number(slide.audioSyncData.durationMs) || 1000));
    }
    return DEFAULT_STATIC_SLIDE_MS;
  }

  function ensureEmbeddedPdfPropagated(slides) {
    if (!Array.isArray(slides) || slides.length <= 1) return;
    const pdfByUid = new Map();
    let firstPdfB64 = '';
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      if (!s) continue;
      const b64 = s._embeddedPdfBase64 || (s.pdfPageBoardData && s.pdfPageBoardData._embeddedPdfBase64) || '';
      if (b64) {
        if (!firstPdfB64) firstPdfB64 = b64;
        const uid = s.pdfDocUid || (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) || '';
        if (uid && !pdfByUid.has(uid)) pdfByUid.set(uid, b64);
      }
    }
    if (!firstPdfB64 && pdfByUid.size === 0) return;
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      if (!s || s._embeddedPdfBase64) continue;
      const uid = s.pdfDocUid || (s.pdfPageBoardData && s.pdfPageBoardData.pdfDocUid) || '';
      if (uid && pdfByUid.has(uid)) {
        s._embeddedPdfBase64 = pdfByUid.get(uid);
      } else if (firstPdfB64 && (s.pdfPageBoardData || s.problemCardData)) {
        s._embeddedPdfBase64 = firstPdfB64;
      }
    }
  }

  async function extractPackFromAnyFile(app, file) {
    const name = String(file.name || '').toLowerCase();
    if (name.endsWith('.html') || name.endsWith('.htm')) {
      const text = await file.text();
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const scriptEl = doc.getElementById('graphly-package-json');
      if (scriptEl && scriptEl.textContent) {
        return await app._extractGraphlyPackFromText(scriptEl.textContent.trim());
      }
      return await app._extractGraphlyPackFromText(text);
    }
    return await app._extractGraphlyPackFromInput(file);
  }

  async function handleFileSelected(file) {
    if (!file || state.isConverting) return;
    showError('');
    try {
      const app = await bootSandboxEngine();
      els.engineStatusText.textContent = '파일 분석 중...';
      const pack = await extractPackFromAnyFile(app, file);
      if (!pack) {
        throw new Error('올바른 Graphly 수업 파일(.graphly)이 아닙니다.');
      }
      const slides = Array.isArray(pack.playlistSlides) && pack.playlistSlides.length > 0
        ? pack.playlistSlides
        : (pack.slideData ? [pack.slideData] : (pack.historyJson ? [pack] : []));
      if (!slides.length) {
        throw new Error('파일 안에 슬라이드 데이터가 없습니다.');
      }

      const fallbackTitle = sanitizeFileName(file.name);
      const deckTitle = (typeof pack.title === 'string' && pack.title.trim())
        ? pack.title.trim()
        : fallbackTitle;

      ensureEmbeddedPdfPropagated(slides);
      // Prime PDF pool in sandboxed GraphApp
      try {
        app.loadGraphlyPackObject(pack, deckTitle, false);
      } catch (_) { }

      applyLoadedDeck(pack, slides, deckTitle);
      els.engineStatusText.textContent = '자료 로드 완료';
    } catch (err) {
      els.engineStatusText.textContent = '렌더링 엔진 준비 완료';
      showError(err.message || '파일을 읽는 중 오류가 발생했습니다.');
    }
  }

  function parseShareShortId(rawInput) {
    const str = String(rawInput || '').trim();
    if (!str) return '';
    // Support pasted message containing a URL anywhere inside text
    const urlMatch = str.match(/https?:\/\/[^\s"'<>]+/i);
    const candidateUrl = urlMatch ? urlMatch[0] : str;
    try {
      const url = new URL(candidateUrl);
      const s = url.searchParams.get('s') || url.searchParams.get('cloud') || '';
      if (s && /^[A-Za-z0-9_-]{5,64}$/.test(s.trim())) return s.trim();
      const hm = (url.hash || '').match(/cloud=([A-Za-z0-9_-]{5,64})/);
      if (hm && hm[1]) return hm[1];
    } catch (_) { }
    const qm = str.match(/(?:\?|&|#)(?:s|cloud)=([A-Za-z0-9_-]{5,64})/);
    if (qm && qm[1]) return qm[1];
    if (/^[A-Za-z0-9_-]{6,40}$/.test(str)) return str;
    return '';
  }

  async function handleLoadShareUrl() {
    if (state.isConverting) return;
    showError('');
    const raw = els.inputShareUrl.value.trim();
    const shortId = parseShareShortId(raw);
    if (!shortId) {
      showError('올바른 Graphly 공유 링크(예: https://graphly.net/?s=...)를 입력해 주세요.');
      return;
    }

    els.btnLoadShareUrl.disabled = true;
    els.btnLoadShareUrl.textContent = '불러오는 중...';
    try {
      const app = await bootSandboxEngine();
      els.engineStatusText.textContent = '공유 링크 데이터 다운로드 중...';

      let unavailableReason = '';
      let capturedViewerPkg = null;
      const origShowUnavailable = app.showShareUnavailableModal;
      const origShowLocked = app.showPermanentShareLockedModal;
      const origShowDailyLimit = app.showShareDailyViewLimitModal;
      const origOpenViewer = app.openSmartNoteViewer;
      app.showShareUnavailableModal = (reason) => {
        unavailableReason = reason || 'not_found';
      };
      app.showPermanentShareLockedModal = () => {
        unavailableReason = 'locked';
      };
      app.showShareDailyViewLimitModal = () => {
        unavailableReason = 'daily_limit';
      };
      app.openSmartNoteViewer = async (loadedPkg) => {
        capturedViewerPkg = loadedPkg;
      };

      app._initialSharedCloudPkg = null;
      app._viewerPkg = null;
      try {
        await app.restoreFromCloudShareId(shortId, false);
      } finally {
        app.showShareUnavailableModal = origShowUnavailable;
        app.showPermanentShareLockedModal = origShowLocked;
        app.showShareDailyViewLimitModal = origShowDailyLimit;
        app.openSmartNoteViewer = origOpenViewer;
      }

      if (unavailableReason) {
        const msgMap = {
          expired: '유효기간이 만료된 공유 링크입니다.',
          deleted: '작성자에 의해 삭제된 공유 링크입니다.',
          locked: '일시 잠금된 공유 링크입니다.',
          daily_limit: '오늘의 일일 열람 한도를 초과한 공유 링크입니다.',
          not_found: '존재하지 않는 공유 링크입니다.'
        };
        throw new Error(msgMap[unavailableReason] || '공유 링크 데이터를 불러오지 못했습니다.');
      }

      let pkg = capturedViewerPkg || app._viewerPkg || app._initialSharedCloudPkg;
      if (!pkg || !Array.isArray(pkg.playlistSlides) || pkg.playlistSlides.length === 0) {
        throw new Error('공유 링크에서 슬라이드 데이터를 찾을 수 없습니다.');
      }

      els.engineStatusText.textContent = '해설 음성 데이터 다운로드 중...';
      if (typeof app._ensureCloudShareAudioLoaded === 'function') {
        pkg = await app._ensureCloudShareAudioLoaded(pkg);
      }

      const slides = pkg.playlistSlides;
      ensureEmbeddedPdfPropagated(slides);
      const deckTitle = (typeof pkg.title === 'string' && pkg.title.trim())
        ? pkg.title.trim()
        : `Graphly_Share_${shortId}`;

      try {
        app.loadGraphlyPackObject(pkg, deckTitle, false);
      } catch (_) { }

      applyLoadedDeck(pkg, slides, deckTitle);
      els.engineStatusText.textContent = '공유 링크 로드 완료';
    } catch (err) {
      els.engineStatusText.textContent = '렌더링 엔진 준비 완료';
      showError(err.message || '공유 링크를 불러오는 중 오류가 발생했습니다.');
    } finally {
      els.btnLoadShareUrl.disabled = false;
      els.btnLoadShareUrl.textContent = '불러오기';
    }
  }

  function applyLoadedDeck(pack, slides, title) {
    state.loadedPack = pack;
    state.slides = slides;
    state.loadedTitle = title;
    state.selectedIndices.clear();

    let recordedCount = 0;
    slides.forEach((s, idx) => {
      if (slideHasValidAudio(s)) {
        recordedCount++;
        state.selectedIndices.add(idx);
      }
    });
    // If no slide has audio recording, select all slides as 3s static slides so preview still works, with a gentle warning
    if (recordedCount === 0) {
      slides.forEach((_, idx) => state.selectedIndices.add(idx));
      showError('참고: 이 파일에는 음성·판서 녹화(🎙️)가 포함된 슬라이드가 없습니다. 변환 시 슬라이드당 3초 정지 영상으로 생성됩니다.');
    }

    els.lblLoadedTitle.textContent = title;
    els.inputOutputFileName.value = sanitizeFileName(title);
    els.inputSlideRange.value = '';
    els.configCard.style.display = 'block';
    els.resultCard.classList.remove('show');

    renderSlideChips();
    updateDeckAndOutputSummary();
  }

  function renderSlideChips() {
    els.slideListGrid.innerHTML = '';
    state.slides.forEach((slide, idx) => {
      const hasAud = slideHasValidAudio(slide);
      const durMs = getSlideDurationMs(slide);
      const isSel = state.selectedIndices.has(idx);

      const chip = document.createElement('div');
      chip.className = 'slide-chip' + (isSel ? ' selected' : '');
      chip.innerHTML = `
        <div class="slide-chip-left">
          <input type="checkbox" ${isSel ? 'checked' : ''} style="pointer-events:none; accent-color:#2563eb;">
          <span>${idx + 1}번 슬라이드</span>
        </div>
        <span class="slide-badge ${hasAud ? 'has-audio' : 'no-audio'}">
          ${hasAud ? ('🎙️ ' + formatDuration(durMs)) : '정지 3초'}
        </span>
      `;
      chip.addEventListener('click', () => {
        if (state.isConverting) return;
        if (state.selectedIndices.has(idx)) {
          state.selectedIndices.delete(idx);
        } else {
          state.selectedIndices.add(idx);
        }
        els.inputSlideRange.value = '';
        renderSlideChips();
        updateDeckAndOutputSummary();
      });
      els.slideListGrid.appendChild(chip);
    });
  }

  function applyRangeSpecString(spec) {
    const cleaned = String(spec || '').trim();
    if (!cleaned) return;
    const nextSet = new Set();
    const parts = cleaned.split(/[,\s]+/).filter(Boolean);
    const maxN = state.slides.length;
    for (const part of parts) {
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        let a = parseInt(m[1], 10);
        let b = parseInt(m[2], 10);
        if (a > b) [a, b] = [b, a];
        for (let k = Math.max(1, a); k <= Math.min(maxN, b); k++) {
          nextSet.add(k - 1);
        }
      } else if (/^\d+$/.test(part)) {
        const n = parseInt(part, 10);
        if (n >= 1 && n <= maxN) nextSet.add(n - 1);
      }
    }
    if (nextSet.size > 0) {
      state.selectedIndices = nextSet;
      renderSlideChips();
      updateDeckAndOutputSummary();
    }
  }

  function resolveOutputResolution(firstSlideStageW, firstSlideStageH) {
    const longSide = (state.qualityMode === '720p') ? 1280 : 1920;
    const shortSide = (state.qualityMode === '720p') ? 720 : 1080;
    const sw = Math.max(200, Number(firstSlideStageW) || 1440);
    const sh = Math.max(200, Number(firstSlideStageH) || 900);

    if (state.aspectMode === '16:9') {
      return { outW: longSide, outH: shortSide, label: `${longSide}×${shortSide} (16:9 가로)` };
    }
    if (state.aspectMode === 'original') {
      const aspect = sw / sh;
      let outW;
      let outH;
      if (aspect >= 1) {
        outW = longSide;
        outH = Math.round(longSide / aspect);
        if (outH > shortSide * 1.45) {
          outH = toEvenInt(shortSide * 1.35);
          outW = toEvenInt(outH * aspect);
        }
      } else {
        outH = longSide;
        outW = Math.round(longSide * aspect);
      }
      outW = toEvenInt(Math.min(1920, Math.max(320, outW)));
      outH = toEvenInt(Math.min(1920, Math.max(320, outH)));
      return { outW, outH, label: `${outW}×${outH} (원본 비율)` };
    }
    // 'auto': landscape -> 16:9, portrait -> 9:16
    if (sh > sw * 1.05) {
      return { outW: shortSide, outH: longSide, label: `${shortSide}×${longSide} (9:16 세로 표준)` };
    }
    return { outW: longSide, outH: shortSide, label: `${longSide}×${shortSide} (16:9 가로 표준)` };
  }

  function getSlideRecordedStageSize(slide) {
    const app = state.graphApp;
    if (app && slide && slide.audioSyncData) {
      try {
        const exp = slide.audioSyncData._compact
          ? app._expandAudioSyncData(app._fastCloneSlideValue(slide.audioSyncData))
          : slide.audioSyncData;
        const sz = app._getActiveAudioReplayStageSize(exp);
        if (sz && sz.w > 100 && sz.h > 100) return sz;
      } catch (_) { }
    }
    const w = Math.max(320, Number(slide && (slide.screenWidth || (slide.audioSyncData && slide.audioSyncData.stageW))) || 1440);
    const h = Math.max(240, Number(slide && (slide.screenHeight || (slide.audioSyncData && slide.audioSyncData.stageH))) || 900);
    return { w, h };
  }

  function updateDeckAndOutputSummary() {
    const totalSlides = state.slides.length;
    const recordedTotal = state.slides.filter(slideHasValidAudio).length;
    const orderedSelected = Array.from(state.selectedIndices).sort((a, b) => a - b);
    let totalDurMs = 0;
    orderedSelected.forEach(idx => {
      totalDurMs += getSlideDurationMs(state.slides[idx]);
    });

    els.lblLoadedMeta.textContent =
      `전체 ${totalSlides}장 (녹화 ${recordedTotal}장) · 선택 ${orderedSelected.length}장 · 총 길이 ${formatDuration(totalDurMs)}`;

    const firstSelSlide = orderedSelected.length > 0 ? state.slides[orderedSelected[0]] : state.slides[0];
    const firstSz = getSlideRecordedStageSize(firstSelSlide);
    const resInfo = resolveOutputResolution(firstSz.w, firstSz.h);

    els.lblOutputSummary.textContent =
      `출력 규격: ${resInfo.label} · MP4 (H.264 + AAC · ${FPS}fps) · 예상 길이 ${formatDuration(totalDurMs)}`;

    els.btnStartConvert.disabled = (orderedSelected.length === 0 || state.isConverting);
  }

  // ============================================================================
  // 3. Audio Segment Decoder & Sample-Exact 48kHz PCM Builder (Zero Drift)
  // ============================================================================
  function dataUrlToArrayBuffer(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const meta = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    if (meta.includes(';base64')) {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes.buffer;
    }
    const decoded = decodeURIComponent(body);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      bytes[i] = decoded.charCodeAt(i);
    }
    return bytes.buffer;
  }

  async function resampleAudioBuffer(srcBuffer, targetSampleRate, numChannels) {
    if (srcBuffer.sampleRate === targetSampleRate && srcBuffer.numberOfChannels >= numChannels) {
      const out = [];
      for (let ch = 0; ch < numChannels; ch++) {
        const srcCh = Math.min(ch, srcBuffer.numberOfChannels - 1);
        out.push(new Float32Array(srcBuffer.getChannelData(srcCh)));
      }
      return out;
    }
    const targetFrames = Math.max(1, Math.round(srcBuffer.duration * targetSampleRate));
    const offlineCtx = new OfflineAudioContext(numChannels, targetFrames, targetSampleRate);
    const srcNode = offlineCtx.createBufferSource();
    srcNode.buffer = srcBuffer;
    srcNode.connect(offlineCtx.destination);
    srcNode.start(0);
    const rendered = await offlineCtx.startRendering();
    const out = [];
    for (let ch = 0; ch < numChannels; ch++) {
      const srcCh = Math.min(ch, rendered.numberOfChannels - 1);
      out.push(new Float32Array(rendered.getChannelData(srcCh)));
    }
    return out;
  }

  async function buildSlidePcmChannels(decodeCtx, expandedSync, slideDurMs, sampleRate, numChannels) {
    const exactSamples = Math.max(1, Math.round((slideDurMs / 1000) * sampleRate));
    const channels = [];
    for (let ch = 0; ch < numChannels; ch++) {
      channels.push(new Float32Array(exactSamples));
    }
    if (!expandedSync) return { channels, sampleCount: exactSamples };

    const rawSegs = (Array.isArray(expandedSync.audioSegments) && expandedSync.audioSegments.length > 0)
      ? expandedSync.audioSegments
      : (expandedSync.audioDataUrl ? [{
        startMs: 0,
        endMs: slideDurMs,
        durationMs: slideDurMs,
        audioDataUrl: expandedSync.audioDataUrl
      }] : []);

    const fadeSamples = Math.min(192, Math.floor(sampleRate * 0.004)); // 4ms anti-click micro-fade

    for (let i = 0; i < rawSegs.length; i++) {
      const seg = rawSegs[i];
      if (!seg || !seg.audioDataUrl || seg._isSilentStub) continue;
      if (state.graphApp && typeof state.graphApp._isSilentStubAudioSegment === 'function' && state.graphApp._isSilentStubAudioSegment(seg)) {
        continue;
      }
      try {
        const arrBuf = dataUrlToArrayBuffer(seg.audioDataUrl);
        if (!arrBuf || arrBuf.byteLength < 32) continue;
        const decoded = await decodeCtx.decodeAudioData(arrBuf.slice(0));
        const resampled = await resampleAudioBuffer(decoded, sampleRate, numChannels);

        const startSample = Math.max(0, Math.round(((Number(seg.startMs) || 0) / 1000) * sampleRate));
        const maxSegEndSample = (typeof seg.endMs === 'number' && seg.endMs > (seg.startMs || 0))
          ? Math.min(exactSamples, Math.round((seg.endMs / 1000) * sampleRate))
          : exactSamples;
        const copyLen = Math.max(0, Math.min(resampled[0].length, maxSegEndSample - startSample));
        if (copyLen <= 0) continue;

        for (let ch = 0; ch < numChannels; ch++) {
          const dst = channels[ch];
          const src = resampled[ch];
          for (let k = 0; k < copyLen; k++) {
            let gain = 1.0;
            if (k < fadeSamples) gain = k / fadeSamples;
            else if (k > copyLen - fadeSamples) gain = Math.max(0, (copyLen - k) / fadeSamples);
            const idx = startSample + k;
            if (idx < exactSamples) {
              dst[idx] = Math.max(-1, Math.min(1, src[k] * gain));
            }
          }
        }
      } catch (audioErr) {
        console.warn('[MP4 Converter] Audio segment decode skipped (kept silent):', audioErr);
      }
    }

    return { channels, sampleCount: exactSamples };
  }

  // ============================================================================
  // 4. High-DPI Frame Compositor (Seamless Board Paper + Cards + Stickers + Stylus)
  // ============================================================================
  function drawSeamlessExtendedBoardPaper(outCtx, outW, outH, offsetX, offsetY, fitScale, app, curTheme) {
    if (!app.isGraphCovered || app.pdfPageBoardData) return;
    const paperType = app.boardPaperType;
    if (!paperType || paperType === 'blank') return;

    const isLight = Boolean((curTheme && curTheme.isLight) || app.isMonochromeMode);
    const bz = app.boardZoom || 1.0;
    const baseStep = (paperType === 'lined') ? 40 : 34;
    let step = baseStep * bz;
    while (step < 18) step *= 2;
    while (step > 76) step /= 2;

    const scaledStep = step * fitScale;
    if (scaledStep < 6) return;

    const origin = app.boardToScreen(0, 0);
    const globalOriginX = offsetX + origin.x * fitScale;
    const globalOriginY = offsetY + origin.y * fitScale;
    const startX = ((globalOriginX % scaledStep) + scaledStep) % scaledStep;
    const startY = ((globalOriginY % scaledStep) + scaledStep) % scaledStep;

    outCtx.save();
    if (paperType === 'grid') {
      outCtx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.25)' : 'rgba(255, 255, 255, 0.075)';
      outCtx.lineWidth = Math.max(1, fitScale);
      outCtx.beginPath();
      for (let x = startX; x <= outW; x += scaledStep) {
        const rx = Math.round(x) + 0.5;
        outCtx.moveTo(rx, 0);
        outCtx.lineTo(rx, outH);
      }
      for (let y = startY; y <= outH; y += scaledStep) {
        const ry = Math.round(y) + 0.5;
        outCtx.moveTo(0, ry);
        outCtx.lineTo(outW, ry);
      }
      outCtx.stroke();
    } else if (paperType === 'lined') {
      outCtx.strokeStyle = isLight ? 'rgba(148, 163, 184, 0.32)' : 'rgba(255, 255, 255, 0.10)';
      outCtx.lineWidth = Math.max(1, fitScale);
      outCtx.beginPath();
      for (let y = startY; y <= outH; y += scaledStep) {
        const ry = Math.round(y) + 0.5;
        outCtx.moveTo(0, ry);
        outCtx.lineTo(outW, ry);
      }
      outCtx.stroke();
    } else if (paperType === 'dot') {
      outCtx.fillStyle = isLight ? 'rgba(100, 116, 139, 0.34)' : 'rgba(255, 255, 255, 0.18)';
      const r = 1.3 * fitScale;
      outCtx.beginPath();
      for (let x = startX; x <= outW; x += scaledStep) {
        for (let y = startY; y <= outH; y += scaledStep) {
          outCtx.moveTo(x + r, y);
          outCtx.arc(x, y, r, 0, Math.PI * 2);
        }
      }
      outCtx.fill();
    }
    outCtx.restore();
  }

  function drawStickerRect(ctx, x, y, w, h, revealed, scale) {
    if (w < 4 || h < 4) return;
    const r = Math.min(7 * scale, w / 3, h / 3);
    ctx.save();
    if (revealed) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
      else ctx.rect(x, y, w, h);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.06)';
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, 1.5 * scale);
      ctx.setLineDash([5 * scale, 4 * scale]);
      ctx.strokeStyle = 'rgba(202, 138, 4, 0.72)';
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.shadowColor = 'rgba(15, 23, 42, 0.20)';
      ctx.shadowBlur = 7 * scale;
      ctx.shadowOffsetY = 2 * scale;
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(0.68, '#fde08a');
      grad.addColorStop(0.7, '#fde047');
      grad.addColorStop(1, '#facc15');
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
      else ctx.rect(x, y, w, h);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = Math.max(1.2, 1.4 * scale);
      ctx.strokeStyle = '#eab308';
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBoardStickersOnOutput(outCtx, offsetX, offsetY, fitScale, app) {
    if (!Array.isArray(app.boardStickers) || app.boardStickers.length === 0) return;
    const pdfClip = (app.isGraphCovered && app.pdfPageBoardData && app._lastPdfPageScreenRect && app._lastPdfPageScreenRect.w > 2)
      ? app._lastPdfPageScreenRect
      : null;

    outCtx.save();
    if (pdfClip) {
      outCtx.beginPath();
      outCtx.rect(
        offsetX + pdfClip.x * fitScale,
        offsetY + pdfClip.y * fitScale,
        pdfClip.w * fitScale,
        pdfClip.h * fitScale
      );
      outCtx.clip();
    }
    for (let i = 0; i < app.boardStickers.length; i++) {
      const stk = app.boardStickers[i];
      if (!stk) continue;
      const rect = app.getBoardStickerScreenRect(stk);
      if (!rect || rect.w < 4 || rect.h < 4) continue;
      drawStickerRect(
        outCtx,
        offsetX + rect.x * fitScale,
        offsetY + rect.y * fitScale,
        rect.w * fitScale,
        rect.h * fitScale,
        Boolean(stk.revealed),
        fitScale
      );
    }
    outCtx.restore();
  }

  function flushPendingPipCardRenders(app, doc) {
    const win = doc.defaultView;
    const flushOne = (widget, cardRef) => {
      if (!widget) return;
      if (widget._pipRenderRafId && win) {
        try { win.cancelAnimationFrame(widget._pipRenderRafId); } catch (_) { }
        widget._pipRenderRafId = null;
      }
      if (widget.style.display !== 'none' && !widget.classList.contains('minimized') && typeof app.renderPipGraphCard === 'function') {
        try { app.renderPipGraphCard(cardRef); } catch (_) { }
      }
    };
    flushOne(doc.getElementById('graphCardWidget'), 'primary');
    if (Array.isArray(app.extraGraphCards)) {
      app.extraGraphCards.forEach(c => {
        if (c && c.el) flushOne(c.el, c);
      });
    }
  }

  function drawFloatingCardsOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc) {
    const win = doc.defaultView;
    const canvasRect = app.canvas ? app.canvas.getBoundingClientRect() : { left: 0, top: 0 };
    const cardEls = Array.from(
      doc.querySelectorAll('#problemCardWidget, .extra-problem-card-widget, #graphCardWidget, .extra-graph-card-widget')
    ).filter(el => {
      if (!el || el.style.display === 'none') return false;
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });

    if (cardEls.length === 0) return;

    cardEls.sort((a, b) => {
      const zA = parseInt(a.style.zIndex || win.getComputedStyle(a).zIndex, 10) || 150;
      const zB = parseInt(b.style.zIndex || win.getComputedStyle(b).zIndex, 10) || 150;
      return zA - zB;
    });

    const isLight = doc.body.classList.contains('theme-light') || app.isMonochromeMode;

    cardEls.forEach(el => {
      const isMin = el.classList.contains('minimized');
      const headerEl = el.querySelector('.problem-card-header');
      const bodyEl = el.querySelector('.problem-card-body');
      const titleEl = el.querySelector('.card-title-text');
      const titleText = titleEl ? titleEl.textContent.trim() : '';

      if (isMin && headerEl) {
        const hRect = headerEl.getBoundingClientRect();
        if (hRect.width > 1 && hRect.height > 1) {
          const hx = offsetX + (hRect.left - canvasRect.left) * fitScale;
          const hy = offsetY + (hRect.top - canvasRect.top) * fitScale;
          const hw = hRect.width * fitScale;
          const hh = hRect.height * fitScale;
          outCtx.save();
          outCtx.fillStyle = isLight ? '#f8fafc' : '#0f172a';
          outCtx.strokeStyle = isLight ? '#cbd5e1' : '#334155';
          outCtx.lineWidth = Math.max(1, fitScale);
          outCtx.beginPath();
          if (outCtx.roundRect) outCtx.roundRect(hx, hy, hw, hh, 8 * fitScale);
          else outCtx.rect(hx, hy, hw, hh);
          outCtx.fill();
          outCtx.stroke();
          outCtx.fillStyle = isLight ? '#1e293b' : '#f1f5f9';
          outCtx.font = `700 ${Math.round(12 * fitScale)}px "Pretendard", sans-serif`;
          outCtx.textBaseline = 'middle';
          outCtx.textAlign = 'left';
          outCtx.fillText('▸ ' + titleText, hx + 10 * fitScale, hy + hh / 2);
          outCtx.restore();
        }
        return;
      }

      if (!bodyEl) return;
      const bRect = bodyEl.getBoundingClientRect();
      if (bRect.width <= 1 || bRect.height <= 1) return;

      const bx = offsetX + (bRect.left - canvasRect.left) * fitScale;
      const by = offsetY + (bRect.top - canvasRect.top) * fitScale;
      const bw = bRect.width * fitScale;
      const bh = bRect.height * fitScale;

      const isGraphCard = Boolean(
        el.id === 'graphCardWidget' ||
        el.classList.contains('extra-graph-card-widget') ||
        el.classList.contains('graph-card-widget')
      );

      const liveGraphCvs = isGraphCard
        ? bodyEl.querySelector('.graph-card-live-canvas, .pip-graph-live-canvas')
        : null;
      const hasLiveGraph = Boolean(
        liveGraphCvs &&
        liveGraphCvs.style.display !== 'none' &&
        liveGraphCvs.width > 4 &&
        liveGraphCvs.height > 4
      );
      const imgEl = bodyEl.querySelector('.problem-card-img');

      let baseSource = null;
      if (hasLiveGraph) {
        baseSource = liveGraphCvs;
      } else if (el.id === 'problemCardWidget' && app.problemCardImage && ((app.problemCardImage.width > 4 && !app.problemCardImage._evicted) || app.problemCardImage.naturalWidth > 4)) {
        baseSource = app.problemCardImage;
      } else if (el.id === 'graphCardWidget' && app.graphCardImage && ((app.graphCardImage.width > 4 && !app.graphCardImage._evicted) || app.graphCardImage.naturalWidth > 4)) {
        baseSource = app.graphCardImage;
      } else if (el.classList.contains('extra-problem-card-widget') && Array.isArray(app.extraProblemCards)) {
        const found = app.extraProblemCards.find(c => c && c.el === el && c.sourceCanvas && !c.sourceCanvas._evicted && c.sourceCanvas.width > 4);
        baseSource = (found && found.sourceCanvas) ? found.sourceCanvas : imgEl;
      } else if (el.classList.contains('extra-graph-card-widget') && Array.isArray(app.extraGraphCards)) {
        const found = app.extraGraphCards.find(c => c && c.el === el && c.sourceCanvas && !c.sourceCanvas._evicted && c.sourceCanvas.width > 4);
        baseSource = (found && found.sourceCanvas) ? found.sourceCanvas : imgEl;
      } else if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
        baseSource = imgEl;
      }

      outCtx.save();
      const radius = isGraphCard ? 0 : (10 * fitScale);
      outCtx.beginPath();
      if (outCtx.roundRect) outCtx.roundRect(bx, by, bw, bh, radius);
      else outCtx.rect(bx, by, bw, bh);

      outCtx.fillStyle = isGraphCard ? (isLight ? '#ffffff' : '#13151a') : '#ffffff';
      outCtx.fill();

      outCtx.save();
      outCtx.clip();
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';

      if (baseSource) {
        try {
          outCtx.drawImage(baseSource, bx, by, bw, bh);
        } catch (_) { }
      }

      // Replay-sliced card ink canvas (.problem-card-canvas)
      const cardInkCvs = bodyEl.querySelector('canvas.problem-card-canvas, canvas.card-ink-canvas');
      if (cardInkCvs && cardInkCvs.width > 1 && cardInkCvs.height > 1) {
        outCtx.drawImage(cardInkCvs, bx, by, bw, bh);
      }

      // Card blind stickers
      if (typeof app.getCardStickersArray === 'function') {
        const cardStickers = app.getCardStickersArray(el);
        if (Array.isArray(cardStickers) && cardStickers.length > 0) {
          cardStickers.forEach(stk => {
            if (!stk) return;
            drawStickerRect(
              outCtx,
              bx + stk.nx * bw,
              by + stk.ny * bh,
              stk.nw * bw,
              stk.nh * bh,
              Boolean(stk.revealed),
              fitScale
            );
          });
        }
      }

      // Card replay laser canvas (.card-laser-canvas)
      const laserCvs = bodyEl.querySelector('canvas.card-laser-canvas');
      if (laserCvs && laserCvs.width > 1 && laserCvs.height > 1) {
        outCtx.drawImage(laserCvs, bx, by, bw, bh);
      }

      outCtx.restore(); // unclip

      if (!isGraphCard && !el.classList.contains('pip-locked-mode') && !el.classList.contains('pip-stealth-locked')) {
        outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.22)';
        outCtx.lineWidth = Math.max(1, 1.1 * fitScale);
        outCtx.stroke();
      }
      outCtx.restore();
    });
  }

  function drawVirtualStylusOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc, globalTimelineMs) {
    const stylusEl = app.virtualStylusEl || doc.getElementById('virtualStylusPen');
    if (!stylusEl || stylusEl.style.display === 'none' || Number(stylusEl.style.opacity) === 0) {
      state.prevStylusWasDrawing = false;
      return;
    }

    const tf = stylusEl.style.transform || '';
    const m = tf.match(/translate3d\(\s*([-\d.]+)px\s*,\s*([-\d.]+)px/);
    if (!m) return;
    const screenX = parseFloat(m[1]);
    const screenY = parseFloat(m[2]);
    if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) return;

    const sm = tf.match(/scale\(\s*([-\d.]+)\s*\)/);
    const pressScale = sm ? (parseFloat(sm[1]) || 1.0) : 1.0;

    const kind = app._currentReplayCursorKind || 'pen';
    const isDashed = (kind === 'pen_dashed');
    const baseKind = isDashed ? 'pen' : kind;
    const isDrawing = stylusEl.classList.contains('drawing');

    // Trigger click ripple on discrete click/grab transitions (matching positionReplayVirtualStylus)
    const prevBase = (state.prevStylusKind === 'pen_dashed') ? 'pen' : state.prevStylusKind;
    if (
      (!state.prevStylusWasDrawing && isDrawing && baseKind !== 'pen' && baseKind !== 'highlighter' && baseKind !== 'search') ||
      (prevBase !== 'grabbing' && baseKind === 'grabbing')
    ) {
      state.activeRippleStartMs = globalTimelineMs;
    }
    state.prevStylusWasDrawing = isDrawing;
    state.prevStylusKind = kind;

    const px = offsetX + screenX * fitScale;
    const py = offsetY + screenY * fitScale;

    outCtx.save();
    outCtx.translate(px, py);

    // Draw click ripple if active (360ms expansion & fade)
    const rippleAge = globalTimelineMs - state.activeRippleStartMs;
    if (rippleAge >= 0 && rippleAge <= 360) {
      const p = rippleAge / 360;
      const r = (6 + 18 * p) * fitScale;
      outCtx.save();
      outCtx.beginPath();
      outCtx.arc(0, 0, r, 0, Math.PI * 2);
      outCtx.strokeStyle = `rgba(56, 189, 248, ${(1 - p) * 0.75})`;
      outCtx.lineWidth = Math.max(1.2, 2.2 * (1 - p * 0.4) * fitScale);
      outCtx.stroke();
      outCtx.restore();
    }

    if (baseKind === 'pen') {
      const s = (33 / 28) * fitScale * pressScale;
      outCtx.scale(s, s);
      const tipEl = doc.getElementById('stylusPenTip');
      const capEl = doc.getElementById('stylusPenCap');
      const tipFill = (tipEl && tipEl.getAttribute('fill')) || '#1e293b';
      const capFill = (capEl && capEl.getAttribute('fill')) || tipFill;
      const tipStroke = (tipEl && tipEl.getAttribute('stroke')) || '#0f172a';

      outCtx.lineJoin = 'round';
      outCtx.lineCap = 'round';

      const pCap = getPath2D('penCap');
      if (pCap) {
        outCtx.fillStyle = capFill;
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.4;
        outCtx.fill(pCap);
        outCtx.stroke(pCap);
      }
      const pBody = getPath2D('penBody');
      if (pBody) {
        outCtx.fillStyle = '#ffffff';
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.45;
        outCtx.fill(pBody);
        outCtx.stroke(pBody);
      }
      const pTip = getPath2D('penTip');
      if (pTip) {
        outCtx.fillStyle = tipFill;
        outCtx.strokeStyle = tipStroke;
        outCtx.lineWidth = 1.4;
        outCtx.fill(pTip);
        outCtx.stroke(pTip);
      }
      outCtx.beginPath();
      outCtx.moveTo(6.0, 6.0);
      outCtx.lineTo(11.8, 11.8);
      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 1.3;
      if (isDashed) outCtx.setLineDash([1.7, 2.2]);
      outCtx.stroke();
      outCtx.setLineDash([]);

      if (isDashed) {
        const dashColEl = doc.getElementById('stylusPenDashColor');
        const dashCol = (dashColEl && dashColEl.getAttribute('stroke')) || tipFill;
        outCtx.setLineDash([1.8, 2.9]);
        outCtx.beginPath();
        outCtx.moveTo(-12.2, 1.2);
        outCtx.lineTo(-2.8, 1.2);
        outCtx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        outCtx.lineWidth = 3.2;
        outCtx.stroke();
        outCtx.strokeStyle = dashCol;
        outCtx.lineWidth = 1.8;
        outCtx.stroke();
        outCtx.setLineDash([]);
      }
    } else if (baseKind === 'highlighter') {
      const s = (33 / 28) * fitScale * pressScale;
      outCtx.scale(s, s);
      const tipEl = doc.getElementById('stylusHighlighterTip');
      const glowEl = doc.getElementById('stylusHighlighterGlow');
      const hlColor = (tipEl && tipEl.getAttribute('fill')) || '#facc15';
      const glowColor = (glowEl && glowEl.getAttribute('fill')) || 'rgba(250, 204, 21, 0.28)';

      outCtx.lineJoin = 'round';
      outCtx.lineCap = 'round';

      outCtx.beginPath();
      outCtx.arc(0, 0, 5.5, 0, Math.PI * 2);
      outCtx.fillStyle = glowColor;
      outCtx.fill();

      const drawPoly = (pts, fill, lw) => {
        outCtx.beginPath();
        outCtx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) outCtx.lineTo(pts[i][0], pts[i][1]);
        outCtx.closePath();
        outCtx.fillStyle = fill;
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = lw;
        outCtx.fill();
        outCtx.stroke();
      };
      drawPoly([[0.2, 0.2], [4.2, -0.2], [5.2, 2.4], [2.4, 5.2], [-0.2, 2.6]], hlColor, 1.25);
      drawPoly([[4.8, 1.4], [7.6, 2.2], [2.2, 7.6], [1.4, 4.8]], '#ffffff', 1.35);
      drawPoly([[8.2, 1.6], [17.6, 11.0], [11.0, 17.6], [1.6, 8.2]], '#ffffff', 1.45);

      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 1.3;
      outCtx.beginPath();
      outCtx.moveTo(7.2, 5.0);
      outCtx.lineTo(14.2, 12.0);
      outCtx.moveTo(5.0, 7.2);
      outCtx.lineTo(12.0, 14.2);
      outCtx.stroke();

      const pBand = getPath2D('hlBand');
      if (pBand) {
        outCtx.fillStyle = hlColor;
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.35;
        outCtx.fill(pBand);
        outCtx.stroke(pBand);
      }
    } else if (baseKind === 'eraser') {
      const s = (29 / 28) * fitScale * pressScale;
      outCtx.scale(s, s);
      outCtx.lineJoin = 'round';
      outCtx.lineCap = 'round';
      outCtx.beginPath();
      outCtx.arc(0, 0, 4.5, 0, Math.PI * 2);
      outCtx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      outCtx.strokeStyle = 'rgba(51, 65, 85, 0.72)';
      outCtx.lineWidth = 1.25;
      outCtx.fill();
      outCtx.stroke();

      const pHolder = getPath2D('eraserHolder');
      if (pHolder) {
        outCtx.fillStyle = '#0f172a';
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.4;
        outCtx.fill(pHolder);
        outCtx.stroke(pHolder);
      }
      const pRubber = getPath2D('eraserRubber');
      if (pRubber) {
        outCtx.fillStyle = '#ffffff';
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.45;
        outCtx.fill(pRubber);
        outCtx.stroke(pRubber);
      }
      outCtx.beginPath();
      outCtx.moveTo(10.4, 6.0);
      outCtx.lineTo(13.2, 8.8);
      outCtx.lineTo(8.8, 13.2);
      outCtx.lineTo(6.0, 10.4);
      outCtx.closePath();
      outCtx.fillStyle = '#ffffff';
      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 1.35;
      outCtx.fill();
      outCtx.stroke();
    } else if (baseKind === 'laser') {
      outCtx.scale(fitScale, fitScale);
      outCtx.beginPath();
      outCtx.arc(0, 0, 10, 0, Math.PI * 2);
      outCtx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      outCtx.fill();

      outCtx.beginPath();
      outCtx.arc(0, 0, 6, 0, Math.PI * 2);
      outCtx.fillStyle = 'rgba(239, 68, 68, 0.48)';
      outCtx.strokeStyle = 'rgba(254, 202, 202, 0.85)';
      outCtx.lineWidth = 1.2;
      outCtx.fill();
      outCtx.stroke();

      outCtx.beginPath();
      outCtx.arc(0, 0, 3.2, 0, Math.PI * 2);
      outCtx.fillStyle = '#ffffff';
      outCtx.strokeStyle = '#dc2626';
      outCtx.lineWidth = 1.6;
      outCtx.fill();
      outCtx.stroke();
    } else if (baseKind === 'pointer' || baseKind === 'grab' || baseKind === 'grabbing') {
      outCtx.scale(fitScale, fitScale);
      outCtx.lineJoin = 'round';
      outCtx.lineCap = 'round';
      const isGrabbing = (baseKind === 'grabbing');
      outCtx.beginPath();
      outCtx.arc(0, 0, isGrabbing ? 7.5 : 4.3, 0, Math.PI * 2);
      outCtx.fillStyle = isGrabbing ? 'rgba(245, 158, 11, 0.28)' : 'rgba(56, 189, 248, 0.28)';
      outCtx.strokeStyle = isGrabbing ? '#f59e0b' : '#0ea5e9';
      outCtx.lineWidth = isGrabbing ? 1.6 : 1.25;
      outCtx.fill();
      outCtx.stroke();

      const pHand = getPath2D(baseKind);
      if (pHand) {
        outCtx.fillStyle = isGrabbing ? '#fef3c7' : '#ffffff';
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.45;
        outCtx.fill(pHand);
        outCtx.stroke(pHand);
      }
    } else if (baseKind === 'crosshair') {
      outCtx.scale(fitScale, fitScale);
      outCtx.beginPath();
      outCtx.arc(0, 0, 7.5, 0, Math.PI * 2);
      outCtx.fillStyle = 'rgba(0, 210, 211, 0.14)';
      outCtx.strokeStyle = '#00d2d3';
      outCtx.lineWidth = 1.6;
      outCtx.fill();
      outCtx.stroke();

      outCtx.beginPath();
      outCtx.moveTo(-12, 0); outCtx.lineTo(-4, 0);
      outCtx.moveTo(4, 0); outCtx.lineTo(12, 0);
      outCtx.moveTo(0, -12); outCtx.lineTo(0, -4);
      outCtx.moveTo(0, 4); outCtx.lineTo(0, 12);
      outCtx.strokeStyle = '#00d2d3';
      outCtx.lineWidth = 1.8;
      outCtx.lineCap = 'round';
      outCtx.stroke();

      outCtx.beginPath();
      outCtx.arc(0, 0, 2.0, 0, Math.PI * 2);
      outCtx.fillStyle = '#ffffff';
      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 1.0;
      outCtx.fill();
      outCtx.stroke();
    } else if (baseKind === 'move' || baseKind === 'nwse-resize' || baseKind === 'nesw-resize') {
      outCtx.scale(fitScale, fitScale);
      outCtx.lineJoin = 'round';
      if (baseKind === 'move') {
        const pMove = getPath2D('move');
        if (pMove) {
          outCtx.fillStyle = '#ffffff';
          outCtx.strokeStyle = '#0f172a';
          outCtx.lineWidth = 1.35;
          outCtx.fill(pMove);
          outCtx.stroke(pMove);
        }
      } else {
        outCtx.rotate(baseKind === 'nwse-resize' ? (Math.PI / 4) : (-Math.PI / 4));
        const pRes = getPath2D('resizeArrow');
        if (pRes) {
          outCtx.fillStyle = '#ffffff';
          outCtx.strokeStyle = '#0f172a';
          outCtx.lineWidth = 1.4;
          outCtx.fill(pRes);
          outCtx.stroke(pRes);
        }
      }
    } else if (baseKind === 'search') {
      outCtx.scale(fitScale, fitScale);
      outCtx.lineCap = 'round';
      outCtx.beginPath();
      outCtx.arc(7.5, 7.5, 6.5, 0, Math.PI * 2);
      outCtx.fillStyle = 'rgba(255, 255, 255, 0.90)';
      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 1.6;
      outCtx.fill();
      outCtx.stroke();
      outCtx.beginPath();
      outCtx.moveTo(12.3, 12.3);
      outCtx.lineTo(19.2, 19.2);
      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 3.0;
      outCtx.stroke();
    } else {
      // Default arrow fallback
      outCtx.scale(fitScale, fitScale);
      const pArr = getPath2D('arrow');
      if (pArr) {
        outCtx.fillStyle = '#ffffff';
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.5;
        outCtx.lineJoin = 'round';
        outCtx.fill(pArr);
        outCtx.stroke(pArr);
      }
    }

    outCtx.restore();
  }

  async function mountSlideOnSandboxStage(slide, outW, outH) {
    const app = state.graphApp;
    const iframe = state.iframe;
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;

    const clonedSlide = app._fastCloneSlideValue(slide);
    const hasAudio = slideHasValidAudio(clonedSlide);
    const expandedSync = hasAudio
      ? app._expandAudioSyncData(app._fastCloneSlideValue(clonedSlide.audioSyncData))
      : null;

    const { w: rawStageW, h: rawStageH } = hasAudio
      ? app._getActiveAudioReplayStageSize(expandedSync)
      : getSlideRecordedStageSize(clonedSlide);
    const stageW = Math.max(320, Math.round(rawStageW || 1440));
    const stageH = Math.max(240, Math.round(rawStageH || 900));

    const fitScale = Math.min(outW / stageW, outH / stageH);
    const drawW = stageW * fitScale;
    const drawH = stageH * fitScale;
    const offsetX = (outW - drawW) * 0.5;
    const offsetY = (outH - drawH) * 0.5;

    // Native getCanvasDpr() already guarantees 2.0x~2.5x high-DPI supersampling
    els.hiddenStageHost.style.width = `${stageW + 40}px`;
    els.hiddenStageHost.style.height = `${stageH + 40}px`;
    iframe.style.width = `${stageW}px`;
    iframe.style.height = `${stageH}px`;

    // Allow layout reflow
    void iframe.offsetWidth;

    const hasPdfBoard = Boolean(clonedSlide && clonedSlide.pdfPageBoardData);
    if (typeof app.setLessonTeachingMode === 'function') {
      app.setLessonTeachingMode(hasPdfBoard ? 'page' : 'crop');
    }

    app.isStudentAudioVideoOnlyMode = true;
    app._isAudioSyncPlayerVisible = hasAudio;
    app.audioReplayViewMode = 'video';
    app._replayViewerZoom = 1.0;
    app._replayViewerPanX = 0;
    app._replayViewerPanY = 0;
    app._lastAppliedAudioStateObj = null;
    app._replayInkBakeKey = '';
    app._isAudioReplayActive = hasAudio;
    app.isAudioPlaying = false;
    app.isCleanView = true;

    doc.body.classList.add('student-audio-video-only');
    if (hasAudio) {
      doc.body.classList.add('audio-replay-active', 'replay-fixed-stage');
    } else {
      doc.body.classList.remove('audio-replay-active', 'replay-fixed-stage');
    }

    if (expandedSync) {
      clonedSlide.audioSyncData = expandedSync;
    }
    app.audioSyncData = expandedSync;
    app.resizeCanvas();
    app.deserializeFullSlideState(clonedSlide);
    app.audioSyncData = expandedSync;

    if (hasAudio && typeof app._syncReplayFixedStageLayout === 'function') {
      app._syncReplayFixedStageLayout();
    } else {
      app.resizeCanvas();
    }

    if (typeof app._waitForSlideImagesReady === 'function') {
      await app._waitForSlideImagesReady();
    }

    if (hasAudio) {
      app._applyAudioTimelineStateAt(0);
      app.updateProblemCardPosition();
      if (typeof app.syncProblemCardRectFromWidget === 'function') app.syncProblemCardRectFromWidget();
      if (typeof app.syncGraphCardRectFromWidget === 'function') app.syncGraphCardRectFromWidget();
      if (typeof app._refreshProblemCardImagesForReplayStage === 'function') {
        app._refreshProblemCardImagesForReplayStage();
      }
      if (typeof app._waitForSlideImagesReady === 'function') {
        await app._waitForSlideImagesReady();
      }
      app.audioPlayCurrentMs = 0;
      app._renderAudioReplayAtCurrentTime();
    } else {
      if (app.virtualStylusEl) app.virtualStylusEl.style.display = 'none';
      app.updateProblemCardPosition();
      app.renderProblemCardCanvas();
      app.renderGraphCardCanvas();
      app.render();
    }

    flushPendingPipCardRenders(app, doc);
    await new Promise(r => setTimeout(r, 35));
    flushPendingPipCardRenders(app, doc);

    return {
      hasAudio,
      expandedSync,
      stageW,
      stageH,
      fitScale,
      drawW,
      drawH,
      offsetX,
      offsetY
    };
  }

  async function ensureVisibleCardImagesDecoded(doc) {
    const imgs = doc.querySelectorAll(
      '#problemCardWidget:not([style*="display: none"]) .problem-card-img, ' +
      '.extra-problem-card-widget:not([style*="display: none"]) .problem-card-img, ' +
      '#graphCardWidget:not([style*="display: none"]) .problem-card-img, ' +
      '.extra-graph-card-widget:not([style*="display: none"]) .problem-card-img'
    );
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i];
      if (img && img.src && !img.complete && typeof img.decode === 'function') {
        try { await img.decode(); } catch (_) { }
      }
    }
  }

  async function renderFrameToOutputCanvas(outCtx, outW, outH, stageInfo, localMs, globalMs) {
    const app = state.graphApp;
    const doc = state.iframe.contentDocument;
    const { hasAudio, fitScale, drawW, drawH, offsetX, offsetY } = stageInfo;

    if (hasAudio) {
      app.audioPlayCurrentMs = localMs;
      app._renderAudioReplayAtCurrentTime();
    } else {
      app.render();
    }
    flushPendingPipCardRenders(app, doc);
    await ensureVisibleCardImagesDecoded(doc);

    const curTheme = (app.canvasThemes && app.canvasThemes[app.currentThemeKey]) || { bg: '#ffffff', isLight: true };
    const isPdfPageDesk = Boolean(app.isGraphCovered && app.pdfPageBoardData);
    const bg = isPdfPageDesk
      ? ((curTheme.isLight || app.isMonochromeMode) ? '#e2e8f0' : '#0b0f19')
      : (app.isMonochromeMode ? '#ffffff' : (curTheme.bg || '#ffffff'));

    // 1. Fill full output canvas with theme background + seamless extended board paper lines/dots
    outCtx.fillStyle = bg;
    outCtx.fillRect(0, 0, outW, outH);
    if (offsetX > 0.5 || offsetY > 0.5) {
      drawSeamlessExtendedBoardPaper(outCtx, outW, outH, offsetX, offsetY, fitScale, app, curTheme);
    }

    // 2. Blit main Graphly canvas (graph / board ink / stamps / main laser)
    outCtx.save();
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(app.canvas, offsetX, offsetY, drawW, drawH);
    outCtx.restore();

    // 3. Draw board blind stickers
    drawBoardStickersOnOutput(outCtx, offsetX, offsetY, fitScale, app);

    // 4. Draw floating problem & live PiP graph cards (with card ink, card stickers, card lasers)
    drawFloatingCardsOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc);

    // 5. Draw dynamic virtual stylus cursor & click ripple on top
    if (hasAudio) {
      drawVirtualStylusOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc, globalMs);
    }
  }

  // ============================================================================
  // 5. WebCodecs H.264 + AAC/Opus Encoder & Mp4Muxer Pipeline
  // ============================================================================
  async function negotiateVideoConfig(width, height, bitrate) {
    if (typeof VideoEncoder === 'undefined') {
      throw new Error('현재 브라우저는 하드웨어 MP4 인코딩(WebCodecs)을 지원하지 않습니다. 최신 Chrome, Edge 또는 Safari(16.4 이상)에서 실행해 주세요.');
    }
    const codecCandidates = [
      'avc1.640028', // H.264 High L4.0
      'avc1.64002a', // H.264 High L4.2
      'avc1.4d0028', // H.264 Main L4.0
      'avc1.420028', // H.264 Baseline L4.0
      'avc1.42E01F'  // H.264 Constrained Baseline L3.1
    ];
    const hwPrefs = ['prefer-hardware', 'no-preference', 'prefer-software'];
    for (const hw of hwPrefs) {
      for (const codec of codecCandidates) {
        const cfg = {
          codec,
          width,
          height,
          bitrate,
          framerate: FPS,
          avc: { format: 'avc' },
          hardwareAcceleration: hw
        };
        try {
          const sup = await VideoEncoder.isConfigSupported(cfg);
          if (sup && sup.supported) return sup.config || cfg;
        } catch (_) { }
      }
    }
    throw new Error(`현재 기기에서 ${width}×${height} H.264 비디오 인코더를 초기화할 수 없습니다.`);
  }

  async function negotiateAudioConfig() {
    if (typeof AudioEncoder === 'undefined') return null;
    const candidates = [
      { muxerCodec: 'aac', codec: 'mp4a.40.2', sampleRate: TARGET_SAMPLE_RATE, numberOfChannels: 2, bitrate: 128000 },
      { muxerCodec: 'aac', codec: 'mp4a.40.2', sampleRate: TARGET_SAMPLE_RATE, numberOfChannels: 1, bitrate: 96000 },
      { muxerCodec: 'opus', codec: 'opus', sampleRate: TARGET_SAMPLE_RATE, numberOfChannels: 2, bitrate: 96000 },
      { muxerCodec: 'opus', codec: 'opus', sampleRate: TARGET_SAMPLE_RATE, numberOfChannels: 1, bitrate: 64000 }
    ];
    for (const cand of candidates) {
      const cfg = {
        codec: cand.codec,
        sampleRate: cand.sampleRate,
        numberOfChannels: cand.numberOfChannels,
        bitrate: cand.bitrate
      };
      try {
        const sup = await AudioEncoder.isConfigSupported(cfg);
        if (sup && sup.supported) {
          return {
            muxerCodec: cand.muxerCodec,
            encoderConfig: sup.config || cfg,
            sampleRate: cand.sampleRate,
            numberOfChannels: cand.numberOfChannels
          };
        }
      } catch (_) { }
    }
    return null;
  }

  async function acquireWakeLock() {
    if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
    try {
      state.wakeLockSentinel = await navigator.wakeLock.request('screen');
    } catch (_) { }
  }

  async function releaseWakeLock() {
    if (state.wakeLockSentinel) {
      try { await state.wakeLockSentinel.release(); } catch (_) { }
      state.wakeLockSentinel = null;
    }
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  async function encodePcmChunkToAudioEncoder(audioEncoder, channels, sampleOffset, frameCount, sampleRate, globalSampleBase) {
    const numChannels = channels.length;
    const planar = new Float32Array(frameCount * numChannels);
    for (let ch = 0; ch < numChannels; ch++) {
      planar.set(channels[ch].subarray(sampleOffset, sampleOffset + frameCount), ch * frameCount);
    }
    const timestampUs = Math.round(((globalSampleBase + sampleOffset) / sampleRate) * 1_000_000);
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: frameCount,
      numberOfChannels: numChannels,
      timestamp: timestampUs,
      data: planar
    });
    audioEncoder.encode(audioData);
    audioData.close();
  }

  async function startConversion() {
    if (state.isConverting) return;
    const orderedSelected = Array.from(state.selectedIndices).sort((a, b) => a - b);
    if (orderedSelected.length === 0) {
      showError('변환할 슬라이드를 1개 이상 선택해 주세요.');
      return;
    }

    showError('');
    state.isConverting = true;
    state.cancelRequested = false;
    state.activeRippleStartMs = -10000;
    els.btnStartConvert.disabled = true;
    els.resultCard.classList.remove('show');
    els.progressCard.classList.add('show');
    els.progressFillBar.style.width = '0%';
    els.lblProgressPct.textContent = '0%';
    els.lblProgressStep.textContent = '인코더 및 오디오 트랙 준비 중...';
    els.lblProgressEta.textContent = '계산 중...';

    let decodeAudioCtx = null;
    let videoEncoder = null;
    let audioEncoder = null;

    try {
      await acquireWakeLock();
      await bootSandboxEngine();

      const firstSlide = state.slides[orderedSelected[0]];
      const firstSz = getSlideRecordedStageSize(firstSlide);
      const { outW, outH } = resolveOutputResolution(firstSz.w, firstSz.h);
      const videoBitrate = (state.qualityMode === '720p') ? 2_600_000 : 4_800_000;

      const videoCfg = await negotiateVideoConfig(outW, outH, videoBitrate);
      const audioNegotiated = await negotiateAudioConfig();

      // Configure live preview canvas aspect ratio
      const prevScale = Math.min(960 / outW, 540 / outH, 1);
      els.livePreviewCanvas.width = Math.max(2, Math.round(outW * prevScale));
      els.livePreviewCanvas.height = Math.max(2, Math.round(outH * prevScale));
      const previewCtx = els.livePreviewCanvas.getContext('2d');

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const outCtx = outCanvas.getContext('2d', { alpha: false });

      const muxerTarget = new Mp4Muxer.ArrayBufferTarget();
      const muxerOpts = {
        target: muxerTarget,
        video: {
          codec: 'avc',
          width: outW,
          height: outH
        },
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset'
      };
      if (audioNegotiated) {
        muxerOpts.audio = {
          codec: audioNegotiated.muxerCodec,
          sampleRate: audioNegotiated.sampleRate,
          numberOfChannels: audioNegotiated.numberOfChannels
        };
      }
      const muxer = new Mp4Muxer.Muxer(muxerOpts);

      let encoderFatalErr = null;
      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => { encoderFatalErr = e; }
      });
      videoEncoder.configure(videoCfg);

      if (audioNegotiated) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => { console.warn('[MP4 Converter] AudioEncoder error:', e); }
        });
        audioEncoder.configure(audioNegotiated.encoderConfig);
        const AudioCtxCtor = window.AudioContext || window.webkitAudioContext;
        if (AudioCtxCtor) {
          try {
            decodeAudioCtx = new AudioCtxCtor({ sampleRate: audioNegotiated.sampleRate });
          } catch (_) {
            decodeAudioCtx = new AudioCtxCtor();
          }
        }
      }

      // Compute total frame count across selected slides
      const slidePlans = orderedSelected.map(slideIdx => {
        const slide = state.slides[slideIdx];
        const durMs = getSlideDurationMs(slide);
        const frameCount = Math.max(1, Math.ceil((durMs / 1000) * FPS));
        const exactDurMs = (frameCount / FPS) * 1000;
        return { slideIdx, slide, durMs, exactDurMs, frameCount };
      });
      const totalFramesAll = slidePlans.reduce((acc, p) => acc + p.frameCount, 0);
      const totalDurationMsAll = (totalFramesAll / FPS) * 1000;

      let globalFrameIdx = 0;
      let globalAudioSamplesEncoded = 0;
      const wallStartMs = performance.now();

      for (let pIdx = 0; pIdx < slidePlans.length; pIdx++) {
        if (state.cancelRequested) throw new Error('__USER_CANCELLED__');
        if (encoderFatalErr) throw encoderFatalErr;

        const plan = slidePlans[pIdx];
        els.lblProgressStep.textContent =
          `슬라이드 ${plan.slideIdx + 1}번 준비 중... (${pIdx + 1}/${slidePlans.length})`;
        await new Promise(r => setTimeout(r, 0));

        const stageInfo = await mountSlideOnSandboxStage(plan.slide, outW, outH);

        // Decode & encode exact-duration audio for this slide
        if (audioEncoder && audioNegotiated && decodeAudioCtx) {
          const exactSlideSamples = Math.round((plan.frameCount / FPS) * audioNegotiated.sampleRate);
          const { channels } = await buildSlidePcmChannels(
            decodeAudioCtx,
            stageInfo.expandedSync,
            (exactSlideSamples / audioNegotiated.sampleRate) * 1000,
            audioNegotiated.sampleRate,
            audioNegotiated.numberOfChannels
          );
          const CHUNK_SAMPLES = 4800; // 100ms chunks
          for (let sOff = 0; sOff < channels[0].length; sOff += CHUNK_SAMPLES) {
            if (state.cancelRequested) throw new Error('__USER_CANCELLED__');
            const len = Math.min(CHUNK_SAMPLES, channels[0].length - sOff);
            while (audioEncoder.encodeQueueSize > 16) {
              await new Promise(r => setTimeout(r, 4));
            }
            await encodePcmChunkToAudioEncoder(
              audioEncoder,
              channels,
              sOff,
              len,
              audioNegotiated.sampleRate,
              globalAudioSamplesEncoded
            );
          }
          globalAudioSamplesEncoded += channels[0].length;
          channels.length = 0;
        }

        els.lblProgressStep.textContent =
          `슬라이드 ${plan.slideIdx + 1}번 영상 렌더링 중... (${pIdx + 1}/${slidePlans.length})`;

        const frameDurationUs = Math.round(1_000_000 / FPS);
        for (let f = 0; f < plan.frameCount; f++) {
          if (state.cancelRequested) throw new Error('__USER_CANCELLED__');
          if (encoderFatalErr) throw encoderFatalErr;

          const localMs = Math.min(plan.durMs, (f / FPS) * 1000);
          const globalMs = (globalFrameIdx / FPS) * 1000;

          await renderFrameToOutputCanvas(outCtx, outW, outH, stageInfo, localMs, globalMs);

          const timestampUs = Math.round((globalFrameIdx * 1_000_000) / FPS);
          const vFrame = new VideoFrame(outCanvas, {
            timestamp: timestampUs,
            duration: frameDurationUs
          });
          const isKeyFrame = (globalFrameIdx % (FPS * 2) === 0);
          videoEncoder.encode(vFrame, { keyFrame: isKeyFrame });
          vFrame.close();

          // Respect hardware encoder queue backpressure so memory never spikes
          while (videoEncoder.encodeQueueSize > 8) {
            await new Promise(r => setTimeout(r, 4));
          }

          globalFrameIdx++;

          // Update preview & progress UI every 5 frames + yield event loop
          if (globalFrameIdx % 5 === 0 || globalFrameIdx === totalFramesAll) {
            const pct = Math.min(99, Math.round((globalFrameIdx / totalFramesAll) * 100));
            els.progressFillBar.style.width = `${pct}%`;
            els.lblProgressPct.textContent = `${pct}%`;
            els.lblProgressDetail.textContent =
              `${formatDuration(globalMs)} / ${formatDuration(totalDurationMsAll)} (${outW}×${outH})`;

            const elapsedSec = (performance.now() - wallStartMs) / 1000;
            if (elapsedSec > 0.8 && globalFrameIdx > 10) {
              const fpsRate = globalFrameIdx / elapsedSec;
              const remainSec = Math.max(1, Math.round((totalFramesAll - globalFrameIdx) / fpsRate));
              const speedMul = (fpsRate / FPS).toFixed(1);
              els.lblProgressEta.textContent = `약 ${remainSec}초 남음 (${speedMul}배속 처리 중)`;
            }

            if (previewCtx) {
              previewCtx.drawImage(outCanvas, 0, 0, els.livePreviewCanvas.width, els.livePreviewCanvas.height);
            }
            await new Promise(r => setTimeout(r, 0));
          }
        }
      }

      els.lblProgressStep.textContent = 'MP4 파일 마무리 패키징 중...';
      if (videoEncoder && videoEncoder.state !== 'closed') {
        await videoEncoder.flush();
        videoEncoder.close();
        videoEncoder = null;
      }
      if (audioEncoder && audioEncoder.state !== 'closed') {
        await audioEncoder.flush();
        audioEncoder.close();
        audioEncoder = null;
      }

      muxer.finalize();
      const mp4Buffer = muxerTarget.buffer;
      const mp4Blob = new Blob([mp4Buffer], { type: 'video/mp4' });

      const baseName = sanitizeFileName(els.inputOutputFileName.value || state.loadedTitle);
      const outFileName = `${baseName}.mp4`;

      if (state.lastResultObjectUrl) {
        try { URL.revokeObjectURL(state.lastResultObjectUrl); } catch (_) { }
      }
      state.lastResultBlob = mp4Blob;
      state.lastResultFileName = outFileName;
      state.lastResultObjectUrl = URL.createObjectURL(mp4Blob);

      els.progressFillBar.style.width = '100%';
      els.lblProgressPct.textContent = '100%';
      els.progressCard.classList.remove('show');

      const sizeMb = (mp4Blob.size / (1024 * 1024)).toFixed(2);
      const totalElapsedSec = ((performance.now() - wallStartMs) / 1000).toFixed(1);
      els.lblResultTitle.textContent = `변환 완료! (${outFileName})`;
      els.lblResultMeta.textContent =
        `해상도 ${outW}×${outH} · 길이 ${formatDuration(totalDurationMsAll)} · 용량 ${sizeMb}MB (소요 시간 ${totalElapsedSec}초)`;
      els.resultVideoPlayer.src = state.lastResultObjectUrl;
      els.resultCard.classList.add('show');

      // Free temporary full-res canvas memory immediately
      outCanvas.width = 1;
      outCanvas.height = 1;

      triggerBlobDownload(mp4Blob, outFileName);
    } catch (err) {
      els.progressCard.classList.remove('show');
      if (err && err.message === '__USER_CANCELLED__') {
        showError('변환이 취소되었습니다.');
      } else {
        console.error('[MP4 Converter Error]', err);
        showError(`MP4 변환 중 오류가 발생했습니다: ${(err && err.message) ? err.message : err}`);
      }
    } finally {
      if (videoEncoder && videoEncoder.state !== 'closed') {
        try { videoEncoder.close(); } catch (_) { }
      }
      if (audioEncoder && audioEncoder.state !== 'closed') {
        try { audioEncoder.close(); } catch (_) { }
      }
      if (decodeAudioCtx && decodeAudioCtx.state !== 'closed') {
        try { await decodeAudioCtx.close(); } catch (_) { }
      }
      await releaseWakeLock();
      state.isConverting = false;
      updateDeckAndOutputSummary();
    }
  }

  // ============================================================================
  // 6. UI Event Bindings
  // ============================================================================
  function bindEvents() {
    syncMobileFilePickerAccept();

    els.fileDropzone.addEventListener('click', () => {
      if (state.isConverting) return;
      els.inputGraphlyFile.value = '';
      els.inputGraphlyFile.click();
    });
    els.fileDropzone.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !state.isConverting) {
        e.preventDefault();
        els.inputGraphlyFile.value = '';
        els.inputGraphlyFile.click();
      }
    });
    els.inputGraphlyFile.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) handleFileSelected(f);
    });

    ['dragenter', 'dragover'].forEach(evName => {
      els.fileDropzone.addEventListener(evName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!state.isConverting) els.fileDropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach(evName => {
      els.fileDropzone.addEventListener(evName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        els.fileDropzone.classList.remove('dragover');
      });
    });
    els.fileDropzone.addEventListener('drop', (e) => {
      if (state.isConverting) return;
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFileSelected(f);
    });

    // Global window drag-drop convenience
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      if (state.isConverting) return;
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFileSelected(f);
    });

    els.btnLoadShareUrl.addEventListener('click', handleLoadShareUrl);
    els.inputShareUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLoadShareUrl();
      }
    });

    els.btnSelectRecordedOnly.addEventListener('click', () => {
      if (state.isConverting) return;
      state.selectedIndices.clear();
      state.slides.forEach((s, idx) => {
        if (slideHasValidAudio(s)) state.selectedIndices.add(idx);
      });
      els.inputSlideRange.value = '';
      renderSlideChips();
      updateDeckAndOutputSummary();
    });

    els.btnSelectAllSlides.addEventListener('click', () => {
      if (state.isConverting) return;
      state.selectedIndices.clear();
      state.slides.forEach((_, idx) => state.selectedIndices.add(idx));
      els.inputSlideRange.value = '';
      renderSlideChips();
      updateDeckAndOutputSummary();
    });

    els.inputSlideRange.addEventListener('change', (e) => {
      if (state.isConverting) return;
      applyRangeSpecString(e.target.value);
    });
    els.inputSlideRange.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !state.isConverting) {
        e.preventDefault();
        applyRangeSpecString(e.target.value);
      }
    });

    els.aspectRatioGroup.querySelectorAll('.opt-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.isConverting) return;
        els.aspectRatioGroup.querySelectorAll('.opt-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.aspectMode = btn.dataset.aspect || 'auto';
        updateDeckAndOutputSummary();
      });
    });

    els.qualityGroup.querySelectorAll('.opt-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.isConverting) return;
        els.qualityGroup.querySelectorAll('.opt-chip').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.qualityMode = btn.dataset.quality || '1080p';
        updateDeckAndOutputSummary();
      });
    });

    els.btnStartConvert.addEventListener('click', startConversion);
    els.btnCancelConvert.addEventListener('click', () => {
      if (state.isConverting) {
        state.cancelRequested = true;
        els.lblProgressStep.textContent = '변환 취소 중...';
      }
    });

    els.btnDownloadAgain.addEventListener('click', () => {
      if (state.lastResultBlob && state.lastResultFileName) {
        triggerBlobDownload(state.lastResultBlob, state.lastResultFileName);
      }
    });

    // Auto-load if URL query has ?s=... passed directly to converter
    const urlParams = new URLSearchParams(window.location.search);
    const autoShare = urlParams.get('s') || urlParams.get('share');
    if (autoShare) {
      els.inputShareUrl.value = autoShare;
      bootSandboxEngine().then(() => handleLoadShareUrl()).catch(() => { });
    } else {
      bootSandboxEngine().catch(() => { });
    }
  }

  // Expose minimal test hooks on window for automated headless verification
  window.__graphlyMp4Converter = {
    state,
    bootSandboxEngine,
    handleFileSelected,
    handleLoadShareUrl,
    startConversion
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }
})();
