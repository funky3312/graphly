/**
 * Graphly Math Visualization Toolkit — Tool 6: Inequality Number Line Studio (app-toolkit-ineq.js)
 * - 본체 코어(engine.js, app-core.js, app-canvas.js, app-ink.js, app-cards.js, app.js) 0-byte 무접촉 독립 모듈
 * - 100% 순수 벡터(SVG + Canvas 2D Path), 이모지·설명 문구 0개, 순수 잉크 블랙 수직 기둥 규격
 * - 드래그 즉시 생성(끝으로 던지면 ∞) · 눈금 줄자 물리 관성 스크롤 · 자동 눈금 스케일(1·2·5·10·50…) · 동심원 경계(⦿) · 타이트 크롭 칠판 카드
 */
(function () {
  if (typeof GraphApp === 'undefined') return;

  const INEQ_LOGICAL_W = 860;
  const INEQ_LOGICAL_H = 470;
  const INEQ_DEFAULT_HALF_SPAN = 5.88;
  const INEQ_DEFAULT_CARD_ASPECT = 132 / 560;
  const INEQ_INF_CALC = 1e9;

  const INEQ_LABEL_CHIPS = [
    { label: '기본', value: '' },
    { label: 'a', value: 'a' },
    { label: 'b', value: 'b' },
    { label: 'k', value: 'k' },
    { label: 'm', value: 'm' },
    { label: 'α', value: 'α' },
    { label: 'β', value: 'β' },
    { label: 'a-1', value: 'a-1' },
    { label: 'a+1', value: 'a+1' },
    { label: 'a+2', value: 'a+2' },
    { label: 'k-2', value: 'k-2' },
    { label: 'k+3', value: 'k+3' },
    { label: '2a', value: '2a' },
    { label: '-a', value: '-a' }
  ];

  function ineqClamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function ineqRound2(v) {
    return Math.round((Number(v) || 0) * 100) / 100;
  }

  function ineqFormatNumClean(v) {
    const r = Math.round((Number(v) || 0) * 100) / 100;
    if (Object.is(r, -0)) return '0';
    if (Math.abs(r - Math.round(r)) < 1e-6) return String(Math.round(r));
    return String(Number(r.toFixed(1)));
  }

  function ineqComputeNiceTickStep(halfSpan) {
    const fullSpan = Math.max(2, (Number(halfSpan) || INEQ_DEFAULT_HALF_SPAN) * 2);
    const raw = fullSpan / 11;
    const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, raw))));
    const norm = raw / pow10;
    let mult = 1;
    if (norm >= 7.2) mult = 10;
    else if (norm >= 3.2) mult = 5;
    else if (norm >= 1.65) mult = 2;
    return Math.max(1, Math.round(mult * pow10));
  }

  function ineqNormalizeIntervalItem(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    const validKinds = ['between', 'outside', 'rayLeft', 'rayRight'];
    const kind = validKinds.includes(raw.kind) ? raw.kind : 'between';
    let a = Number.isFinite(Number(raw.a)) ? ineqRound2(raw.a) : 0;
    let b = Number.isFinite(Number(raw.b)) ? ineqRound2(raw.b) : a + 1;
    let incA = Boolean(raw.incA);
    let incB = Boolean(raw.incB);
    let labelA = typeof raw.labelA === 'string' ? raw.labelA.trim().slice(0, 12) : '';
    let labelB = typeof raw.labelB === 'string' ? raw.labelB.trim().slice(0, 12) : '';
    if ((kind === 'between' || kind === 'outside') && a > b) {
      const ta = a; a = b; b = ta;
      const ti = incA; incA = incB; incB = ti;
      const tl = labelA; labelA = labelB; labelB = tl;
    }
    const level = ineqClamp(Math.round(Number(raw.level) || 1), 1, 4);
    const id = Number.isFinite(Number(raw.id)) && Number(raw.id) > 0 ? Math.round(Number(raw.id)) : fallbackId;
    return { id, kind, a, b, incA, incB, labelA, labelB, level };
  }

  function ineqNormalizeStateData(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const centerWorld = Number.isFinite(Number(src.centerWorld)) ? ineqClamp(Number(src.centerWorld), -1e6, 1e6) : 0;
    const halfSpan = Number.isFinite(Number(src.halfSpan)) && Number(src.halfSpan) > 1
      ? ineqClamp(Number(src.halfSpan), 2.2, 5000)
      : INEQ_DEFAULT_HALF_SPAN;
    const showIntDots = src.showIntDots !== false;
    const showAxisTicks = src.showAxisTicks !== false;

    const intervals = [];
    let maxId = 0;
    if (Array.isArray(src.intervals)) {
      for (let i = 0; i < src.intervals.length; i++) {
        const norm = ineqNormalizeIntervalItem(src.intervals[i], i + 1);
        if (norm) {
          intervals.push(norm);
          if (norm.id > maxId) maxId = norm.id;
        }
      }
    }

    const markedArr = [];
    const rawMarked = Array.isArray(src.markedIntegers)
      ? src.markedIntegers
      : (src.markedIntegers instanceof Set ? Array.from(src.markedIntegers) : []);
    for (let i = 0; i < rawMarked.length; i++) {
      const n = Number(rawMarked[i]);
      if (Number.isInteger(n) && !markedArr.includes(n)) {
        markedArr.push(n);
      }
    }
    markedArr.sort((p, q) => p - q);

    return {
      centerWorld,
      halfSpan,
      showIntDots,
      showAxisTicks,
      intervals,
      markedIntegers: markedArr,
      nextId: maxId + 1
    };
  }

  function ineqGetPalette(isLight, customCardBg = null) {
    return isLight ? {
      bg: '#f3f6fb',
      exportBg: customCardBg || '#ffffff',
      axis: '#0f172a',
      tick: '#1e293b',
      tickText: '#0f172a',
      subGrid: 'rgba(15, 23, 42, 0.045)',
      rulerBandHover: 'rgba(15, 23, 42, 0.038)',
      stroke: '#0f172a',
      focusGlow: 'rgba(15, 23, 42, 0.13)',
      intFill: '#0f172a',
      intRing: 'rgba(15, 23, 42, 0.16)',
      intWave: 'rgba(15, 23, 42, 0.45)'
    } : {
      bg: '#0f172a',
      exportBg: customCardBg || '#0f172a',
      axis: '#f8fafc',
      tick: '#e2e8f0',
      tickText: '#f8fafc',
      subGrid: 'rgba(248, 250, 252, 0.05)',
      rulerBandHover: 'rgba(248, 250, 252, 0.048)',
      stroke: '#f8fafc',
      focusGlow: 'rgba(248, 250, 252, 0.20)',
      intFill: '#f8fafc',
      intRing: 'rgba(248, 250, 252, 0.22)',
      intWave: 'rgba(248, 250, 252, 0.55)'
    };
  }

  // =========================================================================
  // 1. 해집합(교집합) & O(1) 정수 카운팅 연산
  // =========================================================================
  function ineqIntervalToSegments(it) {
    if (it.kind === 'between') {
      const lo = Math.min(it.a, it.b);
      const hi = Math.max(it.a, it.b);
      const incLo = it.a <= it.b ? it.incA : it.incB;
      const incHi = it.a <= it.b ? it.incB : it.incA;
      return [{ lo, hi, incLo, incHi, openLeft: false, openRight: false }];
    }
    if (it.kind === 'outside') {
      const lo = Math.min(it.a, it.b);
      const hi = Math.max(it.a, it.b);
      const incLo = it.a <= it.b ? it.incA : it.incB;
      const incHi = it.a <= it.b ? it.incB : it.incA;
      return [
        { lo: -INEQ_INF_CALC, hi: lo, incLo: false, incHi: incLo, openLeft: true, openRight: false },
        { lo: hi, hi: INEQ_INF_CALC, incLo: incHi, incHi: false, openLeft: false, openRight: true }
      ];
    }
    if (it.kind === 'rayRight') {
      return [{ lo: it.a, hi: INEQ_INF_CALC, incLo: it.incA, incHi: false, openLeft: false, openRight: true }];
    }
    if (it.kind === 'rayLeft') {
      return [{ lo: -INEQ_INF_CALC, hi: it.a, incLo: false, incHi: it.incA, openLeft: true, openRight: false }];
    }
    return [];
  }

  function ineqIntersectTwoSegLists(listA, listB) {
    const out = [];
    const EPS = 1e-7;
    for (let i = 0; i < listA.length; i++) {
      const s1 = listA[i];
      for (let j = 0; j < listB.length; j++) {
        const s2 = listB[j];
        let lo, incLo, openLeft;
        if (Math.abs(s1.lo - s2.lo) < EPS) {
          lo = s1.lo; incLo = s1.incLo && s2.incLo; openLeft = s1.openLeft && s2.openLeft;
        } else if (s1.lo > s2.lo) {
          lo = s1.lo; incLo = s1.incLo; openLeft = s1.openLeft;
        } else {
          lo = s2.lo; incLo = s2.incLo; openLeft = s2.openLeft;
        }

        let hi, incHi, openRight;
        if (Math.abs(s1.hi - s2.hi) < EPS) {
          hi = s1.hi; incHi = s1.incHi && s2.incHi; openRight = s1.openRight && s2.openRight;
        } else if (s1.hi < s2.hi) {
          hi = s1.hi; incHi = s1.incHi; openRight = s1.openRight;
        } else {
          hi = s2.hi; incHi = s2.incHi; openRight = s2.openRight;
        }

        if (lo < hi - EPS) {
          out.push({ lo, hi, incLo, incHi, openLeft, openRight });
        } else if (Math.abs(lo - hi) <= EPS && incLo && incHi) {
          out.push({ lo, hi: lo, incLo: true, incHi: true, openLeft: false, openRight: false });
        }
      }
    }
    return out;
  }

  function ineqComputeSolutionSegments(intervals) {
    if (!Array.isArray(intervals) || !intervals.length) return [];
    let acc = ineqIntervalToSegments(intervals[0]);
    for (let i = 1; i < intervals.length; i++) {
      acc = ineqIntersectTwoSegLists(acc, ineqIntervalToSegments(intervals[i]));
      if (!acc.length) break;
    }
    return acc;
  }

  function ineqPointInSegments(x, segs) {
    const EPS = 1e-6;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const leftOk = s.openLeft || (x > s.lo + EPS) || (Math.abs(x - s.lo) <= EPS && s.incLo);
      const rightOk = s.openRight || (x < s.hi - EPS) || (Math.abs(x - s.hi) <= EPS && s.incHi);
      if (leftOk && rightOk) return true;
    }
    return false;
  }

  function ineqCountFiniteIntegers(segs) {
    if (!segs.length) return { infinite: false, count: 0 };
    let total = 0;
    const EPS = 1e-7;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s.openLeft || s.openRight) return { infinite: true, count: Infinity };
      const first = s.incLo ? Math.ceil(s.lo - EPS) : (Math.floor(s.lo + EPS) + 1);
      const last = s.incHi ? Math.floor(s.hi + EPS) : (Math.ceil(s.hi - EPS) - 1);
      if (last >= first) total += (last - first + 1);
    }
    return { infinite: false, count: total };
  }

  // =========================================================================
  // 2. 레이아웃 계산 (스튜디오 고정 논리 뷰포트 vs 칠판 카드 스마트 타이트 크롭)
  // =========================================================================
  function ineqGetStudioLayout(st, w, h) {
    const padX = Math.max(50, Math.round(w * 0.07));
    const axisY = Math.round(h * 0.65);
    const usableW = Math.max(160, w - padX * 2);
    const halfSpan = ineqClamp(st.halfSpan, 2.2, 5000);
    const pxPerUnit = (usableW / 2) / halfSpan;
    const centerX = w / 2;
    const tickStep = ineqComputeNiceTickStep(halfSpan);

    const leftWorld = st.centerWorld - halfSpan;
    const rightWorld = st.centerWorld + halfSpan;
    const arrowMarginWorld = halfSpan * 0.085;
    const minVisWorld = leftWorld + arrowMarginWorld;
    const maxVisWorld = rightWorld - arrowMarginWorld;

    const levelBase = Math.min(48, Math.max(34, Math.round(h * 0.105)));
    const levelStep = Math.min(38, Math.max(27, Math.round(h * 0.085)));

    return {
      w, h, padX, axisY, centerX, pxPerUnit, halfSpan, tickStep,
      viewCenterWorld: st.centerWorld,
      leftWorld, rightWorld, minVisWorld, maxVisWorld,
      axisLeftPx: centerX - halfSpan * pxPerUnit,
      axisRightPx: centerX + halfSpan * pxPerUnit,
      infLeftWorld: leftWorld + halfSpan * 0.075,
      infRightWorld: rightWorld - halfSpan * 0.075,
      levelY(lv) {
        return axisY - levelBase - (Math.max(1, lv) - 1) * levelStep;
      },
      levelFromY(py) {
        const raw = Math.round((axisY - levelBase - py) / levelStep) + 1;
        return ineqClamp(raw, 1, 4);
      },
      toPx(wx) {
        return centerX + (wx - st.centerWorld) * pxPerUnit;
      },
      toWorld(px) {
        return st.centerWorld + (px - centerX) / pxPerUnit;
      }
    };
  }

  function ineqComputeTightExportLayout(st) {
    const stu = ineqGetStudioLayout(st, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
    const step = stu.tickStep;

    let cropLeftW = stu.leftWorld;
    let cropRightW = stu.rightWorld;

    if (st.intervals.length > 0) {
      const pts = [];
      let hasLeftInf = false;
      let hasRightInf = false;

      for (let i = 0; i < st.intervals.length; i++) {
        const it = st.intervals[i];
        pts.push(it.a);
        if (it.kind === 'between' || it.kind === 'outside') pts.push(it.b);
        if (it.kind === 'rayLeft' || it.kind === 'outside') hasLeftInf = true;
        if (it.kind === 'rayRight' || it.kind === 'outside') hasRightInf = true;
      }

      const minPt = Math.min(...pts);
      const maxPt = Math.max(...pts);
      const leftPadUnits = (hasLeftInf ? 2.25 : 1.45) * step;
      const rightPadUnits = (hasRightInf ? 2.25 : 1.45) * step;

      let candL = minPt - leftPadUnits;
      let candR = maxPt + rightPadUnits;

      const minSpanW = 4.2 * step;
      if (candR - candL < minSpanW) {
        const mid = (candL + candR) / 2;
        candL = mid - minSpanW / 2;
        candR = mid + minSpanW / 2;
      }

      cropLeftW = Math.max(stu.leftWorld, Math.min(minPt - 0.9 * step, candL));
      cropRightW = Math.min(stu.rightWorld, Math.max(maxPt + 0.9 * step, candR));
      if (cropRightW - cropLeftW < 2.5 * step) {
        cropLeftW = stu.leftWorld;
        cropRightW = stu.rightWorld;
      }
    }

    const viewCenterWorld = (cropLeftW + cropRightW) / 2;
    const halfSpan = Math.max(1.2, (cropRightW - cropLeftW) / 2);

    const padX = 18;
    const axisPixelW = Math.max(380, Math.min(720, Math.round(halfSpan * 2 * stu.pxPerUnit)));
    const expW = axisPixelW + padX * 2;
    const pxPerUnit = (axisPixelW / 2) / halfSpan;
    const centerX = expW / 2;

    const maxLv = st.intervals.length
      ? Math.max(1, ...st.intervals.map((it) => it.level))
      : 1;
    const levelBase = 36;
    const levelStep = 29;
    const topPad = 18;
    const axisY = topPad + levelBase + (maxLv - 1) * levelStep;

    const hasAnyLabel = st.showAxisTicks || st.intervals.length > 0;
    let maxLabelRows = hasAnyLabel ? 1 : 0;
    if (st.intervals.length >= 2) {
      const customPts = [];
      for (let i = 0; i < st.intervals.length; i++) {
        const it = st.intervals[i];
        if (it.labelA) customPts.push(it.a);
        if ((it.kind === 'between' || it.kind === 'outside') && it.labelB) customPts.push(it.b);
      }
      for (let i = 0; i < customPts.length; i++) {
        let same = 1;
        for (let j = 0; j < i; j++) {
          if (Math.abs(customPts[i] - customPts[j]) * pxPerUnit < 4) same++;
        }
        if (same > maxLabelRows) maxLabelRows = same;
      }
    }
    const bottomPad = maxLabelRows === 0 ? 22 : (28 + (maxLabelRows - 1) * 18 + 10);
    const expH = axisY + bottomPad;

    const arrowMarginWorld = Math.min(halfSpan * 0.11, 0.55 * step);

    return {
      w: expW,
      h: expH,
      aspect: expH / expW,
      padX,
      axisY,
      centerX,
      pxPerUnit,
      halfSpan,
      tickStep: step,
      viewCenterWorld,
      leftWorld: cropLeftW,
      rightWorld: cropRightW,
      minVisWorld: cropLeftW + arrowMarginWorld,
      maxVisWorld: cropRightW - arrowMarginWorld,
      axisLeftPx: padX,
      axisRightPx: expW - padX,
      levelY(lv) {
        return axisY - levelBase - (Math.max(1, lv) - 1) * levelStep;
      },
      toPx(wx) {
        return centerX + (wx - viewCenterWorld) * pxPerUnit;
      },
      toWorld(px) {
        return viewCenterWorld + (px - centerX) / pxPerUnit;
      }
    };
  }

  // =========================================================================
  // 3. 순수 벡터 도형 프리미티브 & 공용 렌더러
  // =========================================================================
  function ineqDrawVerticalArch(ctx, px1, px2, vis1, vis2, baseY, roofY, leftBound, rightBound) {
    if (px2 < leftBound || px1 > rightBound) return;
    const leftVisible = px1 >= leftBound;
    const rightVisible = px2 <= rightBound;
    const r = Math.min(4.5, Math.abs(baseY - roofY) * 0.22, Math.abs(vis2 - vis1) * 0.35);

    ctx.beginPath();
    if (leftVisible) {
      ctx.moveTo(px1, baseY);
      if (r > 1 && vis2 - px1 > r * 2) {
        ctx.lineTo(px1, roofY + r);
        ctx.quadraticCurveTo(px1, roofY, px1 + r, roofY);
      } else {
        ctx.lineTo(px1, roofY);
      }
    } else {
      ctx.moveTo(leftBound, roofY);
    }

    if (rightVisible) {
      if (r > 1 && px2 - vis1 > r * 2) {
        ctx.lineTo(px2 - r, roofY);
        ctx.quadraticCurveTo(px2, roofY, px2, roofY + r);
      } else {
        ctx.lineTo(px2, roofY);
      }
      ctx.lineTo(px2, baseY);
    } else {
      ctx.lineTo(rightBound, roofY);
    }
    ctx.stroke();
  }

  function ineqDrawVerticalRay(ctx, baseX, baseY, roofY, tipX, dir, leftBound, rightBound) {
    const baseVisible = baseX >= leftBound && baseX <= rightBound;
    const clampedStart = Math.max(leftBound, Math.min(rightBound, baseX));
    const r = Math.min(4.5, Math.abs(baseY - roofY) * 0.22, Math.abs(tipX - clampedStart) * 0.35);

    ctx.beginPath();
    if (baseVisible) {
      ctx.moveTo(baseX, baseY);
      if (r > 1 && Math.abs(tipX - baseX) > r * 2) {
        ctx.lineTo(baseX, roofY + r);
        ctx.quadraticCurveTo(baseX, roofY, baseX + dir * r, roofY);
      } else {
        ctx.lineTo(baseX, roofY);
      }
    } else {
      ctx.moveTo(clampedStart, roofY);
    }
    ctx.lineTo(tipX, roofY);
    ctx.stroke();

    const ah = 6.5;
    ctx.beginPath();
    ctx.moveTo(tipX - dir * ah, roofY - ah * 0.72);
    ctx.lineTo(tipX, roofY);
    ctx.lineTo(tipX - dir * ah, roofY + ah * 0.72);
    ctx.stroke();
  }

  function ineqRoundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function ineqDrawPureVectorActionChips(ctx, chip, isLight) {
    ctx.save();
    const fr = chip.flipRect;
    ineqRoundRectPath(ctx, fr.x, fr.y, fr.w, fr.h, 6);
    ctx.fillStyle = isLight ? '#ffffff' : '#1e293b';
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.38)';
    ctx.stroke();

    const fg = isLight ? '#0f172a' : '#f1f5f9';
    ctx.strokeStyle = fg;
    ctx.fillStyle = fg;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const ix = fr.x + 11.5;
    const iy = fr.y + fr.h / 2;
    ctx.beginPath();
    ctx.moveTo(ix - 4.5, iy - 2.3);
    ctx.lineTo(ix + 4.5, iy - 2.3);
    ctx.lineTo(ix + 2.3, iy - 4.5);
    ctx.moveTo(ix + 4.5, iy + 2.3);
    ctx.lineTo(ix - 4.5, iy + 2.3);
    ctx.lineTo(ix - 2.3, iy + 4.5);
    ctx.stroke();

    ctx.font = '700 11px Pretendard, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(chip.flipText, fr.x + 21, iy + 0.5);

    const dr = chip.delRect;
    ineqRoundRectPath(ctx, dr.x, dr.y, dr.w, dr.h, 6);
    ctx.fillStyle = isLight ? '#ffffff' : '#1e293b';
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.38)';
    ctx.stroke();

    const dx = dr.x + dr.w / 2;
    const dy = dr.y + dr.h / 2;
    ctx.strokeStyle = isLight ? '#64748b' : '#94a3b8';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(dx - 3.6, dy - 3.6);
    ctx.lineTo(dx + 3.6, dy + 3.6);
    ctx.moveTo(dx + 3.6, dy - 3.6);
    ctx.lineTo(dx - 3.6, dy + 3.6);
    ctx.stroke();

    ctx.restore();
  }

  function ineqRenderVectorScene(ctx, st, layout, pal, opts = {}) {
    const isExport = Boolean(opts.isExport);
    const isLight = opts.isLight !== false;
    const step = layout.tickStep;
    const markedSet = st.markedSet instanceof Set ? st.markedSet : new Set(st.markedIntegers || []);
    const hitOut = opts.hitBoxes || null;

    if (hitOut) {
      hitOut.actions.length = 0;
      hitOut.endpoints.length = 0;
      hitOut.labels.length = 0;
      hitOut.roofs.length = 0;
      hitOut.intDots.length = 0;
    }

    ctx.save();
    if (!opts.skipClear) {
      ctx.clearRect(0, 0, layout.w, layout.h);
    }
    ctx.fillStyle = isExport ? pal.exportBg : pal.bg;
    ctx.fillRect(0, 0, layout.w, layout.h);

    if (!isExport && opts.rulerHighlight) {
      ctx.fillStyle = pal.rulerBandHover;
      ctx.fillRect(layout.axisLeftPx, layout.axisY + 4, layout.axisRightPx - layout.axisLeftPx, 36);
    }

    const firstTick = Math.ceil(layout.minVisWorld / step) * step;
    const lastTick = Math.floor(layout.maxVisWorld / step) * step;

    if (!isExport && st.showAxisTicks) {
      ctx.strokeStyle = pal.subGrid;
      ctx.lineWidth = 1;
      for (let t = firstTick; t <= lastTick; t += step) {
        const px = layout.toPx(t);
        ctx.beginPath();
        ctx.moveTo(px, layout.levelY(4) - 20);
        ctx.lineTo(px, layout.axisY);
        ctx.stroke();
      }
    }

    // 1) 메인 수직선
    ctx.save();
    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 2.15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(layout.axisLeftPx, layout.axisY);
    ctx.lineTo(layout.axisRightPx, layout.axisY);
    ctx.stroke();

    const ah = 7.2;
    ctx.beginPath();
    ctx.moveTo(layout.axisLeftPx + ah, layout.axisY - ah * 0.72);
    ctx.lineTo(layout.axisLeftPx, layout.axisY);
    ctx.lineTo(layout.axisLeftPx + ah, layout.axisY + ah * 0.72);
    ctx.moveTo(layout.axisRightPx - ah, layout.axisY - ah * 0.72);
    ctx.lineTo(layout.axisRightPx, layout.axisY);
    ctx.lineTo(layout.axisRightPx - ah, layout.axisY + ah * 0.72);
    ctx.stroke();
    ctx.restore();

    const allIntervalsToDraw = st.intervals.slice();
    if (!isExport && opts.previewInterval) {
      allIntervalsToDraw.push(opts.previewInterval);
    }

    const selectedId = isExport ? null : opts.selectedId;
    const selectedWhich = isExport ? null : opts.selectedWhich;

    const activeEndpoints = [];
    for (let i = 0; i < allIntervalsToDraw.length; i++) {
      const it = allIntervalsToDraw[i];
      activeEndpoints.push({
        it,
        which: 'a',
        val: it.a,
        inc: it.incA,
        label: it.labelA,
        isPreview: Boolean(it._isPreview),
        isSelected: !isExport && !it._isPreview && (selectedId === it.id),
        isEpFocused: !isExport && !it._isPreview && (selectedId === it.id) && (selectedWhich === 'a')
      });
      if (it.kind === 'between' || it.kind === 'outside') {
        activeEndpoints.push({
          it,
          which: 'b',
          val: it.b,
          inc: it.incB,
          label: it.labelB,
          isPreview: Boolean(it._isPreview),
          isSelected: !isExport && !it._isPreview && (selectedId === it.id),
          isEpFocused: !isExport && !it._isPreview && (selectedId === it.id) && (selectedWhich === 'b')
        });
      }
    }

    // 2) 포함 정수 집합 산출
    const solSegs = ineqComputeSolutionSegments(st.intervals);
    const curVisInts = new Set();
    if (st.showIntDots && st.intervals.length > 0 && layout.pxPerUnit >= 14) {
      const minInt = Math.ceil(layout.minVisWorld);
      const maxInt = Math.floor(layout.maxVisWorld);
      for (let n = minInt; n <= maxInt; n++) {
        if (ineqPointInSegments(n, solSegs)) curVisInts.add(n);
      }
    }

    // 3) 전 눈금 세로바 길이(±4.5px) & 두께(1.5px) 100% 균일 렌더링
    if (st.showAxisTicks) {
      const TICK_HALF_LEN = 4.5;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineCap = 'butt';
      ctx.strokeStyle = pal.tick;
      ctx.lineWidth = 1.5;

      for (let t = firstTick; t <= lastTick; t += step) {
        const px = layout.toPx(t);
        const isMarkedInt = st.showIntDots && markedSet.has(t);
        const coveredByPoint = curVisInts.has(t) || activeEndpoints.some((ep) => Math.abs(layout.toPx(ep.val) - px) < 2.5);
        if (!coveredByPoint) {
          ctx.beginPath();
          ctx.moveTo(px, layout.axisY - TICK_HALF_LEN);
          ctx.lineTo(px, layout.axisY + TICK_HALF_LEN);
          ctx.stroke();
        }

        const hasCustomHere = activeEndpoints.some((ep) => ep.label && Math.abs(ep.val - t) * layout.pxPerUnit < 14);
        if (!hasCustomHere) {
          ctx.font = `${isMarkedInt ? '800' : '600'} 13.5px Pretendard, -apple-system, sans-serif`;
          ctx.fillStyle = pal.tickText;
          ctx.fillText(String(t), px, layout.axisY + 10);
        }
      }
      ctx.restore();
    }

    // 4) 부등식 구간 기둥 & 지붕 벡터
    const leftBound = layout.axisLeftPx + 6;
    const rightBound = layout.axisRightPx - 6;
    const clampVisPx = (wx) => Math.max(leftBound, Math.min(rightBound, layout.toPx(wx)));

    const pushActionChip = (it, cx, roofY) => {
      if (!hitOut) return;
      let flipText = '바깥';
      if (it.kind === 'outside') flipText = '사이';
      else if (it.kind === 'rayLeft' || it.kind === 'rayRight') flipText = '반대';
      const y = Math.max(22, roofY - 17);
      hitOut.actions.push({
        id: it.id,
        cx,
        y,
        flipText,
        flipRect: { x: cx - 42, y: y - 11, w: 54, h: 22 },
        delRect: { x: cx + 16, y: y - 11, w: 23, h: 22 }
      });
    };

    for (let i = 0; i < allIntervalsToDraw.length; i++) {
      const it = allIntervalsToDraw[i];
      const isPreview = Boolean(it._isPreview);
      const isSelected = !isExport && !isPreview && (selectedId === it.id);
      const roofY = layout.levelY(it.level);

      ctx.save();
      if (isPreview) ctx.globalAlpha = 0.65;
      ctx.strokeStyle = pal.stroke;
      ctx.fillStyle = pal.stroke;
      ctx.lineWidth = isSelected ? 2.75 : 2.3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (it.kind === 'between') {
        const lo = Math.min(it.a, it.b);
        const hi = Math.max(it.a, it.b);
        const px1 = layout.toPx(lo);
        const px2 = layout.toPx(hi);
        const vis1 = clampVisPx(lo);
        const vis2 = clampVisPx(hi);

        ineqDrawVerticalArch(ctx, px1, px2, vis1, vis2, layout.axisY, roofY, leftBound, rightBound);

        if (hitOut && !isPreview) {
          hitOut.roofs.push({ id: it.id, x1: vis1, x2: vis2, y: roofY });
          pushActionChip(it, (vis1 + vis2) / 2, roofY);
        }
      } else if (it.kind === 'outside') {
        const lo = Math.min(it.a, it.b);
        const hi = Math.max(it.a, it.b);
        const px1 = layout.toPx(lo);
        const px2 = layout.toPx(hi);

        if (px1 > leftBound) ineqDrawVerticalRay(ctx, px1, layout.axisY, roofY, leftBound, -1, leftBound, rightBound);
        if (px2 < rightBound) ineqDrawVerticalRay(ctx, px2, layout.axisY, roofY, rightBound, 1, leftBound, rightBound);

        if (hitOut && !isPreview) {
          if (px1 > leftBound) hitOut.roofs.push({ id: it.id, x1: leftBound, x2: Math.min(rightBound, px1), y: roofY });
          if (px2 < rightBound) hitOut.roofs.push({ id: it.id, x1: Math.max(leftBound, px2), x2: rightBound, y: roofY });
          const c1 = Math.max(leftBound, Math.min(rightBound, px1));
          const c2 = Math.max(leftBound, Math.min(rightBound, px2));
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.1;
          ctx.globalAlpha = isSelected ? 0.35 : 0.16;
          ctx.beginPath();
          ctx.moveTo(c1, roofY);
          ctx.lineTo(c2, roofY);
          ctx.stroke();
          ctx.restore();
          pushActionChip(it, (c1 + c2) / 2, roofY);
        }
      } else if (it.kind === 'rayRight') {
        const px1 = layout.toPx(it.a);
        if (px1 < rightBound) {
          ineqDrawVerticalRay(ctx, px1, layout.axisY, roofY, rightBound, 1, leftBound, rightBound);
        }
        if (hitOut && !isPreview) {
          const v1 = Math.max(leftBound, Math.min(rightBound, px1));
          hitOut.roofs.push({ id: it.id, x1: v1, x2: rightBound, y: roofY });
          pushActionChip(it, (v1 + rightBound) / 2, roofY);
          hitOut.endpoints.push({ id: it.id, which: 'infRight', level: it.level, isSelected, x: rightBound, y: roofY, r: 16 });
        }
      } else if (it.kind === 'rayLeft') {
        const px1 = layout.toPx(it.a);
        if (px1 > leftBound) {
          ineqDrawVerticalRay(ctx, px1, layout.axisY, roofY, leftBound, -1, leftBound, rightBound);
        }
        if (hitOut && !isPreview) {
          const v1 = Math.max(leftBound, Math.min(rightBound, px1));
          hitOut.roofs.push({ id: it.id, x1: leftBound, x2: v1, y: roofY });
          pushActionChip(it, (leftBound + v1) / 2, roofY);
          hitOut.endpoints.push({ id: it.id, which: 'infLeft', level: it.level, isSelected, x: leftBound, y: roofY, r: 16 });
        }
      }
      ctx.restore();
    }

    // 5) 정수 점 동심원 파동 & 스프링 도트
    const rippleWaves = (!isExport && Array.isArray(opts.rippleWaves)) ? opts.rippleWaves : null;
    const nowTs = opts.nowTs || 0;
    if (rippleWaves && rippleWaves.length > 0) {
      ctx.save();
      for (let i = 0; i < rippleWaves.length; i++) {
        const wv = rippleWaves[i];
        const elapsed = nowTs - wv.startTs;
        if (elapsed < 0 || elapsed >= wv.dur) continue;
        const p = elapsed / wv.dur;
        const ease = 1 - Math.pow(1 - p, 2.4);
        const r = 4 + (wv.maxR - 4) * ease;
        const px = layout.toPx(wv.worldX);
        if (px < layout.axisLeftPx || px > layout.axisRightPx) continue;
        ctx.globalAlpha = (1 - p) * 0.7;
        ctx.strokeStyle = pal.intWave;
        ctx.lineWidth = 1.8 * (1 - p * 0.45);
        ctx.beginPath();
        ctx.arc(px, layout.axisY, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (st.showIntDots && curVisInts.size > 0) {
      ctx.save();
      for (const n of curVisInts) {
        const px = layout.toPx(n);
        const hasEpAtInt = activeEndpoints.some((ep) => !ep.isPreview && Math.abs(layout.toPx(ep.val) - px) < 3.5);
        const sc = (!isExport && typeof opts.evalDotScale === 'function') ? opts.evalDotScale(n, nowTs) : 1;
        const isMarked = markedSet.has(n);
        const isHovered = !isExport && opts.hoverIntVal === n;

        const haloR = (hasEpAtInt ? 11.2 : (isMarked ? 10.5 : (isHovered ? 9.6 : 8.4))) * sc;
        ctx.fillStyle = pal.intRing;
        ctx.beginPath();
        ctx.arc(px, layout.axisY, Math.max(0.5, haloR), 0, Math.PI * 2);
        ctx.fill();

        if (isMarked && !hasEpAtInt) {
          ctx.strokeStyle = pal.intFill;
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          ctx.arc(px, layout.axisY, Math.max(1, 8.0 * sc), 0, Math.PI * 2);
          ctx.stroke();
        }

        if (!hasEpAtInt) {
          const coreR = (isMarked ? 4.3 : 3.8) * sc;
          ctx.fillStyle = pal.intFill;
          ctx.beginPath();
          ctx.arc(px, layout.axisY, Math.max(0.5, coreR), 0, Math.PI * 2);
          ctx.fill();

          if (hitOut) {
            hitOut.intDots.push({ val: n, x: px, y: layout.axisY, r: 12.5 });
          }
        }
      }
      ctx.restore();
    }

    // 6) 끝점 클러스터 통합 렌더링 (● + ○ 경계 겹침 시 순서 무관 과녁 동심원 ⦿ 표시)
    const epClusters = [];
    for (let i = 0; i < activeEndpoints.length; i++) {
      const ep = activeEndpoints[i];
      const px = layout.toPx(ep.val);
      if (px < layout.axisLeftPx + 3 || px > layout.axisRightPx - 3) continue;
      let found = null;
      for (let j = 0; j < epClusters.length; j++) {
        if (Math.abs(epClusters[j].px - px) < 3.5) {
          found = epClusters[j];
          break;
        }
      }
      if (!found) {
        found = { px, val: ep.val, items: [] };
        epClusters.push(found);
      }
      found.items.push(ep);
    }

    const bgMaskCol = isExport ? pal.exportBg : pal.bg;

    for (let i = 0; i < epClusters.length; i++) {
      const cl = epClusters[i];
      const px = cl.px;
      const hasInc = cl.items.some((e) => e.inc);
      const hasExc = cl.items.some((e) => !e.inc);
      const anyFocused = cl.items.some((e) => e.isEpFocused);
      const allPreview = cl.items.every((e) => e.isPreview);

      ctx.save();
      if (allPreview) ctx.globalAlpha = 0.65;

      if (anyFocused && !isExport) {
        ctx.fillStyle = pal.focusGlow;
        ctx.beginPath();
        ctx.arc(px, layout.axisY, (hasInc && hasExc) ? 14 : 12, 0, Math.PI * 2);
        ctx.fill();
      }

      if (hasInc && hasExc) {
        const outerR = 7.8;
        const innerR = 3.3;
        ctx.beginPath();
        ctx.arc(px, layout.axisY, outerR, 0, Math.PI * 2);
        ctx.fillStyle = bgMaskCol;
        ctx.fill();
        ctx.lineWidth = 2.15;
        ctx.strokeStyle = pal.stroke;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, layout.axisY, innerR, 0, Math.PI * 2);
        ctx.fillStyle = pal.stroke;
        ctx.fill();
      } else if (hasInc) {
        ctx.beginPath();
        ctx.arc(px, layout.axisY, 5.7, 0, Math.PI * 2);
        ctx.fillStyle = pal.stroke;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, layout.axisY, 5.7, 0, Math.PI * 2);
        ctx.fillStyle = bgMaskCol;
        ctx.fill();
        ctx.lineWidth = 2.3;
        ctx.strokeStyle = pal.stroke;
        ctx.stroke();
      }

      let customLabelRow = 0;
      let numericDrawn = false;

      for (let j = 0; j < cl.items.length; j++) {
        const ep = cl.items[j];
        if (hitOut && !ep.isPreview) {
          hitOut.endpoints.push({
            id: ep.it.id,
            which: ep.which,
            level: ep.it.level,
            isSelected: ep.isSelected,
            x: px,
            y: layout.axisY,
            r: (hasInc && hasExc) ? 15.5 : 14.5
          });
        }

        const onGridTick = Math.abs(ep.val - Math.round(ep.val / step) * step) < 1e-5;
        const isExactInt = Math.abs(ep.val - Math.round(ep.val)) < 1e-5;
        const shouldDrawLabel = Boolean(ep.label) || (!st.showAxisTicks) || (step >= 5 && !onGridTick && isExactInt);
        const dispText = ep.label ? ep.label : ineqFormatNumClean(ep.val);

        let rowIdx = customLabelRow;
        if (shouldDrawLabel) {
          if (!(!ep.label && numericDrawn)) {
            if (!ep.label) numericDrawn = true;
            rowIdx = customLabelRow++;
            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            if (ep.label && !/^-?\d+(\.\d+)?$/.test(ep.label)) {
              ctx.font = 'italic 700 15.5px "Cambria Math", "Times New Roman", Georgia, serif';
            } else {
              ctx.font = '700 13.5px Pretendard, -apple-system, sans-serif';
            }
            const lblY = layout.axisY + 10 + rowIdx * 18;
            const tw = ctx.measureText(dispText).width;
            ctx.fillStyle = bgMaskCol;
            ctx.fillRect(px - tw / 2 - 3, lblY - 1, tw + 6, 17);

            ctx.fillStyle = pal.stroke;
            ctx.fillText(dispText, px, lblY);
            ctx.restore();
          }
        }

        if (hitOut && !ep.isPreview) {
          hitOut.labels.push({
            id: ep.it.id,
            which: ep.which,
            level: ep.it.level,
            isSelected: ep.isSelected,
            x: px,
            y: layout.axisY + 18 + Math.max(0, rowIdx) * 18,
            w: 34,
            h: 20
          });
        }
      }

      ctx.restore();
    }

    // 7) 스튜디오 편집용 순수 벡터 플로팅 칩
    if (!isExport && hitOut && opts.activeActionId) {
      for (let i = 0; i < hitOut.actions.length; i++) {
        const chip = hitOut.actions[i];
        if (chip.id === opts.activeActionId) {
          ineqDrawPureVectorActionChips(ctx, chip, isLight);
        }
      }
    }

    ctx.restore();
    return { solSegs, curVisInts };
  }

  // =========================================================================
  // 4. 칠판 카드 실시간 벡터 렌더러 & 인쇄/익스포트 (필수 패치: drawW×drawH 스케일 + forceLightPrint)
  // =========================================================================
  GraphApp.prototype.renderIneqStudioBoardCardDiagram = function (srcState, opts = null) {
    const st = ineqNormalizeStateData(srcState);
    if (!st.intervals.length) {
      return { dataUrl: '', offCanvas: null, aspect: INEQ_DEFAULT_CARD_ASPECT, logicalW: 520, logicalH: 132, rendered: false };
    }

    const expLayout = ineqComputeTightExportLayout(st);
    const refW = expLayout.w;
    const refH = expLayout.h;
    const aspect = expLayout.aspect;

    const forceLightPrint = Boolean(opts && opts.forceLightPrint);
    const skipDataUrl = Boolean(opts && opts.skipDataUrl);
    const directCtx = (opts && opts.targetCtx) ? opts.targetCtx : null;

    const scaleUp = ineqClamp(960 / Math.max(refW, refH), 1.35, 2.2);
    const baseExportW = Math.max(200, Math.round(refW * scaleUp));
    const baseExportH = Math.max(80, Math.round(refH * scaleUp));
    const drawW = (directCtx && typeof opts.targetW === 'number' && opts.targetW > 2) ? opts.targetW : baseExportW;
    const drawH = (directCtx && typeof opts.targetH === 'number' && opts.targetH > 2) ? opts.targetH : baseExportH;
    const dpr = 2;

    let offCv = null;
    let octx = directCtx;
    if (!directCtx) {
      if (typeof document === 'undefined') {
        return { dataUrl: '', offCanvas: null, aspect, logicalW: refW, logicalH: refH, rendered: false };
      }
      offCv = document.createElement('canvas');
      offCv.width = baseExportW * dpr;
      offCv.height = baseExportH * dpr;
      octx = offCv.getContext('2d');
    }
    if (!octx) {
      return { dataUrl: '', offCanvas: null, aspect, logicalW: refW, logicalH: refH, rendered: false };
    }

    const curTheme = (this.canvasThemes && this.canvasThemes[this.currentThemeKey]) || null;
    const isMono = Boolean(this.isMonochromeMode);
    const isLight = (forceLightPrint || isMono)
      ? true
      : (curTheme
        ? (curTheme.isLight !== false)
        : (typeof document !== 'undefined' && document.body && document.body.classList.contains('theme-light')));
    const cardBg = (forceLightPrint || isMono)
      ? '#ffffff'
      : ((curTheme && curTheme.bg) ? curTheme.bg : (isLight ? '#ffffff' : '#0f172a'));

    const pal = ineqGetPalette(isLight, cardBg);

    octx.save();
    if (!directCtx) {
      octx.scale(dpr, dpr);
    }
    octx.beginPath();
    octx.rect(0, 0, drawW, drawH);
    octx.clip();
    octx.scale(drawW / refW, drawH / refH);

    ineqRenderVectorScene(octx, st, expLayout, pal, {
      isExport: true,
      isLight,
      skipClear: true
    });

    octx.restore();

    if (directCtx) {
      return { dataUrl: '', offCanvas: null, aspect, logicalW: refW, logicalH: refH, rendered: true };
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
      logicalW: refW,
      logicalH: refH,
      rendered: true
    };
  };

  // =========================================================================
  // 5. 부등식 수직선 스튜디오 모달 본체 (#modalIneqStudio)
  // =========================================================================
  GraphApp.prototype.initIneqStudioModal = function () {
    if (this._ineqStudioInitialized) return;
    this._ineqStudioInitialized = true;
    this.isIneqStudioOpen = false;

    const app = this;
    const modal = document.getElementById('modalIneqStudio');
    const studioHeaderEl = modal ? modal.querySelector('.ineq-studio-header') : null;
    const studioBody = document.getElementById('ineqStudioBody');
    const mainCanvas = document.getElementById('ineqStudioCanvas');
    if (!modal || !studioBody || !mainCanvas) return;
    if (modal.dataset) {
      modal.dataset.toolkitReplayModal = 'ineq_numberline_studio';
    }

    const ctx = mainCanvas.getContext('2d');
    const hudEl = document.getElementById('ineqTopStatusHud');
    const lblRangeSpan = document.getElementById('lblIneqRangeSpan');
    const btnArchive = document.getElementById('btnIneqArchiveToBoard');
    const btnClose = document.getElementById('btnCloseIneqStudio');
    const btnUndo = document.getElementById('btnIneqUndo');
    const btnZoomOut = document.getElementById('btnIneqZoomOut');
    const btnZoomIn = document.getElementById('btnIneqZoomIn');
    const btnResetOrigin = document.getElementById('btnIneqResetOrigin');
    const btnIntDots = document.getElementById('btnIneqIntDots');
    const btnAxisTicks = document.getElementById('btnIneqAxisTicks');
    const btnAutoFit = document.getElementById('btnIneqAutoFit');
    const btnClearAll = document.getElementById('btnIneqClearAll');

    const popEl = document.getElementById('ineqLabelPopover');
    const popGrid = document.getElementById('ineqPopChipGrid');
    const popInput = document.getElementById('ineqPopCustomInput');
    const btnPopApply = document.getElementById('btnIneqPopApply');

    modal.addEventListener('pointerenter', () => {
      if (app.virtualStylusEl && !app.isAudioPlaying) {
        app.virtualStylusEl.style.display = 'none';
      }
    });

    modal.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    let state = ineqNormalizeStateData(null);
    let markedSet = new Set();
    let selectedId = null;
    let selectedWhich = null;
    let hoverInfo = null;
    let drag = null;
    let popTarget = null;
    let lastCanvasTapAt = 0;

    let bodyScale = 1;
    let lastScaledModalW = 0;
    let lastScaledModalH = 0;
    let rafId = 0;
    let animLoopRaf = 0;
    let inertiaRaf = 0;
    let inertiaVelWorldPerMs = 0;
    let inertiaLastTs = 0;
    let camAnimId = 0;
    let camTargetSig = '';
    let lastAppliedReplayStaticSig = '';

    const intDotAnims = new Map();
    const rippleWaves = [];
    let prevVisibleIntSet = new Set();
    const undoStack = [];

    const hitBoxes = {
      actions: [],
      endpoints: [],
      labels: [],
      roofs: [],
      intDots: []
    };

    const isReplayLocked = () => Boolean(
      app._isAudioReplayActive ||
      app.isStudentAudioVideoOnlyMode ||
      app._isStudentLiveViewerActive ||
      app._isApplyingAudioTimelineState
    );

    const isLightUiTheme = () => Boolean(
      typeof document !== 'undefined' &&
      document.body &&
      document.body.classList.contains('theme-light')
    );

    const recordIneqStudioAudioState = (force = false) => {
      if (!app.isIneqStudioOpen) return;
      if ((!app.isAudioRecording && !app.isLiveBroadcasting) || isReplayLocked()) return;
      if (typeof app._recordAudioWorkspaceStateIfNeeded === 'function') {
        app._recordAudioWorkspaceStateIfNeeded(Boolean(force));
      }
    };

    // 단일 클릭 시 펜촉·스위치 채터링 및 합성 click 이중 발동 원천 차단
    const bindSingleTap = (btnEl, handler, minGapMs = 250) => {
      if (!btnEl || typeof handler !== 'function') return;
      let downPtrId = null;
      let downX = 0;
      let downY = 0;
      let suppressClickUntil = 0;
      let lastExecAt = 0;

      const runOnce = (ev) => {
        if (isReplayLocked()) return;
        const now = performance.now();
        if (now - lastExecAt < minGapMs) return;
        lastExecAt = now;
        try { btnEl.blur(); } catch (_) { }
        handler(ev);
      };

      btnEl.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        if (isReplayLocked()) return;
        if (ev.pointerType === 'pen' || ev.pointerType === 'touch') {
          downPtrId = ev.pointerId;
          downX = ev.clientX;
          downY = ev.clientY;
        } else {
          downPtrId = null;
        }
      });

      btnEl.addEventListener('pointerup', (ev) => {
        if (downPtrId === null || ev.pointerId !== downPtrId) return;
        downPtrId = null;
        if (isReplayLocked()) return;
        const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
        const r = btnEl.getBoundingClientRect();
        const pad = 14;
        const inside = r.width > 0 &&
          ev.clientX >= r.left - pad && ev.clientX <= r.right + pad &&
          ev.clientY >= r.top - pad && ev.clientY <= r.bottom + pad;
        if (moved <= 22 && inside) {
          suppressClickUntil = performance.now() + 450;
          ev.preventDefault();
          runOnce(ev);
        }
      });

      btnEl.addEventListener('pointercancel', () => {
        downPtrId = null;
      });

      btnEl.addEventListener('click', (ev) => {
        if (isReplayLocked()) return;
        if (suppressClickUntil > 0 && performance.now() < suppressClickUntil) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        suppressClickUntil = 0;
        runOnce(ev);
      });
    };

    ['ineqBottomDock', 'ineqRangeZoomCtrl', 'ineqLabelPopover'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    });

    const syncIneqStudioScale = () => {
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

      const rawScale = Math.min(1, availW / INEQ_LOGICAL_W, availH / INEQ_LOGICAL_H);
      const bodyW = Math.max(240, Math.round(INEQ_LOGICAL_W * rawScale));
      const bodyH = Math.max(160, Math.round(INEQ_LOGICAL_H * rawScale));
      bodyScale = Math.min(bodyW / INEQ_LOGICAL_W, bodyH / INEQ_LOGICAL_H);

      studioBody.style.width = `${bodyW}px`;
      studioBody.style.height = `${bodyH}px`;
      studioBody.style.setProperty('--ineq-st-scale', ineqClamp(bodyScale, 0.52, 1).toFixed(5));
    };

    const stopAllAnims = () => {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (animLoopRaf) { cancelAnimationFrame(animLoopRaf); animLoopRaf = 0; }
      if (inertiaRaf) { cancelAnimationFrame(inertiaRaf); inertiaRaf = 0; inertiaVelWorldPerMs = 0; }
      if (camAnimId) { cancelAnimationFrame(camAnimId); camAnimId = 0; camTargetSig = ''; }
      intDotAnims.clear();
      rippleWaves.length = 0;
    };

    const closeLabelPopover = () => {
      if (popEl) popEl.classList.remove('open');
      if (popInput && document.activeElement === popInput) {
        try { popInput.blur(); } catch (_) { }
      }
      popTarget = null;
    };

    const isLabelPopoverOpen = () => Boolean(popEl && popEl.classList.contains('open'));

    const syncControlsUI = () => {
      if (btnIntDots) btnIntDots.classList.toggle('is-on', Boolean(state.showIntDots));
      if (btnAxisTicks) btnAxisTicks.classList.toggle('is-on', Boolean(state.showAxisTicks));
      if (btnUndo) btnUndo.disabled = undoStack.length <= 1;
    };

    const pushUndo = () => {
      state.markedIntegers = Array.from(markedSet).sort((p, q) => p - q);
      const snap = JSON.stringify({
        intervals: state.intervals,
        markedIntegers: state.markedIntegers,
        centerWorld: ineqRound2(state.centerWorld),
        halfSpan: ineqRound2(state.halfSpan),
        showAxisTicks: state.showAxisTicks,
        showIntDots: state.showIntDots,
        nextId: state.nextId
      });
      if (undoStack.length && undoStack[undoStack.length - 1] === snap) {
        syncControlsUI();
        return;
      }
      undoStack.push(snap);
      if (undoStack.length > 50) undoStack.shift();
      syncControlsUI();
    };

    const popUndo = () => {
      if (inertiaRaf) { cancelAnimationFrame(inertiaRaf); inertiaRaf = 0; inertiaVelWorldPerMs = 0; }
      if (undoStack.length <= 1) return;
      undoStack.pop();
      const prev = ineqNormalizeStateData(JSON.parse(undoStack[undoStack.length - 1]));
      state = prev;
      markedSet = new Set(prev.markedIntegers);
      selectedId = null;
      selectedWhich = null;
      closeLabelPopover();
      syncControlsUI();
      requestRender();
      recordIneqStudioAudioState(true);
    };

    // 정수 점 스프링 & 파동 애니메이션
    const evalDotScale = (n, now) => {
      const anim = intDotAnims.get(n);
      if (!anim) return 1;
      const elapsed = now - (anim.startTs + anim.delay);
      if (elapsed < 0) return 0.01;
      if (elapsed >= anim.dur) return 1;
      const t = elapsed / anim.dur;
      if (t < 0.42) {
        const p = t / 0.42;
        return (1 - Math.pow(1 - p, 2)) * anim.peak;
      }
      const p = (t - 0.42) / 0.58;
      return anim.peak + (1 - anim.peak) * (0.5 - 0.5 * Math.cos(p * Math.PI));
    };

    const hasActiveDotAnims = (now) => {
      for (const [k, a] of intDotAnims.entries()) {
        if (now < a.startTs + a.delay + a.dur) return true;
        intDotAnims.delete(k);
      }
      for (let i = rippleWaves.length - 1; i >= 0; i--) {
        if (now >= rippleWaves[i].startTs + rippleWaves[i].dur) {
          rippleWaves.splice(i, 1);
        }
      }
      return rippleWaves.length > 0 || intDotAnims.size > 0;
    };

    const ensureDotAnimLoop = () => {
      if (animLoopRaf || !app.isIneqStudioOpen) return;
      const tick = (now) => {
        if (!app.isIneqStudioOpen) { animLoopRaf = 0; return; }
        renderStudio(now);
        if (hasActiveDotAnims(now)) {
          animLoopRaf = requestAnimationFrame(tick);
        } else {
          animLoopRaf = 0;
        }
      };
      animLoopRaf = requestAnimationFrame(tick);
    };

    const triggerAllIntDotsStagger = () => {
      const now = performance.now();
      intDotAnims.clear();
      rippleWaves.length = 0;
      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
      if (layout.pxPerUnit < 14 || !state.intervals.length) {
        requestRender();
        return;
      }
      const solSegs = ineqComputeSolutionSegments(state.intervals);
      const minInt = Math.ceil(layout.minVisWorld);
      const maxInt = Math.floor(layout.maxVisWorld);
      let idx = 0;
      for (let n = minInt; n <= maxInt; n++) {
        if (!ineqPointInSegments(n, solSegs)) continue;
        const delay = Math.min(220, idx * 22);
        intDotAnims.set(n, { startTs: now, delay, dur: 320, peak: 1.38 });
        rippleWaves.push({ worldX: n, startTs: now + delay, dur: 420, maxR: 18.5 });
        idx++;
      }
      ensureDotAnimLoop();
    };

    const triggerSingleIntTapEffect = (n) => {
      const now = performance.now();
      for (let i = rippleWaves.length - 1; i >= 0; i--) {
        if (rippleWaves[i].worldX === n) rippleWaves.splice(i, 1);
      }
      intDotAnims.set(n, { startTs: now, delay: 0, dur: 360, peak: 1.52 });
      rippleWaves.push({ worldX: n, startTs: now, dur: 440, maxR: 22 });
      rippleWaves.push({ worldX: n, startTs: now + 70, dur: 440, maxR: 16 });
      ensureDotAnimLoop();
    };

    const triggerNewlyEnteredIntEffect = (n) => {
      const now = performance.now();
      if (rippleWaves.length > 24) rippleWaves.splice(0, rippleWaves.length - 24);
      intDotAnims.set(n, { startTs: now, delay: 0, dur: 280, peak: 1.35 });
      rippleWaves.push({ worldX: n, startTs: now, dur: 360, maxR: 16.5 });
      ensureDotAnimLoop();
    };

    // 스튜디오 메인 렌더링 (860×470 고정 논리 좌표 + Retina 슈퍼샘플링)
    const renderStudio = (nowTs = performance.now()) => {
      if (!app.isIneqStudioOpen || modal.style.display === 'none') return;
      const effScale = Math.max(0.25, Number(bodyScale) || 1);
      const dpr = (typeof app._getToolkitCanvasRenderDpr === 'function')
        ? app._getToolkitCanvasRenderDpr(INEQ_LOGICAL_W, INEQ_LOGICAL_H, effScale, 3.2)
        : Math.min(2.5, Math.max(2.0, window.devicePixelRatio || 2));

      const targetW = Math.max(64, Math.round(INEQ_LOGICAL_W * effScale * dpr));
      const targetH = Math.max(64, Math.round(INEQ_LOGICAL_H * effScale * dpr));
      if (mainCanvas.width !== targetW || mainCanvas.height !== targetH) {
        mainCanvas.width = targetW;
        mainCanvas.height = targetH;
      }

      const isLight = isLightUiTheme();
      const pal = ineqGetPalette(isLight);
      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);

      ctx.save();
      ctx.setTransform(targetW / INEQ_LOGICAL_W, 0, 0, targetH / INEQ_LOGICAL_H, 0, 0);

      state.markedSet = markedSet;
      const activeActionId = drag ? null : ((hoverInfo && hoverInfo.intervalId) || selectedId);
      const { solSegs, curVisInts } = ineqRenderVectorScene(ctx, state, layout, pal, {
        isExport: false,
        isLight,
        nowTs,
        hitBoxes,
        previewInterval: (drag && drag.mode === 'create') ? drag.previewInterval : null,
        selectedId,
        selectedWhich,
        activeActionId,
        rulerHighlight: Boolean((hoverInfo && hoverInfo.type === 'rulerPan') || (drag && drag.mode === 'pan') || inertiaRaf),
        hoverIntVal: (hoverInfo && hoverInfo.type === 'intDot') ? hoverInfo.val : null,
        rippleWaves,
        evalDotScale
      });

      ctx.restore();

      if (!isReplayLocked() && prevVisibleIntSet.size > 0 && !inertiaRaf) {
        for (const n of curVisInts) {
          if (!prevVisibleIntSet.has(n) && !intDotAnims.has(n)) {
            triggerNewlyEnteredIntEffect(n);
          }
        }
      }
      prevVisibleIntSet = curVisInts;

      for (const m of Array.from(markedSet)) {
        if (!ineqPointInSegments(m, solSegs)) markedSet.delete(m);
      }

      if (lblRangeSpan) {
        lblRangeSpan.textContent = `${Math.round(layout.minVisWorld)} ~ ${Math.round(layout.maxVisWorld)}`;
      }
      if (hudEl) {
        if (!state.intervals.length || !state.showIntDots) {
          hudEl.innerHTML = '';
        } else {
          const info = ineqCountFiniteIntegers(solSegs);
          hudEl.innerHTML = info.infinite
            ? ''
            : `<div class="ineq-hud-pill"><span class="ineq-hud-dot"></span><span>정수 ${info.count}개</span></div>`;
        }
      }
    };

    const requestRender = () => {
      if (rafId || animLoopRaf || !app.isIneqStudioOpen) return;
      rafId = requestAnimationFrame((now) => {
        rafId = 0;
        renderStudio(now);
      });
    };

    // 물리 관성 스크롤
    const stopInertia = (recordHist = false) => {
      if (inertiaRaf) {
        cancelAnimationFrame(inertiaRaf);
        inertiaRaf = 0;
        inertiaVelWorldPerMs = 0;
        if (recordHist) {
          pushUndo();
          recordIneqStudioAudioState(true);
        }
      }
    };

    const startInertiaScroll = (initialVelWorldPerMs) => {
      stopInertia(false);
      if (Math.abs(initialVelWorldPerMs) < 0.0018) {
        pushUndo();
        recordIneqStudioAudioState(true);
        return;
      }
      const maxV = state.halfSpan * 0.012;
      inertiaVelWorldPerMs = ineqClamp(initialVelWorldPerMs, -maxV, maxV);
      inertiaLastTs = performance.now();

      const stepInertia = (now) => {
        if (!app.isIneqStudioOpen || isReplayLocked()) {
          inertiaRaf = 0;
          return;
        }
        const dt = ineqClamp(now - inertiaLastTs, 1, 48);
        inertiaLastTs = now;
        state.centerWorld = ineqClamp(state.centerWorld + inertiaVelWorldPerMs * dt, -1e6, 1e6);
        inertiaVelWorldPerMs *= Math.exp(-dt / 290);

        renderStudio(now);
        recordIneqStudioAudioState(false);

        const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
        const remainingPxPerSec = Math.abs(inertiaVelWorldPerMs) * 1000 * layout.pxPerUnit;
        if (remainingPxPerSec > 10) {
          inertiaRaf = requestAnimationFrame(stepInertia);
        } else {
          inertiaRaf = 0;
          inertiaVelWorldPerMs = 0;
          pushUndo();
          recordIneqStudioAudioState(true);
        }
      };
      inertiaRaf = requestAnimationFrame(stepInertia);
    };

    // 카메라 이동 & 구간 자동 맞춤
    const animateCameraTo = (targetCenter, targetHalfSpan) => {
      stopInertia(false);
      const clampedS = ineqClamp(targetHalfSpan, 2.5, 2500);
      const clampedC = ineqClamp(targetCenter, -1e6, 1e6);
      const sig = `${clampedC.toFixed(3)}_${clampedS.toFixed(3)}`;

      if (camAnimId && camTargetSig === sig) return;
      if (Math.abs(state.centerWorld - clampedC) < 1e-3 && Math.abs(state.halfSpan - clampedS) < 1e-3) return;

      if (camAnimId) cancelAnimationFrame(camAnimId);
      camTargetSig = sig;
      const startC = state.centerWorld;
      const startS = state.halfSpan;
      const t0 = performance.now();
      const dur = 200;

      const stepAnim = (now) => {
        if (!app.isIneqStudioOpen || isReplayLocked()) {
          camAnimId = 0;
          camTargetSig = '';
          return;
        }
        const p = Math.min(1, (now - t0) / dur);
        const ease = 1 - Math.pow(1 - p, 3);
        state.centerWorld = startC + (clampedC - startC) * ease;
        state.halfSpan = startS + (clampedS - startS) * ease;
        renderStudio(now);
        if (p < 1) {
          recordIneqStudioAudioState(false);
          camAnimId = requestAnimationFrame(stepAnim);
        } else {
          camAnimId = 0;
          camTargetSig = '';
          pushUndo();
          recordIneqStudioAudioState(true);
        }
      };
      camAnimId = requestAnimationFrame(stepAnim);
    };

    const zoomViewport = (factor, anchorWorld = null) => {
      stopInertia(false);
      if (camAnimId) { cancelAnimationFrame(camAnimId); camAnimId = 0; camTargetSig = ''; }
      const oldSpan = state.halfSpan;
      const newSpan = ineqClamp(oldSpan * factor, 2.5, 2500);
      if (Math.abs(newSpan - oldSpan) < 1e-4) return;
      if (anchorWorld !== null) {
        const ratio = (anchorWorld - state.centerWorld) / oldSpan;
        state.centerWorld = ineqClamp(anchorWorld - ratio * newSpan, -1e6, 1e6);
      }
      state.halfSpan = newSpan;
      requestRender();
      recordIneqStudioAudioState(false);
    };

    const autoFitToIntervals = () => {
      if (!state.intervals.length) {
        animateCameraTo(0, INEQ_DEFAULT_HALF_SPAN);
        return;
      }
      const vals = [];
      for (let i = 0; i < state.intervals.length; i++) {
        const it = state.intervals[i];
        vals.push(it.a);
        if (it.kind === 'between' || it.kind === 'outside') vals.push(it.b);
      }
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const mid = (minV + maxV) / 2;
      const span = Math.max(4, maxV - minV);
      animateCameraTo(mid, Math.max(3.8, span * 0.85));
    };

    const snapWorldSmart = (rawW, layout, fineBypass) => {
      const clamped = ineqClamp(rawW, layout.minVisWorld, layout.maxVisWorld);
      const step = layout.tickStep;
      if (fineBypass) {
        const fine = step / 10;
        return Math.round(clamped / fine) * fine;
      }
      const nearestTick = Math.round(clamped / step) * step;
      if (Math.abs(clamped - nearestTick) * layout.pxPerUnit <= 11.5) {
        return nearestTick;
      }
      if (step >= 10) {
        const sub = step / 2;
        const nearestSub = Math.round(clamped / sub) * sub;
        if (Math.abs(clamped - nearestSub) * layout.pxPerUnit <= 7) {
          return nearestSub;
        }
      }
      const subUnit = step === 1 ? 0.1 : (step / 10);
      return Math.round(clamped / subUnit) * subUnit;
    };

    const findLowestFreeLevel = () => {
      const used = new Set(state.intervals.map((it) => it.level));
      for (let lv = 1; lv <= 4; lv++) {
        if (!used.has(lv)) return lv;
      }
      return (state.intervals.length % 4) + 1;
    };

    const getLogicalPt = (clientX, clientY) => {
      const rect = mainCanvas.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left) * (INEQ_LOGICAL_W / rect.width),
        y: (clientY - rect.top) * (INEQ_LOGICAL_H / rect.height)
      };
    };

    const hitTestStudio = (pt, layout) => {
      const activeId = (hoverInfo && hoverInfo.intervalId) || selectedId;
      for (let i = 0; i < hitBoxes.actions.length; i++) {
        const chip = hitBoxes.actions[i];
        if (chip.id !== activeId) continue;
        const fr = chip.flipRect;
        if (pt.x >= fr.x && pt.x <= fr.x + fr.w && pt.y >= fr.y && pt.y <= fr.y + fr.h) {
          return { type: 'actionFlip', intervalId: chip.id };
        }
        const dr = chip.delRect;
        if (pt.x >= dr.x && pt.x <= dr.x + dr.w && pt.y >= dr.y && pt.y <= dr.y + dr.h) {
          return { type: 'actionDelete', intervalId: chip.id };
        }
      }

      let bestEp = null;
      let bestScore = Infinity;
      for (let i = 0; i < hitBoxes.endpoints.length; i++) {
        const ep = hitBoxes.endpoints[i];
        const d = Math.hypot(pt.x - ep.x, pt.y - ep.y);
        if (d <= ep.r) {
          const priorityPenalty = (ep.isSelected ? -100 : 0) - ((ep.level || 1) * 10);
          const score = d + priorityPenalty;
          if (score < bestScore) {
            bestScore = score;
            bestEp = ep;
          }
        }
      }
      if (bestEp) {
        return { type: 'endpoint', intervalId: bestEp.id, which: bestEp.which };
      }

      if (state.showIntDots) {
        for (let i = 0; i < hitBoxes.intDots.length; i++) {
          const idot = hitBoxes.intDots[i];
          if (Math.hypot(pt.x - idot.x, pt.y - idot.y) <= idot.r) {
            return { type: 'intDot', val: idot.val };
          }
        }
      }

      const matchingLabels = hitBoxes.labels.filter((lb) =>
        Math.abs(pt.x - lb.x) <= lb.w / 2 && Math.abs(pt.y - lb.y) <= lb.h / 2
      );
      if (matchingLabels.length) {
        matchingLabels.sort((p, q) => ((q.isSelected ? 10 : 0) + (q.level || 1)) - ((p.isSelected ? 10 : 0) + (p.level || 1)));
        const lb = matchingLabels[0];
        return { type: 'labelOrPan', intervalId: lb.id, which: lb.which };
      }

      for (let i = 0; i < hitBoxes.roofs.length; i++) {
        const rf = hitBoxes.roofs[i];
        if (pt.x >= rf.x1 - 6 && pt.x <= rf.x2 + 6 && Math.abs(pt.y - rf.y) <= 13) {
          return { type: 'roof', intervalId: rf.id };
        }
      }

      for (let i = 0; i < hitBoxes.actions.length; i++) {
        const chip = hitBoxes.actions[i];
        if (chip.id !== activeId) continue;
        if (Math.abs(pt.x - chip.cx) <= 48 && pt.y >= chip.y - 14 && pt.y <= chip.y + 22) {
          return { type: 'roof', intervalId: chip.id };
        }
      }

      if (pt.y > layout.axisY + 6 && pt.y < layout.axisY + 58) {
        return { type: 'rulerPan' };
      }

      return null;
    };

    const flipIntervalKind = (id) => {
      const it = state.intervals.find((x) => x.id === id);
      if (!it) return;
      if (it.kind === 'between') it.kind = 'outside';
      else if (it.kind === 'outside') it.kind = 'between';
      else if (it.kind === 'rayRight') it.kind = 'rayLeft';
      else if (it.kind === 'rayLeft') it.kind = 'rayRight';
      selectedId = it.id;
      pushUndo();
      requestRender();
      recordIneqStudioAudioState(true);
    };

    const deleteInterval = (id) => {
      const idx = state.intervals.findIndex((x) => x.id === id);
      if (idx < 0) return;
      state.intervals.splice(idx, 1);
      if (selectedId === id) {
        selectedId = null;
        selectedWhich = null;
      }
      closeLabelPopover();
      pushUndo();
      requestRender();
      recordIneqStudioAudioState(true);
    };

    const applyEndpointLabel = (val) => {
      if (!popTarget) return;
      const it = state.intervals.find((x) => x.id === popTarget.intervalId);
      if (it) {
        const clean = String(val || '').trim().slice(0, 12);
        if (popTarget.which === 'a') it.labelA = clean;
        else it.labelB = clean;
        pushUndo();
      }
      closeLabelPopover();
      requestRender();
      recordIneqStudioAudioState(true);
    };

    const openLabelPopover = (intervalId, which) => {
      const it = state.intervals.find((x) => x.id === intervalId);
      if (!it || !popEl || !popGrid || !popInput) return;
      popTarget = { intervalId, which };
      const curLbl = (which === 'a') ? it.labelA : it.labelB;
      const curVal = (which === 'a') ? it.a : it.b;

      popGrid.innerHTML = '';
      for (let i = 0; i < INEQ_LABEL_CHIPS.length; i++) {
        const item = INEQ_LABEL_CHIPS[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ineq-lbl-chip' + (item.value === '' ? ' num-auto' : '') + (curLbl === item.value ? ' active' : '');
        btn.textContent = item.label;
        bindSingleTap(btn, () => applyEndpointLabel(item.value), 220);
        popGrid.appendChild(btn);
      }
      popInput.value = curLbl;

      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
      const effScale = Math.max(0.25, Number(bodyScale) || 1);
      const px = ineqClamp(layout.toPx(curVal) * effScale, 132, Math.max(132, INEQ_LOGICAL_W * effScale - 132));
      const py = Math.min(INEQ_LOGICAL_H * effScale - 140, (layout.axisY + 32) * effScale);
      popEl.style.left = `${Math.round(px)}px`;
      popEl.style.top = `${Math.round(py)}px`;
      popEl.classList.add('open');
    };

    if (btnPopApply) {
      bindSingleTap(btnPopApply, () => applyEndpointLabel(popInput ? popInput.value : ''), 220);
    }
    if (popInput) {
      popInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          applyEndpointLabel(popInput.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeLabelPopover();
        }
      });
    }

    // 포인터 이벤트
    mainCanvas.addEventListener('pointerdown', (e) => {
      if (!app.isIneqStudioOpen || isReplayLocked()) return;
      if (drag) return;

      const wasSpinning = Boolean(inertiaRaf);
      stopInertia(true);

      const pt = getLogicalPt(e.clientX, e.clientY);
      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
      const now = performance.now();

      if (e.button === 1) {
        e.preventDefault();
        try { mainCanvas.setPointerCapture(e.pointerId); } catch (_) { }
        drag = {
          mode: 'pan',
          pointerId: e.pointerId,
          startX: pt.x,
          startY: pt.y,
          startCenter: state.centerWorld,
          pxPerUnit: layout.pxPerUnit,
          velSamples: [{ x: pt.x, ts: now }],
          moved: false
        };
        return;
      }

      if (e.button === 2) {
        const hit = hitTestStudio(pt, layout);
        if (hit && hit.intervalId) {
          e.preventDefault();
          deleteInterval(hit.intervalId);
        }
        return;
      }
      if (e.button !== 0 && e.pointerType !== 'pen' && e.pointerType !== 'touch') return;

      closeLabelPopover();
      const hit = hitTestStudio(pt, layout);
      try { mainCanvas.setPointerCapture(e.pointerId); } catch (_) { }

      if (hit) {
        if (hit.type === 'actionFlip') {
          if (now - lastCanvasTapAt >= 240) {
            lastCanvasTapAt = now;
            flipIntervalKind(hit.intervalId);
          }
          return;
        }
        if (hit.type === 'actionDelete') {
          if (now - lastCanvasTapAt >= 240) {
            lastCanvasTapAt = now;
            deleteInterval(hit.intervalId);
          }
          return;
        }
        if (hit.type === 'intDot') {
          const rawStart = layout.toWorld(pt.x);
          const snappedStart = snapWorldSmart(rawStart, layout, e.altKey || e.shiftKey);
          drag = {
            mode: 'create',
            pointerId: e.pointerId,
            startX: pt.x,
            startY: pt.y,
            startVal: snappedStart,
            startFromRightInf: false,
            startFromLeftInf: false,
            moved: false,
            tapIntDotVal: hit.val,
            previewInterval: {
              id: -1, _isPreview: true, kind: 'between',
              a: snappedStart, b: snappedStart,
              incA: false, incB: false, labelA: '', labelB: '',
              level: findLowestFreeLevel()
            }
          };
          return;
        }
        if (hit.type === 'rulerPan' || hit.type === 'labelOrPan') {
          drag = {
            mode: 'pan',
            pointerId: e.pointerId,
            startX: pt.x,
            startY: pt.y,
            startCenter: state.centerWorld,
            pxPerUnit: layout.pxPerUnit,
            velSamples: [{ x: pt.x, ts: now }],
            moved: false,
            tapLabelTarget: (!wasSpinning && hit.type === 'labelOrPan')
              ? { intervalId: hit.intervalId, which: hit.which }
              : null
          };
          requestRender();
          return;
        }
        if (hit.type === 'endpoint') {
          const it = state.intervals.find((x) => x.id === hit.intervalId);
          if (!it) return;
          selectedId = it.id;
          selectedWhich = (hit.which === 'a' || hit.which === 'b') ? hit.which : null;
          drag = {
            mode: 'endpoint',
            pointerId: e.pointerId,
            startX: pt.x,
            startY: pt.y,
            moved: false,
            it,
            which: hit.which
          };
          requestRender();
          return;
        }
        if (hit.type === 'roof') {
          const it = state.intervals.find((x) => x.id === hit.intervalId);
          if (!it) return;
          selectedId = it.id;
          selectedWhich = null;
          drag = {
            mode: 'roof',
            pointerId: e.pointerId,
            startX: pt.x,
            startY: pt.y,
            startWorld: layout.toWorld(pt.x),
            moved: false,
            it,
            origA: it.a,
            origB: it.b
          };
          requestRender();
          return;
        }
      }

      const rawStart = layout.toWorld(pt.x);
      const startFromRightInf = rawStart >= layout.infRightWorld;
      const startFromLeftInf = rawStart <= layout.infLeftWorld;
      const snappedStart = snapWorldSmart(rawStart, layout, e.altKey || e.shiftKey);
      drag = {
        mode: 'create',
        pointerId: e.pointerId,
        startX: pt.x,
        startY: pt.y,
        startVal: snappedStart,
        startFromRightInf,
        startFromLeftInf,
        moved: false,
        previewInterval: {
          id: -1,
          _isPreview: true,
          kind: startFromRightInf ? 'rayRight' : (startFromLeftInf ? 'rayLeft' : 'between'),
          a: snappedStart,
          b: snappedStart,
          incA: false,
          incB: false,
          labelA: '',
          labelB: '',
          level: findLowestFreeLevel()
        }
      };
      selectedId = null;
      selectedWhich = null;
      requestRender();
    });

    mainCanvas.addEventListener('pointermove', (e) => {
      if (!app.isIneqStudioOpen || isReplayLocked()) return;
      const pt = getLogicalPt(e.clientX, e.clientY);
      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);

      if (!drag) {
        hoverInfo = hitTestStudio(pt, layout);
        if (!hoverInfo) mainCanvas.style.cursor = 'crosshair';
        else if (hoverInfo.type === 'rulerPan') mainCanvas.style.cursor = 'ew-resize';
        else if (hoverInfo.type === 'roof') mainCanvas.style.cursor = 'grab';
        else mainCanvas.style.cursor = 'pointer';
        requestRender();
        return;
      }

      if (e.pointerId !== drag.pointerId) return;
      if (Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 7) drag.moved = true;
      if (!drag.moved) return;

      if (drag.mode === 'pan') {
        mainCanvas.style.cursor = 'ew-resize';
        state.centerWorld = ineqClamp(drag.startCenter - (pt.x - drag.startX) / drag.pxPerUnit, -1e6, 1e6);
        const now = performance.now();
        drag.velSamples.push({ x: pt.x, ts: now });
        while (drag.velSamples.length > 2 && now - drag.velSamples[0].ts > 90) {
          drag.velSamples.shift();
        }
        requestRender();
        recordIneqStudioAudioState(false);
        return;
      }

      const rawW = layout.toWorld(pt.x);
      const fineBypass = e.altKey || e.shiftKey;

      if (drag.mode === 'create') {
        const pv = drag.previewInterval;
        if (drag.startFromRightInf) {
          pv.kind = 'rayRight';
          pv.a = snapWorldSmart(rawW, layout, fineBypass);
        } else if (drag.startFromLeftInf) {
          pv.kind = 'rayLeft';
          pv.a = snapWorldSmart(rawW, layout, fineBypass);
        } else if (rawW >= layout.infRightWorld) {
          pv.kind = 'rayRight';
          pv.a = drag.startVal;
        } else if (rawW <= layout.infLeftWorld) {
          pv.kind = 'rayLeft';
          pv.a = drag.startVal;
        } else {
          pv.kind = 'between';
          pv.a = drag.startVal;
          pv.b = snapWorldSmart(rawW, layout, fineBypass);
        }
        requestRender();
        recordIneqStudioAudioState(false);
        return;
      }

      if (drag.mode === 'endpoint') {
        const it = drag.it;
        if (drag.which === 'infRight') {
          if (rawW < layout.infRightWorld - layout.tickStep * 0.2) {
            it.kind = 'between';
            it.b = Math.max(it.a + layout.tickStep * 0.5, snapWorldSmart(rawW, layout, fineBypass));
            it.incB = false;
            drag.which = 'b';
            selectedWhich = 'b';
          }
        } else if (drag.which === 'infLeft') {
          if (rawW > layout.infLeftWorld + layout.tickStep * 0.2) {
            it.kind = 'between';
            it.b = it.a; it.incB = it.incA; it.labelB = it.labelA;
            it.a = Math.min(it.b - layout.tickStep * 0.5, snapWorldSmart(rawW, layout, fineBypass));
            it.incA = false; it.labelA = '';
            drag.which = 'a';
            selectedWhich = 'a';
          }
        } else if (it.kind === 'rayRight' || it.kind === 'rayLeft') {
          if (it.kind === 'rayRight' && rawW <= layout.infLeftWorld) it.kind = 'rayLeft';
          else if (it.kind === 'rayLeft' && rawW >= layout.infRightWorld) it.kind = 'rayRight';
          else it.a = snapWorldSmart(rawW, layout, fineBypass);
        } else {
          const isA = (drag.which === 'a');
          const otherVal = isA ? it.b : it.a;
          const otherInc = isA ? it.incB : it.incA;
          const otherLbl = isA ? it.labelB : it.labelA;

          if (it.kind === 'between' && rawW >= layout.infRightWorld && rawW > otherVal) {
            it.kind = 'rayRight';
            it.a = otherVal; it.incA = otherInc; it.labelA = otherLbl;
            drag.which = 'infRight';
            selectedWhich = 'a';
          } else if (it.kind === 'between' && rawW <= layout.infLeftWorld && rawW < otherVal) {
            it.kind = 'rayLeft';
            it.a = otherVal; it.incA = otherInc; it.labelA = otherLbl;
            drag.which = 'infLeft';
            selectedWhich = 'a';
          } else {
            const snapped = snapWorldSmart(rawW, layout, fineBypass);
            if (isA) it.a = snapped;
            else it.b = snapped;
          }
        }
        requestRender();
        recordIneqStudioAudioState(false);
        return;
      }

      if (drag.mode === 'roof') {
        mainCanvas.style.cursor = 'grabbing';
        const it = drag.it;
        const dxWorld = rawW - drag.startWorld;

        if (it.kind === 'between' || it.kind === 'outside') {
          const span = drag.origB - drag.origA;
          const newA = snapWorldSmart(drag.origA + dxWorld, layout, fineBypass);
          it.a = ineqRound2(newA);
          it.b = ineqRound2(newA + span);
        } else {
          it.a = snapWorldSmart(drag.origA + dxWorld, layout, fineBypass);
        }

        if (Math.abs(pt.y - drag.startY) > 18) {
          const targetLv = layout.levelFromY(pt.y);
          if (targetLv !== it.level) {
            const occupant = state.intervals.find((o) => o.id !== it.id && o.level === targetLv);
            if (occupant) occupant.level = it.level;
            it.level = targetLv;
          }
        }
        requestRender();
        recordIneqStudioAudioState(false);
      }
    });

    const finishPointer = (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const curDrag = drag;
      drag = null;
      mainCanvas.style.cursor = 'default';

      if (curDrag.mode === 'pan') {
        if (!curDrag.moved && curDrag.tapLabelTarget) {
          const t = curDrag.tapLabelTarget;
          selectedId = t.intervalId;
          selectedWhich = t.which;
          openLabelPopover(t.intervalId, t.which);
          requestRender();
          return;
        }
        if (curDrag.moved && curDrag.velSamples && curDrag.velSamples.length >= 2) {
          const now = performance.now();
          const first = curDrag.velSamples[0];
          const last = curDrag.velSamples[curDrag.velSamples.length - 1];
          const dt = last.ts - first.ts;
          if (now - last.ts < 65 && dt > 8) {
            const vxPxPerMs = (last.x - first.x) / dt;
            if (Math.abs(vxPxPerMs) > 0.14) {
              startInertiaScroll(-vxPxPerMs / curDrag.pxPerUnit);
              return;
            }
          }
          pushUndo();
          recordIneqStudioAudioState(true);
        }
        requestRender();
        return;
      }

      if (curDrag.mode === 'create') {
        if (!curDrag.moved && curDrag.tapIntDotVal !== undefined) {
          const nowTap = performance.now();
          if (nowTap - lastCanvasTapAt >= 220) {
            lastCanvasTapAt = nowTap;
            const n = curDrag.tapIntDotVal;
            if (markedSet.has(n)) markedSet.delete(n);
            else markedSet.add(n);
            triggerSingleIntTapEffect(n);
            pushUndo();
            recordIneqStudioAudioState(true);
          }
          requestRender();
          return;
        }

        const pv = curDrag.previewInterval;
        const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
        const minWidth = layout.tickStep * 0.18;
        const validBetween = pv.kind === 'between' && Math.abs(pv.b - pv.a) >= minWidth;
        const validRay = pv.kind === 'rayLeft' || pv.kind === 'rayRight';

        if (curDrag.moved && (validBetween || validRay)) {
          if (pv.kind === 'between' && pv.a > pv.b) {
            const tmp = pv.a; pv.a = pv.b; pv.b = tmp;
          }
          delete pv._isPreview;
          pv.id = state.nextId++;
          state.intervals.push(pv);
          selectedId = pv.id;
          selectedWhich = null;
          pushUndo();
          recordIneqStudioAudioState(true);
        }
        requestRender();
        return;
      }

      if (curDrag.mode === 'endpoint') {
        const it = curDrag.it;
        if (!curDrag.moved) {
          const nowTap = performance.now();
          if (nowTap - lastCanvasTapAt >= 220) {
            lastCanvasTapAt = nowTap;
            if (curDrag.which === 'a') it.incA = !it.incA;
            else if (curDrag.which === 'b') it.incB = !it.incB;
            pushUndo();
            recordIneqStudioAudioState(true);
          }
        } else {
          if ((it.kind === 'between' || it.kind === 'outside') && it.a > it.b) {
            const ta = it.a; it.a = it.b; it.b = ta;
            const ti = it.incA; it.incA = it.incB; it.incB = ti;
            const tl = it.labelA; it.labelA = it.labelB; it.labelB = tl;
            selectedWhich = (selectedWhich === 'a') ? 'b' : 'a';
          }
          pushUndo();
          recordIneqStudioAudioState(true);
        }
        requestRender();
        return;
      }

      if (curDrag.mode === 'roof') {
        if (curDrag.moved) {
          pushUndo();
          recordIneqStudioAudioState(true);
        }
        requestRender();
      }
    };

    mainCanvas.addEventListener('pointerup', finishPointer);
    mainCanvas.addEventListener('pointercancel', finishPointer);

    mainCanvas.addEventListener('wheel', (e) => {
      if (!app.isIneqStudioOpen || isReplayLocked()) return;
      e.preventDefault();
      stopInertia(false);
      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
        const deltaPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        state.centerWorld = ineqClamp(state.centerWorld + deltaPx / layout.pxPerUnit, -1e6, 1e6);
        requestRender();
        recordIneqStudioAudioState(false);
        return;
      }
      const pt = getLogicalPt(e.clientX, e.clientY);
      zoomViewport(e.deltaY > 0 ? 1.18 : (1 / 1.18), layout.toWorld(pt.x));
    }, { passive: false });

    // 상·하단 컨트롤 바인딩
    bindSingleTap(btnZoomIn, () => { zoomViewport(1 / 1.45, state.centerWorld); pushUndo(); recordIneqStudioAudioState(true); }, 150);
    bindSingleTap(btnZoomOut, () => { zoomViewport(1.45, state.centerWorld); pushUndo(); recordIneqStudioAudioState(true); }, 150);
    bindSingleTap(btnResetOrigin, () => animateCameraTo(0, INEQ_DEFAULT_HALF_SPAN), 250);
    bindSingleTap(btnAutoFit, autoFitToIntervals, 250);
    bindSingleTap(btnUndo, popUndo, 180);

    bindSingleTap(btnIntDots, () => {
      state.showIntDots = !state.showIntDots;
      pushUndo();
      if (state.showIntDots) {
        prevVisibleIntSet.clear();
        triggerAllIntDotsStagger();
      } else {
        intDotAnims.clear();
        rippleWaves.length = 0;
        requestRender();
      }
      recordIneqStudioAudioState(true);
    }, 250);

    bindSingleTap(btnAxisTicks, () => {
      state.showAxisTicks = !state.showAxisTicks;
      pushUndo();
      requestRender();
      recordIneqStudioAudioState(true);
    }, 250);

    bindSingleTap(btnClearAll, () => {
      stopInertia(false);
      if (!state.intervals.length && !markedSet.size) return;
      state.intervals = [];
      markedSet.clear();
      prevVisibleIntSet.clear();
      intDotAnims.clear();
      rippleWaves.length = 0;
      selectedId = null;
      selectedWhich = null;
      closeLabelPopover();
      pushUndo();
      requestRender();
      recordIneqStudioAudioState(true);
    }, 250);

    // 모달 열기 / 닫기 / 카드 상태 직렬화
    const getIneqStudioCardState = () => ({
      centerWorld: ineqRound2(state.centerWorld),
      halfSpan: ineqRound2(state.halfSpan),
      showIntDots: Boolean(state.showIntDots),
      showAxisTicks: Boolean(state.showAxisTicks),
      intervals: state.intervals.map((it) => ({
        id: it.id,
        kind: it.kind,
        a: ineqRound2(it.a),
        b: ineqRound2(it.b),
        incA: Boolean(it.incA),
        incB: Boolean(it.incB),
        labelA: it.labelA || '',
        labelB: it.labelB || '',
        level: it.level
      })),
      markedIntegers: Array.from(markedSet).sort((p, q) => p - q)
    });

    const applyIneqStudioCardState = (srcState) => {
      const norm = ineqNormalizeStateData(srcState);
      state = norm;
      markedSet = new Set(norm.markedIntegers);
      selectedId = null;
      selectedWhich = null;
      prevVisibleIntSet.clear();
      undoStack.length = 0;
      pushUndo();
    };

    const closeModal = (closeOpts = null) => {
      if (!app.isIneqStudioOpen) return;
      app.isIneqStudioOpen = false;
      const fromSession = Boolean(closeOpts && closeOpts.fromSession);
      const fromReplay = Boolean(closeOpts && closeOpts.fromReplay);
      const immediate = Boolean((closeOpts && closeOpts.immediate) || fromReplay || isReplayLocked());

      stopAllAnims();
      closeLabelPopover();
      drag = null;
      hoverInfo = null;
      lastAppliedReplayStaticSig = '';
      mainCanvas.style.cursor = 'default';

      if (btnArchive) btnArchive.style.display = '';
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

      if (!fromSession && typeof app.closeToolkitModalSession === 'function') {
        app.closeToolkitModalSession('ineq_numberline_studio');
      }
    };

    const openModal = (initialState = null) => {
      if (typeof app._syncToolkitModalReplayMount === 'function') {
        app._syncToolkitModalReplayMount(modal, false);
      }
      app._toolkitModalOpenedByReplay = false;
      stopAllAnims();
      closeLabelPopover();
      drag = null;
      hoverInfo = null;

      const hasValidState = Boolean(
        initialState &&
        typeof initialState === 'object' &&
        !(typeof Event !== 'undefined' && initialState instanceof Event) &&
        Array.isArray(initialState.intervals)
      );

      if (hasValidState) {
        applyIneqStudioCardState(initialState);
      } else {
        applyIneqStudioCardState(null);
      }

      const openedFromViewer = Boolean(
        typeof app._isViewerOrReplayBlockingEdit === 'function' &&
        app._isViewerOrReplayBlockingEdit()
      );
      if (btnArchive) {
        btnArchive.style.display = openedFromViewer ? 'none' : '';
      }

      app.isIneqStudioOpen = true;
      lastAppliedReplayStaticSig = '';
      modal.style.display = 'flex';
      modal.classList.add('show');
      syncIneqStudioScale();
      syncControlsUI();
      renderStudio();

      if (typeof app.openToolkitModalSession === 'function') {
        app.openToolkitModalSession('ineq_numberline_studio', () => closeModal({ fromSession: true }));
      }

      requestAnimationFrame(() => {
        if (!app.isIneqStudioOpen || isReplayLocked()) return;
        syncIneqStudioScale();
        renderStudio();
        if (state.showIntDots && state.intervals.length) {
          triggerAllIntDotsStagger();
        }
      });
    };

    bindSingleTap(btnClose, () => closeModal(), 220);

    modal.addEventListener('pointerdown', (e) => {
      if (isReplayLocked()) return;
      if (e.target === modal) {
        closeModal();
      }
    });

    // 칠판 카드 삽입
    bindSingleTap(btnArchive, () => {
      if (!state.intervals.length) {
        if (typeof app.showToast === 'function') {
          app.showToast('먼저 부등식 구간을 그려주세요.');
        }
        return;
      }

      const curState = getIneqStudioCardState();
      const exported = app.renderIneqStudioBoardCardDiagram(curState);
      if (!exported || !exported.rendered) return;

      const cardTitle = '부등식 수직선';
      const toolkitCardPayload = {
        toolId: 'ineq_numberline_studio',
        title: cardTitle,
        state: curState
      };

      let studioSnapshotStr = null;
      try {
        const baseSnap = JSON.parse(app.getPureGraphSnapshot());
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

      const wasInBoardMode = Boolean(app.isGraphCovered);
      if (typeof app._pushWorkspaceUndoSnapshot === 'function') {
        app._pushWorkspaceUndoSnapshot(`↺ ${cardTitle} 삽입 취소됨`, `↻ ${cardTitle} 다시 삽입됨`);
      }

      closeModal();

      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const maxCardW = Math.max(320, Math.min(540, Math.round(vw * 0.44)));
      const insertCardW = Math.min(maxCardW, Math.max(320, exported.logicalW));
      const insertCardH = Math.max(76, Math.round(insertCardW * exported.aspect));

      const spawnScreenX = Math.round(Math.max(82, Math.min(vw - insertCardW - 36, vw * 0.48)));
      const spawnScreenY = Math.round(Math.max(64, Math.min(vh - insertCardH - 92, 76)));

      const createdRef = app.setGraphCard(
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

      if (typeof app.syncPipCardLockUI === 'function') {
        app.syncPipCardLockUI(createdRef || 'primary');
      }
      if (typeof app.renderPipGraphCard === 'function') {
        app.renderPipGraphCard(createdRef || 'primary');
      }
      if ((app.isAudioRecording || app.isLiveBroadcasting) && typeof app._recordAudioWorkspaceStateIfNeeded === 'function') {
        app._recordAudioWorkspaceStateIfNeeded(true);
      }
    }, 260);

    // 전역 키보드 격리 (캡처 단계 + Escape 2단 순차 닫기)
    window.addEventListener('keydown', (e) => {
      if (!app.isIneqStudioOpen || isReplayLocked()) return;

      if (popInput && document.activeElement === popInput) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeLabelPopover();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isLabelPopoverOpen()) {
          closeLabelPopover();
          return;
        }
        closeModal();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        popUndo();
        return;
      }

      const it = state.intervals.find((x) => x.id === selectedId)
        || (state.intervals.length === 1 ? state.intervals[0] : null);

      if ((e.key === 'Delete' || e.key === 'Backspace') && it) {
        e.preventDefault();
        e.stopPropagation();
        deleteInterval(it.id);
        return;
      }

      const layout = ineqGetStudioLayout(state, INEQ_LOGICAL_W, INEQ_LOGICAL_H);
      const step = layout.tickStep;

      if (!it && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        e.stopPropagation();
        stopInertia(false);
        state.centerWorld = ineqClamp(state.centerWorld + (e.key === 'ArrowRight' ? 1 : -1) * step, -1e6, 1e6);
        requestRender();
        recordIneqStudioAudioState(true);
        return;
      }

      if (!it) return;
      selectedId = it.id;

      if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        if (it.kind === 'between' || it.kind === 'outside') {
          const order = [null, 'a', 'b'];
          selectedWhich = order[(order.indexOf(selectedWhich) + 1) % order.length];
        } else {
          selectedWhich = (selectedWhich === 'a') ? null : 'a';
        }
        requestRender();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (selectedWhich === 'b' && (it.kind === 'between' || it.kind === 'outside')) {
          it.incB = !it.incB;
        } else {
          it.incA = !it.incA;
        }
        pushUndo();
        requestRender();
        recordIneqStudioAudioState(true);
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        stopInertia(false);
        const dir = (e.key === 'ArrowRight') ? 1 : -1;
        const unit = e.shiftKey ? (step * 0.1) : ((e.ctrlKey || e.metaKey) ? step : (step * 0.5));

        const stepMove = (curVal) => {
          if (e.shiftKey) return ineqRound2(curVal + dir * unit);
          const snappedGrid = Math.round((curVal + dir * unit) / unit) * unit;
          if (Math.abs(snappedGrid - curVal) < 1e-6) {
            return ineqRound2(curVal + dir * unit);
          }
          return ineqRound2(snappedGrid);
        };

        if (selectedWhich === 'a') {
          it.a = stepMove(it.a);
        } else if (selectedWhich === 'b' && (it.kind === 'between' || it.kind === 'outside')) {
          it.b = stepMove(it.b);
        } else {
          const nextA = stepMove(it.a);
          const delta = nextA - it.a;
          it.a = nextA;
          if (it.kind === 'between' || it.kind === 'outside') {
            it.b = ineqRound2(it.b + delta);
          }
        }

        if ((it.kind === 'between' || it.kind === 'outside') && it.a > it.b) {
          const ta = it.a; it.a = it.b; it.b = ta;
          const ti = it.incA; it.incA = it.incB; it.incB = ti;
          const tl = it.labelA; it.labelA = it.labelB; it.labelB = tl;
          selectedWhich = (selectedWhich === 'a') ? 'b' : 'a';
        }

        const focusX = (selectedWhich === 'b') ? it.b : it.a;
        if (focusX > layout.maxVisWorld - step * 0.4) state.centerWorld += step;
        else if (focusX < layout.minVisWorld + step * 0.4) state.centerWorld -= step;

        pushUndo();
        requestRender();
        recordIneqStudioAudioState(true);
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        const targetLv = ineqClamp(it.level + (e.key === 'ArrowUp' ? 1 : -1), 1, 4);
        if (targetLv !== it.level) {
          const occupant = state.intervals.find((o) => o.id !== it.id && o.level === targetLv);
          if (occupant) occupant.level = it.level;
          it.level = targetLv;
          pushUndo();
          requestRender();
          recordIneqStudioAudioState(true);
        }
      }
    }, true);

    window.addEventListener('resize', () => {
      if (!app.isIneqStudioOpen) return;
      syncIneqStudioScale();
      closeLabelPopover();
      requestRender();
    });

    // 리플레이 · 실시간 화면 공유 표준 브리지 (뷰포트만 심플 선형 보간)
    this._isIneqStudioActivelyAnimating = () => Boolean(
      app.isIneqStudioOpen && (drag || inertiaRaf || camAnimId)
    );

    this._getIneqStudioActiveCursorKind = (targetEl, isPointerDown) => {
      if (drag) {
        return drag.mode === 'pan' ? 'grabbing' : (drag.mode === 'roof' ? 'grabbing' : 'pointer');
      }
      if (targetEl && typeof targetEl.closest === 'function') {
        if (targetEl.closest('button, a, input, [role="button"]')) return 'pointer';
        if (targetEl === mainCanvas || targetEl.closest('#ineqStudioCanvas')) {
          return isPointerDown ? 'pointer' : 'crosshair';
        }
      }
      return 'arrow';
    };

    this._captureIneqStudioReplayState = () => {
      if (!app.isIneqStudioOpen) return null;
      return {
        staticState: {
          dots: Boolean(state.showIntDots),
          ticks: Boolean(state.showAxisTicks),
          iv: state.intervals.map((it) => [
            it.id, it.kind, ineqRound2(it.a), ineqRound2(it.b),
            it.incA ? 1 : 0, it.incB ? 1 : 0, it.labelA || '', it.labelB || '', it.level
          ]),
          mk: Array.from(markedSet).sort((p, q) => p - q)
        },
        dynState: {
          cw: ineqRound2(state.centerWorld),
          hs: ineqRound2(state.halfSpan),
          prv: (drag && drag.mode === 'create' && drag.moved && drag.previewInterval)
            ? [drag.previewInterval.kind, ineqRound2(drag.previewInterval.a), ineqRound2(drag.previewInterval.b), drag.previewInterval.level]
            : null
        }
      };
    };

    this._lerpIneqStudioReplayState = (stA, dynA, stB, dynB, alpha) => {
      const lerp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? (a + (b - a) * alpha) : a;
      const outDyn = dynA ? { ...dynA } : null;
      if (outDyn && dynB) {
        if (typeof dynA.cw === 'number' && typeof dynB.cw === 'number') outDyn.cw = lerp(dynA.cw, dynB.cw);
        if (typeof dynA.hs === 'number' && typeof dynB.hs === 'number') outDyn.hs = lerp(dynA.hs, dynB.hs);
      }
      return { staticState: stA, dynState: outDyn };
    };

    this._applyIneqStudioReplayState = (staticSt, dynSt, opts = null) => {
      stopAllAnims();
      closeLabelPopover();
      drag = null;
      hoverInfo = null;

      const inReplay = Boolean(opts && opts.inReplay);
      const wasOpen = Boolean(app.isIneqStudioOpen && modal.classList.contains('show') && modal.style.display !== 'none');

      if (!wasOpen) {
        app.isIneqStudioOpen = true;
        app._activeToolkitModalId = 'ineq_numberline_studio';
        if (btnArchive) {
          const hideArchive = !inReplay && Boolean(typeof app._isViewerOrReplayBlockingEdit === 'function' && app._isViewerOrReplayBlockingEdit());
          btnArchive.style.display = hideArchive ? 'none' : '';
        }
        modal.style.display = 'flex';
        modal.classList.add('show');
        lastAppliedReplayStaticSig = '';
        syncIneqStudioScale();
      } else {
        const curMW = modal.clientWidth || 0;
        const curMH = modal.clientHeight || 0;
        if (curMW > 0 && curMH > 0 && (curMW !== lastScaledModalW || curMH !== lastScaledModalH)) {
          syncIneqStudioScale();
        }
      }

      if (staticSt && typeof staticSt === 'object') {
        const nextSig = JSON.stringify(staticSt);
        if (nextSig !== lastAppliedReplayStaticSig) {
          lastAppliedReplayStaticSig = nextSig;
          state.showIntDots = staticSt.dots !== false;
          state.showAxisTicks = staticSt.ticks !== false;
          state.intervals = Array.isArray(staticSt.iv)
            ? staticSt.iv.map((r, idx) => ineqNormalizeIntervalItem({
              id: r[0], kind: r[1], a: r[2], b: r[3],
              incA: Boolean(r[4]), incB: Boolean(r[5]), labelA: r[6], labelB: r[7], level: r[8]
            }, idx + 1)).filter(Boolean)
            : [];
          markedSet = new Set(Array.isArray(staticSt.mk) ? staticSt.mk.filter(Number.isInteger) : []);
          syncControlsUI();
        }
      }

      if (dynSt && typeof dynSt === 'object') {
        if (typeof dynSt.cw === 'number') state.centerWorld = dynSt.cw;
        if (typeof dynSt.hs === 'number' && dynSt.hs > 1) state.halfSpan = dynSt.hs;
        if (Array.isArray(dynSt.prv) && dynSt.prv.length >= 4) {
          drag = {
            mode: 'create',
            moved: true,
            previewInterval: {
              id: -1, _isPreview: true,
              kind: dynSt.prv[0], a: dynSt.prv[1], b: dynSt.prv[2],
              incA: false, incB: false, labelA: '', labelB: '', level: dynSt.prv[3]
            }
          };
        }
      }

      renderStudio();
      drag = null;
    };

    this.openIneqStudioModal = openModal;
    this.closeIneqStudioModal = closeModal;
    this.getIneqStudioState = getIneqStudioCardState;
  };
})();
