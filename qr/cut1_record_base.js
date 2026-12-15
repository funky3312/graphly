// Graphly Scene 2 Masterpiece Edition (5.35s ~ 11.30s, 5.95s @ 60fps, 1920x1080)
// Crafted with the exact authentic UI, 'Gaegu' real teacher handwriting, highlighter strokes,
// mathematical curves, and #s2OverviewGrid thumbnail cards from intro_slide1_prototype.html!

(function (global) {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const subP = (t, t0, t1) => clamp((t - t0) / Math.max(0.0001, t1 - t0), 0, 1);
  const easeInOut = (t) => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => {
    const x = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };

  function roundRect(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawShadow(ctx, x, y, w, h, r, alpha) {
    const a = alpha == null ? 0.10 : alpha;
    roundRect(ctx, x, y + 8, w, h, r + 2);
    ctx.fillStyle = `rgba(15, 23, 42, ${(a * 0.42).toFixed(3)})`;
    ctx.fill();
    roundRect(ctx, x, y + 2.5, w, h, r);
    ctx.fillStyle = `rgba(15, 23, 42, ${a.toFixed(3)})`;
    ctx.fill();
  }

  function drawClippedReveal(ctx, x, y, maxW, h, prog, fn) {
    if (prog <= 0.005) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, maxW * clamp(prog, 0, 1), h);
    ctx.clip();
    fn();
    ctx.restore();
  }

  const SVG_P = {
    folder: new Path2D('M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'),
    cloud: new Path2D('M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z'),
    fPlus: new Path2D('M13.6 4.6C12 3.6 9.9 4.4 9.4 6.8L7.4 17.2C6.9 19.5 5.2 20.3 3.6 19.4'),
    fullscreen: new Path2D('M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3'),
    exportTray: new Path2D('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'),
    penBody: new Path2D('M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z')
  };

  function drawMiniIcon(ctx, kind, cx, cy, size, color) {
    ctx.save();
    const s = (size || 18) / 24;
    ctx.translate(cx - 12 * s, cy - 12 * s);
    ctx.scale(s, s);
    ctx.strokeStyle = color || '#1e293b';
    ctx.fillStyle = color || '#1e293b';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (kind === 'folder') ctx.stroke(SVG_P.folder);
    else if (kind === 'cloud') ctx.stroke(SVG_P.cloud);
    else if (kind === 'refresh') {
      ctx.beginPath(); ctx.arc(12, 12, 8, 0.3, Math.PI * 1.8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(16, 3); ctx.lineTo(20, 6); ctx.lineTo(16, 9); ctx.stroke();
    } else if (kind === 'fplus') {
      ctx.stroke(SVG_P.fPlus);
      ctx.beginPath();
      ctx.moveTo(5.4, 11.2); ctx.lineTo(12.2, 11.2);
      ctx.moveTo(18.2, 4.5); ctx.lineTo(18.2, 10.1);
      ctx.moveTo(15.4, 7.3); ctx.lineTo(21.0, 7.3);
      ctx.stroke();
    } else if (kind === 'split') {
      ctx.strokeRect(3.5, 4.5, 17, 15);
      ctx.beginPath(); ctx.moveTo(12, 4.5); ctx.lineTo(12, 19.5); ctx.stroke();
    } else if (kind === 'shapes') {
      ctx.strokeRect(3.5, 3.5, 7, 7);
      ctx.beginPath(); ctx.arc(17.5, 7, 3.6, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, 14); ctx.lineTo(11, 20.5); ctx.lineTo(3, 20.5); ctx.closePath(); ctx.stroke();
    } else if (kind === 'fullscreen') ctx.stroke(SVG_P.fullscreen);
    else if (kind === 'book') {
      ctx.beginPath();
      ctx.moveTo(2, 5); ctx.quadraticCurveTo(7, 3, 12, 6); ctx.quadraticCurveTo(17, 3, 22, 5);
      ctx.lineTo(22, 19); ctx.quadraticCurveTo(17, 17, 12, 20); ctx.quadraticCurveTo(7, 17, 2, 19); ctx.closePath();
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12, 6); ctx.lineTo(12, 20); ctx.stroke();
    } else if (kind === 'export') {
      ctx.stroke(SVG_P.exportTray);
      ctx.beginPath(); ctx.moveTo(17, 8); ctx.lineTo(12, 3); ctx.lineTo(7, 8); ctx.moveTo(12, 3); ctx.lineTo(12, 15); ctx.stroke();
    } else if (kind === 'undo') {
      ctx.beginPath(); ctx.moveTo(9, 14); ctx.lineTo(4, 9); ctx.lineTo(9, 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, 9); ctx.lineTo(15, 9); ctx.arc(15, 14, 5, -Math.PI / 2, Math.PI / 2); ctx.lineTo(11, 19); ctx.stroke();
    } else if (kind === 'pen') {
      ctx.stroke(SVG_P.penBody);
    } else if (kind === 'play') {
      ctx.beginPath(); ctx.moveTo(6, 4); ctx.lineTo(20, 12); ctx.lineTo(6, 20); ctx.closePath(); ctx.fill();
    } else if (kind === 'check') {
      ctx.lineWidth = 3.0;
      ctx.beginPath(); ctx.moveTo(20, 6); ctx.lineTo(9, 17); ctx.lineTo(4, 12); ctx.stroke();
    }
    ctx.restore();
  }

  function drawPenCursor(ctx, x, y, penCol, scaleMul) {
    const sm = scaleMul || 1.45;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.arc(0, 0, 14 * sm, 0, Math.PI * 2);
    ctx.fillStyle = penCol === '#dc2626' ? 'rgba(220, 38, 38, 0.16)' : 'rgba(37, 99, 235, 0.16)';
    ctx.fill();

    ctx.scale(sm, sm);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(7.2, 2.4); ctx.lineTo(19, 14.2); ctx.lineTo(14.2, 19); ctx.lineTo(2.4, 7.2);
    ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.9; ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(5.8, 2.0); ctx.lineTo(2.0, 5.8); ctx.closePath();
    ctx.fillStyle = penCol || '#1e3a8a'; ctx.fill();
    ctx.restore();
  }

  function drawArrowCursor(ctx, x, y, isDown, rippleP) {
    ctx.save();
    ctx.translate(x, y);
    if (rippleP > 0 && rippleP < 1) {
      ctx.beginPath();
      ctx.arc(0, 0, 12 + rippleP * 38, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(37, 99, 235, ${((1 - rippleP) * 0.85).toFixed(3)})`;
      ctx.lineWidth = 3.0;
      ctx.stroke();
    }
    const sc = (isDown ? 0.90 : 1.0) * 1.45;
    ctx.scale(sc, sc);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, 18.5); ctx.lineTo(4.8, 14.4);
    ctx.lineTo(8.2, 21.4); ctx.lineTo(11.0, 20.0); ctx.lineTo(7.6, 13.0); ctx.lineTo(13.5, 13.0);
    ctx.closePath();
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.1;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  // 4 Carefully Crafted Authentic High-School Math Lessons (from intro_slide1_prototype.html!)
  const LESSONS = [
    {
      num: '01',
      badge: '문제 01',
      tag: '미적분 · 절댓값 함수의 그래프와 실근의 개수',
      prob1: '함수  f(x) = |x³ − 3x| 의 그래프와 직선  y = m(x + √3) 이',
      prob2: '서로 다른 네 점에서 만날 때, 양수 기울기  m 의 값을 구하시오.  [4점]',
      h1: '(i) 봉우리에 접할 때  →  접점 x = √3/2,  기울기 m = 3/4',
      h2: '직선이 (-√3, 0)을 지나며 극대 봉우리와 접함 확인',
      h3: '∴  서로 다른 실근 4개  (m = 3/4)  ✓',
      dur: '02:18',
      timerStr: '02:18'
    },
    {
      num: '02',
      badge: '문제 02',
      tag: '수학 II · 정적분으로 정의된 함수의 극값',
      prob1: '최고차항의 계수가 1인 이차함수  f(x) 에 대하여  g(x) = ∫₀ˣ f(t)dt 가',
      prob2: 'x = 1,  x = 3 에서 극값을 가질 때,  g(6) 의 값을 구하시오.  [4점]',
      h1: "[풀이]  g'(x) = f(x) = (x - 1)(x - 3) = x² - 4x + 3",
      h2: 'g(x) = (1/3)x³ - 2x² + 3x   (∵ g(0) = 0)',
      h3: '∴  정답 :  g(6) = 72 - 72 + 18 = 18  ✓',
      dur: '03:05',
      timerStr: '05:23'
    },
    {
      num: '03',
      badge: '문제 03',
      tag: '대수 · 지수함수와 역함수 그래프의 교점',
      prob1: '함수  f(x) = 2ˣ⁻¹ 의 그래프와 그 역함수  y = f⁻¹(x) 의 그래프가',
      prob2: '만나는 두 교점 사이의 거리를 구하시오.  [3점]',
      h1: '[핵심] 증가함수이므로  y = f(x) 와 직선  y = x 의 교점!',
      h2: '2ˣ⁻¹ = x   ⇒   x = 1,  2   →   교점 (1, 1),  (2, 2)',
      h3: '∴  두 교점 사이의 거리 = √(1² + 1²) = √2  ✓',
      dur: '01:52',
      timerStr: '07:15'
    },
    {
      num: '04',
      badge: '문제 04',
      tag: '수학 II · 사차함수의 비율 관계와 극솟값',
      prob1: "최고차항 계수가 1인 사차함수  f(x) 의 도함수가  f'(x) = 4(x + 1)x² 일 때,",
      prob2: '함수  f(x) 의 극솟값을 구하시오.  (단,  f(0) = 3)  [4점]',
      h1: '[비율 관계]  x = 0 삼중근 변곡점,  x = -1 에서 극소!',
      h2: '3 : 1 비율 성립  &  높이차 Δy = 1/3',
      h3: '∴  극솟값  f(-1) = 3 - 1/3 = 8/3  ✓',
      dur: '02:46',
      timerStr: '10:01'
    },
    {
      num: '05',
      badge: '문제 05',
      tag: '대수 · 삼각함수의 대칭성과 실근의 합',
      prob1: '닫힌구간  [0, 3] 에서 함수  f(x) = sin(πx) 의 그래프와',
      prob2: '직선  y = 1/3 의 모든 교점의  x 좌표의 합을 구하시오.  [4점]',
      h1: '[대칭성]  첫 봉우리 대칭축 x = 1/2,  두 번째 봉우리 x = 5/2',
      h2: '(x₁ + x₂) = 1,   (x₃ + x₄) = 5',
      h3: '∴  모든 실근의 합 = 1 + 5 = 6  ✓',
      dur: '02:30',
      timerStr: '11:14'
    }
  ];

  // Draws the carefully crafted Mathematical Graph Stamp for each lesson (0..4)
  // inside rect (gx, gy, gw, gh), with curveProg & annotProg in [0, 1]
  function drawCraftedLessonGraph(ctx, gx, gy, gw, gh, lessonIdx, curveProg, annotProg) {
    roundRect(ctx, gx, gy, gw, gh, 18);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    roundRect(ctx, gx, gy, gw, gh, 18);
    ctx.clip();

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
    ctx.lineWidth = 1;
    for (let x = gx + 36; x < gx + gw; x += 42) {
      ctx.beginPath(); ctx.moveTo(x, gy + 12); ctx.lineTo(x, gy + gh - 12); ctx.stroke();
    }
    for (let y = gy + 28; y < gy + gh; y += 42) {
      ctx.beginPath(); ctx.moveTo(gx + 12, y); ctx.lineTo(gx + gw - 12, y); ctx.stroke();
    }

    if (lessonIdx === 0) {
      // Lesson 1: f(x) = |x^3 - 3x| and tangent line y = 0.72*(x + sqrt(3)) -> 4 red intersection dots!
      const ox = gx + gw * 0.50, oy = gy + gh * 0.76;
      const sx = gw * 0.19, sy = gh * 0.21;

      // Axes
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx + 22, oy); ctx.lineTo(gx + gw - 22, oy);
      ctx.moveTo(ox, gy + 18); ctx.lineTo(ox, gy + gh - 18);
      ctx.stroke();

      // Main |x^3 - 3x| curve
      if (curveProg > 0) {
        const steps = Math.max(2, Math.floor(130 * curveProg));
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.2; ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const xm = -2.18 + 4.36 * (i / 130);
          const ym = Math.abs(xm * xm * xm - 3 * xm);
          const px = ox + xm * sx, py = oy - ym * sy;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Secant/Tangent line y = m*(x + sqrt(3)) rotating smoothly onto tangent peak!
      if (annotProg > 0) {
        const m = lerp(0.42, 0.755, easeOutCubic(annotProg));
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.6;
        ctx.beginPath();
        const xA = -2.1, xB = 2.25;
        ctx.moveTo(ox + xA * sx, oy - m * (xA + 1.732) * sy);
        ctx.lineTo(ox + xB * sx, oy - m * (xB + 1.732) * sy);
        ctx.stroke();

        // 4 Crisp Intersection Dots + Handwritten Label!
        if (annotProg > 0.55) {
          const dp = subP(annotProg, 0.55, 0.95);
          ctx.save();
          ctx.globalAlpha = dp;
          const pts = [[-1.732, 0], [-0.88, 0.64], [0.76, 1.88], [2.04, 2.85]];
          pts.forEach(([ix, iy]) => {
            ctx.beginPath(); ctx.arc(ox + ix * sx, oy - iy * sy, 5.2, 0, Math.PI * 2);
            ctx.fillStyle = '#dc2626'; ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
          });
          ctx.fillStyle = '#dc2626';
          ctx.font = '700 22px "Gaegu", cursive, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('(i) 접할 때 · 교점 4개!', gx + 26, gy + 36);
          ctx.restore();
        }
      }

      ctx.fillStyle = '#334155'; ctx.font = 'italic 700 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('−√3', ox - 1.732 * sx, oy + 20);
      ctx.fillText('O', ox - 10, oy + 19);
      ctx.fillText('√3', ox + 1.732 * sx, oy + 20);
      ctx.fillStyle = '#0f172a'; ctx.font = '700 20px "Gaegu", cursive, sans-serif';
      ctx.fillText('y = |x³ - 3x|', gx + gw - 74, gy + 34);

    } else if (lessonIdx === 1) {
      // Lesson 2: Cubic g(x) = (1/3)x^3 - 2x^2 + 3x with extrema at x=1 and x=3 (exact Slide 2 from intro_slide1_prototype.html!)
      const ox = gx + gw * 0.20, oy = gy + gh * 0.72;
      const sx = gw * 0.175, sy = gh * 0.175;

      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx + 22, oy); ctx.lineTo(gx + gw - 22, oy);
      ctx.moveTo(ox, gy + 18); ctx.lineTo(ox, gy + gh - 18);
      ctx.stroke();

      if (curveProg > 0) {
        const steps = Math.max(2, Math.floor(110 * curveProg));
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const xm = -0.55 + 4.85 * (i / 110);
          const ym = (xm * xm * xm) / 3 - 2 * xm * xm + 3 * xm;
          const px = ox + xm * sx, py = oy - ym * sy * 1.35;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      if (annotProg > 0) {
        ctx.save();
        ctx.globalAlpha = annotProg;
        const x1 = ox + 1 * sx, y1 = oy - (4 / 3) * sy * 1.35;
        const x3 = ox + 3 * sx, y3 = oy;
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1); ctx.lineTo(x1, oy);
        ctx.moveTo(ox, y1); ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.setLineDash([]);

        [[x1, y1], [x3, y3]].forEach(([px, py]) => {
          ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = '#2563eb'; ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
        });

        ctx.fillStyle = '#475569'; ctx.font = 'italic 700 16px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('1', x1, oy + 21);
        ctx.fillText('3', x3, oy + 21);
        ctx.fillStyle = '#1d4ed8'; ctx.font = '700 22px "Gaegu", cursive, sans-serif';
        ctx.fillText('y = g(x)', gx + gw - 66, gy + 36);
        ctx.fillStyle = '#dc2626';
        ctx.fillText('극대 · 극소!', x1 + 36, y1 - 14);
        ctx.restore();
      }

    } else if (lessonIdx === 2) {
      // Lesson 3: Exponential f(x) = 2^(x-1) + 1, Inverse f^-1(x), and y = x symmetry line!
      const ox = gx + gw * 0.22, oy = gy + gh * 0.80;
      const s = Math.min(gw, gh) * 0.21;

      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx + 22, oy); ctx.lineTo(gx + gw - 22, oy);
      ctx.moveTo(ox, gy + 18); ctx.lineTo(ox, gy + gh - 18);
      ctx.stroke();

      // Dashed y = x line
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ox - 0.3 * s, oy + 0.3 * s);
      ctx.lineTo(ox + 3.0 * s, oy - 3.0 * s);
      ctx.stroke();
      ctx.restore();

      if (curveProg > 0) {
        const steps = Math.max(2, Math.floor(90 * curveProg));
        // y = 2^(x-1) + 0.5visual scaled cleanly passing (1,1) & (2,2) -> exact formula 2^(x-1) = x holds at x=1, x=2!
        // Note: 2^(x-1) = x at x=1 (1=1) and x=2 (2=2)! Wait: let's draw exact y = 2^(x-1) and inverse x = 2^(y-1)
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const xm = -0.4 + 3.15 * (i / 90);
          const ym = Math.pow(2, xm - 1);
          const px = ox + xm * s, py = oy - ym * s;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Inverse curve
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const ym = -0.4 + 3.15 * (i / 90);
          const xm = Math.pow(2, ym - 1);
          const px = ox + xm * s, py = oy - ym * s;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      if (annotProg > 0) {
        ctx.save();
        ctx.globalAlpha = annotProg;
        const p1 = [ox + 1 * s, oy - 1 * s];
        const p2 = [ox + 2 * s, oy - 2 * s];
        ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();

        [p1, p2].forEach(([px, py]) => {
          ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = '#dc2626'; ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
        });
        ctx.fillStyle = '#dc2626'; ctx.font = '700 22px "Gaegu", cursive, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('거리 = √2 !', p2[0] + 12, (p1[1] + p2[1]) / 2 + 8);
        ctx.fillStyle = '#1e3a8a';
        ctx.fillText('y = x 대칭', ox + 2.35 * s, oy - 2.65 * s);
        ctx.restore();
      }

    } else if (lessonIdx === 3) {
      // Lesson 4: Quartic f(x) = x^4 + (4/3)x^3 + 3 with triple-root inflection at x=0, local min at x=-1 (3:1 ratio!)
      const ox = gx + gw * 0.62, oy = gy + gh * 0.76;
      const sx = gw * 0.24, sy = gh * 0.22;

      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx + 22, oy); ctx.lineTo(gx + gw - 22, oy);
      ctx.moveTo(ox, gy + 18); ctx.lineTo(ox, gy + gh - 18);
      ctx.stroke();

      if (curveProg > 0) {
        const steps = Math.max(2, Math.floor(110 * curveProg));
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const xm = -1.62 + 2.45 * (i / 110);
          const ym = xm * xm * xm * xm + (4 / 3) * xm * xm * xm + 1.35;
          const px = ox + xm * sx, py = oy - ym * sy;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      if (annotProg > 0) {
        ctx.save();
        ctx.globalAlpha = annotProg;
        const xInf = ox, yInf = oy - 1.35 * sy;
        const xMin = ox - 1.0 * sx, yMin = oy - (1 - 4 / 3 + 1.35) * sy;
        const xCross = ox - (4 / 3) * sx;

        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(xCross - 24, yInf); ctx.lineTo(ox + 48, yInf);
        ctx.moveTo(xMin, yMin); ctx.lineTo(xMin, oy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Red 3:1 arches
        ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(xCross, yInf + 3); ctx.quadraticCurveTo((xCross + xMin) / 2, yInf + 22, xMin, yInf + 3);
        ctx.moveTo(xMin, yInf + 3); ctx.quadraticCurveTo((xMin + xInf) / 2, yInf + 28, xInf, yInf + 3);
        ctx.stroke();

        [[xInf, yInf], [xMin, yMin]].forEach(([px, py]) => {
          ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = '#dc2626'; ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
        });

        ctx.fillStyle = '#dc2626'; ctx.font = '700 22px "Gaegu", cursive, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('1 : 3 비율 관계!', (xCross + xInf) / 2, yInf - 16);
        ctx.fillText('극소 (-1, 2)', xMin, yMin + 26);
        ctx.restore();
      }
    } else {
      // Lesson 5: sin(pi*x) = 1/3 on [0, 3]
      const ox = gx + 36, oy = gy + gh * 0.56;
      const sx = (gw - 72) / 3.0, sy = gh * 0.32;
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx + 20, oy); ctx.lineTo(gx + gw - 20, oy);
      ctx.moveTo(ox, gy + 18); ctx.lineTo(ox, gy + gh - 18);
      ctx.stroke();

      const steps = Math.max(2, Math.floor(110 * curveProg));
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const xm = 3.0 * (i / 110);
        const ym = Math.sin(Math.PI * xm);
        const px = ox + xm * sx, py = oy - ym * sy;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      if (annotProg > 0) {
        ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(ox, oy - 0.34 * sy); ctx.lineTo(ox + 3 * sx, oy - 0.34 * sy);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // Renders ONE Full Lesson Page Content inside (px, py, pw, ph) with live step-by-step progress in [0, 1]!
  function drawLessonSheetContent(ctx, px, py, pw, ph, lessonIdx, prog, showPen) {
    const L = LESSONS[lessonIdx];

    // 1) Top Exam Problem Card (g-problem-card from intro_slide1_prototype.html!)
    const pcX = px + 82, pcY = py + 16, pcW = pw - 360, pcH = 114;
    drawShadow(ctx, pcX, pcY, pcW, pcH, 16, 0.06);
    roundRect(ctx, pcX, pcY, pcW, pcH, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Blue badge + subject tag
    roundRect(ctx, pcX + 18, pcY + 14, 86, 28, 8);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    ctx.strokeStyle = '#bfdbfe'; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.fillStyle = '#1d4ed8'; ctx.font = '800 14.5px Pretendard';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(L.badge, pcX + 61, pcY + 28.5);

    ctx.fillStyle = '#64748b'; ctx.font = '700 14.5px Pretendard';
    ctx.textAlign = 'left';
    ctx.fillText(L.tag, pcX + 116, pcY + 28.5);

    // Exam Serif Typography
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 18.5px "Noto Serif KR", Pretendard, serif';
    ctx.fillText(L.prob1, pcX + 20, pcY + 64);
    ctx.fillText(L.prob2, pcX + 20, pcY + 93);

    // 2) Bottom-Left: Real Teacher Handwriting ('Gaegu' font + Yellow & Pink Highlighter Strokes!)
    const hx = px + 92, hy = py + 156, hw = 890;
    const pCurve = subP(prog, 0.00, 0.34);
    const pLine1 = subP(prog, 0.16, 0.48);
    const pHi1   = subP(prog, 0.42, 0.56);
    const pLine2 = subP(prog, 0.48, 0.76);
    const pAnnot = subP(prog, 0.35, 0.78);
    const pLine3 = subP(prog, 0.74, 0.94);
    const pHi3   = subP(prog, 0.88, 1.00);

    // Yellow Highlighter under Line 1
    drawClippedReveal(ctx, hx - 6, hy + 20, 440, 26, pHi1, () => {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.38)';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx + 4, hy + 34);
      ctx.quadraticCurveTo(hx + 210, hy + 31, hx + 420, hy + 33);
      ctx.stroke();
    });

    // Handwriting Line 1 ('Gaegu')
    drawClippedReveal(ctx, hx - 8, hy, hw, 54, pLine1, () => {
      ctx.fillStyle = '#1e3a8a';
      ctx.font = '700 29.5px "Gaegu", cursive, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(L.h1, hx, hy + 26);
    });

    // Handwriting Line 2 ('Gaegu')
    drawClippedReveal(ctx, hx - 8, hy + 72, hw, 54, pLine2, () => {
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 29px "Gaegu", cursive, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(L.h2, hx + 6, hy + 98);
    });

    // Pink Highlighter under Answer Line 3
    drawClippedReveal(ctx, hx - 6, hy + 162, 410, 28, pHi3, () => {
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.75)';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx + 6, hy + 176);
      ctx.quadraticCurveTo(hx + 190, hy + 174, hx + 390, hy + 175);
      ctx.stroke();
    });

    // Handwriting Answer Line 3 ('Gaegu' Red)
    drawClippedReveal(ctx, hx - 8, hy + 144, hw, 60, pLine3, () => {
      ctx.fillStyle = '#dc2626';
      ctx.font = '700 32.5px "Gaegu", cursive, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(L.h3, hx + 6, hy + 171);
    });

    // 3) Right-Center: Crafted Mathematical Graph Plot! (Zero overlap with top-right REC HUD!)
    const gx = px + pw - 728, gy = py + 162, gw = 464, gh = 336;
    drawCraftedLessonGraph(ctx, gx, gy, gw, gh, lessonIdx, pCurve, pAnnot);

    // 4) Live Pen Tip gliding across handwriting & graph!
    if (showPen && prog > 0.02 && prog < 0.99) {
      let penX, penY, penCol = '#1e3a8a';
      if (prog < 0.18) {
        penX = lerp(gx + 60, gx + gw - 80, prog / 0.18);
        penY = gy + gh * 0.52;
        penCol = '#0f172a';
      } else if (prog < 0.48) {
        penX = hx + 510 * pLine1;
        penY = hy + 28;
        penCol = '#1e3a8a';
      } else if (prog < 0.75) {
        penX = hx + 490 * pLine2;
        penY = hy + 100;
        penCol = '#0f172a';
      } else {
        penX = hx + 430 * pLine3;
        penY = hy + 172;
        penCol = '#dc2626';
      }
      drawPenCursor(ctx, penX, penY, penCol, 1.48);
    }
  }

  // Draws Authentic Graphly Chrome around the Main Top Board (#railDock circles, top slide bar, REC side HUD, bottom ink bar)
  function drawAuthenticBoardChrome(ctx, bx, by, bw, bh, slideDispNum, totalDisp, recTimerStr, t, nextBtnClicked) {
    // Left Floating Circular Rail (#railDock from intro_slide1_prototype.html!)
    const leftIcons = ['folder', 'cloud', 'refresh', 'fplus', 'split', 'shapes'];
    leftIcons.forEach((ic, i) => {
      const cx = bx + 38, cy = by + 42 + i * 54;
      drawShadow(ctx, cx - 20, cy - 20, 40, 40, 999, 0.08);
      roundRect(ctx, cx - 20, cy - 20, 40, 40, 999);
      ctx.fillStyle = ic === 'fplus' ? '#eff6ff' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = ic === 'fplus' ? '#60a5fa' : '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      drawMiniIcon(ctx, ic, cx, cy, 19, ic === 'fplus' ? '#2563eb' : '#1e293b');
    });

    // Right Floating Circular Rail (#rightActionToolbar)
    const rightIcons = ['fullscreen', 'book', 'export', 'rec', 'undo'];
    rightIcons.forEach((ic, i) => {
      const cx = bx + bw - 38, cy = by + 42 + i * 54;
      drawShadow(ctx, cx - 20, cy - 20, 40, 40, 999, 0.08);
      roundRect(ctx, cx - 20, cy - 20, 40, 40, 999);
      ctx.fillStyle = ic === 'rec' ? '#fef2f2' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = ic === 'rec' ? '#ef4444' : '#cbd5e1';
      ctx.lineWidth = ic === 'rec' ? 2.0 : 1.4;
      ctx.stroke();
      if (ic === 'rec') {
        ctx.beginPath(); ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444'; ctx.fill();
      } else {
        drawMiniIcon(ctx, ic, cx, cy, 19, '#1e293b');
      }
    });

    // Top-Right Slide Navigator (#lessonPlaylistNavBar: [ ‹ | 2 / 4 | › ]  (+))
    const navW = 152, navH = 42;
    const navX = bx + bw - 82 - navW - 48, navY = by + 18;
    drawShadow(ctx, navX, navY, navW, navH, 11, 0.07);
    roundRect(ctx, navX, navY, navW, navH, 11);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = nextBtnClicked ? '#2563eb' : '#cbd5e1';
    ctx.lineWidth = nextBtnClicked ? 2.0 : 1.3;
    ctx.stroke();

    // Next arrow highlight when clicked!
    if (nextBtnClicked) {
      ctx.save();
      roundRect(ctx, navX, navY, navW, navH, 11); ctx.clip();
      ctx.fillStyle = '#dbeafe';
      ctx.fillRect(navX + navW - 36, navY, 36, navH);
      ctx.restore();
    }

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(navX + 34, navY, 1.2, navH);
    ctx.fillRect(navX + navW - 36, navY, 1.2, navH);

    ctx.fillStyle = '#475569'; ctx.font = '800 18px Pretendard';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('‹', navX + 17, navY + navH / 2);
    ctx.fillStyle = nextBtnClicked ? '#1d4ed8' : '#475569';
    ctx.fillText('›', navX + navW - 18, navY + navH / 2);

    ctx.fillStyle = '#0f172a'; ctx.font = '800 17px Pretendard';
    ctx.fillText(`${slideDispNum} / ${totalDisp}`, navX + navW / 2 - 1, navY + navH / 2 + 0.5);

    // (+) New Slide Circle Button
    const plusCX = navX + navW + 25, plusCY = navY + navH / 2;
    drawShadow(ctx, plusCX - 19, plusCY - 19, 38, 38, 999, 0.07);
    roundRect(ctx, plusCX - 19, plusCY - 19, 38, 38, 999);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = '#0f172a'; ctx.font = '800 20px Pretendard';
    ctx.fillText('+', plusCX, plusCY + 0.5);

    // Authentic Side Recording Mini HUD (#s2RecHud from intro_slide1_prototype.html!)
    const hudW = 196, hudH = 84;
    const hudX = bx + bw - 74 - hudW, hudY = by + 72;
    drawShadow(ctx, hudX, hudY, hudW, hudH, 16, 0.14);
    roundRect(ctx, hudX, hudY, hudW, hudH, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)'; ctx.fill();
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1.8; ctx.stroke();

    const blink = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 8.5));
    ctx.beginPath(); ctx.arc(hudX + 24, hudY + 26, 6.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(239, 68, 68, ${blink.toFixed(2)})`; ctx.fill();

    ctx.fillStyle = '#fca5a5'; ctx.font = '900 15px Pretendard';
    ctx.textAlign = 'left';
    ctx.fillText('REC', hudX + 38, hudY + 26.5);

    ctx.fillStyle = '#ffffff'; ctx.font = '800 18px Pretendard';
    ctx.textAlign = 'right';
    ctx.fillText(recTimerStr, hudX + hudW - 18, hudY + 26.5);

    // Pause / Stop mini pills inside HUD
    roundRect(ctx, hudX + 14, hudY + 46, 82, 26, 7);
    ctx.fillStyle = '#1e293b'; ctx.fill();
    ctx.fillStyle = '#cbd5e1'; ctx.font = '700 12.5px Pretendard';
    ctx.textAlign = 'center';
    ctx.fillText('❚❚ 일시정지', hudX + 55, hudY + 59.5);

    roundRect(ctx, hudX + 104, hudY + 46, 78, 26, 7);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.18)'; ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.fillText('■ 종료', hudX + 143, hudY + 59.5);

    // Bottom Center Floating Ink Bar (#inkFloatingToolbar)
    const ibW = 310, ibH = 40;
    const ibX = bx + (bw - ibW) / 2, ibY = by + bh - 50;
    drawShadow(ctx, ibX, ibY, ibW, ibH, 999, 0.08);
    roundRect(ctx, ibX, ibY, ibW, ibH, 999);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.97)'; ctx.fill();
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.2; ctx.stroke();

    roundRect(ctx, ibX + 14, ibY + 6, 36, 28, 999);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    drawMiniIcon(ctx, 'pen', ibX + 32, ibY + 20, 16, '#2563eb');

    ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#facc15'].forEach((col, ci) => {
      ctx.beginPath();
      ctx.arc(ibX + 82 + ci * 30, ibY + 20, ci === 1 ? 8.5 : 7.0, 0, Math.PI * 2);
      ctx.fillStyle = col; ctx.fill();
      if (ci === 1) {
        ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 2.2; ctx.stroke();
      }
    });

    ctx.fillStyle = '#64748b'; ctx.font = '700 13px Pretendard';
    ctx.textAlign = 'right';
    ctx.fillText('지우개', ibX + ibW - 22, ibY + 20.5);

    return { nextBtnCenter: { x: navX + navW - 18, y: navY + navH / 2 } };
  }

  // Draws one Crafted Slide Thumbnail inside the Bottom Auto-Generated Slide Strip!
  // Matches intro_slide1_prototype.html #s2OverviewGrid 100% (mini problem + 'Gaegu' math + graph + [▶ 02:18] pill!)
  function drawCraftedSlideThumb(ctx, sx, sy, sw, sh, lessonIdx, isLatest) {
    const L = LESSONS[lessonIdx];

    drawShadow(ctx, sx, sy, sw, sh, 18, isLatest ? 0.16 : 0.08);
    roundRect(ctx, sx, sy, sw, sh, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = isLatest ? '#2563eb' : '#cbd5e1';
    ctx.lineWidth = isLatest ? 2.8 : 1.5;
    ctx.stroke();

    // Inner scaled preview of the exact completed board page!
    const thumbH = sh - 46;
    ctx.save();
    roundRect(ctx, sx + 8, sy + 8, sw - 16, thumbH, 12);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.clip();

    // Render miniature real lesson sheet scaled cleanly (exact 1728 x 540 main board aspect)!
    const virW = 1728, virH = 540;
    const scaleX = (sw - 16) / virW;
    const scaleY = thumbH / virH;
    ctx.translate(sx + 8, sy + 8);
    ctx.scale(scaleX, scaleY);
    drawLessonSheetContent(ctx, 0, 0, virW, virH, lessonIdx, 1.0, false);
    ctx.restore();

    // Number badge top-left of thumbnail (cleanly left of problem card!)
    roundRect(ctx, sx + 12, sy + 13, 28, 24, 6);
    ctx.fillStyle = isLatest ? '#2563eb' : '#0f172a';
    ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 13.5px Pretendard';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(lessonIdx + 1), sx + 26, sy + 25.5);

    // Prominent Video Duration Badge bottom-right of thumbnail ([▶ 02:18] from intro_slide1_prototype.html!)
    const vbW = 104, vbH = 30;
    const vbX = sx + sw - 16 - vbW, vbY = sy + thumbH - 28;
    roundRect(ctx, vbX, vbY, vbW, vbH, 999);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    drawMiniIcon(ctx, 'play', vbX + 22, vbY + vbH / 2, 14, '#38bdf8');
    ctx.fillStyle = '#ffffff'; ctx.font = '800 14.5px Pretendard';
    ctx.textAlign = 'left';
    ctx.fillText(L.dur, vbX + 36, vbY + vbH / 2 + 0.5);

    // Footer row of Thumbnail Card: [판서 노트 ✓]  +  [해설 영상 ✓]
    const fy = sy + sh - 22;
    ctx.fillStyle = '#1e293b'; ctx.font = '800 14.5px Pretendard';
    ctx.textAlign = 'left';
    ctx.fillText(`슬라이드 ${L.num}`, sx + 16, fy);

    roundRect(ctx, sx + sw - 196, fy - 13, 86, 25, 999);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    ctx.fillStyle = '#1d4ed8'; ctx.font = '800 12.5px Pretendard';
    ctx.textAlign = 'center';
    ctx.fillText('판서 노트 ✓', sx + sw - 153, fy);

    roundRect(ctx, sx + sw - 104, fy - 13, 90, 25, 999);
    ctx.fillStyle = '#dcfce7'; ctx.fill();
    ctx.fillStyle = '#15803d'; ctx.font = '800 12.5px Pretendard';
    ctx.fillText('해설 영상 ✓', sx + sw - 59, fy);
  }

  /* ============================================================================
     MAIN SCENE 2 RENDERER (5.95s local timeline)
     - Lesson 01: finishes final answer & pink highlight (0.00 ~ 0.58s) -> flies into Slot 1 (0.58 ~ 0.94s)!
     - Lesson 02: crafted 5x graph + 'Gaegu' solution + highlighters (0.94 ~ 2.34s) -> flies into Slot 2 (2.34 ~ 2.70s)!
     - Lesson 03: crafted 5x inverse graph + 'Gaegu' solution (2.70 ~ 4.08s) -> flies into Slot 3 (4.08 ~ 4.44s)!
     - Lesson 04: crafted 5x quartic 3:1 ratio + 'Gaegu' solution (4.44 ~ 5.52s) -> flies into Slot 4 (5.52 ~ 5.86s)!
     ============================================================================ */
  // [QR프린트 cut1] opts: { skipBg, countOverride, totalSlides, trayFlash }
  function renderCraftedScene2(ctx, W, H, t, opts) {
    const o = opts || {};
    if (!o.skipBg) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#eef2f8');
    bg.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 44) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }

    const CYCLES = [
      { idx: 0, w0: -0.65, w1: 0.56, f1: 0.92 }, // Starts at 70% written so user immediately sees crafted math & 1st dock at 0.92s!
      { idx: 1, w0: 0.92,  w1: 2.32, f1: 2.68 },
      { idx: 2, w0: 2.68,  w1: 4.04, f1: 4.40 },
      { idx: 3, w0: 4.40,  w1: 5.48, f1: 5.82 }
    ];

    // Top Main Authentic Graphly Whiteboard Stage
    const bx = 96, by = 22, bw = W - 192, bh = 564;

    let activeLesson = 0;
    CYCLES.forEach((c, i) => { if (t >= c.f1) activeLesson = i + 1; });

    let flyingIdx = -1;
    let flyP = 0;
    CYCLES.forEach((c, i) => {
      if (t >= c.w1 && t < c.f1) {
        flyingIdx = i;
        flyP = easeInOut(subP(t, c.w1, c.f1));
      }
    });

    const boardLessonIdx = flyingIdx !== -1 ? Math.min(4, flyingIdx + 1) : Math.min(4, activeLesson);
    let writeProg = 0.08;
    if (flyingIdx === -1) {
      if (activeLesson < 4) {
        const c = CYCLES[activeLesson];
        writeProg = subP(t, c.w0, c.w1);
      } else {
        writeProg = subP(t, 5.82, 6.90) * 0.4 + 0.15;
      }
    }

    // Draw Main Whiteboard Card
    drawShadow(ctx, bx, by, bw, bh, 24, 0.12);
    roundRect(ctx, bx, by, bw, bh, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.save();
    roundRect(ctx, bx, by, bw, bh, 24);
    ctx.clip();
    drawLessonSheetContent(ctx, bx, by, bw, bh, boardLessonIdx, writeProg, flyingIdx === -1);
    ctx.restore();

    const curRecTimer = LESSONS[Math.min(4, boardLessonIdx)].timerStr;
    const isNextClick = flyingIdx !== -1 && flyP < 0.45;
    const chrome = drawAuthenticBoardChrome(ctx, bx, by, bw, bh, o.slideOverride || (boardLessonIdx + 1), o.totalSlides || 12, curRecTimer, t, isNextClick);

    if (flyingIdx !== -1 && flyP < 0.55) {
      drawArrowCursor(ctx, chrome.nextBtnCenter.x + 4, chrome.nextBtnCenter.y + 6, flyP < 0.22, flyP / 0.55);
    }

    // ==================== BOTTOM: AUTO-ACCUMULATING SLIDE TRAY ====================
    const trayX = 96, trayY = 602, trayW = W - 192, trayH = 338;
    drawShadow(ctx, trayX, trayY, trayW, trayH, 24, 0.13);
    roundRect(ctx, trayX, trayY, trayW, trayH, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.strokeStyle = o.trayFlash ? `rgba(34, 197, 94, ${(0.5 + 0.5 * o.trayFlash).toFixed(3)})` : '#93c5fd';
    ctx.lineWidth = o.trayFlash ? 2.2 + 2.8 * o.trayFlash : 2.2;
    ctx.stroke();

    // Tray Header Bar (matching intro_slide1_prototype.html #s2OverviewCard header!)
    const doneCnt = CYCLES.filter(c => t >= c.f1).length;
    const shownCnt = o.countOverride != null ? o.countOverride : doneCnt;

    roundRect(ctx, trayX + 24, trayY + 15, 34, 34, 9);
    ctx.fillStyle = '#eff6ff'; ctx.fill();
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.8;
    ctx.strokeRect(trayX + 32, trayY + 23, 7, 7);
    ctx.strokeRect(trayX + 43, trayY + 23, 7, 7);
    ctx.strokeRect(trayX + 32, trayY + 34, 7, 7);
    ctx.strokeRect(trayX + 43, trayY + 34, 7, 7);

    ctx.fillStyle = '#0f172a'; ctx.font = '900 20.5px Pretendard';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('문항별 자동 생성 슬라이드 목록', trayX + 70, trayY + 32.5);

    roundRect(ctx, trayX + 348, trayY + 17, 44, 30, 999);
    ctx.fillStyle = '#2563eb'; ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 16px Pretendard';
    ctx.textAlign = 'center';
    ctx.fillText(String(shownCnt), trayX + 370, trayY + 32.5);

    ctx.fillStyle = '#64748b'; ctx.font = '700 16.5px Pretendard';
    ctx.textAlign = 'left';
    ctx.fillText('슬라이드를 넘길 때마다 판서 노트와 개별 해설 영상이 자동으로 분리·저장됩니다', trayX + 408, trayY + 32.5);

    roundRect(ctx, trayX + trayW - 224, trayY + 15, 200, 34, 999);
    ctx.fillStyle = doneCnt > 0 ? '#dcfce7' : '#eff6ff';
    ctx.fill();
    ctx.fillStyle = doneCnt > 0 ? '#15803d' : '#1d4ed8';
    ctx.font = '800 15.5px Pretendard';
    ctx.textAlign = 'center';
    ctx.fillText(`✓  컷편집 없이 ${shownCnt}문항 완성`, trayX + trayW - 124, trayY + 32.5);

    // 4 Crisp Thumbnail Slots inside Bottom Tray
    const sGap = 20;
    const slotW = (trayW - 48 - sGap * 3) / 4;
    const slotH = 258;
    const slotY = trayY + 64;

    for (let i = 0; i < 4; i++) {
      const slotX = trayX + 24 + i * (slotW + sGap);
      const c = CYCLES[i];

      if (t < c.f1) {
        roundRect(ctx, slotX, slotY, slotW, slotH, 18);
        ctx.fillStyle = '#f8fafc'; ctx.fill();
        ctx.save();
        ctx.setLineDash([8, 7]);
        ctx.strokeStyle = i === flyingIdx ? '#60a5fa' : '#cbd5e1';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#94a3b8'; ctx.font = '800 17.5px Pretendard';
        ctx.textAlign = 'center';
        ctx.fillText(i === activeLesson ? `●  슬라이드 0${i + 1} 실시간 기록 중…` : `슬라이드 0${i + 1} 자동 대기`, slotX + slotW / 2, slotY + slotH / 2);
      } else {
        const pop = easeOutBack(subP(t, c.f1, c.f1 + 0.30));
        ctx.save();
        ctx.translate(slotX + slotW / 2, slotY + slotH / 2);
        ctx.scale(0.93 + 0.07 * Math.min(1.04, pop), 0.93 + 0.07 * Math.min(1.04, pop));
        ctx.translate(-(slotX + slotW / 2), -(slotY + slotH / 2));
        drawCraftedSlideThumb(ctx, slotX, slotY, slotW, slotH, i, i === doneCnt - 1);
        ctx.restore();
      }
    }

    // Flying Completed Sheet shrinking smoothly from Top Whiteboard into its Target Bottom Slot!
    if (flyingIdx !== -1) {
      const targetX = trayX + 24 + flyingIdx * (slotW + sGap);
      const curX = lerp(bx, targetX, flyP);
      const curY = lerp(by, slotY, flyP);
      const curW = lerp(bw, slotW, flyP);
      const curH = lerp(bh, slotH - 42, flyP);

      ctx.save();
      drawShadow(ctx, curX, curY, curW, curH, 20, 0.24);
      roundRect(ctx, curX, curY, curW, curH, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 3.0;
      ctx.stroke();

      roundRect(ctx, curX, curY, curW, curH, 20);
      ctx.clip();
      ctx.translate(curX, curY);
      ctx.scale(curW / bw, curH / bh);
      drawLessonSheetContent(ctx, 0, 0, bw, bh, flyingIdx, 1.0, false);
      ctx.restore();
    }

    // Compact High-Contrast Bottom Subtitle Pill (positioned neatly at bottom without covering cards!)
    if (o.noSubtitle || global.__GRAPHLY_SUPPRESS_LEGACY_SUBTITLE) return;
    const line1 = '[녹화]만 켜고 평소처럼 수업하세요';
    const line2 = '판서 노트와 문항별 해설 영상이 자동으로 만들어집니다';
    const accent = '판서 노트와 문항별 해설 영상';

    ctx.save();
    ctx.font = '800 28px Pretendard, sans-serif';
    const w2 = ctx.measureText(line2).width;
    const pillW = w2 + 96, pillH = 92;
    const px = (W - pillW) / 2, py = H - pillH - 18;

    drawShadow(ctx, px, py, pillW, pillH, 22, 0.24);
    roundRect(ctx, px, py, pillW, pillH, 22);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.30)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#cbd5e1'; ctx.font = '600 21px Pretendard, sans-serif';
    ctx.fillText(line1, W / 2, py + 29);

    const parts = line2.split(accent);
    ctx.font = '800 28px Pretendard, sans-serif';
    const wPre = ctx.measureText(parts[0]).width;
    const wAcc = ctx.measureText(accent).width;
    const wPost = ctx.measureText(parts[1]).width;
    let cx0 = W / 2 - (wPre + wAcc + wPost) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff'; ctx.fillText(parts[0], cx0, py + 64); cx0 += wPre;
    ctx.fillStyle = '#60a5fa'; ctx.fillText(accent, cx0, py + 64); cx0 += wAcc;
    ctx.fillStyle = '#ffffff'; ctx.fillText(parts[1], cx0, py + 64);
    ctx.restore();
  }

  global.GraphlyQrCut1Base = {
    DURATION: 5.95,
    AUDIO_OFFSET: 5.35,
    renderCraftedScene2
  };
})(typeof window !== 'undefined' ? window : globalThis);
