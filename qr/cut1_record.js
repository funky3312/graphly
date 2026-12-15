// Graphly 3번 서브링크 [QR프린트] — 컷1: 녹화 → 페이지 넘김마다 문항별 자동 정리 (약 3.7s)
// 유튜브 광고 2번째 컷(scene2_crafted.js) 복제본 cut1_record_base.js 를 2배속 재생 + 마지막에 25문항까지 카운트업
// 의존: opening.js (drawCaption 등), cut1_record_base.js

(function (global) {
  'use strict';

  const BASE_DUR = 5.95;
  const SPEED = 2.0;
  const BASE_PLAY = BASE_DUR / SPEED; // 2.975s
  const DURATION = BASE_PLAY + 0.75;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => { const x = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  const CAPTION = {
    small: '',
    big: '페이지 넘기면 문항별 저장',
    accent: '문항별 저장'
  };

  function drawBg(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  function renderCut1(ctx, W, H, t) {
    const base = global.GraphlyQrCut1Base;
    const op = global.GraphlyQrOpening;
    drawBg(ctx, W, H);

    const baseT = Math.min(BASE_DUR, t * SPEED);
    const finP = subP(t, BASE_PLAY, BASE_PLAY + 0.45);
    const count = t < BASE_PLAY ? null : Math.round(4 + 21 * easeOutCubic(finP));
    const flash = t >= BASE_PLAY ? Math.max(0, 1 - Math.abs((t - (BASE_PLAY + 0.45)) / 0.3)) : 0;

    // 하단 자막 자리 확보: 0.9배 축소 · 상단 정렬
    const s = 0.9;
    ctx.save();
    ctx.translate((W - W * s) / 2, 14);
    ctx.scale(s, s);
    base.renderCraftedScene2(ctx, W, H, baseT, {
      skipBg: true,
      noSubtitle: true,
      totalSlides: 25,
      countOverride: count,
      slideOverride: count != null ? Math.max(5, count) : null,
      trayFlash: flash
    });

    // 4번째 썸네일 모서리 +21 배지 (25문항까지 이어서 쌓였음을 암시)
    if (t >= BASE_PLAY) {
      const bp = easeOutBack(subP(t, BASE_PLAY + 0.05, BASE_PLAY + 0.35));
      const extra = Math.max(0, (count || 4) - 4);
      if (bp > 0 && extra > 0) {
        ctx.save();
        ctx.translate(1792, 668);
        ctx.scale(bp, bp);
        op.drawShadow(ctx, -46, -24, 92, 48, 999, 0.2);
        op.roundRect(ctx, -46, -24, 92, 48, 999);
        ctx.fillStyle = '#16a34a'; ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.font = '900 24px Pretendard, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`+${extra}`, 0, 1);
        ctx.restore();
      }
    }
    ctx.restore();

    op.drawCaption(ctx, W, H, t, CAPTION);
  }

  global.GraphlyQrCut1 = { DURATION, CAPTION, renderCut1 };
})(typeof window !== 'undefined' ? window : globalThis);
