/**
 * Graphly - Silent Real-Time Vector Blackboard Link & Live Mirroring Module (app-live.js)
 * Phase 1: On-Demand Firebase RTDB (asia-southeast1), Tier Room Lifecycle, #modalShare Entry & Top HUD LIVE Pill (🔗 · QR · Reconnect Guard)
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
  const LIVE_RECONNECT_BADGE_DELAY_MS = 350;

  const _desc = Object.getOwnPropertyDescriptors(class {
    initLiveBoardModule() {
      if (this._liveBoardModuleInitialized) return;
      this._liveBoardModuleInitialized = true;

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
      this._liveReconnectDebounceTimer = null;
      this._liveSessionTickTimer = null;
      this._liveRtdbSdkLoadPromise = null;
      this._liveActiveRtdb = null;
      this._liveRoomRef = null;
      this._livePresenceRef = null;
      this._liveConnectedRef = null;
      this._livePresenceHandler = null;
      this._liveConnectedHandler = null;
      this._liveUnloadCleanupBound = null;
      this._liveActivityTrackerBound = null;
      this._liveOutsideQrDismissBound = null;
      this._liveEscQrDismissBound = null;
      this._liveCopyBtnResetTimer = null;

      this._hookLiveBoardShareModalAndAuthLifecycle();
      this._bindLiveBoardDomControls();
      this.syncLiveBoardShareModalButtonUI();

      // ?live=lv_... 쿼리 감지: Phase 1에서는 부팅 베일(shared-viewer-booting)이 8초간 화면을 가리지 않도록 즉시 해제
      const entryRoomId = this._extractLiveRoomIdFromLocation();
      if (entryRoomId) {
        this._pendingEntryLiveRoomId = entryRoomId;
        if (!this._isStudentLiveViewerActive) {
          this._releaseSharedViewerBootVeilSafe();
        }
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
          if (/\[STAGE\]/i.test(String(document.title || ''))) return true;
        }
      } catch (_) { }
      return false;
    }

    // 🔗 공개 라이브 링크 URL 빌더:
    // - 테섭 웹(/stage/) 및 학원 테섭 데스크톱(14890~14899 또는 _stage 번들) ➔ https://graphly.net/stage/
    // - 정식 웹 및 정식 데스크톱(127.0.0.1:14790~14799) ➔ https://graphly.net/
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

      // #modalShare가 버튼·단축키·로그인 복귀 등 어떤 경로로 열리든 즉시 LIVE 버튼 상태 동기화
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

      // 중계 중 로그아웃(수동 또는 타 기기 로그인에 의한 자동 로그아웃) 시 auth.uid가 살아 있는 시점에 먼저 RTDB 방 데이터를 깨끗하게 삭제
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

      // 칠판 배경 테마 변경 시 상단 LIVE 알약 data-board-theme 실시간 연동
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

    async _getLiveRtdbInstance(requireAuth = false) {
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
      this._liveActiveRtdb = rtdb;
      return rtdb;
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
      // 1) 이미 중계 중이면 새 방을 만들지 않고 즉시 현재 링크 재복사 후 모달 닫기
      if (this.isLiveBroadcasting && this._liveRoomUrl) {
        await this._copyCurrentLiveBoardUrlWithFeedback(false);
        const modalShare = (typeof document !== 'undefined') ? document.getElementById('modalShare') : null;
        if (modalShare) modalShare.classList.remove('show');
        if (typeof this.showToast === 'function') {
          this.showToast('🔗 실시간 칠판 링크가 다시 복사되었습니다! 카톡에 붙여넣으세요', { important: true, durationMs: 2800 });
        }
        return;
      }

      // 2) 비로그인 상태면 로그인 모달 안내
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

      // iOS/iPadOS Safari 비동기 fetch 후 첫 클릭 클립보드 복사 성공을 위한 동기 제스처 선점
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

        // 토큰 만료 시 강제 갱신 후 1회 자동 재시도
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
      // 혹시 남아 있던 이전 리스너/타이머 정리
      this._teardownHostLiveListenersOnly();

      const rtdb = await this._getLiveRtdbInstance(true);
      const roomId = String(roomMeta.roomId || '').trim();
      const nowMs = Date.now();

      this.isLiveBroadcasting = true;
      this._liveRoomId = roomId;
      this._liveRoomUrl = liveUrl;
      this._liveRoomTier = (roomMeta.tier === 'premium' || roomMeta.tier === 'pro') ? roomMeta.tier : 'free';
      this._liveMaxViewers = Math.max(1, Number(roomMeta.maxViewers) || 1);
      this._liveCreatedAtMs = Number(roomMeta.createdAt) || nowMs;
      this._liveExpireAtMs = Number(roomMeta.expireAt) || (nowMs + 15 * 60 * 1000);
      this._liveViewerCount = 0;
      this._livePresenceRawMap = null;
      this._liveLastHostInputAtMs = nowMs;
      this._liveIdleWarnShown = false;
      this._liveFreeExpiryWarnShown = false;
      this._liveExtendInFlight = false;
      this._liveLastExtendAttemptAtMs = 0;
      this._liveIsRtdbReconnecting = false;
      this._liveHasEverConnectedRtdb = false;

      const roomRef = rtdb.ref(`live_rooms/${roomId}`);
      const presenceRef = rtdb.ref(`live_presence/${roomId}`);
      const connectedRef = rtdb.ref('.info/connected');

      this._liveRoomRef = roomRef;
      this._livePresenceRef = presenceRef;
      this._liveConnectedRef = connectedRef;

      // 🛡️ 삭제 권한 역전 방어를 위해 반드시 live_presence 선행 ➔ live_rooms 후행 순서로 onDisconnect 등록
      const armHostOnDisconnectCleanups = () => {
        try { presenceRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
        try { roomRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
      };
      armHostOnDisconnectCleanups();

      // 초기 기준점 snapshot 기록 (Phase 2 송신 엔진이 연결되면 풀 슬라이드 snapshot으로 즉시 대체·확장)
      if (typeof this._pushHostFullLiveSnapshot === 'function') {
        this._pushHostFullLiveSnapshot('room_start').catch(() => { });
      } else {
        const curSlide = (Array.isArray(this.lessonSlides) && typeof this.currentSlideIndex === 'number')
          ? this.lessonSlides[this.currentSlideIndex]
          : null;
        const curSlideUid = String((curSlide && curSlide.slideUid) || 'sl_0');
        roomRef.child('snapshot').set({
          seq: 1,
          slideUid: curSlideUid,
          updatedAt: nowMs
        }).catch(() => { });
      }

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
          const wasReconnecting = this._liveHasEverConnectedRtdb && this._liveIsRtdbReconnecting;
          this._liveHasEverConnectedRtdb = true;
          if (this._liveReconnectDebounceTimer) {
            clearTimeout(this._liveReconnectDebounceTimer);
            this._liveReconnectDebounceTimer = null;
          }
          if (this._liveIsRtdbReconnecting) {
            this._liveIsRtdbReconnecting = false;
            this._refreshLiveStatusPillDOM();
          }
          if (wasReconnecting) {
            this._handleHostLiveRtdbReconnected(roomId, roomRef, presenceRef);
          } else {
            armHostOnDisconnectCleanups();
          }
        } else if (this._liveHasEverConnectedRtdb) {
          if (!this._liveReconnectDebounceTimer && !this._liveIsRtdbReconnecting) {
            const delay = (typeof navigator !== 'undefined' && navigator.onLine === false)
              ? 0
              : LIVE_RECONNECT_BADGE_DELAY_MS;
            this._liveReconnectDebounceTimer = setTimeout(() => {
              this._liveReconnectDebounceTimer = null;
              if (!this.isLiveBroadcasting || this._liveRoomId !== roomId) return;
              this._liveIsRtdbReconnecting = true;
              this._refreshLiveStatusPillDOM();
            }, delay);
          }
        }
      };
      connectedRef.on('value', this._liveConnectedHandler);

      // 사생활 보호 3중 안전망: ① 탭 닫기 즉시 정리, ② 25분 무입력 종료, ③ Free 15분 만료 / Pro·Premium 자동 연장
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
        if (!meta || meta.status !== 'live' || Number(meta.expireAt) <= Date.now()) {
          // 장시간 오프라인으로 서버 onDisconnect가 이미 실행되어 방이 소멸된 경우 깔끔히 종료 동기화
          await this.stopLiveBoardBroadcast({ silent: true, skipRemoteRemove: true, reason: 'expired_during_disconnect' });
          if (typeof this.showToast === 'function') {
            this.showToast('⚠️ 네트워크 연결이 오래 끊겨 실시간 중계가 안전하게 종료되었습니다. 다시 링크를 복사해 주세요.', { important: true, durationMs: 4200 });
          }
          return;
        }
        try { presenceRef.onDisconnect().remove().catch(() => { }); } catch (_) { }
        try { roomRef.onDisconnect().remove().catch(() => { }); } catch (_) { }

        if (typeof this._pushHostFullLiveSnapshot === 'function') {
          await this._pushHostFullLiveSnapshot('rtdb_reconnected');
        } else {
          const curSlide = (Array.isArray(this.lessonSlides) && typeof this.currentSlideIndex === 'number')
            ? this.lessonSlides[this.currentSlideIndex]
            : null;
          await roomRef.child('snapshot').update({
            seq: Date.now(),
            slideUid: String((curSlide && curSlide.slideUid) || 'sl_0'),
            updatedAt: Date.now()
          });
        }
      } catch (_) { }
    }

    _recomputeActiveLiveViewerCount() {
      const raw = this._livePresenceRawMap;
      let count = 0;
      if (raw && typeof raw === 'object') {
        const nowMs = Date.now();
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
        pill.classList.remove('is-active', 'is-reconnecting');
        pill.style.display = 'none';
        return;
      }

      pill.style.display = 'inline-flex';
      pill.classList.add('is-active');
      pill.classList.toggle('is-reconnecting', Boolean(this._liveIsRtdbReconnecting));
      this._syncLivePillBoardThemeAttr();

      const lblBadge = document.getElementById('lblLivePillBadge');
      const lblViewers = document.getElementById('lblLivePillViewers');
      const lblTimer = document.getElementById('lblLivePillTimer');
      const lblQrMeta = document.getElementById('lblLiveQrPopoverMeta');

      if (lblBadge) {
        lblBadge.textContent = this._liveIsRtdbReconnecting ? '재연결 중...' : 'LIVE';
      }
      if (lblViewers) {
        lblViewers.textContent = `${this._liveViewerCount}명 시청`;
      }
      if (lblQrMeta) {
        lblQrMeta.textContent = `동시 최대 ${this._liveMaxViewers}명 · 현재 ${this._liveViewerCount}명 시청 중`;
      }

      if (lblTimer) {
        if (this._liveRoomTier === 'free' && this._liveExpireAtMs > 0) {
          const remMs = Math.max(0, this._liveExpireAtMs - Date.now());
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

      // 1) 호스트 조작 타임스탬프 갱신 (25분 무입력 자동 종료용 · 패시브 리스너로 입필 지연 0ms)
      this._liveActivityTrackerBound = () => {
        this._liveLastHostInputAtMs = Date.now();
        this._liveIdleWarnShown = false;
      };
      window.addEventListener('pointerdown', this._liveActivityTrackerBound, { passive: true });
      window.addEventListener('keydown', this._liveActivityTrackerBound, { passive: true });
      window.addEventListener('wheel', this._liveActivityTrackerBound, { passive: true });

      // 2) 미니 QR 팝오버 바깥 터치 시 첫 필기 방해 없이(preventDefault 미호출) 팝오버만 자동 닫기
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

      // 3) 탭/창 닫기 시 즉시 서버 노드 소거 요청 (onDisconnect와 이중 보호)
      this._liveUnloadCleanupBound = () => {
        if (!this.isLiveBroadcasting) return;
        const pRef = this._livePresenceRef;
        const rRef = this._liveRoomRef;
        try { if (pRef) pRef.remove(); } catch (_) { }
        try { if (rRef) rRef.remove(); } catch (_) { }
      };
      window.addEventListener('pagehide', this._liveUnloadCleanupBound);
      window.addEventListener('beforeunload', this._liveUnloadCleanupBound);

      // 4) 1초 주기 상태 점검 (Free 15분 카운트다운 · Pro/Premium 자동 티켓 연장 · 25분 무입력 종료 · 좀비 슬롯 재집계)
      let tickCounter = 0;
      this._liveSessionTickTimer = setInterval(() => {
        if (!this.isLiveBroadcasting) return;
        tickCounter++;
        const nowMs = Date.now();

        // (a) Free 15분 만료 카운트다운 및 종료 60초 전 알림
        if (this._liveRoomTier === 'free' && this._liveExpireAtMs > 0) {
          const remainMs = this._liveExpireAtMs - nowMs;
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
          // (b) Pro(4h) / Premium(6h) 세션 티켓 만료 20분 전 무중단 백그라운드 연장
          const remainTicketMs = this._liveExpireAtMs - nowMs;
          if (
            remainTicketMs <= LIVE_PRO_AUTO_EXTEND_THRESHOLD_MS &&
            !this._liveExtendInFlight &&
            (nowMs - this._liveLastExtendAttemptAtMs >= 60000)
          ) {
            this._extendActiveLiveBoardRoomTicket().catch(() => { });
          }
        }

        // (c) 25분 무입력 사생활 보호 자동 종료 (종료 60초 전 경고)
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

        // (d) 5초마다 좀비 시청자 슬롯 타임아웃 재계산 + Free 타이머 매초 갱신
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

        const res = await fetch(LIVE_EXTEND_ROOM_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({
            roomId: targetRoomId,
            uid: (this.cloudUser && this.cloudUser.uid) ? String(this.cloudUser.uid) : ''
          })
        });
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
          window.removeEventListener('pointerdown', this._liveActivityTrackerBound);
          window.removeEventListener('keydown', this._liveActivityTrackerBound);
          window.removeEventListener('wheel', this._liveActivityTrackerBound);
          this._liveActivityTrackerBound = null;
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
      if (typeof document !== 'undefined' && this._liveOutsideQrDismissBound) {
        document.removeEventListener('pointerdown', this._liveOutsideQrDismissBound, { capture: true });
        this._liveOutsideQrDismissBound = null;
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
      this._liveRoomRef = null;
      this._livePresenceRef = null;
      this._liveConnectedRef = null;

      this._teardownHostLiveListenersOnly();
      if (typeof this._stopHostLiveStreamLoops === 'function') {
        try { this._stopHostLiveStreamLoops(); } catch (_) { }
      }

      this.closeLiveBroadcastQrPopover();
      this._refreshLiveStatusPillDOM();
      this.syncLiveBoardShareModalButtonUI();

      // UI는 0ms 즉시 닫아 선생님 동선을 방해하지 않고, 서버 live_presence ➔ live_rooms 완전 삭제 수행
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

      // 유휴 탭 소켓 비용 0원 유지: 새 중계/방 개설이나 학생 라이브 뷰어가 진행 중이 아닐 때만 RTDB 오프라인 전환
      if (
        !this.isLiveBroadcasting &&
        !this._isCreatingLiveRoom &&
        !this._isStudentLiveViewerActive &&
        this._liveActiveRtdb &&
        typeof this._liveActiveRtdb.goOffline === 'function'
      ) {
        try { this._liveActiveRtdb.goOffline(); } catch (_) { }
      }

      if (wasActive && !opts.silent && typeof this.showToast === 'function') {
        this.showToast('⏹️ 실시간 칠판 중계가 종료되었습니다.', { important: true, durationMs: 2200 });
      }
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
