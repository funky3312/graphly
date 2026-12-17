/* ============================================================================
   📊 Graphly 착탈식 경량 방문자 행동 타임라인 수집기 (app-telemetry.js)
   - 기존 판서·그래프·카드·PDF·클라우드·녹화 코어 엔진 개입 0% (완전 읽기 전용 독립 샌드박스)
   - pointermove 리스너 0개 (144Hz 필기·드래그 프레임 부하 0.00%)
   - 철거 방법: index.html 하단의 <script src="app-telemetry.js"> 1줄만 삭제하면 즉시 원상복구
   ============================================================================ */
(function () {
  'use strict';

  try {
    // 1) 서브링크(/note/, /graph/) 내부 샌드박스 iframe 중복 실행 원천 차단
    if (typeof window === 'undefined' || window.self !== window.top) return;

    var loc = window.location;
    if (!loc || !/^https?:$/i.test(String(loc.protocol || ''))) return;

    var rawSearch = String(loc.search || '');
    var rawPath = String(loc.pathname || '/');
    var host = String(loc.hostname || '').trim().toLowerCase();

    // 2) PC 데스크톱 백그라운드 투명 스크린판서 대기창(?sa_isolated=1) 즉시 차단
    if (
      /[?&](?:sa_isolated|gdesk_isolated)=1(?:&|$)/i.test(rawSearch) ||
      Boolean(window.__GRAPHLY_DESKTOP__ && window.__GRAPHLY_DESKTOP__.isIsolatedSaCanvas) ||
      (document.documentElement && document.documentElement.classList.contains('gdesk-sa-isolated-html'))
    ) {
      return;
    }

    // 대시보드 자신(/stats/) · MP4 변환기(/mp4/) · 레거시(/pro/) 제외
    if (/\/(?:stats|mp4|pro)(?:\/|$)/i.test(rawPath)) return;

    var IGNORE_KEY = 'graphly_ignore_analytics_v1';
    var VID_KEY = 'graphly_tlm_vid_v1';       // app-intro.js의 EXISTING_USER_TRACE_KEYS와 완전 분리
    var META_KEY = 'graphly_tlm_meta_v1';
    var SID_SESSION_KEY = 'graphly_tlm_sid_v1';
    var STAGE_TEST_KEY = 'graphly_tlm_stage_on_v1';
    var ENDPOINT = 'https://asia-northeast3-graphly-net.cloudfunctions.net/recordTelemetrySession';
    var GA_DISABLE_KEY = 'ga-disable-G-FRVVPNGN57';
    var MAX_TIMELINE = 35;

    var ADMIN_SALTED_HASHES = {
      '10879cb9fb724837653aace416621f0cf748c323950ad1d92781b2d47e4bd300': true,
      'adeaf20ffa1939c8c6b73eeeb17ce8aa228a147112b18346b7fcd034efd2a472': true
    };

    // 순수 동기식 경량 SHA-256 (WebCrypto 비동기 대기 없이 부팅 즉시 관리자 해시 판별)
    function sha256AsciiHex(ascii) {
      function rrot(v, a) { return (v >>> a) | (v << (32 - a)); }
      var mathPow = Math.pow, maxWord = mathPow(2, 32), i, j;
      var result = '', words = [], asciiBitLength = ascii.length * 8;
      var hash = [], k = [], primeCounter = 0, isComposite = {};
      for (var candidate = 2; primeCounter < 64; candidate++) {
        if (!isComposite[candidate]) {
          for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
          hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
          k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
        }
      }
      ascii += '\x80';
      while ((ascii.length % 64) - 56) ascii += '\x00';
      for (i = 0; i < ascii.length; i++) {
        j = ascii.charCodeAt(i);
        if (j >> 8) return '';
        words[i >> 2] |= j << (((3 - i) % 4) * 8);
      }
      words[words.length] = (asciiBitLength / maxWord) | 0;
      words[words.length] = asciiBitLength;
      for (j = 0; j < words.length;) {
        var w = words.slice(j, (j += 16)), oldHash = hash.slice(0);
        for (i = 0; i < 64; i++) {
          var w15 = w[i - 15], w2 = w[i - 2];
          var a = hash[0], e = hash[4];
          var t1 = hash[7] + (rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
            (w[i] = (i < 16) ? w[i] : ((w[i - 16] + (rrot(w15, 7) ^ rrot(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rrot(w2, 17) ^ rrot(w2, 19) ^ (w2 >>> 10))) | 0));
          var t2 = (rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
          hash = [(t1 + t2) | 0].concat(hash);
          hash[4] = (hash[4] + t1) | 0;
          hash.pop();
        }
        for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
      }
      for (i = 0; i < 8; i++) {
        for (j = 3; j + 1; j--) {
          var b = (hash[i] >> (j * 8)) & 255;
          result += (b < 16 ? '0' : '') + b.toString(16);
        }
      }
      return result;
    }

    function isAdminEmail(rawEmail) {
      if (!rawEmail || typeof rawEmail !== 'string') return false;
      var norm = rawEmail.trim().toLowerCase();
      if (!norm || norm.indexOf('@') < 1) return false;
      var h = sha256AsciiHex('graphly_tlm_admin:' + norm);
      return Boolean(h && ADMIN_SALTED_HASHES[h]);
    }

    function safeLsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
    function safeLsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
    function safeLsRemove(k) { try { localStorage.removeItem(k); } catch (_) {} }
    function safeSsGet(k) { try { return sessionStorage.getItem(k); } catch (_) { return null; } }
    function safeSsSet(k, v) { try { sessionStorage.setItem(k, v); } catch (_) {} }

    // 3) ?me=1 / ?me=0 수동 제외 스위치 처리
    if (/(?:^|[?&])me=1(?:&|$)/.test(rawSearch)) {
      safeLsSet(IGNORE_KEY, '1');
    } else if (/(?:^|[?&])me=0(?:&|$)/.test(rawSearch)) {
      safeLsRemove(IGNORE_KEY);
    }

    // 로컬 저장된 로그인 세션에서 관리자 계정이면 해당 기기(PC 설치앱 포함) 영구 제외 자동 등록
    function checkStoredOrLiveAdmin() {
      try {
        var rawUser = safeLsGet('graphly_active_session_user_v2');
        if (rawUser) {
          var parsed = JSON.parse(rawUser);
          if (parsed && (isAdminEmail(parsed.email) || isAdminEmail(parsed.loginId))) {
            safeLsSet(IGNORE_KEY, '1');
            return true;
          }
        }
        var app = window.graphApp;
        if (app && app.cloudUser && (isAdminEmail(app.cloudUser.email) || isAdminEmail(app.cloudUser.loginId))) {
          safeLsSet(IGNORE_KEY, '1');
          return true;
        }
      } catch (_) {}
      return false;
    }

    checkStoredOrLiveAdmin();

    if (
      safeLsGet(IGNORE_KEY) === '1' ||
      (typeof navigator !== 'undefined' && navigator.webdriver === true)
    ) {
      window[GA_DISABLE_KEY] = true;
      return;
    }

    // 4) 실행 환경 판별 (정식 웹 prod / PC 설치앱 desktop / 스테이지 검증용 ?telemetry_stage=1)
    var isDesktopApp = Boolean(
      window.__GRAPHLY_DESKTOP__ &&
      (window.__GRAPHLY_DESKTOP__.isDesktopApp || typeof window.__GRAPHLY_DESKTOP__ === 'object')
    );
    var isProdHost = (host === 'graphly.net' || host === 'www.graphly.net');
    var isStagePath = /^\/stage(?:\/|$)/i.test(rawPath);

    if (/(?:^|[?&])telemetry_stage=1(?:&|$)/.test(rawSearch)) {
      safeSsSet(STAGE_TEST_KEY, '1');
    }
    var isStageTestOn = (safeSsGet(STAGE_TEST_KEY) === '1');

    var env = '';
    if (isDesktopApp) {
      env = 'desktop';
    } else if (isProdHost && !isStagePath) {
      env = 'prod';
    } else if (isStageTestOn) {
      env = 'stage';
    } else {
      return; // 일반 /stage/ 개발 작업 및 로컬 에이전트 테스트는 기록하지 않음
    }

    // 5) 유입 영역(entryType) 판별
    function detectEntryType() {
      if (isDesktopApp) return 'desktop';
      if (/\/note(?:\/|$)/i.test(rawPath)) return 'sublink_note';
      if (/\/graph(?:\/|$)/i.test(rawPath)) return 'sublink_graph';
      if (/\/qr(?:\/|$)/i.test(rawPath)) return 'sublink_qr';
      if (/\/feedback(?:\/|$)/i.test(rawPath)) return 'sublink_feedback';
      var combined = (loc.hash || '') + '&' + rawSearch;
      if (
        /[?&]s=[A-Za-z0-9_-]{6,64}(?:&|$)/.test(rawSearch) ||
        /(?:#|&|\?)(?:share|student|view)=/i.test(combined) ||
        (document.documentElement && document.documentElement.classList.contains('shared-viewer-booting'))
      ) {
        return 'viewer';
      }
      return 'main';
    }

    var entryType = detectEntryType();

    // 6) 익명 방문자 ID(vid) & 재방문 회차(visitSeq) & 현재 세션 ID(sid) 결정
    function randHex(len) {
      var chars = '0123456789abcdef', out = '';
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var arr = new Uint8Array(len);
        window.crypto.getRandomValues(arr);
        for (var i = 0; i < len; i++) out += chars[arr[i] & 15];
        return out;
      }
      for (var j = 0; j < len; j++) out += chars[(Math.random() * 16) | 0];
      return out;
    }

    function getKstDateStr(ms) {
      try {
        return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
      } catch (_) {
        return '';
      }
    }

    var nowBootMs = Date.now();
    var todayKst = getKstDateStr(nowBootMs);
    var vid = safeLsGet(VID_KEY);
    if (!vid || !/^tv_[a-z0-9_]{10,52}$/.test(vid)) {
      var existingGuest = safeLsGet('graphly_guest_device_id_v1'); // 읽기 전용 참조만 수행
      if (existingGuest && /^gdev_[a-f0-9]{20,64}$/.test(existingGuest)) {
        vid = 'tv_' + existingGuest.slice(5, 33);
      } else {
        vid = 'tv_' + randHex(24);
      }
      safeLsSet(VID_KEY, vid);
    }

    var meta = { seq: 1, lastDate: '', lastActiveMs: 0 };
    try {
      var rawMeta = safeLsGet(META_KEY);
      if (rawMeta) {
        var pm = JSON.parse(rawMeta);
        if (pm && typeof pm === 'object') {
          meta.seq = Math.max(1, Number(pm.seq) || 1);
          meta.lastDate = String(pm.lastDate || '');
          meta.lastActiveMs = Number(pm.lastActiveMs) || 0;
        }
      }
    } catch (_) {}

    var prevVisitDate = '';
    if (meta.lastActiveMs > 0) {
      // 30분 이상 간격이 벌어졌을 때만 새 방문 회차(N회째 재방문)로 카운트
      if (nowBootMs - meta.lastActiveMs > 30 * 60 * 1000) {
        prevVisitDate = meta.lastDate || '';
        meta.seq += 1;
      } else if (meta.lastDate && meta.lastDate !== todayKst) {
        prevVisitDate = meta.lastDate;
      }
    }
    meta.lastDate = todayKst;
    meta.lastActiveMs = nowBootMs;
    safeLsSet(META_KEY, JSON.stringify(meta));

    // 같은 탭에서 새로고침(F5) 시에는 동일 sid 이어쓰기, 다른 영역(서브링크 -> 본체) 이동 시 새 카드 생성
    var sid = '';
    try {
      var savedSidRaw = safeSsGet(SID_SESSION_KEY);
      if (savedSidRaw) {
        var ps = JSON.parse(savedSidRaw);
        if (ps && ps.entryType === entryType && /^ts_[a-z0-9_]{10,44}$/.test(ps.sid)) {
          sid = ps.sid;
        }
      }
    } catch (_) {}
    if (!sid) {
      sid = 'ts_' + nowBootMs.toString(36) + '_' + randHex(12);
      safeSsSet(SID_SESSION_KEY, JSON.stringify({ sid: sid, entryType: entryType }));
    }

    // 7) 유입 경로 & 기기/브라우저 한글 정리
    function parseReferrerLabel() {
      if (isDesktopApp) return 'Windows 데스크톱 앱';
      var ref = String(document.referrer || '').trim();
      if (!ref) return '직접 접속 (또는 북마크·메신저)';
      try {
        var u = new URL(ref);
        var rh = u.hostname.toLowerCase();
        var rp = u.pathname || '/';
        if (rh === host || rh === 'graphly.net' || rh === 'www.graphly.net') {
          if (/\/note(?:\/|$)/i.test(rp)) return '서브링크 (/note/ 수업노트) 경유';
          if (/\/graph(?:\/|$)/i.test(rp)) return '서브링크 (/graph/ 그래프샘플) 경유';
          if (/\/qr(?:\/|$)/i.test(rp)) return '서브링크 (/qr/ 풀이영상QR) 경유';
          if (/\/feedback(?:\/|$)/i.test(rp)) return '서브링크 (/feedback/ 1:1첨삭) 경유';
          return '내부 페이지 이동 (' + rp.slice(0, 30) + ')';
        }
        if (rh.indexOf('blog.naver.com') !== -1 || rh.indexOf('m.blog.naver.com') !== -1) return '네이버 블로그 (' + rh + ')';
        if (rh.indexOf('cafe.naver.com') !== -1 || rh.indexOf('m.cafe.naver.com') !== -1) return '네이버 카페 (' + rh + ')';
        if (rh.indexOf('search.naver.com') !== -1 || rh.indexOf('m.search.naver.com') !== -1) return '네이버 검색';
        if (rh.indexOf('naver.com') !== -1) return '네이버 (' + rh + ')';
        if (rh.indexOf('google.') !== -1) return '구글 검색';
        if (rh.indexOf('youtube.com') !== -1 || rh.indexOf('youtu.be') !== -1) return '유튜브';
        if (rh.indexOf('instagram.com') !== -1) return '인스타그램';
        if (rh.indexOf('kakao') !== -1 || rh.indexOf('daum.net') !== -1) return '다음 / 카카오 (' + rh + ')';
        return rh.slice(0, 80);
      } catch (_) {
        return ref.slice(0, 80);
      }
    }

    function parseRefQueryTag() {
      try {
        var sp = new URLSearchParams(rawSearch);
        var parts = [];
        var keys = ['ref', 'utm_source', 'utm_medium', 'utm_campaign'];
        for (var i = 0; i < keys.length; i++) {
          var v = sp.get(keys[i]);
          if (v && v.trim()) parts.push(keys[i] + '=' + v.trim().slice(0, 30));
        }
        return parts.join(' · ').slice(0, 80);
      } catch (_) {
        return '';
      }
    }

    function detectDeviceInfo() {
      var ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
      var w = Math.round(window.innerWidth || (screen && screen.width) || 0);
      var h = Math.round(window.innerHeight || (screen && screen.height) || 0);
      var scr = (w > 0 && h > 0) ? (w + '×' + h) : '';

      if (isDesktopApp) {
        return { kind: 'desktop_app', label: 'Windows 설치앱', screen: scr };
      }
      var isIPad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      var isIPhone = /iPhone|iPod/i.test(ua);
      var isAndroid = /Android/i.test(ua);
      var isMobilePhone = isIPhone || (isAndroid && /Mobile/i.test(ua)) || (w > 0 && w < 620 && (isAndroid || navigator.maxTouchPoints > 1));
      var isTablet = isIPad || (isAndroid && !isMobilePhone);

      var os = isIPad ? 'iPadOS'
        : isIPhone ? 'iOS(아이폰)'
        : isAndroid ? 'Android'
        : /Windows/i.test(ua) ? 'Windows'
        : /Mac OS X/i.test(ua) ? 'macOS'
        : '기타OS';

      var br = /KAKAOTALK/i.test(ua) ? '카톡 인앱'
        : /NAVER\(/i.test(ua) ? '네이버앱'
        : /Edg\//i.test(ua) ? 'Edge'
        : /Whale\//i.test(ua) ? 'Whale'
        : /Chrome\//i.test(ua) || /CriOS\//i.test(ua) ? 'Chrome'
        : /Safari\//i.test(ua) ? 'Safari'
        : '브라우저';

      var kind = isMobilePhone ? 'mobile' : (isTablet ? 'tablet' : 'pc');
      return { kind: kind, label: os + ' · ' + br, screen: scr };
    }

    var devInfo = detectDeviceInfo();
    var referrerLabel = parseReferrerLabel();
    var refTag = parseRefQueryTag();

    // 8) 세션 상태 객체
    var state = {
      bootPerf: performance.now(),
      activeBuckets: {},
      pointers: {},
      flags: {},
      introState: '',
      userTag: '',
      inkCount: 0,
      timeline: [],
      truncated: false,
      abortedAsAdmin: false,
      flushTimer: null,
      lastFlushPerf: 0
    };

    function elapsedSec() {
      return Math.max(0, Math.round((performance.now() - state.bootPerf) / 1000));
    }

    function markActiveNow() {
      var bucket = Math.floor(elapsedSec() / 5);
      state.activeBuckets[bucket] = true;
      meta.lastActiveMs = Date.now();
      safeLsSet(META_KEY, JSON.stringify(meta));
    }

    function calcActiveSec() {
      var cnt = 0;
      for (var k in state.activeBuckets) {
        if (Object.prototype.hasOwnProperty.call(state.activeBuckets, k)) cnt++;
      }
      return Math.min(elapsedSec(), Math.max(1, cnt * 5));
    }

    function pushAction(label) {
      if (!label || state.abortedAsAdmin) return;
      markActiveNow();
      var clean = String(label).replace(/\s+/g, ' ').trim().slice(0, 72);
      if (!clean) return;
      var t = elapsedSec();
      var len = state.timeline.length;
      if (len > 0 && state.timeline[len - 1].a === clean) {
        state.timeline[len - 1].c = (state.timeline[len - 1].c || 1) + 1;
        state.timeline[len - 1].t = t;
        scheduleFlush(5000);
        return;
      }
      if (len >= MAX_TIMELINE) {
        state.truncated = true;
        scheduleFlush(8000);
        return;
      }
      state.timeline.push({ t: t, a: clean, c: 1 });
      scheduleFlush(4500);
    }

    // 초기 진입 이벤트 1줄 기록
    var entryMsgMap = {
      main: '🏠 본체 진입',
      viewer: '🔗 공유 노트 뷰어 진입',
      desktop: '💻 PC 설치앱 실행',
      sublink_note: '📄 [서브링크] 수업노트 샘플 진입',
      sublink_graph: '📈 [서브링크] 그래프 샘플 진입',
      sublink_qr: '📱 [서브링크] 풀이영상 QR 진입',
      sublink_feedback: '✍️ [서브링크] 1:1 첨삭 진입'
    };
    pushAction(entryMsgMap[entryType] || '🏠 페이지 진입');

    // 인트로 대문 모달 자동 오픈 여부 확인
    setTimeout(function () {
      try {
        var introModal = document.getElementById('graphlyIntroModal');
        if (introModal && (introModal.classList.contains('is-open') || introModal.classList.contains('show') || (window.graphlyIntroTour && window.graphlyIntroTour.isOpen))) {
          state.introState = 'opened';
          pushAction('🎬 5슬라이드 인트로 모달 열림');
        }
      } catch (_) {}
    }, 350);

    // 9) 주요 버튼 ID 한글 매핑 사전 (없으면 title / aria-label / 텍스트 자동 추출)
    var BUTTON_LABEL_MAP = {
      btnIntroStartNow: '🎬 인트로 [바로 시작하기]',
      btnIntroSkipClose: '🎬 인트로 [건너뛰기/닫기]',
      btnOpenIntroFromGuide: '🎬 가이드에서 [인트로 다시보기]',
      btnPdfImport: '📄 [파일/PDF 열기] 클릭',
      btnCloudHub: '☁️ [클라우드 보관함] 클릭',
      btnRailPresets: '📈 [그래프 추가] 서랍 클릭',
      btnRailPiecewise: '✂️ [구간 분할] 클릭',
      btnRailNAxis: '🧪 [시각화 도구] 클릭',
      btnRailStyle: '🎨 [스타일 & 배경] 클릭',
      btnRailSettings: '⚙️ [환경 설정] 클릭',
      btnRailResetBoard: '🧹 [캔버스 초기화] 클릭',
      btnAudioRecordToggle: '🎙️ [음성·판서 녹화] 버튼 클릭',
      btnOpenShareModal: '🔗 [내보내기 / 공유] 모달 클릭',
      btnViewerWatchVideo: '▶ 뷰어 [영상보기] 재생',
      btnViewerGateWatchVideo: '▶ 뷰어 첫화면 [영상보기] 선택',
      btnViewerFullscreenGateStart: '📖 뷰어 첫화면 [노트보기] 선택',
      btnViewerEnterEdit: '✏️ 뷰어 [칠판으로 열기/편집] 전환!',
      btnViewerPrevSlide: '◀ 뷰어 이전 페이지',
      btnViewerNextSlide: '▶ 뷰어 다음 페이지',
      btnViewerEdgePrev: '◀ 뷰어 이전 페이지',
      btnViewerEdgeNext: '▶ 뷰어 다음 페이지',
      gsBtnStartGraphly: '🚀 서브링크 [그래플리 시작하기] 본체 이동!'
    };

    function getIntroCurrentSlideTag() {
      try {
        if (window.graphlyIntroTour && typeof window.graphlyIntroTour.currentSlide === 'number') {
          return ' (' + (window.graphlyIntroTour.currentSlide + 1) + '/5 슬라이드)';
        }
      } catch (_) {}
      return '';
    }

    // 모든 클릭 감지 (capture: true, passive: true — 실제 사람 입력만)
    document.addEventListener('click', function (e) {
      try {
        if (!e || e.isTrusted === false || state.abortedAsAdmin) return;
        if (checkStoredOrLiveAdmin()) {
          state.abortedAsAdmin = true;
          window[GA_DISABLE_KEY] = true;
          return;
        }

        var t = e.target;
        if (!t || typeof t.closest !== 'function') return;

        // PC 설치파일(.exe) 다운로드 링크 감지
        var dlAnchor = t.closest('a[href*="Setup_Windows_x64.exe"]');
        if (dlAnchor) {
          state.flags.pcDownload = true;
          state.introState = state.introState === 'opened' ? 'dl_pc' : state.introState;
          pushAction('💿 [PC버전 설치파일 다운로드] 클릭!');
          flushNow(true);
          return;
        }

        // 서브링크 -> 본체(graphly.net/) 이동 링크 감지
        var mainLink = t.closest('a[href*="graphly.net"]');
        if (mainLink && entryType.indexOf('sublink_') === 0) {
          state.flags.toMain = true;
          pushAction('🚀 [그래플리 무료로 시작하기] 본체 이동 클릭!');
          flushNow(true);
          return;
        }

        var el = t.closest('button, a, [role="button"], [data-preset], .cat-tab-btn');
        if (!el) return;

        var id = String(el.id || '').trim();
        if (id === 'btnIntroStartNow' || id === 'btnIntroSkipClose') {
          var sTag = getIntroCurrentSlideTag();
          state.flags.introClosed = true;
          state.introState = 'closed' + sTag;
          pushAction((BUTTON_LABEL_MAP[id] || '인트로 닫기') + sTag);
          return;
        }

        if (id && BUTTON_LABEL_MAP[id]) {
          if (id === 'btnPdfImport') state.flags.pdf = true;
          if (id === 'btnOpenShareModal') state.flags.share = true;
          if (id === 'btnViewerWatchVideo' || id === 'btnViewerGateWatchVideo') state.flags.viewerPlay = true;
          if (id === 'btnViewerEnterEdit') state.flags.viewerEdit = true;
          pushAction(BUTTON_LABEL_MAP[id]);
          return;
        }

        // 그래프 개형 프리셋 카드 클릭 감지
        var presetKey = el.getAttribute('data-preset');
        if (presetKey) {
          state.flags.graph = true;
          var pTitle = (el.getAttribute('title') || el.textContent || presetKey).trim().slice(0, 28);
          pushAction('📈 개형 선택: ' + pTitle);
          return;
        }

        // PC 데스크톱 스크린판서 / F8 빠른 캡처 버튼 감지
        if (id.indexOf('gdesk') === 0 || (el.className && typeof el.className === 'string' && el.className.indexOf('gdesk') !== -1)) {
          var gdTitle = (el.getAttribute('title') || el.getAttribute('aria-label') || el.textContent || id).replace(/\s+/g, ' ').trim().slice(0, 32);
          if (/스크린|판서|화면/i.test(gdTitle)) state.flags.desktopSa = true;
          if (/캡처|F8/i.test(gdTitle)) state.flags.desktopCap = true;
          if (gdTitle) pushAction('💻 [PC앱] ' + gdTitle);
          return;
        }

        var rawLabel = (
          el.getAttribute('title') ||
          el.getAttribute('aria-label') ||
          (el.textContent || '').replace(/\s+/g, ' ').trim()
        );
        if (rawLabel) {
          // 툴팁 내 단축키 괄호 정리 후 간결하게 기록
          var shortLbl = rawLabel.trim().slice(0, 32);
          if (shortLbl.length >= 1) {
            if (/녹화/.test(shortLbl)) state.flags.record = true;
            if (/공유|QR|복사/.test(shortLbl)) state.flags.share = true;
            if (/로그인|가입/.test(shortLbl)) state.flags.login = true;
            pushAction('🖱️ [' + shortLbl + '] 클릭');
          }
        } else if (id) {
          pushAction('🖱️ [#' + id.slice(0, 28) + '] 클릭');
        }
      } catch (_) {}
    }, { capture: true, passive: true });

    // 10) 칠판 필기 & 그래프 드래그 감지 (pointermove 0개! pointerdown 캡처 스냅샷 -> pointerup setTimeout 0 비교)
    function countAllInkStrokes(app) {
      if (!app) return 0;
      var total = Array.isArray(app.inkStrokes) ? app.inkStrokes.length : 0;
      if (Array.isArray(app.problemInkStrokes)) total += app.problemInkStrokes.length;
      if (Array.isArray(app.graphInkStrokes)) total += app.graphInkStrokes.length;
      if (Array.isArray(app.extraProblemCards)) {
        for (var i = 0; i < app.extraProblemCards.length; i++) {
          var ep = app.extraProblemCards[i];
          if (ep && ep.el && Array.isArray(ep.el._cardInkStrokes)) total += ep.el._cardInkStrokes.length;
        }
      }
      if (Array.isArray(app.extraGraphCards)) {
        for (var j = 0; j < app.extraGraphCards.length; j++) {
          var eg = app.extraGraphCards[j];
          if (eg && eg.el && Array.isArray(eg.el._cardInkStrokes)) total += eg.el._cardInkStrokes.length;
        }
      }
      return total;
    }

    var downSnap = null;

    window.addEventListener('pointerdown', function (e) {
      try {
        if (!e || e.isTrusted === false || state.abortedAsAdmin) return;
        var pType = String(e.pointerType || '').toLowerCase();
        if (pType === 'pen' || pType === 'mouse' || pType === 'touch') {
          state.pointers[pType] = true;
        }
        markActiveNow();

        var app = window.graphApp;
        if (!app) { downSnap = null; return; }
        var t = e.target;
        var onCanvasOrCard = Boolean(
          t && (
            t.id === 'graphCanvas' ||
            t.id === 'graphCardCanvas' ||
            (typeof t.closest === 'function' && t.closest('#graphCardWidget, .extra-graph-card-widget, #problemCardWidget, .extra-problem-card-widget'))
          )
        );
        if (!onCanvasOrCard) { downSnap = null; return; }

        downSnap = {
          x: Number(e.clientX) || 0,
          y: Number(e.clientY) || 0,
          slideIdx: app.lessonPlaylistIndex || 0,
          inkTotal: countAllInkStrokes(app),
          dropCount: Array.isArray(app.dropLines) ? app.dropLines.length : 0,
          onGraphSurface: Boolean(
            (t.id === 'graphCanvas' && !app.isGraphCovered) ||
            t.id === 'graphCardCanvas' ||
            (typeof t.closest === 'function' && t.closest('#graphCardWidget, .extra-graph-card-widget'))
          )
        };
      } catch (_) {}
    }, { capture: true, passive: true });

    window.addEventListener('pointerup', function (e) {
      try {
        if (!e || e.isTrusted === false || !downSnap || state.abortedAsAdmin) return;
        var snap = downSnap;
        downSnap = null;
        var upX = Number(e.clientX) || 0;
        var upY = Number(e.clientY) || 0;

        setTimeout(function () {
          try {
            var app = window.graphApp;
            if (!app || state.abortedAsAdmin) return;
            if (
              app._isLoadingSavedWorkspacePackage ||
              app._isDeserializingSlide ||
              app.isAudioPlaying ||
              app._isAudioReplayActive ||
              app._isApplyingAudioTimelineState ||
              (app.lessonPlaylistIndex || 0) !== snap.slideIdx
            ) {
              return;
            }

            // 로그인 상태 및 PDF/녹화 상태 보조 동기화
            syncPassiveAppFlags(app);

            var afterInk = countAllInkStrokes(app);
            if (afterInk > snap.inkTotal) {
              state.flags.ink = true;
              state.inkCount = Math.max(state.inkCount, afterInk);
              pushAction('✍️ 칠판/카드 펜 필기');
              return;
            }

            var afterDrop = Array.isArray(app.dropLines) ? app.dropLines.length : 0;
            if (afterDrop > snap.dropCount) {
              state.flags.graph = true;
              pushAction('📍 그래프 보조 수선 추가');
              return;
            }

            var dist = Math.hypot(upX - snap.x, upY - snap.y);
            if (snap.onGraphSurface && dist > 8 && (!app.isInkMode || app.activeInkTool === 'select')) {
              state.flags.graph = true;
              pushAction('📈 그래프 곡선/극점 드래그');
            }
          } catch (_) {}
        }, 0);
      } catch (_) {}
    }, { capture: true, passive: true });

    function syncPassiveAppFlags(app) {
      if (!app) return;
      if (checkStoredOrLiveAdmin()) {
        state.abortedAsAdmin = true;
        window[GA_DISABLE_KEY] = true;
        return;
      }
      if (app.cloudUser && app.cloudUser.uid) {
        state.flags.login = true;
        if (!state.userTag) {
          var uidHash = sha256AsciiHex('graphly_uid:' + String(app.cloudUser.uid)).slice(0, 8);
          var prov = app.cloudUser.authProvider === 'google' ? 'Google회원' : '이메일회원';
          state.userTag = prov + '#' + (uidHash || 'user');
        }
      }
      if (app.pdfDoc || app.problemCardData || app.pdfPageBoardData) {
        state.flags.pdf = true;
      }
      if (app.isAudioRecording) {
        state.flags.record = true;
      }
      if (document.body && document.body.classList.contains('screen-annotate-mode')) {
        state.flags.desktopSa = true;
      }
    }

    // 11) 비콘 전송 엔진 (음성 녹화 중에는 네트워크 전송 자동 유예하여 녹화 안정성 100% 보호)
    function buildPayload() {
      var app = window.graphApp;
      if (app) syncPassiveAppFlags(app);
      if (state.abortedAsAdmin) return null;

      return {
        sid: sid,
        vid: vid,
        env: env,
        visitSeq: meta.seq,
        prevVisitDate: prevVisitDate,
        entryType: entryType,
        entryPath: (rawPath + (rawSearch ? rawSearch.slice(0, 40) : '')).slice(0, 100),
        referrer: referrerLabel,
        refTag: refTag,
        deviceKind: devInfo.kind,
        osBrowser: devInfo.label,
        screen: devInfo.screen,
        pointers: Object.keys(state.pointers),
        introState: state.introState,
        userTag: state.userTag,
        flags: state.flags,
        inkCount: state.inkCount,
        totalSec: elapsedSec(),
        activeSec: calcActiveSec(),
        timeline: state.timeline,
        truncated: state.truncated
      };
    }

    function flushNow(isUnload) {
      try {
        if (state.flushTimer) {
          clearTimeout(state.flushTimer);
          state.flushTimer = null;
        }
        if (state.abortedAsAdmin) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

        var app = window.graphApp;
        if (!isUnload && app && app.isAudioRecording) {
          // 녹화 종료 후 전송되도록 유예
          scheduleFlush(15000);
          return;
        }

        var payload = buildPayload();
        if (!payload) return;

        state.lastFlushPerf = performance.now();
        var jsonStr = JSON.stringify(payload);

        // Safari 탭 종료 시 CORS Preflight 없이 즉시 나가는 text/plain sendBeacon 우선 사용
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          var blob = new Blob([jsonStr], { type: 'text/plain;charset=UTF-8' });
          if (navigator.sendBeacon(ENDPOINT, blob)) return;
        }
        if (typeof fetch === 'function') {
          fetch(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: jsonStr,
            keepalive: true,
            mode: 'cors'
          }).catch(function () {});
        }
      } catch (_) {}
    }

    function scheduleFlush(delayMs) {
      if (state.abortedAsAdmin || state.flushTimer) return;
      state.flushTimer = setTimeout(function () {
        state.flushTimer = null;
        flushNow(false);
      }, delayMs || 5000);
    }

    // 첫 진입 2.5초 후 1회 초기 등록 (5초 내 빠른 이탈자도 포착)
    scheduleFlush(2500);

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        flushNow(true);
      }
    });
    window.addEventListener('pagehide', function () {
      flushNow(true);
    });
  } catch (_) {
    // 수집기 내부 어떤 예외도 본 프로그램으로 전파되지 않음
  }
})();
