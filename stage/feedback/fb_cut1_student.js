// Graphly 4번 서브링크 [1대1첨삭] — 컷1: 학생 휴대폰 (약 4.4s)
// 링크 열기 → [편집하기] → '문제만 가져오기' → 막힌 풀이를 직접 필기 + 음성 질문 녹음
// 실제 앱 동선: 스마트 뷰어 ✏️ 편집하기 → 편집 데이터 가져오기 모달(문제와 필기 / 문제만)
// 의존: fb_common.js

(function (global) {
  'use strict';

  const F = global.GraphlyFb;
  const { O, clamp, lerp, subP, easeInOut, easeOutCubic, BLUE, INK, SANS } = F;

  const DURATION = 4.4;
  const CAPTION = { small: '학생은 가입 · 설치 없이 링크에서 바로', big: '막힌 곳에 직접 쓰고', accent: '직접' };

  const PHONE = { cx: 760, cy: 470 };
  const T = { tapEdit: 0.55, sheet: 0.66, tapOpt: 0.98, editor: 1.16, w0: 1.4, w1: 2.75, q0: 2.78, q1: 3.02, rec: 2.86, voice: 3.06 };

  function phoneViewer(ctx, sx, sy, sw, sh) {
    ctx.fillStyle = '#141820'; ctx.fillRect(sx, sy, sw, sh);
    F.phoneHeader(ctx, sx, sy, sw, '00수학학원 · 주간 테스트', true);
    O.roundRect(ctx, sx + sw - 82, sy + 62, 62, 28, 999);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    ctx.fillStyle = '#e2e8f0'; ctx.font = SANS(800, 13); ctx.textAlign = 'center';
    ctx.fillText('17 / 25', sx + sw - 51, sy + 76.5);
    const cx = sx + 14, cy = sy + 104, cw = sw - 28;
    O.roundRect(ctx, cx, cy, cw, 466, 20);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    F.placeNote(ctx, cx + 10, cy + 10, cw - 20, { paper: false });
    const by = cy + 404, bw = (cw - 30) / 2;
    O.roundRect(ctx, cx + 10, by, bw, 46, 13);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#334155'; ctx.font = SANS(800, 15); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('▶  해설 보기', cx + 10 + bw / 2, by + 24);
    const ex = cx + 20 + bw;
    O.roundRect(ctx, ex, by, bw, 46, 13);
    ctx.fillStyle = BLUE; ctx.fill();
    F.drawPencil(ctx, ex + 30, by + 23, 1.05, '#ffffff');
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
    ctx.fillText('편집하기', ex + 46, by + 24);
    ctx.fillStyle = 'rgba(203,213,225,0.75)'; ctx.font = SANS(600, 12.5); ctx.textAlign = 'center';
    ctx.fillText('좌우로 넘겨 보기  ·  편집하기로 직접 풀기', sx + sw / 2, cy + 500);
    return { edit: { x: ex + bw / 2, y: by + 23 } };
  }

  function importSheet(ctx, sx, sy, sw, sh, p, sel) {
    if (p <= 0) return null;
    ctx.fillStyle = `rgba(2,6,23,${(0.55 * p).toFixed(3)})`; ctx.fillRect(sx, sy, sw, sh);
    const hh = 318, y = sy + sh - hh * easeOutCubic(p);
    O.roundRect(ctx, sx, y, sw, hh + 40, 28);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.fillStyle = '#cbd5e1'; O.roundRect(ctx, sx + sw / 2 - 22, y + 10, 44, 5, 3); ctx.fill();
    ctx.fillStyle = INK; ctx.font = SANS(800, 17); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    F.drawPencil(ctx, sx + 30, y + 44, 1, INK);
    ctx.fillText('편집 데이터 가져오기', sx + 46, y + 45);
    const opts = [
      { a: '문제와 필기 가져오기', b: '기존 풀이와 그래프까지 함께' },
      { a: '문제만 가져오기', b: '빈 풀이칸에 내가 직접 풀기' }
    ];
    let hit = null;
    opts.forEach((o, i) => {
      const ox = sx + 16, oy = y + 76 + i * 88, ow = sw - 32, oh = 76;
      const on = i === 1 && sel > 0;
      O.roundRect(ctx, ox, oy, ow, oh, 16);
      ctx.fillStyle = on ? '#eff6ff' : '#f8fafc'; ctx.fill();
      ctx.strokeStyle = on ? BLUE : '#e2e8f0'; ctx.lineWidth = on ? 2.4 : 1.2; ctx.stroke();
      ctx.fillStyle = on ? '#1d4ed8' : INK; ctx.font = SANS(800, 16); ctx.textAlign = 'left';
      ctx.fillText(o.a, ox + 18, oy + 28);
      ctx.fillStyle = '#64748b'; ctx.font = SANS(600, 13);
      ctx.fillText(o.b, ox + 18, oy + 52);
      if (i === 1) hit = { x: ox + ow - 50, y: oy + oh / 2 };
    });
    return hit;
  }

  function renderCut1(ctx, W, H, t) {
    F.drawBg(ctx, W, H);

    const zoomP = easeInOut(subP(t, T.editor, T.editor + 0.4));
    const z = 1 + 0.6 * zoomP;
    const fx = PHONE.cx, fy = 380; // 컷2 시작 상태 = 폰 중심 (760, 524) · 배율 1.6
    ctx.save();
    ctx.translate(fx, fy); ctx.scale(z, z); ctx.translate(-fx, -fy);

    const inP = easeOutCubic(subP(t, 0, 0.3));
    const pcx = lerp(-300, PHONE.cx, inP);
    let tapPos = null, optPos = null, sharePos = null;
    F.drawPhone(ctx, pcx, PHONE.cy, 1, (c, sx, sy, sw, sh) => {
      if (t < T.editor) {
        const r = phoneViewer(c, sx, sy, sw, sh);
        tapPos = r.edit;
        optPos = importSheet(c, sx, sy, sw, sh, subP(t, T.sheet, T.sheet + 0.22), t >= T.tapOpt ? 1 : 0);
        F.drawTap(c, tapPos.x, tapPos.y, t, T.tapEdit);
        if (optPos) F.drawTap(c, optPos.x, optPos.y, t, T.tapOpt);
        if (t > T.editor - 0.08) {
          c.fillStyle = `rgba(255,255,255,${subP(t, T.editor - 0.08, T.editor).toFixed(3)})`;
          c.fillRect(sx, sy, sw, sh);
        }
      } else {
        const r = F.phoneEditor(c, sx, sy, sw, sh, {
          student: easeInOut(subP(t, T.w0, T.w1)),
          q: subP(t, T.q0, T.q1),
          nib: 'dot'
        });
        sharePos = r.share;
        F.drawRecPill(c, sx + sw / 2, sy + 470, 250, '녹음 중  0:07', t, subP(t, T.rec, T.rec + 0.2));
      }
    });

    ctx.restore();

    // 칩: 학생 휴대폰 (줌 시작 전까지만)
    O.drawChip(ctx, PHONE.cx + 330, 140, '학생 휴대폰', subP(t, 0.15, 0.4) * (1 - subP(t, T.editor, T.editor + 0.2)), false);

    // 화면 밖 설명 (줌 영향 X)
    const optChip = subP(t, T.tapOpt, T.tapOpt + 0.25) * (1 - subP(t, T.editor + 0.2, T.editor + 0.4));
    O.drawChip(ctx, 1290, 560, '문제만 가져오기', optChip, true);
    const solveChip = subP(t, T.w0 + 0.2, T.w0 + 0.45);
    O.drawChip(ctx, 1300, 330, '내 풀이를 그대로', solveChip, true);
    F.drawSpeech(ctx, 1330, 560, 'x = 0 도 극대 맞나요?', subP(t, T.voice, T.voice + 0.26), BLUE, 'left');

    O.drawCaption(ctx, W, H, t, CAPTION);
  }

  global.GraphlyFbCut1 = { DURATION, CAPTION, renderCut1 };
})(typeof window !== 'undefined' ? window : globalThis);
