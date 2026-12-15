/**
 * Graphly 서브링크 필름 플레이어 (QR프린트 /qr/ · 1대1첨삭 /feedback/ 공용)
 * - 1920x1080 캔버스 필름을 화면 크기에 맞춰 16:9로 재생 (기본 0.8배속)
 * - 컷 버튼 이동 · 진행바 탐색 · 화면 탭/Space 일시정지 · 탭 숨김 시 자동 정지
 * - 끝나면 엔딩 화면에 멈추고 [다시 보기] 표시 · 엔딩 캔버스 내 CTA 버튼 클릭 시 본앱 이동
 * 사용: window.GRAPHLY_FILM = { rate: 0.8, cuts: [{ name, dur, render(ctx, t) }] } 를 먼저 정의
 */
(function () {
  'use strict';

  const cfg = window.GRAPHLY_FILM;
  if (!cfg || !Array.isArray(cfg.cuts) || !cfg.cuts.length) return;

  const cv = document.getElementById('filmCanvas');
  const ctx = cv.getContext('2d', { alpha: false });
  const btnPlay = document.getElementById('filmPlay');
  const bar = document.getElementById('filmBar');
  const fill = document.getElementById('filmFill');
  const chapWrap = document.getElementById('filmChapters');
  const replay = document.getElementById('filmReplay');
  const veil = document.getElementById('filmVeil');
  const stage = document.getElementById('filmStage');
  const topCta = document.querySelector('.film-cta');
  const ctaUrl = cfg.ctaUrl || (topCta && topCta.href) || 'https://graphly.net/';

  // 엔딩 컷 캔버스(1920x1080) 내 [그래플리 무료로 시작하기 ↗] 버튼 영역 (bx=725, by=736, bw=470, bh=78)
  const ENDING_CTA_BOX = cfg.endingCtaBox || { x0: 713, y0: 724, x1: 1207, y1: 826, appearAt: 0.9 };

  const cuts = cfg.cuts;
  let acc = 0;
  cuts.forEach((c) => { c.start = acc; acc += c.dur; });
  const TOTAL = acc;
  const RATE = cfg.rate || 0.8;
  const lastCut = cuts[cuts.length - 1];

  let playing = false, curT = 0, lastNow = 0, ready = false;

  const chapBtns = cuts.map((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'film-chap';
    b.textContent = c.name;
    b.addEventListener('click', (e) => { e.stopPropagation(); curT = c.start; draw(curT); setPlaying(true); });
    chapWrap.appendChild(b);
    return b;
  });

  function isPointInEndingCta(clientX, clientY) {
    if (!ready || !lastCut) return false;
    if (curT < lastCut.start + ENDING_CTA_BOX.appearAt) return false;
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const cx = ((clientX - r.left) / r.width) * 1920;
    const cy = ((clientY - r.top) / r.height) * 1080;
    return cx >= ENDING_CTA_BOX.x0 && cx <= ENDING_CTA_BOX.x1 && cy >= ENDING_CTA_BOX.y0 && cy <= ENDING_CTA_BOX.y1;
  }

  function draw(T) {
    let cut = cuts[cuts.length - 1];
    for (const c of cuts) { if (T < c.start + c.dur) { cut = c; break; } }
    try { cut.render(ctx, Math.max(0, T - cut.start)); } catch (err) { console.error(err); }
    fill.style.width = `${Math.min(100, (T / TOTAL) * 100).toFixed(2)}%`;
    chapBtns.forEach((b, i) => b.classList.toggle('is-on', cuts[i] === cut));
  }

  function setPlaying(v) {
    playing = v;
    lastNow = performance.now();
    btnPlay.classList.toggle('is-playing', v);
    btnPlay.setAttribute('aria-label', v ? '일시정지' : '재생');
    if (v) replay.classList.remove('is-show');
  }

  function toggle() {
    if (!ready) return;
    if (!playing && curT >= TOTAL - 0.01) curT = 0;
    setPlaying(!playing);
  }

  function tick(now) {
    if (playing) {
      curT += ((now - lastNow) / 1000) * RATE;
      lastNow = now;
      if (curT >= TOTAL) {
        curT = TOTAL - 0.001;
        draw(curT);
        setPlaying(false);
        replay.classList.add('is-show');
      } else {
        draw(curT);
      }
    }
    requestAnimationFrame(tick);
  }

  btnPlay.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
  stage.addEventListener('click', (e) => {
    if (isPointInEndingCta(e.clientX, e.clientY)) {
      window.location.href = ctaUrl;
      return;
    }
    toggle();
  });
  replay.addEventListener('click', (e) => { e.stopPropagation(); curT = 0; draw(0); setPlaying(true); });
  bar.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = bar.getBoundingClientRect();
    curT = Math.max(0, Math.min(TOTAL - 0.01, ((e.clientX - r.left) / r.width) * TOTAL));
    draw(curT);
    replay.classList.remove('is-show');
  });
  window.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); toggle(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });

  function start() {
    if (ready) return;
    ready = true;
    draw(0);
    veil.classList.add('is-hidden');
    setPlaying(true);
  }

  const fontJobs = (cfg.fonts || []).map((f) => (document.fonts && document.fonts.load ? document.fonts.load(f).catch(() => null) : null));
  const timeout = new Promise((res) => setTimeout(res, 3000));
  Promise.race([Promise.all(fontJobs).then(() => (document.fonts ? document.fonts.ready : null)), timeout]).then(start, start);
  requestAnimationFrame(tick);
})();
