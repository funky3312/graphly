/**
 * Graphly - Silent Real-Time Vector Blackboard Link & Live Mirroring Module (app-live.js)
 * Phase 1: On-Demand Firebase RTDB (asia-southeast1), Tier Room Lifecycle, #modalShare Entry & Top HUD LIVE Pill (🔗 · QR · Reconnect Guard)
 * Phase 2: 60fps Progressive Vector Broadcaster (Main + Card Ink O(1) Key-Map Sync, 5-Layer Cost Defense) & ?live= Student Silent Viewer
 * Phase 3: Real-Device Edge-Case Hardening (Call/Kakao In-App Resume, Orientation Settle, Simultaneous Audio Recording, Desktop Screen-Annotate Guard & 60m+ Zero-Leak)
 * Phase 4 (/x Audit Pinpoint Hardening): Student Camera Pan/Zoom Ink Re-bake & 60fps GPU Blit, Lasso/Arc 50Hz Burst Guard, Idempotent Cumulative dynKf, RTDB ServerTimeOffset Clock-Skew Defense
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
  const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
  const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;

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
    '_isShiftLine',
    '_isQuickShapeStroke',
    '_instantShapeType',
    '_isPipCardSnapshot',
    '_pipCardW',
    '_pipCardH'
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

  const CONTINUOUS_NUMERIC_KF_KEYS = [
    'panX', 'panY', 'zoomLevel', 'xSpan', 'ySpan',
    'boardPanX', 'boardPanY', 'boardZoom', 'boardZoomOffsetX', 'boardZoomOffsetY',
    'probCardBaseX', 'probCardBaseY', 'probCardW',
    'graphCardBaseX', 'graphCardBaseY', 'graphCardW',
    'pillRemoteLeft', 'pillRemoteTop', 'drawerScrollTop', 'funcGridScrollTop'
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
      this._liveOutsideQrDismissBound = null;
      this._liveEscQrDismissBound = null;
      this._liveCopyBtnResetTimer = null;

      // Phase 2 & 3 호스트 송신 · 스크린 판서 일시 대기 상태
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
      this._hostPointerState = { x: -1, y: -1, pointerType: 'mouse', inside: false, down: false, overLivePill: false, updatedAt: 0 };
      this._hostPointerMoveBound = null;
      this._hostPointerDownBound = null;
      this._hostPointerUpBound = null;
      this._hostPointerLeaveBound = null;
      this._hostBaseKfFieldJson = new Map();
      this._hostDirtyDynKfState = null;
      this._hostLastHiddenToolsJson = '';
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';

      // Phase 2 & 3 학생 라이브 뷰어 상태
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
      this._studentLiveInksMaps = { main: new Map(), prob: new Map(), graph: new Map(), extraByUid: new Map() };
      this._studentLiveActiveStroke = null;
      this._studentLiveCursorTarget = null;
      this._studentLiveCursorDisplay = { x: 0, y: 0, initialized: false, visible: false };
      this._studentLiveLaserTracker = new Map();
      this._studentLiveDisplayKf = null;
      this._studentLiveTargetKf = null;
      this._studentLivePendingNumericLerp = false;
      this._studentLivePendingToolkitLerp = false;
      this._studentLastInkCameraSig = '';
      this._studentLiveWasCameraLerping = false;
      this._studentLiveRafId = null;
      this._studentLiveLastRafMs = 0;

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
            // 투명 스크린 판서에서 필기/리모컨 조작이 이루어지는 동안에는 수업 중이므로 무입력 종료 타이머 갱신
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

    _hookStudentLiveLassoOverlay() {
      const origDrawLasso = this.drawLassoOverlay;
      if (typeof origDrawLasso === 'function' && !origDrawLasso._liveViewerWrapped) {
        const wrappedLasso = function (ctx) {
          if (this._isStudentLiveViewerActive) {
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

      const btnQr = document.getElementById('btnLivePillToggleQr');
      if (btnQr && !btnQr._liveBound) {
        btnQr._liveBound = true;
        btnQr.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.toggleLiveBroadcastQrPopover();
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

      // Phase 2 송신 엔진 초기화 및 초기 풀 스냅샷 1회 송출
      this._startHostLiveStreamLoops();
      this._pushHostFullLiveSnapshot('room_start').catch(() => { });

      // 실시간 시청자 슬롯(0 ~ maxViewers-1) 카운트 구독
      this._livePresenceHandler = (snap) => {
        if (!this.isLiveBroadcasting || this._liveRoomId !== roomId) return;
        this._livePresenceRawMap = snap && snap.exists() ? (snap.val() || null) : null;
        this._recomputeActiveLiveViewerCount();
      };
      presenceRef.on('value', this._livePresenceHandler);

      // 와이파이 순단 감지 (.info/connected) 및 재연결 자동 복구 (350ms 미만 초단기 순단도 100% 재송출 보장)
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
      this.closeLiveBroadcastQrPopover();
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
      const lblQrMeta = document.getElementById('lblLiveQrPopoverMeta');

      if (lblBadge) {
        lblBadge.textContent = this._liveIsRtdbReconnecting
          ? '재연결 중...'
          : (this._hostInScreenAnnotatePause ? '일시 대기' : 'LIVE');
      }
      if (lblViewers) {
        lblViewers.textContent = `${this._liveViewerCount}명 시청`;
      }
      if (lblQrMeta) {
        lblQrMeta.textContent = `동시 최대 ${this._liveMaxViewers}명 · 현재 ${this._liveViewerCount}명 시청 중`;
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

    toggleLiveBroadcastQrPopover(forceState = null) {
      if (typeof document === 'undefined' || !this.isLiveBroadcasting) return;
      const pop = document.getElementById('liveBroadcastQrPopover');
      const btnQr = document.getElementById('btnLivePillToggleQr');
      if (!pop || !btnQr) return;

      const isCurrentlyOpen = pop.style.display !== 'none';
      const nextOpen = (typeof forceState === 'boolean') ? forceState : !isCurrentlyOpen;

      if (!nextOpen) {
        this.closeLiveBroadcastQrPopover();
        return;
      }

      this._renderLiveBroadcastMiniQrCanvas();
      pop.style.display = 'flex';
      btnQr.classList.add('is-open');
      btnQr.setAttribute('aria-expanded', 'true');
    }

    closeLiveBroadcastQrPopover() {
      if (typeof document === 'undefined') return;
      const pop = document.getElementById('liveBroadcastQrPopover');
      const btnQr = document.getElementById('btnLivePillToggleQr');
      if (pop) pop.style.display = 'none';
      if (btnQr) {
        btnQr.classList.remove('is-open');
        btnQr.setAttribute('aria-expanded', 'false');
      }
    }

    _renderLiveBroadcastMiniQrCanvas() {
      if (typeof document === 'undefined' || !this._liveRoomUrl) return false;
      const canvas = document.getElementById('liveBroadcastQrCanvas');
      const MQR = (typeof window !== 'undefined' && window.MiniQRCode)
        ? window.MiniQRCode
        : (typeof MiniQRCode !== 'undefined' ? MiniQRCode : null);
      if (!canvas || !MQR || typeof MQR.drawToCanvas !== 'function') return false;
      try {
        MQR.drawToCanvas(this._liveRoomUrl, canvas, {
          size: 180,
          padding: 10,
          fgColor: '#0f172a',
          bgColor: '#ffffff'
        });
        return true;
      } catch (_) {
        return false;
      }
    }

    _attachHostLiveSafetyTrackers() {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;

      // capture: true로 등록하여 문제 카드·시각화 모달 내부의 stopPropagation()에 가로막히지 않고 모든 수업 입력을 100% 감지
      this._liveActivityTrackerBound = () => {
        this._liveLastHostInputAtMs = Date.now();
        this._liveIdleWarnShown = false;
      };
      window.addEventListener('pointerdown', this._liveActivityTrackerBound, { capture: true, passive: true });
      window.addEventListener('keydown', this._liveActivityTrackerBound, { capture: true, passive: true });
      window.addEventListener('wheel', this._liveActivityTrackerBound, { capture: true, passive: true });
      window.addEventListener('touchstart', this._liveActivityTrackerBound, { capture: true, passive: true });

      // 아이패드 Safari / 태블릿 선생님이 전화·메신저 전환 후 복귀하거나 네트워크가 복구될 때 즉시 소켓 및 스냅샷 점검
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

      this._liveOutsideQrDismissBound = (ev) => {
        const pop = document.getElementById('liveBroadcastQrPopover');
        if (!pop || pop.style.display === 'none') return;
        const pill = document.getElementById('liveBroadcastStatusPill');
        if (pill && ev && ev.target && pill.contains(ev.target)) return;
        this.closeLiveBroadcastQrPopover();
      };
      document.addEventListener('pointerdown', this._liveOutsideQrDismissBound, { capture: true, passive: true });

      this._liveEscQrDismissBound = (ev) => {
        if (!ev || ev.key !== 'Escape') return;
        const pop = document.getElementById('liveBroadcastQrPopover');
        if (!pop || pop.style.display === 'none') return;
        ev.stopPropagation();
        this.closeLiveBroadcastQrPopover();
      };
      window.addEventListener('keydown', this._liveEscQrDismissBound, true);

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
        if (this._liveEscQrDismissBound) {
          window.removeEventListener('keydown', this._liveEscQrDismissBound, true);
          this._liveEscQrDismissBound = null;
        }
        if (this._liveUnloadCleanupBound) {
          window.removeEventListener('pagehide', this._liveUnloadCleanupBound);
          window.removeEventListener('beforeunload', this._liveUnloadCleanupBound);
          this._liveUnloadCleanupBound = null;
        }
      }
      if (typeof document !== 'undefined') {
        if (this._liveVisibilityResumeBound) {
          document.removeEventListener('visibilitychange', this._liveVisibilityResumeBound);
          this._liveVisibilityResumeBound = null;
        }
        if (this._liveOutsideQrDismissBound) {
          document.removeEventListener('pointerdown', this._liveOutsideQrDismissBound, { capture: true });
          this._liveOutsideQrDismissBound = null;
        }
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

      this._teardownHostLiveListenersOnly();
      this._stopHostLiveStreamLoops();

      this.closeLiveBroadcastQrPopover();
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
    // 📡 [Phase 2 - Part A]: 선생님 실시간 벡터 송신 엔진 (Host Broadcaster)
    //   - 5중 서버비 방어: 0명 휴면 · 3단 적응형 주기 · O(1) 키맵 증분 커밋 · 4KB 획 상한 · 220ms 슬라이드 디바운스
    // =========================================================================

    _getHostAdaptiveCadence() {
      const vc = Math.max(0, Number(this._liveViewerCount) || 0);
      if (vc <= 2) {
        // 1~2명 초고속 모드 (1:1 전화 클리닉 & 교실 PC 셀프 무선 미러링)
        return { strokeMs: 45, cursorMs: 50, hoverMs: 55, hoverMinDist: 1.5, dynKfMs: 60 };
      }
      if (vc <= 9) {
        // 3~9명 표준 소그룹 모드
        return { strokeMs: 65, cursorMs: 75, hoverMs: 90, hoverMinDist: 3.0, dynKfMs: 85 };
      }
      // 10~30명 다인원 비용 방어 모드 (호버 트래픽 75%+ 절감)
      return { strokeMs: 85, cursorMs: 85, hoverMs: 180, hoverMinDist: 10.0, dynKfMs: 110 };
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
      const probTag = kf.probCardVisible ? `P:${kf.probCardUid || 'prob_primary'}` : 'P:0';
      const graphTag = kf.graphCardVisible ? `G:${kf.graphCardUid || 'graph_primary'}` : 'G:0';
      const epUids = Array.isArray(kf.extraProbStates)
        ? kf.extraProbStates.map((s) => (s && s.uid) || '').join(',')
        : '';
      const egUids = Array.isArray(kf.extraGraphStates)
        ? kf.extraGraphStates.map((s) => (s && s.uid) || '').join(',')
        : '';
      const pdfTag = kf.pdfBoardLayout ? `PDF:${kf.pdfBoardLayout.pageNum || 1}` : 'PDF:0';
      return `${probTag}|${graphTag}|EP:${epUids}|EG:${egUids}|${pdfTag}`;
    }

    _startHostLiveStreamLoops() {
      this._stopHostLiveStreamLoops();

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
      this._hostLastHiddenToolsJson = '';
      this._hostLastCardTopologySig = '';
      this._hostFullSnapshotInFlight = false;
      this._hostPendingFullSnapshotReason = '';

      const idInfo = this._getCurrentHostSlideIdentity();
      this._hostActiveSlideUid = idInfo.slideUid;
      this._hostActiveSlideSig = idInfo.slideSig;

      // 패시브 캡처 포인터 추적기 (카드·시각화 모달 stopPropagation 우회 + 입필 지연 0.00ms)
      if (typeof window !== 'undefined') {
        const updatePtr = (ev, isDownOverride = null) => {
          if (!ev || typeof ev.clientX !== 'number' || typeof ev.clientY !== 'number') return;
          let sx = ev.clientX;
          let sy = ev.clientY;
          if (this.canvas && typeof this.canvas.getBoundingClientRect === 'function') {
            const cRect = this.canvasRect || this.canvas.getBoundingClientRect();
            if (cRect && cRect.width > 0) {
              sx = ev.clientX - cRect.left;
              sy = ev.clientY - cRect.top;
            }
          }
          const tEl = ev.target;
          this._hostPointerState.overLivePill = Boolean(tEl && typeof tEl.closest === 'function' && tEl.closest('#liveBroadcastStatusPill'));
          this._hostPointerState.x = r1(sx);
          this._hostPointerState.y = r1(sy);
          this._hostPointerState.pointerType = String(ev.pointerType || 'mouse');
          this._hostPointerState.inside = true;
          this._hostPointerState.updatedAt = Date.now();
          if (typeof isDownOverride === 'boolean') {
            this._hostPointerState.down = isDownOverride;
          }
        };

        this._hostPointerMoveBound = (ev) => updatePtr(ev, null);
        this._hostPointerDownBound = (ev) => updatePtr(ev, true);
        this._hostPointerUpBound = (ev) => {
          updatePtr(ev, false);
          if (ev && ev.pointerType === 'touch') {
            this._hostPointerState.inside = false;
          }
        };
        this._hostPointerLeaveBound = () => {
          this._hostPointerState.inside = false;
          this._hostPointerState.down = false;
          this._hostPointerState.overLivePill = false;
        };

        window.addEventListener('pointermove', this._hostPointerMoveBound, { capture: true, passive: true });
        window.addEventListener('pointerdown', this._hostPointerDownBound, { capture: true, passive: true });
        window.addEventListener('pointerup', this._hostPointerUpBound, { capture: true, passive: true });
        window.addEventListener('pointercancel', this._hostPointerUpBound, { capture: true, passive: true });
        if (typeof document !== 'undefined') {
          document.addEventListener('pointerleave', this._hostPointerLeaveBound, { passive: true });
        }
      }

      // 20ms 경량 샘플러 루프 (인원별 45~180ms 적응형 게이트 적용)
      this._hostLiveLoopTimer = setInterval(() => {
        this._tickHostLiveBroadcaster();
      }, 20);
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
      }
      if (typeof document !== 'undefined' && this._hostPointerLeaveBound) {
        document.removeEventListener('pointerleave', this._hostPointerLeaveBound);
        this._hostPointerLeaveBound = null;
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
        img.crossOrigin = 'anonymous';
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

    async _prepareAndUploadHostLiveAsset(source) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || !source) return '';
      const roomRef = this._liveRoomRef;

      let compressedUrl = '';
      if (source.canvas && source.canvas.width > 2 && source.canvas.height > 2) {
        if (this._hostPdfCanvasWeakCache && this._hostPdfCanvasWeakCache.has(source.canvas)) {
          const cached = this._hostPdfCanvasWeakCache.get(source.canvas);
          if (cached && cached.hash) {
            if (!this._hostUploadedAssetHashes.has(cached.hash) && cached.url) {
              await roomRef.child('assets').child(cached.hash).set(cached.url);
              this._hostUploadedAssetHashes.add(cached.hash);
            }
            return cached.hash;
          }
        }
        compressedUrl = this._encodeSourceDrawableUnderLimit(
          source.canvas,
          source.canvas.width,
          source.canvas.height,
          Boolean(source.fillWhiteBg)
        );
        if (compressedUrl) {
          const hash = computeLiveAssetHash(compressedUrl);
          if (this._hostPdfCanvasWeakCache) {
            this._hostPdfCanvasWeakCache.set(source.canvas, { hash, url: compressedUrl });
          }
          if (!this._hostUploadedAssetHashes.has(hash)) {
            await roomRef.child('assets').child(hash).set(compressedUrl);
            this._hostUploadedAssetHashes.add(hash);
          }
          return hash;
        }
      }

      const rawUrl = String(source.dataUrl || '').trim();
      if (!rawUrl || rawUrl === LIVE_TRANSPARENT_1PX_GIF || !rawUrl.startsWith('data:image/')) {
        return '';
      }
      // 장시간(60분+) 수업 메모리 보호: 수 MB 원본 rawUrl 통째로 Map 키에 고정(Pinning)하지 않고 25자 지문 해시 키 + LRU 상한 사용
      const rawUrlFingerprint = computeLiveAssetHash(rawUrl);
      if (rawUrlFingerprint && this._hostRawUrlToAssetHash.has(rawUrlFingerprint)) {
        const knownHash = this._hostRawUrlToAssetHash.get(rawUrlFingerprint);
        if (knownHash && this._hostUploadedAssetHashes.has(knownHash)) {
          this._hostRawUrlToAssetHash.delete(rawUrlFingerprint);
          this._hostRawUrlToAssetHash.set(rawUrlFingerprint, knownHash);
          return knownHash;
        }
      }

      if (rawUrl.length <= LIVE_ASSET_MAX_CHARS) {
        compressedUrl = rawUrl;
      } else {
        let drawable = (source.imgEl && source.imgEl.complete && source.imgEl.naturalWidth > 2)
          ? source.imgEl
          : null;
        if (!drawable) {
          drawable = await this._loadImageElementForCompress(rawUrl);
        }
        if (drawable) {
          const nw = drawable.naturalWidth || drawable.width || 800;
          const nh = drawable.naturalHeight || drawable.height || 600;
          compressedUrl = this._encodeSourceDrawableUnderLimit(drawable, nw, nh, Boolean(source.fillWhiteBg));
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
          canvas: (activePdfBoard.canvas && activePdfBoard.canvas.width > 2) ? activePdfBoard.canvas : null,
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

      // 2) 기본 문제 카드 (#problemCardWidget)
      const pWidget = (typeof document !== 'undefined') ? document.getElementById('problemCardWidget') : null;
      const pImgEl = (typeof document !== 'undefined') ? document.getElementById('problemCardImg') : null;
      const pTitleEl = (typeof document !== 'undefined') ? document.getElementById('problemCardTitle') : null;
      if (pWidget && this.problemCardData && pWidget.style.display !== 'none') {
        const pUrl = (pImgEl && pImgEl.getAttribute('src') ? pImgEl.src : '') || this.problemCardData.imgUrl || '';
        const pHash = await this._prepareAndUploadHostLiveAsset({
          dataUrl: pUrl,
          imgEl: pImgEl,
          fillWhiteBg: false
        });
        if (pHash) {
          refs.prob = {
            uid: String(this.problemCardUid || pWidget._cardUid || 'prob_primary'),
            assetHash: pHash,
            aspect: r3(this.problemCardAspect || 0.65),
            titleText: String((pTitleEl && pTitleEl.textContent) || '문제').slice(0, 80),
            pageNum: Number(this.problemCardData.pageNum) || 1
          };
        }
      }

      // 3) 추가 문제 카드 (extraProblemCards)
      if (Array.isArray(this.extraProblemCards)) {
        for (let i = 0; i < this.extraProblemCards.length; i++) {
          const c = this.extraProblemCards[i];
          if (!c || !c.el) continue;
          const uid = String(c.cardUid || c.el._cardUid || `eprob_${i}`);
          const imgEl = c.el.querySelector('.problem-card-img');
          const tEl = c.el.querySelector('.card-title-text');
          const eUrl = (imgEl && imgEl.getAttribute('src')) ? imgEl.src : '';
          const eHash = await this._prepareAndUploadHostLiveAsset({
            dataUrl: eUrl,
            imgEl,
            fillWhiteBg: false
          });
          if (eHash) {
            refs.extraProbs.push({
              uid,
              assetHash: eHash,
              aspect: r3((imgEl && imgEl.naturalWidth > 0) ? (imgEl.naturalHeight / imgEl.naturalWidth) : 0.65),
              titleText: String((tEl && tEl.textContent) || '문제').slice(0, 80),
              cardW: r1(parseFloat(c.el.style.width) || c.el.offsetWidth || 480),
              isPdfPageCard: Boolean(c.isPdfPageCard),
              pageNum: Number(c.pdfPageNum) || 1
            });
          }
        }
      }

      // 4) 기본 그래프 카드 (#graphCardWidget — 래스터 스튜디오 폴백 이미지가 있을 경우 함께 동기화)
      const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
      const gImgEl = (typeof document !== 'undefined') ? document.getElementById('graphCardImg') : null;
      const gTitleEl = (typeof document !== 'undefined') ? document.getElementById('graphCardTitle') : null;
      if (gWidget && this._hasPrimaryGraphCard && this.graphCardData && gWidget.style.display !== 'none') {
        const gUrl = (gImgEl && gImgEl.getAttribute('src') ? gImgEl.src : '') || this.graphCardData.dataUrl || this.graphCardData.imgUrl || '';
        const gHash = (gUrl && gUrl !== LIVE_TRANSPARENT_1PX_GIF)
          ? await this._prepareAndUploadHostLiveAsset({ dataUrl: gUrl, imgEl: gImgEl, fillWhiteBg: false })
          : '';
        refs.graph = {
          uid: String(this.graphCardUid || gWidget._cardUid || 'graph_primary'),
          assetHash: gHash || '',
          aspect: r3(this.graphCardAspect || 0.82),
          titleText: String((gTitleEl && gTitleEl.textContent) || '#1').slice(0, 80)
        };
      }

      // 5) 추가 그래프 카드 (extraGraphCards — UID 매칭 메타 및 래스터 에셋)
      if (Array.isArray(this.extraGraphCards)) {
        for (let i = 0; i < this.extraGraphCards.length; i++) {
          const c = this.extraGraphCards[i];
          if (!c || !c.el) continue;
          const uid = String(c.cardUid || c.el._cardUid || `egraph_${i}`);
          const imgEl = c.el.querySelector('.problem-card-img');
          const tEl = c.el.querySelector('.card-title-text');
          const egUrl = (imgEl && imgEl.getAttribute('src')) ? imgEl.src : '';
          const egHash = (egUrl && egUrl !== LIVE_TRANSPARENT_1PX_GIF)
            ? await this._prepareAndUploadHostLiveAsset({ dataUrl: egUrl, imgEl, fillWhiteBg: false })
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

      // 6) 메인 칠판 도장 스탬프(isProblemStamp / isGraphStamp) 이미지 분리 업로드
      if (Array.isArray(this.inkStrokes)) {
        for (let i = 0; i < this.inkStrokes.length; i++) {
          const st = this.inkStrokes[i];
          if (!st || (!st.isProblemStamp && !st.isGraphStamp) || !st.graphStamp || !st.graphStamp.dataUrl) continue;
          if (!st.graphStamp._liveAssetHash) {
            const stHash = await this._prepareAndUploadHostLiveAsset({
              dataUrl: st.graphStamp.dataUrl,
              fillWhiteBg: false
            });
            if (stHash) {
              try {
                Object.defineProperty(st.graphStamp, '_liveAssetHash', {
                  value: stHash,
                  writable: true,
                  configurable: true,
                  enumerable: false
                });
              } catch (_) { }
            }
          }
        }
      }

      return refs;
    }

    _detectHostActiveUncommittedStroke() {
      // 1) 메인 칠판 활성 획 (app-canvas.js:2580 pointerdown 즉시 inkStrokes 마지막에 push됨)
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

      // 2) 문제/그래프 카드 위 활성 획 (app-cards.js:2716~ pointerdown 즉시 배열 마지막에 push되며, 지우개 중에는 기존 확정 획에 _liveCommittedKey가 있으므로 오인 0%)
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
      try {
        Object.defineProperty(stroke, '_liveRuntimeUid', {
          value: uid,
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        stroke._liveRuntimeUid = uid;
      }
      return uid;
    }

    _ensureHostStrokeKey(stroke) {
      if (!stroke || typeof stroke !== 'object') return '';
      if (stroke._liveCommittedKey) return stroke._liveCommittedKey;
      const nextKey = `s_${String(++this._hostStrokeKeySeq).padStart(6, '0')}`;
      try {
        Object.defineProperty(stroke, '_liveCommittedKey', {
          value: nextKey,
          writable: true,
          configurable: true,
          enumerable: false
        });
      } catch (_) {
        stroke._liveCommittedKey = nextKey;
      }
      return nextKey;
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
        stampSig = `${r3(gs.x)},${r3(gs.y)},${r3(gs.w)},${r3(gs.h)},${gs._liveAssetHash || ''}`;
      }
      return `${len}|${fmtPt(p0)}|${fmtPt(pM)}|${fmtPt(pL)}|${stroke.color || ''}|${r1(stroke.size || 0)}|${stroke.isShape ? 1 : 0}|${shapeSig}|${stampSig}`;
    }

    _quantizeStrokePointsToTuples(points, isCard, isBoardTarget, maxPointsCap = 420) {
      if (!Array.isArray(points) || points.length === 0) return [];
      const len = points.length;
      const stride = len > maxPointsCap ? Math.max(1, Math.floor(len / maxPointsCap)) : 1;
      const tuples = [];
      for (let i = 0; i < len; i += stride) {
        const pt = points[i];
        if (!pt) continue;
        if (isCard) {
          const nx = r4(pt.nx);
          const ny = r4(pt.ny);
          const p = r3(typeof pt.p === 'number' ? pt.p : 0.5);
          if (typeof pt.mx === 'number' && typeof pt.my === 'number') {
            tuples.push([nx, ny, p, r4(pt.mx), r4(pt.my)]);
          } else {
            tuples.push([nx, ny, p]);
          }
        } else {
          const x = isBoardTarget ? r1(pt.x) : r4(pt.x);
          const y = isBoardTarget ? r1(pt.y) : r4(pt.y);
          const p = r3(typeof pt.p === 'number' ? pt.p : 0.5);
          tuples.push([x, y, p]);
        }
      }
      if (stride > 1 && len > 1) {
        const lastPt = points[len - 1];
        if (lastPt) {
          if (isCard) {
            const p = r3(typeof lastPt.p === 'number' ? lastPt.p : 0.5);
            if (typeof lastPt.mx === 'number' && typeof lastPt.my === 'number') {
              tuples.push([r4(lastPt.nx), r4(lastPt.ny), p, r4(lastPt.mx), r4(lastPt.my)]);
            } else {
              tuples.push([r4(lastPt.nx), r4(lastPt.ny), p]);
            }
          } else {
            tuples.push([
              isBoardTarget ? r1(lastPt.x) : r4(lastPt.x),
              isBoardTarget ? r1(lastPt.y) : r4(lastPt.y),
              r3(typeof lastPt.p === 'number' ? lastPt.p : 0.5)
            ]);
          }
        }
      }
      return tuples;
    }

    _serializeCommittedStrokeForRtdb(stroke, isCard = false, isPipGraphCard = false, cardRef = null) {
      if (!stroke) return null;
      if (isCard && isPipGraphCard && typeof this._ensurePipCardInkMathCoords === 'function') {
        try { this._ensurePipCardInkMathCoords(cardRef || 'primary', false, stroke); } catch (_) { }
      }
      const isBoardTarget = !isCard && ((stroke.target || 'board') === 'board');
      const pts = this._quantizeStrokePointsToTuples(stroke.points, isCard, isBoardTarget, 420);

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
        pts
      };

      if (typeof stroke.highlighterSize === 'number') {
        payload.highlighterSize = r1(stroke.highlighterSize);
      }
      if (!isCard) {
        payload.layerTarget = stroke.target || 'board';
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
        const cleanStamp = sanitizeForRtdb({
          ...gs,
          dataUrl: (!assetHash && gs.dataUrl && gs.dataUrl.length <= 120000) ? gs.dataUrl : ''
        });
        if (cleanStamp) {
          if (assetHash) cleanStamp.assetHash = assetHash;
          payload.graphStamp = cleanStamp;
        }
      }

      return sanitizeForRtdb(payload);
    }

    // 단일 liveStroke 패킷이 4KB를 절대 넘지 않도록 앞부분 고정 구간 적응형 데시메이션 + 꼬리 40점 원본 보존
    _buildLiveStrokeStreamPacket(activeInfo) {
      if (!activeInfo || !activeInfo.stroke) return null;
      const { target, stroke, isCard, isPipGraphCard, cardRef } = activeInfo;
      if (isCard && isPipGraphCard && stroke.isShape && typeof this._ensurePipCardInkMathCoords === 'function') {
        try { this._ensurePipCardInkMathCoords(cardRef || 'primary', false, stroke); } catch (_) { }
      }

      const rawPts = Array.isArray(stroke.points) ? stroke.points : [];
      const totalLen = rawPts.length;
      const isBoardTarget = !isCard && ((stroke.target || 'board') === 'board');

      let outPts = [];
      let headFixedCount = 0;
      const TAIL_KEEP = 40;
      const MAX_HEAD_SAMPLES = 64;

      if (stroke.isShape) {
        outPts = this._quantizeStrokePointsToTuples(rawPts, isCard, isBoardTarget, 56);
        headFixedCount = outPts.length;
      } else if (totalLen <= TAIL_KEEP + MAX_HEAD_SAMPLES) {
        outPts = this._quantizeStrokePointsToTuples(rawPts, isCard, isBoardTarget, TAIL_KEEP + MAX_HEAD_SAMPLES);
        headFixedCount = Math.max(0, outPts.length - Math.min(outPts.length, TAIL_KEEP));
      } else {
        const headEnd = totalLen - TAIL_KEEP;
        const headStride = Math.max(2, Math.ceil(headEnd / MAX_HEAD_SAMPLES));
        for (let i = 0; i < headEnd; i += headStride) {
          const pt = rawPts[i];
          if (!pt) continue;
          outPts.push(
            isCard
              ? [r4(pt.nx), r4(pt.ny), r3(typeof pt.p === 'number' ? pt.p : 0.5)]
              : [isBoardTarget ? r1(pt.x) : r4(pt.x), isBoardTarget ? r1(pt.y) : r4(pt.y), r3(typeof pt.p === 'number' ? pt.p : 0.5)]
          );
        }
        headFixedCount = outPts.length;
        for (let j = headEnd; j < totalLen; j++) {
          const pt = rawPts[j];
          if (!pt) continue;
          outPts.push(
            isCard
              ? [r4(pt.nx), r4(pt.ny), r3(typeof pt.p === 'number' ? pt.p : 0.5)]
              : [isBoardTarget ? r1(pt.x) : r4(pt.x), isBoardTarget ? r1(pt.y) : r4(pt.y), r3(typeof pt.p === 'number' ? pt.p : 0.5)]
          );
        }
      }

      const shapeObj = stroke.isShape
        ? sanitizeForRtdb(isCard ? stroke.cardShape : stroke.shape)
        : null;
      if (shapeObj && shapeObj.endTrack) delete shapeObj.endTrack;

      const runtimeId = this._ensureHostStrokeRuntimeUid(stroke);
      const pkt = {
        seq: ++this._hostStreamSeq,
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
        isShape: Boolean(stroke.isShape),
        shapeType: String((shapeObj && shapeObj.type) || stroke._instantShapeType || ''),
        headFixedCount,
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

      // 1) 메인 칠판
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

      // 2) 기본 문제 카드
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

      // 3) 기본 그래프 카드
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

      // 4) 추가 문제/그래프 카드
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

        const rawKf = (typeof this._captureAudioWorkspaceKeyframe === 'function')
          ? this._captureAudioWorkspaceKeyframe()
          : {};
        const cleanKf = sanitizeForRtdb(rawKf) || {};
        this._cacheHostBaseKeyframeFields(cleanKf);
        this._hostLastCardTopologySig = this._computeCurrentHostCardTopologySig(cleanKf);

        const hiddenTools = (typeof this._sanitizeHiddenToolbarTokens === 'function')
          ? this._sanitizeHiddenToolbarTokens(this.userHiddenToolbarTools)
          : [];
        this._hostLastHiddenToolsJson = JSON.stringify(hiddenTools);

        const activeInfo = this._hostInScreenAnnotatePause ? null : this._detectHostActiveUncommittedStroke();
        const inksPayload = this._collectAllHostCommittedInksForFullSnapshot(activeInfo);

        const nextSeq = ++this._hostSnapshotSeq;
        const nextFullSyncSeq = ++this._hostFullSyncSeq;

        const snapshotPayload = sanitizeForRtdb({
          seq: nextSeq,
          fullSyncSeq: nextFullSyncSeq,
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
          'stream/liveStroke': activeInfo ? this._buildLiveStrokeStreamPacket(activeInfo) : null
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

    _isHostActivelyTransformingCommittedStrokes() {
      if (
        this.isDraggingLassoSelection ||
        this.isResizingLassoSelection ||
        this.isRotatingLassoSelection ||
        this._lassoFlipAnim ||
        this._isDraggingArcEditHandle
      ) {
        return true;
      }
      const cl = this._activeCardLasso;
      if (cl && (cl.isDragging || cl.isResizing || cl.isRotating || cl.flipAnim)) {
        return true;
      }
      return false;
    }

    // O(1) 단건 획 증분 커밋 (배열 전체 재전송 0% — 추가/변형/지우개 삭제 엔트리만 멀티패스 update)
    _syncHostCommittedInksIncremental(activeInfo) {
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
            // 새로 찍힌 도장 스탬프가 있으면 백그라운드로 에셋 업로드 예약 후 다음 틱에 커밋
            if (!isCard && (st.isProblemStamp || st.isGraphStamp) && st.graphStamp && st.graphStamp.dataUrl && !st.graphStamp._liveAssetHash) {
              this._prepareAndUploadHostLiveAsset({ dataUrl: st.graphStamp.dataUrl, fillWhiteBg: false }).then((h) => {
                if (h && st.graphStamp) {
                  try {
                    Object.defineProperty(st.graphStamp, '_liveAssetHash', { value: h, writable: true, configurable: true, enumerable: false });
                  } catch (_) { }
                }
              }).catch(() => { });
            }
            const key = this._ensureHostStrokeKey(st);
            if (!key) continue;
            seenKeys.add(key);
            const revSig = this._computeHostStrokeRevisionSig(st, isCard);
            if (prevSigMap.get(key) !== revSig) {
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
      // 1) 메인 칠판 레이저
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

      // 2) 카드 위 레이저 (기본 문제 / 기본 그래프 / 추가 카드)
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
      if (ptr.overLivePill && !activeInfo) return 'hidden';
      if (!ptr.inside && !activeInfo) return 'hidden';
      if (ptr.pointerType === 'touch' && !ptr.down && !activeInfo) return 'hidden';
      if (this.isErasingInk || this._problemCardStylusEraser || this._nativeCursorTempEraser) return 'eraser';
      if (this.isPanning || this.isBoardPanning || this.isDraggingCurve) return ptr.down ? 'grabbing' : 'grab';
      if (!this.isInkMode || this.activeInkTool === 'select') {
        return ptr.down ? 'pointer' : 'hover';
      }
      if (this.activeInkTool === 'highlighter') return 'highlighter';
      if (this.activeInkTool === 'eraser') return 'eraser';
      if (this.activeInkTool === 'laser') return 'laser';
      if (this.activeInkTool === 'pen') {
        return this.isPenDashed ? 'pen_dashed' : 'pen';
      }
      return 'hover';
    }

    _tickHostLiveBroadcaster() {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || this._liveIsRtdbReconnecting || this._hostInScreenAnnotatePause) return;

      // 💰 [서버비 방어 ①]: 시청자 0명 대기 중에는 스트림·스냅샷 네트워크 쓰기 100% 휴면 (0 Byte/s)
      if ((this._liveViewerCount || 0) <= 0) {
        return;
      }

      const nowMs = Date.now();
      const idInfo = this._getCurrentHostSlideIdentity();

      // Track C: 슬라이드 전환 / 새 파일 열기 / 통페이지 PDF 변경 감지 (220ms 광클 디바운스)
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

      // Track A-1: 확정 획 추가 · 지우개 · 올가미 · Undo/Redo 즉시 O(1) 증분 커밋
      // (단, 올가미 드래그/리사이즈/회전/플립 및 호 곡률 핸들 연속 조작 중에는 50Hz 다중 획 재직렬화 폭주를 막고 조작 종료 즉시 1회 커밋)
      if (!this._isHostActivelyTransformingCommittedStrokes()) {
        this._syncHostCommittedInksIncremental(activeInfo);
      } else if (!activeInfo && this._hostHadLiveStrokeOnWire) {
        this._hostHadLiveStrokeOnWire = false;
        this._hostLastLiveStrokeSig = '';
        this._liveRoomRef.child('stream/liveStroke').set(null).catch(() => { });
      }

      // Track A-2: 진행 중 펜 획 (메인 + 문제/그래프 카드 통합, 도형 800ms 홀드 자동보정 즉시 반영)
      if (activeInfo && (nowMs - this._hostLastSentStrokeAtMs >= cadence.strokeMs)) {
        const pkt = this._buildLiveStrokeStreamPacket(activeInfo);
        if (pkt) {
          const lastPt = (Array.isArray(pkt.pts) && pkt.pts.length > 0) ? pkt.pts[pkt.pts.length - 1] : null;
          const sig = `${pkt.id}|${pkt.target}|${pkt.totalRawCount}|${pkt.isShape ? 1 : 0}|${pkt.shapeType}|${lastPt ? lastPt.join(',') : ''}|${pkt.shape ? JSON.stringify(pkt.shape) : ''}|${pkt.cardShape ? JSON.stringify(pkt.cardShape) : ''}`;
          if (sig !== this._hostLastLiveStrokeSig) {
            this._hostLastLiveStrokeSig = sig;
            this._hostLastSentStrokeAtMs = nowMs;
            this._hostHadLiveStrokeOnWire = true;
            this._liveRoomRef.child('stream/liveStroke').set(pkt).catch(() => { });
          }
        }
      }

      // Track A-3: 레이저 포인터 & 가상 스타일러스 펜촉 호버/드로잉
      const laserInfo = this._detectHostActiveLaserInfo();
      const cursorMode = this._resolveHostCursorMode(activeInfo, laserInfo);
      const isPureHover = (!activeInfo && !laserInfo && !this._hostPointerState.down);
      const effCursorInterval = isPureHover ? cadence.hoverMs : cadence.cursorMs;

      if (nowMs - this._hostLastSentCursorAtMs >= effCursorInterval) {
        const px = this._hostPointerState.x;
        const py = this._hostPointerState.y;
        const moveDist = Math.hypot(px - this._hostLastCursorPos.x, py - this._hostLastCursorPos.y);
        const allowByDist = !isPureHover || cursorMode === 'hidden' || moveDist >= cadence.hoverMinDist;

        if (allowByDist) {
          const isDrawingNow = Boolean(activeInfo || laserInfo || this._hostPointerState.down);
          const laserTail = (laserInfo && laserInfo.pts.length > 0) ? laserInfo.pts[laserInfo.pts.length - 1].join(',') : '';
          const cSig = `${cursorMode}|${isDrawingNow ? 1 : 0}|${px},${py}|${this.currentInkColor || ''}|${laserInfo ? `${laserInfo.laserId}:${laserInfo.pts.length}:${laserTail}` : ''}`;
          if (cSig !== this._hostLastCursorSig) {
            this._hostLastCursorSig = cSig;
            this._hostLastCursorPos = { x: px, y: py };
            this._hostLastSentCursorAtMs = nowMs;

            const cursorPkt = sanitizeForRtdb({
              t: nowMs,
              mode: cursorMode,
              x: px,
              y: py,
              drawing: isDrawingNow,
              color: String(this.currentInkColor || '#00d2d3'),
              size: r1(this.activeInkTool === 'highlighter' ? (this.currentHighlighterSize || 16) : (this.currentInkSize || 3.0)),
              target: laserInfo ? laserInfo.target : (activeInfo ? activeInfo.target : 'main'),
              laserId: laserInfo ? laserInfo.laserId : '',
              laserPts: laserInfo ? laserInfo.pts : null
            });
            this._liveRoomRef.child('stream/cursor').set(cursorPkt).catch(() => { });
          }
        }
      }

      // Track B: 그래프 극점 · 카드 이동/생성/리사이즈 · 카메라 · 가림막 스티커 · 도넛 팔레트 · 시각화 모달 델타
      // (단, 600ms 제자리 홀드로 도넛 퀵 팔레트가 열려 있을 때는 호버 섹터 전환이 즉시 송출되도록 허용!)
      const isBusyDrawing = !this.isQuickDonutPaletteOpen && Boolean(this.isDrawingInk || this._isDrawingCardInk || this.currentMainLaserStroke);
      if (!isBusyDrawing && (nowMs - this._hostLastSentDynKfAtMs >= cadence.dynKfMs)) {
        this._hostLastSentDynKfAtMs = nowMs;
        this._sampleAndPushHostDynKeyframeDelta(idInfo.slideUid);
      }
    }

    _sampleAndPushHostDynKeyframeDelta(slideUid) {
      if (!this.isLiveBroadcasting || !this._liveRoomRef || typeof this._captureAudioWorkspaceKeyframe !== 'function') return;

      // 커스텀 숨김 툴바 아이콘 변경 즉시 반영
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

      const rawKf = this._captureAudioWorkspaceKeyframe();
      const cleanKf = sanitizeForRtdb(rawKf);
      if (!cleanKf) return;

      // 같은 슬라이드 내 문제/그래프 카드·PDF 보드 추가, 교체, 닫기(삭제) 전 케이스 토폴로지 변경 감지 및 에셋 동기화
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

      // 360ms snapshot/kf 병합 확정 전까지 누적된 미확정 변경분 전체를 멱등(Idempotent) 송출하여 패킷 병합·지각 입장 누락을 0%로 차단
      const cumPatchKeys = Object.keys(dirtyState.patch);
      const cumEmptyArrs = Array.from(dirtyState.emptyArrs);
      const cumNullKeys = Array.from(dirtyState.nullKeys);

      const dynPayload = {
        seq: ++this._hostStreamSeq,
        slideUid: String(slideUid || '')
      };
      if (cumPatchKeys.length > 0) dynPayload.patch = { ...dirtyState.patch };
      if (cumEmptyArrs.length > 0) dynPayload.emptyArrs = cumEmptyArrs;
      if (cumNullKeys.length > 0) dynPayload.nullKeys = cumNullKeys;

      this._liveRoomRef.child('stream/dynKf').set(dynPayload).catch(() => { });

      // 드래그/조작 종료 후 360ms 유휴 시 snapshot/kf에 변경 필드만 조용히 병합 확정 (지각 입장자 정합성 보장)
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
        kfUpdates['stream/dynKf'] = null;
        this._liveRoomRef.update(kfUpdates).catch(() => { });
      }, 360);
    }

    // =========================================================================
    // 📱 [Phase 2 - Part B]: 학생 & 교실 대형 TV 무음 60fps 라이브 뷰어 (Student Viewer)
    //   - 3대 부팅/자동백업 가드 · 슬롯 출석부 점유 · Screen Wake Lock · 60fps 점진 리빌 & 스무딩
    // =========================================================================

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

      // 혹시 열려 있을 수 있는 초기 모달 즉시 닫기 & 편집 상태 잠금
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

      // 1) 방 메타 유효성 확인 (기기 시계 오차 무관 RTDB 서버 시각 기준)
      const metaSnap = await roomRef.child('meta').once('value');
      const meta = (metaSnap && metaSnap.exists()) ? (metaSnap.val() || null) : null;
      if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= this._getLiveServerNowMs()) {
        this._handleStudentLiveSessionTerminated('ended');
        return;
      }

      this._studentLiveExpireAtMs = Number(meta.expireAt) || 0;
      const maxViewers = Math.max(1, Math.min(30, Number(meta.maxViewers) || 1));

      // 2) 슬롯형(0 .. maxViewers-1) 출석부 원자적 transaction 점유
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

      // 3) Wake Lock 자동 활성화 + 키보드 줌 단축키(0/+/-/Esc) + 고정 비율 스테이지 가동
      this._requestStudentLiveWakeLock();
      this._bindStudentLiveLifecycleAndZoomKeys(presenceRoomRef, maxViewers);
      if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }
      this._setStudentLiveHudVisible(true, false);

      // 4) 첫 기준 스냅샷 적용 후 부팅 베일 즉시 해제 (FOUC 0%)
      const initialSnap = await roomRef.child('snapshot').once('value');
      if (initialSnap && initialSnap.exists()) {
        await this._applyStudentFullSnapshotObject(initialSnap.val());
      } else {
        this._hideStudentLiveStatusOverlay();
      }
      this._releaseSharedViewerBootVeilSafe();

      // 5) 실시간 분리 구독 연결 (meta 종료 감지 · fullSyncSeq · hiddenTools · cardAssetRefs · inks O(1) 증분 · stream 3종)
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
                return; // abort: 활성 시청자 슬롯 보호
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
          // 권한 경합 시 다음 후보 슬롯 시도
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
      // 카톡 인앱브라우저 / iOS Safari 가로↔세로 회전 시 주소창·하단바 애니메이션 정착(80~450ms)까지 다단계 정렬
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

        // 짧은 스피커폰 통화/알림 전환 복귀 시에도 원격 snapshot/seq를 경량 대조해 놓친 획이 있으면 즉시 동기화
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
      // 1) 호스트 종료(meta 삭제 / status !== 'live' / 만료) 및 Pro·Premium 자동 연장(expireAt) 실시간 감지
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

      // 2) 와이파이 순단 · 카톡 인앱 앱 전환 감지 (.info/connected) 및 재연결 시 자동 전체 리싱크 (350ms 미만 단절도 100% 포착)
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

      // 2-b) 호스트 PC 투명 스크린 판서 진입/복귀 일시 대기 배너 실시간 반영
      this._registerStudentRtdbListener(roomRef.child('snapshot/screenAnnotatePaused'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const isPaused = Boolean(snap && snap.val() === true);
        this._setStudentScreenAnnotatePauseBanner(isPaused);
      });

      // 3) 슬라이드 전환 / 호스트 재연결 / 첫 시청자 동기화 시 fullSyncSeq 변경 감지 -> 전체 스냅샷 리싱크
      this._registerStudentRtdbListener(roomRef.child('snapshot/fullSyncSeq'), 'value', async (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const fSeq = Number(snap && snap.val());
        if (!Number.isFinite(fSeq) || fSeq <= 0 || fSeq === this._studentLiveAppliedFullSyncSeq) return;
        const fullSnap = await roomRef.child('snapshot').once('value');
        if (fullSnap && fullSnap.exists()) {
          await this._applyStudentFullSnapshotObject(fullSnap.val());
        }
      });

      // 4) 호스트 커스텀 숨김 툴바 아이콘 실시간 반영
      this._registerStudentRtdbListener(roomRef.child('snapshot/hiddenTools'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const list = ensureArrayFromRtdb(snap && snap.val());
        this._liveViewerHiddenTools = list;
        if (typeof this.syncToolbarHiddenIconsDOM === 'function') {
          this.syncToolbarHiddenIconsDOM(true);
        }
      });

      // 5) 같은 슬라이드 내 신규 문제 카드 / PDF 보드 추가 시 에셋 매핑 즉시 반영
      this._registerStudentRtdbListener(roomRef.child('snapshot/cardAssetRefs'), 'value', (snap) => {
        if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;
        const refs = (snap && snap.exists()) ? snap.val() : null;
        if (refs) {
          this._bindStudentSlideCardAssets(refs, this._studentLiveTargetKf || this._studentLiveDisplayKf).catch(() => { });
        }
      });

      // 6) 확정 획 키 맵 O(1) 분리 증분 구독 (매 획 확정 시 kf 재적용으로 인한 움찔거림 0%!)
      const attachBucketListeners = (bucketName, bucketRef) => {
        const onUpsert = (childSnap) => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !childSnap) return;
          const k = childSnap.key;
          const val = childSnap.val();
          if (!k || !val) return;
          const prev = this._studentLiveInksMaps[bucketName].get(k);
          if (prev && JSON.stringify(prev) === JSON.stringify(val)) return;
          this._studentLiveInksMaps[bucketName].set(k, val);
          this._rebuildAndRenderStudentInkBucket(bucketName, val.id || '');
        };
        const onRemove = (childSnap) => {
          if (!this._isStudentLiveViewerActive || this._studentLiveEnded || !childSnap) return;
          const k = childSnap.key;
          if (k && this._studentLiveInksMaps[bucketName].delete(k)) {
            this._rebuildAndRenderStudentInkBucket(bucketName, '');
          }
        };
        this._registerStudentRtdbListener(bucketRef, 'child_added', onUpsert);
        this._registerStudentRtdbListener(bucketRef, 'child_changed', onUpsert);
        this._registerStudentRtdbListener(bucketRef, 'child_removed', onRemove);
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
        this._rebuildAndRenderStudentInkBucket('extraByUid', '');
      });

      // 7) 고빈도 실시간 스트림 3종 구독 (60fps 마이크로 보간기 입력)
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

      // 1) 통페이지 PDF 칠판 (pdfPageBoardData)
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

      // 2) 기본 문제 카드 (#problemCardWidget)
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
          if (pImgEl && pImgEl.getAttribute('src') !== pUrl) {
            await new Promise((resolve) => {
              pImgEl.onload = () => {
                if (pImgEl.naturalWidth > 0 && pImgEl.naturalHeight > 0) {
                  this.problemCardAspect = pImgEl.naturalHeight / pImgEl.naturalWidth;
                }
                if (typeof this.syncProblemCardRectFromWidget === 'function') this.syncProblemCardRectFromWidget();
                resolve();
              };
              pImgEl.onerror = () => resolve();
              pImgEl.src = pUrl;
            });
          }
        }
      } else if (pWidget && (!kf || !kf.probCardVisible)) {
        this.problemCardData = null;
        this.problemCardRect = null;
        pWidget.style.display = 'none';
      }

      // 3) 추가 문제 카드 (extraProblemCards) UID 정밀 동기화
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
              if (spawned.el) spawned.el._cardUid = ep.uid;
            }
          }
        }
        this.extraProblemCards = nextArr;
      }

      // 4) 기본 그래프 카드 (#graphCardWidget)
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

      // 5) 추가 그래프 카드 (extraGraphCards — 함수 그래프 및 시각화 스튜디오 벡터 카드 완벽 호환)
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

    _hydrateDeserializedStrokeFromRtdb(raw, forceIsCard = null) {
      if (!raw || typeof raw !== 'object') return null;
      const isCard = (typeof forceIsCard === 'boolean') ? forceIsCard : Boolean(raw.isCard);
      const rawPts = ensureArrayFromRtdb(raw.pts);
      const points = [];
      for (let i = 0; i < rawPts.length; i++) {
        const tp = rawPts[i];
        if (Array.isArray(tp)) {
          if (isCard) {
            const ptObj = {
              nx: Number(tp[0]) || 0,
              ny: Number(tp[1]) || 0,
              p: typeof tp[2] === 'number' ? tp[2] : 0.5
            };
            if (typeof tp[3] === 'number' && typeof tp[4] === 'number') {
              ptObj.mx = tp[3];
              ptObj.my = tp[4];
            }
            points.push(ptObj);
          } else {
            points.push({
              x: Number(tp[0]) || 0,
              y: Number(tp[1]) || 0,
              p: typeof tp[2] === 'number' ? tp[2] : 0.5
            });
          }
        } else if (tp && typeof tp === 'object') {
          points.push({ ...tp });
        }
      }

      const st = {
        id: String(raw.id || ''),
        tool: String(raw.tool || (raw.isHighlighter ? 'highlighter' : 'pen')),
        penStyle: String(raw.penStyle || 'ballpen'),
        softBlur: 0,
        _hasHwP: Boolean(raw._hasHwP),
        color: String(raw.color || '#0f172a'),
        size: Number(raw.size) || 3.0,
        highlighterSize: typeof raw.highlighterSize === 'number' ? raw.highlighterSize : undefined,
        isHighlighter: Boolean(raw.isHighlighter),
        isDashed: raw.isDashed || raw.dashed ? true : undefined,
        points
      };

      if (!isCard) {
        st.target = String(raw.layerTarget || raw.target || 'board');
        if (st.target === 'main') st.target = (this.isGraphCovered && !this.pdfPageBoardData) ? 'board' : 'graph';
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
        st.isGraphStamp = Boolean(raw.isGraphStamp);
        const gs = { ...raw.graphStamp };
        if (gs.assetHash) {
          const cachedUrl = this._studentLiveAssetCache.get(gs.assetHash);
          if (cachedUrl) {
            gs.dataUrl = cachedUrl;
          } else {
            this._fetchStudentAssetByHash(gs.assetHash).then((url) => {
              if (url && st.graphStamp) {
                st.graphStamp.dataUrl = url;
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
          return cg;
        });
      }
      if (Array.isArray(out.extraGraphStates)) {
        out.extraGraphStates = out.extraGraphStates.map((s) => (s && typeof s === 'object') ? { ...s, stickers: ensureArrayFromRtdb(s.stickers) } : s);
      }
      if (Array.isArray(out.extraProbStates)) {
        out.extraProbStates = out.extraProbStates.map((s) => (s && typeof s === 'object') ? { ...s, stickers: ensureArrayFromRtdb(s.stickers) } : s);
      }
      return out;
    }

    _applyStudentKeyframeWithFullUiExtensions(kf) {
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

      // _syncReplayProblemCardsFromStamps 간섭을 막기 위해 본체는 _isAudioReplayActive = false 상태로 실행
      this._applyAudioWorkspaceKeyframe(kf);

      if (inkCamChanged) {
        this._inkBakeDirty = true;
      }

      if (typeof kf.probCardW === 'number' && Math.abs(kf.probCardW - prevProbW) >= 1) {
        this._studentLastProbCardW = kf.probCardW;
        if (typeof this.syncProblemCardRectFromWidget === 'function') this.syncProblemCardRectFromWidget();
        if (typeof this.renderProblemCardCanvas === 'function') this.renderProblemCardCanvas();
      }
      if (typeof kf.graphCardW === 'number' && Math.abs(kf.graphCardW - prevGraphW) >= 1) {
        this._studentLastGraphCardW = kf.graphCardW;
        if (typeof this.syncGraphCardRectFromWidget === 'function') this.syncGraphCardRectFromWidget();
        if (typeof this.renderGraphCardCanvas === 'function') this.renderGraphCardCanvas();
      }

      // 도넛 퀵 팔레트(Style D) 및 시각화 도구 모달 4종 스테이지 마운트 전용 국소 리플레이 컨텍스트 적용
      const prevReplayFlag = this._isAudioReplayActive;
      this._isAudioReplayActive = true;
      try {
        if (typeof this.applyReplayQuickDonutKeyframe === 'function') {
          this.applyReplayQuickDonutKeyframe(kf.quickDonutPalette || null);
        }
        if (typeof this._applyReplayToolkitModalKeyframe === 'function') {
          this._applyReplayToolkitModalKeyframe(kf);
        }
      } finally {
        this._isAudioReplayActive = prevReplayFlag;
      }

      if (typeof this.syncToolbarHiddenIconsDOM === 'function') {
        this.syncToolbarHiddenIconsDOM(false);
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
      this._setStudentScreenAnnotatePauseBanner(Boolean(snapObj.screenAnnotatePaused));
      const nextSlideUid = String(snapObj.slideUid || '');
      const slideChanged = (nextSlideUid !== this._studentLiveCurrentSlideUid);
      this._studentLiveCurrentSlideUid = nextSlideUid;

      if (slideChanged) {
        this._studentLiveActiveStroke = null;
        this.isDrawingInk = false;
        this.currentInkStroke = null;
        this.mainLaserStrokes = [];
      }

      this._liveViewerHiddenTools = ensureArrayFromRtdb(snapObj.hiddenTools);
      const normKf = this._normalizeKeyframeArraysFromRtdb(snapObj.kf || {}, true);

      // 1) 스테이지 해상도 먼저 정합
      if (typeof normKf.stageW === 'number' && normKf.stageW >= 320 && typeof normKf.stageH === 'number' && normKf.stageH >= 240) {
        this._liveViewerStageSize = { w: Math.round(normKf.stageW), h: Math.round(normKf.stageH) };
      }
      if (typeof this._syncReplayFixedStageLayout === 'function') {
        this._syncReplayFixedStageLayout();
      }

      // 2) 문제/그래프 카드 및 통페이지 PDF 에셋 선주입
      await this._bindStudentSlideCardAssets(snapObj.cardAssetRefs || {}, normKf);
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      // 3) 확정 획 키 맵 초기화 및 복원
      this._studentLiveInksMaps.main.clear();
      this._studentLiveInksMaps.prob.clear();
      this._studentLiveInksMaps.graph.clear();
      this._studentLiveInksMaps.extraByUid.clear();

      const rawInks = (snapObj.inks && typeof snapObj.inks === 'object') ? snapObj.inks : {};
      ['main', 'prob', 'graph'].forEach((bName) => {
        const bObj = rawInks[bName];
        if (bObj && typeof bObj === 'object') {
          Object.keys(bObj).sort().forEach((k) => {
            if (bObj[k]) this._studentLiveInksMaps[bName].set(k, bObj[k]);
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

      // 4) 키프레임 & 전체 획 캔버스 반영
      this._studentLiveDisplayKf = JSON.parse(JSON.stringify(normKf));
      this._studentLiveTargetKf = JSON.parse(JSON.stringify(normKf));
      this._studentLivePendingNumericLerp = false;
      this._studentLivePendingToolkitLerp = false;
      if (this._studentLiveWasCameraLerping) {
        this._studentLiveWasCameraLerping = false;
        this._isZoomAnimating = false;
      }
      this._studentLastInkCameraSig = '';

      this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf);
      this._rebuildAndRenderStudentInkBucket('main', '');
      this._rebuildAndRenderStudentInkBucket('prob', '');
      this._rebuildAndRenderStudentInkBucket('graph', '');
      this._rebuildAndRenderStudentInkBucket('extraByUid', '');

      if (typeof this.render === 'function') {
        this.render();
      }
    }

    _rebuildAndRenderStudentInkBucket(bucketName, committedStrokeId = '') {
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      // 방금 확정된 획이 진행 중이던 라이브 획과 동일하면 라이브 오버레이를 동시에 해제하여 이중 알파(2x opacity)를 0%로 원천 차단!
      if (this._studentLiveActiveStroke) {
        const liveSt = this._studentLiveActiveStroke;
        if (
          (committedStrokeId && liveSt.id === committedStrokeId) ||
          (bucketName === liveSt.target && committedStrokeId)
        ) {
          this._clearStudentActiveLiveStrokeOverlay(false);
        }
      }

      if (bucketName === 'main') {
        const nextMain = [];
        const keys = Array.from(this._studentLiveInksMaps.main.keys()).sort();
        for (let i = 0; i < keys.length; i++) {
          const st = this._hydrateDeserializedStrokeFromRtdb(this._studentLiveInksMaps.main.get(keys[i]), false);
          if (st) nextMain.push(st);
        }
        this.inkStrokes = nextMain;
        this._inkBakeDirty = true;
        if (typeof this.requestRender === 'function') this.requestRender();
        return;
      }

      if (bucketName === 'prob') {
        const nextProb = [];
        const keys = Array.from(this._studentLiveInksMaps.prob.keys()).sort();
        for (let i = 0; i < keys.length; i++) {
          const st = this._hydrateDeserializedStrokeFromRtdb(this._studentLiveInksMaps.prob.get(keys[i]), true);
          if (st) nextProb.push(st);
        }
        this.problemInkStrokes = nextProb;
        if (this._studentLiveActiveStroke && this._studentLiveActiveStroke.target === 'prob' && this._studentLiveActiveStroke.renderObj) {
          this.problemInkStrokes.push(this._studentLiveActiveStroke.renderObj);
          if (typeof this.renderProblemCardCanvas === 'function') {
            this.renderProblemCardCanvas(this._studentLiveActiveStroke.renderObj, false);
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
          const st = this._hydrateDeserializedStrokeFromRtdb(this._studentLiveInksMaps.graph.get(keys[i]), true);
          if (st) nextGraph.push(st);
        }
        this.graphInkStrokes = nextGraph;
        const gWidget = (typeof document !== 'undefined') ? document.getElementById('graphCardWidget') : null;
        if (gWidget && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
          const gw = parseFloat(gWidget.style.width) || gWidget.offsetWidth || 360;
          const gh = Math.max(60, Math.round(gw * (this.graphCardAspect || 0.82)));
          this._reprojectPipCardInkFromMathCoords('primary', gw, gh);
        }
        if (this._studentLiveActiveStroke && this._studentLiveActiveStroke.target === 'graph' && this._studentLiveActiveStroke.renderObj) {
          this.graphInkStrokes.push(this._studentLiveActiveStroke.renderObj);
          if (typeof this.renderGraphCardCanvas === 'function') {
            this.renderGraphCardCanvas(this._studentLiveActiveStroke.renderObj, false);
          }
        } else if (typeof this.renderGraphCardCanvas === 'function') {
          this.renderGraphCardCanvas();
        }
        return;
      }

      if (bucketName === 'extraByUid') {
        if (this._studentLiveActiveStroke && this._studentLiveActiveStroke.isCard) {
          const actSt = this._studentLiveActiveStroke;
          const actSafeUid = sanitizeRtdbChildKey(actSt.target);
          const actMap = this._studentLiveInksMaps.extraByUid.get(actSafeUid);
          if (actMap) {
            for (const item of actMap.values()) {
              if (item && item.id && item.id === actSt.id) {
                this._clearStudentActiveLiveStrokeOverlay(false);
                break;
              }
            }
          }
        }
        const applyToExtraCards = (cards, isPipGraph) => {
          if (!Array.isArray(cards)) return;
          for (let cIdx = 0; cIdx < cards.length; cIdx++) {
            const c = cards[cIdx];
            if (!c || !c.el) continue;
            const rawUid = c.cardUid || c.el._cardUid || '';
            const safeUid = sanitizeRtdbChildKey(rawUid);
            const map = this._studentLiveInksMaps.extraByUid.get(safeUid);
            const nextArr = [];
            if (map) {
              const keys = Array.from(map.keys()).sort();
              for (let i = 0; i < keys.length; i++) {
                const st = this._hydrateDeserializedStrokeFromRtdb(map.get(keys[i]), true);
                if (st) nextArr.push(st);
              }
            }
            c.el._cardInkStrokes = nextArr;
            if (isPipGraph && typeof this._reprojectPipCardInkFromMathCoords === 'function') {
              const cw = parseFloat(c.el.style.width) || c.el.offsetWidth || 360;
              const ch = Math.max(60, Math.round(cw * (c.aspect || 0.82)));
              this._reprojectPipCardInkFromMathCoords(c, cw, ch);
            }
            if (this._studentLiveActiveStroke && this._studentLiveActiveStroke.target === rawUid && this._studentLiveActiveStroke.renderObj) {
              c.el._cardInkStrokes.push(this._studentLiveActiveStroke.renderObj);
              if (typeof c.el._renderCardInkCanvas === 'function') {
                c.el._renderCardInkCanvas(this._studentLiveActiveStroke.renderObj, false);
              }
            } else if (typeof c.el._renderCardInkCanvas === 'function') {
              c.el._renderCardInkCanvas();
            }
          }
        };
        applyToExtraCards(this.extraProblemCards, false);
        applyToExtraCards(this.extraGraphCards, true);
      }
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

    _clearStudentActiveLiveStrokeOverlay(triggerRender = true) {
      const prev = this._studentLiveActiveStroke;
      this._studentLiveActiveStroke = null;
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

    // 🎨 [60fps 점진 리빌 입력]: 새 liveStroke 패킷 도착 시 목표 점 배열과 프레임당 리빌 속도 세팅
    _onStudentReceiveLiveStrokePacket(pkt) {
      if (!pkt) {
        this._clearStudentActiveLiveStrokeOverlay(true);
        return;
      }

      const target = String(pkt.target || 'main');
      const isCard = Boolean(pkt.isCard || target !== 'main');
      const hydrated = this._hydrateDeserializedStrokeFromRtdb({ ...pkt, isCard }, isCard);
      if (!hydrated) return;
      hydrated._inPlaceStreamlined = false; // 카드 베이크 캐시 안전 Blit 패스 강제

      const fullPts = Array.isArray(hydrated.points) ? hydrated.points : [];
      const prev = this._studentLiveActiveStroke;

      if (prev && (prev.id !== hydrated.id || prev.target !== target)) {
        this._clearStudentActiveLiveStrokeOverlay(true);
      }

      const isContinuation = Boolean(this._studentLiveActiveStroke && this._studentLiveActiveStroke.id === hydrated.id && this._studentLiveActiveStroke.target === target);
      const nowPerf = (typeof performance !== 'undefined') ? performance.now() : Date.now();

      if (!isContinuation) {
        // 첫 패킷: 시작점 즉시 노출 후 60fps 점진 리빌 시작
        const initProgress = (hydrated.isShape || fullPts.length <= 2) ? fullPts.length : 1;
        hydrated.points = fullPts.slice(0, Math.max(1, initProgress));
        this._studentLiveActiveStroke = {
          id: hydrated.id,
          target,
          isCard,
          fullPts,
          revealCursor: initProgress,
          revealStartCursor: initProgress,
          revealTargetCursor: fullPts.length,
          packetArrivedMs: nowPerf,
          revealSpanMs: 54,
          isShape: Boolean(hydrated.isShape),
          renderObj: hydrated
        };
      } else {
        const curState = this._studentLiveActiveStroke;
        const dtPacket = Math.max(36, Math.min(110, nowPerf - (curState.packetArrivedMs || nowPerf)));
        const renderObj = curState.renderObj;

        // 스타일 및 도형 자동보정 상태 인플레이스 동기화
        renderObj.color = hydrated.color;
        renderObj.size = hydrated.size;
        renderObj.highlighterSize = hydrated.highlighterSize;
        renderObj.isHighlighter = hydrated.isHighlighter;
        renderObj.isDashed = hydrated.isDashed;
        renderObj.isShape = hydrated.isShape;
        renderObj.shapePressure = hydrated.shapePressure;
        renderObj.shape = hydrated.shape;
        renderObj.cardShape = hydrated.cardShape;

        // 앞부분 데시메이션으로 인해 전체 점 개수가 줄어든 경우에는 커서를 안전 클램핑
        const prevProgress = Math.min(fullPts.length, Math.max(1, curState.revealCursor || 1));
        const nextProgress = hydrated.isShape ? fullPts.length : prevProgress;

        curState.fullPts = fullPts;
        curState.isShape = Boolean(hydrated.isShape);
        curState.revealCursor = nextProgress;
        curState.revealStartCursor = nextProgress;
        curState.revealTargetCursor = fullPts.length;
        curState.packetArrivedMs = nowPerf;
        curState.revealSpanMs = dtPacket * 0.92;

        if (hydrated.isShape) {
          renderObj.points = fullPts.slice();
        }
      }

      this._syncStudentActiveLiveStrokeMount(this._studentLiveActiveStroke);
      this._ensureStudentLiveViewerRaf();
    }

    _syncStudentActiveLiveStrokeMount(liveState) {
      if (!liveState || !liveState.renderObj) return;
      if (liveState.target === 'main') {
        this.isDrawingInk = true;
        this.currentInkStroke = liveState.renderObj;
      } else {
        const entry = this._findStudentCardEntryByTarget(liveState.target);
        if (entry && Array.isArray(entry.strokesArr)) {
          const last = entry.strokesArr[entry.strokesArr.length - 1];
          if (last !== liveState.renderObj) {
            const oldIdx = entry.strokesArr.indexOf(liveState.renderObj);
            if (oldIdx !== -1) entry.strokesArr.splice(oldIdx, 1);
            entry.strokesArr.push(liveState.renderObj);
          }
        }
      }
    }

    _onStudentReceiveCursorPacket(pkt) {
      if (!pkt || pkt.mode === 'hidden') {
        this._studentLiveCursorTarget = { visible: false };
        this._finalizeAllActiveStudentLasers();
        if (this.virtualStylusEl && !this._studentLiveActiveStroke) {
          this.virtualStylusEl.style.display = 'none';
        }
        return;
      }

      this._studentLiveCursorTarget = {
        visible: true,
        x: Number(pkt.x) || 0,
        y: Number(pkt.y) || 0,
        mode: String(pkt.mode || 'pen'),
        drawing: Boolean(pkt.drawing),
        color: String(pkt.color || '#00d2d3'),
        target: String(pkt.target || 'main')
      };

      // 레이저 궤적 재현 (메인 칠판 & 문제/그래프 카드)
      if (pkt.mode === 'laser' && pkt.laserId && pkt.laserPts) {
        this._applyStudentLiveLaserTrajectory(pkt.laserId, pkt.target || 'main_board', ensureArrayFromRtdb(pkt.laserPts));
      } else {
        this._finalizeAllActiveStudentLasers();
      }

      this._ensureStudentLiveViewerRaf();
    }

    _applyStudentLiveLaserTrajectory(laserId, target, tuplePts) {
      if (!tuplePts || tuplePts.length === 0) return;
      const nowPerf = (typeof performance !== 'undefined') ? performance.now() : Date.now();

      if (target === 'main_board' || target === 'main_graph' || target === 'main') {
        if (!Array.isArray(this.mainLaserStrokes)) this.mainLaserStrokes = [];
        const isBoard = (target === 'main_board') || (target === 'main' && this.isGraphCovered && !this.pdfPageBoardData);
        let st = this._studentLiveLaserTracker.get(laserId);
        const pts = tuplePts.map((tp) => ({ x: Number(tp[0]) || 0, y: Number(tp[1]) || 0, t: nowPerf }));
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
      const pts = tuplePts.map((tp) => ({ x: Number(tp[0]) || 0, y: Number(tp[1]) || 0, t: nowPerf }));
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
        const now = (typeof performance !== 'undefined') ? performance.now() : Date.now();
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
      const nowPerf = (typeof performance !== 'undefined') ? performance.now() : Date.now();
      for (const [id, st] of Array.from(this._studentLiveLaserTracker.entries())) {
        if (exceptId && id === exceptId) continue;
        if (st && !st.finished) {
          st.finished = true;
          st.finishedAt = nowPerf;
        }
        this._studentLiveLaserTracker.delete(id);
      }
      if (Array.isArray(this.mainLaserStrokes) && this.mainLaserStrokes.length > 0 && typeof this._ensureMainLaserLoop === 'function') {
        this._ensureMainLaserLoop();
      }
    }

    _onStudentReceiveDynKfPatch(pkt) {
      if (!pkt) return;
      if (pkt.slideUid && this._studentLiveCurrentSlideUid && pkt.slideUid !== this._studentLiveCurrentSlideUid) {
        return;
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
      if (!this._studentLiveDisplayKf) {
        this._studentLiveDisplayKf = JSON.parse(JSON.stringify(normPatch));
        this._studentLiveTargetKf = JSON.parse(JSON.stringify(normPatch));
        this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf);
        if (typeof this.requestRender === 'function') this.requestRender();
        return;
      }

      if (!this._studentLiveTargetKf) {
        this._studentLiveTargetKf = JSON.parse(JSON.stringify(this._studentLiveDisplayKf));
      }

      let hasImmediateSnapField = false;
      const pKeys = Object.keys(normPatch);
      for (let i = 0; i < pKeys.length; i++) {
        const k = pKeys[i];
        const nextVal = normPatch[k];
        this._studentLiveTargetKf[k] = JSON.parse(JSON.stringify(nextVal));

        if (CONTINUOUS_NUMERIC_KF_KEYS.includes(k) && typeof nextVal === 'number' && typeof this._studentLiveDisplayKf[k] === 'number') {
          this._studentLivePendingNumericLerp = true;
        } else if (
          k === 'toolkitDyn' &&
          this._studentLiveDisplayKf.toolkitModalId &&
          this._studentLiveDisplayKf.toolkitModalId === this._studentLiveTargetKf.toolkitModalId
        ) {
          this._studentLivePendingToolkitLerp = true;
        } else if ((k === 'extraProbStates' || k === 'extraGraphStates') && Array.isArray(nextVal) && Array.isArray(this._studentLiveDisplayKf[k]) && nextVal.length === this._studentLiveDisplayKf[k].length) {
          // 카드 드래그 이동(baseX, baseY, w)은 60fps 보간, 그 외 속성(min, stealth, pipSnap, stickers)은 즉시 반영
          const curArr = this._studentLiveDisplayKf[k];
          for (let j = 0; j < nextVal.length; j++) {
            if (!curArr[j] || !nextVal[j] || curArr[j].uid !== nextVal[j].uid) {
              curArr[j] = JSON.parse(JSON.stringify(nextVal[j]));
              hasImmediateSnapField = true;
            } else {
              const keepX = curArr[j].baseX;
              const keepY = curArr[j].baseY;
              const keepW = curArr[j].w;
              Object.assign(curArr[j], JSON.parse(JSON.stringify(nextVal[j])));
              if (typeof keepX === 'number') curArr[j].baseX = keepX;
              if (typeof keepY === 'number') curArr[j].baseY = keepY;
              if (typeof keepW === 'number') curArr[j].w = keepW;
              this._studentLivePendingNumericLerp = true;
              hasImmediateSnapField = true;
            }
          }
        } else {
          this._studentLiveDisplayKf[k] = JSON.parse(JSON.stringify(nextVal));
          hasImmediateSnapField = true;
        }
      }

      if (hasImmediateSnapField) {
        this._applyStudentKeyframeWithFullUiExtensions(this._studentLiveDisplayKf);
        if (typeof this.requestRender === 'function') this.requestRender();
      }
      if (this._studentLivePendingNumericLerp || this._studentLivePendingToolkitLerp) {
        this._ensureStudentLiveViewerRaf();
      }
    }

    _ensureStudentLiveViewerRaf() {
      if (this._studentLiveRafId || !this._isStudentLiveViewerActive || this._studentLiveEnded) return;
      if (typeof requestAnimationFrame !== 'function') return;
      this._studentLiveLastRafMs = (typeof performance !== 'undefined') ? performance.now() : Date.now();
      this._studentLiveRafId = requestAnimationFrame((ts) => this._runStudentLiveViewerRafFrame(ts));
    }

    _computeActiveStrokeStageTipPos(liveState, tipPt) {
      if (!liveState || !tipPt) return null;
      if (!liveState.isCard) {
        const isBoard = (liveState.renderObj && (liveState.renderObj.target || 'board') === 'board');
        return isBoard
          ? (typeof this.boardToScreen === 'function' ? this.boardToScreen(tipPt.x, tipPt.y) : { x: tipPt.x, y: tipPt.y })
          : (typeof this.mathToScreen === 'function' ? this.mathToScreen(tipPt.x, tipPt.y) : null);
      }
      const entry = this._findStudentCardEntryByTarget(liveState.target);
      const bodyEl = entry && entry.el && entry.el.querySelector('.problem-card-body');
      if (!bodyEl || typeof this._getStageElementRect !== 'function') return null;
      const r = this._getStageElementRect(bodyEl);
      if (!r || r.width < 4 || r.height < 4) return null;
      return {
        x: r.left + (Number(tipPt.nx) || 0) * r.width,
        y: r.top + (Number(tipPt.ny) || 0) * r.height
      };
    }

    // 🚀 [Event-Driven 60fps 마이크로 보간 루프]: 변화가 있을 때만 깨어나 60fps로 보간하고 수렴 시 유휴 대기(발열 0%)
    _runStudentLiveViewerRafFrame(nowPerf) {
      this._studentLiveRafId = null;
      if (!this._isStudentLiveViewerActive || this._studentLiveEnded) return;

      const ts = (typeof nowPerf === 'number') ? nowPerf : ((typeof performance !== 'undefined') ? performance.now() : Date.now());
      const dt = Math.max(4, Math.min(48, ts - (this._studentLiveLastRafMs || ts)));
      this._studentLiveLastRafMs = ts;

      let needMainRender = false;
      let keepAlive = false;
      let activeTipStagePos = null;

      // 1) 펜 획 60fps 점진 리빌 (Progressive Stroke Reveal)
      const ls = this._studentLiveActiveStroke;
      if (ls && ls.renderObj && Array.isArray(ls.fullPts) && ls.fullPts.length > 0) {
        const total = ls.fullPts.length;
        if (ls.isShape || ls.revealCursor >= total) {
          if (ls.renderObj.points.length !== total) {
            ls.renderObj.points = ls.fullPts.slice();
            if (ls.target === 'main') {
              needMainRender = true;
            } else {
              const entry = this._findStudentCardEntryByTarget(ls.target);
              if (entry && entry.renderFn) entry.renderFn(ls.renderObj);
            }
          }
          activeTipStagePos = this._computeActiveStrokeStageTipPos(ls, ls.fullPts[total - 1]);
        } else {
          const elapsed = Math.max(0, ts - (ls.packetArrivedMs || ts));
          const span = Math.max(24, ls.revealSpanMs || 52);
          const u = Math.min(1, elapsed / span);
          const nextCursor = ls.revealStartCursor + (ls.revealTargetCursor - ls.revealStartCursor) * u;
          ls.revealCursor = nextCursor;

          const wholeIdx = Math.max(1, Math.min(total, Math.floor(nextCursor)));
          const frac = nextCursor - wholeIdx;
          const sliced = ls.fullPts.slice(0, wholeIdx);

          if (wholeIdx < total && frac > 0.02) {
            const pA = ls.fullPts[wholeIdx - 1];
            const pB = ls.fullPts[wholeIdx];
            if (pA && pB) {
              if (ls.isCard) {
                sliced.push({
                  nx: pA.nx + (pB.nx - pA.nx) * frac,
                  ny: pA.ny + (pB.ny - pA.ny) * frac,
                  p: (pA.p || 0.5) + ((pB.p || 0.5) - (pA.p || 0.5)) * frac
                });
              } else {
                sliced.push({
                  x: pA.x + (pB.x - pA.x) * frac,
                  y: pA.y + (pB.y - pA.y) * frac,
                  p: (pA.p || 0.5) + ((pB.p || 0.5) - (pA.p || 0.5)) * frac
                });
              }
            }
          }

          ls.renderObj.points = sliced;
          this._syncStudentActiveLiveStrokeMount(ls);

          if (ls.target === 'main') {
            needMainRender = true;
          } else {
            const entry = this._findStudentCardEntryByTarget(ls.target);
            if (entry && entry.renderFn) entry.renderFn(ls.renderObj);
          }

          activeTipStagePos = this._computeActiveStrokeStageTipPos(ls, sliced[sliced.length - 1]);
          if (u < 1) keepAlive = true;
        }
      }

      // 2) 카메라 · 카드 위치 · 시각화 모달 60fps 지수 감쇠 보간 (dynKf Lerp)
      if ((this._studentLivePendingNumericLerp || this._studentLivePendingToolkitLerp) && this._studentLiveDisplayKf && this._studentLiveTargetKf) {
        const alpha = 1 - Math.pow(1 - 0.38, dt / 16.67);
        let stillMovingKf = false;
        const disp = this._studentLiveDisplayKf;
        const targ = this._studentLiveTargetKf;

        if (this._studentLivePendingNumericLerp) {
          let cameraMovingNow = false;
          for (let i = 0; i < CONTINUOUS_NUMERIC_KF_KEYS.length; i++) {
            const k = CONTINUOUS_NUMERIC_KF_KEYS[i];
            if (typeof disp[k] === 'number' && typeof targ[k] === 'number') {
              const diff = targ[k] - disp[k];
              const snapEps = (k === 'zoomLevel' || k === 'boardZoom') ? 0.0008 : 0.35;
              const jumpCap = (k === 'zoomLevel' || k === 'boardZoom') ? 1.5 : 320;
              if (Math.abs(diff) <= snapEps || Math.abs(diff) > jumpCap) {
                disp[k] = targ[k];
              } else {
                disp[k] += diff * alpha;
                stillMovingKf = true;
                if (
                  k === 'panX' || k === 'panY' || k === 'zoomLevel' || k === 'xSpan' || k === 'ySpan' ||
                  k === 'boardPanX' || k === 'boardPanY' || k === 'boardZoom' || k === 'boardZoomOffsetX' || k === 'boardZoomOffsetY'
                ) {
                  cameraMovingNow = true;
                }
              }
            }
          }

          ['extraProbStates', 'extraGraphStates'].forEach((arrKey) => {
            if (!Array.isArray(disp[arrKey]) || !Array.isArray(targ[arrKey]) || disp[arrKey].length !== targ[arrKey].length) return;
            for (let j = 0; j < disp[arrKey].length; j++) {
              const dItem = disp[arrKey][j];
              const tItem = targ[arrKey][j];
              if (!dItem || !tItem || dItem.uid !== tItem.uid) continue;
              ['baseX', 'baseY', 'w'].forEach((prop) => {
                if (typeof dItem[prop] === 'number' && typeof tItem[prop] === 'number') {
                  const diff = tItem[prop] - dItem[prop];
                  if (Math.abs(diff) <= 0.35 || Math.abs(diff) > 320) {
                    dItem[prop] = tItem[prop];
                  } else {
                    dItem[prop] += diff * alpha;
                    stillMovingKf = true;
                  }
                }
              });
            }
          });

          if (cameraMovingNow) {
            this._studentLiveWasCameraLerping = true;
            this._isZoomAnimating = true;
          } else if (this._studentLiveWasCameraLerping) {
            this._studentLiveWasCameraLerping = false;
            this._isZoomAnimating = false;
            this._inkBakeDirty = true;
          }
          this._studentLivePendingNumericLerp = stillMovingKf;
        } else if (this._studentLiveWasCameraLerping) {
          this._studentLiveWasCameraLerping = false;
          this._isZoomAnimating = false;
          this._inkBakeDirty = true;
        }

        if (this._studentLivePendingToolkitLerp) {
          if (
            disp.toolkitModalId &&
            disp.toolkitModalId === targ.toolkitModalId &&
            typeof this._interpolateToolkitReplayKeyframes === 'function'
          ) {
            const prevDynJson = JSON.stringify(disp.toolkitDyn);
            this._interpolateToolkitReplayKeyframes(disp, targ, disp, alpha);
            const nextDynJson = JSON.stringify(disp.toolkitDyn);
            const targDynJson = JSON.stringify(targ.toolkitDyn);
            if (nextDynJson !== targDynJson && nextDynJson !== prevDynJson) {
              stillMovingKf = true;
            } else {
              disp.toolkitDyn = JSON.parse(targDynJson || 'null');
              this._studentLivePendingToolkitLerp = false;
            }
          } else {
            disp.toolkitDyn = targ.toolkitDyn ? JSON.parse(JSON.stringify(targ.toolkitDyn)) : null;
            this._studentLivePendingToolkitLerp = false;
          }
        }

        this._applyStudentKeyframeWithFullUiExtensions(disp);
        needMainRender = true;
        if (stillMovingKf) keepAlive = true;
      }

      // 3) 가상 스타일러스 펜촉 (#virtualStylusPen) 60fps 스무딩 & 점진 리빌 선 끝점 0.0px 밀착
      const ct = this._studentLiveCursorTarget;
      if (activeTipStagePos && ls && typeof this.positionReplayVirtualStylus === 'function') {
        const tipKind = ls.renderObj.isHighlighter
          ? 'highlighter'
          : (ls.renderObj.isDashed ? 'pen_dashed' : 'pen');
        this._studentLiveCursorDisplay.x = activeTipStagePos.x;
        this._studentLiveCursorDisplay.y = activeTipStagePos.y;
        this._studentLiveCursorDisplay.initialized = true;
        this.positionReplayVirtualStylus(activeTipStagePos.x, activeTipStagePos.y, ls.renderObj.color, true, tipKind);
      } else if (ct && ct.visible && typeof this.positionReplayVirtualStylus === 'function') {
        const cd = this._studentLiveCursorDisplay;
        const cAlpha = 1 - Math.pow(1 - 0.44, dt / 16.67);
        const dist = cd.initialized ? Math.hypot(ct.x - cd.x, ct.y - cd.y) : 999;
        if (!cd.initialized || dist > 180 || dist <= 0.3) {
          cd.x = ct.x;
          cd.y = ct.y;
          cd.initialized = true;
        } else {
          cd.x += (ct.x - cd.x) * cAlpha;
          cd.y += (ct.y - cd.y) * cAlpha;
          keepAlive = true;
        }
        const mapKind = (ct.mode === 'hover') ? 'arrow' : ct.mode;
        this.positionReplayVirtualStylus(cd.x, cd.y, ct.color, ct.drawing, mapKind);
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
        this._clearStudentActiveLiveStrokeOverlay(true);
        this._finalizeAllActiveStudentLasers();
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

    // 선생님이 [✕ 종료] 클릭 또는 세션 만료 시: 칠판 메모리·리스너 즉시 소거 + RTDB 소켓 goOffline() + 깔끔한 종료 화면 전환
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

      // Window / Document 이벤트 리스너 100% 해제 (장시간·반복 열람 누수 0건)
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

      // 등록된 모든 RTDB 리스너 해제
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

      // 사생활 및 메모리 보호: 화면에 남아 있던 칠판·문제 카드·PDF·시각화 모달 데이터를 즉시 메모리에서 소거
      try {
        this._studentLiveAssetCache.clear();
        this._studentLiveAssetInflight.clear();
        this._studentLiveInksMaps.main.clear();
        this._studentLiveInksMaps.prob.clear();
        this._studentLiveInksMaps.graph.clear();
        this._studentLiveInksMaps.extraByUid.clear();
        this._studentLiveLaserTracker.clear();
        this._studentLiveActiveStroke = null;
        this._studentLiveDisplayKf = null;
        this._studentLiveTargetKf = null;
        this._studentLastInkCameraSig = '';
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

      // 유휴 소켓 연결 비용 0원 회수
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
