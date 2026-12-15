// Graphly 3번 서브링크 [QR프린트] — 오프닝 컷 (약 3.2s, 1920x1080 캔버스)
// 결과부터 보여주는 훅: 4장 25문항 프린트 착지 → 1페이지에 QR 1개 툭 → 폰 스캔 → 해설노트 스와이프 → 궁금한 문제만 ▶
// 톤: youtube_ad_25s/scene2_crafted.js 스튜디오 배경 · Pretendard / Noto Serif KR / Gaegu 동일

(function (global) {
  'use strict';

  const DURATION = 3.4;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => { const x = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  function roundRect(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawShadow(ctx, x, y, w, h, r, alpha) {
    const a = alpha == null ? 0.1 : alpha;
    roundRect(ctx, x, y + 10, w, h, r + 2);
    ctx.fillStyle = `rgba(15, 23, 42, ${(a * 0.42).toFixed(3)})`;
    ctx.fill();
    roundRect(ctx, x, y + 3, w, h, r);
    ctx.fillStyle = `rgba(15, 23, 42, ${a.toFixed(3)})`;
    ctx.fill();
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- QR 모듈 매트릭스 (연출용 25x25, 파인더 패턴 3개 + 타이밍 패턴) ----------
  const QR_N = 25;
  const QR = (() => {
    const m = [];
    const rnd = mulberry32(20261215);
    for (let y = 0; y < QR_N; y++) { m.push([]); for (let x = 0; x < QR_N; x++) m[y].push(rnd() < 0.48 ? 1 : 0); }
    const finder = (ox, oy) => {
      for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) {
        const X = ox + x, Y = oy + y;
        if (X < 0 || Y < 0 || X >= QR_N || Y >= QR_N) continue;
        const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
        m[Y][X] = (x < 0 || y < 0 || x > 6 || y > 6) ? 0 : (ring === 2 ? 0 : 1);
      }
    };
    finder(0, 0); finder(QR_N - 7, 0); finder(0, QR_N - 7);
    for (let i = 8; i < QR_N - 8; i++) { m[6][i] = i % 2 === 0 ? 1 : 0; m[i][6] = i % 2 === 0 ? 1 : 0; }
    // 정렬 패턴
    const ax = QR_N - 9, ay = QR_N - 9;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
      const ring = Math.max(Math.abs(x), Math.abs(y));
      m[ay + y][ax + x] = ring === 1 ? 0 : 1;
    }
    return m;
  })();

  function drawQR(ctx, x, y, size, fg) {
    const quiet = size * 0.07;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, size, size);
    const cell = (size - quiet * 2) / QR_N;
    ctx.fillStyle = fg || '#0f172a';
    for (let r = 0; r < QR_N; r++) for (let c = 0; c < QR_N; c++) {
      if (QR[r][c]) ctx.fillRect(x + quiet + c * cell, y + quiet + r * cell, cell + 0.35, cell + 0.35);
    }
  }

  // ---------- A4 프린트 (4장 · 25문항) ----------
  const PAGE_W = 380, PAGE_H = 537;
  const PAGE_PROBLEMS = [[1, 7], [8, 13], [14, 19], [20, 25]];
  const PAGES = [
    { cx: 470, cy: 488, rot: -3.2 },
    { cx: 660, cy: 476, rot: -1.0 },
    { cx: 850, cy: 482, rot: 1.3 },
    { cx: 1040, cy: 492, rot: 3.4 }
  ];
  const QR_LOCAL = { x: PAGE_W - 18 - 70, y: 14, size: 70 }; // 1페이지 우상단 머리말 자리

  function drawPage(ctx, pageIdx, qrP, qrGlow) {
    const w = PAGE_W, h = PAGE_H;
    drawShadow(ctx, 0, 0, w, h, 6, 0.1);
    roundRect(ctx, 0, 0, w, h, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 머리말
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 17px Pretendard, sans-serif';
    ctx.fillText(pageIdx === 0 ? '주간 테스트  ·  수학Ⅱ' : '수학Ⅱ  주간 테스트', 20, 38);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 11px Pretendard, sans-serif';
    ctx.fillText(pageIdx === 0 ? '00수학학원   이름 ____________' : `${PAGE_PROBLEMS[pageIdx][0]}번 ~ ${PAGE_PROBLEMS[pageIdx][1]}번`, 20, 58);

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(18, 74); ctx.lineTo(w - 18, 74); ctx.stroke();

    // 2단 세로 구분선
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(w / 2, 86); ctx.lineTo(w / 2, h - 34); ctx.stroke();

    // 문항 배치
    const [n0, n1] = PAGE_PROBLEMS[pageIdx];
    const nums = []; for (let n = n0; n <= n1; n++) nums.push(n);
    const rows = Math.ceil(nums.length / 2);
    const top = 92, bottom = h - 38;
    const rowH = (bottom - top) / rows;
    nums.forEach((n, k) => {
      const col = k < rows ? 0 : 1;
      const row = col === 0 ? k : k - rows;
      const x = col === 0 ? 18 : w / 2 + 12;
      const y = top + row * rowH;
      const colW = w / 2 - 30;
      const rnd = mulberry32(n * 7919);
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 12.5px Pretendard, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${n}.`, x, y + 12);
      // 문장 줄 (시험지 활자 느낌의 회색 바)
      const lines = 2 + Math.floor(rnd() * 2);
      for (let i = 0; i < lines; i++) {
        const lw = (i === lines - 1 ? 0.45 + rnd() * 0.3 : 0.82 + rnd() * 0.15) * (colW - 22);
        roundRect(ctx, x + 22, y + 6 + i * 10, lw, 4.2, 2);
        ctx.fillStyle = '#cbd5e1';
        ctx.fill();
      }
      const yAfter = y + 6 + lines * 10 + 4;
      if (n % 3 === 1 && rowH > 70) {
        // 작은 그래프 박스
        const gx = x + 26, gy = yAfter, gw = 66, gh = Math.min(40, rowH - (yAfter - y) - 18);
        if (gh > 18) {
          ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(gx, gy + gh * 0.62); ctx.lineTo(gx + gw, gy + gh * 0.62); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(gx + gw * 0.32, gy); ctx.lineTo(gx + gw * 0.32, gy + gh); ctx.stroke();
          ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const u = i / 24;
            const xx = gx + u * gw;
            const v = Math.sin(u * Math.PI * 2.1 + n) * 0.32 + (u - 0.5) * 0.35;
            const yy = gy + gh * (0.55 - v);
            if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
          }
          ctx.stroke();
        }
      }
      // 보기
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 9px Pretendard, sans-serif';
      ctx.fillText('①   ②   ③   ④   ⑤', x + 22, y + rowH - 12);
    });

    // 쪽 번호
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 10.5px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${pageIdx + 1} / 4`, w / 2, h - 14);

    // 1페이지 QR (스탬프)
    if (pageIdx === 0 && qrP > 0) {
      const s = QR_LOCAL.size;
      const qcx = QR_LOCAL.x + s / 2, qcy = QR_LOCAL.y + s / 2;
      const sc = lerp(1.9, 1, easeOutBack(qrP));
      const al = clamp(qrP * 3, 0, 1);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(qcx, qcy);
      ctx.scale(sc, sc);
      if (qrGlow > 0) {
        ctx.save();
        ctx.strokeStyle = `rgba(37, 99, 235, ${(0.55 * (1 - qrGlow)).toFixed(3)})`;
        ctx.lineWidth = 3;
        const g = s / 2 + 6 + qrGlow * 18;
        roundRect(ctx, -g, -g, g * 2, g * 2, 8);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.fillRect(-s / 2 + 1, -s / 2 + 3, s, s);
      drawQR(ctx, -s / 2, -s / 2, s);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = clamp((qrP - 0.5) * 2, 0, 1);
      ctx.fillStyle = '#2563eb';
      ctx.font = '800 9.5px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('해설 QR', qcx, QR_LOCAL.y + s + 12);
      ctx.restore();
    }
  }

  function pageToWorld(p, lx, ly) {
    const r = p.rot * Math.PI / 180;
    const dx = lx - PAGE_W / 2, dy = ly - PAGE_H / 2;
    return { x: p.cx + dx * Math.cos(r) - dy * Math.sin(r), y: p.cy + dx * Math.sin(r) + dy * Math.cos(r) };
  }

  // ---------- 스마트폰 ----------
  const PHONE = { cx: 1508, cy: 470, w: 372, h: 770 };

  const VIEW_CARDS = [
    {
      badge: '문제 01', tag: '절댓값 함수의 그래프',
      lines: ['함수 f(x) = |x³ − 3x| 의 그래프와', '직선 y = m(x + √3) 이 서로 다른', '네 점에서 만날 때, m 의 값은?'],
      hand: '∴ m = 3/4', curve: 0
    },
    {
      badge: '문제 02', tag: '정적분으로 정의된 함수',
      lines: ['g(x) = ∫₀ˣ f(t)dt 가 x = 1, x = 3', '에서 극값을 가질 때,', 'g(6) 의 값을 구하시오.'],
      hand: '∴ g(6) = 18', curve: 1
    },
    {
      badge: '문제 03', tag: '지수함수와 역함수',
      lines: ['f(x) = 2ˣ⁻¹ 의 그래프와 역함수', 'y = f⁻¹(x) 의 그래프가 만나는', '두 교점 사이의 거리는?'],
      hand: '∴ √2', curve: 2
    }
  ];

  function drawMiniCurve(ctx, x, y, w, h, kind) {
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = '#f8fafc'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke();
    const ox = x + w * 0.5, oy = y + h * 0.62;
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x + 8, oy); ctx.lineTo(x + w - 8, oy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox, y + 8); ctx.lineTo(ox, y + h - 8); ctx.stroke();
    ctx.save();
    roundRect(ctx, x, y, w, h, 10); ctx.clip();
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = -2.2 + (4.4 * i) / 60;
      let v;
      if (kind === 0) v = Math.abs(u * u * u - 3 * u) * 0.32;
      else if (kind === 1) v = (u * u * u / 3 - u) * 0.55;
      else v = Math.pow(2, u - 0.4) * 0.45 - 0.2;
      const px = ox + u * (w * 0.2);
      const py = oy - v * (h * 0.28);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (kind === 0) {
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 10, oy + 4); ctx.lineTo(x + w - 10, oy - h * 0.46); ctx.stroke();
    }
    ctx.restore();
  }

  function drawViewerCard(ctx, x, y, w, h, card, playPulse) {
    roundRect(ctx, x, y, w, h, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    roundRect(ctx, x + 18, y + 18, 70, 26, 8);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    ctx.strokeStyle = '#bfdbfe'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#1d4ed8'; ctx.font = '800 13px Pretendard, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(card.badge, x + 53, y + 31.5);
    ctx.fillStyle = '#64748b'; ctx.font = '700 12px Pretendard, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(card.tag, x + 98, y + 31.5);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 15px "Noto Serif KR", Pretendard, serif';
    card.lines.forEach((ln, i) => ctx.fillText(ln, x + 20, y + 70 + i * 25));

    drawMiniCurve(ctx, x + 20, y + 152, w - 40, 168, card.curve);

    ctx.fillStyle = '#dc2626';
    ctx.font = '700 26px "Gaegu", cursive, sans-serif';
    ctx.fillText(card.hand, x + 24, y + 350);

    // ▶ 영상보기 버튼
    const bw = w - 40, bh = 46, bx = x + 20, by = y + h - bh - 18;
    if (playPulse > 0) {
      ctx.save();
      const g = playPulse * 10;
      roundRect(ctx, bx - g, by - g, bw + g * 2, bh + g * 2, 14 + g);
      ctx.fillStyle = `rgba(37, 99, 235, ${(0.28 * (1 - playPulse)).toFixed(3)})`;
      ctx.fill();
      ctx.restore();
    }
    roundRect(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = '#2563eb'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 16px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▶  해설 영상 보기', bx + bw / 2, by + bh / 2 + 1);
    return { bx, by, bw, bh };
  }

  function drawPhone(ctx, t, cx, cy) {
    const { w, h } = PHONE;
    const x = cx - w / 2, y = cy - h / 2;
    drawShadow(ctx, x, y, w, h, 56, 0.22);
    roundRect(ctx, x, y, w, h, 56);
    ctx.fillStyle = '#0b1220'; ctx.fill();
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.stroke();

    const sx = x + 12, sy = y + 12, sw = w - 24, sh = h - 24;
    ctx.save();
    roundRect(ctx, sx, sy, sw, sh, 45);
    ctx.clip();

    const scanStart = 1.32, lockT = 1.78, flashT = 1.92;
    if (t < flashT + 0.04) {
      // ---- 카메라 스캔 화면 ----
      const cam = ctx.createLinearGradient(sx, sy, sx, sy + sh);
      cam.addColorStop(0, '#3b4252'); cam.addColorStop(1, '#1f2430');
      ctx.fillStyle = cam; ctx.fillRect(sx, sy, sw, sh);
      // 카메라에 비친 종이
      ctx.save();
      ctx.translate(sx + sw / 2, sy + sh * 0.46);
      ctx.rotate(-0.05);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(-sw * 0.62, -sh * 0.34, sw * 1.24, sh * 0.72);
      ctx.fillStyle = '#cbd5e1';
      for (let i = 0; i < 7; i++) { roundRect(ctx, -sw * 0.5, sh * 0.16 + i * 15, sw * (0.3 + (i % 3) * 0.16), 6, 3); ctx.fill(); }
      ctx.fillStyle = '#0f172a'; ctx.font = '800 18px Pretendard, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('주간 테스트 · 수학Ⅱ', -sw * 0.5, -sh * 0.22);
      drawQR(ctx, -92, -100, 184);
      ctx.restore();

      // 초점 브래킷
      const lockP = easeOutCubic(subP(t, scanStart, lockT));
      const half = lerp(150, 104, lockP);
      const bcx = sx + sw / 2, bcy = sy + sh * 0.46 - 8;
      const locked = t >= lockT;
      ctx.strokeStyle = locked ? '#22c55e' : '#ffffff';
      ctx.lineWidth = 5; ctx.lineCap = 'round';
      const L = 30;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dy]) => {
        const px = bcx + dx * half, py = bcy + dy * half;
        ctx.beginPath();
        ctx.moveTo(px, py - dy * L); ctx.lineTo(px, py); ctx.lineTo(px - dx * L, py);
        ctx.stroke();
      });
      if (!locked && t > scanStart) {
        const sp = (Math.sin((t - scanStart) * 9) + 1) / 2;
        const ly = bcy - half + 10 + sp * (half * 2 - 20);
        const lg = ctx.createLinearGradient(bcx - half, 0, bcx + half, 0);
        lg.addColorStop(0, 'rgba(56,189,248,0)'); lg.addColorStop(0.5, 'rgba(56,189,248,0.95)'); lg.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = lg; ctx.fillRect(bcx - half + 8, ly - 1.5, half * 2 - 16, 3);
      }
      // 상단 카메라 라벨 / 링크 팝업
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      roundRect(ctx, sx + sw / 2 - 52, sy + 54, 104, 30, 999); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '700 13px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('QR 스캔', sx + sw / 2, sy + 69);
      if (locked) {
        const pp = easeOutBack(subP(t, lockT, lockT + 0.14));
        ctx.save();
        ctx.translate(sx + sw / 2, sy + sh - 120);
        ctx.scale(pp, pp);
        roundRect(ctx, -128, -26, 256, 52, 16);
        ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.fill();
        ctx.fillStyle = '#0f172a'; ctx.font = '800 15px Pretendard, sans-serif';
        ctx.fillText('graphly.net  해설노트 열기', 0, 1);
        ctx.restore();
      }
      if (t >= flashT - 0.06) {
        const fp = 1 - Math.abs((t - flashT) / 0.08);
        ctx.fillStyle = `rgba(255,255,255,${clamp(fp, 0, 1).toFixed(3)})`;
        ctx.fillRect(sx, sy, sw, sh);
      }
    } else {
      // ---- 스마트 해설노트 뷰어 ----
      ctx.fillStyle = '#141820'; ctx.fillRect(sx, sy, sw, sh);
      const openP = easeOutCubic(subP(t, flashT, flashT + 0.22));

      // 상단 바
      ctx.fillStyle = '#ffffff'; ctx.font = '800 15px Pretendard, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('00수학학원 · 주간 테스트', sx + 22, sy + 64);
      const sw1 = subP(t, 2.22, 2.48), sw2 = subP(t, 2.56, 2.82);
      const pos = easeInOut(sw1) + easeInOut(sw2);
      const curIdx = Math.round(pos);
      roundRect(ctx, sx + sw - 82, sy + 50, 62, 28, 999);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
      ctx.fillStyle = '#e2e8f0'; ctx.font = '800 13px Pretendard, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${curIdx + 1} / 25`, sx + sw - 51, sy + 64.5);

      // 카드 트랙
      const cw = sw - 36, ch = 520, cy0 = sy + 100 + (1 - openP) * 40;
      const gap = 40;
      ctx.save();
      ctx.globalAlpha = openP;
      let playRect = null;
      const pulse = t > 2.95 ? ((t - 2.95) % 0.6) / 0.6 : 0;
      VIEW_CARDS.forEach((card, i) => {
        const cxPos = sx + 18 + (i - pos) * (cw + gap);
        if (cxPos > sx + sw || cxPos + cw < sx) return;
        const r = drawViewerCard(ctx, cxPos, cy0, cw, ch, card, i === 2 ? pulse : 0);
        if (i === 2) playRect = r;
      });
      ctx.restore();

      // 페이지 점
      const dotsY = cy0 + ch + 30;
      for (let i = 0; i < 7; i++) {
        const active = i === Math.min(curIdx, 6);
        ctx.fillStyle = active ? '#38bdf8' : 'rgba(255,255,255,0.22)';
        roundRect(ctx, sx + sw / 2 - 66 + i * 20 - (active ? 5 : 0), dotsY - 4, active ? 18 : 8, 8, 4);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(203,213,225,0.75)'; ctx.font = '600 12.5px Pretendard, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('좌우로 넘겨 보기  ·  궁금한 문제만 영상 재생', sx + sw / 2, dotsY + 28);

      // 스와이프 손가락
      const swipeActive = (t > 2.16 && t < 2.86);
      if (swipeActive) {
        const local = t < 2.52 ? subP(t, 2.18, 2.48) : subP(t, 2.54, 2.84);
        const fx = lerp(sx + sw * 0.78, sx + sw * 0.22, easeInOut(local));
        const fy = cy0 + 260;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(fx, fy, 20, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(37,99,235,0.6)'; ctx.lineWidth = 3; ctx.stroke();
      }
      // 3번 카드 ▶ 탭
      if (playRect && t > 3.0) {
        const tp = subP(t, 3.0, 3.3);
        const tx = playRect.bx + playRect.bw / 2, ty = playRect.by + playRect.bh / 2;
        ctx.strokeStyle = `rgba(255,255,255,${(1 - tp).toFixed(3)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(tx, ty, 14 + tp * 34, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(tx, ty, 16, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();

    // 노치
    roundRect(ctx, cx - 56, y + 22, 112, 30, 999);
    ctx.fillStyle = '#0b1220'; ctx.fill();
  }

  // ---------- 칩 라벨 ----------
  function drawChip(ctx, x, y, text, p, accent) {
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(p * 1.6, 0, 1);
    const s = lerp(0.8, 1, easeOutBack(p));
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.font = '800 24px Pretendard, sans-serif';
    const tw = ctx.measureText(text).width;
    const w = tw + 44, h = 48;
    drawShadow(ctx, -w / 2, -h / 2, w, h, 999, 0.14);
    roundRect(ctx, -w / 2, -h / 2, w, h, 999);
    ctx.fillStyle = accent ? '#2563eb' : '#0f172a'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  // ---------- 자막 ----------
  const CAPTIONS = {
    A: { small: '', big: 'QR 하나로 25문항 해설노트', accent: 'QR 하나' },
    B: { small: '내가 만든 프린트에, 내 해설 영상을', big: 'QR 하나면 충분합니다', accent: 'QR 하나' },
    C: { small: '프린트 4장, 25문항', big: 'QR 하나로 해설 영상까지', accent: 'QR 하나' }
  };

  function drawCaption(ctx, W, H, t, cap) {
    const p = easeOutCubic(subP(t, 0.12, 0.42));
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha = p;
    const single = !cap.small;
    const bigPx = single ? 54 : 44;
    ctx.font = `800 ${bigPx}px Pretendard, sans-serif`;
    const wBig = ctx.measureText(cap.big).width;
    ctx.font = '600 26px Pretendard, sans-serif';
    const wSmall = single ? 0 : ctx.measureText(cap.small).width;
    const pillW = Math.max(wBig, wSmall) + 120, pillH = single ? 104 : 124;
    const px = (W - pillW) / 2, py = H - pillH - 34 + (1 - p) * 20;
    drawShadow(ctx, px, py, pillW, pillH, 26, 0.24);
    roundRect(ctx, px, py, pillW, pillH, 26);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)'; ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,0.3)'; ctx.lineWidth = 1.4; ctx.stroke();

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (!single) {
      ctx.fillStyle = '#cbd5e1'; ctx.font = '600 26px Pretendard, sans-serif';
      ctx.fillText(cap.small, W / 2, py + 38);
    }
    const bigY = single ? py + pillH / 2 + 2 : py + 84;

    ctx.font = `800 ${bigPx}px Pretendard, sans-serif`;
    const parts = cap.big.split(cap.accent);
    const wPre = ctx.measureText(parts[0]).width;
    const wAcc = ctx.measureText(cap.accent).width;
    const wPost = ctx.measureText(parts[1] || '').width;
    let cx0 = W / 2 - (wPre + wAcc + wPost) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff'; ctx.fillText(parts[0], cx0, bigY); cx0 += wPre;
    ctx.fillStyle = '#60a5fa'; ctx.fillText(cap.accent, cx0, bigY); cx0 += wAcc;
    ctx.fillStyle = '#ffffff'; ctx.fillText(parts[1] || '', cx0, bigY);
    ctx.restore();
  }

  // ---------- 메인 렌더 ----------
  function renderOpening(ctx, W, H, t, captionKey) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // 은은한 카메라 푸시인
    const zoom = 1 + 0.035 * easeInOut(subP(t, 0, DURATION));
    ctx.save();
    ctx.translate(W / 2, H * 0.45); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H * 0.45);

    // 1) 4장 프린트 착지 (뒤 → 앞 순서, 1페이지가 맨 위)
    const qrP = subP(t, 0.7, 1.0);
    const qrGlow = t > 0.95 ? ((t - 0.95) % 0.9) / 0.9 : 0;
    for (let i = 3; i >= 0; i--) {
      const p = PAGES[i];
      const t0 = 0.02 + (3 - i) * 0.08;
      const dp = easeOutCubic(subP(t, t0, t0 + 0.42));
      if (dp <= 0) continue;
      ctx.save();
      ctx.globalAlpha = clamp(dp * 2.2, 0, 1);
      const yOff = (1 - dp) * -620;
      const rOff = (1 - dp) * (i % 2 === 0 ? -9 : 8);
      const sc = lerp(1.1, 1, dp);
      ctx.translate(p.cx, p.cy + yOff);
      ctx.rotate((p.rot + rOff) * Math.PI / 180);
      ctx.scale(sc, sc);
      ctx.translate(-PAGE_W / 2, -PAGE_H / 2);
      drawPage(ctx, i, i === 0 ? qrP : 0, i === 0 ? qrGlow : 0);
      ctx.restore();
    }

    // 2) 칩: 4장 · 25문항 / QR 1개
    drawChip(ctx, 755, 168, '4장 · 25문항', subP(t, 0.5, 0.8), false);
    const qrWorld = pageToWorld(PAGES[0], QR_LOCAL.x + QR_LOCAL.size / 2, QR_LOCAL.y + QR_LOCAL.size / 2);
    const qrChipP = subP(t, 0.92, 1.2);
    if (qrChipP > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(qrChipP * 1.6, 0, 1);
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(qrWorld.x - 40, qrWorld.y - 50); ctx.lineTo(qrWorld.x - 120, qrWorld.y - 100); ctx.stroke();
      ctx.restore();
    }
    drawChip(ctx, qrWorld.x - 170, qrWorld.y - 118, 'QR 1개', qrChipP, true);

    // 3) 폰 진입 + 스캔 연결선
    const inP = easeOutCubic(subP(t, 1.08, 1.42));
    if (inP > 0) {
      const pcx = lerp(2200, PHONE.cx, inP);
      const scanLink = subP(t, 1.32, 1.5) * (1 - subP(t, 1.92, 2.1));
      if (scanLink > 0) {
        ctx.save();
        ctx.globalAlpha = scanLink;
        const grd = ctx.createLinearGradient(qrWorld.x, qrWorld.y, pcx - PHONE.w / 2, PHONE.cy - 40);
        grd.addColorStop(0, 'rgba(56,189,248,0.55)'); grd.addColorStop(1, 'rgba(56,189,248,0.05)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(qrWorld.x + 30, qrWorld.y - 30);
        ctx.lineTo(pcx - PHONE.w / 2 + 12, PHONE.cy - 200);
        ctx.lineTo(pcx - PHONE.w / 2 + 12, PHONE.cy + 120);
        ctx.lineTo(qrWorld.x + 30, qrWorld.y + 30);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      drawPhone(ctx, t, pcx, PHONE.cy);
    }

    ctx.restore();

    // 4) 자막
    drawCaption(ctx, W, H, t, CAPTIONS[captionKey] || CAPTIONS.A);
  }

  global.GraphlyQrOpening = {
    DURATION, CAPTIONS, renderOpening, drawCaption, roundRect, drawShadow,
    drawPage, drawQR, drawChip, pageToWorld, PAGES, PAGE_W, PAGE_H, QR_LOCAL,
    drawViewerCard, drawMiniCurve, VIEW_CARDS, PHONE
  };
})(typeof window !== 'undefined' ? window : globalThis);
