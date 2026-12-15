// Graphly 3번 서브링크 [QR프린트] — 컷4 (v2): 선생님 화면 단독 · 수정할 페이지만 재녹화 → 덮어쓰기 (약 3.9s)
// 자막 2박자: "수정할 페이지만 다시 녹화" → "덮어쓰면 같은 QR로 바로 반영"
// 임팩트: 슬라이드 목록 17번 카드 교체(구 카드 퇴장 · 새 카드 착지) + 'QR 그대로' 스탬프 쾅
// 의존: opening.js

(function (global) {
  'use strict';

  const STRETCH = 1.4; // 컷4만 1.4배 느리게 (시선 정리 시간 확보)
  const DURATION = 2.85 * STRETCH; // 스탬프 착지(내부 2.25s) 후 약 0.6s만 머물고 종료

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeInOut = (t) => { const x = clamp(t, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => { const x = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  const CAPTION_1 = { small: '', big: '17번만 다시 녹화', accent: '17번만' };
  const CAPTION_2 = { small: '', big: '덮어쓰면 끝', accent: '덮어쓰면' };
  const CAPTION = CAPTION_1;

  const OLD_ANS = '∴ 극솟값  2';
  const NEW_ANS = '∴ 극솟값  8/3  ✓';

  const T = {
    mistake: 0.2,
    clickRec: 0.5,
    recStart: 0.58,
    recEnd: 1.3,
    clickSave: 1.44,
    cap2: 1.5,
    swapOut: 1.5,
    swapIn: 1.62,
    stamp: 1.82
  };

  // 앱 창 (판서 화면): 720x446 기준 좌표를 1.32배로 확대 배치
  const SCR = { x: 118, y: 74, w: 720, h: 446, k: 1.32 };
  // 슬라이드 목록 패널
  const TRAY = { x: 1110, y: 74, w: 690, h: 630 };

  function drawBg(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8'); bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }

  function drawQuartic(ctx, O, gx, gy, gw, gh, cp, showMin, lw) {
    O.roundRect(ctx, gx, gy, gw, gh, 10);
    ctx.fillStyle = '#f8fafc'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke();
    const ox = gx + gw * 0.56, oy = gy + gh * 0.36;
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(gx + 6, oy); ctx.lineTo(gx + gw - 6, oy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ox, gy + 6); ctx.lineTo(ox, gy + gh - 6); ctx.stroke();
    const f = (u) => u * u * u * u + (4 / 3) * u * u * u;
    ctx.save();
    O.roundRect(ctx, gx, gy, gw, gh, 10); ctx.clip();
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = lw || 2.8; ctx.lineCap = 'round';
    ctx.beginPath();
    const N = 80, nDraw = Math.floor(N * cp);
    for (let i = 0; i <= nDraw; i++) {
      const u = -1.75 + (2.35 * i) / N;
      const px = ox + u * (gw * 0.26), py = oy - f(u) * (gh * 0.3);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    if (nDraw > 0) ctx.stroke();
    if (showMin) {
      const mx = ox - gw * 0.26, my = oy - f(-1) * (gh * 0.3);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.arc(mx, my, Math.max(2.5, (lw || 2.8) * 1.8), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawMistakeTag(ctx, O, x, y, p, fontPx) {
    if (p <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    const s = easeOutBack(p);
    ctx.scale(s, s);
    ctx.font = `800 ${fontPx}px Pretendard, sans-serif`;
    const lw = ctx.measureText('계산 실수!').width + fontPx * 1.4;
    const lh = fontPx * 2;
    O.roundRect(ctx, 0, -lh / 2, lw, lh, fontPx * 0.6);
    ctx.fillStyle = '#f97316'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('계산 실수!', fontPx * 0.7, 1);
    ctx.restore();
  }

  function drawArrowCursor(ctx, x, y, down) {
    ctx.save();
    ctx.translate(x, y);
    const s = down ? 1.0 : 1.12;
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(15,23,42,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    const p = new Path2D('M4.2 2.8L21.6 11.9C22.5 12.35 22.4 13.68 21.42 13.98L13.9 16.25L10.45 23.15C10.01 24.03 8.72 23.92 8.43 22.98L3.02 4.18C2.77 3.31 3.4 2.38 4.2 2.8Z');
    ctx.fillStyle = '#0f172a'; ctx.fill(p);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(p);
    ctx.restore();
  }

  // ---------- 판서 화면 (720x446 로컬 좌표) ----------
  function drawScreen(ctx, O, t) {
    const sw = SCR.w, sh = SCR.h;
    O.drawShadow(ctx, -10, -44, sw + 20, sh + 54, 20, 0.14);
    O.roundRect(ctx, -10, -44, sw + 20, sh + 54, 20);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2; ctx.stroke();
    // 창 상단바
    ['#f87171', '#fbbf24', '#34d399'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(14 + i * 18, -22, 5.5, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = '#475569'; ctx.font = '800 13px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Graphly  ·  주간 테스트 해설노트', sw / 2, -22);
    ctx.strokeStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(-10, -2); ctx.lineTo(sw + 10, -2); ctx.stroke();

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, sw, sh); ctx.clip();

    // 문제 카드 + 내비
    O.roundRect(ctx, 20, 14, sw - 200, 84, 12);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2; ctx.stroke();
    O.roundRect(ctx, 34, 26, 70, 24, 7);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    ctx.fillStyle = '#1d4ed8'; ctx.font = '800 12.5px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('문제 17', 69, 38.5);
    ctx.fillStyle = '#0f172a'; ctx.font = '600 15px "Noto Serif KR", Pretendard, serif'; ctx.textAlign = 'left';
    ctx.fillText("f'(x) = 4(x + 1)x²,  f(0) = 3 일 때,  f(x) 의 극솟값은?", 34, 76);
    O.roundRect(ctx, sw - 162, 18, 140, 38, 10);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.stroke();
    ctx.fillStyle = '#0f172a'; ctx.font = '800 15px Pretendard, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('‹   17 / 25   ›', sw - 92, 37.5);

    const recording = t >= T.recStart && t < T.recEnd + 0.08;
    const isNew = t >= T.recStart;
    const wp = isNew ? subP(t, T.recStart, T.recEnd) : 1;

    drawQuartic(ctx, O, sw - 300, 120, 270, 200, isNew ? subP(wp, 0, 0.4) : 1, isNew ? wp > 0.4 : true);

    const hx = 34, hy = 146;
    const l1 = isNew ? subP(wp, 0.05, 0.45) : 1;
    ctx.save();
    ctx.beginPath(); ctx.rect(hx - 4, hy - 22, 380 * l1, 44); ctx.clip();
    ctx.fillStyle = '#1e3a8a'; ctx.font = '700 25px "Gaegu", cursive, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('f(x) = x⁴ + (4/3)x³ + 3', hx, hy);
    ctx.restore();
    const l2 = isNew ? subP(wp, 0.35, 0.7) : 1;
    ctx.save();
    ctx.beginPath(); ctx.rect(hx - 4, hy + 34, 380 * l2, 44); ctx.clip();
    ctx.fillStyle = '#0f172a'; ctx.font = '700 25px "Gaegu", cursive, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(isNew ? 'f(-1) = 1 - 4/3 + 3' : 'f(-1) = f(0) - 1', hx, hy + 56);
    ctx.restore();

    const ansP = isNew ? subP(wp, 0.68, 1) : 1;
    if (ansP > 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(hx - 4, hy + 90, 420 * ansP, 60); ctx.clip();
      ctx.fillStyle = '#dc2626'; ctx.font = '700 30px "Gaegu", cursive, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(isNew ? NEW_ANS : OLD_ANS, hx, hy + 118);
      ctx.restore();
    }
    if (!isNew) {
      ctx.font = '700 30px "Gaegu", cursive, sans-serif';
      const tw = ctx.measureText(OLD_ANS).width;
      drawMistakeTag(ctx, O, hx + tw + 16, hy + 118, subP(t, T.mistake, T.mistake + 0.2), 14);
    }

    if (recording && wp < 1) {
      let px, py;
      if (wp < 0.4) { px = hx + 380 * l1; py = hy; }
      else if (wp < 0.7) { px = hx + 380 * l2; py = hy + 56; }
      else { px = hx + 300 * ansP; py = hy + 118; }
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
    }

    // 하단 버튼
    const btnY = sh - 66, btnW = 206, btnH = 46;
    const recBtn = { x: 34, y: btnY, w: btnW, h: btnH };
    const saveBtn = { x: sw - btnW - 30, y: btnY, w: btnW, h: btnH };
    if (recording) {
      const blink = 0.5 + 0.5 * Math.sin(t * 16);
      O.roundRect(ctx, recBtn.x, recBtn.y, btnW, btnH, 12);
      ctx.fillStyle = '#0f172a'; ctx.fill();
      ctx.fillStyle = `rgba(239,68,68,${(0.5 + 0.5 * blink).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(recBtn.x + 26, recBtn.y + btnH / 2, 7, 0, Math.PI * 2); ctx.fill();
      const sec = Math.floor(lerp(0, 52, wp));
      ctx.fillStyle = '#ffffff'; ctx.font = '800 16px Pretendard, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(`REC  0:${String(sec).padStart(2, '0')}  · 17번만`, recBtn.x + 42, recBtn.y + btnH / 2 + 1);
    } else {
      O.roundRect(ctx, recBtn.x, recBtn.y, btnW, btnH, 12);
      ctx.fillStyle = '#fef2f2'; ctx.fill();
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#dc2626'; ctx.font = '800 16px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('●  이 페이지만 다시 녹화', recBtn.x + btnW / 2, recBtn.y + btnH / 2 + 1);
    }
    if (t >= T.recEnd) {
      const sp = easeOutBack(subP(t, T.recEnd, T.recEnd + 0.12));
      const done = t >= T.clickSave + 0.06;
      ctx.save();
      ctx.translate(saveBtn.x + btnW / 2, saveBtn.y + btnH / 2); ctx.scale(sp, sp);
      O.roundRect(ctx, -btnW / 2, -btnH / 2, btnW, btnH, 12);
      ctx.fillStyle = done ? '#16a34a' : '#2563eb'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 16px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(done ? '✓ 덮어쓰기 완료' : '덮어쓰기 저장', 0, 1);
      ctx.restore();
    }
    ctx.restore();

    // 커서 + 클릭 리플
    if (t < T.clickSave + 0.3) {
      const rc = { x: recBtn.x + btnW / 2 + 8, y: recBtn.y + btnH / 2 + 6 };
      const sc = { x: saveBtn.x + btnW / 2 + 8, y: saveBtn.y + btnH / 2 + 6 };
      let px, py;
      if (t < T.recStart) {
        const k = easeInOut(subP(t, 0.12, T.clickRec - 0.04));
        px = lerp(sw * 0.55, rc.x, k); py = lerp(sh * 0.45, rc.y, k);
      } else {
        const k = easeInOut(subP(t, T.recEnd, T.clickSave - 0.04));
        px = lerp(rc.x, sc.x, k); py = lerp(rc.y + 30, sc.y, k);
      }
      if (!(t >= T.recStart && t < T.recEnd)) {
        const down = Math.abs(t - T.clickRec) < 0.06 || Math.abs(t - T.clickSave) < 0.06;
        drawArrowCursor(ctx, px, py, down);
      }
      [[T.clickRec, recBtn], [T.clickSave, saveBtn]].forEach(([tc, b]) => {
        const rp = subP(t, tc, tc + 0.35);
        if (rp > 0 && rp < 1) {
          ctx.strokeStyle = `rgba(37,99,235,${(1 - rp).toFixed(3)})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(b.x + btnW / 2, b.y + btnH / 2, 12 + rp * 34, 0, Math.PI * 2); ctx.stroke();
        }
      });
    }
  }

  // ---------- 슬라이드 목록 (오른쪽 패널) ----------
  function drawMiniThumb(ctx, O, x, y, w, h, num, isNew, mistakeP) {
    O.roundRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1; ctx.stroke();
    // 문제 줄
    ctx.fillStyle = '#cbd5e1';
    O.roundRect(ctx, x + 8, y + 9, w * 0.62, 4, 2); ctx.fill();
    O.roundRect(ctx, x + 8, y + 17, w * 0.48, 4, 2); ctx.fill();
    // 판서 줄
    ctx.fillStyle = num === 17 ? '#1e3a8a' : '#94a3b8';
    O.roundRect(ctx, x + 8, y + 32, w * 0.4, 3.5, 2); ctx.fill();
    O.roundRect(ctx, x + 8, y + 42, w * 0.34, 3.5, 2); ctx.fill();
    ctx.fillStyle = num === 17 ? (isNew ? '#dc2626' : '#dc2626') : '#fca5a5';
    O.roundRect(ctx, x + 8, y + 53, w * (isNew ? 0.36 : 0.22), 4, 2); ctx.fill();
    // 그래프
    if (num === 17) drawQuartic(ctx, O, x + w * 0.56, y + 26, w * 0.38, h - 34, 1, true, 1.6);
    else {
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const xx = x + w * 0.58 + u * w * 0.34, yy = y + h * 0.62 - Math.sin(u * Math.PI * 2 + num) * h * 0.2;
        if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    if (mistakeP > 0) drawMistakeTag(ctx, O, x + 6, y + h - 4, mistakeP, 10);
  }

  function drawTray(ctx, O, t) {
    const { x, y, w, h } = TRAY;
    O.drawShadow(ctx, x, y - 44, w, h + 44, 22, 0.14);
    O.roundRect(ctx, x, y - 44, w, h + 44, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2; ctx.stroke();

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a'; ctx.font = '900 21px Pretendard, sans-serif';
    ctx.fillText('문항별 슬라이드', x + 26, y - 12);
    O.roundRect(ctx, x + 196, y - 27, 46, 30, 999);
    ctx.fillStyle = '#2563eb'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 16px Pretendard, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('25', x + 219, y - 11.5);

    const swapped = t >= T.swapIn;
    const rows = [15, 16, 17, 18, 19];
    const rowH = 100, gap = 12, top = y + 22;
    const dim = subP(t, T.swapOut, T.swapOut + 0.25) * (1 - subP(t, T.stamp + 0.9, T.stamp + 1.3));
    rows.forEach((num, i) => {
      const ry = top + i * (rowH + gap);
      const rx = x + 20, rw = w - 40;
      const is17 = num === 17;
      ctx.save();
      if (!is17) ctx.globalAlpha = 1 - 0.45 * dim;

      if (is17) {
        // 구 카드: 오른쪽으로 밀려나며 사라짐
        const outP = easeInOut(subP(t, T.swapOut, T.swapOut + 0.2));
        if (outP < 1) {
          ctx.save();
          ctx.globalAlpha = 1 - outP;
          ctx.translate(outP * 260, 0);
          drawRow(ctx, O, rx, ry, rw, rowH, num, false, subP(t, T.mistake, T.mistake + 0.2), t);
          ctx.restore();
        }
        // 새 카드: 위에서 떨어지며 착지
        if (swapped) {
          const inP = subP(t, T.swapIn, T.swapIn + 0.28);
          const yo = (1 - easeOutBack(inP)) * -70;
          ctx.save();
          ctx.globalAlpha = clamp(inP * 2.5, 0, 1);
          ctx.translate(0, yo);
          drawRow(ctx, O, rx, ry, rw, rowH, num, true, 0, t);
          ctx.restore();
          // 착지 광택
          const glow = subP(t, T.swapIn + 0.2, T.swapIn + 0.8);
          if (glow > 0 && glow < 1) {
            ctx.save();
            O.roundRect(ctx, rx - 6 * glow, ry - 6 * glow, rw + 12 * glow, rowH + 12 * glow, 18);
            ctx.strokeStyle = `rgba(34,197,94,${(1 - glow).toFixed(3)})`; ctx.lineWidth = 4; ctx.stroke();
            ctx.restore();
          }
        }
      } else {
        drawRow(ctx, O, rx, ry, rw, rowH, num, false, 0, t);
      }
      ctx.restore();
    });

    // 나머지 문항 안내
    const np = 0;
    if (np > 0) {
      ctx.save();
      ctx.globalAlpha = np;
      ctx.fillStyle = '#64748b'; ctx.font = '700 16px Pretendard, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('나머지 24문항은 그대로', x + w / 2, y + h - 18);
      ctx.restore();
    }
  }

  function drawRow(ctx, O, rx, ry, rw, rh, num, isNew, mistakeP, t) {
    const is17 = num === 17;
    O.roundRect(ctx, rx, ry, rw, rh, 14);
    ctx.fillStyle = is17 ? (isNew ? '#f0fdf4' : '#eff6ff') : '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = is17 ? (isNew ? '#22c55e' : '#60a5fa') : '#e2e8f0';
    ctx.lineWidth = is17 ? 2.4 : 1.2; ctx.stroke();

    drawMiniThumb(ctx, O, rx + 12, ry + 12, 150, rh - 24, num, isNew, is17 && !isNew ? mistakeP : 0);

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a'; ctx.font = '800 19px Pretendard, sans-serif';
    ctx.fillText(`슬라이드 ${num}`, rx + 182, ry + 32);
    // 배지
    const badge = (label, bx, bg, fg) => {
      ctx.font = '800 13.5px Pretendard, sans-serif';
      const bw = ctx.measureText(label).width + 22;
      O.roundRect(ctx, bx, ry + 54, bw, 28, 999);
      ctx.fillStyle = bg; ctx.fill();
      ctx.fillStyle = fg; ctx.fillText(label, bx + 11, ry + 68.5);
      return bw;
    };
    let bx = rx + 182;
    bx += badge('판서 노트 ✓', bx, '#e0e7ff', '#3730a3') + 8;
    if (is17 && isNew) badge('새 해설 영상 ✓', bx, '#16a34a', '#ffffff');
    else badge('해설 영상 ✓', bx, '#dcfce7', '#15803d');

    if (is17 && isNew) {
      ctx.fillStyle = '#15803d'; ctx.font = '800 14px Pretendard, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText('방금 교체', rx + rw - 18, ry + 32);
    }
  }

  // ---------- 스탬프 ----------
  function drawStamp(ctx, O, W, t) {
    const p = subP(t, T.stamp, T.stamp + 0.22);
    if (p <= 0) return;
    const s = lerp(1.8, 1, easeOutCubic(p));
    const a = clamp(p * 3, 0, 1);
    const cx = SCR.x + (SCR.w * SCR.k) / 2, cy = 470;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(cx, cy);
    ctx.rotate(-0.035);
    ctx.scale(s, s);
    const w = 760, h = 112;
    O.drawShadow(ctx, -w / 2, -h / 2, w, h, 26, 0.28);
    O.roundRect(ctx, -w / 2, -h / 2, w, h, 26);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#16a34a'; ctx.lineWidth = 5; ctx.stroke();
    // QR + 자물쇠
    O.drawQR(ctx, -w / 2 + 26, -38, 76);
    O.roundRect(ctx, -w / 2 + 80, 8, 34, 34, 999);
    ctx.fillStyle = '#16a34a'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 20px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✓', -w / 2 + 97, 26);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a'; ctx.font = '900 40px Pretendard, sans-serif';
    ctx.fillText('QR 그대로,', -w / 2 + 134, 10);
    ctx.font = '900 40px Pretendard, sans-serif';
    const w1 = ctx.measureText('QR 그대로, ').width;
    ctx.fillStyle = '#16a34a';
    ctx.fillText('17번만 새 영상', -w / 2 + 134 + w1, 10);
    ctx.restore();
  }

  function renderCut4(ctx, W, H, tReal) {
    const O = global.GraphlyQrOpening;
    const t = tReal / STRETCH;
    drawBg(ctx, W, H);

    // 스탬프 착지 순간 미세 흔들림
    const shk = subP(t, T.stamp + 0.18, T.stamp + 0.42);
    const shake = shk > 0 && shk < 1 ? Math.sin(shk * Math.PI * 6) * (1 - shk) * 6 : 0;

    const inP = easeOutCubic(subP(t, 0, 0.22));
    ctx.save();
    ctx.translate(shake, 0);
    ctx.globalAlpha = inP;

    ctx.save();
    ctx.translate(SCR.x, SCR.y + 44 * SCR.k);
    ctx.scale(SCR.k, SCR.k);
    drawScreen(ctx, O, t);
    ctx.restore();

    ctx.save();
    ctx.translate(0, 44);
    drawTray(ctx, O, t);
    ctx.restore();

    ctx.restore();

    drawStamp(ctx, O, W, t);

    // 자막 2박자
    if (t < T.cap2) O.drawCaption(ctx, W, H, tReal, CAPTION_1);
    else O.drawCaption(ctx, W, H, (t - T.cap2) * STRETCH + 0.1, CAPTION_2);
  }

  global.GraphlyQrCut4 = { DURATION, CAPTION, renderCut4 };
})(typeof window !== 'undefined' ? window : globalThis);
