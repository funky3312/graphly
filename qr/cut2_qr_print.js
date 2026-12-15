// Graphly 3번 서브링크 [QR프린트] — 컷2: 녹화 종료 → QR 저장 → 프린트 첫 장에 툭 (약 3.3s)
// 의존: opening.js, cut1_record_base.js

(function (global) {
  'use strict';

  const DURATION = 3.3;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => { const x = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  const CAPTION = {
    small: '',
    big: 'QR 하나 붙이면 끝',
    accent: 'QR 하나'
  };

  // 컷1과 동일한 칠판 배치 (0.9배 · 상단 14px)
  const S = 0.9, OX = 96, OY = 14;
  const toCanvas = (x, y) => ({ x: OX + x * S, y: OY + y * S });

  // 칠판(base 좌표) 주요 위치
  const STOP_BTN = { x: 1697, y: 153 };          // REC HUD [■ 종료]
  const HUD = { x: 1554, y: 94, w: 196, h: 84 };
  const POP = { x: 1188, y: 196, w: 540, h: 268 }; // 공유 팝오버
  const BTN_COPY = { x: POP.x + 28, y: POP.y + 180, w: 230, h: 62 };
  const BTN_QR = { x: POP.x + 282, y: POP.y + 180, w: 230, h: 62 };

  // 이 컷의 프린트 배치: 오프닝 배치를 가운데로 이동 (폰 없음)
  function pagesHere(O) {
    return O.PAGES.map((p) => ({ cx: p.cx + 205, cy: p.cy - 10, rot: p.rot }));
  }

  function drawBg(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  function drawArrowCursor(ctx, x, y, down) {
    ctx.save();
    ctx.translate(x, y);
    const s = down ? 1.35 : 1.5;
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(15,23,42,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    const p = new Path2D('M4.2 2.8L21.6 11.9C22.5 12.35 22.4 13.68 21.42 13.98L13.9 16.25L10.45 23.15C10.01 24.03 8.72 23.92 8.43 22.98L3.02 4.18C2.77 3.31 3.4 2.38 4.2 2.8Z');
    ctx.fillStyle = '#0f172a'; ctx.fill(p);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(p);
    ctx.restore();
  }

  function drawRipple(ctx, x, y, p) {
    if (p <= 0 || p >= 1) return;
    ctx.save();
    ctx.strokeStyle = `rgba(37, 99, 235, ${(1 - p).toFixed(3)})`;
    ctx.fillStyle = `rgba(59, 130, 246, ${(0.22 * (1 - p)).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, 10 + p * 30, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawPopover(ctx, O, p, qrState) {
    if (p <= 0) return;
    const { x, y, w, h } = POP;
    ctx.save();
    ctx.globalAlpha = clamp(p * 1.8, 0, 1);
    const sc = lerp(0.92, 1, easeOutBack(p));
    ctx.translate(x + w, y);
    ctx.scale(sc, sc);
    ctx.translate(-(x + w), -y);

    O.drawShadow(ctx, x, y, w, h, 22, 0.18);
    O.roundRect(ctx, x, y, w, h, 22);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.4; ctx.stroke();

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a'; ctx.font = '900 27px Pretendard, sans-serif';
    ctx.fillText('공유 링크 · QR', x + 28, y + 44);
    ctx.fillStyle = '#64748b'; ctx.font = '600 18px Pretendard, sans-serif';
    ctx.fillText('주간 테스트 해설노트  ·  25문항', x + 28, y + 82);

    // 포함 범위 칩
    const chips = ['문제', '그래프', '필기', '음성'];
    let cx0 = x + 28;
    ctx.font = '800 16px Pretendard, sans-serif';
    chips.forEach((c) => {
      const tw = ctx.measureText(c).width + 40;
      O.roundRect(ctx, cx0, y + 110, tw, 36, 999);
      ctx.fillStyle = '#ecfdf5'; ctx.fill();
      ctx.strokeStyle = '#86efac'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#15803d';
      ctx.fillText('✓ ' + c, cx0 + 14, y + 128.5);
      cx0 += tw + 10;
    });

    // [링크 복사]
    O.roundRect(ctx, BTN_COPY.x, BTN_COPY.y, BTN_COPY.w, BTN_COPY.h, 14);
    ctx.fillStyle = '#f8fafc'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#334155'; ctx.font = '800 20px Pretendard, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('링크 복사', BTN_COPY.x + BTN_COPY.w / 2, BTN_COPY.y + BTN_COPY.h / 2 + 1);

    // [QR 저장]
    const pressed = qrState === 'busy';
    O.roundRect(ctx, BTN_QR.x, BTN_QR.y, BTN_QR.w, BTN_QR.h, 14);
    ctx.fillStyle = qrState === 'done' ? '#16a34a' : (pressed ? '#1d4ed8' : '#2563eb');
    ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 20px Pretendard, sans-serif';
    const lbl = qrState === 'done' ? '✓ QR 저장됨' : (pressed ? 'QR 생성 중...' : 'QR 저장');
    ctx.fillText(lbl, BTN_QR.x + BTN_QR.w / 2, BTN_QR.y + BTN_QR.h / 2 + 1);
    ctx.restore();
  }

  function drawQrCard(ctx, O, cx, cy, size, rot, alpha, withLabel) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const pad = size * 0.09;
    const cw = size + pad * 2, ch = size + pad * 2 + (withLabel ? size * 0.16 : 0);
    O.drawShadow(ctx, -cw / 2, -ch / 2, cw, ch, size * 0.07, 0.22);
    O.roundRect(ctx, -cw / 2, -ch / 2, cw, ch, size * 0.07);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2; ctx.stroke();
    O.drawQR(ctx, -size / 2, -ch / 2 + pad, size);
    if (withLabel) {
      ctx.fillStyle = '#475569';
      ctx.font = `700 ${Math.max(10, size * 0.068).toFixed(1)}px Pretendard, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Graphly_QR_주간테스트.png', 0, ch / 2 - size * 0.1);
    }
    ctx.restore();
  }

  function renderCut2(ctx, W, H, t) {
    const O = global.GraphlyQrOpening;
    const base = global.GraphlyQrCut1Base;
    drawBg(ctx, W, H);

    // 타임라인
    const T_CUR_TO_STOP = [0.0, 0.32];
    const T_STOP_CLICK = 0.36;
    const T_POP_IN = [0.46, 0.7];
    const T_CUR_TO_QR = [0.6, 0.9];
    const T_QR_CLICK = 0.95;
    const T_QR_DONE = 1.12;
    const T_CARD_IN = [1.08, 1.32];
    const T_BOARD_OUT = [1.34, 1.6];
    const T_PAGES_IN = [1.56, 1.98];
    const T_FLY = [1.62, 2.22];
    const T_STAMP = [2.2, 2.5];

    // 프린트 묶음 확대 (화면 가운데 기준 1.16배)
    const GK = 1.16, GC = { x: W / 2, y: 470 };
    const gT = (pt) => ({ x: GC.x + (pt.x - GC.x) * GK, y: GC.y + (pt.y - GC.y) * GK });

    const boardOut = easeInOut(subP(t, T_BOARD_OUT[0], T_BOARD_OUT[1]));
    const P = pagesHere(O);
    const slotW = gT(O.pageToWorld(P[0], O.QR_LOCAL.x + O.QR_LOCAL.size / 2, O.QR_LOCAL.y + O.QR_LOCAL.size / 2));

    // ---------- 1) 칠판 + 종료 + 팝오버 ----------
    if (boardOut < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - boardOut;
      ctx.translate(0, -70 * boardOut);
      ctx.save();
      ctx.translate(OX, OY);
      ctx.scale(S, S);
      base.renderCraftedScene2(ctx, W, H, 5.95, {
        skipBg: true, noSubtitle: true, totalSlides: 25, countOverride: 25, slideOverride: 25
      });

      // 종료 후 HUD → 저장 완료
      if (t >= T_STOP_CLICK) {
        const sp = easeOutCubic(subP(t, T_STOP_CLICK, T_STOP_CLICK + 0.12));
        ctx.save();
        ctx.globalAlpha = sp;
        O.roundRect(ctx, HUD.x, HUD.y, HUD.w, HUD.h, 16);
        ctx.fillStyle = '#0f172a'; ctx.fill();
        ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#86efac'; ctx.font = '900 17px Pretendard, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✓ 녹화 저장 완료', HUD.x + HUD.w / 2, HUD.y + 30);
        ctx.fillStyle = '#cbd5e1'; ctx.font = '700 13.5px Pretendard, sans-serif';
        ctx.fillText('25문항 · 문항별 자동 분할', HUD.x + HUD.w / 2, HUD.y + 58);
        ctx.restore();
      }

      // 공유 팝오버
      const popP = easeOutCubic(subP(t, T_POP_IN[0], T_POP_IN[1]));
      const qrState = t >= T_QR_DONE ? 'done' : (t >= T_QR_CLICK ? 'busy' : 'idle');
      drawPopover(ctx, O, popP, qrState);

      // 커서
      if (t < T_BOARD_OUT[0]) {
        const start = { x: 1420, y: 330 };
        const qrBtnC = { x: BTN_QR.x + BTN_QR.w / 2 + 10, y: BTN_QR.y + BTN_QR.h / 2 + 6 };
        let cx, cy;
        if (t < T_CUR_TO_QR[0]) {
          const k = easeInOut(subP(t, T_CUR_TO_STOP[0], T_CUR_TO_STOP[1]));
          cx = lerp(start.x, STOP_BTN.x + 6, k); cy = lerp(start.y, STOP_BTN.y + 6, k);
        } else {
          const k = easeInOut(subP(t, T_CUR_TO_QR[0], T_CUR_TO_QR[1]));
          cx = lerp(STOP_BTN.x + 6, qrBtnC.x, k); cy = lerp(STOP_BTN.y + 6, qrBtnC.y, k);
        }
        drawRipple(ctx, STOP_BTN.x, STOP_BTN.y, subP(t, T_STOP_CLICK, T_STOP_CLICK + 0.35));
        drawRipple(ctx, BTN_QR.x + BTN_QR.w / 2, BTN_QR.y + BTN_QR.h / 2, subP(t, T_QR_CLICK, T_QR_CLICK + 0.35));
        const down = Math.abs(t - T_STOP_CLICK) < 0.06 || Math.abs(t - T_QR_CLICK) < 0.06;
        drawArrowCursor(ctx, cx, cy, down);
      }
      ctx.restore();
      ctx.restore();
    }

    // ---------- 2) 프린트 4장 등장 ----------
    const stampP = subP(t, T_STAMP[0], T_STAMP[1]);
    const glow = t > T_STAMP[1] ? ((t - T_STAMP[1]) % 0.9) / 0.9 : 0;
    ctx.save();
    ctx.translate(GC.x, GC.y); ctx.scale(GK, GK); ctx.translate(-GC.x, -GC.y);
    for (let i = 3; i >= 0; i--) {
      const p = P[i];
      const t0 = T_PAGES_IN[0] + (3 - i) * 0.06;
      const dp = easeOutCubic(subP(t, t0, t0 + 0.36));
      if (dp <= 0) continue;
      ctx.save();
      ctx.globalAlpha = clamp(dp * 1.8, 0, 1);
      ctx.translate(p.cx, p.cy + (1 - dp) * 140);
      ctx.rotate(p.rot * Math.PI / 180);
      ctx.translate(-O.PAGE_W / 2, -O.PAGE_H / 2);
      O.drawPage(ctx, i, i === 0 ? stampP : 0, i === 0 ? glow : 0);
      ctx.restore();
    }
    ctx.restore();

    // ---------- 3) QR 카드: 팝오버에서 튀어나와 → 1페이지 머리말로 비행 ----------
    const cardIn = easeOutBack(subP(t, T_CARD_IN[0], T_CARD_IN[1]));
    if (cardIn > 0 && t < T_STAMP[0]) {
      const startB = toCanvas(POP.x - 170, POP.y + 120);
      const startY = startB.y - 70 * boardOut;
      const fly = easeInOut(subP(t, T_FLY[0], T_FLY[1]));
      const ctrl = { x: lerp(startB.x, slotW.x, 0.5) + 60, y: Math.min(startY, slotW.y) - 90 };
      const bx = (1 - fly) * (1 - fly) * startB.x + 2 * (1 - fly) * fly * ctrl.x + fly * fly * slotW.x;
      const by = (1 - fly) * (1 - fly) * startY + 2 * (1 - fly) * fly * ctrl.y + fly * fly * slotW.y;
      const size0 = 230 * cardIn;
      const sizeEnd = O.QR_LOCAL.size * 1.9 * GK;
      const size = lerp(size0, sizeEnd, fly);
      const rot = lerp(0.04, P[0].rot * Math.PI / 180, fly);
      drawQrCard(ctx, O, bx, by, size, rot, 1, fly < 0.35);
    }

    // ---------- 4) 칩 ----------
    O.drawChip(ctx, gT({ x: (P[1].cx + P[2].cx) / 2, y: 0 }).x, 118, '4장 · 25문항', subP(t, 2.5, 2.8), false);
    const chipP = subP(t, 2.38, 2.68);
    if (chipP > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(chipP * 1.6, 0, 1);
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(slotW.x - 40, slotW.y - 50); ctx.lineTo(slotW.x - 120, slotW.y - 100); ctx.stroke();
      ctx.restore();
    }
    O.drawChip(ctx, slotW.x - 170, slotW.y - 118, 'QR 1개', chipP, true);

    O.drawCaption(ctx, W, H, t, CAPTION);
  }

  global.GraphlyQrCut2 = { DURATION, CAPTION, renderCut2 };
})(typeof window !== 'undefined' ? window : globalThis);
