// Graphly 4번 서브링크 [1대1첨삭] — 컷3: 선생님 태블릿 (약 4.9s)
// 링크 탭 → '문제와 필기 가져오기' → 학생 필기 위에 빨간펜 첨삭 + 음성 녹음 + 그래프로 확인
// 자막 2박자: "그 위에 바로 빨간펜" → "목소리 설명까지 함께"
// 의존: fb_common.js, fb_cut2_send.js

(function (global) {
  'use strict';

  const F = global.GraphlyFb;
  const C2 = global.GraphlyFbCut2;
  const { O, clamp, lerp, subP, easeInOut, easeOutCubic, easeOutBack, BLUE, RED, INK, SANS, HAND } = F;

  const DURATION = 4.9;
  const CAPTION_1 = { small: '', big: '그 위에 바로 빨간펜', accent: '빨간펜' };
  const CAPTION_2 = { small: '', big: '목소리 설명까지 함께', accent: '목소리' };
  const CAPTION = CAPTION_1;

  const BIG = { cx: 960, cy: 452, w: 1500, h: 820 };
  const EW = 1460, EH = 776; // 에디터 로컬 좌표
  const T = {
    tap: 0.22, grow0: 0.3, grow1: 0.68, editor: 0.4, imp0: 0.5, imp1: 1.35, rec: 0.85,
    check: [1.0, 1.14], circle: [1.2, 1.55], strike: [1.58, 1.72], t1: [1.8, 2.5],
    chart: [2.55, 3.3], t2: [3.36, 4.0], graph: [2.85, 3.55], voice: 1.95, cap2: 2.6
  };

  const pr = (t, a) => subP(t, a[0], a[1]);

  function drawGraphCard(ctx, x, y, w, h, gp, lp) {
    if (gp <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(gp * 2.5, 0, 1);
    O.drawShadow(ctx, x, y, w, h, 18, 0.1);
    O.roundRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#64748b'; ctx.font = SANS(800, 15); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('Graphly 그래프  ·  y = x⁴ + (4/3)x³ + 3', x + 20, y + 26);
    const gx = x + 30, gy = y + 54, gw = w - 60, gh = h - 84;
    const U0 = -2.15, U1 = 1.05, V0 = 0.9, V1 = 8.6;
    const X = (u) => gx + (u - U0) / (U1 - U0) * gw;
    const Y = (v) => gy + gh - (v - V0) / (V1 - V0) * gh;
    const f = (u) => u * u * u * u + (4 / 3) * u * u * u + 3;
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(gx, Y(V0 + 0.3)); ctx.lineTo(gx + gw, Y(V0 + 0.3)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(0), gy); ctx.lineTo(X(0), gy + gh); ctx.stroke();
    ctx.fillStyle = '#94a3b8'; ctx.font = SANS(700, 13); ctx.textAlign = 'center';
    ctx.fillText('−1', X(-1), Y(V0 + 0.3) + 16); ctx.fillText('0', X(0) + 10, Y(V0 + 0.3) + 16);
    ctx.save();
    ctx.beginPath(); ctx.rect(gx, gy, gw, gh); ctx.clip();
    ctx.strokeStyle = BLUE; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    const N = 120, nDraw = Math.floor(N * easeInOut(gp));
    for (let i = 0; i <= nDraw; i++) {
      const u = U0 + (U1 - U0) * i / N;
      if (i === 0) ctx.moveTo(X(u), Y(f(u))); else ctx.lineTo(X(u), Y(f(u)));
    }
    if (nDraw > 0) ctx.stroke();
    ctx.restore();
    if (lp > 0) {
      ctx.globalAlpha = clamp(lp * 2, 0, 1);
      ctx.setLineDash([5, 6]); ctx.strokeStyle = '#fca5a5'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(X(-1), Y(8 / 3)); ctx.lineTo(X(-1), Y(V0 + 0.3)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(X(-1), Y(8 / 3), 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(X(0), Y(3), 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = HAND(30); ctx.textAlign = 'left';
      ctx.fillStyle = RED; ctx.fillText('극소 8/3', X(-1) + 12, Y(8 / 3) + 36);
      ctx.fillStyle = '#475569'; ctx.textAlign = 'right';
      ctx.fillText('x = 0 : 그냥 지나감', X(0) - 16, Y(3) - 64);
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(X(0) - 30, Y(3) - 52); ctx.lineTo(X(0) - 8, Y(3) - 12); ctx.stroke();
    }
    ctx.restore();
  }

  // 선생님 에디터 (1460x776 로컬)
  function teacherEditor(ctx, t, noteSt, opt) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, EW, EH);
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, EW, 52);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, 52); ctx.lineTo(EW, 52); ctx.stroke();
    ctx.fillStyle = '#475569'; ctx.font = SANS(800, 16); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Graphly  ·  17번 김OO 학생 풀이', EW / 2, 27);
    const bw = 124, bh = 34, bx = EW - bw - 18, by = 9;
    O.roundRect(ctx, bx, by, bw, bh, 999);
    ctx.fillStyle = BLUE; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = SANS(800, 15);
    ctx.fillText('링크 공유', bx + bw / 2, by + bh / 2 + 1);
    // 왼쪽 도구 기둥
    O.roundRect(ctx, 14, 72, 58, 300, 16);
    ctx.fillStyle = '#f1f5f9'; ctx.fill();
    F.drawPencil(ctx, 43, 104, 1.5, INK);
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(26, 132); ctx.lineTo(60, 132); ctx.stroke();
    [INK, BLUE, RED].forEach((c, i) => {
      const y = 166 + i * 46;
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(43, y, 12, 0, Math.PI * 2); ctx.fill();
      if (c === RED) { ctx.strokeStyle = RED; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(43, y, 18, 0, Math.PI * 2); ctx.stroke(); }
    });
    // 노트
    F.placeNote(ctx, 110, 66, 560, noteSt);
    // 오른쪽: 녹음 패널 + 그래프
    const rp = opt.recP;
    if (rp > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(rp * 2, 0, 1);
      const px = 740, py = 80, pw = 640, ph = 110;
      O.roundRect(ctx, px, py, pw, ph, 18);
      ctx.fillStyle = '#0f172a'; ctx.fill();
      const pulse = 0.55 + 0.45 * Math.sin(t * 8);
      ctx.fillStyle = `rgba(239,68,68,${pulse.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(px + 40, py + ph / 2, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = SANS(800, 22); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const sec = Math.floor(clamp((t - T.rec) / (DURATION - T.rec), 0, 1) * 42);
      ctx.fillText(`음성 첨삭 녹음 중   0:${String(sec).padStart(2, '0')}`, px + 66, py + 38);
      ctx.fillStyle = '#94a3b8'; ctx.font = SANS(600, 15);
      ctx.fillText('필기 순서와 목소리가 함께 저장됩니다', px + 66, py + 74);
      F.drawWave(ctx, px + 430, py + ph / 2, 180, 52, t, '#f87171', 16);
      ctx.restore();
    }
    drawGraphCard(ctx, 740, 236, 640, 470, opt.graphP, opt.labelP);
  }

  function renderCut3(ctx, W, H, t) {
    F.drawBg(ctx, W, H);
    const TAB = C2.TAB;
    const g = easeInOut(subP(t, T.grow0, T.grow1));
    const cx = lerp(TAB.cx, BIG.cx, g), cy = lerp(TAB.cy, BIG.cy, g);
    const w = lerp(TAB.w, BIG.w, g), h = lerp(TAB.h, BIG.h, g);

    // 휴대폰 퇴장 (왼쪽 밖으로)
    const out = easeInOut(subP(t, 0.2, 0.6));
    if (out < 1) {
      F.drawPhone(ctx, lerp(500, -260, out), 470, 0.95, (c, sx, sy, sw, sh) => F.phoneEditor(c, sx, sy, sw, sh, { student: 1, q: 1 }));
    }

    const noteSt = {
      student: 1, q: 1,
      check: pr(t, T.check), circle: pr(t, T.circle), strike: pr(t, T.strike),
      t1: pr(t, T.t1), chart: pr(t, T.chart), t2: pr(t, T.t2), nib: 'pen'
    };
    let tapPos = null;
    F.drawTablet(ctx, cx, cy, w, h, (c, sx, sy, sw, sh) => {
      if (t < T.editor) {
        const r = C2.tabletChat(c, sx, sy, sw, sh, 10, { msgT: 0, cardLanded: true, cardT: 0 });
        tapPos = r.land;
        F.drawTap(c, tapPos.x, tapPos.y, t, T.tap);
        if (t > T.editor - 0.08) {
          c.fillStyle = `rgba(255,255,255,${subP(t, T.editor - 0.08, T.editor).toFixed(3)})`;
          c.fillRect(sx, sy, sw, sh);
        }
      } else {
        c.save();
        c.translate(sx, sy); c.scale(sw / EW, sh / EH);
        teacherEditor(c, t, noteSt, {
          recP: subP(t, T.rec, T.rec + 0.25),
          graphP: pr(t, T.graph),
          labelP: subP(t, T.graph[1], T.graph[1] + 0.3)
        });
        // 가져오기 토스트
        const ip = subP(t, T.imp0, T.imp0 + 0.2) * (1 - subP(t, T.imp1 - 0.2, T.imp1));
        if (ip > 0) {
          c.save();
          c.globalAlpha = ip;
          c.font = SANS(800, 20);
          const tx = '문제와 필기 가져오기  ·  학생 필기 위에 바로 첨삭';
          const tw = c.measureText(tx).width;
          const bx = EW / 2 - tw / 2 - 30, by = 70 + (1 - ip) * -16;
          O.roundRect(c, bx, by, tw + 60, 50, 999);
          c.fillStyle = 'rgba(15,23,42,0.92)'; c.fill();
          c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(tx, EW / 2, by + 26);
          c.restore();
        }
        c.restore();
      }
    });

    O.drawChip(ctx, TAB.cx, 98, '선생님 태블릿', subP(t, 0, 0.1) * (1 - subP(t, 0.25, 0.4)), false);

    // 선생님 목소리
    F.drawSpeech(ctx, 1290, 480, 'x² 은 부호가 안 바뀌지?', subP(t, T.voice, T.voice + 0.26) * (1 - subP(t, 2.72, 2.88)), RED, 'right');

    if (t < T.cap2) O.drawCaption(ctx, W, H, t, CAPTION_1);
    else O.drawCaption(ctx, W, H, t - T.cap2 + 0.12, CAPTION_2);
  }

  global.GraphlyFbCut3 = { DURATION, CAPTION, renderCut3, teacherEditor, BIG, EW, EH };
})(typeof window !== 'undefined' ? window : globalThis);
