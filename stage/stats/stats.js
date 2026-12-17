/* ============================================================================
   📊 Graphly 비공개 방문자 행동 타임라인 대시보드 컨트롤러 (stats.js)
   - Secondary Firebase App('graphly_stats_admin')을 사용하여 본체 탭 로그인과 100% 격리
   ============================================================================ */
(function () {
  'use strict';

  var FIREBASE_CONFIG = {
    apiKey: "AIzaSyDW9F0xpg05IfG82L3H5nBMTXOs9XYtwpU",
    authDomain: "graphly-net.firebaseapp.com",
    projectId: "graphly-net",
    storageBucket: "graphly-net.firebasestorage.app",
    messagingSenderId: "934768067823",
    appId: "1:934768067823:web:c7601110f7d4878680071a"
  };

  var ADMIN_API_URL = "https://asia-northeast3-graphly-net.cloudfunctions.net/adminTelemetryDashboard";
  var IGNORE_KEY = "graphly_ignore_analytics_v1";
  var isStageLocation = /^\/stage(?:\/|$)/i.test(window.location.pathname || '');

  // 본체 [DEFAULT] 앱과 인증 세션이 섞이지 않도록 독립 Secondary App 이름으로 초기화
  var statsApp = null;
  try {
    statsApp = firebase.apps.find(function (a) { return a && a.name === 'graphly_stats_admin'; })
      || firebase.initializeApp(FIREBASE_CONFIG, 'graphly_stats_admin');
  } catch (err) {
    statsApp = firebase.initializeApp(FIREBASE_CONFIG);
  }
  var auth = statsApp.auth();

  var elAuthGate = document.getElementById('authGate');
  var elDashApp = document.getElementById('dashApp');
  var elAuthMsg = document.getElementById('authStatusMsg');
  var elAdminAccount = document.getElementById('lblAdminAccount');
  var elBtnToggleIgnore = document.getElementById('btnToggleIgnoreMe');
  var elSelEnvMode = document.getElementById('selEnvMode');
  var elBtnClearStage = document.getElementById('btnClearStage');
  var elSelGroupMode = document.getElementById('selGroupMode');
  var elVisitorList = document.getElementById('visitorList');
  var elFunnelGrid = document.getElementById('funnelGrid');

  var currentUser = null;
  var rawSessions = [];
  var activeFilter = 'all';

  if (isStageLocation && elSelEnvMode) {
    elSelEnvMode.value = 'all';
  }

  function safeLsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function safeLsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function safeLsRemove(k) { try { localStorage.removeItem(k); } catch (_) {} }

  function syncIgnoreButtonUI() {
    var ignored = safeLsGet(IGNORE_KEY) === '1';
    if (!elBtnToggleIgnore) return;
    if (ignored) {
      elBtnToggleIgnore.className = 'ctrl-btn is-on';
      elBtnToggleIgnore.textContent = '🛡️ 내 기기 통계 제외: 켜짐 ✓';
    } else {
      elBtnToggleIgnore.className = 'ctrl-btn is-off';
      elBtnToggleIgnore.textContent = '⚠️ 내 기기 통계 제외: 꺼짐 (테스트 중)';
    }
  }

  if (elBtnToggleIgnore) {
    elBtnToggleIgnore.addEventListener('click', function () {
      if (safeLsGet(IGNORE_KEY) === '1') {
        safeLsRemove(IGNORE_KEY);
      } else {
        safeLsSet(IGNORE_KEY, '1');
      }
      syncIgnoreButtonUI();
    });
  }

  function setAuthError(msg) {
    if (elAuthMsg) elAuthMsg.textContent = msg || '';
  }

  document.getElementById('btnGoogleLogin').addEventListener('click', function () {
    setAuthError('Google 로그인 확인 중...');
    var provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider).catch(function (err) {
      if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
        auth.signInWithRedirect(provider);
        return;
      }
      setAuthError('Google 로그인 실패: ' + ((err && err.message) || '다시 시도해 주세요.'));
    });
  });

  document.getElementById('emailLoginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = String(document.getElementById('inpAdminEmail').value || '').trim();
    var pw = String(document.getElementById('inpAdminPw').value || '');
    if (!email || !pw) return;
    setAuthError('로그인 확인 중...');
    auth.signInWithEmailAndPassword(email, pw).catch(function (err) {
      setAuthError('로그인 실패: 이메일 또는 비밀번호를 확인해 주세요.');
    });
  });

  document.getElementById('btnLogout').addEventListener('click', function () {
    auth.signOut();
  });

  document.getElementById('btnRefresh').addEventListener('click', function () {
    fetchDashboardData();
  });

  if (elSelEnvMode) {
    elSelEnvMode.addEventListener('change', function () {
      syncStageClearBtn();
      fetchDashboardData();
    });
  }

  if (elSelGroupMode) {
    elSelGroupMode.addEventListener('change', function () {
      renderAll();
    });
  }

  if (elBtnClearStage) {
    elBtnClearStage.addEventListener('click', function () {
      if (!confirm('스테이지(stage) 테스트 방문 기록을 모두 비우시겠습니까?')) return;
      callAdminApi({ action: 'clear_stage' }).then(function () {
        fetchDashboardData();
      });
    });
  }

  document.getElementById('entryFilterTabs').addEventListener('click', function (e) {
    var btn = e.target && e.target.closest('.tab-btn');
    if (!btn) return;
    activeFilter = btn.getAttribute('data-filter') || 'all';
    var allBtns = document.querySelectorAll('#entryFilterTabs .tab-btn');
    for (var i = 0; i < allBtns.length; i++) {
      allBtns[i].classList.toggle('active', allBtns[i] === btn);
    }
    renderAll();
  });

  function syncStageClearBtn() {
    if (!elBtnClearStage || !elSelEnvMode) return;
    var show = (elSelEnvMode.value === 'stage' || elSelEnvMode.value === 'all');
    elBtnClearStage.classList.toggle('hidden', !show);
  }

  auth.onAuthStateChanged(function (user) {
    currentUser = user || null;
    if (!currentUser) {
      elAuthGate.classList.remove('hidden');
      elDashApp.classList.add('hidden');
      return;
    }
    setAuthError('관리자 권한 확인 중...');
    syncStageClearBtn();
    fetchDashboardData();
  });

  async function callAdminApi(payload) {
    if (!currentUser) throw new Error('로그인이 필요합니다.');
    var token = await currentUser.getIdToken();
    var res = await fetch(ADMIN_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token
      },
      body: JSON.stringify(payload || {})
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || !data || !data.ok) {
      var err = new Error((data && data.message) || ('오류 (' + res.status + ')'));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  var autoExcludedOnceInTab = false;

  async function fetchDashboardData() {
    if (!currentUser) return;
    try {
      if (elVisitorList && !elDashApp.classList.contains('hidden')) {
        elVisitorList.innerHTML = '<div class="empty-box">데이터를 불러오는 중...</div>';
      }
      var envMode = elSelEnvMode ? elSelEnvMode.value : 'live';
      var data = await callAdminApi({
        action: 'list',
        envMode: envMode,
        limit: 300
      });

      // 서버 관리자 검증 통과 직후에만 현재 브라우저 자동 제외 기본 활성화
      if (!autoExcludedOnceInTab) {
        autoExcludedOnceInTab = true;
        if (safeLsGet(IGNORE_KEY) === null) {
          safeLsSet(IGNORE_KEY, '1');
        }
      }
      syncIgnoreButtonUI();

      elAuthGate.classList.add('hidden');
      elDashApp.classList.remove('hidden');
      setAuthError('');
      if (elAdminAccount) {
        elAdminAccount.textContent = currentUser.email || '관리자';
      }

      rawSessions = Array.isArray(data.sessions) ? data.sessions : [];
      renderAll();
    } catch (err) {
      if (err && err.status === 403) {
        await auth.signOut();
        setAuthError('승인된 관리자 계정이 아닙니다. 등록된 관리자 이메일로 로그인해 주세요.');
        return;
      }
      setAuthError('조회 실패: ' + ((err && err.message) || '네트워크를 확인해 주세요.'));
    }
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtDuration(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return s + '초';
    var m = Math.floor(s / 60);
    var r = s % 60;
    if (m < 60) return m + '분' + (r > 0 ? ' ' + r + '초' : '');
    var h = Math.floor(m / 60);
    return h + '시간 ' + (m % 60) + '분';
  }

  function fmtClockTime(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' + m : String(m)) + ':' + (r < 10 ? '0' + r : String(r));
  }

  function fmtDateTime(ms) {
    if (!ms) return '-';
    try {
      var d = new Date(Number(ms));
      var mo = d.getMonth() + 1;
      var da = d.getDate();
      var hh = d.getHours();
      var mm = d.getMinutes();
      return (mo < 10 ? '0' + mo : mo) + '/' + (da < 10 ? '0' + da : da) + ' ' +
        (hh < 10 ? '0' + hh : hh) + ':' + (mm < 10 ? '0' + mm : mm);
    } catch (_) {
      return '-';
    }
  }

  function entryLabel(et) {
    var map = {
      main: '🏠 본체',
      viewer: '🔗 공유뷰어',
      desktop: '💻 PC설치앱',
      sublink_note: '📄 /note/ 수업노트',
      sublink_graph: '📈 /graph/ 그래프샘플',
      sublink_qr: '📱 /qr/ 풀이영상QR',
      sublink_feedback: '✍️ /feedback/ 1:1첨삭'
    };
    return map[et] || et || '본체';
  }

  function pointerLabel(list) {
    if (!Array.isArray(list) || !list.length) return '클릭 전';
    var map = { pen: '🖊️ 펜', mouse: '🖱️ 마우스', touch: '👆 터치' };
    return list.map(function (p) { return map[p] || p; }).join(' + ');
  }

  function deviceBadgeText(kind) {
    var map = {
      desktop_app: '💻 PC설치앱',
      pc: '🖥️ PC 웹',
      tablet: '📱 태블릿/아이패드',
      mobile: '📲 스마트폰'
    };
    return map[kind] || '기기';
  }

  // 방문자(vid) 단위로 세션 묶기
  function buildVisitorGroups(sessions) {
    var map = new Map();
    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      var key = s.vid || s.sid;
      if (!map.has(key)) {
        map.set(key, {
          vid: key,
          shortId: String(key).replace(/^tv_/, '').slice(0, 6).toUpperCase(),
          sessions: [],
          lastActiveAtMs: 0,
          maxVisitSeq: 1,
          totalSecSum: 0,
          activeSecSum: 0,
          pointers: new Set(),
          flags: {},
          entryTypes: new Set(),
          deviceKind: s.deviceKind || 'pc',
          osBrowser: s.osBrowser || '',
          screen: s.screen || '',
          userTag: '',
          inkMax: 0
        });
      }
      var g = map.get(key);
      g.sessions.push(s);
      if ((s.lastActiveAtMs || 0) > g.lastActiveAtMs) {
        g.lastActiveAtMs = s.lastActiveAtMs || 0;
        g.deviceKind = s.deviceKind || g.deviceKind;
        g.osBrowser = s.osBrowser || g.osBrowser;
        g.screen = s.screen || g.screen;
      }
      g.maxVisitSeq = Math.max(g.maxVisitSeq, Number(s.visitSeq) || 1);
      g.totalSecSum += (Number(s.totalSec) || 0);
      g.activeSecSum += (Number(s.activeSec) || 0);
      g.inkMax = Math.max(g.inkMax, Number(s.inkCount) || 0);
      if (s.userTag && !g.userTag) g.userTag = s.userTag;
      g.entryTypes.add(s.entryType || 'main');
      if (Array.isArray(s.pointers)) {
        s.pointers.forEach(function (p) { g.pointers.add(p); });
      }
      if (s.flags && typeof s.flags === 'object') {
        Object.keys(s.flags).forEach(function (fk) {
          if (s.flags[fk]) g.flags[fk] = true;
        });
      }
    }
    var arr = Array.from(map.values());
    arr.forEach(function (g) {
      g.sessions.sort(function (a, b) { return (b.startedAtMs || 0) - (a.startedAtMs || 0); });
    });
    arr.sort(function (a, b) { return b.lastActiveAtMs - a.lastActiveAtMs; });
    return arr;
  }

  function matchesActiveFilterForGroup(g) {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'main') return g.entryTypes.has('main');
    if (activeFilter === 'sublink') {
      return g.entryTypes.has('sublink_note') || g.entryTypes.has('sublink_graph') ||
        g.entryTypes.has('sublink_qr') || g.entryTypes.has('sublink_feedback');
    }
    if (activeFilter === 'viewer') return g.entryTypes.has('viewer');
    if (activeFilter === 'desktop') return g.entryTypes.has('desktop') || g.deviceKind === 'desktop_app';
    if (activeFilter === 'returning') return g.maxVisitSeq >= 2 || g.sessions.length >= 2;
    if (activeFilter === 'pen') return g.pointers.has('pen');
    return true;
  }

  function matchesActiveFilterForSession(s) {
    if (activeFilter === 'all') return true;
    var et = s.entryType || 'main';
    if (activeFilter === 'main') return et === 'main';
    if (activeFilter === 'sublink') return et.indexOf('sublink_') === 0;
    if (activeFilter === 'viewer') return et === 'viewer';
    if (activeFilter === 'desktop') return et === 'desktop' || s.deviceKind === 'desktop_app';
    if (activeFilter === 'returning') return (Number(s.visitSeq) || 1) >= 2;
    if (activeFilter === 'pen') return Array.isArray(s.pointers) && s.pointers.indexOf('pen') !== -1;
    return true;
  }

  function renderSummaryAndFunnel(allGroups) {
    var totalVisitors = allGroups.length;
    var totalSessions = rawSessions.length;
    var returningVisitors = allGroups.filter(function (g) { return g.maxVisitSeq >= 2; }).length;
    var penVisitors = allGroups.filter(function (g) { return g.pointers.has('pen'); }).length;

    var devCounts = { pc: 0, desktop_app: 0, tablet: 0, mobile: 0 };
    var totalSecSum = 0;
    var activeSecSum = 0;

    allGroups.forEach(function (g) {
      devCounts[g.deviceKind] = (devCounts[g.deviceKind] || 0) + 1;
      totalSecSum += g.totalSecSum;
      activeSecSum += g.activeSecSum;
    });

    document.getElementById('kpiVisitors').textContent = totalVisitors + '명';
    document.getElementById('kpiVisitorsSub').textContent = '총 접속 세션 ' + totalSessions + '건 · 🖊️ 펜 감지 ' + penVisitors + '명';

    var retPct = totalVisitors > 0 ? Math.round((returningVisitors / totalVisitors) * 100) : 0;
    document.getElementById('kpiReturning').textContent = returningVisitors + '명 (' + retPct + '%)';
    document.getElementById('kpiReturningSub').textContent = '같은 기기로 30분 이후 다시 찾아온 사용자';

    document.getElementById('kpiDevices').textContent =
      'PC ' + (devCounts.pc || 0) + ' · 앱 ' + (devCounts.desktop_app || 0) +
      ' · 태블릿 ' + (devCounts.tablet || 0) + ' · 폰 ' + (devCounts.mobile || 0);
    document.getElementById('kpiDevicesSub').textContent = '스마트폰 둘러보기 vs PC·태블릿 실수업 기기 구분';

    var avgTotal = totalVisitors > 0 ? Math.round(totalSecSum / totalVisitors) : 0;
    var avgActive = totalVisitors > 0 ? Math.round(activeSecSum / totalVisitors) : 0;
    document.getElementById('kpiDuration').textContent = fmtDuration(avgTotal) + ' / ' + fmtDuration(avgActive);
    document.getElementById('kpiDurationSub').textContent = '앞: 총 머문 시간 · 뒤: 실제 손 움직인 시간';

    // 퍼널/핵심 행동 도달률 (단순 공유뷰어 학생 열람만 한 방문자는 제외한 본체·서브링크·PC앱 방문자 기준)
    var coreGroups = allGroups.filter(function (g) {
      return g.entryTypes.has('main') || g.entryTypes.has('desktop') ||
        g.entryTypes.has('sublink_note') || g.entryTypes.has('sublink_graph') ||
        g.entryTypes.has('sublink_qr') || g.entryTypes.has('sublink_feedback') ||
        g.flags.viewerEdit;
    });
    var baseN = coreGroups.length;
    document.getElementById('lblFunnelBase').textContent =
      '본체 · 서브링크 · PC앱 방문자 ' + baseN + '명 기준 (단순 뷰어 열람 제외)';

    var steps = [
      { name: '🏠 본체·앱 도달', cnt: coreGroups.filter(function (g) { return g.entryTypes.has('main') || g.entryTypes.has('desktop') || g.flags.toMain || g.flags.viewerEdit; }).length },
      { name: '🎬 인트로 통과', cnt: coreGroups.filter(function (g) { return g.flags.introClosed || g.entryTypes.has('desktop'); }).length },
      { name: '✍️ 펜 필기', cnt: coreGroups.filter(function (g) { return g.flags.ink; }).length },
      { name: '📈 그래프 조작', cnt: coreGroups.filter(function (g) { return g.flags.graph; }).length },
      { name: '📄 PDF·문제', cnt: coreGroups.filter(function (g) { return g.flags.pdf; }).length },
      { name: '🎙️ 녹화 사용', cnt: coreGroups.filter(function (g) { return g.flags.record; }).length },
      { name: '🔗 공유·내보내기', cnt: coreGroups.filter(function (g) { return g.flags.share; }).length },
      { name: '🔐 로그인·PC다운', cnt: coreGroups.filter(function (g) { return g.flags.login || g.flags.pcDownload || g.entryTypes.has('desktop'); }).length }
    ];

    elFunnelGrid.innerHTML = steps.map(function (st) {
      var pct = baseN > 0 ? Math.round((st.cnt / baseN) * 100) : 0;
      return (
        '<div class="f-step">' +
          '<div class="f-step-name">' + esc(st.name) + '</div>' +
          '<div><span class="f-step-num">' + st.cnt + '명</span><span class="f-step-pct">' + pct + '%</span></div>' +
          '<div class="f-bar-track"><div class="f-bar-fill" style="width:' + pct + '%"></div></div>' +
        '</div>'
      );
    }).join('');
  }

  function renderTimelineHtml(s) {
    var tl = Array.isArray(s.timeline) ? s.timeline : [];
    if (!tl.length) return '<span style="font-size:12px;color:#94a3b8;">기록된 세부 클릭 없음</span>';
    var chips = tl.map(function (item) {
      var cntHtml = (item.c && item.c > 1) ? '<span class="tl-cnt">×' + item.c + '</span>' : '';
      return (
        '<span class="tl-chip">' +
          '<span class="tl-time">' + fmtClockTime(item.t) + '</span>' +
          '<span>' + esc(item.a) + '</span>' +
          cntHtml +
        '</span>'
      );
    });
    if (s.truncated) {
      chips.push('<span class="tl-chip"><span class="tl-cnt">+ 이후 장시간 사용 생략</span></span>');
    }
    return '<div class="tl-flow">' + chips.join('<span class="tl-arrow">➔</span>') + '</div>';
  }

  function buildSignalBadges(flags, pointers, entryTypes, maxSeq, env) {
    var b = [];
    if (env === 'stage') b.push('<span class="badge b-stage">STAGE 테스트</span>');
    if (env === 'desktop' || (entryTypes && entryTypes.has('desktop'))) {
      b.push('<span class="badge b-desktop">💻 PC 설치앱</span>');
    }
    if (maxSeq >= 2) b.push('<span class="badge b-return">🔁 ' + maxSeq + '회째 방문</span>');
    if (pointers && pointers.has('pen')) b.push('<span class="badge b-pen">🖊️ 실제 펜 감지</span>');

    var hasSub = entryTypes && (
      entryTypes.has('sublink_note') || entryTypes.has('sublink_graph') ||
      entryTypes.has('sublink_qr') || entryTypes.has('sublink_feedback')
    );
    if ((hasSub && entryTypes.has('main')) || flags.toMain) {
      b.push('<span class="badge b-conv">🚀 서브링크 ➔ 본앱 전환</span>');
    }
    if (flags.viewerEdit) b.push('<span class="badge b-conv">✏️ 뷰어 ➔ 칠판 편집 전환</span>');
    if (flags.pcDownload) b.push('<span class="badge b-conv">💿 PC앱 다운로드</span>');
    if (flags.ink) b.push('<span class="badge b-act">✍️ 필기</span>');
    if (flags.graph) b.push('<span class="badge b-act">📈 그래프</span>');
    if (flags.pdf) b.push('<span class="badge b-act">📄 PDF</span>');
    if (flags.record) b.push('<span class="badge b-act">🎙️ 녹화</span>');
    if (flags.share) b.push('<span class="badge b-act">🔗 공유</span>');
    if (flags.login) b.push('<span class="badge b-conv">🔐 로그인</span>');
    if (flags.desktopSa) b.push('<span class="badge b-act">🖥️ 스크린판서</span>');
    if (flags.desktopCap) b.push('<span class="badge b-act">✂️ F8캡처</span>');
    return b.join('');
  }

  function renderAll() {
    var allGroups = buildVisitorGroups(rawSessions);
    renderSummaryAndFunnel(allGroups);

    var groupMode = elSelGroupMode ? elSelGroupMode.value : 'visitor';

    if (groupMode === 'session') {
      var list = rawSessions.filter(matchesActiveFilterForSession);
      if (!list.length) {
        elVisitorList.innerHTML = '<div class="empty-box">조건에 맞는 방문 기록이 아직 없습니다.</div>';
        return;
      }
      elVisitorList.innerHTML = list.map(function (s) {
        var shortId = String(s.vid || s.sid).replace(/^tv_/, '').slice(0, 6).toUpperCase();
        var who = s.userTag ? ('회원 (' + s.userTag + ') · 기기 #' + shortId) : ('손님 #' + shortId);
        var pSet = new Set(Array.isArray(s.pointers) ? s.pointers : []);
        var eSet = new Set([s.entryType || 'main']);
        var badges = buildSignalBadges(s.flags || {}, pSet, eSet, Number(s.visitSeq) || 1, s.env);
        return (
          '<div class="v-card">' +
            '<div class="v-head">' +
              '<div class="v-title-row">' +
                '<span class="v-who">' + esc(who) + '</span>' +
                '<span class="badge">' + esc(entryLabel(s.entryType)) + '</span>' +
                badges +
              '</div>' +
              '<button type="button" class="del-btn" data-del-sid="' + esc(s.sid) + '">기록 삭제</button>' +
            '</div>' +
            '<div class="v-meta">' +
              '<span>🕒 <strong>' + fmtDateTime(s.startedAtMs) + '</strong></span>' +
              '<span>' + esc(deviceBadgeText(s.deviceKind)) + ' · ' + esc(s.osBrowser || '') + (s.screen ? ' (' + esc(s.screen) + ')' : '') + '</span>' +
              '<span>입력: <strong>' + esc(pointerLabel(s.pointers)) + '</strong></span>' +
              '<span>유입: <strong>' + esc(s.referrer || '직접 접속') + '</strong>' + (s.refTag ? ' [' + esc(s.refTag) + ']' : '') + '</span>' +
              '<span>체류: <strong>' + fmtDuration(s.totalSec) + '</strong> (실활동 ' + fmtDuration(s.activeSec) + ')</span>' +
            '</div>' +
            renderTimelineHtml(s) +
          '</div>'
        );
      }).join('');
      return;
    }

    var filteredGroups = allGroups.filter(matchesActiveFilterForGroup);
    if (!filteredGroups.length) {
      elVisitorList.innerHTML = '<div class="empty-box">조건에 맞는 방문 기록이 아직 없습니다.</div>';
      return;
    }

    elVisitorList.innerHTML = filteredGroups.map(function (g) {
      var who = g.userTag ? ('회원 (' + g.userTag + ') · 기기 #' + g.shortId) : ('손님 #' + g.shortId);
      var latest = g.sessions[0] || {};
      var badges = buildSignalBadges(g.flags, g.pointers, g.entryTypes, g.maxVisitSeq, latest.env);
      var sessionsHtml = g.sessions.map(function (s) {
        return (
          '<div class="session-block">' +
            '<div class="session-subhead">' +
              '<span><strong>' + esc(entryLabel(s.entryType)) + '</strong> · ' + fmtDateTime(s.startedAtMs) +
              (s.prevVisitDate ? ' (직전 방문: ' + esc(s.prevVisitDate) + ')' : '') +
              ' · 유입: ' + esc(s.referrer || '직접') + (s.refTag ? ' [' + esc(s.refTag) + ']' : '') +
              ' · 체류 <strong>' + fmtDuration(s.totalSec) + '</strong> (활동 ' + fmtDuration(s.activeSec) + ')</span>' +
              '<button type="button" class="del-btn" data-del-sid="' + esc(s.sid) + '">이 세션 삭제</button>' +
            '</div>' +
            renderTimelineHtml(s) +
          '</div>'
        );
      }).join('');

      return (
        '<div class="v-card">' +
          '<div class="v-head">' +
            '<div class="v-title-row">' +
              '<span class="v-who">' + esc(who) + '</span>' +
              badges +
            '</div>' +
            '<button type="button" class="del-btn" data-del-vid="' + esc(g.vid) + '">이 기기 전체 삭제</button>' +
          '</div>' +
          '<div class="v-meta">' +
            '<span>최근 활동: <strong>' + fmtDateTime(g.lastActiveAtMs) + '</strong> (세션 ' + g.sessions.length + '건)</span>' +
            '<span>' + esc(deviceBadgeText(g.deviceKind)) + ' · ' + esc(g.osBrowser) + (g.screen ? ' (' + esc(g.screen) + ')' : '') + '</span>' +
            '<span>입력: <strong>' + esc(pointerLabel(Array.from(g.pointers))) + '</strong></span>' +
            '<span>누적 체류: <strong>' + fmtDuration(g.totalSecSum) + '</strong> (실활동 ' + fmtDuration(g.activeSecSum) + ')</span>' +
          '</div>' +
          sessionsHtml +
        '</div>'
      );
    }).join('');
  }

  elVisitorList.addEventListener('click', function (e) {
    var btnSid = e.target && e.target.closest('[data-del-sid]');
    if (btnSid) {
      var sid = btnSid.getAttribute('data-del-sid');
      if (!sid) return;
      callAdminApi({ action: 'delete_session', sid: sid }).then(function () {
        rawSessions = rawSessions.filter(function (s) { return s.sid !== sid; });
        renderAll();
      });
      return;
    }
    var btnVid = e.target && e.target.closest('[data-del-vid]');
    if (btnVid) {
      var vid = btnVid.getAttribute('data-del-vid');
      if (!vid || !confirm('이 방문자의 기록을 모두 삭제하시겠습니까?')) return;
      callAdminApi({ action: 'delete_visitor', vid: vid }).then(function () {
        rawSessions = rawSessions.filter(function (s) { return s.vid !== vid; });
        renderAll();
      });
    }
  });
})();
