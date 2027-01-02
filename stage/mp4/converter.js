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

  // Serialized inline-<svg> -> decoded HTMLImageElement cache (per conversion run)
  const svgRasterCache = new Map();
  function clearSvgRasterCache() {
    svgRasterCache.clear();
  }

  const state = {
    engineReady: false,
    engineBootPromise: null,
    iframe: null,
    graphApp: null,
    activePanel: 'empty', // 'empty' | 'loaded' | 'converting' | 'done'
    loadedPack: null,
    loadedTitle: '',
    slides: [],
    selectedIndices: new Set(),
    scopeMode: 'recorded', // 'recorded' | 'all' | 'range'
    aspectMode: '16:9',    // '16:9' | '9:16' | 'original'
    qualityMode: '1080p',  // '1440p' | '1080p' | '720p'
    qhdSupported: false,
    isConverting: false,
    cancelRequested: false,
    lastResultBlob: null,
    lastResultFileName: '',
    lastResultObjectUrl: '',
    wakeLockSentinel: null,
    releaseDeckPdfPins: null,
    lastConvertedMaxSlideIdx: -1,
    activeRippleStartMs: -10000,
    prevStylusWasDrawing: false,
    prevStylusKind: 'pen'
  };

  // DOM References (Concept A Compact Card)
  const els = {
    engineStatusDot: document.getElementById('engineStatusDot'),
    engineStatusText: document.getElementById('engineStatusText'),
    errorAlertBox: document.getElementById('errorAlertBox'),
    panelEmpty: document.getElementById('panelEmpty'),
    panelLoaded: document.getElementById('panelLoaded'),
    panelConverting: document.getElementById('panelConverting'),
    panelDone: document.getElementById('panelDone'),
    fileDropzone: document.getElementById('fileDropzone'),
    inputGraphlyFile: document.getElementById('inputGraphlyFile'),
    inputShareUrl: document.getElementById('inputShareUrl'),
    btnLoadShareUrl: document.getElementById('btnLoadShareUrl'),
    inputOutputFileName: document.getElementById('inputOutputFileName'),
    lblLoadedMeta: document.getElementById('lblLoadedMeta'),
    btnResetSource: document.getElementById('btnResetSource'),
    btnScopeRecorded: document.getElementById('btnScopeRecorded'),
    btnScopeAll: document.getElementById('btnScopeAll'),
    inputSlideRange: document.getElementById('inputSlideRange'),
    aspectRatioGroup: document.getElementById('aspectRatioGroup'),
    qualityGroup: document.getElementById('qualityGroup'),
    btnQuality1440p: document.getElementById('btnQuality1440p'),
    durationLimitNotice: document.getElementById('durationLimitNotice'),
    btnStartConvert: document.getElementById('btnStartConvert'),
    lblProgressStep: document.getElementById('lblProgressStep'),
    lblProgressPct: document.getElementById('lblProgressPct'),
    progressFillBar: document.getElementById('progressFillBar'),
    lblProgressEta: document.getElementById('lblProgressEta'),
    btnCancelConvert: document.getElementById('btnCancelConvert'),
    livePreviewCanvas: document.getElementById('livePreviewCanvas'),
    lblResultMeta: document.getElementById('lblResultMeta'),
    doneActionRow: document.getElementById('doneActionRow'),
    btnConvertOtherPages: document.getElementById('btnConvertOtherPages'),
    btnConvertAnother: document.getElementById('btnConvertAnother'),
    btnDownloadAgain: document.getElementById('btnDownloadAgain'),
    resultVideoPlayer: document.getElementById('resultVideoPlayer'),
    hiddenStageHost: document.getElementById('hiddenStageHost'),
    sandboxStageIframe: document.getElementById('sandboxStageIframe')
  };

  function setStagePanel(panelName) {
    state.activePanel = panelName;
    els.panelEmpty.classList.toggle('hidden', panelName !== 'empty');
    els.panelLoaded.classList.toggle('hidden', panelName !== 'loaded');
    els.panelConverting.classList.toggle('hidden', panelName !== 'converting');
    els.panelDone.classList.toggle('hidden', panelName !== 'done');
  }

  function showError(msg, isInfo = false) {
    if (!els.errorAlertBox) return;
    if (!msg) {
      els.errorAlertBox.textContent = '';
      els.errorAlertBox.classList.remove('show', 'is-info');
      return;
    }
    els.errorAlertBox.textContent = msg;
    els.errorAlertBox.classList.toggle('is-info', Boolean(isInfo));
    els.errorAlertBox.classList.add('show');
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatKoreanDurationSummary(ms) {
    const totalMin = Math.max(1, Math.round((Number(ms) || 0) / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0 && m > 0) return `${h}시간 ${m}분`;
    if (h > 0) return `${h}시간`;
    return `${m}분`;
  }

  function isMobileOrPadDevice() {
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod|Android/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function getSingleRunDurationPolicy() {
    const mobile = isMobileOrPadDevice();
    if (mobile) {
      return {
        maxDisplayMin: 35,
        graceLimitMs: 40 * 60 * 1000
      };
    }
    if (state.qualityMode === '1440p') {
      return {
        maxDisplayMin: 45,
        graceLimitMs: 50 * 60 * 1000
      };
    }
    return {
      maxDisplayMin: 60,
      graceLimitMs: 65 * 60 * 1000
    };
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

  function syncMobileFilePickerAccept() {
    if (!els.inputGraphlyFile) return;
    if (isMobileOrPadDevice()) {
      els.inputGraphlyFile.removeAttribute('accept');
    }
  }

  function setStatusBadge(ready, text, isError = false) {
    els.engineStatusDot.classList.toggle('ready', Boolean(ready && !isError));
    els.engineStatusDot.classList.toggle('error', Boolean(isError));
    els.engineStatusText.textContent = text;
  }

  // ============================================================================
  // 1. Sandboxed Stage Engine Boot (0-byte touch on main app + 0 storage mutation)
  // ============================================================================
  async function bootSandboxEngine() {
    if (state.engineReady && state.graphApp) return state.graphApp;
    if (state.engineBootPromise) return state.engineBootPromise;

    state.engineBootPromise = (async () => {
      try {
        setStatusBadge(false, '준비 중');
        const stageBaseHref = new URL('../', window.location.href).href;
        const res = await fetch(new URL('../index.html', window.location.href).href, { cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`엔진 로드 실패 (HTTP ${res.status})`);
        }
        let htmlText = await res.text();

        const sandboxInjection = `
<base href="${stageBaseHref}">
<script>
(function() {
  try {
    if (window !== window.top && window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', window.location.pathname + '?sa_isolated=1');
    }
  } catch (_) {}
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

  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function() { return Promise.resolve({}); };
    }
  } catch (_) {}
})();
</script>
<style id="mp4CleanStageOverrides">
  *, *::before, *::after {
    transition: none !important;
    animation-duration: 0s !important;
    animation-delay: 0s !important;
  }
  #audioSyncFloatingBar, #btnAudioCenterPlayPause, #audioCenterActionFlash, #audioHairlineProgress,
  #audioRecStartEdgeCue, #wrapStealthRecordDot, #panelAudioRecordActions, #panelStealthRecordActions,
  #toastMsg, #smartNoteViewerOverlay, #viewerGraphTouchBar, #sharedResetBar,
  #introWelcomeOverlay, #modalIntroWelcome, .intro-welcome-backdrop,
  .smart-modal-backdrop:not(.toolkit-replay-stage-mounted):not([data-toolkit-replay-modal]),
  .cloud-modal-backdrop, .cloud-dup-modal-backdrop, #graphlyDesktopTitlebar,
  #audioLectureEndingOverlay, #viewerAudioEndingOverlay, .problem-card-resize-handle,
  #inkClipsPopover, #modalSaveInkClip, #panelQuickExport,
  #pdfBoardGridPopover, #playlistGridPopover, #playlistAddSlideMenu {
    display: none !important;
    opacity: 0 !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
  body.mp4-static-slide-clean #sidebarRail,
  body.mp4-static-slide-clean #railDrawer,
  body.mp4-static-slide-clean #rightActionToolbar,
  body.mp4-static-slide-clean #inkFloatingToolbar,
  body.mp4-static-slide-clean #quickPillRemote,
  body.mp4-static-slide-clean #lessonPlaylistNavBar,
  body.mp4-static-slide-clean #btnRestoreAllUITab,
  body.mp4-static-slide-clean #lassoActionFloatingBar,
  body.mp4-static-slide-clean #curveContextBar,
  body.mp4-static-slide-clean #pwRegionPopover,
  body.mp4-static-slide-clean .problem-card-actions {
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
        await new Promise((resolve, reject) => {
          const shellTimeout = setTimeout(() => reject(new Error('프레임 로드 시간 초과')), 10000);
          iframe.onload = () => {
            clearTimeout(shellTimeout);
            resolve();
          };
          iframe.src = './stage-runner.html?sa_isolated=1&v=' + Date.now();
        });

        const runnerDoc = iframe.contentDocument;
        runnerDoc.open();
        runnerDoc.write(htmlText);
        runnerDoc.close();

        await new Promise((resolve, reject) => {
          const timeoutId = setTimeout(() => reject(new Error('렌더링 엔진 부팅 시간 초과')), 25000);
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

        app._saveWorkspaceAutoBackup = async () => { };
        app._flushWorkspaceAutoBackupNow = async () => false;
        app._scheduleWorkspaceAutoBackup = () => { };
        app._clearWorkspaceAutoBackup = async () => { };
        app._maybePromptWorkspaceAutoBackupOnBoot = async () => { };
        app._maybeOfferWorkspaceAutoBackupRestore = async () => false;
        app._maybeOfferSharedHomeworkAutoBackupRestore = async () => false;
        app.promptCloudConfirmDialog = async () => true;
        app.hasUnsavedEditsBeforeFileOpen = () => false;
        if (typeof app.closeIntroWelcomeModal === 'function') {
          try { app.closeIntroWelcomeModal(true); } catch (_) { }
        }
        installSandboxQualityHooks(app);

        state.iframe = iframe;
        state.graphApp = app;
        state.engineReady = true;
        setStatusBadge(true, '.mp4');
        return app;
      } catch (err) {
        setStatusBadge(false, '오류', true);
        showError(`초기화 오류: ${err.message || err}`);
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

  function releaseActiveDeckPdfPins() {
    if (typeof state.releaseDeckPdfPins === 'function') {
      try { state.releaseDeckPdfPins(); } catch (_) { }
    }
    state.releaseDeckPdfPins = null;
  }

  async function pinAndMountDeckPdfs(app, slides) {
    releaseActiveDeckPdfPins();
    if (!app || !Array.isArray(slides) || slides.length === 0) return;
    if (typeof app._extractAndQueueEmbeddedPdfFromSlidesSync === 'function') {
      try { app._extractAndQueueEmbeddedPdfFromSlidesSync(slides); } catch (_) { }
    }
    if (typeof app._acquireTransientSlidePdfDocPins === 'function') {
      try { state.releaseDeckPdfPins = app._acquireTransientSlidePdfDocPins(slides); } catch (_) { }
    }
    if (typeof app._mountEmbeddedPdfFromSlidesIfPresent === 'function') {
      try { await app._mountEmbeddedPdfFromSlidesIfPresent(slides); } catch (_) { }
    }
  }

  async function handleFileSelected(file) {
    if (!file || state.isConverting) return;
    showError('');
    try {
      const app = await bootSandboxEngine();
      setStatusBadge(false, '불러오는 중');
      releaseActiveDeckPdfPins();
      const pack = await extractPackFromAnyFile(app, file);
      if (!pack) {
        throw new Error('올바른 Graphly 파일(.graphly)이 아닙니다.');
      }
      const slides = Array.isArray(pack.playlistSlides) && pack.playlistSlides.length > 0
        ? pack.playlistSlides
        : (pack.slideData ? [pack.slideData] : (pack.historyJson ? [pack] : []));
      if (!slides.length) {
        throw new Error('파일에 슬라이드 데이터가 없습니다.');
      }

      const fallbackTitle = sanitizeFileName(file.name);
      const deckTitle = (typeof pack.title === 'string' && pack.title.trim())
        ? pack.title.trim()
        : fallbackTitle;

      ensureEmbeddedPdfPropagated(slides);
      await pinAndMountDeckPdfs(app, slides);
      try {
        app.loadGraphlyPackObject(pack, deckTitle, false);
      } catch (_) { }

      applyLoadedDeck(pack, slides, deckTitle);
      setStatusBadge(true, '.mp4');
    } catch (err) {
      setStatusBadge(true, '.mp4');
      showError(err.message || '파일을 읽는 중 오류가 발생했습니다.');
    }
  }

  function parseShareShortId(rawInput) {
    const str = String(rawInput || '').trim();
    if (!str) return '';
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
      showError('올바른 공유 링크(graphly.net/?s=...)를 입력해 주세요.');
      return;
    }

    els.btnLoadShareUrl.disabled = true;
    els.btnLoadShareUrl.textContent = '열기...';
    try {
      const app = await bootSandboxEngine();
      setStatusBadge(false, '불러오는 중');
      releaseActiveDeckPdfPins();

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
          deleted: '삭제된 공유 링크입니다.',
          locked: '일시 잠금된 공유 링크입니다.',
          daily_limit: '오늘 열람 한도를 초과한 공유 링크입니다.',
          not_found: '존재하지 않는 공유 링크입니다.'
        };
        throw new Error(msgMap[unavailableReason] || '공유 링크를 불러오지 못했습니다.');
      }

      let pkg = capturedViewerPkg || app._viewerPkg || app._initialSharedCloudPkg;
      if (!pkg || !Array.isArray(pkg.playlistSlides) || pkg.playlistSlides.length === 0) {
        throw new Error('공유 링크에서 슬라이드 데이터를 찾을 수 없습니다.');
      }

      if (typeof app._ensureCloudShareAudioLoaded === 'function') {
        pkg = await app._ensureCloudShareAudioLoaded(pkg);
      }

      const slides = pkg.playlistSlides;
      ensureEmbeddedPdfPropagated(slides);
      await pinAndMountDeckPdfs(app, slides);
      const deckTitle = (typeof pkg.title === 'string' && pkg.title.trim())
        ? pkg.title.trim()
        : `Graphly_${shortId}`;

      try {
        app.loadGraphlyPackObject(pkg, deckTitle, false);
      } catch (_) { }

      applyLoadedDeck(pkg, slides, deckTitle);
      setStatusBadge(true, '.mp4');
    } catch (err) {
      setStatusBadge(true, '.mp4');
      showError(err.message || '공유 링크를 불러오는 중 오류가 발생했습니다.');
    } finally {
      els.btnLoadShareUrl.disabled = false;
      els.btnLoadShareUrl.textContent = '열기';
    }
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

  function selectScopeMode(mode, rangeText = '') {
    state.scopeMode = mode;
    state.selectedIndices.clear();

    if (mode === 'recorded') {
      state.slides.forEach((s, idx) => {
        if (slideHasValidAudio(s)) state.selectedIndices.add(idx);
      });
      els.inputSlideRange.value = '';
      els.inputSlideRange.classList.remove('active');
    } else if (mode === 'all') {
      state.slides.forEach((_, idx) => state.selectedIndices.add(idx));
      els.inputSlideRange.value = '';
      els.inputSlideRange.classList.remove('active');
    } else if (mode === 'range') {
      els.inputSlideRange.classList.add('active');
      const cleaned = String(rangeText || '').trim();
      const maxN = state.slides.length;
      if (cleaned) {
        const norm = cleaned
          .replace(/[～〜–—−~]/g, '-')
          .replace(/[，、；;]/g, ',')
          .replace(/(\d+)\s*-\s*(\d+)/g, '$1-$2');
        const parts = norm.split(/[,\s]+/).filter(Boolean);
        for (const part of parts) {
          const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
          if (m) {
            let a = parseInt(m[1], 10);
            let b = parseInt(m[2], 10);
            if (a > b) [a, b] = [b, a];
            for (let k = Math.max(1, a); k <= Math.min(maxN, b); k++) {
              state.selectedIndices.add(k - 1);
            }
          } else if (/^\d+$/.test(part)) {
            const n = parseInt(part, 10);
            if (n >= 1 && n <= maxN) state.selectedIndices.add(n - 1);
          }
        }
      }
    }

    els.btnScopeRecorded.classList.toggle('active', mode === 'recorded');
    els.btnScopeAll.classList.toggle('active', mode === 'all');
    updateDeckAndOutputSummary();
  }

  function selectAspectMode(aspect) {
    state.aspectMode = aspect;
    els.aspectRatioGroup.querySelectorAll('.ca-seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.aspect === aspect);
    });
    updateDeckAndOutputSummary();
  }

  function applyLoadedDeck(pack, slides, title) {
    state.loadedPack = pack;
    state.slides = slides;
    state.loadedTitle = title;
    state.lastConvertedMaxSlideIdx = -1;

    const totalCount = slides.length;
    const recordedIndices = [];
    slides.forEach((s, idx) => {
      if (slideHasValidAudio(s)) recordedIndices.push(idx);
    });
    const recordedCount = recordedIndices.length;

    els.btnScopeRecorded.textContent = `녹화 전체 (${recordedCount})`;
    els.btnScopeRecorded.disabled = (recordedCount === 0);
    els.btnScopeAll.textContent = `전체 (${totalCount})`;
    els.inputOutputFileName.value = sanitizeFileName(title);
    els.inputSlideRange.value = '';

    // Auto-select scope
    if (recordedCount > 0) {
      selectScopeMode('recorded');
    } else {
      selectScopeMode('all');
      showError('음성 녹화가 없는 노트입니다. 슬라이드당 3초 정지 영상으로 변환됩니다.', true);
    }

    // Smart auto-select aspect ratio: landscape -> '16:9', portrait -> '9:16'
    const refSlide = recordedCount > 0 ? slides[recordedIndices[0]] : slides[0];
    const sz = getSlideRecordedStageSize(refSlide);
    const autoAspect = (sz.h > sz.w * 1.05) ? '9:16' : '16:9';
    selectAspectMode(autoAspect);

    setStagePanel('loaded');
  }

  function returnToLoadedForOtherPages() {
    if (state.isConverting) return;
    showError('');
    try {
      els.resultVideoPlayer.pause();
    } catch (_) { }

    if (
      state.slides.length > 1 &&
      state.lastConvertedMaxSlideIdx >= 0 &&
      state.lastConvertedMaxSlideIdx < state.slides.length - 1
    ) {
      const nextStartIdx = state.lastConvertedMaxSlideIdx + 1;
      const { maxDisplayMin } = getSingleRunDurationPolicy();
      const targetMs = maxDisplayMin * 60 * 1000;
      let accMs = 0;
      let endIdx = nextStartIdx;
      for (let i = nextStartIdx; i < state.slides.length; i++) {
        const d = getSlideDurationMs(state.slides[i]);
        if (i > nextStartIdx && (accMs + d) > targetMs) break;
        accMs += d;
        endIdx = i;
      }
      const nextRangeStr = (endIdx > nextStartIdx)
        ? `${nextStartIdx + 1}-${endIdx + 1}`
        : `${nextStartIdx + 1}`;
      els.inputSlideRange.value = nextRangeStr;
      selectScopeMode('range', nextRangeStr);
    }

    setStagePanel('loaded');
    updateDeckAndOutputSummary();
    setTimeout(() => {
      if (els.inputSlideRange) {
        els.inputSlideRange.focus();
        try { els.inputSlideRange.select(); } catch (_) { }
      }
    }, 30);
  }

  function resetToEmptyPanel() {
    if (state.isConverting) return;
    showError('');
    releaseActiveDeckPdfPins();
    state.lastConvertedMaxSlideIdx = -1;
    try {
      els.resultVideoPlayer.pause();
      els.resultVideoPlayer.removeAttribute('src');
      els.resultVideoPlayer.load();
    } catch (_) { }
    els.inputGraphlyFile.value = '';
    setStagePanel('empty');
  }

  function resolveOutputResolution(firstSlideStageW, firstSlideStageH) {
    const use1440p = (state.qualityMode === '1440p' && !isMobileOrPadDevice());
    const longSide = use1440p ? 2560 : ((state.qualityMode === '720p') ? 1280 : 1920);
    const shortSide = use1440p ? 1440 : ((state.qualityMode === '720p') ? 720 : 1080);
    const sw = Math.max(200, Number(firstSlideStageW) || 1440);
    const sh = Math.max(200, Number(firstSlideStageH) || 900);

    if (state.aspectMode === '9:16') {
      return { outW: shortSide, outH: longSide };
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
      outW = toEvenInt(Math.min(longSide, Math.max(320, outW)));
      outH = toEvenInt(Math.min(longSide, Math.max(320, outH)));
      return { outW, outH };
    }
    // Default '16:9'
    return { outW: longSide, outH: shortSide };
  }

  function computeSuggestedSafeRangeExample(maxDisplayMin) {
    const targetMs = maxDisplayMin * 60 * 1000;
    const totalSlides = state.slides.length;
    if (totalSlides <= 1) return '1';
    let accMs = 0;
    let endPage = 1;
    for (let i = 0; i < totalSlides; i++) {
      const d = getSlideDurationMs(state.slides[i]);
      if (i > 0 && (accMs + d) > targetMs) break;
      accMs += d;
      endPage = i + 1;
    }
    endPage = Math.min(totalSlides, Math.max(1, endPage));
    return endPage > 1 ? `1-${endPage}` : '1';
  }

  function updateDeckAndOutputSummary() {
    const orderedSelected = Array.from(state.selectedIndices).sort((a, b) => a - b);
    let totalDurMs = 0;
    let selectedRecCount = 0;
    orderedSelected.forEach(idx => {
      const s = state.slides[idx];
      totalDurMs += getSlideDurationMs(s);
      if (slideHasValidAudio(s)) selectedRecCount++;
    });

    const tagLabel = (selectedRecCount > 0 && selectedRecCount === orderedSelected.length)
      ? `녹화 ${orderedSelected.length}장`
      : `${orderedSelected.length}장`;
    els.lblLoadedMeta.textContent = `${tagLabel} · ${formatDuration(totalDurMs)}`;

    const { maxDisplayMin, graceLimitMs } = getSingleRunDurationPolicy();
    const isOverDurationLimit = orderedSelected.length > 0 && totalDurMs > graceLimitMs;

    if (els.durationLimitNotice) {
      if (isOverDurationLimit) {
        const exampleRange = computeSuggestedSafeRangeExample(maxDisplayMin);
        els.durationLimitNotice.innerHTML =
          `선택 분량 <strong>${formatKoreanDurationSummary(totalDurMs)}</strong> · 1회 최대 <strong>${maxDisplayMin}분</strong>까지 변환 가능합니다.<br>` +
          `위 <strong>범위</strong> 칸에서 페이지를 나누어 입력해 주세요. (예: <code>${exampleRange}</code>)`;
        els.durationLimitNotice.classList.remove('hidden');
      } else {
        els.durationLimitNotice.innerHTML = '';
        els.durationLimitNotice.classList.add('hidden');
      }
    }

    els.btnStartConvert.disabled = (orderedSelected.length === 0 || state.isConverting || isOverDurationLimit);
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

    const fadeSamples = Math.min(192, Math.floor(sampleRate * 0.004));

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
        console.warn('[MP4 Converter] Audio segment decode skipped:', audioErr);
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
    const isReplay = Boolean(app && (app._isAudioReplayActive || app.isStudentAudioVideoOnlyMode));
    const flushOne = (widget, cardRef) => {
      if (!widget) return;
      if (widget._pipRenderRafId && win) {
        try { win.cancelAnimationFrame(widget._pipRenderRafId); } catch (_) { }
        widget._pipRenderRafId = null;
      }
      if (widget.style.display !== 'none' && !widget.classList.contains('minimized') && typeof app.renderPipGraphCard === 'function') {
        try { app.renderPipGraphCard(cardRef); } catch (_) { }
      }
      if (isReplay && widget._pipStealthTimer && win) {
        try { win.clearTimeout(widget._pipStealthTimer); } catch (_) { }
        widget._pipStealthTimer = null;
      }
    };
    flushOne(doc.getElementById('graphCardWidget'), 'primary');
    if (Array.isArray(app.extraGraphCards)) {
      app.extraGraphCards.forEach(c => {
        if (c && c.el) flushOne(c.el, c);
      });
    }
  }

  const REPLAY_EXCLUDED_DOM_IDS = new Set([
    'panelAudioRecordActions',
    'panelStealthRecordActions',
    'wrapStealthRecordDot',
    'audioSyncFloatingBar',
    'btnAudioCenterPlayPause',
    'audioCenterActionFlash',
    'audioHairlineProgress',
    'audioRecStartEdgeCue',
    'inkClipsPopover',
    'modalSaveInkClip',
    'panelQuickExport',
    'pdfBoardGridPopover',
    'playlistGridPopover',
    'playlistAddSlideMenu',
    'virtualStylusPen'
  ]);

  const REPLAY_CHROME_ROOT_SELECTORS = [
    '#railDock',
    '#railDrawer',
    '#railResetBoardPopover',
    '#railAddTargetPopover',
    '#curveContextBar',
    '#pwRegionPopover',
    '#rightActionToolbar',
    '#btnExitScreenAnnotate',
    '#btnRestoreAllUITab',
    '#inkFloatingToolbar',
    '#lassoActionFloatingBar',
    '#inkShapesPopover',
    '#quickDonutPaletteOverlay',
    '#inkSizeFlyout',
    '#quickPillRemote',
    '#floatingTimerWidget',
    '#graphSnapFloatingBar',
    '#pdfToGraphCropFloatingBar',
    '#btnCancelPdfCropToGraph',
    '#lessonPlaylistNavBar',
    '#topSlideBarMiniTab'
  ];

  function isVisibleCssColor(col) {
    if (!col || col === 'transparent' || col === 'none') return false;
    if (col === 'rgba(0, 0, 0, 0)') return false;
    const m = col.match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
    if (m && m[1] !== undefined && parseFloat(m[1]) <= 0.004) return false;
    return true;
  }

  function parseCssRadiusPx(val, refW, refH) {
    if (!val) return 0;
    const first = String(val).trim().split(/\s+/)[0] || '';
    if (!first) return 0;
    const num = parseFloat(first);
    if (!Number.isFinite(num) || num <= 0) return 0;
    if (first.endsWith('%')) {
      return (Math.min(refW, refH) * num) / 100;
    }
    return num;
  }

  function getElementRadiiScaled(cs, sw, sh, fitScale) {
    const maxR = Math.max(0, Math.min(sw, sh) * 0.5);
    const tl = Math.min(maxR, parseCssRadiusPx(cs.borderTopLeftRadius, sw, sh)) * fitScale;
    const tr = Math.min(maxR, parseCssRadiusPx(cs.borderTopRightRadius, sw, sh)) * fitScale;
    const br = Math.min(maxR, parseCssRadiusPx(cs.borderBottomRightRadius, sw, sh)) * fitScale;
    const bl = Math.min(maxR, parseCssRadiusPx(cs.borderBottomLeftRadius, sw, sh)) * fitScale;
    return [tl, tr, br, bl];
  }

  function traceRoundedRectPath(ctx, x, y, w, h, radii) {
    ctx.beginPath();
    const hasRadius = Array.isArray(radii)
      ? (radii[0] > 0.2 || radii[1] > 0.2 || radii[2] > 0.2 || radii[3] > 0.2)
      : (Number(radii) > 0.2);
    if (!hasRadius) {
      ctx.rect(x, y, w, h);
      return;
    }
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, radii);
      return;
    }
    const r = Math.min(w * 0.5, h * 0.5, Array.isArray(radii) ? radii[0] : (Number(radii) || 0));
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function extractOuterDropShadow(boxShadowStr, fitScale) {
    if (!boxShadowStr || boxShadowStr === 'none') return null;
    // Split top-level comma-separated shadows while keeping rgb()/rgba() intact
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < boxShadowStr.length; i++) {
      const ch = boxShadowStr[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        parts.push(boxShadowStr.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(boxShadowStr.slice(start).trim());

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p || /\binset\b/i.test(p)) continue;
      const colMatch = p.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/);
      if (!colMatch || !isVisibleCssColor(colMatch[0])) continue;
      const rest = p.replace(colMatch[0], ' ').trim();
      const nums = rest.match(/-?[\d.]+px/g);
      if (!nums || nums.length < 2) continue;
      const ox = parseFloat(nums[0]) || 0;
      const oy = parseFloat(nums[1]) || 0;
      const blur = nums.length >= 3 ? (parseFloat(nums[2]) || 0) : 0;
      const spread = nums.length >= 4 ? (parseFloat(nums[3]) || 0) : 0;
      if (blur <= 0.5 && Math.abs(ox) <= 0.5 && Math.abs(oy) <= 0.5 && spread > 0) {
        continue;
      }
      return {
        color: colMatch[0],
        offsetX: ox * fitScale,
        offsetY: oy * fitScale,
        blur: Math.min(36 * fitScale, Math.max(0, blur * fitScale))
      };
    }
    return null;
  }

  function extractLinearGradientFill(outCtx, bgImageStr, ox, oy, ow, oh) {
    if (!bgImageStr || bgImageStr === 'none' || !bgImageStr.includes('linear-gradient')) return null;
    const cols = bgImageStr.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/g);
    if (!cols || cols.length < 2) return null;
    const grad = outCtx.createLinearGradient(ox, oy, ox + ow, oy + oh);
    grad.addColorStop(0, cols[0]);
    grad.addColorStop(1, cols[cols.length - 1]);
    return grad;
  }

  function serializeLiveSvgWithComputedStyles(svgEl, win) {
    const r = svgEl.getBoundingClientRect();
    if (!r || r.width <= 0.5 || r.height <= 0.5) return '';

    const clone = svgEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    if (!clone.getAttribute('viewBox')) {
      const attrW = parseFloat(svgEl.getAttribute('width')) || r.width || 24;
      const attrH = parseFloat(svgEl.getAttribute('height')) || r.height || 24;
      clone.setAttribute('viewBox', `0 0 ${attrW} ${attrH}`);
    }
    const rasterW = Math.max(12, Math.round(r.width * 2.5));
    const rasterH = Math.max(12, Math.round(r.height * 2.5));
    clone.setAttribute('width', String(rasterW));
    clone.setAttribute('height', String(rasterH));
    clone.removeAttribute('class');
    clone.removeAttribute('id');
    clone.removeAttribute('style');

    const NON_RENDERED_SVG_DEF_TAGS = new Set([
      'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'filter', 'symbol'
    ]);

    const bakeNode = (origNode, cloneNode, isRoot) => {
      const tag = (origNode.tagName || '').toLowerCase();
      if (NON_RENDERED_SVG_DEF_TAGS.has(tag)) {
        return;
      }
      const cs = win.getComputedStyle(origNode);
      if (!isRoot) {
        const op = parseFloat(cs.opacity);
        if (cs.display === 'none' || cs.visibility === 'hidden' || (Number.isFinite(op) && op <= 0.005)) {
          if (cloneNode.parentNode) cloneNode.parentNode.removeChild(cloneNode);
          return;
        }
      }
      const isPaintableTag = (
        tag === 'svg' || tag === 'g' || tag === 'path' || tag === 'line' ||
        tag === 'polyline' || tag === 'polygon' || tag === 'circle' ||
        tag === 'ellipse' || tag === 'rect' || tag === 'text'
      );
      if (isPaintableTag) {
        if (cs.fill) {
          cloneNode.setAttribute('fill', cs.fill);
        }
        if (cs.stroke && cs.stroke !== 'none') {
          cloneNode.setAttribute('stroke', cs.stroke);
          if (cs.strokeWidth) cloneNode.setAttribute('stroke-width', cs.strokeWidth);
          if (cs.strokeLinecap) cloneNode.setAttribute('stroke-linecap', cs.strokeLinecap);
          if (cs.strokeLinejoin) cloneNode.setAttribute('stroke-linejoin', cs.strokeLinejoin);
          if (cs.strokeDasharray && cs.strokeDasharray !== 'none') {
            cloneNode.setAttribute('stroke-dasharray', cs.strokeDasharray);
          }
          if (cs.strokeDashoffset && cs.strokeDashoffset !== '0px') {
            cloneNode.setAttribute('stroke-dashoffset', cs.strokeDashoffset);
          }
        } else if (!isRoot) {
          cloneNode.setAttribute('stroke', 'none');
        }
        if (!isRoot && cs.opacity && cs.opacity !== '1') {
          cloneNode.setAttribute('opacity', cs.opacity);
        }
        if (cs.fillOpacity && cs.fillOpacity !== '1') {
          cloneNode.setAttribute('fill-opacity', cs.fillOpacity);
        }
        if (cs.strokeOpacity && cs.strokeOpacity !== '1') {
          cloneNode.setAttribute('stroke-opacity', cs.strokeOpacity);
        }
        if (tag === 'text') {
          if (cs.fontFamily) cloneNode.setAttribute('font-family', cs.fontFamily);
          if (cs.fontSize) cloneNode.setAttribute('font-size', cs.fontSize);
          if (cs.fontWeight) cloneNode.setAttribute('font-weight', cs.fontWeight);
        }
      }
      if (!isRoot) {
        cloneNode.removeAttribute('class');
        cloneNode.removeAttribute('style');
      }

      const origChildren = Array.from(origNode.children || []);
      const cloneChildren = Array.from(cloneNode.children || []);
      const count = Math.min(origChildren.length, cloneChildren.length);
      for (let i = 0; i < count; i++) {
        bakeNode(origChildren[i], cloneChildren[i], false);
      }
    };

    bakeNode(svgEl, clone, true);
    try {
      return new XMLSerializer().serializeToString(clone);
    } catch (_) {
      return '';
    }
  }

  async function ensureSvgRasterImage(svgEl, win) {
    const serialized = serializeLiveSvgWithComputedStyles(svgEl, win);
    if (!serialized) return null;
    svgEl._mp4SvgCacheKey = serialized;

    const cached = svgRasterCache.get(serialized);
    if (cached && cached.ready) {
      return cached.img;
    }
    if (cached && cached.promise) {
      return cached.promise;
    }

    const img = new Image();
    const entry = { img, ready: false, promise: null };
    const loadPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        entry.ready = Boolean(ok && img.naturalWidth > 0);
        entry.promise = null;
        resolve(entry.ready ? img : null);
      };
      const timerId = setTimeout(() => finish(img.complete && img.naturalWidth > 0), 350);
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized);
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(true)).catch(() => { });
      }
    });

    entry.promise = loadPromise;
    if (svgRasterCache.size >= 280) {
      const oldestKey = svgRasterCache.keys().next().value;
      if (oldestKey !== undefined) svgRasterCache.delete(oldestKey);
    }
    svgRasterCache.set(serialized, entry);
    return loadPromise;
  }

  function collectVisibleSvgsInDomTree(el, win, canvasRect, clipRect, parentOpacity, outList, skipClass) {
    if (!el || el.nodeType !== 1) return;
    if (el.id && REPLAY_EXCLUDED_DOM_IDS.has(el.id)) return;
    if (skipClass && el.classList && el.classList.contains(skipClass)) return;

    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'audio' || tag === 'video') return;

    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const op = Number.isFinite(parseFloat(cs.opacity)) ? parseFloat(cs.opacity) : 1;
    const effOp = parentOpacity * op;
    if (effOp <= 0.015) return;

    const r = el.getBoundingClientRect();
    const sx = r.left - canvasRect.left;
    const sy = r.top - canvasRect.top;
    const sw = r.width;
    const sh = r.height;

    const clipsChildren = (cs.overflowX !== 'visible' || cs.overflowY !== 'visible');
    if (clipsChildren || tag === 'svg') {
      if (sw <= 0.5 || sh <= 0.5) return;
      if (sx + sw < clipRect.left || sx > clipRect.right || sy + sh < clipRect.top || sy > clipRect.bottom) {
        return;
      }
    }

    if (tag === 'svg') {
      if (el.dataset && el.dataset.timerRingRatio !== undefined) return;
      outList.push(el);
      return;
    }

    let nextClip = clipRect;
    if (clipsChildren) {
      nextClip = {
        left: Math.max(clipRect.left, sx),
        top: Math.max(clipRect.top, sy),
        right: Math.min(clipRect.right, sx + sw),
        bottom: Math.min(clipRect.bottom, sy + sh)
      };
      if (nextClip.right <= nextClip.left + 0.5 || nextClip.bottom <= nextClip.top + 0.5) return;
    }

    const children = el.children;
    for (let i = 0; i < children.length; i++) {
      collectVisibleSvgsInDomTree(children[i], win, canvasRect, nextClip, effOp, outList, skipClass);
    }
  }

  async function prewarmSvgsForRoots(roots, win, canvasRect, stageClip, skipClass = '') {
    const svgEls = [];
    for (let i = 0; i < roots.length; i++) {
      collectVisibleSvgsInDomTree(roots[i], win, canvasRect, stageClip, 1, svgEls, skipClass);
    }
    if (svgEls.length === 0) return;
    const pending = [];
    for (let i = 0; i < svgEls.length; i++) {
      const p = ensureSvgRasterImage(svgEls[i], win);
      if (p && typeof p.then === 'function') pending.push(p);
    }
    if (pending.length > 0) {
      await Promise.all(pending);
    }
  }

  function paintDirectTextNodesSync(outCtx, el, cs, geom, clipRect, effOpacity) {
    const doc = geom.doc;
    const { offsetX, offsetY, fitScale, canvasRect } = geom;
    const childNodes = el.childNodes;
    if (!childNodes || childNodes.length === 0) return;

    const fontWeight = cs.fontWeight || '500';
    const fontStyle = (cs.fontStyle && cs.fontStyle !== 'normal') ? (cs.fontStyle + ' ') : '';
    const fontSizePx = Math.max(7, (parseFloat(cs.fontSize) || 12) * fitScale);
    const fontFamily = cs.fontFamily || '"Pretendard", sans-serif';
    const textColor = cs.color || '#0f172a';
    const isEllipsis = (cs.textOverflow === 'ellipsis' && cs.overflowX === 'hidden');

    for (let i = 0; i < childNodes.length; i++) {
      const node = childNodes[i];
      if (!node || node.nodeType !== 3) continue;
      const rawText = node.nodeValue;
      if (!rawText || !rawText.trim()) continue;
      const text = rawText.replace(/\s+/g, ' ').trim();
      if (!text) continue;

      let range;
      try {
        range = doc.createRange();
        range.selectNodeContents(node);
      } catch (_) {
        continue;
      }
      const rects = range.getClientRects();
      if (!rects || rects.length === 0) continue;

      const bRect = range.getBoundingClientRect();
      const tx = bRect.left - canvasRect.left;
      const ty = bRect.top - canvasRect.top;
      const tw = bRect.width;
      const th = bRect.height;
      if (tw <= 0.5 || th <= 0.5) continue;
      if (tx + tw < clipRect.left || tx > clipRect.right || ty + th < clipRect.top || ty > clipRect.bottom) {
        continue;
      }

      outCtx.save();
      outCtx.globalAlpha = effOpacity;
      outCtx.font = `${fontStyle}${fontWeight} ${fontSizePx.toFixed(2)}px ${fontFamily}`;
      outCtx.fillStyle = textColor;
      outCtx.textBaseline = 'middle';
      outCtx.textAlign = 'left';

      if (rects.length === 1) {
        const r0 = rects[0];
        const rx = offsetX + (r0.left - canvasRect.left) * fitScale;
        const ry = offsetY + (r0.top - canvasRect.top + r0.height * 0.52) * fitScale;
        let drawStr = text;
        if (isEllipsis) {
          const elRect = el.getBoundingClientRect();
          const maxW = Math.max(8, (elRect.right - r0.left - (parseFloat(cs.paddingRight) || 0)) * fitScale);
          if (outCtx.measureText(drawStr).width > maxW + 1.5) {
            while (drawStr.length > 1 && outCtx.measureText(drawStr + '…').width > maxW) {
              drawStr = drawStr.slice(0, -1);
            }
            drawStr += '…';
          }
        }
        outCtx.fillText(drawStr, rx, ry);
      } else {
        // Multi-line wrapped text inside container
        const maxLineW = Math.max(16, tw * fitScale + 4 * fitScale);
        const words = text.split(' ');
        const lines = [];
        let curLine = '';
        for (let wIdx = 0; wIdx < words.length; wIdx++) {
          const word = words[wIdx];
          const cand = curLine ? `${curLine} ${word}` : word;
          if (curLine && outCtx.measureText(cand).width > maxLineW) {
            lines.push(curLine);
            curLine = word;
          } else {
            curLine = cand;
          }
        }
        if (curLine) lines.push(curLine);
        const lineH = (th / Math.max(1, lines.length)) * fitScale;
        const baseX = offsetX + tx * fitScale;
        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          const ly = offsetY + ty * fitScale + lineH * (lIdx + 0.52);
          outCtx.fillText(lines[lIdx], baseX, ly);
        }
      }
      outCtx.restore();
    }
  }

  function paintDomSubtreeSync(outCtx, el, geom, clipRect, parentOpacity = 1, skipClass = '') {
    if (!el || el.nodeType !== 1) return;
    if (el.id && REPLAY_EXCLUDED_DOM_IDS.has(el.id)) return;
    if (skipClass && el.classList && el.classList.contains(skipClass)) return;

    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'audio' || tag === 'video') return;
    if (tag === 'input') {
      const inpType = (el.getAttribute('type') || 'text').toLowerCase();
      if (inpType === 'file' || inpType === 'checkbox' || inpType === 'radio' || inpType === 'hidden') return;
    }

    const { win, offsetX, offsetY, fitScale, canvasRect, isLight } = geom;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;

    const ownOpacity = Number.isFinite(parseFloat(cs.opacity)) ? parseFloat(cs.opacity) : 1;
    const effOpacity = parentOpacity * ownOpacity;
    if (effOpacity <= 0.015) return;

    const r = el.getBoundingClientRect();
    const sx = r.left - canvasRect.left;
    const sy = r.top - canvasRect.top;
    const sw = r.width;
    const sh = r.height;

    const clipsChildren = (cs.overflowX !== 'visible' || cs.overflowY !== 'visible');
    const isLeafLike = (tag === 'svg' || tag === 'img' || tag === 'canvas' || tag === 'input' || el.children.length === 0);
    const outsideClip = (
      sw <= 0.5 ||
      sh <= 0.5 ||
      (sx + sw) < clipRect.left ||
      sx > clipRect.right ||
      (sy + sh) < clipRect.top ||
      sy > clipRect.bottom
    );
    if ((clipsChildren || isLeafLike) && outsideClip) {
      return;
    }

    const ox = offsetX + sx * fitScale;
    const oy = offsetY + sy * fitScale;
    const ow = sw * fitScale;
    const oh = sh * fitScale;

    // 1. Inline <svg> vector icon / preset thumbnail (+ 타이머 원형 게이지 순수 벡터 직접 렌더링)
    if (tag === 'svg') {
      if (el.dataset && el.dataset.timerRingRatio !== undefined) {
        const ratio = Math.max(0, Math.min(1, parseFloat(el.dataset.timerRingRatio) || 0));
        const rawSw = parseFloat(el.dataset.timerRingSw) || 5.8;
        const vbAttr = el.getAttribute('viewBox') || '';
        const vbParts = vbAttr.trim().split(/[\s,]+/);
        const vbSize = Math.max(10, parseFloat(vbParts[2]) || sw || 100);
        const scaleSvg = Math.min(ow, oh) / vbSize;
        const cxRing = ox + ow * 0.5;
        const cyRing = oy + oh * 0.5;
        const rRing = Math.max(2, (vbSize * 0.5 - rawSw * 0.5 - 1) * scaleSvg);
        const lwRing = Math.max(1, rawSw * scaleSvg);

        outCtx.save();
        outCtx.globalAlpha = effOpacity;
        outCtx.beginPath();
        outCtx.arc(cxRing, cyRing, rRing, 0, Math.PI * 2);
        outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)';
        outCtx.lineWidth = lwRing;
        outCtx.stroke();

        if (ratio > 0.0008) {
          const startAng = -Math.PI * 0.5;
          const endAng = startAng + ratio * Math.PI * 2;
          outCtx.beginPath();
          outCtx.arc(cxRing, cyRing, rRing, startAng, endAng, false);
          outCtx.strokeStyle = isLight ? '#0f172a' : '#f8fafc';
          outCtx.lineWidth = lwRing;
          outCtx.lineCap = 'round';
          outCtx.stroke();
        }
        outCtx.restore();
        return;
      }

      const key = el._mp4SvgCacheKey;
      const entry = key ? svgRasterCache.get(key) : null;
      if (entry && entry.ready && entry.img) {
        outCtx.save();
        outCtx.globalAlpha = effOpacity;
        outCtx.imageSmoothingEnabled = true;
        outCtx.imageSmoothingQuality = 'high';
        try {
          outCtx.drawImage(entry.img, ox, oy, ow, oh);
        } catch (_) { }
        outCtx.restore();
      }
      return;
    }

    // 2. Corner sub-caret triangle on #btnInkShapes (.ink-btn-sub-caret)
    if (el.classList && el.classList.contains('ink-btn-sub-caret')) {
      const caretCol = isVisibleCssColor(cs.borderBottomColor) ? cs.borderBottomColor : (cs.color || '#94a3b8');
      const sz = Math.max(2.5, 3.6 * fitScale);
      outCtx.save();
      outCtx.globalAlpha = effOpacity;
      outCtx.fillStyle = caretCol;
      outCtx.beginPath();
      outCtx.moveTo(ox + ow, oy + oh - sz);
      outCtx.lineTo(ox + ow, oy + oh);
      outCtx.lineTo(ox + ow - sz, oy + oh);
      outCtx.closePath();
      outCtx.fill();
      outCtx.restore();
      return;
    }

    // 3. Toggle switch pill + pseudo-element knob (.vf-toggle-slider)
    if (el.classList && el.classList.contains('vf-toggle-slider')) {
      const chk = el.parentElement ? el.parentElement.querySelector('input[type="checkbox"]') : null;
      const isChecked = Boolean(chk && chk.checked);
      const pillR = oh * 0.5;
      outCtx.save();
      outCtx.globalAlpha = effOpacity;
      traceRoundedRectPath(outCtx, ox, oy, ow, oh, pillR);
      outCtx.fillStyle = isVisibleCssColor(cs.backgroundColor)
        ? cs.backgroundColor
        : (isChecked ? '#334155' : (isLight ? '#cbd5e1' : 'rgba(255,255,255,0.18)'));
      outCtx.fill();

      const pad = Math.max(1.5 * fitScale, oh * 0.12);
      const knobR = Math.max(2, (oh - pad * 2) * 0.5);
      const knobCx = isChecked ? (ox + ow - pad - knobR) : (ox + pad + knobR);
      const knobCy = oy + oh * 0.5;
      outCtx.beginPath();
      outCtx.arc(knobCx, knobCy, knobR, 0, Math.PI * 2);
      outCtx.fillStyle = (!isLight && isChecked) ? '#0f172a' : '#ffffff';
      outCtx.fill();
      outCtx.restore();
      return;
    }

    // 4. Range slider (<input type="range">)
    if (tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'range') {
      const minV = Number.isFinite(parseFloat(el.min)) ? parseFloat(el.min) : 0;
      const maxV = Number.isFinite(parseFloat(el.max)) ? parseFloat(el.max) : 100;
      const curV = Number.isFinite(parseFloat(el.value)) ? parseFloat(el.value) : minV;
      const ratio = Math.max(0, Math.min(1, (curV - minV) / Math.max(1e-6, maxV - minV)));
      const trackH = Math.max(3 * fitScale, Math.min(5.5 * fitScale, oh * 0.34));
      const trackY = oy + (oh - trackH) * 0.5;
      const thumbR = Math.max(4.5 * fitScale, Math.min(7 * fitScale, oh * 0.44));
      const usableW = Math.max(2, ow - thumbR * 2);
      const thumbCx = ox + thumbR + usableW * ratio;

      outCtx.save();
      outCtx.globalAlpha = effOpacity;
      traceRoundedRectPath(outCtx, ox, trackY, ow, trackH, trackH * 0.5);
      outCtx.fillStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.30)';
      outCtx.fill();

      if (thumbCx > ox + 1) {
        traceRoundedRectPath(outCtx, ox, trackY, Math.min(ow, thumbCx - ox), trackH, trackH * 0.5);
        outCtx.fillStyle = isLight ? '#334155' : '#e2e8f0';
        outCtx.fill();
      }

      outCtx.beginPath();
      outCtx.arc(thumbCx, oy + oh * 0.5, thumbR, 0, Math.PI * 2);
      outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
      outCtx.fill();
      outCtx.lineWidth = Math.max(1, 1.4 * fitScale);
      outCtx.strokeStyle = isLight ? '#ffffff' : '#0f172a';
      outCtx.stroke();
      outCtx.restore();
      return;
    }

    // 5. Embedded <canvas> or <img> inside UI chrome
    if (tag === 'canvas' && el.width > 1 && el.height > 1) {
      outCtx.save();
      outCtx.globalAlpha = effOpacity;
      try { outCtx.drawImage(el, ox, oy, ow, oh); } catch (_) { }
      outCtx.restore();
      return;
    }
    if (tag === 'img' && el.complete && el.naturalWidth > 0) {
      outCtx.save();
      outCtx.globalAlpha = effOpacity;
      try { outCtx.drawImage(el, ox, oy, ow, oh); } catch (_) { }
      outCtx.restore();
      return;
    }

    // 6. Standard element box (drop shadow, background, borders, active/hover rings)
    const radii = getElementRadiiScaled(cs, sw, sh, fitScale);
    if (!outsideClip && ow > 0.5 && oh > 0.5) {
      const hasBgColor = isVisibleCssColor(cs.backgroundColor);
      const gradFill = extractLinearGradientFill(outCtx, cs.backgroundImage, ox, oy, ow, oh);
      const hasFill = Boolean(hasBgColor || gradFill);

      const btW = (cs.borderTopStyle !== 'none' ? parseFloat(cs.borderTopWidth) : 0) || 0;
      const brW = (cs.borderRightStyle !== 'none' ? parseFloat(cs.borderRightWidth) : 0) || 0;
      const bbW = (cs.borderBottomStyle !== 'none' ? parseFloat(cs.borderBottomWidth) : 0) || 0;
      const blW = (cs.borderLeftStyle !== 'none' ? parseFloat(cs.borderLeftWidth) : 0) || 0;
      const hasTopB = btW > 0.1 && isVisibleCssColor(cs.borderTopColor);
      const hasRightB = brW > 0.1 && isVisibleCssColor(cs.borderRightColor);
      const hasBottomB = bbW > 0.1 && isVisibleCssColor(cs.borderBottomColor);
      const hasLeftB = blW > 0.1 && isVisibleCssColor(cs.borderLeftColor);
      const hasAnyBorder = hasTopB || hasRightB || hasBottomB || hasLeftB;

      if (hasFill || hasAnyBorder) {
        outCtx.save();
        outCtx.globalAlpha = effOpacity;

        if (hasFill) {
          const dropShadow = extractOuterDropShadow(cs.boxShadow, fitScale);
          if (dropShadow) {
            outCtx.save();
            outCtx.shadowColor = dropShadow.color;
            outCtx.shadowBlur = dropShadow.blur;
            outCtx.shadowOffsetX = dropShadow.offsetX;
            outCtx.shadowOffsetY = dropShadow.offsetY;
            traceRoundedRectPath(outCtx, ox, oy, ow, oh, radii);
            outCtx.fillStyle = gradFill || cs.backgroundColor;
            outCtx.fill();
            outCtx.restore();
          } else {
            traceRoundedRectPath(outCtx, ox, oy, ow, oh, radii);
            outCtx.fillStyle = gradFill || cs.backgroundColor;
            outCtx.fill();
          }
        }

        if (hasTopB && hasRightB && hasBottomB && hasLeftB && Math.abs(btW - bbW) < 0.2 && Math.abs(btW - blW) < 0.2) {
          traceRoundedRectPath(outCtx, ox, oy, ow, oh, radii);
          outCtx.strokeStyle = cs.borderTopColor;
          outCtx.lineWidth = Math.max(0.8, btW * fitScale);
          if (cs.borderTopStyle === 'dashed') {
            outCtx.setLineDash([4 * fitScale, 3 * fitScale]);
          }
          outCtx.stroke();
          outCtx.setLineDash([]);
        } else if (hasAnyBorder) {
          if (hasTopB) {
            outCtx.beginPath();
            outCtx.moveTo(ox, oy + (btW * fitScale) * 0.5);
            outCtx.lineTo(ox + ow, oy + (btW * fitScale) * 0.5);
            outCtx.strokeStyle = cs.borderTopColor;
            outCtx.lineWidth = Math.max(0.8, btW * fitScale);
            outCtx.stroke();
          }
          if (hasBottomB) {
            outCtx.beginPath();
            outCtx.moveTo(ox, oy + oh - (bbW * fitScale) * 0.5);
            outCtx.lineTo(ox + ow, oy + oh - (bbW * fitScale) * 0.5);
            outCtx.strokeStyle = cs.borderBottomColor;
            outCtx.lineWidth = Math.max(0.8, bbW * fitScale);
            outCtx.stroke();
          }
          if (hasLeftB) {
            outCtx.beginPath();
            outCtx.moveTo(ox + (blW * fitScale) * 0.5, oy);
            outCtx.lineTo(ox + (blW * fitScale) * 0.5, oy + oh);
            outCtx.strokeStyle = cs.borderLeftColor;
            outCtx.lineWidth = Math.max(0.8, blW * fitScale);
            outCtx.stroke();
          }
          if (hasRightB) {
            outCtx.beginPath();
            outCtx.moveTo(ox + ow - (brW * fitScale) * 0.5, oy);
            outCtx.lineTo(ox + ow - (brW * fitScale) * 0.5, oy + oh);
            outCtx.strokeStyle = cs.borderRightColor;
            outCtx.lineWidth = Math.max(0.8, brW * fitScale);
            outCtx.stroke();
          }
        }

        // Active color dot double-ring (.ink-color-dot.active, .pill-color-dot.active, .color-dot.active)
        if (
          el.classList &&
          el.classList.contains('active') &&
          (el.classList.contains('ink-color-dot') || el.classList.contains('pill-color-dot') || el.classList.contains('color-dot'))
        ) {
          const cxDot = ox + ow * 0.5;
          const cyDot = oy + oh * 0.5;
          const baseR = Math.min(ow, oh) * 0.5;
          outCtx.beginPath();
          outCtx.arc(cxDot, cyDot, baseR + 1.8 * fitScale, 0, Math.PI * 2);
          outCtx.strokeStyle = isLight ? '#94a3b8' : '#cbd5e1';
          outCtx.lineWidth = Math.max(1.1, 1.5 * fitScale);
          outCtx.stroke();
        }

        outCtx.restore();
      }

      // Replay pointer hover / click highlight (.replay-ui-btn-hover / .replay-ui-btn-active)
      if (el.classList && (el.classList.contains('replay-ui-btn-hover') || el.classList.contains('replay-ui-btn-active'))) {
        const isPress = el.classList.contains('replay-ui-btn-active');
        outCtx.save();
        outCtx.globalAlpha = effOpacity;
        traceRoundedRectPath(outCtx, ox, oy, ow, oh, radii);
        if (!hasFill) {
          outCtx.fillStyle = isLight
            ? (isPress ? 'rgba(15, 23, 42, 0.13)' : 'rgba(15, 23, 42, 0.07)')
            : (isPress ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.11)');
          outCtx.fill();
        }
        outCtx.strokeStyle = isLight
          ? (isPress ? 'rgba(15, 23, 42, 0.30)' : 'rgba(15, 23, 42, 0.18)')
          : (isPress ? 'rgba(255, 255, 255, 0.36)' : 'rgba(255, 255, 255, 0.24)');
        outCtx.lineWidth = Math.max(1, (isPress ? 1.3 : 1.0) * fitScale);
        outCtx.stroke();
        outCtx.restore();
      }
    }

    // 7. Overflow clipping for scroll containers (#railDrawer, #funcGrid, ellipsis titles, etc.)
    let nextClip = clipRect;
    let didPushClip = false;
    if (clipsChildren && ow > 0.5 && oh > 0.5) {
      nextClip = {
        left: Math.max(clipRect.left, sx),
        top: Math.max(clipRect.top, sy),
        right: Math.min(clipRect.right, sx + sw),
        bottom: Math.min(clipRect.bottom, sy + sh)
      };
      if (nextClip.right <= nextClip.left + 0.5 || nextClip.bottom <= nextClip.top + 0.5) {
        return;
      }
      outCtx.save();
      traceRoundedRectPath(outCtx, ox, oy, ow, oh, radii);
      outCtx.clip();
      didPushClip = true;
    }

    // 8. Direct text nodes & child elements
    paintDirectTextNodesSync(outCtx, el, cs, geom, nextClip, effOpacity);

    const children = el.children;
    for (let i = 0; i < children.length; i++) {
      paintDomSubtreeSync(outCtx, children[i], geom, nextClip, effOpacity, skipClass);
    }

    if (didPushClip) {
      outCtx.restore();
    }
  }

  function drawReplayDraftBoxesOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc) {
    const win = doc.defaultView;
    const canvasRect = app.canvas ? app.canvas.getBoundingClientRect() : { left: 0, top: 0 };
    const draftIds = ['graphSnapDragBox', 'replayCanvasStickerDraftBox'];
    for (let i = 0; i < draftIds.length; i++) {
      const boxEl = doc.getElementById(draftIds[i]);
      if (!boxEl || boxEl.style.display === 'none') continue;
      const cs = win.getComputedStyle(boxEl);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.02) continue;
      const r = boxEl.getBoundingClientRect();
      if (!r || r.width < 2 || r.height < 2) continue;
      const bx = offsetX + (r.left - canvasRect.left) * fitScale;
      const by = offsetY + (r.top - canvasRect.top) * fitScale;
      const bw = r.width * fitScale;
      const bh = r.height * fitScale;
      const rad = parseCssRadiusPx(cs.borderTopLeftRadius, r.width, r.height) * fitScale;

      outCtx.save();
      traceRoundedRectPath(outCtx, bx, by, bw, bh, rad);
      if (isVisibleCssColor(cs.backgroundColor)) {
        outCtx.fillStyle = cs.backgroundColor;
        outCtx.fill();
      }
      outCtx.strokeStyle = isVisibleCssColor(cs.borderTopColor) ? cs.borderTopColor : '#2563eb';
      outCtx.lineWidth = Math.max(1.4, (parseFloat(cs.borderTopWidth) || 2) * fitScale);
      outCtx.setLineDash([6 * fitScale, 4 * fitScale]);
      outCtx.stroke();
      outCtx.setLineDash([]);
      outCtx.restore();
    }
  }

  async function drawFloatingCardsOnOutput(outCtx, offsetX, offsetY, drawW, drawH, fitScale, app, doc, hasAudio) {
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
    const stageClip = {
      left: 0,
      top: 0,
      right: Math.max(1, drawW / Math.max(1e-6, fitScale)),
      bottom: Math.max(1, drawH / Math.max(1e-6, fitScale))
    };
    const geom = { win, doc, offsetX, offsetY, fitScale, canvasRect, isLight };
    const openCardSideTools = [];
    const openCardPopovers = [];

    if (hasAudio) {
      const cardUiRoots = [];
      cardEls.forEach(el => {
        const hdr = el.querySelector('.problem-card-header');
        if (hdr) cardUiRoots.push(hdr);
        const hdrTools = el.querySelector('.pip-header-curve-tools');
        if (hdrTools) cardUiRoots.push(hdrTools);
      });
      if (cardUiRoots.length > 0) {
        await prewarmSvgsForRoots(cardUiRoots, win, canvasRect, stageClip);
      }
    }

    cardEls.forEach(el => {
      const isMin = el.classList.contains('minimized');
      const headerEl = el.querySelector('.problem-card-header');
      const bodyEl = el.querySelector('.problem-card-body');
      const titleEl = el.querySelector('.card-title-text');
      const titleText = titleEl ? titleEl.textContent.trim() : '';

      if (isMin && headerEl) {
        if (hasAudio) {
          paintDomSubtreeSync(outCtx, headerEl, geom, stageClip, 1, 'pip-hdr-popover');
        } else {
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
      const hasReadyDomImg = Boolean(
        imgEl &&
        imgEl.getAttribute('src') &&
        imgEl.style.display !== 'none' &&
        imgEl.complete &&
        imgEl.naturalWidth > 0
      );

      let baseSource = null;
      if (hasLiveGraph) {
        baseSource = liveGraphCvs;
      } else if (hasReadyDomImg) {
        baseSource = imgEl;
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
      }

      outCtx.save();
      const bodyCs = win.getComputedStyle(bodyEl);
      const bodyRadii = getElementRadiiScaled(bodyCs, bRect.width, bRect.height, fitScale);
      traceRoundedRectPath(outCtx, bx, by, bw, bh, bodyRadii);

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

      const cardInkCvs = bodyEl.querySelector('canvas.problem-card-canvas, canvas.card-ink-canvas');
      if (cardInkCvs && cardInkCvs.width > 1 && cardInkCvs.height > 1) {
        outCtx.drawImage(cardInkCvs, bx, by, bw, bh);
      }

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

      const cardDraftEl = bodyEl.querySelector('.replay-card-sticker-draft');
      if (cardDraftEl && cardDraftEl.style.display !== 'none') {
        const dr = cardDraftEl.getBoundingClientRect();
        if (dr && dr.width > 2 && dr.height > 2) {
          const dx = offsetX + (dr.left - canvasRect.left) * fitScale;
          const dy = offsetY + (dr.top - canvasRect.top) * fitScale;
          const dw = dr.width * fitScale;
          const dh = dr.height * fitScale;
          outCtx.save();
          traceRoundedRectPath(outCtx, dx, dy, dw, dh, 6 * fitScale);
          outCtx.fillStyle = 'rgba(254, 243, 199, 0.55)';
          outCtx.fill();
          outCtx.strokeStyle = '#f59e0b';
          outCtx.lineWidth = Math.max(1.3, 2 * fitScale);
          outCtx.setLineDash([5 * fitScale, 3.5 * fitScale]);
          outCtx.stroke();
          outCtx.setLineDash([]);
          outCtx.restore();
        }
      }

      const laserCvs = bodyEl.querySelector('canvas.card-laser-canvas');
      if (laserCvs && laserCvs.width > 1 && laserCvs.height > 1) {
        outCtx.drawImage(laserCvs, bx, by, bw, bh);
      }

      outCtx.restore();

      if (!el.classList.contains('pip-stealth-locked')) {
        const bBtW = (bodyCs.borderTopStyle !== 'none' ? parseFloat(bodyCs.borderTopWidth) : 0) || 0;
        if (bBtW > 0.1 && isVisibleCssColor(bodyCs.borderTopColor)) {
          outCtx.strokeStyle = bodyCs.borderTopColor;
          outCtx.lineWidth = Math.max(1, bBtW * fitScale);
          outCtx.stroke();
        } else if (!isGraphCard && !el.classList.contains('pip-locked-mode')) {
          outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.22)';
          outCtx.lineWidth = Math.max(1, 1.1 * fitScale);
          outCtx.stroke();
        }
      }
      outCtx.restore();

      if (hasAudio) {
        if (headerEl) {
          paintDomSubtreeSync(outCtx, headerEl, geom, stageClip, 1, 'pip-hdr-popover');
        }
        const hdrToolsEl = el.querySelector('.pip-header-curve-tools');
        if (hdrToolsEl) {
          const toolsCs = win.getComputedStyle(hdrToolsEl);
          const effToolsOp = Number.isFinite(parseFloat(toolsCs.opacity)) ? parseFloat(toolsCs.opacity) : 1;
          if (toolsCs.display !== 'none' && toolsCs.visibility !== 'hidden' && effToolsOp > 0.02) {
            openCardSideTools.push({ el: hdrToolsEl, op: effToolsOp });
            const symPop = hdrToolsEl.querySelector('.pip-hdr-popover');
            if (symPop) {
              const popCs = win.getComputedStyle(symPop);
              const popOp = Number.isFinite(parseFloat(popCs.opacity)) ? parseFloat(popCs.opacity) : 1;
              const effPopOp = effToolsOp * popOp;
              if (popCs.display !== 'none' && popCs.visibility !== 'hidden' && effPopOp > 0.02) {
                openCardPopovers.push({ el: symPop, op: effPopOp });
              }
            }
          }
        }
      }
    });

    if (openCardSideTools.length > 0 || openCardPopovers.length > 0) {
      outCtx.save();
      outCtx.beginPath();
      outCtx.rect(offsetX, offsetY, drawW, drawH);
      outCtx.clip();
      for (let i = 0; i < openCardSideTools.length; i++) {
        paintDomSubtreeSync(outCtx, openCardSideTools[i].el, geom, stageClip, openCardSideTools[i].op, 'pip-hdr-popover');
      }
      for (let i = 0; i < openCardPopovers.length; i++) {
        paintDomSubtreeSync(outCtx, openCardPopovers[i].el, geom, stageClip, openCardPopovers[i].op);
      }
      outCtx.restore();
    }
  }

  async function drawReplayStageChromeOnOutput(outCtx, offsetX, offsetY, drawW, drawH, fitScale, app, doc) {
    const win = doc.defaultView;
    if (!win) return;
    const canvasRect = app.canvas ? app.canvas.getBoundingClientRect() : { left: 0, top: 0 };
    const isLight = doc.body.classList.contains('theme-light') || app.isMonochromeMode;
    const stageClip = {
      left: 0,
      top: 0,
      right: Math.max(1, drawW / Math.max(1e-6, fitScale)),
      bottom: Math.max(1, drawH / Math.max(1e-6, fitScale))
    };

    const candidateRoots = [];
    for (let i = 0; i < REPLAY_CHROME_ROOT_SELECTORS.length; i++) {
      const el = doc.querySelector(REPLAY_CHROME_ROOT_SELECTORS[i]);
      if (!el) continue;
      const cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      let effRootOp = Number.isFinite(parseFloat(cs.opacity)) ? parseFloat(cs.opacity) : 1;
      if (effRootOp <= 0.015) continue;

      let hiddenByAncestor = false;
      let resolvedZ = parseInt(el.style.zIndex || cs.zIndex, 10);
      let anc = el.parentElement;
      while (anc && anc !== doc.body && anc !== doc.documentElement) {
        const aCs = win.getComputedStyle(anc);
        if (aCs.display === 'none' || aCs.visibility === 'hidden') {
          hiddenByAncestor = true;
          break;
        }
        const aOp = Number.isFinite(parseFloat(aCs.opacity)) ? parseFloat(aCs.opacity) : 1;
        effRootOp *= aOp;
        if (effRootOp <= 0.015) {
          hiddenByAncestor = true;
          break;
        }
        if (!Number.isFinite(resolvedZ)) {
          const aZ = parseInt(anc.style.zIndex || aCs.zIndex, 10);
          if (Number.isFinite(aZ)) resolvedZ = aZ;
        }
        anc = anc.parentElement;
      }
      if (hiddenByAncestor) continue;

      candidateRoots.push({
        el,
        order: i,
        opacity: effRootOp,
        zIndex: Number.isFinite(resolvedZ) ? resolvedZ : 200
      });
    }

    if (candidateRoots.length === 0) return;

    candidateRoots.sort((a, b) => (a.zIndex - b.zIndex) || (a.order - b.order));
    const orderedEls = candidateRoots.map(item => item.el);

    await prewarmSvgsForRoots(orderedEls, win, canvasRect, stageClip);

    const geom = { win, doc, offsetX, offsetY, fitScale, canvasRect, isLight };
    outCtx.save();
    outCtx.beginPath();
    outCtx.rect(offsetX, offsetY, drawW, drawH);
    outCtx.clip();
    for (let i = 0; i < candidateRoots.length; i++) {
      paintDomSubtreeSync(outCtx, candidateRoots[i].el, geom, stageClip, candidateRoots[i].opacity);
    }
    outCtx.restore();
  }

  function drawActiveToolkitModalOnOutput(outCtx, outW, outH, offsetX, offsetY, drawW, drawH, fitScale, app, doc) {
    if (!app || typeof app._renderActiveToolkitModalToExportCanvas !== 'function') return;
    try {
      app._renderActiveToolkitModalToExportCanvas(outCtx, {
        outW,
        outH,
        offsetX,
        offsetY,
        drawW,
        drawH,
        fitScale,
        doc
      });
    } catch (_) { }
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
      // Stitch B-1 Pure Ink Charcoal 돋보기 + 플로팅 점 3개 (1:1 match with #stylusSearchSvg viewBox="-4 -6 38 34")
      const isLightBoard = Boolean(doc.body.classList.contains('theme-light') || app.isMonochromeMode);
      const tMs = Math.max(0, Number(globalTimelineMs) || 0);
      outCtx.scale(fitScale, fitScale);
      outCtx.translate(4, 6);
      outCtx.lineCap = 'round';
      outCtx.lineJoin = 'round';

      // 1) Gentle loupe sway (period 1450ms around 7.5, 7.5)
      const uSway = ((tMs % 1450) + 1450) % 1450 / 1450;
      const theta = uSway * Math.PI * 2;
      const swayX = -5.2 * Math.cos(theta);
      const swayY = 0.35 + 0.45 * Math.cos(2 * theta) - 1.4 * Math.sin(theta);
      const swayRot = (-6 * Math.PI / 180) * Math.cos(theta);

      outCtx.save();
      outCtx.translate(7.5 + swayX, 7.5 + swayY);
      outCtx.rotate(swayRot);
      outCtx.translate(-7.5, -7.5);

      const haloCol = isLightBoard ? 'rgba(255, 255, 255, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      const glassCol = isLightBoard ? 'rgba(255, 255, 255, 0.82)' : 'rgba(255, 255, 255, 0.90)';

      // Outer white halo
      outCtx.strokeStyle = haloCol;
      outCtx.beginPath();
      outCtx.arc(7.5, 7.5, 6.75, 0, Math.PI * 2);
      outCtx.lineWidth = 2.5;
      outCtx.stroke();
      outCtx.beginPath();
      outCtx.moveTo(12.4, 12.4);
      outCtx.lineTo(14.4, 14.4);
      outCtx.lineWidth = 3.0;
      outCtx.stroke();
      outCtx.beginPath();
      outCtx.moveTo(14.8, 14.8);
      outCtx.lineTo(19.2, 19.2);
      outCtx.lineWidth = 4.9;
      outCtx.stroke();

      // Charcoal lens ring & reflection arc
      outCtx.beginPath();
      outCtx.arc(7.5, 7.5, 6.5, 0, Math.PI * 2);
      outCtx.fillStyle = glassCol;
      outCtx.strokeStyle = '#0f172a';
      outCtx.lineWidth = 1.5;
      outCtx.fill();
      outCtx.stroke();

      const pLoupeArc = getPath2D('loupeArc');
      if (pLoupeArc) {
        outCtx.save();
        outCtx.globalAlpha = 0.48;
        outCtx.strokeStyle = '#0f172a';
        outCtx.lineWidth = 1.15;
        outCtx.stroke(pLoupeArc);
        outCtx.restore();
      }

      // Separated neck collar & capsule handle
      outCtx.strokeStyle = '#0f172a';
      outCtx.beginPath();
      outCtx.moveTo(12.3, 12.3);
      outCtx.lineTo(14.2, 14.2);
      outCtx.lineWidth = 1.5;
      outCtx.stroke();
      outCtx.beginPath();
      outCtx.moveTo(14.7, 14.7);
      outCtx.lineTo(19.2, 19.2);
      outCtx.lineWidth = 3.2;
      outCtx.stroke();
      outCtx.restore();

      // 2) 3 floating bounce dots (period 1050ms, staggered 0ms / 140ms / 280ms)
      const dotXs = [17.8, 22.6, 27.4];
      const dotDelays = [0, 140, 280];
      const dotFill = isLightBoard ? '#0f172a' : '#ffffff';
      const dotHalo = isLightBoard ? 'rgba(255, 255, 255, 0.88)' : 'rgba(15, 23, 42, 0.72)';
      for (let dIdx = 0; dIdx < 3; dIdx++) {
        const uDot = (((tMs - dotDelays[dIdx]) % 1050) + 1050) % 1050 / 1050;
        const hop = uDot < 0.65 ? Math.sin((uDot / 0.65) * Math.PI) : 0;
        const dy = -2.9 * hop;
        const alpha = 0.44 + 0.56 * hop;
        outCtx.save();
        outCtx.globalAlpha = alpha;
        outCtx.beginPath();
        outCtx.arc(dotXs[dIdx], 2.6 + dy, 1.45, 0, Math.PI * 2);
        outCtx.strokeStyle = dotHalo;
        outCtx.lineWidth = 1.6;
        outCtx.stroke();
        outCtx.fillStyle = dotFill;
        outCtx.fill();
        outCtx.restore();
      }
    } else {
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

  function installSandboxQualityHooks(app) {
    if (!app || app._offlineMp4HooksInstalled) return;
    app._offlineMp4HooksInstalled = true;
    app._isOfflineMp4Encoding = true;
    app._offlineMp4OutFitScale = 1.0;
    app._offlineMp4StageW = 1440;
    app._offlineMp4StageH = 900;
    app._offlineMp4CameraMoving = false;

    const origGetCanvasDpr = (typeof app.getCanvasDpr === 'function')
      ? app.getCanvasDpr.bind(app)
      : null;

    app.getCanvasDpr = function () {
      if (!this._isOfflineMp4Encoding) {
        return origGetCanvasDpr ? origGetCanvasDpr() : 2.0;
      }
      const sw = Math.max(320, Number(this._offlineMp4StageW || this.screenWidth) || 1440);
      const sh = Math.max(240, Number(this._offlineMp4StageH || this.screenHeight) || 900);
      const mobile = isMobileOrPadDevice() || (typeof this.isIOSOrIPad === 'function' && this.isIOSOrIPad());
      const maxSide = mobile ? 3200 : 4096;
      const maxArea = mobile ? 6400000 : 11500000;
      const capBySide = maxSide / Math.max(sw, sh);
      const capByArea = Math.sqrt(maxArea / (sw * sh));
      const outFitScale = Math.max(0.5, Number(this._offlineMp4OutFitScale) || 1.0);
      const desired = Math.max(2.0, outFitScale * 1.5);
      return Math.max(1.35, Math.min(4.0, desired, capBySide, capByArea));
    };
  }

  function getSlideReplayStateEvents(app, expandedSync) {
    if (!expandedSync || typeof expandedSync !== 'object') return { cache: null, states: [] };
    let cache = null;
    if (app && typeof app._ensurePlanBReplayData === 'function') {
      try { cache = app._ensurePlanBReplayData(expandedSync); } catch (_) { }
    }
    if (cache && Array.isArray(cache.stateEvents) && cache.stateEvents.length > 0) {
      return { cache, states: cache.stateEvents };
    }
    const fallback = [];
    if (expandedSync.initialState && typeof expandedSync.initialState === 'object') {
      const initT = Number.isFinite(expandedSync.initialStateTime) ? expandedSync.initialStateTime : 0;
      fallback.push({ t: initT, state: expandedSync.initialState });
    }
    if (Array.isArray(expandedSync.workspaceStates)) {
      expandedSync.workspaceStates.forEach(item => {
        if (!item) return;
        const st = item.state || item;
        const t = Number.isFinite(item.t) ? item.t : (Number.isFinite(item.timeMs) ? item.timeMs : 0);
        if (st && typeof st === 'object') fallback.push({ t, state: st });
      });
    }
    return { cache, states: fallback };
  }

  function resolveInterpolatedReplayKeyframeAt(app, replayMeta, playMs) {
    if (!replayMeta || !Array.isArray(replayMeta.states) || replayMeta.states.length === 0) return null;
    const states = replayMeta.states;
    let lo = 0;
    let hi = states.length - 1;
    let prevIdx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const ev = states[mid];
      if (ev && typeof ev.t === 'number' && ev.t <= playMs) {
        prevIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const prevEv = states[prevIdx] || states[0];
    const nextEv = (prevIdx + 1 < states.length) ? states[prevIdx + 1] : null;
    if (!prevEv || !prevEv.state) return null;
    if (nextEv && nextEv.state && (nextEv.t - prevEv.t) > 0) {
      const cache = replayMeta.cache;
      const inCardMotion = Boolean(
        cache &&
        Array.isArray(cache.cardMotionSpans) &&
        cache.cardMotionSpans.some(sp => playMs >= sp.tStart - 16 && playMs <= sp.tEnd + 16)
      );
      const maxInterpGap = inCardMotion ? 900 : 450;
      if ((nextEv.t - prevEv.t) <= maxInterpGap && app && typeof app._interpolateAudioWorkspaceKeyframes === 'function') {
        const alpha = Math.max(0, Math.min(1, (playMs - prevEv.t) / (nextEv.t - prevEv.t)));
        try {
          return app._interpolateAudioWorkspaceKeyframes(prevEv.state, nextEv.state, alpha);
        } catch (_) { }
      }
    }
    return prevEv.state;
  }

  function analyzeSlideTimelineScaleMetrics(app, clonedSlide, expandedSync, stageW, stageH) {
    const cardMaxEffWMap = new Map();
    const cardBaseWMap = new Map();
    const cardAnchorMap = new Map();

    const bumpCardEffW = (uid, cssW, scale) => {
      const safeW = Math.max(120, (Number(cssW) || 520) - 2);
      const safeS = Math.max(0.5, Math.min(4.0, Number(scale) || 1.0));
      if (!uid) return;
      const key = String(uid);
      const prev = cardMaxEffWMap.get(key) || 0;
      const next = safeW * safeS;
      if (next > prev) cardMaxEffWMap.set(key, next);
    };

    const basePbd = (clonedSlide && clonedSlide.pdfPageBoardData) ||
      (expandedSync && expandedSync.pdfPageBoardData) ||
      null;
    const hasInitialPdfBoard = Boolean(basePbd);
    const baseYSpan = Math.max(0.05, Number((clonedSlide && clonedSlide.ySpan) || (basePbd && basePbd.baseYSpan)) || 6.0);
    const baseZoom = Math.max(0.2, Number(clonedSlide && clonedSlide.zoomLevel) || 1.0);
    const basePdfUnitScale = (stageH / 2) / Math.max(0.05, baseYSpan / baseZoom);
    const baseMathW = Math.max(0.05, Number(basePbd && basePbd.mathW) || 8.0);
    const baseCenterX = Number(basePbd && basePbd.centerX) || 0;
    const baseCenterY = Number(basePbd && basePbd.centerY) || 0;
    const basePageNum = Number(basePbd && basePbd.pageNum) || 1;
    const basePaperDrawW = baseMathW * basePdfUnitScale;
    let everHasPdfBoard = Boolean(
      hasInitialPdfBoard ||
      (expandedSync && expandedSync.archivedPdfBoards && Object.keys(expandedSync.archivedPdfBoards).length > 0)
    );

    let maxBoardZoom = Math.max(1.0, Math.min(4.0, Number(clonedSlide && clonedSlide.boardZoom) || 1.0));
    let maxCardZoom = hasInitialPdfBoard ? 1.0 : maxBoardZoom;
    let maxPdfUnitScale = hasInitialPdfBoard ? basePdfUnitScale : 0;
    let maxPdfZoomRatio = 1.0;

    const initPrimaryCard = (clonedSlide && clonedSlide.primaryProblemCard) || null;
    const initPrimaryUid = String(
      (initPrimaryCard && initPrimaryCard.cardUid) ||
      (clonedSlide && clonedSlide.problemCardUid) ||
      ''
    );
    const initPrimaryW = Number(
      (initPrimaryCard && (initPrimaryCard.width || initPrimaryCard.cardW)) ||
      (clonedSlide && clonedSlide.problemCardWidth) ||
      520
    ) || 520;
    const initPrimaryAnc = (initPrimaryCard && initPrimaryCard.pdfAnchor) ||
      (clonedSlide && clonedSlide.problemCardPdfAnchor) ||
      null;
    if (initPrimaryUid) {
      cardBaseWMap.set(initPrimaryUid, initPrimaryW);
      if (initPrimaryAnc) cardAnchorMap.set(initPrimaryUid, initPrimaryAnc);
      const initScale = hasInitialPdfBoard
        ? ((initPrimaryAnc && initPrimaryAnc.unitScale > 0)
          ? Math.max(0.5, Math.min(4.0, basePdfUnitScale / initPrimaryAnc.unitScale))
          : 1.0)
        : maxBoardZoom;
      maxCardZoom = Math.max(maxCardZoom, initScale);
      bumpCardEffW(initPrimaryUid, initPrimaryW, initScale);
    }

    if (clonedSlide && Array.isArray(clonedSlide.extraProblems)) {
      clonedSlide.extraProblems.forEach(ep => {
        if (!ep) return;
        const uid = String(ep.cardUid || ep.uid || '');
        const w = Number(ep.width || ep.cardW) || 480;
        if (uid) {
          cardBaseWMap.set(uid, w);
          if (ep.pdfAnchor) cardAnchorMap.set(uid, ep.pdfAnchor);
          const sc = hasInitialPdfBoard
            ? ((ep.pdfAnchor && ep.pdfAnchor.unitScale > 0)
              ? Math.max(0.5, Math.min(4.0, basePdfUnitScale / ep.pdfAnchor.unitScale))
              : 1.0)
            : maxBoardZoom;
          maxCardZoom = Math.max(maxCardZoom, sc);
          bumpCardEffW(uid, w, sc);
        }
      });
    }

    if (expandedSync && expandedSync.cardAssetPool && typeof expandedSync.cardAssetPool === 'object') {
      Object.entries(expandedSync.cardAssetPool).forEach(([poolKey, asset]) => {
        if (!asset) return;
        const uid = String(asset.uid || poolKey || '');
        if (!uid) return;
        const w = Number(asset.cardW || asset.width) || 520;
        if (!cardBaseWMap.has(uid)) cardBaseWMap.set(uid, w);
        if (asset.pdfAnchor && !cardAnchorMap.has(uid)) cardAnchorMap.set(uid, asset.pdfAnchor);
      });
    }

    const replayMeta = getSlideReplayStateEvents(app, expandedSync);
    const keyframes = replayMeta.states.map(ev => ev && ev.state).filter(Boolean);
    if (expandedSync && expandedSync.finalState && typeof expandedSync.finalState === 'object') {
      keyframes.push(expandedSync.finalState);
    }

    let activePdfAlive = hasInitialPdfBoard;
    for (let i = 0; i < keyframes.length; i++) {
      const kf = keyframes[i];
      if (!kf) continue;
      if (kf.pdfBoardLayout !== undefined) {
        activePdfAlive = (kf.pdfBoardLayout !== null);
        if (activePdfAlive) everHasPdfBoard = true;
      }
      const kfBz = Math.max(1.0, Math.min(4.0, Number(kf.boardZoom) || 1.0));
      if (kfBz > maxBoardZoom) maxBoardZoom = kfBz;

      const isPdfModeAtKf = Boolean(kf.isGraphCovered && activePdfAlive);
      const kfYSpan = Math.max(0.05, Number(kf.ySpan) || baseYSpan);
      const kfZoom = Math.max(0.2, Number(kf.zoomLevel) || 1.0);
      const kfUS = (stageH / 2) / Math.max(0.05, kfYSpan / kfZoom);
      if (isPdfModeAtKf) {
        if (kfUS > maxPdfUnitScale) maxPdfUnitScale = kfUS;
        const kfMathW = (kf.pdfBoardLayout && Number(kf.pdfBoardLayout.mw) > 0)
          ? Number(kf.pdfBoardLayout.mw)
          : baseMathW;
        if (basePaperDrawW > 1) {
          const ratio = Math.max(1.0, Math.min(4.5, (kfMathW * kfUS) / basePaperDrawW));
          if (ratio > maxPdfZoomRatio) maxPdfZoomRatio = ratio;
        }
      } else if (kf.isGraphCovered && kfBz > maxCardZoom) {
        maxCardZoom = kfBz;
      }

      if (kf.probCardVisible) {
        const pUid = String(kf.probCardUid || initPrimaryUid || '');
        const pW = (typeof kf.probCardW === 'number' && kf.probCardW >= 180)
          ? kf.probCardW
          : (cardBaseWMap.get(pUid) || initPrimaryW || 520);
        const anc = kf.probCardPdfAnchor || (pUid ? cardAnchorMap.get(pUid) : null) || initPrimaryAnc;
        const sc = !kf.isGraphCovered
          ? 1.0
          : (isPdfModeAtKf
            ? ((anc && anc.unitScale > 0) ? Math.max(0.5, Math.min(4.0, kfUS / anc.unitScale)) : 1.0)
            : kfBz);
        if (sc > maxCardZoom) maxCardZoom = sc;
        bumpCardEffW(pUid, pW, sc);
      }

      if (Array.isArray(kf.extraProbStates)) {
        for (let eIdx = 0; eIdx < kf.extraProbStates.length; eIdx++) {
          const st = kf.extraProbStates[eIdx];
          if (!st) continue;
          const eUid = String(st.uid || '');
          const eW = (typeof st.w === 'number' && st.w >= 160)
            ? st.w
            : (cardBaseWMap.get(eUid) || 480);
          const anc = st.pdfAnchor || (eUid ? cardAnchorMap.get(eUid) : null);
          const sc = !kf.isGraphCovered
            ? 1.0
            : (isPdfModeAtKf
              ? ((anc && anc.unitScale > 0) ? Math.max(0.5, Math.min(4.0, kfUS / anc.unitScale)) : 1.0)
              : kfBz);
          if (sc > maxCardZoom) maxCardZoom = sc;
          bumpCardEffW(eUid, eW, sc);
        }
      }
    }

    for (const [uid, baseW] of cardBaseWMap.entries()) {
      if (!cardMaxEffWMap.has(uid)) {
        bumpCardEffW(uid, baseW, maxCardZoom);
      }
    }

    return {
      replayMeta,
      everHasPdfBoard,
      baseYSpan,
      baseMathW,
      baseCenterX,
      baseCenterY,
      basePageNum,
      maxBoardZoom: Math.max(1.0, Math.min(4.0, maxBoardZoom)),
      maxCardZoom: Math.max(1.0, Math.min(4.0, maxCardZoom)),
      maxPdfUnitScale: Math.max(0, maxPdfUnitScale),
      maxPdfZoomRatio: Math.max(1.0, Math.min(4.5, maxPdfZoomRatio)),
      cardMaxEffWMap
    };
  }

  function projectPdfPaperAtKeyframe(kf, stageInfo) {
    if (!kf || !kf.isGraphCovered || kf.pdfBoardLayout === null) return null;
    const pl = (kf.pdfBoardLayout && typeof kf.pdfBoardLayout === 'object') ? kf.pdfBoardLayout : null;
    const pageNum = (pl && pl.pageNum) ? pl.pageNum : (stageInfo.basePageNum || 1);
    const mathW = (pl && typeof pl.mw === 'number' && pl.mw > 0) ? pl.mw : stageInfo.baseMathW;
    const cx = (pl && typeof pl.cx === 'number') ? pl.cx : (stageInfo.baseCenterX || 0);
    const cy = (pl && typeof pl.cy === 'number') ? pl.cy : (stageInfo.baseCenterY || 0);
    const ySpan = Math.max(0.05, Number(kf.ySpan) || stageInfo.baseYSpan || 6.0);
    const zoom = Math.max(0.2, Number(kf.zoomLevel) || 1.0);
    const unitScale = (stageInfo.stageH / 2) / Math.max(0.05, ySpan / zoom);
    const screenCx = (stageInfo.stageW / 2) + (Number(kf.panX) || 0) + cx * unitScale;
    const screenCy = (stageInfo.stageH / 2) + (Number(kf.panY) || 0) - cy * unitScale;
    const drawW = mathW * unitScale;
    return { pageNum, screenCx, screenCy, drawW };
  }

  function isPdfPaperProjectionClose(a, b) {
    if (!a || !b) return a === b;
    if (a.pageNum !== b.pageNum) return false;
    if (Math.abs(a.screenCx - b.screenCx) > 2.5 || Math.abs(a.screenCy - b.screenCy) > 2.5) {
      return false;
    }
    const maxW = Math.max(1, a.drawW, b.drawW);
    return (Math.abs(a.drawW - b.drawW) / maxW) <= 0.015;
  }

  function isOfflinePdfCameraMovingAt(app, stageInfo, localMs, slideDurMs) {
    if (!stageInfo || !stageInfo.hasAudio || !stageInfo.everHasPdfBoard || !stageInfo.replayMeta) return false;
    const states = stageInfo.replayMeta.states;
    if (!Array.isArray(states) || states.length < 2) return false;

    const kfNow = resolveInterpolatedReplayKeyframeAt(app, stageInfo.replayMeta, localMs);
    const projNow = projectPdfPaperAtKeyframe(kfNow, stageInfo);
    if (!projNow) return false;

    const safeDur = Math.max(localMs, Number(slideDurMs) || localMs);
    const tMid = Math.min(safeDur, localMs + 70);
    const tFar = Math.min(safeDur, localMs + 150);
    if (tFar <= localMs + 1) return false;

    const kfMid = resolveInterpolatedReplayKeyframeAt(app, stageInfo.replayMeta, tMid);
    const projMid = projectPdfPaperAtKeyframe(kfMid, stageInfo);
    if (!isPdfPaperProjectionClose(projNow, projMid)) return true;

    if (tFar > tMid + 4) {
      const kfFar = resolveInterpolatedReplayKeyframeAt(app, stageInfo.replayMeta, tFar);
      const projFar = projectPdfPaperAtKeyframe(kfFar, stageInfo);
      if (!isPdfPaperProjectionClose(projNow, projFar)) return true;
    }
    return false;
  }

  function syncOfflineFloatingCardZoomBoosts(app, doc, fitScale, forceApply = false) {
    if (!app || !doc) return;
    if (!forceApply && app._offlineMp4CameraMoving) return;

    const baseDpr = (typeof app.getCanvasDpr === 'function') ? Math.max(1.0, app.getCanvasDpr()) : 2.0;
    const safeFit = Math.max(0.5, Number(fitScale) || 1.0);

    const calcBoostForWidget = (el) => {
      if (!el || el.style.display === 'none' || el.classList.contains('minimized') || !app.isGraphCovered) {
        return 1.0;
      }
      const cardStageScale = (typeof app._getCardCurrentStageScale === 'function')
        ? Math.max(0.5, Math.min(4.0, app._getCardCurrentStageScale(el)))
        : Math.max(0.5, Math.min(4.0, Number(app.boardZoom) || 1.0));
      const rawBoost = (cardStageScale * safeFit * 1.25) / baseDpr;
      return Math.max(1.0, Math.min(3.5, Math.round(rawBoost * 10) / 10));
    };

    const gWidget = doc.getElementById('graphCardWidget');
    if (gWidget && app.graphCardData && gWidget.style.display !== 'none' && !gWidget.classList.contains('minimized')) {
      const desired = calcBoostForWidget(gWidget);
      if (forceApply || Math.abs((gWidget._settledZoomBoost || 1.0) - desired) > 0.08) {
        gWidget._settledZoomBoost = desired;
        if (typeof app.syncGraphCardRectFromWidget === 'function') {
          app.syncGraphCardRectFromWidget();
        }
      }
    }

    if (Array.isArray(app.extraGraphCards)) {
      for (let i = 0; i < app.extraGraphCards.length; i++) {
        const c = app.extraGraphCards[i];
        if (!c || !c.el || c.el.style.display === 'none' || c.el.classList.contains('minimized')) continue;
        const desired = calcBoostForWidget(c.el);
        if (forceApply || Math.abs((c.el._settledZoomBoost || 1.0) - desired) > 0.08) {
          c.el._settledZoomBoost = desired;
          if (typeof app.renderPipGraphCard === 'function') app.renderPipGraphCard(c);
          const extraCvs = c.el.querySelector('.problem-card-canvas');
          if (extraCvs) extraCvs._needsSizeSync = true;
          if (typeof c.el._renderCardInkCanvas === 'function') c.el._renderCardInkCanvas();
        }
      }
    }

    const pWidget = doc.getElementById('problemCardWidget');
    if (pWidget && app.problemCardData && pWidget.style.display !== 'none' && !pWidget.classList.contains('minimized')) {
      const desired = calcBoostForWidget(pWidget);
      if (forceApply || Math.abs((pWidget._settledZoomBoost || 1.0) - desired) > 0.08) {
        pWidget._settledZoomBoost = desired;
        if (typeof app.syncProblemCardRectFromWidget === 'function') {
          app.syncProblemCardRectFromWidget();
        }
      }
    }

    if (Array.isArray(app.extraProblemCards)) {
      for (let i = 0; i < app.extraProblemCards.length; i++) {
        const c = app.extraProblemCards[i];
        if (!c || !c.el || c.el.style.display === 'none' || c.el.classList.contains('minimized')) continue;
        const desired = calcBoostForWidget(c.el);
        if (forceApply || Math.abs((c.el._settledZoomBoost || 1.0) - desired) > 0.08) {
          c.el._settledZoomBoost = desired;
          const extraCvs = c.el.querySelector('.problem-card-canvas');
          if (extraCvs) extraCvs._needsSizeSync = true;
          if (typeof c.el._renderCardInkCanvas === 'function') c.el._renderCardInkCanvas();
        }
      }
    }
  }

  async function mountSlideOnSandboxStage(slide, outW, outH, slideDurMs = DEFAULT_STATIC_SLIDE_MS) {
    const app = state.graphApp;
    const iframe = state.iframe;
    const doc = iframe.contentDocument;

    installSandboxQualityHooks(app);
    if (typeof app._invalidatePdfBoardHiResTile === 'function') {
      try { app._invalidatePdfBoardHiResTile(true); } catch (_) { }
    }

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

    const scaleMetrics = analyzeSlideTimelineScaleMetrics(app, clonedSlide, expandedSync, stageW, stageH);
    app._isOfflineMp4Encoding = true;
    app._offlineMp4StageW = stageW;
    app._offlineMp4StageH = stageH;
    app._offlineMp4OutFitScale = fitScale;
    app._offlineMp4MaxBoardZoom = scaleMetrics.maxBoardZoom;
    app._offlineMp4MaxCardZoom = scaleMetrics.maxCardZoom;
    app._offlineMp4MaxPdfUnitScale = scaleMetrics.maxPdfUnitScale;
    app._offlineMp4MaxPdfZoomRatio = scaleMetrics.maxPdfZoomRatio;
    app._offlineMp4CardMaxEffWMap = scaleMetrics.cardMaxEffWMap;
    app._offlineMp4CameraMoving = false;
    app._replayLiveCardsBackup = null;

    els.hiddenStageHost.style.width = `${stageW + 40}px`;
    els.hiddenStageHost.style.height = `${stageH + 40}px`;
    iframe.style.width = `${stageW}px`;
    iframe.style.height = `${stageH}px`;
    void iframe.offsetWidth;

    if (typeof app._cleanupReplayToolkitModals === 'function') {
      try { app._cleanupReplayToolkitModals(); } catch (_) { }
    }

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
    app.isCleanView = !hasAudio;

    doc.body.classList.add('student-audio-video-only');
    doc.body.classList.toggle('mp4-static-slide-clean', !hasAudio);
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

    if (typeof app._hydrateCurrentWorkspacePdfCropRefs === 'function') {
      try { await app._hydrateCurrentWorkspacePdfCropRefs(); } catch (_) { }
    }
    app._replayLiveCardsBackup = null;

    if (typeof app._waitForSlideImagesReady === 'function') {
      await app._waitForSlideImagesReady();
    }

    if (app.virtualStylusEl) app.virtualStylusEl.style.display = 'none';

    const stageInfo = {
      hasAudio,
      expandedSync,
      replayMeta: scaleMetrics.replayMeta,
      everHasPdfBoard: scaleMetrics.everHasPdfBoard,
      baseYSpan: scaleMetrics.baseYSpan,
      baseMathW: scaleMetrics.baseMathW,
      baseCenterX: scaleMetrics.baseCenterX,
      baseCenterY: scaleMetrics.baseCenterY,
      basePageNum: scaleMetrics.basePageNum,
      slideDurMs: Math.max(200, Number(slideDurMs) || getSlideDurationMs(clonedSlide)),
      stageW,
      stageH,
      fitScale,
      drawW,
      drawH,
      offsetX,
      offsetY
    };

    app._offlineMp4CameraMoving = isOfflinePdfCameraMovingAt(app, stageInfo, 0, stageInfo.slideDurMs);

    if (hasAudio) {
      if (expandedSync && expandedSync.archivedPdfBoards && typeof app._ensurePdfBoardCanvasFromDataUrl === 'function') {
        const archEntries = Object.values(expandedSync.archivedPdfBoards);
        for (let aIdx = 0; aIdx < archEntries.length; aIdx++) {
          const ent = archEntries[aIdx];
          if (ent && (ent.dataUrl || ent.pdfDocUid)) {
            try { await app._ensurePdfBoardCanvasFromDataUrl(ent); } catch (_) { }
          }
        }
      }
      app._applyAudioTimelineStateAt(0);
      app.updateProblemCardPosition();
      if (typeof app.syncProblemCardRectFromWidget === 'function') app.syncProblemCardRectFromWidget();
      if (typeof app.syncGraphCardRectFromWidget === 'function') app.syncGraphCardRectFromWidget();
      if (typeof app._hydrateCurrentWorkspacePdfCropRefs === 'function') {
        try { await app._hydrateCurrentWorkspacePdfCropRefs(); } catch (_) { }
      }
      if (typeof app._refreshProblemCardImagesForReplayStage === 'function') {
        app._refreshProblemCardImagesForReplayStage();
      }
      if (typeof app._waitForSlideImagesReady === 'function') {
        await app._waitForSlideImagesReady();
      }
      if (app.virtualStylusEl) app.virtualStylusEl.style.display = 'none';
      app.audioPlayCurrentMs = 0;
      app._renderAudioReplayAtCurrentTime();
    } else {
      app.updateProblemCardPosition();
      app.renderProblemCardCanvas();
      app.renderGraphCardCanvas();
      app.render();
    }

    syncOfflineFloatingCardZoomBoosts(app, doc, fitScale, true);
    if (await ensureAsyncReplayAssetsReady(app, doc)) {
      if (hasAudio) {
        if (app.virtualStylusEl) app.virtualStylusEl.style.display = 'none';
        app._renderAudioReplayAtCurrentTime();
      } else {
        app.render();
      }
    }

    flushPendingPipCardRenders(app, doc);
    await new Promise(r => setTimeout(r, 35));
    flushPendingPipCardRenders(app, doc);
    await ensureVisibleCardImagesDecoded(doc);

    return stageInfo;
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

  async function ensureAsyncReplayAssetsReady(app, doc) {
    let needsReRender = false;

    const pbd = app.pdfPageBoardData;
    const hasValidPdfCvs = Boolean(pbd && pbd.canvas && pbd.canvas.width > 4 && pbd.canvas.height > 4 && !pbd.canvas._evicted);
    if (pbd && !hasValidPdfCvs) {
      if ((pbd.dataUrl || pbd.pdfDocUid) && typeof app._ensurePdfBoardCanvasFromDataUrl === 'function') {
        try {
          await app._ensurePdfBoardCanvasFromDataUrl(pbd);
          needsReRender = true;
        } catch (_) { }
      } else if (pbd.img && !pbd.img.complete && typeof pbd.img.decode === 'function') {
        try {
          await pbd.img.decode();
          needsReRender = true;
        } catch (_) { }
      }
    }

    if (app._offlinePdfBoardTilePromise) {
      try {
        await app._offlinePdfBoardTilePromise;
        needsReRender = true;
      } catch (_) { }
    }

    const pWidget = doc.getElementById('problemCardWidget');
    const pImgEl = doc.getElementById('problemCardImg');
    const needsPrimaryCropHydrate = Boolean(
      pWidget &&
      pWidget.style.display !== 'none' &&
      pImgEl &&
      !pImgEl.getAttribute('src') &&
      app.problemCardData &&
      app.problemCardData.pdfCropRef
    );
    const needsExtraCropHydrate = Boolean(
      Array.isArray(app.extraProblemCards) &&
      app.extraProblemCards.some(c => {
        if (!c || !c.el || c.el.style.display === 'none') return false;
        const ref = c.pdfCropRef || c.el._pdfCropRef;
        if (!ref) return false;
        const img = c.el.querySelector('.problem-card-img');
        return Boolean(img && !img.getAttribute('src'));
      })
    );
    if ((needsPrimaryCropHydrate || needsExtraCropHydrate) && typeof app._hydrateCurrentWorkspacePdfCropRefs === 'function') {
      try {
        await app._hydrateCurrentWorkspacePdfCropRefs();
        needsReRender = true;
      } catch (_) { }
    }

    const stampLists = [
      app.inkStrokes,
      app.audioSyncData && app.audioSyncData.strokes,
      app.audioSyncData && app.audioSyncData.erasedStrokes
    ];
    for (let lIdx = 0; lIdx < stampLists.length; lIdx++) {
      const list = stampLists[lIdx];
      if (!Array.isArray(list)) continue;
      for (let i = 0; i < list.length; i++) {
        const st = list[i];
        const stImg = st && st._stampCache && st._stampCache.img;
        if (stImg && stImg.src && !stImg.complete && typeof stImg.decode === 'function') {
          try {
            await stImg.decode();
            needsReRender = true;
          } catch (_) { }
        }
      }
    }

    return needsReRender;
  }

  async function renderFrameToOutputCanvas(outCtx, outW, outH, stageInfo, localMs, globalMs) {
    const app = state.graphApp;
    const doc = state.iframe.contentDocument;
    const { hasAudio, fitScale, drawW, drawH, offsetX, offsetY } = stageInfo;

    app._offlineMp4CameraMoving = isOfflinePdfCameraMovingAt(app, stageInfo, localMs, stageInfo.slideDurMs);

    if (hasAudio) {
      if (app.virtualStylusEl) app.virtualStylusEl.style.display = 'none';
      app.audioPlayCurrentMs = localMs;
      app._renderAudioReplayAtCurrentTime();
      if (await ensureAsyncReplayAssetsReady(app, doc)) {
        if (app.virtualStylusEl) app.virtualStylusEl.style.display = 'none';
        app._renderAudioReplayAtCurrentTime();
      }
    } else {
      app.render();
      if (await ensureAsyncReplayAssetsReady(app, doc)) {
        app.render();
      }
    }
    syncOfflineFloatingCardZoomBoosts(app, doc, fitScale, false);
    flushPendingPipCardRenders(app, doc);
    if (hasAudio && typeof app._syncPlanBReplayContextPopoversAt === 'function') {
      try { app._syncPlanBReplayContextPopoversAt(localMs); } catch (_) { }
    }
    await ensureVisibleCardImagesDecoded(doc);

    const curTheme = (app.canvasThemes && app.canvasThemes[app.currentThemeKey]) || { bg: '#ffffff', isLight: true };
    const isPdfPageDesk = Boolean(app.isGraphCovered && app.pdfPageBoardData);
    const bg = isPdfPageDesk
      ? ((curTheme.isLight || app.isMonochromeMode) ? '#e2e8f0' : '#0b0f19')
      : (app.isMonochromeMode ? '#ffffff' : (curTheme.bg || '#ffffff'));

    outCtx.fillStyle = bg;
    outCtx.fillRect(0, 0, outW, outH);
    if (offsetX > 0.5 || offsetY > 0.5) {
      drawSeamlessExtendedBoardPaper(outCtx, outW, outH, offsetX, offsetY, fitScale, app, curTheme);
    }

    outCtx.save();
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(app.canvas, offsetX, offsetY, drawW, drawH);
    outCtx.restore();

    drawBoardStickersOnOutput(outCtx, offsetX, offsetY, fitScale, app);
    if (hasAudio) {
      drawReplayDraftBoxesOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc);
    }
    await drawFloatingCardsOnOutput(outCtx, offsetX, offsetY, drawW, drawH, fitScale, app, doc, hasAudio);

    if (hasAudio) {
      await drawReplayStageChromeOnOutput(outCtx, offsetX, offsetY, drawW, drawH, fitScale, app, doc);
      drawActiveToolkitModalOnOutput(outCtx, outW, outH, offsetX, offsetY, drawW, drawH, fitScale, app, doc);
      drawVirtualStylusOnOutput(outCtx, offsetX, offsetY, fitScale, app, doc, globalMs);
    }
  }

  // ============================================================================
  // 5. WebCodecs H.264 + AAC/Opus Encoder & Mp4Muxer Pipeline
  // ============================================================================
  async function negotiateVideoConfig(width, height, bitrate) {
    if (typeof VideoEncoder === 'undefined') {
      throw new Error('현재 브라우저는 MP4 변환(WebCodecs)을 지원하지 않습니다. 최신 Chrome, Edge 또는 Safari에서 실행해 주세요.');
    }
    const macroblocks = Math.ceil(width / 16) * Math.ceil(height / 16);
    const level5Candidates = [
      'avc1.640033',
      'avc1.640032',
      'avc1.4d0033',
      'avc1.4d0032',
      'avc1.420033',
      'avc1.420032'
    ];
    const level4Candidates = [
      'avc1.640028',
      'avc1.64002a',
      'avc1.4d0028',
      'avc1.420028',
      'avc1.42E01F'
    ];
    const codecCandidates = (macroblocks > 8192)
      ? [...level5Candidates, ...level4Candidates]
      : [...level4Candidates, ...level5Candidates];
    const hwPrefs = ['prefer-hardware', 'no-preference', 'prefer-software'];
    const latencyPrefs = ['quality', null];
    for (const hw of hwPrefs) {
      for (const codec of codecCandidates) {
        for (const latMode of latencyPrefs) {
          const cfg = {
            codec,
            width,
            height,
            bitrate,
            framerate: FPS,
            avc: { format: 'avc' },
            hardwareAcceleration: hw
          };
          if (latMode) cfg.latencyMode = latMode;
          try {
            const sup = await VideoEncoder.isConfigSupported(cfg);
            if (sup && sup.supported) return sup.config || cfg;
          } catch (_) { }
        }
      }
    }
    throw new Error(`${width}×${height} H.264 인코더를 초기화할 수 없습니다.`);
  }

  async function syncQualityOptionsAvailability() {
    if (!els.btnQuality1440p || !els.qualityGroup) return;
    let canUse1440p = false;
    if (!isMobileOrPadDevice() && typeof VideoEncoder !== 'undefined' && typeof VideoEncoder.isConfigSupported === 'function') {
      const qhdCodecs = ['avc1.640033', 'avc1.640032', 'avc1.4d0033', 'avc1.4d0032'];
      for (let i = 0; i < qhdCodecs.length && !canUse1440p; i++) {
        try {
          const sup = await VideoEncoder.isConfigSupported({
            codec: qhdCodecs[i],
            width: 2560,
            height: 1440,
            bitrate: 9_500_000,
            framerate: FPS,
            avc: { format: 'avc' },
            hardwareAcceleration: 'prefer-hardware'
          });
          if (sup && sup.supported) canUse1440p = true;
        } catch (_) { }
      }
      if (!canUse1440p) {
        for (let i = 0; i < qhdCodecs.length && !canUse1440p; i++) {
          try {
            const sup = await VideoEncoder.isConfigSupported({
              codec: qhdCodecs[i],
              width: 2560,
              height: 1440,
              bitrate: 9_500_000,
              framerate: FPS,
              avc: { format: 'avc' }
            });
            if (sup && sup.supported) canUse1440p = true;
          } catch (_) { }
        }
      }
    }
    state.qhdSupported = canUse1440p;
    els.btnQuality1440p.classList.toggle('hidden', !canUse1440p);
    els.qualityGroup.classList.toggle('cols-3', canUse1440p);
    els.qualityGroup.classList.toggle('cols-2', !canUse1440p);
    if (!canUse1440p && state.qualityMode === '1440p') {
      state.qualityMode = '1080p';
      els.qualityGroup.querySelectorAll('.ca-seg-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.quality === '1080p');
      });
      updateDeckAndOutputSummary();
    }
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

  function waitForEncoderQueueDrain(encoder, maxQueueSize) {
    if (!encoder || encoder.state !== 'configured' || encoder.encodeQueueSize <= maxQueueSize) {
      return Promise.resolve();
    }
    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { encoder.removeEventListener('dequeue', onDeq); } catch (_) { }
        resolve();
      };
      const onDeq = () => {
        if (!encoder || encoder.state !== 'configured' || encoder.encodeQueueSize <= maxQueueSize) {
          finish();
        }
      };
      const timer = setTimeout(finish, 12);
      if (typeof encoder.addEventListener === 'function') {
        encoder.addEventListener('dequeue', onDeq);
      }
    });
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
    try {
      if (audioEncoder && audioEncoder.state === 'configured') {
        audioEncoder.encode(audioData);
      }
    } finally {
      audioData.close();
    }
  }

  async function startConversion() {
    if (state.isConverting) return;
    const orderedSelected = Array.from(state.selectedIndices).sort((a, b) => a - b);
    if (orderedSelected.length === 0) {
      showError('변환할 슬라이드 범위를 확인해 주세요.');
      return;
    }
    const selectedDurMs = orderedSelected.reduce((acc, idx) => acc + getSlideDurationMs(state.slides[idx]), 0);
    const { graceLimitMs } = getSingleRunDurationPolicy();
    if (selectedDurMs > graceLimitMs) {
      updateDeckAndOutputSummary();
      return;
    }

    showError('');
    state.isConverting = true;
    state.cancelRequested = false;
    state.activeRippleStartMs = -10000;
    els.btnStartConvert.disabled = true;

    els.progressFillBar.style.width = '0%';
    els.lblProgressPct.textContent = '0%';
    els.lblProgressStep.textContent = '변환 준비 중...';
    els.lblProgressEta.textContent = '변환이 끝날 때까지 이 창을 켜두세요';
    setStagePanel('converting');

    let decodeAudioCtx = null;
    let videoEncoder = null;
    let audioEncoder = null;

    try {
      await acquireWakeLock();
      await bootSandboxEngine();

      const firstSlide = state.slides[orderedSelected[0]];
      const firstSz = getSlideRecordedStageSize(firstSlide);
      const { outW, outH } = resolveOutputResolution(firstSz.w, firstSz.h);
      const use1440pBitrate = (state.qualityMode === '1440p' && !isMobileOrPadDevice());
      const videoBitrate = use1440pBitrate
        ? 9_500_000
        : ((state.qualityMode === '720p') ? 3_200_000 : 6_800_000);

      const selectionHasAudio = orderedSelected.some(idx => slideHasValidAudio(state.slides[idx]));
      const videoCfg = await negotiateVideoConfig(outW, outH, videoBitrate);
      const audioNegotiated = await negotiateAudioConfig();
      if (selectionHasAudio && !audioNegotiated) {
        throw new Error('현재 브라우저(구버전 Safari 등)는 오디오 MP4 변환을 지원하지 않습니다. PC 또는 최신 Chrome·Edge 브라우저에서 변환해 주세요.');
      }

      const prevScale = Math.min(800 / outW, 450 / outH, 1);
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
      try {
        videoEncoder.configure(videoCfg);
      } catch (cfgErr) {
        if (videoCfg && videoCfg.latencyMode) {
          const fallbackCfg = { ...videoCfg };
          delete fallbackCfg.latencyMode;
          videoEncoder.configure(fallbackCfg);
        } else {
          throw cfgErr;
        }
      }

      if (audioNegotiated) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => { encoderFatalErr = e; }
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
        els.lblProgressStep.textContent = `변환 중 · ${pIdx + 1} / ${slidePlans.length}장`;
        await new Promise(r => setTimeout(r, 0));

        const stageInfo = await mountSlideOnSandboxStage(plan.slide, outW, outH, plan.durMs);

        if (audioEncoder && audioNegotiated && decodeAudioCtx) {
          const exactSlideSamples = Math.round((plan.frameCount / FPS) * audioNegotiated.sampleRate);
          const { channels } = await buildSlidePcmChannels(
            decodeAudioCtx,
            stageInfo.expandedSync,
            (exactSlideSamples / audioNegotiated.sampleRate) * 1000,
            audioNegotiated.sampleRate,
            audioNegotiated.numberOfChannels
          );
          const CHUNK_SAMPLES = 4800;
          for (let sOff = 0; sOff < channels[0].length; sOff += CHUNK_SAMPLES) {
            if (state.cancelRequested) throw new Error('__USER_CANCELLED__');
            const len = Math.min(CHUNK_SAMPLES, channels[0].length - sOff);
            while (audioEncoder.encodeQueueSize > 16 && !state.cancelRequested && !encoderFatalErr) {
              await waitForEncoderQueueDrain(audioEncoder, 16);
            }
            if (encoderFatalErr) throw encoderFatalErr;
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

          while (videoEncoder.encodeQueueSize > 8 && !state.cancelRequested && !encoderFatalErr) {
            await waitForEncoderQueueDrain(videoEncoder, 8);
          }
          if (encoderFatalErr) throw encoderFatalErr;

          globalFrameIdx++;

          if (globalFrameIdx % 5 === 0 || globalFrameIdx === totalFramesAll) {
            const pct = Math.min(99, Math.round((globalFrameIdx / totalFramesAll) * 100));
            els.progressFillBar.style.width = `${pct}%`;
            els.lblProgressPct.textContent = `${pct}%`;

            const elapsedSec = (performance.now() - wallStartMs) / 1000;
            if (elapsedSec > 0.7 && globalFrameIdx > 10) {
              const fpsRate = globalFrameIdx / elapsedSec;
              const remainSec = Math.max(1, Math.round((totalFramesAll - globalFrameIdx) / fpsRate));
              const speedMul = (fpsRate / FPS).toFixed(1);
              els.lblProgressStep.textContent = `변환 중 · ${pIdx + 1} / ${slidePlans.length}장 (${speedMul}배속)`;
              els.lblProgressEta.textContent = `약 ${remainSec}초 남음 · 이 창을 켜두세요`;
            } else {
              els.lblProgressStep.textContent = `변환 중 · ${pIdx + 1} / ${slidePlans.length}장`;
            }

            if (previewCtx) {
              previewCtx.drawImage(outCanvas, 0, 0, els.livePreviewCanvas.width, els.livePreviewCanvas.height);
            }
            await new Promise(r => setTimeout(r, 0));
          }
        }
      }

      els.lblProgressStep.textContent = '파일 저장 중...';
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
      let rangeSuffix = '';
      if (state.scopeMode === 'range' && state.slides.length > 1) {
        const rawRange = String(els.inputSlideRange.value || '').trim().replace(/\s+/g, '').replace(/[^0-9,-]/g, '');
        if (rawRange && !baseName.endsWith(`_${rawRange}p`)) {
          rangeSuffix = `_${rawRange}p`;
        }
      }
      const outFileName = `${baseName}${rangeSuffix}.mp4`;

      if (state.lastResultObjectUrl) {
        try { URL.revokeObjectURL(state.lastResultObjectUrl); } catch (_) { }
      }
      state.lastResultBlob = mp4Blob;
      state.lastResultFileName = outFileName;
      state.lastResultObjectUrl = URL.createObjectURL(mp4Blob);
      state.lastConvertedMaxSlideIdx = orderedSelected[orderedSelected.length - 1];

      els.progressFillBar.style.width = '100%';
      els.lblProgressPct.textContent = '100%';

      const sizeMb = (mp4Blob.size / (1024 * 1024)).toFixed(1);
      els.lblResultMeta.textContent = `${outW}×${outH} · ${formatDuration(totalDurationMsAll)} · ${sizeMb}MB`;
      els.resultVideoPlayer.src = state.lastResultObjectUrl;
      const isMultiSlideDeck = state.slides.length > 1;
      if (els.btnConvertOtherPages) {
        els.btnConvertOtherPages.classList.toggle('hidden', !isMultiSlideDeck);
      }
      if (els.doneActionRow) {
        els.doneActionRow.classList.toggle('cols-3', isMultiSlideDeck);
      }
      setStagePanel('done');

      outCanvas.width = 1;
      outCanvas.height = 1;

      triggerBlobDownload(mp4Blob, outFileName);
    } catch (err) {
      setStagePanel('loaded');
      if (err && err.message === '__USER_CANCELLED__') {
        showError('');
      } else {
        console.error('[MP4 Converter Error]', err);
        showError(`변환 오류: ${(err && err.message) ? err.message : err}`);
      }
    } finally {
      clearSvgRasterCache();
      if (state.graphApp) {
        state.graphApp._offlineMp4CameraMoving = false;
        if (typeof state.graphApp._invalidatePdfBoardHiResTile === 'function') {
          try { state.graphApp._invalidatePdfBoardHiResTile(true); } catch (_) { }
        }
        if (typeof state.graphApp._cleanupReplayToolkitModals === 'function') {
          try { state.graphApp._cleanupReplayToolkitModals(); } catch (_) { }
        }
      }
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
    syncQualityOptionsAvailability().catch(() => { });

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

    els.btnResetSource.addEventListener('click', resetToEmptyPanel);
    if (els.btnConvertOtherPages) {
      els.btnConvertOtherPages.addEventListener('click', returnToLoadedForOtherPages);
    }
    els.btnConvertAnother.addEventListener('click', resetToEmptyPanel);

    els.btnScopeRecorded.addEventListener('click', () => {
      if (state.isConverting || els.btnScopeRecorded.disabled) return;
      selectScopeMode('recorded');
    });

    els.btnScopeAll.addEventListener('click', () => {
      if (state.isConverting) return;
      selectScopeMode('all');
    });

    els.inputSlideRange.addEventListener('focus', () => {
      if (state.isConverting) return;
      if (els.inputSlideRange.value.trim()) {
        selectScopeMode('range', els.inputSlideRange.value);
      } else {
        els.btnScopeRecorded.classList.remove('active');
        els.btnScopeAll.classList.remove('active');
        els.inputSlideRange.classList.add('active');
      }
    });
    els.inputSlideRange.addEventListener('input', (e) => {
      if (state.isConverting) return;
      const val = e.target.value;
      if (val.trim()) {
        selectScopeMode('range', val);
      } else {
        state.selectedIndices.clear();
        updateDeckAndOutputSummary();
      }
    });
    els.inputSlideRange.addEventListener('blur', () => {
      if (!els.inputSlideRange.value.trim() && state.selectedIndices.size === 0) {
        const hasRec = state.slides.some(slideHasValidAudio);
        selectScopeMode(hasRec ? 'recorded' : 'all');
      }
    });

    els.aspectRatioGroup.querySelectorAll('.ca-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.isConverting) return;
        selectAspectMode(btn.dataset.aspect || '16:9');
      });
    });

    els.qualityGroup.querySelectorAll('.ca-seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (state.isConverting) return;
        els.qualityGroup.querySelectorAll('.ca-seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.qualityMode = btn.dataset.quality || '1080p';
        updateDeckAndOutputSummary();
      });
    });

    els.btnStartConvert.addEventListener('click', startConversion);
    els.btnCancelConvert.addEventListener('click', () => {
      if (state.isConverting) {
        state.cancelRequested = true;
        els.lblProgressStep.textContent = '취소 중...';
      }
    });

    els.btnDownloadAgain.addEventListener('click', () => {
      if (state.lastResultBlob && state.lastResultFileName) {
        triggerBlobDownload(state.lastResultBlob, state.lastResultFileName);
      }
    });

    const urlParams = new URLSearchParams(window.location.search);
    const autoShare = urlParams.get('s') || urlParams.get('share');
    if (autoShare) {
      els.inputShareUrl.value = autoShare;
      bootSandboxEngine().then(() => handleLoadShareUrl()).catch(() => { });
    } else {
      bootSandboxEngine().catch(() => { });
    }
  }

  window.__graphlyMp4Converter = {
    state,
    bootSandboxEngine,
    handleFileSelected,
    handleLoadShareUrl,
    startConversion,
    resetToEmptyPanel
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }
})();
