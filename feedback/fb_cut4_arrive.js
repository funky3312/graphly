// Graphly 4번 서브링크 [1대1첨삭] — 컷4: 첨삭 도착 (약 4.1s)
// 선생님 [링크 공유] → 링크 카드가 학생 휴대폰으로 되돌아옴 → 탭 → 필기+음성 첨삭 재생 → "아!"
// 의존: fb_common.js, fb_cut2_send.js, fb_cut3_teacher.js

(function (global) {
  'use strict';

  const F = global.GraphlyFb;
  const C2 = global.GraphlyFbCut2;
  const C3 = global.GraphlyFbCut3;
  const { O, clamp, lerp, subP, easeInOut, easeOutCubic, easeOutBack, BLUE, RED, INK, SANS } = F;

  const DURATION = 4.1;
  const CAPTION = { small: '', big: '설명까지 그대로 도착', accent: '그대로' };

  const T = { shrink0: 0, shrink1: 0.4, tapShare: 0.5, fly0: 0.62, fly1: 1.42, msg: 1.3, tapCard: 1.78, play: 1.92, center0: 1.85, center1: 2.3, rep0: 2.0, rep1: 3.45, aha: 3.1 };
  const CARD_S = 0.98;

  const FULL = { student: 1, q: 1, check: 1, circle: 1, strike: 1, t1: 1, chart: 1, t2: 1 };

  function replaySt(pp) {
    const seg = (a, b) => subP(pp, a, b);
    return { student: 1, q: 1, check: seg(0, 0.08), circle: seg(0.08, 0.25), strike: seg(0.25, 0.32), t1: seg(0.32, 0.55), chart: seg(0.55, 0.8), t2: seg(0.8, 1), nib: pp > 0 && pp < 1 ? 'dot' : null };
  }

  function phoneChat(ctx, sx, sy, sw, sh, t) {
    ctx.fillStyle = '#eef3f9'; ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(sx, sy, sw, 104);
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(sx, sy + 104); ctx.lineTo(sx + sw, sy + 104); ctx.stroke();
    ctx.fillStyle = '#fecaca'; ctx.beginPath(); ctx.arc(sx + 38, sy + 78, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#991b1b'; ctx.font = SANS(800, 14); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('T', sx + 38, sy + 79);
    ctx.fillStyle = INK; ctx.font = SANS(800, 16); ctx.textAlign = 'left';
    ctx.fillText('수학 선생님', sx + 62, sy + 79);
    const L = sx + 16;
    const mp = easeOutBack(subP(t, T.msg, T.msg + 0.24));
    if (mp > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(mp * 1.8, 0, 1);
      ctx.font = SANS(700, 15.5);
      const tx = '17번 첨삭했어! 음성도 같이 들어봐';
      const tw = ctx.measureText(tx).width;
      O.roundRect(ctx, L, sy + 124, tw + 30, 46, 16);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(tx, L + 15, sy + 148);
      ctx.restore();
    }
    const land = { x: L + F.LINK_W * CARD_S / 2, y: sy + 186 + F.LINK_H * CARD_S / 2 };
    if (t >= T.fly1) {
      const lp = easeOutBack(subP(t, T.fly1, T.fly1 + 0.2));
      ctx.save();
      ctx.translate(land.x, land.y); ctx.scale(lerp(1.15, 1, lp), lerp(1.15, 1, lp)); ctx.translate(-land.x, -land.y);
      F.drawLinkCard(ctx, L, sy + 186, 'a', CARD_S);
      ctx.restore();
    }
    return { land };
  }

  function phonePlayback(ctx, sx, sy, sw, sh, t) {
    ctx.fillStyle = '#141820'; ctx.fillRect(sx, sy, sw, sh);
    F.phoneHeader(ctx, sx, sy, sw, '17번 첨삭  ·  수학 선생님', true);
    const cx = sx + 14, cy = sy + 100, cw = sw - 28;
    O.roundRect(ctx, cx, cy, cw, 396, 20);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    const pp = subP(t, T.rep0, T.rep1);
    F.placeNote(ctx, cx + 10, cy + 10, cw - 20, replaySt(pp));
    // 재생 바
    const by = cy + 420;
    O.roundRect(ctx, cx, by, cw, 128, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(cx + 38, by + 42, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx + 31, by + 33, 5, 18); ctx.fillRect(cx + 40, by + 33, 5, 18);
    ctx.fillStyle = '#e2e8f0'; ctx.font = SANS(800, 14.5); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const sec = Math.floor(pp * 42);
    ctx.fillText(`첨삭 재생 중   0:${String(sec).padStart(2, '0')} / 0:42`, cx + 70, by + 42);
    F.drawWave(ctx, cx + 20, by + 86, cw - 40, 30, t, '#f87171', 22);
    O.roundRect(ctx, cx + 20, by + 112, cw - 40, 5, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
    O.roundRect(ctx, cx + 20, by + 112, (cw - 40) * Math.max(0.02, pp), 5, 3);
    ctx.fillStyle = '#f87171'; ctx.fill();
  }

  function renderCut4(ctx, W, H, t) {
    F.drawBg(ctx, W, H);
    const TAB = C2.TAB, BIG = C3.BIG;

    // 태블릿: 크게 → 오른쪽 원위치 → (재생 시작 후) 오른쪽 밖으로
    const sh = easeInOut(subP(t, T.shrink0, T.shrink1));
    const leave = easeInOut(subP(t, T.center0, T.center1));
    const tcx = lerp(lerp(BIG.cx, TAB.cx, sh), 2400, leave);
    const tcy = lerp(BIG.cy, TAB.cy, sh);
    const tw = lerp(BIG.w, TAB.w, sh), th = lerp(BIG.h, TAB.h, sh);
    let sharePos = null;
    if (leave < 1) {
      F.drawTablet(ctx, tcx, tcy, tw, th, (c, sx, sy, sw, shh) => {
        const k = sw / C3.EW;
        c.save();
        c.translate(sx, sy); c.scale(k, shh / C3.EH);
        C3.teacherEditor(c, 10, FULL, { recP: 0, graphP: 1, labelP: 1 });
        c.restore();
        sharePos = { x: sx + (C3.EW - 18 - 62) * k, y: sy + 26 * (shh / C3.EH) };
        F.drawTap(c, sharePos.x, sharePos.y, t, T.tapShare);
      });
    }

    // 휴대폰: 왼쪽에서 등장 → 재생 시작 시 중앙으로
    const pin = easeOutCubic(subP(t, 0.1, 0.45));
    const pcx = lerp(lerp(-260, 500, pin), 820, leave);
    const ps = lerp(0.95, 1.15, leave);
    const pcy = 470;
    let land = null, cardTap = null;
    F.drawPhone(ctx, pcx, pcy, ps, (c, sx, sy, sw, shh) => {
      if (t < T.play) {
        const r = phoneChat(c, sx, sy, sw, shh, t);
        land = r.land;
        F.drawTap(c, land.x, land.y, t, T.tapCard);
        if (t > T.play - 0.08) {
          c.fillStyle = `rgba(20,24,32,${subP(t, T.play - 0.08, T.play).toFixed(3)})`;
          c.fillRect(sx, sy, sw, shh);
        }
      } else {
        phonePlayback(c, sx, sy, sw, shh, t);
      }
    });

    // 링크 비행 (태블릿 → 휴대폰)
    if (land && sharePos) {
      F.drawFlyingLink(ctx, 'a', TAB.cx - 300, TAB.cy - 190, pcx + land.x * ps, pcy + land.y * ps, subP(t, T.fly0, T.fly1), 170);
    }

    O.drawChip(ctx, 1290, 300, '필기 순서 + 목소리 그대로', subP(t, T.rep0 + 0.15, T.rep0 + 0.4), false);
    F.drawSpeech(ctx, 1300, 560, '아! x = 0 은 극값이 아니구나', subP(t, T.aha, T.aha + 0.26), BLUE, 'left');

    O.drawCaption(ctx, W, H, t, CAPTION);
  }

  global.GraphlyFbCut4 = { DURATION, CAPTION, renderCut4 };
})(typeof window !== 'undefined' ? window : globalThis);
