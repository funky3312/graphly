// Graphly 3번 서브링크 [QR프린트] — 엔딩 (약 2.6s)
// 녹화 한 번 · QR 한 개 · 수정은 덮어쓰기  +  [그래플리 무료로 시작하기 ↗]
// 의존: opening.js

(function (global) {
  'use strict';

  const DURATION = 2.6;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => { const x = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  const ITEMS = [
    { k: '녹화', v: '한 번', icon: 'rec' },
    { k: 'QR', v: '한 개', icon: 'qr' },
    { k: '수정은', v: '덮어쓰기', icon: 'swap' }
  ];

  function drawBg(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  function drawIcon(ctx, O, kind, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy);
    if (kind === 'rec') {
      ctx.fillStyle = '#fef2f2';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'qr') {
      const q = s * 1.5;
      O.drawQR(ctx, -q / 2, -q / 2, q);
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 3;
      O.roundRect(ctx, -q / 2 - 6, -q / 2 - 6, q + 12, q + 12, 10); ctx.stroke();
    } else {
      ctx.fillStyle = '#ecfdf5';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 3; ctx.stroke();
      ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.48, -Math.PI * 0.85, Math.PI * 0.55); ctx.stroke();
      const a = Math.PI * 0.55, ex = Math.cos(a) * s * 0.48, ey = Math.sin(a) * s * 0.48;
      ctx.beginPath(); ctx.moveTo(ex - 10, ey - 2); ctx.lineTo(ex, ey); ctx.lineTo(ex + 2, ey - 11); ctx.stroke();
    }
    ctx.restore();
  }

  function renderEnding(ctx, W, H, t) {
    const O = global.GraphlyQrOpening;
    drawBg(ctx, W, H);

    // 3단 요약 카드
    const cardW = 420, cardH = 300, gap = 44;
    const totalW = cardW * 3 + gap * 2;
    const x0 = (W - totalW) / 2, y0 = 210;
    ITEMS.forEach((it, i) => {
      const p = easeOutBack(subP(t, 0.05 + i * 0.22, 0.4 + i * 0.22));
      if (p <= 0) return;
      const x = x0 + i * (cardW + gap), y = y0 + (1 - Math.min(1, p)) * 40;
      ctx.save();
      ctx.globalAlpha = clamp(p * 1.6, 0, 1);
      O.drawShadow(ctx, x, y, cardW, cardH, 28, 0.12);
      O.roundRect(ctx, x, y, cardW, cardH, 28);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.stroke();
      drawIcon(ctx, O, it.icon, x + cardW / 2, y + 100, 46);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#64748b'; ctx.font = '700 32px Pretendard, sans-serif';
      ctx.fillText(it.k, x + cardW / 2, y + 196);
      ctx.fillStyle = i === 2 ? '#16a34a' : '#0f172a';
      ctx.font = '900 54px Pretendard, sans-serif';
      ctx.fillText(it.v, x + cardW / 2, y + 252);
      ctx.restore();
      if (i < 2) {
        const dp = subP(t, 0.3 + i * 0.22, 0.45 + i * 0.22);
        ctx.save();
        ctx.globalAlpha = dp;
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath(); ctx.arc(x + cardW + gap / 2, y0 + cardH / 2, 6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });

    // 브랜드 + CTA
    const cp = easeOutCubic(subP(t, 0.85, 1.2));
    if (cp > 0) {
      ctx.save();
      ctx.globalAlpha = cp;
      const cy = 640 + (1 - cp) * 24;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0f172a'; ctx.font = '900 46px Pretendard, sans-serif';
      ctx.fillText('Graphly 그래플리', W / 2, cy);
      ctx.fillStyle = '#475569'; ctx.font = '700 24px Pretendard, sans-serif';
      ctx.fillText('필기와 해설 영상이 담긴 수업 노트를, QR 하나로', W / 2, cy + 50);

      const bw = 470, bh = 78, bx = W / 2 - bw / 2, by = cy + 96;
      const pulse = t > 1.3 ? 0.5 + 0.5 * Math.sin((t - 1.3) * 7) : 0;
      if (pulse > 0) {
        O.roundRect(ctx, bx - 6 * pulse, by - 6 * pulse, bw + 12 * pulse, bh + 12 * pulse, 22);
        ctx.fillStyle = `rgba(37,99,235,${(0.18 * pulse).toFixed(3)})`; ctx.fill();
      }
      O.drawShadow(ctx, bx, by, bw, bh, 20, 0.2);
      O.roundRect(ctx, bx, by, bw, bh, 20);
      ctx.fillStyle = '#2563eb'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 28px Pretendard, sans-serif';
      ctx.fillText('그래플리 무료로 시작하기  ↗', W / 2, by + bh / 2 + 1);

      ctx.fillStyle = '#94a3b8'; ctx.font = '600 16px Pretendard, sans-serif';
      ctx.fillText('인쇄용 영구 QR은 Premium 요금제에서 제공됩니다', W / 2, by + bh + 34);
      ctx.restore();
    }

    // 상단 한 줄
    const hp = easeOutCubic(subP(t, 0, 0.25));
    ctx.save();
    ctx.globalAlpha = hp;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1d4ed8'; ctx.font = '800 28px Pretendard, sans-serif';
    ctx.fillText('내 프린트에 해설노트 QR', W / 2, 130);
    ctx.restore();
  }

  global.GraphlyQrEnding = { DURATION, renderEnding };
})(typeof window !== 'undefined' ? window : globalThis);
