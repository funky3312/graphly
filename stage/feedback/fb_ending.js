// Graphly 4번 서브링크 [1대1첨삭] — 엔딩 (약 2.8s)
// 학생은 직접 쓰고 · 선생님은 빨간펜+음성 · 링크로 주고받기  +  [그래플리 무료로 시작하기 ↗]
// 의존: fb_common.js

(function (global) {
  'use strict';

  const F = global.GraphlyFb;
  const { O, clamp, subP, easeOutCubic, easeOutBack, BLUE, RED, SANS } = F;

  const DURATION = 2.8;

  const ITEMS = [
    { k: '학생은', v: '직접 쓰고', icon: 'q', col: '#1d4ed8' },
    { k: '선생님은', v: '빨간펜 + 음성', icon: 'a', col: RED },
    { k: '링크로', v: '주고받기', icon: 'swap', col: '#0f172a' }
  ];

  function drawIcon(ctx, kind, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy);
    if (kind === 'q' || kind === 'a') {
      const col = kind === 'q' ? BLUE : RED;
      ctx.fillStyle = kind === 'q' ? '#eff6ff' : '#fef2f2';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
      F.drawPencil(ctx, kind === 'q' ? 0 : -14, kind === 'q' ? 0 : 2, kind === 'q' ? 2.2 : 1.8, col);
      if (kind === 'a') F.drawMic(ctx, 17, 4, 1.4, col);
    } else {
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 3; ctx.stroke();
      ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // 위: 파랑 →  /  아래: 빨강 ←
      ctx.strokeStyle = BLUE;
      ctx.beginPath(); ctx.moveTo(-22, -9); ctx.lineTo(22, -9); ctx.moveTo(13, -17); ctx.lineTo(22, -9); ctx.lineTo(13, -1); ctx.stroke();
      ctx.strokeStyle = RED;
      ctx.beginPath(); ctx.moveTo(22, 11); ctx.lineTo(-22, 11); ctx.moveTo(-13, 3); ctx.lineTo(-22, 11); ctx.lineTo(-13, 19); ctx.stroke();
    }
    ctx.restore();
  }

  function renderEnding(ctx, W, H, t) {
    F.drawBg(ctx, W, H);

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
      drawIcon(ctx, it.icon, x + cardW / 2, y + 100, 46);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#64748b'; ctx.font = SANS(700, 32);
      ctx.fillText(it.k, x + cardW / 2, y + 196);
      ctx.fillStyle = it.col;
      ctx.font = SANS(900, it.v.length > 6 ? 48 : 54);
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

    const cp = easeOutCubic(subP(t, 0.85, 1.2));
    if (cp > 0) {
      ctx.save();
      ctx.globalAlpha = cp;
      const cy = 640 + (1 - cp) * 24;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0f172a'; ctx.font = SANS(900, 46);
      ctx.fillText('Graphly 그래플리', W / 2, cy);
      ctx.fillStyle = '#475569'; ctx.font = SANS(700, 24);
      ctx.fillText('학생 풀이 위에 바로 첨삭하는 1대1 피드백', W / 2, cy + 50);

      const bw = 470, bh = 78, bx = W / 2 - bw / 2, by = cy + 96;
      const pulse = t > 1.3 ? 0.5 + 0.5 * Math.sin((t - 1.3) * 7) : 0;
      if (pulse > 0) {
        O.roundRect(ctx, bx - 6 * pulse, by - 6 * pulse, bw + 12 * pulse, bh + 12 * pulse, 22);
        ctx.fillStyle = `rgba(37,99,235,${(0.18 * pulse).toFixed(3)})`; ctx.fill();
      }
      O.drawShadow(ctx, bx, by, bw, bh, 20, 0.2);
      O.roundRect(ctx, bx, by, bw, bh, 20);
      ctx.fillStyle = BLUE; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = SANS(800, 28);
      ctx.fillText('그래플리 무료로 시작하기  ↗', W / 2, by + bh / 2 + 1);

      ctx.fillStyle = '#94a3b8'; ctx.font = SANS(600, 16);
      ctx.fillText('학생은 가입 · 설치 없이 링크로 바로 참여합니다', W / 2, by + bh + 34);
      ctx.restore();
    }

    const hp = easeOutCubic(subP(t, 0, 0.25));
    ctx.save();
    ctx.globalAlpha = hp;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1d4ed8'; ctx.font = SANS(800, 28);
    ctx.fillText('질문은 풀이로, 답은 첨삭으로 — 링크 하나로 왕복', W / 2, 130);
    ctx.restore();
  }

  global.GraphlyFbEnding = { DURATION, renderEnding };
})(typeof window !== 'undefined' ? window : globalThis);
