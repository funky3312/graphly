// Graphly 4번 서브링크 [1대1첨삭] — 컷2: 링크 회신 (약 2.9s)
// 학생 휴대폰 [링크 공유] → 링크 카드가 포물선으로 날아가 선생님 태블릿 메신저에 착지
// 의존: fb_common.js

(function (global) {
  'use strict';

  const F = global.GraphlyFb;
  const { O, clamp, lerp, subP, easeInOut, easeOutCubic, easeOutBack, BLUE, INK, SANS } = F;

  const DURATION = 2.9;
  const CAPTION = { small: '', big: '링크 한 줄로 보내면', accent: '링크 한 줄' };

  const TAB = { cx: 1360, cy: 440, w: 860, h: 580 };
  const T = { tapShare: 0.5, toast: 0.58, fly0: 0.9, fly1: 1.75, msg: 1.6 };
  const CARD_S = 1.25;

  const DONE_NOTE = { student: 1, q: 1 };

  // 선생님 태블릿 메신저 (학생 → 선생님)
  function tabletChat(ctx, sx, sy, sw, sh, t, opt) {
    ctx.fillStyle = '#eef3f9'; ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, sw, 66);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(sx, sy + 66); ctx.lineTo(sx + sw, sy + 66); ctx.stroke();
    ctx.fillStyle = '#c7d2fe'; ctx.beginPath(); ctx.arc(sx + 42, sy + 33, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3730a3'; ctx.font = SANS(800, 16); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('김', sx + 42, sy + 34);
    ctx.fillStyle = INK; ctx.font = SANS(800, 19); ctx.textAlign = 'left';
    ctx.fillText('김OO 학생', sx + 72, sy + 34);
    const L = sx + 30;
    const mp = easeOutBack(subP(t, opt.msgT, opt.msgT + 0.24));
    if (mp > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(mp * 1.8, 0, 1);
      ctx.font = SANS(700, 20);
      const tx = '쌤 17번 x = 0 이 헷갈려요. 풀이 보내요!';
      const tw = ctx.measureText(tx).width;
      O.drawShadow(ctx, L, sy + 92, tw + 40, 54, 18, 0.07);
      O.roundRect(ctx, L, sy + 92, tw + 40, 54, 18);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(tx, L + 20, sy + 120);
      ctx.restore();
    }
    if (opt.cardLanded) {
      const lp = easeOutBack(subP(t, opt.cardT, opt.cardT + 0.2));
      ctx.save();
      const cx = L + F.LINK_W * CARD_S / 2, cy = sy + 166 + F.LINK_H * CARD_S / 2;
      ctx.translate(cx, cy); ctx.scale(lerp(1.15, 1, lp), lerp(1.15, 1, lp)); ctx.translate(-cx, -cy);
      F.drawLinkCard(ctx, L, sy + 166, 'q', CARD_S);
      ctx.restore();
    }
    return { land: { x: L + F.LINK_W * CARD_S / 2, y: sy + 166 + F.LINK_H * CARD_S / 2 } };
  }

  function tabletRect() {
    const x = TAB.cx - TAB.w / 2, y = TAB.cy - TAB.h / 2;
    return { sx: x + 20, sy: y + 22, sw: TAB.w - 40, sh: TAB.h - 44 };
  }

  function renderCut2(ctx, W, H, t) {
    F.drawBg(ctx, W, H);

    // 휴대폰: 컷1 줌 상태(중심 760,524 · 1.6배)에서 왼쪽으로 물러남
    const mv = easeInOut(subP(t, 0, 0.42));
    const pcx = lerp(760, 500, mv), pcy = lerp(524, 470, mv), ps = lerp(1.6, 0.95, mv);
    let share = null, toastY = 0;
    F.drawPhone(ctx, pcx, pcy, ps, (c, sx, sy, sw, sh) => {
      const r = F.phoneEditor(c, sx, sy, sw, sh, DONE_NOTE);
      share = r.share;
      F.drawTap(c, share.x, share.y, t, T.tapShare);
      const tp = subP(t, T.toast, T.toast + 0.18) * (1 - subP(t, 2.3, 2.5));
      if (tp > 0) {
        c.save();
        c.globalAlpha = tp;
        const w = sw - 40, h = 64, x = sx + 20; toastY = sy + sh - 120 + (1 - tp) * 20;
        O.roundRect(c, x, toastY, w, h, 16);
        c.fillStyle = '#0f172a'; c.fill();
        c.fillStyle = '#ffffff'; c.font = SANS(800, 14.5); c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText('링크가 복사되었습니다', x + 18, toastY + 22);
        c.fillStyle = '#93c5fd'; c.font = SANS(700, 13);
        c.fillText(F.Q_URL, x + 18, toastY + 44);
        c.restore();
      }
    });

    // 태블릿 진입
    const tin = easeOutCubic(subP(t, 0.05, 0.42));
    const tcx = lerp(2300, TAB.cx, tin);
    let land = null;
    F.drawTablet(ctx, tcx, TAB.cy, TAB.w, TAB.h, (c, sx, sy, sw, sh) => {
      const r = tabletChat(c, sx, sy, sw, sh, t, { msgT: T.msg, cardLanded: t >= T.fly1, cardT: T.fly1 });
      land = r.land;
    });

    O.drawChip(ctx, TAB.cx, 98, '선생님 태블릿', subP(t, 0.25, 0.5), false);
    O.drawChip(ctx, 500, 64, '학생 휴대폰', subP(t, 0.1, 0.35), false);
    O.drawChip(ctx, 500, 902, '가입 · 설치 없이', subP(t, T.toast + 0.1, T.toast + 0.35), true);

    // 링크 비행
    if (land) {
      const ax = pcx, ay = pcy - 120;
      F.drawFlyingLink(ctx, 'q', ax, ay, land.x, land.y, subP(t, T.fly0, T.fly1), 230);
    }

    O.drawCaption(ctx, W, H, t, CAPTION);
  }

  global.GraphlyFbCut2 = { DURATION, CAPTION, renderCut2, tabletChat, tabletRect, TAB, CARD_S };
})(typeof window !== 'undefined' ? window : globalThis);
