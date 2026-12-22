/**
 * Graphly Math Visualization Toolkit — Tool 3: Normal Distribution Graph Studio (app-toolkit-normal.js)
 * - Physical split from app-toolkit.js (0-byte logic modification)
 */
(function () {
  if (typeof GraphApp === 'undefined') return;

  // =========================================================================
  // 5. 100% 순수 벡터 정규분포 그래프 스튜디오 (#modalNormalStudio)
  // =========================================================================
  const NORM_LOGICAL_W = 760;
  const NORM_LOGICAL_H = 540;
  const NORM_SQRT_2PI = Math.sqrt(2 * Math.PI);
  const NORM_BASE_X_HALF = 3.80;
  const NORM_REQ_Z_SPAN = 3.10;
  const NORM_Y_CEIL_WORLD = 0.51;
  const NORM_SIGMA_MIN = 0.76;
  const NORM_SIGMA_MAX = 2.35;
  const NORM_MAX_CURVE_GAP = 6.4;

  // 확정 테마: 인디고·틸 (라이트/다크 완벽 대응 · 빨간 펜 #ef4444 판서와 충돌 0%)
  const NORM_INDIGO_TEAL = {
    light: {
      xStroke: '#4338ca',
      xLine: '#3730a3',
      xLabel: '#3730a3',
      xMeanDash: 'rgba(67, 56, 202, 0.52)',
      xFillTop: 'rgba(79, 70, 229, 0.24)',
      xFillBot: 'rgba(79, 70, 229, 0.07)',
      yStroke: '#0d9488',
      yLine: '#0f766e',
      yLabel: '#0f766e',
      yMeanDash: 'rgba(13, 148, 136, 0.55)',
      yFillTop: 'rgba(13, 148, 136, 0.24)',
      yFillBot: 'rgba(13, 148, 136, 0.07)'
    },
    dark: {
      xStroke: '#818cf8',
      xLine: '#a5b4fc',
      xLabel: '#a5b4fc',
      xMeanDash: 'rgba(129, 140, 248, 0.55)',
      xFillTop: 'rgba(129, 140, 248, 0.30)',
      xFillBot: 'rgba(129, 140, 248, 0.09)',
      yStroke: '#2dd4bf',
      yLine: '#5eead4',
      yLabel: '#5eead4',
      yMeanDash: 'rgba(45, 212, 191, 0.55)',
      yFillTop: 'rgba(45, 212, 191, 0.28)',
      yFillBot: 'rgba(45, 212, 191, 0.08)'
    }
  };

  function normClamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function normGetPalette(isLight, customCardBg = null) {
    const ct = isLight ? NORM_INDIGO_TEAL.light : NORM_INDIGO_TEAL.dark;
    return isLight ? {
      bg: '#f3f6fb',
      cardBg: customCardBg || '#ffffff',
      axis: '#1e293b',
      intLine: '#0f172a',
      unlockRing: '#f59e0b',
      handleFill: '#ffffff',
      knobBg: '#ffffff',
      labelZero: '#475569',
      tooltipBg: '#0f172a',
      tooltipFg: '#ffffff',
      pillBg: 'rgba(255, 255, 255, 0.96)',
      pillBorder: '#cbd5e1',
      pillFg: '#0f172a',
      delBg: '#ffffff',
      delBorder: '#cbd5e1',
      delFg: '#64748b',
      delHoverBg: '#fee2e2',
      delHoverBorder: '#ef4444',
      delHoverFg: '#dc2626',
      ...ct
    } : {
      bg: '#0f172a',
      cardBg: customCardBg || '#0f172a',
      axis: '#e2e8f0',
      intLine: '#f8fafc',
      unlockRing: '#fbbf24',
      handleFill: '#0f172a',
      knobBg: '#1e293b',
      labelZero: '#cbd5e1',
      tooltipBg: '#f8fafc',
      tooltipFg: '#0f172a',
      pillBg: 'rgba(30, 41, 59, 0.96)',
      pillBorder: 'rgba(148, 163, 184, 0.35)',
      pillFg: '#f8fafc',
      delBg: '#1e293b',
      delBorder: 'rgba(148, 163, 184, 0.4)',
      delFg: '#cbd5e1',
      delHoverBg: 'rgba(239, 68, 68, 0.25)',
      delHoverBorder: '#f87171',
      delHoverFg: '#fecaca',
      ...ct
    };
  }

  function normGetCurveObj(st, owner) {
    return owner === 'Y' ? st.curveY : st.curveX;
  }

  function normEvalCurve(st, owner, wx) {
    const c = normGetCurveObj(st, owner);
    const z = (wx - c.m) / c.sigma;
    return Math.exp(-0.5 * z * z) / (c.sigma * NORM_SQRT_2PI);
  }

  function normLineToWorldX(st, ln) {
    const c = normGetCurveObj(st, ln.owner);
    return c.m + ln.z * c.sigma;
  }

  function normErf(x) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1.0 / (1.0 + 0.3275911 * ax);
    const y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }

  function normTextbookHalfProb(absZ) {
    if (!isFinite(absZ)) return 0.5;
    if (absZ < 1e-6) return 0;
    if (Math.abs(absZ - 1.96) < 1e-3) return 0.475;
    if (Math.abs(absZ - 2.58) < 1e-3) return 0.495;
    const rawHalf = 0.5 * normErf(absZ / Math.SQRT2);
    return Math.round(rawHalf * 10000) / 10000;
  }

  function normTextbookStdCdf(z) {
    if (!isFinite(z)) return z < 0 ? 0 : 1;
    return z >= 0 ? 0.5 + normTextbookHalfProb(z) : 0.5 - normTextbookHalfProb(-z);
  }

  function normFormatZText(z) {
    if (Math.abs(z) < 1e-4) return '0';
    const absZ = Math.abs(z);
    let numStr;
    if (Math.abs(absZ - 1.96) < 1e-3) numStr = '1.96';
    else if (Math.abs(absZ - 2.58) < 1e-3) numStr = '2.58';
    else if (Math.abs(absZ * 10 - Math.round(absZ * 10)) < 1e-2) numStr = absZ.toFixed(1);
    else numStr = absZ.toFixed(2);
    return z < 0 ? ('-' + numStr) : numStr;
  }

  function normComputeTargetCamera(st) {
    const owners = st.curveCount === 2 ? ['X', 'Y'] : ['X'];
    let reqMin = Infinity;
    let reqMax = -Infinity;
    let maxPeakY = 0;

    for (let i = 0; i < owners.length; i++) {
      const ow = owners[i];
      const c = normGetCurveObj(st, ow);
      reqMin = Math.min(reqMin, c.m - NORM_REQ_Z_SPAN * c.sigma);
      reqMax = Math.max(reqMax, c.m + NORM_REQ_Z_SPAN * c.sigma);
      maxPeakY = Math.max(maxPeakY, normEvalCurve(st, ow, c.m));
    }

    const boxCenter = 0.5 * (reqMin + reqMax);
    const halfSpan = Math.max(NORM_BASE_X_HALF, 0.5 * (reqMax - reqMin));
    return {
      xMin: boxCenter - halfSpan,
      xMax: boxCenter + halfSpan,
      yMax: NORM_Y_CEIL_WORLD,
      maxPeakY
    };
  }

  function normGetTightCardAspectSize(st) {
    const tCam = normComputeTargetCamera(st);
    const refW = NORM_LOGICAL_W;
    const refCurvePxH = normClamp((tCam.maxPeakY / NORM_Y_CEIL_WORLD) * 320, 72, 330);
    const refTopHeadroom = 44;
    const refBottomPad = 94;
    const refH = Math.round(refTopHeadroom + refCurvePxH + refBottomPad);
    return { refW, refH, refTopHeadroom, refBottomPad, maxPeakY: tCam.maxPeakY, tCam };
  }

  function normComputeGeometry(st, w, h, opts = {}) {
    const forCard = Boolean(opts.forCard);

    if (forCard) {
      const cardSpec = opts.cardSpec || normGetTightCardAspectSize(st);
      const vScale = h / cardSpec.refH;
      const leftPad = w * 0.06;
      const rightPad = w * 0.06;
      const topPad = cardSpec.refTopHeadroom * vScale * 0.35;
      const bottomPad = cardSpec.refBottomPad * vScale;

      const plotW = Math.max(120, w - leftPad - rightPad);
      const baseY = h - bottomPad;
      const graphH = Math.max(50, baseY - topPad);
      const desiredPeakPy = cardSpec.refTopHeadroom * vScale;
      const tCam = cardSpec.tCam;

      const xMin = tCam.xMin;
      const xMax = tCam.xMax;
      const yMax = (tCam.maxPeakY * graphH) / Math.max(24, baseY - desiredPeakPy);
      const xSpan = Math.max(1e-3, xMax - xMin);

      return {
        leftPad, rightPad, topPad, bottomPad,
        plotW, baseY, graphH,
        xMin, xMax, yMax, xSpan,
        xToPx: (wx) => leftPad + ((wx - xMin) / xSpan) * plotW,
        pxToX: (px) => xMin + ((px - leftPad) / plotW) * xSpan,
        yToPx: (wy) => baseY - (wy / yMax) * graphH,
        pxToY: (py) => ((baseY - py) / graphH) * yMax
      };
    }

    const leftPad = 36;
    const rightPad = 36;
    const topPad = 28;
    const bottomPad = 124;

    const plotW = Math.max(160, w - leftPad - rightPad);
    const baseY = h - bottomPad;
    const graphH = Math.max(80, baseY - topPad);

    const cam = opts.camera || normComputeTargetCamera(st);
    const xMin = opts.viewXMin !== undefined ? opts.viewXMin : cam.xMin;
    const xMax = opts.viewXMax !== undefined ? opts.viewXMax : cam.xMax;
    const yMax = opts.viewYMax !== undefined ? opts.viewYMax : cam.yMax;
    const xSpan = Math.max(1e-3, xMax - xMin);

    return {
      leftPad, rightPad, topPad, bottomPad,
      plotW, baseY, graphH,
      xMin, xMax, yMax, xSpan,
      xToPx: (wx) => leftPad + ((wx - xMin) / xSpan) * plotW,
      pxToX: (px) => xMin + ((px - leftPad) / plotW) * xSpan,
      yToPx: (wy) => baseY - (wy / yMax) * graphH,
      pxToY: (py) => ((baseY - py) / graphH) * yMax
    };
  }

  function normComputeIntersections(st, viewBounds = null) {
    if (st.curveCount !== 2) return [];
    const vb = viewBounds || normComputeTargetCamera(st);
    const marginX = (vb.xMax - vb.xMin) * 0.014;
    const minVisY = vb.yMax * 0.012;
    const m1 = st.curveX.m, s1 = st.curveX.sigma;
    const m2 = st.curveY.m, s2 = st.curveY.sigma;
    const pts = [];

    if (Math.abs(s1 - s2) < 1e-5) {
      if (Math.abs(m1 - m2) > 1e-4) {
        const xm = 0.5 * (m1 + m2);
        if (xm > vb.xMin + marginX && xm < vb.xMax - marginX) {
          const yv = normEvalCurve(st, 'X', xm);
          if (yv > minVisY) pts.push({ id: 'INT_0', x: xm, y: yv });
        }
      }
      return pts;
    }

    const inv1 = 1 / (2 * s1 * s1);
    const inv2 = 1 / (2 * s2 * s2);
    const A = inv1 - inv2;
    const B = -2 * m1 * inv1 + 2 * m2 * inv2;
    const C = m1 * m1 * inv1 - m2 * m2 * inv2 - Math.log(s2 / s1);
    const D = B * B - 4 * A * C;
    if (D < 0) return pts;
    const sq = Math.sqrt(Math.max(0, D));
    const roots = D < 1e-10 ? [-B / (2 * A)] : [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
    roots.sort((a, b) => a - b);
    for (let idx = 0; idx < roots.length; idx++) {
      const r = roots[idx];
      if (r > vb.xMin + marginX && r < vb.xMax - marginX) {
        const yv = normEvalCurve(st, 'X', r);
        if (yv > minVisY) pts.push({ id: 'INT_' + idx, x: r, y: yv });
      }
    }
    return pts;
  }

  // 확정 규칙: 각 그래프 색칠 영역은 자기 소속 수선(ln.owner === curveKey) + 자기 평균선 + 활성 공통 교점선으로만 분할!
  function normGetCurvePartitions(st, curveKey, viewCam = null, absorbLineId = null) {
    const c = normGetCurveObj(st, curveKey);
    const tCam = normComputeTargetCamera(st);
    const curCam = viewCam || tCam;
    let partMin = Math.min(curCam.xMin, tCam.xMin) - 1.5;
    let partMax = Math.max(curCam.xMax, tCam.xMax) + 1.5;

    const meanId = 'MEAN_' + curveKey;
    const markers = [{ id: meanId, x: c.m, isSolid: Boolean(c.meanSolid) }];

    for (let i = 0; i < st.lines.length; i++) {
      const ln = st.lines[i];
      if (ln.owner !== curveKey) continue;
      if (absorbLineId && ln.id === absorbLineId) continue;
      const wx = normLineToWorldX(st, ln);
      partMin = Math.min(partMin, wx - 1.0);
      partMax = Math.max(partMax, wx + 1.0);
      if (markers.some((m) => Math.abs(m.x - wx) < 1e-3)) continue;
      markers.push({ id: ln.id, x: wx, isSolid: true });
    }

    if (st.curveCount === 2 && st.activeIntersections && st.activeIntersections.size > 0) {
      const inters = normComputeIntersections(st);
      for (let i = 0; i < inters.length; i++) {
        const pt = inters[i];
        if (!st.activeIntersections.has(pt.id)) continue;
        partMin = Math.min(partMin, pt.x - 1.0);
        partMax = Math.max(partMax, pt.x + 1.0);
        if (markers.some((m) => Math.abs(m.x - pt.x) < 1e-3)) continue;
        markers.push({ id: pt.id, x: pt.x, isSolid: true });
      }
    }

    markers.sort((a, b) => a.x - b.x);

    const bounds = [{ id: 'NEG_INF', x: partMin, isSolid: true }, ...markers, { id: 'POS_INF', x: partMax, isSolid: true }];
    const slots = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const bL = bounds[i];
      const bR = bounds[i + 1];
      if (bR.x - bL.x < 1e-3) continue;
      const pairKey = bL.id < bR.id ? `${bL.id}|${bR.id}` : `${bR.id}|${bL.id}`;
      slots.push({
        key: pairKey,
        lo: bL.x,
        hi: bR.x,
        leftSolid: bL.isSolid,
        rightSolid: bR.isSolid,
        isLeftInf: bL.id === 'NEG_INF',
        isRightInf: bR.id === 'POS_INF'
      });
    }
    return slots;
  }

  function normGetConnectedShadedRuns(st, curveKey, viewCam = null, absorbLineId = null) {
    const shadeSet = curveKey === 'Y' ? st.shadedY : st.shadedX;
    if (!shadeSet || shadeSet.size === 0) return [];
    const slots = normGetCurvePartitions(st, curveKey, viewCam, absorbLineId);
    const runs = [];
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      if (!shadeSet.has(sl.key)) continue;
      const prev = runs.length > 0 ? runs[runs.length - 1] : null;
      if (prev && Math.abs(prev.hi - sl.lo) < 1e-3 && !sl.leftSolid) {
        prev.hi = sl.hi;
        prev.isRightInf = sl.isRightInf;
        prev.slotKeys.push(sl.key);
      } else {
        runs.push({
          lo: sl.lo,
          hi: sl.hi,
          isLeftInf: sl.isLeftInf,
          isRightInf: sl.isRightInf,
          slotKeys: [sl.key]
        });
      }
    }
    return runs;
  }

  function normGetMeanHouseKnobBox(st, geom, owner) {
    const c = normGetCurveObj(st, owner);
    const cx = geom.xToPx(c.m);
    let extraY = 0;
    if (st.curveCount === 2 && owner === 'Y') {
      const xPx = geom.xToPx(st.curveX.m);
      if (Math.abs(cx - xPx) < 17) extraY = 20;
    }
    const tipY = geom.baseY + 3 + extraY;
    const roofH = 5;
    const boxW = 15;
    const boxH = 13;
    return {
      cx,
      tipY,
      roofY: tipY + roofH,
      botY: tipY + roofH + boxH,
      halfW: boxW * 0.5,
      centerY: tipY + roofH + boxH * 0.5
    };
  }

  function normNormalizeStateData(raw) {
    const safeCurve = (src, defM, defS) => {
      const m = (src && typeof src.m === 'number' && isFinite(src.m)) ? normClamp(src.m, -16, 16) : defM;
      const sigma = (src && typeof src.sigma === 'number' && isFinite(src.sigma)) ? normClamp(src.sigma, NORM_SIGMA_MIN, NORM_SIGMA_MAX) : defS;
      return { m, sigma, meanSolid: Boolean(src && src.meanSolid) };
    };
    const curveCount = (raw && raw.curveCount === 2) ? 2 : 1;
    const lines = [];
    if (raw && Array.isArray(raw.lines)) {
      for (let i = 0; i < raw.lines.length; i++) {
        const l = raw.lines[i];
        if (!l || typeof l.z !== 'number' || !isFinite(l.z)) continue;
        const owner = l.owner === 'Y' ? 'Y' : 'X';
        if (curveCount === 1 && owner === 'Y') continue;
        lines.push({
          id: String(l.id || ('L' + (i + 1))),
          owner,
          z: normClamp(l.z, -6, 6)
        });
      }
    }
    return {
      curveCount,
      magnetOn: (raw && typeof raw.magnetOn === 'boolean') ? raw.magnetOn : true,
      exportLabels: (raw && typeof raw.exportLabels === 'boolean') ? raw.exportLabels : true,
      curveX: safeCurve(raw && raw.curveX, 0.0, 1.0),
      curveY: safeCurve(raw && raw.curveY, 1.15, 0.80),
      lines,
      activeIntersections: new Set((curveCount === 2 && raw && Array.isArray(raw.activeIntersections)) ? raw.activeIntersections.map(String) : []),
      shadedX: new Set((raw && Array.isArray(raw.shadedX)) ? raw.shadedX.map(String) : []),
      shadedY: new Set((curveCount === 2 && raw && Array.isArray(raw.shadedY)) ? raw.shadedY.map(String) : [])
    };
  }

  function normDrawTopHintPill(tCtx, cx, cy, text, pal, logicalW, isUnlocked) {
    tCtx.save();
    tCtx.font = '800 11.5px "Pretendard", -apple-system, sans-serif';
    const tw = tCtx.measureText(text).width;
    const pw = tw + 18;
    const ph = 23;
    const bx = normClamp(cx, pw * 0.5 + 12, logicalW - pw * 0.5 - 12);
    tCtx.fillStyle = pal.pillBg;
    tCtx.strokeStyle = isUnlocked ? pal.unlockRing : pal.pillBorder;
    tCtx.lineWidth = isUnlocked ? 1.6 : 1.2;
    tCtx.beginPath();
    if (typeof tCtx.roundRect === 'function') {
      tCtx.roundRect(bx - pw * 0.5, cy - ph * 0.5, pw, ph, 999);
    } else {
      tCtx.rect(bx - pw * 0.5, cy - ph * 0.5, pw, ph);
    }
    tCtx.fill();
    tCtx.stroke();

    tCtx.fillStyle = isUnlocked ? pal.unlockRing : pal.pillFg;
    tCtx.textAlign = 'center';
    tCtx.textBaseline = 'middle';
    tCtx.fillText(text, bx, cy + 0.5);
    tCtx.restore();
  }

  function normDrawHoldAreaTooltip(tCtx, tip, pal, logicalW) {
    tCtx.save();
    const mainTxt = `넓이  ${tip.probText}`;
    const subTxt = tip.subText || '';

    tCtx.font = '800 13.5px "Pretendard", -apple-system, sans-serif';
    const wMain = tCtx.measureText(mainTxt).width;
    tCtx.font = '700 11px "Pretendard", -apple-system, sans-serif';
    const wSub = subTxt ? tCtx.measureText(subTxt).width : 0;

    const boxW = Math.max(wMain, wSub) + 24;
    const boxH = subTxt ? 44 : 30;
    const bx = normClamp(tip.px, boxW * 0.5 + 12, logicalW - boxW * 0.5 - 12);
    const by = Math.max(boxH + 14, tip.py - 24);

    tCtx.shadowColor = 'rgba(15, 23, 42, 0.25)';
    tCtx.shadowBlur = 14;
    tCtx.shadowOffsetY = 5;

    tCtx.fillStyle = pal.tooltipBg;
    tCtx.beginPath();
    if (typeof tCtx.roundRect === 'function') {
      tCtx.roundRect(bx - boxW * 0.5, by - boxH, boxW, boxH, 10);
    } else {
      tCtx.rect(bx - boxW * 0.5, by - boxH, boxW, boxH);
    }
    tCtx.fill();

    const arrowX = normClamp(tip.px, bx - boxW * 0.5 + 12, bx + boxW * 0.5 - 12);
    tCtx.beginPath();
    tCtx.moveTo(arrowX - 6, by);
    tCtx.lineTo(arrowX, by + 6.5);
    tCtx.lineTo(arrowX + 6, by);
    tCtx.closePath();
    tCtx.fill();

    tCtx.shadowColor = 'transparent';
    tCtx.textAlign = 'center';
    tCtx.textBaseline = 'middle';

    tCtx.fillStyle = pal.tooltipFg;
    tCtx.font = '800 13.5px "Pretendard", -apple-system, sans-serif';
    tCtx.fillText(mainTxt, bx, subTxt ? (by - boxH + 15.5) : (by - boxH * 0.5 + 0.5));

    if (subTxt) {
      const oppPal = normGetPalette(pal.bg !== '#f3f6fb');
      tCtx.fillStyle = tip.owner === 'Y' ? oppPal.yStroke : oppPal.xStroke;
      tCtx.font = '700 11px "Pretendard", -apple-system, sans-serif';
      tCtx.fillText(subTxt, bx, by - 11.5);
    }

    tCtx.restore();
  }

  // 모달 · 칠판 카드 · 리플레이 · MP4 공용 100% 순수 벡터 씬 렌더러
  function normRenderVectorScene(tCtx, st, w, h, opts = {}) {
    const forCard = Boolean(opts.forCard);
    const isLight = opts.isLight !== undefined ? Boolean(opts.isLight) : true;
    const pal = normGetPalette(isLight, opts.customCardBg || null);
    const geom = normComputeGeometry(st, w, h, opts);
    const absorbLineId = opts.absorbLineId || null;
    const viewCam = opts.camera || null;
    const lineDeleteZoneMap = opts.lineDeleteZoneMap || null;

    if (!forCard && lineDeleteZoneMap) {
      lineDeleteZoneMap.clear();
    }

    tCtx.save();
    tCtx.fillStyle = forCard ? pal.cardBg : pal.bg;
    tCtx.fillRect(0, 0, w, h);

    const edgeEps = geom.xSpan * 0.004;

    // 1) 색칠 영역 렌더링
    const drawShading = (curveKey, colorTop, colorBot) => {
      const runs = normGetConnectedShadedRuns(st, curveKey, viewCam, absorbLineId);
      if (runs.length === 0) return;

      const c = normGetCurveObj(st, curveKey);
      const peakPy = geom.yToPx(normEvalCurve(st, curveKey, c.m));
      const grad = tCtx.createLinearGradient(0, peakPy, 0, geom.baseY);
      grad.addColorStop(0, colorTop);
      grad.addColorStop(1, colorBot);

      for (let r = 0; r < runs.length; r++) {
        const run = runs[r];
        const cLo = normClamp(run.lo, geom.xMin, geom.xMax);
        const cHi = normClamp(run.hi, geom.xMin, geom.xMax);
        if (cHi - cLo < 1e-4) continue;
        const steps = 104;
        tCtx.beginPath();
        tCtx.moveTo(geom.xToPx(cLo), geom.baseY);
        for (let i = 0; i <= steps; i++) {
          const wx = cLo + ((cHi - cLo) * i) / steps;
          tCtx.lineTo(geom.xToPx(wx), geom.yToPx(normEvalCurve(st, curveKey, wx)));
        }
        tCtx.lineTo(geom.xToPx(cHi), geom.baseY);
        tCtx.closePath();
        tCtx.fillStyle = grad;
        tCtx.fill();
      }
    };

    drawShading('X', pal.xFillTop, pal.xFillBot);
    if (st.curveCount === 2) {
      drawShading('Y', pal.yFillTop, pal.yFillBot);
    }

    // 2) 평균 대칭선 (점선 / 노브 제자리 클릭 시 실선)
    const drawMeanVertical = (owner, dashCol, solidCol) => {
      const c = normGetCurveObj(st, owner);
      const mx = geom.xToPx(c.m);
      const my = geom.yToPx(normEvalCurve(st, owner, c.m));
      tCtx.save();
      tCtx.strokeStyle = c.meanSolid ? solidCol : dashCol;
      tCtx.lineWidth = c.meanSolid ? 2.0 : 1.5;
      if (!c.meanSolid) tCtx.setLineDash([5, 4]);
      tCtx.beginPath();
      tCtx.moveTo(mx, geom.baseY);
      tCtx.lineTo(mx, my);
      tCtx.stroke();
      tCtx.restore();
    };

    drawMeanVertical('X', pal.xMeanDash, st.curveCount === 1 ? pal.axis : pal.xLine);
    if (st.curveCount === 2) {
      drawMeanVertical('Y', pal.yMeanDash, pal.yLine);
    }

    // 3) 평균 대칭 스냅 가이드 표시 (편집 드래그 중)
    const dragState = opts.dragState || null;
    if (!forCard && dragState && dragState.lastSnap && dragState.lastSnap.kind === 'symmetry') {
      const sInfo = dragState.lastSnap;
      const mPx = geom.xToPx(sInfo.meanWx);
      const mirPx = geom.xToPx(sInfo.mirrorWx);
      const curLn = st.lines.find((l) => l.id === dragState.lineId);
      if (curLn) {
        const curPx = geom.xToPx(normLineToWorldX(st, curLn));
        const gy = geom.baseY - 12;
        tCtx.save();
        tCtx.strokeStyle = curLn.owner === 'Y' ? pal.yStroke : pal.xStroke;
        tCtx.lineWidth = 1.4;
        tCtx.setLineDash([3, 3]);
        tCtx.beginPath();
        tCtx.moveTo(mirPx, gy);
        tCtx.lineTo(curPx, gy);
        tCtx.stroke();
        tCtx.setLineDash([]);
        const mids = [0.5 * (mirPx + mPx), 0.5 * (mPx + curPx)];
        for (let mi = 0; mi < mids.length; mi++) {
          const midX = mids[mi];
          tCtx.beginPath();
          tCtx.moveTo(midX - 2.5, gy - 3.5);
          tCtx.lineTo(midX - 2.5, gy + 3.5);
          tCtx.moveTo(midX + 2.5, gy - 3.5);
          tCtx.lineTo(midX + 2.5, gy + 3.5);
          tCtx.stroke();
        }
        tCtx.restore();
      }
    }

    // 4) 실선 렌더링 (자기 소속 곡선 높이까지만)
    for (let i = 0; i < st.lines.length; i++) {
      const ln = st.lines[i];
      if (st.curveCount === 1 && ln.owner === 'Y') continue;
      if (absorbLineId && ln.id === absorbLineId) continue;
      const wx = normLineToWorldX(st, ln);
      if (wx <= geom.xMin + edgeEps || wx >= geom.xMax - edgeEps) continue;
      const lx = geom.xToPx(wx);
      const ly = geom.yToPx(normEvalCurve(st, ln.owner, wx));

      tCtx.save();
      tCtx.strokeStyle = st.curveCount === 1 ? pal.axis : (ln.owner === 'Y' ? pal.yLine : pal.xLine);
      tCtx.lineWidth = 2.0;
      tCtx.beginPath();
      tCtx.moveTo(lx, geom.baseY);
      tCtx.lineTo(lx, ly);
      tCtx.stroke();
      tCtx.restore();
    }

    // 4-b) 센터 구간 및 기존 눈금 통과 중 점선 프리뷰 가이드
    const dragPreview = opts.dragPreview || null;
    if (!forCard && dragPreview && typeof dragPreview.wx === 'number') {
      const pWx = dragPreview.wx;
      if (pWx > geom.xMin + edgeEps && pWx < geom.xMax - edgeEps) {
        const pLx = geom.xToPx(pWx);
        const pLy = geom.yToPx(normEvalCurve(st, dragPreview.owner, pWx));
        const pCol = st.curveCount === 1 ? pal.axis : (dragPreview.owner === 'Y' ? pal.yLine : pal.xLine);
        tCtx.save();
        tCtx.globalAlpha = 0.40;
        tCtx.strokeStyle = pCol;
        tCtx.lineWidth = 1.75;
        tCtx.setLineDash([4, 3]);
        tCtx.beginPath();
        tCtx.moveTo(pLx, geom.baseY);
        tCtx.lineTo(pLx, pLy);
        tCtx.stroke();
        tCtx.setLineDash([]);
        tCtx.fillStyle = pal.handleFill;
        tCtx.beginPath();
        tCtx.arc(pLx, geom.baseY, 4.0, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.stroke();
        tCtx.restore();
      }
    }

    // 2곡선 교점 실선
    const inters = st.curveCount === 2 ? normComputeIntersections(st, geom) : [];
    for (let i = 0; i < inters.length; i++) {
      const pt = inters[i];
      if (!st.activeIntersections.has(pt.id)) continue;
      const lx = geom.xToPx(pt.x);
      const ly = geom.yToPx(pt.y);
      tCtx.save();
      tCtx.strokeStyle = pal.intLine;
      tCtx.lineWidth = 2.0;
      tCtx.beginPath();
      tCtx.moveTo(lx, geom.baseY);
      tCtx.lineTo(lx, ly);
      tCtx.stroke();
      tCtx.restore();
    }

    // 5) 정규분포 곡선 본체
    const drawBell = (owner, col, lw) => {
      const samples = 240;
      tCtx.save();
      tCtx.strokeStyle = col;
      tCtx.lineWidth = lw;
      tCtx.lineJoin = 'round';
      tCtx.lineCap = 'round';
      tCtx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const wx = geom.xMin + (geom.xSpan * i) / samples;
        const px = geom.xToPx(wx);
        const py = geom.yToPx(normEvalCurve(st, owner, wx));
        if (i === 0) tCtx.moveTo(px, py);
        else tCtx.lineTo(px, py);
      }
      tCtx.stroke();
      tCtx.restore();
    };

    drawBell('X', pal.xStroke, 2.8);
    if (st.curveCount === 2) {
      drawBell('Y', pal.yStroke, 2.6);
    }

    // 6) 가로축
    const ax0 = geom.leftPad;
    const ax1 = geom.leftPad + geom.plotW;
    tCtx.save();
    tCtx.strokeStyle = pal.axis;
    tCtx.lineWidth = 1.8;
    tCtx.beginPath();
    tCtx.moveTo(ax0, geom.baseY);
    tCtx.lineTo(ax1, geom.baseY);
    tCtx.stroke();
    tCtx.beginPath();
    tCtx.moveTo(ax1 - 7, geom.baseY - 4);
    tCtx.lineTo(ax1, geom.baseY);
    tCtx.lineTo(ax1 - 7, geom.baseY + 4);
    tCtx.stroke();
    tCtx.restore();

    // 7) 축 아래 숫자 라벨
    const lineBottomYMap = new Map();
    if (st.exportLabels) {
      const labelItems = [];
      if (st.curveCount === 1) {
        if (forCard) {
          labelItems.push({
            id: 'ZERO_MAIN',
            px: geom.xToPx(st.curveX.m),
            text: '0',
            col: pal.labelZero
          });
        }
        for (let i = 0; i < st.lines.length; i++) {
          const ln = st.lines[i];
          if (ln.owner !== 'X') continue;
          if (absorbLineId && ln.id === absorbLineId) continue;
          const wx = normLineToWorldX(st, ln);
          if (wx <= geom.xMin + edgeEps || wx >= geom.xMax - edgeEps) continue;
          labelItems.push({
            id: ln.id,
            px: geom.xToPx(wx),
            text: normFormatZText(ln.z),
            col: pal.axis
          });
        }
      } else {
        for (let i = 0; i < st.lines.length; i++) {
          const ln = st.lines[i];
          if (absorbLineId && ln.id === absorbLineId) continue;
          const wx = normLineToWorldX(st, ln);
          if (wx <= geom.xMin + edgeEps || wx >= geom.xMax - edgeEps) continue;
          labelItems.push({
            id: ln.id,
            px: geom.xToPx(wx),
            text: normFormatZText(ln.z),
            col: ln.owner === 'Y' ? pal.yLabel : pal.xLabel
          });
        }
      }

      labelItems.sort((a, b) => a.px - b.px);
      const placedRows = [[], []];

      if (!forCard) {
        const owners = st.curveCount === 2 ? ['X', 'Y'] : ['X'];
        for (let i = 0; i < owners.length; i++) {
          const kb = normGetMeanHouseKnobBox(st, geom, owners[i]);
          placedRows[0].push({ px: kb.cx, tw: kb.halfW * 2 + 8 });
        }
      }

      tCtx.save();
      tCtx.font = '800 13px "Pretendard", -apple-system, sans-serif';
      tCtx.textAlign = 'center';
      tCtx.textBaseline = 'top';

      for (let i = 0; i < labelItems.length; i++) {
        const item = labelItems[i];
        tCtx.strokeStyle = item.col;
        tCtx.lineWidth = 1.6;
        tCtx.beginPath();
        tCtx.moveTo(item.px, geom.baseY - 3.5);
        tCtx.lineTo(item.px, geom.baseY + 3.5);
        tCtx.stroke();

        const tw = tCtx.measureText(item.text).width + 9;
        let rowIdx = 0;
        if (placedRows[0].some((prev) => Math.abs(prev.px - item.px) < (prev.tw + tw) * 0.5)) {
          rowIdx = 1;
        }
        placedRows[rowIdx].push({ px: item.px, tw });
        const labelTopY = geom.baseY + 8 + rowIdx * 17;
        tCtx.fillStyle = item.col;
        tCtx.fillText(item.text, item.px, labelTopY);

        if (item.id !== 'ZERO_MAIN') {
          lineBottomYMap.set(item.id, labelTopY + 15);
        }
      }
      tCtx.restore();
    }

    // 8) 스튜디오 전용 조작 핸들 (칠판 카드에서는 숨김)
    if (!forCard) {
      const hoverItem = opts.hoverItem || null;
      const selectedLineId = opts.selectedLineId || null;
      const isTempMagnetUnlocked = Boolean(opts.isTempMagnetUnlocked);

      const drawMeanHouseSliderKnob = (owner, col) => {
        const kb = normGetMeanHouseKnobBox(st, geom, owner);
        const isHov = (hoverItem && hoverItem.type === 'mean_knob' && hoverItem.owner === owner) ||
                      (dragState && dragState.type === 'pull_from_mean' && dragState.owner === owner);

        tCtx.save();
        if (isHov) {
          tCtx.strokeStyle = col;
          tCtx.lineWidth = 1.5;
          tCtx.lineCap = 'round';
          tCtx.lineJoin = 'round';
          tCtx.beginPath();
          tCtx.moveTo(kb.cx - kb.halfW - 3.5, kb.centerY - 2.8);
          tCtx.lineTo(kb.cx - kb.halfW - 6.5, kb.centerY);
          tCtx.lineTo(kb.cx - kb.halfW - 3.5, kb.centerY + 2.8);
          tCtx.moveTo(kb.cx + kb.halfW + 3.5, kb.centerY - 2.8);
          tCtx.lineTo(kb.cx + kb.halfW + 6.5, kb.centerY);
          tCtx.lineTo(kb.cx + kb.halfW + 3.5, kb.centerY + 2.8);
          tCtx.stroke();
        }

        const r = 2.6;
        const left = kb.cx - kb.halfW;
        const right = kb.cx + kb.halfW;
        tCtx.shadowColor = 'rgba(15, 23, 42, 0.12)';
        tCtx.shadowBlur = isHov ? 6 : 3;
        tCtx.shadowOffsetY = 1.5;

        tCtx.fillStyle = pal.knobBg;
        tCtx.strokeStyle = col;
        tCtx.lineWidth = isHov ? 2.0 : 1.7;
        tCtx.lineJoin = 'round';

        tCtx.beginPath();
        tCtx.moveTo(kb.cx, kb.tipY);
        tCtx.lineTo(right, kb.roofY);
        tCtx.lineTo(right, kb.botY - r);
        tCtx.quadraticCurveTo(right, kb.botY, right - r, kb.botY);
        tCtx.lineTo(left + r, kb.botY);
        tCtx.quadraticCurveTo(left, kb.botY, left, kb.botY - r);
        tCtx.lineTo(left, kb.roofY);
        tCtx.closePath();
        tCtx.fill();
        tCtx.shadowColor = 'transparent';
        tCtx.stroke();

        tCtx.strokeStyle = col;
        tCtx.lineWidth = 1.5;
        tCtx.lineCap = 'round';
        tCtx.beginPath();
        tCtx.moveTo(kb.cx - 2.4, kb.centerY);
        tCtx.lineTo(kb.cx + 2.4, kb.centerY);
        tCtx.moveTo(kb.cx, kb.centerY - 2.4);
        tCtx.lineTo(kb.cx, kb.centerY + 2.4);
        tCtx.stroke();

        if (st.exportLabels && st.curveCount === 1 && owner === 'X') {
          tCtx.fillStyle = pal.labelZero;
          tCtx.font = '700 11px "Pretendard", -apple-system, sans-serif';
          tCtx.textAlign = 'center';
          tCtx.textBaseline = 'top';
          tCtx.fillText('0', kb.cx, kb.botY + 3);
        }
        tCtx.restore();
      };

      drawMeanHouseSliderKnob('X', pal.xStroke);
      if (st.curveCount === 2) {
        drawMeanHouseSliderKnob('Y', pal.yStroke);
      }

      for (let i = 0; i < st.lines.length; i++) {
        const ln = st.lines[i];
        if (st.curveCount === 1 && ln.owner === 'Y') continue;
        if (absorbLineId && ln.id === absorbLineId) continue;
        const wx = normLineToWorldX(st, ln);
        if (wx <= geom.xMin + edgeEps || wx >= geom.xMax - edgeEps) continue;
        const lx = geom.xToPx(wx);
        const pinCol = st.curveCount === 1 ? pal.axis : (ln.owner === 'Y' ? pal.yStroke : pal.xStroke);
        const isDraggingThis = Boolean(dragState && dragState.type === 'move_line' && dragState.lineId === ln.id);
        const isHov = Boolean(hoverItem && (hoverItem.type === 'line' || hoverItem.type === 'line_del') && hoverItem.lineId === ln.id);
        const isSelected = selectedLineId === ln.id;
        const isUnlockedThis = isDraggingThis && isTempMagnetUnlocked;

        tCtx.save();
        if (isUnlockedThis) {
          tCtx.strokeStyle = pal.unlockRing;
          tCtx.lineWidth = 2.2;
          tCtx.beginPath();
          tCtx.arc(lx, geom.baseY, 12.5, 0, Math.PI * 2);
          tCtx.stroke();
        } else if (isHov || isDraggingThis) {
          tCtx.fillStyle = 'rgba(148, 163, 184, 0.24)';
          tCtx.beginPath();
          tCtx.arc(lx, geom.baseY, 11, 0, Math.PI * 2);
          tCtx.fill();
        }

        tCtx.fillStyle = pal.handleFill;
        tCtx.strokeStyle = isUnlockedThis ? pal.unlockRing : pinCol;
        tCtx.lineWidth = 2.2;
        tCtx.beginPath();
        tCtx.arc(lx, geom.baseY, (isHov || isDraggingThis) ? 5.5 : 4.4, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.stroke();
        tCtx.restore();

        const baseBottom = lineBottomYMap.get(ln.id) || (geom.baseY + 8);
        const delPos = { x: lx, y: baseBottom + 10.5 };
        if (!isDraggingThis && lineDeleteZoneMap) {
          lineDeleteZoneMap.set(ln.id, delPos);
        }

        if ((isHov || isSelected) && !isDraggingThis) {
          const isDelHov = Boolean(hoverItem && hoverItem.type === 'line_del' && hoverItem.lineId === ln.id);
          tCtx.save();
          tCtx.fillStyle = isDelHov ? pal.delHoverBg : pal.delBg;
          tCtx.strokeStyle = isDelHov ? pal.delHoverBorder : pal.delBorder;
          tCtx.lineWidth = 1.3;
          tCtx.beginPath();
          tCtx.arc(delPos.x, delPos.y, 9, 0, Math.PI * 2);
          tCtx.fill();
          tCtx.stroke();

          tCtx.strokeStyle = isDelHov ? pal.delHoverFg : pal.delFg;
          tCtx.lineWidth = 1.75;
          tCtx.lineCap = 'round';
          tCtx.beginPath();
          tCtx.moveTo(delPos.x - 2.9, delPos.y - 2.9);
          tCtx.lineTo(delPos.x + 2.9, delPos.y + 2.9);
          tCtx.moveTo(delPos.x + 2.9, delPos.y - 2.9);
          tCtx.lineTo(delPos.x - 2.9, delPos.y + 2.9);
          tCtx.stroke();
          tCtx.restore();
        }
      }

      for (let i = 0; i < inters.length; i++) {
        const pt = inters[i];
        const ix = geom.xToPx(pt.x);
        const iy = geom.yToPx(pt.y);
        const isOn = st.activeIntersections.has(pt.id);
        const isHov = Boolean(hoverItem && hoverItem.type === 'intersect' && hoverItem.id === pt.id);
        tCtx.save();
        if (isHov || isOn) {
          tCtx.fillStyle = 'rgba(148, 163, 184, 0.25)';
          tCtx.beginPath();
          tCtx.arc(ix, iy, 12, 0, Math.PI * 2);
          tCtx.fill();
        }
        tCtx.fillStyle = isOn ? pal.intLine : pal.handleFill;
        tCtx.strokeStyle = pal.intLine;
        tCtx.lineWidth = 2.1;
        tCtx.beginPath();
        tCtx.arc(ix, iy, isHov ? 5.8 : 4.6, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.stroke();
        tCtx.restore();
      }

      const drawPeakHandle = (owner, col) => {
        const c = normGetCurveObj(st, owner);
        const px = geom.xToPx(c.m);
        const py = geom.yToPx(normEvalCurve(st, owner, c.m));
        const isHov = Boolean(
          (hoverItem && hoverItem.type === 'peak' && hoverItem.owner === owner) ||
          (dragState && dragState.type === 'peak' && dragState.owner === owner)
        );

        tCtx.save();
        if (isHov) {
          tCtx.fillStyle = 'rgba(148, 163, 184, 0.22)';
          tCtx.beginPath();
          tCtx.arc(px, py, 15, 0, Math.PI * 2);
          tCtx.fill();
        }
        tCtx.fillStyle = pal.handleFill;
        tCtx.strokeStyle = col;
        tCtx.lineWidth = 2.7;
        tCtx.beginPath();
        tCtx.arc(px, py, isHov ? 8.0 : 6.6, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.stroke();

        tCtx.fillStyle = col;
        tCtx.beginPath();
        tCtx.arc(px, py, 2.2, 0, Math.PI * 2);
        tCtx.fill();
        tCtx.restore();
      };

      if (st.curveCount === 2) {
        drawPeakHandle('Y', pal.yStroke);
      }
      drawPeakHandle('X', pal.xStroke);

      const dragHintBadge = opts.dragHintBadge || null;
      if (dragHintBadge && dragHintBadge.text) {
        normDrawTopHintPill(tCtx, geom.xToPx(dragHintBadge.wx), 22, dragHintBadge.text, pal, w, isTempMagnetUnlocked);
      }

      const holdTooltip = opts.holdTooltip || null;
      if (holdTooltip) {
        normDrawHoldAreaTooltip(tCtx, holdTooltip, pal, w);
      }
    }

    tCtx.restore();
  }

  // 칠판 PiP 카드 실시간 리사이즈 · 도장(S) · Ctrl+C · PDF 출력 공용 1:1 등방 순수 벡터 렌더러
  GraphApp.prototype.renderNormalStudioBoardCardDiagram = function (stateObj, opts = null) {
    if (!stateObj || typeof stateObj !== 'object' || !stateObj.curveX || typeof stateObj.curveX.sigma !== 'number') {
      return { dataUrl: '', offCanvas: null, aspect: 458 / 760, rendered: false };
    }

    const st = normNormalizeStateData(stateObj);
    const cardSpec = normGetTightCardAspectSize(st);
    const refW = cardSpec.refW;
    const refH = cardSpec.refH;
    const aspect = refH / refW;

    const forceLightPrint = Boolean(opts && opts.forceLightPrint);
    const skipDataUrl = Boolean(opts && opts.skipDataUrl);
    const directCtx = (opts && opts.targetCtx) ? opts.targetCtx : null;

    const baseExportW = 1040;
    const baseExportH = Math.max(120, Math.round(baseExportW * aspect));
    const drawW = (directCtx && typeof opts.targetW === 'number' && opts.targetW > 2) ? opts.targetW : baseExportW;
    const drawH = (directCtx && typeof opts.targetH === 'number' && opts.targetH > 2) ? opts.targetH : baseExportH;
    const dpr = 2;

    let offCv = null;
    let octx = directCtx;
    if (!directCtx) {
      if (typeof document === 'undefined') {
        return { dataUrl: '', offCanvas: null, aspect, rendered: false };
      }
      offCv = document.createElement('canvas');
      offCv.width = baseExportW * dpr;
      offCv.height = baseExportH * dpr;
      octx = offCv.getContext('2d');
    }
    if (!octx) {
      return { dataUrl: '', offCanvas: null, aspect, rendered: false };
    }

    const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || null;
    const isLight = forceLightPrint
      ? true
      : (curTheme
        ? (curTheme.isLight !== false)
        : (typeof document !== 'undefined' && document.body && document.body.classList.contains('theme-light')));
    const isMono = Boolean(this.isMonochromeMode);
    const bgCol = (forceLightPrint || isMono)
      ? '#ffffff'
      : ((curTheme && curTheme.bg) ? curTheme.bg : (isLight ? '#ffffff' : '#0f1e19'));

    octx.save();
    if (!directCtx) {
      octx.scale(dpr, dpr);
    }
    octx.beginPath();
    octx.rect(0, 0, drawW, drawH);
    octx.clip();

    // 기준 논리 해상도(refW × refH) 대비 1:1 등방 스케일 변환 (카드 리사이즈 시 폰트·선 굵기 비율 100% 보존)
    octx.scale(drawW / refW, drawH / refH);
    normRenderVectorScene(octx, st, refW, refH, {
      forCard: true,
      cardSpec,
      isLight,
      customCardBg: bgCol
    });
    octx.restore();

    if (directCtx) {
      return { dataUrl: '', offCanvas: null, aspect, rendered: true };
    }

    const outDataUrl = skipDataUrl
      ? ''
      : ((typeof this.encodeCanvasSmartWebP === 'function')
        ? this.encodeCanvasSmartWebP(offCv, 0.88, true)
        : offCv.toDataURL('image/png'));
    return {
      dataUrl: outDataUrl,
      offCanvas: offCv,
      aspect,
      rendered: true
    };
  };

  GraphApp.prototype.initNormalStudioModal = function () {
    if (this._normalStudioInitialized) return;
    this._normalStudioInitialized = true;
    this.isNormalStudioOpen = false;

    const modal = document.getElementById('modalNormalStudio');
    const studioHeaderEl = modal ? modal.querySelector('.normal-studio-header') : null;
    const studioBody = document.getElementById('normalStudioBody');
    const mainCanvas = document.getElementById('normalStudioCanvas');
    if (!modal || !studioBody || !mainCanvas) return;
    if (modal.dataset) {
      modal.dataset.toolkitReplayModal = 'normal_dist_studio';
    }

    const ctx = mainCanvas.getContext('2d');
    const bottomDockEl = modal.querySelector('.normal-st-bottom-dock');
    const btnArchive = document.getElementById('btnNormalArchiveToBoard');
    const btnClose = document.getElementById('btnCloseNormalStudio');
    const btnMagnet = document.getElementById('btnNormalMagnet');
    const btnExportLabels = document.getElementById('btnNormalExportLabels');
    const btnSecondCurve = document.getElementById('btnNormalSecondCurve');
    const btnClearAll = document.getElementById('btnNormalClearAll');

    modal.addEventListener('pointerenter', () => {
      if (this.virtualStylusEl && !this.isAudioPlaying) {
        this.virtualStylusEl.style.display = 'none';
      }
    });

    // 우클릭 컨텍스트 메뉴 차단은 모달 내부에만 격리 (본체 입력창 무간섭)
    modal.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    let lineSeq = 1;
    let state = normNormalizeStateData(null);

    const camera = {
      xMin: -NORM_BASE_X_HALF,
      xMax: NORM_BASE_X_HALF,
      yMax: NORM_Y_CEIL_WORLD,
      animRaf: 0
    };

    let bodyScale = 1;
    let lastScaledModalW = 0;
    let lastScaledModalH = 0;
    let rafId = 0;

    let altBypassMagnet = false;
    let holdBypassMagnet = false;
    let existingLineHoldTimer = 0;
    let areaHoldTimer = 0;

    let hoverItem = null;
    let dragState = null;
    let holdTooltip = null;
    let dragHintBadge = null;
    let dragPreview = null;
    let selectedLineId = null;
    let replayTempMagnetOff = false;
    let replayAbsorbLineId = null;
    let lastAppliedReplayStaticSig = '';
    const lineDeleteZoneMap = new Map();

    const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
    const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

    const isReplayLocked = () => Boolean(
      this._isAudioReplayActive ||
      this.isStudentAudioVideoOnlyMode ||
      this._isStudentLiveViewerActive ||
      this._isApplyingAudioTimelineState
    );

    const isLightUiTheme = () => Boolean(
      typeof document !== 'undefined' &&
      document.body &&
      document.body.classList.contains('theme-light')
    );

    const recordNormalStudioAudioState = (force = false) => {
      if (!this.isNormalStudioOpen) return;
      if ((!this.isAudioRecording && !this.isLiveBroadcasting) || isReplayLocked()) return;
      if (typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
        this._recordAudioWorkspaceStateIfNeeded(Boolean(force));
      }
    };

    const isEffectiveMagnetOn = () => state.magnetOn && !altBypassMagnet && !holdBypassMagnet;

    const syncMagnetVisualState = () => {
      if (!btnMagnet) return;
      const tempOff = isReplayLocked()
        ? Boolean(state.magnetOn && replayTempMagnetOff)
        : Boolean(state.magnetOn && (altBypassMagnet || holdBypassMagnet));
      btnMagnet.classList.toggle('is-on', Boolean(state.magnetOn));
      btnMagnet.classList.toggle('temp-off', tempOff);
    };

    const syncBottomDock = () => {
      syncMagnetVisualState();
      if (btnExportLabels) btnExportLabels.classList.toggle('is-on', Boolean(state.exportLabels));
      if (btnSecondCurve) btnSecondCurve.classList.toggle('is-on', state.curveCount === 2);
    };

    // 모달 스테이지 실측 기반 760×540 고정 비율 정비례 스케일 (리플레이·MP4 가상 펜 좌표 0.00px 일치)
    const syncNormalStudioScale = () => {
      if (!studioBody || modal.style.display === 'none') return;
      const mW = modal.clientWidth || window.innerWidth || 960;
      const mH = modal.clientHeight || window.innerHeight || 680;
      lastScaledModalW = mW;
      lastScaledModalH = mH;
      const innerW = Math.max(240, mW - 24);
      const innerH = Math.max(180, mH - 24);
      const headerH = (studioHeaderEl && studioHeaderEl.offsetHeight) ? studioHeaderEl.offsetHeight : 46;
      const availW = Math.max(220, innerW * 0.98 - 2);
      const availH = Math.max(150, innerH * 0.98 - headerH - 2);

      const rawScale = Math.min(1, availW / NORM_LOGICAL_W, availH / NORM_LOGICAL_H);
      const bodyW = Math.max(220, Math.round(NORM_LOGICAL_W * rawScale));
      const bodyH = Math.max(156, Math.round(NORM_LOGICAL_H * rawScale));
      bodyScale = Math.min(bodyW / NORM_LOGICAL_W, bodyH / NORM_LOGICAL_H);

      studioBody.style.width = `${bodyW}px`;
      studioBody.style.height = `${bodyH}px`;
      studioBody.style.setProperty('--norm-st-scale', normClamp(bodyScale, 0.52, 1).toFixed(5));
    };

    const cancelCameraAnim = () => {
      if (camera.animRaf) {
        cancelAnimationFrame(camera.animRaf);
        camera.animRaf = 0;
      }
    };

    const clearAreaHoldTimer = () => {
      if (areaHoldTimer) {
        clearTimeout(areaHoldTimer);
        areaHoldTimer = 0;
      }
    };

    const clearExistingLineHoldTimer = () => {
      if (existingLineHoldTimer) {
        clearTimeout(existingLineHoldTimer);
        existingLineHoldTimer = 0;
      }
    };

    const resetTransientInputState = () => {
      clearAreaHoldTimer();
      clearExistingLineHoldTimer();
      cancelCameraAnim();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      altBypassMagnet = false;
      holdBypassMagnet = false;
      replayTempMagnetOff = false;
      replayAbsorbLineId = null;
      hoverItem = null;
      dragState = null;
      holdTooltip = null;
      dragHintBadge = null;
      dragPreview = null;
      selectedLineId = null;
      mainCanvas.style.cursor = 'default';
    };

    const recenterCurvesSeamless = () => {
      if (state.curveCount === 1) {
        const shift = state.curveX.m;
        if (Math.abs(shift) > 1e-6) {
          state.curveX.m = 0;
          camera.xMin -= shift;
          camera.xMax -= shift;
        }
        return;
      }
      const reqMin = Math.min(
        state.curveX.m - NORM_REQ_Z_SPAN * state.curveX.sigma,
        state.curveY.m - NORM_REQ_Z_SPAN * state.curveY.sigma
      );
      const reqMax = Math.max(
        state.curveX.m + NORM_REQ_Z_SPAN * state.curveX.sigma,
        state.curveY.m + NORM_REQ_Z_SPAN * state.curveY.sigma
      );
      const boxCenter = 0.5 * (reqMin + reqMax);
      if (Math.abs(boxCenter) > 1e-6) {
        state.curveX.m -= boxCenter;
        state.curveY.m -= boxCenter;
        camera.xMin -= boxCenter;
        camera.xMax -= boxCenter;
      }
    };

    const syncCameraImmediate = () => {
      cancelCameraAnim();
      const t = normComputeTargetCamera(state);
      camera.xMin = t.xMin;
      camera.xMax = t.xMax;
      camera.yMax = t.yMax;
    };

    const renderStudio = () => {
      if (!this.isNormalStudioOpen) return;
      const effBodyScale = Math.max(0.25, Number(bodyScale) || 1);
      const cssW = Math.round(NORM_LOGICAL_W * effBodyScale) || mainCanvas.clientWidth;
      const cssH = Math.round(NORM_LOGICAL_H * effBodyScale) || mainCanvas.clientHeight;
      if (!cssW || !cssH) return;

      const dpr = (typeof this._getToolkitCanvasRenderDpr === 'function')
        ? this._getToolkitCanvasRenderDpr(NORM_LOGICAL_W, NORM_LOGICAL_H, effBodyScale, 3.5)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2.0));
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));
      if (mainCanvas.width !== pxW || mainCanvas.height !== pxH) {
        mainCanvas.width = pxW;
        mainCanvas.height = pxH;
      }
      ctx.setTransform(pxW / NORM_LOGICAL_W, 0, 0, pxH / NORM_LOGICAL_H, 0, 0);
      ctx.clearRect(0, 0, NORM_LOGICAL_W, NORM_LOGICAL_H);

      const absorbId = isReplayLocked()
        ? replayAbsorbLineId
        : ((dragState && dragState.type === 'move_line' && dragState.absorbToMean) ? dragState.lineId : null);

      normRenderVectorScene(ctx, state, NORM_LOGICAL_W, NORM_LOGICAL_H, {
        forCard: false,
        isLight: isLightUiTheme(),
        camera,
        absorbLineId: absorbId,
        dragState: isReplayLocked() ? null : dragState,
        dragPreview,
        dragHintBadge: isReplayLocked() ? null : dragHintBadge,
        holdTooltip,
        hoverItem: isReplayLocked() ? null : hoverItem,
        selectedLineId: isReplayLocked() ? null : selectedLineId,
        isTempMagnetUnlocked: isReplayLocked() ? replayTempMagnetOff : (holdBypassMagnet || altBypassMagnet),
        lineDeleteZoneMap
      });
    };

    const requestRender = () => {
      if (!this.isNormalStudioOpen || isReplayLocked()) return;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        renderStudio();
      });
    };

    const animateCameraToTarget = (durationMs = 175) => {
      cancelCameraAnim();
      const target = normComputeTargetCamera(state);
      const sXMin = camera.xMin;
      const sXMax = camera.xMax;
      const sYMax = camera.yMax;

      if (
        Math.abs(target.xMin - sXMin) < 1e-3 &&
        Math.abs(target.xMax - sXMax) < 1e-3 &&
        Math.abs(target.yMax - sYMax) < 1e-3
      ) {
        camera.xMin = target.xMin;
        camera.xMax = target.xMax;
        camera.yMax = target.yMax;
        requestRender();
        recordNormalStudioAudioState(true);
        return;
      }

      const startTs = performance.now();
      const step = (now) => {
        if (!this.isNormalStudioOpen || isReplayLocked()) {
          camera.animRaf = 0;
          return;
        }
        const p = normClamp((now - startTs) / durationMs, 0, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        camera.xMin = sXMin + (target.xMin - sXMin) * ease;
        camera.xMax = sXMax + (target.xMax - sXMax) * ease;
        camera.yMax = sYMax + (target.yMax - sYMax) * ease;
        renderStudio();
        if (p < 1) {
          recordNormalStudioAudioState(false);
          camera.animRaf = requestAnimationFrame(step);
        } else {
          camera.animRaf = 0;
          recordNormalStudioAudioState(true);
        }
      };
      camera.animRaf = requestAnimationFrame(step);
    };

    const getMergedPhysicalRuns = (curveKey, absorbId = null) => {
      const shadeSet = curveKey === 'Y' ? state.shadedY : state.shadedX;
      if (!shadeSet || shadeSet.size === 0) return [];
      const slots = normGetCurvePartitions(state, curveKey, camera, absorbId);
      const runs = [];
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        if (!shadeSet.has(sl.key)) continue;
        const prev = runs.length > 0 ? runs[runs.length - 1] : null;
        if (prev && Math.abs(prev.hi - sl.lo) < 1e-3) {
          prev.hi = sl.hi;
        } else {
          runs.push({ lo: sl.lo, hi: sl.hi });
        }
      }
      return runs;
    };

    const rebuildShadeSetFromRuns = (curveKey, prevRuns, isAdded, absorbId = null) => {
      const nextSet = new Set();
      if (!prevRuns || prevRuns.length === 0) return nextSet;
      const newSlots = normGetCurvePartitions(state, curveKey, camera, absorbId);
      for (let s = 0; s < newSlots.length; s++) {
        const ns = newSlots[s];
        if (isAdded) {
          const mid = 0.5 * (ns.lo + ns.hi);
          if (prevRuns.some((iv) => mid > iv.lo + 1e-4 && mid < iv.hi - 1e-4)) {
            nextSet.add(ns.key);
          }
        } else {
          let covered = 0;
          for (let r = 0; r < prevRuns.length; r++) {
            const iv = prevRuns[r];
            const oLo = Math.max(ns.lo, iv.lo);
            const oHi = Math.min(ns.hi, iv.hi);
            if (oHi > oLo) covered += (oHi - oLo);
          }
          if (covered >= (ns.hi - ns.lo) * 0.85) {
            nextSet.add(ns.key);
          }
        }
      }
      return nextSet;
    };

    const mutateBoundariesPreservingShade = (mutatorFn, nextAbsorbId = null) => {
      const curAbsorb = (dragState && dragState.type === 'move_line' && dragState.absorbToMean) ? dragState.lineId : null;
      const oldX = getMergedPhysicalRuns('X', curAbsorb);
      const oldY = getMergedPhysicalRuns('Y', curAbsorb);
      const prevCount = state.lines.length - (curAbsorb ? 1 : 0) + state.activeIntersections.size;

      mutatorFn();

      const nextCount = state.lines.length - (nextAbsorbId ? 1 : 0) + state.activeIntersections.size;
      const isAdded = nextCount >= prevCount;
      state.shadedX = rebuildShadeSetFromRuns('X', oldX, isAdded, nextAbsorbId);
      state.shadedY = rebuildShadeSetFromRuns('Y', oldY, isAdded, nextAbsorbId);
    };

    const resolveLineZWithMagnet = (owner, rawWx, excludeLineId = null, viewBounds = null) => {
      const c = normGetCurveObj(state, owner);
      const vb = viewBounds || camera;
      const edgePad = (vb.xMax - vb.xMin) * 0.012;
      const clampedWx = normClamp(rawWx, vb.xMin + edgePad, vb.xMax - edgePad);
      const rawZ = (clampedWx - c.m) / c.sigma;

      if (!isEffectiveMagnetOn()) {
        if (Math.abs(rawZ) < 0.055) {
          return { z: 0, absorbToMean: true, label: '놓으면 삭제' };
        }
        if (state.exportLabels) {
          const sign = rawZ < 0 ? -1 : 1;
          const az = Math.abs(rawZ);
          let absSnap;
          if (Math.abs(az - 1.96) <= 0.024) absSnap = 1.96;
          else if (Math.abs(az - 2.58) <= 0.024) absSnap = 2.58;
          else absSnap = Math.max(0.1, Math.round(az * 10) / 10);

          const safeZ = sign * absSnap;
          const prefix = (holdBypassMagnet || altBypassMagnet) ? '자석 해제 · ' : '';
          const suffix = absSnap === 1.96 ? ' (95%)' : (absSnap === 2.58 ? ' (99%)' : '');
          return {
            z: safeZ,
            absorbToMean: false,
            snapped: false,
            label: prefix + normFormatZText(safeZ) + suffix
          };
        }
        return {
          z: rawZ,
          absorbToMean: false,
          snapped: false,
          label: (holdBypassMagnet || altBypassMagnet) ? '자석 해제' : ''
        };
      }

      if (Math.abs(rawZ) < 0.06) {
        return { z: 0, absorbToMean: true, label: '놓으면 삭제' };
      }

      const candidates = [];
      for (let i = 0; i < state.lines.length; i++) {
        const other = state.lines[i];
        if (other.id === excludeLineId) continue;
        if (other.owner === owner && Math.abs(other.z) > 0.08) {
          candidates.push({
            z: -other.z,
            threshZ: 0.085,
            label: state.exportLabels ? `대칭 (${normFormatZText(-other.z)})` : '평균 대칭',
            kind: 'symmetry',
            mirrorWx: normLineToWorldX(state, other),
            meanWx: c.m
          });
        }
      }

      if (state.curveCount === 2) {
        const inters = normComputeIntersections(state, vb);
        for (let i = 0; i < inters.length; i++) {
          const pt = inters[i];
          const zInt = (pt.x - c.m) / c.sigma;
          candidates.push({
            z: zInt,
            threshZ: 0.09,
            label: '교점',
            kind: 'intersection'
          });
        }
        const otherOwner = owner === 'Y' ? 'X' : 'Y';
        const otherC = normGetCurveObj(state, otherOwner);
        const zOtherMean = (otherC.m - c.m) / c.sigma;
        if (Math.abs(zOtherMean) > 0.1) {
          candidates.push({
            z: zOtherMean,
            threshZ: 0.08,
            label: '평균선 일치',
            kind: 'other_mean'
          });
        }
      }

      if (state.exportLabels) {
        let geomBest = null;
        let geomDist = Infinity;
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          const d = Math.abs(rawZ - cand.z);
          if (d <= cand.threshZ && d < geomDist) {
            geomBest = cand;
            geomDist = d;
          }
        }
        if (geomBest) {
          return {
            z: geomBest.z,
            absorbToMean: false,
            snapped: true,
            kind: geomBest.kind,
            label: geomBest.label,
            mirrorWx: geomBest.mirrorWx,
            meanWx: geomBest.meanWx
          };
        }

        const sign = rawZ < 0 ? -1 : 1;
        const az = Math.abs(rawZ);
        if (az < 0.25) {
          return { z: 0, absorbToMean: true, label: '놓으면 삭제' };
        }

        let snappedAbsZ = 3.0;
        if (az < 0.75) snappedAbsZ = 0.5;
        else if (az < 1.25) snappedAbsZ = 1.0;
        else if (az < 1.75) snappedAbsZ = 1.5;
        else if (az < 2.25) snappedAbsZ = 2.0;
        else if (az < 2.75) snappedAbsZ = 2.5;
        else snappedAbsZ = 3.0;

        const finalZ = sign * snappedAbsZ;
        return {
          z: finalZ,
          absorbToMean: false,
          snapped: true,
          kind: 'z_tick',
          label: normFormatZText(finalZ)
        };
      }

      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < candidates.length; i++) {
        const cand = candidates[i];
        const dist = Math.abs(rawZ - cand.z);
        if (dist <= cand.threshZ && dist < bestDist) {
          best = cand;
          bestDist = dist;
        }
      }
      if (best) {
        return {
          z: best.z,
          absorbToMean: false,
          snapped: true,
          kind: best.kind,
          label: best.label,
          mirrorWx: best.mirrorWx,
          meanWx: best.meanWx
        };
      }
      return { z: rawZ, absorbToMean: false, snapped: false, label: '' };
    };

    const getLocalLogicalPt = (clientX, clientY) => {
      const r = mainCanvas.getBoundingClientRect();
      const rw = Math.max(1, r.width);
      const rh = Math.max(1, r.height);
      return {
        x: (clientX - r.left) * (NORM_LOGICAL_W / rw),
        y: (clientY - r.top) * (NORM_LOGICAL_H / rh),
        w: NORM_LOGICAL_W,
        h: NORM_LOGICAL_H
      };
    };

    // 확정 규칙 2번: 전 구간(봉우리 안쪽~꼬리 끝까지) 일관되게 [위쪽 클릭 = 높은 그래프 / 겹친 아래쪽 클릭 = 낮은 그래프]
    const findRegionSlotAt = (pt, geom) => {
      const wx = geom.pxToX(pt.x);
      if (wx <= geom.xMin || wx >= geom.xMax || pt.y > geom.baseY + 2) return null;

      let chosen = null;
      if (state.curveCount === 1) {
        const yX = normEvalCurve(state, 'X', wx);
        const pyX = geom.yToPx(yX);
        const zX = Math.abs((wx - state.curveX.m) / state.curveX.sigma);
        if (pt.y >= pyX || (pt.y >= geom.baseY - 24 && zX <= 3.35)) {
          chosen = 'X';
        }
      } else {
        const yX = normEvalCurve(state, 'X', wx);
        const yY = normEvalCurve(state, 'Y', wx);
        const pyX = geom.yToPx(yX);
        const pyY = geom.yToPx(yY);

        const highOwner = yX >= yY ? 'X' : 'Y';
        const lowOwner = yX >= yY ? 'Y' : 'X';
        const pyHigh = Math.min(pyX, pyY);
        const pyLow = Math.max(pyX, pyY);

        const cHigh = normGetCurveObj(state, highOwner);
        const cLow = normGetCurveObj(state, lowOwner);
        const okHigh = (geom.baseY - pyHigh >= 2.0) || (Math.abs((wx - cHigh.m) / cHigh.sigma) <= 3.35);
        const okLow = (geom.baseY - pyLow >= 2.0) || (Math.abs((wx - cLow.m) / cLow.sigma) <= 3.35);

        if (okHigh && okLow) {
          const topHigh = Math.min(pyHigh, geom.baseY - 22);
          const topLow = Math.min(pyLow, Math.max(geom.baseY - 11, 0.5 * (topHigh + geom.baseY)));
          if (pt.y >= topLow) chosen = lowOwner;
          else if (pt.y >= topHigh) chosen = highOwner;
        } else if (okHigh) {
          const topHigh = Math.min(pyHigh, geom.baseY - 22);
          if (pt.y >= topHigh) chosen = highOwner;
        }
      }

      if (!chosen) return null;
      const curAbsorb = (dragState && dragState.type === 'move_line' && dragState.absorbToMean) ? dragState.lineId : null;
      const slots = normGetCurvePartitions(state, chosen, camera, curAbsorb);
      for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        if (wx >= sl.lo && wx <= sl.hi) {
          return { curveKey: chosen, slotKey: sl.key, lo: sl.lo, hi: sl.hi };
        }
      }
      return null;
    };

    const hitTestStudio = (pt) => {
      const geom = normComputeGeometry(state, NORM_LOGICAL_W, NORM_LOGICAL_H, { forCard: false, camera });
      const owners = state.curveCount === 2 ? ['X', 'Y'] : ['X'];

      for (let i = 0; i < owners.length; i++) {
        const ow = owners[i];
        const c = normGetCurveObj(state, ow);
        const px = geom.xToPx(c.m);
        const py = geom.yToPx(normEvalCurve(state, ow, c.m));
        if (Math.hypot(pt.x - px, pt.y - py) <= 19) {
          return { type: 'peak', owner: ow };
        }
      }

      for (let i = 0; i < owners.length; i++) {
        const ow = owners[i];
        const kb = normGetMeanHouseKnobBox(state, geom, ow);
        if (
          pt.x >= kb.cx - kb.halfW - 6 && pt.x <= kb.cx + kb.halfW + 6 &&
          pt.y >= kb.tipY - 1 && pt.y <= kb.botY + 7
        ) {
          return { type: 'mean_knob', owner: ow };
        }
      }

      let bestDelId = null;
      let bestDelDist = 13.5;
      for (const [lineId, delPos] of lineDeleteZoneMap.entries()) {
        const d = Math.hypot(pt.x - delPos.x, pt.y - delPos.y);
        if (d <= bestDelDist) {
          bestDelId = lineId;
          bestDelDist = d;
        }
      }
      if (bestDelId) {
        return { type: 'line_del', lineId: bestDelId };
      }

      let bestLine = null;
      let bestDist = 13.5;
      for (let i = 0; i < state.lines.length; i++) {
        const ln = state.lines[i];
        if (state.curveCount === 1 && ln.owner === 'Y') continue;
        if (dragState && dragState.type === 'move_line' && dragState.lineId === ln.id && dragState.absorbToMean) continue;
        const wx = normLineToWorldX(state, ln);
        const lx = geom.xToPx(wx);
        const pinD = Math.hypot(pt.x - lx, pt.y - geom.baseY);

        if (pinD <= bestDist) {
          bestLine = ln;
          bestDist = pinD;
          continue;
        }

        const delP = lineDeleteZoneMap.get(ln.id);
        const maxZoneY = delP ? (delP.y + 13) : (geom.baseY + 34);
        if (pt.y >= geom.baseY - 10 && pt.y <= maxZoneY && Math.abs(pt.x - lx) <= Math.min(13, bestDist)) {
          bestLine = ln;
          bestDist = Math.abs(pt.x - lx);
        }
      }
      if (bestLine) {
        return { type: 'line', lineId: bestLine.id };
      }

      if (state.curveCount === 2) {
        const inters = normComputeIntersections(state, geom);
        for (let i = 0; i < inters.length; i++) {
          const ptI = inters[i];
          const ix = geom.xToPx(ptI.x);
          const iy = geom.yToPx(ptI.y);
          if (Math.hypot(pt.x - ix, pt.y - iy) <= 12.5) {
            return { type: 'intersect', id: ptI.id };
          }
        }
      }

      const reg = findRegionSlotAt(pt, geom);
      if (reg) {
        return { type: 'region', ...reg };
      }

      return null;
    };

    const buildAreaTooltipAtRegion = (reg, pt) => {
      const runs = normGetConnectedShadedRuns(state, reg.curveKey, camera, null);
      const targetRun = runs.find((r) => r.slotKeys.includes(reg.slotKey));
      if (!targetRun) return null;

      const c = normGetCurveObj(state, reg.curveKey);
      const zLo = targetRun.isLeftInf ? -Infinity : (targetRun.lo - c.m) / c.sigma;
      const zHi = targetRun.isRightInf ? Infinity : (targetRun.hi - c.m) / c.sigma;
      const prob = Math.max(0, normTextbookStdCdf(zHi) - normTextbookStdCdf(zLo));

      let rangeStr = '';
      if (!isFinite(zLo) && !isFinite(zHi)) rangeStr = '전체 영역';
      else if (!isFinite(zLo)) rangeStr = `Z ≤ ${normFormatZText(zHi)}`;
      else if (!isFinite(zHi)) rangeStr = `Z ≥ ${normFormatZText(zLo)}`;
      else rangeStr = `${normFormatZText(zLo)} ≤ Z ≤ ${normFormatZText(zHi)}`;

      let extraPct = '';
      if (Math.abs(prob - 0.95) < 0.0008) extraPct = ' (95%)';
      else if (Math.abs(prob - 0.99) < 0.0008) extraPct = ' (99%)';

      return {
        px: pt.x,
        py: pt.y,
        probText: prob.toFixed(4) + extraPct,
        subText: rangeStr,
        owner: reg.curveKey === 'Y' ? 'Y' : 'X'
      };
    };

    const updateCursor = () => {
      if (dragState) {
        mainCanvas.style.cursor = dragState.type === 'region_tap' ? 'pointer' : 'grabbing';
        return;
      }
      if (!hoverItem) {
        mainCanvas.style.cursor = 'default';
      } else if (hoverItem.type === 'peak' || hoverItem.type === 'line' || hoverItem.type === 'mean_knob') {
        mainCanvas.style.cursor = 'grab';
      } else if (hoverItem.type === 'line_del' || hoverItem.type === 'intersect' || hoverItem.type === 'region') {
        mainCanvas.style.cursor = 'pointer';
      } else {
        mainCanvas.style.cursor = 'default';
      }
    };

    const getNormalStudioCardState = () => ({
      v: 1,
      curveCount: state.curveCount === 2 ? 2 : 1,
      magnetOn: Boolean(state.magnetOn),
      exportLabels: Boolean(state.exportLabels),
      curveX: { m: r4(state.curveX.m), sigma: r4(state.curveX.sigma), meanSolid: Boolean(state.curveX.meanSolid) },
      curveY: { m: r4(state.curveY.m), sigma: r4(state.curveY.sigma), meanSolid: Boolean(state.curveY.meanSolid) },
      lines: state.lines
        .filter((ln) => state.curveCount === 2 || ln.owner === 'X')
        .map((ln) => ({ id: String(ln.id), owner: ln.owner === 'Y' ? 'Y' : 'X', z: r4(ln.z) })),
      activeIntersections: state.curveCount === 2 ? Array.from(state.activeIntersections) : [],
      shadedX: Array.from(state.shadedX),
      shadedY: state.curveCount === 2 ? Array.from(state.shadedY) : []
    });

    const applyNormalStudioCardState = (srcState) => {
      state = normNormalizeStateData(srcState);
      let maxNum = 0;
      for (let i = 0; i < state.lines.length; i++) {
        const m = /^L(\d+)$/.exec(state.lines[i].id);
        if (m) maxNum = Math.max(maxNum, Number(m[1]) || 0);
      }
      lineSeq = maxNum + 1;
      recenterCurvesSeamless();
      syncCameraImmediate();
    };

    const closeModal = (closeOpts = null) => {
      if (!this.isNormalStudioOpen) return;
      this.isNormalStudioOpen = false;
      const fromSession = Boolean(closeOpts && closeOpts.fromSession);
      const fromReplay = Boolean(closeOpts && closeOpts.fromReplay);
      const immediate = Boolean((closeOpts && closeOpts.immediate) || fromReplay || isReplayLocked());

      resetTransientInputState();
      lastAppliedReplayStaticSig = '';

      if (btnArchive) {
        btnArchive.style.display = '';
      }
      modal.classList.remove('show');
      if (immediate) {
        modal.style.display = 'none';
      } else {
        setTimeout(() => {
          if (!modal.classList.contains('show')) {
            modal.style.display = 'none';
          }
        }, 180);
      }

      if (!fromSession && typeof this.closeToolkitModalSession === 'function') {
        this.closeToolkitModalSession('normal_dist_studio');
      }
    };

    const openModal = (initialState = null) => {
      if (typeof this._syncToolkitModalReplayMount === 'function') {
        this._syncToolkitModalReplayMount(modal, false);
      }
      this._toolkitModalOpenedByReplay = false;
      resetTransientInputState();

      const hasValidState = Boolean(
        initialState &&
        typeof initialState === 'object' &&
        !(typeof Event !== 'undefined' && initialState instanceof Event) &&
        initialState.curveX &&
        typeof initialState.curveX.sigma === 'number'
      );

      if (hasValidState) {
        applyNormalStudioCardState(initialState);
      } else {
        state = normNormalizeStateData(null);
        lineSeq = 1;
        recenterCurvesSeamless();
        syncCameraImmediate();
      }

      const openedFromViewer = Boolean(
        typeof this._isViewerOrReplayBlockingEdit === 'function' &&
        this._isViewerOrReplayBlockingEdit()
      );
      if (btnArchive) {
        btnArchive.style.display = openedFromViewer ? 'none' : '';
      }

      this.isNormalStudioOpen = true;
      lastAppliedReplayStaticSig = '';
      modal.style.display = 'flex';
      modal.classList.add('show');
      syncNormalStudioScale();
      syncBottomDock();
      renderStudio();

      if (typeof this.openToolkitModalSession === 'function') {
        this.openToolkitModalSession('normal_dist_studio', () => closeModal({ fromSession: true }));
      }

      requestAnimationFrame(() => {
        if (!this.isNormalStudioOpen || isReplayLocked()) return;
        syncNormalStudioScale();
        syncBottomDock();
        renderStudio();
        recordNormalStudioAudioState(true);
      });
    };

    // 포인터 조작
    mainCanvas.addEventListener('pointerdown', (e) => {
      if (isReplayLocked()) return;
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      clearAreaHoldTimer();
      clearExistingLineHoldTimer();
      holdBypassMagnet = false;
      syncMagnetVisualState();
      holdTooltip = null;

      const pt = getLocalLogicalPt(e.clientX, e.clientY);
      const hit = hitTestStudio(pt);

      if (!hit) {
        if (selectedLineId) {
          selectedLineId = null;
          requestRender();
        }
        return;
      }

      if (hit.type === 'line_del') {
        mutateBoundariesPreservingShade(() => {
          state.lines = state.lines.filter((l) => l.id !== hit.lineId);
        });
        if (selectedLineId === hit.lineId) selectedLineId = null;
        hoverItem = null;
        renderStudio();
        recordNormalStudioAudioState(true);
        return;
      }

      if (hit.type === 'peak') {
        cancelCameraAnim();
        selectedLineId = null;
        const startGeom = normComputeGeometry(state, NORM_LOGICAL_W, NORM_LOGICAL_H, { forCard: false, camera });
        const c = normGetCurveObj(state, hit.owner);
        const startPeakY = normEvalCurve(state, hit.owner, c.m);
        const startPeakPx = startGeom.xToPx(c.m);
        const startPeakPy = startGeom.yToPx(startPeakY);
        dragState = {
          pointerId: e.pointerId,
          type: 'peak',
          owner: hit.owner,
          startCam: { xMin: camera.xMin, xMax: camera.xMax, yMax: NORM_Y_CEIL_WORLD },
          grabOffsetX: pt.x - startPeakPx,
          grabOffsetY: pt.y - startPeakPy
        };
        try { mainCanvas.setPointerCapture(e.pointerId); } catch (_) { }
        updateCursor();
        renderStudio();
        recordNormalStudioAudioState(true);
        return;
      }

      if (hit.type === 'mean_knob') {
        cancelCameraAnim();
        selectedLineId = null;
        dragPreview = null;
        dragState = {
          pointerId: e.pointerId,
          type: 'pull_from_mean',
          owner: hit.owner,
          startX: pt.x,
          movedBeyondClick: false,
          baseRunsX: getMergedPhysicalRuns('X', null),
          baseRunsY: getMergedPhysicalRuns('Y', null)
        };
        try { mainCanvas.setPointerCapture(e.pointerId); } catch (_) { }
        updateCursor();
        renderStudio();
        recordNormalStudioAudioState(true);
        return;
      }

      if (hit.type === 'line') {
        cancelCameraAnim();
        const ln = state.lines.find((l) => l.id === hit.lineId);
        if (ln) {
          selectedLineId = e.pointerType === 'mouse' ? null : ln.id;
          dragState = {
            pointerId: e.pointerId,
            pointerType: e.pointerType || 'mouse',
            type: 'move_line',
            lineId: ln.id,
            isNewlyPulled: false,
            startX: pt.x,
            startY: pt.y,
            hasMoved: false,
            hasMovedBeforeHold: false,
            absorbToMean: false,
            lastSnap: null
          };
          try { mainCanvas.setPointerCapture(e.pointerId); } catch (_) { }

          if (state.magnetOn) {
            existingLineHoldTimer = setTimeout(() => {
              existingLineHoldTimer = 0;
              if (this.isNormalStudioOpen && !isReplayLocked() && dragState && dragState.type === 'move_line' && !dragState.isNewlyPulled && !dragState.hasMovedBeforeHold) {
                holdBypassMagnet = true;
                syncMagnetVisualState();
                dragHintBadge = { wx: normLineToWorldX(state, ln), text: '자석 해제 · 자유롭게 이동하세요' };
                renderStudio();
                recordNormalStudioAudioState(true);
              }
            }, 340);
          }

          updateCursor();
          renderStudio();
          recordNormalStudioAudioState(true);
          return;
        }
      }

      if (hit.type === 'intersect') {
        selectedLineId = null;
        mutateBoundariesPreservingShade(() => {
          if (state.activeIntersections.has(hit.id)) state.activeIntersections.delete(hit.id);
          else state.activeIntersections.add(hit.id);
        });
        renderStudio();
        recordNormalStudioAudioState(true);
        return;
      }

      if (hit.type === 'region') {
        selectedLineId = null;
        const shadeSet = hit.curveKey === 'Y' ? state.shadedY : state.shadedX;
        const alreadyShaded = shadeSet.has(hit.slotKey);

        dragState = {
          pointerId: e.pointerId,
          type: 'region_tap',
          curveKey: hit.curveKey,
          slotKey: hit.slotKey,
          alreadyShaded,
          startX: pt.x,
          startY: pt.y,
          cancelledByMove: false,
          holdTriggered: false
        };
        try { mainCanvas.setPointerCapture(e.pointerId); } catch (_) { }

        if (alreadyShaded) {
          areaHoldTimer = setTimeout(() => {
            areaHoldTimer = 0;
            if (this.isNormalStudioOpen && !isReplayLocked() && dragState && dragState.type === 'region_tap' && !dragState.cancelledByMove) {
              dragState.holdTriggered = true;
              holdTooltip = buildAreaTooltipAtRegion(hit, pt);
              renderStudio();
              recordNormalStudioAudioState(true);
            }
          }, 260);
        }
      }
    });

    mainCanvas.addEventListener('pointermove', (e) => {
      if (isReplayLocked()) return;
      const pt = getLocalLogicalPt(e.clientX, e.clientY);
      const geom = normComputeGeometry(state, NORM_LOGICAL_W, NORM_LOGICAL_H, { forCard: false, camera });

      if (!dragState) {
        if (e.pointerType === 'mouse' && selectedLineId) {
          selectedLineId = null;
        }
        const prev = hoverItem;
        hoverItem = hitTestStudio(pt);
        updateCursor();
        const prevKey = prev ? `${prev.type}:${prev.lineId || prev.owner || prev.id || ''}` : '';
        const nextKey = hoverItem ? `${hoverItem.type}:${hoverItem.lineId || hoverItem.owner || hoverItem.id || ''}` : '';
        if (prevKey !== nextKey && (prevKey !== '' || nextKey !== '')) {
          requestRender();
        }
        return;
      }

      if (dragState.type === 'pull_from_mean') {
        const dx = Math.abs(pt.x - dragState.startX);
        if (!dragState.movedBeyondClick && dx < 5) return;
        dragState.movedBeyondClick = true;

        const owner = dragState.owner;
        const c = normGetCurveObj(state, owner);
        const rawWx = geom.pxToX(pt.x);
        const rawZ = (rawWx - c.m) / c.sigma;
        const res = resolveLineZWithMagnet(owner, rawWx, null, geom);
        const occupied = !res.absorbToMean && state.lines.some((o) => o.owner === owner && Math.abs(o.z - res.z) < 1e-3);

        if (res.absorbToMean || occupied) {
          dragPreview = Math.abs(rawZ) >= 0.035 ? { owner, wx: rawWx } : null;
          dragHintBadge = null;
          requestRender();
          recordNormalStudioAudioState(false);
          return;
        }

        dragPreview = null;
        const baseRunsX = dragState.baseRunsX || getMergedPhysicalRuns('X', null);
        const baseRunsY = dragState.baseRunsY || getMergedPhysicalRuns('Y', null);
        const newLn = { id: 'L' + (lineSeq++), owner, z: res.z };
        state.lines.push(newLn);
        state.shadedX = rebuildShadeSetFromRuns('X', baseRunsX, true, null);
        state.shadedY = rebuildShadeSetFromRuns('Y', baseRunsY, true, null);
        selectedLineId = null;
        dragState = {
          pointerId: dragState.pointerId,
          pointerType: e.pointerType || 'mouse',
          type: 'move_line',
          lineId: newLn.id,
          isNewlyPulled: true,
          baseRunsX,
          baseRunsY,
          hasMoved: true,
          absorbToMean: false,
          lastSnap: res
        };
        dragHintBadge = res.label ? { wx: normLineToWorldX(state, newLn), text: res.label } : null;
        updateCursor();
        renderStudio();
        recordNormalStudioAudioState(true);
        return;
      }

      if (dragState.type === 'move_line') {
        if (!dragState.isNewlyPulled) {
          if (Math.hypot(pt.x - dragState.startX, pt.y - dragState.startY) >= 5) {
            dragState.hasMoved = true;
            if (!dragState.hasMovedBeforeHold && !holdBypassMagnet) {
              dragState.hasMovedBeforeHold = true;
              clearExistingLineHoldTimer();
            }
          }
        }

        const ln = state.lines.find((l) => l.id === dragState.lineId);
        if (!ln) return;
        const c = normGetCurveObj(state, ln.owner);
        const rawWx = geom.pxToX(pt.x);
        const rawZ = (rawWx - c.m) / c.sigma;
        const delMargin = geom.xSpan * 0.011;

        const syncNewLineBaseShade = (absorbId) => {
          if (dragState.isNewlyPulled && dragState.baseRunsX && dragState.baseRunsY) {
            state.shadedX = rebuildShadeSetFromRuns('X', dragState.baseRunsX, true, absorbId);
            state.shadedY = rebuildShadeSetFromRuns('Y', dragState.baseRunsY, true, absorbId);
          }
        };

        const applyExistingLineTransition = (nextAbsorb, nextZ) => {
          if (dragState.isNewlyPulled) {
            dragState.absorbToMean = nextAbsorb;
            if (typeof nextZ === 'number') ln.z = nextZ;
            syncNewLineBaseShade(nextAbsorb ? ln.id : null);
            return;
          }
          const prevAbsorb = Boolean(dragState.absorbToMean);
          const crossedSibling = (typeof nextZ === 'number') && state.lines.some((o) => (
            o.id !== ln.id &&
            o.owner === ln.owner &&
            ((ln.z < o.z && nextZ > o.z) || (ln.z > o.z && nextZ < o.z))
          ));
          if (prevAbsorb !== nextAbsorb || crossedSibling) {
            mutateBoundariesPreservingShade(() => {
              dragState.absorbToMean = nextAbsorb;
              if (typeof nextZ === 'number') ln.z = nextZ;
            }, nextAbsorb ? ln.id : null);
          } else {
            dragState.absorbToMean = nextAbsorb;
            if (typeof nextZ === 'number') ln.z = nextZ;
          }
        };

        if (rawWx <= geom.xMin + delMargin || rawWx >= geom.xMax - delMargin) {
          applyExistingLineTransition(true, null);
          dragState.lastSnap = null;
          dragPreview = null;
          const badgeMargin = geom.xSpan * 0.06;
          dragHintBadge = { wx: normClamp(rawWx, geom.xMin + badgeMargin, geom.xMax - badgeMargin), text: '놓으면 삭제' };
          requestRender();
          recordNormalStudioAudioState(false);
          return;
        }

        const res = resolveLineZWithMagnet(ln.owner, rawWx, ln.id, geom);
        const duplicate = !res.absorbToMean && state.lines.some((o) => o.id !== ln.id && o.owner === ln.owner && Math.abs(o.z - res.z) < 1e-3);

        if (res.absorbToMean) {
          applyExistingLineTransition(true, null);
          dragState.lastSnap = null;
          dragPreview = Math.abs(rawZ) >= 0.035 ? { owner: ln.owner, wx: rawWx } : null;
          dragHintBadge = !dragState.isNewlyPulled ? { wx: c.m, text: '놓으면 삭제' } : null;
          requestRender();
          recordNormalStudioAudioState(false);
          return;
        }

        if (duplicate) {
          applyExistingLineTransition(true, null);
          dragState.lastSnap = null;
          dragPreview = { owner: ln.owner, wx: rawWx };
          dragHintBadge = null;
          requestRender();
          recordNormalStudioAudioState(false);
          return;
        }

        applyExistingLineTransition(false, res.z);
        dragState.lastSnap = res;
        dragPreview = null;
        dragHintBadge = res.label ? { wx: normLineToWorldX(state, ln), text: res.label } : null;
        requestRender();
        recordNormalStudioAudioState(false);
        return;
      }

      if (dragState.type === 'peak') {
        const c = normGetCurveObj(state, dragState.owner);
        const fixedGeom = normComputeGeometry(state, NORM_LOGICAL_W, NORM_LOGICAL_H, {
          forCard: false,
          viewXMin: dragState.startCam.xMin,
          viewXMax: dragState.startCam.xMax,
          viewYMax: NORM_Y_CEIL_WORLD
        });
        const adjX = pt.x - dragState.grabOffsetX;
        const adjY = pt.y - dragState.grabOffsetY;

        const other = state.curveCount === 2 ? normGetCurveObj(state, dragState.owner === 'Y' ? 'X' : 'Y') : null;
        let nextM = state.curveCount === 1
          ? 0
          : normClamp(fixedGeom.pxToX(adjX), other.m - NORM_MAX_CURVE_GAP, other.m + NORM_MAX_CURVE_GAP);

        const targetPeakY = Math.max(0.05, fixedGeom.pxToY(adjY));
        let nextSigma = normClamp(1 / (targetPeakY * NORM_SQRT_2PI), NORM_SIGMA_MIN, NORM_SIGMA_MAX);
        dragHintBadge = null;

        if (isEffectiveMagnetOn()) {
          if (state.curveCount === 2 && other) {
            if (Math.abs(nextM - other.m) < 0.085) {
              nextM = other.m;
              dragHintBadge = { wx: nextM, text: '평균 일치' };
            }
          }
          if (Math.abs(nextSigma - 1.0) < 0.032) {
            nextSigma = 1.0;
          } else if (state.curveCount === 2 && other) {
            if (Math.abs(nextSigma - other.sigma) < 0.038) {
              nextSigma = other.sigma;
              dragHintBadge = { wx: nextM, text: '표준편차 일치' };
            }
          }
        }

        c.m = nextM;
        c.sigma = nextSigma;

        camera.xMin = dragState.startCam.xMin;
        camera.xMax = dragState.startCam.xMax;
        camera.yMax = NORM_Y_CEIL_WORLD;

        requestRender();
        recordNormalStudioAudioState(false);
        return;
      }

      if (dragState.type === 'region_tap') {
        const dist = Math.hypot(pt.x - dragState.startX, pt.y - dragState.startY);
        if (dragState.holdTriggered) {
          if (holdTooltip) {
            holdTooltip.px = pt.x;
            holdTooltip.py = pt.y;
            requestRender();
            recordNormalStudioAudioState(false);
          }
        } else if (dist > 10) {
          dragState.cancelledByMove = true;
          clearAreaHoldTimer();
        }
      }
    });

    const endPointer = (e) => {
      if (isReplayLocked()) return;
      clearAreaHoldTimer();
      clearExistingLineHoldTimer();
      holdBypassMagnet = false;
      syncMagnetVisualState();

      if (!dragState) {
        if (holdTooltip) {
          holdTooltip = null;
          renderStudio();
          recordNormalStudioAudioState(true);
        }
        return;
      }

      const act = dragState;
      try { mainCanvas.releasePointerCapture(act.pointerId); } catch (_) { }
      dragState = null;
      dragHintBadge = null;
      dragPreview = null;

      if (act.type === 'peak') {
        holdTooltip = null;
        recenterCurvesSeamless();
        if (e) hoverItem = hitTestStudio(getLocalLogicalPt(e.clientX, e.clientY));
        updateCursor();
        animateCameraToTarget(175);
        return;
      }

      if (act.type === 'pull_from_mean') {
        if (!act.movedBeyondClick) {
          const c = normGetCurveObj(state, act.owner);
          c.meanSolid = !c.meanSolid;
        }
      } else if (act.type === 'move_line') {
        if (act.absorbToMean) {
          if (act.isNewlyPulled && act.baseRunsX && act.baseRunsY) {
            state.lines = state.lines.filter((l) => l.id !== act.lineId);
            state.shadedX = rebuildShadeSetFromRuns('X', act.baseRunsX, true, null);
            state.shadedY = rebuildShadeSetFromRuns('Y', act.baseRunsY, true, null);
          } else {
            const curX = getMergedPhysicalRuns('X', act.lineId);
            const curY = getMergedPhysicalRuns('Y', act.lineId);
            state.lines = state.lines.filter((l) => l.id !== act.lineId);
            state.shadedX = rebuildShadeSetFromRuns('X', curX, false, null);
            state.shadedY = rebuildShadeSetFromRuns('Y', curY, false, null);
          }
          selectedLineId = null;
        } else if (act.pointerType === 'mouse' || act.isNewlyPulled || act.hasMoved) {
          selectedLineId = null;
        }
      } else if (act.type === 'region_tap' && !act.cancelledByMove) {
        if (!act.holdTriggered) {
          const shadeSet = act.curveKey === 'Y' ? state.shadedY : state.shadedX;
          if (act.alreadyShaded) shadeSet.delete(act.slotKey);
          else shadeSet.add(act.slotKey);
        }
      }

      holdTooltip = null;
      if (e) hoverItem = hitTestStudio(getLocalLogicalPt(e.clientX, e.clientY));
      updateCursor();
      const tCam = normComputeTargetCamera(state);
      if (
        Math.abs(tCam.xMin - camera.xMin) > 1e-3 ||
        Math.abs(tCam.xMax - camera.xMax) > 1e-3 ||
        Math.abs(tCam.yMax - camera.yMax) > 1e-3
      ) {
        animateCameraToTarget(175);
      } else {
        renderStudio();
        recordNormalStudioAudioState(true);
      }
    };

    mainCanvas.addEventListener('pointerup', endPointer);
    mainCanvas.addEventListener('pointercancel', endPointer);
    mainCanvas.addEventListener('pointerleave', () => {
      if (!dragState && !isReplayLocked()) {
        hoverItem = null;
        updateCursor();
        requestRender();
      }
    });

    // 버튼 바인딩
    if (btnMagnet) {
      btnMagnet.addEventListener('click', () => {
        if (isReplayLocked()) return;
        state.magnetOn = !state.magnetOn;
        syncBottomDock();
        renderStudio();
        recordNormalStudioAudioState(true);
      });
    }

    if (btnExportLabels) {
      btnExportLabels.addEventListener('click', () => {
        if (isReplayLocked()) return;
        state.exportLabels = !state.exportLabels;
        syncBottomDock();
        renderStudio();
        recordNormalStudioAudioState(true);
      });
    }

    if (btnSecondCurve) {
      btnSecondCurve.addEventListener('click', () => {
        if (isReplayLocked()) return;
        state.curveCount = state.curveCount === 1 ? 2 : 1;
        if (state.curveCount === 2) {
          if (Math.abs(state.curveY.m - state.curveX.m) < 0.25) {
            state.curveY.m = state.curveX.m + 1.15;
          }
        } else {
          state.shadedY.clear();
          state.activeIntersections.clear();
        }
        recenterCurvesSeamless();
        syncBottomDock();
        animateCameraToTarget(175);
      });
    }

    if (btnClearAll) {
      btnClearAll.addEventListener('click', () => {
        if (isReplayLocked()) return;
        const hasMarks = state.lines.length > 0 ||
          state.activeIntersections.size > 0 ||
          state.shadedX.size > 0 ||
          state.shadedY.size > 0 ||
          state.curveX.meanSolid ||
          state.curveY.meanSolid;

        selectedLineId = null;
        if (hasMarks) {
          state.lines = [];
          state.activeIntersections.clear();
          state.shadedX.clear();
          state.shadedY.clear();
          state.curveX.meanSolid = false;
          state.curveY.meanSolid = false;
          syncBottomDock();
          renderStudio();
          recordNormalStudioAudioState(true);
        } else {
          state.curveCount = 1;
          state.curveX = { m: 0, sigma: 1.0, meanSolid: false };
          state.curveY = { m: 1.15, sigma: 0.80, meanSolid: false };
          recenterCurvesSeamless();
          syncBottomDock();
          animateCameraToTarget(175);
        }
      });
    }

    if (btnClose) {
      btnClose.addEventListener('click', () => {
        if (isReplayLocked()) return;
        closeModal();
      });
    }

    if (btnArchive) {
      btnArchive.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isReplayLocked()) return;

        const curState = getNormalStudioCardState();
        const exported = this.renderNormalStudioBoardCardDiagram(curState);
        if (!exported || !exported.rendered) return;

        const toolkitCardPayload = {
          toolId: 'normal_dist_studio',
          title: '정규분포 그래프',
          state: curState
        };
        let studioSnapshotStr = null;
        try {
          const baseSnap = JSON.parse(this.getPureGraphSnapshot());
          baseSnap.isToolkitCard = true;
          baseSnap.toolkitCard = toolkitCardPayload;
          baseSnap.isNAxisStudioCard = false;
          baseSnap.isPipLocked = true;
          baseSnap.graphs = [];
          delete baseSnap.nAxisStudioState;
          studioSnapshotStr = JSON.stringify(baseSnap);
        } catch (_) {
          studioSnapshotStr = JSON.stringify({
            isToolkitCard: true,
            toolkitCard: toolkitCardPayload,
            isNAxisStudioCard: false,
            isPipLocked: true,
            graphs: []
          });
        }

        const wasInBoardMode = Boolean(this.isGraphCovered);
        if (typeof this._pushWorkspaceUndoSnapshot === 'function') {
          this._pushWorkspaceUndoSnapshot('↺ 정규분포 그래프 삽입 취소됨', '↻ 정규분포 그래프 다시 삽입됨');
        }

        closeModal();

        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const insertCardW = Math.round(Math.min(500, Math.max(330, vw * 0.37)));
        const insertCardH = Math.round(insertCardW * exported.aspect);
        const spawnScreenX = Math.round(Math.max(82, Math.min(vw - insertCardW - 36, vw * 0.50)));
        const spawnScreenY = Math.round(Math.max(64, Math.min(vh - insertCardH - 96, 72)));

        const createdRef = this.setGraphCard(
          exported.dataUrl,
          exported.offCanvas,
          insertCardW,
          { x: spawnScreenX, y: spawnScreenY, w: insertCardW, h: insertCardH },
          studioSnapshotStr,
          {
            alreadyInBoardMode: wasInBoardMode,
            cardW: insertCardW,
            aspect: exported.aspect,
            forceScreenPos: true
          }
        );

        if (typeof this.syncPipCardLockUI === 'function') {
          this.syncPipCardLockUI(createdRef || 'primary');
        }
        if (typeof this.renderPipGraphCard === 'function') {
          this.renderPipGraphCard(createdRef || 'primary');
        }
        if ((this.isAudioRecording || this.isLiveBroadcasting) && typeof this._recordAudioWorkspaceStateIfNeeded === 'function') {
          this._recordAudioWorkspaceStateIfNeeded(true);
        }
        if (typeof this.showToast === 'function') {
          this.showToast('정규분포 그래프를 캔버스에 삽입했습니다.');
        }
      });
    }

    // 키보드 격리: 모달이 열려 있고 리플레이 잠금이 아닐 때만 동작
    window.addEventListener('keydown', (e) => {
      if (!this.isNormalStudioOpen || isReplayLocked()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }
      const nextAlt = Boolean(e.altKey);
      if (altBypassMagnet !== nextAlt) {
        altBypassMagnet = nextAlt;
        syncMagnetVisualState();
        requestRender();
        recordNormalStudioAudioState(true);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (!this.isNormalStudioOpen || isReplayLocked()) return;
      const nextAlt = Boolean(e.altKey);
      if (altBypassMagnet !== nextAlt) {
        altBypassMagnet = nextAlt;
        syncMagnetVisualState();
        requestRender();
        recordNormalStudioAudioState(true);
      }
    });

    window.addEventListener('blur', () => {
      if (!this.isNormalStudioOpen) return;
      if (altBypassMagnet) {
        altBypassMagnet = false;
        syncMagnetVisualState();
        requestRender();
      }
    });

    window.addEventListener('resize', () => {
      if (!this.isNormalStudioOpen) return;
      syncNormalStudioScale();
      syncBottomDock();
      renderStudio();
    });

    // =========================================================================
    // 정규분포 그래프 리플레이 표준 브리지 & /stage/mp4/ 1:1 풀 UI 순수 벡터 합성
    // =========================================================================
    this._isNormalStudioActivelyAnimating = () => Boolean(
      this.isNormalStudioOpen && (camera.animRaf || dragState)
    );

    this._getNormalStudioActiveCursorKind = (targetEl, isPointerDown, clientX, clientY) => {
      if (dragState) {
        return dragState.type === 'region_tap' ? 'pointer' : 'grabbing';
      }
      if (targetEl && typeof targetEl.closest === 'function') {
        if (targetEl.closest('button, a, label, [role="button"]')) return 'pointer';
        if (targetEl === mainCanvas || targetEl.closest('#normalStudioCanvas')) {
          if (typeof clientX === 'number' && typeof clientY === 'number') {
            const hit = hitTestStudio(getLocalLogicalPt(clientX, clientY));
            if (hit) {
              if (hit.type === 'peak' || hit.type === 'line' || hit.type === 'mean_knob') {
                return isPointerDown ? 'grabbing' : 'grab';
              }
              return 'pointer';
            }
          }
          return isPointerDown ? 'pointer' : 'arrow';
        }
      }
      return 'arrow';
    };

    this._captureNormalStudioReplayState = () => {
      if (!this.isNormalStudioOpen) return null;
      const curAbsorb = (dragState && dragState.type === 'move_line' && dragState.absorbToMean) ? dragState.lineId : null;
      return {
        staticState: {
          v: 1,
          cnt: state.curveCount === 2 ? 2 : 1,
          mag: Boolean(state.magnetOn),
          lbl: Boolean(state.exportLabels),
          msX: Boolean(state.curveX.meanSolid),
          msY: Boolean(state.curveY.meanSolid),
          ints: state.curveCount === 2 ? Array.from(state.activeIntersections).sort() : [],
          shX: Array.from(state.shadedX).sort(),
          shY: state.curveCount === 2 ? Array.from(state.shadedY).sort() : []
        },
        dynState: {
          mX: r4(state.curveX.m),
          sX: r4(state.curveX.sigma),
          mY: r4(state.curveY.m),
          sY: r4(state.curveY.sigma),
          cam: [r4(camera.xMin), r4(camera.xMax), r4(camera.yMax)],
          tOff: Boolean(state.magnetOn && (altBypassMagnet || holdBypassMagnet)),
          abs: curAbsorb,
          lines: state.lines
            .filter((ln) => state.curveCount === 2 || ln.owner === 'X')
            .map((ln) => [String(ln.id), ln.owner === 'Y' ? 'Y' : 'X', r4(ln.z)]),
          prv: (dragPreview && typeof dragPreview.wx === 'number')
            ? [dragPreview.owner === 'Y' ? 'Y' : 'X', r4(dragPreview.wx)]
            : null,
          tip: holdTooltip
            ? [r2(holdTooltip.px), r2(holdTooltip.py), String(holdTooltip.probText || ''), String(holdTooltip.subText || ''), holdTooltip.owner === 'Y' ? 'Y' : 'X']
            : null
        }
      };
    };

    this._lerpNormalStudioReplayState = (stA, dynA, stB, dynB, alpha) => {
      const lerp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? (a + (b - a) * alpha) : a;
      const outDyn = dynA ? { ...dynA } : null;
      if (outDyn && dynB) {
        if (typeof dynA.mX === 'number' && typeof dynB.mX === 'number') outDyn.mX = lerp(dynA.mX, dynB.mX);
        if (typeof dynA.sX === 'number' && typeof dynB.sX === 'number') outDyn.sX = lerp(dynA.sX, dynB.sX);
        if (typeof dynA.mY === 'number' && typeof dynB.mY === 'number') outDyn.mY = lerp(dynA.mY, dynB.mY);
        if (typeof dynA.sY === 'number' && typeof dynB.sY === 'number') outDyn.sY = lerp(dynA.sY, dynB.sY);
        if (Array.isArray(dynA.cam) && Array.isArray(dynB.cam) && dynA.cam.length >= 3 && dynB.cam.length >= 3) {
          outDyn.cam = [
            lerp(dynA.cam[0], dynB.cam[0]),
            lerp(dynA.cam[1], dynB.cam[1]),
            lerp(dynA.cam[2], dynB.cam[2])
          ];
        }
        if (Array.isArray(dynA.prv) && Array.isArray(dynB.prv) && dynA.prv[0] === dynB.prv[0]) {
          outDyn.prv = [dynA.prv[0], lerp(dynA.prv[1], dynB.prv[1])];
        }
        if (dynA.tOff && dynB.tOff && Array.isArray(dynA.lines) && Array.isArray(dynB.lines)) {
          outDyn.lines = dynA.lines.map((rowA) => {
            if (!Array.isArray(rowA) || rowA.length < 3) return rowA;
            const matchB = dynB.lines.find((rowB) => Array.isArray(rowB) && rowB[0] === rowA[0] && rowB[1] === rowA[1]);
            return matchB ? [rowA[0], rowA[1], lerp(rowA[2], matchB[2])] : rowA;
          });
        }
      }
      return { staticState: stA, dynState: outDyn };
    };

    this._applyNormalStudioReplayState = (staticSt, dynSt, opts = null) => {
      clearAreaHoldTimer();
      clearExistingLineHoldTimer();
      cancelCameraAnim();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      dragState = null;
      hoverItem = null;
      selectedLineId = null;
      dragHintBadge = null;

      const inReplay = Boolean(opts && opts.inReplay);
      const wasOpen = Boolean(this.isNormalStudioOpen && modal.classList.contains('show') && modal.style.display !== 'none');

      if (!wasOpen) {
        this.isNormalStudioOpen = true;
        this._activeToolkitModalId = 'normal_dist_studio';
        if (btnArchive) {
          const hideArchive = !inReplay && Boolean(typeof this._isViewerOrReplayBlockingEdit === 'function' && this._isViewerOrReplayBlockingEdit());
          btnArchive.style.display = hideArchive ? 'none' : '';
        }
        modal.style.display = 'flex';
        modal.classList.add('show');
        lastAppliedReplayStaticSig = '';
        syncNormalStudioScale();
      } else {
        const curMW = modal.clientWidth || 0;
        const curMH = modal.clientHeight || 0;
        if (curMW > 0 && curMH > 0 && (curMW !== lastScaledModalW || curMH !== lastScaledModalH)) {
          syncNormalStudioScale();
        }
      }

      if (staticSt && typeof staticSt === 'object') {
        const nextSig = JSON.stringify(staticSt);
        if (nextSig !== lastAppliedReplayStaticSig) {
          lastAppliedReplayStaticSig = nextSig;
          state.curveCount = staticSt.cnt === 2 ? 2 : 1;
          state.magnetOn = staticSt.mag !== false;
          state.exportLabels = staticSt.lbl !== false;
          state.curveX.meanSolid = Boolean(staticSt.msX);
          state.curveY.meanSolid = Boolean(staticSt.msY);
          state.activeIntersections = new Set(Array.isArray(staticSt.ints) ? staticSt.ints.map(String) : []);
          state.shadedX = new Set(Array.isArray(staticSt.shX) ? staticSt.shX.map(String) : []);
          state.shadedY = new Set(Array.isArray(staticSt.shY) ? staticSt.shY.map(String) : []);
        }
      }

      if (dynSt && typeof dynSt === 'object') {
        if (typeof dynSt.mX === 'number' && isFinite(dynSt.mX)) state.curveX.m = dynSt.mX;
        if (typeof dynSt.sX === 'number' && isFinite(dynSt.sX)) state.curveX.sigma = normClamp(dynSt.sX, NORM_SIGMA_MIN, NORM_SIGMA_MAX);
        if (typeof dynSt.mY === 'number' && isFinite(dynSt.mY)) state.curveY.m = dynSt.mY;
        if (typeof dynSt.sY === 'number' && isFinite(dynSt.sY)) state.curveY.sigma = normClamp(dynSt.sY, NORM_SIGMA_MIN, NORM_SIGMA_MAX);

        if (Array.isArray(dynSt.cam) && dynSt.cam.length >= 3 && isFinite(dynSt.cam[0]) && isFinite(dynSt.cam[1])) {
          camera.xMin = dynSt.cam[0];
          camera.xMax = dynSt.cam[1];
          camera.yMax = isFinite(dynSt.cam[2]) ? dynSt.cam[2] : NORM_Y_CEIL_WORLD;
        } else {
          syncCameraImmediate();
        }

        if (Array.isArray(dynSt.lines)) {
          state.lines = [];
          for (let i = 0; i < dynSt.lines.length; i++) {
            const row = dynSt.lines[i];
            if (!Array.isArray(row) || row.length < 3) continue;
            const zVal = Number(row[2]);
            if (!isFinite(zVal)) continue;
            state.lines.push({
              id: String(row[0]),
              owner: row[1] === 'Y' ? 'Y' : 'X',
              z: zVal
            });
          }
        }

        replayTempMagnetOff = Boolean(dynSt.tOff);
        replayAbsorbLineId = typeof dynSt.abs === 'string' ? dynSt.abs : null;
        dragPreview = (Array.isArray(dynSt.prv) && dynSt.prv.length >= 2 && isFinite(Number(dynSt.prv[1])))
          ? { owner: dynSt.prv[0] === 'Y' ? 'Y' : 'X', wx: Number(dynSt.prv[1]) }
          : null;
        holdTooltip = (Array.isArray(dynSt.tip) && dynSt.tip.length >= 5)
          ? {
            px: Number(dynSt.tip[0]) || 380,
            py: Number(dynSt.tip[1]) || 240,
            probText: String(dynSt.tip[2] || ''),
            subText: String(dynSt.tip[3] || ''),
            owner: dynSt.tip[4] === 'Y' ? 'Y' : 'X'
          }
          : null;
      } else {
        replayTempMagnetOff = false;
        replayAbsorbLineId = null;
        dragPreview = null;
        holdTooltip = null;
      }

      syncBottomDock();
      renderStudio();
    };

    // /stage/mp4/ 동영상 변환기용 100% 순수 벡터 풀 UI 합성기 (아이콘·그래프·하단 독 전체 순수 벡터 패스)
    this._renderNormalStudioModalToExportCanvas = (outCtx, helper) => {
      if (!this.isNormalStudioOpen || !modal || modal.style.display === 'none' || !helper) return false;
      const { fitScale, isLight, toOutRect, drawRoundBox } = helper;
      const cardEl = modal.querySelector('.normal-studio-card');
      const cardR = toOutRect(cardEl);
      if (!cardR) return false;

      const hdrScale = Math.max(0.25, fitScale);
      const bodyR = toOutRect(studioBody);
      const uiScale = Math.max(0.2, ((bodyR ? bodyR.stageW : cardR.stageW) / NORM_LOGICAL_W) * fitScale);
      const isBtnHighlighted = (el) => Boolean(el && el.classList && (el.classList.contains('replay-ui-btn-hover') || el.classList.contains('replay-ui-btn-active')));
      const isBtnActivePress = (el) => Boolean(el && el.classList && el.classList.contains('replay-ui-btn-active'));

      // 1) 모달 카드 그림자 & 배경
      outCtx.save();
      outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(0, 0, 0, 0.62)';
      outCtx.shadowBlur = 38 * hdrScale;
      outCtx.shadowOffsetY = 14 * hdrScale;
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.fillStyle = isLight ? '#ffffff' : '#0b1120';
      outCtx.fill();
      outCtx.restore();

      outCtx.save();
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.clip();

      // 2) 상단 헤더 (정규분포 벡터 로고 + "정규분포 그래프" + [캔버스 삽입] + [×])
      const hdrR = toOutRect(studioHeaderEl);
      if (hdrR) {
        outCtx.fillStyle = isLight ? '#ffffff' : '#0b1120';
        outCtx.fillRect(hdrR.x, hdrR.y, hdrR.w, hdrR.h);
        outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.14)';
        outCtx.lineWidth = Math.max(1, hdrScale);
        outCtx.beginPath();
        outCtx.moveTo(hdrR.x, hdrR.y + hdrR.h);
        outCtx.lineTo(hdrR.x + hdrR.w, hdrR.y + hdrR.h);
        outCtx.stroke();

        const logoEl = studioHeaderEl.querySelector('.n-axis-logo');
        const logoR = toOutRect(logoEl);
        if (logoR) {
          drawRoundBox(logoR.x, logoR.y, logoR.w, logoR.h, 7 * hdrScale);
          outCtx.fillStyle = isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.05)';
          outCtx.fill();
          outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
          outCtx.lineWidth = Math.max(1, hdrScale);
          outCtx.stroke();

          const lx = logoR.x + logoR.w * 0.18;
          const ly = logoR.y + logoR.h * 0.20;
          const lw = logoR.w * 0.64;
          const lh = logoR.h * 0.60;
          outCtx.save();
          outCtx.strokeStyle = isLight ? '#0f172a' : '#e2e8f0';
          outCtx.lineWidth = Math.max(1.1, 1.45 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          outCtx.beginPath();
          outCtx.moveTo(lx, ly + lh * 0.88);
          outCtx.bezierCurveTo(lx + lw * 0.22, ly + lh * 0.88, lx + lw * 0.31, ly + lh * 0.08, lx + lw * 0.5, ly + lh * 0.08);
          outCtx.bezierCurveTo(lx + lw * 0.69, ly + lh * 0.08, lx + lw * 0.78, ly + lh * 0.88, lx + lw, ly + lh * 0.88);
          outCtx.moveTo(lx - lw * 0.04, ly + lh * 0.88);
          outCtx.lineTo(lx + lw * 1.04, ly + lh * 0.88);
          outCtx.stroke();
          outCtx.setLineDash([1.6 * hdrScale, 1.8 * hdrScale]);
          outCtx.beginPath();
          outCtx.moveTo(lx + lw * 0.5, ly + lh * 0.12);
          outCtx.lineTo(lx + lw * 0.5, ly + lh * 0.88);
          outCtx.stroke();
          outCtx.restore();
        }

        const titleEl = studioHeaderEl.querySelector('.n-axis-title-text');
        const titleR = toOutRect(titleEl);
        const titleX = titleR ? titleR.x : (hdrR.x + 52 * hdrScale);
        outCtx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
        outCtx.font = `700 ${Math.max(9, Math.round(14 * hdrScale))}px "Pretendard", -apple-system, sans-serif`;
        outCtx.textAlign = 'left';
        outCtx.textBaseline = 'middle';
        outCtx.fillText((titleEl && titleEl.textContent ? titleEl.textContent.trim() : '정규분포 그래프'), titleX, hdrR.y + hdrR.h * 0.5);

        const archR = toOutRect(btnArchive);
        if (archR) {
          const hov = isBtnHighlighted(btnArchive);
          const act = isBtnActivePress(btnArchive);
          drawRoundBox(archR.x, archR.y, archR.w, archR.h, 8 * hdrScale);
          outCtx.fillStyle = isLight
            ? (hov ? '#f1f5f9' : '#f8fafc')
            : (hov ? 'rgba(255, 255, 255, 0.13)' : 'rgba(255, 255, 255, 0.07)');
          outCtx.fill();
          outCtx.strokeStyle = hov
            ? (isLight ? '#94a3b8' : 'rgba(226, 232, 240, 0.42)')
            : (isLight ? '#cbd5e1' : 'rgba(203, 213, 225, 0.24)');
          outCtx.lineWidth = Math.max(1, (act ? 1.6 : 1.05) * hdrScale);
          outCtx.stroke();

          const fg = isLight ? '#0f172a' : '#f1f5f9';
          const icX = archR.x + 15 * hdrScale;
          const icY = archR.y + archR.h * 0.5;
          const isz = 4.6 * hdrScale;
          outCtx.save();
          outCtx.strokeStyle = fg;
          outCtx.lineWidth = Math.max(1.1, 1.45 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          outCtx.beginPath();
          outCtx.moveTo(icX, icY - isz);
          outCtx.lineTo(icX, icY + isz * 0.55);
          outCtx.moveTo(icX - isz * 0.65, icY + isz * 0.02);
          outCtx.lineTo(icX, icY + isz * 0.62);
          outCtx.lineTo(icX + isz * 0.65, icY + isz * 0.02);
          outCtx.moveTo(icX - isz * 0.9, icY + isz);
          outCtx.lineTo(icX + isz * 0.9, icY + isz);
          outCtx.stroke();
          outCtx.restore();

          outCtx.fillStyle = fg;
          outCtx.font = `600 ${Math.max(8, Math.round(12.5 * hdrScale))}px "Pretendard", -apple-system, sans-serif`;
          outCtx.textAlign = 'left';
          outCtx.textBaseline = 'middle';
          outCtx.fillText('캔버스 삽입', archR.x + 27 * hdrScale, icY);
        }

        const closeR = toOutRect(btnClose);
        if (closeR) {
          const hov = isBtnHighlighted(btnClose);
          if (hov) {
            drawRoundBox(closeR.x, closeR.y, closeR.w, closeR.h, 8 * hdrScale);
            outCtx.fillStyle = isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.08)';
            outCtx.fill();
          }
          const ccx = closeR.x + closeR.w * 0.5;
          const ccy = closeR.y + closeR.h * 0.5;
          const cs = 4.5 * hdrScale;
          outCtx.save();
          outCtx.strokeStyle = hov ? (isLight ? '#0f172a' : '#f8fafc') : (isLight ? '#64748b' : '#94a3b8');
          outCtx.lineWidth = Math.max(1.1, 1.5 * hdrScale);
          outCtx.lineCap = 'round';
          outCtx.beginPath();
          outCtx.moveTo(ccx - cs, ccy - cs);
          outCtx.lineTo(ccx + cs, ccy + cs);
          outCtx.moveTo(ccx + cs, ccy - cs);
          outCtx.lineTo(ccx - cs, ccy + cs);
          outCtx.stroke();
          outCtx.restore();
        }
      }

      // 3) 본문 메인 정규분포 그래프 — 비트맵 블리팅 없이 출력 해상도에 100% 순수 벡터 직접 렌더링!
      const cvsR = toOutRect(mainCanvas) || bodyR;
      if (cvsR) {
        outCtx.save();
        outCtx.beginPath();
        outCtx.rect(cvsR.x, cvsR.y, cvsR.w, cvsR.h);
        outCtx.clip();
        outCtx.translate(cvsR.x, cvsR.y);
        outCtx.scale(cvsR.w / NORM_LOGICAL_W, cvsR.h / NORM_LOGICAL_H);
        normRenderVectorScene(outCtx, state, NORM_LOGICAL_W, NORM_LOGICAL_H, {
          forCard: false,
          isLight,
          camera,
          absorbLineId: replayAbsorbLineId,
          dragPreview,
          holdTooltip,
          isTempMagnetUnlocked: replayTempMagnetOff
        });
        outCtx.restore();
      }

      // 4) 하단 플로팅 4버튼 독 (100% 벡터 아이콘 & 텍스트 합성)
      const dockR = toOutRect(bottomDockEl);
      if (dockR) {
        outCtx.save();
        outCtx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.09)' : 'rgba(0, 0, 0, 0.42)';
        outCtx.shadowBlur = 24 * uiScale;
        outCtx.shadowOffsetY = 9 * uiScale;
        drawRoundBox(dockR.x, dockR.y, dockR.w, dockR.h, 16 * uiScale);
        outCtx.fillStyle = isLight ? '#ffffff' : '#1e293b';
        outCtx.fill();
        outCtx.restore();

        drawRoundBox(dockR.x, dockR.y, dockR.w, dockR.h, 16 * uiScale);
        outCtx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.28)';
        outCtx.lineWidth = Math.max(1, 1.5 * uiScale);
        outCtx.stroke();

        const divEl = bottomDockEl.querySelector('.normal-st-dock-v-divider');
        const divR = toOutRect(divEl);
        if (divR) {
          outCtx.fillStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.22)';
          outCtx.fillRect(divR.x, divR.y, Math.max(1, divR.w), divR.h);
        }

        const drawDockVectorIcon = (btnEl, kind, fgCol) => {
          const svgEl = btnEl ? btnEl.querySelector('svg') : null;
          const icR = toOutRect(svgEl);
          if (!icR) return;
          const u = Math.min(icR.w, icR.h) / 20;
          outCtx.save();
          outCtx.strokeStyle = fgCol;
          outCtx.lineCap = 'round';
          outCtx.lineJoin = 'round';
          outCtx.lineWidth = Math.max(1.1, 1.9 * u);
          if (kind === 'magnet') {
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 5 * u, icR.y + 4 * u);
            outCtx.lineTo(icR.x + 5 * u, icR.y + 9 * u);
            outCtx.arc(icR.x + 10 * u, icR.y + 9 * u, 5 * u, Math.PI, 0, true);
            outCtx.lineTo(icR.x + 15 * u, icR.y + 4 * u);
            outCtx.moveTo(icR.x + 3.8 * u, icR.y + 4 * u);
            outCtx.lineTo(icR.x + 7.2 * u, icR.y + 4 * u);
            outCtx.moveTo(icR.x + 12.8 * u, icR.y + 4 * u);
            outCtx.lineTo(icR.x + 16.2 * u, icR.y + 4 * u);
            outCtx.moveTo(icR.x + 5 * u, icR.y + 7 * u);
            outCtx.lineTo(icR.x + 7.2 * u, icR.y + 7 * u);
            outCtx.moveTo(icR.x + 12.8 * u, icR.y + 7 * u);
            outCtx.lineTo(icR.x + 15 * u, icR.y + 7 * u);
            outCtx.stroke();
          } else if (kind === 'num') {
            drawRoundBox(icR.x + 2.5 * u, icR.y + 2.5 * u, 15 * u, 15 * u, 3.5 * u);
            outCtx.stroke();
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 8.5 * u, icR.y + 7.5 * u);
            outCtx.lineTo(icR.x + 10.5 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 10.5 * u, icR.y + 14 * u);
            outCtx.moveTo(icR.x + 8.5 * u, icR.y + 14 * u);
            outCtx.lineTo(icR.x + 12.5 * u, icR.y + 14 * u);
            outCtx.stroke();
          } else if (kind === 'two_curves') {
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 2 * u, icR.y + 15.5 * u);
            outCtx.bezierCurveTo(icR.x + 5 * u, icR.y + 15.5 * u, icR.x + 6.5 * u, icR.y + 5.5 * u, icR.x + 9.2 * u, icR.y + 5.5 * u);
            outCtx.bezierCurveTo(icR.x + 11.9 * u, icR.y + 5.5 * u, icR.x + 13.4 * u, icR.y + 15.5 * u, icR.x + 16.5 * u, icR.y + 15.5 * u);
            outCtx.stroke();
            outCtx.globalAlpha *= 0.65;
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 6.5 * u, icR.y + 15.5 * u);
            outCtx.bezierCurveTo(icR.x + 9.2 * u, icR.y + 15.5 * u, icR.x + 10.6 * u, icR.y + 7.5 * u, icR.x + 13 * u, icR.y + 7.5 * u);
            outCtx.bezierCurveTo(icR.x + 15.4 * u, icR.y + 7.5 * u, icR.x + 16.5 * u, icR.y + 15.5 * u, icR.x + 18.5 * u, icR.y + 15.5 * u);
            outCtx.stroke();
          } else if (kind === 'trash') {
            outCtx.beginPath();
            outCtx.moveTo(icR.x + 4 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 16 * u, icR.y + 6 * u);
            outCtx.moveTo(icR.x + 7.5 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 7.5 * u, icR.y + 3.8 * u);
            outCtx.lineTo(icR.x + 12.5 * u, icR.y + 3.8 * u);
            outCtx.lineTo(icR.x + 12.5 * u, icR.y + 6 * u);
            outCtx.moveTo(icR.x + 5.8 * u, icR.y + 6 * u);
            outCtx.lineTo(icR.x + 6.7 * u, icR.y + 16.5 * u);
            outCtx.lineTo(icR.x + 13.3 * u, icR.y + 16.5 * u);
            outCtx.lineTo(icR.x + 14.2 * u, icR.y + 6 * u);
            outCtx.stroke();
          }
          outCtx.restore();
        };

        const dockBtns = [
          { el: btnMagnet, kind: 'magnet', fallbackTxt: '자석' },
          { el: btnExportLabels, kind: 'num', fallbackTxt: '숫자 표시' },
          { el: btnSecondCurve, kind: 'two_curves', fallbackTxt: '2개 그래프' },
          { el: btnClearAll, kind: 'trash', fallbackTxt: '비우기' }
        ];

        for (let i = 0; i < dockBtns.length; i++) {
          const item = dockBtns[i];
          const br = toOutRect(item.el);
          if (!br) continue;
          const isOn = Boolean(item.el && item.el.classList.contains('is-on'));
          const isTempOff = Boolean(item.el && item.el.classList.contains('temp-off'));
          const hov = isBtnHighlighted(item.el);

          const bgCol = isOn
            ? (isLight ? '#f1f5f9' : '#334155')
            : (isLight ? '#ffffff' : '#0f172a');
          const bdCol = isOn
            ? (isLight ? '#0f172a' : '#f8fafc')
            : (hov ? '#94a3b8' : (isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.28)'));
          const fgCol = isOn
            ? (isLight ? '#0f172a' : '#ffffff')
            : (isLight ? '#0f172a' : '#f1f5f9');

          outCtx.save();
          if (isTempOff) outCtx.globalAlpha = 0.54;
          drawRoundBox(br.x, br.y, br.w, br.h, 10 * uiScale);
          outCtx.fillStyle = bgCol;
          outCtx.fill();
          if (isTempOff) outCtx.setLineDash([3.2 * uiScale, 2.6 * uiScale]);
          outCtx.strokeStyle = bdCol;
          outCtx.lineWidth = Math.max(1, (isOn ? 1.8 : 1.5) * uiScale);
          outCtx.stroke();
          outCtx.setLineDash([]);

          drawDockVectorIcon(item.el, item.kind, fgCol);

          const spEl = item.el ? item.el.querySelector('span') : null;
          const spR = toOutRect(spEl);
          if (spR) {
            outCtx.fillStyle = fgCol;
            outCtx.font = `800 ${Math.max(8, Math.round(12.5 * uiScale))}px "Pretendard", -apple-system, sans-serif`;
            outCtx.textAlign = 'left';
            outCtx.textBaseline = 'middle';
            outCtx.fillText((spEl && spEl.textContent ? spEl.textContent.trim() : item.fallbackTxt), spR.x, spR.y + spR.h * 0.5);
          }
          outCtx.restore();
        }
      }

      outCtx.restore();

      // 5) 모달 외곽 테두리 마감
      drawRoundBox(cardR.x, cardR.y, cardR.w, cardR.h, 16 * hdrScale);
      outCtx.strokeStyle = isLight ? '#e2e8f0' : 'rgba(148, 163, 184, 0.20)';
      outCtx.lineWidth = Math.max(1, hdrScale);
      outCtx.stroke();
      return true;
    };

    this.openNormalStudioModal = openModal;
    this.closeNormalStudioModal = closeModal;
    this.getNormalStudioState = getNormalStudioCardState;
  };
})();
