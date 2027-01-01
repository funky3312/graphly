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
  const LIVE_ASSET_MAX_CHARS = 295000; // database.rules.json (<= 320,000) 단일 노드 안전 마진
  const LIVE_ASSET_CHUNK_PREFIX = '__GLIVE_CHUNKS__:';
  const LIVE_PDF_DATA_URL_PREFIX = 'data:application/pdf;base64,';
  const LIVE_HOST_ASSET_HASH_CACHE_MAX = 160;
  const LIVE_STUDENT_ASSET_CACHE_MAX = 18;
  const LIVE_STUDENT_INACTIVE_VEC_PDF_KEEP = 6;
  const LIVE_TRANSPARENT_1PX_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  // 🎯 [60fps 무끊김 · 1.00x 등속 재생 핵심 상수]: 180ms 등속 플레이아웃 지터 버퍼 & 슬라이딩 윈도우 audioSyncData 어댑터
  const LIVE_PLAYOUT_BUFFER_MS = 180;
  const LIVE_STROKE_SLIDING_WINDOW_PTS = 96;
  const LIVE_SYNC_TIMELINE_WINDOW_MS = 8000;
  const LIVE_SYNC_TIMELINE_MAX_EVENTS = 240;
  const LIVE_ERASED_RETENTION_MS = 2500;
  const LIVE_LASER_HOLD_MS = 1650;
  const LIVE_LASER_FADE_MS = 750;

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
      this._livePageshowResumeBound = null;
      this._liveOnlineResumeBound = null;
      this._hostHiddenAtMs = 0;
      this._liveCopyBtnResetTimer = null;

      // 호스트 송신 · 타임라인 클럭 · 스크린 판서 일시 대기 상태
      this._hostClockOriginPerfMs = 0;
      this._hostLiveLoopTimer = null;
      this._hostSlideSwitchDebounceTimer = null;
      this._hostDynKfCommitIdleTimer = null;
      this._hostUploadedAssetHashes = new Set();
      this._hostRawUrlToAssetHash = new Map();
      this._hostPdfCanvasWeakCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
      this._hostPdfLibSrcDocCache = new Map();
      this._hostPdfPageVecCache = new Map();
      this._hostPdfPageVecInflight = new Map();
      this._hostAssetCompressCanvas = null;
      this._hostAlphaProbeCanvas = null;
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

      // 학생 라이브 뷰어 · 180ms 등속 PLL 클럭 & 슬라이딩 audioSyncData 단일 리플레이 어댑터 상태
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
      this._studentLiveFullscreenBound = null;
      this._studentLiveResizeBound = null;
      this._studentLiveEntryGateHandled = false;
      this._studentNativeFsRejected = false;
      this._studentPhoneInitiatedNativeFs = false;
      this._studentExternalLaunchBusy = false;
      this._studentExternalHandoffPauseUntilMs = 0;
      this._studentExternalHandoffRecoverTimer = null;
      this._studentLivePresenceRoomRef = null;
      this._studentLiveMaxViewers = 1;
      this._studentLiveViewportSettleTimers = [];
      this._studentLiveListeners = [];
      this._studentLiveAssetCache = new Map();
      this._studentLiveAssetInflight = new Map();
      this._studentMountedLivePdfUids = new Set();
      this._studentLiveAppliedSnapshotSeq = -1;
      this._studentLiveLatestRemoteSeq = -1;
      this._studentLiveAppliedFullSyncSeq = -1;
      this._studentLastAppliedDynKfSeq = -1;
      this._studentFullSnapReqToken = 0;
      this._studentApplyingFullSnapToken = 0;
      this._studentPendingDeltasDuringSnap = [];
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

      // 학생 플레이아웃 클럭 & 단일 리플레이 파이프라인(audioSyncData) 어댑터 맵
      this._studentClockInitialized = false;
      this._studentClockOffsetMs = 0;
      this._studentTargetOffsetMs = 0;
      this._studentLastPlayClockMs = 0;
      this._studentLastClockEvalPerfMs = 0;
      this._studentLastPacketPerfMs = 0;
      this._studentMaxPlayoutTargetMs = 0;
      this._studentLiveInksMaps = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._studentHydratedBuckets = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._studentActiveLiveStrokes = new Map();
      this._studentLiveLatestTargetKf = null;
      this._studentLiveLaserById = new Map();
      this._studentLiveLassoOps = new Map();
      this._studentActiveLassoOpId = '';
      this._studentNeedsImmediateRender = false;
      this._studentLiveRafId = null;

      this._hookLiveBoardShareModalAndAuthLifecycle();
      this._hookLiveBoardWorkspaceAndScreenLifecycle();
      this._bindLiveBoardDomControls();
      this._bindStudentLiveViewerDomControls();
      this.syncLiveBoardShareModalButtonUI();

      // ?live=lv_... 쿼리 감지 시 부팅 베일(shared-viewer-booting)을 유지한 채 무플리커 학생 뷰어 즉시 진입!
      const entryRoomId = this._extractLiveRoomIdFromLocation();
      if (entryRoomId) {
        this._pendingEntryLiveRoomId = entryRoomId;
        this.enterStudentLiveBroadcastViewer(entryRoomId).catch((err) => {
          console.error('[LiveViewer] boot entry error:', err);
          this._dismissStudentLiveEntryGate();
          this._showStudentLiveStatusOverlay('ended', '실시간 화면에 연결할 수 없습니다', '네트워크 연결을 확인하거나 선생님께 새 실시간 링크를 요청해 주세요.');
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
          this.showToast('💻 투명 스크린 판서 중에는 외부 화면이 공유되지 않아 학생 화면이 일시 대기 상태로 전환됩니다.', {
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

    _getLiveKstDateKeyNow() {
      const kstMs = this._getLiveServerNowMs() + 9 * 60 * 60 * 1000;
      return new Date(kstMs).toISOString().slice(0, 10);
    }

    _getFreeLiveQuotaStorageKey() {
      const uid = (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid).trim() : '';
      return uid ? `graphly_live_free_used_kst_${uid}` : '';
    }

    _markFreeLiveDailyQuotaExhausted(kstDate = '') {
      const key = this._getFreeLiveQuotaStorageKey();
      if (!key) return;
      const dateStr = (/^\d{4}-\d{2}-\d{2}$/.test(String(kstDate || '').trim()))
        ? String(kstDate).trim()
        : this._getLiveKstDateKeyNow();
      if (!this._liveFreeExhaustedMemMap) {
        this._liveFreeExhaustedMemMap = new Map();
      }
      this._liveFreeExhaustedMemMap.set(key, dateStr);
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(key, dateStr);
        }
      } catch (_) { }
    }

    _clearFreeLiveDailyQuotaExhaustedCache() {
      const key = this._getFreeLiveQuotaStorageKey();
      if (!key) return;
      if (this._liveFreeExhaustedMemMap) {
        this._liveFreeExhaustedMemMap.delete(key);
      }
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(key);
        }
      } catch (_) { }
    }

    _isFreeLiveDailyQuotaExhaustedToday() {
      const key = this._getFreeLiveQuotaStorageKey();
      if (!key) return false;
      const todayKst = this._getLiveKstDateKeyNow();
      let saved = (this._liveFreeExhaustedMemMap && this._liveFreeExhaustedMemMap.get(key)) || '';
      if (!saved) {
        try {
          if (typeof localStorage !== 'undefined') {
            saved = String(localStorage.getItem(key) || '').trim();
          }
        } catch (_) { }
      }
      return saved === todayKst;
    }

    syncLiveBoardShareModalButtonUI() {
      if (typeof document === 'undefined') return;
      const tabLiveDot = document.getElementById('shareTabLiveDot');
      if (tabLiveDot) {
        tabLiveDot.classList.toggle('show', Boolean(this.isLiveBroadcasting && this._liveRoomUrl));
      }
      const btn = document.getElementById('btnStartLiveBoardLink');
      const lblMain = document.getElementById('lblBtnStartLiveBoardLink');
      const lblSub = document.getElementById('lblBtnStartLiveSubMeta');
      if (!btn || !lblMain || !lblSub) return;

      const icoBroadcast = btn.querySelector('.c4-live-icon-broadcast');
      const icoLink = btn.querySelector('.c4-live-icon-link');

      if (this._isCreatingLiveRoom) {
        btn.classList.add('is-generating-link');
        btn.classList.remove('is-live-active');
        lblMain.textContent = '실시간 화면 공유 연결 중...';
        return;
      }

      btn.classList.remove('is-generating-link');

      if (this.isLiveBroadcasting && this._liveRoomUrl) {
        btn.classList.add('is-live-active');
        if (icoBroadcast) icoBroadcast.style.display = 'none';
        if (icoLink) icoLink.style.display = '';
        lblMain.textContent = '실시간 화면 공유 (링크 재복사)';
        lblSub.textContent = `${this._liveViewerCount}명 시청`;
        return;
      }

      btn.classList.remove('is-live-active');
      if (icoBroadcast) icoBroadcast.style.display = '';
      if (icoLink) icoLink.style.display = 'none';
      lblMain.textContent = '실시간 화면 공유';

      const tier = this._getEffectiveLiveTierForBadge();
      if (tier === 'premium') {
        lblSub.textContent = '최대 5명';
      } else if (tier === 'pro') {
        lblSub.textContent = '최대 3명';
      } else if (this._isFreeLiveDailyQuotaExhaustedToday()) {
        lblSub.textContent = '오늘 체험 완료 · Pro';
      } else {
        lblSub.textContent = '10분 · 일 1회';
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
      const btnFs = document.getElementById('btnLiveStudentFullscreen');
      if (btnFs && !btnFs._liveBound) {
        btnFs._liveBound = true;
        btnFs.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._handleStudentLiveFullscreenBtnClick();
        });
      }
      const entryGate = document.getElementById('liveStudentEntryGate');
      if (entryGate && !entryGate._liveBound) {
        entryGate._liveBound = true;
        const stopGateLeak = (ev) => ev.stopPropagation();
        entryGate.addEventListener('pointerdown', stopGateLeak);
        entryGate.addEventListener('mousedown', stopGateLeak);
        entryGate.addEventListener('touchstart', stopGateLeak, { passive: true });
      }
      const btnGateEnter = document.getElementById('btnLiveStudentGateEnter');
      if (btnGateEnter && !btnGateEnter._liveBound) {
        btnGateEnter._liveBound = true;
        btnGateEnter.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._handleStudentLiveGateEnterClick();
        });
      }
      const btnGateExt = document.getElementById('btnLiveStudentGateOpenExternal');
      if (btnGateExt && !btnGateExt._liveBound) {
        btnGateExt._liveBound = true;
        btnGateExt.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._openStudentLiveInExternalBrowser();
        });
      }
    }

    _detectLiveStudentInAppInfo() {
      if (typeof this._detectInAppBrowserInfo === 'function') {
        return this._detectInAppBrowserInfo();
      }
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? String(navigator.userAgent) : '';
      if (!ua) return { isInApp: false, appName: '', isAndroid: false, isIOS: false, isKakao: false };
      const isAndroid = /Android/i.test(ua);
      const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
      const isKakao = /KAKAOTALK/i.test(ua);
      const isInApp = Boolean(
        isKakao ||
        /KAKAOWORK|NAVER\(inapp|\bBAND\/|Instagram|FBAN|FBAV|FB_IAB|\bLine\/|everytimeApp|DaumApps|DaumCafe/i.test(ua) ||
        (isAndroid && /;\s*wv\b/i.test(ua))
      );
      return { isInApp, appName: isKakao ? '카카오톡' : '인앱', isAndroid, isIOS, isKakao };
    }

    _isPhoneLiveViewerDevice() {
      if (typeof window === 'undefined' || typeof document === 'undefined') return false;
      const body = document.body;
      if (body && (body.classList.contains('ios-standalone-pwa') || body.classList.contains('graphly-desktop-app'))) {
        return false;
      }
      if (window.__GRAPHLY_DESKTOP__ || window.__TAURI__ || window.__TAURI_INTERNALS__) return false;
      if (window.navigator && window.navigator.standalone === true) return false;
      if (typeof window.matchMedia === 'function') {
        try {
          if (window.matchMedia('(display-mode: standalone)').matches) return false;
        } catch (_) { }
      }
      const nav = (typeof navigator !== 'undefined') ? navigator : null;
      const ua = (nav && typeof nav.userAgent === 'string') ? nav.userAgent : '';
      if (!ua) return false;

      // 1) 아이패드(iPadOS 데스크톱 UA 및 Slide Over 포함) 100% 제외
      const maxTp = Number(nav && nav.maxTouchPoints) || 0;
      const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTp > 1);
      if (isIPad) return false;

      // 2) 스마트폰 UA 판별 (안드로이드 태블릿·전자칠판·PC 완전 제외, 스마트폰 인앱 WebView 포함)
      const inApp = this._detectLiveStudentInAppInfo();
      const isIOSPhone = /iPhone|iPod/i.test(ua);
      let isAndroidPhone = false;
      if (!isIOSPhone && /Android/i.test(ua)) {
        const uaDataMobile = (nav && nav.userAgentData && typeof nav.userAgentData.mobile === 'boolean')
          ? nav.userAgentData.mobile
          : null;
        const hasTabletToken = /\b(?:Tablet|Pad)\b|SM-[TXP]\d|Lenovo[\s_-]*TB|TB-?\d{3,4}/i.test(ua);
        if (!hasTabletToken && uaDataMobile !== false && (uaDataMobile === true || /\bMobile\b/i.test(ua) || inApp.isInApp)) {
          isAndroidPhone = true;
        }
      }
      if (!isIOSPhone && !isAndroidPhone) return false;

      // 3) 물리 화면 단변(< 600px CSS DIP) 2중 검증 (패드 모바일 보기 · 폴더블 펼침 메인 화면 제외)
      const scr = window.screen;
      let sw = Number(scr && scr.width) || 0;
      let sh = Number(scr && scr.height) || 0;
      const iw = Number(window.innerWidth) || 0;
      const ih = Number(window.innerHeight) || 0;
      const dpr = Math.max(1, Number(window.devicePixelRatio) || 1);
      if (sw > 0 && sh > 0 && iw > 0 && ih > 0 && dpr > 1.3) {
        if (Math.abs(sw - iw * dpr) <= 12 && sh >= ih * dpr * 0.8) {
          sw = sw / dpr;
          sh = sh / dpr;
        } else if (Math.abs(sh - iw * dpr) <= 12 && sw >= ih * dpr * 0.8) {
          sw = sw / dpr;
          sh = sh / dpr;
        }
      }
      const shortSide = (sw > 0 && sh > 0)
        ? Math.min(sw, sh)
        : ((iw > 0 && ih > 0) ? Math.min(iw, ih) : 0);
      return shortSide > 0 && shortSide < 600;
    }

    _getStudentLivePhoneFullscreenCapability() {
      const isPhone = this._isPhoneLiveViewerDevice();
      const inApp = this._detectLiveStudentInAppInfo();
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? String(navigator.userAgent) : '';
      const isNativeSafari = Boolean(
        inApp.isIOS &&
        !inApp.isInApp &&
        /Safari/i.test(ua) &&
        !/CriOS|FxiOS|EdgiOS|OPiOS|Whale/i.test(ua)
      );
      const isNativeFsActive = Boolean(
        typeof document !== 'undefined' &&
        (document.fullscreenElement || document.webkitFullscreenElement)
      );
      const docEl = (typeof document !== 'undefined') ? document.documentElement : null;
      const hasFsFn = Boolean(
        docEl &&
        (typeof docEl.requestFullscreen === 'function' || typeof docEl.webkitRequestFullscreen === 'function')
      );
      const fsExplicitlyDisabled = Boolean(
        typeof document !== 'undefined' &&
        typeof document.fullscreenEnabled === 'boolean' &&
        document.fullscreenEnabled === false &&
        !(typeof document.webkitFullscreenEnabled === 'boolean' && document.webkitFullscreenEnabled === true)
      );
      const canNativeFs = Boolean(isPhone && hasFsFn && !fsExplicitlyDisabled && !this._studentNativeFsRejected);
      const showGateExternal = Boolean(isPhone && (inApp.isInApp || (inApp.isIOS && !isNativeSafari)));
      const canHudExternal = Boolean(isPhone && !canNativeFs && inApp.isInApp);
      const externalBrowserLabel = (inApp.isAndroid && !inApp.isIOS) ? 'Chrome으로 열기 ↗' : 'Safari로 열기 ↗';
      return {
        isPhone,
        inApp,
        isNativeSafari,
        isNativeFsActive,
        canNativeFs,
        showGateExternal,
        canHudExternal,
        externalBrowserLabel
      };
    }

    _requestStudentLiveNativeFullscreenSync() {
      if (typeof document === 'undefined') return { attempted: false, promise: null };
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        return { attempted: false, promise: null };
      }
      const docEl = document.documentElement;
      if (!docEl) return { attempted: false, promise: null };
      try {
        if (typeof docEl.requestFullscreen === 'function') {
          let p = docEl.requestFullscreen({ navigationUI: 'hide' });
          if (p && typeof p.catch === 'function') {
            p = p.catch(() => docEl.requestFullscreen());
          }
          return { attempted: true, promise: (p && typeof p.then === 'function') ? p : null };
        }
        if (typeof docEl.webkitRequestFullscreen === 'function') {
          const wp = docEl.webkitRequestFullscreen();
          return { attempted: true, promise: (wp && typeof wp.then === 'function') ? wp : null };
        }
      } catch (_) {
        try {
          if (typeof docEl.requestFullscreen === 'function') {
            const fp = docEl.requestFullscreen();
            return { attempted: true, promise: (fp && typeof fp.then === 'function') ? fp : null };
          }
        } catch (_e2) { }
      }
      return { attempted: false, promise: null };
    }

    _exitStudentLiveNativeFullscreenSync() {
      if (typeof document === 'undefined') return;
      if (!document.fullscreenElement && !document.webkitFullscreenElement) return;
      const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof exitFn === 'function') {
        try {
          const p = exitFn.call(document);
          if (p && typeof p.catch === 'function') p.catch(() => { });
        } catch (_) { }
      }
    }

    _getCurrentStudentLivePublicUrl() {
      if (this._studentLiveRoomId) {
        const built = this.buildPublicLiveBoardShareUrl(this._studentLiveRoomId);
        if (built) return built;
      }
      if (typeof window !== 'undefined' && window.location && /^https?:/i.test(String(window.location.href || ''))) {
        return String(window.location.href);
      }
      return `${this.getLiveBroadcastShareBaseUrl()}`;
    }

    _releaseStudentPresenceSlotForExternalHandoff() {
      // 무료 플랜(1명 정원) 등에서 카톡 인앱 ➔ Safari/Chrome 전환 시 본인 인앱 탭이 슬롯을 막지 않도록 동기식 즉시 선반납
      this._studentExternalHandoffPauseUntilMs = Date.now() + 5000;
      if (this._studentExternalHandoffRecoverTimer) {
        clearTimeout(this._studentExternalHandoffRecoverTimer);
        this._studentExternalHandoffRecoverTimer = null;
      }
      if (this._studentLiveSlotRef) {
        try { this._studentLiveSlotRef.onDisconnect().cancel().catch(() => { }); } catch (_) { }
        try { this._studentLiveSlotRef.remove().catch(() => { }); } catch (_) { }
      }
      this._studentExternalHandoffRecoverTimer = setTimeout(() => {
        this._studentExternalHandoffRecoverTimer = null;
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        if (typeof document !== 'undefined' && !document.hidden) {
          this._studentExternalHandoffPauseUntilMs = 0;
          this._touchStudentLivePresenceHeartbeatNow().then((ok) => {
            if (!ok && this._isStudentLiveViewerActive && !this._studentLiveEnded && this._studentLivePresenceRoomRef) {
              this._claimStudentLivePresenceSlot(this._studentLivePresenceRoomRef, this._studentLiveMaxViewers || 1).catch(() => { });
            }
          });
        }
      }, 1800);
    }

    async _openStudentLiveInExternalBrowser() {
      if (this._studentExternalLaunchBusy) return;
      this._studentExternalLaunchBusy = true;
      setTimeout(() => {
        this._studentExternalLaunchBusy = false;
      }, 900);

      const curUrl = this._getCurrentStudentLivePublicUrl();
      if (!curUrl || typeof window === 'undefined') return;
      const inApp = this._detectLiveStudentInAppInfo();

      this._releaseStudentPresenceSlotForExternalHandoff();

      if (inApp.isKakao) {
        try {
          window.location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(curUrl);
          return;
        } catch (_) { }
      }
      if (inApp.isAndroid) {
        try {
          window.location.href = 'intent://' + curUrl.replace(/^https?:\/\//i, '') + '#Intent;scheme=https;package=com.android.chrome;end';
          return;
        } catch (_) { }
      }
      if (inApp.isIOS) {
        try {
          window.location.href = 'x-safari-' + curUrl;
        } catch (_) { }
      }
      let copied = false;
      if (typeof this._copyTextToClipboardReliable === 'function') {
        try { copied = Boolean(await this._copyTextToClipboardReliable(curUrl)); } catch (_) { }
      } else if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(curUrl);
          copied = true;
        } catch (_) { }
      }
      if (copied && typeof this.showToast === 'function') {
        const browserName = (inApp.isAndroid && !inApp.isIOS) ? 'Chrome' : 'Safari';
        this.showToast(`⚠️ 링크가 복사되었습니다. ${browserName} 주소창에 붙여넣어 열어주세요.`, { important: true });
      }
    }

    _syncStudentLivePhoneFullscreenUI() {
      if (typeof document === 'undefined') return;
      const btn = document.getElementById('btnLiveStudentFullscreen');
      const icoEnter = document.getElementById('icoLiveStudentFsEnter');
      const icoExit = document.getElementById('icoLiveStudentFsExit');
      const lbl = document.getElementById('lblLiveStudentFullscreen');
      const hud = document.getElementById('liveStudentViewerHud');
      const hudVisible = Boolean(hud && hud.classList.contains('is-active'));

      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !hudVisible) {
        if (btn) btn.style.display = 'none';
        if (document.body) document.body.classList.remove('live-student-has-fs-btn');
        return;
      }

      const cap = this._getStudentLivePhoneFullscreenCapability();
      if (!cap.isNativeFsActive) {
        this._studentPhoneInitiatedNativeFs = false;
      }
      const showBtn = Boolean(
        (cap.isPhone && (cap.canNativeFs || cap.canHudExternal || cap.isNativeFsActive)) ||
        (cap.isNativeFsActive && this._studentPhoneInitiatedNativeFs)
      );
      if (document.body) {
        document.body.classList.toggle('live-student-has-fs-btn', showBtn);
      }
      if (!btn) return;
      if (!showBtn) {
        btn.style.display = 'none';
        btn.classList.remove('is-fs-active');
        btn.setAttribute('aria-pressed', 'false');
        return;
      }

      btn.style.display = 'inline-flex';
      if (cap.isNativeFsActive) {
        btn.classList.add('is-fs-active');
        btn.setAttribute('aria-pressed', 'true');
        btn.title = '전체화면 해제';
        if (icoEnter) icoEnter.style.display = 'none';
        if (icoExit) icoExit.style.display = '';
        if (lbl) lbl.textContent = '화면 축소';
      } else if (cap.canNativeFs) {
        btn.classList.remove('is-fs-active');
        btn.setAttribute('aria-pressed', 'false');
        btn.title = '전체화면 보기';
        if (icoEnter) icoEnter.style.display = '';
        if (icoExit) icoExit.style.display = 'none';
        if (lbl) lbl.textContent = '전체화면';
      } else {
        btn.classList.remove('is-fs-active');
        btn.setAttribute('aria-pressed', 'false');
        btn.title = cap.externalBrowserLabel;
        if (icoEnter) icoEnter.style.display = '';
        if (icoExit) icoExit.style.display = 'none';
        if (lbl) lbl.textContent = cap.externalBrowserLabel;
      }
    }

    _maybeShowStudentLiveEntryGateOnce() {
      if (this._studentLiveEntryGateHandled || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      this._studentLiveEntryGateHandled = true;
      if (typeof document === 'undefined') return;
      const gate = document.getElementById('liveStudentEntryGate');
      if (!gate) return;

      const cap = this._getStudentLivePhoneFullscreenCapability();
      if (!cap.isPhone || (!cap.canNativeFs && !cap.showGateExternal)) {
        this._dismissStudentLiveEntryGate();
        return;
      }

      const btnExt = document.getElementById('btnLiveStudentGateOpenExternal');
      const lblExt = document.getElementById('lblLiveStudentGateOpenExternal');
      if (btnExt) {
        if (cap.showGateExternal) {
          if (lblExt) lblExt.textContent = cap.externalBrowserLabel;
          btnExt.style.display = 'inline-flex';
        } else {
          btnExt.style.display = 'none';
        }
      }
      if (document.body) {
        document.body.classList.add('live-student-entry-gate-active');
      }
      gate.style.display = 'flex';
    }

    _dismissStudentLiveEntryGate() {
      if (typeof document === 'undefined') return;
      const gate = document.getElementById('liveStudentEntryGate');
      if (gate) gate.style.display = 'none';
      if (document.body) {
        document.body.classList.remove('live-student-entry-gate-active');
      }
    }

    _handleStudentLiveGateEnterClick() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) {
        this._dismissStudentLiveEntryGate();
        return;
      }
      const cap = this._getStudentLivePhoneFullscreenCapability();
      if (cap.canNativeFs && !cap.isNativeFsActive) {
        this._studentPhoneInitiatedNativeFs = true;
        const res = this._requestStudentLiveNativeFullscreenSync();
        if (res.promise) {
          res.promise.then(() => {
            this._syncStudentLivePhoneFullscreenUI();
            this._scheduleStudentLiveViewportSettle();
          }).catch(() => {
            if (cap.inApp && cap.inApp.isInApp) {
              this._studentNativeFsRejected = true;
            }
            this._syncStudentLivePhoneFullscreenUI();
          });
        }
      }
      this._dismissStudentLiveEntryGate();
      this._syncStudentLivePhoneFullscreenUI();
      this._scheduleStudentLiveViewportSettle();
    }

    _handleStudentLiveFullscreenBtnClick() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      const cap = this._getStudentLivePhoneFullscreenCapability();
      if (cap.isNativeFsActive) {
        this._exitStudentLiveNativeFullscreenSync();
        this._syncStudentLivePhoneFullscreenUI();
        this._scheduleStudentLiveViewportSettle();
        return;
      }
      if (cap.canNativeFs) {
        this._studentPhoneInitiatedNativeFs = true;
        const res = this._requestStudentLiveNativeFullscreenSync();
        if (res.promise) {
          res.promise.then(() => {
            this._syncStudentLivePhoneFullscreenUI();
            this._scheduleStudentLiveViewportSettle();
          }).catch(() => {
            if (cap.inApp && cap.inApp.isInApp) {
              this._studentNativeFsRejected = true;
              this._syncStudentLivePhoneFullscreenUI();
              this._openStudentLiveInExternalBrowser();
            } else {
              this._syncStudentLivePhoneFullscreenUI();
            }
          });
        }
        this._scheduleStudentLiveViewportSettle();
        return;
      }
      if (cap.canHudExternal) {
        this._openStudentLiveInExternalBrowser();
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
          this.showToast('🔗 실시간 화면 공유 링크가 복사되었습니다.', { important: true, durationMs: 2800 });
        }
        return;
      }

      if (!this.cloudUser || !this.cloudUser.uid) {
        if (typeof this.promptCloudLoginForLibrary === 'function') {
          this.promptCloudLoginForLibrary('🔒 실시간 화면 공유는 로그인 후 이용할 수 있습니다.', { returnModal: 'share' });
        } else if (typeof this.showToast === 'function') {
          this.showToast('🔒 실시간 화면 공유는 로그인 후 이용할 수 있습니다.', { important: true });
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
            this.promptCloudLoginForLibrary('🔒 실시간 화면 공유는 로그인 후 이용할 수 있습니다.', { returnModal: 'share' });
          } else if (typeof this.showToast === 'function') {
            this.showToast('🔒 실시간 화면 공유는 로그인 후 이용할 수 있습니다.', { important: true });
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
          const serverMsg = (data && typeof data.message === 'string')
            ? data.message
              .replace(/실시간\s*칠판\s*중계/g, '실시간 화면 공유')
              .replace(/실시간\s*칠판\s*방\s*개설/g, '실시간 화면 공유 시작')
              .replace(/실시간\s*칠판/g, '실시간 화면 공유')
              .replace(/무제한으로\s*중계/g, '무제한으로 공유')
            : '';
          if (errCode === 'AUTH_REQUIRED' || errCode === 'INVALID_AUTH_TOKEN' || errCode === 'EMAIL_NOT_VERIFIED') {
            if (typeof this.promptCloudLoginForLibrary === 'function') {
              this.promptCloudLoginForLibrary(serverMsg || '🔒 실시간 화면 공유는 로그인 후 이용할 수 있습니다.', { returnModal: 'share' });
            } else if (typeof this.showToast === 'function') {
              this.showToast(`⚠️ ${serverMsg || '실시간 화면 공유는 로그인 후 이용할 수 있습니다.'}`, { important: true });
            }
            return;
          }

          if (errCode === 'LIVE_DAILY_LIMIT_EXCEEDED') {
            this._markFreeLiveDailyQuotaExhausted(data && data.kstDate);
            this.syncLiveBoardShareModalButtonUI();
            const modalShare = (typeof document !== 'undefined') ? document.getElementById('modalShare') : null;
            if (modalShare) modalShare.classList.remove('show');
            if (typeof this.showToast === 'function') {
              this.showToast(
                `👑 ${serverMsg || '오늘 무료 플랜 실시간 화면 공유 한도(1일 1회)를 모두 사용했습니다. Pro 업그레이드 시 무제한으로 공유할 수 있습니다.'}`,
                { important: true, durationMs: 4200 }
              );
            }
            if (typeof this.openProPricingModal === 'function') {
              this.openProPricingModal('pro');
            }
            return;
          }

          if (typeof this.showToast === 'function') {
            this.showToast(`⚠️ ${serverMsg || '실시간 화면 공유 시작에 실패했습니다. 네트워크 상태를 확인해 주세요.'}`, { important: true });
          }
          return;
        }

        if (data.tier === 'pro' || data.tier === 'premium') {
          this._clearFreeLiveDailyQuotaExhaustedCache();
        } else if (Number(data.remainingDaily) === 0) {
          this._markFreeLiveDailyQuotaExhausted(data.kstDate);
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
              ? '📡 실시간 화면 공유 링크가 복사되었습니다.'
              : '📡 실시간 화면 공유가 시작되었습니다! 상단 [🔗] 버튼을 눌러 링크를 복사하세요',
            { important: true, durationMs: 3200 }
          );
        }
      } catch (err) {
        await abortClipboardSafe();
        this._isCreatingLiveRoom = false;
        this.syncLiveBoardShareModalButtonUI();
        console.error('[LiveBoard] handleStartOrCopyLiveBoardLink failed:', err);
        if (typeof this.showToast === 'function') {
          this.showToast('⚠️ 실시간 화면 공유 연결에 실패했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.', { important: true });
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
          this.showToast('🔗 실시간 화면 공유 링크가 복사되었습니다.', { important: true, durationMs: 2400 });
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
      this._liveExpireAtMs = Number(roomMeta.expireAt) || (serverNowMs + 10 * 60 * 1000);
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
            this.showToast('⚠️ 네트워크 연결이 오래 끊겨 실시간 화면 공유가 안전하게 종료되었습니다. 다시 링크를 복사해 주세요.', { important: true, durationMs: 4200 });
          }
          return;
        }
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

      const resumeHostOnWakeOrOnline = (forceFullSnapshot = false) => {
        if (!this.isLiveBroadcasting || !this._liveRoomId || !this._liveRoomRef) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        const nowWakeMs = Date.now();
        const hiddenDurMs = this._hostHiddenAtMs > 0 ? Math.max(0, nowWakeMs - this._hostHiddenAtMs) : 0;
        this._hostHiddenAtMs = 0;
        if (!forceFullSnapshot && (nowWakeMs - (this._hostLastForegroundResumeAtMs || 0) < 1200)) return;
        this._hostLastForegroundResumeAtMs = nowWakeMs;
        if (this._liveActiveRtdb && typeof this._liveActiveRtdb.goOnline === 'function') {
          try { this._liveActiveRtdb.goOnline(); } catch (_) { }
        }
        this._pollHostDesktopScreenAnnotateState();
        if (!this._hostInScreenAnnotatePause && (this._liveViewerCount || 0) > 0 && !this._liveIsRtdbReconnecting) {
          const needFullSnap = Boolean(
            forceFullSnapshot ||
            this._liveHadSocketDisconnect ||
            hiddenDurMs >= 15000
          );
          if (needFullSnap) {
            this._pushHostFullLiveSnapshot('host_foreground_resume').catch(() => { });
          } else {
            this._onHostLiveAfterUiInteraction();
          }
        }
      };
      this._liveVisibilityResumeBound = () => {
        if (document.hidden) {
          this._hostHiddenAtMs = Date.now();
        } else {
          resumeHostOnWakeOrOnline(false);
        }
      };
      this._livePageshowResumeBound = (ev) => {
        resumeHostOnWakeOrOnline(Boolean(ev && ev.persisted));
      };
      this._liveOnlineResumeBound = () => resumeHostOnWakeOrOnline(true);
      document.addEventListener('visibilitychange', this._liveVisibilityResumeBound);
      window.addEventListener('pageshow', this._livePageshowResumeBound);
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
            this._markHostLiveKeyframeDirty(true);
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
              this.showToast('⏰ 무료 실시간 화면 공유 시간이 종료되었습니다. Pro 업그레이드 시 시간 무제한으로 공유할 수 있습니다.', { important: true, durationMs: 4500 });
            }
            return;
          }
          if (remainMs <= 60000 && !this._liveFreeExpiryWarnShown) {
            this._liveFreeExpiryWarnShown = true;
            if (typeof this.showToast === 'function') {
              this.showToast('⚠️ 무료 실시간 화면 공유 종료 1분 전입니다. (Pro 업그레이드 시 시간 무제한)', { important: true, durationMs: 4500 });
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
            this.showToast('⏹️ 25분 동안 조작이 없어 실시간 화면 공유가 안전하게 자동 종료되었습니다.', { important: true, durationMs: 4200 });
          }
          return;
        }
        if (idleMs >= LIVE_IDLE_WARN_MS && !this._liveIdleWarnShown) {
          this._liveIdleWarnShown = true;
          if (typeof this.showToast === 'function') {
            this.showToast('⚠️ 24분 동안 조작이 없어 1분 뒤 실시간 화면 공유가 자동 종료됩니다.', { important: true, durationMs: 4500 });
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
        if (this._livePageshowResumeBound) {
          window.removeEventListener('pageshow', this._livePageshowResumeBound);
          this._livePageshowResumeBound = null;
        }
        if (this._liveOnlineResumeBound) {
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
        this.showToast('⏹️ 실시간 화면 공유가 종료되었습니다.', { important: true, durationMs: 2200 });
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
        // 🎯 1:1 첨삭 & 2인 클리닉 최우선 초실감 모드 (~33Hz 스트림 + 수신 180ms 지터 버퍼 60fps 재생)
        return { strokeMs: 30, cursorMs: 32, hoverMs: 36, hoverMinDist: 0.6, dynKfMs: 36 };
      }
      if (vc === 3) {
        // 🎯 Pro 3인 소그룹 균형 모드 (~22Hz 스트림)
        return { strokeMs: 46, cursorMs: 50, hoverMs: 68, hoverMinDist: 2.0, dynKfMs: 58 };
      }
      // 💰 4명 이상(Premium 다인원 4~5명) 트래픽 절감 안전핀 (~15.6Hz + 공중 호버 패킷 억제, 180ms PLL 60fps 보간으로 체감 저하 0%)
      return { strokeMs: 64, cursorMs: 72, hoverMs: 140, hoverMinDist: 6.0, dynKfMs: 84 };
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
      this._hostPdfLibSrcDocCache = new Map();
      this._hostPdfPageVecCache = new Map();
      this._hostPdfPageVecInflight = new Map();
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
      this._hostLastInputStampAtMs = 0;
      this._hostDrawingPumpQueued = false;
      this._hostLastHiddenToolsJson = '';
      this._hostLastCardTopologySig = '';
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';
      this._hostKfDirty = true;
      this._hostKfForceFlush = false;
      this._hostLastSafetyKfPollAtMs = 0;

      const idInfo = this._getCurrentHostSlideIdentity();
      this._hostActiveSlideUid = idInfo.slideUid;
      this._hostActiveSlideSig = idInfo.slideSig;

      // 포인터 13종 분류 · UI 클릭 · 서랍 스크롤 채집은 app.js 단일 캡처 파이프라인(initAudioSyncControls)에서 팬아웃 수신하며,
      // 본 16ms(60Hz) 경량 송신 루프는 시청자 인원별 적응형 쓰로틀(30~180ms)과 0명 휴면 필터만 전담합니다.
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
      if (this._hostAssetCompressCanvas) {
        this._hostAssetCompressCanvas.width = 0;
        this._hostAssetCompressCanvas.height = 0;
        this._hostAssetCompressCanvas = null;
      }
      if (this._hostAlphaProbeCanvas) {
        this._hostAlphaProbeCanvas.width = 0;
        this._hostAlphaProbeCanvas.height = 0;
        this._hostAlphaProbeCanvas = null;
      }
      if (this._hostUploadedAssetHashes) this._hostUploadedAssetHashes.clear();
      if (this._hostRawUrlToAssetHash) this._hostRawUrlToAssetHash.clear();
      if (this._hostPdfLibSrcDocCache) this._hostPdfLibSrcDocCache.clear();
      if (this._hostPdfPageVecCache) this._hostPdfPageVecCache.clear();
      if (this._hostPdfPageVecInflight) this._hostPdfPageVecInflight.clear();
      this._hostCommittedSigs = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._hostBaseKfFieldJson = new Map();
      this._hostDirtyDynKfState = null;
      this._hostKfDirty = false;
      this._hostKfForceFlush = false;
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';
      this._hostLastInputStampAtMs = 0;
      this._hostDrawingPumpQueued = false;
    }

    _markHostLiveKeyframeDirty(force = false) {
      this._hostKfDirty = true;
      if (force) {
        this._hostKfForceFlush = true;
      }
    }

    _onHostLiveAfterUiInteraction() {
      if (!this.isLiveBroadcasting || (this._liveViewerCount || 0) <= 0 || this._hostInScreenAnnotatePause || this._hostFullSnapshotInFlight) return;
      const curId = this._getCurrentHostSlideIdentity();
      if (curId.slideSig !== this._hostActiveSlideSig) return;
      const nowClock = this._getHostLiveClockMs();
      const act = this._detectHostActiveUncommittedStroke();
      if (!this._isHostActivelyTransformingMainLassoWithMatrix() && !this._isHostActivelyTransformingMinorInks()) {
        this._syncHostCommittedInksIncremental(act, nowClock);
      }
      this._hostKfDirty = false;
      this._hostKfForceFlush = false;
      this._hostLastSafetyKfPollAtMs = nowClock;
      this._hostLastSentDynKfAtMs = nowClock;
      this._sampleAndPushHostDynKeyframeDelta(curId.slideUid, nowClock);
    }

    _onHostLivePointerLeaveOrTouchEnd(reason = 'leave') {
      const ptr = this._hostPointerState;
      if (!ptr) return;
      ptr.inside = false;
      ptr.down = false;
      ptr.hidden = true;
      if (reason === 'leave') {
        ptr.uiBtnKey = '';
        this._flushHostSemanticCursorImmediateIfNeeded('leave');
      }
    }

    _onHostLiveCapturedCursorSample(sample, phaseHint = 'move') {
      if (!sample || !this._hostPointerState) return;
      const ptr = this._hostPointerState;
      ptr.updatedAt = Date.now();
      if (sample.pointerType) {
        ptr.pointerType = String(sample.pointerType);
        ptr.pt = sample.pt || (sample.pointerType === 'pen' ? 'p' : (sample.pointerType === 'touch' ? 't' : 'm'));
      }
      if (sample.hidden || sample.cursorKind === 'hidden') {
        ptr.down = false;
        ptr.hidden = true;
        ptr.cursorKind = 'hidden';
        ptr.uiScreen = false;
        ptr.uiBarId = '';
        ptr.uiBtnKey = '';
        ptr.tkModalId = '';
        ptr.cardKey = '';
        ptr.isLaser = false;
        this._flushHostSemanticCursorImmediateIfNeeded(phaseHint === 'up' ? 'up' : 'move');
        return;
      }

      if (typeof sample.x === 'number') ptr.x = r1(sample.x);
      if (typeof sample.y === 'number') ptr.y = r1(sample.y);
      ptr.inside = true;
      ptr.hidden = false;
      ptr.down = Boolean(sample.isDrawing);
      ptr.cursorKind = String(sample.cursorKind || 'arrow');
      ptr.uiScreen = Boolean(sample.uiScreen);
      ptr.uiBarId = sample.uiBarId ? String(sample.uiBarId) : '';
      ptr.uiBtnKey = sample.uiBtnKey ? String(sample.uiBtnKey) : '';
      ptr.unx = typeof sample.unx === 'number' ? r4(sample.unx) : null;
      ptr.uny = typeof sample.uny === 'number' ? r4(sample.uny) : null;
      ptr.bnx = typeof sample.bnx === 'number' ? r4(sample.bnx) : null;
      ptr.bny = typeof sample.bny === 'number' ? r4(sample.bny) : null;
      ptr.tkModalId = sample.tkModalId ? String(sample.tkModalId) : '';
      ptr.tkNx = typeof sample.tkNx === 'number' ? r4(sample.tkNx) : null;
      ptr.tkNy = typeof sample.tkNy === 'number' ? r4(sample.tkNy) : null;
      ptr.cardKey = sample.cardKey ? String(sample.cardKey) : '';
      ptr.nx = typeof sample.nx === 'number' ? r4(sample.nx) : null;
      ptr.ny = typeof sample.ny === 'number' ? r4(sample.ny) : null;
      ptr.isLaser = Boolean(sample.isLaser);

      const immPhase = phaseHint === 'up' ? 'up' : (sample.isDrawing ? 'down' : 'move');
      this._flushHostSemanticCursorImmediateIfNeeded(immPhase);
      if (phaseHint !== 'up') {
        this._scheduleHostLiveActiveDrawingPump(Boolean(sample.isDrawing || sample.isLaser), immPhase);
      }
    }

    // 🍎 [iPadOS WebKit 240Hz 펜슬 터치 중 setInterval 기아(Timer Starvation) 원천 우회]:
    //   - 아이패드 실선 필기는 0ms 반응성을 위해 rAF 없이 pointermove에서 직접 캔버스에 그리므로, 연속 필기 중 WebKit이 setInterval(16ms)을 펜을 뗄 때까지 지연시킵니다.
    //   - 마이크로태스크 1회 래칭으로 현재 이벤트 턴의 선 그리기·점 추가(points.push)가 모두 끝난 직후 O(1) 활성 획 1개(liveStroke)와 펜촉(cursor)만 송출합니다.
    _scheduleHostLiveActiveDrawingPump(isDrawingSample, immPhase) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || (this._liveViewerCount || 0) <= 0) return;
      if (this._liveIsRtdbReconnecting || this._hostInScreenAnnotatePause || this._hostSlideSwitchDebounceTimer || this._hostFullSnapshotInFlight) return;
      if (this._hostDrawingPumpQueued) return;
      const mayBeActive = Boolean(
        isDrawingSample ||
        immPhase === 'down' ||
        this.isDrawingInk ||
        this._isDrawingCardInk ||
        this.currentMainLaserStroke
      );
      if (!mayBeActive) return;

      const isFreshStrokeStart = Boolean(
        isDrawingSample &&
        (
          (!this.isDrawingInk && !this._isDrawingCardInk && !this.currentMainLaserStroke) ||
          (this.currentInkStroke && !this.currentInkStroke._liveStampedLen)
        )
      );
      const nowCheck = this._getHostLiveClockMs();
      if (
        !isFreshStrokeStart &&
        (nowCheck - (this._hostLastInputStampAtMs || 0) < 15) &&
        (nowCheck - (this._hostLastSentStrokeAtMs || 0) < 28) &&
        (nowCheck - (this._hostLastSentCursorAtMs || 0) < 28)
      ) {
        return;
      }

      this._hostDrawingPumpQueued = true;
      const runPump = () => {
        this._hostDrawingPumpQueued = false;
        if (!this.isLiveBroadcasting || !this._liveRoomRef || (this._liveViewerCount || 0) <= 0) return;
        if (this._liveIsRtdbReconnecting || this._hostInScreenAnnotatePause || this._hostSlideSwitchDebounceTimer || this._hostFullSnapshotInFlight) return;
        const ptr = this._hostPointerState;
        if (!this.isDrawingInk && !this._isDrawingCardInk && !this.currentMainLaserStroke && !(ptr && ptr.isLaser)) {
          return;
        }
        const idInfo = this._getCurrentHostSlideIdentity();
        if (idInfo.slideSig !== this._hostActiveSlideSig) return;

        const hostNowMs = this._getHostLiveClockMs();
        this._hostLastInputStampAtMs = hostNowMs;
        const cadence = this._getHostAdaptiveCadence();
        const activeInfo = this._detectHostActiveUncommittedStroke();
        if (activeInfo && activeInfo.stroke) {
          this._stampHostStrokePointsTimeline(activeInfo.stroke, hostNowMs);
        }
        this._flushHostLiveActiveStrokeAndCursorTracks(activeInfo, hostNowMs, cadence);
      };

      if (typeof queueMicrotask === 'function') {
        queueMicrotask(runPump);
      } else {
        Promise.resolve().then(runPump);
      }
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

    _getHostLiveAssetMaxChunks(preferMultiViewerEco = false) {
      const vc = Math.max(0, Number(this._liveViewerCount) || 0);
      if (vc >= 4 && preferMultiViewerEco) return 2;
      if (vc >= 3) return 2;
      return 3;
    }

    async _uploadHostLiveAssetString(roomRef, assetHash, payloadStr) {
      if (!roomRef || !assetHash || typeof payloadStr !== 'string' || !payloadStr) return false;
      if (this._hostUploadedAssetHashes.has(assetHash)) return true;
      if (payloadStr.length <= LIVE_ASSET_MAX_CHARS) {
        await roomRef.child('assets').child(assetHash).set(payloadStr);
        this._hostUploadedAssetHashes.add(assetHash);
        return true;
      }
      const chunkCount = Math.ceil(payloadStr.length / LIVE_ASSET_MAX_CHARS);
      if (chunkCount < 2 || chunkCount > 4) return false;
      const batch = {};
      for (let i = 0; i < chunkCount; i++) {
        batch[`${assetHash}_${i}`] = payloadStr.slice(i * LIVE_ASSET_MAX_CHARS, (i + 1) * LIVE_ASSET_MAX_CHARS);
      }
      batch[assetHash] = `${LIVE_ASSET_CHUNK_PREFIX}${chunkCount}`;
      await roomRef.child('assets').update(batch);
      this._hostUploadedAssetHashes.add(assetHash);
      return true;
    }

    _tryResolveKnownUploadedPdfPageVecHash(origDocUid, srcPageNum) {
      const uid = String(origDocUid || '').trim();
      if (!uid || !this._hostPdfPageVecCache) return '';
      const safePage = Math.max(1, Math.floor(Number(srcPageNum) || 1));
      const hit = this._hostPdfPageVecCache.get(`${uid}:${safePage}`);
      if (hit && hit.hash && this._hostUploadedAssetHashes.has(hit.hash)) {
        return hit.hash;
      }
      return '';
    }

    async _prepareAndUploadHostLivePdfPageVector(origDocUid, srcPageNum) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef) return '';
      const uid = String(origDocUid || '').trim();
      if (!uid || !this._pdfBytesByDocUid || !this._pdfBytesByDocUid.has(uid)) return '';
      if (typeof this._ensurePdfLibLoaded !== 'function' || typeof this._uint8ArrayToBase64Fast !== 'function') return '';

      const safePage = Math.max(1, Math.floor(Number(srcPageNum) || 1));
      const pageKey = `${uid}:${safePage}`;
      const roomRef = this._liveRoomRef;
      const maxVecChars = LIVE_ASSET_MAX_CHARS * 2;

      if (!this._hostPdfPageVecCache) this._hostPdfPageVecCache = new Map();
      if (this._hostPdfPageVecCache.has(pageKey)) {
        const cached = this._hostPdfPageVecCache.get(pageKey);
        if (cached && cached.skipVec) return '';
        if (cached && cached.hash && cached.dataUrl) {
          if (cached.dataUrl.length > maxVecChars && !this._hostUploadedAssetHashes.has(cached.hash)) {
            return '';
          }
          const ok = await this._uploadHostLiveAssetString(roomRef, cached.hash, cached.dataUrl);
          return ok ? cached.hash : '';
        }
      }

      if (!this._hostPdfPageVecInflight) this._hostPdfPageVecInflight = new Map();
      if (this._hostPdfPageVecInflight.has(pageKey)) {
        return await this._hostPdfPageVecInflight.get(pageKey);
      }

      const task = (async () => {
        try {
          // 호스트 원본 _pdfBytesByDocUid는 읽기 전용으로만 접근 (_mountEmbeddedPdfBytes 호출 금지로 원본 문서 퇴거 간섭 0%)
          const rawBytes = this._pdfBytesByDocUid.get(uid);
          const srcBytes = rawBytes ? (rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes)) : null;
          if (!srcBytes || srcBytes.byteLength < 64) return '';

          const PDFLib = await this._ensurePdfLibLoaded();
          if (!PDFLib || !PDFLib.PDFDocument) return '';

          if (!this._hostPdfLibSrcDocCache) this._hostPdfLibSrcDocCache = new Map();
          let srcDocEntry = this._hostPdfLibSrcDocCache.get(uid);
          if (!srcDocEntry || srcDocEntry.byteLength !== srcBytes.byteLength) {
            if (this._hostPdfLibSrcDocCache.size >= 2) {
              const oldestUid = this._hostPdfLibSrcDocCache.keys().next().value;
              if (oldestUid !== undefined) this._hostPdfLibSrcDocCache.delete(oldestUid);
            }
            srcDocEntry = {
              byteLength: srcBytes.byteLength,
              docPromise: PDFLib.PDFDocument.load(srcBytes, { password: '', ignoreEncryption: true })
            };
            this._hostPdfLibSrcDocCache.set(uid, srcDocEntry);
          }

          const srcDoc = await srcDocEntry.docPromise;
          const totalPages = srcDoc ? srcDoc.getPageCount() : 0;
          if (!(totalPages >= 1)) return '';

          const zeroIdx = Math.max(0, Math.min(totalPages - 1, safePage - 1));
          const subDoc = await PDFLib.PDFDocument.create();
          const [copiedPage] = await subDoc.copyPages(srcDoc, [zeroIdx]);
          if (!copiedPage) return '';
          subDoc.addPage(copiedPage);
          const subBytes = await subDoc.save();
          if (!subBytes || subBytes.byteLength < 64) return '';

          const b64 = this._uint8ArrayToBase64Fast(subBytes);
          if (!b64) return '';
          const pdfDataUrl = `${LIVE_PDF_DATA_URL_PREFIX}${b64}`;

          if (this._hostPdfPageVecCache.size >= 32) {
            const oldestKey = this._hostPdfPageVecCache.keys().next().value;
            if (oldestKey !== undefined) this._hostPdfPageVecCache.delete(oldestKey);
          }

          // 스캔본 PDF처럼 단일 페이지가 허용 한도를 넘으면 벡터 대신 래스터 폴백으로 전환
          if (pdfDataUrl.length > (LIVE_ASSET_MAX_CHARS * 2)) {
            this._hostPdfPageVecCache.set(pageKey, { hash: '', dataUrl: '', skipVec: true });
            return '';
          }

          const vecHash = computeLiveAssetHash(pdfDataUrl);
          if (!vecHash) return '';
          this._hostPdfPageVecCache.set(pageKey, { hash: vecHash, dataUrl: pdfDataUrl, skipVec: false });

          if (pdfDataUrl.length > maxVecChars) {
            return '';
          }
          if (!this.isLiveBroadcasting || this._liveRoomRef !== roomRef) return '';
          const uploaded = await this._uploadHostLiveAssetString(roomRef, vecHash, pdfDataUrl);
          return uploaded ? vecHash : '';
        } catch (_) {
          if (this._hostPdfLibSrcDocCache) this._hostPdfLibSrcDocCache.delete(uid);
          return '';
        } finally {
          if (this._hostPdfPageVecInflight) this._hostPdfPageVecInflight.delete(pageKey);
        }
      })();

      this._hostPdfPageVecInflight.set(pageKey, task);
      return await task;
    }

    _drawableHasTransparentPixels(drawable) {
      if (!drawable || typeof document === 'undefined') return false;
      try {
        if (!this._hostAlphaProbeCanvas) {
          this._hostAlphaProbeCanvas = document.createElement('canvas');
        }
        const pCv = this._hostAlphaProbeCanvas;
        pCv.width = 48;
        pCv.height = 48;
        const pCtx = pCv.getContext('2d', { willReadFrequently: true }) || pCv.getContext('2d');
        if (!pCtx) return false;
        pCtx.clearRect(0, 0, 48, 48);
        pCtx.drawImage(drawable, 0, 0, 48, 48);
        const data = pCtx.getImageData(0, 0, 48, 48).data;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] < 248) return true;
        }
        return false;
      } catch (_) {
        return false;
      }
    }

    _encodeSourceDrawableUnderLimit(drawable, srcW, srcH, fillWhiteBg = false, preferMultiViewerEco = false) {
      if (!drawable || srcW < 2 || srcH < 2 || typeof document === 'undefined') return '';
      if (!this._hostAssetCompressCanvas) {
        this._hostAssetCompressCanvas = document.createElement('canvas');
      }
      const cv = this._hostAssetCompressCanvas;
      const ctx = cv.getContext('2d');
      if (!ctx) return '';

      const vc = Math.max(0, Number(this._liveViewerCount) || 0);
      const useMultiViewerEco = Boolean(preferMultiViewerEco && vc >= 4);
      const maxChunks = this._getHostLiveAssetMaxChunks(preferMultiViewerEco);
      const maxAllowedChars = maxChunks * LIVE_ASSET_MAX_CHARS;
      const canWebP = (typeof this._canEncodeCanvasWebP === 'function')
        ? Boolean(this._canEncodeCanvasWebP())
        : false;
      const preserveTransparentAlpha = (!fillWhiteBg && !canWebP)
        ? this._drawableHasTransparentPixels(drawable)
        : false;
      const effFillWhite = Boolean(fillWhiteBg || (!canWebP && !preserveTransparentAlpha));

      const steps = useMultiViewerEco
        ? [
          { maxSide: 1760, q: 0.78 },
          { maxSide: 1520, q: 0.72 },
          { maxSide: 1280, q: 0.66 },
          { maxSide: 1040, q: 0.58 },
          { maxSide: 840, q: 0.50 }
        ]
        : [
          { maxSide: 2200, q: 0.82 },
          { maxSide: 1880, q: 0.78 },
          { maxSide: 1560, q: 0.72 },
          { maxSide: 1280, q: 0.66 },
          { maxSide: 960, q: 0.58 },
          { maxSide: 760, q: 0.50 }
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
        ctx.imageSmoothingEnabled = true;
        try { ctx.imageSmoothingQuality = 'high'; } catch (_) { }
        if (effFillWhite) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, tw, th);
        } else {
          ctx.clearRect(0, 0, tw, th);
        }
        ctx.drawImage(drawable, 0, 0, tw, th);
        ctx.restore();

        if (canWebP) {
          outUrl = cv.toDataURL('image/webp', q);
          if (!outUrl || !outUrl.startsWith('data:image/webp')) {
            if (preserveTransparentAlpha) {
              outUrl = cv.toDataURL('image/png');
            } else {
              outUrl = cv.toDataURL('image/jpeg', q);
            }
          }
        } else if (preserveTransparentAlpha) {
          outUrl = cv.toDataURL('image/png');
        } else {
          outUrl = cv.toDataURL('image/jpeg', q);
        }

        if (outUrl && outUrl.length <= maxAllowedChars) {
          return outUrl;
        }
      }
      if (preserveTransparentAlpha && outUrl && outUrl.length > maxAllowedChars) {
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(drawable, 0, 0, cv.width, cv.height);
        ctx.restore();
        outUrl = cv.toDataURL('image/jpeg', 0.62);
      }
      return (outUrl && outUrl.length <= maxAllowedChars) ? outUrl : '';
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
      const preferMultiViewerEco = Boolean(source.preferMultiViewerEco);
      const maxAllowedChars = this._getHostLiveAssetMaxChunks(preferMultiViewerEco) * LIVE_ASSET_MAX_CHARS;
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
          if (cached && cached.hash && cached.metaSig === cvMetaSig && cached.url && cached.url.length <= maxAllowedChars) {
            const ok = await this._uploadHostLiveAssetString(roomRef, cached.hash, cached.url);
            if (ok) {
              registerUrlFingerprint(cached.hash);
              return cached.hash;
            }
          }
        }
        compressedUrl = this._encodeSourceDrawableUnderLimit(
          source.canvas,
          source.canvas.width,
          source.canvas.height,
          fillWhiteBg,
          preferMultiViewerEco
        );
        if (compressedUrl) {
          const hash = computeLiveAssetHash(compressedUrl);
          if (this._hostPdfCanvasWeakCache) {
            this._hostPdfCanvasWeakCache.set(source.canvas, { hash, url: compressedUrl, metaSig: cvMetaSig });
          }
          const ok = await this._uploadHostLiveAssetString(roomRef, hash, compressedUrl);
          if (ok) {
            registerUrlFingerprint(hash);
            return hash;
          }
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

      if (validRawUrl && validRawUrl.startsWith('data:image/') && validRawUrl.length <= maxAllowedChars && !fillWhiteBg) {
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
            compressedUrl = this._encodeSourceDrawableUnderLimit(drawable, nw, nh, fillWhiteBg, preferMultiViewerEco);
          } catch (_) {
            compressedUrl = '';
          }
        }
      }

      if (!compressedUrl || compressedUrl.length > maxAllowedChars) return '';
      const assetHash = computeLiveAssetHash(compressedUrl);
      if (!assetHash) return '';

      const uploaded = await this._uploadHostLiveAssetString(roomRef, assetHash, compressedUrl);
      if (!uploaded) return '';

      registerUrlFingerprint(assetHash);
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
        return { prob: null, extraProbs: [], extraProbsCount: 0, graph: null, extraGraphs: [], extraGraphsCount: 0, pdfBoard: null };
      }
      if (typeof this._ensureLiveCardsHaveUids === 'function') {
        this._ensureLiveCardsHaveUids();
      }

      const refs = {
        prob: null,
        extraProbs: [],
        extraProbsCount: 0,
        graph: null,
        extraGraphs: [],
        extraGraphsCount: 0,
        pdfBoard: null
      };

      // 1) 통페이지 PDF 칠판 에셋 (디지털 PDF는 1페이지 원본 벡터 우선 직송 -> 스캔본/이미지 보드만 고화질 래스터 청크 폴백)
      const activePdfBoard = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
      if (activePdfBoard) {
        const srcPageNum = Number(activePdfBoard.pdfSourcePageNum || activePdfBoard.pageNum) || 1;
        const pdfVecHash = activePdfBoard.pdfDocUid
          ? await this._prepareAndUploadHostLivePdfPageVector(activePdfBoard.pdfDocUid, srcPageNum)
          : '';
        if (pdfVecHash) {
          refs.pdfBoard = {
            pageNum: Number(activePdfBoard.pageNum) || 1,
            assetHash: pdfVecHash,
            isVectorPdf: true,
            pixelW: Number(activePdfBoard.pixelW || (activePdfBoard.canvas && activePdfBoard.canvas.width) || 1980),
            pixelH: Number(activePdfBoard.pixelH || (activePdfBoard.canvas && activePdfBoard.canvas.height) || 2800)
          };
        } else {
          if (!activePdfBoard.canvas && activePdfBoard.dataUrl && typeof this._ensurePdfBoardCanvasFromDataUrl === 'function') {
            try { await this._ensurePdfBoardCanvasFromDataUrl(activePdfBoard); } catch (_) { }
          }
          const pdfHash = await this._prepareAndUploadHostLiveAsset({
            canvas: (activePdfBoard.canvas && !activePdfBoard.canvas._evicted && activePdfBoard.canvas.width > 2) ? activePdfBoard.canvas : null,
            dataUrl: activePdfBoard.dataUrl || '',
            fillWhiteBg: true,
            preferMultiViewerEco: true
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
      }

      // 2) 기본 문제 카드 (#problemCardWidget — PDF 벡터 크롭 직송 & blob:/캔버스 고화질 청크 폴백 완벽 지원)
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
        const calcAspect = (liveProbCanvas && liveProbCanvas.width > 0)
          ? (liveProbCanvas.height / liveProbCanvas.width)
          : ((pImgEl && pImgEl.naturalWidth > 0) ? (pImgEl.naturalHeight / pImgEl.naturalWidth) : (this.problemCardAspect || 0.65));
        const normProbCrop = (
          this.problemCardData &&
          this.problemCardData.pdfCropRef &&
          typeof this._normalizePdfCropRef === 'function'
        ) ? this._normalizePdfCropRef(this.problemCardData.pdfCropRef) : null;
        const pVecHash = normProbCrop
          ? await this._prepareAndUploadHostLivePdfPageVector(normProbCrop.pdfDocUid, normProbCrop.pageNum)
          : '';

        if (pVecHash && normProbCrop) {
          refs.prob = {
            uid: String(this.problemCardUid || pWidget._cardUid || 'prob_primary'),
            assetHash: pVecHash,
            isVectorPdf: true,
            normCrop: normProbCrop.normCrop,
            aspect: r3(calcAspect),
            titleText: String((pTitleEl && pTitleEl.textContent) || '문제').slice(0, 80),
            pageNum: Number((this.problemCardData && this.problemCardData.pageNum) || normProbCrop.pageNum || 1)
          };
        } else {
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
            refs.prob = {
              uid: String(this.problemCardUid || pWidget._cardUid || 'prob_primary'),
              assetHash: pHash,
              aspect: r3(calcAspect),
              titleText: String((pTitleEl && pTitleEl.textContent) || '문제').slice(0, 80),
              pageNum: Number((this.problemCardData && this.problemCardData.pageNum) || 1)
            };
          }
        }
      }

      // 3) 추가 문제 카드 (extraProblemCards — PDF 벡터 크롭 직송 & sourceCanvas/blob: 고화질 청크 폴백 지원)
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
          const epAspect = (liveExtraCanvas && liveExtraCanvas.width > 0)
            ? (liveExtraCanvas.height / liveExtraCanvas.width)
            : ((imgEl && imgEl.naturalWidth > 0) ? (imgEl.naturalHeight / imgEl.naturalWidth) : 0.65);
          const rawExtraCrop = c.pdfCropRef || (c.el && c.el._pdfCropRef) || null;
          const normExtraCrop = (rawExtraCrop && typeof this._normalizePdfCropRef === 'function')
            ? this._normalizePdfCropRef(rawExtraCrop)
            : null;
          const eVecHash = normExtraCrop
            ? await this._prepareAndUploadHostLivePdfPageVector(normExtraCrop.pdfDocUid, normExtraCrop.pageNum)
            : '';

          if (eVecHash && normExtraCrop) {
            refs.extraProbs.push({
              uid,
              assetHash: eVecHash,
              isVectorPdf: true,
              normCrop: normExtraCrop.normCrop,
              aspect: r3(epAspect),
              titleText: String((tEl && tEl.textContent) || '문제').slice(0, 80),
              cardW: r1(parseFloat(c.el.style.width) || c.el.offsetWidth || 480),
              isPdfPageCard: Boolean(c.isPdfPageCard),
              pageNum: Number(c.pdfPageNum || normExtraCrop.pageNum) || 1
            });
          } else {
            const eUrl = c.dataUrl || ((imgEl && imgEl.getAttribute('src')) ? imgEl.src : '') || '';
            const eHash = await this._prepareAndUploadHostLiveAsset({
              canvas: liveExtraCanvas,
              dataUrl: eUrl,
              imgEl,
              fillWhiteBg: false
            });
            if (eHash) {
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
      }
      refs.extraProbsCount = refs.extraProbs.length;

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
      refs.extraGraphsCount = refs.extraGraphs.length;

      // 6) 메인 칠판 도장 스탬프(isProblemStamp / isGraphStamp) 분리 업로드 (PDF 벡터 크롭 우선 & blob:/캔버스 청크 폴백)
      if (Array.isArray(this.inkStrokes)) {
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || (!st.isProblemStamp && !st.isGraphStamp) || !st.graphStamp) continue;
          const gs = st.graphStamp;
          const normStampCrop = (
            st.isProblemStamp &&
            gs.pdfCropRef &&
            typeof this._normalizePdfCropRef === 'function'
          ) ? this._normalizePdfCropRef(gs.pdfCropRef) : null;
          if (!normStampCrop && gs._liveAssetSourceUrl && gs.dataUrl && gs.dataUrl !== gs._liveAssetSourceUrl) {
            defineNonEnumProp(gs, '_liveAssetHash', '');
            defineNonEnumProp(gs, '_liveAssetIsVecPdf', false);
            defineNonEnumProp(gs, '_liveUploadFailed', false);
          }
          if ((!gs._liveAssetHash || !this._hostUploadedAssetHashes.has(gs._liveAssetHash)) && this._doesStampNeedUploadedAsset(gs)) {
            let stHash = '';
            let isVec = false;
            if (normStampCrop) {
              stHash = this._tryResolveKnownUploadedPdfPageVecHash(normStampCrop.pdfDocUid, normStampCrop.pageNum)
                || await this._prepareAndUploadHostLivePdfPageVector(normStampCrop.pdfDocUid, normStampCrop.pageNum);
              if (stHash) isVec = true;
            }
            if (!stHash) {
              const stampSrc = this._extractHostStampAssetSource(st);
              stHash = this._tryResolveKnownUploadedAssetHash(stampSrc) || await this._prepareAndUploadHostLiveAsset(stampSrc);
            }
            if (stHash) {
              defineNonEnumProp(gs, '_liveAssetHash', stHash);
              defineNonEnumProp(gs, '_liveAssetIsVecPdf', isVec);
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
          const cleanSh = sanitizeForRtdb(sh);
          if (cleanSh && typeof cleanSh === 'object') {
            delete cleanSh.endTrack;
            delete cleanSh.arcTrack;
          }
          const lEtLen = Array.isArray(stroke._liveEndTrack) ? stroke._liveEndTrack.length : 0;
          const lAtLen = Array.isArray(stroke._liveArcTrack) ? stroke._liveArcTrack.length : 0;
          shapeSig = `${JSON.stringify(cleanSh)}|et:${lEtLen}|at:${lAtLen}`;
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

    _serializeLiveShapeTracksIntoPayload(stroke, shapeOut, targetPayload, isCard, isBoardTarget, baseT0) {
      if (!stroke || !targetPayload) return;
      const t0 = typeof baseT0 === 'number' ? baseT0 : 0;
      if (typeof stroke._liveShapeSnapAt === 'number') {
        targetPayload.shapeSnapDt = Math.max(0, Math.round(stroke._liveShapeSnapAt - t0));
      }
      if (typeof stroke._liveArcLineEndAt === 'number') {
        targetPayload.arcLineEndDt = Math.max(0, Math.round(stroke._liveArcLineEndAt - t0));
      }
      if (typeof stroke._liveArcEditStartAt === 'number') {
        targetPayload.arcEditStartDt = Math.max(0, Math.round(stroke._liveArcEditStartAt - t0));
      }
      if (isCard || !shapeOut || typeof shapeOut !== 'object') return;
      delete shapeOut.endTrack;
      delete shapeOut.arcTrack;
      const qCoord = (v) => (isBoardTarget ? r3(v) : r4(v));
      if (Array.isArray(stroke._liveEndTrack) && stroke._liveEndTrack.length > 0) {
        const et = stroke._liveEndTrack;
        const stride = et.length > 120 ? Math.max(1, Math.floor(et.length / 120)) : 1;
        const outEt = [];
        for (let i = 0; i < et.length; i += stride) {
          const ep = et[i];
          if (!ep) continue;
          const item = {
            dt: Math.max(0, Math.round((typeof ep.lt === 'number' ? ep.lt : t0) - t0)),
            x: qCoord(ep.x),
            y: qCoord(ep.y)
          };
          if (ep.q) item.q = String(ep.q);
          if (ep.m) item.m = Number(ep.m) || 0;
          outEt.push(item);
        }
        if (stride > 1 && et.length > 1 && ((et.length - 1) % stride !== 0)) {
          const lastEp = et[et.length - 1];
          if (lastEp) {
            const lastItem = {
              dt: Math.max(0, Math.round((typeof lastEp.lt === 'number' ? lastEp.lt : t0) - t0)),
              x: qCoord(lastEp.x),
              y: qCoord(lastEp.y)
            };
            if (lastEp.q) lastItem.q = String(lastEp.q);
            if (lastEp.m) lastItem.m = Number(lastEp.m) || 0;
            outEt.push(lastItem);
          }
        }
        if (outEt.length > 0) shapeOut.endTrack = outEt;
      }
      if (Array.isArray(stroke._liveArcTrack) && stroke._liveArcTrack.length > 0) {
        const at = stroke._liveArcTrack;
        const strideA = at.length > 120 ? Math.max(1, Math.floor(at.length / 120)) : 1;
        const outAt = [];
        for (let i = 0; i < at.length; i += strideA) {
          const ap = at[i];
          if (!ap) continue;
          const itemA = {
            dt: Math.max(0, Math.round((typeof ap.lt === 'number' ? ap.lt : t0) - t0)),
            x: qCoord(ap.x),
            y: qCoord(ap.y)
          };
          if (ap.a) itemA.a = 1;
          outAt.push(itemA);
        }
        if (strideA > 1 && at.length > 1 && ((at.length - 1) % strideA !== 0)) {
          const lastAp = at[at.length - 1];
          if (lastAp) {
            const lastItemA = {
              dt: Math.max(0, Math.round((typeof lastAp.lt === 'number' ? lastAp.lt : t0) - t0)),
              x: qCoord(lastAp.x),
              y: qCoord(lastAp.y)
            };
            if (lastAp.a) lastItemA.a = 1;
            outAt.push(lastItemA);
          }
        }
        if (outAt.length > 0) shapeOut.arcTrack = outAt;
      }
    }

    _serializeCommittedStrokeForRtdb(stroke, isCard = false, isPipGraphCard = false, cardRef = null) {
      if (!stroke) return null;
      if (isCard && isPipGraphCard && typeof this._ensurePipCardInkMathCoords === 'function') {
        try { this._ensurePipCardInkMathCoords(cardRef || 'primary', false, stroke); } catch (_) { }
      }
      const isInstantSpawn = Boolean(stroke._liveInstantSpawn);
      const isBoardTarget = !isCard && ((stroke.target || 'board') === 'board');
      const hasLiveTimeline = (typeof stroke._liveT0 === 'number');
      const t0 = hasLiveTimeline ? stroke._liveT0 : 0;
      const tEnd = hasLiveTimeline
        ? (isInstantSpawn ? t0 : Math.max(t0, Number(stroke._liveLastStampMs) || t0))
        : 0;
      const includePtDt = Boolean(hasLiveTimeline && !isInstantSpawn);
      const pts = this._quantizeStrokePointsToTuples(stroke.points, isCard, isBoardTarget, 1800, includePtDt, t0, tEnd);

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
        if (isInstantSpawn) {
          payload.instantSpawn = true;
        }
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
          if (!isInstantSpawn) {
            this._serializeLiveShapeTracksIntoPayload(stroke, null, payload, true, false, t0);
          }
        } else if (!isCard && stroke.shape) {
          const clonedShape = sanitizeForRtdb(stroke.shape);
          if (!isInstantSpawn) {
            this._serializeLiveShapeTracksIntoPayload(stroke, clonedShape, payload, false, isBoardTarget, t0);
          } else if (clonedShape && typeof clonedShape === 'object') {
            delete clonedShape.endTrack;
            delete clonedShape.arcTrack;
          }
          payload.shape = clonedShape;
        }
      }

      if (!isCard && (stroke.isProblemStamp || stroke.isGraphStamp) && stroke.graphStamp) {
        payload.isProblemStamp = Boolean(stroke.isProblemStamp);
        payload.isGraphStamp = Boolean(stroke.isGraphStamp);
        const gs = stroke.graphStamp;
        const assetHash = (gs._liveAssetHash && this._hostUploadedAssetHashes.has(gs._liveAssetHash))
          ? gs._liveAssetHash
          : '';
        const isVecPdf = Boolean(assetHash && gs._liveAssetIsVecPdf && gs.pdfCropRef && gs.pdfCropRef.normCrop);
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
          if (isVecPdf) {
            cleanStamp.isVectorPdf = true;
          } else {
            delete cleanStamp.isVectorPdf;
            delete cleanStamp.pdfCropRef;
          }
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
        this._serializeLiveShapeTracksIntoPayload(stroke, isCard ? null : shapeObj, pkt, isCard, isBoardTarget, t0);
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

    _serializeHostKfFieldForDiff(k, val) {
      if (k === 'timerWidgetState' && val && typeof this._getToolkitTimerReplayHashKey === 'function') {
        return JSON.stringify(this._getToolkitTimerReplayHashKey(val));
      }
      return JSON.stringify(val);
    }

    _cacheHostBaseKeyframeFields(kf) {
      this._hostBaseKfFieldJson.clear();
      if (!kf || typeof kf !== 'object') return;
      const keys = Object.keys(kf);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        this._hostBaseKfFieldJson.set(k, this._serializeHostKfFieldForDiff(k, kf[k]));
      }
    }

    _captureSanitizedHostWorkspaceKeyframe() {
      const rawKf = (typeof this._captureAudioWorkspaceKeyframe === 'function')
        ? this._captureAudioWorkspaceKeyframe(true)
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
          kfHt: hostNowMs,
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
            const hadPrevCommittedKey = Boolean(st._liveCommittedKey);
            const key = this._ensureHostStrokeKey(st);
            if (!key) continue;
            seenKeys.add(key);

            if (!isCard && (st.isProblemStamp || st.isGraphStamp) && st.graphStamp && this._doesStampNeedUploadedAsset(st.graphStamp)) {
              const gs = st.graphStamp;
              const normStampCrop = (
                st.isProblemStamp &&
                gs.pdfCropRef &&
                typeof this._normalizePdfCropRef === 'function'
              ) ? this._normalizePdfCropRef(gs.pdfCropRef) : null;
              if (!normStampCrop && gs._liveAssetSourceUrl && gs.dataUrl && gs.dataUrl !== gs._liveAssetSourceUrl) {
                defineNonEnumProp(gs, '_liveAssetHash', '');
                defineNonEnumProp(gs, '_liveAssetIsVecPdf', false);
                defineNonEnumProp(gs, '_liveUploadFailed', false);
              }
              if (!gs._liveAssetHash || !this._hostUploadedAssetHashes.has(gs._liveAssetHash)) {
                const syncVecHash = normStampCrop
                  ? this._tryResolveKnownUploadedPdfPageVecHash(normStampCrop.pdfDocUid, normStampCrop.pageNum)
                  : '';
                const stampSrc = syncVecHash ? null : this._extractHostStampAssetSource(st);
                const syncKnownHash = syncVecHash || this._tryResolveKnownUploadedAssetHash(stampSrc);
                if (syncKnownHash) {
                  // 이미 문제 카드로 업로드된 벡터 페이지/래스터 해시 0ms 동기 매칭 -> 카드 닫힘과 스탬프 생성이 동일 프레임 무깜빡임 전환!
                  defineNonEnumProp(gs, '_liveAssetHash', syncKnownHash);
                  defineNonEnumProp(gs, '_liveAssetIsVecPdf', Boolean(syncVecHash));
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
                    (async () => {
                      let uploadedHash = '';
                      let uploadedIsVec = false;
                      if (normStampCrop) {
                        uploadedHash = await this._prepareAndUploadHostLivePdfPageVector(normStampCrop.pdfDocUid, normStampCrop.pageNum);
                        if (uploadedHash) uploadedIsVec = true;
                      }
                      if (!uploadedHash) {
                        uploadedHash = await this._prepareAndUploadHostLiveAsset(stampSrc);
                      }
                      return { uploadedHash, uploadedIsVec };
                    })().then(({ uploadedHash, uploadedIsVec }) => {
                      if (!st.graphStamp) return;
                      defineNonEnumProp(st.graphStamp, '_liveUploadInFlight', false);
                      if (uploadedHash) {
                        defineNonEnumProp(st.graphStamp, '_liveAssetHash', uploadedHash);
                        defineNonEnumProp(st.graphStamp, '_liveAssetIsVecPdf', uploadedIsVec);
                        defineNonEnumProp(st.graphStamp, '_liveAssetSourceUrl', targetSrcUrl);
                        if (
                          this.isLiveBroadcasting &&
                          this._liveRoomRef &&
                          (this._liveViewerCount || 0) > 0 &&
                          !this._hostInScreenAnnotatePause &&
                          !this._hostFullSnapshotInFlight &&
                          !this._isHostActivelyTransformingMainLassoWithMatrix() &&
                          !this._isHostActivelyTransformingMinorInks()
                        ) {
                          const curAct = this._detectHostActiveUncommittedStroke();
                          this._syncHostCommittedInksIncremental(curAct, this._getHostLiveClockMs());
                        }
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
            const isNewBucketEntry = !prevSigMap.has(key);
            if (isNewBucketEntry || prevSigMap.get(key) !== revSig) {
              if (isNewBucketEntry) {
                if (hadPrevCommittedKey) {
                  defineNonEnumProp(st, '_liveT0', hostNowMs);
                  defineNonEnumProp(st, '_liveLastStampMs', hostNowMs);
                  defineNonEnumProp(st, '_liveInstantSpawn', true);
                } else if (typeof st._liveT0 === 'number') {
                  defineNonEnumProp(st, '_liveInstantSpawn', false);
                  this._stampHostStrokePointsTimeline(st, hostNowMs);
                } else {
                  const originPerf = this._hostClockOriginPerfMs || 0;
                  const ptTimes = Array.isArray(st._ptTimes) ? st._ptTimes : null;
                  const firstHwRel = (ptTimes && ptTimes.length > 0 && typeof ptTimes[0] === 'number' && Number.isFinite(ptTimes[0]))
                    ? Math.round(ptTimes[0] - originPerf)
                    : null;
                  const isFreshPenTap = Boolean(
                    !st.isProblemStamp &&
                    !st.isGraphStamp &&
                    (
                      typeof st._liveLastStampMs === 'number' ||
                      typeof st._liveShapeSnapAt === 'number' ||
                      (firstHwRel !== null && firstHwRel >= Math.max(-30, hostNowMs - 1200) && firstHwRel <= hostNowMs + 60)
                    )
                  );
                  if (isFreshPenTap) {
                    defineNonEnumProp(st, '_liveInstantSpawn', false);
                    this._stampHostStrokePointsTimeline(st, hostNowMs);
                  } else {
                    defineNonEnumProp(st, '_liveT0', hostNowMs);
                    defineNonEnumProp(st, '_liveLastStampMs', hostNowMs);
                    defineNonEnumProp(st, '_liveInstantSpawn', true);
                  }
                }
              } else if (typeof st._liveT0 === 'number' && !st._liveInstantSpawn) {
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

      this._flushHostLiveActiveStrokeAndCursorTracks(activeInfo, hostNowMs, cadence);

      // Track B: 그래프 극점 · 곡선 이동 · 카드 · 미니리모컨 · 올가미 · 도넛 팔레트 · 시각화 모달 델타 (Dirty 신호 기반 + 연속 모션/480ms 안전망)
      const isBusyDrawing = !this.isQuickDonutPaletteOpen && Boolean(this.isDrawingInk || this._isDrawingCardInk || this.currentMainLaserStroke);
      if (!isBusyDrawing) {
        const isContinuousHostMotion = Boolean(
          this.draggedHandleIdx !== null ||
          this.isDraggingCurve ||
          this.activePwDragIdx !== null ||
          this.isPanning ||
          this.isBoardPanning ||
          this._isZoomAnimating ||
          this._pinchState ||
          this.isGraphSnapDragging ||
          this.isPdfToGraphCropDragging ||
          this._isDraggingOrResizingAnyCard ||
          this._isInteractingWithPipCard ||
          this.isDrawingSticker ||
          this._activeCardStickerDraft ||
          this.isLassoSelecting ||
          this.isDraggingLassoSelection ||
          this.isResizingLassoSelection ||
          this.isRotatingLassoSelection ||
          this._lassoFlipAnim ||
          this.isDraggingTextLabel ||
          this.isQuickDonutPaletteOpen ||
          this._lastLiveCompletedLassoEndOp ||
          (typeof this._isToolkitActivelyAnimatingOrDragging === 'function' && this._isToolkitActivelyAnimatingOrDragging())
        );
        const safetyPollDue = (hostNowMs - (this._hostLastSafetyKfPollAtMs || 0) >= 480);
        const shouldSampleKf = Boolean(this._hostKfDirty || isContinuousHostMotion || safetyPollDue);
        const effKfInterval = this._hostKfForceFlush ? Math.min(28, cadence.dynKfMs) : cadence.dynKfMs;
        if (shouldSampleKf && (hostNowMs - this._hostLastSentDynKfAtMs >= effKfInterval)) {
          this._hostKfDirty = false;
          this._hostKfForceFlush = false;
          this._hostLastSafetyKfPollAtMs = hostNowMs;
          this._hostLastSentDynKfAtMs = hostNowMs;
          this._sampleAndPushHostDynKeyframeDelta(idInfo.slideUid, hostNowMs);
        }
      }
    }

    _flushHostLiveActiveStrokeAndCursorTracks(activeInfo, hostNowMs, cadence) {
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
        const nextJson = this._serializeHostKfFieldForDiff(k, val);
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
      if (cumPatchKeys.length > 0) {
        dynPayload.patch = { ...dirtyState.patch };
        // 🛡️ [시각화 도구 모달 자가 치유(Self-Healing) 동반 패킹]:
        // 첫 오픈 패킷이 극단적 순단으로 유실되더라도 모달 내부 호버·조작 패킷(toolkitStatic/toolkitDyn)에
        // 활성 toolkitModalId(~20B) 및 경량 staticState를 동봉하여 0.03초 내 창과 블록/도형을 즉시 자동 복구!
        if (
          cleanKf.toolkitModalId &&
          typeof cleanKf.toolkitModalId === 'string' &&
          (dynPayload.patch.toolkitStatic !== undefined || dynPayload.patch.toolkitDyn !== undefined)
        ) {
          if (dynPayload.patch.toolkitModalId === undefined) {
            dynPayload.patch.toolkitModalId = cleanKf.toolkitModalId;
          }
          if (
            dynPayload.patch.toolkitStatic === undefined &&
            cleanKf.toolkitStatic &&
            typeof cleanKf.toolkitStatic === 'object'
          ) {
            const cachedStJson = this._hostBaseKfFieldJson.get('toolkitStatic') || '';
            if (cachedStJson.length > 0 && cachedStJson.length <= 1400) {
              dynPayload.patch.toolkitStatic = cleanKf.toolkitStatic;
            }
          }
        }
      }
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
        const commitNowMs = this._getHostLiveClockMs();
        kfUpdates['snapshot/seq'] = ++this._hostSnapshotSeq;
        kfUpdates['snapshot/ht'] = commitNowMs;
        kfUpdates['snapshot/kfHt'] = commitNowMs;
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
      const isPenInAir = (!this._studentActiveLiveStrokes || this._studentActiveLiveStrokes.size === 0);
      const hasFutureMotion = Boolean(
        this._studentClockInitialized &&
        (this._studentMaxPlayoutTargetMs || 0) > (this._studentLastPlayClockMs || 0) + 20
      );
      const isFastPacketAheadOnIdleBoard = (
        isPenInAir &&
        !hasFutureMotion &&
        (sampleOffset - this._studentClockOffsetMs) > 90
      );
      const isIdleRestart = (
        (idleGap > 1100 && isPenInAir && !hasFutureMotion) ||
        isFastPacketAheadOnIdleBoard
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
      if (isPenInAir && !hasFutureMotion && Math.abs(targetDiff) > 24) {
        this._studentClockOffsetMs += targetDiff * 0.35;
      }

      this._studentLastPacketPerfMs = pNow;
    }

    _getStudentEstimatedHostNowMs() {
      if (!this._studentClockInitialized) return 0;
      const pNow = nowPerfMs();
      const off = (typeof this._studentTargetOffsetMs === 'number')
        ? this._studentTargetOffsetMs
        : this._studentClockOffsetMs;
      return Math.max(0, Math.round(pNow + off));
    }

    _bumpStudentPlayoutHorizon(targetHostMs) {
      if (typeof targetHostMs === 'number' && Number.isFinite(targetHostMs)) {
        if (targetHostMs > (this._studentMaxPlayoutTargetMs || 0)) {
          this._studentMaxPlayoutTargetMs = targetHostMs;
        }
      }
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
      this._isAudioReplayActive = true;
      this.audioReplayViewMode = 'video';
      this._studentLiveRoomId = cleanRoomId;
      this._studentLiveEnded = false;
      this._studentLiveEntryGateHandled = false;
      this._studentNativeFsRejected = false;
      this._studentPhoneInitiatedNativeFs = false;
      this._studentExternalHandoffPauseUntilMs = 0;
      this._studentLiveSessionId = `vw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.add('audio-replay-active', 'student-live-viewer-mode');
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
      this._studentLivePresenceRoomRef = presenceRoomRef;
      this._studentLiveMaxViewers = maxViewers;

      const claimedSlot = await this._claimStudentLivePresenceSlot(presenceRoomRef, maxViewers);
      if (claimedSlot < 0) {
        this._isAudioReplayActive = false;
        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.remove('audio-replay-active');
        }
        this._showStudentLiveStatusOverlay(
          'full',
          `현재 실시간 화면 공유 시청 인원(${maxViewers}명)이 가득 찼습니다.`,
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

      let subscriptionsAttached = false;
      const attachSubsOnce = () => {
        if (subscriptionsAttached || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        subscriptionsAttached = true;
        this._attachStudentLiveRealtimeSubscriptions(rtdb, roomRef, presenceRoomRef, maxViewers);
      };

      await this._fetchAndApplyStudentFullSnapshot(roomRef, () => {
        attachSubsOnce();
      });
      attachSubsOnce();
      if (
        this._isStudentLiveViewerActive &&
        !this._studentLiveEnded &&
        !this._studentApplyingFullSnapToken &&
        this._studentLiveLatestRemoteSeq > this._studentLiveAppliedSnapshotSeq
      ) {
        await this._fetchAndApplyStudentFullSnapshot(roomRef);
      }
      this._maybeShowStudentLiveEntryGateOnce();
      this._syncStudentLivePhoneFullscreenUI();
      this._releaseSharedViewerBootVeilSafe();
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
        if (this._studentExternalHandoffPauseUntilMs > Date.now()) return;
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
      this._ensureStudentAllCardCanvasesHiDpi();
      if (this.audioSyncData && typeof this._renderAudioReplayAtCurrentTime === 'function') {
        this._lastAppliedAudioStateObj = null;
        this._renderAudioReplayAtCurrentTime();
        this._ensureStudentAllCardCanvasesHiDpi();
      } else {
        if (typeof this.syncProblemCardRectFromWidget === 'function') this.syncProblemCardRectFromWidget();
        if (typeof this.syncGraphCardRectFromWidget === 'function') this.syncGraphCardRectFromWidget();
        if (typeof this.render === 'function') this.render();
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
        this._studentExternalHandoffPauseUntilMs = 0;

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
          this._syncStudentLivePhoneFullscreenUI();
          this._scheduleStudentLiveViewportSettle();
        };
        window.addEventListener('orientationchange', this._studentLiveOrientationBound);
      }

      if (!this._studentLiveResizeBound) {
        this._studentLiveResizeBound = () => {
          this._syncStudentLivePhoneFullscreenUI();
        };
        window.addEventListener('resize', this._studentLiveResizeBound);
      }

      if (!this._studentLiveFullscreenBound) {
        this._studentLiveFullscreenBound = () => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
          this._syncStudentLivePhoneFullscreenUI();
          this._requestStudentLiveWakeLock();
          this._scheduleStudentLiveViewportSettle();
        };
        document.addEventListener('fullscreenchange', this._studentLiveFullscreenBound);
        document.addEventListener('webkitfullscreenchange', this._studentLiveFullscreenBound);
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
          if (typeof document !== 'undefined' && document.body && document.body.classList.contains('live-student-entry-gate-active')) {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              this._dismissStudentLiveEntryGate();
            }
            return;
          }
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

      this._registerStudentRtdbListener(roomRef.child('snapshot/seq'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const sVal = Number(snap && snap.val());
        if (!Number.isFinite(sVal) || sVal < 0) return;
        this._studentLiveLatestRemoteSeq = sVal;
        if (
          !this._studentApplyingFullSnapToken &&
          (typeof document === 'undefined' || !document.hidden) &&
          !this._studentLiveHadSocketDisconnect &&
          !this._studentLiveIsReconnecting
        ) {
          this._studentLiveAppliedSnapshotSeq = sVal;
        }
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/fullSyncSeq'), 'value', async (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const fSeq = Number(snap && snap.val());
        if (!Number.isFinite(fSeq) || fSeq <= 0 || fSeq === this._studentLiveAppliedFullSyncSeq) return;
        await this._fetchAndApplyStudentFullSnapshot(roomRef);
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/hiddenTools'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const list = ensureArrayFromRtdb(snap && snap.val());
        this._liveViewerHiddenTools = list;
        if (this.audioSyncData) {
          this.audioSyncData.hiddenTools = list;
        }
        if (typeof this.syncToolbarHiddenIconsDOM === 'function') {
          this.syncToolbarHiddenIconsDOM(true);
        }
      });

      this._registerStudentRtdbListener(roomRef.child('snapshot/cardAssetRefs'), 'value', async (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const refs = (snap && snap.exists())
          ? snap.val()
          : { prob: null, extraProbs: [], extraProbsCount: 0, graph: null, extraGraphs: [], extraGraphsCount: 0, pdfBoard: null };
        if (this._studentApplyingFullSnapToken) {
          this._enqueueStudentDeltaDuringFullSnap({ kind: 'card_assets', refs });
          return;
        }
        await this._applyStudentCardAssetRefsUpdate(refs);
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
        this._onStudentExtraCardsInksSnapshot(rawExtra);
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
            `현재 실시간 화면 공유 시청 인원(${effMaxViewers}명)이 가득 찼습니다.`,
            '빈 자리가 나면 링크를 다시 열어 입장할 수 있습니다.'
          );
          return;
        }
        await this._fetchAndApplyStudentFullSnapshot(roomRef);
        this._syncStudentLiveStageAfterViewportChange();
      } finally {
        this._studentLiveResyncInFlight = false;
        if (this._studentLiveResyncPending && this._isStudentLiveViewerActive && !this._studentLiveEnded) {
          this._studentLiveResyncPending = false;
          this._resyncStudentAfterReconnect(roomRef, presenceRoomRef, maxViewers).catch(() => { });
        }
      }
    }

    _pinStudentLivePdfDocUid(liveDocUid) {
      if (!liveDocUid) return;
      if (!this._tempPinnedPdfDocUids) {
        this._tempPinnedPdfDocUids = new Set();
      }
      this._tempPinnedPdfDocUids.add(liveDocUid);
      if (!this._studentMountedLivePdfUids) {
        this._studentMountedLivePdfUids = new Set();
      }
      this._studentMountedLivePdfUids.delete(liveDocUid);
      this._studentMountedLivePdfUids.add(liveDocUid);
    }

    _pruneStudentMountedLivePdfDocs() {
      if (!this._studentMountedLivePdfUids || this._studentMountedLivePdfUids.size <= LIVE_STUDENT_INACTIVE_VEC_PDF_KEEP) {
        return;
      }
      const activeUids = new Set();
      if (this.pdfPageBoardData && this.pdfPageBoardData.pdfDocUid) {
        activeUids.add(this.pdfPageBoardData.pdfDocUid);
      }
      if (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData && this._suspendedPdfBoardState.pdfPageBoardData.pdfDocUid) {
        activeUids.add(this._suspendedPdfBoardState.pdfPageBoardData.pdfDocUid);
      }
      if (this.problemCardData && this.problemCardData.pdfCropRef && this.problemCardData.pdfCropRef.pdfDocUid) {
        activeUids.add(this.problemCardData.pdfCropRef.pdfDocUid);
      }
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          const ref = c && (c.pdfCropRef || (c.el && c.el._pdfCropRef));
          if (ref && ref.pdfDocUid) activeUids.add(ref.pdfDocUid);
        }
      }
      const collectStrokeUids = (arr) => {
        if (!Array.isArray(arr)) return;
        for (let i = 0; i < arr.length; i++) {
          const st = arr[i];
          const ref = st && st.graphStamp && st.graphStamp.pdfCropRef;
          if (ref && ref.pdfDocUid) activeUids.add(ref.pdfDocUid);
        }
      };
      collectStrokeUids(this.inkStrokes);
      if (this.audioSyncData && Array.isArray(this.audioSyncData.erasedStrokes)) {
        collectStrokeUids(this.audioSyncData.erasedStrokes);
      }

      const inactiveList = [];
      for (const uid of this._studentMountedLivePdfUids) {
        if (!activeUids.has(uid)) inactiveList.push(uid);
      }
      const excess = inactiveList.length - LIVE_STUDENT_INACTIVE_VEC_PDF_KEEP;
      for (let i = 0; i < excess; i++) {
        const oldUid = inactiveList[i];
        this._studentMountedLivePdfUids.delete(oldUid);
        if (this._tempPinnedPdfDocUids) this._tempPinnedPdfDocUids.delete(oldUid);
        if (this._pdfBytesByDocUid) this._pdfBytesByDocUid.delete(oldUid);
        if (this._embeddedPdfDocs) {
          const doc = this._embeddedPdfDocs.get(oldUid);
          this._embeddedPdfDocs.delete(oldUid);
          if (doc && doc !== this.pdfDoc && typeof doc.destroy === 'function') {
            try { doc.destroy(); } catch (_) { }
          }
        }
      }
    }

    _cleanupAllStudentMountedLivePdfDocs() {
      if (!this._studentMountedLivePdfUids || this._studentMountedLivePdfUids.size === 0) return;
      for (const uid of Array.from(this._studentMountedLivePdfUids)) {
        if (this._tempPinnedPdfDocUids) this._tempPinnedPdfDocUids.delete(uid);
        if (this._pdfBytesByDocUid) this._pdfBytesByDocUid.delete(uid);
        if (this._embeddedPdfDocs) {
          const doc = this._embeddedPdfDocs.get(uid);
          this._embeddedPdfDocs.delete(uid);
          if (doc && doc !== this.pdfDoc && typeof doc.destroy === 'function') {
            try { doc.destroy(); } catch (_) { }
          }
        }
      }
      this._studentMountedLivePdfUids.clear();
    }

    async _ensureStudentMountedVectorPdfByHash(assetHash) {
      const cleanHash = String(assetHash || '').trim();
      if (!cleanHash || !this._isStudentLiveViewerActive || this._studentLiveEnded) return '';
      const liveDocUid = `livepdf_${cleanHash}`;
      this._pinStudentLivePdfDocUid(liveDocUid);
      if (typeof this._getLivePdfDocForUid === 'function' && this._getLivePdfDocForUid(liveDocUid)) {
        return liveDocUid;
      }
      const pdfDataUrl = await this._fetchStudentAssetByHash(cleanHash);
      if (
        !pdfDataUrl ||
        !pdfDataUrl.startsWith('data:application/pdf') ||
        typeof this._base64ToUint8ArrayFast !== 'function' ||
        typeof this._mountEmbeddedPdfBytes !== 'function'
      ) {
        return '';
      }
      const u8 = this._base64ToUint8ArrayFast(pdfDataUrl);
      if (!u8 || u8.byteLength < 64) return '';
      const mounted = await this._mountEmbeddedPdfBytes(liveDocUid, u8);
      if (mounted && mounted.numPages >= 1) {
        // 마운트 완료 후 중복 Base64 문자열 캐시는 즉시 비워 JS 힙 점유 절감
        this._studentLiveAssetCache.delete(cleanHash);
        return liveDocUid;
      }
      return '';
    }

    async _renderStudentVectorCropUrl(assetHash, normCrop, aspectHint = 0.65, displayCssW = 520) {
      if (!normCrop || typeof normCrop !== 'object') return null;
      const liveDocUid = await this._ensureStudentMountedVectorPdfByHash(assetHash);
      if (
        !liveDocUid ||
        typeof this._normalizePdfCropRef !== 'function' ||
        typeof this._ensureProblemCropBlobUrlFromRef !== 'function'
      ) {
        return null;
      }
      const cropRef = this._normalizePdfCropRef({
        pdfDocUid: liveDocUid,
        pageNum: 1,
        normCrop,
        aspect: Number(aspectHint) > 0 ? Number(aspectHint) : undefined
      });
      if (!cropRef) return null;
      const isIOS = (typeof this.isIOSOrIPad === 'function') && this.isIOSOrIPad();
      const stageSpec = (typeof this._calcCardTargetDisplayPxW === 'function')
        ? this._calcCardTargetDisplayPxW(null, Number(displayCssW) || 520)
        : null;
      const targetMinW = Math.max(
        isIOS ? 1560 : 1960,
        Math.round((Number(displayCssW) || 520) * (isIOS ? 2.6 : 3.2)),
        (stageSpec && stageSpec.pxW > 0) ? stageSpec.pxW : 0
      );
      const res = await this._ensureProblemCropBlobUrlFromRef(cropRef, { targetMinWidthPx: targetMinW });
      if (!res || !res.blobUrl) return null;
      return {
        blobUrl: res.blobUrl,
        cropRef,
        aspect: (res.aspect > 0) ? res.aspect : (Number(aspectHint) || 0.65),
        img: res.img || null
      };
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
          const roomRef = this._studentLiveRoomRef;
          if (!roomRef) return '';
          const snap = await roomRef.child('assets').child(cleanHash).once('value');
          const rawVal = (snap && snap.exists() && typeof snap.val() === 'string') ? snap.val() : '';
          if (!rawVal) return '';
          let url = rawVal;
          if (rawVal.startsWith(LIVE_ASSET_CHUNK_PREFIX)) {
            const chunkCount = parseInt(rawVal.slice(LIVE_ASSET_CHUNK_PREFIX.length), 10);
            if (!(chunkCount >= 2 && chunkCount <= 6)) return '';
            const partSnaps = await Promise.all(
              Array.from({ length: chunkCount }, (_, idx) => roomRef.child('assets').child(`${cleanHash}_${idx}`).once('value'))
            );
            const parts = new Array(chunkCount);
            for (let i = 0; i < chunkCount; i++) {
              const ps = partSnaps[i];
              const pv = (ps && ps.exists() && typeof ps.val() === 'string') ? ps.val() : '';
              if (!pv) return '';
              parts[i] = pv;
            }
            url = parts.join('');
          }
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
        const curPbd = this.pdfPageBoardData || (this._suspendedPdfBoardState && this._suspendedPdfBoardState.pdfPageBoardData) || null;
        if (curPbd && curPbd._liveAssetHash === pbRef.assetHash) {
          if (curPbd.pdfDocUid) this._pinStudentLivePdfDocUid(curPbd.pdfDocUid);
        } else {
          let liveVecDocUid = '';
          let pdfUrl = '';
          if (pbRef.isVectorPdf) {
            liveVecDocUid = await this._ensureStudentMountedVectorPdfByHash(pbRef.assetHash);
          }
          if (!liveVecDocUid) {
            pdfUrl = await this._fetchStudentAssetByHash(pbRef.assetHash);
          }
          if ((liveVecDocUid || pdfUrl) && this._isStudentLiveViewerActive) {
            const layout = (kf && kf.pdfBoardLayout) || {};
            const nextPbd = {
              pageNum: Number(pbRef.pageNum) || 1,
              pdfDocUid: liveVecDocUid || '',
              pdfSourcePageNum: liveVecDocUid ? 1 : (Number(pbRef.pageNum) || 1),
              dataUrl: pdfUrl || '',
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
        let pUrl = '';
        let pCropRef = null;
        let pAspect = Number(pRef.aspect) || 0.65;
        if (pRef.isVectorPdf && pRef.normCrop) {
          const vecRes = await this._renderStudentVectorCropUrl(
            pRef.assetHash,
            pRef.normCrop,
            pAspect,
            parseFloat(pWidget.style.width) || 520
          );
          if (vecRes) {
            pUrl = vecRes.blobUrl;
            pCropRef = vecRes.cropRef;
            if (vecRes.aspect > 0) pAspect = vecRes.aspect;
          }
        }
        if (!pUrl && !pRef.isVectorPdf) {
          pUrl = await this._fetchStudentAssetByHash(pRef.assetHash);
        }
        if (pUrl && this._isStudentLiveViewerActive) {
          this.problemCardUid = pRef.uid || 'prob_primary';
          pWidget._cardUid = this.problemCardUid;
          this.problemCardData = {
            imgUrl: pUrl,
            pageNum: Number(pRef.pageNum) || 1,
            pdfCropRef: pCropRef
          };
          this.problemCardAspect = pAspect;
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
          let epUrl = '';
          let epCropRef = null;
          if (ep.assetHash) {
            if (ep.isVectorPdf && ep.normCrop) {
              const epVecRes = await this._renderStudentVectorCropUrl(
                ep.assetHash,
                ep.normCrop,
                ep.aspect,
                Number(ep.cardW) || 480
              );
              if (epVecRes) {
                epUrl = epVecRes.blobUrl;
                epCropRef = epVecRes.cropRef;
              }
            } else {
              epUrl = await this._fetchStudentAssetByHash(ep.assetHash);
            }
          }
          if (existingMap.has(ep.uid)) {
            const ex = existingMap.get(ep.uid);
            ex.pdfCropRef = epCropRef;
            if (ex.el) ex.el._pdfCropRef = epCropRef;
            if (epUrl) {
              const imgEl = ex.el && ex.el.querySelector('.problem-card-img');
              if (imgEl && imgEl.getAttribute('src') !== epUrl) {
                imgEl.onload = () => {
                  this._whiteCardRectsCacheSig = null;
                  if (typeof this.requestRender === 'function') this.requestRender();
                };
                imgEl.src = epUrl;
              }
            }
            nextArr.push(ex);
          } else {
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
                pdfCropRef: epCropRef,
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

      this._pruneStudentMountedLivePdfDocs();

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
      const hasExplicitExtraGraphCount = (typeof cardAssetRefs.extraGraphsCount === 'number' && Number.isFinite(cardAssetRefs.extraGraphsCount));
      const kfExtraGStates = (kf && Array.isArray(kf.extraGraphStates)) ? kf.extraGraphStates : [];
      const mergedExtraGSpecs = (extraGraphRefs.length > 0 || hasExplicitExtraGraphCount)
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

    _hydrateStrokePointTupleFromRtdb(tp, isCard, baseT0 = 0, hasTimeline = false) {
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
            if (hasTimeline && typeof tp[5] === 'number') {
              ptObj.t = baseT0 + Math.max(0, Math.round(Number(tp[5]) || 0));
            }
          } else if (tp.length === 5) {
            ptObj.mx = Number(tp[3]) || 0;
            ptObj.my = Number(tp[4]) || 0;
          } else if (tp.length === 4 && hasTimeline && typeof tp[3] === 'number') {
            ptObj.t = baseT0 + Math.max(0, Math.round(Number(tp[3]) || 0));
          }
          return ptObj;
        }
        const ptMain = {
          x: Number(tp[0]) || 0,
          y: Number(tp[1]) || 0,
          p: typeof tp[2] === 'number' ? tp[2] : 0.5
        };
        if (hasTimeline && tp.length >= 4 && typeof tp[3] === 'number') {
          ptMain.t = baseT0 + Math.max(0, Math.round(Number(tp[3]) || 0));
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

    _hydrateDeserializedStrokeFromRtdb(raw, forceIsCard = null, options = null) {
      if (!raw || typeof raw !== 'object') return null;
      const isCard = (typeof forceIsCard === 'boolean') ? forceIsCard : Boolean(raw.isCard);
      const forcePreExisting = Boolean(options && options.preExisting);
      const hasTimeline = !forcePreExisting && (
        (typeof raw.t0 === 'number' && Number.isFinite(raw.t0)) ||
        (typeof raw.t === 'number' && Number.isFinite(raw.t))
      );
      const baseT0 = hasTimeline
        ? (typeof raw.t0 === 'number' && Number.isFinite(raw.t0) ? raw.t0 : Number(raw.t) || 0)
        : 0;
      const rawEndCandidate = (typeof raw.tEnd === 'number' && Number.isFinite(raw.tEnd))
        ? raw.tEnd
        : ((typeof raw.t === 'number' && Number.isFinite(raw.t)) ? raw.t : baseT0);
      const resolvedTEnd = hasTimeline ? Math.max(baseT0, rawEndCandidate) : 0;

      const rawPts = ensureArrayFromRtdb(raw.pts);
      const points = [];
      for (let i = 0; i < rawPts.length; i++) {
        const pt = this._hydrateStrokePointTupleFromRtdb(rawPts[i], isCard, baseT0, hasTimeline);
        if (pt) points.push(pt);
      }

      if (hasTimeline && points.length > 0) {
        let prevPtT = baseT0;
        for (let i = 0; i < points.length; i++) {
          const p = points[i];
          if (typeof p.t === 'number' && Number.isFinite(p.t)) {
            p.t = Math.max(prevPtT, p.t);
            prevPtT = p.t;
          } else {
            const est = points.length <= 1
              ? baseT0
              : Math.round(baseT0 + ((resolvedTEnd - baseT0) * i) / (points.length - 1));
            p.t = Math.max(prevPtT, est);
            prevPtT = p.t;
          }
        }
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

      if (forcePreExisting || !hasTimeline) {
        st.preExisting = true;
      } else {
        st.tStart = baseT0;
        const lastPtT = (points.length > 0 && typeof points[points.length - 1].t === 'number')
          ? points[points.length - 1].t
          : baseT0;
        st.tEnd = Math.max(resolvedTEnd, lastPtT);
        if (raw.instantSpawn) {
          st._duplicatedInAudio = true;
          st.tAppeared = baseT0;
        }
      }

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

        if (hasTimeline) {
          if (typeof raw.shapeSnapDt === 'number') {
            st.shapeSnapAt = baseT0 + Math.max(0, Math.round(raw.shapeSnapDt));
          } else if (raw._isShiftLine || raw._isQuickShapeStroke || raw._instantShapeType) {
            st.shapeSnapAt = baseT0;
          } else {
            st.shapeSnapAt = st.tEnd;
          }
          if (typeof raw.arcLineEndDt === 'number') {
            st.arcLineEndAt = baseT0 + Math.max(0, Math.round(raw.arcLineEndDt));
          }
          if (typeof raw.arcEditStartDt === 'number') {
            st.arcEditStartAt = baseT0 + Math.max(0, Math.round(raw.arcEditStartDt));
          }
        }

        if (isCard && raw.cardShape) {
          st.cardShape = JSON.parse(JSON.stringify(raw.cardShape));
          if (points.length === 0 && typeof this._buildNormalizedPointsFromCardShape === 'function') {
            st.points = this._buildNormalizedPointsFromCardShape(st.cardShape, undefined, undefined, st.shapePressure);
          }
        } else if (!isCard && raw.shape) {
          const shapeClone = JSON.parse(JSON.stringify(raw.shape));
          if (shapeClone && typeof shapeClone === 'object') {
            if (shapeClone.endTrack !== undefined) {
              const rawEt = ensureArrayFromRtdb(shapeClone.endTrack);
              shapeClone.endTrack = rawEt.map((ep) => {
                if (!ep || typeof ep !== 'object') return null;
                const tVal = (typeof ep.t === 'number')
                  ? ep.t
                  : (baseT0 + Math.max(0, Math.round(Number(ep.dt) || 0)));
                const item = { t: tVal, x: Number(ep.x) || 0, y: Number(ep.y) || 0 };
                if (ep.q) item.q = String(ep.q);
                if (ep.m) item.m = Number(ep.m) || 0;
                return item;
              }).filter(Boolean);
              if (hasTimeline && typeof raw.shapeSnapDt !== 'number' && shapeClone.endTrack.length > 0 && shapeClone.endTrack[0].q) {
                st.shapeSnapAt = baseT0;
              }
            }
            if (shapeClone.arcTrack !== undefined) {
              const rawAt = ensureArrayFromRtdb(shapeClone.arcTrack);
              shapeClone.arcTrack = rawAt.map((ap) => {
                if (!ap || typeof ap !== 'object') return null;
                const tVal = (typeof ap.t === 'number')
                  ? ap.t
                  : (baseT0 + Math.max(0, Math.round(Number(ap.dt) || 0)));
                const itemA = { t: tVal, x: Number(ap.x) || 0, y: Number(ap.y) || 0 };
                if (ap.a) itemA.a = 1;
                return itemA;
              }).filter(Boolean);
            }
          }
          st.shape = shapeClone;
        }
      }

      if (!isCard && (raw.isProblemStamp || raw.isGraphStamp) && raw.graphStamp) {
        st.isProblemStamp = Boolean(raw.isProblemStamp);
        st.isGraphStamp = Boolean(raw.isGraphStamp || raw.isProblemStamp);
        const gs = JSON.parse(JSON.stringify(raw.graphStamp));
        if (typeof gs.dataUrl === 'string' && gs.dataUrl.startsWith('blob:')) {
          gs.dataUrl = '';
        }
        if (gs.snap && typeof gs.snap === 'object') {
          gs.snap = this._normalizePipSnapFromRtdb(gs.snap);
        }
        gs.cardStrokes = this._normalizeCardStrokesFromRtdb(gs.cardStrokes);

        const invalidateStudentStampReplayBake = () => {
          if (this._replayInkBakeMap && typeof this._replayInkBakeMap === 'object') {
            Object.keys(this._replayInkBakeMap).forEach((slot) => {
              const entry = this._replayInkBakeMap[slot];
              if (entry && typeof entry === 'object') {
                entry.count = 0;
                entry.rollHash = 0;
              }
            });
          }
          if (typeof this._invalidateInkOverview === 'function') {
            this._invalidateInkOverview();
          }
          this._inkBakeDirty = true;
          this._studentNeedsImmediateRender = true;
          this._ensureStudentLiveViewerRaf();
        };

        if (gs.isVectorPdf && gs.assetHash && gs.pdfCropRef && gs.pdfCropRef.normCrop) {
          const liveDocUid = `livepdf_${gs.assetHash}`;
          this._pinStudentLivePdfDocUid(liveDocUid);
          const normStampRef = (typeof this._normalizePdfCropRef === 'function')
            ? this._normalizePdfCropRef({
              pdfDocUid: liveDocUid,
              pageNum: 1,
              normCrop: gs.pdfCropRef.normCrop,
              aspect: gs.pdfCropRef.aspect
            })
            : null;
          gs.pdfCropRef = normStampRef;
          const baseCropKey = (normStampRef && typeof this._getCropRefCacheKey === 'function')
            ? this._getCropRefCacheKey(normStampRef)
            : '';
          const syncCropHit = (baseCropKey && this._cropBlobUrlCache)
            ? this._cropBlobUrlCache.get(baseCropKey)
            : null;
          if (syncCropHit && syncCropHit.blobUrl && (typeof this._isLiveCropBlobUrl !== 'function' || this._isLiveCropBlobUrl(syncCropHit.blobUrl))) {
            // 직전 문제 카드에서 이미 렌더링된 벡터 크롭 캐시 0ms 동기 승계 -> 도장 전환 깜빡임 0%
            gs.dataUrl = syncCropHit.blobUrl;
          }
          if (normStampRef) {
            this._renderStudentVectorCropUrl(
              gs.assetHash,
              normStampRef.normCrop,
              normStampRef.aspect,
              Number(gs.logicalW) || 520
            ).then((vecRes) => {
              if (vecRes && vecRes.blobUrl && st.graphStamp && this._isStudentLiveViewerActive && !this._studentLiveEnded) {
                const urlChanged = (st.graphStamp.dataUrl !== vecRes.blobUrl);
                st.graphStamp.dataUrl = vecRes.blobUrl;
                if (!st._stampCache && vecRes.img && typeof document !== 'undefined') {
                  defineNonEnumProp(st, '_stampCache', {
                    canvas: document.createElement('canvas'),
                    key: '',
                    img: vecRes.img,
                    imgUrl: vecRes.blobUrl
                  });
                } else if (st._stampCache && (urlChanged || !st._stampCache.img)) {
                  st._stampCache.key = '';
                  st._stampCache.img = vecRes.img || null;
                  st._stampCache.imgUrl = vecRes.img ? vecRes.blobUrl : '';
                }
                invalidateStudentStampReplayBake();
              }
            }).catch(() => { });
          }
        } else {
          delete gs.isVectorPdf;
          delete gs.pdfCropRef;
          if (gs.assetHash) {
            const cachedUrl = this._studentLiveAssetCache.get(gs.assetHash);
            if (cachedUrl) {
              gs.dataUrl = cachedUrl;
            } else {
              this._fetchStudentAssetByHash(gs.assetHash).then((url) => {
                if (url && st.graphStamp && this._isStudentLiveViewerActive && !this._studentLiveEnded) {
                  st.graphStamp.dataUrl = url;
                  if (typeof Image !== 'undefined') {
                    const decImg = new Image();
                    decImg.onload = () => {
                      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !st.graphStamp) return;
                      if (!st._stampCache && typeof document !== 'undefined') {
                        defineNonEnumProp(st, '_stampCache', {
                          canvas: document.createElement('canvas'),
                          key: '',
                          img: decImg,
                          imgUrl: url
                        });
                      } else if (st._stampCache) {
                        st._stampCache.key = '';
                        st._stampCache.img = decImg;
                        st._stampCache.imgUrl = url;
                      }
                      invalidateStudentStampReplayBake();
                    };
                    decImg.src = url;
                  }
                  if (st._stampCache) {
                    st._stampCache.key = '';
                    st._stampCache.img = null;
                    st._stampCache.imgUrl = '';
                  }
                  invalidateStudentStampReplayBake();
                }
              }).catch(() => { });
            }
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
        ['toolkitModalId', 'toolkitStatic', 'toolkitDyn', 'pwPopover', 'quickShapeMode', 'quickDonutPalette', 'timerWidgetState', 'unrenderedPopupKind', 'railAddTargetPop', 'snapDragRect', 'lassoState', 'stickerDraft', 'cardStickerDraft', 'dropLineHoverCandidate', 'pdfBoardLayout', 'probCardUid', 'graphCardUid', 'graphCardPipSnap'].forEach((nk) => {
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
        if (cl.endOp && typeof cl.endOp === 'object') {
          const eo = { ...cl.endOp };
          if (eo.initBBox !== undefined && eo.initBBox !== null) eo.initBBox = ensureArrayFromRtdb(eo.initBBox);
          if (eo.initSubBoxes !== undefined && eo.initSubBoxes !== null) eo.initSubBoxes = ensureArrayFromRtdb(eo.initSubBoxes).map((sb) => ensureArrayFromRtdb(sb));
          cl.endOp = eo;
        }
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

    // 🔍 [문제/그래프 카드 필기 캔버스 Retina Hi-DPI 완벽 보장]:
    //   - dynKf가 이미지 에셋보다 먼저 도착했을 때 #problemCardCanvas가 브라우저 기본 300×150 저해상도로 남던 레이스를 100% 원천 차단하고,
    //   - _isAudioReplayActive = true를 유지한 채 카드 버퍼 크기만 getCanvasDpr()로 정밀 동기화하여 미래 필기 깜빡임 0% 보장!
    _ensureStudentAllCardCanvasesHiDpi() {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded || typeof document === 'undefined') return;
      const baseCardDpr = (typeof this.getCanvasDpr === 'function') ? this.getCanvasDpr() : 2.0;
      const resolveCardTargetDpr = (el, w, h) => (
        (typeof this._getEffectiveCardRenderDpr === 'function')
          ? this._getEffectiveCardRenderDpr(el, w, h)
          : baseCardDpr
      );

      const pWidget = document.getElementById('problemCardWidget');
      const pCanvas = document.getElementById('problemCardCanvas');
      if (pWidget && pCanvas && this.problemCardData && pWidget.style.display !== 'none' && !pWidget.classList.contains('minimized')) {
        const effW = parseFloat(pWidget.style.width) || 520;
        const aspect = this.problemCardAspect || 0.72;
        const expectedH = Math.max(6, Math.round(Math.max(1, effW - 2) * aspect)) + 2;
        const targetProbDpr = resolveCardTargetDpr(pWidget, effW, expectedH);
        const needProbSync = Boolean(
          !(pCanvas._logicalW > 10) ||
          Math.abs((pCanvas._logicalW || 0) - effW) >= 0.5 ||
          Math.abs((pCanvas._logicalH || 0) - expectedH) >= 0.5 ||
          Math.abs((pCanvas._renderDpr || 0) - targetProbDpr) >= 0.03
        );
        if (needProbSync && typeof this.syncProblemCardRectFromWidget === 'function') {
          if (!(typeof pWidget._settledZoomBoost === 'number' && pWidget._settledZoomBoost > 0.2)) {
            pWidget._settledZoomBoost = 1.0;
          }
          this.syncProblemCardRectFromWidget();
        }
      }

      const gWidget = document.getElementById('graphCardWidget');
      const gCanvas = document.getElementById('graphCardCanvas');
      if (gWidget && gCanvas && this.graphCardData && gWidget.style.display !== 'none' && !gWidget.classList.contains('minimized')) {
        const effGW = parseFloat(gWidget.style.width) || 400;
        const expectedGH = Math.round(effGW * (this.graphCardAspect || 0.85));
        const targetGraphDpr = resolveCardTargetDpr(gWidget, effGW, expectedGH);
        const needGraphSync = Boolean(
          !(gCanvas._logicalW > 10) ||
          Math.abs((gCanvas._logicalW || 0) - effGW) >= 0.5 ||
          Math.abs((gCanvas._logicalH || 0) - expectedGH) >= 0.5 ||
          Math.abs((gCanvas._renderDpr || 0) - targetGraphDpr) >= 0.03
        );
        if (needGraphSync && typeof this.syncGraphCardRectFromWidget === 'function') {
          if (!(typeof gWidget._settledZoomBoost === 'number' && gWidget._settledZoomBoost > 0.2)) {
            gWidget._settledZoomBoost = 1.0;
          }
          this.syncGraphCardRectFromWidget();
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
          const cw = parseFloat(el.style.width) || 400;
          const ch = parseFloat(bodyEl.style.height) || 300;
          const targetExtraDpr = resolveCardTargetDpr(el, cw, ch);
          const needExtraSync = Boolean(
            !(cvs._logicalW > 10) ||
            (cw >= 10 && Math.abs((cvs._logicalW || 0) - cw) >= 0.5) ||
            (ch >= 10 && Math.abs((cvs._logicalH || 0) - ch) >= 0.5) ||
            Math.abs((cvs._renderDpr || 0) - targetExtraDpr) >= 0.03
          );
          if (needExtraSync) {
            if (!(typeof el._settledZoomBoost === 'number' && el._settledZoomBoost > 0.2)) {
              el._settledZoomBoost = 1.0;
            }
            cvs._needsSizeSync = true;
            if (typeof el._renderCardInkCanvas === 'function') {
              el._renderCardInkCanvas();
            }
          }
        }
      };
      syncExtraList(this.extraProblemCards);
      syncExtraList(this.extraGraphCards);
    }

    _syncStudentStageAndPdfMetaFromKf(kf) {
      if (!kf || typeof kf !== 'object') return;
      if (typeof kf.stageW === 'number' && kf.stageW >= 320 && typeof kf.stageH === 'number' && kf.stageH >= 240) {
        const nextW = Math.round(kf.stageW);
        const nextH = Math.round(kf.stageH);
        if (!this._liveViewerStageSize || this._liveViewerStageSize.w !== nextW || this._liveViewerStageSize.h !== nextH) {
          this._liveViewerStageSize = { w: nextW, h: nextH };
          if (this.audioSyncData) {
            this.audioSyncData.stageW = nextW;
            this.audioSyncData.stageH = nextH;
          }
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
    }

    _resolveStudentCardAudioKeyForBucket(bucketName) {
      if (bucketName === 'prob') {
        const pEl = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
        return (pEl && typeof this.getAudioCardKey === 'function' ? this.getAudioCardKey(pEl) : null) || this.problemCardUid || 'problem_main';
      }
      if (bucketName === 'graph') {
        const gEl = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
        return (gEl && typeof this.getAudioCardKey === 'function' ? this.getAudioCardKey(gEl) : null) || this.graphCardUid || 'graph_main';
      }
      const entry = this._findStudentCardEntryByTarget(bucketName);
      if (entry && entry.el && typeof this.getAudioCardKey === 'function') {
        return this.getAudioCardKey(entry.el) || bucketName;
      }
      return String(bucketName || '');
    }

    _findStudentCardEntryByTarget(target) {
      if (target === 'prob') {
        const el = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
        return el ? { kind: 'prob', el, strokesArr: this.problemInkStrokes } : null;
      }
      if (target === 'graph') {
        const el = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
        return el ? { kind: 'graph', el, strokesArr: this.graphInkStrokes } : null;
      }
      const cleanSafe = sanitizeRtdbChildKey(target);
      const searchExtra = (cards) => {
        if (!Array.isArray(cards)) return null;
        for (let i = 0; i < cards.length; i++) {
          const c = cards[i];
          const uid = c && (c.cardUid || (c.el && c.el._cardUid));
          if (uid && (uid === target || sanitizeRtdbChildKey(uid) === cleanSafe) && c.el) {
            if (!Array.isArray(c.el._cardInkStrokes)) c.el._cardInkStrokes = [];
            return {
              kind: 'extra',
              cardObj: c,
              uid,
              el: c.el,
              strokesArr: c.el._cardInkStrokes
            };
          }
        }
        return null;
      };
      return searchExtra(this.extraProblemCards) || searchExtra(this.extraGraphCards);
    }

    _collectActiveLiveStrokesForTarget(target) {
      if (!this._studentActiveLiveStrokes || this._studentActiveLiveStrokes.size === 0) return [];
      const cleanSafe = sanitizeRtdbChildKey(target);
      const out = [];
      for (const entry of this._studentActiveLiveStrokes.values()) {
        if (!entry || !entry.stroke) continue;
        if (entry.target === target || (target !== 'main' && sanitizeRtdbChildKey(entry.target) === cleanSafe)) {
          out.push(entry.stroke);
        }
      }
      return out;
    }

    _rebuildStudentBucketStrokes(bucketName) {
      if (bucketName === 'main') {
        const map = this._studentHydratedBuckets.main;
        const keys = Array.from(map.keys()).sort();
        const nextMain = [];
        for (let i = 0; i < keys.length; i++) {
          const st = map.get(keys[i]);
          if (st) nextMain.push(st);
        }
        const activeList = this._collectActiveLiveStrokesForTarget('main');
        for (let i = 0; i < activeList.length; i++) {
          nextMain.push(activeList[i]);
        }
        this.inkStrokes = nextMain;
        this._inkBakeDirty = true;
        return;
      }

      if (bucketName === 'prob') {
        const map = this._studentHydratedBuckets.prob;
        const keys = Array.from(map.keys()).sort();
        const nextProb = [];
        for (let i = 0; i < keys.length; i++) {
          const st = map.get(keys[i]);
          if (st) nextProb.push(st);
        }
        const activeList = this._collectActiveLiveStrokesForTarget('prob');
        for (let i = 0; i < activeList.length; i++) {
          nextProb.push(activeList[i]);
        }
        this.problemInkStrokes = nextProb;
        return;
      }

      if (bucketName === 'graph') {
        const map = this._studentHydratedBuckets.graph;
        const keys = Array.from(map.keys()).sort();
        const nextGraph = [];
        for (let i = 0; i < keys.length; i++) {
          const st = map.get(keys[i]);
          if (st) nextGraph.push(st);
        }
        const activeList = this._collectActiveLiveStrokesForTarget('graph');
        for (let i = 0; i < activeList.length; i++) {
          nextGraph.push(activeList[i]);
        }
        this.graphInkStrokes = nextGraph;
        const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
        if (gWidget && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
          const gw = parseFloat(gWidget.style.width) || gWidget.offsetWidth || 360;
          const gh = Math.max(60, Math.round(gw * (this.graphCardAspect || 0.82)));
          this._reprojectPipCardInkFromMathCoords('primary', gw, gh);
        }
      }
    }

    _rebuildStudentExtraCardBuckets() {
      const applyList = (cards, isPipGraph) => {
        if (!Array.isArray(cards)) return;
        for (let cIdx = 0; cIdx < cards.length; cIdx++) {
          const c = cards[cIdx];
          if (!c || !c.el) continue;
          const rawUid = c.cardUid || c.el._cardUid || '';
          const safeUid = sanitizeRtdbChildKey(rawUid);
          const hydMap = this._studentHydratedBuckets.extraByUid.get(safeUid);
          const nextArr = [];
          if (hydMap) {
            const keys = Array.from(hydMap.keys()).sort();
            for (let i = 0; i < keys.length; i++) {
              const st = hydMap.get(keys[i]);
              if (st) nextArr.push(st);
            }
          }
          const activeList = this._collectActiveLiveStrokesForTarget(rawUid);
          for (let i = 0; i < activeList.length; i++) {
            nextArr.push(activeList[i]);
          }
          c.el._cardInkStrokes = nextArr;
          if (isPipGraph && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
            const cw = parseFloat(c.el.style.width) || c.el.offsetWidth || 360;
            const ch = Math.max(60, Math.round(cw * (c.aspect || 0.82)));
            this._reprojectPipCardInkFromMathCoords(c, cw, ch);
          }
        }
      };
      applyList(this.extraProblemCards, false);
      applyList(this.extraGraphCards, true);
    }

    _enqueueStudentDeltaDuringFullSnap(entry) {
      if (!this._studentApplyingFullSnapToken || !entry) return false;
      if (!Array.isArray(this._studentPendingDeltasDuringSnap)) {
        this._studentPendingDeltasDuringSnap = [];
      }
      if (this._studentPendingDeltasDuringSnap.length >= 256) {
        this._studentPendingDeltasDuringSnap.shift();
      }
      this._studentPendingDeltasDuringSnap.push(entry);
      return true;
    }

    async _applyStudentCardAssetRefsUpdate(refs) {
      if (!refs || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      try {
        await this._bindStudentSlideCardAssets(refs, this._studentLiveLatestTargetKf || this._currentAppliedAudioKeyframe);
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        this._rebuildStudentBucketStrokes('prob');
        this._rebuildStudentBucketStrokes('graph');
        this._rebuildStudentExtraCardBuckets();
        this._ensureStudentAllCardCanvasesHiDpi();
        this._lastAppliedAudioStateObj = null;
        this._studentNeedsImmediateRender = true;
        this._ensureStudentLiveViewerRaf();
      } catch (_) { }
    }

    async _fetchAndApplyStudentFullSnapshot(roomRef, onBeforeApply = null) {
      if (!roomRef || !this._isStudentLiveViewerActive || this._studentLiveEnded) return false;
      const reqToken = ++this._studentFullSnapReqToken;
      this._studentApplyingFullSnapToken = reqToken;
      this._studentPendingDeltasDuringSnap = [];
      let pendingCardAssetRefs = null;

      try {
        const [fullSnap, dynSnap] = await Promise.all([
          roomRef.child('snapshot').once('value'),
          roomRef.child('stream/dynKf').once('value').catch(() => null)
        ]);
        if (reqToken !== this._studentFullSnapReqToken || !this._isStudentLiveViewerActive || this._studentLiveEnded) {
          return false;
        }

        const snapVal = (fullSnap && fullSnap.exists()) ? fullSnap.val() : null;
        const wireDynPkt = (dynSnap && dynSnap.exists()) ? dynSnap.val() : null;

        if (snapVal && typeof snapVal.fullSyncSeq === 'number') {
          this._studentLiveAppliedFullSyncSeq = snapVal.fullSyncSeq;
        }
        if (snapVal && typeof snapVal.seq === 'number') {
          this._studentLiveAppliedSnapshotSeq = snapVal.seq;
        }

        if (typeof onBeforeApply === 'function') {
          onBeforeApply(snapVal);
        }

        if (snapVal) {
          await this._applyStudentFullSnapshotObject(snapVal, { reqToken, wireDynPkt });
        } else {
          this._hideStudentLiveStatusOverlay();
        }

        if (reqToken !== this._studentFullSnapReqToken || !this._isStudentLiveViewerActive || this._studentLiveEnded) {
          return false;
        }

        const queued = Array.isArray(this._studentPendingDeltasDuringSnap)
          ? this._studentPendingDeltasDuringSnap.slice()
          : [];
        this._studentPendingDeltasDuringSnap = [];
        this._studentApplyingFullSnapToken = 0;

        const hasExplicitKfHt = Boolean(snapVal && typeof snapVal.kfHt === 'number' && Number.isFinite(snapVal.kfHt));
        const snapKfHt = hasExplicitKfHt ? snapVal.kfHt : 0;
        const snapSlideUid = (snapVal && snapVal.slideUid) ? String(snapVal.slideUid) : '';

        for (let i = 0; i < queued.length; i++) {
          const item = queued[i];
          if (!item) continue;
          if (item.kind === 'dyn_kf' && item.pkt) {
            const p = item.pkt;
            if (p.slideUid && snapSlideUid && String(p.slideUid) !== snapSlideUid) continue;
            if (hasExplicitKfHt && typeof p.t === 'number' && p.t < snapKfHt) continue;
            this._onStudentReceiveDynKfPatch(p);
          } else if (item.kind === 'ink_upsert') {
            const map = this._studentLiveInksMaps[item.bucketName];
            const prev = map ? map.get(item.key) : null;
            if (prev && JSON.stringify(prev) === JSON.stringify(item.rawVal)) continue;
            this._onStudentCommittedStrokeUpserted(item.bucketName, item.key, item.rawVal, item.isAddedEvent);
          } else if (item.kind === 'ink_remove') {
            this._onStudentCommittedStrokeRemoved(item.bucketName, item.key);
          } else if (item.kind === 'extra_inks') {
            this._onStudentExtraCardsInksSnapshot(item.rawExtra);
          } else if (item.kind === 'live_stroke') {
            this._onStudentReceiveLiveStrokePacket(item.pkt);
          } else if (item.kind === 'card_assets') {
            pendingCardAssetRefs = item.refs;
          }
        }

        if (
          pendingCardAssetRefs !== null &&
          (!snapVal || JSON.stringify(pendingCardAssetRefs) !== JSON.stringify(snapVal.cardAssetRefs || null))
        ) {
          await this._applyStudentCardAssetRefsUpdate(pendingCardAssetRefs);
        }
        return true;
      } finally {
        if (this._studentApplyingFullSnapToken === reqToken) {
          this._studentApplyingFullSnapToken = 0;
          this._studentPendingDeltasDuringSnap = [];
        }
      }
    }

    async _applyStudentFullSnapshotObject(snapObj, options = null) {
      if (!snapObj || typeof snapObj !== 'object' || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      const opts = (options && typeof options === 'object') ? options : {};
      const reqToken = Number(opts.reqToken) || 0;
      if (reqToken && reqToken !== this._studentFullSnapReqToken) return;

      this._isAudioReplayActive = true;
      this.audioReplayViewMode = 'video';
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.add('audio-replay-active', 'student-live-viewer-mode');
      }

      this._hideStudentLiveStatusOverlay();

      if (typeof snapObj.seq === 'number') {
        this._studentLiveAppliedSnapshotSeq = snapObj.seq;
      }
      if (typeof snapObj.fullSyncSeq === 'number') {
        this._studentLiveAppliedFullSyncSeq = snapObj.fullSyncSeq;
      }
      let baseT = (typeof snapObj.ht === 'number' && Number.isFinite(snapObj.ht)) ? snapObj.ht : 0;

      this._setStudentScreenAnnotatePauseBanner(Boolean(snapObj.screenAnnotatePaused));
      this._studentLiveCurrentSlideUid = String(snapObj.slideUid || '');

      this._studentActiveLiveStrokes.clear();
      this._studentLiveLaserById.clear();
      this._studentLiveLassoOps.clear();
      this._studentActiveLassoOpId = '';
      this.isDrawingInk = false;
      this.currentInkStroke = null;
      this.mainLaserStrokes = [];

      this._liveViewerHiddenTools = ensureArrayFromRtdb(snapObj.hiddenTools);
      this._studentLastAppliedDynKfSeq = -1;
      let normKf = this._normalizeKeyframeArraysFromRtdb(snapObj.kf || {}, true);

      // 🛡️ [380ms 미커밋 stream/dynKf 원자적 선병합]:
      // snapshot 조회 시점에 아직 snapshot/kf로 커밋되기 전인 최신 stream/dynKf 패킷이 존재하면 유실 없이 즉시 병합!
      const wireDynPkt = opts.wireDynPkt;
      if (
        wireDynPkt &&
        typeof wireDynPkt === 'object' &&
        (wireDynPkt.patch || wireDynPkt.emptyArrs || wireDynPkt.nullKeys) &&
        (!wireDynPkt.slideUid || !this._studentLiveCurrentSlideUid || String(wireDynPkt.slideUid) === this._studentLiveCurrentSlideUid) &&
        !(typeof snapObj.kfHt === 'number' && Number.isFinite(snapObj.kfHt) && typeof wireDynPkt.t === 'number' && wireDynPkt.t < snapObj.kfHt)
      ) {
        const rawWirePatch = (wireDynPkt.patch && typeof wireDynPkt.patch === 'object') ? { ...wireDynPkt.patch } : {};
        const wireEmptyArrs = ensureArrayFromRtdb(wireDynPkt.emptyArrs);
        for (let i = 0; i < wireEmptyArrs.length; i++) {
          if (wireEmptyArrs[i]) rawWirePatch[wireEmptyArrs[i]] = [];
        }
        const wireNullKeys = ensureArrayFromRtdb(wireDynPkt.nullKeys);
        for (let i = 0; i < wireNullKeys.length; i++) {
          if (wireNullKeys[i]) rawWirePatch[wireNullKeys[i]] = null;
        }
        if (Object.keys(rawWirePatch).length > 0) {
          const normWirePatch = this._normalizeKeyframeArraysFromRtdb(rawWirePatch, false);
          normKf = { ...normKf, ...normWirePatch };
        }
        if (typeof wireDynPkt.t === 'number' && Number.isFinite(wireDynPkt.t) && wireDynPkt.t > baseT) {
          baseT = wireDynPkt.t;
        }
        if (typeof wireDynPkt.seq === 'number' && Number.isFinite(wireDynPkt.seq) && wireDynPkt.seq > 0) {
          this._studentLastAppliedDynKfSeq = wireDynPkt.seq;
        }
      }

      const hasValidClockSeed = (typeof snapObj.ht === 'number' && Number.isFinite(snapObj.ht)) || baseT > 0;
      this._resetStudentPlayoutClock(hasValidClockSeed ? baseT : null);
      this._studentMaxPlayoutTargetMs = baseT;

      if (typeof normKf.stageW === 'number' && normKf.stageW >= 320 && typeof normKf.stageH === 'number' && normKf.stageH >= 240) {
        this._liveViewerStageSize = { w: Math.round(normKf.stageW), h: Math.round(normKf.stageH) };
      }

      await this._bindStudentSlideCardAssets(snapObj.cardAssetRefs || {}, normKf);
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      if (reqToken && reqToken !== this._studentFullSnapReqToken) return;

      this._studentLiveInksMaps.main.clear();
      this._studentLiveInksMaps.prob.clear();
      this._studentLiveInksMaps.graph.clear();
      this._studentLiveInksMaps.extraByUid.clear();
      this._studentHydratedBuckets.main.clear();
      this._studentHydratedBuckets.prob.clear();
      this._studentHydratedBuckets.graph.clear();
      this._studentHydratedBuckets.extraByUid.clear();

      const rawInks = (snapObj.inks && typeof snapObj.inks === 'object') ? snapObj.inks : {};
      ['main', 'prob', 'graph'].forEach((bName) => {
        const bObj = rawInks[bName];
        const isCard = (bName !== 'main');
        if (bObj && typeof bObj === 'object') {
          Object.keys(bObj).sort().forEach((k) => {
            if (bObj[k]) {
              this._studentLiveInksMaps[bName].set(k, bObj[k]);
              const hyd = this._hydrateDeserializedStrokeFromRtdb(bObj[k], isCard, { preExisting: true });
              if (hyd) {
                defineNonEnumProp(hyd, '_liveBucketKey', k);
                this._studentHydratedBuckets[bName].set(k, hyd);
              }
            }
          });
        }
      });
      if (rawInks.extraByUid && typeof rawInks.extraByUid === 'object') {
        Object.keys(rawInks.extraByUid).forEach((cUid) => {
          const cObj = rawInks.extraByUid[cUid];
          if (cObj && typeof cObj === 'object') {
            const rawMap = new Map();
            const hydMap = new Map();
            Object.keys(cObj).sort().forEach((sk) => {
              if (cObj[sk]) {
                rawMap.set(sk, cObj[sk]);
                const hyd = this._hydrateDeserializedStrokeFromRtdb(cObj[sk], true, { preExisting: true });
                if (hyd) {
                  defineNonEnumProp(hyd, '_liveBucketKey', sk);
                  hydMap.set(sk, hyd);
                }
              }
            });
            this._studentLiveInksMaps.extraByUid.set(cUid, rawMap);
            this._studentHydratedBuckets.extraByUid.set(cUid, hydMap);
          }
        });
      }

      const initKf = JSON.parse(JSON.stringify(normKf));
      this._studentLiveLatestTargetKf = JSON.parse(JSON.stringify(normKf));
      this._lastAppliedAudioStateObj = null;
      if (typeof this._releaseAudioReplayInkCanvases === 'function') {
        this._releaseAudioReplayInkCanvases();
      }

      this.audioSyncData = {
        stageW: this._liveViewerStageSize ? this._liveViewerStageSize.w : 1440,
        stageH: this._liveViewerStageSize ? this._liveViewerStageSize.h : 900,
        durationMs: Math.max(30000, baseT + 30000),
        hiddenTools: this._liveViewerHiddenTools,
        initialState: initKf,
        initialStateTime: baseT,
        timeline: [
          { t: baseT, type: 'state', state: JSON.parse(JSON.stringify(normKf)) }
        ],
        erasedStrokes: [],
        laserStrokes: [],
        _liveRev: 1
      };

      if (normKf.lassoState && normKf.lassoState.opId && Array.isArray(normKf.lassoState.liveKeys) && normKf.lassoState.liveKeys.length > 0) {
        this._registerOrUpdateStudentLassoOp(normKf.lassoState, baseT);
      }

      this._syncStudentStageAndPdfMetaFromKf(normKf);
      if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }

      this._rebuildStudentBucketStrokes('main');
      this._rebuildStudentBucketStrokes('prob');
      this._rebuildStudentBucketStrokes('graph');
      this._rebuildStudentExtraCardBuckets();

      const playMs = this._studentClockInitialized ? this._getStudentPlayoutClockMs() : baseT;
      this.audioPlayCurrentMs = playMs;
      this._ensureStudentAllCardCanvasesHiDpi();
      if (typeof this._renderAudioReplayAtCurrentTime === 'function') {
        this._renderAudioReplayAtCurrentTime();
        this._ensureStudentAllCardCanvasesHiDpi();
      }
    }

    _findStudentLassoOpForStrokeKey(key) {
      if (!key || !this._studentLiveLassoOps || this._studentLiveLassoOps.size === 0) return null;
      let matched = null;
      for (const op of this._studentLiveLassoOps.values()) {
        if (op && op.keys && op.keys.has(key)) {
          matched = op;
        }
      }
      return matched;
    }

    _applyLassoStrokeAtomicSwap(op, key, rawVal) {
      if (!op || !key || !rawVal || typeof op.endMs !== 'number') return false;
      this._studentLiveInksMaps.main.set(key, rawVal);
      const prevSt = this._studentHydratedBuckets.main.get(key);
      if (prevSt && this.audioSyncData && Array.isArray(this.audioSyncData.erasedStrokes)) {
        prevSt._lassoOpId = op.opId;
        prevSt._lassoOpStartMs = op.startMs;
        prevSt.erasedAt = op.endMs;
        if (!this.audioSyncData.erasedStrokes.includes(prevSt)) {
          this.audioSyncData.erasedStrokes.push(prevSt);
        }
      }
      const hyd = this._hydrateDeserializedStrokeFromRtdb(rawVal, false, { preExisting: false });
      if (!hyd) return false;
      defineNonEnumProp(hyd, '_liveBucketKey', key);
      hyd.preExisting = false;
      hyd.tStart = op.endMs;
      hyd.tEnd = op.endMs;
      hyd.tAppeared = op.endMs;
      hyd._duplicatedInAudio = true;
      this._studentHydratedBuckets.main.set(key, hyd);
      op.keys.delete(key);
      this._bumpStudentPlayoutHorizon(op.endMs + 32);
      return true;
    }

    _registerOrUpdateStudentLassoOp(lassoState, sampleT) {
      if (!lassoState || !lassoState.opId) return;
      const nextOpId = String(lassoState.opId);
      if (this._studentActiveLassoOpId && this._studentActiveLassoOpId !== nextOpId) {
        this._finalizeStudentLassoOpAt(this._studentActiveLassoOpId, sampleT);
      }
      let op = this._studentLiveLassoOps.get(nextOpId);
      if (!op) {
        const keyList = Array.isArray(lassoState.liveKeys) ? lassoState.liveKeys.map((k) => String(k)) : [];
        op = {
          opId: nextOpId,
          startMs: sampleT,
          endMs: null,
          keys: new Set(keyList),
          deferredRawByKey: new Map()
        };
        this._studentLiveLassoOps.set(nextOpId, op);
      } else if (Array.isArray(lassoState.liveKeys)) {
        lassoState.liveKeys.forEach((k) => op.keys.add(String(k)));
      }
      for (const k of op.keys) {
        const st = this._studentHydratedBuckets.main.get(k);
        if (st) {
          st._lassoOpId = nextOpId;
          st._lassoOpStartMs = op.startMs;
        }
      }
      op.lastEndOp = {
        opId: nextOpId,
        mode: lassoState.mode || 'move',
        dx: typeof lassoState.dx === 'number' ? lassoState.dx : 0,
        dy: typeof lassoState.dy === 'number' ? lassoState.dy : 0,
        ax: typeof lassoState.ax === 'number' ? lassoState.ax : 0,
        ay: typeof lassoState.ay === 'number' ? lassoState.ay : 0,
        scale: typeof lassoState.scale === 'number' ? lassoState.scale : 1,
        angle: typeof lassoState.angle === 'number' ? lassoState.angle : 0,
        flipScale: typeof lassoState.flipScale === 'number' ? lassoState.flipScale : 1,
        ...(lassoState.initBBox ? { initBBox: lassoState.initBBox } : {}),
        ...(lassoState.initSubBoxes ? { initSubBoxes: lassoState.initSubBoxes } : {})
      };
      this._studentActiveLassoOpId = nextOpId;
    }

    _finalizeStudentLassoOpAt(opId, endT) {
      if (!opId) return;
      const op = this._studentLiveLassoOps.get(String(opId));
      if (!op) return;
      if (op.endMs === null) {
        op.endMs = Math.max(op.startMs, endT);
      }
      if (op.deferredRawByKey && op.deferredRawByKey.size > 0) {
        let swappedAny = false;
        for (const [k, rawVal] of op.deferredRawByKey.entries()) {
          if (this._applyLassoStrokeAtomicSwap(op, k, rawVal)) {
            swappedAny = true;
          }
        }
        op.deferredRawByKey.clear();
        if (swappedAny) {
          this._rebuildStudentBucketStrokes('main');
        }
      }
      if (this._studentActiveLassoOpId === String(opId)) {
        this._studentActiveLassoOpId = '';
      }
      this._bumpStudentPlayoutHorizon(op.endMs + 32);
    }

    _mergeActiveLiveStrokeWithCommitted(liveEntry, committedHydrated, rawVal) {
      const st = liveEntry.stroke;
      st.color = committedHydrated.color;
      st.size = committedHydrated.size;
      st.highlighterSize = committedHydrated.highlighterSize;
      st.isHighlighter = committedHydrated.isHighlighter;
      st.isDashed = committedHydrated.isDashed;
      st.isShape = committedHydrated.isShape;
      st.shapePressure = committedHydrated.shapePressure;
      st._isShiftLine = committedHydrated._isShiftLine;
      st._isQuickShapeStroke = committedHydrated._isQuickShapeStroke;
      st._instantShapeType = committedHydrated._instantShapeType;
      st.shape = committedHydrated.shape;
      st.cardShape = committedHydrated.cardShape;
      if (typeof committedHydrated.shapeSnapAt === 'number') st.shapeSnapAt = committedHydrated.shapeSnapAt;
      if (typeof committedHydrated.arcLineEndAt === 'number') st.arcLineEndAt = committedHydrated.arcLineEndAt;
      if (typeof committedHydrated.arcEditStartAt === 'number') st.arcEditStartAt = committedHydrated.arcEditStartAt;

      if (committedHydrated.isShape) {
        st.points = committedHydrated.points;
        st.tEnd = Math.max(st.tStart || 0, committedHydrated.tEnd || st.tEnd || 0);
      } else if (Array.isArray(committedHydrated.points) && committedHydrated.points.length > 0) {
        const accPts = liveEntry.accPts;
        const replaceFrom = Math.max(0, Math.min(accPts.length - 2, committedHydrated.points.length - 1));
        let prevT = replaceFrom > 0 && accPts[replaceFrom - 1] && typeof accPts[replaceFrom - 1].t === 'number'
          ? accPts[replaceFrom - 1].t
          : (st.tStart || 0);
        const totalHyd = committedHydrated.points.length;
        const remainCnt = Math.max(1, totalHyd - replaceFrom);
        const fallbackEndMs = (typeof rawVal.tEnd === 'number' && rawVal.tEnd >= prevT)
          ? rawVal.tEnd
          : (prevT + Math.min(32, remainCnt * 5));
        const mergedPts = accPts.slice(0, replaceFrom);
        for (let ti = replaceFrom; ti < totalHyd; ti++) {
          const srcPt = committedHydrated.points[ti];
          const tailPt = { ...srcPt };
          const rawPtT = (typeof srcPt.t === 'number')
            ? srcPt.t
            : Math.round(prevT + ((fallbackEndMs - prevT) * (ti - replaceFrom + 1)) / remainCnt);
          tailPt.t = Math.max(prevT, rawPtT);
          prevT = tailPt.t;
          mergedPts.push(tailPt);
        }
        st.points = mergedPts;
        st.tEnd = Math.max(st.tStart || 0, committedHydrated.tEnd || 0, prevT);
      }
      defineNonEnumProp(st, '_isLiveActive', false);
      return st;
    }

    _onStudentCommittedStrokeUpserted(bucketName, key, rawVal, isAddedEvent = true) {
      if (this._studentApplyingFullSnapToken) {
        this._enqueueStudentDeltaDuringFullSnap({ kind: 'ink_upsert', bucketName, key, rawVal, isAddedEvent });
        return;
      }
      if (typeof rawVal.tEnd === 'number') {
        this._observeHostTimestampOnStudent(rawVal.tEnd);
      } else if (typeof rawVal.t0 === 'number') {
        this._observeHostTimestampOnStudent(rawVal.t0);
      }

      if (!isAddedEvent && bucketName === 'main') {
        const lassoOp = this._findStudentLassoOpForStrokeKey(key);
        if (lassoOp) {
          if (lassoOp.endMs === null) {
            lassoOp.deferredRawByKey.set(key, rawVal);
            return;
          }
          if (this._applyLassoStrokeAtomicSwap(lassoOp, key, rawVal)) {
            this._rebuildStudentBucketStrokes('main');
            this._studentNeedsImmediateRender = true;
            this._ensureStudentLiveViewerRaf();
            return;
          }
        }
      }

      this._studentLiveInksMaps[bucketName].set(key, rawVal);
      const isCard = (bucketName !== 'main');
      const hydrated = this._hydrateDeserializedStrokeFromRtdb(rawVal, isCard, { preExisting: false });
      if (!hydrated) return;

      const strokeId = String(hydrated.id || '');
      const liveKey = `${bucketName}::${strokeId}`;
      let finalStroke = hydrated;

      if (strokeId && this._studentActiveLiveStrokes.has(liveKey)) {
        const liveEntry = this._studentActiveLiveStrokes.get(liveKey);
        this._studentActiveLiveStrokes.delete(liveKey);
        finalStroke = this._mergeActiveLiveStrokeWithCommitted(liveEntry, hydrated, rawVal);
      } else if (!isAddedEvent) {
        const prevSt = this._studentHydratedBuckets[bucketName].get(key);
        const hasActiveArcTrack = Boolean(hydrated.shape && Array.isArray(hydrated.shape.arcTrack) && hydrated.shape.arcTrack.length > 0);
        if (prevSt && !hasActiveArcTrack) {
          if (prevSt.preExisting) {
            finalStroke.preExisting = true;
          } else {
            const curPlayMs = this._getStudentPlayoutClockMs();
            if (typeof prevSt.tStart === 'number' && prevSt.tStart <= curPlayMs) {
              finalStroke.tStart = prevSt.tStart;
              finalStroke.tEnd = Math.min(prevSt.tEnd || curPlayMs, curPlayMs);
            }
          }
        }
      }

      defineNonEnumProp(finalStroke, '_liveBucketKey', key);
      defineNonEnumProp(finalStroke, '_isLiveActive', false);
      this._studentHydratedBuckets[bucketName].set(key, finalStroke);
      if (typeof finalStroke.tEnd === 'number') {
        this._bumpStudentPlayoutHorizon(finalStroke.tEnd + 32);
      }

      this._rebuildStudentBucketStrokes(bucketName);
      this._studentNeedsImmediateRender = true;
      this._ensureStudentLiveViewerRaf();
    }

    _onStudentCommittedStrokeRemoved(bucketName, key) {
      if (this._studentApplyingFullSnapToken) {
        this._enqueueStudentDeltaDuringFullSnap({ kind: 'ink_remove', bucketName, key });
        return;
      }
      const existedRaw = this._studentLiveInksMaps[bucketName].delete(key);
      const removedSt = this._studentHydratedBuckets[bucketName].get(key) || null;
      this._studentHydratedBuckets[bucketName].delete(key);

      for (const op of this._studentLiveLassoOps.values()) {
        if (op) {
          op.keys.delete(key);
          op.deferredRawByKey.delete(key);
        }
      }

      if (removedSt && removedSt.id) {
        const liveKey = `${bucketName}::${removedSt.id}`;
        this._studentActiveLiveStrokes.delete(liveKey);
      }

      if (!existedRaw && !removedSt) return;

      if (removedSt && this.audioSyncData && Array.isArray(this.audioSyncData.erasedStrokes)) {
        defineNonEnumProp(removedSt, '_isLiveActive', false);
        const estHostNow = this._getStudentEstimatedHostNowMs();
        const minEraseT = (typeof removedSt.tStart === 'number') ? (removedSt.tStart + 1) : 1;
        removedSt.erasedAt = Math.max(minEraseT, estHostNow || this._getStudentPlayoutClockMs());
        if (bucketName !== 'main') {
          removedSt.cardKey = this._resolveStudentCardAudioKeyForBucket(bucketName);
        }
        this.audioSyncData.erasedStrokes.push(removedSt);
        this._bumpStudentPlayoutHorizon(removedSt.erasedAt + 36);
      }

      this._rebuildStudentBucketStrokes(bucketName);
      this._studentNeedsImmediateRender = true;
      this._ensureStudentLiveViewerRaf();
    }

    _onStudentExtraCardsInksSnapshot(rawExtra) {
      if (this._studentApplyingFullSnapToken) {
        this._enqueueStudentDeltaDuringFullSnap({ kind: 'extra_inks', rawExtra });
        return;
      }
      const nextCardUids = new Set();
      const safeRawObj = (rawExtra && typeof rawExtra === 'object') ? rawExtra : {};

      Object.keys(safeRawObj).forEach((safeCardUid) => {
        const cardObj = safeRawObj[safeCardUid];
        if (!cardObj || typeof cardObj !== 'object') return;
        nextCardUids.add(safeCardUid);

        let prevRawMap = this._studentLiveInksMaps.extraByUid.get(safeCardUid);
        if (!prevRawMap) {
          prevRawMap = new Map();
          this._studentLiveInksMaps.extraByUid.set(safeCardUid, prevRawMap);
        }
        let hydMap = this._studentHydratedBuckets.extraByUid.get(safeCardUid);
        if (!hydMap) {
          hydMap = new Map();
          this._studentHydratedBuckets.extraByUid.set(safeCardUid, hydMap);
        }

        const seenStrokeKeys = new Set();
        Object.keys(cardObj).sort().forEach((sk) => {
          const rawVal = cardObj[sk];
          if (!rawVal) return;
          seenStrokeKeys.add(sk);

          const prevRaw = prevRawMap.get(sk);
          if (prevRaw && JSON.stringify(prevRaw) === JSON.stringify(rawVal)) return;

          if (typeof rawVal.tEnd === 'number') this._observeHostTimestampOnStudent(rawVal.tEnd);
          else if (typeof rawVal.t0 === 'number') this._observeHostTimestampOnStudent(rawVal.t0);

          const isAdded = !prevRawMap.has(sk);
          prevRawMap.set(sk, rawVal);

          const hyd = this._hydrateDeserializedStrokeFromRtdb(rawVal, true, { preExisting: false });
          if (!hyd) return;

          const cardEntry = this._findStudentCardEntryByTarget(safeCardUid);
          const realTargetUid = (cardEntry && cardEntry.uid) ? cardEntry.uid : safeCardUid;
          const strokeId = String(hyd.id || '');
          const liveKeyA = `${realTargetUid}::${strokeId}`;
          const liveKeyB = `${safeCardUid}::${strokeId}`;
          let finalSt = hyd;

          if (strokeId && (this._studentActiveLiveStrokes.has(liveKeyA) || this._studentActiveLiveStrokes.has(liveKeyB))) {
            const hitKey = this._studentActiveLiveStrokes.has(liveKeyA) ? liveKeyA : liveKeyB;
            const liveEntry = this._studentActiveLiveStrokes.get(hitKey);
            this._studentActiveLiveStrokes.delete(hitKey);
            finalSt = this._mergeActiveLiveStrokeWithCommitted(liveEntry, hyd, rawVal);
          } else if (!isAdded) {
            const prevSt = hydMap.get(sk);
            if (prevSt) {
              if (prevSt.preExisting) {
                finalSt.preExisting = true;
              } else {
                const curPlayMs = this._getStudentPlayoutClockMs();
                if (typeof prevSt.tStart === 'number' && prevSt.tStart <= curPlayMs) {
                  finalSt.tStart = prevSt.tStart;
                  finalSt.tEnd = Math.min(prevSt.tEnd || curPlayMs, curPlayMs);
                }
              }
            }
          }

          defineNonEnumProp(finalSt, '_liveBucketKey', sk);
          defineNonEnumProp(finalSt, '_isLiveActive', false);
          hydMap.set(sk, finalSt);
          if (typeof finalSt.tEnd === 'number') {
            this._bumpStudentPlayoutHorizon(finalSt.tEnd + 32);
          }
        });

        for (const oldSk of Array.from(prevRawMap.keys())) {
          if (!seenStrokeKeys.has(oldSk)) {
            prevRawMap.delete(oldSk);
            const removedSt = hydMap.get(oldSk);
            hydMap.delete(oldSk);
            if (removedSt && this.audioSyncData && Array.isArray(this.audioSyncData.erasedStrokes)) {
              defineNonEnumProp(removedSt, '_isLiveActive', false);
              const estHostNow = this._getStudentEstimatedHostNowMs();
              removedSt.erasedAt = Math.max((removedSt.tStart || 0) + 1, estHostNow || this._getStudentPlayoutClockMs());
              removedSt.cardKey = this._resolveStudentCardAudioKeyForBucket(safeCardUid);
              this.audioSyncData.erasedStrokes.push(removedSt);
              this._bumpStudentPlayoutHorizon(removedSt.erasedAt + 36);
            }
          }
        }
      });

      for (const oldCardUid of Array.from(this._studentLiveInksMaps.extraByUid.keys())) {
        if (!nextCardUids.has(oldCardUid)) {
          const prevHydMap = this._studentHydratedBuckets.extraByUid.get(oldCardUid);
          if (prevHydMap && this.audioSyncData && Array.isArray(this.audioSyncData.erasedStrokes)) {
            const estHostNow = this._getStudentEstimatedHostNowMs();
            const cardKey = this._resolveStudentCardAudioKeyForBucket(oldCardUid);
            for (const removedSt of prevHydMap.values()) {
              if (!removedSt) continue;
              defineNonEnumProp(removedSt, '_isLiveActive', false);
              removedSt.erasedAt = Math.max((removedSt.tStart || 0) + 1, estHostNow || this._getStudentPlayoutClockMs());
              removedSt.cardKey = cardKey;
              this.audioSyncData.erasedStrokes.push(removedSt);
              this._bumpStudentPlayoutHorizon(removedSt.erasedAt + 36);
            }
          }
          this._studentLiveInksMaps.extraByUid.delete(oldCardUid);
          this._studentHydratedBuckets.extraByUid.delete(oldCardUid);
        }
      }

      this._rebuildStudentExtraCardBuckets();
      this._studentNeedsImmediateRender = true;
      this._ensureStudentLiveViewerRaf();
    }

    _hasCommittedStrokeWithIdInTarget(target, strokeId) {
      if (!strokeId) return false;
      if (target === 'main' || target === 'prob' || target === 'graph') {
        for (const st of this._studentHydratedBuckets[target].values()) {
          if (st && st.id === strokeId) return true;
        }
        return false;
      }
      const safeUid = sanitizeRtdbChildKey(target);
      const hydMap = this._studentHydratedBuckets.extraByUid.get(safeUid);
      if (!hydMap) return false;
      for (const st of hydMap.values()) {
        if (st && st.id === strokeId) return true;
      }
      return false;
    }

    // 🎨 [진행 중 실시간 펜 획 수신]: 96점 baseIdx 슬라이딩 병합 + _isLiveActive 태깅으로 getPartialStrokeForReplay 직결!
    _onStudentReceiveLiveStrokePacket(pkt) {
      if (this._studentApplyingFullSnapToken) {
        this._enqueueStudentDeltaDuringFullSnap({ kind: 'live_stroke', pkt });
        return;
      }
      const pNow = nowPerfMs();
      if (!pkt) {
        for (const entry of this._studentActiveLiveStrokes.values()) {
          if (entry && !entry.wireEndedAtPerfMs) {
            entry.wireEndedAtPerfMs = pNow;
          }
        }
        if (this._studentActiveLiveStrokes.size > 0) {
          this._ensureStudentLiveViewerRaf();
        }
        return;
      }

      if (typeof pkt.t === 'number') {
        this._observeHostTimestampOnStudent(pkt.t);
      }

      const target = String(pkt.target || 'main');
      const isCard = Boolean(pkt.isCard || target !== 'main');
      const hydrated = this._hydrateDeserializedStrokeFromRtdb({ ...pkt, isCard }, isCard, { preExisting: false });
      if (!hydrated || !hydrated.id) return;

      // 이미 child_added 확정 패킷이 먼저 도착해 버킷에 들어간 초단획이면 중복 활성 생성 생략
      if (this._hasCommittedStrokeWithIdInTarget(target, hydrated.id)) {
        return;
      }

      const chunkPts = Array.isArray(hydrated.points) ? hydrated.points : [];
      const t0 = typeof pkt.t0 === 'number' ? pkt.t0 : (typeof pkt.t === 'number' ? pkt.t : 0);
      const pktTime = typeof pkt.t === 'number' ? pkt.t : t0;
      const baseIdx = Math.max(0, Number(pkt.baseIdx) || 0);
      const liveKey = `${target}::${hydrated.id}`;

      let entry = this._studentActiveLiveStrokes.get(liveKey);
      if (!entry) {
        for (const prevEntry of this._studentActiveLiveStrokes.values()) {
          if (prevEntry && !prevEntry.wireEndedAtPerfMs) {
            prevEntry.wireEndedAtPerfMs = pNow;
          }
        }
        defineNonEnumProp(hydrated, '_isLiveActive', true);
        hydrated.preExisting = false;
        hydrated.tStart = t0;
        const lastT = (chunkPts.length > 0 && typeof chunkPts[chunkPts.length - 1].t === 'number')
          ? chunkPts[chunkPts.length - 1].t
          : pktTime;
        hydrated.tEnd = Math.max(t0, pktTime, lastT);

        entry = {
          key: liveKey,
          id: hydrated.id,
          target,
          isCard,
          t0,
          accPts: chunkPts.slice(),
          stroke: hydrated,
          wireEndedAtPerfMs: 0
        };
        this._studentActiveLiveStrokes.set(liveKey, entry);

        if (target === 'main' || target === 'prob' || target === 'graph') {
          this._rebuildStudentBucketStrokes(target);
        } else {
          this._rebuildStudentExtraCardBuckets();
        }
      } else {
        entry.wireEndedAtPerfMs = 0;
        const st = entry.stroke;
        st.color = hydrated.color;
        st.size = hydrated.size;
        st.highlighterSize = hydrated.highlighterSize;
        st.isHighlighter = hydrated.isHighlighter;
        st.isDashed = hydrated.isDashed;
        st.isShape = hydrated.isShape;
        st.shapePressure = hydrated.shapePressure;
        st.shape = hydrated.shape;
        st.cardShape = hydrated.cardShape;
        if (typeof hydrated.shapeSnapAt === 'number') st.shapeSnapAt = hydrated.shapeSnapAt;
        if (typeof hydrated.arcLineEndAt === 'number') st.arcLineEndAt = hydrated.arcLineEndAt;
        if (typeof hydrated.arcEditStartAt === 'number') st.arcEditStartAt = hydrated.arcEditStartAt;

        if (hydrated.isShape) {
          entry.accPts = chunkPts.slice();
          st.points = chunkPts.slice();
          st.tEnd = Math.max(st.tStart || t0, pktTime, hydrated.tEnd || 0);
        } else {
          const clampBase = Math.min(entry.accPts.length, baseIdx);
          entry.accPts.length = clampBase;
          let prevT = clampBase > 0 && entry.accPts[clampBase - 1] && typeof entry.accPts[clampBase - 1].t === 'number'
            ? entry.accPts[clampBase - 1].t
            : entry.t0;
          for (let i = 0; i < chunkPts.length; i++) {
            const pt = chunkPts[i];
            if (!pt) continue;
            const curT = Math.max(prevT, typeof pt.t === 'number' ? pt.t : prevT);
            pt.t = curT;
            prevT = curT;
            entry.accPts.push(pt);
          }
          st.points = entry.accPts.slice();
          st.tEnd = Math.max(st.tStart || t0, prevT, pktTime);
        }

        if (target === 'graph') {
          const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
          if (gWidget && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
            const gw = parseFloat(gWidget.style.width) || gWidget.offsetWidth || 360;
            const gh = Math.max(60, Math.round(gw * (this.graphCardAspect || 0.82)));
            this._reprojectPipCardInkFromMathCoords('primary', gw, gh);
          }
        } else if (isCard && target !== 'prob') {
          const cardEntry = this._findStudentCardEntryByTarget(target);
          if (cardEntry && cardEntry.cardObj && Array.isArray(this.extraGraphCards) && this.extraGraphCards.includes(cardEntry.cardObj)) {
            if (typeof this._reprojectPipCardInkFromMathCoords === 'function') {
              const cw = parseFloat(cardEntry.el.style.width) || cardEntry.el.offsetWidth || 360;
              const ch = Math.max(60, Math.round(cw * (cardEntry.cardObj.aspect || 0.82)));
              this._reprojectPipCardInkFromMathCoords(cardEntry.cardObj, cw, ch);
            }
          }
        }
      }

      if (this.audioSyncData) {
        this.audioSyncData.durationMs = Math.max(this.audioSyncData.durationMs || 0, pktTime + 30000);
      }
      this._bumpStudentPlayoutHorizon((entry.stroke.tEnd || pktTime) + 36);
      this._studentNeedsImmediateRender = true;
      this._ensureStudentLiveViewerRaf();
    }

    _upsertStudentReplayLaserTrajectory(laserId, target, tuplePts, sampleT) {
      if (!this.audioSyncData || !Array.isArray(tuplePts) || tuplePts.length === 0) return;
      if (!Array.isArray(this.audioSyncData.laserStrokes)) {
        this.audioSyncData.laserStrokes = [];
      }
      const laserArr = this.audioSyncData.laserStrokes;

      for (const [otherId, otherLs] of this._studentLiveLaserById.entries()) {
        if (otherId !== laserId && otherLs && otherLs._isLiveActive) {
          defineNonEnumProp(otherLs, '_isLiveActive', false);
        }
      }

      const isMainTarget = (target === 'main_board' || target === 'main_graph' || target === 'main');
      const isBoard = (target === 'main_board') || (target === 'main' && this.isGraphCovered && !this.pdfPageBoardData);
      const cardKey = isMainTarget
        ? 'main_canvas'
        : this._resolveStudentCardAudioKeyForBucket(target);

      // 연속 레이저 판서 시 동일 표면의 직전 미소멸 레이저 획들의 유지 시간(holdUntil) 동반 연장
      for (let i = 0; i < laserArr.length; i++) {
        const prevLs = laserArr[i];
        if (prevLs && prevLs.cardKey === cardKey && typeof prevLs.holdUntil === 'number' && sampleT <= prevLs.holdUntil + 200) {
          prevLs.holdUntil = Math.max(prevLs.holdUntil, sampleT + LIVE_LASER_HOLD_MS);
        }
      }

      let lsObj = this._studentLiveLaserById.get(laserId);
      if (!lsObj || !laserArr.includes(lsObj)) {
        const span = Math.min(28, Math.max(0, (tuplePts.length - 1) * 4));
        const startT = Math.max(0, sampleT - span);
        const pts = tuplePts.map((tp, idx, arr) => {
          const ptT = arr.length <= 1 ? sampleT : Math.round(startT + ((sampleT - startT) * idx) / (arr.length - 1));
          return isMainTarget
            ? { x: Number(tp[0]) || 0, y: Number(tp[1]) || 0, t: ptT }
            : { nx: Number(tp[0]) || 0, ny: Number(tp[1]) || 0, t: ptT };
        });
        lsObj = {
          _liveLaserId: laserId,
          cardKey,
          isBoard: isMainTarget ? isBoard : undefined,
          tStart: startT,
          tEnd: sampleT,
          holdUntil: sampleT + LIVE_LASER_HOLD_MS,
          points: pts
        };
        defineNonEnumProp(lsObj, '_isLiveActive', true);
        laserArr.push(lsObj);
        this._studentLiveLaserById.set(laserId, lsObj);
      } else {
        lsObj.cardKey = cardKey;
        if (isMainTarget) lsObj.isBoard = isBoard;
        const prevPts = Array.isArray(lsObj.points) ? lsObj.points : [];
        const prevLen = prevPts.length;
        const prevLastT = (prevLen > 0 && typeof prevPts[prevLen - 1].t === 'number')
          ? prevPts[prevLen - 1].t
          : (lsObj.tEnd || sampleT);
        const endT = Math.max(prevLastT, sampleT);
        const nextPts = [];
        const newLen = tuplePts.length;
        for (let i = 0; i < newLen; i++) {
          const tp = tuplePts[i];
          let ptT = endT;
          if (i < prevLen && prevPts[i] && typeof prevPts[i].t === 'number') {
            ptT = prevPts[i].t;
          } else if (newLen > prevLen) {
            const addedIdx = i - prevLen + 1;
            const addedCnt = newLen - prevLen;
            ptT = Math.round(prevLastT + ((endT - prevLastT) * addedIdx) / addedCnt);
          }
          nextPts.push(
            isMainTarget
              ? { x: Number(tp[0]) || 0, y: Number(tp[1]) || 0, t: ptT }
              : { nx: Number(tp[0]) || 0, ny: Number(tp[1]) || 0, t: ptT }
          );
        }
        lsObj.points = nextPts;
        lsObj.tEnd = endT;
        lsObj.holdUntil = endT + LIVE_LASER_HOLD_MS;
        defineNonEnumProp(lsObj, '_isLiveActive', true);
      }

      this._bumpStudentPlayoutHorizon((lsObj.holdUntil || sampleT) + LIVE_LASER_FADE_MS + 60);
    }

    _markAllStudentReplayLasersEnded() {
      for (const lsObj of this._studentLiveLaserById.values()) {
        if (lsObj && lsObj._isLiveActive) {
          defineNonEnumProp(lsObj, '_isLiveActive', false);
        }
      }
    }

    _onStudentReceiveCursorPacket(pkt) {
      if (!pkt || !this.audioSyncData || !Array.isArray(this.audioSyncData.timeline)) return;
      if (typeof pkt.t === 'number') {
        this._observeHostTimestampOnStudent(pkt.t);
      }

      const tl = this.audioSyncData.timeline;
      const playMs = this._getStudentPlayoutClockMs();
      const rawT = typeof pkt.t === 'number' ? pkt.t : (playMs + LIVE_PLAYOUT_BUFFER_MS);

      let lastCur = null;
      let maxTlT = -1;
      for (let i = tl.length - 1; i >= 0; i--) {
        const item = tl[i];
        if (!item) continue;
        if (maxTlT < 0 && typeof item.t === 'number') maxTlT = item.t;
        if (!lastCur && item.type === 'cursor') lastCur = item;
        if (maxTlT >= 0 && lastCur) break;
      }

      const rawMode = String(pkt.cursorKind || pkt.mode || 'arrow');
      const isHidden = Boolean(rawMode === 'hidden' || pkt.mode === 'hidden');

      // >220ms 공백 후 원거리 커서 도착 시 현재 playMs에 직전 위치 출발 앵커를 세워 73% 공간 워프 차단
      if (
        !isHidden &&
        lastCur &&
        !lastCur.hidden &&
        typeof lastCur.t === 'number' &&
        (rawT - lastCur.t > 220) &&
        playMs > lastCur.t + 70 &&
        playMs < rawT - 24
      ) {
        const distEst = Math.hypot((Number(pkt.x) || 0) - (lastCur.x || 0), (Number(pkt.y) || 0) - (lastCur.y || 0));
        if (distEst >= 42 || Boolean(pkt.uiScreen) !== Boolean(lastCur.uiScreen)) {
          const anchorT = Math.max(lastCur.t + 1, Math.min(rawT - 20, Math.round(playMs)));
          const anchorEv = {
            ...lastCur,
            t: anchorT,
            isDrawing: false
          };
          this._insertStudentTimelineEventSorted(tl, anchorEv);
          if (anchorT > maxTlT) maxTlT = anchorT;
        }
      }

      const prevCurT = (lastCur && typeof lastCur.t === 'number') ? lastCur.t : -1;
      const sampleT = Math.max(prevCurT + 1, rawT);

      if (!isHidden && rawMode === 'laser' && pkt.laserId && pkt.laserPts) {
        const tuplePts = ensureArrayFromRtdb(pkt.laserPts);
        this._upsertStudentReplayLaserTrajectory(String(pkt.laserId), String(pkt.target || 'main_board'), tuplePts, sampleT);
      } else {
        this._markAllStudentReplayLasersEnded();
      }

      const mappedKind = isHidden ? 'arrow' : (rawMode === 'hover' ? 'arrow' : rawMode);
      const curEv = {
        t: sampleT,
        type: 'cursor',
        hidden: isHidden,
        x: Number(pkt.x) || 0,
        y: Number(pkt.y) || 0,
        color: String(pkt.color || '#00d2d3'),
        isDrawing: Boolean(!isHidden && pkt.drawing),
        isLaser: mappedKind === 'laser',
        cursorKind: mappedKind,
        pt: String(pkt.pt || 'm'),
        uiScreen: Boolean(pkt.uiScreen),
        uiBarId: pkt.uiBarId ? String(pkt.uiBarId) : '',
        uiBtnKey: pkt.uiBtnKey ? String(pkt.uiBtnKey) : ''
      };
      if (typeof pkt.unx === 'number') curEv.unx = pkt.unx;
      if (typeof pkt.uny === 'number') curEv.uny = pkt.uny;
      if (typeof pkt.bnx === 'number') curEv.bnx = pkt.bnx;
      if (typeof pkt.bny === 'number') curEv.bny = pkt.bny;
      if (pkt.tkModalId) {
        curEv.tkModalId = String(pkt.tkModalId);
        if (typeof pkt.tkNx === 'number') curEv.tkNx = pkt.tkNx;
        if (typeof pkt.tkNy === 'number') curEv.tkNy = pkt.tkNy;
      }
      if (pkt.cardKey) {
        curEv.cardKey = String(pkt.cardKey);
        if (typeof pkt.nx === 'number') curEv.nx = pkt.nx;
        if (typeof pkt.ny === 'number') curEv.ny = pkt.ny;
      }

      this._insertStudentTimelineEventSorted(tl, curEv);
      this.audioSyncData.durationMs = Math.max(this.audioSyncData.durationMs || 0, sampleT + 30000);
      this.audioSyncData._liveRev = (this.audioSyncData._liveRev || 0) + 1;
      this._bumpStudentPlayoutHorizon(sampleT + 32);
      this._studentNeedsImmediateRender = true;
      this._ensureStudentLiveViewerRaf();
    }

    _insertStudentTimelineEventSorted(tl, ev) {
      if (!Array.isArray(tl) || !ev) return;
      if (tl.length === 0 || tl[tl.length - 1].t <= ev.t) {
        tl.push(ev);
        return;
      }
      let idx = tl.length;
      while (idx > 0 && tl[idx - 1].t > ev.t) {
        idx--;
      }
      tl.splice(idx, 0, ev);
    }

    // 🎯 [키프레임 델타 패치 수신]: audioSyncData.timeline의 표준 state 이벤트로 변환해 _renderAudioReplayAtCurrentTime 단 1벌로 재생!
    _onStudentReceiveDynKfPatch(pkt) {
      if (!pkt) return;
      if (this._studentApplyingFullSnapToken) {
        this._enqueueStudentDeltaDuringFullSnap({ kind: 'dyn_kf', pkt });
        return;
      }
      if (pkt.slideUid && this._studentLiveCurrentSlideUid && pkt.slideUid !== this._studentLiveCurrentSlideUid) {
        return;
      }
      const pktSeq = (typeof pkt.seq === 'number' && Number.isFinite(pkt.seq)) ? pkt.seq : -1;
      if (pktSeq > 0 && pktSeq <= this._studentLastAppliedDynKfSeq) {
        return;
      }
      if (pktSeq > 0) {
        this._studentLastAppliedDynKfSeq = pktSeq;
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

      if (!this._studentLiveLatestTargetKf || !this.audioSyncData) {
        const initKf = JSON.parse(JSON.stringify(normPatch));
        this._studentLiveLatestTargetKf = initKf;
        const initT = typeof pkt.t === 'number' ? pkt.t : 0;
        this._syncStudentStageAndPdfMetaFromKf(initKf);
        this.audioSyncData = {
          stageW: this._liveViewerStageSize ? this._liveViewerStageSize.w : 1440,
          stageH: this._liveViewerStageSize ? this._liveViewerStageSize.h : 900,
          durationMs: Math.max(30000, initT + 30000),
          hiddenTools: this._liveViewerHiddenTools,
          initialState: JSON.parse(JSON.stringify(initKf)),
          initialStateTime: initT,
          timeline: [{ t: initT, type: 'state', state: JSON.parse(JSON.stringify(initKf)) }],
          erasedStrokes: [],
          laserStrokes: [],
          _liveRev: 1
        };
        this._bumpStudentPlayoutHorizon(initT + 32);
        this._studentNeedsImmediateRender = true;
        this._ensureStudentLiveViewerRaf();
        return;
      }

      const prevTargetSnapshot = this._studentLiveLatestTargetKf;
      const nextTargetKf = JSON.parse(JSON.stringify(prevTargetSnapshot));
      const pKeys = Object.keys(normPatch);
      for (let i = 0; i < pKeys.length; i++) {
        const k = pKeys[i];
        nextTargetKf[k] = normPatch[k];
      }
      this._studentLiveLatestTargetKf = nextTargetKf;
      this._syncStudentStageAndPdfMetaFromKf(nextTargetKf);

      const tl = this.audioSyncData.timeline;
      const playMs = this._getStudentPlayoutClockMs();
      const rawT = typeof pkt.t === 'number' ? pkt.t : (playMs + LIVE_PLAYOUT_BUFFER_MS);

      let lastStateEv = null;
      for (let i = tl.length - 1; i >= 0; i--) {
        if (tl[i] && tl[i].type === 'state' && tl[i].state) {
          lastStateEv = tl[i];
          break;
        }
      }

      // 유휴 후 드래그 재출발 시 현재 playMs 기준점에 직전 상태 출발 앵커를 세워 첫 프레임 점프 차단
      if (
        lastStateEv &&
        typeof lastStateEv.t === 'number' &&
        (rawT - lastStateEv.t > 360) &&
        playMs > lastStateEv.t + 32 &&
        playMs < rawT - 16
      ) {
        const anchorStateT = Math.max(lastStateEv.t + 1, Math.min(rawT - 16, Math.round(playMs)));
        const anchorEv = {
          t: anchorStateT,
          type: 'state',
          state: JSON.parse(JSON.stringify(lastStateEv.state))
        };
        this._insertStudentTimelineEventSorted(tl, anchorEv);
        lastStateEv = anchorEv;
      }

      const prevStateT = (lastStateEv && typeof lastStateEv.t === 'number')
        ? lastStateEv.t
        : (this.audioSyncData.initialStateTime || 0);
      const sampleT = Math.max(prevStateT + 1, rawT);

      const stateForTimeline = JSON.parse(JSON.stringify(nextTargetKf));
      const ls = nextTargetKf.lassoState;
      if (ls && ls.opId) {
        this._registerOrUpdateStudentLassoOp(ls, sampleT);
      } else {
        const endOpId = (ls && ls.endOp && ls.endOp.opId)
          ? String(ls.endOp.opId)
          : this._studentActiveLassoOpId;
        if (endOpId) {
          const trackedOp = this._studentLiveLassoOps.get(String(endOpId));
          if (stateForTimeline.lassoState && !stateForTimeline.lassoState.endOp && trackedOp && trackedOp.lastEndOp) {
            stateForTimeline.lassoState.endOp = { ...trackedOp.lastEndOp };
          }
          this._finalizeStudentLassoOpAt(endOpId, sampleT);
        }
      }

      this._insertStudentTimelineEventSorted(tl, {
        t: sampleT,
        type: 'state',
        state: stateForTimeline
      });
      this.audioSyncData.durationMs = Math.max(this.audioSyncData.durationMs || 0, sampleT + 30000);
      this.audioSyncData._liveRev = (this.audioSyncData._liveRev || 0) + 1;
      this._bumpStudentPlayoutHorizon(sampleT + 32);
      this._studentNeedsImmediateRender = true;
      this._ensureStudentLiveViewerRaf();
    }

    _pruneStudentLiveAudioSyncWindow(playMs) {
      if (!this.audioSyncData) return;
      const pNow = nowPerfMs();

      // 1) 네트워크 유실 등으로 child_added 없이 650ms 이상 종료 대기 중인 활성 획 안전 마감
      if (this._studentActiveLiveStrokes && this._studentActiveLiveStrokes.size > 0) {
        const expiredTargets = new Set();
        for (const [lk, entry] of Array.from(this._studentActiveLiveStrokes.entries())) {
          if (entry && entry.wireEndedAtPerfMs > 0 && (pNow - entry.wireEndedAtPerfMs > 650)) {
            if (entry.stroke) defineNonEnumProp(entry.stroke, '_isLiveActive', false);
            this._studentActiveLiveStrokes.delete(lk);
            expiredTargets.add(entry.target);
          }
        }
        for (const t of expiredTargets) {
          if (t === 'main' || t === 'prob' || t === 'graph') this._rebuildStudentBucketStrokes(t);
          else this._rebuildStudentExtraCardBuckets();
        }
      }

      // 2) 슬라이딩 윈도우 timeline 프루닝 (playMs - 8000ms 이전 정리 & 상한 <= 240 이벤트 O(1) 메모리 고정)
      const tl = this.audioSyncData.timeline;
      if (Array.isArray(tl) && tl.length > 8) {
        const cutoffMs = playMs - LIVE_SYNC_TIMELINE_WINDOW_MS;
        let lastStateIdx = -1;
        let lastCursorIdx = -1;
        for (let i = tl.length - 1; i >= 0; i--) {
          const ev = tl[i];
          if (!ev) continue;
          if (lastStateIdx < 0 && ev.type === 'state') lastStateIdx = i;
          if (lastCursorIdx < 0 && ev.type === 'cursor') lastCursorIdx = i;
          if (lastStateIdx >= 0 && lastCursorIdx >= 0) break;
        }
        const maxSafeCut = Math.min(
          tl.length - 2,
          lastStateIdx >= 0 ? lastStateIdx : (tl.length - 2),
          lastCursorIdx >= 0 ? lastCursorIdx : (tl.length - 2)
        );
        let cutCount = 0;
        while (cutCount < maxSafeCut) {
          const ev = tl[cutCount];
          const overCap = (tl.length - cutCount) > LIVE_SYNC_TIMELINE_MAX_EVENTS;
          const tooOld = Boolean(ev && typeof ev.t === 'number' && ev.t < cutoffMs);
          if (!overCap && !tooOld) break;
          if (ev && typeof ev.t === 'number' && ev.t > playMs - 400) break;
          cutCount++;
        }
        if (cutCount > 0) {
          let promotedStateEv = null;
          for (let i = 0; i < cutCount; i++) {
            const ev = tl[i];
            if (ev && ev.type === 'state' && ev.state) {
              promotedStateEv = ev;
            }
          }
          if (promotedStateEv) {
            this.audioSyncData.initialState = promotedStateEv.state;
            this.audioSyncData.initialStateTime = promotedStateEv.t;
          }
          tl.splice(0, cutCount);
          this.audioSyncData._liveRev = (this.audioSyncData._liveRev || 0) + 1;
        }
      }

      // 3) 소거 완료된 지우개/올가미 구 획 정리 (erasedAt + 2500ms 경과 후 메모리 해제)
      const erased = this.audioSyncData.erasedStrokes;
      if (Array.isArray(erased) && erased.length > 0) {
        for (let i = erased.length - 1; i >= 0; i--) {
          const es = erased[i];
          if (!es || (typeof es.erasedAt === 'number' && playMs > es.erasedAt + LIVE_ERASED_RETENTION_MS)) {
            erased.splice(i, 1);
          }
        }
      }

      // 4) 페이드아웃 완료된 레이저 획 정리
      const lasers = this.audioSyncData.laserStrokes;
      if (Array.isArray(lasers) && lasers.length > 0) {
        for (let i = lasers.length - 1; i >= 0; i--) {
          const ls = lasers[i];
          const expireAt = ((ls && (ls.holdUntil || ls.tEnd)) || 0) + LIVE_LASER_FADE_MS + 450;
          if (!ls || (!ls._isLiveActive && playMs > expireAt)) {
            if (ls && ls._liveLaserId) {
              this._studentLiveLaserById.delete(ls._liveLaserId);
            }
            lasers.splice(i, 1);
          }
        }
      }

      // 5) 완료된 올가미 오퍼레이션 메타 정리
      if (this._studentLiveLassoOps && this._studentLiveLassoOps.size > 0) {
        for (const [opId, op] of Array.from(this._studentLiveLassoOps.entries())) {
          if (op && typeof op.endMs === 'number' && playMs > op.endMs + LIVE_ERASED_RETENTION_MS) {
            this._studentLiveLassoOps.delete(opId);
          }
        }
      }
    }

    _ensureStudentLiveViewerRaf() {
      if (this._studentLiveRafId || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      if (typeof requestAnimationFrame !== 'function') return;
      this._studentLiveRafId = requestAnimationFrame((ts) => this._runStudentLiveViewerRafFrame(ts));
    }

    // 🎬 [학생 라이브 뷰어 단일 리플레이 렌더 프레임]:
    //   - 180ms 등속 PLL 클럭(playMs) -> this.audioPlayCurrentMs 주입
    //   - 8초 슬라이딩 윈도우 프루닝 후 오직 순정 _renderAudioReplayAtCurrentTime() 단 1벌로 화면 전체 합성!
    _runStudentLiveViewerRafFrame(perfTs) {
      this._studentLiveRafId = null;
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      const ts = (typeof perfTs === 'number') ? perfTs : nowPerfMs();
      const playMs = this._getStudentPlayoutClockMs(ts);
      this.audioPlayCurrentMs = playMs;
      this._studentNeedsImmediateRender = false;

      if (this.audioSyncData && typeof this._renderAudioReplayAtCurrentTime === 'function') {
        this._pruneStudentLiveAudioSyncWindow(playMs);
        this._ensureStudentAllCardCanvasesHiDpi();
        this._renderAudioReplayAtCurrentTime();
        this._ensureStudentAllCardCanvasesHiDpi();
      }

      const keepAlive = Boolean(
        this._studentNeedsImmediateRender ||
        (this._studentActiveLiveStrokes && this._studentActiveLiveStrokes.size > 0) ||
        playMs < ((this._studentMaxPlayoutTargetMs || 0) + 36) ||
        (typeof this._isReplayToolkitTimerActivelyTicking === 'function' && this._isReplayToolkitTimerActivelyTicking())
      );
      if (keepAlive) {
        this._studentLiveRafId = requestAnimationFrame((nextTs) => this._runStudentLiveViewerRafFrame(nextTs));
      }
    }

    _setStudentScreenAnnotatePauseBanner(paused) {
      const nextPaused = Boolean(paused && this._isStudentLiveViewerActive && !this._studentLiveEnded);
      this._studentLiveScreenPaused = nextPaused;
      if (nextPaused) {
        if (this._studentActiveLiveStrokes && this._studentActiveLiveStrokes.size > 0) {
          const affected = new Set();
          for (const entry of this._studentActiveLiveStrokes.values()) {
            if (entry) {
              if (entry.stroke) defineNonEnumProp(entry.stroke, '_isLiveActive', false);
              affected.add(entry.target);
            }
          }
          this._studentActiveLiveStrokes.clear();
          for (const t of affected) {
            if (t === 'main' || t === 'prob' || t === 'graph') this._rebuildStudentBucketStrokes(t);
            else this._rebuildStudentExtraCardBuckets();
          }
        }
        this._markAllStudentReplayLasersEnded();
        if (this.audioSyncData && Array.isArray(this.audioSyncData.timeline)) {
          const pauseT = Math.max(
            this._getStudentPlayoutClockMs(),
            this._getStudentEstimatedHostNowMs()
          );
          this._insertStudentTimelineEventSorted(this.audioSyncData.timeline, {
            t: pauseT,
            type: 'cursor',
            hidden: true,
            x: 0,
            y: 0
          });
          this.audioSyncData._liveRev = (this.audioSyncData._liveRev || 0) + 1;
        }
        if (typeof this._clearAudioReplaySmartUiState === 'function') {
          this._clearAudioReplaySmartUiState();
        }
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
        this._syncStudentLivePhoneFullscreenUI();
        return;
      }
      hud.style.display = 'inline-flex';
      hud.classList.add('is-active');
      hud.classList.toggle('is-reconnecting', Boolean(isReconnecting));
      const lbl = document.getElementById('lblLiveStudentBadge');
      if (lbl) {
        lbl.textContent = isReconnecting ? '재연결 중...' : 'LIVE';
      }
      this._syncStudentLivePhoneFullscreenUI();
    }

    _showStudentLiveStatusOverlay(kind, title, desc) {
      if (typeof document === 'undefined') return;
      this._dismissStudentLiveEntryGate();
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
      this._dismissStudentLiveEntryGate();
      this._exitStudentLiveNativeFullscreenSync();

      if (this._studentExternalHandoffRecoverTimer) {
        clearTimeout(this._studentExternalHandoffRecoverTimer);
        this._studentExternalHandoffRecoverTimer = null;
      }
      this._studentExternalHandoffPauseUntilMs = 0;
      this._studentLivePresenceRoomRef = null;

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

      if (typeof document !== 'undefined') {
        if (this._studentLiveVisibilityBound) {
          document.removeEventListener('visibilitychange', this._studentLiveVisibilityBound);
          this._studentLiveVisibilityBound = null;
        }
        if (this._studentLiveFullscreenBound) {
          document.removeEventListener('fullscreenchange', this._studentLiveFullscreenBound);
          document.removeEventListener('webkitfullscreenchange', this._studentLiveFullscreenBound);
          this._studentLiveFullscreenBound = null;
        }
      }
      if (typeof window !== 'undefined') {
        if (this._studentLiveOrientationBound) {
          window.removeEventListener('orientationchange', this._studentLiveOrientationBound);
          this._studentLiveOrientationBound = null;
        }
        if (this._studentLiveResizeBound) {
          window.removeEventListener('resize', this._studentLiveResizeBound);
          this._studentLiveResizeBound = null;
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
        this._isAudioReplayActive = false;
        this.audioSyncData = null;
        this._lastAppliedAudioStateObj = null;
        this._currentAppliedAudioKeyframe = null;
        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.remove('audio-replay-active');
        }

        this._studentActiveLiveStrokes.clear();
        this._studentLiveLaserById.clear();
        this._studentLiveLassoOps.clear();
        this._studentActiveLassoOpId = '';
        this._studentLiveLatestTargetKf = null;
        this._studentMaxPlayoutTargetMs = 0;
        this._studentLiveLatestRemoteSeq = -1;
        this._studentLastAppliedDynKfSeq = -1;
        this._studentFullSnapReqToken++;
        this._studentApplyingFullSnapToken = 0;
        this._studentPendingDeltasDuringSnap = [];
        this._studentLiveAssetCache.clear();
        this._studentLiveAssetInflight.clear();
        this._cleanupAllStudentMountedLivePdfDocs();
        this._studentLiveInksMaps.main.clear();
        this._studentLiveInksMaps.prob.clear();
        this._studentLiveInksMaps.graph.clear();
        this._studentLiveInksMaps.extraByUid.clear();
        this._studentHydratedBuckets.main.clear();
        this._studentHydratedBuckets.prob.clear();
        this._studentHydratedBuckets.graph.clear();
        this._studentHydratedBuckets.extraByUid.clear();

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
        if (typeof this._clearAudioReplaySmartUiState === 'function') {
          this._clearAudioReplaySmartUiState();
        }
        if (typeof this._releaseAudioReplayInkCanvases === 'function') {
          this._releaseAudioReplayInkCanvases();
        }
        if (typeof this.syncLassoActionBarUI === 'function') {
          this.syncLassoActionBarUI();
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
        customTitle || '실시간 화면 공유가 종료되었습니다.',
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
