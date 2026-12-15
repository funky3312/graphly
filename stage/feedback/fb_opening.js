// Graphly 4번 서브링크 [1대1첨삭] — 오프닝 (약 3.4s)
// 훅: 메신저 질문방 — 흐릿한 사진 질문 + 길어지는 타자 답장(꼬리표 2개 → 취소선)  →  화면이 빠지며 "그래플리라면?"  →  컷1 학생 폰으로 직결
// 의존: fb_common.js

(function (global) {
  'use strict';

  const F = global.GraphlyFb;
  const { O, clamp, lerp, subP, easeInOut, easeOutCubic, easeOutBack, BLUE, RED, INK, SANS } = F;

  const DURATION = 4.9;
  // 기존 방식의 불편을 천천히 보여준 뒤(꼬리표 2개 → 빨간 취소선) 화면이 빠지며 "그래플리라면?" → 바로 컷1(학생 폰)로 연결
  const CAPTION_1 = { small: '', big: '지금까지의 1대1 질문은?', accent: '1대1 질문' };
  const CAPTION_2 = { small: '', big: '그래플리라면?', accent: '그래플리' };
  const CAPTION = CAPTION_2;
  const T = {
    photo: 0.1, painPhoto: 0.7, text: 1.15, dots0: 1.6, reply: 1.95, type1: 3.55, painReply: 2.7,
    strike: 3.75, out0: 4.25, out1: 4.75, cap2: 4.3
  };

  const WIN = { x: 500, y: 52, w: 920, h: 842 };
  const HEAD_H = 84;

  function bubble(ctx, x, y, w, h, side) {
    O.drawShadow(ctx, x, y, w, h, 20, 0.07);
    O.roundRect(ctx, x, y, w, h, 20);
    ctx.fillStyle = side === 'L' ? '#ffffff' : '#dbeafe';
    ctx.fill();
  }

  function pop(t, t0) { return easeOutBack(subP(t, t0, t0 + 0.24)); }

  // 불편 꼬리표: 점선으로 말풍선을 가리키고, 끝에 빨간 취소선
  function drawPain(ctx, x, y, text, p, strikeP, ax, ay) {
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp(p * 1.6, 0, 1);
    ctx.font = SANS(800, 30);
    const tw = ctx.measureText(text).width;
    const w = tw + 56, h = 62;
    const edgeX = ax < x ? x - w / 2 : x + w / 2;
    ctx.strokeStyle = 'rgba(100,116,139,0.7)'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 8]);
    ctx.beginPath(); ctx.moveTo(edgeX, y); ctx.lineTo(lerp(edgeX, ax, easeOutCubic(p)), lerp(y, ay, easeOutCubic(p))); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(100,116,139,0.9)';
    ctx.beginPath(); ctx.arc(ax, ay, 6 * p, 0, Math.PI * 2); ctx.fill();
    const s = lerp(0.8, 1, easeOutBack(p));
    ctx.translate(x, y); ctx.scale(s, s);
    O.drawShadow(ctx, -w / 2, -h / 2, w, h, 999, 0.14);
    O.roundRect(ctx, -w / 2, -h / 2, w, h, 999);
    ctx.fillStyle = '#475569'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    if (strikeP > 0) {
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-w / 2 + 14, 0); ctx.lineTo(-w / 2 + 14 + (w - 28) * strikeP, 0); ctx.stroke();
    }
    ctx.restore();
  }

  function withPop(ctx, p, ox, oy, fn) {
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp(p * 1.8, 0, 1);
    ctx.translate(ox, oy); ctx.scale(lerp(0.85, 1, p), lerp(0.85, 1, p)); ctx.translate(-ox, -oy);
    fn();
    ctx.restore();
  }

  function drawBlurPhoto(ctx, x, y, w, h) {
    ctx.save();
    O.roundRect(ctx, x, y, w, h, 14); ctx.clip();
    ctx.fillStyle = '#5b6474'; ctx.fillRect(x, y, w, h);
    ctx.filter = 'blur(2.6px)';
    ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-0.13);
    ctx.fillStyle = '#e7e3d8'; ctx.fillRect(-w * 0.52, -h * 0.55, w * 1.04, h * 1.15);
    ctx.fillStyle = '#4b5563'; ctx.font = SANS(800, 17); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('17.', -w * 0.42, -h * 0.36);
    ctx.fillStyle = '#9ca3af';
    for (let i = 0; i < 6; i++) { O.roundRect(ctx, -w * 0.42 + (i === 0 ? 30 : 0), -h * 0.36 - 5 + i * 22, w * (0.55 + (i % 3) * 0.12), 9, 4); ctx.fill(); }
    ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-w * 0.3, h * 0.3); ctx.quadraticCurveTo(0, -h * 0.1, w * 0.3, h * 0.32); ctx.stroke();
    ctx.restore();
    ctx.save();
    O.roundRect(ctx, x, y, w, h, 14); ctx.clip();
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(15,23,42,0)'); g.addColorStop(1, 'rgba(15,23,42,0.35)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function renderOpening(ctx, W, H, t) {
    F.drawBg(ctx, W, H);
    const zoom = 1 + 0.03 * easeInOut(subP(t, 0, DURATION));
    ctx.save();
    ctx.translate(W / 2, H * 0.45); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H * 0.45);

    const inP = easeOutCubic(subP(t, 0, 0.25));
    const outP = easeInOut(subP(t, T.out0, T.out1));
    ctx.globalAlpha = inP * (1 - outP);
    const os = 1 - 0.06 * outP;
    ctx.translate(W / 2, H * 0.45); ctx.scale(os, os); ctx.translate(-W / 2, -H * 0.45);
    const { x: wx, w: ww, h: wh } = WIN;
    const wy = WIN.y + (1 - inP) * 30;

    // 창
    O.drawShadow(ctx, wx, wy, ww, wh, 30, 0.16);
    O.roundRect(ctx, wx, wy, ww, wh, 30);
    ctx.fillStyle = '#eef3f9'; ctx.fill();
    ctx.save();
    O.roundRect(ctx, wx, wy, ww, wh, 30); ctx.clip();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(wx, wy, ww, HEAD_H);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(wx, wy + HEAD_H); ctx.lineTo(wx + ww, wy + HEAD_H); ctx.stroke();
    ctx.fillStyle = '#c7d2fe'; ctx.beginPath(); ctx.arc(wx + 52, wy + HEAD_H / 2, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3730a3'; ctx.font = SANS(800, 18); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('김', wx + 52, wy + HEAD_H / 2 + 1);
    ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = SANS(800, 21);
    ctx.fillText('김OO 학생', wx + 88, wy + 34);
    ctx.fillStyle = '#64748b'; ctx.font = SANS(600, 15);
    ctx.fillText('1:1 질문방', wx + 88, wy + 60);

    // 본문 (스크롤)
    const by = wy + HEAD_H;
    ctx.beginPath(); ctx.rect(wx, by, ww, wh - HEAD_H); ctx.clip();
    const L = wx + 34, R = wx + ww - 34;

    // ---- 예전 방식 ----
    ctx.save();
    withPop(ctx, pop(t, T.photo), L, by + 30, () => {
      bubble(ctx, L, by + 26, 300, 232, 'L');
      drawBlurPhoto(ctx, L + 10, by + 36, 280, 212);
    });
    withPop(ctx, pop(t, T.text), L, by + 276, () => {
      ctx.font = SANS(700, 21);
      const tx = '쌤 17번 어디서 틀린 건지 모르겠어요 ㅠ';
      const tw = ctx.measureText(tx).width;
      bubble(ctx, L, by + 272, tw + 40, 56, 'L');
      ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(tx, L + 20, by + 301);
    });
    if (t > T.dots0 && t < T.reply) {
      withPop(ctx, pop(t, T.dots0), R, by + 348, () => {
        bubble(ctx, R - 110, by + 346, 110, 54, 'R');
        for (let i = 0; i < 3; i++) {
          const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 9 - i * 0.8));
          ctx.fillStyle = `rgba(30,64,175,${a.toFixed(3)})`;
          ctx.beginPath(); ctx.arc(R - 77 + i * 22, by + 373, 6, 0, Math.PI * 2); ctx.fill();
        }
      });
    }
    withPop(ctx, pop(t, T.reply), R, by + 348, () => {
      const lines = ["f'(x) = 4x²(x+1) 이니까 x = 0 에서는", 'x² 때문에 부호가 안 바뀌어서 극값이', '아니고... 그러니까 표를 그려 보면', "x < −1 에서는 f'(x) < 0 이고, −1 < x < 0", "에서는 f'(x) > 0 이고, x > 0 에서도..."];
      ctx.font = SANS(600, 20);
      const bw = Math.max(...lines.map((s) => ctx.measureText(s).width)) + 44;
      const typed = clamp((t - T.reply) / (T.type1 - T.reply), 0, 1) * lines.length;
      const vis = Math.min(lines.length, Math.floor(typed) + 1);
      bubble(ctx, R - bw, by + 346, bw, 34 + vis * 30, 'R');
      ctx.fillStyle = '#1e3a8a'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const shown = Math.floor(typed * 40);
      lines.forEach((s, i) => {
        const n = clamp(shown - i * 40, 0, s.length);
        ctx.fillText(s.slice(0, n), R - bw + 22, by + 378 + i * 30);
      });
    });
    ctx.restore();


    ctx.restore();

    // 예전 방식 꼬리표 2개 (창 바깥 · 말풍선 옆에 하나씩 천천히 → 빨간 취소선)
    const painOut = 1;
    const strikeP = subP(t, T.strike, T.strike + 0.3);
    drawPain(ctx, wx - 190, by + 142, '흐릿한 사진', subP(t, T.painPhoto, T.painPhoto + 0.3) * painOut, strikeP, wx + 34, by + 142);
    drawPain(ctx, wx + ww + 200, by + 440, '길어지는 타자 설명', subP(t, T.painReply, T.painReply + 0.3) * painOut, strikeP, wx + ww - 34, by + 440);

    ctx.restore();
    if (t < T.cap2) O.drawCaption(ctx, W, H, t, CAPTION_1);
    else O.drawCaption(ctx, W, H, t - T.cap2 + 0.12, CAPTION_2);
  }

  global.GraphlyFbOpening = { DURATION, CAPTION, renderOpening };
})(typeof window !== 'undefined' ? window : globalThis);
