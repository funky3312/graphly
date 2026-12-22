/**
 * Graphly - Silent Real-Time Vector Blackboard Link & Live Mirroring Module (app-live.js)
 * - 1:1 Tutoring & Clinic Precision Edition:
 *   1) Minimal Top LIVE Pill (🔴 LIVE · N명 | 🔗 | ✕ 종료 — QR Removed)
 *   2) Host Monotonic Timeline Clock + 30Hz Sliding-Window Timestamped Stroke Stream + 28Hz dynKf Stream
 *   3) Student 135ms Adaptive Playout Jitter Buffer + Multi-Stroke Playout Queue + O(1) Single-Stroke Incremental Bake
 *   4) Direct _interpolateAudioWorkspaceKeyframes 60fps Engine (Graphs, Handles, Cards, Mini-Remote, Lasso Live Transform, 3D/Normal Modals, Time-Synced Virtual Stylus)
 *   5) Full Real-Device Hardening (ServerTimeOffset Clock-Skew Defense, Call/Kakao Resume, Screen Wake Lock, Desktop Screen-Annotate Pause Banner, Zero-Leak Teardown)
 */
{
  const LIVE_RTDB_URL = 'https://graphly-net-default-rtdb.asia-southeast1.firebasedatabase.app';
  const LIVE_RTDB_SDK_URL = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js';
  const LIVE_CREATE_ROOM_ENDPOINT = 'https://asia-northeast3-graphly-net.cloudfunctions.net/createLiveBoardRoom';
  const LIVE_EXTEND_ROOM_ENDPOINT = 'https://asia-northeast3-graphly-net.cloudfunctions.net/extendLiveBoardRoom';

  const LIVE_IDLE_WARN_MS = 24 * 60 * 1000;
  const LIVE_IDLE_AUTO_STOP_MS = 25 * 60 * 1000;
  const LIVE_PRO_AUTO_EXTEND_THRESHOLD_MS = 20 * 60 * 1000;
  const LIVE_PRESENCE_ACTIVE_WINDOW_MS = 95 * 1000;
  const LIVE_VIEWER_ZOMBIE_TAKEOVER_MS = 92 * 1000;
  const LIVE_VIEWER_HEARTBEAT_MS = 30 * 1000;
  const LIVE_RECONNECT_BADGE_DELAY_MS = 350;
  const LIVE_SLIDE_SWITCH_DEBOUNCE_MS = 220;
  const LIVE_ASSET_MAX_CHARS = 295000; // database.rules.json (<= 320,000) 안전 마진
  const LIVE_HOST_ASSET_HASH_CACHE_MAX = 160;
  const LIVE_STUDENT_ASSET_CACHE_MAX = 36;
  const LIVE_TRANSPARENT_1PX_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  // 🎯 [60fps 무끊김 · 1.00x 등속 재생 핵심 상수]: 180ms 등속 플레이아웃 지터 버퍼 & 96점 슬라이딩 중첩 윈도우
  const LIVE_PLAYOUT_BUFFER_MS = 180;
  const LIVE_STROKE_SLIDING_WINDOW_PTS = 96;
  const LIVE_KF_TIMELINE_MAX_LEN = 30;
  const LIVE_CURSOR_TIMELINE_MAX_LEN = 36;

  function defineNonEnumProp(obj, prop, val) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return;
    try {
      Object.defineProperty(obj, prop, {
        value: val,
        writable: true,
        configurable: true,
        enumerable: false
      });
    } catch (_) {
      obj[prop] = val;
    }
  }

  const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
  const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
  const r5 = (v) => Math.round((Number(v) || 0) * 100000) / 100000;
  const nowPerfMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now()
    : Date.now();

  // RTDB 키 안전 해시 생성기 (FNV-1a 듀얼 시드 64-bit 상당)
  function computeLiveAssetHash(str) {
    const s = String(str || '');
    const len = s.length;
    if (!len) return '';
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    const step = len > 65536 ? Math.max(1, Math.floor(len / 32768)) : 1;
    for (let i = 0; i < len; i += step) {
      const c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + (i & 255));
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    const tailStart = Math.max(0, len - 512);
    for (let j = tailStart; j < len; j++) {
      const c = s.charCodeAt(j);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
    }
    return `ah_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${len.toString(36)}`;
  }

  const PRESERVED_UNDERSCORE_KEYS = new Set([
    '_hasHwP',
    '_inPlaceStreamlined',
    '_isShiftLine',
    '_isQuickShapeStroke',
    '_instantShapeType',
    '_isPipCardSnapshot',
    '_pipCardW',
    '_pipCardH',
    '_isDraggingCurve'
  ]);

  // Firebase RTDB 안전 직렬화 클리너 (undefined / NaN / Infinity / 런타임 내부 캐시 완전 제거)
  function sanitizeForRtdb(val, depth = 0) {
    if (val === null || val === undefined) return null;
    const t = typeof val;
    if (t === 'boolean' || t === 'string') return val;
    if (t === 'number') return Number.isFinite(val) ? val : 0;
    if (t !== 'object' || depth > 14) return null;
    if (Array.isArray(val)) {
      const out = [];
      for (let i = 0; i < val.length; i++) {
        const item = sanitizeForRtdb(val[i], depth + 1);
        out.push(item === undefined ? null : item);
      }
      return out;
    }
    if (typeof HTMLElement !== 'undefined' && val instanceof HTMLElement) return null;
    if (typeof HTMLCanvasElement !== 'undefined' && val instanceof HTMLCanvasElement) return null;
    if (typeof Image !== 'undefined' && val instanceof Image) return null;
    const obj = {};
    const keys = Object.keys(val);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (!k) continue;
      if (k.charCodeAt(0) === 95 && !PRESERVED_UNDERSCORE_KEYS.has(k)) continue;
      if (/[.#$/\[\]]/.test(k)) continue;
      const rawV = val[k];
      if (rawV === undefined || typeof rawV === 'function') continue;
      const cleanV = sanitizeForRtdb(rawV, depth + 1);
      if (cleanV !== undefined) {
        obj[k] = cleanV;
      }
    }
    return obj;
  }

  // RTDB가 희소 숫자 키 객체를 반환했을 때 안전하게 배열로 복원
  function ensureArrayFromRtdb(val) {
    if (!val) return [];
    if (Array.isArray(val)) return val.filter((v) => v !== undefined && v !== null);
    if (typeof val === 'object') {
      const keys = Object.keys(val);
      const allNumeric = keys.length > 0 && keys.every((k) => /^\d+$/.test(k));
      if (allNumeric) {
        return keys
          .sort((a, b) => Number(a) - Number(b))
          .map((k) => val[k])
          .filter((v) => v !== undefined && v !== null);
      }
    }
    return [];
  }

  function sanitizeRtdbChildKey(rawKey) {
    return String(rawKey || '').trim().replace(/[.#$/\[\]\s]/g, '_').slice(0, 96);
  }

  const CAMERA_MOTION_CHECK_KEYS = [
    'panX', 'panY', 'zoomLevel', 'xSpan', 'ySpan',
    'boardPanX', 'boardPanY', 'boardZoom', 'boardZoomOffsetX', 'boardZoomOffsetY'
  ];

  const _desc = Object.getOwnPropertyDescriptors(class {
    initLiveBoardModule() {
      if (this._liveBoardModuleInitialized) return;
      this._liveBoardModuleInitialized = true;

      // PC 데스크톱 백그라운드 투명 스크린 판서 보조창(?sa_isolated=1)에서는 라이브 모듈 완전 격리(리스너·옵저버 0개)
      if (typeof window !== 'undefined') {
        if (window.__GRAPHLY_DESKTOP__ && window.__GRAPHLY_DESKTOP__.isIsolatedSaCanvas) return;
        const rawSearch = (window.location && typeof window.location.search === 'string') ? window.location.search : '';
        if (/[?&](?:sa_isolated|gdesk_isolated)=1(?:&|$)/i.test(rawSearch)) return;
      }
      if (typeof this._isIsolatedScreenAnnotateWindow === 'function' && this._isIsolatedScreenAnnotateWindow()) {
        return;
      }

      this.LIVE_RTDB_URL = LIVE_RTDB_URL;
      this.isLiveBroadcasting = false;
      this._isCreatingLiveRoom = false;
      this._liveRoomId = '';
      this._liveRoomUrl = '';
      this._liveRoomTier = 'free';
      this._liveMaxViewers = 1;
      this._liveCreatedAtMs = 0;
      this._liveExpireAtMs = 0;
      this._liveViewerCount = 0;
      this._livePresenceRawMap = null;
      this._liveLastHostInputAtMs = 0;
      this._liveIdleWarnShown = false;
      this._liveFreeExpiryWarnShown = false;
      this._liveExtendInFlight = false;
      this._liveLastExtendAttemptAtMs = 0;
      this._liveIsRtdbReconnecting = false;
      this._liveHasEverConnectedRtdb = false;
      this._liveHadSocketDisconnect = false;
      this._liveReconnectDebounceTimer = null;
      this._liveSessionTickTimer = null;
      this._liveRtdbSdkLoadPromise = null;
      this._liveActiveRtdb = null;
      this._liveServerTimeOffsetMs = 0;
      this._liveHasServerOffsetSample = false;
      this._liveServerOffsetRef = null;
      this._liveServerOffsetHandler = null;
      this._liveRoomRef = null;
      this._livePresenceRef = null;
      this._liveConnectedRef = null;
      this._livePresenceHandler = null;
      this._liveConnectedHandler = null;
      this._liveUnloadCleanupBound = null;
      this._liveActivityTrackerBound = null;
      this._liveVisibilityResumeBound = null;
      this._liveOnlineResumeBound = null;
      this._liveCopyBtnResetTimer = null;

      // 호스트 송신 · 타임라인 클럭 · 스크린 판서 일시 대기 상태
      this._hostClockOriginPerfMs = 0;
      this._hostLiveLoopTimer = null;
      this._hostSlideSwitchDebounceTimer = null;
      this._hostDynKfCommitIdleTimer = null;
      this._hostUploadedAssetHashes = new Set();
      this._hostRawUrlToAssetHash = new Map();
      this._hostPdfCanvasWeakCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
      this._hostAssetCompressCanvas = null;
      this._hostStrokeKeySeq = 0;
      this._hostLiveStrokeUidSeq = 0;
      this._hostSnapshotSeq = 0;
      this._hostFullSyncSeq = 0;
      this._hostStreamSeq = 0;
      this._hostWorkspaceMutationEpoch = 0;
      this._hostActiveSlideSig = '';
      this._hostActiveSlideUid = '';
      this._hostLastCardTopologySig = '';
      this._hostInScreenAnnotatePause = false;
      this._hostScreenAnnotateToastShownAtMs = 0;
      this._hostSaLastActivitySig = '';
      this._hostSaPollInFlight = false;
      this._hostCommittedSigs = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._hostLastSentStrokeAtMs = 0;
      this._hostLastSentCursorAtMs = 0;
      this._hostLastSentDynKfAtMs = 0;
      this._hostLastLiveStrokeSig = '';
      this._hostHadLiveStrokeOnWire = false;
      this._hostLastCursorSig = '';
      this._hostLastCursorPos = { x: -9999, y: -9999 };
      this._hostLastImmediateCursorStateSig = '';
      this._hostLastImmediateCursorPerfMs = 0;
      this._hostPointerState = {
        x: -1,
        y: -1,
        pointerType: 'mouse',
        pt: 'm',
        inside: false,
        down: false,
        hidden: true,
        cursorKind: 'arrow',
        uiScreen: false,
        uiBarId: '',
        uiBtnKey: '',
        unx: null,
        uny: null,
        bnx: null,
        bny: null,
        tkModalId: '',
        tkNx: null,
        tkNy: null,
        cardKey: '',
        nx: null,
        ny: null,
        isLaser: false,
        updatedAt: 0
      };
      this._hostPointerMoveBound = null;
      this._hostPointerDownBound = null;
      this._hostPointerUpBound = null;
      this._hostPointerLeaveBound = null;
      this._hostUiInteractBound = null;
      this._hostDrawerScrollBound = null;
      this._hostPostUiTimer0 = null;
      this._hostPostUiTimer40 = null;
      this._hostBaseKfFieldJson = new Map();
      this._hostDirtyDynKfState = null;
      this._hostLastHiddenToolsJson = '';
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';

      // 학생 라이브 뷰어 · 135ms 타임라인 플레이아웃 상태
      this._isStudentLiveViewerActive = Boolean(this._isStudentLiveViewerActive);
      this._liveViewerStageSize = this._liveViewerStageSize || { w: 1440, h: 900 };
      this._liveViewerHiddenTools = [];
      this._studentLiveRoomId = '';
      this._studentLiveSessionId = '';
      this._studentLiveSlotIdx = -1;
      this._studentLiveExpireAtMs = 0;
      this._studentLiveRoomRef = null;
      this._studentLiveSlotRef = null;
      this._studentLiveConnectedRef = null;
      this._studentLiveHeartbeatTimer = null;
      this._studentLiveWakeLock = null;
      this._studentLiveVisibilityBound = null;
      this._studentLiveUnloadBound = null;
      this._studentLiveKeydownBound = null;
      this._studentLiveOrientationBound = null;
      this._studentLivePageshowBound = null;
      this._studentLiveOnlineBound = null;
      this._studentLiveViewportSettleTimers = [];
      this._studentLiveListeners = [];
      this._studentLiveAssetCache = new Map();
      this._studentLiveAssetInflight = new Map();
      this._studentLiveAppliedSnapshotSeq = -1;
      this._studentLiveAppliedFullSyncSeq = -1;
      this._studentLiveCurrentSlideUid = '';
      this._studentLiveEnded = false;
      this._studentLiveScreenPaused = false;
      this._studentLiveIsReconnecting = false;
      this._studentLiveHasEverConnected = false;
      this._studentLiveHadSocketDisconnect = false;
      this._studentLiveHiddenAtMs = 0;
      this._studentLiveResyncInFlight = false;
      this._studentLiveResyncPending = false;
      this._studentLiveReconnectTimer = null;

      // 학생 플레이아웃 클럭 & 타임라인 버퍼
      this._studentClockInitialized = false;
      this._studentClockOffsetMs = 0;
      this._studentLastPlayClockMs = 0;
      this._studentLastPacketPerfMs = 0;
      this._studentLiveInksMaps = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._studentHydratedMainCache = new Map();
      this._studentPendingCommitKeys = { main: new Set(), prob: new Set(), graph: new Set(), extraByUid: new Map() };
      this._studentLiveStrokeQueue = [];
      this._studentMountedLiveOverlay = null;
      this._studentLiveCursorTimeline = [];
      this._studentLiveCursorLastApplied = null;
      this._studentLiveLaserTracker = new Map();
      this._studentLiveDisplayKf = null;
      this._studentLiveLatestTargetKf = null;
      this._studentLiveKfTimeline = [];
      this._studentLastPrimaryPipSnapSig = '';
      this._studentLastInkCameraSig = '';
      this._studentLiveWasCameraLerping = false;
      this._studentActiveLassoOpId = '';
      this._studentActiveLassoState = null;
      this._studentActiveLassoStrokes = [];
      this._studentActiveLassoKeySet = new Set();
      this._studentDeferredLassoStrokeUpdates = new Map();
      this._studentLiveRafId = null;

      this._hookLiveBoardShareModalAndAuthLifecycle();
      this._hookLiveBoardWorkspaceAndScreenLifecycle();
      this._hookStudentLiveLassoOverlay();
      this._bindLiveBoardDomControls();
      this._bindStudentLiveViewerDomControls();
      this.syncLiveBoardShareModalButtonUI();

      // ?live=lv_... 쿼리 감지 시 부팅 베일(shared-viewer-booting)을 유지한 채 무플리커 학생 뷰어 즉시 진입!
      const entryRoomId = this._extractLiveRoomIdFromLocation();
      if (entryRoomId) {
        this._pendingEntryLiveRoomId = entryRoomId;
        this.enterStudentLiveBroadcastViewer(entryRoomId).catch((err) => {
          console.error('[LiveViewer] boot entry error:', err);
          this._showStudentLiveStatusOverlay('ended', '실시간 칠판에 연결할 수 없습니다', '네트워크 연결을 확인하거나 선생님께 새 실시간 링크를 요청해 주세요.');
          this._releaseSharedViewerBootVeilSafe();
        });
      }
    }

    _extractLiveRoomIdFromLocation() {
      try {
        if (typeof window === 'undefined' || !window.location) return '';
        const params = new URLSearchParams(window.location.search || '');
        const raw = String(params.get('live') || '').trim();
        return /^lv_[A-Za-z0-9_-]{16,64}$/.test(raw) ? raw : '';
      } catch (_) {
        return '';
      }
    }

    _releaseSharedViewerBootVeilSafe() {
      try {
        if (typeof window !== 'undefined' && window.__graphlyBootVeilTimer) {
          clearTimeout(window.__graphlyBootVeilTimer);
          window.__graphlyBootVeilTimer = null;
        }
        if (typeof document !== 'undefined' && document.documentElement) {
          document.documentElement.classList.remove('shared-viewer-booting');
        }
      } catch (_) { }
    }

    _isLiveStageEnvironment() {
      try {
        if (typeof window !== 'undefined' && window.location) {
          const pathname = String(window.location.pathname || '');
          if (/\/stage(?:\/|$)/i.test(pathname)) return true;
          const portNum = Number(window.location.port || 0);
          if (portNum >= 14890 && portNum <= 14899) return true;
        }
        if (typeof document !== 'undefined') {
          const cssLink = document.querySelector('link[rel="stylesheet"][href*="style.css"]');
          const href = cssLink ? String(cssLink.getAttribute('href') || '') : '';
          if (/_stage\b/i.test(href)) return true;
          const docTitle = String(document.title || '');
          if (/\[STAGE\]/i.test(docTitle)) return true;
          if (/\bGraphly\b.*\bStage\b/i.test(docTitle)) return true;
        }
      } catch (_) { }
      return false;
    }

    getLiveBroadcastShareBaseUrl() {
      if (this._isLiveStageEnvironment()) {
        return 'https://graphly.net/stage/';
      }
      try {
        if (typeof window !== 'undefined' && window.location) {
          const proto = String(window.location.protocol || '');
          const host = String(window.location.hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
          const isLoopback = (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1');
          if (/^https?:$/i.test(proto) && !isLoopback) {
            let path = String(window.location.pathname || '/');
            path = path.replace(/\/index\.html$/i, '/');
            if (!path.startsWith('/')) path = '/' + path;
            if (!path.endsWith('/')) path += '/';
            path = path.replace(/\/{2,}/g, '/');
            return `${window.location.origin}${path}`;
          }
        }
      } catch (_) { }
      return 'https://graphly.net/';
    }

    buildPublicLiveBoardShareUrl(roomId) {
      const cleanId = String(roomId || '').trim();
      if (!cleanId) return '';
      return `${this.getLiveBroadcastShareBaseUrl()}?live=${encodeURIComponent(cleanId)}`;
    }

    _hookLiveBoardWorkspaceAndScreenLifecycle() {
      // 1) 학생 라이브 뷰어(?live=)에서는 F5 새로고침 차단 및 탭 닫기 beforeunload 경고·자동백업 폐기 원천 격리
      const origUnsaved = this.hasUnsavedWorkToProtect;
      if (typeof origUnsaved === 'function' && !origUnsaved._liveViewerWrapped) {
        const wrappedUnsaved = function (...args) {
          if (this._isStudentLiveViewerActive) return false;
          return origUnsaved.apply(this, args);
        };
        wrappedUnsaved._liveViewerWrapped = true;
        this.hasUnsavedWorkToProtect = wrappedUnsaved;
      }

      // 2) 전체 캔버스 초기화(resetNewCanvas) 및 슬라이드/파일 복원(deserializeFullSlideState) 시 에포크 갱신으로 풀 스냅샷 보장
      for (const mutFnName of ['resetNewCanvas', 'deserializeFullSlideState']) {
        const origMut = this[mutFnName];
        if (typeof origMut === 'function' && !origMut._liveEpochWrapped) {
          const wrappedMut = function (...args) {
            const res = origMut.apply(this, args);
            if (!this._isStudentLiveViewerActive && !this._isCapturingExportSnapshots) {
              this._hostWorkspaceMutationEpoch = (Number(this._hostWorkspaceMutationEpoch) || 0) + 1;
            }
            return res;
          };
          wrappedMut._liveEpochWrapped = true;
          this[mutFnName] = wrappedMut;
        }
      }

      // 3) 웹 인라인 스크린 판서 진입/종료 및 데스크톱 네이티브 격리 스크린 판서 브릿지 연결
      const origEnterSa = this.enterScreenAnnotateMode;
      if (typeof origEnterSa === 'function' && !origEnterSa._liveSaWrapped) {
        const wrappedEnterSa = async (...args) => {
          const res = await origEnterSa.apply(this, args);
          if (res !== false && this.isScreenAnnotateMode) {
            this._setHostScreenAnnotatePauseState(true, 'enter_screen_annotate');
          }
          return res;
        };
        wrappedEnterSa._liveSaWrapped = true;
        this.enterScreenAnnotateMode = wrappedEnterSa;
      }

      const origExitSa = this.exitScreenAnnotateMode;
      if (typeof origExitSa === 'function' && !origExitSa._liveSaWrapped) {
        const wrappedExitSa = async (...args) => {
          const res = await origExitSa.apply(this, args);
          if (!this.isScreenAnnotateMode) {
            this._setHostScreenAnnotatePauseState(false, 'exit_screen_annotate');
          }
          return res;
        };
        wrappedExitSa._liveSaWrapped = true;
        this.exitScreenAnnotateMode = wrappedExitSa;
      }

      this._installDesktopScreenAnnotateBridgeHooks();
    }

    _installDesktopScreenAnnotateBridgeHooks() {
      if (typeof window === 'undefined') return;
      const dBridge = window.__GRAPHLY_DESKTOP__;
      if (!dBridge || !dBridge.isDesktopApp || dBridge.isIsolatedSaCanvas) return;

      if (typeof dBridge.rpc === 'function' && !dBridge.rpc._liveSaRpcWrapped) {
        const origRpc = dBridge.rpc;
        const self = this;
        const wrappedRpc = function (endpoint, ...rest) {
          const ep = String(endpoint || '');
          if (ep === 'screen_annotate_enter' && self.isLiveBroadcasting) {
            self._setHostScreenAnnotatePauseState(true, 'desktop_rpc_enter');
          }
          const p = origRpc.call(this, endpoint, ...rest);
          if (ep === 'screen_annotate_exit' && self.isLiveBroadcasting && p && typeof p.finally === 'function') {
            p.finally(() => {
              self._setHostScreenAnnotatePauseState(false, 'desktop_rpc_exit');
            });
          }
          return p;
        };
        wrappedRpc._liveSaRpcWrapped = true;
        dBridge.rpc = wrappedRpc;
      }

      if (typeof dBridge._onMainRestoredFromScreenAnnotate === 'function' && !dBridge._onMainRestoredFromScreenAnnotate._liveSaRestoredWrapped) {
        const origRestored = dBridge._onMainRestoredFromScreenAnnotate;
        const self = this;
        const wrappedRestored = function (...args) {
          const r = origRestored.apply(this, args);
          if (self.isLiveBroadcasting) {
            self._setHostScreenAnnotatePauseState(false, 'desktop_main_restored');
          }
          return r;
        };
        wrappedRestored._liveSaRestoredWrapped = true;
        dBridge._onMainRestoredFromScreenAnnotate = wrappedRestored;
      }
    }

    async _pollHostDesktopScreenAnnotateState() {
      if (!this.isLiveBroadcasting || this._hostSaPollInFlight || typeof window === 'undefined') return;
      const dBridge = window.__GRAPHLY_DESKTOP__;
      if (!dBridge || !dBridge.isDesktopApp || dBridge.isIsolatedSaCanvas || typeof dBridge.rpc !== 'function') {
        if (Boolean(this.isScreenAnnotateMode) !== Boolean(this._hostInScreenAnnotatePause)) {
          this._setHostScreenAnnotatePauseState(Boolean(this.isScreenAnnotateMode), 'inline_sa_sync');
        }
        return;
      }
      this._hostSaPollInFlight = true;
      try {
        const st = await dBridge.rpc('screen_annotate_state');
        if (!this.isLiveBroadcasting || !st || typeof st !== 'object' || !st.ok) return;
        const isSaActive = Boolean(st.active || this.isScreenAnnotateMode);
        if (isSaActive) {
          const actSig = `${Boolean(st.passthrough)}|${Boolean(st.hasGlass)}|${Number(st.remoteX) || 0},${Number(st.remoteY) || 0}`;
          if (this._hostSaLastActivitySig && this._hostSaLastActivitySig !== actSig) {
            this._liveLastHostInputAtMs = Date.now();
            this._liveIdleWarnShown = false;
          }
          this._hostSaLastActivitySig = actSig;
        } else {
          this._hostSaLastActivitySig = '';
        }
        if (isSaActive !== Boolean(this._hostInScreenAnnotatePause)) {
          this._setHostScreenAnnotatePauseState(isSaActive, 'desktop_state_poll');
        }
      } catch (_) {
      } finally {
        this._hostSaPollInFlight = false;
      }
    }

    _setHostScreenAnnotatePauseState(paused, reason = '') {
      const nextPaused = Boolean(paused);
      if (Boolean(this._hostInScreenAnnotatePause) === nextPaused) return;
      this._hostInScreenAnnotatePause = nextPaused;
      this._refreshLiveStatusPillDOM();

      if (!this.isLiveBroadcasting || !this._liveRoomRef) return;

      if (nextPaused) {
        if (this._hostSlideSwitchDebounceTimer) {
          clearTimeout(this._hostSlideSwitchDebounceTimer);
          this._hostSlideSwitchDebounceTimer = null;
        }
        const nowMs = Date.now();
        if (typeof this.showToast === 'function' && (nowMs - (this._hostScreenAnnotateToastShownAtMs || 0) > 2500)) {
          this._hostScreenAnnotateToastShownAtMs = nowMs;
          this.showToast('💻 투명 스크린 판서 중에는 외부 화면이 중계되지 않아 학생 칠판이 일시 대기 상태로 전환됩니다.', {
            important: true,
            durationMs: 3800
          });
        }
        this._hostHadLiveStrokeOnWire = false;
        this._hostLastLiveStrokeSig = '';
        this._liveRoomRef.update({
          'snapshot/screenAnnotatePaused': true,
          'snapshot/seq': ++this._hostSnapshotSeq,
          'snapshot/updatedAt': nowMs,
          'stream/liveStroke': null,
          'stream/cursor': null
        }).catch(() => { });
      } else {
        this._liveLastHostInputAtMs = Date.now();
        this._liveIdleWarnShown = false;
        this._pushHostFullLiveSnapshot(reason || 'screen_annotate_resumed').catch(() => { });
      }
    }

    _drawStudentLiveLassoTransformedStrokes(ctx) {
      if (!ctx || !this._studentActiveLassoOpId || !this._studentActiveLassoState) return;
      const strokes = this._studentActiveLassoStrokes;
      if (!Array.isArray(strokes) || strokes.length === 0) return;

      const ls = this._studentActiveLassoState;
      const isCoveredPlainBoard = Boolean(this.isGraphCovered && !this.pdfPageBoardData);
      const isPdfBoardMode = Boolean(this.isGraphCovered && this.pdfPageBoardData);
      const pdfClipRect = (isPdfBoardMode && this._lastPdfPageScreenRect && this._lastPdfPageScreenRect.w > 2)
        ? this._lastPdfPageScreenRect
        : null;

      ctx.save();
      if (pdfClipRect) {
        ctx.beginPath();
        ctx.rect(pdfClipRect.x, pdfClipRect.y, pdfClipRect.w, pdfClipRect.h);
        ctx.clip();
      }

      const ax = Number(ls.ax) || 0;
      const ay = Number(ls.ay) || 0;
      if (ls.mode === 'resize') {
        const sc = Math.max(0.1, Number(ls.scale) || 1);
        ctx.translate(ax, ay);
        ctx.scale(sc, sc);
        ctx.translate(-ax, -ay);
      } else if (ls.mode === 'rotate') {
        const ang = Number(ls.angle) || 0;
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.translate(-ax, -ay);
      } else if (ls.mode === 'flipX' || ls.mode === 'flipY') {
        const rawFs = typeof ls.flipScale === 'number' ? ls.flipScale : 1;
        const fs = Math.abs(rawFs) < 0.04 ? (rawFs < 0 ? -0.04 : 0.04) : rawFs;
        ctx.translate(ax, ay);
        if (ls.mode === 'flipX') ctx.scale(fs, 1);
        else ctx.scale(1, fs);
        ctx.translate(-ax, -ay);
      } else {
        ctx.translate(Number(ls.dx) || 0, Number(ls.dy) || 0);
      }

      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < strokes.length; i++) {
          const st = strokes[i];
          if (!st) continue;
          const t = st.target || 'board';
          if (isCoveredPlainBoard && t !== 'board') continue;
          if (!this.isGraphCovered && t !== 'graph') continue;
          if (t === 'graph' && Boolean(st.onPdfBoard) !== Boolean(this.pdfPageBoardData)) continue;
          if (typeof this._getStrokeRenderPass === 'function' && this._getStrokeRenderPass(st) !== pass) continue;
          if (typeof this.renderSingleStroke === 'function') {
            this.renderSingleStroke(ctx, st, null, true);
          }
        }
      }
      ctx.restore();
    }

    _hookStudentLiveLassoOverlay() {
      const origDrawLasso = this.drawLassoOverlay;
      if (typeof origDrawLasso === 'function' && !origDrawLasso._liveViewerWrapped) {
        const wrappedLasso = function (ctx) {
          if (this._isStudentLiveViewerActive) {
            this._drawStudentLiveLassoTransformedStrokes(ctx);
            const prevFlag = this._isAudioReplayActive;
            this._isAudioReplayActive = true;
            try {
              return origDrawLasso.call(this, ctx);
            } finally {
              this._isAudioReplayActive = prevFlag;
            }
          }
          return origDrawLasso.call(this, ctx);
        };
        wrappedLasso._liveViewerWrapped = true;
        this.drawLassoOverlay = wrappedLasso;
      }

      const origSyncLassoBar = this.syncLassoActionBarUI;
      if (typeof origSyncLassoBar === 'function' && !origSyncLassoBar._liveViewerWrapped) {
        const wrappedSyncLassoBar = function (...args) {
          if (this._isStudentLiveViewerActive) {
            const prevFlag = this._isAudioReplayActive;
            this._isAudioReplayActive = true;
            try {
              return origSyncLassoBar.apply(this, args);
            } finally {
              this._isAudioReplayActive = prevFlag;
            }
          }
          return origSyncLassoBar.apply(this, args);
        };
        wrappedSyncLassoBar._liveViewerWrapped = true;
        this.syncLassoActionBarUI = wrappedSyncLassoBar;
      }
    }

    _hookLiveBoardShareModalAndAuthLifecycle() {
      const wrapRefreshNotice = () => {
        const prevFn = this.refreshShareTierNoticeUI;
        if (typeof prevFn === 'function' && !prevFn._liveBoardWrapped) {
          const wrapped = (...args) => {
            const res = prevFn.apply(this, args);
            this.syncLiveBoardShareModalButtonUI();
            return res;
          };
          wrapped._liveBoardWrapped = true;
          this.refreshShareTierNoticeUI = wrapped;
        }
      };
      wrapRefreshNotice();

      if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
        const modalShareEl = document.getElementById('modalShare');
        if (modalShareEl && !this._liveModalShareObserver) {
          this._liveModalShareObserver = new MutationObserver(() => {
            if (modalShareEl.classList.contains('show')) {
              wrapRefreshNotice();
              this.syncLiveBoardShareModalButtonUI();
            }
          });
          this._liveModalShareObserver.observe(modalShareEl, { attributes: true, attributeFilter: ['class'] });
        }
      }

      for (const fnName of ['handleCloudLogout', 'logoutCloudUser']) {
        const origLogout = this[fnName];
        if (typeof origLogout === 'function' && !origLogout._liveBoardLogoutWrapped) {
          const wrappedLogout = async (...args) => {
            if (this.isLiveBroadcasting) {
              try {
                await this.stopLiveBoardBroadcast({ silent: true, reason: 'logout' });
              } catch (_) { }
            }
            return await origLogout.apply(this, args);
          };
          wrappedLogout._liveBoardLogoutWrapped = true;
          this[fnName] = wrappedLogout;
        }
      }

      for (const themeFn of ['setCanvasTheme', 'applyCanvasTheme']) {
        const origThemeFn = this[themeFn];
        if (typeof origThemeFn === 'function' && !origThemeFn._liveThemeWrapped) {
          const wrappedTheme = (...args) => {
            const r = origThemeFn.apply(this, args);
            this._syncLivePillBoardThemeAttr();
            return r;
          };
          wrappedTheme._liveThemeWrapped = true;
          this[themeFn] = wrappedTheme;
        }
      }
      if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.body && !this._liveThemeObserver) {
        this._liveThemeObserver = new MutationObserver(() => {
          this._syncLivePillBoardThemeAttr();
        });
        this._liveThemeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      }
    }

    _syncLivePillBoardThemeAttr() {
      if (typeof document === 'undefined') return;
      const pill = document.getElementById('liveBroadcastStatusPill');
      if (!pill) return;
      const rawTheme = String(this.currentThemeKey || this.boardBgTheme || '').trim().toLowerCase();
      if (rawTheme === 'chalkboard' || rawTheme === 'green') {
        pill.setAttribute('data-board-theme', 'chalkboard');
      } else {
        pill.removeAttribute('data-board-theme');
      }
    }

    _getEffectiveLiveTierForBadge() {
      const isLoggedIn = Boolean(this.cloudUser && this.cloudUser.uid);
      if (!isLoggedIn) return 'free';
      if (typeof this.getUserSubscriptionTier === 'function') {
        const t = this.getUserSubscriptionTier();
        if (t === 'premium' || t === 'pro') return t;
      } else if (this.isProUser) {
        return 'pro';
      }
      return 'free';
    }

    syncLiveBoardShareModalButtonUI() {
      if (typeof document === 'undefined') return;
      const btn = document.getElementById('btnStartLiveBoardLink');
      const lblMain = document.getElementById('lblBtnStartLiveBoardLink');
      const lblSub = document.getElementById('lblBtnStartLiveSubMeta');
      if (!btn || !lblMain || !lblSub) return;

      const icoBroadcast = btn.querySelector('.c4-live-icon-broadcast');
      const icoLink = btn.querySelector('.c4-live-icon-link');

      if (this._isCreatingLiveRoom) {
        btn.classList.add('is-generating-link');
        btn.classList.remove('is-live-active');
        lblMain.textContent = '실시간 칠판 연결 중...';
        return;
      }

      btn.classList.remove('is-generating-link');

      if (this.isLiveBroadcasting && this._liveRoomUrl) {
        btn.classList.add('is-live-active');
        if (icoBroadcast) icoBroadcast.style.display = 'none';
        if (icoLink) icoLink.style.display = '';
        lblMain.textContent = '실시간 링크 다시 복사 (중계 중)';
        lblSub.textContent = `${this._liveViewerCount}명 시청`;
        return;
      }

      btn.classList.remove('is-live-active');
      if (icoBroadcast) icoBroadcast.style.display = '';
      if (icoLink) icoLink.style.display = 'none';
      lblMain.textContent = '실시간 칠판 링크 복사';

      const tier = this._getEffectiveLiveTierForBadge();
      if (tier === 'premium') {
        lblSub.textContent = 'LIVE · 30명';
      } else if (tier === 'pro') {
        lblSub.textContent = 'LIVE · 5명';
      } else {
        lblSub.textContent = '15분 · 1명';
      }
    }

    _bindLiveBoardDomControls() {
      if (typeof document === 'undefined') return;

      const btnStart = document.getElementById('btnStartLiveBoardLink');
      if (btnStart && !btnStart._liveBound) {
        btnStart._liveBound = true;
        btnStart.addEventListener('click', (e) => {
          e.preventDefault();
          this.handleStartOrCopyLiveBoardLink();
        });
      }

      const pill = document.getElementById('liveBroadcastStatusPill');
      if (pill && !pill._liveStopLeakBound) {
        pill._liveStopLeakBound = true;
        const stopCanvasLeak = (ev) => {
          ev.stopPropagation();
        };
        pill.addEventListener('pointerdown', stopCanvasLeak);
        pill.addEventListener('mousedown', stopCanvasLeak);
        pill.addEventListener('touchstart', stopCanvasLeak, { passive: true });
      }

      const btnCopy = document.getElementById('btnLivePillCopyLink');
      if (btnCopy && !btnCopy._liveBound) {
        btnCopy._liveBound = true;
        btnCopy.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          await this._copyCurrentLiveBoardUrlWithFeedback(true);
        });
      }

      const btnStop = document.getElementById('btnLivePillStop');
      if (btnStop && !btnStop._liveBound) {
        btnStop._liveBound = true;
        btnStop.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.stopLiveBoardBroadcast({ reason: 'manual' });
        });
      }
    }

    _bindStudentLiveViewerDomControls() {
      if (typeof document === 'undefined') return;
      const hud = document.getElementById('liveStudentViewerHud');
      if (hud && !hud._liveBound) {
        hud._liveBound = true;
        const stopLeak = (ev) => ev.stopPropagation();
        hud.addEventListener('pointerdown', stopLeak);
        hud.addEventListener('mousedown', stopLeak);
        hud.addEventListener('touchstart', stopLeak, { passive: true });
      }
      const btnZoomReset = document.getElementById('btnLiveStudentZoomReset');
      if (btnZoomReset && !btnZoomReset._liveBound) {
        btnZoomReset._liveBound = true;
        btnZoomReset.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (typeof this.resetReplayViewerZoom === 'function') {
            this.resetReplayViewerZoom();
          }
        });
      }
    }

    _syncStudentLiveViewerZoomBadge(userZoom = 1.0) {
      if (!this._isStudentLiveViewerActive || typeof document === 'undefined') return;
      const z = Number(userZoom) || 1.0;
      const isZoomed = z > 1.02;
      if (document.body) {
        document.body.classList.toggle('is-live-stage-zoomed', isZoomed);
      }
      if (this._studentZoomHiDpiTimer) {
        clearTimeout(this._studentZoomHiDpiTimer);
      }
      this._studentZoomHiDpiTimer = setTimeout(() => {
        this._studentZoomHiDpiTimer = null;
        if (this._isStudentLiveViewerActive && !this._studentLiveEnded) {
          this._ensureStudentAllCardCanvasesHiDpi();
        }
      }, 160);
      const btn = document.getElementById('btnLiveStudentZoomReset');
      if (!btn) return;
      if (isZoomed) {
        btn.style.display = 'inline-flex';
        btn.textContent = `${Math.round(z * 100)}% · 100%`;
      } else {
        btn.style.display = 'none';
        btn.textContent = '100%';
      }
    }

    _ensureLiveRtdbSdkLoaded() {
      if (typeof window !== 'undefined' && window.firebase && typeof window.firebase.database === 'function') {
        return Promise.resolve(true);
      }
      if (this._liveRtdbSdkLoadPromise) {
        return this._liveRtdbSdkLoadPromise;
      }
      this._liveRtdbSdkLoadPromise = new Promise((resolve, reject) => {
        if (typeof document === 'undefined' || !document.head) {
          this._liveRtdbSdkLoadPromise = null;
          reject(new Error('DOM_NOT_AVAILABLE'));
          return;
        }
        const existing = document.querySelector('script[data-graphly-rtdb-sdk="1"]');
        if (existing) {
          if (window.firebase && typeof window.firebase.database === 'function') {
            resolve(true);
            return;
          }
          existing.remove();
        }
        const s = document.createElement('script');
        s.src = LIVE_RTDB_SDK_URL;
        s.async = true;
        s.setAttribute('data-graphly-rtdb-sdk', '1');
        const timer = setTimeout(() => {
          this._liveRtdbSdkLoadPromise = null;
          try { s.remove(); } catch (_) { }
          reject(new Error('RTDB_SDK_LOAD_TIMEOUT'));
        }, 12000);
        s.onload = () => {
          clearTimeout(timer);
          if (window.firebase && typeof window.firebase.database === 'function') {
            resolve(true);
          } else {
            this._liveRtdbSdkLoadPromise = null;
            reject(new Error('RTDB_SDK_NAMESPACE_MISSING'));
          }
        };
        s.onerror = () => {
          clearTimeout(timer);
          this._liveRtdbSdkLoadPromise = null;
          try { s.remove(); } catch (_) { }
          reject(new Error('RTDB_SDK_LOAD_ERROR'));
        };
        document.head.appendChild(s);
      });
      return this._liveRtdbSdkLoadPromise;
    }

    async _waitForFirebaseCoreNamespace(timeoutMs = 8000) {
      if (typeof window !== 'undefined' && window.firebase && typeof window.firebase.initializeApp === 'function') {
        return true;
      }
      const startMs = Date.now();
      while (Date.now() - startMs < timeoutMs) {
        await new Promise((r) => setTimeout(r, 40));
        if (typeof window !== 'undefined' && window.firebase && typeof window.firebase.initializeApp === 'function') {
          return true;
        }
      }
      return Boolean(typeof window !== 'undefined' && window.firebase);
    }

    async _getLiveRtdbInstance(requireAuth = false) {
      await this._waitForFirebaseCoreNamespace(8000);
      if (typeof this._ensureFirebaseInitialized === 'function') {
        this._ensureFirebaseInitialized();
      } else if (typeof window !== 'undefined' && window.firebase && window.firebase.apps && !window.firebase.apps.length && this._firebaseConfig) {
        window.firebase.initializeApp(this._firebaseConfig);
      }

      if (requireAuth && this._fbAuth && !this._fbAuthInitialResolved && this._fbAuthReadyPromise) {
        try {
          await Promise.race([
            this._fbAuthReadyPromise,
            new Promise((r) => setTimeout(r, 3000))
          ]);
        } catch (_) { }
      }

      await this._ensureLiveRtdbSdkLoaded();

      if (!window.firebase || !window.firebase.apps || !window.firebase.apps.length) {
        if (window.firebase && this._firebaseConfig) {
          window.firebase.initializeApp(this._firebaseConfig);
        } else {
          throw new Error('FIREBASE_APP_NOT_INITIALIZED');
        }
      }

      const rtdb = window.firebase.app().database(LIVE_RTDB_URL);
      try {
        if (typeof rtdb.goOnline === 'function') {
          rtdb.goOnline();
        }
      } catch (_) { }
      if (!this._liveServerOffsetHandler) {
        try {
          const offsetRef = rtdb.ref('.info/serverTimeOffset');
          this._liveServerOffsetRef = offsetRef;
          this._liveServerOffsetHandler = (snap) => {
            const v = snap ? Number(snap.val()) : 0;
            if (Number.isFinite(v)) {
              this._liveServerTimeOffsetMs = Math.round(v);
              this._liveHasServerOffsetSample = true;
            }
          };
          offsetRef.on('value', this._liveServerOffsetHandler);
        } catch (_) { }
      }
      this._liveActiveRtdb = rtdb;
      return rtdb;
    }

    _getLiveServerNowMs() {
      const off = Number(this._liveServerTimeOffsetMs);
      return Date.now() + (Number.isFinite(off) ? Math.round(off) : 0);
    }

    _detachLiveServerOffsetListener() {
      if (this._liveServerOffsetRef && this._liveServerOffsetHandler) {
        try { this._liveServerOffsetRef.off('value', this._liveServerOffsetHandler); } catch (_) { }
      }
      this._liveServerOffsetRef = null;
      this._liveServerOffsetHandler = null;
    }

    async _postCreateLiveBoardRoomRequest(idToken, prevRoomId = '') {
      const headers = { 'Content-Type': 'application/json' };
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }
      return await fetch(LIVE_CREATE_ROOM_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          uid: (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : '',
          prevRoomId: prevRoomId ? String(prevRoomId) : ''
        })
      });
    }

    async handleStartOrCopyLiveBoardLink() {
      if (this._isStudentLiveViewerActive) return;

      if (this.isLiveBroadcasting && this._liveRoomUrl) {
        await this._copyCurrentLiveBoardUrlWithFeedback(false);
        const modalShare = (typeof document !== 'undefined') ? document.getElementById('modalShare') : null;
        if (modalShare) modalShare.classList.remove('show');
        if (typeof this.showToast === 'function') {
          this.showToast('🔗 실시간 칠판 링크가 다시 복사되었습니다! 카톡에 붙여넣으세요', { important: true, durationMs: 2800 });
        }
        return;
      }

      if (!this.cloudUser || !this.cloudUser.uid) {
        if (typeof this.promptCloudLoginForLibrary === 'function') {
          this.promptCloudLoginForLibrary('🔒 실시간 칠판 중계는 로그인 후 이용할 수 있습니다.', { returnModal: 'share' });
        } else if (typeof this.showToast === 'function') {
          this.showToast('🔒 실시간 칠판 중계는 로그인 후 이용할 수 있습니다.', { important: true });
        }
        return;
      }

      if (this._isCreatingLiveRoom) return;
      this._isCreatingLiveRoom = true;
      this.syncLiveBoardShareModalButtonUI();

      const deferredClip = (typeof this._beginDeferredGestureClipboardWrite === 'function')
        ? this._beginDeferredGestureClipboardWrite()
        : null;

      const abortClipboardSafe = async () => {
        if (deferredClip && typeof deferredClip.abort === 'function') {
          await deferredClip.abort().catch(() => { });
        }
      };

      try {
        const [initialToken] = await Promise.all([
          (typeof this._getFirebaseIdTokenForRest === 'function')
            ? this._getFirebaseIdTokenForRest(true, false)
            : Promise.resolve(''),
          this._getLiveRtdbInstance(true)
        ]);

        let idToken = initialToken || '';
        if (!idToken && this._fbAuth && this._fbAuth.currentUser && typeof this._fbAuth.currentUser.getIdToken === 'function') {
          idToken = await this._fbAuth.currentUser.getIdToken(false).catch(() => '');
        }

        if (!idToken) {
          await abortClipboardSafe();
          this._isCreatingLiveRoom = false;
          this.syncLiveBoardShareModalButtonUI();
          if (typeof this.promptCloudLoginForLibrary === 'function') {
            this.promptCloudLoginForLibrary('🔒 실시간 칠판 중계는 로그인 후 이용할 수 있습니다.', { returnModal: 'share' });
          } else if (typeof this.showToast === 'function') {
            this.showToast('🔒 실시간 칠판 중계는 로그인 후 이용할 수 있습니다.', { important: true });
          }
          return;
        }

        let res = await this._postCreateLiveBoardRoomRequest(idToken, this._liveRoomId);
        let data = await res.json().catch(() => null);

        if (res.status === 401 && typeof this._getFirebaseIdTokenForRest === 'function') {
          const refreshedToken = await this._getFirebaseIdTokenForRest(true, true);
          if (refreshedToken) {
            idToken = refreshedToken;
            res = await this._postCreateLiveBoardRoomRequest(idToken, this._liveRoomId);
            data = await res.json().catch(() => null);
          }
        }

        if (!res.ok || !data || !data.ok || !data.roomId) {
          await abortClipboardSafe();
          this._isCreatingLiveRoom = false;
          this.syncLiveBoardShareModalButtonUI();

          const errCode = (data && data.code) ? String(data.code) : `HTTP_${res.status}`;
          if (errCode === 'AUTH_REQUIRED' || errCode === 'INVALID_AUTH_TOKEN' || errCode === 'EMAIL_NOT_VERIFIED') {
            if (typeof this.promptCloudLoginForLibrary === 'function') {
              this.promptCloudLoginForLibrary((data && data.message) || '🔒 실시간 칠판 중계는 로그인 후 이용할 수 있습니다.', { returnModal: 'share' });
            } else if (typeof this.showToast === 'function') {
              this.showToast(`⚠️ ${(data && data.message) || '실시간 칠판 중계는 로그인 후 이용할 수 있습니다.'}`, { important: true });
            }
            return;
          }

          if (errCode === 'LIVE_DAILY_LIMIT_EXCEEDED') {
            const modalShare = (typeof document !== 'undefined') ? document.getElementById('modalShare') : null;
            if (modalShare) modalShare.classList.remove('show');
            if (typeof this.showToast === 'function') {
              this.showToast(
                `👑 ${(data && data.message) || '오늘 무료 플랜 실시간 칠판 한도(1일 5회)를 모두 사용했습니다. Pro 업그레이드 시 무제한으로 중계할 수 있습니다.'}`,
                { important: true, durationMs: 4200 }
              );
            }
            if (typeof this.openProPricingModal === 'function') {
              this.openProPricingModal('pro');
            }
            return;
          }

          if (typeof this.showToast === 'function') {
            this.showToast(`⚠️ ${(data && data.message) || '실시간 칠판 방 개설에 실패했습니다. 네트워크 상태를 확인해 주세요.'}`, { important: true });
          }
          return;
        }

        const liveUrl = this.buildPublicLiveBoardShareUrl(data.roomId);
        let copied = false;
        if (deferredClip && typeof deferredClip.complete === 'function') {
          copied = await deferredClip.complete(liveUrl).catch(() => false);
        }
        if (!copied && typeof this._copyTextToClipboardReliable === 'function') {
          copied = await this._copyTextToClipboardReliable(liveUrl).catch(() => false);
        }

        await this._activateHostLiveBroadcastSession(data, liveUrl);

        this._isCreatingLiveRoom = false;
        this.syncLiveBoardShareModalButtonUI();

        const modalShare = (typeof document !== 'undefined') ? document.getElementById('modalShare') : null;
        if (modalShare) modalShare.classList.remove('show');

        if (typeof this.showToast === 'function') {
          this.showToast(
            copied
              ? '📡 실시간 칠판 링크가 복사되었습니다! 카톡에 붙여넣으세요'
              : '📡 실시간 칠판 중계가 시작되었습니다! 상단 [🔗] 버튼을 눌러 링크를 복사하세요',
            { important: true, durationMs: 3200 }
          );
        }
      } catch (err) {
        await abortClipboardSafe();
        this._isCreatingLiveRoom = false;
        this.syncLiveBoardShareModalButtonUI();
        console.error('[LiveBoard] handleStartOrCopyLiveBoardLink failed:', err);
        if (typeof this.showToast === 'function') {
          this.showToast('⚠️ 실시간 칠판 연결에 실패했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.', { important: true });
        }
      }
    }

    async _copyCurrentLiveBoardUrlWithFeedback(flashPillBtn = true) {
      if (!this._liveRoomUrl) return false;
      let copied = false;
      if (typeof this._copyTextToClipboardReliable === 'function') {
        copied = await this._copyTextToClipboardReliable(this._liveRoomUrl).catch(() => false);
      } else if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        copied = await navigator.clipboard.writeText(this._liveRoomUrl).then(() => true, () => false);
      }

      if (flashPillBtn && typeof document !== 'undefined') {
        const btnCopy = document.getElementById('btnLivePillCopyLink');
        if (btnCopy) {
          const icoLink = btnCopy.querySelector('.live-pill-ico-link');
          const icoCheck = btnCopy.querySelector('.live-pill-ico-check');
          btnCopy.classList.add('is-copied');
          if (icoLink) icoLink.style.display = 'none';
          if (icoCheck) icoCheck.style.display = '';
          if (this._liveCopyBtnResetTimer) clearTimeout(this._liveCopyBtnResetTimer);
          this._liveCopyBtnResetTimer = setTimeout(() => {
            this._liveCopyBtnResetTimer = null;
            btnCopy.classList.remove('is-copied');
            if (icoLink) icoLink.style.display = '';
            if (icoCheck) icoCheck.style.display = 'none';
          }, 1400);
        }
        if (copied && typeof this.showToast === 'function') {
          this.showToast('🔗 실시간 칠판 링크가 복사되었습니다! 카톡에 붙여넣으세요', { important: true, durationMs: 2400 });
        }
      }
      return copied;
    }

    async _activateHostLiveBroadcastSession(roomMeta, liveUrl) {
      this._teardownHostLiveListenersOnly();
      this._stopHostLiveStreamLoops();

      const rtdb = await this._getLiveRtdbInstance(true);
      const roomId = String(roomMeta.roomId || '').trim();
      const localNowMs = Date.now();
      if (!this._liveHasServerOffsetSample && Number(roomMeta.createdAt) > 0) {
        this._liveServerTimeOffsetMs = Math.round(Number(roomMeta.createdAt) - localNowMs);
      }
      const serverNowMs = Number(roomMeta.createdAt) || this._getLiveServerNowMs();

      this.isLiveBroadcasting = true;
      this._liveRoomId = roomId;
      this._liveRoomUrl = liveUrl;
      this._liveRoomTier = (roomMeta.tier === 'premium' || roomMeta.tier === 'pro') ? roomMeta.tier : 'free';
      this._liveMaxViewers = Math.max(1, Number(roomMeta.maxViewers) || 1);
      this._liveCreatedAtMs = serverNowMs;
      this._liveExpireAtMs = Number(roomMeta.expireAt) || (serverNowMs + 15 * 60 * 1000);
      this._liveViewerCount = 0;
      this._livePresenceRawMap = null;
      this._liveLastHostInputAtMs = localNowMs;
      this._liveIdleWarnShown = false;
      this._liveFreeExpiryWarnShown = false;
      this._liveExtendInFlight = false;
      this._liveLastExtendAttemptAtMs = 0;
      this._liveIsRtdbReconnecting = false;
      this._liveHasEverConnectedRtdb = false;
      this._liveHadSocketDisconnect = false;
      this._hostInScreenAnnotatePause = Boolean(this.isScreenAnnotateMode);
      this._hostSaLastActivitySig = '';
      this._installDesktopScreenAnnotateBridgeHooks();

      const roomRef = rtdb.ref(`live_rooms/${roomId}`);
      const presenceRef = rtdb.ref(`live_presence/${roomId}`);
      const connectedRef = rtdb.ref('.info/connected');

      this._liveRoomRef = roomRef;
      this._livePresenceRef = presenceRef;
      this._liveConnectedRef = connectedRef;

      const armHostOnDisconnectCleanups = () => {
        try { presenceRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
        try { roomRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
      };
      armHostOnDisconnectCleanups();

      this._startHostLiveStreamLoops();
      this._pushHostFullLiveSnapshot('room_start').catch(() => { });

      // 실시간 시청자 슬롯(0 ~ maxViewers-1) 카운트 구독
      this._livePresenceHandler = (snap) => {
        if (!this.isLiveBroadcasting || this._liveRoomId !== roomId) return;
        this._livePresenceRawMap = snap && snap.exists() ? (snap.val() || null) : null;
        this._recomputeActiveLiveViewerCount();
      };
      presenceRef.on('value', this._livePresenceHandler);

      // 와이파이 순단 감지 (.info/connected) 및 재연결 자동 복구
      this._liveConnectedHandler = (snap) => {
        if (!this.isLiveBroadcasting || this._liveRoomId !== roomId) return;
        const isConnected = Boolean(snap && snap.val() === true);
        if (isConnected) {
          const shouldRecover = this._liveHasEverConnectedRtdb && (this._liveHadSocketDisconnect || this._liveIsRtdbReconnecting);
          this._liveHasEverConnectedRtdb = true;
          this._liveHadSocketDisconnect = false;
          if (this._liveReconnectDebounceTimer) {
            clearTimeout(this._liveReconnectDebounceTimer);
            this._liveReconnectDebounceTimer = null;
          }
          if (this._liveIsRtdbReconnecting) {
            this._liveIsRtdbReconnecting = false;
            this._refreshLiveStatusPillDOM();
          }
          if (shouldRecover) {
            this._handleHostLiveRtdbReconnected(roomId, roomRef, presenceRef);
          } else {
            armHostOnDisconnectCleanups();
          }
        } else if (this._liveHasEverConnectedRtdb) {
          this._liveHadSocketDisconnect = true;
          if (!this._liveReconnectDebounceTimer && !this._liveIsRtdbReconnecting) {
            const delay = (typeof navigator !== 'undefined' && navigator.onLine === false)
              ? 0
              : LIVE_RECONNECT_BADGE_DELAY_MS;
            this._liveReconnectDebounceTimer = setTimeout(() => {
              this._liveReconnectDebounceTimer = null;
              if (!this.isLiveBroadcasting || this._liveRoomId !== roomId || !this._liveHadSocketDisconnect) return;
              this._liveIsRtdbReconnecting = true;
              this._refreshLiveStatusPillDOM();
            }, delay);
          }
        }
      };
      connectedRef.on('value', this._liveConnectedHandler);

      this._attachHostLiveSafetyTrackers();
      this._syncLivePillBoardThemeAttr();
      this._refreshLiveStatusPillDOM();
    }

    async _handleHostLiveRtdbReconnected(roomId, roomRef, presenceRef) {
      if (!this.isLiveBroadcasting || this._liveRoomId !== roomId) return;
      try {
        const metaSnap = await roomRef.child('meta').once('value');
        const meta = metaSnap && metaSnap.exists() ? (metaSnap.val() || null) : null;
        if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= this._getLiveServerNowMs()) {
          await this.stopLiveBoardBroadcast({ silent: true, skipRemoteRemove: true, reason: 'expired_during_disconnect' });
          if (typeof this.showToast === 'function') {
            this.showToast('⚠️ 네트워크 연결이 오래 끊겨 실시간 중계가 안전하게 종료되었습니다. 다시 링크를 복사해 주세요.', { important: true, durationMs: 4200 });
          }
          return;
        }
        try { presenceRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
        try { roomRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
        await this._pushHostFullLiveSnapshot('rtdb_reconnected');
      } catch (_) { }
    }

    _recomputeActiveLiveViewerCount() {
      const prevCount = this._liveViewerCount || 0;
      const raw = this._livePresenceRawMap;
      let count = 0;
      if (raw && typeof raw === 'object') {
        const nowMs = this._getLiveServerNowMs();
        const maxSlots = Math.max(1, Number(this._liveMaxViewers) || 1);
        for (let slot = 0; slot < maxSlots; slot++) {
          const entry = raw[slot] || raw[String(slot)];
          if (!entry || typeof entry !== 'object' || !entry.sessionId) continue;
          const lastSeen = Number(entry.lastSeenAt) || Number(entry.joinedAt) || 0;
          if (lastSeen > 0 && (nowMs - lastSeen) <= LIVE_PRESENCE_ACTIVE_WINDOW_MS) {
            count++;
          }
        }
      }
      if (this._liveViewerCount !== count) {
        this._liveViewerCount = count;
        this._refreshLiveStatusPillDOM();
        this.syncLiveBoardShareModalButtonUI();
        // 💰 [서버비 방어 ①]: 시청자 0명 유휴 대기 중이었다가 첫 시청자(0 ➔ 1명+)가 입장하는 즉시 최신 칠판 전체 동기화!
        if (prevCount === 0 && count > 0 && this.isLiveBroadcasting) {
          this._pushHostFullLiveSnapshot('first_viewer_joined').catch(() => { });
        }
      } else {
        this._refreshLiveStatusPillDOM();
      }
    }

    _formatLiveCountdownMmSs(remainMs) {
      const totalSec = Math.max(0, Math.ceil(remainMs / 1000));
      const mm = Math.floor(totalSec / 60);
      const ss = totalSec % 60;
      return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    }

    _refreshLiveStatusPillDOM() {
      if (typeof document === 'undefined') return;
      const pill = document.getElementById('liveBroadcastStatusPill');
      if (!pill) return;

      if (!this.isLiveBroadcasting) {
        pill.classList.remove('is-active', 'is-reconnecting', 'is-screen-paused');
        pill.style.display = 'none';
        return;
      }

      pill.style.display = 'inline-flex';
      pill.classList.add('is-active');
      pill.classList.toggle('is-reconnecting', Boolean(this._liveIsRtdbReconnecting));
      pill.classList.toggle('is-screen-paused', Boolean(this._hostInScreenAnnotatePause && !this._liveIsRtdbReconnecting));
      this._syncLivePillBoardThemeAttr();

      const lblBadge = document.getElementById('lblLivePillBadge');
      const lblViewers = document.getElementById('lblLivePillViewers');
      const lblTimer = document.getElementById('lblLivePillTimer');

      if (lblBadge) {
        lblBadge.textContent = this._liveIsRtdbReconnecting
          ? '재연결 중...'
          : (this._hostInScreenAnnotatePause ? '일시 대기' : 'LIVE');
      }
      if (lblViewers) {
        lblViewers.textContent = `${this._liveViewerCount}명 시청`;
      }

      if (lblTimer) {
        if (this._liveRoomTier === 'free' && this._liveExpireAtMs > 0) {
          const remMs = Math.max(0, this._liveExpireAtMs - this._getLiveServerNowMs());
          lblTimer.style.display = 'inline-flex';
          lblTimer.textContent = this._formatLiveCountdownMmSs(remMs);
          lblTimer.classList.toggle('is-expiring-soon', remMs <= 60000);
        } else {
          lblTimer.style.display = 'none';
          lblTimer.classList.remove('is-expiring-soon');
        }
      }
    }

    _attachHostLiveSafetyTrackers() {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;

      this._liveActivityTrackerBound = () => {
        this._liveLastHostInputAtMs = Date.now();
        this._liveIdleWarnShown = false;
      };
      window.addEventListener('pointerdown', this._liveActivityTrackerBound, { capture: true, passive: true });
      window.addEventListener('keydown', this._liveActivityTrackerBound, { capture: true, passive: true });
      window.addEventListener('wheel', this._liveActivityTrackerBound, { capture: true, passive: true });
      window.addEventListener('touchstart', this._liveActivityTrackerBound, { capture: true, passive: true });

      const resumeHostOnWakeOrOnline = () => {
        if (!this.isLiveBroadcasting || !this._liveRoomId || !this._liveRoomRef) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        const nowWakeMs = Date.now();
        if (nowWakeMs - (this._hostLastForegroundResumeAtMs || 0) < 1200) return;
        this._hostLastForegroundResumeAtMs = nowWakeMs;
        if (this._liveActiveRtdb && typeof this._liveActiveRtdb.goOnline === 'function') {
          try { this._liveActiveRtdb.goOnline(); } catch (_) { }
        }
        this._pollHostDesktopScreenAnnotateState();
        if (!this._hostInScreenAnnotatePause && (this._liveViewerCount || 0) > 0 && !this._liveIsRtdbReconnecting) {
          this._pushHostFullLiveSnapshot('host_foreground_resume').catch(() => { });
        }
      };
      this._liveVisibilityResumeBound = () => {
        if (!document.hidden) resumeHostOnWakeOrOnline();
      };
      this._liveOnlineResumeBound = () => resumeHostOnWakeOrOnline();
      document.addEventListener('visibilitychange', this._liveVisibilityResumeBound);
      window.addEventListener('pageshow', this._liveOnlineResumeBound);
      window.addEventListener('online', this._liveOnlineResumeBound);

      this._liveHostResizeFlushBound = () => {
        if (!this.isLiveBroadcasting || !this._liveRoomRef || this._hostInScreenAnnotatePause) return;
        if (this._liveHostResizeTimer) {
          clearTimeout(this._liveHostResizeTimer);
        }
        this._liveHostResizeTimer = setTimeout(() => {
          this._liveHostResizeTimer = null;
          if (!this.isLiveBroadcasting || !this._liveRoomRef || this._hostInScreenAnnotatePause) return;
          requestAnimationFrame(() => {
            if (!this.isLiveBroadcasting || !this._liveRoomRef || this._hostInScreenAnnotatePause) return;
            this._hostLastSentDynKfAtMs = 0;
            this._tickHostLiveBroadcaster();
          });
        }, 65);
      };
      window.addEventListener('resize', this._liveHostResizeFlushBound);
      if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
        window.visualViewport.addEventListener('resize', this._liveHostResizeFlushBound);
      }

      this._liveUnloadCleanupBound = () => {
        if (!this.isLiveBroadcasting) return;
        const pRef = this._livePresenceRef;
        const rRef = this._liveRoomRef;
        try { if (pRef) pRef.remove(); } catch (_) { }
        try { if (rRef) rRef.remove(); } catch (_) { }
      };
      window.addEventListener('pagehide', this._liveUnloadCleanupBound);
      window.addEventListener('beforeunload', this._liveUnloadCleanupBound);

      let tickCounter = 0;
      this._liveSessionTickTimer = setInterval(() => {
        if (!this.isLiveBroadcasting) return;
        tickCounter++;
        const nowMs = Date.now();
        const serverNowMs = this._getLiveServerNowMs();

        this._installDesktopScreenAnnotateBridgeHooks();
        if (tickCounter % 2 === 0 || Boolean(this.isScreenAnnotateMode) !== Boolean(this._hostInScreenAnnotatePause)) {
          this._pollHostDesktopScreenAnnotateState();
        }

        if (this._liveRoomTier === 'free' && this._liveExpireAtMs > 0) {
          const remainMs = this._liveExpireAtMs - serverNowMs;
          if (remainMs <= 0) {
            this.stopLiveBoardBroadcast({ silent: true, reason: 'free_time_limit' });
            if (typeof this.showToast === 'function') {
              this.showToast('⏰ 무료 실시간 칠판 중계 시간(15분)이 종료되었습니다. Pro 업그레이드 시 시간 무제한으로 중계할 수 있습니다.', { important: true, durationMs: 4500 });
            }
            return;
          }
          if (remainMs <= 60000 && !this._liveFreeExpiryWarnShown) {
            this._liveFreeExpiryWarnShown = true;
            if (typeof this.showToast === 'function') {
              this.showToast('⚠️ 무료 실시간 칠판 중계 종료 1분 전입니다. (Pro 업그레이드 시 시간 무제한)', { important: true, durationMs: 4500 });
            }
          }
        } else if ((this._liveRoomTier === 'pro' || this._liveRoomTier === 'premium') && this._liveExpireAtMs > 0) {
          const remainTicketMs = this._liveExpireAtMs - serverNowMs;
          if (
            remainTicketMs <= LIVE_PRO_AUTO_EXTEND_THRESHOLD_MS &&
            !this._liveExtendInFlight &&
            (nowMs - this._liveLastExtendAttemptAtMs >= 60000)
          ) {
            this._extendActiveLiveBoardRoomTicket().catch(() => { });
          }
        }

        const idleMs = nowMs - (this._liveLastHostInputAtMs || nowMs);
        if (idleMs >= LIVE_IDLE_AUTO_STOP_MS) {
          this.stopLiveBoardBroadcast({ silent: true, reason: 'idle_timeout' });
          if (typeof this.showToast === 'function') {
            this.showToast('⏹️ 25분 동안 조작이 없어 실시간 칠판 중계가 안전하게 자동 종료되었습니다.', { important: true, durationMs: 4200 });
          }
          return;
        }
        if (idleMs >= LIVE_IDLE_WARN_MS && !this._liveIdleWarnShown) {
          this._liveIdleWarnShown = true;
          if (typeof this.showToast === 'function') {
            this.showToast('⚠️ 24분 동안 조작이 없어 1분 뒤 실시간 칠판 중계가 자동 종료됩니다.', { important: true, durationMs: 4500 });
          }
        }

        if (tickCounter % 5 === 0) {
          this._recomputeActiveLiveViewerCount();
        } else {
          this._refreshLiveStatusPillDOM();
        }
      }, 1000);
    }

    async _extendActiveLiveBoardRoomTicket() {
      if (!this.isLiveBroadcasting || !this._liveRoomId || this._liveExtendInFlight) return;
      this._liveExtendInFlight = true;
      this._liveLastExtendAttemptAtMs = Date.now();
      const targetRoomId = this._liveRoomId;
      try {
        let idToken = (typeof this._getFirebaseIdTokenForRest === 'function')
          ? await this._getFirebaseIdTokenForRest(false, false)
          : '';
        if (!idToken && typeof this._getFirebaseIdTokenForRest === 'function') {
          idToken = await this._getFirebaseIdTokenForRest(false, true);
        }
        if (!idToken) return;

        const postExtend = (token) => fetch(LIVE_EXTEND_ROOM_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            roomId: targetRoomId,
            uid: (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : ''
          })
        });

        let res = await postExtend(idToken);
        if (res.status === 401 && typeof this._getFirebaseIdTokenForRest === 'function') {
          const refreshed = await this._getFirebaseIdTokenForRest(false, true);
          if (refreshed) {
            idToken = refreshed;
            res = await postExtend(idToken);
          }
        }
        const data = await res.json().catch(() => null);
        if (res.ok && data && data.ok && this.isLiveBroadcasting && this._liveRoomId === targetRoomId) {
          if (Number(data.expireAt) > 0) {
            this._liveExpireAtMs = Number(data.expireAt);
          }
          if (Number(data.maxViewers) > 0) {
            this._liveMaxViewers = Number(data.maxViewers);
          }
        }
      } catch (_) {
      } finally {
        this._liveExtendInFlight = false;
      }
    }

    _teardownHostLiveListenersOnly() {
      if (this._liveSessionTickTimer) {
        clearInterval(this._liveSessionTickTimer);
        this._liveSessionTickTimer = null;
      }
      if (this._liveReconnectDebounceTimer) {
        clearTimeout(this._liveReconnectDebounceTimer);
        this._liveReconnectDebounceTimer = null;
      }
      if (this._livePresenceRef && this._livePresenceHandler) {
        try { this._livePresenceRef.off('value', this._livePresenceHandler); } catch (_) { }
      }
      if (this._liveConnectedRef && this._liveConnectedHandler) {
        try { this._liveConnectedRef.off('value', this._liveConnectedHandler); } catch (_) { }
      }
      this._livePresenceHandler = null;
      this._liveConnectedHandler = null;

      if (typeof window !== 'undefined') {
        if (this._liveActivityTrackerBound) {
          window.removeEventListener('pointerdown', this._liveActivityTrackerBound, { capture: true });
          window.removeEventListener('keydown', this._liveActivityTrackerBound, { capture: true });
          window.removeEventListener('wheel', this._liveActivityTrackerBound, { capture: true });
          window.removeEventListener('touchstart', this._liveActivityTrackerBound, { capture: true });
          this._liveActivityTrackerBound = null;
        }
        if (this._liveOnlineResumeBound) {
          window.removeEventListener('pageshow', this._liveOnlineResumeBound);
          window.removeEventListener('online', this._liveOnlineResumeBound);
          this._liveOnlineResumeBound = null;
        }
        if (this._liveHostResizeTimer) {
          clearTimeout(this._liveHostResizeTimer);
          this._liveHostResizeTimer = null;
        }
        if (this._liveHostResizeFlushBound) {
          window.removeEventListener('resize', this._liveHostResizeFlushBound);
          if (window.visualViewport && typeof window.visualViewport.removeEventListener === 'function') {
            window.visualViewport.removeEventListener('resize', this._liveHostResizeFlushBound);
          }
          this._liveHostResizeFlushBound = null;
        }
        if (this._liveUnloadCleanupBound) {
          window.removeEventListener('pagehide', this._liveUnloadCleanupBound);
          window.removeEventListener('beforeunload', this._liveUnloadCleanupBound);
          this._liveUnloadCleanupBound = null;
        }
      }
      if (typeof document !== 'undefined' && this._liveVisibilityResumeBound) {
        document.removeEventListener('visibilitychange', this._liveVisibilityResumeBound);
        this._liveVisibilityResumeBound = null;
      }
    }

    async stopLiveBoardBroadcast(options = null) {
      const opts = (options && typeof options === 'object') ? options : {};
      const wasActive = Boolean(this.isLiveBroadcasting);
      const roomRef = this._liveRoomRef;
      const presenceRef = this._livePresenceRef;

      this.isLiveBroadcasting = false;
      this._liveRoomId = '';
      this._liveRoomUrl = '';
      this._liveViewerCount = 0;
      this._livePresenceRawMap = null;
      this._liveExpireAtMs = 0;
      this._liveIsRtdbReconnecting = false;
      this._liveHasEverConnectedRtdb = false;
      this._liveHadSocketDisconnect = false;
      this._hostInScreenAnnotatePause = false;
      this._hostSaLastActivitySig = '';
      this._liveRoomRef = null;
      this._livePresenceRef = null;
      this._liveConnectedRef = null;

      if (!this.isAudioRecording && this._activeRecLassoOp) {
        this._activeRecLassoOp = null;
      }

      this._teardownHostLiveListenersOnly();
      this._stopHostLiveStreamLoops();

      this._refreshLiveStatusPillDOM();
      this.syncLiveBoardShareModalButtonUI();

      if (!opts.skipRemoteRemove && (presenceRef || roomRef)) {
        try {
          if (presenceRef) {
            try { await presenceRef.onDisconnect().cancel(); } catch (_) { }
            await presenceRef.remove();
          }
          if (roomRef) {
            try { await roomRef.onDisconnect().cancel(); } catch (_) { }
            await roomRef.remove();
          }
        } catch (err) {
          console.warn('[LiveBoard] remote room cleanup warning:', err);
        }
      }

      if (
        !this.isLiveBroadcasting &&
        !this._isCreatingLiveRoom &&
        !this._isStudentLiveViewerActive &&
        this._liveActiveRtdb &&
        typeof this._liveActiveRtdb.goOffline === 'function'
      ) {
        this._detachLiveServerOffsetListener();
        try { this._liveActiveRtdb.goOffline(); } catch (_) { }
      }

      if (wasActive && !opts.silent && typeof this.showToast === 'function') {
        this.showToast('⏹️ 실시간 칠판 중계가 종료되었습니다.', { important: true, durationMs: 2200 });
      }
    }

    // =========================================================================
    // 📡 [Part A]: 선생님 타임라인 실시간 벡터 송신 엔진 (Host Broadcaster)
    //   - 1:1 첨삭 최적화 30~33Hz 고밀도 타임스탬프 스트림 + 96점 슬라이딩 윈도우 + O(1) 키맵 증분 커밋
    // =========================================================================

    _getHostLiveClockMs() {
      const origin = this._hostClockOriginPerfMs || 0;
      return Math.max(0, Math.round(nowPerfMs() - origin));
    }

    _getHostAdaptiveCadence() {
      const vc = Math.max(0, Number(this._liveViewerCount) || 0);
      if (vc <= 2) {
        // 🎯 1:1 첨삭 & 소수 클리닉 최우선 초실감 모드 (~33Hz 스트림 + 수신 135ms 지터 버퍼 60fps 재생)
        return { strokeMs: 30, cursorMs: 32, hoverMs: 36, hoverMinDist: 0.6, dynKfMs: 36 };
      }
      if (vc <= 9) {
        return { strokeMs: 48, cursorMs: 52, hoverMs: 70, hoverMinDist: 2.0, dynKfMs: 60 };
      }
      return { strokeMs: 72, cursorMs: 78, hoverMs: 160, hoverMinDist: 8.0, dynKfMs: 92 };
    }

    _getCurrentHostSlideIdentity() {
      const hasPlaylist = Boolean(this.isLessonPlaylistActive && Array.isArray(this.lessonPlaylistSlides) && this.lessonPlaylistSlides.length > 0);
      const idx = hasPlaylist
        ? Math.max(0, Math.min(this.lessonPlaylistSlides.length - 1, Number(this.lessonPlaylistIndex) || 0))
        : 0;
      const curSlide = hasPlaylist ? (this.lessonPlaylistSlides[idx] || null) : null;
      const epoch = Number(this._hostWorkspaceMutationEpoch) || 0;
      const rawUid = String((curSlide && curSlide.slideUid) || `sl_${idx}_e${epoch}`).slice(0, 96);
      const activePdf = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      const pdfPageTag = activePdf
        ? `pdf_${activePdf.pdfDocUid || ''}_${activePdf.pdfSourcePageNum || activePdf.pageNum || 1}`
        : 'nopdf';
      return {
        slideUid: rawUid,
        slideSig: `${epoch}|${hasPlaylist ? this.lessonPlaylistSlides.length : 1}|${idx}|${rawUid}|${pdfPageTag}`
      };
    }

    _computeCurrentHostCardTopologySig(kf) {
      if (!kf || typeof kf !== 'object') return '';
      const probImgW = (this.problemCardImage && this.problemCardImage.width) || 0;
      const probImgH = (this.problemCardImage && this.problemCardImage.height) || 0;
      const probUrlTail = kf.probCardVisible
        ? String((this.problemCardData && this.problemCardData.imgUrl) || '').slice(-48)
        : '';
      const probTag = kf.probCardVisible ? `P:${kf.probCardUid || 'prob_primary'}:${probImgW}x${probImgH}:${probUrlTail}` : 'P:0';

      const graphUrlTail = kf.graphCardVisible
        ? String((this.graphCardData && (this.graphCardData.dataUrl || this.graphCardData.imgUrl)) || '').slice(-36)
        : '';
      const graphTag = kf.graphCardVisible ? `G:${kf.graphCardUid || 'graph_primary'}:${graphUrlTail}` : 'G:0';

      const epUids = Array.isArray(this.extraProblemCards)
        ? this.extraProblemCards.map((c, idx) => {
          if (!c || !c.el) return '';
          const uid = c.cardUid || c.el._cardUid || `ep_${idx}`;
          const sw = (c.sourceCanvas && c.sourceCanvas.width) || 0;
          const im = c.el.querySelector('.problem-card-img');
          const uTail = String(c.dataUrl || (im && im.getAttribute('src') ? im.src : '') || '').slice(-36);
          return `${uid}:${sw}:${uTail}`;
        }).join(',')
        : (Array.isArray(kf.extraProbStates) ? kf.extraProbStates.map((s) => (s && s.uid) || '').join(',') : '');

      const egUids = Array.isArray(kf.extraGraphStates)
        ? kf.extraGraphStates.map((s) => (s && s.uid) || '').join(',')
        : '';
      const pdfTag = kf.pdfBoardLayout ? `PDF:${kf.pdfBoardLayout.pageNum || 1}` : 'PDF:0';
      return `${probTag}|${graphTag}|EP:${epUids}|EG:${egUids}|${pdfTag}`;
    }

    _startHostLiveStreamLoops() {
      this._stopHostLiveStreamLoops();

      this._hostClockOriginPerfMs = nowPerfMs();
      this._hostUploadedAssetHashes = new Set();
      this._hostRawUrlToAssetHash = new Map();
      this._hostPdfCanvasWeakCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
      this._hostStrokeKeySeq = 0;
      this._hostLiveStrokeUidSeq = 0;
      this._hostSnapshotSeq = 0;
      this._hostFullSyncSeq = 0;
      this._hostStreamSeq = 0;
      this._hostCommittedSigs = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._hostBaseKfFieldJson = new Map();
      this._hostDirtyDynKfState = null;
      this._hostLastLiveStrokeSig = '';
      this._hostHadLiveStrokeOnWire = false;
      this._hostLastCursorSig = '';
      this._hostLastCursorPos = { x: -9999, y: -9999 };
      this._hostLastImmediateCursorStateSig = '';
      this._hostLastImmediateCursorPerfMs = 0;
      this._hostLastHiddenToolsJson = '';
      this._hostLastCardTopologySig = '';
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';

      const idInfo = this._getCurrentHostSlideIdentity();
      this._hostActiveSlideUid = idInfo.slideUid;
      this._hostActiveSlideSig = idInfo.slideSig;

      if (typeof window !== 'undefined') {
        const handlePtr = (ev, phase) => {
          this._classifyHostLivePointerEvent(ev, phase);
          this._flushHostSemanticCursorImmediateIfNeeded(phase);
        };

        this._hostPointerMoveBound = (ev) => handlePtr(ev, 'move');
        this._hostPointerDownBound = (ev) => handlePtr(ev, 'down');
        this._hostPointerUpBound = (ev) => {
          handlePtr(ev, 'up');
          if (ev && ev.pointerType === 'touch') {
            this._hostPointerState.inside = false;
            this._hostPointerState.hidden = true;
          }
        };
        this._hostPointerLeaveBound = () => {
          this._hostPointerState.inside = false;
          this._hostPointerState.down = false;
          this._hostPointerState.hidden = true;
          this._hostPointerState.uiBtnKey = '';
          this._flushHostSemanticCursorImmediateIfNeeded('leave');
        };

        this._hostUiInteractBound = (ev) => {
          if (!this.isLiveBroadcasting || (this._liveViewerCount || 0) <= 0 || this._hostInScreenAnnotatePause) return;
          if (this.isDrawingInk || this._isDrawingCardInk || this.currentMainLaserStroke) return;
          const tEl = ev && ev.target;
          if (tEl && typeof tEl.closest === 'function' && tEl.closest('#liveBroadcastStatusPill, .pdf-modal-backdrop, #modalPdfViewer, #graphlyDesktopTitlebar')) {
            return;
          }
          const flushUiDelta = () => {
            if (!this.isLiveBroadcasting || (this._liveViewerCount || 0) <= 0 || this._hostInScreenAnnotatePause || this._hostFullSnapshotInFlight) return;
            const curId = this._getCurrentHostSlideIdentity();
            if (curId.slideSig !== this._hostActiveSlideSig) return;
            const nowClock = this._getHostLiveClockMs();
            const act = this._detectHostActiveUncommittedStroke();
            if (!this._isHostActivelyTransformingCommittedStrokes()) {
              this._syncHostCommittedInksIncremental(act, nowClock);
            }
            this._hostLastSentDynKfAtMs = nowClock;
            this._sampleAndPushHostDynKeyframeDelta(curId.slideUid, nowClock);
          };
          if (this._hostPostUiTimer0) clearTimeout(this._hostPostUiTimer0);
          if (this._hostPostUiTimer40) clearTimeout(this._hostPostUiTimer40);
          this._hostPostUiTimer0 = setTimeout(() => {
            this._hostPostUiTimer0 = null;
            flushUiDelta();
          }, 0);
          this._hostPostUiTimer40 = setTimeout(() => {
            this._hostPostUiTimer40 = null;
            flushUiDelta();
          }, 40);
        };

        this._hostDrawerScrollBound = (ev) => {
          if (!this.isLiveBroadcasting || (this._liveViewerCount || 0) <= 0 || this._hostInScreenAnnotatePause) return;
          const tEl = ev && ev.target;
          if (tEl && typeof tEl.closest === 'function' && tEl.closest('#railDrawer')) {
            const nowClock = this._getHostLiveClockMs();
            if (nowClock - this._hostLastSentDynKfAtMs >= 32) {
              const curId = this._getCurrentHostSlideIdentity();
              if (curId.slideSig === this._hostActiveSlideSig) {
                this._hostLastSentDynKfAtMs = nowClock;
                this._sampleAndPushHostDynKeyframeDelta(curId.slideUid, nowClock);
              }
            }
          }
        };

        window.addEventListener('pointermove', this._hostPointerMoveBound, { capture: true, passive: true });
        window.addEventListener('pointerdown', this._hostPointerDownBound, { capture: true, passive: true });
        window.addEventListener('pointerup', this._hostPointerUpBound, { capture: true, passive: true });
        window.addEventListener('pointercancel', this._hostPointerUpBound, { capture: true, passive: true });
        window.addEventListener('pointerup', this._hostUiInteractBound, { capture: true, passive: true });
        window.addEventListener('click', this._hostUiInteractBound, { capture: true, passive: true });
        if (typeof document !== 'undefined') {
          document.addEventListener('pointerleave', this._hostPointerLeaveBound, { passive: true });
          document.addEventListener('scroll', this._hostDrawerScrollBound, { capture: true, passive: true });
        }
      }

      // 16ms(60Hz) 경량 관측 루프 (패킷 송출은 30~160ms 적응형 게이트 적용)
      this._hostLiveLoopTimer = setInterval(() => {
        this._tickHostLiveBroadcaster();
      }, 16);
    }

    _stopHostLiveStreamLoops() {
      if (this._hostLiveLoopTimer) {
        clearInterval(this._hostLiveLoopTimer);
        this._hostLiveLoopTimer = null;
      }
      if (this._hostSlideSwitchDebounceTimer) {
        clearTimeout(this._hostSlideSwitchDebounceTimer);
        this._hostSlideSwitchDebounceTimer = null;
      }
      if (this._hostDynKfCommitIdleTimer) {
        clearTimeout(this._hostDynKfCommitIdleTimer);
        this._hostDynKfCommitIdleTimer = null;
      }
      if (this._hostPostUiTimer0) {
        clearTimeout(this._hostPostUiTimer0);
        this._hostPostUiTimer0 = null;
      }
      if (this._hostPostUiTimer40) {
        clearTimeout(this._hostPostUiTimer40);
        this._hostPostUiTimer40 = null;
      }
      if (typeof window !== 'undefined') {
        if (this._hostPointerMoveBound) {
          window.removeEventListener('pointermove', this._hostPointerMoveBound, { capture: true });
          this._hostPointerMoveBound = null;
        }
        if (this._hostPointerDownBound) {
          window.removeEventListener('pointerdown', this._hostPointerDownBound, { capture: true });
          this._hostPointerDownBound = null;
        }
        if (this._hostPointerUpBound) {
          window.removeEventListener('pointerup', this._hostPointerUpBound, { capture: true });
          window.removeEventListener('pointercancel', this._hostPointerUpBound, { capture: true });
          this._hostPointerUpBound = null;
        }
        if (this._hostUiInteractBound) {
          window.removeEventListener('pointerup', this._hostUiInteractBound, { capture: true });
          window.removeEventListener('click', this._hostUiInteractBound, { capture: true });
          this._hostUiInteractBound = null;
        }
      }
      if (typeof document !== 'undefined') {
        if (this._hostPointerLeaveBound) {
          document.removeEventListener('pointerleave', this._hostPointerLeaveBound);
          this._hostPointerLeaveBound = null;
        }
        if (this._hostDrawerScrollBound) {
          document.removeEventListener('scroll', this._hostDrawerScrollBound, { capture: true });
          this._hostDrawerScrollBound = null;
        }
      }
      if (this._hostAssetCompressCanvas) {
        this._hostAssetCompressCanvas.width = 0;
        this._hostAssetCompressCanvas.height = 0;
        this._hostAssetCompressCanvas = null;
      }
      if (this._hostUploadedAssetHashes) this._hostUploadedAssetHashes.clear();
      if (this._hostRawUrlToAssetHash) this._hostRawUrlToAssetHash.clear();
      this._hostCommittedSigs = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._hostBaseKfFieldJson = new Map();
      this._hostDirtyDynKfState = null;
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';
    }

    _loadImageElementForCompress(dataUrl) {
      return new Promise((resolve) => {
        if (!dataUrl || typeof Image === 'undefined') {
          resolve(null);
          return;
        }
        const img = new Image();
        // blob: 및 data: URL에 crossOrigin 설정 시 일부 Safari/WebKit에서 디코딩이 지연·실패하는 문제 방어
        if (/^https?:/i.test(String(dataUrl))) {
          img.crossOrigin = 'anonymous';
        }
        const timer = setTimeout(() => resolve(null), 5000);
        img.onload = () => {
          clearTimeout(timer);
          resolve(img);
        };
        img.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
        img.src = dataUrl;
      });
    }

    _encodeSourceDrawableUnderLimit(drawable, srcW, srcH, fillWhiteBg = false) {
      if (!drawable || srcW < 2 || srcH < 2 || typeof document === 'undefined') return '';
      if (!this._hostAssetCompressCanvas) {
        this._hostAssetCompressCanvas = document.createElement('canvas');
      }
      const cv = this._hostAssetCompressCanvas;
      const ctx = cv.getContext('2d');
      if (!ctx) return '';

      const steps = [
        { maxSide: 1560, q: 0.80 },
        { maxSide: 1360, q: 0.72 },
        { maxSide: 1160, q: 0.64 },
        { maxSide: 960, q: 0.56 },
        { maxSide: 760, q: 0.48 }
      ];

      let outUrl = '';
      for (let i = 0; i < steps.length; i++) {
        const { maxSide, q } = steps[i];
        const longest = Math.max(srcW, srcH);
        const scale = longest > maxSide ? (maxSide / longest) : 1;
        const tw = Math.max(2, Math.round(srcW * scale));
        const th = Math.max(2, Math.round(srcH * scale));
        cv.width = tw;
        cv.height = th;
        ctx.save();
        if (fillWhiteBg) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, tw, th);
        } else {
          ctx.clearRect(0, 0, tw, th);
        }
        ctx.drawImage(drawable, 0, 0, tw, th);
        ctx.restore();

        outUrl = cv.toDataURL('image/webp', q);
        if (!outUrl || !outUrl.startsWith('data:image/webp')) {
          outUrl = cv.toDataURL('image/jpeg', q);
        }
        if (outUrl && outUrl.length <= LIVE_ASSET_MAX_CHARS) {
          return outUrl;
        }
      }
      return (outUrl && outUrl.length <= 318000) ? outUrl : '';
    }

    _tryResolveKnownUploadedAssetHash(source) {
      if (!source) return '';
      const fillWhiteBg = Boolean(source.fillWhiteBg);
      if (source.canvas && !source.canvas._evicted && source.canvas.width > 2 && source.canvas.height > 2) {
        const cvMetaSig = `${source.canvas.width}x${source.canvas.height}|${fillWhiteBg ? 1 : 0}`;
        if (this._hostPdfCanvasWeakCache && this._hostPdfCanvasWeakCache.has(source.canvas)) {
          const cached = this._hostPdfCanvasWeakCache.get(source.canvas);
          if (cached && cached.hash && cached.metaSig === cvMetaSig && this._hostUploadedAssetHashes.has(cached.hash)) {
            return cached.hash;
          }
        }
      }
      const rawUrl = String(source.dataUrl || '').trim();
      if (rawUrl && rawUrl !== LIVE_TRANSPARENT_1PX_GIF) {
        // 문제 카드는 fillWhiteBg:false, 문제 스탬프는 fillWhiteBg:true로 요청되더라도 이미 업로드된 동일 원본 크롭 해시가 있으면 즉시 재사용하여 0ms 무깜빡임 스탬프 전환!
        for (const bgFlag of [fillWhiteBg ? 1 : 0, fillWhiteBg ? 0 : 1]) {
          const fp = computeLiveAssetHash(`${rawUrl}|${bgFlag}`);
          if (fp && this._hostRawUrlToAssetHash.has(fp)) {
            const knownHash = this._hostRawUrlToAssetHash.get(fp);
            if (knownHash && this._hostUploadedAssetHashes.has(knownHash)) {
              return knownHash;
            }
          }
        }
      }
      return '';
    }

    async _prepareAndUploadHostLiveAsset(source) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || !source) return '';
      const roomRef = this._liveRoomRef;
      const fillWhiteBg = Boolean(source.fillWhiteBg);
      const rawUrl = String(source.dataUrl || '').trim();
      const validRawUrl = (rawUrl && rawUrl !== LIVE_TRANSPARENT_1PX_GIF) ? rawUrl : '';
      const rawUrlFingerprint = validRawUrl ? computeLiveAssetHash(`${validRawUrl}|${fillWhiteBg ? 1 : 0}`) : '';

      const registerUrlFingerprint = (hash) => {
        if (!hash || !rawUrlFingerprint) return;
        if (this._hostRawUrlToAssetHash.size >= LIVE_HOST_ASSET_HASH_CACHE_MAX) {
          const oldestKey = this._hostRawUrlToAssetHash.keys().next().value;
          if (oldestKey !== undefined) this._hostRawUrlToAssetHash.delete(oldestKey);
        }
        this._hostRawUrlToAssetHash.set(rawUrlFingerprint, hash);
      };

      let compressedUrl = '';

      // 1순위: 살아있는 원본 HTMLCanvasElement (PDF 크롭 원본 problemCardImage / extra.sourceCanvas / 스탬프 liveDrawable)
      if (source.canvas && !source.canvas._evicted && source.canvas.width > 2 && source.canvas.height > 2) {
        const cvMetaSig = `${source.canvas.width}x${source.canvas.height}|${fillWhiteBg ? 1 : 0}`;
        if (this._hostPdfCanvasWeakCache && this._hostPdfCanvasWeakCache.has(source.canvas)) {
          const cached = this._hostPdfCanvasWeakCache.get(source.canvas);
          if (cached && cached.hash && cached.metaSig === cvMetaSig) {
            if (!this._hostUploadedAssetHashes.has(cached.hash) && cached.url) {
              await roomRef.child('assets').child(cached.hash).set(cached.url);
              this._hostUploadedAssetHashes.add(cached.hash);
            }
            registerUrlFingerprint(cached.hash);
            return cached.hash;
          }
        }
        compressedUrl = this._encodeSourceDrawableUnderLimit(
          source.canvas,
          source.canvas.width,
          source.canvas.height,
          fillWhiteBg
        );
        if (compressedUrl) {
          const hash = computeLiveAssetHash(compressedUrl);
          if (this._hostPdfCanvasWeakCache) {
            this._hostPdfCanvasWeakCache.set(source.canvas, { hash, url: compressedUrl, metaSig: cvMetaSig });
          }
          if (!this._hostUploadedAssetHashes.has(hash)) {
            await roomRef.child('assets').child(hash).set(compressedUrl);
            this._hostUploadedAssetHashes.add(hash);
          }
          registerUrlFingerprint(hash);
          return hash;
        }
      }

      // 2순위: data:image/... 뿐만 아니라 PDF 크롭 및 스탬프의 blob:https://... ObjectURL 100% 지원!
      if (rawUrlFingerprint && this._hostRawUrlToAssetHash.has(rawUrlFingerprint)) {
        const knownHash = this._hostRawUrlToAssetHash.get(rawUrlFingerprint);
        if (knownHash && this._hostUploadedAssetHashes.has(knownHash)) {
          this._hostRawUrlToAssetHash.delete(rawUrlFingerprint);
          this._hostRawUrlToAssetHash.set(rawUrlFingerprint, knownHash);
          return knownHash;
        }
      }

      if (validRawUrl && validRawUrl.startsWith('data:image/') && validRawUrl.length <= LIVE_ASSET_MAX_CHARS && !fillWhiteBg) {
        compressedUrl = validRawUrl;
      } else {
        const readyImgEl = (
          source.imgEl &&
          source.imgEl.complete &&
          (source.imgEl.naturalWidth || source.imgEl.width || 0) > 2 &&
          (!validRawUrl || source.imgEl.src === validRawUrl || (typeof source.imgEl.getAttribute === 'function' && source.imgEl.getAttribute('src') === validRawUrl))
        ) ? source.imgEl : null;

        let drawable = readyImgEl;
        if (!drawable && validRawUrl) {
          drawable = await this._loadImageElementForCompress(validRawUrl);
        }
        // blob: URL이 이미 revoke되었더라도 화면 DOM/메모리에 디코딩된 imgEl이 살아있다면 직접 인코딩 구출!
        if (!drawable && source.imgEl && source.imgEl.complete && (source.imgEl.naturalWidth || source.imgEl.width || 0) > 2) {
          drawable = source.imgEl;
        }
        if (drawable) {
          const nw = drawable.naturalWidth || drawable.width || 800;
          const nh = drawable.naturalHeight || drawable.height || 600;
          try {
            compressedUrl = this._encodeSourceDrawableUnderLimit(drawable, nw, nh, fillWhiteBg);
          } catch (_) {
            compressedUrl = '';
          }
        }
      }

      if (!compressedUrl || compressedUrl.length > 318000) return '';
      const assetHash = computeLiveAssetHash(compressedUrl);
      if (!assetHash) return '';

      if (rawUrlFingerprint) {
        if (this._hostRawUrlToAssetHash.size >= LIVE_HOST_ASSET_HASH_CACHE_MAX) {
          const oldestKey = this._hostRawUrlToAssetHash.keys().next().value;
          if (oldestKey !== undefined) this._hostRawUrlToAssetHash.delete(oldestKey);
        }
        this._hostRawUrlToAssetHash.set(rawUrlFingerprint, assetHash);
      }
      if (!this._hostUploadedAssetHashes.has(assetHash)) {
        await roomRef.child('assets').child(assetHash).set(compressedUrl);
        this._hostUploadedAssetHashes.add(assetHash);
      }
      return assetHash;
    }

    _doesStampNeedUploadedAsset(gs) {
      if (!gs || typeof gs !== 'object') return false;
      if (gs.kind === 'vector') return false;
      if (
        !gs.isProblemCard &&
        typeof this._isToolkitCard === 'function' &&
        this._isToolkitCard(gs) &&
        typeof this._canRenderToolkitCardLiveVector === 'function' &&
        this._canRenderToolkitCardLiveVector(gs)
      ) {
        return false;
      }
      return Boolean(gs.kind === 'image' || gs.isProblemCard || gs.dataUrl);
    }

    _extractHostStampAssetSource(st) {
      const gs = (st && st.graphStamp) ? st.graphStamp : {};
      const cache = (st && st._stampCache) ? st._stampCache : null;
      const liveDrawable = cache && cache.liveDrawable;
      const liveCanvas = (
        liveDrawable &&
        typeof liveDrawable.getContext === 'function' &&
        !liveDrawable._evicted &&
        liveDrawable.width > 4 &&
        liveDrawable.height > 4
      ) ? liveDrawable : null;
      const liveImg = (
        !liveCanvas &&
        liveDrawable &&
        liveDrawable.complete &&
        (liveDrawable.naturalWidth || 0) > 4
      ) ? liveDrawable : ((cache && cache.img && cache.img.complete && (cache.img.naturalWidth || 0) > 4) ? cache.img : null);
      return {
        canvas: liveCanvas,
        imgEl: liveImg,
        dataUrl: String(gs.dataUrl || ''),
        fillWhiteBg: Boolean(gs.isProblemCard)
      };
    }

    async syncLiveSlideAssets() {
      if (!this.isLiveBroadcasting || !this._liveRoomRef) {
        return { prob: null, extraProbs: [], graph: null, extraGraphs: [], pdfBoard: null };
      }
      if (typeof this._ensureLiveCardsHaveUids === 'function') {
        this._ensureLiveCardsHaveUids();
      }

      const refs = {
        prob: null,
        extraProbs: [],
        graph: null,
        extraGraphs: [],
        pdfBoard: null
      };

      // 1) 통페이지 PDF 칠판 에셋
      const activePdfBoard = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      if (activePdfBoard) {
        if (!activePdfBoard.canvas && activePdfBoard.dataUrl && typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
          try { await this._ensurePdfBoardCanvasFromDataUrl(activePdfBoard); } catch (_) { }
        }
        const pdfHash = await this._prepareAndUploadHostLiveAsset({
          canvas: (activePdfBoard.canvas && !activePdfBoard.canvas._evicted && activePdfBoard.canvas.width > 2) ? activePdfBoard.canvas : null,
          dataUrl: activePdfBoard.dataUrl || '',
          fillWhiteBg: true
        });
        if (pdfHash) {
          refs.pdfBoard = {
            pageNum: Number(activePdfBoard.pageNum) || 1,
            assetHash: pdfHash,
            pixelW: Number(activePdfBoard.pixelW || (activePdfBoard.canvas && activePdfBoard.canvas.width) || 1200),
            pixelH: Number(activePdfBoard.pixelH || (activePdfBoard.canvas && activePdfBoard.canvas.height) || 1680)
          };
        }
      }

      // 2) 기본 문제 카드 (#problemCardWidget — PDF 크롭 blob: & problemCardImage 캔버스 완벽 지원)
      const pWidget = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      const pImgEl = (typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null;
      const pTitleEl = (typeof document !== 'undefined') ? document.getElementById('problemCardTitle') : null;
      const liveProbCanvas = (
        this.problemCardImage &&
        typeof this.problemCardImage.getContext === 'function' &&
        !this.problemCardImage._evicted &&
        this.problemCardImage.width > 4
      ) ? this.problemCardImage : null;
      const liveProbImg = (
        !liveProbCanvas &&
        this.problemCardImage &&
        this.problemCardImage.complete &&
        (this.problemCardImage.naturalWidth || 0) > 4
      ) ? this.problemCardImage : pImgEl;

      if (pWidget && (this.problemCardData || liveProbCanvas || (pImgEl && pImgEl.complete && pImgEl.naturalWidth > 4)) && pWidget.style.display !== 'none') {
        const pUrl = (this.problemCardData && this.problemCardData.imgUrl)
          || (pImgEl && pImgEl.getAttribute('src') ? pImgEl.src : '')
          || '';
        const pHash = await this._prepareAndUploadHostLiveAsset({
          canvas: liveProbCanvas,
          dataUrl: pUrl,
          imgEl: liveProbImg,
          fillWhiteBg: false
        });
        if (pHash) {
          const calcAspect = (liveProbCanvas && liveProbCanvas.width > 0)
            ? (liveProbCanvas.height / liveProbCanvas.width)
            : ((pImgEl && pImgEl.naturalWidth > 0) ? (pImgEl.naturalHeight / pImgEl.naturalWidth) : (this.problemCardAspect || 0.65));
          refs.prob = {
            uid: String(this.problemCardUid || pWidget._cardUid || 'prob_primary'),
            assetHash: pHash,
            aspect: r3(calcAspect),
            titleText: String((pTitleEl && pTitleEl.textContent) || '문제').slice(0, 80),
            pageNum: Number((this.problemCardData && this.problemCardData.pageNum) || 1)
          };
        }
      }

      // 3) 추가 문제 카드 (extraProblemCards — sourceCanvas & blob: 완벽 지원)
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          if (!c || !c.el) continue;
          const uid = String(c.cardUid || c.el._cardUid || `eprob_${i}`);
          const imgEl = c.el.querySelector('.problem-card-img');
          const tEl = c.el.querySelector('.card-title-text');
          const liveExtraCanvas = (
            c.sourceCanvas &&
            typeof c.sourceCanvas.getContext === 'function' &&
            !c.sourceCanvas._evicted &&
            c.sourceCanvas.width > 4
          ) ? c.sourceCanvas : null;
          const eUrl = c.dataUrl || ((imgEl && imgEl.getAttribute('src')) ? imgEl.src : '') || '';
          const eHash = await this._prepareAndUploadHostLiveAsset({
            canvas: liveExtraCanvas,
            dataUrl: eUrl,
            imgEl,
            fillWhiteBg: false
          });
          if (eHash) {
            const epAspect = (liveExtraCanvas && liveExtraCanvas.width > 0)
              ? (liveExtraCanvas.height / liveExtraCanvas.width)
              : ((imgEl && imgEl.naturalWidth > 0) ? (imgEl.naturalHeight / imgEl.naturalWidth) : 0.65);
            refs.extraProbs.push({
              uid,
              assetHash: eHash,
              aspect: r3(epAspect),
              titleText: String((tEl && tEl.textContent) || '문제').slice(0, 80),
              cardW: r1(parseFloat(c.el.style.width) || c.el.offsetWidth || 480),
              isPdfPageCard: Boolean(c.isPdfPageCard),
              pageNum: Number(c.pdfPageNum) || 1
            });
          }
        }
      }

      // 4) 기본 그래프 카드 (#graphCardWidget)
      const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      const gImgEl = (typeof document !== 'undefined') ? document.getElementById('graphCardImg') : null;
      const gTitleEl = (typeof document !== 'undefined') ? document.getElementById('graphCardTitle') : null;
      if (gWidget && this._hasPrimaryGraphCard && this.graphCardData && gWidget.style.display !== 'none') {
        const liveGraphCanvas = (
          this.graphCardImage &&
          typeof this.graphCardImage.getContext === 'function' &&
          !this.graphCardImage._evicted &&
          this.graphCardImage.width > 4
        ) ? this.graphCardImage : null;
        const gUrl = (gImgEl && gImgEl.getAttribute('src') ? gImgEl.src : '') || this.graphCardData.dataUrl || this.graphCardData.imgUrl || '';
        const needGraphAsset = Boolean((gUrl && gUrl !== LIVE_TRANSPARENT_1PX_GIF) || (!this._primaryGraphPipSnap && liveGraphCanvas));
        const gHash = needGraphAsset
          ? await this._prepareAndUploadHostLiveAsset({ canvas: liveGraphCanvas, dataUrl: gUrl, imgEl: gImgEl, fillWhiteBg: false })
          : '';
        refs.graph = {
          uid: String(this.graphCardUid || gWidget._cardUid || 'graph_primary'),
          assetHash: gHash || '',
          aspect: r3(this.graphCardAspect || 0.82),
          titleText: String((gTitleEl && gTitleEl.textContent) || '#1').slice(0, 80)
        };
      }

      // 5) 추가 그래프 카드 (extraGraphCards)
      if (Array.isArray(this.extraGraphCards)) {
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const c = this.extraGraphCards[i];
          if (!c || !c.el) continue;
          const uid = String(c.cardUid || c.el._cardUid || `egraph_${i}`);
          const imgEl = c.el.querySelector('.problem-card-img');
          const tEl = c.el.querySelector('.card-title-text');
          const liveEgCanvas = (
            c.sourceCanvas &&
            typeof c.sourceCanvas.getContext === 'function' &&
            !c.sourceCanvas._evicted &&
            c.sourceCanvas.width > 4
          ) ? c.sourceCanvas : null;
          const egUrl = c.dataUrl || ((imgEl && imgEl.getAttribute('src')) ? imgEl.src : '') || '';
          const needEgAsset = Boolean((egUrl && egUrl !== LIVE_TRANSPARENT_1PX_GIF) || (!c.el._pipGraphSnap && liveEgCanvas));
          const egHash = needEgAsset
            ? await this._prepareAndUploadHostLiveAsset({ canvas: liveEgCanvas, dataUrl: egUrl, imgEl, fillWhiteBg: false })
            : '';
          refs.extraGraphs.push({
            uid,
            assetHash: egHash || '',
            aspect: r3(c.aspect || 0.82),
            caseIdx: Number(c.caseIdx) || (i + 2),
            titleText: String((tEl && tEl.textContent) || `#${c.caseIdx || (i + 2)}`).slice(0, 80),
            cardW: r1(parseFloat(c.el.style.width) || c.el.offsetWidth || 360)
          });
        }
      }

      // 6) 메인 칠판 도장 스탬프(isProblemStamp / isGraphStamp) 이미지 분리 업로드 (blob: 및 _stampCache.liveDrawable 캔버스 완벽 추출)
      if (Array.isArray(this.inkStrokes)) {
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || (!st.isProblemStamp && !st.isGraphStamp) || !st.graphStamp) continue;
          const gs = st.graphStamp;
          if (gs._liveAssetSourceUrl && gs.dataUrl && gs.dataUrl !== gs._liveAssetSourceUrl) {
            defineNonEnumProp(gs, '_liveAssetHash', '');
            defineNonEnumProp(gs, '_liveUploadFailed', false);
          }
          if (!gs._liveAssetHash && this._doesStampNeedUploadedAsset(gs)) {
            const stampSrc = this._extractHostStampAssetSource(st);
            const stHash = this._tryResolveKnownUploadedAssetHash(stampSrc) || await this._prepareAndUploadHostLiveAsset(stampSrc);
            if (stHash) {
              defineNonEnumProp(gs, '_liveAssetHash', stHash);
              defineNonEnumProp(gs, '_liveAssetSourceUrl', String(gs.dataUrl || ''));
            }
          }
        }
      }

      return refs;
    }

    _detectHostActiveUncommittedStroke() {
      if (this.isDrawingInk && this.currentInkStroke) {
        return {
          bucket: 'main',
          target: 'main',
          stroke: this.currentInkStroke,
          isCard: false,
          isPipGraphCard: false,
          cardRef: null
        };
      }

      if (this._isDrawingCardInk) {
        if (Array.isArray(this.problemInkStrokes) && this.problemInkStrokes.length > 0) {
          const lastP = this.problemInkStrokes[this.problemInkStrokes.length - 1];
          if (lastP && !lastP._liveCommittedKey) {
            return { bucket: 'prob', target: 'prob', stroke: lastP, isCard: true, isPipGraphCard: false, cardRef: null };
          }
        }
        if (Array.isArray(this.graphInkStrokes) && this.graphInkStrokes.length > 0) {
          const lastG = this.graphInkStrokes[this.graphInkStrokes.length - 1];
          if (lastG && !lastG._liveCommittedKey) {
            return { bucket: 'graph', target: 'graph', stroke: lastG, isCard: true, isPipGraphCard: true, cardRef: 'primary' };
          }
        }
        if (Array.isArray(this.extraProblemCards)) {
          for (let i = 0; i < this.extraProblemCards.length; i++) {
            const c = this.extraProblemCards[i];
            const arr = c && c.el && c.el._cardInkStrokes;
            if (Array.isArray(arr) && arr.length > 0) {
              const lastE = arr[arr.length - 1];
              if (lastE && !lastE._liveCommittedKey) {
                const uid = String(c.cardUid || c.el._cardUid || `eprob_${i}`);
                return { bucket: 'extra', target: uid, stroke: lastE, isCard: true, isPipGraphCard: false, cardRef: c };
              }
            }
          }
        }
        if (Array.isArray(this.extraGraphCards)) {
          for (let i = 0; i < this.extraGraphCards.length; i++) {
            const c = this.extraGraphCards[i];
            const arr = c && c.el && c.el._cardInkStrokes;
            if (Array.isArray(arr) && arr.length > 0) {
              const lastEG = arr[arr.length - 1];
              if (lastEG && !lastEG._liveCommittedKey) {
                const uid = String(c.cardUid || c.el._cardUid || `egraph_${i}`);
                return { bucket: 'extra', target: uid, stroke: lastEG, isCard: true, isPipGraphCard: true, cardRef: c };
              }
            }
          }
        }
      }
      return null;
    }

    _ensureHostStrokeRuntimeUid(stroke) {
      if (!stroke || typeof stroke !== 'object') return '';
      if (stroke.id) return String(stroke.id);
      if (stroke._liveRuntimeUid) return stroke._liveRuntimeUid;
      const uid = `lst_${++this._hostLiveStrokeUidSeq}_${Date.now().toString(36)}`;
      defineNonEnumProp(stroke, '_liveRuntimeUid', uid);
      return uid;
    }

    _ensureHostStrokeKey(stroke) {
      if (!stroke || typeof stroke !== 'object') return '';
      if (stroke._liveCommittedKey) return stroke._liveCommittedKey;
      const nextKey = `s_${String(++this._hostStrokeKeySeq).padStart(6, '0')}`;
      defineNonEnumProp(stroke, '_liveCommittedKey', nextKey);
      return nextKey;
    }

    // 🎯 [실제 하드웨어 입필 시각(_ptTimes) 직결 + [▶ 영상보기] 호길이(Arc-Length) 버스트 정칙화]:
    //   - 16ms 폴링 평균화가 아니라 코어가 점 생성 순간 기록한 1ms 단위 실제 손 리듬(stroke._ptTimes)을 그대로 사용!
    //   - 동일 프레임 Coalesced 이벤트나 _pcFairer.finish()로 0~4ms 내 묶여 나온 점들은 실제 이동 거리 비율로 정교하게 분배!
    _stampHostStrokePointsTimeline(stroke, hostNowMs) {
      if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;
      const pts = stroke.points;
      const len = pts.length;
      const ptTimes = Array.isArray(stroke._ptTimes) ? stroke._ptTimes : null;
      const originPerf = this._hostClockOriginPerfMs || 0;
      let stamped = Math.max(0, Math.min(len, Number(stroke._liveStampedLen) || 0));

      const ptDist = (a, b) => {
        if (!a || !b) return 0;
        if (a.nx !== undefined && b.nx !== undefined) return Math.hypot(b.nx - a.nx, b.ny - a.ny);
        return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
      };

      const readHwLt = (idx) => {
        if (ptTimes && typeof ptTimes[idx] === 'number' && Number.isFinite(ptTimes[idx])) {
          const rel = Math.round(ptTimes[idx] - originPerf);
          if (rel >= 0 && rel <= hostNowMs + 60) return rel;
        }
        return null;
      };

      if (stamped === 0) {
        const hw0 = readHwLt(0);
        const fallbackSpan = Math.min(18, Math.max(0, (len - 1) * 4));
        const tStart = (hw0 !== null) ? hw0 : Math.max(0, hostNowMs - fallbackSpan);
        defineNonEnumProp(stroke, '_liveT0', tStart);

        let prevLt = tStart;
        for (let i = 0; i < len; i++) {
          const pt = pts[i];
          if (!pt || typeof pt !== 'object') continue;
          const hw = readHwLt(i);
          const rawLt = (hw !== null)
            ? Math.max(prevLt, hw)
            : (len <= 1 ? tStart : Math.max(prevLt, Math.round(tStart + (fallbackSpan * i) / (len - 1))));
          defineNonEnumProp(pt, '_lt', rawLt);
          prevLt = rawLt;
        }
        stamped = len;
        defineNonEnumProp(stroke, '_liveStampedLen', len);
        defineNonEnumProp(stroke, '_liveLastStampMs', prevLt);
      } else if (len > stamped) {
        const t0 = typeof stroke._liveT0 === 'number' ? stroke._liveT0 : hostNowMs;
        let prevLt = Math.max(
          t0,
          (pts[stamped - 1] && typeof pts[stamped - 1]._lt === 'number')
            ? pts[stamped - 1]._lt
            : (Number(stroke._liveLastStampMs) || t0)
        );

        const hasHwTail = (readHwLt(stamped) !== null || readHwLt(len - 1) !== null);
        if (hasHwTail) {
          for (let i = stamped; i < len; i++) {
            const pt = pts[i];
            if (!pt || typeof pt !== 'object') continue;
            const hw = readHwLt(i);
            const curLt = (hw !== null) ? Math.max(prevLt, hw) : Math.max(prevLt, hostNowMs);
            defineNonEnumProp(pt, '_lt', curLt);
            prevLt = curLt;
          }
        } else {
          const effNow = Math.max(prevLt + 1, hostNowMs);
          const span = Math.min(72, effNow - prevLt);
          const baseMs = effNow - span;
          const count = len - stamped;
          for (let j = 0; j < count; j++) {
            const pt = pts[stamped + j];
            if (!pt || typeof pt !== 'object') continue;
            const curLt = Math.round(baseMs + (span * (j + 1)) / count);
            defineNonEnumProp(pt, '_lt', curLt);
            prevLt = curLt;
          }
        }

        // 최근 갱신 구간 내 0~4ms 묶음 점들을 [▶ 영상보기](app.js:11466)와 동일하게 이동 호길이 비율로 정칙화
        const regStart = Math.max(0, stamped - 3);
        let rIdx = regStart;
        while (rIdx < len - 1) {
          const tA = (pts[rIdx] && typeof pts[rIdx]._lt === 'number') ? pts[rIdx]._lt : 0;
          const tNext = (pts[rIdx + 1] && typeof pts[rIdx + 1]._lt === 'number') ? pts[rIdx + 1]._lt : tA;
          if ((tNext - tA) < 4) {
            let sIdx = rIdx;
            let eIdx = rIdx + 1;
            while (eIdx < len - 1) {
              const te = (pts[eIdx] && typeof pts[eIdx]._lt === 'number') ? pts[eIdx]._lt : tA;
              const ts0 = (pts[sIdx] && typeof pts[sIdx]._lt === 'number') ? pts[sIdx]._lt : tA;
              if ((te - ts0) >= 8) break;
              eIdx++;
            }
            while (sIdx > regStart) {
              const te = (pts[eIdx] && typeof pts[eIdx]._lt === 'number') ? pts[eIdx]._lt : tA;
              const ts0 = (pts[sIdx] && typeof pts[sIdx]._lt === 'number') ? pts[sIdx]._lt : tA;
              if ((te - ts0) >= 4) break;
              sIdx--;
            }
            const wT0 = (pts[sIdx] && typeof pts[sIdx]._lt === 'number') ? pts[sIdx]._lt : tA;
            const wT1 = Math.max(wT0, (pts[eIdx] && typeof pts[eIdx]._lt === 'number') ? pts[eIdx]._lt : wT0);
            const winSpan = wT1 - wT0;
            if (winSpan > 0 && (eIdx - sIdx) >= 2) {
              const cum = new Array(eIdx - sIdx + 1);
              cum[0] = 0;
              for (let k = sIdx + 1; k <= eIdx; k++) {
                cum[k - sIdx] = cum[k - sIdx - 1] + ptDist(pts[k - 1], pts[k]);
              }
              const totalDist = cum[cum.length - 1];
              for (let k = sIdx + 1; k < eIdx; k++) {
                const ratio = totalDist > 1e-6
                  ? (cum[k - sIdx] / totalDist)
                  : ((k - sIdx) / (eIdx - sIdx));
                if (pts[k]) defineNonEnumProp(pts[k], '_lt', Math.round(wT0 + winSpan * ratio));
              }
            }
            rIdx = eIdx;
          } else {
            rIdx++;
          }
        }

        const finalTailLt = (pts[len - 1] && typeof pts[len - 1]._lt === 'number') ? pts[len - 1]._lt : prevLt;
        defineNonEnumProp(stroke, '_liveStampedLen', len);
        defineNonEnumProp(stroke, '_liveLastStampMs', finalTailLt);
      }
    }

    _computeHostStrokeRevisionSig(stroke, isCard = false) {
      if (!stroke) return '';
      const pts = Array.isArray(stroke.points) ? stroke.points : [];
      const len = pts.length;
      const p0 = len > 0 ? pts[0] : null;
      const pM = len > 2 ? pts[len >> 1] : null;
      const pL = len > 0 ? pts[len - 1] : null;
      const fmtPt = (p) => {
        if (!p) return '';
        return isCard
          ? `${r4(p.nx)},${r4(p.ny)}`
          : `${r3(p.x)},${r3(p.y)}`;
      };
      let shapeSig = '';
      if (stroke.isShape) {
        const sh = isCard ? stroke.cardShape : stroke.shape;
        if (sh) {
          shapeSig = JSON.stringify(sanitizeForRtdb(sh));
        }
      }
      let stampSig = '';
      if ((stroke.isProblemStamp || stroke.isGraphStamp) && stroke.graphStamp) {
        const gs = stroke.graphStamp;
        const csLen = Array.isArray(gs.cardStrokes) ? gs.cardStrokes.length : 0;
        stampSig = `${gs.kind || ''},${r1(gs.logicalW || 0)}x${r1(gs.logicalH || 0)},${gs._liveAssetHash || ''},${csLen}`;
      }
      return `${len}|${fmtPt(p0)}|${fmtPt(pM)}|${fmtPt(pL)}|${stroke.color || ''}|${r1(stroke.size || 0)}|${stroke.isShape ? 1 : 0}|${shapeSig}|${stampSig}`;
    }

    _formatSingleStrokePointTuple(pt, isCard, isBoardTarget, includeDt = false, strokeT0 = 0, fallbackNowMs = 0) {
      if (!pt) return null;
      const p = r3(typeof pt.p === 'number' ? pt.p : 0.5);
      const dt = includeDt
        ? Math.max(0, Math.round((typeof pt._lt === 'number' ? pt._lt : fallbackNowMs) - strokeT0))
        : null;
      if (isCard) {
        // 카드 정규화 좌표 0.00001(r5) 정밀도: 1,000px 대형 문제 카드 및 250% 확대 시에도 0.01px 이하 서브픽셀 무계단 곡선 보장
        const nx = r5(pt.nx);
        const ny = r5(pt.ny);
        if (typeof pt.mx === 'number' && typeof pt.my === 'number') {
          return includeDt ? [nx, ny, p, r4(pt.mx), r4(pt.my), dt] : [nx, ny, p, r4(pt.mx), r4(pt.my)];
        }
        return includeDt ? [nx, ny, p, dt] : [nx, ny, p];
      }
      // [▶ 영상보기] _compactStrokesArray와 동일하게 칠판 필기 좌표 r3(0.001px) 정밀도 유지 (기존 r1 0.1px 양자화 계단 현상 완전 제거)
      const x = isBoardTarget ? r3(pt.x) : r4(pt.x);
      const y = isBoardTarget ? r3(pt.y) : r4(pt.y);
      return includeDt ? [x, y, p, dt] : [x, y, p];
    }

    _quantizeStrokePointsToTuples(points, isCard, isBoardTarget, maxPointsCap = 1800, includeDt = false, strokeT0 = 0, fallbackNowMs = 0) {
      if (!Array.isArray(points) || points.length === 0) return [];
      const len = points.length;
      const stride = len > maxPointsCap ? Math.max(1, Math.floor(len / maxPointsCap)) : 1;
      const tuples = [];
      for (let i = 0; i < len; i += stride) {
        const tp = this._formatSingleStrokePointTuple(points[i], isCard, isBoardTarget, includeDt, strokeT0, fallbackNowMs);
        if (tp) tuples.push(tp);
      }
      if (stride > 1 && len > 1 && ((len - 1) % stride !== 0)) {
        const lastTp = this._formatSingleStrokePointTuple(points[len - 1], isCard, isBoardTarget, includeDt, strokeT0, fallbackNowMs);
        if (lastTp) tuples.push(lastTp);
      }
      return tuples;
    }

    _serializeCommittedStrokeForRtdb(stroke, isCard = false, isPipGraphCard = false, cardRef = null) {
      if (!stroke) return null;
      if (isCard && isPipGraphCard && typeof this._ensurePipCardInkMathCoords === 'function') {
        try { this._ensurePipCardInkMathCoords(cardRef || 'primary', false, stroke); } catch (_) { }
      }
      const isBoardTarget = !isCard && ((stroke.target || 'board') === 'board');
      const hasLiveTimeline = (typeof stroke._liveT0 === 'number');
      const t0 = hasLiveTimeline ? stroke._liveT0 : 0;
      const tEnd = hasLiveTimeline ? Math.max(t0, Number(stroke._liveLastStampMs) || t0) : 0;
      const pts = this._quantizeStrokePointsToTuples(stroke.points, isCard, isBoardTarget, 1800, hasLiveTimeline, t0, tEnd);

      const runtimeId = this._ensureHostStrokeRuntimeUid(stroke);
      const payload = {
        id: String(runtimeId || stroke._liveCommittedKey || ''),
        isCard: Boolean(isCard),
        tool: String(stroke.tool || (stroke.isHighlighter ? 'highlighter' : 'pen')),
        penStyle: String(stroke.penStyle || 'ballpen'),
        color: String(stroke.color || '#0f172a'),
        size: r3(stroke.size || 3.0),
        isHighlighter: Boolean(stroke.isHighlighter),
        isDashed: Boolean(stroke.isDashed),
        _hasHwP: Boolean(stroke._hasHwP),
        _inPlaceStreamlined: Boolean(stroke._inPlaceStreamlined),
        pts
      };

      if (hasLiveTimeline) {
        payload.t0 = Math.round(t0);
        payload.tEnd = Math.round(tEnd);
      }

      if (typeof stroke.highlighterSize === 'number') {
        payload.highlighterSize = r1(stroke.highlighterSize);
      }
      if (!isCard) {
        payload.layerTarget = stroke.target || 'board';
        payload.isBoard = (typeof stroke.isBoard === 'boolean') ? stroke.isBoard : ((stroke.target || 'board') === 'board');
        payload.onPdfBoard = Boolean(stroke.onPdfBoard);
        if (typeof stroke.zoom === 'number') payload.zoom = r4(stroke.zoom);
        if (typeof stroke.pdfUnitScale === 'number') payload.pdfUnitScale = r4(stroke.pdfUnitScale);
        if (typeof stroke.boardZoom === 'number') payload.boardZoom = r4(stroke.boardZoom);
      }

      if (stroke.isShape) {
        payload.isShape = true;
        if (typeof stroke.shapePressure === 'number') payload.shapePressure = r3(stroke.shapePressure);
        if (stroke._isShiftLine) payload._isShiftLine = true;
        if (stroke._isQuickShapeStroke) payload._isQuickShapeStroke = true;
        if (stroke._instantShapeType) payload._instantShapeType = String(stroke._instantShapeType);
        if (isCard && stroke.cardShape) {
          payload.cardShape = sanitizeForRtdb(stroke.cardShape);
        } else if (!isCard && stroke.shape) {
          const clonedShape = sanitizeForRtdb(stroke.shape);
          if (clonedShape && clonedShape.endTrack) delete clonedShape.endTrack;
          payload.shape = clonedShape;
        }
      }

      if (!isCard && (stroke.isProblemStamp || stroke.isGraphStamp) && stroke.graphStamp) {
        payload.isProblemStamp = Boolean(stroke.isProblemStamp);
        payload.isGraphStamp = Boolean(stroke.isGraphStamp);
        const gs = stroke.graphStamp;
        const assetHash = gs._liveAssetHash || '';
        const inlineSafeDataUrl = (
          !assetHash &&
          typeof gs.dataUrl === 'string' &&
          gs.dataUrl.startsWith('data:image/') &&
          gs.dataUrl.length <= 120000
        ) ? gs.dataUrl : '';
        const cleanStamp = sanitizeForRtdb({
          ...gs,
          dataUrl: inlineSafeDataUrl
        });
        if (cleanStamp) {
          if (assetHash) cleanStamp.assetHash = assetHash;
          payload.graphStamp = cleanStamp;
        }
      }

      return sanitizeForRtdb(payload);
    }

    // 🚀 [96점 슬라이딩 윈도우 + baseIdx 절대 인덱스 + 점별 dt]:
    // 선을 10초 이상 길게 그어도 앞부분 인덱스가 줄어들지 않아 104점 이후 보간 사망 버그 0%, 패킷 병합 시 점 유실 0%, 패킷 크기 < 2.2KB 보장!
    _buildLiveStrokeStreamPacket(activeInfo, hostNowMs) {
      if (!activeInfo || !activeInfo.stroke) return null;
      const { target, stroke, isCard, isPipGraphCard, cardRef } = activeInfo;
      this._stampHostStrokePointsTimeline(stroke, hostNowMs);

      if (isCard && isPipGraphCard && stroke.isShape && typeof this._ensurePipCardInkMathCoords === 'function') {
        try { this._ensurePipCardInkMathCoords(cardRef || 'primary', false, stroke); } catch (_) { }
      }

      const rawPts = Array.isArray(stroke.points) ? stroke.points : [];
      const totalLen = rawPts.length;
      const isBoardTarget = !isCard && ((stroke.target || 'board') === 'board');
      const t0 = typeof stroke._liveT0 === 'number' ? stroke._liveT0 : hostNowMs;

      let outPts = [];
      let baseIdx = 0;

      if (stroke.isShape) {
        outPts = this._quantizeStrokePointsToTuples(rawPts, isCard, isBoardTarget, 56, false, t0, hostNowMs);
        baseIdx = 0;
      } else {
        baseIdx = Math.max(0, totalLen - LIVE_STROKE_SLIDING_WINDOW_PTS);
        for (let i = baseIdx; i < totalLen; i++) {
          const tp = this._formatSingleStrokePointTuple(rawPts[i], isCard, isBoardTarget, true, t0, hostNowMs);
          if (tp) outPts.push(tp);
        }
      }

      const shapeObj = stroke.isShape
        ? sanitizeForRtdb(isCard ? stroke.cardShape : stroke.shape)
        : null;
      if (shapeObj && shapeObj.endTrack) delete shapeObj.endTrack;

      const runtimeId = this._ensureHostStrokeRuntimeUid(stroke);
      const pkt = {
        seq: ++this._hostStreamSeq,
        t: hostNowMs,
        t0: Math.round(t0),
        id: String(runtimeId || 'live_st'),
        target: String(target || 'main'),
        isCard: Boolean(isCard),
        layerTarget: isCard ? 'card' : String(stroke.target || 'board'),
        onPdfBoard: Boolean(!isCard && stroke.onPdfBoard),
        tool: String(stroke.tool || (stroke.isHighlighter ? 'highlighter' : 'pen')),
        penStyle: String(stroke.penStyle || 'ballpen'),
        color: String(stroke.color || '#0f172a'),
        size: r3(stroke.size || 3.0),
        dashed: Boolean(stroke.isDashed),
        isHighlighter: Boolean(stroke.isHighlighter),
        _hasHwP: Boolean(stroke._hasHwP),
        _inPlaceStreamlined: Boolean(stroke._inPlaceStreamlined),
        isShape: Boolean(stroke.isShape),
        shapeType: String((shapeObj && shapeObj.type) || stroke._instantShapeType || ''),
        baseIdx,
        totalRawCount: totalLen,
        pts: outPts
      };

      if (typeof stroke.highlighterSize === 'number') pkt.highlighterSize = r1(stroke.highlighterSize);
      if (!isCard) {
        if (typeof stroke.zoom === 'number') pkt.zoom = r4(stroke.zoom);
        if (typeof stroke.pdfUnitScale === 'number') pkt.pdfUnitScale = r4(stroke.pdfUnitScale);
        if (typeof stroke.boardZoom === 'number') pkt.boardZoom = r4(stroke.boardZoom);
      }
      if (stroke.isShape) {
        if (typeof stroke.shapePressure === 'number') pkt.shapePressure = r3(stroke.shapePressure);
        if (isCard && shapeObj) pkt.cardShape = shapeObj;
        else if (!isCard && shapeObj) pkt.shape = shapeObj;
      }

      return sanitizeForRtdb(pkt);
    }

    _collectAllHostCommittedInksForFullSnapshot(activeInfo) {
      const activeStrokeRef = activeInfo ? activeInfo.stroke : null;
      const inksPayload = {
        main: {},
        prob: {},
        graph: {},
        extraByUid: {}
      };

      this._hostCommittedSigs.main.clear();
      this._hostCommittedSigs.prob.clear();
      this._hostCommittedSigs.graph.clear();
      this._hostCommittedSigs.extraByUid.clear();

      if (Array.isArray(this.inkStrokes)) {
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || st === activeStrokeRef) continue;
          const key = this._ensureHostStrokeKey(st);
          const ser = this._serializeCommittedStrokeForRtdb(st, false, false, null);
          if (key && ser) {
            inksPayload.main[key] = ser;
            this._hostCommittedSigs.main.set(key, this._computeHostStrokeRevisionSig(st, false));
          }
        }
      }

      if (Array.isArray(this.problemInkStrokes)) {
        for (let i = 0; i < this.problemInkStrokes.length; i++) {
          const st = this.problemInkStrokes[i];
          if (!st || st === activeStrokeRef) continue;
          const key = this._ensureHostStrokeKey(st);
          const ser = this._serializeCommittedStrokeForRtdb(st, true, false, null);
          if (key && ser) {
            inksPayload.prob[key] = ser;
            this._hostCommittedSigs.prob.set(key, this._computeHostStrokeRevisionSig(st, true));
          }
        }
      }

      if (Array.isArray(this.graphInkStrokes)) {
        for (let i = 0; i < this.graphInkStrokes.length; i++) {
          const st = this.graphInkStrokes[i];
          if (!st || st === activeStrokeRef) continue;
          const key = this._ensureHostStrokeKey(st);
          const ser = this._serializeCommittedStrokeForRtdb(st, true, true, 'primary');
          if (key && ser) {
            inksPayload.graph[key] = ser;
            this._hostCommittedSigs.graph.set(key, this._computeHostStrokeRevisionSig(st, true));
          }
        }
      }

      const collectExtraList = (cards, isPipGraph) => {
        if (!Array.isArray(cards)) return;
        for (let cIdx = 0; cIdx < cards.length; cIdx++) {
          const c = cards[cIdx];
          if (!c || !c.el || !Array.isArray(c.el._cardInkStrokes)) continue;
          const rawUid = c.cardUid || c.el._cardUid || '';
          const safeUid = sanitizeRtdbChildKey(rawUid);
          if (!safeUid) continue;
          const sigMap = new Map();
          const cardMap = {};
          const arr = c.el._cardInkStrokes;
          for (let i = 0; i < arr.length; i++) {
            const st = arr[i];
            if (!st || st === activeStrokeRef) continue;
            const key = this._ensureHostStrokeKey(st);
            const ser = this._serializeCommittedStrokeForRtdb(st, true, isPipGraph, c);
            if (key && ser) {
              cardMap[key] = ser;
              sigMap.set(key, this._computeHostStrokeRevisionSig(st, true));
            }
          }
          if (Object.keys(cardMap).length > 0) {
            inksPayload.extraByUid[safeUid] = cardMap;
          }
          this._hostCommittedSigs.extraByUid.set(safeUid, sigMap);
        }
      };
      collectExtraList(this.extraProblemCards, false);
      collectExtraList(this.extraGraphCards, true);

      return inksPayload;
    }

    _cacheHostBaseKeyframeFields(kf) {
      this._hostBaseKfFieldJson.clear();
      if (!kf || typeof kf !== 'object') return;
      const keys = Object.keys(kf);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        this._hostBaseKfFieldJson.set(k, JSON.stringify(kf[k]));
      }
    }

    _captureSanitizedHostWorkspaceKeyframe() {
      const rawKf = (typeof this._captureAudioWorkspaceKeyframe === 'function')
        ? this._captureAudioWorkspaceKeyframe()
        : {};
      if (rawKf && typeof rawKf === 'object') {
        if (this.isDraggingCurve) {
          rawKf._isDraggingCurve = true;
        }
        if (typeof document !== 'undefined') {
          const shapesPop = document.getElementById('inkShapesPopover');
          const shapesOpen = Boolean(shapesPop && shapesPop.style.display !== 'none');
          rawKf.inkShapesPopOpen = shapesOpen;
          if (shapesOpen) {
            const btnPillShapes = document.getElementById('btnPillShapes');
            rawKf.inkShapesFromPill = Boolean(
              (btnPillShapes && btnPillShapes.classList && btnPillShapes.classList.contains('is-popover-open')) ||
              this.isQuickPillRemoteOpen
            );
          } else {
            rawKf.inkShapesFromPill = false;
          }
        }
      }
      return sanitizeForRtdb(rawKf) || {};
    }

    async _pushHostFullLiveSnapshot(reason = 'manual') {
      if (!this.isLiveBroadcasting || !this._liveRoomRef) return;
      if (this._hostFullSnapshotInFlight) {
        this._hostPendingFullSnapshotReason = reason;
        return;
      }
      this._hostFullSnapshotInFlight = true;
      const targetRoomId = this._liveRoomId;
      const roomRef = this._liveRoomRef;

      try {
        if (this._hostDynKfCommitIdleTimer) {
          clearTimeout(this._hostDynKfCommitIdleTimer);
          this._hostDynKfCommitIdleTimer = null;
        }
        this._hostDirtyDynKfState = null;

        const idInfo = this._getCurrentHostSlideIdentity();
        this._hostActiveSlideUid = idInfo.slideUid;
        this._hostActiveSlideSig = idInfo.slideSig;

        const cardAssetRefs = await this.syncLiveSlideAssets();
        if (!this.isLiveBroadcasting || this._liveRoomId !== targetRoomId) return;

        const cleanKf = this._captureSanitizedHostWorkspaceKeyframe();
        this._cacheHostBaseKeyframeFields(cleanKf);
        this._hostLastCardTopologySig = this._computeCurrentHostCardTopologySig(cleanKf);

        const hiddenTools = (typeof this._sanitizeHiddenToolbarTokens === 'function')
          ? this._sanitizeHiddenToolbarTokens(this.userHiddenToolbarTools)
          : [];
        this._hostLastHiddenToolsJson = JSON.stringify(hiddenTools);

        const hostNowMs = this._getHostLiveClockMs();
        const activeInfo = this._hostInScreenAnnotatePause ? null : this._detectHostActiveUncommittedStroke();
        const inksPayload = this._collectAllHostCommittedInksForFullSnapshot(activeInfo);

        const nextSeq = ++this._hostSnapshotSeq;
        const nextFullSyncSeq = ++this._hostFullSyncSeq;

        const snapshotPayload = sanitizeForRtdb({
          seq: nextSeq,
          fullSyncSeq: nextFullSyncSeq,
          ht: hostNowMs,
          reason: String(reason || 'sync').slice(0, 32),
          slideUid: String(idInfo.slideUid).slice(0, 120),
          screenAnnotatePaused: Boolean(this._hostInScreenAnnotatePause),
          hiddenTools,
          cardAssetRefs,
          kf: cleanKf,
          inks: inksPayload,
          updatedAt: Date.now()
        });

        await roomRef.update({
          snapshot: snapshotPayload,
          'stream/dynKf': null,
          'stream/liveStroke': activeInfo ? this._buildLiveStrokeStreamPacket(activeInfo, hostNowMs) : null
        });
        this._hostHadLiveStrokeOnWire = Boolean(activeInfo);
      } catch (err) {
        console.warn('[LiveBoard] _pushHostFullLiveSnapshot warning:', err);
      } finally {
        this._hostFullSnapshotInFlight = false;
        if (this._hostPendingFullSnapshotReason && this.isLiveBroadcasting && this._liveRoomId === targetRoomId) {
          const nextReason = this._hostPendingFullSnapshotReason;
          this._hostPendingFullSnapshotReason = '';
          this._pushHostFullLiveSnapshot(nextReason).catch(() => { });
        }
      }
    }

    _isHostActivelyTransformingMainLassoWithMatrix() {
      return Boolean(
        this.isDraggingLassoSelection ||
        this.isResizingLassoSelection ||
        this.isRotatingLassoSelection ||
        this._lassoFlipAnim
      );
    }

    _isHostActivelyTransformingMinorInks() {
      if (this._isDraggingArcEditHandle) return true;
      const cl = this._activeCardLasso;
      if (cl && (cl.isDragging || cl.isResizing || cl.isRotating || cl.flipAnim)) {
        return true;
      }
      return false;
    }

    _syncHostCommittedInksIncremental(activeInfo, hostNowMs) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || this._hostFullSnapshotInFlight) return false;
      const activeStrokeRef = activeInfo ? activeInfo.stroke : null;
      const updates = {};
      let changeCount = 0;

      const diffBucket = (strokeArr, rtdbBasePath, prevSigMap, isCard, isPipGraph, cardRef) => {
        const seenKeys = new Set();
        if (Array.isArray(strokeArr)) {
          for (let i = 0; i < strokeArr.length; i++) {
            const st = strokeArr[i];
            if (!st || st === activeStrokeRef) continue;
            const key = this._ensureHostStrokeKey(st);
            if (!key) continue;
            seenKeys.add(key);

            if (!isCard && (st.isProblemStamp || st.isGraphStamp) && st.graphStamp && this._doesStampNeedUploadedAsset(st.graphStamp)) {
              const gs = st.graphStamp;
              if (gs._liveAssetSourceUrl && gs.dataUrl && gs.dataUrl !== gs._liveAssetSourceUrl) {
                defineNonEnumProp(gs, '_liveAssetHash', '');
                defineNonEnumProp(gs, '_liveUploadFailed', false);
              }
              if (!gs._liveAssetHash) {
                const stampSrc = this._extractHostStampAssetSource(st);
                const syncKnownHash = this._tryResolveKnownUploadedAssetHash(stampSrc);
                if (syncKnownHash) {
                  // 이미 문제 카드로 업로드된 에셋 해시 0ms 동기 매칭 -> 카드 닫힘과 스탬프 생성이 동일 프레임 무깜빡임 전환!
                  defineNonEnumProp(gs, '_liveAssetHash', syncKnownHash);
                  defineNonEnumProp(gs, '_liveAssetSourceUrl', String(gs.dataUrl || ''));
                } else {
                  const inlineReady = (
                    typeof gs.dataUrl === 'string' &&
                    gs.dataUrl.startsWith('data:image/') &&
                    gs.dataUrl.length <= 90000
                  );
                  if (!gs._liveUploadInFlight && !gs._liveUploadFailed) {
                    const targetSrcUrl = String(gs.dataUrl || '');
                    defineNonEnumProp(gs, '_liveUploadInFlight', true);
                    this._prepareAndUploadHostLiveAsset(stampSrc).then((h) => {
                      if (!st.graphStamp) return;
                      defineNonEnumProp(st.graphStamp, '_liveUploadInFlight', false);
                      if (h) {
                        defineNonEnumProp(st.graphStamp, '_liveAssetHash', h);
                        defineNonEnumProp(st.graphStamp, '_liveAssetSourceUrl', targetSrcUrl);
                      } else {
                        defineNonEnumProp(st.graphStamp, '_liveUploadFailed', true);
                      }
                    }).catch(() => {
                      if (st.graphStamp) {
                        defineNonEnumProp(st.graphStamp, '_liveUploadInFlight', false);
                        defineNonEnumProp(st.graphStamp, '_liveUploadFailed', true);
                      }
                    });
                  }
                  if (!inlineReady && !gs._liveUploadFailed) {
                    continue;
                  }
                }
              }
            }

            const revSig = this._computeHostStrokeRevisionSig(st, isCard);
            if (prevSigMap.get(key) !== revSig) {
              if (typeof st._liveT0 === 'number') {
                this._stampHostStrokePointsTimeline(st, hostNowMs);
              }
              const ser = this._serializeCommittedStrokeForRtdb(st, isCard, isPipGraph, cardRef);
              if (ser) {
                updates[`${rtdbBasePath}/${key}`] = ser;
                prevSigMap.set(key, revSig);
                changeCount++;
              }
            }
          }
        }
        for (const oldKey of Array.from(prevSigMap.keys())) {
          if (!seenKeys.has(oldKey)) {
            updates[`${rtdbBasePath}/${oldKey}`] = null;
            prevSigMap.delete(oldKey);
            changeCount++;
          }
        }
      };

      diffBucket(this.inkStrokes, 'snapshot/inks/main', this._hostCommittedSigs.main, false, false, null);
      diffBucket(this.problemInkStrokes, 'snapshot/inks/prob', this._hostCommittedSigs.prob, true, false, null);
      diffBucket(this.graphInkStrokes, 'snapshot/inks/graph', this._hostCommittedSigs.graph, true, true, 'primary');

      const seenExtraCardUids = new Set();
      const diffExtraList = (cards, isPipGraph) => {
        if (!Array.isArray(cards)) return;
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          if (!c || !c.el) continue;
          const safeUid = sanitizeRtdbChildKey(c.cardUid || c.el._cardUid || '');
          if (!safeUid) continue;
          seenExtraCardUids.add(safeUid);
          let cardSigMap = this._hostCommittedSigs.extraByUid.get(safeUid);
          if (!cardSigMap) {
            cardSigMap = new Map();
            this._hostCommittedSigs.extraByUid.set(safeUid, cardSigMap);
          }
          diffBucket(c.el._cardInkStrokes, `snapshot/inks/extraByUid/${safeUid}`, cardSigMap, true, isPipGraph, c);
        }
      };
      diffExtraList(this.extraProblemCards, false);
      diffExtraList(this.extraGraphCards, true);

      for (const oldCardUid of Array.from(this._hostCommittedSigs.extraByUid.keys())) {
        if (!seenExtraCardUids.has(oldCardUid)) {
          updates[`snapshot/inks/extraByUid/${oldCardUid}`] = null;
          this._hostCommittedSigs.extraByUid.delete(oldCardUid);
          changeCount++;
        }
      }

      const needClearWireLiveStroke = (!activeInfo && this._hostHadLiveStrokeOnWire);
      if (changeCount === 0 && !needClearWireLiveStroke) {
        return false;
      }

      if (changeCount > 0) {
        updates['snapshot/seq'] = ++this._hostSnapshotSeq;
        updates['snapshot/ht'] = hostNowMs;
        updates['snapshot/updatedAt'] = Date.now();
      }
      if (!activeInfo) {
        updates['stream/liveStroke'] = null;
        this._hostHadLiveStrokeOnWire = false;
        this._hostLastLiveStrokeSig = '';
      }

      this._liveRoomRef.update(updates).catch((err) => {
        console.warn('[LiveBoard] incremental ink update warning:', err);
      });
      return true;
    }

    _detectHostActiveLaserInfo() {
      if (this.currentMainLaserStroke && Array.isArray(this.currentMainLaserStroke.points) && this.currentMainLaserStroke.points.length > 0) {
        const ls = this.currentMainLaserStroke;
        if (!ls._liveLaserId) {
          defineNonEnumProp(ls, '_liveLaserId', `ls_m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        }
        const isBoard = Boolean(ls.isBoard);
        const rawPts = ls.points;
        const len = rawPts.length;
        const stride = len > 80 ? Math.ceil(len / 80) : 1;
        const tuples = [];
        for (let i = 0; i < len; i += stride) {
          const p = rawPts[i];
          if (p) tuples.push([isBoard ? r1(p.x) : r4(p.x), isBoard ? r1(p.y) : r4(p.y)]);
        }
        if (stride > 1 && len > 1) {
          const lp = rawPts[len - 1];
          if (lp) tuples.push([isBoard ? r1(lp.x) : r4(lp.x), isBoard ? r1(lp.y) : r4(lp.y)]);
        }
        return {
          laserId: ls._liveLaserId,
          target: isBoard ? 'main_board' : 'main_graph',
          pts: tuples
        };
      }

      const checkCardLaser = (el, targetKey) => {
        const st = el && el._cardLaserState;
        if (!st || !st.isDrawing || !st.currentStroke || !Array.isArray(st.currentStroke.points) || st.currentStroke.points.length === 0) {
          return null;
        }
        const cs = st.currentStroke;
        if (!cs._liveLaserId) {
          defineNonEnumProp(cs, '_liveLaserId', `ls_c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        }
        const rawPts = cs.points;
        const len = rawPts.length;
        const stride = len > 80 ? Math.ceil(len / 80) : 1;
        const tuples = [];
        for (let i = 0; i < len; i += stride) {
          const p = rawPts[i];
          if (p) tuples.push([r4(p.x), r4(p.y)]);
        }
        if (stride > 1 && len > 1) {
          const lp = rawPts[len - 1];
          if (lp) tuples.push([r4(lp.x), r4(lp.y)]);
        }
        return {
          laserId: cs._liveLaserId,
          target: targetKey,
          pts: tuples
        };
      };

      if (typeof document !== 'undefined') {
        const pRes = checkCardLaser(document.getElementById('problemCardWidget'), 'prob');
        if (pRes) return pRes;
        const gRes = checkCardLaser(document.getElementById('graphCardWidget'), 'graph');
        if (gRes) return gRes;
      }
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          const uid = c && (c.cardUid || (c.el && c.el._cardUid));
          const res = uid ? checkCardLaser(c.el, uid) : null;
          if (res) return res;
        }
      }
      if (Array.isArray(this.extraGraphCards)) {
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const c = this.extraGraphCards[i];
          const uid = c && (c.cardUid || (c.el && c.el._cardUid));
          const res = uid ? checkCardLaser(c.el, uid) : null;
          if (res) return res;
        }
      }
      return null;
    }

    // 🎯 [▶ 영상보기 100% 직결 시맨틱 포인터 분류기]:
    //   - 13종 커서 전환(pen, pen_dashed, highlighter, eraser, laser, arrow, pointer, grab, grabbing, crosshair, move, nwse-resize, nesw-resize, search)
    //   - 툴바·서랍·미니리모컨·카드 헤더·시각화 모달 버튼 시맨틱 식별자(uiBtnKey, bnx/bny, tkModalId, tkNx/tkNy, cardKey, nx/ny) 추출
    _classifyHostLivePointerEvent(e, phase = 'move') {
      if (!e || typeof e.clientX !== 'number' || typeof e.clientY !== 'number') return;
      const forceClickDown = (phase === 'down');
      const isPointerUp = (phase === 'up');
      const rawPointerType = (typeof e.pointerType === 'string' && e.pointerType) ? e.pointerType : 'mouse';
      const ptCode = rawPointerType === 'pen' ? 'p' : (rawPointerType === 'touch' ? 't' : 'm');

      const cPos = (typeof this._clientToStageCanvasPos === 'function')
        ? this._clientToStageCanvasPos(e.clientX, e.clientY)
        : { x: e.clientX, y: e.clientY };

      const ptr = this._hostPointerState;
      ptr.x = r1(cPos.x);
      ptr.y = r1(cPos.y);
      ptr.pointerType = rawPointerType;
      ptr.pt = ptCode;
      ptr.inside = true;
      ptr.updatedAt = Date.now();

      const applyClassified = (downVal, meta = null) => {
        const m = meta || {};
        ptr.down = Boolean(downVal);
        ptr.hidden = Boolean(m.hidden);
        ptr.uiScreen = Boolean(m.uiScreen);
        ptr.uiBarId = m.uiBarId ? String(m.uiBarId) : '';
        ptr.uiBtnKey = m.uiBtnKey ? String(m.uiBtnKey) : '';
        ptr.unx = typeof m.unx === 'number' ? m.unx : null;
        ptr.uny = typeof m.uny === 'number' ? m.uny : null;
        ptr.bnx = typeof m.bnx === 'number' ? m.bnx : null;
        ptr.bny = typeof m.bny === 'number' ? m.bny : null;
        ptr.tkModalId = m.tkModalId ? String(m.tkModalId) : '';
        ptr.tkNx = typeof m.tkNx === 'number' ? m.tkNx : null;
        ptr.tkNy = typeof m.tkNy === 'number' ? m.tkNy : null;
        ptr.cardKey = m.cardKey ? String(m.cardKey) : '';
        ptr.nx = typeof m.nx === 'number' ? m.nx : null;
        ptr.ny = typeof m.ny === 'number' ? m.ny : null;
        ptr.isLaser = Boolean(m.isLaser);
        ptr.cursorKind = m.hidden
          ? 'hidden'
          : ((typeof this._detectCurrentAudioCursorKind === 'function')
            ? this._detectCurrentAudioCursorKind(Boolean(downVal), { ...m, isRelease: isPointerUp, pointerType: rawPointerType })
            : (m.cursorKind || 'arrow'));
      };

      const tEl = e.target;
      const isMainCanvasLassoActive = Boolean(
        !isPointerUp &&
        (this.isLassoSelecting || this.isDraggingLassoSelection || this.isResizingLassoSelection || this.isRotatingLassoSelection)
      );
      const activeCardLassoObj = (
        !isPointerUp &&
        this._activeCardLasso &&
        (this._activeCardLasso.isSelecting || this._activeCardLasso.isDragging || this._activeCardLasso.isResizing || this._activeCardLasso.isRotating)
      ) ? this._activeCardLasso : null;
      const activeCardLassoWidget = activeCardLassoObj ? activeCardLassoObj.widgetEl : null;
      const activeDraggingCardEl = (typeof document !== 'undefined')
        ? document.querySelector('#problemCardWidget.is-dragging-card, #graphCardWidget.is-dragging-card, .extra-problem-card-widget.is-dragging-card, .extra-graph-card-widget.is-dragging-card')
        : null;
      const isActiveCardDragOrManipGesture = Boolean(
        !forceClickDown && (
          activeDraggingCardEl ||
          (this._isDraggingOrResizingAnyCard && this._activeCardResizeEl) ||
          (this._isInteractingWithPipCard && this._activePipInteractionCardEl)
        )
      );
      const isActiveLassoDragGesture = Boolean(!forceClickDown && (isMainCanvasLassoActive || activeCardLassoWidget));
      const isActiveMainCanvasPan = Boolean(
        !forceClickDown &&
        !isPointerUp &&
        !(rawPointerType === 'mouse' && typeof e.buttons === 'number' && e.buttons === 0) &&
        !this.isDrawingInk &&
        !this._isTemporaryStylusEraser &&
        (this.isPanning || this.isBoardPanning)
      );

      // 1) 호스트 전용 컨트롤(상단 🔴 LIVE 알약, 녹화 버튼, PDF 뷰어 모달, 타이틀바, 보관함/공유 버튼) 위에서는 포인터 숨김
      const hasOpenConfirmBackdrop = Boolean(
        typeof document !== 'undefined' && (
          document.getElementById('modalCloudDupResolve') ||
          document.querySelector('.cloud-dup-modal-backdrop') ||
          document.querySelector('#gdeskExitConfirmOverlay.is-open')
        )
      );
      const isHostOnlyHiddenTarget = !isActiveLassoDragGesture && !isActiveCardDragOrManipGesture && !isActiveMainCanvasPan && Boolean(
        this.isPdfModalOpen ||
        hasOpenConfirmBackdrop ||
        (tEl && typeof tEl.closest === 'function' && (
          tEl.closest('#liveBroadcastStatusPill') ||
          tEl.closest('.pdf-modal-backdrop') ||
          tEl.closest('#modalPdfViewer') ||
          tEl.closest('.cloud-dup-modal-backdrop') ||
          tEl.closest('#modalCloudDupResolve') ||
          tEl.closest('#gdeskExitConfirmOverlay') ||
          tEl.closest('#gdeskUpdatePopover') ||
          tEl.closest('#graphlyDesktopTitlebar') ||
          tEl.closest('.audio-sync-floating-bar') ||
          tEl.closest('#audioSyncFloatingBar') ||
          tEl.closest('#btnAudioCenterPlayPause') ||
          tEl.closest('#wrapAudioRecordToggle') ||
          tEl.closest('#panelAudioRecordActions') ||
          tEl.closest('#wrapStealthRecordDot') ||
          tEl.closest('#panelStealthRecordActions') ||
          tEl.closest('#btnQuickOpenViewer') ||
          tEl.closest('#btnQuickOriginSolution') ||
          tEl.closest('#btnExport') ||
          tEl.closest('#btnCloudHub')
        ))
      );
      if (isHostOnlyHiddenTarget) {
        applyClassified(false, { hidden: true });
        return;
      }

      // 2) 카드 이동·리사이즈 중 최우선 포인터 잠금
      if (activeDraggingCardEl) {
        const barKey = (typeof this.getAudioCardKey === 'function' && this.getAudioCardKey(activeDraggingCardEl)) || activeDraggingCardEl.id || '';
        applyClassified(!isPointerUp, {
          uiBarId: barKey,
          cursorKind: isPointerUp ? 'grab' : 'grabbing',
          uiScreen: true
        });
        return;
      }
      if (this._isDraggingOrResizingAnyCard && this._activeCardResizeEl) {
        const rzEl = this._activeCardResizeEl;
        const barKey = (typeof this.getAudioCardKey === 'function' && this.getAudioCardKey(rzEl)) || rzEl.id || '';
        applyClassified(!isPointerUp, {
          uiBarId: barKey,
          cursorKind: 'nwse-resize',
          uiScreen: true
        });
        return;
      }

      // 3) 칠판 노란 가림막 스티커 호버/클릭 (손가락 pointer)
      const blindStickerHit = (!isMainCanvasLassoActive && !activeCardLassoWidget && !isActiveMainCanvasPan && (!this.isInkMode || (this.activeInkTool !== 'sticker' && this.activeInkTool !== 'eraser')))
        ? (tEl && typeof tEl.closest === 'function' && tEl.closest('.workspace-sticker-item:not(.revealed), .card-sticker-item:not(.revealed)'))
        : null;
      if (blindStickerHit && !blindStickerHit.closest('#problemCardWidget, #graphCardWidget, .extra-problem-card-widget, .extra-graph-card-widget')) {
        const isDownSt = isPointerUp ? false : Boolean(forceClickDown || (typeof e.buttons === 'number' && e.buttons > 0));
        applyClassified(isDownSt, { cursorKind: 'pointer' });
        return;
      }

      // 4) 600ms 2단 도넛 퀵 팔레트 (#quickDonutPaletteOverlay)
      if (
        this.isQuickDonutPaletteOpen &&
        (this._quickDonutIsSwipeSelecting || (tEl && typeof tEl.closest === 'function' && tEl.closest('#quickDonutPaletteOverlay')))
      ) {
        const qdCenter = this._quickDonutCenter;
        const unx = qdCenter ? r4((e.clientX - (qdCenter.x - 104)) / 208) : undefined;
        const uny = qdCenter ? r4((e.clientY - (qdCenter.y - 104)) / 208) : undefined;
        const isDownQd = isPointerUp
          ? false
          : Boolean(this._quickDonutIsSwipeSelecting || forceClickDown || (typeof e.buttons === 'number' && e.buttons > 0));
        const qdHit = (typeof this.hitTestQuickDonutPaletteAt === 'function')
          ? this.hitTestQuickDonutPaletteAt(e.clientX, e.clientY)
          : null;
        applyClassified(isDownQd, {
          uiBarId: 'quickDonutPaletteOverlay',
          unx,
          uny,
          cursorKind: (this._quickDonutIsSwipeSelecting || qdHit) ? 'pointer' : 'arrow',
          uiScreen: true
        });
        return;
      }

      // 5) 리플레이 표준 규격 시각화 도구 모달 (N축 합성함수 · 쌓기나무 · 정규분포 · 입체도형 전개도)
      const activeReplayTool = (typeof this._getActiveReplayableToolkitTool === 'function')
        ? this._getActiveReplayableToolkitTool()
        : null;
      const activeReplayModalEl = (activeReplayTool && typeof activeReplayTool.getModalBackdropElement === 'function')
        ? activeReplayTool.getModalBackdropElement()
        : null;
      if (activeReplayTool && activeReplayModalEl && activeReplayModalEl.style.display !== 'none') {
        const isDownTk = isPointerUp ? false : Boolean(forceClickDown || (typeof e.buttons === 'number' && e.buttons > 0));
        const tkKind = (typeof activeReplayTool.getActiveCursorKind === 'function')
          ? activeReplayTool.getActiveCursorKind(tEl, isDownTk, e.clientX, e.clientY)
          : (isDownTk ? 'pointer' : 'arrow');
        const boxEl = (typeof activeReplayTool.getModalBoxElement === 'function')
          ? activeReplayTool.getModalBoxElement()
          : activeReplayModalEl;
        let tkNx;
        let tkNy;
        if (boxEl && typeof boxEl.getBoundingClientRect === 'function') {
          const br = boxEl.getBoundingClientRect();
          if (br.width > 4 && br.height > 4) {
            tkNx = r4(Math.max(-0.5, Math.min(1.5, (e.clientX - br.left) / br.width)));
            tkNy = r4(Math.max(-0.5, Math.min(1.5, (e.clientY - br.top) / br.height)));
          }
        }
        const isCanvasOrRangeManip = Boolean(
          tkKind === 'grabbing' ||
          tkKind === 'grab' ||
          tkKind === 'crosshair' ||
          (tEl && tEl.tagName === 'INPUT')
        );
        const modalBarId = activeReplayModalEl.id || activeReplayTool.id;
        const uiMeta = (isCanvasOrRangeManip || typeof this._extractAudioUiTargetMeta !== 'function')
          ? { uiBarId: modalBarId }
          : this._extractAudioUiTargetMeta(tEl, e.clientX, e.clientY);
        applyClassified(isDownTk, {
          ...uiMeta,
          uiBarId: modalBarId,
          tkModalId: activeReplayTool.id,
          tkNx,
          tkNy,
          cursorKind: tkKind,
          uiScreen: true
        });
        return;
      }

      // 6) 학생 화면에 표시되지 않는 호스트 전용 팝업/모달(내 클립, 슬라이드 그리드, 설정/보관함/공유 모달) 조작 시 [▶ 영상보기]와 동일하게 🔍 탐색(search) 커서 표시
      const unrenderedPopKind = (typeof this._detectActiveUnrenderedPopupKind === 'function')
        ? this._detectActiveUnrenderedPopupKind()
        : null;
      const isInsideUnrenderedPopup = Boolean(
        unrenderedPopKind &&
        tEl &&
        typeof tEl.closest === 'function' &&
        tEl.closest('#inkClipsPopover, .ink-clips-popover, #modalSaveInkClip, #panelQuickExport, #pdfBoardGridPopover, #playlistGridPopover, #playlistAddSlideMenu, .smart-modal-backdrop:not([data-toolkit-replay-modal])')
      );
      if (isInsideUnrenderedPopup) {
        applyClassified(false, { cursorKind: 'search', uiScreen: true });
        return;
      }

      // 7) 툴바 · 레일 · 서랍 · 미니리모컨 · 슬라이드바 · 컨텍스트바 · 팝오버 시맨틱 버튼 호버 & 클릭!
      const directUiHit = !(this._isInteractingWithPipCard && this._activePipInteractionCardEl) &&
        !isMainCanvasLassoActive &&
        !activeCardLassoWidget &&
        !isActiveMainCanvasPan &&
        Boolean(tEl && typeof tEl.closest === 'function' && (
          tEl.closest('.quick-pill-remote') ||
          tEl.closest('#quickPillRemote') ||
          tEl.closest('.sidebar-rail') ||
          tEl.closest('#sidebarRail') ||
          tEl.closest('.rail-dock') ||
          tEl.closest('#railDock') ||
          tEl.closest('.rail-drawer') ||
          tEl.closest('#railDrawer') ||
          tEl.closest('#railAddTargetPopover') ||
          tEl.closest('#railResetBoardPopover') ||
          tEl.closest('.canvas-quick-toolbar') ||
          tEl.closest('#rightActionToolbar') ||
          tEl.closest('.quick-flyout-panel') ||
          tEl.closest('#panelQuickTheme') ||
          tEl.closest('.ink-floating-toolbar') ||
          tEl.closest('#inkFloatingToolbar') ||
          tEl.closest('#inkSizeFlyout') ||
          tEl.closest('.ink-size-flyout') ||
          tEl.closest('.lesson-playlist-nav-bar') ||
          tEl.closest('#lessonPlaylistNavBar') ||
          tEl.closest('.curve-context-bar') ||
          tEl.closest('#curveContextBar') ||
          tEl.closest('#ctxSymmetryPopover') ||
          tEl.closest('#ctxAbsPopover') ||
          tEl.closest('.lasso-action-floating-bar') ||
          tEl.closest('#lassoActionFloatingBar') ||
          tEl.closest('#inkShapesPopover') ||
          tEl.closest('.ink-shapes-popover') ||
          tEl.closest('.graph-snap-floating-bar') ||
          tEl.closest('#graphSnapFloatingBar') ||
          tEl.closest('#pdfToGraphCropFloatingBar') ||
          tEl.closest('.pw-region-popover') ||
          tEl.closest('#pwRegionPopover') ||
          tEl.closest('#btnRestoreAllUITab') ||
          tEl.closest('#headerShowTab') ||
          tEl.closest('header')
        ));
      if (directUiHit) {
        const isDragHandle = Boolean(tEl.closest('.ink-dock-drag-handle, .pill-drag-handle, .pill-remote-drag-handle'));
        const isInteractiveBtn = Boolean(tEl.closest(
          'button, a, label, input, select, summary, [role="button"], .func-btn, .preset-card, .rail-btn, .ink-tool-btn, .ink-color-dot, .lasso-color-dot, .pill-mod-chip, .pill-remote-btn, .pill-color-dot, .pill-remote-swap-btn, .pill-remote-expand-btn, .pill-remote-close-btn, .theme-chip, .ink-size-btn, .single-line-step-btn, .quick-fab-btn, .slide-num-chip, .cat-tab-btn, .card-btn, .pip-pop-btn, .ctx-btn, .lasso-action-btn, .pw-popover-item, .custom-preset-chip, .export-preset-btn'
        ));
        const isDownUI = isPointerUp ? false : Boolean(forceClickDown || (typeof e.buttons === 'number' && e.buttons > 0));
        const uiCursorKind = isDragHandle
          ? (isDownUI ? 'grabbing' : 'grab')
          : (isInteractiveBtn ? 'pointer' : 'arrow');
        const uiMeta = (typeof this._extractAudioUiTargetMeta === 'function')
          ? this._extractAudioUiTargetMeta(tEl, e.clientX, e.clientY)
          : {};
        applyClassified(isDownUI, { ...uiMeta, cursorKind: uiCursorKind, uiScreen: true });
        return;
      }

      // 8) 문제 카드 & PiP 그래프 카드 (리사이즈 핸들 · 상단 버튼 · 본문 필기/조작 · 헤더 드래그)
      const cardEl = (isMainCanvasLassoActive || isActiveMainCanvasPan)
        ? null
        : ((this._isInteractingWithPipCard && this._activePipInteractionCardEl)
          ? this._activePipInteractionCardEl
          : (activeCardLassoWidget || ((tEl && typeof tEl.closest === 'function')
            ? tEl.closest('#problemCardWidget, #graphCardWidget, .extra-problem-card-widget, .extra-graph-card-widget')
            : null)));
      if (cardEl) {
        const isCardLockedGesture = Boolean(this._isInteractingWithPipCard || activeCardLassoWidget === cardEl);
        const isDownCard = isPointerUp
          ? false
          : Boolean(forceClickDown || isCardLockedGesture || (typeof e.buttons === 'number' && e.buttons > 0));
        const cardBarKey = (typeof this.getAudioCardKey === 'function' && this.getAudioCardKey(cardEl)) || cardEl.id || '';

        if (!isCardLockedGesture && tEl && typeof tEl.closest === 'function' && tEl.closest('.problem-card-resize-handle, .card-resize-handle')) {
          applyClassified(isDownCard, { uiBarId: cardBarKey, cursorKind: 'nwse-resize', uiScreen: true });
          return;
        }
        if (!isCardLockedGesture && tEl && typeof tEl.closest === 'function' && tEl.closest('button, .card-btn, .pip-pop-btn, .pip-hdr-popover, .problem-card-actions button')) {
          const uiMeta = (typeof this._extractAudioUiTargetMeta === 'function')
            ? this._extractAudioUiTargetMeta(tEl, e.clientX, e.clientY)
            : {};
          applyClassified(isDownCard, { ...uiMeta, uiBarId: uiMeta.uiBarId || cardBarKey, cursorKind: 'pointer', uiScreen: true });
          return;
        }
        if (!cardEl.classList.contains('minimized')) {
          const bodyEl = cardEl.querySelector('.problem-card-body');
          if (bodyEl) {
            const rect = bodyEl.getBoundingClientRect();
            const inBodyRect = Boolean(
              rect.width > 0 &&
              rect.height > 0 &&
              (isCardLockedGesture || (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom))
            );
            if (inBodyRect) {
              const clampMin = isCardLockedGesture ? -0.25 : 0;
              const clampMax = isCardLockedGesture ? 1.25 : 1;
              const nx = r4(Math.max(clampMin, Math.min(clampMax, (e.clientX - rect.left) / rect.width)));
              const ny = r4(Math.max(clampMin, Math.min(clampMax, (e.clientY - rect.top) / rect.height)));
              const isLaser = Boolean((this.isInkMode && this.activeInkTool === 'laser') || cardEl.classList.contains('card-laser-active'));
              const isCardStickerClick = Boolean(blindStickerHit && blindStickerHit.closest('.problem-card-body') === bodyEl);
              const isCardInkOn = Boolean(
                cardEl.classList.contains('card-ink-active') &&
                this.isInkMode &&
                (this.activeInkTool === 'pen' || this.activeInkTool === 'highlighter' || this.activeInkTool === 'eraser' || this.activeInkTool === 'lasso' || this.activeInkTool === 'sticker')
              );
              let cardBodyKind = isDownCard ? 'grabbing' : 'grab';
              if (isCardStickerClick) {
                cardBodyKind = 'pointer';
              } else if (isLaser) {
                cardBodyKind = 'laser';
              } else if (isCardInkOn) {
                if (this.activeInkTool === 'sticker') {
                  cardBodyKind = 'crosshair';
                } else if (this.activeInkTool === 'lasso') {
                  const lc = (cardEl.dataset && cardEl.dataset.lassoCursor) || 'crosshair';
                  cardBodyKind = lc === 'rotating'
                    ? (isPointerUp ? 'grab' : 'grabbing')
                    : (lc === 'rotate' ? 'grab' : (lc === 'nwse' ? 'nwse-resize' : (lc === 'nesw' ? 'nesw-resize' : (lc === 'move' ? 'move' : 'crosshair'))));
                } else if (this.activeInkTool === 'pen') {
                  cardBodyKind = this.isPenDashed ? 'pen_dashed' : 'pen';
                } else {
                  cardBodyKind = this.activeInkTool;
                }
              }
              applyClassified(isDownCard, {
                cardKey: cardBarKey,
                nx,
                ny,
                isLaser,
                cursorKind: cardBodyKind
              });
              return;
            }
          }
        }
        applyClassified(isDownCard, {
          uiBarId: cardBarKey,
          cursorKind: isDownCard ? 'grabbing' : 'grab',
          uiScreen: true
        });
        return;
      }

      // 9) 메인 칠판 / 좌표계 캔버스 호버 & 그래프 극점 · 곡선 · 올가미 · 필기 조작
      const isDownCanvas = isPointerUp
        ? false
        : Boolean(
          forceClickDown ||
          this.isDrawingInk ||
          this.isStylusDrawing ||
          this.isLassoSelecting ||
          this.isDraggingLassoSelection ||
          this.isResizingLassoSelection ||
          this.isRotatingLassoSelection ||
          this.draggedHandleIdx !== null ||
          this.isDraggingCurve ||
          this.activePwDragIdx !== null ||
          this.isPanning ||
          this.isBoardPanning ||
          this._isInteractingWithPipCard ||
          (typeof e.buttons === 'number' && e.buttons > 0)
        );
      const isExplicitForceCanvasPanDown = Boolean(
        forceClickDown &&
        !isPointerUp &&
        tEl === this.canvas &&
        !this.isScreenAnnotateMode &&
        (
          (this.isSpacePressed && (rawPointerType === 'pen' || rawPointerType === 'touch' || e.button === 0)) ||
          e.button === 1
        )
      );
      applyClassified(isDownCanvas, isExplicitForceCanvasPanDown ? { cursorKind: 'grabbing' } : null);
    }

    _resolveHostCursorMode(activeInfo, laserInfo) {
      if (laserInfo) return 'laser';
      const ptr = this._hostPointerState;
      if ((ptr.hidden || !ptr.inside) && !activeInfo) return 'hidden';
      if (ptr.pointerType === 'touch' && !ptr.down && !activeInfo) return 'hidden';
      if (this.isErasingInk || this._problemCardStylusEraser || this._nativeCursorTempEraser || this._isTemporaryStylusEraser) {
        if (!ptr.uiScreen) return 'eraser';
      }
      if (activeInfo && activeInfo.stroke) {
        if (activeInfo.stroke.isHighlighter) return 'highlighter';
        return activeInfo.stroke.isDashed ? 'pen_dashed' : 'pen';
      }
      return ptr.cursorKind || 'arrow';
    }

    _buildHostSemanticCursorPacket(hostNowMs, activeInfo, laserInfo) {
      const ptr = this._hostPointerState;
      const cursorMode = this._resolveHostCursorMode(activeInfo, laserInfo);
      const isDrawingNow = Boolean(activeInfo || laserInfo || ptr.down);
      const effColor = (cursorMode === 'laser' || ptr.isLaser)
        ? '#dc2626'
        : String(this.currentInkColor || '#00d2d3');

      const pkt = {
        t: hostNowMs,
        mode: cursorMode,
        cursorKind: cursorMode,
        x: ptr.x,
        y: ptr.y,
        drawing: isDrawingNow,
        color: effColor,
        pt: ptr.pt || 'm',
        target: laserInfo ? laserInfo.target : (activeInfo ? activeInfo.target : 'main')
      };

      if (cursorMode !== 'hidden') {
        if (ptr.uiScreen) {
          pkt.uiScreen = true;
          if (ptr.uiBarId) pkt.uiBarId = ptr.uiBarId;
          if (ptr.uiBtnKey) pkt.uiBtnKey = ptr.uiBtnKey;
          if (typeof ptr.unx === 'number') pkt.unx = ptr.unx;
          if (typeof ptr.uny === 'number') pkt.uny = ptr.uny;
          if (typeof ptr.bnx === 'number') pkt.bnx = ptr.bnx;
          if (typeof ptr.bny === 'number') pkt.bny = ptr.bny;
          if (ptr.tkModalId) {
            pkt.tkModalId = ptr.tkModalId;
            if (typeof ptr.tkNx === 'number') pkt.tkNx = ptr.tkNx;
            if (typeof ptr.tkNy === 'number') pkt.tkNy = ptr.tkNy;
          }
        } else if (ptr.cardKey && typeof ptr.nx === 'number' && typeof ptr.ny === 'number') {
          pkt.cardKey = ptr.cardKey;
          pkt.nx = ptr.nx;
          pkt.ny = ptr.ny;
        }
        if (laserInfo) {
          pkt.laserId = laserInfo.laserId;
          pkt.laserPts = laserInfo.pts;
        }
      }
      return sanitizeForRtdb(pkt);
    }

    // 버튼 진입(아이콘 전환/호버 점등) 및 클릭(down/up) 상태 전이 시 36ms 폴링을 기다리지 않고 즉시 송출!
    _flushHostSemanticCursorImmediateIfNeeded(phase = 'move') {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || this._liveIsRtdbReconnecting || this._hostInScreenAnnotatePause) return;
      if ((this._liveViewerCount || 0) <= 0 || this._hostSlideSwitchDebounceTimer || this._hostFullSnapshotInFlight) return;
      if (this.isDrawingInk || this._isDrawingCardInk) return;

      const ptr = this._hostPointerState;
      const stateSig = `${ptr.hidden ? 1 : 0}|${ptr.cursorKind}|${ptr.down ? 1 : 0}|${ptr.uiBtnKey}|${ptr.uiBarId}|${ptr.tkModalId}|${ptr.cardKey}`;
      if (stateSig === this._hostLastImmediateCursorStateSig) return;

      const pNow = nowPerfMs();
      const isClickTransition = (phase === 'down' || phase === 'up' || phase === 'leave');
      if (!isClickTransition && (pNow - (this._hostLastImmediateCursorPerfMs || 0) < 16)) return;

      this._hostLastImmediateCursorStateSig = stateSig;
      this._hostLastImmediateCursorPerfMs = pNow;

      const hostNowMs = this._getHostLiveClockMs();
      const laserInfo = this._detectHostActiveLaserInfo();
      const cursorPkt = this._buildHostSemanticCursorPacket(hostNowMs, null, laserInfo);
      this._hostLastCursorPos = { x: ptr.x, y: ptr.y };
      this._hostLastSentCursorAtMs = hostNowMs;
      this._hostLastCursorSig = `${stateSig}|${ptr.x},${ptr.y}|${this.currentInkColor || ''}`;
      this._liveRoomRef.child('stream/cursor').set(cursorPkt).catch(() => { });
    }

    _tickHostLiveBroadcaster() {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || this._liveIsRtdbReconnecting || this._hostInScreenAnnotatePause) return;

      // 💰 [서버비 방어 ①]: 시청자 0명 대기 중에는 스트림·스냅샷 네트워크 쓰기 100% 휴면 (0 Byte/s)
      if ((this._liveViewerCount || 0) <= 0) {
        return;
      }

      const hostNowMs = this._getHostLiveClockMs();
      const idInfo = this._getCurrentHostSlideIdentity();

      // Track C: 슬라이드 전환 / 새 파일 열기 / 통페이지 PDF 변경 감지 (220ms 디바운스)
      if (idInfo.slideSig !== this._hostActiveSlideSig) {
        this._hostActiveSlideSig = idInfo.slideSig;
        this._hostActiveSlideUid = idInfo.slideUid;
        if (this._hostSlideSwitchDebounceTimer) {
          clearTimeout(this._hostSlideSwitchDebounceTimer);
        }
        this._hostSlideSwitchDebounceTimer = setTimeout(() => {
          this._hostSlideSwitchDebounceTimer = null;
          if (!this.isLiveBroadcasting || (this._liveViewerCount || 0) <= 0) return;
          this._pushHostFullLiveSnapshot('slide_switch').catch(() => { });
        }, LIVE_SLIDE_SWITCH_DEBOUNCE_MS);
        return;
      }

      if (this._hostSlideSwitchDebounceTimer || this._hostFullSnapshotInFlight) {
        return;
      }

      const cadence = this._getHostAdaptiveCadence();
      const activeInfo = this._detectHostActiveUncommittedStroke();

      // 매 16ms 틱마다 현재 활성 획의 새로 늘어난 점에 정확한 타임스탬프(_lt)를 즉시 스탬핑!
      if (activeInfo && activeInfo.stroke) {
        this._stampHostStrokePointsTimeline(activeInfo.stroke, hostNowMs);
      }

      // Track A-1: 확정 획 추가 · 지우개 · 올가미 종료 · Undo/Redo O(1) 증분 커밋
      // - 메인 칠판 올가미(이동/회전/크기/반전)는 60fps opId 행렬 스트림으로 실시간 전송하고 pointerup 즉시 최종 좌표 1회 커밋
      // - 카드 내부 올가미(_activeCardLasso) 및 호 곡률 핸들(_isDraggingArcEditHandle)은 48ms(20Hz) 주기로 실시간 증분 송출
      const inMainMatrixLasso = this._isHostActivelyTransformingMainLassoWithMatrix();
      const inMinorTransform = !inMainMatrixLasso && this._isHostActivelyTransformingMinorInks();
      const allowIncrementalNow = !inMainMatrixLasso && (
        !inMinorTransform ||
        (hostNowMs - (this._hostLastMinorTransformInkSyncAtMs || 0) >= 48)
      );
      if (allowIncrementalNow) {
        if (inMinorTransform) {
          this._hostLastMinorTransformInkSyncAtMs = hostNowMs;
        }
        this._syncHostCommittedInksIncremental(activeInfo, hostNowMs);
      } else if (!activeInfo && this._hostHadLiveStrokeOnWire) {
        this._hostHadLiveStrokeOnWire = false;
        this._hostLastLiveStrokeSig = '';
        this._liveRoomRef.child('stream/liveStroke').set(null).catch(() => { });
      }

      // Track A-2: 진행 중 펜 획 (30ms 간격 · 96점 슬라이딩 윈도우 + 점별 dt 송출)
      if (activeInfo && (hostNowMs - this._hostLastSentStrokeAtMs >= cadence.strokeMs)) {
        const pkt = this._buildLiveStrokeStreamPacket(activeInfo, hostNowMs);
        if (pkt) {
          const lastPt = (Array.isArray(pkt.pts) && pkt.pts.length > 0) ? pkt.pts[pkt.pts.length - 1] : null;
          const sig = `${pkt.id}|${pkt.target}|${pkt.totalRawCount}|${pkt.isShape ? 1 : 0}|${pkt.shapeType}|${lastPt ? lastPt.slice(0, 3).join(',') : ''}|${pkt.shape ? JSON.stringify(pkt.shape) : ''}|${pkt.cardShape ? JSON.stringify(pkt.cardShape) : ''}`;
          if (sig !== this._hostLastLiveStrokeSig) {
            this._hostLastLiveStrokeSig = sig;
            this._hostLastSentStrokeAtMs = hostNowMs;
            this._hostHadLiveStrokeOnWire = true;
            this._liveRoomRef.child('stream/liveStroke').set(pkt).catch(() => { });
          }
        }
      }

      // Track A-3: 레이저 포인터 · 13종 시맨틱 커서 · 버튼 호버/클릭 하이라이트 타임스탬프 스트림
      const laserInfo = this._detectHostActiveLaserInfo();
      const cursorMode = this._resolveHostCursorMode(activeInfo, laserInfo);
      const ptr = this._hostPointerState;
      const isPureHover = (!activeInfo && !laserInfo && !ptr.down);
      const effCursorInterval = isPureHover ? cadence.hoverMs : cadence.cursorMs;

      if (hostNowMs - this._hostLastSentCursorAtMs >= effCursorInterval) {
        const px = ptr.x;
        const py = ptr.y;
        const moveDist = Math.hypot(px - this._hostLastCursorPos.x, py - this._hostLastCursorPos.y);
        const semanticSig = `${cursorMode}|${ptr.down ? 1 : 0}|${ptr.uiBtnKey}|${ptr.uiBarId}|${ptr.tkModalId}|${ptr.cardKey}`;
        const prevSemChanged = (semanticSig !== this._hostLastImmediateCursorStateSig);
        const allowByDist = !isPureHover || cursorMode === 'hidden' || prevSemChanged || moveDist >= cadence.hoverMinDist;

        if (allowByDist) {
          const isDrawingNow = Boolean(activeInfo || laserInfo || ptr.down);
          const laserTail = (laserInfo && laserInfo.pts.length > 0) ? laserInfo.pts[laserInfo.pts.length - 1].join(',') : '';
          const cSig = `${semanticSig}|${isDrawingNow ? 1 : 0}|${px},${py}|${ptr.nx},${ptr.ny}|${ptr.tkNx},${ptr.tkNy}|${this.currentInkColor || ''}|${laserInfo ? `${laserInfo.laserId}:${laserInfo.pts.length}:${laserTail}` : ''}`;
          if (cSig !== this._hostLastCursorSig) {
            this._hostLastImmediateCursorStateSig = semanticSig;
            this._hostLastCursorSig = cSig;
            this._hostLastCursorPos = { x: px, y: py };
            this._hostLastSentCursorAtMs = hostNowMs;

            const cursorPkt = this._buildHostSemanticCursorPacket(hostNowMs, activeInfo, laserInfo);
            this._liveRoomRef.child('stream/cursor').set(cursorPkt).catch(() => { });
          }
        }
      }

      // Track B: 그래프 극점 · 곡선 이동 · 카드 · 미니리모컨 · 올가미 · 도넛 팔레트 · 시각화 모달 델타 (36ms 고밀도 송출)
      const isBusyDrawing = !this.isQuickDonutPaletteOpen && Boolean(this.isDrawingInk || this._isDrawingCardInk || this.currentMainLaserStroke);
      if (!isBusyDrawing && (hostNowMs - this._hostLastSentDynKfAtMs >= cadence.dynKfMs)) {
        this._hostLastSentDynKfAtMs = hostNowMs;
        this._sampleAndPushHostDynKeyframeDelta(idInfo.slideUid, hostNowMs);
      }
    }

    _sampleAndPushHostDynKeyframeDelta(slideUid, hostNowMs) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || typeof this._captureAudioWorkspaceKeyframe !== 'function') return;

      const curHiddenTools = (typeof this._sanitizeHiddenToolbarTokens === 'function')
        ? this._sanitizeHiddenToolbarTokens(this.userHiddenToolbarTools)
        : [];
      const curHiddenJson = JSON.stringify(curHiddenTools);
      if (curHiddenJson !== this._hostLastHiddenToolsJson) {
        this._hostLastHiddenToolsJson = curHiddenJson;
        this._liveRoomRef.update({
          'snapshot/hiddenTools': curHiddenTools,
          'snapshot/seq': ++this._hostSnapshotSeq
        }).catch(() => { });
      }

      const cleanKf = this._captureSanitizedHostWorkspaceKeyframe();
      if (!cleanKf) return;

      const nextTopoSig = this._computeCurrentHostCardTopologySig(cleanKf);
      if (nextTopoSig !== this._hostLastCardTopologySig) {
        this._hostLastCardTopologySig = nextTopoSig;
        this.syncLiveSlideAssets().then((refs) => {
          if (!this.isLiveBroadcasting || !this._liveRoomRef) return;
          this._liveRoomRef.update({
            'snapshot/cardAssetRefs': sanitizeForRtdb(refs),
            'snapshot/seq': ++this._hostSnapshotSeq
          }).catch(() => { });
        }).catch(() => { });
      }

      let totalChanges = 0;
      const keys = Object.keys(cleanKf);
      let dirtyState = this._hostDirtyDynKfState;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const val = cleanKf[k];
        const nextJson = JSON.stringify(val);
        const prevJson = this._hostBaseKfFieldJson.get(k);
        if (nextJson !== prevJson) {
          this._hostBaseKfFieldJson.set(k, nextJson);
          totalChanges++;
          if (!dirtyState) {
            dirtyState = { patch: {}, emptyArrs: new Set(), nullKeys: new Set() };
            this._hostDirtyDynKfState = dirtyState;
          }
          if (val === null) {
            delete dirtyState.patch[k];
            dirtyState.emptyArrs.delete(k);
            dirtyState.nullKeys.add(k);
          } else if (Array.isArray(val) && val.length === 0) {
            delete dirtyState.patch[k];
            dirtyState.nullKeys.delete(k);
            dirtyState.emptyArrs.add(k);
          } else {
            dirtyState.nullKeys.delete(k);
            dirtyState.emptyArrs.delete(k);
            dirtyState.patch[k] = val;
          }
        }
      }

      if (totalChanges === 0 || !dirtyState) return;

      const cumPatchKeys = Object.keys(dirtyState.patch);
      const cumEmptyArrs = Array.from(dirtyState.emptyArrs);
      const cumNullKeys = Array.from(dirtyState.nullKeys);

      const dynPayload = {
        seq: ++this._hostStreamSeq,
        t: hostNowMs,
        slideUid: String(slideUid || '')
      };
      if (cumPatchKeys.length > 0) dynPayload.patch = { ...dirtyState.patch };
      if (cumEmptyArrs.length > 0) dynPayload.emptyArrs = cumEmptyArrs;
      if (cumNullKeys.length > 0) dynPayload.nullKeys = cumNullKeys;

      this._liveRoomRef.child('stream/dynKf').set(dynPayload).catch(() => { });

      // 조작 종료 후 380ms 유휴 시 snapshot/kf에 변경 필드만 조용히 병합 확정
      if (this._hostDynKfCommitIdleTimer) {
        clearTimeout(this._hostDynKfCommitIdleTimer);
      }
      this._hostDynKfCommitIdleTimer = setTimeout(() => {
        this._hostDynKfCommitIdleTimer = null;
        if (!this.isLiveBroadcasting || !this._liveRoomRef || !this._hostDirtyDynKfState) return;
        const settled = this._hostDirtyDynKfState;
        this._hostDirtyDynKfState = null;
        const kfUpdates = {};
        let writeKeyCount = 0;
        const pKeys = Object.keys(settled.patch);
        for (let i = 0; i < pKeys.length; i++) {
          const dk = pKeys[i];
          kfUpdates[`snapshot/kf/${dk}`] = settled.patch[dk];
          writeKeyCount++;
        }
        for (const ek of settled.emptyArrs) {
          kfUpdates[`snapshot/kf/${ek}`] = null;
          writeKeyCount++;
        }
        for (const nk of settled.nullKeys) {
          kfUpdates[`snapshot/kf/${nk}`] = null;
          writeKeyCount++;
        }
        if (writeKeyCount === 0) return;
        kfUpdates['snapshot/seq'] = ++this._hostSnapshotSeq;
        kfUpdates['snapshot/ht'] = this._getHostLiveClockMs();
        kfUpdates['stream/dynKf'] = null;
        this._liveRoomRef.update(kfUpdates).catch(() => { });
      }, 380);
    }

    // =========================================================================
    // 📱 [Part B]: 학생 무음 60fps 타임라인 플레이아웃 뷰어 (Student Live Viewer)
    //   - 135ms 적응형 플레이아웃 클럭 · 다중 연속 획 플레이아웃 큐 · O(1) 1획 증분 베이킹 · _interpolateAudioWorkspaceKeyframes 직결
    // =========================================================================

    // 🎯 [1.00x 등속 잠금(Constant-Velocity PLL) 플레이아웃 클럭]:
    //   - 고무줄처럼 재생 속도를 1.8x ⇄ 0.7x로 가감속하던 36% 즉시 추적을 제거하고,
    //   - 최소 네트워크 전달 지연 포락선(_studentTargetOffsetMs)을 추적하되 필기 진행 중에는 ±3% 이내 초미세 드리프트만 허용해 선생님 실제 필기 리듬 1.00배속을 완벽 유지!
    _resetStudentPlayoutClock(initialHostMs = null) {
      const pNow = nowPerfMs();
      if (typeof initialHostMs === 'number' && Number.isFinite(initialHostMs) && initialHostMs >= 0) {
        const off = initialHostMs - pNow;
        this._studentClockInitialized = true;
        this._studentClockOffsetMs = off;
        this._studentTargetOffsetMs = off;
        this._studentLastPlayClockMs = initialHostMs - LIVE_PLAYOUT_BUFFER_MS;
        this._studentLastClockEvalPerfMs = pNow;
        this._studentLastPacketPerfMs = pNow;
      } else {
        this._studentClockInitialized = false;
        this._studentClockOffsetMs = 0;
        this._studentTargetOffsetMs = 0;
        this._studentLastPlayClockMs = 0;
        this._studentLastClockEvalPerfMs = 0;
        this._studentLastPacketPerfMs = 0;
      }
    }

    _observeHostTimestampOnStudent(hostTimeMs) {
      if (typeof hostTimeMs !== 'number' || !Number.isFinite(hostTimeMs) || hostTimeMs < 0) return;
      const pNow = nowPerfMs();
      const sampleOffset = hostTimeMs - pNow;

      if (!this._studentClockInitialized || Math.abs(sampleOffset - this._studentClockOffsetMs) > 1500) {
        this._studentClockInitialized = true;
        this._studentClockOffsetMs = sampleOffset;
        this._studentTargetOffsetMs = sampleOffset;
        this._studentLastPlayClockMs = hostTimeMs - LIVE_PLAYOUT_BUFFER_MS;
        this._studentLastClockEvalPerfMs = pNow;
        this._studentLastPacketPerfMs = pNow;
        return;
      }

      const idleGap = pNow - (this._studentLastPacketPerfMs || pNow);
      const isPenInAir = (this._studentLiveStrokeQueue.length === 0);
      const isIdleRestart = (
        idleGap > 1100 &&
        isPenInAir &&
        this._studentLiveKfTimeline.length <= 1
      );
      if (isIdleRestart) {
        this._studentClockOffsetMs = sampleOffset;
        this._studentTargetOffsetMs = sampleOffset;
        this._studentLastPlayClockMs = Math.max(this._studentLastPlayClockMs, hostTimeMs - LIVE_PLAYOUT_BUFFER_MS);
        this._studentLastClockEvalPerfMs = pNow;
        this._studentLastPacketPerfMs = pNow;
        return;
      }

      // 최소 전달 지연(가장 빨리 도착한 패킷) 포락선 추적 + 장시간 수정진동자 미세 클럭 오차만 0.8%로 서서히 흡수
      const prevTarget = (typeof this._studentTargetOffsetMs === 'number')
        ? this._studentTargetOffsetMs
        : this._studentClockOffsetMs;
      if (sampleOffset > prevTarget) {
        this._studentTargetOffsetMs = prevTarget + (sampleOffset - prevTarget) * 0.45;
      } else {
        this._studentTargetOffsetMs = prevTarget + (sampleOffset - prevTarget) * 0.008;
      }

      // 펜을 떼고 공중 이동 중인 휴지기에는 눈에 전혀 띄지 않으므로 오프셋 편차(>24ms)를 조용히 재정렬
      const targetDiff = this._studentTargetOffsetMs - this._studentClockOffsetMs;
      if (isPenInAir && this._studentLiveKfTimeline.length <= 1 && Math.abs(targetDiff) > 24) {
        this._studentClockOffsetMs += targetDiff * 0.35;
      }

      this._studentLastPacketPerfMs = pNow;
    }

    _getStudentPlayoutClockMs(perfTs = null) {
      if (!this._studentClockInitialized) return 0;
      const ts = (typeof perfTs === 'number') ? perfTs : nowPerfMs();
      const prevEvalTs = (typeof this._studentLastClockEvalPerfMs === 'number' && this._studentLastClockEvalPerfMs > 0)
        ? this._studentLastClockEvalPerfMs
        : ts;
      const wallDt = Math.max(0, Math.min(64, ts - prevEvalTs));
      this._studentLastClockEvalPerfMs = ts;

      // 필기/애니메이션 진행 중에는 프레임당 최대 ±3.5% 이내로만 오프셋을 미세 보정하여 1.00배속 등속 주행 보장!
      const targetOff = (typeof this._studentTargetOffsetMs === 'number')
        ? this._studentTargetOffsetMs
        : this._studentClockOffsetMs;
      const offErr = targetOff - this._studentClockOffsetMs;
      if (wallDt > 0 && Math.abs(offErr) > 18) {
        const maxSlew = wallDt * 0.035;
        const step = Math.max(-maxSlew, Math.min(maxSlew, offErr * 0.08));
        this._studentClockOffsetMs += step;
      }

      const rawPlay = (ts + this._studentClockOffsetMs) - LIVE_PLAYOUT_BUFFER_MS;
      const monoPlay = Math.max(this._studentLastPlayClockMs, rawPlay);
      this._studentLastPlayClockMs = monoPlay;
      return monoPlay;
    }

    async enterStudentLiveBroadcastViewer(roomId) {
      const cleanRoomId = String(roomId || '').trim();
      if (!/^lv_[A-Za-z0-9_-]{16,64}$/.test(cleanRoomId)) {
        this._releaseSharedViewerBootVeilSafe();
        return;
      }

      this._isStudentLiveViewerActive = true;
      this._studentLiveRoomId = cleanRoomId;
      this._studentLiveEnded = false;
      this._studentLiveSessionId = `vw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.add('student-live-viewer-mode');
      }

      if (typeof document !== 'undefined') {
        ['modalFirstWidePrompt', 'modalQuickGuide', 'modalCloudHub', 'modalShare'].forEach((id) => {
          const el = document.getElementById(id);
          if (el) {
            el.classList.remove('show', 'is-open');
            if (id === 'modalFirstWidePrompt' || id === 'modalQuickGuide') {
              el.style.display = 'none';
            }
          }
        });
      }

      const rtdb = await this._getLiveRtdbInstance(false);
      const roomRef = rtdb.ref(`live_rooms/${cleanRoomId}`);
      const presenceRoomRef = rtdb.ref(`live_presence/${cleanRoomId}`);
      this._studentLiveRoomRef = roomRef;

      const metaSnap = await roomRef.child('meta').once('value');
      const meta = (metaSnap && metaSnap.exists()) ? (metaSnap.val() || null) : null;
      if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= this._getLiveServerNowMs()) {
        this._handleStudentLiveSessionTerminated('ended');
        return;
      }

      this._studentLiveExpireAtMs = Number(meta.expireAt) || 0;
      const maxViewers = Math.max(1, Math.min(30, Number(meta.maxViewers) || 1));

      const claimedSlot = await this._claimStudentLivePresenceSlot(presenceRoomRef, maxViewers);
      if (claimedSlot < 0) {
        this._showStudentLiveStatusOverlay(
          'full',
          `현재 실시간 칠판 시청 인원(${maxViewers}명)이 가득 찼습니다.`,
          '빈 자리가 나면 링크를 다시 열어 입장할 수 있습니다.'
        );
        this._releaseSharedViewerBootVeilSafe();
        this._detachLiveServerOffsetListener();
        try { if (typeof rtdb.goOffline === 'function') rtdb.goOffline(); } catch (_) { }
        return;
      }

      this._requestStudentLiveWakeLock();
      this._bindStudentLiveLifecycleAndZoomKeys(presenceRoomRef, maxViewers);
      if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }
      this._setStudentLiveHudVisible(true, false);

      const initialSnap = await roomRef.child('snapshot').once('value');
      if (initialSnap && initialSnap.exists()) {
        await this._applyStudentFullSnapshotObject(initialSnap.val());
      } else {
        this._hideStudentLiveStatusOverlay();
      }
      this._releaseSharedViewerBootVeilSafe();

      this._attachStudentLiveRealtimeSubscriptions(rtdb, roomRef, presenceRoomRef, maxViewers);
    }

    async _claimStudentLivePresenceSlot(presenceRoomRef, maxViewers) {
      let existingMap = {};
      try {
        const pSnap = await presenceRoomRef.once('value');
        existingMap = (pSnap && pSnap.exists()) ? (pSnap.val() || {}) : {};
      } catch (_) { }

      const nowMs = this._getLiveServerNowMs();
      const emptySlots = [];
      const zombieSlots = [];
      const otherSlots = [];

      for (let i = 0; i < maxViewers; i++) {
        const cur = existingMap[i] || existingMap[String(i)];
        if (!cur || typeof cur !== 'object' || !cur.sessionId) {
          emptySlots.push(i);
        } else if (cur.sessionId === this._studentLiveSessionId) {
          emptySlots.unshift(i);
        } else {
          const lastSeen = Number(cur.lastSeenAt) || Number(cur.joinedAt) || 0;
          if (nowMs - lastSeen > LIVE_VIEWER_ZOMBIE_TAKEOVER_MS) {
            zombieSlots.push(i);
          } else {
            otherSlots.push(i);
          }
        }
      }

      const candidateOrder = [...emptySlots, ...zombieSlots, ...otherSlots];
      for (let idx = 0; idx < candidateOrder.length; idx++) {
        const slot = candidateOrder[idx];
        const slotRef = presenceRoomRef.child(String(slot));
        try {
          const result = await slotRef.transaction((current) => {
            const txNow = this._getLiveServerNowMs();
            if (current && typeof current === 'object' && current.sessionId && current.sessionId !== this._studentLiveSessionId) {
              const seen = Number(current.lastSeenAt) || Number(current.joinedAt) || 0;
              if (txNow - seen <= LIVE_VIEWER_ZOMBIE_TAKEOVER_MS) {
                return;
              }
            }
            return {
              slot,
              sessionId: this._studentLiveSessionId,
              joinedAt: (current && current.sessionId === this._studentLiveSessionId && Number(current.joinedAt)) ? Number(current.joinedAt) : txNow,
              lastSeenAt: txNow
            };
          }, undefined, false);

          if (result && result.committed && result.snapshot && result.snapshot.val() && result.snapshot.val().sessionId === this._studentLiveSessionId) {
            this._studentLiveSlotIdx = slot;
            this._studentLiveSlotRef = slotRef;
            try { slotRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
            this._startStudentLiveHeartbeat();
            return slot;
          }
        } catch (_) {
        }
      }
      return -1;
    }

    _touchStudentLivePresenceHeartbeatNow() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !this._studentLiveSlotRef || this._studentLiveSlotIdx < 0) {
        return Promise.resolve(false);
      }
      const slot = this._studentLiveSlotIdx;
      const sid = this._studentLiveSessionId;
      try { this._studentLiveSlotRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
      return this._studentLiveSlotRef.transaction((cur) => {
        const nowMs = this._getLiveServerNowMs();
        if (!cur || cur.sessionId === sid || (nowMs - (Number(cur.lastSeenAt) || 0) > LIVE_VIEWER_ZOMBIE_TAKEOVER_MS)) {
          return {
            slot,
            sessionId: sid,
            joinedAt: (cur && cur.sessionId === sid && Number(cur.joinedAt)) ? Number(cur.joinedAt) : nowMs,
            lastSeenAt: nowMs
          };
        }
        return;
      }, undefined, false).then((r) => Boolean(r && r.committed), () => false);
    }

    async _checkStudentRoomMetaStillLive() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !this._studentLiveRoomRef) return false;
      try {
        const metaSnap = await this._studentLiveRoomRef.child('meta').once('value');
        const meta = (metaSnap && metaSnap.exists()) ? metaSnap.val() : null;
        if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= this._getLiveServerNowMs()) {
          this._handleStudentLiveSessionTerminated('ended');
          return false;
        }
        if (Number(meta.expireAt) > 0) {
          this._studentLiveExpireAtMs = Number(meta.expireAt);
        }
        return true;
      } catch (_) {
        return true;
      }
    }

    _startStudentLiveHeartbeat() {
      if (this._studentLiveHeartbeatTimer) {
        clearInterval(this._studentLiveHeartbeatTimer);
      }
      this._studentLiveHeartbeatTimer = setInterval(() => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        if (this._studentLiveExpireAtMs > 0 && this._getLiveServerNowMs() > (this._studentLiveExpireAtMs + 2500)) {
          this._checkStudentRoomMetaStillLive().then((alive) => {
            if (alive) this._touchStudentLivePresenceHeartbeatNow();
          });
          return;
        }
        this._touchStudentLivePresenceHeartbeatNow();
      }, LIVE_VIEWER_HEARTBEAT_MS);
    }

    async _requestStudentLiveWakeLock() {
      if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this._studentLiveWakeLock) return;
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        this._studentLiveWakeLock = sentinel;
        if (sentinel && typeof sentinel.addEventListener === 'function') {
          sentinel.addEventListener('release', () => {
            if (this._studentLiveWakeLock === sentinel) {
              this._studentLiveWakeLock = null;
            }
          });
        }
      } catch (_) { }
    }

    _releaseStudentLiveWakeLock() {
      const wl = this._studentLiveWakeLock;
      this._studentLiveWakeLock = null;
      if (wl && typeof wl.release === 'function') {
        try { wl.release().catch(() => { }); } catch (_) { }
      }
    }

    _clearStudentViewportSettleTimers() {
      if (Array.isArray(this._studentLiveViewportSettleTimers) && this._studentLiveViewportSettleTimers.length > 0) {
        for (let i = 0; i < this._studentLiveViewportSettleTimers.length; i++) {
          clearTimeout(this._studentLiveViewportSettleTimers[i]);
        }
        this._studentLiveViewportSettleTimers = [];
      }
    }

    _syncStudentLiveStageAfterViewportChange() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }
      if (typeof this.updateCanvasRect === 'function') {
        this.updateCanvasRect();
      }
      if (this._studentLiveDisplayKf) {
        this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf, true);
      }
      if (typeof this.syncProblemCardRectFromWidget === 'function') {
        this.syncProblemCardRectFromWidget();
      }
      if (typeof this.syncGraphCardRectFromWidget === 'function') {
        this.syncGraphCardRectFromWidget();
      }
      if (typeof this.renderProblemCardCanvas === 'function') {
        this.renderProblemCardCanvas();
      }
      if (typeof this.renderGraphCardCanvas === 'function') {
        this.renderGraphCardCanvas();
      }
      if (typeof this.render === 'function') {
        this.render();
      }
    }

    _scheduleStudentLiveViewportSettle() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      this._clearStudentViewportSettleTimers();
      this._syncStudentLiveStageAfterViewportChange();
      [90, 240, 450].forEach((ms) => {
        const tid = setTimeout(() => {
          this._syncStudentLiveStageAfterViewportChange();
        }, ms);
        this._studentLiveViewportSettleTimers.push(tid);
      });
    }

    _bindStudentLiveLifecycleAndZoomKeys(presenceRoomRef, maxViewers) {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;

      const handleForegroundResume = async (forceFullResync = false) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        if (document.hidden) return;
        const nowResumeMs = Date.now();
        if (!forceFullResync && (nowResumeMs - (this._studentLastForegroundResumeAtMs || 0) < 900)) {
          return;
        }
        this._studentLastForegroundResumeAtMs = nowResumeMs;

        this._requestStudentLiveWakeLock();
        if (this._liveActiveRtdb && typeof this._liveActiveRtdb.goOnline === 'function') {
          try { this._liveActiveRtdb.goOnline(); } catch (_) { }
        }
        this._scheduleStudentLiveViewportSettle();

        const hiddenDurMs = this._studentLiveHiddenAtMs > 0 ? (Date.now() - this._studentLiveHiddenAtMs) : 0;
        this._studentLiveHiddenAtMs = 0;

        const hbCommitted = await this._touchStudentLivePresenceHeartbeatNow();
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !this._studentLiveRoomRef) return;

        if (forceFullResync || !hbCommitted || hiddenDurMs >= 8000 || this._studentLiveHadSocketDisconnect) {
          this._studentLiveHadSocketDisconnect = false;
          await this._resyncStudentAfterReconnect(this._studentLiveRoomRef, presenceRoomRef, maxViewers);
          return;
        }

        try {
          const seqSnap = await this._studentLiveRoomRef.child('snapshot/seq').once('value');
          const remoteSeq = Number(seqSnap && seqSnap.val());
          if (Number.isFinite(remoteSeq) && remoteSeq >= 0 && remoteSeq !== this._studentLiveAppliedSnapshotSeq) {
            await this._resyncStudentAfterReconnect(this._studentLiveRoomRef, presenceRoomRef, maxViewers);
          }
        } catch (_) { }
      };

      if (!this._studentLiveVisibilityBound) {
        this._studentLiveVisibilityBound = () => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
          if (document.hidden) {
            this._studentLiveHiddenAtMs = Date.now();
          } else {
            handleForegroundResume(false).catch(() => { });
          }
        };
        document.addEventListener('visibilitychange', this._studentLiveVisibilityBound);
      }

      if (!this._studentLiveOrientationBound) {
        this._studentLiveOrientationBound = () => {
          this._scheduleStudentLiveViewportSettle();
        };
        window.addEventListener('orientationchange', this._studentLiveOrientationBound);
      }

      if (!this._studentLivePageshowBound) {
        this._studentLivePageshowBound = (ev) => {
          if (ev && ev.persisted) {
            handleForegroundResume(true).catch(() => { });
          } else {
            this._scheduleStudentLiveViewportSettle();
          }
        };
        window.addEventListener('pageshow', this._studentLivePageshowBound);
      }

      if (!this._studentLiveOnlineBound) {
        this._studentLiveOnlineBound = () => {
          handleForegroundResume(true).catch(() => { });
        };
        window.addEventListener('online', this._studentLiveOnlineBound);
      }

      if (!this._studentLiveUnloadBound) {
        this._studentLiveUnloadBound = () => {
          if (this._studentLiveSlotRef) {
            try { this._studentLiveSlotRef.remove(); } catch (_) { }
          }
        };
        window.addEventListener('pagehide', this._studentLiveUnloadBound);
        window.addEventListener('beforeunload', this._studentLiveUnloadBound);
      }

      if (!this._studentLiveKeydownBound) {
        this._studentLiveKeydownBound = (e) => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
          if (!e || e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === '0' || (e.key === 'Escape' && (this._replayViewerZoom || 1.0) > 1.01)) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof this.resetReplayViewerZoom === 'function') this.resetReplayViewerZoom();
          } else if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            e.stopPropagation();
            if (typeof this.zoomReplayStageAtPoint === 'function') {
              this.zoomReplayStageAtPoint((this._replayViewerZoom || 1.0) * 1.18);
            }
          } else if (e.key === '-' || e.key === '_') {
            e.preventDefault();
            e.stopPropagation();
            if (typeof this.zoomReplayStageAtPoint === 'function') {
              this.zoomReplayStageAtPoint((this._replayViewerZoom || 1.0) / 1.18);
            }
          }
        };
        window.addEventListener('keydown', this._studentLiveKeydownBound, true);
      }
    }

    _registerStudentRtdbListener(ref, eventType, handler) {
      if (!ref || !handler) return;
      ref.on(eventType, handler);
      this._studentLiveListeners.push({ ref, eventType, handler });
    }

    _attachStudentLiveRealtimeSubscriptions(rtdb, roomRef, presenceRoomRef, maxViewers) {
      this._registerStudentRtdbListener(roomRef.child('meta'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const meta = (snap && snap.exists()) ? snap.val() : null;
        if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= this._getLiveServerNowMs()) {
          this._handleStudentLiveSessionTerminated('ended');
          return;
        }
        if (Number(meta.expireAt) > 0) {
          this._studentLiveExpireAtMs = Number(meta.expireAt);
        }
      });

      const connectedRef = rtdb.ref('.info/connected');
      this._studentLiveConnectedRef = connectedRef;
      this._registerStudentRtdbListener(connectedRef, 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const isConn = Boolean(snap && snap.val() === true);
        if (isConn) {
          const shouldResync = this._studentLiveHasEverConnected && (this._studentLiveHadSocketDisconnect || this._studentLiveIsReconnecting);
          this._studentLiveHasEverConnected = true;
          this._studentLiveHadSocketDisconnect = false;
          if (this._studentLiveReconnectTimer) {
            clearTimeout(this._studentLiveReconnectTimer);
            this._studentLiveReconnectTimer = null;
          }
          if (this._studentLiveIsReconnecting) {
            this._studentLiveIsReconnecting = false;
            this._setStudentLiveHudVisible(true, false);
          }
          if (shouldResync) {
            this._resyncStudentAfterReconnect(roomRef, presenceRoomRef, maxViewers).catch(() => { });
          }
        } else if (this._studentLiveHasEverConnected) {
          this._studentLiveHadSocketDisconnect = true;
          if (!this._studentLiveReconnectTimer && !this._studentLiveIsReconnecting) {
            const delay = (typeof navigator !== 'undefined' && navigator.onLine === false) ? 0 : LIVE_RECONNECT_BADGE_DELAY_MS;
            this._studentLiveReconnectTimer = setTimeout(() => {
              this._studentLiveReconnectTimer = null;
              if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !this._studentLiveHadSocketDisconnect) return;
              this._studentLiveIsReconnecting = true;
              this._setStudentLiveHudVisible(true, true);
            }, delay);
          }
        }
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/screenAnnotatePaused'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const isPaused = Boolean(snap && snap.val() === true);
        this._setStudentScreenAnnotatePauseBanner(isPaused);
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/fullSyncSeq'), 'value', async (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const fSeq = Number(snap && snap.val());
        if (!Number.isFinite(fSeq) || fSeq <= 0 || fSeq === this._studentLiveAppliedFullSyncSeq) return;
        const fullSnap = await roomRef.child('snapshot').once('value');
        if (fullSnap && fullSnap.exists()) {
          await this._applyStudentFullSnapshotObject(fullSnap.val());
        }
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/hiddenTools'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const list = ensureArrayFromRtdb(snap && snap.val());
        this._liveViewerHiddenTools = list;
        if (typeof this.syncToolbarHiddenIconsDOM === 'function') {
          this.syncToolbarHiddenIconsDOM(true);
        }
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/cardAssetRefs'), 'value', async (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const refs = (snap && snap.exists()) ? snap.val() : null;
        if (refs) {
          try {
            await this._bindStudentSlideCardAssets(refs, this._studentLiveLatestTargetKf || this._studentLiveDisplayKf);
            if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
            if (this._studentLiveDisplayKf) {
              this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf, false);
            }
            this._rebuildAndRenderStudentCardBucket('prob');
            this._rebuildAndRenderStudentCardBucket('graph');
            this._rebuildAndRenderStudentExtraCardBuckets();
            if (typeof this.requestRender === 'function') this.requestRender();
          } catch (_) { }
        }
      });

      // 확정 획 키 맵 O(1) 분리 증분 구독 (플레이아웃 큐 드레인 및 1획 증분 오프스크린 베이킹 연동!)
      const attachBucketListeners = (bucketName, bucketRef) => {
        const onAdded = (childSnap) => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !childSnap) return;
          const k = childSnap.key;
          const val = childSnap.val();
          if (!k || !val) return;
          const prev = this._studentLiveInksMaps[bucketName].get(k);
          if (prev && JSON.stringify(prev) === JSON.stringify(val)) return;
          this._onStudentCommittedStrokeUpserted(bucketName, k, val, true);
        };
        const onChanged = (childSnap) => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !childSnap) return;
          const k = childSnap.key;
          const val = childSnap.val();
          if (!k || !val) return;
          const prev = this._studentLiveInksMaps[bucketName].get(k);
          if (prev && JSON.stringify(prev) === JSON.stringify(val)) return;
          this._onStudentCommittedStrokeUpserted(bucketName, k, val, false);
        };
        const onRemoved = (childSnap) => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !childSnap) return;
          const k = childSnap.key;
          if (k) {
            this._onStudentCommittedStrokeRemoved(bucketName, k);
          }
        };
        this._registerStudentRtdbListener(bucketRef, 'child_added', onAdded);
        this._registerStudentRtdbListener(bucketRef, 'child_changed', onChanged);
        this._registerStudentRtdbListener(bucketRef, 'child_removed', onRemoved);
      };

      attachBucketListeners('main', roomRef.child('snapshot/inks/main'));
      attachBucketListeners('prob', roomRef.child('snapshot/inks/prob'));
      attachBucketListeners('graph', roomRef.child('snapshot/inks/graph'));

      this._registerStudentRtdbListener(roomRef.child('snapshot/inks/extraByUid'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const rawExtra = (snap && snap.exists()) ? (snap.val() || {}) : {};
        this._studentLiveInksMaps.extraByUid.clear();
        Object.keys(rawExtra).forEach((cardUid) => {
          const cardObj = rawExtra[cardUid];
          if (!cardObj || typeof cardObj !== 'object') return;
          const m = new Map();
          Object.keys(cardObj).sort().forEach((sk) => {
            if (cardObj[sk]) m.set(sk, cardObj[sk]);
          });
          this._studentLiveInksMaps.extraByUid.set(cardUid, m);
        });
        this._onStudentExtraCardsInksUpdated();
      });

      this._registerStudentRtdbListener(roomRef.child('stream/liveStroke'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const pkt = (snap && snap.exists()) ? snap.val() : null;
        this._onStudentReceiveLiveStrokePacket(pkt);
      });

      this._registerStudentRtdbListener(roomRef.child('stream/cursor'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const pkt = (snap && snap.exists()) ? snap.val() : null;
        this._onStudentReceiveCursorPacket(pkt);
      });

      this._registerStudentRtdbListener(roomRef.child('stream/dynKf'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const pkt = (snap && snap.exists()) ? snap.val() : null;
        if (pkt && (pkt.patch || pkt.emptyArrs || pkt.nullKeys)) {
          this._onStudentReceiveDynKfPatch(pkt);
        }
      });
    }

    async _resyncStudentAfterReconnect(roomRef, presenceRoomRef, maxViewers) {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      if (this._studentLiveResyncInFlight) {
        this._studentLiveResyncPending = true;
        return;
      }
      this._studentLiveResyncInFlight = true;
      try {
        const metaSnap = await roomRef.child('meta').once('value');
        const meta = (metaSnap && metaSnap.exists()) ? metaSnap.val() : null;
        if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= this._getLiveServerNowMs()) {
          this._handleStudentLiveSessionTerminated('ended');
          return;
        }
        if (Number(meta.expireAt) > 0) {
          this._studentLiveExpireAtMs = Number(meta.expireAt);
        }
        const effMaxViewers = Math.max(1, Math.min(30, Number(meta.maxViewers) || maxViewers || 1));
        const slot = await this._claimStudentLivePresenceSlot(presenceRoomRef, effMaxViewers);
        if (slot < 0 && this._isStudentLiveViewerActive && !this._studentLiveEnded) {
          this._handleStudentLiveSessionTerminated(
            'full',
            `현재 실시간 칠판 시청 인원(${effMaxViewers}명)이 가득 찼습니다.`,
            '빈 자리가 나면 링크를 다시 열어 입장할 수 있습니다.'
          );
          return;
        }
        const fullSnap = await roomRef.child('snapshot').once('value');
        if (fullSnap && fullSnap.exists()) {
          await this._applyStudentFullSnapshotObject(fullSnap.val());
        }
        this._syncStudentLiveStageAfterViewportChange();
      } finally {
        this._studentLiveResyncInFlight = false;
        if (this._studentLiveResyncPending && this._isStudentLiveViewerActive && !this._studentLiveEnded) {
          this._studentLiveResyncPending = false;
          this._resyncStudentAfterReconnect(roomRef, presenceRoomRef, maxViewers).catch(() => { });
        }
      }
    }

    async _fetchStudentAssetByHash(assetHash) {
      const cleanHash = String(assetHash || '').trim();
      if (!cleanHash || !this._studentLiveRoomRef) return '';
      if (this._studentLiveAssetCache.has(cleanHash)) {
        const hit = this._studentLiveAssetCache.get(cleanHash) || '';
        this._studentLiveAssetCache.delete(cleanHash);
        this._studentLiveAssetCache.set(cleanHash, hit);
        return hit;
      }
      if (this._studentLiveAssetInflight.has(cleanHash)) {
        return await this._studentLiveAssetInflight.get(cleanHash);
      }
      const p = (async () => {
        try {
          const snap = await this._studentLiveRoomRef.child('assets').child(cleanHash).once('value');
          const url = (snap && snap.exists() && typeof snap.val() === 'string') ? snap.val() : '';
          if (url) {
            if (this._studentLiveAssetCache.size >= LIVE_STUDENT_ASSET_CACHE_MAX) {
              const oldestKey = this._studentLiveAssetCache.keys().next().value;
              if (oldestKey !== undefined) this._studentLiveAssetCache.delete(oldestKey);
            }
            this._studentLiveAssetCache.set(cleanHash, url);
          }
          return url;
        } catch (_) {
          return '';
        } finally {
          this._studentLiveAssetInflight.delete(cleanHash);
        }
      })();
      this._studentLiveAssetInflight.set(cleanHash, p);
      return await p;
    }

    _disposeStudentRemovedCardElement(cardEl) {
      if (!cardEl) return;
      if (cardEl._liveCardLaserRaf) {
        try { cancelAnimationFrame(cardEl._liveCardLaserRaf); } catch (_) { }
        cardEl._liveCardLaserRaf = null;
      }
      if (typeof cardEl.querySelectorAll === 'function') {
        cardEl.querySelectorAll('canvas').forEach((cv) => {
          if (cv._bakeCanvas) {
            try { cv._bakeCanvas.width = 0; cv._bakeCanvas.height = 0; } catch (_) { }
            cv._bakeCanvas = null;
          }
          try { cv.width = 0; cv.height = 0; } catch (_) { }
        });
      }
      try { cardEl.remove(); } catch (_) { }
    }

    async _bindStudentSlideCardAssets(cardAssetRefs, kf) {
      if (!cardAssetRefs || typeof cardAssetRefs !== 'object') return;

      if (cardAssetRefs.pdfBoard && cardAssetRefs.pdfBoard.assetHash) {
        const pbRef = cardAssetRefs.pdfBoard;
        const pdfUrl = await this._fetchStudentAssetByHash(pbRef.assetHash);
        if (pdfUrl && this._isStudentLiveViewerActive) {
          const curPbd = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
          if (!curPbd || curPbd._liveAssetHash !== pbRef.assetHash) {
            const layout = (kf && kf.pdfBoardLayout) || {};
            const nextPbd = {
              pageNum: Number(pbRef.pageNum) || 1,
              dataUrl: pdfUrl,
              pixelW: Number(pbRef.pixelW) || 1200,
              pixelH: Number(pbRef.pixelH) || 1680,
              centerX: typeof layout.cx === 'number' ? layout.cx : 0,
              centerY: typeof layout.cy === 'number' ? layout.cy : 0,
              mathW: (typeof layout.mw === 'number' && layout.mw > 0) ? layout.mw : 8.5,
              mathH: (typeof layout.mh === 'number' && layout.mh > 0) ? layout.mh : 12.0,
              canvas: null,
              _liveAssetHash: pbRef.assetHash
            };
            if (typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
              try { await this._ensurePdfBoardCanvasFromDataUrl(nextPbd); } catch (_) { }
            }
            if (!kf || kf.isGraphCovered !== false) {
              this.pdfPageBoardData = nextPbd;
              this._suspendedPdfBoardState = null;
            } else {
              this.pdfPageBoardData = null;
              this._suspendedPdfBoardState = { pdfPageBoardData: nextPbd };
            }
            this._inkBakeDirty = true;
          }
        }
      } else {
        if (this.pdfPageBoardData || this._suspendedPdfBoardState) {
          this.pdfPageBoardData = null;
          this._suspendedPdfBoardState = null;
          this._inkBakeDirty = true;
        }
      }

      const pWidget = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      const pImgEl = (typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null;
      const pTitleEl = (typeof document !== 'undefined') ? document.getElementById('problemCardTitle') : null;
      if (cardAssetRefs.prob && cardAssetRefs.prob.assetHash && pWidget) {
        const pRef = cardAssetRefs.prob;
        const pUrl = await this._fetchStudentAssetByHash(pRef.assetHash);
        if (pUrl && this._isStudentLiveViewerActive) {
          this.problemCardUid = pRef.uid || 'prob_primary';
          pWidget._cardUid = this.problemCardUid;
          this.problemCardData = {
            imgUrl: pUrl,
            pageNum: Number(pRef.pageNum) || 1
          };
          this.problemCardAspect = Number(pRef.aspect) || 0.65;
          if (pTitleEl && pRef.titleText) pTitleEl.textContent = pRef.titleText;
          if (pImgEl) {
            if (pImgEl.getAttribute('src') !== pUrl) {
              await new Promise((resolve) => {
                pImgEl.onload = () => {
                  if (pImgEl.naturalWidth > 0 && pImgEl.naturalHeight > 0) {
                    this.problemCardAspect = pImgEl.naturalHeight / pImgEl.naturalWidth;
                  }
                  this.problemCardImage = pImgEl;
                  this._whiteCardRectsCacheSig = null;
                  if (typeof this.updateProblemCardPosition === 'function') this.updateProblemCardPosition();
                  if (typeof this.syncProblemCardRectFromWidget === 'function') this.syncProblemCardRectFromWidget();
                  this._inkBakeDirty = true;
                  resolve();
                };
                pImgEl.onerror = () => resolve();
                pImgEl.src = pUrl;
              });
            } else if (pImgEl.complete && pImgEl.naturalWidth > 0) {
              this.problemCardImage = pImgEl;
              this._whiteCardRectsCacheSig = null;
            }
          }
        }
      } else if (pWidget && (!kf || !kf.probCardVisible)) {
        this.problemCardData = null;
        this.problemCardImage = null;
        this.problemCardRect = null;
        this._whiteCardRectsCacheSig = null;
        pWidget.style.display = 'none';
      }

      const extraProbRefs = ensureArrayFromRtdb(cardAssetRefs.extraProbs);
      if (typeof this.spawnExtraProblemCard === 'function') {
        const desiredUids = new Set(extraProbRefs.map((r) => r && r.uid).filter(Boolean));
        const existingMap = new Map();
        (this.extraProblemCards || []).forEach((c) => {
          const u = c && (c.cardUid || (c.el && c.el._cardUid));
          if (u && desiredUids.has(u)) {
            existingMap.set(u, c);
          } else if (c && c.el) {
            this._disposeStudentRemovedCardElement(c.el);
          }
        });
        const nextArr = [];
        for (let i = 0; i < extraProbRefs.length; i++) {
          const ep = extraProbRefs[i];
          if (!ep || !ep.uid) continue;
          if (existingMap.has(ep.uid)) {
            const ex = existingMap.get(ep.uid);
            if (ep.assetHash) {
              const epUrl = await this._fetchStudentAssetByHash(ep.assetHash);
              const imgEl = ex.el && ex.el.querySelector('.problem-card-img');
              if (epUrl && imgEl && imgEl.getAttribute('src') !== epUrl) {
                imgEl.onload = () => {
                  this._whiteCardRectsCacheSig = null;
                  if (typeof this.requestRender === 'function') this.requestRender();
                };
                imgEl.src = epUrl;
              }
            }
            nextArr.push(ex);
          } else {
            const epUrl = ep.assetHash ? await this._fetchStudentAssetByHash(ep.assetHash) : '';
            if (!epUrl) continue;
            this.extraProblemCards = nextArr;
            const spawned = this.spawnExtraProblemCard(
              epUrl,
              Number(ep.pageNum) || 1,
              Number(ep.cardW) || 480,
              null,
              {
                customTitle: ep.titleText || '문제',
                isPdfPageCard: Boolean(ep.isPdfPageCard),
                pdfPageNum: Number(ep.pageNum) || 1,
                cardUid: ep.uid,
                silentToast: true
              }
            );
            if (spawned) {
              spawned.cardUid = ep.uid;
              if (spawned.el) {
                spawned.el._cardUid = ep.uid;
                const spImg = spawned.el.querySelector('.problem-card-img');
                if (spImg) {
                  spImg.addEventListener('load', () => {
                    this._whiteCardRectsCacheSig = null;
                    if (typeof this.requestRender === 'function') this.requestRender();
                  }, { once: true });
                }
              }
            }
          }
        }
        this.extraProblemCards = nextArr;
        this._whiteCardRectsCacheSig = null;
      }

      const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      const gImgEl = (typeof document !== 'undefined') ? document.getElementById('graphCardImg') : null;
      const gTitleEl = (typeof document !== 'undefined') ? document.getElementById('graphCardTitle') : null;
      if (cardAssetRefs.graph && gWidget) {
        const gRef = cardAssetRefs.graph;
        const gUrl = gRef.assetHash ? await this._fetchStudentAssetByHash(gRef.assetHash) : LIVE_TRANSPARENT_1PX_GIF;
        this.graphCardUid = gRef.uid || 'graph_primary';
        gWidget._cardUid = this.graphCardUid;
        this._hasPrimaryGraphCard = true;
        this.graphCardAspect = Number(gRef.aspect) || 0.82;
        this.graphCardData = { dataUrl: gUrl || LIVE_TRANSPARENT_1PX_GIF, imgUrl: gUrl || LIVE_TRANSPARENT_1PX_GIF };
        if (gTitleEl && gRef.titleText) gTitleEl.textContent = gRef.titleText;
        if (gImgEl && gUrl && gImgEl.getAttribute('src') !== gUrl) gImgEl.src = gUrl;
      }

      const extraGraphRefs = ensureArrayFromRtdb(cardAssetRefs.extraGraphs);
      const kfExtraGStates = (kf && Array.isArray(kf.extraGraphStates)) ? kf.extraGraphStates : [];
      const mergedExtraGSpecs = extraGraphRefs.length > 0
        ? extraGraphRefs
        : kfExtraGStates.filter((s) => s && s.uid).map((s, idx) => ({
          uid: s.uid,
          assetHash: '',
          aspect: s.aspect || 0.82,
          caseIdx: idx + 2,
          titleText: `#${idx + 2}`,
          cardW: s.w || 360
        }));

      if (typeof this.spawnExtraGraphArchiveCard === 'function') {
        const desiredGUids = new Set(mergedExtraGSpecs.map((r) => r && r.uid).filter(Boolean));
        const existingGMap = new Map();
        (this.extraGraphCards || []).forEach((c) => {
          const u = c && (c.cardUid || (c.el && c.el._cardUid));
          if (u && desiredGUids.has(u)) {
            existingGMap.set(u, c);
          } else if (c && c.el) {
            this._disposeStudentRemovedCardElement(c.el);
          }
        });
        const nextGArr = [];
        for (let i = 0; i < mergedExtraGSpecs.length; i++) {
          const eg = mergedExtraGSpecs[i];
          if (!eg || !eg.uid) continue;
          const egUrl = eg.assetHash ? await this._fetchStudentAssetByHash(eg.assetHash) : LIVE_TRANSPARENT_1PX_GIF;
          const stMatch = kfExtraGStates.find((s) => s && s.uid === eg.uid) || null;
          if (existingGMap.has(eg.uid)) {
            const exG = existingGMap.get(eg.uid);
            const imgEl = exG.el && exG.el.querySelector('.problem-card-img');
            if (egUrl && imgEl && imgEl.getAttribute('src') !== egUrl) imgEl.src = egUrl;
            const tEl = exG.el && exG.el.querySelector('.card-title-text');
            if (tEl && eg.titleText) tEl.textContent = eg.titleText;
            nextGArr.push(exG);
          } else {
            this.extraGraphCards = nextGArr;
            const snapJson = (stMatch && stMatch.pipSnap) ? JSON.stringify(stMatch.pipSnap) : null;
            const spG = this.spawnExtraGraphArchiveCard(
              egUrl || LIVE_TRANSPARENT_1PX_GIF,
              Number(eg.cardW) || 360,
              Number(eg.aspect) || 0.82,
              snapJson,
              null,
              {
                directBasePos: {
                  x: (stMatch && typeof stMatch.baseX === 'number') ? stMatch.baseX : 560,
                  y: (stMatch && typeof stMatch.baseY === 'number') ? stMatch.baseY : 68
                },
                cardUid: eg.uid
              }
            );
            if (spG) {
              spG.cardUid = eg.uid;
              spG.caseIdx = Number(eg.caseIdx) || spG.caseIdx;
              if (spG.el) {
                spG.el._cardUid = eg.uid;
                const tEl = spG.el.querySelector('.card-title-text');
                if (tEl && eg.titleText) tEl.textContent = eg.titleText;
              }
            }
          }
        }
        this.extraGraphCards = nextGArr;
      }
    }

    _hydrateStrokePointTupleFromRtdb(tp, isCard, baseT0 = 0) {
      if (!tp) return null;
      if (Array.isArray(tp)) {
        if (isCard) {
          const ptObj = {
            nx: Number(tp[0]) || 0,
            ny: Number(tp[1]) || 0,
            p: typeof tp[2] === 'number' ? tp[2] : 0.5
          };
          if (tp.length >= 6) {
            ptObj.mx = Number(tp[3]) || 0;
            ptObj.my = Number(tp[4]) || 0;
            defineNonEnumProp(ptObj, '_ht', baseT0 + Math.max(0, Number(tp[5]) || 0));
          } else if (tp.length === 5) {
            ptObj.mx = Number(tp[3]) || 0;
            ptObj.my = Number(tp[4]) || 0;
          } else if (tp.length === 4) {
            defineNonEnumProp(ptObj, '_ht', baseT0 + Math.max(0, Number(tp[3]) || 0));
          }
          return ptObj;
        }
        const ptMain = {
          x: Number(tp[0]) || 0,
          y: Number(tp[1]) || 0,
          p: typeof tp[2] === 'number' ? tp[2] : 0.5
        };
        if (tp.length >= 4 && typeof tp[3] === 'number') {
          defineNonEnumProp(ptMain, '_ht', baseT0 + Math.max(0, Number(tp[3]) || 0));
        }
        return ptMain;
      }
      if (typeof tp === 'object') {
        return { ...tp };
      }
      return null;
    }

    _normalizePipSnapFromRtdb(snap) {
      if (!snap || typeof snap !== 'object') return snap;
      const out = { ...snap };
      ['graphs', 'piecewiseBoundaries', 'piecewiseFuncMap', 'piecewiseInclusions', 'dropLines', 'textLabels', 'snappedPoints'].forEach((k) => {
        if (out[k] !== undefined) {
          out[k] = ensureArrayFromRtdb(out[k]);
        } else if (k === 'graphs' || k === 'dropLines' || k === 'textLabels') {
          out[k] = [];
        }
      });
      if (Array.isArray(out.graphs)) {
        out.graphs = out.graphs.map((g) => {
          if (!g || typeof g !== 'object') return g;
          const cg = { ...g };
          cg.handles = ensureArrayFromRtdb(cg.handles);
          if (cg.transforms !== undefined) cg.transforms = ensureArrayFromRtdb(cg.transforms);
          return cg;
        });
      }
      return out;
    }

    _normalizeCardStrokesFromRtdb(rawCardStrokes) {
      const list = ensureArrayFromRtdb(rawCardStrokes);
      if (list.length === 0) return [];
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const cs = list[i];
        if (!cs || typeof cs !== 'object') continue;
        const copyCs = {
          ...cs,
          _inPlaceStreamlined: (cs._inPlaceStreamlined !== undefined) ? Boolean(cs._inPlaceStreamlined) : true
        };
        const rawPts = ensureArrayFromRtdb(cs.points || cs.pts);
        copyCs.points = rawPts.map((pt) => {
          if (Array.isArray(pt)) {
            const obj = { nx: Number(pt[0]) || 0, ny: Number(pt[1]) || 0, p: typeof pt[2] === 'number' ? pt[2] : 0.5 };
            if (pt.length >= 5) {
              obj.mx = Number(pt[3]) || 0;
              obj.my = Number(pt[4]) || 0;
            }
            return obj;
          }
          return (pt && typeof pt === 'object') ? { ...pt } : null;
        }).filter(Boolean);
        if (copyCs.isShape && copyCs.cardShape && copyCs.points.length === 0 && typeof this._buildNormalizedPointsFromCardShape === 'function') {
          copyCs.points = this._buildNormalizedPointsFromCardShape(copyCs.cardShape, undefined, undefined, copyCs.shapePressure);
        }
        out.push(copyCs);
      }
      return out;
    }

    _hydrateDeserializedStrokeFromRtdb(raw, forceIsCard = null) {
      if (!raw || typeof raw !== 'object') return null;
      const isCard = (typeof forceIsCard === 'boolean') ? forceIsCard : Boolean(raw.isCard);
      const baseT0 = (typeof raw.t0 === 'number' && Number.isFinite(raw.t0)) ? raw.t0 : 0;
      const rawPts = ensureArrayFromRtdb(raw.pts);
      const points = [];
      for (let i = 0; i < rawPts.length; i++) {
        const pt = this._hydrateStrokePointTupleFromRtdb(rawPts[i], isCard, baseT0);
        if (pt) points.push(pt);
      }

      const st = {
        id: String(raw.id || ''),
        tool: String(raw.tool || (raw.isHighlighter ? 'highlighter' : 'pen')),
        penStyle: String(raw.penStyle || 'ballpen'),
        softBlur: 0,
        _hasHwP: Boolean(raw._hasHwP),
        _inPlaceStreamlined: (raw._inPlaceStreamlined !== undefined) ? Boolean(raw._inPlaceStreamlined) : Boolean(isCard),
        color: String(raw.color || '#0f172a'),
        size: Number(raw.size) || 3.0,
        highlighterSize: typeof raw.highlighterSize === 'number' ? raw.highlighterSize : undefined,
        isHighlighter: Boolean(raw.isHighlighter),
        isDashed: raw.isDashed || raw.dashed ? true : undefined,
        points
      };

      if (typeof raw.t0 === 'number') defineNonEnumProp(st, '_liveT0', raw.t0);
      if (typeof raw.tEnd === 'number') defineNonEnumProp(st, '_liveTEnd', raw.tEnd);

      if (!isCard) {
        st.target = String(raw.layerTarget || raw.target || 'board');
        if (st.target === 'main') st.target = (this.isGraphCovered && !this.pdfPageBoardData) ? 'board' : 'graph';
        st.isBoard = (typeof raw.isBoard === 'boolean') ? raw.isBoard : (st.target === 'board');
        st.onPdfBoard = Boolean(raw.onPdfBoard);
        if (typeof raw.zoom === 'number') st.zoom = raw.zoom;
        if (typeof raw.pdfUnitScale === 'number') st.pdfUnitScale = raw.pdfUnitScale;
        if (typeof raw.boardZoom === 'number') st.boardZoom = raw.boardZoom;
      }

      if (raw.isShape) {
        st.isShape = true;
        if (typeof raw.shapePressure === 'number') st.shapePressure = raw.shapePressure;
        if (raw._isShiftLine) st._isShiftLine = true;
        if (raw._isQuickShapeStroke) st._isQuickShapeStroke = true;
        if (raw._instantShapeType) st._instantShapeType = raw._instantShapeType;
        if (isCard && raw.cardShape) {
          st.cardShape = JSON.parse(JSON.stringify(raw.cardShape));
          if (points.length === 0 && typeof this._buildNormalizedPointsFromCardShape === 'function') {
            st.points = this._buildNormalizedPointsFromCardShape(st.cardShape, undefined, undefined, st.shapePressure);
          }
        } else if (!isCard && raw.shape) {
          st.shape = JSON.parse(JSON.stringify(raw.shape));
        }
      }

      if (!isCard && (raw.isProblemStamp || raw.isGraphStamp) && raw.graphStamp) {
        st.isProblemStamp = Boolean(raw.isProblemStamp);
        // _renderGraphStampStroke 분기는 stroke.isGraphStamp 플래그를 기준으로 동작하므로 항상 true 보장
        st.isGraphStamp = Boolean(raw.isGraphStamp || raw.isProblemStamp);
        const gs = JSON.parse(JSON.stringify(raw.graphStamp));
        if (typeof gs.dataUrl === 'string' && gs.dataUrl.startsWith('blob:')) {
          gs.dataUrl = '';
        }
        if (gs.snap && typeof gs.snap === 'object') {
          gs.snap = this._normalizePipSnapFromRtdb(gs.snap);
        }
        gs.cardStrokes = this._normalizeCardStrokesFromRtdb(gs.cardStrokes);

        if (gs.assetHash) {
          const cachedUrl = this._studentLiveAssetCache.get(gs.assetHash);
          if (cachedUrl) {
            gs.dataUrl = cachedUrl;
          } else {
            this._fetchStudentAssetByHash(gs.assetHash).then((url) => {
              if (url && st.graphStamp) {
                st.graphStamp.dataUrl = url;
                // ⚠️ 핵심 버그 수정: 비동기 도착 전 빈 캔버스로 굳어졌던 _stampCache.key를 반드시 초기화해야 즉시 재렌더링됨!
                if (st._stampCache) {
                  st._stampCache.key = '';
                  st._stampCache.img = null;
                  st._stampCache.imgUrl = '';
                }
                if (typeof this._invalidateInkOverview === 'function') {
                  this._invalidateInkOverview();
                }
                this._inkBakeDirty = true;
                if (typeof this.requestRender === 'function') this.requestRender();
              }
            }).catch(() => { });
          }
        }
        st.graphStamp = gs;
      }

      return st;
    }

    _normalizeKeyframeArraysFromRtdb(kf, applyFullDefaults = false) {
      if (!kf || typeof kf !== 'object') return {};
      const out = { ...kf };
      const arrKeys = ['graphs', 'piecewiseBoundaries', 'piecewiseFuncMap', 'piecewiseInclusions', 'dropLines', 'textLabels', 'boardStickers', 'problemCardStickers', 'graphCardStickers', 'extraGraphStates', 'extraProbStates'];
      arrKeys.forEach((arrKey) => {
        if (out[arrKey] !== undefined) {
          out[arrKey] = ensureArrayFromRtdb(out[arrKey]);
        } else if (applyFullDefaults) {
          out[arrKey] = [];
        }
      });
      if (applyFullDefaults) {
        ['toolkitModalId', 'toolkitStatic', 'toolkitDyn', 'pwPopover', 'quickShapeMode', 'quickDonutPalette', 'unrenderedPopupKind', 'railAddTargetPop', 'snapDragRect', 'lassoState', 'stickerDraft', 'cardStickerDraft', 'dropLineHoverCandidate', 'pdfBoardLayout', 'probCardUid', 'graphCardUid', 'graphCardPipSnap'].forEach((nk) => {
          if (out[nk] === undefined) out[nk] = null;
        });
      }
      if (Array.isArray(out.graphs)) {
        out.graphs = out.graphs.map((g) => {
          if (!g || typeof g !== 'object') return g;
          const cg = { ...g };
          if (cg.handles !== undefined) cg.handles = ensureArrayFromRtdb(cg.handles);
          if (cg.transforms !== undefined) cg.transforms = ensureArrayFromRtdb(cg.transforms);
          return cg;
        });
      }
      if (out.graphCardPipSnap && typeof out.graphCardPipSnap === 'object') {
        out.graphCardPipSnap = this._normalizePipSnapFromRtdb(out.graphCardPipSnap);
      }
      if (out.lassoState && typeof out.lassoState === 'object') {
        const cl = { ...out.lassoState };
        if (cl.pts !== undefined && cl.pts !== null) cl.pts = ensureArrayFromRtdb(cl.pts);
        if (cl.bbox !== undefined && cl.bbox !== null) cl.bbox = ensureArrayFromRtdb(cl.bbox);
        if (cl.subBoxes !== undefined && cl.subBoxes !== null) cl.subBoxes = ensureArrayFromRtdb(cl.subBoxes).map((sb) => ensureArrayFromRtdb(sb));
        if (cl.initBBox !== undefined && cl.initBBox !== null) cl.initBBox = ensureArrayFromRtdb(cl.initBBox);
        if (cl.initSubBoxes !== undefined && cl.initSubBoxes !== null) cl.initSubBoxes = ensureArrayFromRtdb(cl.initSubBoxes).map((sb) => ensureArrayFromRtdb(sb));
        if (cl.liveKeys !== undefined && cl.liveKeys !== null) cl.liveKeys = ensureArrayFromRtdb(cl.liveKeys);
        out.lassoState = cl;
      }
      if (Array.isArray(out.extraGraphStates)) {
        out.extraGraphStates = out.extraGraphStates.map((s) => {
          if (!s || typeof s !== 'object') return s;
          const cs = { ...s, stickers: ensureArrayFromRtdb(s.stickers) };
          if (cs.pipSnap && typeof cs.pipSnap === 'object') {
            cs.pipSnap = this._normalizePipSnapFromRtdb(cs.pipSnap);
          }
          return cs;
        });
      }
      if (Array.isArray(out.extraProbStates)) {
        out.extraProbStates = out.extraProbStates.map((s) => (s && typeof s === 'object') ? { ...s, stickers: ensureArrayFromRtdb(s.stickers) } : s);
      }
      return out;
    }

    _syncStudentLiveLassoTransformOverlay(lassoState) {
      const hasLiveTransform = Boolean(
        lassoState &&
        typeof lassoState === 'object' &&
        lassoState.opId &&
        Array.isArray(lassoState.liveKeys) &&
        lassoState.liveKeys.length > 0
      );

      if (hasLiveTransform) {
        const nextOpId = String(lassoState.opId);
        this._studentActiveLassoState = lassoState;
        if (this._studentActiveLassoOpId !== nextOpId) {
          this._studentActiveLassoOpId = nextOpId;
          this._studentActiveLassoKeySet = new Set(lassoState.liveKeys.map((k) => String(k)));
          const targetStrokes = [];
          for (const key of this._studentActiveLassoKeySet) {
            const st = this._studentHydratedMainCache.get(key);
            if (st) targetStrokes.push(st);
          }
          this._studentActiveLassoStrokes = targetStrokes;
          if (targetStrokes.length > 0) {
            this._lassoExcludedBakeSet = new Set(targetStrokes);
            this.selectedInkStrokes = [];
            this._inkBakeDirty = true;
          }
        }
        return;
      }

      if (this._studentActiveLassoOpId) {
        this._studentActiveLassoOpId = '';
        this._studentActiveLassoState = null;
        this._studentActiveLassoStrokes = [];
        this._studentActiveLassoKeySet.clear();
        if (this._lassoExcludedBakeSet) {
          this._lassoExcludedBakeSet = null;
          this._inkBakeDirty = true;
        }
        this.selectedInkStrokes = [];
      }

      if (this._studentDeferredLassoStrokeUpdates.size > 0 && !this._hasPendingLassoOpInStudentTimeline()) {
        for (const [k, rawVal] of this._studentDeferredLassoStrokeUpdates.entries()) {
          this._studentLiveInksMaps.main.set(k, rawVal);
          const hyd = this._hydrateDeserializedStrokeFromRtdb(rawVal, false);
          if (hyd) this._studentHydratedMainCache.set(k, hyd);
        }
        this._studentDeferredLassoStrokeUpdates.clear();
        this._rebuildStudentMainStrokesArrayFromCache(true);
      }
    }

    _hasPendingLassoOpInStudentTimeline(strokeKey = '') {
      const kfTl = this._studentLiveKfTimeline;
      if (!Array.isArray(kfTl) || kfTl.length === 0) return false;
      for (let i = 0; i < kfTl.length; i++) {
        const ev = kfTl[i];
        if (!ev || ev._appliedFinal) continue;
        const ls = ev.kf && ev.kf.lassoState;
        if (ls && ls.opId && Array.isArray(ls.liveKeys) && ls.liveKeys.length > 0) {
          if (!strokeKey || ls.liveKeys.includes(strokeKey)) {
            return true;
          }
        }
      }
      return false;
    }

    _applyStudentKeyframeWithFullUiExtensions(kf, skipUnchangedPipSnap = false) {
      if (!kf || typeof this._applyAudioWorkspaceKeyframe !== 'function') return;

      if (typeof kf.stageW === 'number' && kf.stageW >= 320 && typeof kf.stageH === 'number' && kf.stageH >= 240) {
        const nextW = Math.round(kf.stageW);
        const nextH = Math.round(kf.stageH);
        if (!this._liveViewerStageSize || this._liveViewerStageSize.w !== nextW || this._liveViewerStageSize.h !== nextH) {
          this._liveViewerStageSize = { w: nextW, h: nextH };
          if (typeof this._syncReplayFixedStageLayout === 'function') {
            this._syncReplayFixedStageLayout();
          }
        }
      }

      if (kf.pdfBoardLayout && (this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData))) {
        const pbd = this.pdfPageBoardData || this._suspendedPdfBoardState.pdfPageBoardData;
        const pl = kf.pdfBoardLayout;
        if (typeof pl.cx === 'number') pbd.centerX = pl.cx;
        if (typeof pl.cy === 'number') pbd.centerY = pl.cy;
        if (typeof pl.mw === 'number' && pl.mw > 0) pbd.mathW = pl.mw;
        if (typeof pl.mh === 'number' && pl.mh > 0) pbd.mathH = pl.mh;
      }

      const plForSig = kf.pdfBoardLayout || null;
      const nextInkCamSig = [
        Boolean(kf.isGraphCovered) ? 1 : 0,
        String(kf.themeKey || ''),
        Boolean(kf.isMonochromeMode) ? 1 : 0,
        r3(kf.panX || 0), r3(kf.panY || 0), r4(kf.zoomLevel || 1),
        r4(kf.xSpan || 8.5), r4(kf.ySpan || 6.0),
        r3(kf.boardPanX || 0), r3(kf.boardPanY || 0), r4(kf.boardZoom || 1),
        r3(kf.boardZoomOffsetX || 0), r3(kf.boardZoomOffsetY || 0),
        plForSig ? `${plForSig.pageNum || 1}:${r4(plForSig.cx || 0)},${r4(plForSig.cy || 0)},${r4(plForSig.mw || 0)},${r4(plForSig.mh || 0)}` : 'nopdf'
      ].join('|');
      const inkCamChanged = (this._studentLastInkCameraSig !== nextInkCamSig);
      this._studentLastInkCameraSig = nextInkCamSig;

      const prevProbW = this._studentLastProbCardW || 0;
      const prevGraphW = this._studentLastGraphCardW || 0;

      // 60fps 연속 보간 프레임에서 가만히 있는 PiP 그래프 카드를 매 프레임 재렌더링하지 않도록 시그니처 캐시 적용
      let kfToApply = kf;
      if (kf.graphCardPipSnap) {
        const pipSig = `${Math.round(kf.graphCardW || 0)}|${r3(kf.graphCardAspect || 0)}|${JSON.stringify(kf.graphCardPipSnap)}`;
        if (skipUnchangedPipSnap && pipSig === this._studentLastPrimaryPipSnapSig) {
          kfToApply = { ...kf, graphCardPipSnap: null };
        } else {
          this._studentLastPrimaryPipSnapSig = pipSig;
        }
      } else {
        this._studentLastPrimaryPipSnapSig = '';
      }

      this._applyAudioWorkspaceKeyframe(kfToApply);
      // 참조 보존(_currentAppliedAudioKeyframe은 lassoState 등이 살아있는 원본 kf를 가리키도록 유지)
      this._currentAppliedAudioKeyframe = kf;

      this._syncStudentLiveLassoTransformOverlay(kf.lassoState || null);

      if (inkCamChanged) {
        this._inkBakeDirty = true;
      }

      if (typeof kf.probCardW === 'number' && Math.abs(kf.probCardW - prevProbW) >= 1) {
        this._studentLastProbCardW = kf.probCardW;
      }
      if (typeof kf.graphCardW === 'number' && Math.abs(kf.graphCardW - prevGraphW) >= 1) {
        this._studentLastGraphCardW = kf.graphCardW;
      }
      this._ensureStudentAllCardCanvasesHiDpi();

      const prevReplayFlag = this._isAudioReplayActive;
      this._isAudioReplayActive = true;
      try {
        if (typeof this.applyReplayQuickDonutKeyframe === 'function') {
          this.applyReplayQuickDonutKeyframe(kf.quickDonutPalette || null);
        }
        this._syncStudentLiveShapesPopover(kf);
      } finally {
        this._isAudioReplayActive = prevReplayFlag;
      }

      if (typeof this.syncToolbarHiddenIconsDOM === 'function') {
        this.syncToolbarHiddenIconsDOM(false);
      }
    }

    // 🔍 [문제/그래프 카드 필기 캔버스 Retina Hi-DPI 완벽 보장]:
    //   - dynKf가 이미지 에셋보다 먼저 도착했을 때 #problemCardCanvas가 브라우저 기본 300×150 저해상도로 남던 레이스를 100% 원천 차단하고,
    //   - 학생 모니터 확대 배율(_replayStageTotalScale)까지 반영해 카드 위 펜 글씨를 문제 이미지와 동일한 칼화질 Retina 해상도로 동기화!
    _ensureStudentAllCardCanvasesHiDpi() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || typeof document === 'undefined') return;
      const targetCardDpr = (typeof this.getCanvasDpr === 'function') ? this.getCanvasDpr() : 2.0;

      const pWidget = document.getElementById('problemCardWidget');
      const pCanvas = document.getElementById('problemCardCanvas');
      if (pWidget && pCanvas && this.problemCardData && pWidget.style.display !== 'none' && !pWidget.classList.contains('minimized')) {
        const effW = parseFloat(pWidget.style.width) || 520;
        const aspect = this.problemCardAspect || 0.72;
        const expectedH = Math.max(6, Math.round(Math.max(1, effW - 2) * aspect)) + 2;
        const needProbSync = Boolean(
          !(pCanvas._logicalW > 10) ||
          Math.abs((pCanvas._logicalW || 0) - effW) >= 0.5 ||
          Math.abs((pCanvas._logicalH || 0) - expectedH) >= 0.5 ||
          Math.abs((pCanvas._renderDpr || 0) - targetCardDpr) >= 0.03
        );
        if (needProbSync && typeof this.syncProblemCardRectFromWidget === 'function') {
          pWidget._settledZoomBoost = 1.0;
          const prevReplay = this._isAudioReplayActive;
          this._isAudioReplayActive = false;
          try {
            this.syncProblemCardRectFromWidget();
          } finally {
            this._isAudioReplayActive = prevReplay;
          }
        }
      }

      const gWidget = document.getElementById('graphCardWidget');
      const gCanvas = document.getElementById('graphCardCanvas');
      if (gWidget && gCanvas && this.graphCardData && gWidget.style.display !== 'none' && !gWidget.classList.contains('minimized')) {
        const effGW = parseFloat(gWidget.style.width) || 400;
        const expectedGH = Math.round(effGW * (this.graphCardAspect || 0.85));
        const needGraphSync = Boolean(
          !(gCanvas._logicalW > 10) ||
          Math.abs((gCanvas._logicalW || 0) - effGW) >= 0.5 ||
          Math.abs((gCanvas._logicalH || 0) - expectedGH) >= 0.5 ||
          Math.abs((gCanvas._renderDpr || 0) - targetCardDpr) >= 0.03
        );
        if (needGraphSync && typeof this.syncGraphCardRectFromWidget === 'function') {
          gWidget._settledZoomBoost = 1.0;
          const prevReplay = this._isAudioReplayActive;
          this._isAudioReplayActive = false;
          try {
            this.syncGraphCardRectFromWidget();
          } finally {
            this._isAudioReplayActive = prevReplay;
          }
        }
      }

      const syncExtraList = (cards) => {
        if (!Array.isArray(cards)) return;
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          const el = c && c.el;
          if (!el || el.style.display === 'none' || el.classList.contains('minimized')) continue;
          const cvs = el.querySelector('.problem-card-canvas');
          const bodyEl = el.querySelector('.problem-card-body');
          if (!cvs || !bodyEl) continue;
          const cw = parseFloat(el.style.width) || 0;
          const ch = parseFloat(bodyEl.style.height) || 0;
          const needExtraSync = Boolean(
            !(cvs._logicalW > 10) ||
            (cw >= 10 && Math.abs((cvs._logicalW || 0) - cw) >= 0.5) ||
            (ch >= 10 && Math.abs((cvs._logicalH || 0) - ch) >= 0.5) ||
            Math.abs((cvs._renderDpr || 0) - targetCardDpr) >= 0.03
          );
          if (needExtraSync) {
            el._settledZoomBoost = 1.0;
            cvs._needsSizeSync = true;
            if (typeof el._renderCardInkCanvas === 'function') {
              const prevReplay = this._isAudioReplayActive;
              this._isAudioReplayActive = false;
              try {
                el._renderCardInkCanvas();
              } finally {
                this._isAudioReplayActive = prevReplay;
              }
            }
          }
        }
      };
      syncExtraList(this.extraProblemCards);
      syncExtraList(this.extraGraphCards);
    }

    _syncStudentLiveShapesPopover(kf) {
      if (typeof document === 'undefined') return;
      const shapesPop = document.getElementById('inkShapesPopover');
      if (!shapesPop) return;
      const shouldOpen = Boolean(kf && kf.inkShapesPopOpen);
      const fromPill = Boolean(kf && (kf.inkShapesFromPill || kf.pillRemoteOpen));
      const btnInkShapes = document.getElementById('btnInkShapes');
      const btnPillShapes = document.getElementById('btnPillShapes');
      const anchorBtn = fromPill ? (btnPillShapes || btnInkShapes) : (btnInkShapes || btnPillShapes);

      if (shouldOpen) {
        const dockPos = (kf && kf.inkBarDockPos) || this.inkBarDockPos || 'bottom';
        const isVerticalDock = !fromPill && (dockPos === 'left' || dockPos === 'right');
        shapesPop.classList.toggle('is-vertical-stream', isVerticalDock);
        const curShape = (kf && kf.quickShapeMode) || this.quickShapeMode || null;
        shapesPop.querySelectorAll('.ink-shape-pop-btn[data-shape]').forEach((b) => {
          b.classList.toggle('active', Boolean(curShape && b.dataset.shape === curShape));
        });
        shapesPop.style.display = 'flex';
        shapesPop._liveShapesForcedOpen = true;
        if (btnInkShapes) btnInkShapes.classList.toggle('is-popover-open', !fromPill);
        if (btnPillShapes) btnPillShapes.classList.toggle('is-popover-open', fromPill);

        const sw = this.screenWidth || 1440;
        const sh = this.screenHeight || 900;
        const popRect = (typeof this._getStageElementRect === 'function') ? this._getStageElementRect(shapesPop) : null;
        const popW = (popRect && popRect.width > 20) ? popRect.width : (isVerticalDock ? 44 : 196);
        const popH = (popRect && popRect.height > 20) ? popRect.height : (isVerticalDock ? 196 : 44);
        let left = (sw - popW) * 0.5;
        let top = sh - popH - 80;

        if (anchorBtn && typeof this._getStageElementRect === 'function') {
          const br = this._getStageElementRect(anchorBtn);
          if (br && br.width > 4 && br.height > 4) {
            if (!fromPill && dockPos === 'left') {
              left = br.right + 10;
              top = br.top + br.height * 0.5 - popH * 0.5;
            } else if (!fromPill && dockPos === 'right') {
              left = br.left - popW - 10;
              top = br.top + br.height * 0.5 - popH * 0.5;
            } else {
              left = br.left + br.width * 0.5 - popW * 0.5;
              top = br.top - popH - 10;
            }
          }
        }
        left = Math.max(10, Math.min(sw - popW - 10, left));
        top = Math.max(52, Math.min(sh - popH - 10, top));
        shapesPop.style.left = `${Math.round(left)}px`;
        shapesPop.style.top = `${Math.round(top)}px`;
      } else if (shapesPop._liveShapesForcedOpen) {
        shapesPop._liveShapesForcedOpen = false;
        shapesPop.style.display = 'none';
        if (btnInkShapes) btnInkShapes.classList.remove('is-popover-open');
        if (btnPillShapes) btnPillShapes.classList.remove('is-popover-open');
      }
    }

    async _applyStudentFullSnapshotObject(snapObj) {
      if (!snapObj || typeof snapObj !== 'object' || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      this._hideStudentLiveStatusOverlay();

      if (typeof snapObj.seq === 'number') {
        this._studentLiveAppliedSnapshotSeq = snapObj.seq;
      }
      if (typeof snapObj.fullSyncSeq === 'number') {
        this._studentLiveAppliedFullSyncSeq = snapObj.fullSyncSeq;
      }
      if (typeof snapObj.ht === 'number') {
        this._resetStudentPlayoutClock(snapObj.ht);
      } else {
        this._resetStudentPlayoutClock(null);
      }

      this._setStudentScreenAnnotatePauseBanner(Boolean(snapObj.screenAnnotatePaused));
      const nextSlideUid = String(snapObj.slideUid || '');
      this._studentLiveCurrentSlideUid = nextSlideUid;

      // 슬라이드/전체 리싱크 시 진행 중이던 큐와 오버레이 완전 클리어
      this._unmountStudentActiveLiveStrokeOverlay(false);
      this._studentLiveStrokeQueue = [];
      this._studentLiveCursorTimeline = [];
      this._studentLiveKfTimeline = [];
      this._studentPendingCommitKeys.main.clear();
      this._studentPendingCommitKeys.prob.clear();
      this._studentPendingCommitKeys.graph.clear();
      this._studentPendingCommitKeys.extraByUid.clear();
      this._studentDeferredLassoStrokeUpdates.clear();
      this._syncStudentLiveLassoTransformOverlay(null);
      this.mainLaserStrokes = [];

      this._liveViewerHiddenTools = ensureArrayFromRtdb(snapObj.hiddenTools);
      const normKf = this._normalizeKeyframeArraysFromRtdb(snapObj.kf || {}, true);

      if (typeof normKf.stageW === 'number' && normKf.stageW >= 320 && typeof normKf.stageH === 'number' && normKf.stageH >= 240) {
        this._liveViewerStageSize = { w: Math.round(normKf.stageW), h: Math.round(normKf.stageH) };
      }
      if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }

      await this._bindStudentSlideCardAssets(snapObj.cardAssetRefs || {}, normKf);
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      this._studentLiveInksMaps.main.clear();
      this._studentLiveInksMaps.prob.clear();
      this._studentLiveInksMaps.graph.clear();
      this._studentLiveInksMaps.extraByUid.clear();
      this._studentHydratedMainCache.clear();

      const rawInks = (snapObj.inks && typeof snapObj.inks === 'object') ? snapObj.inks : {};
      ['main', 'prob', 'graph'].forEach((bName) => {
        const bObj = rawInks[bName];
        if (bObj && typeof bObj === 'object') {
          Object.keys(bObj).sort().forEach((k) => {
            if (bObj[k]) {
              this._studentLiveInksMaps[bName].set(k, bObj[k]);
              if (bName === 'main') {
                const hyd = this._hydrateDeserializedStrokeFromRtdb(bObj[k], false);
                if (hyd) this._studentHydratedMainCache.set(k, hyd);
              }
            }
          });
        }
      });
      if (rawInks.extraByUid && typeof rawInks.extraByUid === 'object') {
        Object.keys(rawInks.extraByUid).forEach((cUid) => {
          const cObj = rawInks.extraByUid[cUid];
          if (cObj && typeof cObj === 'object') {
            const m = new Map();
            Object.keys(cObj).sort().forEach((sk) => {
              if (cObj[sk]) m.set(sk, cObj[sk]);
            });
            this._studentLiveInksMaps.extraByUid.set(cUid, m);
          }
        });
      }

      const clonedKf = JSON.parse(JSON.stringify(normKf));
      this._studentLiveDisplayKf = clonedKf;
      this._studentLiveLatestTargetKf = JSON.parse(JSON.stringify(normKf));
      const baseT = typeof snapObj.ht === 'number' ? snapObj.ht : 0;
      this._studentLiveKfTimeline = [{ t: baseT, kf: JSON.parse(JSON.stringify(normKf)), _appliedFinal: true }];
      if (this._studentLiveWasCameraLerping) {
        this._studentLiveWasCameraLerping = false;
        this._isZoomAnimating = false;
      }
      this._studentLastInkCameraSig = '';
      this._studentLastPrimaryPipSnapSig = '';

      this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf, false);
      this._rebuildStudentMainStrokesArrayFromCache(true);
      this._rebuildAndRenderStudentCardBucket('prob');
      this._rebuildAndRenderStudentCardBucket('graph');
      this._rebuildAndRenderStudentExtraCardBuckets();

      if (typeof this.render === 'function') {
        this.render();
      }
    }

    _rebuildStudentMainStrokesArrayFromCache(markDirty = true) {
      const nextMain = [];
      const keys = Array.from(this._studentLiveInksMaps.main.keys()).sort();
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (this._studentPendingCommitKeys.main.has(k)) continue;
        let st = this._studentHydratedMainCache.get(k);
        if (!st) {
          st = this._hydrateDeserializedStrokeFromRtdb(this._studentLiveInksMaps.main.get(k), false);
          if (st) this._studentHydratedMainCache.set(k, st);
        }
        if (st) nextMain.push(st);
      }
      this.inkStrokes = nextMain;
      if (markDirty) {
        this._inkBakeDirty = true;
      }
    }

    // 🚀 [O(1) 1획 증분 오프스크린 베이킹]: 연속 수식 필기 시 기존 150획 재베이킹을 0회로 차단!
    _commitSingleStrokeToStudentBucketNow(bucketName, key, hydratedStroke) {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !key || !hydratedStroke) return;

      if (bucketName === 'main') {
        this._studentPendingCommitKeys.main.delete(key);
        this._studentHydratedMainCache.set(key, hydratedStroke);

        // 현재 확정된 모든 키 중 가장 마지막 순서(일반 필기 추가 99.9% 케이스)인지 확인
        const allKeys = Array.from(this._studentLiveInksMaps.main.keys())
          .filter((ck) => !this._studentPendingCommitKeys.main.has(ck))
          .sort();
        const isAppendedTail = (allKeys.length > 0 && allKeys[allKeys.length - 1] === key && Array.isArray(this.inkStrokes) && this.inkStrokes.length === allKeys.length - 1);

        if (isAppendedTail) {
          this.inkStrokes.push(hydratedStroke);
          const canFastIncrementalBake = Boolean(
            !hydratedStroke.isHighlighter &&
            !hydratedStroke.isDashed &&
            !hydratedStroke.isShape &&
            !hydratedStroke.isProblemStamp &&
            !hydratedStroke.isGraphStamp &&
            this._hasBakedStrokes &&
            this._inkBakeCamera &&
            !this._inkBakeDirty &&
            !this._lassoExcludedBakeSet &&
            typeof this._flushPendingIncrementalBakes === 'function'
          );
          if (canFastIncrementalBake) {
            if (!Array.isArray(this._pendingIncrementalBakeStrokes)) {
              this._pendingIncrementalBakeStrokes = [];
            }
            this._pendingIncrementalBakeStrokes.push(hydratedStroke);
            this._flushPendingIncrementalBakes();
          } else {
            this._inkBakeDirty = true;
          }
        } else {
          this._rebuildStudentMainStrokesArrayFromCache(true);
        }
        if (typeof this.requestRender === 'function') this.requestRender();
        return;
      }

      if (bucketName === 'prob' || bucketName === 'graph') {
        this._studentPendingCommitKeys[bucketName].delete(key);
        this._rebuildAndRenderStudentCardBucket(bucketName);
        return;
      }

      const safeUid = sanitizeRtdbChildKey(bucketName);
      const pendSet = this._studentPendingCommitKeys.extraByUid.get(safeUid);
      if (pendSet) pendSet.delete(key);
      this._rebuildAndRenderStudentExtraCardBuckets();
    }

    _onStudentCommittedStrokeUpserted(bucketName, key, rawVal, isAddedEvent = true) {
      if (typeof rawVal.tEnd === 'number') {
        this._observeHostTimestampOnStudent(rawVal.tEnd);
      } else if (typeof rawVal.t0 === 'number') {
        this._observeHostTimestampOnStudent(rawVal.t0);
      }

      // 올가미 드래그 변형 진행 중(또는 180ms 플레이아웃 버퍼 안의 빠른 올가미 스냅 전) 도착한 child_changed는 올가미 애니메이션 완료 프레임까지 지연하여 미리 끝 위치로 튀거나 2배 이동하는 현상 원천 차단!
      if (
        !isAddedEvent &&
        bucketName === 'main' &&
        (
          (this._studentActiveLassoOpId && this._studentActiveLassoKeySet.has(key)) ||
          this._hasPendingLassoOpInStudentTimeline(key)
        )
      ) {
        this._studentDeferredLassoStrokeUpdates.set(key, rawVal);
        return;
      }

      this._studentLiveInksMaps[bucketName].set(key, rawVal);
      const isCard = (bucketName !== 'main');
      const hydrated = this._hydrateDeserializedStrokeFromRtdb(rawVal, isCard);
      if (!hydrated) return;

      const pNow = nowPerfMs();
      const strokeId = String(hydrated.id || '');

      // 1) 현재 플레이아웃 큐에서 그려지고 있는 바로 그 획이면 즉시 스냅하지 않고 끝점까지 스르륵 완주 후 확정되도록 연결!
      if (strokeId) {
        const qItem = this._studentLiveStrokeQueue.find((it) => it && it.id === strokeId && it.bucketName === bucketName);
        if (qItem) {
          this._studentPendingCommitKeys[bucketName].add(key);
          qItem.committedKey = key;
          qItem.committedHydrated = hydrated;
          qItem.isEnded = true;
          qItem.endedPerfMs = pNow;

          if (hydrated.isShape) {
            qItem.isShape = true;
            qItem.renderObj.isShape = true;
            qItem.renderObj.shape = hydrated.shape;
            qItem.renderObj.cardShape = hydrated.cardShape;
            qItem.renderObj.shapePressure = hydrated.shapePressure;
          } else if (Array.isArray(hydrated.points) && hydrated.points.length > 0 && hydrated.points.length <= 1800) {
            // pointerup 시 호스트 Savitzky-Golay 마감(finish)으로 정돈된 끝단 2점 및 추가 꼬리 점을 매끄럽게 정합
            const replaceFrom = Math.max(0, Math.min(qItem.accPts.length - 2, hydrated.points.length - 1));
            let prevHt = replaceFrom > 0
              ? (typeof qItem.accPts[replaceFrom - 1]._ht === 'number' ? qItem.accPts[replaceFrom - 1]._ht : qItem.t0)
              : qItem.t0;
            const totalHyd = hydrated.points.length;
            const remainCnt = Math.max(1, totalHyd - replaceFrom);
            const fallbackEndMs = (typeof rawVal.tEnd === 'number' && rawVal.tEnd >= prevHt)
              ? rawVal.tEnd
              : (prevHt + Math.min(32, remainCnt * 5));
            qItem.accPts.length = replaceFrom;
            for (let ti = replaceFrom; ti < totalHyd; ti++) {
              const srcPt = hydrated.points[ti];
              const tailPt = { ...srcPt };
              const rawPtHt = (typeof srcPt._ht === 'number')
                ? srcPt._ht
                : Math.round(prevHt + ((fallbackEndMs - prevHt) * (ti - replaceFrom + 1)) / remainCnt);
              const ptHt = Math.max(prevHt, rawPtHt);
              defineNonEnumProp(tailPt, '_ht', ptHt);
              prevHt = ptHt;
              qItem.accPts.push(tailPt);
            }
            qItem.tEnd = Math.max(qItem.tEnd, prevHt);
          }
          this._ensureStudentLiveViewerRaf();
          return;
        }
      }

      // 2) liveStroke 패킷 없이 40ms 내 바로 child_added로 도착한 초단획(수식 '=', 숫자 '1', 부호 등)도 실제 필기 시간 그대로 큐에 넣어 부드럽게 드로잉!
      if (
        isAddedEvent &&
        this._studentClockInitialized &&
        !hydrated.isProblemStamp &&
        !hydrated.isGraphStamp &&
        Array.isArray(hydrated.points) &&
        hydrated.points.length >= 2 &&
        typeof rawVal.t0 === 'number'
      ) {
        const playMs = this._getStudentPlayoutClockMs(pNow);
        const t0 = rawVal.t0;
        const tEnd = Math.max(t0 + 8, typeof rawVal.tEnd === 'number' ? rawVal.tEnd : (t0 + 18));
        if (tEnd > playMs + 4) {
          this._studentPendingCommitKeys[bucketName].add(key);
          const accPts = hydrated.points.map((pt, idx, arr) => {
            const cPt = { ...pt };
            if (typeof pt._ht === 'number') {
              defineNonEnumProp(cPt, '_ht', pt._ht);
            } else {
              const estHt = arr.length <= 1 ? t0 : Math.round(t0 + ((tEnd - t0) * idx) / (arr.length - 1));
              defineNonEnumProp(cPt, '_ht', estHt);
            }
            return cPt;
          });
          const renderClone = {
            ...hydrated,
            points: [accPts[0]]
          };
          this._studentLiveStrokeQueue.push({
            id: strokeId || `short_${key}`,
            bucketName,
            target: bucketName,
            isCard,
            t0,
            tEnd,
            accPts,
            isShape: Boolean(hydrated.isShape),
            isEnded: true,
            endedPerfMs: pNow,
            committedKey: key,
            committedHydrated: hydrated,
            renderObj: renderClone
          });
          this._ensureStudentLiveViewerRaf();
          return;
        }
      }

      // 3) 기존 획 수정(올가미 완료 / 호 편집 완료) 또는 지각 도착 획 즉시 반영
      if (bucketName === 'main') {
        if (isAddedEvent) {
          this._commitSingleStrokeToStudentBucketNow('main', key, hydrated);
        } else {
          this._studentPendingCommitKeys.main.delete(key);
          this._studentHydratedMainCache.set(key, hydrated);
          this._rebuildStudentMainStrokesArrayFromCache(true);
          if (typeof this.requestRender === 'function') this.requestRender();
        }
      } else {
        this._studentPendingCommitKeys[bucketName].delete(key);
        this._rebuildAndRenderStudentCardBucket(bucketName);
      }
    }

    _onStudentCommittedStrokeRemoved(bucketName, key) {
      const existed = this._studentLiveInksMaps[bucketName].delete(key);
      this._studentPendingCommitKeys[bucketName].delete(key);
      this._studentDeferredLassoStrokeUpdates.delete(key);

      // 혹시 큐에서 대기 중이던 획이 즉시 지우개/Undo로 취소된 경우 큐에서도 제거
      for (let i = this._studentLiveStrokeQueue.length - 1; i >= 0; i--) {
        const it = this._studentLiveStrokeQueue[i];
        if (it && it.committedKey === key && it.bucketName === bucketName) {
          if (this._studentMountedLiveOverlay === it) {
            this._unmountStudentActiveLiveStrokeOverlay(false);
          }
          this._studentLiveStrokeQueue.splice(i, 1);
        }
      }

      if (!existed) return;

      if (bucketName === 'main') {
        this._studentHydratedMainCache.delete(key);
        this._rebuildStudentMainStrokesArrayFromCache(true);
        if (typeof this.requestRender === 'function') this.requestRender();
      } else {
        this._rebuildAndRenderStudentCardBucket(bucketName);
      }
    }

    _onStudentExtraCardsInksUpdated() {
      // extra 카드에서 방금 확정된 획이 큐에서 진행 중이라면 끝점 완주 후 연결
      const pNow = nowPerfMs();
      for (let qIdx = 0; qIdx < this._studentLiveStrokeQueue.length; qIdx++) {
        const qItem = this._studentLiveStrokeQueue[qIdx];
        if (!qItem || !qItem.isCard || qItem.target === 'prob' || qItem.target === 'graph') continue;
        const safeUid = sanitizeRtdbChildKey(qItem.target);
        const cardMap = this._studentLiveInksMaps.extraByUid.get(safeUid);
        if (!cardMap) continue;
        for (const [sk, rawVal] of cardMap.entries()) {
          if (rawVal && rawVal.id && rawVal.id === qItem.id && !qItem.committedKey) {
            let pendSet = this._studentPendingCommitKeys.extraByUid.get(safeUid);
            if (!pendSet) {
              pendSet = new Set();
              this._studentPendingCommitKeys.extraByUid.set(safeUid, pendSet);
            }
            pendSet.add(sk);
            const hyd = this._hydrateDeserializedStrokeFromRtdb(rawVal, true);
            qItem.committedKey = sk;
            qItem.committedHydrated = hyd;
            qItem.isEnded = true;
            qItem.endedPerfMs = pNow;
            break;
          }
        }
      }
      this._rebuildAndRenderStudentExtraCardBuckets();
      if (this._studentLiveStrokeQueue.length > 0) {
        this._ensureStudentLiveViewerRaf();
      }
    }

    _rebuildAndRenderStudentCardBucket(bucketName) {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      this._ensureStudentAllCardCanvasesHiDpi();
      const mounted = this._studentMountedLiveOverlay;

      if (bucketName === 'prob') {
        const nextProb = [];
        const keys = Array.from(this._studentLiveInksMaps.prob.keys()).sort();
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          if (this._studentPendingCommitKeys.prob.has(k)) continue;
          const st = this._hydrateDeserializedStrokeFromRtdb(this._studentLiveInksMaps.prob.get(k), true);
          if (st) nextProb.push(st);
        }
        this.problemInkStrokes = nextProb;
        if (mounted && mounted.target === 'prob' && mounted.renderObj) {
          this.problemInkStrokes.push(mounted.renderObj);
          if (typeof this.renderProblemCardCanvas === 'function') {
            this.renderProblemCardCanvas(mounted.renderObj, false);
          }
        } else if (typeof this.renderProblemCardCanvas === 'function') {
          this.renderProblemCardCanvas();
        }
        return;
      }

      if (bucketName === 'graph') {
        const nextGraph = [];
        const keys = Array.from(this._studentLiveInksMaps.graph.keys()).sort();
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          if (this._studentPendingCommitKeys.graph.has(k)) continue;
          const st = this._hydrateDeserializedStrokeFromRtdb(this._studentLiveInksMaps.graph.get(k), true);
          if (st) nextGraph.push(st);
        }
        this.graphInkStrokes = nextGraph;
        const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
        if (gWidget && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
          const gw = parseFloat(gWidget.style.width) || gWidget.offsetWidth || 360;
          const gh = Math.max(60, Math.round(gw * (this.graphCardAspect || 0.82)));
          this._reprojectPipCardInkFromMathCoords('primary', gw, gh);
        }
        if (mounted && mounted.target === 'graph' && mounted.renderObj) {
          this.graphInkStrokes.push(mounted.renderObj);
          if (typeof this.renderGraphCardCanvas === 'function') {
            this.renderGraphCardCanvas(mounted.renderObj, false);
          }
        } else if (typeof this.renderGraphCardCanvas === 'function') {
          this.renderGraphCardCanvas();
        }
      }
    }

    _rebuildAndRenderStudentExtraCardBuckets() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      this._ensureStudentAllCardCanvasesHiDpi();
      const mounted = this._studentMountedLiveOverlay;

      const applyToExtraCards = (cards, isPipGraph) => {
        if (!Array.isArray(cards)) return;
        for (let cIdx = 0; cIdx < cards.length; cIdx++) {
          const c = cards[cIdx];
          if (!c || !c.el) continue;
          const rawUid = c.cardUid || c.el._cardUid || '';
          const safeUid = sanitizeRtdbChildKey(rawUid);
          const map = this._studentLiveInksMaps.extraByUid.get(safeUid);
          const pendSet = this._studentPendingCommitKeys.extraByUid.get(safeUid);
          const nextArr = [];
          if (map) {
            const keys = Array.from(map.keys()).sort();
            for (let i = 0; i < keys.length; i++) {
              const k = keys[i];
              if (pendSet && pendSet.has(k)) continue;
              const st = this._hydrateDeserializedStrokeFromRtdb(map.get(k), true);
              if (st) nextArr.push(st);
            }
          }
          c.el._cardInkStrokes = nextArr;
          if (isPipGraph && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
            const cw = parseFloat(c.el.style.width) || c.el.offsetWidth || 360;
            const ch = Math.max(60, Math.round(cw * (c.aspect || 0.82)));
            this._reprojectPipCardInkFromMathCoords(c, cw, ch);
          }
          if (mounted && mounted.target === rawUid && mounted.renderObj) {
            c.el._cardInkStrokes.push(mounted.renderObj);
            if (typeof c.el._renderCardInkCanvas === 'function') {
              c.el._renderCardInkCanvas(mounted.renderObj, false);
            }
          } else if (typeof c.el._renderCardInkCanvas === 'function') {
            c.el._renderCardInkCanvas();
          }
        }
      };

      applyToExtraCards(this.extraProblemCards, false);
      applyToExtraCards(this.extraGraphCards, true);
    }

    _findStudentCardEntryByTarget(target) {
      if (target === 'prob') {
        const el = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
        return el ? { kind: 'prob', el, strokesArr: this.problemInkStrokes, renderFn: (act) => this.renderProblemCardCanvas && this.renderProblemCardCanvas(act, false) } : null;
      }
      if (target === 'graph') {
        const el = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
        return el ? { kind: 'graph', el, strokesArr: this.graphInkStrokes, renderFn: (act) => this.renderGraphCardCanvas && this.renderGraphCardCanvas(act, false) } : null;
      }
      const searchExtra = (cards) => {
        if (!Array.isArray(cards)) return null;
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          const uid = c && (c.cardUid || (c.el && c.el._cardUid));
          if (uid && uid === target && c.el) {
            if (!Array.isArray(c.el._cardInkStrokes)) c.el._cardInkStrokes = [];
            return {
              kind: 'extra',
              el: c.el,
              strokesArr: c.el._cardInkStrokes,
              renderFn: (act) => c.el._renderCardInkCanvas && c.el._renderCardInkCanvas(act, false)
            };
          }
        }
        return null;
      };
      return searchExtra(this.extraProblemCards) || searchExtra(this.extraGraphCards);
    }

    _unmountStudentActiveLiveStrokeOverlay(triggerRender = false) {
      const prev = this._studentMountedLiveOverlay;
      this._studentMountedLiveOverlay = null;
      if (!prev) return;
      if (prev.target === 'main') {
        this.isDrawingInk = false;
        this.currentInkStroke = null;
        if (triggerRender && typeof this.requestRender === 'function') this.requestRender();
      } else {
        const entry = this._findStudentCardEntryByTarget(prev.target);
        if (entry && Array.isArray(entry.strokesArr)) {
          const idx = entry.strokesArr.indexOf(prev.renderObj);
          if (idx !== -1) entry.strokesArr.splice(idx, 1);
          if (triggerRender && typeof entry.renderFn === 'function') {
            entry.renderFn(null);
          }
        }
      }
    }

    _mountStudentActiveLiveStrokeOverlay(liveItem) {
      if (!liveItem || !liveItem.renderObj) return;
      if (this._studentMountedLiveOverlay && this._studentMountedLiveOverlay !== liveItem) {
        this._unmountStudentActiveLiveStrokeOverlay(true);
      }
      this._studentMountedLiveOverlay = liveItem;
      if (liveItem.target === 'main') {
        this.isDrawingInk = true;
        this.currentInkStroke = liveItem.renderObj;
      } else {
        this._ensureStudentAllCardCanvasesHiDpi();
        const entry = this._findStudentCardEntryByTarget(liveItem.target);
        if (entry && Array.isArray(entry.strokesArr)) {
          const last = entry.strokesArr[entry.strokesArr.length - 1];
          if (last !== liveItem.renderObj) {
            const oldIdx = entry.strokesArr.indexOf(liveItem.renderObj);
            if (oldIdx !== -1) entry.strokesArr.splice(oldIdx, 1);
            entry.strokesArr.push(liveItem.renderObj);
          }
        }
      }
    }

    // 🎨 [60fps 타임라인 플레이아웃 큐 입력]: baseIdx 기반 슬라이딩 윈도우 병합 (104점 이후에도 영구 무결점 보간)
    _onStudentReceiveLiveStrokePacket(pkt) {
      if (!pkt) {
        // 호스트에서 펜을 뗀 신호: 큐의 마지막 활성 획을 종료 대기(isEnded)로 전환하여 끝점까지 스르륵 완주하게 함!
        const pNow = nowPerfMs();
        for (let i = 0; i < this._studentLiveStrokeQueue.length; i++) {
          const it = this._studentLiveStrokeQueue[i];
          if (it && !it.isEnded) {
            it.isEnded = true;
            it.endedPerfMs = pNow;
          }
        }
        if (this._studentLiveStrokeQueue.length > 0) {
          this._ensureStudentLiveViewerRaf();
        }
        return;
      }

      if (typeof pkt.t === 'number') {
        this._observeHostTimestampOnStudent(pkt.t);
      }

      const target = String(pkt.target || 'main');
      const bucketName = (target === 'main' || target === 'prob' || target === 'graph') ? target : target;
      const isCard = Boolean(pkt.isCard || target !== 'main');
      const hydrated = this._hydrateDeserializedStrokeFromRtdb({ ...pkt, isCard }, isCard);
      if (!hydrated) return;

      const chunkPts = Array.isArray(hydrated.points) ? hydrated.points : [];
      const t0 = typeof pkt.t0 === 'number' ? pkt.t0 : (typeof pkt.t === 'number' ? pkt.t : 0);
      const pktTime = typeof pkt.t === 'number' ? pkt.t : t0;
      const baseIdx = Math.max(0, Number(pkt.baseIdx) || 0);
      const pNow = nowPerfMs();

      // 타임스탬프가 없는 레거시/도형 점에 대한 안전한 _ht 보장
      for (let i = 0; i < chunkPts.length; i++) {
        const pt = chunkPts[i];
        if (pt && typeof pt._ht !== 'number') {
          const estHt = chunkPts.length <= 1 ? t0 : Math.round(t0 + ((Math.max(t0, pktTime) - t0) * i) / (chunkPts.length - 1));
          defineNonEnumProp(pt, '_ht', estHt);
        }
      }

      let qItem = this._studentLiveStrokeQueue.find((it) => it && it.id === hydrated.id && it.target === target);

      if (!qItem) {
        // 이전 미종료 획이 남아 있다면 자동 마감 마킹
        for (let i = 0; i < this._studentLiveStrokeQueue.length; i++) {
          const prevIt = this._studentLiveStrokeQueue[i];
          if (prevIt && !prevIt.isEnded) {
            prevIt.isEnded = true;
            prevIt.endedPerfMs = pNow;
          }
        }

        const accPts = chunkPts.slice();
        const lastHt = (accPts.length > 0 && typeof accPts[accPts.length - 1]._ht === 'number')
          ? accPts[accPts.length - 1]._ht
          : pktTime;
        hydrated.points = accPts.length > 0 ? [accPts[0]] : [];

        qItem = {
          id: hydrated.id,
          bucketName,
          target,
          isCard,
          t0,
          tEnd: Math.max(t0, lastHt),
          accPts,
          isShape: Boolean(hydrated.isShape),
          isEnded: false,
          endedPerfMs: 0,
          committedKey: '',
          committedHydrated: null,
          renderObj: hydrated
        };
        this._studentLiveStrokeQueue.push(qItem);
      } else {
        const renderObj = qItem.renderObj;
        renderObj.color = hydrated.color;
        renderObj.size = hydrated.size;
        renderObj.highlighterSize = hydrated.highlighterSize;
        renderObj.isHighlighter = hydrated.isHighlighter;
        renderObj.isDashed = hydrated.isDashed;
        renderObj.isShape = hydrated.isShape;
        renderObj.shapePressure = hydrated.shapePressure;
        renderObj.shape = hydrated.shape;
        renderObj.cardShape = hydrated.cardShape;
        qItem.isShape = Boolean(hydrated.isShape);

        if (hydrated.isShape) {
          qItem.accPts = chunkPts.slice();
          renderObj.points = chunkPts.slice();
          qItem.tEnd = Math.max(qItem.tEnd, pktTime);
        } else {
          // 96점 슬라이딩 윈도우 병합: baseIdx 이전의 과거 누적 점들은 100% 보존하고 새 꼬리만 덮어쓰기/확장!
          const clampBase = Math.min(qItem.accPts.length, baseIdx);
          qItem.accPts.length = clampBase;
          let prevHt = clampBase > 0
            ? (typeof qItem.accPts[clampBase - 1]._ht === 'number' ? qItem.accPts[clampBase - 1]._ht : qItem.t0)
            : qItem.t0;
          for (let i = 0; i < chunkPts.length; i++) {
            const pt = chunkPts[i];
            if (!pt) continue;
            const curHt = Math.max(prevHt, typeof pt._ht === 'number' ? pt._ht : prevHt);
            defineNonEnumProp(pt, '_ht', curHt);
            prevHt = curHt;
            qItem.accPts.push(pt);
          }
          qItem.tEnd = Math.max(qItem.tEnd, prevHt);
        }
      }

      this._ensureStudentLiveViewerRaf();
    }

    _onStudentReceiveCursorPacket(pkt) {
      if (!pkt) return;
      if (typeof pkt.t === 'number') {
        this._observeHostTimestampOnStudent(pkt.t);
      }

      const rawT = typeof pkt.t === 'number' ? pkt.t : this._getStudentPlayoutClockMs();
      const tl = this._studentLiveCursorTimeline;
      const prevT = tl.length > 0 ? tl[tl.length - 1].t : -1;
      const sampleT = Math.max(prevT + 1, rawT);
      const rawMode = String(pkt.cursorKind || pkt.mode || 'arrow');

      tl.push({
        t: sampleT,
        visible: rawMode !== 'hidden' && pkt.mode !== 'hidden',
        x: Number(pkt.x) || 0,
        y: Number(pkt.y) || 0,
        mode: rawMode === 'hover' ? 'arrow' : rawMode,
        cursorKind: rawMode === 'hover' ? 'arrow' : rawMode,
        drawing: Boolean(pkt.drawing),
        isDrawing: Boolean(pkt.drawing),
        color: String(pkt.color || '#00d2d3'),
        pt: String(pkt.pt || 'm'),
        uiScreen: Boolean(pkt.uiScreen),
        uiBarId: pkt.uiBarId ? String(pkt.uiBarId) : '',
        uiBtnKey: pkt.uiBtnKey ? String(pkt.uiBtnKey) : '',
        unx: typeof pkt.unx === 'number' ? pkt.unx : undefined,
        uny: typeof pkt.uny === 'number' ? pkt.uny : undefined,
        bnx: typeof pkt.bnx === 'number' ? pkt.bnx : undefined,
        bny: typeof pkt.bny === 'number' ? pkt.bny : undefined,
        tkModalId: pkt.tkModalId ? String(pkt.tkModalId) : '',
        tkNx: typeof pkt.tkNx === 'number' ? pkt.tkNx : undefined,
        tkNy: typeof pkt.tkNy === 'number' ? pkt.tkNy : undefined,
        cardKey: pkt.cardKey ? String(pkt.cardKey) : '',
        nx: typeof pkt.nx === 'number' ? pkt.nx : undefined,
        ny: typeof pkt.ny === 'number' ? pkt.ny : undefined,
        target: String(pkt.target || 'main'),
        laserId: pkt.laserId ? String(pkt.laserId) : '',
        laserPts: (rawMode === 'laser' && pkt.laserId && pkt.laserPts) ? ensureArrayFromRtdb(pkt.laserPts) : null
      });

      while (tl.length > LIVE_CURSOR_TIMELINE_MAX_LEN) {
        tl.shift();
      }

      this._ensureStudentLiveViewerRaf();
    }

    // [▶ 영상보기] _resolveCursorEventScreenPos와 100% 동일한 시맨틱 좌표 역투영기 (학생 리플로우·모달·카드 완벽 대응)
    _resolveStudentLiveCursorStagePos(ev) {
      if (!ev) return { x: 0, y: 0 };
      const isHiddenEl = (el) => (typeof this._isElementHiddenForReplayCursor === 'function')
        ? this._isElementHiddenForReplayCursor(el)
        : Boolean(!el || (el.style && el.style.display === 'none'));

      if (ev.uiScreen && typeof this._getStageElementRect === 'function') {
        if (ev.uiBtnKey && typeof this._findAudioUiButtonByKey === 'function') {
          const btnEl = this._findAudioUiButtonByKey(ev.uiBtnKey, ev.uiBarId);
          if (btnEl && !isHiddenEl(btnEl)) {
            const r = this._getStageElementRect(btnEl);
            if (r && r.width > 2 && r.height > 2 && r.right > 0 && r.bottom > 0) {
              const isActiveCls = Boolean(btnEl.classList && btnEl.classList.contains('replay-ui-btn-active'));
              const cssScale = isActiveCls ? 0.96 : 1.0;
              const baseW = r.width / cssScale;
              const baseH = r.height / cssScale;
              const bnx = typeof ev.bnx === 'number' ? ev.bnx : 0.5;
              const bny = typeof ev.bny === 'number' ? ev.bny : 0.5;
              return {
                x: (r.left + r.width * 0.5) + (bnx - 0.5) * baseW,
                y: (r.top + r.height * 0.5) + (bny - 0.5) * baseH
              };
            }
          }
        }
        if (ev.tkModalId && typeof ev.tkNx === 'number' && typeof ev.tkNy === 'number' && typeof this.getRegisteredToolkitTool === 'function') {
          const tkTool = this.getRegisteredToolkitTool(ev.tkModalId);
          const tkBoxEl = (tkTool && typeof tkTool.getModalBoxElement === 'function') ? tkTool.getModalBoxElement() : null;
          if (tkBoxEl && !isHiddenEl(tkBoxEl)) {
            const br = this._getStageElementRect(tkBoxEl);
            if (br && br.width > 4 && br.height > 4) {
              return {
                x: br.left + ev.tkNx * br.width,
                y: br.top + ev.tkNy * br.height
              };
            }
          }
        }
        if (
          ev.uiBarId &&
          ev.uiBarId !== 'railDrawer' &&
          ev.uiBarId !== 'railDock' &&
          ev.uiBarId !== 'sidebarRail' &&
          typeof ev.unx === 'number' &&
          typeof ev.uny === 'number' &&
          typeof this._resolveAudioUiBarElement === 'function'
        ) {
          const barEl = this._resolveAudioUiBarElement(ev.uiBarId);
          if (barEl && !isHiddenEl(barEl)) {
            const br = this._getStageElementRect(barEl);
            if (br && br.width > 2 && br.height > 2 && br.right > 0 && br.bottom > 0) {
              return {
                x: br.left + ev.unx * br.width,
                y: br.top + ev.uny * br.height
              };
            }
          }
        }
        return { x: ev.x, y: ev.y };
      }

      if (ev.cardKey && typeof ev.nx === 'number' && typeof ev.ny === 'number' && typeof this.getCardElementByAudioKey === 'function' && typeof this._getStageElementRect === 'function') {
        const cardEl = this.getCardElementByAudioKey(ev.cardKey);
        if (cardEl && cardEl.style.display !== 'none' && !cardEl.classList.contains('minimized')) {
          const bodyEl = cardEl.querySelector('.problem-card-body');
          if (bodyEl) {
            const r = this._getStageElementRect(bodyEl);
            if (r && r.width > 0 && r.height > 0) {
              return {
                x: r.left + ev.nx * r.width,
                y: r.top + ev.ny * r.height
              };
            }
          }
        }
      }

      return { x: ev.x, y: ev.y };
    }

    // 스텔스 잠금 카드(.pip-stealth-locked) 상단 헤더 위로 선생님 포인터가 올라갈 때 자연스럽게 헤더 기상(Peek) 동기화
    _syncStudentLiveCardStealthPeek(hoverCursor) {
      if (typeof document === 'undefined') return;
      const kf = this._studentLiveDisplayKf || this._currentAppliedAudioKeyframe || null;
      const entries = [
        {
          el: document.getElementById('problemCardWidget'),
          keys: ['problemCardWidget', 'problem_main', kf && kf.probCardUid].filter(Boolean),
          baseStealth: Boolean(kf && kf.probCardStealth)
        },
        {
          el: document.getElementById('graphCardWidget'),
          keys: ['graphCardWidget', 'graph_main', kf && kf.graphCardUid].filter(Boolean),
          baseStealth: Boolean(kf && kf.graphCardStealth)
        },
        ...((this.extraProblemCards || []).map((c, idx) => {
          const st = (kf && Array.isArray(kf.extraProbStates))
            ? (c && c.cardUid ? kf.extraProbStates.find((s) => s && s.uid === c.cardUid) : kf.extraProbStates[idx])
            : null;
          return {
            el: c && c.el,
            keys: [`problem_extra_${idx}`, c && c.cardUid, c && c.el && c.el.id].filter(Boolean),
            baseStealth: Boolean(st && st.stealth)
          };
        })),
        ...((this.extraGraphCards || []).map((c, idx) => {
          const st = (kf && Array.isArray(kf.extraGraphStates))
            ? (c && c.cardUid ? kf.extraGraphStates.find((s) => s && s.uid === c.cardUid) : kf.extraGraphStates[idx])
            : null;
          return {
            el: c && c.el,
            keys: [`graph_extra_${idx}`, c && c.cardUid, c && c.el && c.el.id].filter(Boolean),
            baseStealth: Boolean(st && st.stealth)
          };
        }))
      ];

      entries.forEach((entry) => {
        const el = entry.el;
        if (!el || el.style.display === 'none') return;
        let shouldPeek = false;
        if (hoverCursor && hoverCursor.visible) {
          if (hoverCursor.uiBarId && entry.keys.includes(hoverCursor.uiBarId)) {
            shouldPeek = true;
          } else if (typeof hoverCursor.x === 'number' && typeof hoverCursor.y === 'number' && typeof this._getStageElementRect === 'function') {
            const cr = this._getStageElementRect(el);
            if (cr && hoverCursor.x >= cr.left - 14 && hoverCursor.x <= cr.right + 14 && hoverCursor.y >= cr.top - 10 && hoverCursor.y <= cr.top + 44) {
              shouldPeek = true;
            }
          }
        }
        if (shouldPeek) {
          if (el.classList.contains('pip-stealth-locked')) {
            el._livePeekForcedOpen = true;
            el.classList.remove('pip-stealth-locked');
          }
        } else if (el._livePeekForcedOpen) {
          el._livePeekForcedOpen = false;
          el.classList.toggle('pip-stealth-locked', entry.baseStealth);
        }
      });
    }

    _applyStudentLiveLaserTrajectory(laserId, target, tuplePts) {
      if (!tuplePts || tuplePts.length === 0) return;
      const pNow = nowPerfMs();

      if (target === 'main_board' || target === 'main_graph' || target === 'main') {
        if (!Array.isArray(this.mainLaserStrokes)) this.mainLaserStrokes = [];
        const isBoard = (target === 'main_board') || (target === 'main' && this.isGraphCovered && !this.pdfPageBoardData);
        let st = this._studentLiveLaserTracker.get(laserId);
        const pts = tuplePts.map((tp) => ({ x: Number(tp[0]) || 0, y: Number(tp[1]) || 0, t: pNow }));
        if (!st || !this.mainLaserStrokes.includes(st)) {
          this._finalizeAllActiveStudentLasers(laserId);
          st = {
            _liveLaserId: laserId,
            isBoard,
            finished: false,
            finishedAt: 0,
            points: pts
          };
          this.mainLaserStrokes.push(st);
          this._studentLiveLaserTracker.set(laserId, st);
        } else {
          st.isBoard = isBoard;
          st.finished = false;
          st.points = pts;
        }
        if (typeof this._ensureMainLaserLoop === 'function') {
          this._ensureMainLaserLoop();
        }
        return;
      }

      const cardEntry = this._findStudentCardEntryByTarget(target);
      const lState = cardEntry && cardEntry.el && cardEntry.el._cardLaserState;
      if (!lState) return;
      const pts = tuplePts.map((tp) => ({ x: Number(tp[0]) || 0, y: Number(tp[1]) || 0, t: pNow }));
      let cst = this._studentLiveLaserTracker.get(laserId);
      if (!cst || !lState.strokes.includes(cst)) {
        this._finalizeAllActiveStudentLasers(laserId);
        cst = {
          _liveLaserId: laserId,
          finished: false,
          finishedAt: 0,
          points: pts
        };
        lState.strokes.push(cst);
        this._studentLiveLaserTracker.set(laserId, cst);
      } else {
        cst.finished = false;
        cst.points = pts;
      }
      this._kickStudentCardLaserFadeLoop(cardEntry.el);
    }

    _kickStudentCardLaserFadeLoop(cardEl) {
      if (!cardEl || !cardEl._cardLaserState || cardEl._liveCardLaserRaf) return;
      const lState = cardEl._cardLaserState;
      const bodyEl = cardEl.querySelector('.problem-card-body');
      const laserCanvas = bodyEl && bodyEl.querySelector('.card-laser-canvas');
      if (!laserCanvas) return;

      const HOLD_MS = 1650;
      const FADE_MS = 750;
      const step = () => {
        cardEl._liveCardLaserRaf = null;
        if (!this._isStudentLiveViewerActive || !cardEl.isConnected) return;
        const now = nowPerfMs();
        const sizeInfo = (typeof cardEl._syncCardLaserSize === 'function')
          ? cardEl._syncCardLaserSize()
          : { w: 480, h: 320, dpr: 2 };
        const ctx = laserCanvas.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.setTransform(sizeInfo.dpr, 0, 0, sizeInfo.dpr, 0, 0);
        ctx.clearRect(0, 0, sizeInfo.w, sizeInfo.h);

        lState.strokes = (lState.strokes || []).filter((st) => {
          if (!st || !st.points || !st.points.length) return false;
          if (!st.finished) return true;
          return (now - (st.finishedAt || now)) < (HOLD_MS + FADE_MS);
        });

        for (let sIdx = 0; sIdx < lState.strokes.length; sIdx++) {
          const st = lState.strokes[sIdx];
          let life = 1.0;
          if (st.finished) {
            const elp = Math.max(0, now - (st.finishedAt || now));
            if (elp > HOLD_MS) life = Math.pow(1 - Math.min(1, (elp - HOLD_MS) / FADE_MS), 1.45);
          }
          if (life <= 0.01) continue;
          ctx.save();
          ctx.globalAlpha = life;
          ctx.strokeStyle = '#dc2626';
          ctx.fillStyle = '#dc2626';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const pts = st.points;
          const w = sizeInfo.w;
          const h = sizeInfo.h;
          if (pts.length === 1) {
            ctx.beginPath();
            ctx.arc(pts[0].x * w, pts[0].y * h, 1.3, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo(pts[0].x * w, pts[0].y * h);
            for (let i = 1; i < pts.length - 1; i++) {
              const mx = ((pts[i].x + pts[i + 1].x) * 0.5) * w;
              const my = ((pts[i].y + pts[i + 1].y) * 0.5) * h;
              ctx.quadraticCurveTo(pts[i].x * w, pts[i].y * h, mx, my);
            }
            const last = pts[pts.length - 1];
            ctx.lineTo(last.x * w, last.y * h);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();

        if (lState.strokes.length > 0) {
          cardEl._liveCardLaserRaf = requestAnimationFrame(step);
        }
      };
      cardEl._liveCardLaserRaf = requestAnimationFrame(step);
    }

    _finalizeAllActiveStudentLasers(exceptId = '') {
      const pNow = nowPerfMs();
      for (const [id, st] of Array.from(this._studentLiveLaserTracker.entries())) {
        if (exceptId && id === exceptId) continue;
        if (st && !st.finished) {
          st.finished = true;
          st.finishedAt = pNow;
        }
        this._studentLiveLaserTracker.delete(id);
      }
      if (Array.isArray(this.mainLaserStrokes) && this.mainLaserStrokes.length > 0 && typeof this._ensureMainLaserLoop === 'function') {
        this._ensureMainLaserLoop();
      }
    }

    // 🎯 [키프레임 타임라인 지터 버퍼 입력]: 패킷 도착 즉시 튀지 않고 타임라인에 쌓아 _interpolateAudioWorkspaceKeyframes로 60fps 등속 재생!
    _onStudentReceiveDynKfPatch(pkt) {
      if (!pkt) return;
      if (pkt.slideUid && this._studentLiveCurrentSlideUid && pkt.slideUid !== this._studentLiveCurrentSlideUid) {
        return;
      }
      if (typeof pkt.t === 'number') {
        this._observeHostTimestampOnStudent(pkt.t);
      }

      const rawPatchObj = (pkt.patch && typeof pkt.patch === 'object') ? { ...pkt.patch } : {};
      const emptyArrs = ensureArrayFromRtdb(pkt.emptyArrs);
      for (let i = 0; i < emptyArrs.length; i++) {
        if (emptyArrs[i]) rawPatchObj[emptyArrs[i]] = [];
      }
      const nullKeys = ensureArrayFromRtdb(pkt.nullKeys);
      for (let i = 0; i < nullKeys.length; i++) {
        if (nullKeys[i]) rawPatchObj[nullKeys[i]] = null;
      }
      if (Object.keys(rawPatchObj).length === 0) return;

      const normPatch = this._normalizeKeyframeArraysFromRtdb(rawPatchObj, false);

      if (!this._studentLiveLatestTargetKf) {
        const initKf = JSON.parse(JSON.stringify(normPatch));
        this._studentLiveDisplayKf = JSON.parse(JSON.stringify(initKf));
        this._studentLiveLatestTargetKf = initKf;
        const initT = typeof pkt.t === 'number' ? pkt.t : 0;
        this._studentLiveKfTimeline = [{ t: initT, kf: JSON.parse(JSON.stringify(initKf)), _appliedFinal: true }];
        this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf, false);
        if (typeof this.requestRender === 'function') this.requestRender();
        return;
      }

      const nextTargetKf = JSON.parse(JSON.stringify(this._studentLiveLatestTargetKf));
      const pKeys = Object.keys(normPatch);
      for (let i = 0; i < pKeys.length; i++) {
        const k = pKeys[i];
        nextTargetKf[k] = normPatch[k];
      }
      this._studentLiveLatestTargetKf = nextTargetKf;

      const tl = this._studentLiveKfTimeline;
      const playMs = this._getStudentPlayoutClockMs();
      const rawT = typeof pkt.t === 'number' ? pkt.t : (playMs + LIVE_PLAYOUT_BUFFER_MS);

      // 유휴 상태였다가 새 드래그가 시작될 때 현재 화면 상태(DisplayKf)를 현재 playMs 기준점 앵커로 세워 첫 프레임 점프를 0.0px로 방지!
      if (tl.length === 0 && this._studentLiveDisplayKf) {
        tl.push({
          t: playMs,
          kf: JSON.parse(JSON.stringify(this._studentLiveDisplayKf)),
          _appliedFinal: true
        });
      } else if (tl.length === 1 && tl[0]._appliedFinal && tl[0].t < playMs - 16) {
        tl[0].t = playMs;
      }

      const prevT = tl.length > 0 ? tl[tl.length - 1].t : -1;
      const sampleT = Math.max(prevT + 1, rawT);

      tl.push({
        t: sampleT,
        kf: JSON.parse(JSON.stringify(nextTargetKf)),
        _appliedFinal: false
      });

      while (tl.length > LIVE_KF_TIMELINE_MAX_LEN) {
        tl.shift();
      }

      this._ensureStudentLiveViewerRaf();
    }

    _ensureStudentLiveViewerRaf() {
      if (this._studentLiveRafId || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      if (typeof requestAnimationFrame !== 'function') return;
      this._studentLiveRafId = requestAnimationFrame((ts) => this._runStudentLiveViewerRafFrame(ts));
    }

    _computeActiveStrokeStageTipPos(liveItem, tipPt) {
      if (!liveItem || !tipPt) return null;
      if (!liveItem.isCard) {
        const isBoard = (liveItem.renderObj && (liveItem.renderObj.target || 'board') === 'board');
        return isBoard
          ? (typeof this.boardToScreen === 'function' ? this.boardToScreen(tipPt.x, tipPt.y) : { x: tipPt.x, y: tipPt.y })
          : (typeof this.mathToScreen === 'function' ? this.mathToScreen(tipPt.x, tipPt.y) : null);
      }
      const entry = this._findStudentCardEntryByTarget(liveItem.target);
      const bodyEl = entry && entry.el && entry.el.querySelector('.problem-card-body');
      if (!bodyEl || typeof this._getStageElementRect !== 'function') return null;
      const r = this._getStageElementRect(bodyEl);
      if (!r || r.width < 4 || r.height < 4) return null;
      return {
        x: r.left + (Number(tipPt.nx) || 0) * r.width,
        y: r.top + (Number(tipPt.ny) || 0) * r.height
      };
    }

    _sliceStrokePointsAtPlayoutTime(liveItem, playMs) {
      const pts = liveItem.accPts;
      const total = pts.length;
      if (total === 0) return [];
      if (liveItem.isShape || total === 1) return pts.slice();

      const firstHt = typeof pts[0]._ht === 'number' ? pts[0]._ht : liveItem.t0;
      if (playMs <= firstHt) {
        return [pts[0]];
      }
      const lastHt = typeof pts[total - 1]._ht === 'number' ? pts[total - 1]._ht : liveItem.tEnd;
      if (playMs >= lastHt) {
        return pts.slice();
      }

      // 이진 탐색으로 playMs가 속한 선분 [idx, idx + 1]을 O(log N) 탐색
      let lo = 0;
      let hi = total - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        const mHt = typeof pts[mid]._ht === 'number' ? pts[mid]._ht : liveItem.t0;
        if (mHt <= playMs) lo = mid;
        else hi = mid;
      }

      const sliced = pts.slice(0, lo + 1);
      const pA = pts[lo];
      const pB = pts[hi];
      if (pA && pB && hi > lo) {
        const tA = typeof pA._ht === 'number' ? pA._ht : liveItem.t0;
        const tB = Math.max(tA, typeof pB._ht === 'number' ? pB._ht : tA);
        const span = tB - tA;
        const frac = span > 0.1 ? Math.max(0, Math.min(1, (playMs - tA) / span)) : 1;
        if (frac > 0.015) {
          if (liveItem.isCard) {
            const subPt = {
              nx: pA.nx + (pB.nx - pA.nx) * frac,
              ny: pA.ny + (pB.ny - pA.ny) * frac,
              p: (pA.p || 0.5) + ((pB.p || 0.5) - (pA.p || 0.5)) * frac
            };
            if (typeof pA.mx === 'number' && typeof pB.mx === 'number') {
              subPt.mx = pA.mx + (pB.mx - pA.mx) * frac;
              subPt.my = pA.my + (pB.my - pA.my) * frac;
            }
            sliced.push(subPt);
          } else {
            sliced.push({
              x: pA.x + (pB.x - pA.x) * frac,
              y: pA.y + (pB.y - pA.y) * frac,
              p: (pA.p || 0.5) + ((pB.p || 0.5) - (pA.p || 0.5)) * frac
            });
          }
        }
      }
      return sliced;
    }

    _areCamerasDifferingBetweenKfs(kfA, kfB) {
      if (!kfA || !kfB) return false;
      for (let i = 0; i < CAMERA_MOTION_CHECK_KEYS.length; i++) {
        const k = CAMERA_MOTION_CHECK_KEYS[i];
        const vA = typeof kfA[k] === 'number' ? kfA[k] : 0;
        const vB = typeof kfB[k] === 'number' ? kfB[k] : 0;
        const eps = (k === 'zoomLevel' || k === 'boardZoom') ? 0.0006 : 0.25;
        if (Math.abs(vB - vA) > eps) return true;
      }
      return false;
    }

    // 🚀 [단일 시계(playClockMs) 동기화 60fps 플레이아웃 엔진]:
    //   1) 키프레임(그래프 극점·곡선·카드·미니리모컨·올가미·3D 모달) 60fps 시간 보간
    //   2) 다중 연속 펜 획 큐 서브프레임 드로잉 & 완주 즉시 O(1) 1획 증분 확정
    //   3) 가상 스타일러스 펜촉 선 끝점 0.0px 밀착 & 호버/레이저 타임라인 보간
    _runStudentLiveViewerRafFrame(perfTs) {
      this._studentLiveRafId = null;
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      const ts = (typeof perfTs === 'number') ? perfTs : nowPerfMs();
      const playMs = this._getStudentPlayoutClockMs(ts);

      let needMainRender = false;
      let keepAlive = false;
      let activeTipStagePos = null;
      let activeDrawingItem = null;

      // ── 1) 키프레임 타임라인(dynKf) 60fps 보간 (_interpolateAudioWorkspaceKeyframes 직결) ──
      const kfTl = this._studentLiveKfTimeline;
      if (kfTl.length > 0) {
        while (kfTl.length >= 2 && kfTl[1].t <= playMs) {
          kfTl.shift();
        }

        if (kfTl.length >= 2) {
          const evA = kfTl[0];
          const evB = kfTl[1];
          if (playMs <= evA.t) {
            keepAlive = true;
          } else {
            const span = Math.max(1, evB.t - evA.t);
            const alpha = Math.max(0, Math.min(1, (playMs - evA.t) / span));
            const interpKf = (typeof this._interpolateAudioWorkspaceKeyframes === 'function')
              ? this._interpolateAudioWorkspaceKeyframes(evA.kf, evB.kf, alpha)
              : evB.kf;

            const camMoving = this._areCamerasDifferingBetweenKfs(evA.kf, evB.kf);
            if (camMoving) {
              this._studentLiveWasCameraLerping = true;
              this._isZoomAnimating = true;
            } else if (this._studentLiveWasCameraLerping) {
              this._studentLiveWasCameraLerping = false;
              this._isZoomAnimating = false;
              this._inkBakeDirty = true;
            }

            this._studentLiveDisplayKf = interpKf;
            this._applyStudentKeyframeWithFullUiExtensions(interpKf, true);
            needMainRender = true;
            keepAlive = true;
          }
        } else if (kfTl.length === 1) {
          const onlyEv = kfTl[0];
          if (playMs < onlyEv.t) {
            keepAlive = true;
          } else if (!onlyEv._appliedFinal) {
            onlyEv._appliedFinal = true;
            if (this._studentLiveWasCameraLerping) {
              this._studentLiveWasCameraLerping = false;
              this._isZoomAnimating = false;
              this._inkBakeDirty = true;
            }
            this._studentLiveDisplayKf = JSON.parse(JSON.stringify(onlyEv.kf));
            this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf, false);
            needMainRender = true;
          }
        }
      }

      // ── 2) 다중 연속 펜 획 큐(Multi-Stroke Playout Queue) 60fps 드로잉 & 무점프 확정 ──
      const queue = this._studentLiveStrokeQueue;
      while (queue.length > 0) {
        const head = queue[0];
        if (!head || !head.renderObj || !Array.isArray(head.accPts) || head.accPts.length === 0) {
          queue.shift();
          continue;
        }

        const forceDrainTimeout = (head.isEnded && head.endedPerfMs > 0 && (ts - head.endedPerfMs > 460));
        const reachedStrokeEnd = (head.isEnded && (playMs >= head.tEnd || forceDrainTimeout));

        if (reachedStrokeEnd) {
          queue.shift();
          if (this._studentMountedLiveOverlay === head) {
            this._unmountStudentActiveLiveStrokeOverlay(false);
          }
          if (head.committedKey && head.committedHydrated) {
            this._commitSingleStrokeToStudentBucketNow(head.bucketName, head.committedKey, head.committedHydrated);
            if (head.target === 'main') needMainRender = true;
          } else if (head.target === 'main') {
            needMainRender = true;
          } else {
            const entry = this._findStudentCardEntryByTarget(head.target);
            if (entry && entry.renderFn) entry.renderFn(null);
          }
          continue;
        }

        // 아직 시작 시각(t0)에 도달하지 않은 미래 획이면 대기
        if (playMs < head.t0 - 6 && !head.isShape) {
          if (this._studentMountedLiveOverlay) {
            this._unmountStudentActiveLiveStrokeOverlay(true);
          }
          keepAlive = true;
          break;
        }

        const slicedPts = this._sliceStrokePointsAtPlayoutTime(head, playMs);
        head.renderObj.points = slicedPts;
        this._mountStudentActiveLiveStrokeOverlay(head);

        if (head.target === 'main') {
          needMainRender = true;
        } else {
          const entry = this._findStudentCardEntryByTarget(head.target);
          if (entry && entry.renderFn) entry.renderFn(head.renderObj);
        }

        activeDrawingItem = head;
        if (slicedPts.length > 0) {
          activeTipStagePos = this._computeActiveStrokeStageTipPos(head, slicedPts[slicedPts.length - 1]);
        }

        if (!head.isEnded || playMs < head.tEnd) {
          keepAlive = true;
        }
        break;
      }

      if (queue.length === 0 && this._studentMountedLiveOverlay) {
        this._unmountStudentActiveLiveStrokeOverlay(true);
      }

      // ── 3) 가상 스타일러스 펜촉 (#virtualStylusPen) & 레이저 타임라인 동기화 ──
      const curTl = this._studentLiveCursorTimeline;
      if (curTl.length > 0) {
        while (curTl.length >= 2 && curTl[1].t <= playMs) {
          curTl.shift();
        }
      }

      if (activeTipStagePos && activeDrawingItem && typeof this.positionReplayVirtualStylus === 'function') {
        if (typeof this._syncAudioReplaySmartUiAt === 'function') {
          this._syncAudioReplaySmartUiAt(playMs, null);
        }
        this._syncStudentLiveCardStealthPeek(null);
        const tipKind = activeDrawingItem.renderObj.isHighlighter
          ? 'highlighter'
          : (activeDrawingItem.renderObj.isDashed ? 'pen_dashed' : 'pen');
        this.positionReplayVirtualStylus(activeTipStagePos.x, activeTipStagePos.y, activeDrawingItem.renderObj.color, true, tipKind);
        this._studentLiveCursorLastApplied = { x: activeTipStagePos.x, y: activeTipStagePos.y, visible: true };
      } else if (curTl.length > 0) {
        let curSample = null;
        if (curTl.length >= 2) {
          const cA = curTl[0];
          const cB = curTl[1];
          const posA = this._resolveStudentLiveCursorStagePos(cA);
          const posB = this._resolveStudentLiveCursorStagePos(cB);
          if (playMs <= cA.t) {
            curSample = { ...cA, x: posA.x, y: posA.y };
          } else {
            const cSpan = Math.max(1, cB.t - cA.t);
            const u = Math.max(0, Math.min(1, (playMs - cA.t) / cSpan));
            const jump = Math.hypot(posB.x - posA.x, posB.y - posA.y);
            const activeMeta = (u < 0.72 && cA.visible) ? cA : cB;
            curSample = {
              ...activeMeta,
              laserId: cB.laserId,
              laserPts: cB.laserPts,
              target: cB.target,
              visible: u < 0.98 ? (cA.visible || cB.visible) : cB.visible,
              x: (cA.visible && cB.visible && jump <= 320) ? (posA.x + (posB.x - posA.x) * u) : posB.x,
              y: (cA.visible && cB.visible && jump <= 320) ? (posA.y + (posB.y - posA.y) * u) : posB.y
            };
          }
          keepAlive = true;
        } else {
          const cOnly = curTl[0];
          if (playMs < cOnly.t) {
            keepAlive = true;
            if (!this._studentLiveCursorLastApplied) {
              const pOnly = this._resolveStudentLiveCursorStagePos(cOnly);
              curSample = { ...cOnly, x: pOnly.x, y: pOnly.y };
            }
          } else {
            const pOnly = this._resolveStudentLiveCursorStagePos(cOnly);
            curSample = { ...cOnly, x: pOnly.x, y: pOnly.y };
          }
        }

        if (curSample) {
          if (!curSample.visible) {
            this._finalizeAllActiveStudentLasers();
            if (typeof this._syncAudioReplaySmartUiAt === 'function') {
              this._syncAudioReplaySmartUiAt(playMs, null);
            }
            this._syncStudentLiveCardStealthPeek(null);
            if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
            this._studentLiveCursorLastApplied = { visible: false, x: curSample.x, y: curSample.y };
          } else {
            this._syncStudentLiveCardStealthPeek(curSample);
            if (typeof this._syncAudioReplaySmartUiAt === 'function') {
              this._syncAudioReplaySmartUiAt(playMs, curSample);
            }
            if (curSample.cursorKind === 'laser' && curSample.laserId && curSample.laserPts) {
              this._applyStudentLiveLaserTrajectory(curSample.laserId, curSample.target || 'main_board', curSample.laserPts);
            } else {
              this._finalizeAllActiveStudentLasers();
            }
            if (typeof this.positionReplayVirtualStylus === 'function') {
              const mapKind = (curSample.cursorKind === 'hover') ? 'arrow' : (curSample.cursorKind || curSample.mode || 'arrow');
              this.positionReplayVirtualStylus(curSample.x, curSample.y, curSample.color, Boolean(curSample.isDrawing), mapKind);
              this._studentLiveCursorLastApplied = { visible: true, x: curSample.x, y: curSample.y };
            }
          }
        }
      }

      if (needMainRender && typeof this.render === 'function') {
        this.render();
      }

      if (keepAlive) {
        this._studentLiveRafId = requestAnimationFrame((nextTs) => this._runStudentLiveViewerRafFrame(nextTs));
      }
    }

    _setStudentScreenAnnotatePauseBanner(paused) {
      const nextPaused = Boolean(paused && this._isStudentLiveViewerActive && !this._studentLiveEnded);
      this._studentLiveScreenPaused = nextPaused;
      if (nextPaused) {
        this._unmountStudentActiveLiveStrokeOverlay(true);
        this._studentLiveStrokeQueue = [];
        this._finalizeAllActiveStudentLasers();
        if (typeof this._syncAudioReplaySmartUiAt === 'function') {
          this._syncAudioReplaySmartUiAt(0, null);
        }
        this._syncStudentLiveCardStealthPeek(null);
        if (this.virtualStylusEl) {
          this.virtualStylusEl.style.display = 'none';
        }
      }
      if (typeof document === 'undefined') return;
      const banner = document.getElementById('liveStudentScreenPauseBanner');
      if (!banner) return;
      if (nextPaused) {
        banner.style.display = 'inline-flex';
        banner.classList.add('is-active');
      } else {
        banner.classList.remove('is-active');
        banner.style.display = 'none';
      }
    }

    _setStudentLiveHudVisible(visible, isReconnecting = false) {
      if (typeof document === 'undefined') return;
      const hud = document.getElementById('liveStudentViewerHud');
      if (!hud) return;
      if (!visible) {
        hud.classList.remove('is-active', 'is-reconnecting');
        hud.style.display = 'none';
        return;
      }
      hud.style.display = 'inline-flex';
      hud.classList.add('is-active');
      hud.classList.toggle('is-reconnecting', Boolean(isReconnecting));
      const lbl = document.getElementById('lblLiveStudentBadge');
      if (lbl) {
        lbl.textContent = isReconnecting ? '재연결 중...' : 'LIVE';
      }
    }

    _showStudentLiveStatusOverlay(kind, title, desc) {
      if (typeof document === 'undefined') return;
      const ov = document.getElementById('liveStudentStatusOverlay');
      if (!ov) return;
      ov.setAttribute('data-status-kind', String(kind || 'ended'));
      const tEl = document.getElementById('lblLiveStudentOverlayTitle');
      const dEl = document.getElementById('lblLiveStudentOverlayDesc');
      if (tEl) tEl.textContent = String(title || '');
      if (dEl) dEl.textContent = String(desc || '');
      ov.style.display = 'flex';
    }

    _hideStudentLiveStatusOverlay() {
      if (typeof document === 'undefined') return;
      const ov = document.getElementById('liveStudentStatusOverlay');
      if (ov) ov.style.display = 'none';
    }

    _handleStudentLiveSessionTerminated(kind = 'ended', customTitle = '', customDesc = '') {
      if (this._studentLiveEnded) return;
      this._studentLiveEnded = true;

      this._clearStudentViewportSettleTimers();
      this._setStudentScreenAnnotatePauseBanner(false);

      if (this._studentLiveRafId) {
        cancelAnimationFrame(this._studentLiveRafId);
        this._studentLiveRafId = null;
      }
      if (this._studentLiveHeartbeatTimer) {
        clearInterval(this._studentLiveHeartbeatTimer);
        this._studentLiveHeartbeatTimer = null;
      }
      if (this._studentLiveReconnectTimer) {
        clearTimeout(this._studentLiveReconnectTimer);
        this._studentLiveReconnectTimer = null;
      }
      if (this._studentZoomHiDpiTimer) {
        clearTimeout(this._studentZoomHiDpiTimer);
        this._studentZoomHiDpiTimer = null;
      }

      if (typeof document !== 'undefined' && this._studentLiveVisibilityBound) {
        document.removeEventListener('visibilitychange', this._studentLiveVisibilityBound);
        this._studentLiveVisibilityBound = null;
      }
      if (typeof window !== 'undefined') {
        if (this._studentLiveOrientationBound) {
          window.removeEventListener('orientationchange', this._studentLiveOrientationBound);
          this._studentLiveOrientationBound = null;
        }
        if (this._studentLivePageshowBound) {
          window.removeEventListener('pageshow', this._studentLivePageshowBound);
          this._studentLivePageshowBound = null;
        }
        if (this._studentLiveOnlineBound) {
          window.removeEventListener('online', this._studentLiveOnlineBound);
          this._studentLiveOnlineBound = null;
        }
        if (this._studentLiveUnloadBound) {
          window.removeEventListener('pagehide', this._studentLiveUnloadBound);
          window.removeEventListener('beforeunload', this._studentLiveUnloadBound);
          this._studentLiveUnloadBound = null;
        }
        if (this._studentLiveKeydownBound) {
          window.removeEventListener('keydown', this._studentLiveKeydownBound, true);
          this._studentLiveKeydownBound = null;
        }
      }

      for (let i = 0; i < this._studentLiveListeners.length; i++) {
        const l = this._studentLiveListeners[i];
        try { l.ref.off(l.eventType, l.handler); } catch (_) { }
      }
      this._studentLiveListeners = [];

      if (this._studentLiveSlotRef) {
        try { this._studentLiveSlotRef.onDisconnect().cancel().catch(() => { }); } catch (_) { }
        try { this._studentLiveSlotRef.remove().catch(() => { }); } catch (_) { }
        this._studentLiveSlotRef = null;
      }

      this._releaseStudentLiveWakeLock();
      this._setStudentLiveHudVisible(false, false);

      try {
        this._unmountStudentActiveLiveStrokeOverlay(false);
        this._studentLiveStrokeQueue = [];
        this._studentLiveCursorTimeline = [];
        this._studentLiveKfTimeline = [];
        this._studentHydratedMainCache.clear();
        this._studentPendingCommitKeys.main.clear();
        this._studentPendingCommitKeys.prob.clear();
        this._studentPendingCommitKeys.graph.clear();
        this._studentPendingCommitKeys.extraByUid.clear();
        this._studentDeferredLassoStrokeUpdates.clear();
        this._syncStudentLiveLassoTransformOverlay(null);
        this._studentLiveAssetCache.clear();
        this._studentLiveAssetInflight.clear();
        this._studentLiveInksMaps.main.clear();
        this._studentLiveInksMaps.prob.clear();
        this._studentLiveInksMaps.graph.clear();
        this._studentLiveInksMaps.extraByUid.clear();
        this._studentLiveLaserTracker.clear();
        this._studentLiveDisplayKf = null;
        this._studentLiveLatestTargetKf = null;
        this._studentLastInkCameraSig = '';
        this._studentLastPrimaryPipSnapSig = '';
        if (this._studentLiveWasCameraLerping) {
          this._studentLiveWasCameraLerping = false;
          this._isZoomAnimating = false;
        }
        this._currentAppliedAudioKeyframe = null;
        if (typeof this.syncLassoActionBarUI === 'function') {
          this.syncLassoActionBarUI();
        }

        this.isDrawingInk = false;
        this.currentInkStroke = null;
        this.inkStrokes = [];
        this.problemInkStrokes = [];
        this.graphInkStrokes = [];
        this.mainLaserStrokes = [];
        this.graphs = [];
        this.dropLines = [];
        this.textLabels = [];
        this.boardStickers = [];
        this.problemCardData = null;
        this.problemCardImage = null;
        this.pdfPageBoardData = null;
        this._suspendedPdfBoardState = null;

        if (typeof document !== 'undefined') {
          const pW = document.getElementById('problemCardWidget');
          if (pW) pW.style.display = 'none';
          const pImg = document.getElementById('problemCardImg');
          if (pImg) pImg.removeAttribute('src');
          const gW = document.getElementById('graphCardWidget');
          if (gW) gW.style.display = 'none';
          if (this.virtualStylusEl) this.virtualStylusEl.style.display = 'none';
        }
        if (Array.isArray(this.extraProblemCards)) {
          this.extraProblemCards.forEach((c) => { if (c && c.el) this._disposeStudentRemovedCardElement(c.el); });
          this.extraProblemCards = [];
        }
        if (Array.isArray(this.extraGraphCards)) {
          this.extraGraphCards.forEach((c) => { if (c && c.el) this._disposeStudentRemovedCardElement(c.el); });
          this.extraGraphCards = [];
        }
        if (typeof this._cleanupReplayToolkitModals === 'function') {
          this._cleanupReplayToolkitModals();
        }
        if (typeof this._syncAudioReplaySmartUiAt === 'function') {
          this._syncAudioReplaySmartUiAt(0, null);
        }
        this._syncStudentLiveCardStealthPeek(null);
        this._syncStudentLiveShapesPopover(null);
        const prevReplayFlag = this._isAudioReplayActive;
        this._isAudioReplayActive = true;
        try {
          if (typeof this.applyReplayQuickDonutKeyframe === 'function') {
            this.applyReplayQuickDonutKeyframe(null);
          }
        } finally {
          this._isAudioReplayActive = prevReplayFlag;
        }
        this._inkBakeDirty = true;
        if (typeof this.clearInkCache === 'function') {
          this.clearInkCache(false, false);
        }
        if (typeof this.render === 'function') {
          this.render();
        }
      } catch (_) { }

      this._detachLiveServerOffsetListener();
      if (this._liveActiveRtdb && typeof this._liveActiveRtdb.goOffline === 'function') {
        try { this._liveActiveRtdb.goOffline(); } catch (_) { }
      }

      this._showStudentLiveStatusOverlay(
        kind,
        customTitle || '실시간 칠판 중계가 종료되었습니다.',
        customDesc || '수업이 마무리되었거나 링크 유효 시간이 만료되었습니다.'
      );
      this._releaseSharedViewerBootVeilSafe();
    }
  }.prototype);

  delete _desc.constructor;
  Object.defineProperties(GraphApp.prototype, _desc);

  const bootLiveBoardOnReady = () => {
    if (typeof window !== 'undefined' && window.graphApp && typeof window.graphApp.initLiveBoardModule === 'function') {
      window.graphApp.initLiveBoardModule();
    }
  };
  if (typeof document !== 'undefined' && document.readyState !== 'loading') {
    setTimeout(bootLiveBoardOnReady, 0);
  } else if (typeof window !== 'undefined') {
    window.addEventListener('DOMContentLoaded', bootLiveBoardOnReady);
  }
}
