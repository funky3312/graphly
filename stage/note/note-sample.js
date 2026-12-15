/**
 * Graphly 수업노트 샘플 (web/stage/note/note-sample.js)
 * - 100% 실제 학생용 스마트 노트 뷰어(#smartNoteViewerOverlay) 그대로 전체화면 구동
 * - 좌우 스와이프/슬라이드 넘기기 · #1 그래프 터치 · [▶ 영상보기] 클릭 시 무음 4배속/6배속 쾌속 재생
 * - 영상 종료 시 실제 [학원 홍보 배너 + 3초 뒤 다음 영상 자동재생] 엔딩 오버레이 그대로 작동
 * - 메모리 스토리지 샌드박스로 기존 선생님의 본앱 자동백업/로컬스토리지 0-Byte 무접촉 보호
 */
(() => {
  'use strict';

  function resolveDefaultRate() {
    if (typeof window.__NS_DEFAULT_RATE === 'number' && window.__NS_DEFAULT_RATE > 0) {
      return window.__NS_DEFAULT_RATE;
    }
    try {
      const sp = new URLSearchParams(window.location.search || '');
      const q = Number(sp.get('speed') || sp.get('rate'));
      if (q >= 1 && q <= 12) return q;
    } catch (_) {}
    if (/6x\.html/i.test(window.location.pathname || '')) return 6.0;
    return 4.0;
  }

  const DEFAULT_RATE = resolveDefaultRate();

  const SAMPLE_PROMO_BANNER = {
    enabled: true,
    theme: 'royal',
    badgeText: '00수학학원',
    messageText: '000T 직강 · 00고 내신 만점 대비반 상시 모집',
    ctaLabel: '상담 신청',
    ctaUrl: 'https://graphly.net/'
  };

  const iframe = document.getElementById('nsViewerIframe');
  const bootVeil = document.getElementById('nsBootVeil');
  const bootText = document.getElementById('nsBootText');

  function hideBootVeil() {
    if (bootVeil) bootVeil.classList.add('is-hidden');
  }

  async function fetchManifest() {
    const res = await fetch('./slides/manifest.json?v=20261215_12', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`샘플 정보를 불러오지 못했습니다 (${res.status})`);
    return await res.json();
  }

  async function fetchSlide(meta) {
    const res = await fetch(`${meta.file}?v=20261215_12`);
    if (!res.ok) throw new Error(`${meta.label} 데이터를 불러오지 못했습니다`);
    return await res.json();
  }

  async function bootSandboxedViewerApp() {
    const baseHref = new URL('../', window.location.href).href;
    const res = await fetch(new URL('../index.html', window.location.href).href, { cache: 'default' });
    if (!res.ok) throw new Error(`뷰어 엔진 로드 실패 (${res.status})`);
    let htmlText = await res.text();

    const sandboxHead = `
<base href="${baseHref}">
<script>
(function() {
  try {
    document.documentElement.classList.add('shared-viewer-booting');
  } catch (_) {}
  const memLocal = new Map();
  const memSession = new Map();
  memLocal.set('graphly_intro_seen_v1', '1');
  memLocal.set('graphly_intro_dismissed_v1', '1');
  memLocal.set('graphly_has_visited_v1', '1');
  try {
    Storage.prototype.getItem = function(key) {
      const map = (this === window.sessionStorage) ? memSession : memLocal;
      return map.has(String(key)) ? map.get(String(key)) : null;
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
    const origAddEv = window.addEventListener;
    window.addEventListener = function(type, listener, options) {
      if (String(type).toLowerCase() === 'beforeunload') return;
      return origAddEv.call(this, type, listener, options);
    };
    Object.defineProperty(window, 'onbeforeunload', {
      configurable: true,
      get: function() { return null; },
      set: function() {}
    });
  } catch (_) {}
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function() { return Promise.resolve({}); };
    }
  } catch (_) {}
})();
</script>
<style id="noteSampleNativeViewerStyles">
  #welcomeSplash, #introWelcomeOverlay, #modalIntroWelcome, .intro-welcome-backdrop {
    display: none !important;
  }
  /* 첫 진입 게이트([노트보기 | 영상보기]) 아래 작고 은은한 제작 환경 안내 */
  #sampleGatePremiumFootnote {
    margin-top: -4px;
    padding: 4px 12px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.52);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    color: rgba(241, 245, 249, 0.88);
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1.4;
    letter-spacing: -0.2px;
    text-align: center;
    max-width: min(460px, 92vw);
    pointer-events: none;
    z-index: 3;
  }
  /* 영상 재생 중에만 상단 중앙에 큼직하게 뜨는 무음 배속 안내 배지 (~3배 확대 + 하단 작은 안내줄) */
  #sampleSilentSpeedFloatingBadge {
    position: fixed;
    top: 18px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 10040;
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 11px 30px 9px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.86);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border: 1.5px solid rgba(255, 255, 255, 0.22);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
    color: #ffffff;
    pointer-events: none;
    white-space: nowrap;
    max-width: calc(100vw - 20px);
  }
  body.student-audio-video-only.audio-replay-active #sampleSilentSpeedFloatingBadge.is-visible {
    display: inline-flex;
  }
  #sampleSilentSpeedFloatingBadge .ss-main-row {
    display: inline-flex;
    align-items: center;
    gap: 13px;
    font-size: clamp(18px, 2.5vw, 30px);
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  #sampleSilentSpeedFloatingBadge .ss-dot {
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: #38bdf8;
    box-shadow: 0 0 14px rgba(56, 189, 248, 0.95);
    flex-shrink: 0;
  }
  #sampleSilentSpeedFloatingBadge .ss-sub-note {
    font-size: clamp(10.5px, 1.05vw, 12px);
    font-weight: 500;
    color: rgba(203, 213, 225, 0.84);
    letter-spacing: -0.2px;
    line-height: 1.25;
  }
</style>`;

    if (/<head[^>]*>/i.test(htmlText)) {
      htmlText = htmlText.replace(/<head[^>]*>/i, (m) => m + sandboxHead);
    } else {
      htmlText = sandboxHead + htmlText;
    }

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('뷰어 초기화 시간 초과')), 10000);
      iframe.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      iframe.src = './stage-runner.html';
    });

    const doc = iframe.contentDocument;
    doc.open();
    doc.write(htmlText);
    doc.close();

    await new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => reject(new Error('뷰어 엔진 부팅 시간 초과')), 20000);
      const poll = () => {
        try {
          const win = iframe.contentWindow;
          if (win && win.graphApp && typeof win.graphApp.openSmartNoteViewer === 'function') {
            clearTimeout(timeoutId);
            resolve();
            return;
          }
        } catch (_) {}
        setTimeout(poll, 40);
      };
      setTimeout(poll, 50);
    });

    const win = iframe.contentWindow;
    const app = win.graphApp;

    app._saveWorkspaceAutoBackup = async () => {};
    app._flushWorkspaceAutoBackupNow = async () => false;
    app._scheduleWorkspaceAutoBackup = () => {};
    app._clearWorkspaceAutoBackup = async () => {};
    app._maybePromptWorkspaceAutoBackupOnBoot = async () => {};
    app._maybeOfferWorkspaceAutoBackupRestore = async () => false;
    app._maybeOfferSharedHomeworkAutoBackupRestore = async () => false;
    if (typeof app.closeIntroWelcomeModal === 'function') {
      try { app.closeIntroWelcomeModal(true); } catch (_) {}
    }

    // 첫 진입 게이트([노트보기 | 영상보기]) 아래 작은 안내 캡션 주입
    const gateActionGroup = doc.getElementById('viewerGateActionGroup');
    if (gateActionGroup && !doc.getElementById('sampleGatePremiumFootnote')) {
      const gateNoteEl = doc.createElement('div');
      gateNoteEl.id = 'sampleGatePremiumFootnote';
      gateNoteEl.textContent = '본 샘플의 수식 스탬프와 학원 홍보배너는 Graphly PC버전(Premium) 기능입니다';
      gateActionGroup.insertAdjacentElement('afterend', gateNoteEl);
    }

    // 영상 재생 시 상단 '무음 N배속 재생 중입니다' 배지 주입 및 배속 고정/전환 훅 연결
    const badgeEl = doc.createElement('div');
    badgeEl.id = 'sampleSilentSpeedFloatingBadge';
    badgeEl.innerHTML =
      `<span class="ss-main-row"><span class="ss-dot"></span><span id="sampleSilentSpeedBadgeText">무음 ${DEFAULT_RATE}배속 재생 중입니다</span></span>` +
      `<span class="ss-sub-note">수식 스탬프는 PC버전(Premium)에서 제공됩니다</span>`;
    doc.body.appendChild(badgeEl);

    const updateSilentBadgeUI = () => {
      const txtEl = doc.getElementById('sampleSilentSpeedBadgeText');
      const r = Number(app.audioPlaybackRate) || DEFAULT_RATE;
      const rStr = Number.isInteger(r) ? String(r) : r.toFixed(1);
      if (txtEl) txtEl.textContent = `무음 ${rStr}배속 재생 중입니다`;

      const endingEl = doc.getElementById('viewerAudioEndingOverlay');
      const endingOpen = Boolean(endingEl && endingEl.style.display !== 'none');
      const viewerEl = doc.getElementById('smartNoteViewerOverlay');
      const viewerOpen = Boolean(viewerEl && viewerEl.style.display !== 'none');
      const showBadge = Boolean(app._isAudioReplayActive && !endingOpen && !viewerOpen);
      badgeEl.classList.toggle('is-visible', showBadge);

      const btnSpeed = doc.getElementById('btnAudioSyncSpeed') || doc.getElementById('btnAudioSpeed');
      if (btnSpeed) {
        btnSpeed.textContent = `${rStr}x`;
      }
    };

    // 영상 진입 및 다음 영상 자동재생 시 지정 배속(4x 또는 6x) 자동 적용
    let activeSampleRate = DEFAULT_RATE;
    const origPlayAudioSync = app.playAudioSync.bind(app);
    app.playAudioSync = function(fromMs = null, forceMode = null) {
      this.audioPlaybackRate = activeSampleRate;
      const ret = origPlayAudioSync(fromMs, forceMode);
      updateSilentBadgeUI();
      return ret;
    };

    const origShowEnding = app.showAudioLectureEndingOverlay.bind(app);
    app.showAudioLectureEndingOverlay = function() {
      const ret = origShowEnding();
      updateSilentBadgeUI();
      return ret;
    };

    const origHideEnding = app.hideAudioLectureEndingOverlay.bind(app);
    app.hideAudioLectureEndingOverlay = function() {
      const ret = origHideEnding();
      updateSilentBadgeUI();
      return ret;
    };

    // 하단 플레이바 배속 버튼 클릭 시 [6x ↔ 4x ↔ 2x] 쾌속 순환
    const btnSpeed = doc.getElementById('btnAudioSyncSpeed') || doc.getElementById('btnAudioSpeed');
    if (btnSpeed) {
      const sampleSpeeds = DEFAULT_RATE === 6.0 ? [6.0, 4.0, 2.0] : [4.0, 6.0, 2.0];
      btnSpeed.onclick = (e) => {
        e.stopPropagation();
        const curIdx = sampleSpeeds.indexOf(activeSampleRate);
        activeSampleRate = sampleSpeeds[(curIdx + 1) % sampleSpeeds.length];
        if (app.isAudioPlaying) {
          const curMs = Math.max(0, Number(app.audioPlayCurrentMs) || 0);
          app._audioPlayBaseOffsetMs = curMs;
          app._audioPlayWallStartMs = win.performance.now();
          app._lastStepReplayMs = curMs;
        }
        app.audioPlaybackRate = activeSampleRate;
        updateSilentBadgeUI();
        if (typeof app.showAudioPlayerBarTemporarily === 'function') {
          app.showAudioPlayerBarTemporarily(2800);
        }
      };
    }

    return { app, doc, win, updateSilentBadgeUI };
  }

  async function init() {
    try {
      const [manifest, ctx] = await Promise.all([
        fetchManifest(),
        bootSandboxedViewerApp()
      ]);

      const byNum = new Map((manifest.slides || []).map(s => [s.num, s]));
      const order = Array.isArray(manifest.defaultOrder) && manifest.defaultOrder.length > 0
        ? manifest.defaultOrder
        : (manifest.slides || []).map(s => s.num);
      const orderedMeta = order.map(n => byNum.get(n)).filter(Boolean);

      if (bootText) bootText.textContent = '수업노트 슬라이드 준비 중...';
      const slides = await Promise.all(orderedMeta.map(m => fetchSlide(m)));
      slides.forEach((sl, idx) => {
        if (sl && typeof sl === 'object') sl.slideTitle = `${idx + 1}번 문항`;
      });

      const pkg = {
        id: 'graphly_official_note_sample_v1',
        format: 'graphly-workspace',
        version: '2.0',
        title: '그래플리 수업노트 샘플',
        createdAt: Date.now(),
        shareTier: 'premium',
        promoBanner: SAMPLE_PROMO_BANNER,
        isPlaylist: true,
        slideCount: slides.length,
        currentIndex: 0,
        exportScope: 'all',
        exportFilter: {
          includeProblem: true,
          includeGraph: true,
          includeInk: true,
          includeAudio: true
        },
        _viewerShareUrl: window.location.href,
        playlistSlides: slides
      };

      const { app } = ctx;
      app._initialSharedCloudPkg = app._fastCloneSlideValue(pkg);
      app._isPureSharedViewerSession = true;
      app._sharedEnteredEditCleanState = null;
      app.applyCloudSharePackage(pkg);

      // 리얼 공유 링크와 100% 동일하게 첫 진입 게이트(홍보배너 + [필기보기 | 영상보기])부터 오픈
      await app.openSmartNoteViewer(pkg, false);
      hideBootVeil();
    } catch (err) {
      console.error('[NoteSample] boot failed:', err);
      if (bootText) bootText.textContent = err.message || '샘플을 불러오는 중 오류가 발생했습니다.';
    }
  }

  init();
})();
