// Graphly 3번 서브링크 [QR프린트] — 컷3: 학생 폰 · 넘겨 보다가 궁금한 17번만 ▶ 재생 (약 2.9s)
// 의존: opening.js

(function (global) {
  'use strict';

  const DURATION = 2.9;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

  const CAPTION = { small: '', big: '궁금한 문제만 영상으로', accent: '궁금한 문제만' };

  const PH_W = 372, PH_H = 770;
  const PH_SCALE = 1.0;
  const PH_C = { x: 1290, y: 470 };
  const PAGE_C = { x: 650, y: 470, rot: -4, scale: 1.22 };

  // 14 ~ 17번 카드 (17번이 재생 대상)
  function cardsFor(O) {
    const base = O.VIEW_CARDS;
    return [
      Object.assign({}, base[0], { badge: '문제 14' }),
      Object.assign({}, base[1], { badge: '문제 15' }),
      Object.assign({}, base[2], { badge: '문제 16' }),
      {
        badge: '문제 17', tag: '사차함수의 극솟값',
        lines: ["f'(x) = 4(x + 1)x² 이고", 'f(0) = 3 일 때,', 'f(x) 의 극솟값을 구하시오.'],
        hand: '∴ 극솟값 8/3', curve: 3
      }
    ];
  }

  function drawBg(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  // 17번 재생 카드: 그래프가 그려지고 판서가 써지며 진행바가 흐름
  function drawPlayingCard(ctx, O, x, y, w, h, card, prog, t) {
    O.roundRect(ctx, x, y, w, h, 20);
    ctx.fillStyle = '#ffffff'; ctx.fill();

    O.roundRect(ctx, x + 18, y + 18, 70, 26, 8);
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

    // 그래프 박스 + 사차함수 곡선 진행
    const gx = x + 20, gy = y + 152, gw = w - 40, gh = 168;
    O.roundRect(ctx, gx, gy, gw, gh, 10);
    ctx.fillStyle = '#f8fafc'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke();
    const ox = gx + gw * 0.56, oy = gy + gh * 0.36;
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(gx + 8, oy); ctx.lineTo(gx + gw - 8, oy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox, gy + 8); ctx.lineTo(ox, gy + gh - 8); ctx.stroke();

    const f = (u) => u * u * u * u + (4 / 3) * u * u * u; // f'(x)=4x²(x+1) 형태 (상수 생략)
    const cp = subP(prog, 0.0, 0.45);
    ctx.save();
    O.roundRect(ctx, gx, gy, gw, gh, 10); ctx.clip();
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
    ctx.beginPath();
    const N = 80, nDraw = Math.floor(N * cp);
    let tip = null;
    for (let i = 0; i <= nDraw; i++) {
      const u = -1.75 + (2.35 * i) / N;
      const px = ox + u * (gw * 0.26);
      const py = oy - f(u) * (gh * 0.3) + gh * 0.0;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      tip = { x: px, y: py };
    }
    if (nDraw > 0) ctx.stroke();

    // 극소점 표시 (x = -1)
    const mp = subP(prog, 0.45, 0.6);
    if (mp > 0) {
      const mx = ox + -1 * (gw * 0.26), my = oy - f(-1) * (gh * 0.3);
      ctx.globalAlpha = mp;
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.arc(mx, my, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.setLineDash([4, 4]); ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, oy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '700 18px "Gaegu", cursive, sans-serif';
      ctx.fillText('극소', mx - 18, my + 22);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 판서 (Gaegu) 써지기
    const hp = subP(prog, 0.55, 0.95);
    if (hp > 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x + 18, y + 326, (w - 36) * hp, 40); ctx.clip();
      ctx.fillStyle = '#dc2626';
      ctx.font = '700 26px "Gaegu", cursive, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('∴ 극솟값 f(-1) = 8/3  ✓', x + 24, y + 350);
      ctx.restore();
    }

    // 펜 끝
    let pen = null;
    if (prog < 0.45 && tip) pen = tip;
    else if (hp > 0 && hp < 1) pen = { x: x + 24 + (w - 60) * hp, y: y + 352 };
    if (pen) {
      ctx.save();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.arc(pen.x, pen.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(220,38,38,0.35)'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(pen.x, pen.y, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // 재생 바
    const bw = w - 40, bh = 46, bx = x + 20, by = y + h - bh - 18;
    O.roundRect(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = '#0f172a'; ctx.fill();
    // 일시정지 아이콘
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx + 16, by + 15, 4.5, 16);
    ctx.fillRect(bx + 25, by + 15, 4.5, 16);
    const trackX = bx + 44, trackW = bw - 44 - 104, trackY = by + bh / 2;
    O.roundRect(ctx, trackX, trackY - 3, trackW, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill();
    O.roundRect(ctx, trackX, trackY - 3, Math.max(6, trackW * prog), 6, 3);
    ctx.fillStyle = '#38bdf8'; ctx.fill();
    ctx.beginPath(); ctx.arc(trackX + trackW * prog, trackY, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    const sec = Math.floor(138 * prog);
    ctx.fillStyle = '#e2e8f0'; ctx.font = '700 12.5px Pretendard, sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} / 2:18`, bx + bw - 14, trackY + 1);
  }

  function drawPhone(ctx, O, t) {
    const x = -PH_W / 2, y = -PH_H / 2;
    O.drawShadow(ctx, x, y, PH_W, PH_H, 56, 0.24);
    O.roundRect(ctx, x, y, PH_W, PH_H, 56);
    ctx.fillStyle = '#0b1220'; ctx.fill();
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.stroke();

    const sx = x + 12, sy = y + 12, sw = PH_W - 24, sh = PH_H - 24;
    ctx.save();
    O.roundRect(ctx, sx, sy, sw, sh, 45); ctx.clip();
    ctx.fillStyle = '#141820'; ctx.fillRect(sx, sy, sw, sh);

    // 빠른 스와이프 14 → 15 → 16 → 17
    const flicks = [[0.08, 0.28], [0.3, 0.5], [0.52, 0.72]];
    let pos = 0;
    flicks.forEach(([a, b]) => { pos += easeInOut(subP(t, a, b)); });
    const curIdx = Math.round(pos);

    ctx.fillStyle = '#ffffff'; ctx.font = '800 15px Pretendard, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('00수학학원 · 주간 테스트', sx + 22, sy + 64);
    O.roundRect(ctx, sx + sw - 86, sy + 50, 66, 28, 999);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    ctx.fillStyle = '#e2e8f0'; ctx.font = '800 13px Pretendard, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${14 + curIdx} / 25`, sx + sw - 53, sy + 64.5);

    const cards = cardsFor(O);
    const cw = sw - 36, ch = 520, cy0 = sy + 100, gap = 40;
    const T_TAP = 0.9, T_PLAY = 1.0;
    const playProg = subP(t, T_PLAY, DURATION - 0.05);
    let playBtn = null;
    cards.forEach((card, i) => {
      const cx = sx + 18 + (i - pos) * (cw + gap);
      if (cx > sx + sw || cx + cw < sx) return;
      if (i === 3 && t >= T_PLAY) {
        drawPlayingCard(ctx, O, cx, cy0, cw, ch, card, playProg, t);
      } else if (i === 3) {
        // 재생 전 17번: 판서 없는 상태로 (궁금한 문제)
        const c = Object.assign({}, card, { hand: '' });
        const pulse = t > 0.72 ? ((t - 0.72) % 0.5) / 0.5 : 0;
        playBtn = O.drawViewerCard(ctx, cx, cy0, cw, ch, c, pulse);
        // 그래프 자리 비우기
        O.roundRect(ctx, cx + 20, cy0 + 152, cw - 40, 168, 10);
        ctx.fillStyle = '#f8fafc'; ctx.fill();
        ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = '700 14px Pretendard, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('? 어떻게 풀지…', cx + cw / 2, cy0 + 236);
      } else {
        O.drawViewerCard(ctx, cx, cy0, cw, ch, card, 0);
      }
    });

    // 점 표시
    const dotsY = cy0 + ch + 30;
    for (let i = 0; i < 7; i++) {
      const active = i === 3;
      ctx.fillStyle = active ? '#38bdf8' : 'rgba(255,255,255,0.22)';
      O.roundRect(ctx, sx + sw / 2 - 66 + i * 20 - (active ? 5 : 0), dotsY - 4, active ? 18 : 8, 8, 4);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(203,213,225,0.8)'; ctx.font = '700 13px Pretendard, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(t >= T_PLAY ? '▶ 17번 해설 재생 중' : '좌우로 넘겨 보기', sx + sw / 2, dotsY + 28);

    // 스와이프 손가락
    flicks.forEach(([a, b]) => {
      if (t > a - 0.02 && t < b + 0.02) {
        const k = easeInOut(subP(t, a, b));
        const fx = lerp(sx + sw * 0.8, sx + sw * 0.2, k);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(fx, cy0 + 270, 20, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(37,99,235,0.6)'; ctx.lineWidth = 3; ctx.stroke();
      }
    });
    // ▶ 탭
    const tapP = subP(t, T_TAP - 0.08, T_TAP + 0.3);
    if (tapP > 0 && tapP < 1) {
      const tx = sx + 18 + cw / 2;
      const ty = cy0 + ch - 18 - 23;
      ctx.strokeStyle = `rgba(255,255,255,${(1 - tapP).toFixed(3)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(tx, ty, 14 + tapP * 36, 0, Math.PI * 2); ctx.stroke();
      if (tapP < 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(tx, ty, 17, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();

    O.roundRect(ctx, -56, y + 22, 112, 30, 999);
    ctx.fillStyle = '#0b1220'; ctx.fill();
  }

  function renderCut3(ctx, W, H, t) {
    const O = global.GraphlyQrOpening;
    drawBg(ctx, W, H);

    // 왼쪽: QR이 붙은 프린트 1페이지 (이전 컷에서 이어짐)
    const inP = easeOutCubic(subP(t, 0, 0.3));
    ctx.save();
    ctx.globalAlpha = lerp(0.4, 1, inP);
    ctx.translate(PAGE_C.x - (1 - inP) * 60, PAGE_C.y);
    ctx.rotate(PAGE_C.rot * Math.PI / 180);
    ctx.scale(PAGE_C.scale, PAGE_C.scale);
    ctx.translate(-O.PAGE_W / 2, -O.PAGE_H / 2);
    O.drawPage(ctx, 0, 1, 0);
    ctx.restore();

    // QR → 폰 연결 점선
    const qrW = (() => {
      const r = PAGE_C.rot * Math.PI / 180;
      const lx = (O.QR_LOCAL.x + O.QR_LOCAL.size / 2 - O.PAGE_W / 2) * PAGE_C.scale;
      const ly = (O.QR_LOCAL.y + O.QR_LOCAL.size / 2 - O.PAGE_H / 2) * PAGE_C.scale;
      return { x: PAGE_C.x + lx * Math.cos(r) - ly * Math.sin(r), y: PAGE_C.y + lx * Math.sin(r) + ly * Math.cos(r) };
    })();
    ctx.save();
    ctx.strokeStyle = 'rgba(37,99,235,0.45)'; ctx.lineWidth = 3; ctx.setLineDash([8, 9]);
    ctx.lineDashOffset = -t * 40;
    ctx.beginPath();
    ctx.moveTo(qrW.x + 50, qrW.y);
    ctx.quadraticCurveTo((qrW.x + PH_C.x) / 2, qrW.y - 120, PH_C.x - PH_W * PH_SCALE / 2 - 14, PH_C.y - 200);
    ctx.stroke();
    ctx.restore();

    // 오른쪽: 학생 폰 (살짝 줌인)
    const z = PH_SCALE * (1 + 0.04 * easeInOut(subP(t, 0.9, DURATION)));
    ctx.save();
    ctx.translate(PH_C.x, PH_C.y);
    ctx.scale(z, z);
    drawPhone(ctx, O, t);
    ctx.restore();

    O.drawChip(ctx, PH_C.x + 300, PH_C.y - 250, '학생 휴대폰', subP(t, 0.1, 0.4), false);

    O.drawCaption(ctx, W, H, t, CAPTION);
  }

  global.GraphlyQrCut3 = { DURATION, CAPTION, renderCut3 };
})(typeof window !== 'undefined' ? window : globalThis);
