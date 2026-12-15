// Graphly 4번 서브링크 [1대1첨삭] — 공용 모듈 (1920x1080 캔버스)
// 톤: 3번 [QR프린트] 필름(qr_print_v1/opening.js)의 배경·자막·칩·그림자 헬퍼를 그대로 재사용
// 문항: 사차함수의 극값 — f'(x) = 4x²(x + 1), f(0) = 3  →  f(x) = x⁴ + (4/3)x³ + 3
//   학생 오답: x = 0 을 극대로 착각 (f'(0)=0 이지만 x² 이라 부호 변화 없음)
//   정답: 극값은 x = −1 에서의 극솟값 f(−1) = 1 − 4/3 + 3 = 8/3 하나뿐
// 의존: ../qr_print_v1/opening.js (window.GraphlyQrOpening)

(function (global) {
  'use strict';

  const O = global.GraphlyQrOpening;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => { const x = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  const BLUE = '#2563eb';
  const RED = '#d9574f'; // 색연필 빨강 (원색 #dc2626 → 채도 낮춘 붉은 주황)
  const INK = '#0f172a';
  const HAND = (px) => `700 ${px}px Gaegu, cursive, sans-serif`;
  const SERIF = (px) => `600 ${px}px "Noto Serif KR", Pretendard, serif`;
  const SANS = (w, px) => `${w} ${px}px Pretendard, sans-serif`;

  const Q_URL = 'graphly.net/s/k7q2';
  const A_URL = 'graphly.net/s/m3p8';

  function drawBg(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  // ---------- 손글씨 / 펜 스트로크 ----------
  function writeText(ctx, text, x, y, font, color, p) {
    ctx.save();
    ctx.font = font;
    const w = ctx.measureText(text).width;
    if (p > 0) {
      ctx.beginPath(); ctx.rect(x - 6, y - 64, (w + 12) * p, 92); ctx.clip();
      ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(text, x, y);
    }
    ctx.restore();
    return { x: x + w * clamp(p, 0, 1), y: y - 9, w };
  }

  function measure(ctx, text, font) {
    ctx.save(); ctx.font = font; const w = ctx.measureText(text).width; ctx.restore();
    return w;
  }

  function partialPath(ctx, pts, p, color, lw) {
    if (p <= 0 || pts.length < 2) return null;
    const seg = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); total += d; }
    let remain = total * clamp(p, 0, 1);
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    let end = { x: pts[0][0], y: pts[0][1] };
    for (let i = 1; i < pts.length; i++) {
      if (remain <= 0) break;
      const d = seg[i - 1];
      if (remain >= d) { ctx.lineTo(pts[i][0], pts[i][1]); end = { x: pts[i][0], y: pts[i][1] }; remain -= d; }
      else {
        const k = remain / d;
        const x = lerp(pts[i - 1][0], pts[i][0], k), y = lerp(pts[i - 1][1], pts[i][1], k);
        ctx.lineTo(x, y); end = { x, y }; remain = 0;
      }
    }
    ctx.stroke();
    ctx.restore();
    return end;
  }

  function loopPts(cx, cy, rx, ry, turns, n) {
    const pts = [];
    const a0 = -Math.PI * 0.9;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const a = a0 + u * Math.PI * 2 * turns;
      const wob = 1 + 0.05 * Math.sin(u * 9.3) + u * 0.06;
      pts.push([cx + Math.cos(a) * rx * wob, cy + Math.sin(a) * ry * wob]);
    }
    return pts;
  }

  function drawNib(ctx, x, y, kind, color) {
    ctx.save();
    ctx.translate(x, y);
    if (kind === 'dot') {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath(); ctx.arc(10, 10, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color; ctx.globalAlpha = 0.75; ctx.lineWidth = 3; ctx.stroke();
    } else {
      ctx.rotate(-0.72);
      ctx.shadowColor = 'rgba(15,23,42,0.28)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
      ctx.fillStyle = '#1e293b';
      O.roundRect(ctx, 14, -8, 150, 16, 8); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = color;
      O.roundRect(ctx, 14, -8, 20, 16, 4); ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(16, -7); ctx.lineTo(16, 7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(1.5, 0, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 노트 (문제 17 · 560x700 로컬 좌표) ----------
  const NOTE_W = 560, NOTE_H = 700;
  const S_LINES = [
    { t: "f'(x) = 0  →  x = −1,  x = 0", x: 30, y: 214 },
    { t: 'x = −1  극소 :  f(−1) = 8/3', x: 30, y: 274 },
    { t: 'x = 0  극대 :  f(0) = 3  ??', x: 30, y: 334 }
  ];
  const L3_HEAD = 'x = 0  극대';

  function drawNote(ctx, st) {
    st = st || {};
    if (st.paper !== false) {
      O.roundRect(ctx, 0, 0, NOTE_W, NOTE_H, 14);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // 머리말
    O.roundRect(ctx, 24, 22, 80, 30, 8);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    ctx.strokeStyle = '#bfdbfe'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#1d4ed8'; ctx.font = SANS(800, 15); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('문제 17', 64, 37.5);
    ctx.fillStyle = '#64748b'; ctx.font = SANS(700, 14); ctx.textAlign = 'left';
    ctx.fillText('사차함수의 극값', 116, 37.5);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK; ctx.font = SERIF(20);
    ctx.fillText("f'(x) = 4x²(x + 1),  f(0) = 3 일 때,", 26, 96);
    ctx.fillText('함수 f(x) 의 극값을 모두 구하시오.', 26, 128);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(22, 152); ctx.lineTo(NOTE_W - 22, 152); ctx.stroke();

    let nib = null;
    // 학생 (파랑)
    const sp = st.student || 0;
    S_LINES.forEach((ln, i) => {
      const lp = clamp(sp * 3 - i, 0, 1);
      const r = writeText(ctx, ln.t, ln.x, ln.y, HAND(34), BLUE, lp);
      if (lp > 0 && lp < 1) nib = { x: r.x, y: r.y, c: BLUE };
    });
    const headW = measure(ctx, L3_HEAD, HAND(34));
    const l3W = measure(ctx, S_LINES[2].t, HAND(34));
    // 학생 물결 밑줄 (질문 표시)
    if (st.q > 0) {
      const pts = [];
      for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push([30 + u * headW, 346 + Math.sin(u * Math.PI * 7) * 3.2]); }
      const e = partialPath(ctx, pts, st.q, BLUE, 2.6);
      if (e && st.q < 1) nib = { x: e.x, y: e.y, c: BLUE };
    }

    // 선생님 (빨강)
    if (st.check > 0) {
      const l2W = measure(ctx, S_LINES[1].t, HAND(34));
      const bx = 30 + l2W + 22, by = 262;
      const e = partialPath(ctx, [[bx, by], [bx + 10, by + 12], [bx + 32, by - 16]], st.check, RED, 5);
      if (e && st.check < 1) nib = { x: e.x, y: e.y, c: RED };
    }
    if (st.circle > 0) {
      const e = partialPath(ctx, loopPts(30 + headW / 2, 322, headW / 2 + 20, 31, 1.08, 56), st.circle, RED, 4.2);
      if (e && st.circle < 1) nib = { x: e.x, y: e.y, c: RED };
    }
    if (st.strike > 0) {
      const x0 = 30 + headW + 26, x1 = 30 + l3W + 6;
      const e = partialPath(ctx, [[x0, 326], [x1, 318]], st.strike, RED, 4);
      if (e && st.strike < 1) nib = { x: e.x, y: e.y, c: RED };
    }
    if (st.t1 > 0) {
      const r = writeText(ctx, 'x² ≥ 0  →  부호 그대로  →  극값 X', 30, 404, HAND(31), RED, st.t1);
      if (st.t1 < 1) nib = { x: r.x, y: r.y, c: RED };
    }
    if (st.chart > 0) {
      const cp = clamp(st.chart, 0, 1);
      ctx.save();
      ctx.beginPath(); ctx.rect(30, 420, 500 * cp + 10, 160); ctx.clip();
      ctx.strokeStyle = RED; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(36, 468); ctx.lineTo(524, 470); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(36, 514); ctx.lineTo(524, 516); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(118, 432); ctx.lineTo(120, 560); ctx.stroke();
      ctx.fillStyle = RED; ctx.font = HAND(28); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const cols = [160, 240, 320, 400, 480];
      ctx.fillText('x', 78, 450); ctx.fillText("f'", 78, 493); ctx.fillText('f', 78, 538);
      ['…', '−1', '…', '0', '…'].forEach((s, i) => ctx.fillText(s, cols[i], 450));
      ['−', '0', '+', '0', '+'].forEach((s, i) => ctx.fillText(s, cols[i], 493));
      ['↘', '8/3', '↗', '3', '↗'].forEach((s, i) => ctx.fillText(s, cols[i], 538));
      // x = 0 칸: 부호 그대로 표시 (+ → +)
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(400, 493, 72, 18, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      if (cp < 1) nib = { x: 30 + 500 * cp, y: 500, c: RED };
    }
    if (st.t2 > 0) {
      const r = writeText(ctx, '∴ 극값은 극솟값 8/3 하나!', 30, 628, HAND(34), RED, st.t2);
      if (st.t2 >= 1) {
        ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(30, 642); ctx.lineTo(30 + r.w, 640); ctx.stroke();
      } else nib = { x: r.x, y: r.y, c: RED };
    }

    if (st.nib && nib) drawNib(ctx, nib.x, nib.y, st.nib, nib.c);
    return nib;
  }

  // 노트를 (x, y) 위치에 폭 w 로 배치
  function placeNote(ctx, x, y, w, st) {
    const s = w / NOTE_W;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    const nib = drawNote(ctx, st);
    ctx.restore();
    return { h: NOTE_H * s, s, nib };
  }

  // ---------- 기기 프레임 ----------
  const PH = { w: 372, h: 770 };

  function drawPhone(ctx, cx, cy, s, screenFn) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s);
    const w = PH.w, h = PH.h, x = -w / 2, y = -h / 2;
    O.drawShadow(ctx, x, y, w, h, 56, 0.22);
    O.roundRect(ctx, x, y, w, h, 56);
    ctx.fillStyle = '#0b1220'; ctx.fill();
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.stroke();
    const sx = x + 12, sy = y + 12, sw = w - 24, sh = h - 24;
    ctx.save();
    O.roundRect(ctx, sx, sy, sw, sh, 45); ctx.clip();
    screenFn(ctx, sx, sy, sw, sh);
    ctx.restore();
    O.roundRect(ctx, -56, y + 22, 112, 30, 999);
    ctx.fillStyle = '#0b1220'; ctx.fill();
    ctx.restore();
  }

  function drawTablet(ctx, cx, cy, w, h, screenFn) {
    const x = cx - w / 2, y = cy - h / 2;
    O.drawShadow(ctx, x, y, w, h, 38, 0.2);
    O.roundRect(ctx, x, y, w, h, 38);
    ctx.fillStyle = '#0b1220'; ctx.fill();
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(cx, y + 11, 3.5, 0, Math.PI * 2); ctx.fill();
    const sx = x + 20, sy = y + 22, sw = w - 40, sh = h - 44;
    ctx.save();
    O.roundRect(ctx, sx, sy, sw, sh, 20); ctx.clip();
    screenFn(ctx, sx, sy, sw, sh);
    ctx.restore();
  }

  // ---------- 아이콘 / 소품 ----------
  function drawPencil(ctx, x, y, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-6, 7); ctx.lineTo(-7, 2); ctx.lineTo(4, -9); ctx.lineTo(9, -4); ctx.lineTo(-2, 7); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }

  function drawMic(ctx, x, y, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round';
    O.roundRect(ctx, -4, -10, 8, 13, 4); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -1, 7.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 6.5); ctx.lineTo(0, 10); ctx.stroke();
    ctx.restore();
  }

  function drawWave(ctx, x, y, w, h, t, color, n) {
    n = n || 18;
    const bw = w / n;
    ctx.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const a = 0.3 + 0.7 * Math.abs(Math.sin(t * 9 + i * 1.7) * Math.cos(t * 4.3 + i * 0.6));
      const bh = Math.max(3, h * a);
      O.roundRect(ctx, x + i * bw + bw * 0.2, y - bh / 2, bw * 0.6, bh, bw * 0.3); ctx.fill();
    }
  }

  // 녹음 알약: "● 녹음 중 0:07"
  function drawRecPill(ctx, cx, cy, w, label, t, p) {
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(p * 1.6, 0, 1);
    const s = lerp(0.85, 1, easeOutBack(p));
    ctx.translate(cx, cy); ctx.scale(s, s);
    const h = 52;
    O.drawShadow(ctx, -w / 2, -h / 2, w, h, 999, 0.16);
    O.roundRect(ctx, -w / 2, -h / 2, w, h, 999);
    ctx.fillStyle = '#0f172a'; ctx.fill();
    const pulse = 0.55 + 0.45 * Math.sin(t * 8);
    ctx.fillStyle = `rgba(239,68,68,${pulse.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(-w / 2 + 28, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = SANS(800, 17); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, -w / 2 + 46, 1);
    const lw = ctx.measureText(label).width;
    drawWave(ctx, -w / 2 + 58 + lw, 0, w - (74 + lw), 26, t, '#f87171', 12);
    ctx.restore();
  }

  // 말풍선 (기기 바깥 목소리)
  function drawSpeech(ctx, x, y, text, p, color, tail) {
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(p * 1.8, 0, 1);
    const s = lerp(0.7, 1, easeOutBack(p));
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.font = SANS(800, 27);
    const tw = ctx.measureText(text).width;
    const w = tw + 92, h = 70;
    O.drawShadow(ctx, -w / 2, -h / 2, w, h, 22, 0.14);
    O.roundRect(ctx, -w / 2, -h / 2, w, h, 22);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.stroke();
    // 꼬리
    const tx = tail === 'right' ? w / 2 - 50 : -w / 2 + 50;
    ctx.beginPath(); ctx.moveTo(tx - 12, h / 2 - 1); ctx.lineTo(tx + (tail === 'right' ? 18 : -18), h / 2 + 22); ctx.lineTo(tx + 12, h / 2 - 1); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx - 12, h / 2); ctx.lineTo(tx + (tail === 'right' ? 18 : -18), h / 2 + 22); ctx.lineTo(tx + 12, h / 2);
    ctx.stroke();
    drawMic(ctx, -w / 2 + 32, 0, 1.25, color);
    ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, -w / 2 + 56, 1);
    ctx.restore();
  }

  // 링크 카드 (메신저 미리보기): kind 'q' 학생 질문 / 'a' 선생님 첨삭
  const LINK_W = 300, LINK_H = 128;
  function drawLinkCard(ctx, x, y, kind, s) {
    s = s || 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    const w = LINK_W, h = LINK_H;
    O.drawShadow(ctx, 0, 0, w, h, 16, 0.12);
    O.roundRect(ctx, 0, 0, w, h, 16);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = kind === 'q' ? '#bfdbfe' : '#fecaca'; ctx.lineWidth = 1.6; ctx.stroke();
    // 썸네일: 실제 노트 축소
    ctx.save();
    O.roundRect(ctx, 10, 10, 86, 108, 10); ctx.clip();
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(10, 10, 86, 108);
    placeNote(ctx, 10, 10, 86, kind === 'q'
      ? { student: 1, q: 1 }
      : { student: 1, q: 1, check: 1, circle: 1, strike: 1, t1: 1, chart: 1, t2: 1 });
    ctx.restore();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
    O.roundRect(ctx, 10, 10, 86, 108, 10); ctx.stroke();
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = INK; ctx.font = SANS(800, 17);
    ctx.fillText(kind === 'q' ? '17번 · 내 풀이 + 질문' : '17번 첨삭 완료', 110, 32);
    ctx.fillStyle = '#64748b'; ctx.font = SANS(600, 13.5);
    ctx.fillText(kind === 'q' ? Q_URL : A_URL, 110, 58);
    const col = kind === 'q' ? BLUE : RED;
    O.roundRect(ctx, 110, 78, 132, 30, 999);
    ctx.fillStyle = kind === 'q' ? '#eff6ff' : '#fef2f2'; ctx.fill();
    drawMic(ctx, 128, 93, 0.95, col);
    ctx.fillStyle = col; ctx.font = SANS(800, 13.5);
    ctx.fillText(kind === 'q' ? '음성 질문 0:12' : '음성 첨삭 0:42', 142, 94);
    ctx.restore();
  }

  // 링크 카드 비행 (A → B, 위로 휘는 포물선)
  function drawFlyingLink(ctx, kind, ax, ay, bx, by, p, lift) {
    if (p <= 0 || p >= 1) return;
    const e = easeInOut(p);
    const mx = (ax + bx) / 2, my = Math.min(ay, by) - (lift || 260);
    const qx = (1 - e) * (1 - e) * ax + 2 * (1 - e) * e * mx + e * e * bx;
    const qy = (1 - e) * (1 - e) * ay + 2 * (1 - e) * e * my + e * e * by;
    // 점선 궤적
    ctx.save();
    ctx.strokeStyle = kind === 'q' ? 'rgba(37,99,235,0.45)' : 'rgba(220,38,38,0.45)';
    ctx.lineWidth = 3; ctx.setLineDash([8, 10]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ax, ay);
    const N = 30;
    for (let i = 1; i <= N; i++) {
      const u = (i / N) * e;
      ctx.lineTo((1 - u) * (1 - u) * ax + 2 * (1 - u) * u * mx + u * u * bx, (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * my + u * u * by);
    }
    ctx.stroke();
    ctx.restore();
    const s = 1 + 0.25 * Math.sin(Math.PI * e);
    ctx.save();
    ctx.translate(qx, qy); ctx.rotate((kind === 'q' ? 1 : -1) * 0.12 * Math.sin(Math.PI * e)); ctx.scale(s, s);
    drawLinkCard(ctx, -LINK_W / 2, -LINK_H / 2, kind, 1);
    ctx.restore();
  }

  function drawTap(ctx, x, y, t, t0) {
    if (t < t0 - 0.25 || t > t0 + 0.4) return;
    const appear = subP(t, t0 - 0.25, t0 - 0.05);
    ctx.save();
    ctx.globalAlpha = appear * (1 - subP(t, t0 + 0.25, t0 + 0.4));
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(37,99,235,0.6)'; ctx.lineWidth = 3; ctx.stroke();
    if (t >= t0) {
      const rp = subP(t, t0, t0 + 0.3);
      ctx.strokeStyle = `rgba(37,99,235,${(0.7 * (1 - rp)).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, 18 + rp * 30, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- 화면 조각 ----------
  // 휴대폰 상단 상태바 아래 헤더 영역: sy + 58 ~
  function phoneHeader(ctx, sx, sy, sw, title, dark) {
    ctx.fillStyle = dark ? '#ffffff' : INK; ctx.font = SANS(800, 15); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(title, sx + 22, sy + 76);
  }

  // 학생 에디터 화면 (흰 종이 + 상단 펜 바 + [링크 공유])
  function phoneEditor(ctx, sx, sy, sw, sh, noteSt, opt) {
    opt = opt || {};
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, sw, sh);
    // 상단 도구 바
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(sx, sy + 56, sw, 46);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, sy + 102); ctx.lineTo(sx + sw, sy + 102); ctx.stroke();
    [INK, BLUE, RED].forEach((c, i) => {
      const x = sx + 26 + i * 30, y = sy + 79;
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
      if (c === (opt.pen || BLUE)) { ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 12.5, 0, Math.PI * 2); ctx.stroke(); }
    });
    const bw = 100, bh = 30, bx = sx + sw - bw - 14, by = sy + 64;
    O.roundRect(ctx, bx, by, bw, bh, 999);
    ctx.fillStyle = BLUE; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = SANS(800, 13.5); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('링크 공유', bx + bw / 2, by + bh / 2 + 1);
    const r = placeNote(ctx, sx + 8, sy + 110, sw - 16, Object.assign({ paper: false }, noteSt));
    return { share: { x: bx + bw / 2, y: by + bh / 2 }, noteY: sy + 110, noteS: r.s };
  }

  global.GraphlyFb = {
    O, clamp, lerp, subP, easeInOut, easeOutCubic, easeOutBack,
    BLUE, RED, INK, HAND, SERIF, SANS, Q_URL, A_URL,
    drawBg, writeText, measure, partialPath, drawNib,
    NOTE_W, NOTE_H, drawNote, placeNote,
    PH, drawPhone, drawTablet, drawPencil, drawMic, drawWave, drawRecPill, drawSpeech,
    LINK_W, LINK_H, drawLinkCard, drawFlyingLink, drawTap, phoneHeader, phoneEditor
  };
})(typeof window !== 'undefined' ? window : globalThis);
